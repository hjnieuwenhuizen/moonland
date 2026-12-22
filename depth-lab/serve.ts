import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { transform } from 'esbuild'
import { assets, estimates, grids } from './catalog.ts'

const address = '127.0.0.1:4194'
const files = new Map([
    ['/', 'depth-lab/index.html'],
    ['/style.css', 'depth-lab/style.css'],
    ['/web/features.ts', 'web/features.ts'],
    ['/web/registration.ts', 'web/registration.ts'],
    ['/web/parallax.ts', 'web/parallax.ts'],
    ['/web/walk.ts', 'web/walk.ts'],
    ['/web/walking-shader.ts', 'web/walking-shader.ts'],
    ['/domain/tour.ts', 'domain/tour.ts'],
    ['/hosting/showcase.ts', 'hosting/showcase.ts'],
    ['/depth-lab/control.ts', 'depth-lab/control.ts'],
    ['/depth-lab/view.ts', 'depth-lab/view.ts'],
    ['/moon.svg', 'maintenance/moon.svg'],
])
for (const name of [
    'anton-latin-400-normal',
    'space-grotesk-latin-wght-normal',
    'manrope-latin-wght-normal',
]) {
    files.set('/' + name + '.woff2', 'prototype/assets/' + name + '.woff2')
}
for (const asset of assets.keys()) {
    for (const size of ['large', 'small', 'thumb']) {
        const name = asset + '-' + size + '.webp'
        files.set('/photos/' + name, 'hosting/gallery/' + name)
    }
}

const types: Record<string, string> = {
    html: 'text/html',
    css: 'text/css',
    ts: 'text/javascript',
    woff2: 'font/woff2',
    webp: 'image/webp',
    svg: 'image/svg+xml',
}

createServer(async (req, res) => {
    const url = req.url ?? ''
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader(
        'Content-Security-Policy',
        "default-src 'self'; frame-ancestors 'none'; base-uri 'none'; object-src 'none'",
    )
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    if (
        req.headers.host !== address ||
        req.method !== 'GET' ||
        (req.headers.origin && req.headers.origin !== 'http://' + address)
    ) {
        res.writeHead(403).end()
        return
    }
    try {
        if (url === '/paths') {
            res.writeHead(200, { 'Content-Type': 'application/json' }).end(
                JSON.stringify({ estimates, grids }),
            )
            return
        }
        if (url.startsWith('/depth/')) {
            const map = assets.get(url.slice(7))
            if (map) {
                const values = map.slice().sort()
                const high = values[Math.floor(0.995 * values.length)]
                const bytes = Uint8Array.from(map, (v) =>
                    Math.round(255 * Math.sqrt(Math.min(1, v / high))),
                )
                res.writeHead(200, { 'Content-Type': 'application/octet-stream' }).end(bytes)
                return
            }
        }
        const path = files.get(url)
        if (!path) {
            res.writeHead(404).end()
            return
        }
        const ext = path.split('.').at(-1)!
        const data = await readFile(path)
        const body =
            ext === 'ts' ? (await transform(data, { loader: 'ts', target: 'es2022' })).code : data
        res.writeHead(200, { 'Content-Type': types[ext] }).end(body)
    } catch {
        res.writeHead(500).end('Preview unavailable')
    }
}).listen(4194, '127.0.0.1', () => console.log('Depth comparison at http://' + address))
