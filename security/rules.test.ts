import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { initializeTestEnvironment, assertFails } from '@firebase/rules-unit-testing'
import { doc, getDoc, getDocs, collection, setDoc, deleteDoc } from 'firebase/firestore'
import { ref, uploadBytes, getMetadata, listAll, deleteObject, getBytes } from 'firebase/storage'

const rules = (name: string) =>
    readFile(
        new URL(
            '../' + name + (name === 'firestore' ? '.meridian.rules' : '.maintenance.rules'),
            import.meta.url,
        ),
        'utf8',
    )

test('Meridian hosting requires zero client access to legacy data', { timeout: 90000 }, async (t) => {
    const env = await initializeTestEnvironment({
        projectId: 'demo-meridian',
        firestore: { host: '127.0.0.1', port: 8088, rules: await rules('firestore') },
        storage: { host: '127.0.0.1', port: 9199, rules: await rules('storage') },
    })
    t.after(() => env.cleanup())
    const paths = [
        'users/tester',
        'unPublishedTours/tester/tours/sun',
        'publishedTours/tester/tours/sun',
        'users/tester/unPublishedTours/sun',
        'users/tester/publishedTours/sun',
        'other/test',
    ]
    const image = 'tester/sun/example.jpg'
    await env.withSecurityRulesDisabled(async (ctx) => {
        const db = ctx.firestore()
        for (const path of paths) await setDoc(doc(db, path), { title: 'Synthetic' })
        await uploadBytes(ref(ctx.storage(), image), new Uint8Array([1]))
    })
    for (const ctx of [
        env.unauthenticatedContext(),
        env.authenticatedContext('tester'),
        env.authenticatedContext('other', { admin: true }),
    ]) {
        const db = ctx.firestore()
        for (const path of paths) {
            const item = doc(db, path)
            await assertFails(getDoc(item))
            await assertFails(setDoc(item, { title: 'changed' }))
            await assertFails(deleteDoc(item))
        }
        await assertFails(setDoc(doc(db, 'users/new'), { title: 'new' }))
        await assertFails(getDocs(collection(db, 'users/tester/publishedTours')))
        const storage = ctx.storage()
        const file = ref(storage, image)
        await assertFails(getMetadata(file))
        await assertFails(getBytes(file))
        await assertFails(listAll(ref(storage, 'tester')))
        await assertFails(uploadBytes(ref(storage, 'tester/sun/new.jpg'), new Uint8Array([1])))
        await assertFails(deleteObject(file))
    }
})
