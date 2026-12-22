// Offline adapter for the documented 2018 subset. No network or storage access.
export type Branch = 'draft' | 'published'
export type Button2018 = {
    id: number
    buttonType?: number
    actionType: number
    action: string | number
    scale: number
    posX: number
    posY: number
    posZ: number
    rotX: number
    rotY: number
    rotZ: number
}
export type LegacyTour = {
    owner: string
    id: string
    branch: Branch
    title: string
    desc: string
    exitBtn: boolean
    exitURL: string
    tourData: {
        currentView: number
        startView: number
        views: {
            id: number
            title: string
            uri: string
            fileName: string
            format: string
            buttons: Button2018[]
        }[]
    }
}
export type Asset = {
    generation: string
    digest: string
    width: number
    height: number
    // Only populate after inspection. The legacy tag is insufficient.
    layout?: 'mono' | 'top-bottom-left-first' | 'top-bottom-right-first'
    heading?: number
}
export type Inventory = { bucket: string; objects: ReadonlyMap<string, Asset> }
const degrees = Math.PI / 180
const segment = (s: string) => !!s && !/[/%\\?#\x00-\x1f\x7f]/.test(s) && s !== '.' && s !== '..'

export function objectPath(
    uri: string,
    bucket: string,
    owner: string,
    tour: string,
): string | undefined {
    const match =
        /^https:\/\/firebasestorage\.googleapis\.com\/v0\/b\/([a-z0-9.-]+)\/o\/([^/?#]+)(?:[?#].*)?$/.exec(
            uri,
        )
    if (!match || match[1] !== bucket) return
    try {
        const path = decodeURIComponent(match[2])
        const parts = path.split('/')
        if (parts.length === 3 && parts.every(segment) && parts[0] === owner && parts[1] === tour)
            return path
    } catch {
        return
    }
}

function webLink(raw: string): boolean {
    try {
        const url = new URL(raw)
        return /^https?:\/\//i.test(raw) && !url.username && !url.password && !/[\x00-\x20\\]/.test(raw)
    } catch {
        return false
    }
}

export function direction(b: Button2018, heading = 0): { yaw: number; pitch: number } | undefined {
    // Column vectors, Rx Ry Rz T S. Preserve raw transform for visual adjudication.
    const x = b.rotX * degrees,
        y = b.rotY * degrees,
        z = b.rotZ * degrees
    const a = b.posX * Math.cos(z) - b.posY * Math.sin(z)
    const c = b.posX * Math.sin(z) + b.posY * Math.cos(z)
    const d = a * Math.cos(y) + b.posZ * Math.sin(y)
    const e = -a * Math.sin(y) + b.posZ * Math.cos(y)
    const up = c * Math.cos(x) - e * Math.sin(x)
    const forward = -c * Math.sin(x) - e * Math.cos(x)
    if (!Number.isFinite(Math.hypot(d, up, forward)) || !Math.hypot(d, up, forward)) return
    return {
        yaw: Math.atan2(d, forward) / degrees - heading,
        pitch: Math.atan2(up, Math.hypot(d, forward)) / degrees,
    }
}
export function convert(source: LegacyTour, inventory: Inventory) {
    const { owner, id, branch, tourData, title, desc, exitBtn, exitURL } = source
    const issues: string[] = []
    if (!segment(owner) || !segment(id)) throw Error('Invalid identity')
    if ((exitURL && !webLink(exitURL)) || (exitBtn && !exitURL)) issues.push('unsafe exit')
    const key = (index: number) => 'scene-' + index
    const indexRef = (index: number): string | undefined => {
        if (Number.isInteger(index) && tourData.views[index]) return key(index)
        issues.push('missing view index')
    }
    const ids = tourData.views.map((v) => v.id)
    if (new Set(ids).size !== ids.length) issues.push('duplicate scene ID')
    const scenes = tourData.views.map(
        ({ uri, buttons, id: legacyId, fileName, format, title }, index) => {
            const path = objectPath(uri, inventory.bucket, owner, id)
            const asset = path ? inventory.objects.get(path) : undefined
            if (!path) issues.push(uri ? 'untrusted image reference' : 'empty view')
            else if (!asset) issues.push('missing object')
            else if (!asset.layout || asset.width <= 0 || asset.height <= 0)
                issues.push('inspect image layout')
            if (asset?.heading === undefined) issues.push('review heading')
            const pins = buttons.map((raw) => {
                const pose = direction(raw, asset?.heading)
                if (!pose || !(raw.scale > 0)) issues.push('invalid transform')
                const { action, actionType } = raw
                let destination: string | undefined
                if (actionType === 0 && typeof action === 'number' && Number.isInteger(action)) {
                    // The editor wrote an ID while the viewer used an index. Never guess.
                    if (ids[action] === action && ids.filter((n) => n === action).length === 1)
                        destination = key(action)
                    else issues.push('ambiguous scene target')
                } else if (actionType === 1 && typeof action === 'string' && webLink(action))
                    destination = action
                else if (actionType === 2 && typeof action === 'string' && segment(action))
                    destination = action
                else issues.push('unresolved action')
                return { raw: { ...raw }, pose, destination }
            })
            return {
                key: key(index),
                legacyId,
                fileName,
                title,
                format,
                path,
                asset: asset && { ...asset },
                pins,
            }
        },
    )
    return {
        owner,
        id,
        branch,
        title,
        desc,
        exitBtn,
        exitURL,
        entry: indexRef(tourData.startView),
        current: indexRef(tourData.currentView),
        scenes,
        issues,
    }
}

export function publishedAlias(url: string): [string, string] | undefined {
    if (!url.startsWith('/showcase?') || url.includes('#')) return
    const query = new URLSearchParams(url.slice('/showcase?'.length))
    const owner = query.get('token'),
        id = query.get('id')
    if (
        query.size !== 3 ||
        query.get('item') !== 'publishedTours' ||
        !owner ||
        !id ||
        !segment(owner) ||
        !segment(id)
    )
        return
    return [owner, id]
}
