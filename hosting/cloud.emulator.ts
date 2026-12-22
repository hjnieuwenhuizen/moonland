import { test } from 'node:test'
import assert from 'node:assert/strict'
import { initializeApp, deleteApp } from 'firebase/app'
import { getAuth, connectAuthEmulator, createUserWithEmailAndPassword } from 'firebase/auth'
import {
    getFirestore,
    connectFirestoreEmulator,
    doc,
    getDoc,
    getDocs,
    collection,
    setDoc,
    Bytes,
    writeBatch,
} from 'firebase/firestore/lite'
import { fitPath } from '../web/geometry.ts'
import { cloudStore } from './cloud-store.ts'
import type { Edition } from '../domain/tour.ts'

const fixture: Edition = {
    owner: 'local',
    id: 'sundowner',
    revision: 1,
    tour: {
        title: 'Deck',
        description: '',
        entry: null,
        exit: '',
        scenes: [],
    },
}

test(
    'cloud revisions, public links, cross-account isolation and withdrawal',
    { timeout: 60_000 },
    async (t) => {
        const client = async (name: string, login = true) => {
            const app = initializeApp({ projectId: 'demo-meridian', apiKey: 'fake' }, name)
            t.after(() => deleteApp(app))
            const auth = getAuth(app)
            connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true })
            const db = getFirestore(app)
            connectFirestoreEmulator(db, '127.0.0.1', 8088)
            if (login)
                await createUserWithEmailAndPassword(auth, name + '@example.test', crypto.randomUUID())
            return { uid: auth.currentUser?.uid ?? null, db }
        }
        const author = await client('author')
        const other = await client('other')
        const visitor = await client('visitor', false)
        const home = cloudStore(author.db, author.uid, '', fixture)
        const { id, tour } = await home.create('Sun')
        const editor = cloudStore(author.db, author.uid, id, fixture)
        const viewer = cloudStore(visitor.db, null, id, fixture)
        assert.equal((await home.list()).length, 1)
        const draftPath = 'meridianAccounts/' + author.uid + '/tours/' + id
        for (const { db } of [other, visitor]) {
            await assert.rejects(getDoc(doc(db, draftPath)), { code: 'permission-denied' })
            await assert.rejects(setDoc(doc(db, draftPath), { revision: 34 }), {
                code: 'permission-denied',
            })
            await assert.rejects(getDocs(collection(db, 'meridianPublic')), {
                code: 'permission-denied',
            })
        }
        await assert.rejects(viewer.read(), /unavailable/)
        const asset = 'b'.repeat(64)
        const path = 'meridianKeys/' + id + '/images/' + asset + '/parts/'
        const row = { count: 1, bytes: Bytes.fromUint8Array(new Uint8Array([1, 2, 3])) }
        const batch = writeBatch(author.db)
        for (const part of ['thumb-0', 'original-0', 'large-0'])
            batch.set(doc(author.db, path + part), row)
        await batch.commit()
        await assert.rejects(setDoc(doc(author.db, path + 'original-0'), row), {
            code: 'permission-denied',
        })
        await assert.rejects(getDoc(doc(visitor.db, path + 'thumb-0')), { code: 'permission-denied' })
        await assert.rejects(setDoc(doc(other.db, path + 'small-0'), row), { code: 'permission-denied' })
        tour.entry = 'deck'
        tour.scenes.push({
            id: 'deck',
            title: 'Sun',
            asset,
            heading: null,
            pins: [],
            layout: 'mono',
            start: { yaw: 0, pitch: 0 },
        })
        const walk = fitPath(
            { yaw: 14, pitch: -10 },
            undefined,
            () => 3,
            () => 4,
        )
        tour.scenes.push({ ...tour.scenes[0], id: 'garden', pins: [] })
        tour.scenes[0].pins.push({
            id: 'out',
            target: { kind: 'scene', id: 'garden' },
            label: '',
            scale: 1,
            yaw: 14,
            pitch: -10,
            walk,
        })
        await editor.save(1, tour)
        await assert.rejects(editor.save(1, tour), /changed/)
        await assert.rejects(
            setDoc(doc(author.db, 'meridianPublic', id), { revision: 2, manifest: 'wrong', assets: [] }),
            { code: 'permission-denied' },
        )
        await editor.publish(2)
        assert.deepEqual((await viewer.read()).tour.scenes[0].pins[0].walk, walk)
        assert.equal((await viewer.read()).tour.title, 'Sun')
        assert.equal((await viewer.media(asset, 'large')).size, 3)
        await assert.rejects(getDoc(doc(visitor.db, path + 'original-0')), { code: 'permission-denied' })
        await editor.save(2, { ...tour, title: 'New draft' })
        assert.equal((await viewer.read()).tour.title, 'Sun')
        await editor.unpublish(3)
        await assert.rejects(viewer.read(), /unavailable/)
        await assert.rejects(getDoc(doc(visitor.db, path + 'large-0')), { code: 'permission-denied' })
    },
)
