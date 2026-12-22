import { z } from 'zod'
import { depthCharacters, linkAllowed, type Tour } from '../domain/tour.ts'

export class Problem extends Error {
    status: number
    constructor(status: number, message: string) {
        super(message)
        this.status = status
    }
}
export const identifier = z.string().regex(/^[a-zA-Z0-9_-]{1,128}$/)
const title = z.string().trim().min(1).max(100)
const url = z.string().max(2048).refine(linkAllowed)
const yaw = z.number().min(-180).max(180)
const pitch = z.number().min(-90).max(90)
export const layout = z.enum(['mono', 'top-bottom-left-first', 'top-bottom-right-first'])
const pose = z.object({ yaw, pitch })
const target = z.discriminatedUnion('kind', [
    z.object({ kind: z.literal('scene'), id: identifier }),
    z.object({ kind: z.literal('tour'), id: identifier }),
    z.object({ kind: z.literal('url'), url }),
])
const dimension = z.number().min(0.1).max(32)
const walk = z
    .object({
        bearing: yaw,
        turn: yaw.optional(),
        length: dimension,
        halfWidth: dimension,
        behind: dimension,
        ahead: dimension,
        ceiling: dimension,
        startHeight: dimension,
        endHeight: dimension,
        duration: z.number().min(700).max(1200),
        opening: z
            .object({
                distance: dimension,
                halfWidth: dimension,
                height: dimension,
                radius: z.number().min(0).max(2),
                exposureStops: z.number().min(-3).max(3).optional(),
            })
            .optional(),
    })
    .refine((path) => {
        const door = path.opening
        return (
            path.ceiling > Math.max(path.startHeight, path.endHeight) + 0.05 &&
            (!door || (door.distance < path.length - 0.05 && door.radius <= door.halfWidth))
        )
    })
const pin = pose.extend({
    id: identifier,
    label: z.string().max(100),
    scale: z.number().positive().max(100),
    target,
    walk: walk.optional(),
})
const scene = z.object({
    id: identifier,
    title,
    asset: z.string().regex(/^[a-f0-9]{64}$/),
    layout,
    heading: yaw.nullable(),
    depth: z
        .string()
        .length(depthCharacters)
        .regex(/^[A-Za-z0-9+/]+$/)
        .optional(),
    start: pose,
    pins: z.array(pin).max(256),
})
export const schema = z.object({
    title,
    description: z.string().max(4096),
    entry: identifier.nullable(),
    exit: z.union([url, z.literal('')]),
    scenes: z.array(scene).max(500),
})
export const revision = z.number().int().positive()
export function validate(input: unknown): Tour {
    const result = schema.safeParse(input)
    if (!result.success) throw new Problem(422, 'Check titles, links and camera values.')
    const tour = result.data
    const ids = new Set(tour.scenes.map((s) => s.id))
    if (ids.size !== tour.scenes.length || (tour.entry === null ? ids.size > 0 : !ids.has(tour.entry)))
        throw new Problem(422, 'Invalid scene list or opening scene.')
    for (const scene of tour.scenes) {
        if (new Set(scene.pins.map((p) => p.id)).size !== scene.pins.length)
            throw new Problem(422, 'Duplicate hotspot.')
        for (const { target } of scene.pins) {
            if (target.kind === 'scene' && (!ids.has(target.id) || target.id === scene.id))
                throw new Problem(422, 'Choose another scene as the destination.')
        }
    }
    return tour
}
