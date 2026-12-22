import { render, type JSX } from 'preact'
import { type Edition, type Listing } from '../domain/tour.ts'
import {
    id,
    owner,
    studio,
    review,
    library,
    tourPath,
    gallery,
    highlight,
    browserOnly,
    cloud,
    studioURL,
    prepare,
} from './api.ts'
import { Dialogs } from './dialogs.tsx'
import { Inspector } from './editor.tsx'
import { Logo, Icon } from './icons.tsx'
import { RouteMap, Stops } from './map.tsx'
import { Stage } from './stage.tsx'
import { useWorkspace } from './workspace.ts'

function Meridian({ initial, projects }: { initial: Edition; projects: Listing[] }): JSX.Element {
    const workspace = useWorkspace(initial, projects)
    const {
        tour,
        revision,
        camera,
        scene,
        status,
        editing,
        clean,
        placing,
        panel,
        saving,
        fitting,
        depthStatus,
        message,
        error,
        live,
        open,
        save,
        editPin,
        add,
        updatePin,
        navigate,
    } = workspace
    const hint = highlight
    const busy = saving || status === 'walking' || status === 'loading'
    const titleSize = Math.min(22.5, 191 / Math.max(tour.title.length, 1))
    return (
        <main class={`workspace ${editing ? 'editing' : ''} ${clean ? 'clean' : ''}`}>
            <aside>
                <div class="mast">
                    <Logo />
                    {studio ? (
                        <button onClick={() => open('tours')}>
                            Tours <Icon name="right" />
                        </button>
                    ) : gallery ? (
                        <a class="studio-link" href={gallery}>
                            All tours <Icon name="right" />
                        </a>
                    ) : browserOnly || cloud ? (
                        <a class="studio-link" href={studioURL}>
                            Open studio <Icon name="right" />
                        </a>
                    ) : (
                        <small>{review ?? '360°'}</small>
                    )}
                </div>
                {editing ? (
                    <Inspector
                        key={scene?.id}
                        camera={camera}
                        tour={tour}
                        placing={placing}
                        open={open}
                        save={save}
                        editPin={editPin}
                        navigate={navigate}
                        togglePlace={workspace.togglePlace}
                    />
                ) : (
                    <>
                        <div class="cover">
                            <small>{tour.description || 'Panorama tour'}</small>
                            <h1 style={{ '--size': titleSize + 'cqw' }}>{tour.title}</h1>
                        </div>
                        <RouteMap camera={camera} tour={tour} navigate={navigate} />
                        <Stops camera={camera} tour={tour} navigate={navigate} />
                    </>
                )}
                <footer>
                    <button onClick={() => open('motion')}>
                        <Icon name="motion" />
                        Movement
                    </button>
                    {studio ? (
                        <span>
                            {browserOnly ? 'This browser · ' : cloud ? 'Cloud · ' : ''}
                            {fitting
                                ? 'Fitting depth…'
                                : saving
                                  ? 'Saving…'
                                  : depthStatus || (live === revision ? 'Published' : 'Draft')}{' '}
                            · {revision}
                        </span>
                    ) : gallery ? (
                        <a href={studioURL}>Open studio ↗</a>
                    ) : browserOnly && id === 'sundowner' ? (
                        <a href="/meridian/explore">More tours ↗</a>
                    ) : (
                        !review &&
                        tour.exit && (
                            <a href={tour.exit} rel="noreferrer">
                                Exit ↗
                            </a>
                        )
                    )}
                </footer>
            </aside>
            <Stage
                camera={camera}
                editing={editing}
                tour={tour}
                placing={placing}
                disabled={saving}
                clean={clean}
                toggleClean={workspace.toggleClean}
                select={editPin}
                add={add}
                update={updatePin}
                header={
                    <>
                        <small class="locator">
                            <i class="live" />
                            {editing ? 'Draft' : studio ? 'Preview' : '360° Tour'}
                        </small>
                        {hint && hint.asset === scene?.asset && camera.pose.pitch < 60 && (
                            <button class="edit" disabled={busy} onClick={() => camera.face(hint.pose)}>
                                <Icon name="up" /> {hint.label}
                            </button>
                        )}
                        {studio && owner === 'local' && (
                            <button
                                class="edit"
                                disabled={busy || !scene}
                                onClick={workspace.toggleEditing}
                            >
                                <Icon name={editing ? 'eye' : 'edit'} />
                                {editing ? 'Preview' : 'Edit tour'}
                            </button>
                        )}
                    </>
                }
            />
            {!tour.scenes.length && (
                <div class="empty">
                    <Icon name="pin" />
                    <h2>Start with a panorama</h2>
                    <p>Add your first 360° image to {tour.title}.</p>
                    <button class="primary" onClick={() => open('upload')}>
                        Choose images
                    </button>
                </div>
            )}
            {panel && <Dialogs workspace={workspace} />}
            {!panel && (message || error) && (
                <button aria-live="polite" class="feedback" onClick={workspace.dismiss}>
                    {error || message}
                </button>
            )}
        </main>
    )
}

async function boot(): Promise<void> {
    const root = document.querySelector('#root')!
    try {
        if (!(await prepare(root))) return
        const projects = studio ? await library.list() : []
        if (!id) {
            if (!projects.length) throw Error('No local tours.')
            location.replace(tourPath(projects[0].owner, projects[0].id))
            return
        }
        const initial = await library.read()
        const requested = new URLSearchParams(location.search).get('view')
        if (review && requested && initial.tour.scenes.some((s) => s.id === requested)) {
            initial.tour.entry = requested
        }
        document.title = initial.tour.title + ' · MoonLand'
        render(<Meridian initial={initial} projects={projects} />, root)
    } catch (e) {
        if (cloud) {
            render(
                <main class="account">
                    <section>
                        <Logo />
                        <h1>Unavailable</h1>
                        <p>
                            {studio
                                ? 'Check your connection and sign in with an existing account.'
                                : 'This link may have been withdrawn. Check the address or try again later.'}
                        </p>
                        <a href={studio ? studioURL : '/meridian/'}>
                            {studio ? 'Your studio' : 'Explore Sundowner'}
                        </a>
                    </section>
                </main>,
                root,
            )
        } else root.textContent = e instanceof Error ? e.message : 'Tour unavailable.'
    }
}
void boot()
