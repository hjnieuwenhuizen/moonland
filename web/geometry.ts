import { wrap, type Scene, type Pose } from '../domain/tour.ts'
import type { Walk } from './walk.ts'

const rad = Math.PI / 180

function median(values: number[]): number {
    return values.sort((a, b) => a - b)[values.length >> 1]
}

function range(start: number, end: number, step: number): number[] {
    return Array.from({ length: 1 + Math.floor((end - start) / step) }, (_, i) => start + step * i)
}

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(value, max))

export type Depth = (yaw: number, pitch: number) => number

export function calibrate(data: Float32Array, heading: number): Depth {
    const width = Math.sqrt(data.length * 2)
    const height = width / 2
    if (!Number.isInteger(height) || !height || !data.every((n) => Number.isFinite(n) && n > 0))
        throw Error('Missing or invalid DA360 output')
    const read = (yaw: number, pitch: number): number => {
        const x = Math.floor(((wrap(yaw + heading) + 180) / 360) * width) % width
        const y = clamp(Math.floor(((90 - pitch) / 180) * height), 0, height - 1)
        return data[y * width + x]
    }
    // DA360 estimates relative disparity. Treat the median patch below the
    // camera as level ground, making one unit the approximate camera height.
    const scale = median(
        range(-72, -49, 3).flatMap((pitch) =>
            range(-180, 179, 4).map((yaw) => read(yaw, pitch) / -Math.sin(pitch * rad)),
        ),
    )
    return (yaw, pitch) => scale / read(yaw, pitch)
}

interface Threshold {
    distance: number
    width: number
    top: number
    center: number
}

function threshold(depth: Depth, yaw: number): Threshold | undefined {
    // Find a recess bracketed by nearer surfaces on both sides of a hotspot.
    for (const pitch of [0, -5, -9, -12]) {
        const z = (angle: number) =>
            depth(yaw + angle, pitch) * Math.cos(angle * rad) * Math.cos(pitch * rad)
        const centerDepth = median([-1, 0, 1].map(z))
        const edge = (sign: number) =>
            range(2, 19, 0.5).find(
                (x) => z(sign * x) < 0.72 * centerDepth && z(sign * (x + 1)) < 0.72 * centerDepth,
            )
        const left = edge(-1)
        const right = edge(1)
        if (!left || !right || Math.max(left, right) > 2 * Math.min(left, right)) continue
        const sides = [-1, 1].map((sign) =>
            median([1, 2, 3, 4].map((x) => z(sign * ((sign < 0 ? left : right) + x)))),
        )
        const distance = Math.min(...sides)
        if (distance < 0.9 || distance > 6 || Math.max(...sides) / Math.min(...sides) > 1.55) continue
        const center = (right - left) / 2
        const lintel = range(pitch + 1, 40, 0.5).find(
            (y) => depth(yaw + center, y) * Math.cos(y * rad) < 1.3 * distance,
        )
        if (lintel === undefined) continue
        const halfWidth = distance * Math.tan((rad * (left + right)) / 2)
        const top = 1 + distance * Math.tan(rad * lintel)
        if (halfWidth < 0.16 || halfWidth > 1.1 || top < 0.54 || top > 3) continue
        return { distance, width: halfWidth, top, center }
    }
}

function surfaces(depth: Depth, yaw: number) {
    const plane = (angle: number) =>
        median(range(-24, 24, 4).map((delta) => depth(yaw + angle + delta, 1) * Math.cos(delta * rad)))
    const sky = median(range(-180, 150, 30).map((delta) => depth(yaw + delta, 72)))
    return {
        far: clamp(plane(180), 1, 13),
        side: clamp((plane(-90) + plane(90)) / 2, 1.4, 8),
        ceiling: clamp(1 + sky, 2.1, 14),
    }
}

export function estimate(from: Scene, to: Scene, source: Depth, destination: Depth): Walk | undefined {
    if (from.heading === null || to.heading === null) return
    const link = (a: Scene, b: Scene) =>
        a.pins.find((p) => p.target.kind === 'scene' && p.target.id === b.id)
    const forward = link(from, to)
    const reverse = link(to, from)
    if (!forward || !reverse) return
    return fitPath(forward, reverse, source, destination)
}

export function fitPath(
    forward: Pose,
    reverse: Pose | undefined,
    source: Depth,
    destination: Depth,
): Walk {
    const yaw = reverse ? wrap(forward.yaw + 0.5 * wrap(reverse.yaw - forward.yaw - 180)) : forward.yaw
    const start = surfaces(source, yaw)
    const end = surfaces(destination, yaw + 180)
    const a = threshold(source, yaw)
    const b = threshold(destination, yaw + 180)
    const room = {
        bearing: yaw,
        halfWidth: (start.side + end.side) / 2,
        behind: start.far,
        ahead: end.far,
        ceiling: (start.ceiling + end.ceiling) / 2,
        startHeight: 1,
        endHeight: 1,
    }
    if (reverse && a && b) {
        // Equalize the apparent opening widths when the camera heights differ.
        const ratio = clamp(Math.sqrt(b.width / a.width), 0.7, 1.45)
        const distance = a.distance * ratio
        const length = distance + b.distance / ratio
        const halfWidth = Math.sqrt(a.width * b.width)
        const height = Math.min(a.top * ratio, b.top / ratio)
        const eye = ratio + ((1 / ratio - ratio) * distance) / length
        if (height > eye + 0.06) {
            return {
                ...room,
                startHeight: ratio,
                endHeight: 1 / ratio,
                bearing: wrap(yaw + (Math.abs(a.center + b.center) > 4 ? (a.center + b.center) / 2 : 0)),
                length,
                duration: 1050,
                opening: {
                    distance,
                    halfWidth,
                    height,
                    radius: Math.min(a.top, b.top) < 1 ? halfWidth : 0,
                },
            }
        }
    }
    const pitch = Math.max(5, Math.abs(forward.pitch))
    const reach = source(forward.yaw, -pitch) * Math.cos(pitch * rad)
    if (room.ceiling > 7 && Math.min(start.ceiling, end.ceiling) > 4) {
        const approach = skyline(source, destination, yaw, room.ahead, reach)
        if (approach) return { ...room, ...approach }
    }
    return { ...room, length: clamp(reach * 0.9, 1.4, 7), duration: 900 }
}

// Compare the distance to a landmark against its apparent height. Distant
// grass and sky often give contradictory scales even in adjacent photographs.
function skyline(source: Depth, destination: Depth, yaw: number, ahead: number, reach: number) {
    const samples = range(8, 18, 2).map((p) => source(yaw, p) / destination(yaw, p))
    const scale = median(samples)
    const consistent = samples.filter((x) => Math.abs(x - scale) < 0.18 * scale).length >= 4
    const silhouette = (depth: Depth) => range(1, 78, 1).find((p) => depth(yaw, p) > 40)
    const near = silhouette(destination)
    const far = silhouette(source)
    if (consistent && scale > 1.5 && scale < 10 && source(yaw, 12) < 30) {
        const length = clamp((scale - 1) * ahead, 1.5, 7.5)
        const distance = Math.max(0.25, length / (scale - 1))
        // The top of the landmark should project to the same world height.
        const rise =
            near && far && near > far
                ? (length + distance) * Math.tan(far * rad) - distance * Math.tan(near * rad)
                : 0
        return { length, ahead: distance, endHeight: 1 + clamp(rise, -0.35, 0.55), duration: 1020 }
    }
    if (far && near && far <= 8 && near >= 2 * far && near <= 32 && ahead > 5) {
        // A low roofline is too sensitive to a single sky pixel for a direct
        // ratio. Dampen magnification and keep the step within the lawn.
        const length = clamp(0.68 * reach, 1.5, 5)
        const ratio = clamp(Math.sqrt(Math.tan(near * rad) / Math.tan(far * rad)), 1.5, 2.25)
        return { length, ahead: length / (ratio - 1), duration: 940 }
    }
}
