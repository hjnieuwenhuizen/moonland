import { lstat, readFile, realpath } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { z } from 'zod'
import { identifier, layout } from '../server/validation.ts'
import { checksum, inspect, maxBytes } from '../server/media.ts'
import { plan, type Plan } from './plan.ts'
import type { Asset } from './legacy.ts'

const button = z.object({
    id: z.number().int(),
    buttonType: z.number().int().optional(),
    actionType: z.number().int(),
    action: z.union([z.string(), z.number()]),
    scale: z.number(),
    posX: z.number(),
    posY: z.number(),
    posZ: z.number(),
    rotX: z.number(),
    rotY: z.number(),
    rotZ: z.number(),
})
const view = z.object({
    id: z.number().int(),
    title: z.string(),
    uri: z.string(),
    fileName: z.string(),
    format: z.string(),
    buttons: z.array(button),
    start: z.object({ yaw: z.number(), pitch: z.number().min(-90).max(90) }).optional(),
})
export const document = z.object({
    owner: identifier,
    id: identifier,
    branch: z.enum(['draft', 'published']),
    title: z.string(),
    desc: z.string().default(''),
    exitBtn: z.boolean().default(false),
    exitURL: z.string().default(''),
    tourData: z.object({
        startView: z.number().int(),
        currentView: z.number().int(),
        views: z.array(view),
    }),
})
const object = z.object({
    path: z.string().min(1),
    generation: z.string().min(1),
    digest: z.string().regex(/^[a-f0-9]{64}$/),
    layout: layout.optional(),
    heading: z.number().min(-180).max(180).optional(),
})
const schema = z.object({
    bucket: z.string().regex(/^[a-z0-9.-]+$/),
    documents: z.array(document).min(1),
    objects: z.array(object),
})
export type Bundle = z.infer<typeof schema>
export interface Audit {
    bundle: Bundle
    raw: Buffer
    plan: Plan
    summary: {
        drafts: number
        published: number
        paths: number
        objects: number
        orphans: number
        problems: { list: 'objects' | 'documents'; record: number; reasons: string[] }[]
    }
}

export class Rejected extends Error {}
export async function outsideGit(path: string): Promise<string> {
    const root = await realpath(path)
    for (let dir = root; ; dir = dirname(dir)) {
        try {
            await lstat(join(dir, '.git'))
            throw new Rejected('Use a private directory outside Git.')
        } catch (e) {
            if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e
        }
        if (dirname(dir) === dir) break
    }
    return root
}

async function file(root: string, name: string): Promise<Buffer> {
    const path = join(root, name)
    const stat = await lstat(path)
    if (!stat.isFile() || stat.size > maxBytes || (await realpath(path)) !== path)
        throw new Rejected('Expected a bounded regular file.')
    return readFile(path)
}
export async function verified(root: string, digest: string): Promise<Buffer> {
    const bytes = await file(root, digest)
    if (checksum(bytes) !== digest) throw new Rejected('Object checksum mismatch.')
    return bytes
}

export async function audit(directory: string): Promise<Audit> {
    const root = await outsideGit(directory)
    const raw = await file(root, 'inventory.json')
    const parsed = schema.safeParse(JSON.parse(raw.toString()))
    if (!parsed.success)
        throw new Rejected('Invalid inventory field at ' + parsed.error.issues[0].path.join('.'))
    const bundle = parsed.data
    const objects = new Map<string, Asset>()
    const problems: Audit['summary']['problems'] = []
    for (const [record, item] of bundle.objects.entries()) {
        if (objects.has(item.path))
            throw new Rejected('Duplicate object path. Resolve generation conflicts first.')
        const asset: Asset = { ...item, width: 0, height: 0 }
        objects.set(item.path, asset)
        try {
            const bytes = await verified(root, item.digest)
            if (item.layout) Object.assign(asset, await inspect(bytes, item.layout))
        } catch {
            problems.push({
                list: 'objects',
                record,
                reasons: ['missing, corrupt or incompatible object'],
            })
        }
    }
    const identities = new Set(bundle.documents.map((d) => [d.owner, d.id, d.branch].join('/')))
    if (identities.size !== bundle.documents.length) throw new Rejected('Duplicate document identity.')
    const result = plan(bundle.documents, { bucket: bundle.bucket, objects })
    const keys = [...result.versions.keys()]
    for (const b of result.blockers)
        problems.push({ list: 'documents', record: keys.indexOf(b.version), reasons: b.reasons })
    const drafts = bundle.documents.filter((d) => d.branch === 'draft').length
    const paths = new Set(bundle.documents.map((d) => d.owner + '/' + d.id)).size
    if (drafts !== paths)
        problems.push({
            list: 'documents',
            record: -1,
            reasons: ['publication without corresponding draft'],
        })
    for (const [record, doc] of bundle.documents.entries()) {
        if (doc.tourData.views.some((v) => !v.start)) {
            problems.push({
                list: 'documents',
                record,
                reasons: ['verify the opening orientation of each view'],
            })
        }
        const urls = doc.tourData.views.flatMap((v) =>
            v.buttons.filter((b) => b.actionType === 1).map((b) => String(b.action)),
        )
        if (
            [doc.exitURL, ...urls].some((url) =>
                /firebasestorage\.googleapis\.com|[?&](token|signature|x-goog-signature|access_token)=/i.test(
                    url,
                ),
            )
        )
            problems.push({
                list: 'documents',
                record,
                reasons: ['review potentially sensitive external URL'],
            })
    }
    return {
        bundle,
        raw,
        plan: result,
        summary: {
            drafts,
            published: bundle.documents.length - drafts,
            paths,
            objects: objects.size,
            orphans: result.orphans.length,
            problems,
        },
    }
}
