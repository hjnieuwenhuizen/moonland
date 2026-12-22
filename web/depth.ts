import {
    depthCharacters,
    depthHeight,
    depthWidth,
    wrap,
    type Pin,
    type Scene,
    type Tour,
    type Walk,
} from '../domain/tour.ts'
import { calibrate, fitPath } from './geometry.ts'
import { luminance, refineOpening } from './openings.ts'
import { reverse } from './walk.ts'

export interface Prediction {
    data: Float32Array
    light: Uint8Array
}

type Predict = (asset: string) => Promise<Prediction>

// Keep the grid in texture coordinates so heading edits need no resampling.
// Each texel takes the median of nine rays, suppressing isolated depth spikes.
export function encodeDepth(data: Float32Array): string {
    const range = calibrate(data, 0)
    const grid = new Uint8Array(depthWidth * depthHeight)
    const samples = new Float32Array(9)
    const degrees = 360 / depthWidth
    for (let i = 0; i < grid.length; i++) {
        const yaw = ((i % depthWidth) + 0.5) * degrees - 180
        const pitch = 90 - (Math.floor(i / depthWidth) + 0.5) * degrees
        for (let j = 0; j < samples.length; j++) {
            const x = (j % 3) - 1
            const y = Math.floor(j / 3) - 1
            samples[j] = range(yaw + (x * degrees) / 3, pitch + (y * degrees) / 3)
        }
        // Preserve distant detail and cap the nearest range at half an eye height.
        grid[i] = Math.round(255 * Math.sqrt(Math.min(1, 0.5 / samples.sort()[4])))
    }
    return btoa(String.fromCharCode(...grid))
}

function links(scene: Scene, id: string): Pin[] {
    return scene.pins.filter((p) => p.target.kind === 'scene' && p.target.id === id)
}

function brightness(map: Prediction, angle: number, pitch: number): number {
    const width = Math.sqrt(2 * map.light.length)
    const x = Math.floor((width * (wrap(angle) + 180)) / 360)
    const y = Math.floor((width * (90 - pitch)) / 360)
    const values = []
    for (let j = y - 2; j <= y + 2; j++)
        for (let i = x - 3; i <= x + 3; i++) values.push(map.light[j * width + ((i + width) % width)])
    return values.sort((a, b) => a - b)[values.length >> 1]
}

// Place both captures in the source frame. A return hotspot defines the
// arriving direction when the author hasn't aligned the two panoramas.
export function fitLink(
    from: Scene,
    to: Scene,
    pin: Pin,
    back: Pin | undefined,
    a: Prediction,
    b: Prediction,
): Walk {
    const aligned = from.heading !== null && to.heading !== null
    const turn = aligned ? 0 : wrap((back ? back.yaw + 180 : to.start.yaw) - pin.yaw)
    const first = from.heading ?? 0
    const second = (to.heading ?? 0) + turn
    const source = calibrate(a.data, first)
    const destination = calibrate(b.data, second)
    const opposite = back && { yaw: wrap(back.yaw - turn), pitch: back.pitch }
    let path = fitPath(pin, opposite, source, destination)
    if (back) {
        path = refineOpening(
            path,
            source,
            destination,
            luminance(a.light, first + path.bearing),
            luminance(b.light, second + path.bearing + 180),
        )
    }
    if (!aligned && back) path.turn = turn
    if (path.opening) {
        const door = path.opening
        // Compare the light through the same opening in both directions.
        // Compress the difference because the panorama samples are gamma encoded.
        const pitch = (eye: number, distance: number) =>
            (Math.atan2(door.height * 0.55 - eye, distance) * 180) / Math.PI
        const near = brightness(a, first + path.bearing, pitch(path.startHeight, door.distance))
        const far = brightness(
            b,
            second + path.bearing + 180,
            pitch(path.endHeight, path.length - door.distance),
        )
        door.exposureStops = Math.min(2.5, Math.max(-2.5, 0.55 * Math.log2((far + 12) / (near + 12))))
    }
    return path
}

function signature(scene: Scene, to: Scene, pin: Pin): string {
    return JSON.stringify([
        scene.asset,
        scene.heading,
        to.asset,
        to.heading,
        to.start.yaw,
        pin.yaw,
        pin.pitch,
        links(to, scene.id).map((p) => [p.yaw, p.pitch]),
    ])
}

export interface Refit {
    from: string
    to: string
}

export interface FitResult {
    tour: Tour
    fitted: number
    skipped: number
}

export async function fitChanges(
    previous: Tour,
    next: Tour,
    predict: Predict,
    retry: boolean | Refit = false,
    budget = Infinity,
): Promise<FitResult> {
    const tour = structuredClone(next)
    const old = new Map(previous.scenes.map((s) => [s.id, s]))
    const scenes = new Map(tour.scenes.map((s) => [s.id, s]))
    const grids = new Map<Scene, string>()
    const pending = new Map<Pin, [Scene, Scene]>()
    for (const from of tour.scenes) {
        const before = old.get(from.id)
        if (from.depth && before?.asset === from.asset) grids.set(from, from.depth)
        delete from.depth
        for (const pin of from.pins) {
            const to = pin.target.kind === 'scene' && scenes.get(pin.target.id)
            if (!to) {
                delete pin.walk
                continue
            }
            const refit =
                typeof retry === 'object' &&
                ((from.id === retry.from && to.id === retry.to) ||
                    (from.id === retry.to && to.id === retry.from))
            const prior = before?.pins.find((p) => p.id === pin.id)
            const target = old.get(to.id)
            if (
                before &&
                prior &&
                target &&
                prior.target.kind === 'scene' &&
                prior.target.id === to.id &&
                signature(before, target, prior) === signature(from, to, pin) &&
                !refit &&
                (prior.walk || retry !== true)
            )
                continue
            delete pin.walk
            pending.set(pin, [from, to])
        }
    }

    let fitted = 0
    let skipped = 0
    // A fitted pair must never crowd authored content out of the cloud manifest.
    let remaining = Number.isFinite(budget)
        ? budget - new TextEncoder().encode(JSON.stringify(tour)).length
        : Infinity
    let available = true
    for (const [pin, [from, to]] of pending) {
        const returns = links(to, from.id)
        const back = returns.length === 1 && links(from, to.id).length === 1 ? returns[0] : undefined
        const pair = back && pending.has(back)
        if (pair) pending.delete(back)
        const count = pair ? 2 : 1
        if (!available || remaining <= 0) {
            skipped += count
            continue
        }
        try {
            const source = await predict(from.asset)
            const destination = await predict(to.asset)
            const path = fitLink(from, to, pin, back, source, destination)
            const returning = pair ? reverse(path) : undefined
            // Walk parameters are ASCII numbers. Include the key and comma.
            const size = (walk: Walk) => JSON.stringify(walk).length + ',"walk":'.length
            const bytes = size(path) + (returning ? size(returning) : 0)
            if (bytes > remaining) {
                skipped += count
                remaining = 0
                continue
            }
            if (!grids.has(from)) grids.set(from, encodeDepth(source.data))
            if (!grids.has(to)) grids.set(to, encodeDepth(destination.data))
            remaining -= bytes
            pin.walk = path
            if (pair) back.walk = returning
            fitted += count
        } catch {
            // A blocked runtime should cost at most one timeout per operation.
            available = false
            skipped += count
        }
    }
    // Reserve authored fields and every fitted path first. Never spend the
    // remaining budget on a single grid if its partner would be missing.
    for (const from of tour.scenes) {
        for (const pin of from.pins) {
            const to = pin.target.kind === 'scene' && scenes.get(pin.target.id)
            if (!pin.walk || !to || !grids.has(from) || !grids.has(to)) continue
            const missing = [from, to].filter((scene) => !scene.depth)
            const bytes = missing.length * (depthCharacters + ',"depth":""'.length)
            if (bytes > remaining) continue
            for (const scene of missing) scene.depth = grids.get(scene)
            remaining -= bytes
        }
    }
    return { tour, fitted, skipped }
}
