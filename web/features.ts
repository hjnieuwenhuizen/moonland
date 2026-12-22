// Thumbnail coordinates are bottom-up, as returned by WebGL.
const width = 128
const height = 96
export { width as probeWidth, height as probeHeight }
const centerX = (width - 1) / 2
const centerY = (height - 1) / 2

interface Feature {
    x: number
    y: number
    u: number
    v: number
    weight: number
}

interface Edges {
    horizontal: Float32Array
    vertical: Float32Array
    points: Feature[]
    total: number
}

export interface Alignment {
    dx: number
    dy: number
    scale: number
}

function blur(image: Uint8Array): Float32Array {
    const size = width * height
    const smooth = new Float32Array(size)
    for (let i = width + 1; i < size - width - 1; i++) {
        smooth[i] =
            (4 * image[i] +
                2 * (image[i - 1] + image[i + 1] + image[i - width] + image[i + width]) +
                image[i - width - 1] +
                image[i - width + 1] +
                image[i + width - 1] +
                image[i + width + 1]) /
            16
    }
    return smooth
}

// Match signed edge directions, so bright sky and dim interiors can agree
// despite exposure changes. Keep one strong feature per spatial cell.
function edges(image: Uint8Array): Edges {
    const size = width * height
    const horizontal = new Float32Array(size)
    const vertical = new Float32Array(size)
    const smooth = blur(image)
    const points: Feature[] = []
    for (let row = 4; row < height - 4; row += 6) {
        for (let col = 4; col < width - 4; col += 6) {
            let strong = 22
            let point: Feature | undefined
            for (let y = row; y < Math.min(row + 6, height - 4); y++) {
                for (let x = col; x < Math.min(col + 6, width - 4); x++) {
                    const i = y * width + x
                    const dx = smooth[i + 2] - smooth[i - 2]
                    const dy = smooth[i + 2 * width] - smooth[i - 2 * width]
                    const strength = Math.sqrt(dx * dx + dy * dy)
                    const norm = Math.max(18, strength)
                    horizontal[i] = dx / norm
                    vertical[i] = dy / norm
                    if (strength > strong) {
                        const weight = 1 / (1 + ((x - centerX) / 32) ** 2 + ((y - centerY) / 17) ** 2)
                        point = { x: x - centerX, y: y - centerY, u: dx / norm, v: dy / norm, weight }
                        strong = strength
                    }
                }
            }
            if (point) points.push(point)
        }
    }
    return { horizontal, vertical, points, total: points.reduce((n, p) => n + p.weight, 0) }
}

// Parallel edges alone cannot locate a feature along their common axis.
function constrained({ points }: Edges): boolean {
    if (points.length < 10) return false
    let xx = 0,
        yy = 0,
        xy = 0
    for (const { u, v } of points) {
        xx += u * u
        yy += v * v
        xy += u * v
    }
    return xx * yy - xy * xy > 0.035 * points.length ** 2
}

function agreement(a: Edges, b: Edges, dx: number, dy: number, scale: number): number {
    let sum = 0
    for (let i = 0; i < a.points.length; i++) {
        const p = a.points[i]
        const x = Math.round(centerX + p.x * scale + dx)
        const y = Math.round(centerY + p.y * scale + dy)
        if (x < 0 || x >= width || y < 0 || y >= height) continue
        const j = y * width + x
        sum += p.weight * (p.u * b.horizontal[j] + p.v * b.vertical[j])
    }
    return sum
}

// Check contrast over the whole overlap independently of the edge vote.
// Similar outlines around unrelated content are common in interiors.
function correlation(a: Uint8Array, b: Uint8Array, fit: Alignment): number {
    let x = 0,
        y = 0,
        xx = 0,
        yy = 0,
        xy = 0,
        n = 0
    for (let j = 8; j < height - 8; j += 2) {
        for (let i = 8; i < width - 8; i += 2) {
            const u = Math.round((i - centerX) * fit.scale + centerX + fit.dx)
            const v = Math.round((j - centerY) * fit.scale + centerY + fit.dy)
            if (u < 0 || u >= width || v < 0 || v >= height) continue
            const p = a[j * width + i],
                q = b[v * width + u]
            x += p
            y += q
            xx += p * p
            yy += q * q
            xy += p * q
            n++
        }
    }
    return (xy - (x * y) / n) / Math.sqrt(Math.max(1, (xx - (x * x) / n) * (yy - (y * y) / n)))
}

export function alignFeatures(first: Uint8Array, second: Uint8Array): Alignment | undefined {
    const a = edges(first)
    const b = edges(second)
    if (!constrained(a) || !constrained(b)) return
    const identity: Alignment = { dx: 0, dy: 0, scale: 1 }
    let best = identity
    const initial = (agreement(a, b, 0, 0, 1) / a.total + agreement(b, a, 0, 0, 1) / b.total) / 2
    let score = initial
    const search = (dx: number, dy: number, scale: number) => {
        if (scale < 0.65 || scale > 1.4 || Math.abs(dx) > 28 || Math.abs(dy) > 24) return
        const forward = agreement(a, b, dx, dy, scale)
        const reverse = agreement(b, a, -dx / scale, -dy / scale, 1 / scale)
        const quality = (forward / a.total + reverse / b.total) / 2
        // Prefer the fitted path over a large change supported by a few edges.
        const adjusted = quality - 0.22 * Math.abs(Math.log(scale)) - 0.0015 * Math.hypot(dx, dy)
        if (adjusted > score) {
            best = { dx, dy, scale }
            score = adjusted
        }
    }
    // Search a coarse grid, then refine only around its strongest peak.
    for (let s = 7; s <= 14; s++) {
        for (let y = -24; y <= 24; y += 4) {
            for (let x = -28; x <= 28; x += 4) search(x, y, s / 10)
        }
    }
    for (const step of [2, 1, 0.5]) {
        const { dx, dy, scale } = best
        for (let s = -2; s <= 2; s++) {
            for (let y = -2; y <= 2; y++) {
                for (let x = -2; x <= 2; x++)
                    search(dx + x * step, dy + y * step, scale + s * step * 0.025)
            }
        }
    }
    if (score < 0.27 || score - initial < 0.035) return
    // A small shared outline must not outweigh missing detail in one view.
    const { dx, dy, scale } = best
    const forward = agreement(a, b, dx, dy, scale) / a.total
    const reverse = agreement(b, a, -dx / scale, -dy / scale, 1 / scale) / b.total
    if (Math.min(forward, reverse) < 0.4 * Math.max(forward, reverse)) return
    const likeness = correlation(first, second, best)
    if (likeness < 0.6 || likeness < correlation(first, second, identity) + 0.015) return
    return best
}
