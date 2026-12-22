import assert from 'node:assert/strict'
import { test } from 'node:test'
import { planWalk, previousWalk } from '../web/walk.ts'
import { fitDemo } from './demo-depth.ts'
import { exhibits } from './showcase.ts'

test('all gallery pins select a precomputed walk without changing the comparison route', async () => {
    let count = 0
    for (const { edition } of exhibits) {
        const original = structuredClone(edition)
        const fitted = await fitDemo(edition, async () => ({
            data: new Float32Array(128 * 64).fill(1),
            light: new Uint8Array(128 * 64),
        }))
        assert.deepEqual(edition, original)
        for (const scene of fitted.tour.scenes) {
            assert.ok(scene.depth)
            for (const pin of scene.pins) {
                const { target } = pin
                assert.equal(target.kind, 'scene')
                const next = fitted.tour.scenes.find((s) => s.id === target.id)!
                assert.ok(pin.walk)
                assert.equal(planWalk(scene, next, pin.yaw), pin.walk)
                assert.notDeepEqual(previousWalk(scene, next, pin.yaw), pin.walk)
                if (scene.heading === null || next.heading === null) {
                    assert.equal(previousWalk(scene, next, pin.yaw), undefined)
                    assert.ok(Number.isFinite(pin.walk.turn))
                    assert.equal(pin.label, '')
                }
                count++
            }
        }
    }
    assert.equal(count, 14)
})

test('a missing model prediction fails packaging instead of silently shipping a standard walk', async () => {
    await assert.rejects(
        fitDemo(exhibits[0].edition, async () => {
            throw Error('Unavailable')
        }),
        /Incomplete depth for sharivka/,
    )
})
