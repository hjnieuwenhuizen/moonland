import { wrap, type Edition, type Pin, type Pose, type Scene } from '../domain/tour.ts'

interface Stop {
    asset: string
    title: string
    heading: number | null
    start: Pose
    forward?: Pose
    back?: Pose
}

export interface Exhibit {
    edition: Edition
    cover: string
    photographer: string
    coordinates: string
    highlight?: { asset: string; label: string; pose: Pose }
}

const at = (yaw: number, pitch: number): Pose => ({ yaw, pitch })

// Measure in the original photograph so recalibrating north never moves a doorway.
function route(id: string, title: string, description: string, stops: Stop[]): Edition {
    const scenes = stops.map((stop, index): Scene => {
        const orient = (pose: Pose): Pose => ({
            yaw: wrap(pose.yaw - (stop.heading ?? 0)),
            pitch: pose.pitch,
        })
        const pins: Pin[] = []
        function link(destination: Stop, pose: Pose) {
            pins.push({
                ...orient(pose),
                id: stop.asset + '-' + destination.asset,
                target: { kind: 'scene', id: destination.asset },
                label:
                    stop.heading === null || destination.heading === null
                        ? 'Jump to ' + destination.title
                        : '',
                scale: 1,
            })
        }
        if (stop.forward) link(stops[index + 1], stop.forward)
        if (stop.back) link(stops[index - 1], stop.back)
        return {
            id: stop.asset,
            title: stop.title,
            asset: stop.asset,
            layout: 'mono',
            heading: stop.heading,
            start: orient(stop.start),
            pins,
        }
    })
    return {
        id,
        owner: 'sample',
        revision: 1,
        tour: { title, description, entry: scenes[0].id, exit: '', scenes },
    }
}

export const exhibits: Exhibit[] = [
    {
        cover: 'old_hall',
        photographer: 'Sergej Majboroda',
        coordinates: '50.045° N  ·  35.433° E',
        edition: route('sharivka', 'Sharivka', 'Kharkiv region · Ukraine', [
            {
                asset: 'old_hall',
                title: 'Grand hall',
                heading: -91,
                start: at(-91, 7),
                forward: at(-91, -9),
            },
            {
                asset: 'large_corridor',
                title: 'Sun gallery',
                heading: 38,
                start: at(-24, 0),
                forward: at(-45, -11),
                back: at(-142, -19),
            },
            {
                asset: 'old_room',
                title: 'Bay window',
                heading: 121,
                start: at(2, 4),
                back: at(-141, -16),
            },
        ]),
    },
    {
        cover: 'smelting_tower_01',
        photographer: 'Savva Zakharov',
        coordinates: '53.225° N  ·  6.164° W',
        highlight: { asset: 'smelting_tower_interior', label: 'Look up', pose: at(0, 86) },
        edition: route('ballycorus', 'Ballycorus', 'County Dublin · Ireland', [
            {
                asset: 'smelting_tower_02',
                title: 'Hill path',
                heading: -144,
                start: at(-144, 3),
                forward: at(-151, -11),
            },
            {
                asset: 'smelting_tower_01',
                title: 'Stone arch',
                heading: -52,
                start: at(-52, 6),
                forward: at(-52, -14),
                back: at(135, -17),
            },
            {
                asset: 'smelting_tower_interior',
                title: 'Chimney',
                heading: -75,
                start: at(-75, 85),
                back: at(105, -12),
            },
        ]),
    },
    {
        cover: 'lythwood_terrace',
        photographer: 'Greg Zaal',
        coordinates: '29.438° S  ·  30.053° E',
        edition: route('lythwood', 'Lythwood', 'KwaZulu-Natal · South Africa', [
            {
                asset: 'lythwood_field',
                title: 'Meadow',
                heading: -94,
                start: at(-94, 0),
                forward: at(-94, -6),
            },
            {
                asset: 'lythwood_terrace',
                title: 'Terrace',
                heading: 18,
                start: at(18, 2),
                forward: at(19, -4),
                back: at(-155, -9),
            },
            {
                asset: 'lythwood_lounge',
                title: 'Lounge',
                heading: -125,
                start: at(-144, -5),
                forward: at(-163, -10),
                back: at(56, -10),
            },
            {
                asset: 'lythwood_room',
                title: 'Guest room',
                heading: null,
                start: at(104, -6),
                back: at(-115, -13),
            },
        ]),
    },
]

export const galleryURL = '/meridian/explore'
export const demoURL = (id: string): string => '/meridian/demo/' + id
export type Variant = 'thumb' | 'small' | 'large' | 'cover'
export const imageURL = (asset: string, variant: Variant): string =>
    '/meridian/gallery/' + asset + '-' + variant + '.webp'
