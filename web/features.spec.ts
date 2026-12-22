import assert from 'node:assert/strict'
import { test } from 'node:test'
import { alignFeatures, probeWidth, probeHeight } from './features.ts'

function image(sample: (x: number, y: number) => number): Uint8Array {
    return Uint8Array.from({ length: probeWidth * probeHeight }, (_, i) =>
        sample(
            (i % probeWidth) - (probeWidth - 1) / 2,
            Math.floor(i / probeWidth) - (probeHeight - 1) / 2,
        ),
    )
}

function windowPane(x: number, y: number): number {
    if (x > 27 && x < 43 && y > -14 && y < 11) return 106
    if (Math.abs(x) > 22 || y < -30 || (y > 14 && Math.hypot(x, y - 14) > 22)) return 34
    if (Math.abs(x) < 2 || Math.abs(y - 12) < 2 || Math.abs(y + 18) < 2) return 64
    return x < 0 ? 198 : 240
}

test('a shared frame survives scale, exposure and a partial obstruction in either direction', () => {
    const a = image(windowPane)
    const b = image((x, y) => (x < -44 ? 63 : 10 + 0.66 * windowPane((x - 9) / 0.85, (y + 5) / 0.85)))
    const fit = alignFeatures(a, b)
    assert.ok(fit)
    assert.ok(Math.abs(fit.dx - 9) < 1 && Math.abs(fit.dy + 5) < 1, JSON.stringify(fit))
    assert.ok(Math.abs(fit.scale - 0.85) < 0.04)
    const reverse = alignFeatures(b, a)
    assert.ok(reverse)
    assert.ok(Math.abs(fit.scale * reverse.scale - 1) < 0.05)
    assert.ok(Math.abs(fit.dx * reverse.scale + reverse.dx) < 1)
    assert.ok(Math.abs(fit.dy * reverse.scale + reverse.dy) < 1)
})

test('flat, ambiguous, already aligned and unrelated pairs keep their depth projection', () => {
    const a = image(windowPane)
    assert.equal(alignFeatures(a, a), undefined)
    assert.equal(
        alignFeatures(
            a,
            image(() => 112),
        ),
        undefined,
    )
    const bars = (x: number) => (Math.sin(x * 0.36) > 0 ? 234 : 16)
    assert.equal(
        alignFeatures(
            image(bars),
            image((x) => bars(x + 5)),
        ),
        undefined,
    )
    const other = image((x, y) => (Math.hypot(x - 19, y + 1) < 18 ? 212 : 30))
    assert.equal(alignFeatures(a, other), undefined)
})
