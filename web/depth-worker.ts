// Served beside the pinned WASM runtime. No image leaves this worker for inference.
type Runtime = typeof import('onnxruntime-web')
const base = new URL('.', import.meta.url)
const width = 504
const height = 252
const count = width * height
const mean = [0.485, 0.456, 0.406]
const deviation = [0.229, 0.224, 0.225]

// Register onmessage synchronously. A top-level await can lose the first
// panorama if a message arrives while the runtime module is downloading.
async function load() {
    const ort: Runtime = await import(new URL('ort.wasm.min.mjs', base).href)
    ort.env.wasm.numThreads = 1
    ort.env.wasm.wasmPaths = base.href
    const model = await ort.InferenceSession.create(new URL('da360.onnx', base).href, {
        executionProviders: ['wasm'],
    })
    return { model, ort }
}

let session: ReturnType<typeof load> | undefined

async function infer(blob: Blob) {
    const photo = await createImageBitmap(blob)
    const canvas = new OffscreenCanvas(width, height)
    const context = canvas.getContext('2d')
    try {
        if (!context) throw Error('Image resizing unavailable')
        context.imageSmoothingQuality = 'high'
        context.drawImage(photo, 0, 0, width, height)
    } finally {
        photo.close()
    }
    const pixels = context.getImageData(0, 0, width, height).data
    const input = new Float32Array(3 * count)
    const light = new Uint8Array(count)
    for (let i = 0; i < count; i++) {
        const j = i * 4
        light[i] = (pixels[j] + 2 * pixels[j + 1] + pixels[j + 2]) / 4
        for (let c = 0; c < 3; c++) input[i + c * count] = (pixels[j + c] / 255 - mean[c]) / deviation[c]
    }
    const { model, ort } = await (session ??= load())
    const { disparity } = await model.run({
        rgb: new ort.Tensor('float32', input, [1, 3, height, width]),
    })
    const data = disparity.data
    if (!(data instanceof Float32Array) || data.length !== count) throw Error('Unexpected model output')
    return { data, light }
}

self.onmessage = async ({ data }: MessageEvent<Blob>) => {
    try {
        const map = await infer(data)
        self.postMessage(map, { transfer: [map.data.buffer, map.light.buffer] })
    } catch {
        self.postMessage(null)
    }
}
