import {
    collection,
    doc,
    getDoc,
    getDocs,
    runTransaction,
    writeBatch,
    Bytes,
    type Firestore,
    type DocumentData,
} from 'firebase/firestore/lite'
import {
    cloudManifestBytes,
    type Edition,
    type Listing,
    type Tour,
    type Layout,
} from '../domain/tour.ts'
import { validate } from '../server/validation.ts'
import { processImage } from './images.ts'

const maxFile = 16 * 1024 * 1024
const chunkSize = 512 * 1024
const maxChunks = 32

function snapshot(tour: Tour, revision: number) {
    const manifest = JSON.stringify(validate(tour))
    if (new TextEncoder().encode(manifest).length > cloudManifestBytes)
        throw Error('Tour too large for this workspace.')
    const assets = [...new Set(tour.scenes.map((scene) => scene.asset))]
    return { revision, manifest, assets }
}

function edition(id: string, row?: DocumentData): Edition {
    if (!row) throw Error('This tour is unavailable or no longer shared.')
    return { owner: 'local', id, revision: row.revision, tour: validate(JSON.parse(row.manifest)) }
}

export function cloudStore(db: Firestore, uid: string | null, id: string, sample: Edition) {
    const sampleAssets = new Set(sample.tour.scenes.map((s) => s.asset))
    const previews = new Map<string, string>()
    const draftRef = (key: string) => doc(db, 'meridianAccounts', uid!, 'tours', key)
    const publicRef = (key: string) => doc(db, 'meridianPublic', key)
    const piece = (asset: string, size: string, index: number) =>
        doc(db, 'meridianKeys', id, 'images', asset, 'parts', size + '-' + index)

    async function list(): Promise<Listing[]> {
        const rows = await getDocs(collection(db, 'meridianAccounts', uid!, 'tours'))
        return rows.docs.map((row) => {
            const { tour, revision } = edition(row.id, row.data())
            return {
                id: row.id,
                owner: 'local',
                revision,
                title: tour.title,
                count: tour.scenes.length,
                live: row.data().live,
            }
        })
    }

    async function create(title: string, initial?: Tour): Promise<Edition> {
        const key = crypto.randomUUID()
        const tour = initial ?? { title, entry: null, description: '', exit: '', scenes: [] }
        const row = { ...snapshot(tour, 1), live: null }
        const batch = writeBatch(db)
        batch.set(doc(db, 'meridianKeys', key), { uid })
        batch.set(draftRef(key), row)
        await batch.commit()
        return edition(key, row)
    }

    async function change(
        revision: number,
        operation: 'save' | 'publish' | 'unpublish',
        next?: Tour,
    ): Promise<Edition> {
        return runTransaction(db, async (tx) => {
            const ref = draftRef(id)
            const current = (await tx.get(ref)).data()
            if (!current || current.revision !== revision)
                throw Error('Draft changed. Reload before editing again.')
            const draft = edition(id, current)
            if (operation === 'save' && next) {
                const update = snapshot(next, revision + 1)
                tx.set(ref, { ...update, live: current.live })
                return edition(id, update)
            }
            if (operation === 'unpublish') {
                tx.delete(publicRef(id))
                tx.update(ref, { live: null })
                return draft
            }
            if (!draft.tour.entry) throw Error('Add an opening scene first.')
            const links = new Set(
                draft.tour.scenes.flatMap((s) =>
                    s.pins.flatMap((p) => (p.target.kind === 'tour' ? [p.target.id] : [])),
                ),
            )
            for (const target of links) {
                if (target === id || !(await tx.get(publicRef(target))).exists())
                    throw Error('Publish linked tours first.')
            }
            tx.set(publicRef(id), snapshot(draft.tour, revision))
            tx.update(ref, { live: revision })
            return draft
        })
    }

    async function image(
        asset: string,
        size: 'thumb' | 'small' | 'large',
        signal?: AbortSignal,
    ): Promise<Blob> {
        if (sampleAssets.has(asset)) {
            const response = await fetch('/meridian/photos/' + asset + '-' + size + '.jpg', { signal })
            if (!response.ok) throw Error('Sample image unavailable.')
            return response.blob()
        }
        const data: BlobPart[] = []
        let count = 1
        for (let i = 0; i < count; i++) {
            signal?.throwIfAborted()
            const row = (await getDoc(piece(asset, size, i))).data()
            if (
                !row ||
                !Number.isInteger(row.count) ||
                row.count < 1 ||
                row.count > maxChunks ||
                (i && row.count !== count)
            )
                throw Error('Incomplete image.')
            count = row.count
            data.push(new Uint8Array(row.bytes.toUint8Array()))
        }
        return new Blob(data, { type: 'image/jpeg' })
    }

    async function read(): Promise<Edition> {
        const item = edition(id, (await getDoc(uid ? draftRef(id) : publicRef(id))).data())
        for (const { asset } of item.tour.scenes) {
            if (previews.has(asset) || sampleAssets.has(asset)) continue
            previews.set(asset, URL.createObjectURL(await image(asset, 'thumb')))
        }
        return item
    }

    // Each part is immutable. Only complete uploads are attached to the saved revision.
    async function upload(file: File, layout: Layout): Promise<{ asset: string }> {
        if (file.size > maxFile) throw Error('The cloud studio accepts up to 16 MiB per image.')
        const images = await processImage(file, layout)
        const asset = crypto.randomUUID().replaceAll('-', '') + crypto.randomUUID().replaceAll('-', '')
        for (const [size, blob] of Object.entries(images)) {
            const count = Math.ceil(blob.size / chunkSize)
            if (count > maxChunks) throw Error('Image exceeds the cloud size limit.')
            for (let start = 0; start < count; start += 6) {
                const batch = writeBatch(db)
                for (let i = start; i < Math.min(start + 6, count); i++) {
                    const part = await blob.slice(i * chunkSize, (i + 1) * chunkSize).arrayBuffer()
                    batch.set(piece(asset, size, i), {
                        count,
                        bytes: Bytes.fromUint8Array(new Uint8Array(part)),
                    })
                }
                await batch.commit()
            }
        }
        previews.set(asset, URL.createObjectURL(images.thumb))
        return { asset }
    }

    return {
        list,
        create,
        read,
        upload,
        thumbnail: (asset: string) => previews.get(asset) ?? '/meridian/photos/' + asset + '-thumb.jpg',
        media: image,
        save: (revision: number, tour: Tour) => change(revision, 'save', tour),
        publish: (revision: number) => change(revision, 'publish'),
        unpublish: (revision: number) => change(revision, 'unpublish'),
    }
}
