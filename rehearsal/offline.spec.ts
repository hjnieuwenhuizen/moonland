// Isolated rehearsal. Only generated inputs, licensed media and a disposable temp directory.
import { stage as stageLibrary, verify } from '../migration/stage.ts'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdtempSync, readFileSync, writeFileSync, rmSync, mkdirSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { legacySample } from '../prototype/sample.ts'
import { origin, names } from '../prototype/renderer.ts'
import { objectPath, type Asset, type Inventory, type LegacyTour } from '../migration/legacy.ts'
import { plan, resolve, type Plan } from '../migration/plan.ts'

const hash = (data: Uint8Array | string): string => createHash('sha256').update(data).digest('hex')
const bucket = 'sample.invalid'
const alias = (owner: string, id: string) => '/showcase?token=' + owner + '&item=publishedTours&id=' + id

function fixture() {
    const docs: LegacyTour[] = []
    const objects = new Map<string, Asset>()
    const data = new Map<string, Buffer>()
    const photos = names.map((name) =>
        readFileSync(new URL('../prototype/assets/' + name + '-small.jpg', import.meta.url)),
    )
    for (let n = 0; n < 11; n++) {
        const owner = 'synthetic-' + (n % 2),
            id = 'tour-' + n
        for (const [i, bytes] of photos.entries()) {
            const path = [owner, id, names[i] + '.jpg'].join('/')
            objects.set(path, {
                generation: '1',
                digest: hash(bytes),
                layout: 'mono',
                width: 2048,
                height: 1024,
                heading: origin[i],
            })
            data.set(path, bytes)
        }
        for (const branch of ['draft', 'published'] as const) {
            if (branch === 'published' && n >= 8) continue
            const doc = legacySample(branch, owner, id)
            doc.exitBtn = true
            doc.exitURL = 'https://example.invalid/end'
            const view = doc.tourData.views[0]
            view.uri += '?alt=media&token=fixture-only'
            view.buttons.push({
                ...view.buttons[0],
                id: 1,
                actionType: 1,
                action: 'https://example.invalid/details',
            })
            if (n < 2)
                view.buttons.push({
                    ...view.buttons[0],
                    id: 2,
                    actionType: 2,
                    action: 'tour-' + (n + 2),
                })
            docs.push(doc)
        }
    }
    // Intentional surplus. All inventory paths must survive, including unknown file types.
    for (let i = 0; i < 91; i++) {
        const path = 'synthetic-0/tour-0/extra-' + i + '.bin'
        const bytes = Buffer.from('unreferenced fixture ' + i)
        objects.set(path, {
            generation: '1',
            digest: hash(bytes),
            width: 0,
            height: 0,
        })
        data.set(path, bytes)
    }
    return { docs, inventory: { bucket, objects }, data }
}
function put(path: string, bytes: Buffer): boolean {
    if (existsSync(path)) {
        assert.equal(hash(readFileSync(path)), hash(bytes), 'immutable write conflict')
        return false
    }
    mkdirSync(dirname(path), { recursive: true, mode: 0o700 })
    writeFileSync(path, bytes, { flag: 'wx', mode: 0o600 })
    return true
}

test('synthetic backup, restore, plan, interrupted staging, replay, promotion and rollback', () => {
    const root = mkdtempSync(join(tmpdir(), 'moonland-fixture-'))
    try {
        const { docs, inventory, data } = fixture()
        const backup = join(root, 'backup'),
            restored = join(root, 'restored'),
            target = join(root, 'staged')
        const records = Buffer.from(JSON.stringify({ docs, objects: [...inventory.objects] }))
        put(join(backup, 'records'), records)
        for (const [path, bytes] of data) put(join(backup, path), bytes)
        for (const [name, bytes] of [['records', records] as const, ...data]) {
            put(join(restored, name), readFileSync(join(backup, name)))
            assert.equal(hash(readFileSync(join(restored, name))), hash(bytes))
        }
        const copy = JSON.parse(readFileSync(join(restored, 'records'), 'utf8'))
        const index: Inventory = { bucket, objects: new Map(copy.objects) }
        const dry = plan(copy.docs, index)
        assert.equal(existsSync(target), false)
        assert.deepEqual(dry.blockers, [])
        assert.equal(dry.versions.size, 19)
        assert.equal(dry.objects.size, 113)
        assert.equal(dry.orphans.length, 91)
        assert.equal([...dry.versions.values()].filter((v) => v.branch === 'draft').length, 11)
        assert.equal(new Set([...dry.versions.values()].map((v) => v.owner + '/' + v.id)).size, 11)
        const publication = dry.versions.get('synthetic-0/tour-0/published')!
        const draft = dry.versions.get('synthetic-0/tour-0/draft')!
        assert.equal(publication.entry, 'scene-0')
        assert.equal(publication.current, 'scene-1')
        assert.equal(publication.scenes[1].title, 'Sea Lookout')
        assert.equal(draft.scenes[1].title, 'Overlook')
        assert.equal(publication.exitURL, docs[1].exitURL)
        assert.equal(publication.exitBtn, true)
        assert.equal(publication.scenes[0].pins[1].destination, 'https://example.invalid/details')
        assert.equal(publication.scenes[0].pins[2].destination, 'tour-2')
        assert.equal(publication.scenes[0].pins[0].destination, 'scene-1')
        assert.equal(publication.scenes[0].asset?.layout, 'mono')
        assert.equal(publication.scenes[0].format, '3DTB')
        assert.ok(Math.abs(draft.scenes[0].pins[0].pose!.yaw + 12) < 0.1)
        assert.ok(Math.abs(draft.scenes[1].pins[0].pose!.pitch + 6) < 0.1)
        assert.ok(Math.abs(draft.scenes[1].pins[0].pose!.yaw - 180) < 0.2)
        assert.ok(!JSON.stringify([...dry.versions]).includes('fixture-only'))
        function stage(p: Plan, limit = Infinity): number {
            assert.deepEqual(p.blockers, [])
            let count = 0
            for (const [path, asset] of p.objects) {
                const bytes = readFileSync(join(restored, path))
                assert.equal(hash(bytes), asset.digest)
                if (put(join(target, 'files', hash(path + '@' + asset.generation)), bytes)) count++
                if (count >= limit) return count
            }
            for (const [key, v] of p.versions) {
                if (put(join(target, 'versions', hash(key)), Buffer.from(JSON.stringify(v)))) count++
            }
            return count
        }
        assert.equal(stage(dry, 7), 7)
        assert.equal(stage(plan(copy.docs, index)), 125)
        assert.equal(stage(plan(copy.docs, index)), 0)
        const changed = structuredClone(copy.docs)
        changed[0].title = 'newer edit'
        assert.throws(() => stage(plan(changed, index)), /immutable write conflict/)
        let active: Plan | undefined
        const url = alias('synthetic-0', 'tour-0')
        assert.equal(resolve(active, url), undefined)
        active = dry
        for (const v of docs.filter((doc) => doc.branch === 'draft')) {
            const expected = [v.owner, v.id, 'published'].join('/')
            assert.equal(
                resolve(active, alias(v.owner, v.id)),
                dry.versions.has(expected) ? expected : undefined,
            )
        }
        for (const bad of [
            url.replace('publishedTours', 'unPublishedTours'),
            url + '&item=publishedTours',
            url + '&override=true',
            url + '&id=other',
            url.replace('synthetic-0', 'synthetic-1'),
        ])
            assert.equal(resolve(active, bad), undefined)
        active = undefined
        assert.equal(resolve(active, url), undefined)
        console.log(
            'SYNTHETIC ONLY | 11 drafts + 8 publications | 113 files restored, 91 deliberately unreferenced | 0 replay writes | returned to maintenance',
        )
    } finally {
        rmSync(root, { recursive: true, force: true })
    }
})
test('quarantine uncertain sources and reject arbitrary media references', () => {
    const { docs, inventory } = fixture()
    const view = docs[0].tourData.views[0]
    const base = view.uri.split('/o/')[0] + '/o/'
    for (const uri of [
        'https://example.invalid/a',
        view.uri.replace(bucket, 'other.invalid'),
        base + 'synthetic-0%2Ftour-0%2F..',
        base + 'synthetic-0%2Ftour-0%2F%252F',
        base + '%ZZ',
        view.uri.replace('synthetic-0', 'synthetic-1'),
    ])
        assert.equal(objectPath(uri, bucket, 'synthetic-0', 'tour-0'), undefined)
    inventory.objects.delete('synthetic-0/tour-0/deck.jpg')
    delete inventory.objects.get('synthetic-0/tour-0/overlook.jpg')!.layout
    docs[0].tourData.views[1].id = 0
    docs[0].tourData.startView = 5
    view.buttons[1].action = 'javascript:invalid'
    view.buttons[2].action = 'tour-1'
    const p = plan(docs, inventory)
    const errors = p.blockers.flatMap((b) => b.reasons)
    for (const issue of [
        'missing object',
        'inspect image layout',
        'ambiguous scene target',
        'duplicate scene ID',
        'missing view index',
        'unresolved action',
        'missing linked tour in same branch',
    ])
        assert.ok(errors.includes(issue), issue)
    assert.equal(resolve(p, alias('synthetic-0', 'tour-0')), undefined)
})

test('restore a full-sized synthetic inventory into the Meridian library', async () => {
    const root = mkdtempSync(join(tmpdir(), 'meridian-inventory-'))
    try {
        const source = join(root, 'source')
        const vault = join(root, 'vault')
        mkdirSync(vault, { mode: 0o700 })
        const { docs, inventory, data } = fixture()
        const objects = [...inventory.objects].map(([path, meta]) => ({ path, ...meta }))
        for (const [path, bytes] of data) put(join(source, inventory.objects.get(path)!.digest), bytes)
        for (const doc of docs)
            for (const view of doc.tourData.views) Object.assign(view, { start: { yaw: 0, pitch: 0 } })
        put(
            join(source, 'inventory.json'),
            Buffer.from(JSON.stringify({ bucket, documents: docs, objects })),
        )
        const counts = { drafts: 11, published: 8, objects: 113 }
        await assert.rejects(stageLibrary(source, vault, { ...counts, objects: 112 }), /expected/)
        const directory = await stageLibrary(source, vault, counts)
        await verify(directory)
        const report = JSON.parse(readFileSync(join(directory, 'review.json'), 'utf8'))
        assert.equal(report.versions.length, 19)
        assert.equal(report.orphans.length, 91)
        assert.equal(
            report.versions[1].currentUrl,
            'http://127.0.0.1:4193/t/synthetic-0/tour-0?view=view-1',
        )
        for (const item of objects) {
            assert.equal(hash(readFileSync(join(directory, 'backup', item.digest))), item.digest)
        }
    } finally {
        rmSync(root, { recursive: true, force: true })
    }
})
