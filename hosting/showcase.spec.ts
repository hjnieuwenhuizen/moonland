import assert from 'node:assert/strict'
import { test } from 'node:test'
import { basename } from 'node:path'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import sharp from 'sharp'
import { exhibits, imageURL, type Variant } from './showcase.ts'
import { wrap } from '../domain/tour.ts'

async function photo(asset: string, size: Variant, width: number, height: number): Promise<string> {
    const bytes = await readFile('hosting/gallery/' + basename(imageURL(asset, size)))
    const meta = await sharp(bytes).metadata()
    assert.deepEqual([meta.format, meta.width, meta.height], ['webp', width, height])
    return createHash('sha256').update(bytes).digest('hex')
}

test('showcase routes use distinct photographs and work in both directions', async () => {
    const photos = new Set<string>()
    assert.ok(exhibits.length >= 3)
    assert.equal(new Set(exhibits.map(({ edition }) => edition.id)).size, exhibits.length)
    for (const { edition, cover, highlight } of exhibits) {
        const { scenes, entry } = edition.tour
        assert.ok(scenes.length >= 3)
        assert.equal(entry, scenes[0].id)
        assert.ok(scenes.some((s) => s.asset === cover))
        if (highlight) assert.ok(scenes.some((s) => s.asset === highlight.asset))
        await photo(cover, 'cover', 1920, 1200)
        for (const [i, scene] of scenes.entries()) {
            assert.match(scene.asset, /^[a-z0-9_]+$/)
            const digest = await photo(scene.asset, 'large', 4096, 2048)
            assert.ok(!photos.has(digest), scene.asset)
            photos.add(digest)
            await photo(scene.asset, 'small', 2048, 1024)
            await photo(scene.asset, 'thumb', 320, 200)
            const neighbors = [scenes[i + 1], scenes[i - 1]].filter(Boolean)
            assert.deepEqual(
                scene.pins.map((pin) => pin.target),
                neighbors.map((s) => ({ kind: 'scene', id: s.id })),
            )
            for (const [j, pin] of scene.pins.entries()) {
                const destination = neighbors[j]
                if (scene.heading === null || destination.heading === null) {
                    assert.match(pin.label, /^Jump to /)
                    continue
                }
                const reverse = destination.pins.find(
                    (p) => p.target.kind === 'scene' && p.target.id === scene.id,
                )!
                assert.ok(Math.abs(wrap(reverse.yaw - pin.yaw - 180)) < 15, scene.title)
            }
        }
        const first = scenes[0]
        assert.ok(Math.abs(wrap(first.start.yaw - first.pins[0].yaw)) <= 10)
        assert.ok(Math.abs(first.start.pitch - first.pins[0].pitch) <= 18)
    }
})
