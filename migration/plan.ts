// Private staging only. Never serve this plan as a public viewer manifest.
import { convert, publishedAlias, type LegacyTour, type Inventory } from './legacy.ts'
type Version = ReturnType<typeof convert>
export type Plan = {
    versions: Map<string, Version>
    objects: Inventory['objects']
    orphans: string[]
    blockers: { version: string; reasons: string[] }[]
}
export function plan(sources: LegacyTour[], inventory: Inventory): Plan {
    const versions = new Map<string, Version>()
    const referenced = new Set<string>()
    const blockers: Plan['blockers'] = []
    for (const source of sources) {
        const version = convert(source, inventory)
        const key = [version.owner, version.id, version.branch].join('/')
        if (versions.has(key)) throw Error('Duplicate version')
        versions.set(key, version)
        for (const scene of version.scenes) if (scene.path) referenced.add(scene.path)
    }
    for (const [key, version] of versions) {
        for (const scene of version.scenes)
            for (const { raw, destination } of scene.pins) {
                if (
                    raw.actionType === 2 &&
                    !versions.has([version.owner, destination, version.branch].join('/'))
                )
                    version.issues.push('missing linked tour in same branch')
            }
        if (version.issues.length) blockers.push({ version: key, reasons: version.issues })
    }
    const objects = new Map(inventory.objects)
    const orphans = [...objects.keys()].filter((path) => !referenced.has(path))
    return { versions, objects, orphans, blockers }
}
// Resolve only the published key. This is not a public document serializer.
export function resolve(plan: Plan | undefined, path: string): string | undefined {
    const alias = publishedAlias(path)
    if (!plan || !alias || plan.blockers.length) return
    const key = [...alias, 'published'].join('/')
    return plan.versions.get(key)?.branch === 'published' ? key : undefined
}
