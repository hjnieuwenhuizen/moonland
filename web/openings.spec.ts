import assert from 'node:assert/strict'
import { test } from 'node:test'
import { wrap } from '../domain/tour.ts'
import { fitPath } from './geometry.ts'
import { luminance, refineOpening } from './openings.ts'
import { eyePosition, reverse, thresholdProgress } from './walk.ts'

const wall = () => 4
const plain = () => 125
const pin = { yaw: 0, pitch: -8 }
const path = fitPath(pin, undefined, wall, wall)

function passage(rounded: boolean) {
    // One map sees a flat wall. Only image contrast reveals the narrow side.
    const inside = (x: number, y: number, width: number) => {
        if (Math.abs(x) >= width) return false
        const drop = rounded ? width - Math.sqrt(width ** 2 - x ** 2) : 0
        return y < 1.5 * width - drop
    }
    return refineOpening(
        path,
        wall,
        (yaw, pitch) => (inside(wrap(yaw - 180), pitch, 10) ? 7 : 2),
        (x, y) => (inside(x, y, 5) ? 12 : 140),
        plain,
    )
}

test('a narrow opening can be recovered from contrast with a recess on the other side', () => {
    const door = passage(false)
    const arch = passage(true)
    assert.ok(door.opening)
    assert.equal(door.opening.radius, 0)
    assert.ok(arch.opening)
    assert.equal(arch.opening.radius, arch.opening.halfWidth)
    for (const step of [door, arch]) {
        const frame = step.opening!
        const crossing = frame.distance / step.length
        assert.ok(crossing > 0.6 && crossing < 0.75)
        const [x, y] = eyePosition(step, crossing)
        assert.ok(Math.abs(x) < frame.halfWidth && y < frame.height - 0.1)
    }
})

test('a painted rectangle, a single jamb and a sky horizon cannot invent an opening', () => {
    const paint = (x: number, y: number) => (Math.abs(x) < 6 && y < 12 ? 15 : 190)
    const deep = (x: number, y: number) => (Math.abs(wrap(x - 180)) < 9 && y < 15 ? 8 : 2)
    assert.equal(refineOpening(path, wall, wall, paint, paint), path)
    assert.equal(
        refineOpening(path, wall, deep, (x) => (x > 4 ? 150 : 10), plain),
        path,
    )
    assert.equal(
        refineOpening(path, wall, deep, (_x, y) => (y > 3 ? 230 : 10), plain),
        path,
    )
})

test('threshold motion slows without reversing, moving the crossing, or changing open walks', () => {
    const forward = passage(true)
    const back = reverse(forward)
    const crossing = forward.opening!.distance / forward.length
    assert.equal(thresholdProgress(forward, crossing), crossing)
    assert.ok(thresholdProgress(forward, crossing + 0.01) - crossing < 0.008)
    let previous = -1
    for (let i = 0; i <= 100; i++) {
        const t = i / 100
        const z = thresholdProgress(forward, t)
        assert.ok(z > previous && z >= 0 && z <= 1)
        assert.ok(Math.abs(z + thresholdProgress(back, 1 - t) - 1) < 1e-8)
        assert.equal(thresholdProgress(path, t), t)
        previous = z
    }
})

test('frame sampling crosses the panorama seam', () => {
    const pixels = new Uint8Array(360 * 180)
    pixels[90 * 360] = 224
    pixels[90 * 360 + 359] = 72
    const read = luminance(pixels, 179)
    assert.equal(read(0, 0), 72)
    assert.equal(read(1, 0), 224)
})
