import { depthAssets } from './depth-assets.ts'
import { depthURL } from '../web/depth-url.ts'
import { createHash } from 'node:crypto'
import { createServer, type IncomingMessage, type Server } from 'node:http'
import { readFile } from 'node:fs/promises'
import { transform } from 'esbuild'
import { ZodError } from 'zod'
import { publishedAlias } from '../migration/legacy.ts'
import { tourPath } from '../domain/tour.ts'
import type { Library } from './store.ts'
import { imagePath, ingest, maxBytes } from './media.ts'
import { Problem, layout, revision } from './validation.ts'

const vendors = new Map([
    ['/vendor/preact', 'preact/dist/preact.mjs'],
    ['/vendor/hooks', 'preact/hooks/dist/hooks.mjs'],
    ['/vendor/jsx', 'preact/jsx-runtime/dist/jsxRuntime.mjs'],
])
const read = (file: string) => readFile(new URL('../' + file, import.meta.url))
const absent = () => new Problem(404, 'Tour unavailable.')
async function body(req: IncomingMessage, max: number): Promise<Buffer> {
    let length = 0
    const chunks: Buffer[] = []
    for await (const chunk of req) {
        length += chunk.length
        if (length > max) throw new Problem(413, 'Upload too large.')
        chunks.push(chunk)
    }
    return Buffer.concat(chunks)
}

type Surface = 'studio' | 'viewer' | 'review-draft' | 'review-live'
export function application(lib: Library, surface: Surface): Server {
    const studio = surface === 'studio'
    const live = surface === 'viewer' || surface === 'review-live'
    const viewerPort = studio || surface === 'viewer' ? 4191 : 4193
    let importing = false
    return createServer(async (req, res) => {
        const host = '127.0.0.1:' + req.socket.localPort
        const origin = 'http://' + host
        const send = (type: string, data: string | Buffer) => {
            res.writeHead(200, { 'Content-Type': type })
            res.end(data)
        }
        const json = (value: unknown) => send('application/json', JSON.stringify(value))
        res.setHeader('Cache-Control', 'no-store')
        res.setHeader('X-Content-Type-Options', 'nosniff')
        res.setHeader('Referrer-Policy', 'no-referrer')
        res.setHeader('Cross-Origin-Resource-Policy', 'same-origin')
        res.setHeader(
            'Content-Security-Policy',
            "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'",
        )
        try {
            if (req.headers.host !== host || (req.headers.origin && req.headers.origin !== origin))
                throw absent()
            const raw = req.url ?? ''
            const { pathname, searchParams } = new URL(raw, origin)
            const api = /^\/api\/tours\/([\w-]+)\/([\w-]+)(?:\/(publish))?$/.exec(pathname)
            const page = /^\/t\/([\w-]+)\/([\w-]+)$/.exec(pathname)
            if (req.method === 'GET') {
                if (studio && pathname.startsWith(depthURL)) {
                    res.setHeader(
                        'Content-Security-Policy',
                        "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; connect-src 'self'",
                    )
                    const name = pathname.slice(depthURL.length)
                    if (name === 'worker.js') {
                        const { code } = await transform(await read('web/depth-worker.ts'), {
                            loader: 'ts',
                            target: 'es2022',
                        })
                        return send('text/javascript', code)
                    }
                    const file = depthAssets.get(name)
                    if (!file) throw absent()
                    const type = name.endsWith('.mjs')
                        ? 'text/javascript'
                        : name.endsWith('.wasm')
                          ? 'application/wasm'
                          : 'application/octet-stream'
                    return send(type, await read(file))
                }
                if (pathname === '/showcase') {
                    const pair = publishedAlias(raw)
                    if (!pair) throw absent()
                    lib.read(...pair, true)
                    res.writeHead(302, {
                        Location: 'http://127.0.0.1:' + viewerPort + tourPath(...pair),
                    }).end()
                    return
                }
                if (page || pathname === '/') {
                    if (page) lib.read(page[1], page[2], live)
                    else if (!studio) throw absent()
                    const html = await read('web/index.html')
                    const imports = html
                        .toString()
                        .match(/<script type="importmap">([^<]+)<\/script>/)?.[1]
                    if (!imports) throw Error('Missing imports')
                    const hash = createHash('sha256').update(imports).digest('base64')
                    const policy = String(res.getHeader('Content-Security-Policy'))
                    res.setHeader(
                        'Content-Security-Policy',
                        policy.replace("script-src 'self'", "script-src 'self' 'sha256-" + hash + "'"),
                    )
                    return send('text/html', html)
                }
                if (api && !api[3]) return json(lib.read(api[1], api[2], live))
                if (studio && pathname === '/api/tours')
                    return json(lib.list(searchParams.get('owner') ?? 'local'))
                const file = /^\/media\/([\w-]+)\/([\w-]+)\/([a-f0-9]{64})\/(thumb|small|large)$/.exec(
                    pathname,
                )
                if (file) {
                    const [, owner, id, key, size] = file
                    const version = lib.read(owner, id, live)
                    if (!version.tour.scenes.some((s) => s.asset === key)) throw absent()
                    return send(
                        'image/jpeg',
                        await readFile(imagePath(lib.root, key, size as 'thumb' | 'small' | 'large')),
                    )
                }
                if (pathname === '/style.css') return send('text/css', await read('web/style.css'))
                if (pathname === '/moon.svg')
                    return send('image/svg+xml', await read('maintenance/moon.svg'))
                if (/^\/fonts\/[\w-]+\.woff2$/.test(pathname))
                    return send('font/woff2', await read('prototype/assets/' + pathname.slice(7)))
                if (vendors.has(pathname))
                    return send('text/javascript', await read('node_modules/' + vendors.get(pathname)))
                if (/^\/(?:web\/[a-z-]+\.tsx?|domain\/tour\.ts)$/.test(pathname)) {
                    const source = await read(pathname.slice(1))
                    const { code } = await transform(source, {
                        loader: pathname.endsWith('tsx') ? 'tsx' : 'ts',
                        jsx: 'automatic',
                        jsxImportSource: 'preact',
                        target: 'es2022',
                    })
                    return send('text/javascript', code)
                }
                throw absent()
            }
            if (
                !studio ||
                req.method !== 'POST' ||
                req.headers.origin !== origin ||
                req.headers['x-meridian'] !== 'studio'
            )
                throw absent()
            if (pathname === '/api/upload') {
                if (importing) throw new Problem(429, 'An image is being processed. Try again shortly.')
                importing = true
                try {
                    const bytes = await body(req, maxBytes)
                    const asset = await ingest(
                        lib,
                        'local',
                        bytes,
                        layout.parse(searchParams.get('layout')),
                    )
                    return json({ asset })
                } finally {
                    importing = false
                }
            }
            const data = JSON.parse((await body(req, 4 * 1024 * 1024)).toString())
            if (pathname === '/api/tours') return json(lib.create('local', data.title))
            if (api && api[1] === 'local') {
                const rev = revision.parse(data.revision)
                return json(
                    api[3]
                        ? lib.publish('local', api[2], rev)
                        : lib.save('local', api[2], rev, data.tour),
                )
            }
            throw absent()
        } catch (err) {
            const problem =
                err instanceof Problem
                    ? err
                    : err instanceof ZodError || err instanceof SyntaxError
                      ? new Problem(400, 'Invalid request.')
                      : new Problem(500, 'Cannot complete this operation.')
            res.writeHead(problem.status, { 'Content-Type': 'text/plain' }).end(problem.message)
        }
    })
}
