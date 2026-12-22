import { createHash, randomUUID } from 'node:crypto'
import { mkdir, writeFile, rename, rm } from 'node:fs/promises'
import { join } from 'node:path'
import sharp from 'sharp'
import type { Layout } from '../domain/tour.ts'
import type { Library } from './store.ts'
import { Problem } from './validation.ts'

sharp.concurrency(1)
sharp.cache({ memory: 32 })
export const maxBytes = 64 * 1024 * 1024
export const checksum = (data: Uint8Array): string => createHash('sha256').update(data).digest('hex')
export function imagePath(root: string, key: string, size: 'thumb' | 'small' | 'large'): string {
    return join(root, 'media', key, size + '.jpg')
}

export async function inspect(bytes: Buffer, layout: Layout) {
    if (bytes.length > maxBytes) throw new Problem(413, 'Images must be under 64 MiB.')
    const file = sharp(bytes, { limitInputPixels: 90_000_000, failOn: 'error' })
    const info = await file.metadata().catch(() => {
        throw new Problem(422, 'Unreadable or oversized image.')
    })
    if (
        !['jpeg', 'png', 'webp'].includes(info.format) ||
        (info.pages ?? 1) !== 1 ||
        (info.orientation ?? 1) !== 1
    )
        throw new Problem(422, 'Choose an upright, single-frame JPEG, PNG or WebP panorama.')
    const { width, height } = info
    if (width < 512 || width !== (layout === 'mono' ? height * 2 : height) || width % 2)
        throw new Problem(422, 'Expected a 2:1 panorama or a 1:1 stereo pair at least 512 px wide.')
    return { width, height }
}

export async function ingest(
    lib: Library,
    owner: string,
    bytes: Buffer,
    layout: Layout,
): Promise<string> {
    const { width } = await inspect(bytes, layout)
    const key = createHash('sha256').update(layout).update(bytes).digest('hex')
    const store = join(lib.root, 'media')
    const temp = join(store, randomUUID())
    const final = join(store, key)
    await mkdir(temp, { recursive: true, mode: 0o700 })
    try {
        await writeFile(join(temp, 'original'), bytes, { mode: 0o600 })
        // Keep both eyes in the original. Only the left eye is delivered to the flat viewer.
        const top = layout === 'top-bottom-right-first' ? width / 2 : 0
        for (const [size, limit] of [
            ['large', 4096],
            ['small', 2048],
            ['thumb', 320],
        ] as const) {
            await sharp(bytes, { limitInputPixels: 90_000_000, failOn: 'error' })
                .extract({ left: 0, top, width, height: width / 2 })
                .resize({ width: limit, withoutEnlargement: true })
                .jpeg({ quality: size === 'thumb' ? 80 : 91 })
                .toFile(join(temp, size + '.jpg'))
        }
        try {
            await rename(temp, final)
        } catch (error) {
            if (!['EEXIST', 'ENOTEMPTY'].includes((error as NodeJS.ErrnoException).code ?? ''))
                throw error
        }
        lib.db.prepare('INSERT OR IGNORE INTO assets VALUES(?,?,?)').run(owner, key, layout)
        return key
    } finally {
        await rm(temp, { recursive: true, force: true })
    }
}
