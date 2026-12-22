import 'fake-indexeddb/auto'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { Edition } from '../domain/tour.ts'

const sample: Edition = {
    owner: 'local',
    id: 'sundowner',
    revision: 1,
    tour: {
        title: 'Sundowner',
        entry: 'deck',
        description: '',
        exit: '',
        scenes: [
            {
                id: 'deck',
                asset: 'a'.repeat(64),
                title: 'Deck',
                layout: 'mono',
                heading: 0,
                start: { yaw: 0, pitch: 0 },
                pins: [],
            },
        ],
    },
}

async function open(path: string): Promise<typeof import('./device.ts')> {
    Object.assign(globalThis, { SUNDOWNER: sample, location: new URL(path, 'https://example.invalid') })
    return import('./device.ts?route=' + encodeURIComponent(path))
}

test('device publication advances independently of the draft and public example', async () => {
    const editor = await open('/meridian/edit/sundowner')
    const viewer = await open('/meridian/view/sundowner')
    const example = await open('/meridian/')
    const { tour } = await editor.library.read()
    assert.equal(viewer.studio, false)
    assert.equal(editor.studio, true)
    assert.equal(editor.previewLink, 'https://example.invalid/meridian/view/sundowner')
    const draft = await editor.library.save(1, { ...tour, title: 'Private' })
    await assert.rejects(editor.library.save(1, tour), /changed/)
    assert.equal((await viewer.library.read()).tour.title, 'Sundowner')
    await editor.library.publish(draft.revision)
    assert.equal((await viewer.library.read()).tour.title, 'Private')
    assert.equal((await example.library.read()).tour.title, 'Sundowner')
    const empty = await editor.library.create('New tour')
    const unpublished = await open('/meridian/view/' + empty.id)
    await assert.rejects(unpublished.library.read(), /unavailable/)
})
