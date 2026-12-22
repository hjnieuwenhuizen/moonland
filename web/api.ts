import { tourPath, type Edition, type Listing, type Tour, type Layout } from '../domain/tour.ts'

async function request<T>(url: string, payload?: object): Promise<T> {
    const response = await fetch(
        url,
        payload === undefined
            ? {}
            : {
                  method: 'POST',
                  headers: { 'X-Meridian': 'studio' },
                  body: payload instanceof File ? payload : JSON.stringify(payload),
              },
    )
    if (!response.ok) throw Error(await response.text())
    return response.json() as Promise<T>
}
export { tourPath }
export const demo = false
export const gallery: string | null = null
export const highlight:
    { asset: string; label: string; pose: import('../domain/tour.ts').Pose } | undefined = undefined
export const browserOnly = false
export const studio = location.port === '4190'
export const review =
    location.port === '4192' ? 'Draft review' : location.port === '4193' ? 'Publication review' : null
export const [owner, id] = location.pathname.split('/').slice(2)
const endpoint = '/api/tours/' + owner + '/' + id
const base = '/media/' + owner + '/' + id + '/'
export const thumbnail = (asset: string): string => base + asset + '/thumb'
export async function media(asset: string, size: 'small' | 'large', signal: AbortSignal): Promise<Blob> {
    const response = await fetch(base + asset + '/' + size, { signal })
    if (!response.ok) throw Error('Image unavailable')
    return response.blob()
}
export const previewLink = 'http://127.0.0.1:4191' + tourPath(owner, id)
export const library = {
    read: (): Promise<Edition> => request(endpoint),
    list: (): Promise<Listing[]> => request('/api/tours?owner=' + (owner ?? 'local')),
    save: (revision: number, tour: Tour): Promise<Edition> => request(endpoint, { revision, tour }),
    publish: (revision: number): Promise<Edition> => request(endpoint + '/publish', { revision }),
    create: (title: string): Promise<Edition> => request('/api/tours', { title }),
    upload: (file: File, layout: Layout): Promise<{ asset: string }> =>
        request('/api/upload?layout=' + layout, file),
}

// The static release supplies its own authentication and publication adapter.
export const cloud = false
export const studioURL = ''
export const prepare = async (_root: Element): Promise<boolean> => true
export const logout = async (): Promise<void> => {}
export const unpublish = async (_revision: number): Promise<void> => {
    throw Error('Only cloud links can be revoked.')
}
