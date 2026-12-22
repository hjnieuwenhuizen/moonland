import { depthAssets } from '../server/depth-assets.ts'
import { depthURL } from '../web/depth-url.ts'
import { build, transform } from 'esbuild'
import { readFile, copyFile, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { basename, join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { Library } from '../server/store.ts'
import { exhibits, imageURL } from './showcase.ts'
import { fitDemos } from './demo-depth.ts'
import { seed } from '../server/sample.ts'

const output = 'dist/meridian'
const scratch = await mkdtemp(join(tmpdir(), 'meridian-seed-'))
const lib = new Library(scratch)
try {
    await seed(lib)
    const sample = lib.read('local', 'sundowner', true)
    // A dirty output directory could accidentally ship files from a previous build.
    await mkdir('dist')
    await mkdir(output)
    await mkdir(output + '/photos')
    await mkdir(output + '/fonts')
    await mkdir(output + '/gallery')
    const depth = 'dist' + depthURL
    await mkdir(depth, { recursive: true })
    for (const [name, path] of depthAssets) await copyFile(path, depth + name)
    const worker = await transform(await readFile('web/depth-worker.ts'), {
        loader: 'ts',
        target: 'es2022',
        minify: true,
    })
    await writeFile(depth + 'worker.js', worker.code)
    for (const { edition, cover } of exhibits) {
        const assets = [imageURL(cover, 'cover')]
        for (const { asset } of edition.tour.scenes) {
            for (const size of ['thumb', 'small', 'large'] as const) assets.push(imageURL(asset, size))
        }
        for (const url of assets) await copyFile('hosting/gallery/' + basename(url), 'dist' + url)
    }
    for (const name of ['index.html', 'maintenance.css', 'orbit.svg', 'moon.svg', 'service-worker.js']) {
        await copyFile('maintenance/' + name, 'dist/' + name)
    }
    for (const name of [
        'anton-latin-400-normal',
        'manrope-latin-wght-normal',
        'space-grotesk-latin-wght-normal',
    ]) {
        await copyFile('prototype/assets/' + name + '.woff2', output + '/fonts/' + name + '.woff2')
        const license = name.split('-latin')[0] + '-LICENSE.txt'
        await copyFile('prototype/assets/' + license, output + '/fonts/' + license)
    }
    for (const { asset, id } of sample.tour.scenes) {
        for (const size of ['thumb', 'small', 'large']) {
            const source = id + (size === 'large' ? '' : '-' + size) + '.jpg'
            await copyFile(
                'prototype/assets/' + source,
                output + '/photos/' + asset + '-' + size + '.jpg',
            )
        }
    }
    await copyFile('prototype/assets/deck-small.jpg', output + '/terrace.jpg')
    const demos = await fitDemos(sample)
    const result = await build({
        entryPoints: ['web/app.tsx', 'web/style.css'],
        outdir: output,
        entryNames: '[name]-[hash]',
        bundle: true,
        format: 'esm',
        target: 'es2022',
        minify: true,
        metafile: true,
        external: ['/meridian/fonts/*', '/meridian/terrace.jpg'],
        define: { SUNDOWNER: JSON.stringify(sample), FITTED_DEMOS: JSON.stringify(demos) },
        plugins: [
            {
                name: 'hosted-library',
                setup(context) {
                    context.onResolve({ filter: /^\.\/api\.ts$/ }, () => ({
                        path: resolve('hosting/adapter.ts'),
                    }))
                    context.onLoad({ filter: /\/web\/style\.css$/ }, async (args) => {
                        const css =
                            (await readFile(args.path, 'utf8')) +
                            '\n' +
                            (await readFile('hosting/explore.css', 'utf8'))
                        return { contents: css.replaceAll('/fonts/', '/meridian/fonts/'), loader: 'css' }
                    })
                },
            },
        ],
    })
    const inputs = Object.keys(result.metafile.inputs)
    if (
        !inputs.includes('hosting/adapter.ts') ||
        inputs.includes('web/api.ts') ||
        inputs.some((p) => p.startsWith('migration/'))
    ) {
        throw Error('Unexpected dependencies in browser release')
    }
    const files = Object.keys(result.metafile.outputs)
    const entry = (suffix: string) => {
        const file = files.find((name) => name.endsWith(suffix))
        if (!file) throw Error('Missing browser entry')
        return file.replace(/^dist/, '')
    }
    await writeFile(
        output + '/index.html',
        `<!doctype html>
<html lang="en">
    <head>
        <meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
        <meta name="theme-color" content="#15131d">
        <title>MoonLand · Meridian</title>
        <link rel="icon" href="/moon.svg">
        <link rel="stylesheet" href="${entry('.css')}">
    </head>
    <body>
        <div id="root"></div>
        <script type="module" src="${entry('.js')}"></script>
    </body>
</html>
`,
    )
} finally {
    lib.db.close()
    await rm(scratch, { recursive: true, force: true })
}
