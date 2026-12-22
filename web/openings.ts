import { wrap, type Walk } from '../domain/tour.ts'

const rad = Math.PI / 180
const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n))
const rows = Array.from({ length: 17 }, (_, i) => i - 13)

function median(values: number[]): number {
    return values.sort((a, b) => a - b)[values.length >> 1]
}

interface Edge {
    angle: number
    contrast: number
    recess: number
    strength: number
}

interface Frame {
    center: number
    width: number
    distance: number
    top: number
    round: boolean
    recess: number
}

type Sample = (angle: number, pitch: number) => number

export function luminance(pixels: Uint8Array, longitude: number): Sample {
    const width = Math.sqrt(pixels.length * 2)
    return (angle, pitch) => {
        const x = Math.floor(((wrap(longitude + angle) + 180) * width) / 360) % width
        const y = Math.floor(((90 - pitch) * width) / 360)
        return pixels[y * width + x]
    }
}

// A recessed opening can be thinner than a model patch. Accumulate signed
// contrast over a vertical run so an isolated bright pixel cannot make a jamb.
function jamb(depth: Sample, light: Sample, side: number): Edge | undefined {
    let best: Edge | undefined
    for (let angle = 2; angle <= 17; angle += 0.5) {
        const inside = side * (angle - 0.9)
        const outside = side * (angle + 0.9)
        let contrast = 0
        let recess = 0
        for (const y of rows) {
            contrast += clamp(light(inside, y) - light(outside, y), -64, 64)
            recess += clamp(1 - depth(outside, y) / depth(inside, y), -0.5, 0.5)
        }
        contrast /= rows.length
        recess /= rows.length
        const strength = Math.max(Math.abs(contrast), 175 * recess) - 1.8 * angle
        if (strength > 16 && (!best || strength > best.strength))
            best = { angle, contrast, recess, strength }
    }
    return best
}

function frame(depth: Sample, light: Sample): Frame | undefined {
    const left = jamb(depth, light, -1)
    const right = jamb(depth, light, 1)
    if (!left || !right) return
    const center = (right.angle - left.angle) / 2
    const width = (left.angle + right.angle) / 2
    const recess = Math.min(left.recess, right.recess)
    if (Math.abs(center) > Math.min(3, 0.35 * width)) return
    const useDepth = recess > 0.2
    if (!useDepth && left.contrast * right.contrast <= 0) return
    const polarity = Math.sign(left.contrast + right.contrast)
    const sides = [-1, 1].map((sign) =>
        median(
            [-10, -6, -2, 2].map((y) => {
                const x = center + sign * (width + 2)
                return depth(x, y) * Math.cos(x * rad) * Math.cos(y * rad)
            }),
        ),
    )
    const distance = (sides[0] + sides[1]) / 2
    if (distance < 0.8 || distance > 7 || Math.max(...sides) > 1.65 * Math.min(...sides)) return

    // A bright strip of floor can resemble a lintel. Only allow a crown
    // below the horizon when the jambs themselves stop below eye level.
    const continues = (x: number) =>
        median(
            [0, 1, 2, 3].map(
                (y) =>
                    polarity * (light(x * (width - 1) + center, y) - light(x * (width + 1) + center, y)),
            ),
        )
    const bottom = useDepth || Math.min(continues(1), continues(-1)) > 16 ? 1 : -7
    const crown = (fraction: number) => {
        const x = center + fraction * width
        let best = useDepth ? 0.15 : 18
        let pitch: number | undefined
        for (let y = bottom; y <= 35; y += 0.5) {
            const edge = useDepth
                ? 1 - depth(x, y + 1.25) / depth(x, y - 1.25)
                : polarity * (light(x, y - 1) - light(x, y + 1))
            if (edge > best) {
                best = edge
                pitch = y
            }
        }
        return pitch
    }
    const peaks = [-0.3, 0, 0.3].map(crown).filter((v): v is number => v !== undefined)
    if (peaks.length < 2) return
    const top = median(peaks)
    if (peaks.filter((y) => Math.abs(y - top) < 0.35 * width + 0.5).length < 2) return
    // A round crown falls away on both sides. A flat lintel stays level.
    const shoulders = [-0.8, 0.8].map(crown)
    const round = shoulders.every((y) => y !== undefined && top - y >= 0.2 * width && top - y < width)
    return { center, width, distance, top, round, recess }
}

export function refineOpening(
    path: Walk,
    source: Sample,
    destination: Sample,
    first: Sample,
    second: Sample,
): Walk {
    const yaw = path.bearing
    const a = frame((x, y) => source(yaw + x, y), first)
    const b = frame((x, y) => destination(yaw + 180 + x, y), second)
    if (!a || !b || Math.max(a.recess, b.recess) < 0.16) return path

    // Solve for a single width and lintel height in both photographs.
    // Monocular depth can assign a different scale to each side.
    const slopeA = Math.tan(a.width * rad)
    const slopeB = Math.tan(b.width * rad)
    const halfWidth = Math.sqrt(a.distance * slopeA * b.distance * slopeB)
    if (halfWidth < 0.16 || halfWidth > 0.85) return path
    const distance = halfWidth / slopeA
    const remaining = halfWidth / slopeB
    const length = distance + remaining
    const riseA = distance * Math.tan(a.top * rad)
    const riseB = remaining * Math.tan(b.top * rad)
    const height = 1 + Math.max(riseA, riseB)
    const startHeight = height - riseA
    const endHeight = height - riseB
    const clearance = (riseA * remaining + riseB * distance) / length
    if (
        clearance < 0.18 ||
        Math.max(startHeight, endHeight) > Math.min(2.3, path.ceiling - 0.1) ||
        height > path.ceiling ||
        length > 18
    )
        return path
    return {
        ...path,
        bearing: wrap(yaw + (a.center + b.center) / 2),
        length,
        duration: Math.round(clamp(860 + length * 44, 960, 1200)),
        startHeight,
        endHeight,
        opening: { distance, halfWidth, height, radius: a.round || b.round ? halfWidth : 0 },
    }
}
