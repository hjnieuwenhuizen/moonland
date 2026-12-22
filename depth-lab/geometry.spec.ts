import assert from 'node:assert/strict'
import { test } from 'node:test'
import { exhibits } from '../hosting/showcase.ts'
import { calibrate, estimate } from '../web/geometry.ts'

const [first, second] = exhibits[0].edition.tour.scenes

test('relative disparity is scale independent and wraps at the longitude seam', () => {
    const tensor = new Float32Array(1036 * 518).fill(1)
    tensor[259 * 1036] = 0.25
    const a = calibrate(tensor, 0),
        b = calibrate(
            tensor.map((n) => n * 3),
            0,
        )
    assert.equal(a(-180, 0), a(180, 0))
    assert.equal(a(-180, 0), 4 * a(0, 0))
    assert.ok(Math.abs(a(0, 0) - b(0, 0)) < 1e-6)
    assert.throws(() => calibrate(tensor.fill(0), 0))
})

test('a clear opening requires two consistent sightlines and known orientations', () => {
    const flat = () => 3
    const door = (yaw: number, pitch: number) =>
        Math.abs(yaw - 180 * Math.round(yaw / 180)) < 8 && pitch < 14 ? 7 : 3
    assert.equal(estimate(first, second, door, flat)?.opening, undefined)
    assert.equal(estimate(first, { ...second, heading: null }, door, door), undefined)
    const path = estimate(first, second, door, door)!
    assert.ok(path.opening)
    assert.ok(path.opening.distance > 0 && path.opening.distance < path.length)
    assert.ok(path.opening.height > 1)
})

test('a consistent landmark above the horizon drives outdoor scale without using photo IDs', () => {
    const path = estimate(
        first,
        second,
        () => 18,
        (_yaw, pitch) => (pitch > 60 ? 60 : 3),
    )!
    assert.ok(Math.abs(1 + path.length / path.ahead - 6) < 1e-6)
    assert.equal(path.opening, undefined)
})

test('low rooflines bound the scale and distance of an open approach', () => {
    const path = estimate(
        first,
        second,
        (_yaw, pitch) => (pitch >= 4 ? 100 : 7),
        (_yaw, pitch) => (pitch >= 18 ? 100 : 11),
    )!
    assert.ok(path.length < 5)
    assert.ok(1 + path.length / path.ahead <= 2.25)
    assert.ok(path.ahead < 5)
})
