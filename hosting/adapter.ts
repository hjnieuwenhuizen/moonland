import type { Edition } from '../domain/tour.ts'
import { exhibits, galleryURL, imageURL } from './showcase.ts'
import { explore } from './explore.tsx'
import * as device from './device.ts'
import type { cloudStore } from './cloud-store.ts'

declare const FITTED_DEMOS: Record<string, Edition>

const [, section, mode, key] = location.pathname.split('/')
const exhibit = mode === 'demo' ? exhibits.find((item) => item.edition.id === key) : undefined
const demoId = exhibit?.edition.id ?? (section === 'meridian' && !mode ? 'sundowner' : undefined)
export const demo = demoId !== undefined
export const gallery = exhibit ? galleryURL + '#' + exhibit.edition.id : null
export const highlight = exhibit?.highlight
export const cloud = section === 'meridian' && (mode === 'studio' || mode === 't')
export const studio = cloud ? mode === 'studio' : device.studio
export const browserOnly = !cloud
export const { owner, review } = device
export const id = cloud ? (key ?? '') : device.id
export const studioURL = 'https://moonland-prod.firebaseapp.com/meridian/studio'
export const tourPath = (owner: string, key: string): string =>
    cloud
        ? '/meridian/' + (studio ? 'studio' : 't') + '/' + encodeURIComponent(key)
        : device.tourPath(owner, key)
export const previewLink = cloud ? 'https://moonland-prod.web.app/meridian/t/' + id : device.previewLink
export let library: typeof device.library = device.library
let account: ReturnType<typeof cloudStore> | null = null

export async function prepare(root: Element): Promise<boolean> {
    if (mode === 'explore' || (mode === 'demo' && !exhibit)) {
        explore(root, studioURL)
        return false
    }
    if (demoId) {
        library = { ...device.library, read: async () => FITTED_DEMOS[demoId] }
        return true
    }
    if (!cloud) return true
    if (studio && location.hostname !== 'moonland-prod.firebaseapp.com') {
        location.replace(studioURL + (id ? '/' + encodeURIComponent(id) : '') + location.hash)
        return false
    }
    if ((id || !studio) && !/^[-a-f0-9]{36}$/.test(id)) throw Error('Unknown tour address.')
    root.textContent = 'Opening Meridian…'
    const { connect } = await import('./account.tsx')
    root.textContent = ''
    account = await connect(root, studio, id)
    if (!account) return false
    library = account
    return true
}
export const thumbnail = (asset: string): string =>
    exhibit ? imageURL(asset, 'thumb') : account ? account.thumbnail(asset) : device.thumbnail(asset)
export const media: typeof device.media = async (asset, size, signal) => {
    if (!exhibit) return (account ?? device).media(asset, size, signal)
    const response = await fetch(imageURL(asset, size), { signal })
    if (!response.ok || !response.headers.get('content-type')?.startsWith('image/webp'))
        throw Error('Panorama unavailable.')
    return response.blob()
}
export const logout = async (): Promise<void> => {
    await (await import('./account.tsx')).logout()
}
export async function unpublish(revision: number): Promise<void> {
    if (!account) throw Error('No active cloud workspace.')
    await account.unpublish(revision)
}
