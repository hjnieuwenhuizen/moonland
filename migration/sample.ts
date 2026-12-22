import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { legacySample } from '../prototype/sample.ts'
import { names, origin } from '../prototype/renderer.ts'
import { checksum } from '../server/media.ts'
import { outsideGit, type Bundle } from './inventory.ts'

export async function sample(directory: string): Promise<void> {
    await outsideGit(dirname(directory))
    await mkdir(directory, { mode: 0o700 })
    const documents = [legacySample('draft'), legacySample('published')]
    const objects: Bundle['objects'] = []
    for (const [i, name] of names.entries()) {
        const bytes = await readFile(
            new URL('../prototype/assets/' + name + '-small.jpg', import.meta.url),
        )
        const digest = checksum(bytes)
        await writeFile(join(directory, digest), bytes, { flag: 'wx', mode: 0o600 })
        objects.push({
            path: 'example/sundowner/' + name + '.jpg',
            generation: '1',
            digest,
            layout: 'mono',
            heading: origin[i],
        })
        for (const doc of documents) {
            Object.assign(doc.tourData.views[i], { start: { yaw: origin[i] - 18, pitch: -4 } })
        }
    }
    objects.push({ ...objects[0], path: 'example/sundowner/unused.jpg' })
    await writeFile(
        join(directory, 'inventory.json'),
        JSON.stringify(
            {
                bucket: 'sample.invalid',
                documents,
                objects,
            } satisfies Bundle,
            null,
            4,
        ),
        { flag: 'wx', mode: 0o600 },
    )
}
