import { test } from 'node:test'
import assert from 'node:assert/strict'
import { wrap } from '../domain/tour.ts'
import { exhibits } from '../hosting/showcase.ts'
import { eyePosition, planWalk } from './walk.ts'

const close = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-8, `${a} differs from ${b}`)

test('walks preserve capture positions and pass through the opening in either direction', () => {
    let openings = 0
    for (const { edition } of exhibits) {
        const scenes = edition.tour.scenes
        for (let i = 1; i < scenes.length; i++) {
            const a = scenes[i - 1]
            const b = scenes[i]
            if (a.heading === null || b.heading === null) continue
            const forward = planWalk(a, b, a.pins[0].yaw)!
            const back = planWalk(b, a, b.pins.at(-1)!.yaw)!
            assert.ok(forward.length > 0)
            assert.ok(forward.duration >= 700 && forward.duration <= 1200)
            assert.deepEqual(eyePosition(forward, 0), [0, forward.startHeight, 0])
            const [endX, endY, endZ] = eyePosition(forward, 1)
            close(endX, 0)
            close(endY, forward.endHeight)
            close(endZ, forward.length)
            if (forward.opening) {
                openings++
                close(wrap(forward.bearing - back.bearing - 180), 0)
                const { distance, halfWidth, height, radius } = forward.opening
                close(distance + back.opening!.distance, forward.length)
                close(forward.opening.exposureStops ?? 0, -(back.opening!.exposureStops ?? 0))
                const [x, y] = eyePosition(forward, distance / forward.length)
                assert.ok(Math.abs(x) < halfWidth && y > 0 && y < height)
                assert.ok(Math.hypot(x, Math.max(0, y - height + radius)) < halfWidth)
            }
            for (let step = 0; step <= 100; step++) {
                const t = step / 100
                const [x, y, z] = eyePosition(forward, t)
                const [rx, ry, rz] = eyePosition(back, 1 - t)
                const [lateral] = eyePosition(forward, t, true)
                close(lateral, -eyePosition(back, 1 - t, true)[0])
                assert.ok(Math.abs(lateral) < 0.036)
                if (step === 25) assert.ok(Math.abs(lateral) > Math.abs(x))
                close(x, -rx)
                close(y, ry)
                close(z + rz, forward.length)
                assert.ok(Math.abs(x) < forward.halfWidth && y > 0 && y < forward.ceiling)
            }
        }
    }
    assert.equal(openings, 3)
})

test('custom photos follow the selected bearing and never inherit sample geometry by scene ID', () => {
    const [a, b] = exhibits[0].edition.tour.scenes
    const path = planWalk({ ...a, asset: 'a'.repeat(64) }, { ...b, asset: 'b'.repeat(64) }, -179)!
    assert.equal(path.bearing, -179)
    assert.equal(path.opening, undefined)
})

test('an unknown heading on either side keeps the authored arrival fallback', () => {
    const [a, b] = exhibits[0].edition.tour.scenes
    assert.equal(planWalk({ ...a, heading: null }, b, 0), undefined)
    assert.equal(planWalk(a, { ...b, heading: null }, 0), undefined)
})
