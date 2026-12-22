const runtime = 'node_modules/onnxruntime-web/dist/'
export const depthAssets = new Map<string, string>([
    ['ort.wasm.min.mjs', runtime + 'ort.wasm.min.mjs'],
    ['ort-wasm-simd-threaded.mjs', runtime + 'ort-wasm-simd-threaded.mjs'],
    ['ort-wasm-simd-threaded.wasm', runtime + 'ort-wasm-simd-threaded.wasm'],
    ['da360.onnx', 'depth/da360.onnx'],
    ['NOTICE.txt', 'depth/NOTICE.txt'],
    ['Apache-2.0.txt', 'depth/Apache-2.0.txt'],
    ['DA360-MIT.txt', 'depth/DA360-MIT.txt'],
    ['ORT-MIT.txt', 'depth/ORT-MIT.txt'],
    ['ORT-Notices.txt', 'depth/ORT-Notices.txt'],
])
