import { basename, join } from 'node:path'
import { copyFile, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { application } from '../server/http.ts'
import { Library } from '../server/store.ts'
import { audit, Rejected, outsideGit } from './inventory.ts'
import { stage, verify } from './stage.ts'
import { sample } from './sample.ts'

process.umask(0o077)

async function review(directory: string): Promise<void> {
    const root = await outsideGit(directory)
    await verify(root)
    // SQLite creates sidecars even for some read-only opens. Keep the sealed stage intact.
    const scratch = await mkdtemp(join(tmpdir(), 'meridian-review-'))
    try {
        const mediaRoot = join(root, 'library')
        const database = join(scratch, 'review.sqlite')
        await copyFile(join(mediaRoot, 'library.sqlite'), database)
        const lib = new Library(mediaRoot, database)
        const servers = [application(lib, 'review-draft'), application(lib, 'review-live')]
        try {
            await new Promise<void>((resolve, reject) => {
                process.once('SIGINT', resolve)
                process.once('SIGTERM', resolve)
                servers.forEach((server, i) => {
                    server.once('error', reject)
                    server.listen(4192 + i, '127.0.0.1', () =>
                        console.log(
                            (i ? 'Published' : 'Draft') +
                                ' review ready. Open the local links in review.json.',
                        ),
                    )
                })
            })
        } finally {
            for (const server of servers) {
                server.close()
                server.closeAllConnections()
            }
            lib.db.close()
        }
    } finally {
        await rm(scratch, { recursive: true, force: true })
    }
}

async function main([command, source, vault, ...extra]: string[]): Promise<void> {
    if (command === 'stage' && source && vault && extra.length === 1 && /^\d+,\d+,\d+$/.test(extra[0])) {
        const [drafts, published, objects] = extra[0].split(',').map(Number)
        console.log(basename(await stage(source, vault, { drafts, published, objects })))
        return
    }
    if (source && !extra.length) {
        if (!vault)
            switch (command) {
                case 'sample':
                    return sample(source)
                case 'plan': {
                    const { summary } = await audit(source)
                    console.log(JSON.stringify(summary, null, 4))
                    if (summary.problems.length) process.exitCode = 1
                    return
                }
                case 'verify':
                    await verify(source)
                    console.log('Stage verified.')
                    return
                case 'review':
                    return review(source)
            }
    }
    throw new Rejected(
        'Usage: migrate sample <new-directory> | plan <source> | stage <source> <vault> <drafts,published,objects> | verify <stage> | review <stage>',
    )
}
try {
    await main(process.argv.slice(2))
} catch (error) {
    console.error(
        error instanceof Rejected
            ? error.message
            : 'Stopped. Check the private bundle, directory permissions and available ports.',
    )
    process.exitCode = 1
}
