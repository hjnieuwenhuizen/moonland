import { wrap, type Scene, type Walk } from '../domain/tour.ts'

export type { Walk } from '../domain/tour.ts'

// Distances are relative to standing eye height. The box is shared by both
// captures, so the same floor point has one position throughout the step.
const standard: Omit<Walk, 'bearing'> = {
    length: 2.8,
    halfWidth: 2.4,
    ceiling: 3.4,
    behind: 2.6,
    ahead: 2.6,
    startHeight: 1,
    endHeight: 1,
    duration: 860,
}

// Fitted from the angular size of the sill, jambs and lintel on each side.
// These are specific to the public photographs, never to user-editable scene IDs.
const paths: { from: string; to: string; path: Walk }[] = [
    {
        from: 'old_hall',
        to: 'large_corridor',
        path: {
            ...standard,
            bearing: 0,
            length: 6.9,
            halfWidth: 3.2,
            ceiling: 3.1,
            behind: 4.8,
            ahead: 1.45,
            opening: { distance: 5.2, halfWidth: 0.47, height: 1.88, radius: 0 },
            duration: 1160,
        },
    },
    {
        from: 'large_corridor',
        to: 'old_room',
        path: {
            ...standard,
            bearing: -83,
            length: 5.8,
            halfWidth: 2.9,
            ceiling: 2.8,
            behind: 3.5,
            ahead: 2.7,
            opening: { distance: 3.3, halfWidth: 0.42, height: 1.77, radius: 0 },
            duration: 1040,
        },
    },
    {
        from: 'smelting_tower_01',
        to: 'smelting_tower_interior',
        path: {
            ...standard,
            bearing: 0,
            length: 7.4,
            halfWidth: 6,
            ceiling: 7,
            behind: 10,
            ahead: 1.6,
            startHeight: 1.95,
            opening: { distance: 5.55, halfWidth: 0.5, height: 1.65, radius: 0.5, exposureStops: 2.3 },
            duration: 1180,
        },
    },
    {
        from: 'smelting_tower_02',
        to: 'smelting_tower_01',
        path: {
            ...standard,
            bearing: 0,
            length: 7.5,
            halfWidth: 8,
            ceiling: 14,
            behind: 10,
            ahead: 1.22,
            endHeight: 1.55,
            duration: 1020,
        },
    },
    {
        from: 'lythwood_field',
        to: 'lythwood_terrace',
        path: {
            ...standard,
            bearing: -12,
            length: 3.72,
            halfWidth: 5,
            ceiling: 9,
            behind: 9,
            ahead: 2.98,
            endHeight: 1.17,
            duration: 940,
        },
    },
]

export function reverse(path: Walk): Walk {
    const { opening } = path
    return {
        ...path,
        bearing: wrap(path.bearing + 180 + (path.turn ?? 0)),
        turn: path.turn === undefined ? undefined : -path.turn,
        behind: path.ahead,
        ahead: path.behind,
        startHeight: path.endHeight,
        endHeight: path.startHeight,
        opening: opening && {
            ...opening,
            distance: path.length - opening.distance,
            exposureStops: -(opening.exposureStops ?? 0),
        },
    }
}

export function planWalk(from: Scene, to: Scene, bearing: number): Walk | undefined {
    const pin = from.pins.find(
        (p) => p.yaw === bearing && p.target.kind === 'scene' && p.target.id === to.id,
    )
    return pin?.walk ?? previousWalk(from, to, bearing)
}

export function previousWalk(from: Scene, to: Scene, bearing: number): Walk | undefined {
    if (from.heading === null || to.heading === null) return
    for (const entry of paths) {
        if (entry.from === from.asset && entry.to === to.asset) return entry.path
        if (entry.to === from.asset && entry.from === to.asset) return reverse(entry.path)
    }
    return { ...standard, bearing }
}

// Ease the stride as the frame passes the camera. The threshold stays at
// the same instant and the return walk follows the exact inverse curve.
export function thresholdProgress(path: Walk, progress: number): number {
    if (!path.opening) return progress
    const crossing = path.opening.distance / path.length
    const span = Math.min(0.28, crossing, 1 - crossing)
    const offset = progress - crossing
    if (Math.abs(offset) >= span) return progress
    const weight = 1 - (offset / span) ** 2
    return progress - 0.42 * offset * weight ** 2
}

export function eyePosition(path: Walk, progress: number, measured = false): [number, number, number] {
    const phase = Math.PI * progress
    const envelope = Math.sin(phase) ** 2
    const stride = Math.sin(2 * phase)
    const height = path.startHeight + (path.endHeight - path.startHeight) * progress
    // Shift weight across the stride while keeping clearance at narrow jambs.
    const sway = measured ? Math.min(0.054, (path.opening?.halfWidth ?? 1) * 0.15) : 0.018
    return [sway * stride * envelope, height + 0.024 * stride ** 2 * envelope, path.length * progress]
}
