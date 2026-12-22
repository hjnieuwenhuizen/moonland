import { DatabaseSync } from 'node:sqlite'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { Problem, validate, identifier } from './validation.ts'
import type { Edition, Listing, Tour } from '../domain/tour.ts'

export class Library {
    readonly db: DatabaseSync
    readonly root: string
    constructor(root: string, reviewDatabase?: string) {
        this.root = root
        if (reviewDatabase) {
            this.db = new DatabaseSync(reviewDatabase, { readOnly: true })
            return
        }
        mkdirSync(root, { recursive: true, mode: 0o700 })
        this.db = new DatabaseSync(join(root, 'library.sqlite'))
        this.db.exec(`
            PRAGMA journal_mode=WAL;
            PRAGMA busy_timeout=3000;
            CREATE TABLE IF NOT EXISTS versions (
                owner TEXT, id TEXT, revision INTEGER, body TEXT NOT NULL,
                PRIMARY KEY(owner,id,revision)
            );
            CREATE TABLE IF NOT EXISTS tours (
                owner TEXT, id TEXT, draft INTEGER NOT NULL, live INTEGER,
                PRIMARY KEY(owner,id)
            );
            CREATE TABLE IF NOT EXISTS assets (
                owner TEXT, digest TEXT, layout TEXT NOT NULL, PRIMARY KEY(owner,digest)
            );
        `)
    }
    transaction<T>(work: () => T): T {
        this.db.exec('BEGIN IMMEDIATE')
        try {
            const value = work()
            this.db.exec('COMMIT')
            return value
        } catch (error) {
            this.db.exec('ROLLBACK')
            throw error
        }
    }
    list(owner: string): Listing[] {
        return this.db
            .prepare(
                `SELECT t.owner,t.id,t.draft AS revision,t.live,
            json_extract(v.body,'$.title') AS title,json_array_length(v.body,'$.scenes') AS count
            FROM tours t JOIN versions v ON v.owner=t.owner AND v.id=t.id AND v.revision=t.draft
            WHERE t.owner=? ORDER BY t.rowid DESC`,
            )
            .all(owner) as unknown as Listing[]
    }
    read(owner: string, id: string, live: boolean): Edition {
        const row = this.db
            .prepare(
                `SELECT revision,body FROM versions v JOIN tours t USING(owner,id)
            WHERE t.owner=? AND t.id=? AND revision=${live ? 't.live' : 't.draft'}`,
            )
            .get(owner, id)
        if (!row) throw new Problem(404, 'Tour unavailable.')
        return { owner, id, revision: Number(row.revision), tour: JSON.parse(String(row.body)) }
    }
    private write(owner: string, id: string, revision: number, input: Tour): void {
        const tour = validate(input)
        const exists = this.db.prepare('SELECT layout FROM assets WHERE owner=? AND digest=?')
        for (const s of tour.scenes) {
            if (exists.get(owner, s.asset)?.layout !== s.layout)
                throw new Problem(422, 'Unknown image or stereo layout.')
            for (const { target } of s.pins) {
                if (
                    target.kind === 'tour' &&
                    (target.id === id ||
                        !this.db
                            .prepare('SELECT 1 FROM tours WHERE owner=? AND id=?')
                            .get(owner, target.id))
                )
                    throw new Problem(422, 'Invalid linked tour.')
            }
        }
        this.db
            .prepare('INSERT INTO versions VALUES(?,?,?,?)')
            .run(owner, id, revision, JSON.stringify(tour))
    }
    create(owner: string, title: string): Edition {
        const id = randomUUID()
        return this.transaction(() => {
            this.db.prepare('INSERT INTO tours VALUES(?,?,1,NULL)').run(owner, id)
            this.write(owner, id, 1, { title, description: '', scenes: [], entry: null, exit: '' })
            return this.read(owner, id, false)
        })
    }
    save(owner: string, id: string, expected: number, tour: Tour): Edition {
        return this.transaction(() => {
            const updated = this.db
                .prepare('UPDATE tours SET draft=draft+1 WHERE owner=? AND id=? AND draft=?')
                .run(owner, id, expected)
            if (!updated.changes)
                throw new Problem(409, 'Draft changed elsewhere. Reload before editing again.')
            this.write(owner, id, expected + 1, tour)
            return this.read(owner, id, false)
        })
    }
    publish(owner: string, id: string, expected: number): Edition {
        return this.transaction(() => {
            const draft = this.read(owner, id, false)
            if (draft.revision !== expected)
                throw new Problem(409, 'Draft changed. Reload before publishing.')
            if (!draft.tour.entry) throw new Problem(422, 'Add a panorama first.')
            for (const scene of draft.tour.scenes)
                for (const { target } of scene.pins) {
                    if (
                        target.kind === 'tour' &&
                        !this.db
                            .prepare('SELECT 1 FROM tours WHERE owner=? AND id=? AND live IS NOT NULL')
                            .get(owner, target.id)
                    )
                        throw new Problem(422, 'Publish linked tours first.')
                }
            this.db.prepare('UPDATE tours SET live=draft WHERE owner=? AND id=?').run(owner, id)
            return draft
        })
    }
    // Seed all identities first so forward and cyclic links can be validated together.
    import(rows: { owner: string; id: string; draft: Tour; published?: Tour }[]): void {
        this.transaction(() => {
            for (const row of rows) {
                identifier.parse(row.owner)
                identifier.parse(row.id)
                this.db
                    .prepare('INSERT INTO tours VALUES(?,?,?,?)')
                    .run(row.owner, row.id, row.published ? 2 : 1, row.published ? 1 : null)
            }
            for (const row of rows) {
                if (row.published) this.write(row.owner, row.id, 1, row.published)
                this.write(row.owner, row.id, row.published ? 2 : 1, row.draft)
            }
        })
    }
}
