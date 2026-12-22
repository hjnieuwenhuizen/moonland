export type Pose = { yaw: number; pitch: number }
export type Layout = 'mono' | 'top-bottom-left-first' | 'top-bottom-right-first'
export type Destination =
    { kind: 'scene'; id: string } | { kind: 'tour'; id: string } | { kind: 'url'; url: string }

interface Opening {
    distance: number
    halfWidth: number
    height: number
    radius: number
    exposureStops?: number
}

export interface Walk {
    bearing: number
    turn?: number
    length: number
    halfWidth: number
    ceiling: number
    behind: number
    ahead: number
    startHeight: number
    endHeight: number
    opening?: Opening
    duration: number
}

export interface Pin extends Pose {
    id: string
    label: string
    scale: number
    target: Destination
    walk?: Walk
}

// Panorama-space square-root disparity, one byte per texel, unpadded base64.
export const depthWidth = 96
export const depthHeight = depthWidth / 2
export const depthCharacters = (depthWidth * depthHeight * 4) / 3

export interface Scene {
    id: string
    title: string
    asset: string
    layout: Layout
    depth?: string
    // Texture longitude at world yaw zero. Null means the images aren't aligned yet.
    heading: number | null
    start: Pose
    pins: Pin[]
}

export interface Tour {
    title: string
    description: string
    entry: string | null
    exit: string
    scenes: Scene[]
}

export const cloudManifestBytes = 500_000

export interface Edition {
    owner: string
    id: string
    revision: number
    tour: Tour
}
export type Listing = Pick<Edition, 'owner' | 'id' | 'revision'> & {
    title: string
    count: number
    live: number | null
}

export function wrap(yaw: number): number {
    return (((yaw % 360) + 540) % 360) - 180
}

export function linkAllowed(value: string): boolean {
    if (!/^https?:\/\//i.test(value) || /[\x00-\x20\\]/.test(value)) return false
    try {
        const url = new URL(value)
        return Boolean(url.hostname && !url.username && !url.password)
    } catch {
        return false
    }
}

export function removeScene(tour: Tour, id: string): Tour {
    const scenes = tour.scenes
        .filter((s) => s.id !== id)
        .map((scene) => ({
            ...scene,
            pins: scene.pins.filter((p) => p.target.kind !== 'scene' || p.target.id !== id),
        }))
    return { ...tour, scenes, entry: tour.entry === id ? (scenes[0]?.id ?? null) : tour.entry }
}

export function align(scene: Scene, offset: number): Scene {
    const shift = (scene.heading ?? 0) - offset
    const rotate = <T extends Pose>(pose: T): T => ({ ...pose, yaw: wrap(pose.yaw + shift) })
    return { ...scene, heading: wrap(offset), pins: scene.pins.map(rotate), start: rotate(scene.start) }
}

export function sceneName(tour: Tour, pin: Pin): string {
    if (pin.label) return pin.label
    const target = pin.target
    if (target.kind === 'url') return new URL(target.url).hostname
    if (target.kind === 'tour') return 'Open tour'
    return tour.scenes.find((s) => s.id === target.id)?.title ?? 'Next scene'
}

export function tourPath(owner: string, id: string): string {
    return '/t/' + encodeURIComponent(owner) + '/' + encodeURIComponent(id)
}
