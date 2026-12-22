import { readFile } from 'node:fs/promises'
import { ingest } from './media.ts'
import type { Library } from './store.ts'
import type { Scene, Tour } from '../domain/tour.ts'

export async function seed(lib: Library): Promise<void> {
    if (lib.db.prepare('SELECT 1 FROM tours LIMIT 1').get()) return
    const scenes: Scene[] = []
    for (const [id, title, heading, yaw, pitch, target] of [
        ['deck', 'Sun Deck', 8.5, -12, -11, 'overlook'],
        ['overlook', 'Overlook', -66, 180, -6, 'deck'],
    ] as const) {
        const bytes = await readFile(new URL('../prototype/assets/' + id + '.jpg', import.meta.url))
        const asset = await ingest(lib, 'local', bytes, 'mono')
        scenes.push({
            id,
            title,
            asset,
            layout: 'mono',
            heading,
            start: { yaw: -18, pitch: -4 },
            pins: [
                { id: 'walk', label: '', yaw, pitch, scale: 1, target: { kind: 'scene', id: target } },
            ],
        })
    }
    const draft: Tour = {
        title: 'Sundowner',
        description: 'South Africa   /   KwaZulu-Natal',
        exit: '',
        entry: 'deck',
        scenes,
    }
    lib.import([{ owner: 'local', id: 'sundowner', draft, published: draft }])
}
