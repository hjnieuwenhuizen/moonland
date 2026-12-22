import { readFileSync } from 'node:fs'
import sharp from 'sharp'
import { wrap, type Scene } from '../domain/tour.ts'
import { exhibits } from '../hosting/showcase.ts'
import { encodeDepth } from '../web/depth.ts'
import { calibrate, estimate } from '../web/geometry.ts'
import type { Walk } from '../web/walk.ts'

async function luminance(scene: Scene, angle: number, pitch: number): Promise<number> {
    const pixels = await sharp('hosting/gallery/' + scene.asset + '-small.webp')
        .resize(720)
        .greyscale()
        .raw()
        .toBuffer()
    const x = Math.round(360 + 2 * wrap((scene.heading ?? 0) + angle))
    const y = Math.round(180 - 2 * pitch)
    const patch = []
    for (let j = y - 3; j <= y + 3; j++)
        for (let i = x - 4; i <= x + 4; i++) patch.push(pixels[j * 720 + ((i + 720) % 720)])
    return patch.sort((a, b) => a - b)[patch.length >> 1]
}

export const assets = new Map<string, Float32Array>()
export const grids: Record<string, string> = {}
export const estimates: Record<string, Walk | undefined> = {}
for (const { edition } of exhibits) {
    const scenes = edition.tour.scenes
    const maps = scenes.map((scene) => {
        const bytes = readFileSync('.depth.local/' + scene.asset + '.disp')
        const data = new Float32Array(bytes.buffer, bytes.byteOffset, bytes.length / 4)
        const depth = calibrate(data, scene.heading ?? 0)
        grids[scene.asset] = encodeDepth(data)
        assets.set(scene.asset, data)
        return depth
    })
    for (let i = 0; i < scenes.length - 1; i++) {
        const a = scenes[i],
            b = scenes[i + 1]
        const path = estimate(a, b, maps[i], maps[i + 1])
        if (path?.opening) {
            // Approximate adaptation from the light visible through the opening.
            const door = path.opening
            const pitch =
                (Math.atan2(door.height * 0.55 - path.startHeight, door.distance) * 180) / Math.PI
            const outside = await luminance(a, path.bearing, pitch)
            const inside = await luminance(b, path.bearing, 0)
            door.exposureStops = Math.min(
                2.5,
                Math.max(0, Math.log2((inside + 12) / (outside + 12)) - 0.45),
            )
        }
        estimates[a.asset] = path
    }
}
