import { render, type JSX } from 'preact'
import { useState } from 'preact/hooks'
import { initializeApp } from 'firebase/app'
import {
    getAuth,
    GoogleAuthProvider,
    signInWithEmailAndPassword,
    signInWithPopup,
    signOut,
    type Auth,
} from 'firebase/auth'
import { getFirestore } from 'firebase/firestore/lite'
import { Logo, Icon } from '../web/icons.tsx'
import { cloudStore } from './cloud-store.ts'
import type { Edition, Listing } from '../domain/tour.ts'

declare const SUNDOWNER: Edition
type Store = ReturnType<typeof cloudStore>
let session: Auth | undefined
export async function logout(): Promise<void> {
    if (session) await signOut(session)
    location.replace('/meridian/studio')
}

function SignIn({ auth }: { auth: Auth }): JSX.Element {
    const [busy, setBusy] = useState(false)
    const [error, setError] = useState('')
    async function login(provider: () => Promise<unknown>) {
        setBusy(true)
        setError('')
        try {
            await provider()
            location.reload()
        } catch (e) {
            const code = (e as { code?: string }).code
            setError(
                code === 'auth/popup-closed-by-user'
                    ? 'Sign-in cancelled.'
                    : code === 'auth/popup-blocked'
                      ? 'Allow pop-ups to use Google sign-in.'
                      : code === 'auth/operation-not-allowed' ||
                          code === 'auth/admin-restricted-operation'
                        ? 'Registration is closed. Use an existing MoonLand account.'
                        : 'Sign-in failed. Check your account and connection.',
            )
            setBusy(false)
        }
    }
    return (
        <main class="account">
            <section>
                <Logo />
                <div>
                    <small>Meridian / Studio</small>
                    <h1>Sign in</h1>
                    <p>Use your existing MoonLand account to create tours and share them by link.</p>
                </div>
                <button
                    class="primary"
                    disabled={busy}
                    onClick={() => login(() => signInWithPopup(auth, new GoogleAuthProvider()))}
                >
                    Continue with Google <Icon name="next" />
                </button>
                <form
                    onSubmit={(event) => {
                        event.preventDefault()
                        const fields = new FormData(event.currentTarget)
                        void login(() =>
                            signInWithEmailAndPassword(
                                auth,
                                String(fields.get('email')).trim(),
                                String(fields.get('password')),
                            ),
                        )
                    }}
                >
                    <label>
                        Email
                        <input name="email" type="email" autoComplete="username" required />
                    </label>
                    <label>
                        Password
                        <input
                            name="password"
                            type="password"
                            autoComplete="current-password"
                            required
                        />
                    </label>
                    <button class="option" disabled={busy}>
                        Sign in with email <Icon name="right" />
                    </button>
                </form>
                {error && <p role="alert">{error}</p>}
                <a href="/meridian/">Walk the sample tour</a>
            </section>
            <div class="account-photo">
                <small>01 / Sun Deck · South Africa</small>
            </div>
        </main>
    )
}

function Home({ store, projects }: { store: Store; projects: Listing[] }): JSX.Element {
    const [busy, setBusy] = useState(false)
    const [error, setError] = useState('')
    async function start(title: string, example = false) {
        setBusy(true)
        try {
            const item = await store.create(title, example ? SUNDOWNER.tour : undefined)
            location.assign('/meridian/studio/' + item.id + '#edit')
        } catch {
            setError('Could not create a tour. Check your connection or account.')
            setBusy(false)
        }
    }
    return (
        <main class="account">
            <section>
                <Logo />
                <div>
                    <small>Meridian / Cloud studio</small>
                    <h1>Your tours</h1>
                    <p>New tours are private until you publish a link.</p>
                </div>
                {projects.map((project) => (
                    <a
                        class="cloud-project"
                        key={project.id}
                        href={'/meridian/studio/' + project.id + '#edit'}
                    >
                        {project.title}
                        <small>
                            {project.count} scenes · {project.live ? 'Shared' : 'Draft'}
                        </small>
                    </a>
                ))}
                <form
                    onSubmit={(e) => {
                        e.preventDefault()
                        void start(String(new FormData(e.currentTarget).get('name')).trim())
                    }}
                >
                    <label>
                        Tour name
                        <input name="name" required maxLength={100} placeholder="New tour" />
                    </label>
                    <button class="primary" disabled={busy}>
                        Create tour <Icon name="plus" />
                    </button>
                </form>
                <button class="option" disabled={busy} onClick={() => start('Sundowner', true)}>
                    Start with Sundowner <Icon name="right" />
                </button>
                {error && <p role="alert">{error}</p>}
                <button onClick={logout}>Sign out</button>
            </section>
            <div class="account-photo">
                <small>01 / Sun Deck · South Africa</small>
            </div>
        </main>
    )
}

export async function connect(root: Element, studio: boolean, id: string): Promise<Store | null> {
    const config = await (await fetch('/__/firebase/init.json')).json()
    if (config.projectId !== 'moonland-prod') throw Error('Missing Firebase configuration.')
    const app = initializeApp(config)
    if (!studio) return cloudStore(getFirestore(app), null, id, SUNDOWNER)
    const auth = (session = getAuth(app))
    await auth.authStateReady()
    const uid = auth.currentUser?.uid
    if (!uid) {
        render(<SignIn auth={auth} />, root)
        return null
    }
    auth.onAuthStateChanged((user) => {
        if (user?.uid !== uid) location.replace('/meridian/studio')
    })
    const store = cloudStore(getFirestore(app), uid, id, SUNDOWNER)
    if (!id) {
        render(<Home store={store} projects={await store.list()} />, root)
        return null
    }
    return store
}
