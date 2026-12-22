import assert from 'node:assert/strict'
import { once } from 'node:events'
import type { Server } from 'node:http'
import { copyFile, mkdtemp, mkdir, rm, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { application } from '../server/http.ts'
import { Library } from '../server/store.ts'
import { audit } from './inventory.ts'
import { stage, verify } from './stage.ts'
import { sample } from './sample.ts'
import type { Edition, Tour } from '../domain/tour.ts'

async function listen(server: Server): Promise<string> {
    server.listen(0, '127.0.0.1')
    await once(server, 'listening')
    const address = server.address()
    assert(address && typeof address === 'object')
    return 'http://127.0.0.1:' + address.port
}
function post(origin: string, path: string, payload: object): Promise<Response> {
    return fetch(origin + path, {
        method: 'POST',
        headers: { Origin: origin, 'X-Meridian': 'studio' },
        body: Buffer.isBuffer(payload) ? new Uint8Array(payload) : JSON.stringify(payload),
    })
}

test('sealed restore, independent review branches and fail-closed replay', async (t) => {
    const root = await mkdtemp(join(tmpdir(), 'meridian-spec-'))
    t.after(() => rm(root, { recursive: true, force: true }))
    const source = join(root, 'source'),
        vault = join(root, 'vault')
    await mkdir(vault, { mode: 0o700 })
    await sample(source)
    const { bundle, summary } = await audit(source)
    assert.deepEqual(summary, {
        drafts: 1,
        published: 1,
        paths: 1,
        objects: 3,
        orphans: 1,
        problems: [],
    })
    const destination = await stage(source, vault)
    assert.equal(await stage(source, vault), destination)
    const storage = join(destination, 'library')
    const database = join(root, 'review.sqlite')
    await copyFile(join(storage, 'library.sqlite'), database)
    const lib = new Library(storage, database)
    const servers = [application(lib, 'review-draft'), application(lib, 'review-live')]
    t.after(() => {
        for (const server of servers) {
            server.close()
            server.closeAllConnections()
        }
        lib.db.close()
    })
    const draft = await listen(servers[0]),
        live = await listen(servers[1])
    const path = '/api/tours/example/sundowner'
    const read = async (origin: string): Promise<Tour> =>
        ((await (await fetch(origin + path)).json()) as Edition).tour
    const working = await read(draft)
    assert.equal(working.scenes[1].title, 'Overlook')
    assert.equal((await read(live)).scenes[1].title, 'Sea Lookout')
    assert.deepEqual(working.scenes[0].start, { yaw: -18, pitch: -4 })
    assert.equal(working.scenes[0].pins[0].target.kind, 'scene')
    assert.equal((await post(draft, '/api/tours', { title: 'Forbidden' })).status, 404)
    const legacy = '/showcase?token=example&item=publishedTours&id=sundowner'
    const redirect = await fetch(draft + legacy, { redirect: 'manual' })
    assert.equal(redirect.headers.get('Location'), 'http://127.0.0.1:4193/t/example/sundowner')
    assert.equal((await fetch(live + legacy.replace('publishedTours', 'tours'))).status, 404)
    await verify(destination)
    await rm(join(source, bundle.objects[1].digest))
    assert((await audit(source)).summary.problems.length)
    await assert.rejects(stage(source, vault), /audit findings/)
    await writeFile(join(destination, 'backup', bundle.objects[0].digest), 'tampered')
    await assert.rejects(verify(destination), /integrity/)
})

test('publishing is atomic and viewer media follow only the published revision', async (t) => {
    const root = await mkdtemp(join(tmpdir(), 'studio-spec-'))
    const lib = new Library(root)
    const studio = application(lib, 'studio'),
        viewer = application(lib, 'viewer')
    t.after(async () => {
        for (const server of [studio, viewer]) {
            server.close()
            server.closeAllConnections()
        }
        lib.db.close()
        await rm(root, { recursive: true, force: true })
    })
    const edit = await listen(studio),
        publicOrigin = await listen(viewer)
    const upload = async (name: string): Promise<string> => {
        const bytes = await readFile(
            new URL('../prototype/assets/' + name + '-small.jpg', import.meta.url),
        )
        const response = await post(edit, '/api/upload?layout=mono', bytes)
        assert.equal(response.status, 200)
        return ((await response.json()) as { asset: string }).asset
    }
    const edition = (await (await post(edit, '/api/tours', { title: 'Test' })).json()) as Edition
    const path = '/api/tours/local/' + edition.id
    const asset = await upload('deck')
    const tour: Tour = {
        ...edition.tour,
        entry: 'first',
        scenes: [
            {
                title: 'Deck',
                id: 'first',
                asset,
                layout: 'mono',
                heading: null,
                start: { yaw: 0, pitch: 0 },
                pins: [],
            },
        ],
    }
    assert.equal((await post(edit, path, { tour, revision: 1 })).status, 200)
    assert.equal((await post(edit, path, { tour, revision: 1 })).status, 409)
    assert.equal((await fetch(publicOrigin + path)).status, 404)
    assert.equal((await post(edit, path + '/publish', { revision: 2 })).status, 200)
    tour.scenes[0].asset = await upload('overlook')
    assert.equal((await post(edit, path, { tour, revision: 2 })).status, 200)
    const served = (await (await fetch(publicOrigin + path)).json()) as Edition
    assert.equal(served.tour.scenes[0].asset, asset)
    const media = publicOrigin + '/media/local/' + edition.id + '/'
    assert.equal((await fetch(media + asset + '/thumb')).status, 200)
    assert.equal((await fetch(media + tour.scenes[0].asset + '/thumb')).status, 404)
    assert.equal((await fetch(publicOrigin + '/api/tours')).status, 404)
    assert.equal((await post(publicOrigin, path + '/publish', { revision: 3 })).status, 404)
})
