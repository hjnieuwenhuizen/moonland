import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFile, unlink, writeFile } from 'node:fs/promises'
import sharp from 'sharp'
import { exhibits } from '../hosting/showcase.ts'

const root = '.depth.local/'
const checkpoint = await readFile(root + 'DA360_small.pth')
const digest = createHash('sha256').update(checkpoint).digest('hex')
if (digest !== 'cba5dfeeb2199b4a7089a98ce08c7506c1e5ea12b22c3e4ad51cbdb15150dd74')
    throw Error('Expected the published DA360 Small checkpoint')

const assets = exhibits.flatMap(({ edition }) => edition.tour.scenes.map((scene) => scene.asset))
for (const asset of assets) {
    const input = await sharp('hosting/gallery/' + asset + '-large.webp')
        .resize(1036, 518)
        .removeAlpha()
        .raw()
        .toBuffer()
    await writeFile(root + asset + '.rgb', input)
}
try {
    execFileSync(root + 'venv/bin/python', ['-I', 'depth-lab/estimate.py', ...assets], {
        stdio: 'inherit',
        env: { ...process.env, OMP_NUM_THREADS: '2', OPENBLAS_NUM_THREADS: '1' },
    })
} finally {
    for (const asset of assets) await unlink(root + asset + '.rgb')
}
