import { openDB, type DBSchema, type IDBPDatabase } from 'idb'
import type { Edition, Layout, Listing, Tour } from '../domain/tour.ts'
import { validate } from '../server/validation.ts'
import { processImage } from './images.ts'

// Injected from a freshly seeded library. No existing user library enters the release.
declare const SUNDOWNER: Edition
const sample = SUNDOWNER
const assets = new Set(sample.tour.scenes.map((scene) => scene.asset))
const previews = new Map<string, string>()
const [, section, mode, requested] = location.pathname.split('/')
export const browserOnly = true
export const review = null
export const studio = section === 'meridian' && mode === 'edit'
export const owner = 'local'
export const id = requested || sample.id
const demo = !studio && mode !== 'view'
export const tourPath = (_owner: string, key: string): string =>
    '/meridian/' + (studio ? 'edit' : 'view') + '/' + encodeURIComponent(key)
export const previewLink = location.origin + '/meridian/view/' + encodeURIComponent(id)

interface RecordPair {
    draft: Edition
    live: Edition | null
}
interface MeridianDB extends DBSchema {
    tours: { key: string; value: RecordPair }
    images: { key: string; value: Blob }
}

async function connect(): Promise<IDBPDatabase<MeridianDB>> {
    const db = await openDB<MeridianDB>('moonland-meridian-device', 1, {
        upgrade(db) {
            db.createObjectStore('images')
            db.createObjectStore('tours').add({ draft: sample, live: sample }, sample.id)
        },
    })
    return db
}

let local: ReturnType<typeof connect> | undefined
const database = () => (local ??= connect())
const sampleImage = (asset: string, size: string) => '/meridian/photos/' + asset + '-' + size + '.jpg'
export const thumbnail = (asset: string): string => previews.get(asset) ?? sampleImage(asset, 'thumb')

export async function media(asset: string, size: 'large' | 'small', signal: AbortSignal): Promise<Blob> {
    if (assets.has(asset)) {
        const response = await fetch(sampleImage(asset, size), { signal })
        if (response.ok) return response.blob()
    } else {
        const blob = await (await database()).get('images', asset + size)
        if (blob) return blob
    }
    throw Error('Image unavailable.')
}

async function read(): Promise<Edition> {
    if (demo) return sample
    const db = await database()
    const record = await db.get('tours', id)
    const edition = studio ? record?.draft : record?.live
    if (!edition) throw Error('Tour unavailable in this browser. Open the link where you published it.')
    for (const { asset } of edition.tour.scenes) {
        if (assets.has(asset) || previews.has(asset)) continue
        const thumb = await db.get('images', asset + 'thumb')
        if (thumb) previews.set(asset, URL.createObjectURL(thumb))
    }
    return edition
}

async function list(): Promise<Listing[]> {
    const records = await (await database()).getAll('tours')
    return records.map(({ draft, live }) => ({
        owner,
        id: draft.id,
        title: draft.tour.title,
        count: draft.tour.scenes.length,
        revision: draft.revision,
        live: live?.revision ?? null,
    }))
}

async function create(title: string): Promise<Edition> {
    const tour = validate({ title, entry: null, scenes: [], description: '', exit: '' })
    const draft = { owner, id: crypto.randomUUID(), revision: 1, tour }
    await (await database()).add('tours', { draft, live: null }, draft.id)
    return draft
}

// Compare and write inside one transaction so two tabs cannot silently overwrite each other.
async function change(revision: number, next?: Tour): Promise<Edition> {
    const db = await database()
    const tx = db.transaction('tours', 'readwrite')
    const row = await tx.store.get(id)
    if (!row || row.draft.revision !== revision)
        throw Error('The draft changed. Reload before saving again.')
    const draft = next ? { owner, id, revision: revision + 1, tour: validate(next) } : row.draft
    if (!next && !draft.tour.entry) throw Error('Add a panorama before publishing.')
    for (const scene of draft.tour.scenes) {
        for (const { target } of scene.pins) {
            if (target.kind !== 'tour') continue
            const linked = await tx.store.get(target.id)
            if (!linked || target.id === id) throw Error('Choose another tour.')
            if (!next && !linked.live) throw Error('Publish linked tours first.')
        }
    }
    await tx.store.put({ draft, live: next ? row.live : draft }, id)
    await tx.done
    return draft
}

async function upload(file: File, layout: Layout): Promise<{ asset: string }> {
    const images = await processImage(file, layout)
    const asset = crypto.randomUUID().replaceAll('-', '') + crypto.randomUUID().replaceAll('-', '')
    const db = await database()
    const tx = db.transaction('images', 'readwrite')
    try {
        await Promise.all([
            ...Object.entries(images).map(([size, blob]) => tx.store.put(blob, asset + size)),
            tx.done,
        ])
    } catch {
        throw Error('Could not store this image. Check the available browser space.')
    }
    previews.set(asset, URL.createObjectURL(images.thumb))
    return { asset }
}
export const library: typeof import('../web/api.ts').library = {
    read,
    list,
    create,
    upload,
    save: (revision, tour) => change(revision, tour),
    publish: (revision) => change(revision),
}
