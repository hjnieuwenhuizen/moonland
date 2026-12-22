import { randomUUID } from 'node:crypto'
import { mkdir, readFile, readdir, rename, rm, writeFile, lstat, realpath } from 'node:fs/promises'
import { join, dirname, basename } from 'node:path'
import { tourPath, wrap, type Tour, type Destination } from '../domain/tour.ts'
import { checksum, ingest } from '../server/media.ts'
import { Library } from '../server/store.ts'
import { validate } from '../server/validation.ts'
import { audit, verified, outsideGit, Rejected, type Audit } from './inventory.ts'

type Row = { owner: string; id: string; draft: Tour; published?: Tour }
const write = (path: string, data: string | Buffer) => writeFile(path, data, { flag: 'wx', mode: 0o600 })

function convertTour(input: Audit, idx: number, assets: Map<string, string>): Tour {
    const doc = input.bundle.documents[idx]
    const version = input.plan.versions.get([doc.owner, doc.id, doc.branch].join('/'))!
    const ids = new Map(version.scenes.map((s) => [s.key, 'view-' + s.legacyId]))
    return validate({
        title: version.title,
        description: version.desc,
        entry: ids.get(version.entry!),
        exit: version.exitBtn ? version.exitURL : '',
        scenes: version.scenes.map((scene, index) => {
            const asset = scene.asset!
            const start = doc.tourData.views[index].start!
            return {
                id: ids.get(scene.key),
                title: scene.title,
                asset: assets.get(scene.path!),
                layout: asset.layout,
                heading: asset.heading,
                start: { yaw: wrap(start.yaw - asset.heading!), pitch: start.pitch },
                pins: scene.pins.map(({ pose, destination, raw }, ordinal) => {
                    const target: Destination =
                        raw.actionType === 0
                            ? { kind: 'scene', id: ids.get(destination!)! }
                            : raw.actionType === 1
                              ? { kind: 'url', url: destination! }
                              : { kind: 'tour', id: destination! }
                    return {
                        id: 'pin-' + raw.id + '-' + ordinal,
                        label: '',
                        scale: raw.scale,
                        target,
                        yaw: wrap(pose!.yaw),
                        pitch: pose!.pitch,
                    }
                }),
            }
        }),
    })
}

async function restore(source: string, target: string, input: Audit): Promise<Audit> {
    await mkdir(target, { mode: 0o700 })
    await write(join(target, 'inventory.json'), input.raw)
    for (const digest of new Set(input.bundle.objects.map((o) => o.digest))) {
        await write(join(target, digest), await verified(source, digest))
    }
    const restored = await audit(target)
    if (!input.raw.equals(restored.raw) || restored.summary.problems.length)
        throw new Rejected('Restore verification failed.')
    return restored
}

async function materialize(root: string, restored: string, input: Audit): Promise<void> {
    const lib = new Library(join(root, 'library'))
    try {
        const assets = new Map<string, string>()
        const orphaned = new Set(input.plan.orphans)
        const imported = new Map<string, string>()
        for (const object of input.bundle.objects) {
            if (orphaned.has(object.path)) continue
            const owner = object.path.split('/')[0]
            const identity = [owner, object.digest, object.layout].join('/')
            let key = imported.get(identity)
            if (!key) {
                const bytes = await verified(restored, object.digest)
                key = await ingest(lib, owner, bytes, object.layout!)
                const original = await readFile(join(lib.root, 'media', key, 'original'))
                if (checksum(original) !== object.digest)
                    throw new Rejected('Imported image differs from backup.')
                imported.set(identity, key)
            }
            assets.set(object.path, key)
        }
        const rows = new Map<string, Row>()
        for (const [idx, doc] of input.bundle.documents.entries()) {
            const key = doc.owner + '/' + doc.id
            if (doc.branch === 'draft')
                rows.set(key, { owner: doc.owner, id: doc.id, draft: convertTour(input, idx, assets) })
        }
        for (const [idx, doc] of input.bundle.documents.entries()) {
            if (doc.branch === 'published')
                rows.get(doc.owner + '/' + doc.id)!.published = convertTour(input, idx, assets)
        }
        lib.import([...rows.values()])
        for (const row of rows.values()) {
            for (const live of [false, true]) {
                const expected = live ? row.published : row.draft
                if (!expected) continue
                const actual = lib.read(row.owner, row.id, live).tour
                if (JSON.stringify(expected) !== JSON.stringify(actual))
                    throw new Rejected('Version verification failed.')
            }
        }
        await write(
            join(root, 'review.json'),
            JSON.stringify(
                {
                    summary: input.summary,
                    orphans: input.plan.orphans,
                    versions: [...input.plan.versions.values()].map((v) => {
                        const url =
                            'http://127.0.0.1:' +
                            (v.branch === 'draft' ? 4192 : 4193) +
                            tourPath(v.owner, v.id)
                        const sceneUrl = (id: number) => url + '?view=view-' + id
                        return {
                            owner: v.owner,
                            id: v.id,
                            branch: v.branch,
                            entry: v.entry,
                            current: v.current,
                            url,
                            currentUrl: sceneUrl(v.scenes.find((s) => s.key === v.current)!.legacyId),
                            legacy:
                                v.branch === 'published'
                                    ? 'http://127.0.0.1:4193/showcase?token=' +
                                      v.owner +
                                      '&item=publishedTours&id=' +
                                      v.id
                                    : undefined,
                            views: v.scenes.map((s) => ({
                                key: s.key,
                                legacyId: s.legacyId,
                                url: sceneUrl(s.legacyId),
                                path: s.path,
                                asset: assets.get(s.path!),
                            })),
                        }
                    }),
                },
                null,
                4,
            ),
        )
    } finally {
        lib.db.close()
    }
}

async function digests(root: string, dir = ''): Promise<Record<string, string>> {
    const entries: Record<string, string> = {}
    for (const file of (await readdir(join(root, dir))).sort()) {
        const relative = join(dir, file)
        if (relative === 'checksums.json') continue
        const path = join(root, relative)
        const stat = await lstat(path)
        if (stat.isDirectory()) Object.assign(entries, await digests(root, relative))
        else if (stat.isFile()) entries[relative] = checksum(await readFile(path))
        else throw new Rejected('Unexpected file in stage.')
    }
    return entries
}

export async function verify(directory: string): Promise<void> {
    const root = await outsideGit(directory)
    const actual = await digests(root)
    if (
        !actual['library/library.sqlite'] ||
        !actual['backup/inventory.json'] ||
        JSON.stringify(actual) !== (await readFile(join(root, 'checksums.json'), 'utf8'))
    )
        throw new Rejected('Staging integrity check failed.')
    if (basename(root) !== 'v1-' + actual['backup/inventory.json'])
        throw new Rejected('Unexpected stage identity.')
}

export interface Counts {
    drafts: number
    published: number
    objects: number
}
export async function stage(sourceDir: string, vaultDir: string, expected?: Counts): Promise<string> {
    const source = await outsideGit(sourceDir)
    const vault = await outsideGit(vaultDir)
    if (source === vault || vault.startsWith(source + '/'))
        throw new Rejected('Keep source and vault separate.')
    if ((await lstat(vault)).mode & 0o077) throw new Rejected('Vault must have mode 0700.')
    const input = await audit(source)
    if (
        expected &&
        (input.summary.drafts !== expected.drafts ||
            input.summary.published !== expected.published ||
            input.summary.objects !== expected.objects)
    ) {
        throw new Rejected('Inventory differs from the expected draft, publication or object count.')
    }
    if (input.summary.problems.length) throw new Rejected('Resolve audit findings before staging.')
    const destination = join(vault, 'v1-' + checksum(input.raw))
    if ((await readdir(vault)).includes(basename(destination))) {
        if ((await realpath(destination)) !== destination)
            throw new Rejected('Unexpected stage location.')
        await verify(destination)
        return destination
    }
    const work = join(dirname(destination), '.partial-' + randomUUID())
    await mkdir(work, { mode: 0o700 })
    try {
        const backup = join(work, 'backup'),
            restored = join(work, 'restore')
        const copy = await restore(source, backup, input)
        const checked = await restore(backup, restored, copy)
        await materialize(work, restored, checked)
        await rm(restored, { recursive: true })
        await write(join(work, 'checksums.json'), JSON.stringify(await digests(work)))
        await rename(work, destination)
        return destination
    } finally {
        await rm(work, { recursive: true, force: true })
    }
}
