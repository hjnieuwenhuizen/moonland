// Local design study only. Run with Node 24. Serve only the preview files.
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { stripTypeScriptTypes } from 'node:module'

const types = {
    html: 'text/html',
    css: 'text/css',
    ts: 'text/javascript',
    jpg: 'image/jpeg',
    woff2: 'font/woff2',
    txt: 'text/plain',
}
createServer(async (req, res) => {
    const path = req.url.split('?')[0]
    const name = path === '/' ? 'index.html' : path.slice(1)
    const ext = name.split('.').at(-1)
    if (
        !/^(index\.html|style\.css|main\.ts|renderer\.ts|migration\/legacy\.ts|sample\.ts|assets\/[\w-]+\.(jpg|woff2|txt))$/.test(
            name,
        )
    ) {
        res.writeHead(404).end()
        return
    }
    try {
        const file = await readFile(
            new URL(name === 'migration/legacy.ts' ? '../migration/legacy.ts' : name, import.meta.url),
        )
        const body = ext === 'ts' ? stripTypeScriptTypes(file.toString()) : file
        res.writeHead(200, {
            'Content-Type': types[ext],
            'Cache-Control': 'no-store',
            'Content-Security-Policy':
                "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'",
        })
        res.end(body)
    } catch {
        res.writeHead(500).end('Preview file unavailable')
    }
}).listen(4188, '127.0.0.1', () => console.log('MoonLand • http://127.0.0.1:4188'))
