import { readFile } from 'node:fs/promises'
import * as ort from 'onnxruntime-web/wasm'
import sharp from 'sharp'
import type { Edition } from '../domain/tour.ts'
import { fitChanges, type Prediction } from '../web/depth.ts'
import { exhibits } from './showcase.ts'

type Predict = (asset: string) => Promise<Prediction>

export async function fitDemo(edition: Edition, predict: Predict): Promise<Edition> {
    const source = edition.tour
    const { tour, fitted, skipped } = await fitChanges(source, source, predict, true)
    if (!fitted || skipped)
        throw Error(`Incomplete depth for ${edition.id}: ${fitted} fitted, ${skipped} skipped`)
    for (const scene of tour.scenes) {
        if (!scene.depth) throw Error('Missing parallax grid for ' + scene.id)
        for (const pin of scene.pins) {
            if (pin.target.kind !== 'scene') continue
            if (!pin.walk) throw Error('Missing walk for ' + pin.id)
            if (pin.walk.turn !== undefined && pin.label.startsWith('Jump to ')) pin.label = ''
        }
    }
    return { ...edition, tour }
}

// Run once per public photo on the packaging machine. Use the same checkpoint,
// input dimensions and normalization as the editor's Web Worker.
async function predictPhoto(model: ort.InferenceSession, file: string): Promise<Prediction> {
    const width = 504
    const height = 252
    const count = width * height
    const pixels = await sharp(file).resize(width, height).removeAlpha().raw().toBuffer()
    const input = new Float32Array(count * 3)
    const light = new Uint8Array(count)
    const mean = [0.485, 0.456, 0.406]
    const deviation = [0.229, 0.224, 0.225]
    for (let i = 0; i < count; i++) {
        const j = i * 3
        light[i] = (pixels[j] + 2 * pixels[j + 1] + pixels[j + 2]) / 4
        for (let c = 0; c < 3; c++) input[i + c * count] = (pixels[j + c] / 255 - mean[c]) / deviation[c]
    }
    const { disparity } = await model.run({
        rgb: new ort.Tensor('float32', input, [1, 3, height, width]),
    })
    const data = disparity.data
    if (!(data instanceof Float32Array) || data.length !== count) throw Error('Unexpected model output')
    return { data, light }
}

export async function fitDemos(sample: Edition): Promise<Record<string, Edition>> {
    ort.env.wasm.numThreads = 1
    const model = await ort.InferenceSession.create(await readFile('depth/da360.onnx'), {
        executionProviders: ['wasm'],
    })
    const demos: Record<string, Edition> = {}
    try {
        for (const edition of [sample, ...exhibits.map((item) => item.edition)]) {
            const cache = new Map<string, Prediction>()
            const files = new Map(
                edition.tour.scenes.map((scene) => [
                    scene.asset,
                    edition === sample
                        ? 'prototype/assets/' + scene.id + '-small.jpg'
                        : 'hosting/gallery/' + scene.asset + '-small.webp',
                ]),
            )
            demos[edition.id] = await fitDemo(edition, async (asset) => {
                const cached = cache.get(asset)
                if (cached) return cached
                const prediction = await predictPhoto(model, files.get(asset)!)
                cache.set(asset, prediction)
                return prediction
            })
            const links = demos[edition.id].tour.scenes.flatMap((scene) =>
                scene.pins.filter((pin) => pin.walk),
            )
            const openings = links.filter((pin) => pin.walk?.opening)
            const arches = openings.filter((pin) => pin.walk?.opening?.radius)
            console.log(
                `DA360 · ${edition.id} · ${cache.size} parallax grids · ${links.length} fitted links · ${openings.length - arches.length} doorways · ${arches.length} arches (both directions)`,
            )
        }
        return demos
    } finally {
        await model.release()
    }
}
