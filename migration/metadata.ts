import { readFile, writeFile, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { z } from 'zod'
import { checksum } from '../server/media.ts'
import { document, outsideGit } from './inventory.ts'
import { plan, resolve } from './plan.ts'

type Value = {
    mapValue?: { fields?: Record<string, Value> }
    arrayValue?: { values?: Value[] }
    integerValue?: string
    doubleValue?: number
    stringValue?: string
    booleanValue?: boolean
}

function unpack(value: Value): unknown {
    if (value.mapValue)
        return Object.fromEntries(
            Object.entries(value.mapValue.fields ?? {}).map(([key, item]) => [key, unpack(item)]),
        )
    if (value.arrayValue) return (value.arrayValue.values ?? []).map(unpack)
    if (value.integerValue !== undefined) return Number(value.integerValue)
    return value.stringValue ?? value.booleanValue ?? value.doubleValue
}
const text = (s: string) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
const capture = z.object({
    bucket: z.string(),
    asOf: z.string(),
    documents: z.array(z.object({ name: z.string(), fields: z.record(z.string(), z.unknown()) })),
    objects: z.array(z.object({ name: z.string(), generation: z.string(), size: z.string() })),
})

async function review(directory: string): Promise<void> {
    const root = await outsideGit(directory)
    if ((await stat(root)).mode & 0o077) throw Error()
    const bytes = await readFile(join(root, 'restore.json'))
    if (checksum(bytes) !== (await readFile(join(root, 'source.sha256'), 'utf8')).trim()) throw Error()
    const source = capture.parse(JSON.parse(bytes.toString()))
    const documents = source.documents.map((doc) => {
        const parts = doc.name.split('/')
        const [tree, owner, collection, id] = parts.slice(5)
        if (
            parts.length !== 9 ||
            collection !== 'tours' ||
            !['publishedTours', 'unPublishedTours'].includes(tree)
        )
            throw Error()
        const data = unpack({ mapValue: { fields: doc.fields as Record<string, Value> } })
        return document.parse({
            ...(data as object),
            owner,
            id,
            branch: tree === 'publishedTours' ? 'published' : 'draft',
        })
    })
    // Zero dimensions deliberately keep image-dependent checks blocked.
    const objects = new Map(
        source.objects.map((o) => [
            o.name,
            { generation: o.generation, digest: '', width: 0, height: 0 },
        ]),
    )
    if (objects.size !== source.objects.length) throw Error()
    const result = plan(documents, { bucket: source.bucket, objects })
    const versions = [...result.versions.values()]
    const scenes = versions.flatMap((v) => v.scenes)
    const pins = scenes.flatMap((s) => s.pins)
    const drafts = versions.filter((v) => v.branch === 'draft')
    const paths = new Set(versions.map((v) => v.owner + '/' + v.id))
    const owners = [...new Set(versions.map((v) => v.owner))]
    const issues = new Map<string, number>()
    for (const v of versions)
        for (const issue of v.issues) issues.set(issue, (issues.get(issue) ?? 0) + 1)
    const aliases = versions.filter(
        (v) =>
            v.branch === 'published' &&
            !!resolve(
                { ...result, blockers: [] },
                '/showcase?token=' + v.owner + '&item=publishedTours&id=' + v.id,
            ),
    )
    const counts = {
        drafts: drafts.length,
        publications: versions.length - drafts.length,
        paths: paths.size,
        owners: owners.length,
        paired: versions.filter(
            (v) => v.branch === 'published' && result.versions.has(v.owner + '/' + v.id + '/draft'),
        ).length,
        aliases: aliases.length,
        views: scenes.length,
        references: scenes.filter((s) => s.asset).length,
        hotspots: pins.length,
        resolved: pins.filter((p) => p.pose && p.destination).length,
        exitLinks: versions.filter((v) => v.exitBtn).length,
        missingButtonStyle: pins.filter((p) => p.raw.buttonType === undefined).length,
        objects: objects.size,
        unreferenced: result.orphans.length,
        bytes: source.objects.reduce((sum, o) => sum + Number(o.size), 0),
        issues: Object.fromEntries(issues),
    }
    const cards = [...paths].map((path, index) => {
        const pair = versions.filter((v) => v.owner + '/' + v.id === path)
        const branches = pair.map((v) => {
            const views = v.scenes.map((s) => {
                const markers = s.pins.map((p) => {
                    const dest = v.scenes.find((target) => target.key === p.destination)
                    const pose = p.pose
                        ? p.pose.yaw.toFixed(1) + '° / ' + p.pose.pitch.toFixed(1) + '°'
                        : 'Missing transform'
                    return (
                        '<li>' +
                        text(dest?.title ?? (p.destination ? 'External destination' : 'Unresolved')) +
                        ' · ' +
                        pose +
                        ' · ×' +
                        p.raw.scale +
                        '</li>'
                    )
                })
                const info = [
                    v.entry === s.key ? 'Entry' : '',
                    v.current === s.key ? 'Current' : '',
                    !s.asset ? 'Missing' : '',
                ].filter(Boolean)
                return (
                    '<details><summary>' +
                    s.legacyId +
                    ' · ' +
                    text(s.title) +
                    ' <b>' +
                    info.join(' · ') +
                    '</b></summary><p>' +
                    text(s.fileName) +
                    ' · ' +
                    text(s.format) +
                    '</p><ul>' +
                    markers.join('') +
                    '</ul></details>'
                )
            })
            const flags = [...new Set(v.issues)].filter(
                (x) => !['inspect image layout', 'review heading'].includes(x),
            )
            const exit = v.exitBtn && v.exitURL ? new URL(v.exitURL).hostname : 'Off'
            return (
                '<section><small>' +
                v.branch +
                '</small><h3>' +
                text(v.title) +
                '</h3><p>' +
                views.length +
                ' views · ' +
                v.scenes.reduce((n, s) => n + s.pins.length, 0) +
                ' hotspots · Exit ' +
                text(exit) +
                '</p><strong>' +
                text(flags.join(' · ')) +
                '</strong>' +
                views.join('') +
                '</section>'
            )
        })
        return (
            '<article><small>Tour ' +
            (index + 1) +
            ' / Owner ' +
            (owners.indexOf(pair[0].owner) + 1) +
            '</small><div>' +
            branches.join('') +
            '</div></article>'
        )
    })
    const html = `<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>Meridian · Private migration review</title>
<style>
body{margin:4vw auto;background:#16141d;color:#f7f5ff;font:16px/1.5 system-ui;max-width:min(1100px,92vw)}
h1{font-size:clamp(34px,7vw,82px);letter-spacing:-.055em;line-height:1;color:#c9b5ff;margin:.4em 0}
article{margin:32px 0}div{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,360px),1fr));gap:14px}
section{background:#262331;padding:22px;border-radius:18px;overflow-wrap:anywhere}small,b{font:13px monospace;text-transform:uppercase;color:#d5ff68}
details{border-top:1px solid #ffffff22;padding:9px 0}summary{cursor:pointer}p,li{color:#d5cce7;font-size:14px}strong{color:#ffb79b}
</style><small>MoonLand / Private · ${text(source.asOf)}</small>
<h1>Migration review</h1>
<h2>${counts.drafts} drafts · ${counts.publications} publications · ${counts.views} views · ${counts.hotspots} hotspots</h2>
<strong>Metadata only · Cutover blocked</strong>
<p>Image bytes unavailable. Verify the declared formats, eye order, heading and marker alignment against the original panoramas before release. Expand a view for its links, provisional yaw / pitch and scale. Missing marker styles remain unspecified.</p>
<p>${counts.references} linked views · ${counts.objects} stored objects · ${counts.unreferenced} unreferenced · ${counts.aliases} matching publication keys. No routes activated.</p>
${cards.join('')}<details><summary>Unreferenced objects</summary><ol>${result.orphans.map((path) => '<li>' + text(path.split('/').at(-1)!) + '</li>').join('')}</ol></details></html>`
    await writeFile(join(root, 'review.html'), html, { mode: 0o600, flag: 'wx' })
    console.log(counts)
}

try {
    await review(process.argv[2])
} catch {
    console.error(
        'Cannot render the private inventory. Check capture integrity, schema and output permissions.',
    )
    process.exitCode = 1
}
