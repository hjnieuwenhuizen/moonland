import assert from 'node:assert/strict'
import { test } from 'node:test'
import { depthCharacters, depthHeight, depthWidth, wrap, type Tour } from '../domain/tour.ts'
import { validate } from '../server/validation.ts'
import { exhibits } from '../hosting/showcase.ts'
import { encodeDepth, fitChanges, type Prediction } from './depth.ts'
import { planWalk } from './walk.ts'

function fixture(): Tour {
    const tour = structuredClone(exhibits[0].edition.tour)
    tour.scenes = tour.scenes.slice(0, 2)
    for (const [i, scene] of tour.scenes.entries()) {
        scene.heading = null
        scene.asset = String(i).repeat(64)
        scene.pins = [scene.pins.at(-1)!]
        scene.pins[0].yaw = i === 0 ? 178 : 32
    }
    return validate(tour)
}

const predict = async (): Promise<Prediction> => ({
    data: new Float32Array(128 * 64).fill(1),
    light: new Uint8Array(128 * 64),
})

test('two unaligned pins preserve gaze across the seam and survive manifest serialization', async () => {
    const tour = fixture()
    const result = await fitChanges(tour, tour, predict, true)
    assert.equal(result.fitted, 2)
    const [a, b] = validate(JSON.parse(JSON.stringify(result.tour))).scenes
    const path = planWalk(a, b, 178)!
    const back = planWalk(b, a, 32)!
    assert.equal(path.turn, 34)
    assert.equal(back.turn, -34)
    assert.equal(wrap(path.bearing + path.turn + 180), back.bearing)
    assert.equal(path.length, back.length)
    assert.equal(tour.scenes[0].pins[0].walk, undefined)
    assert.equal(JSON.stringify(result.tour).includes('light'), false)
    const invalid = structuredClone(result.tour)
    invalid.scenes[0].pins[0].walk!.duration = 99999
    assert.throws(() => validate(invalid))
})

test('movement is refitted on reposition, kept on rename, dropped on failure and retried on publish', async () => {
    const tour = fixture()
    const { tour: draft } = await fitChanges(tour, tour, predict, true)
    const renamed = await fitChanges(draft, { ...draft, title: 'New title' }, predict)
    assert.equal(renamed.fitted, 0)
    assert.deepEqual(renamed.tour.scenes, draft.scenes)
    const moved = structuredClone(draft)
    moved.scenes[1].pins[0].yaw = 0
    let attempts = 0
    const result = await fitChanges(draft, moved, async () => {
        attempts++
        throw Error('Offline')
    })
    assert.equal(attempts, 1)
    assert.equal(result.skipped, 2)
    assert.ok(result.tour.scenes.every((s) => !s.pins[0].walk))
    const retry = await fitChanges(result.tour, result.tour, predict, true)
    assert.equal(retry.fitted, 2)
    assert.equal(retry.tour.scenes[0].pins[0].walk!.turn, 2)
})

test('one-way links retain authored arrival, and external links never carry geometry', async () => {
    const tour = fixture()
    const { tour: draft } = await fitChanges(tour, tour, predict, true)
    const next = structuredClone(draft)
    next.scenes[1].pins[0].target = { kind: 'url', url: 'https://example.com/' }
    const result = await fitChanges(draft, next, predict)
    assert.equal(result.fitted, 1)
    const [a, b] = result.tour.scenes
    assert.equal(b.pins[0].walk, undefined)
    assert.equal(a.pins[0].walk!.turn, undefined)
    assert.equal(a.pins[0].walk!.opening, undefined)
})

test('a zero-degree reciprocal turn is distinct from an unknown heading', async () => {
    const tour = fixture()
    tour.scenes[1].pins[0].yaw = -2
    const { tour: draft } = await fitChanges(tour, tour, predict, true)
    for (const scene of draft.scenes) assert.equal(Math.abs(scene.pins[0].walk!.turn!), 0)
})

test('limited manifest space preserves the tour without splitting a reciprocal pair', async () => {
    const tour = fixture()
    tour.title = 'The house · 大廳'
    const bytes = new TextEncoder().encode(JSON.stringify(tour)).length
    const result = await fitChanges(tour, tour, predict, true, bytes + 250)
    assert.equal(result.skipped, 2)
    assert.deepEqual(result.tour, tour)
    const fitted = await fitChanges(tour, tour, predict, true, bytes + 1000)
    assert.equal(fitted.fitted, 2)
})

test('explicit refit replaces both directions and leaves the source revision untouched', async () => {
    const tour = fixture()
    const { tour: draft } = await fitChanges(tour, tour, predict, true)
    const [a, b] = draft.scenes
    a.pins[0].walk!.duration = 1111
    b.pins[0].walk!.duration = 1111
    const result = await fitChanges(draft, draft, predict, { from: b.id, to: a.id })
    assert.equal(result.fitted, 2)
    for (const scene of result.tour.scenes) assert.notEqual(scene.pins[0].walk!.duration, 1111)
    assert.equal(a.pins[0].walk!.duration, 1111)
})

test('compact grids preserve native longitude, depth order and relative scale across the seam', () => {
    const data = new Float32Array(504 * 252).fill(1)
    for (let y = 100; y < 152; y++) {
        for (let x = 0; x < 504; x++) data[y * 504 + x] = x < 16 || x >= 488 ? 1 : 0.125
    }
    const grid = encodeDepth(data)
    assert.equal(grid.length, depthCharacters)
    assert.equal(encodeDepth(data.map((v) => v * 4)), grid)
    const pixels = Buffer.from(grid, 'base64')
    assert.equal(pixels.length, depthHeight * depthWidth)
    const row = (depthHeight / 2) * depthWidth
    const inverse = (x: number) => 2 * (pixels[row + x] / 255) ** 2
    assert.equal(inverse(0), inverse(depthWidth - 1))
    assert.ok(Math.abs(inverse(0) / inverse(depthWidth / 2) - 8) < 0.2)
})

test('grid pairs survive validation, yield to author edits and fall back on asset replacement', async () => {
    const tour = fixture()
    const { tour: fitted } = await fitChanges(tour, tour, predict, true)
    assert.deepEqual(validate(JSON.parse(JSON.stringify(fitted))), JSON.parse(JSON.stringify(fitted)))
    assert.ok(fitted.scenes.every((s) => s.depth?.length === depthCharacters))
    for (const depth of ['short', '!'.repeat(depthCharacters)]) {
        const invalid = structuredClone(fitted)
        invalid.scenes[0].depth = depth
        assert.throws(() => validate(invalid))
    }
    const limit = new TextEncoder().encode(JSON.stringify(fitted)).length
    const changed = { ...fitted, title: fitted.title + '大' }
    const result = await fitChanges(fitted, changed, predict, false, limit)
    assert.equal(result.tour.title, changed.title)
    assert.ok(result.tour.scenes.every((s) => !s.depth && s.pins[0].walk))
    const replaced = structuredClone(fitted)
    replaced.scenes[0].asset = 'c'.repeat(64)
    const offline = await fitChanges(fitted, replaced, async () => {
        throw Error('Offline')
    })
    assert.ok(offline.tour.scenes.every((s) => !s.depth && !s.pins[0].walk))
    const refit = await fitChanges(result.tour, result.tour, predict, {
        from: fitted.scenes[0].id,
        to: fitted.scenes[1].id,
    })
    assert.deepEqual(refit.tour, changed)
})
