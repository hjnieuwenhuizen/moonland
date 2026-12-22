import type { JSX } from 'preact'
import { demo, id, owner, previewLink, tourPath, browserOnly, cloud, logout, studioURL } from './api.ts'
import { Modal, PinForm } from './editor.tsx'
import { Icon } from './icons.tsx'
import type { Motion } from './renderer.ts'
import { words, type Workspace } from './workspace.ts'

export function Dialogs({ workspace }: { workspace: Workspace }): JSX.Element | null {
    const {
        tour,
        revision,
        camera,
        scene,
        panel,
        pin,
        saving,
        error,
        live,
        projects,
        others,
        open,
        save,
        updatePin,
        upload,
        updateScene,
        create,
        remove,
        publish,
        copyLink,
        revoke,
    } = workspace
    const links = tour.scenes.flatMap((scene) => scene.pins.filter((pin) => pin.target.kind === 'scene'))
    const fitted = links.filter((pin) => pin.walk).length
    const choose = (event: Event) => {
        event.preventDefault()
        return new FormData(event.currentTarget as HTMLFormElement)
    }

    if (!panel) return null
    const content = (title: string, body: JSX.Element) => (
        <Modal title={title} close={() => open(null)}>
            <fieldset disabled={saving}>{body}</fieldset>
            {workspace.fitting ? (
                <div role="status">
                    <p>Fitting the walk on this device…</p>
                    <button type="button" onClick={workspace.skipDepth}>
                        {workspace.fitting === 'refit' ? 'Cancel refit' : 'Use standard movement'}
                    </button>
                </div>
            ) : (
                saving && <p role="status">Saving…</p>
            )}
            {error && <p role="alert">{error}</p>}
        </Modal>
    )
    switch (panel) {
        case 'tours':
            return content(
                'Your tours',
                <>
                    {cloud && (
                        <a href={studioURL}>
                            Cloud studio <Icon name="right" />
                        </a>
                    )}
                    {browserOnly && (
                        <a href={studioURL}>
                            Sign in to cloud studio <Icon name="right" />
                        </a>
                    )}
                    {browserOnly && (
                        <p>
                            These tours live in this browser. Clearing site data removes them. Use test
                            images and keep your originals.
                        </p>
                    )}
                    <div class="projects">
                        {projects.map((p) => (
                            <a href={tourPath(p.owner, p.id)} key={p.id}>
                                {p.id === id ? tour.title : p.title}
                                <Icon name="right" />
                            </a>
                        ))}
                    </div>
                    {owner === 'local' && (
                        <form
                            onSubmit={(e) => {
                                void create(words(choose(e), 'name'))
                            }}
                        >
                            <label>
                                New tour
                                <input required name="name" maxLength={100} placeholder="Tour name" />
                            </label>
                            <button class="primary">Create tour</button>
                        </form>
                    )}
                    {cloud && (
                        <button class="option" onClick={logout}>
                            Sign out
                        </button>
                    )}
                </>,
            )
        case 'motion': {
            const modes: Motion[] = ['walk']
            const parallax = tour.scenes.some((scene) => scene.depth)
            if (parallax) modes.push('depth', 'planes')
            if (demo) modes.push('previous')
            modes.push('glide')
            if (
                owner === 'local' &&
                id === 'sundowner' &&
                tour.scenes.length === 2 &&
                tour.scenes.every((s) => s.id === 'deck' || s.id === 'overlook')
            )
                modes.push('ground')
            modes.push('instant')
            return content(
                'Movement',
                <>
                    {modes.map((mode) => (
                        <button
                            class="option"
                            key={mode}
                            aria-pressed={mode === camera.motion}
                            onClick={() => {
                                camera.setMotion(mode)
                                open(null)
                            }}
                        >
                            <Icon name={mode === camera.motion ? 'check' : 'motion'} />
                            {
                                {
                                    walk: parallax ? 'Walk through · Auto' : 'Walk through',
                                    depth: 'Parallax only',
                                    planes: 'Walk without parallax',
                                    previous: 'Previous walk',
                                    glide: 'Directional glide',
                                    ground: 'Terrace depth study',
                                    instant: 'Reduced motion',
                                }[mode]
                            }
                        </button>
                    ))}
                    {demo ? (
                        <p>
                            Auto aligns shared details where there’s a reliable match. Choose Parallax
                            only to compare the same step without matching.
                        </p>
                    ) : (
                        <p>
                            Walk through keeps your gaze steady on aligned views and fitted return links.
                            Other links use the saved arrival view. Choose Reduced motion to skip the
                            animation.
                        </p>
                    )}
                </>,
            )
        }
        case 'upload':
            return content(
                'Add panoramas',
                <form onSubmit={(e) => upload(choose(e))}>
                    <label>
                        Images
                        <input
                            required
                            type="file"
                            name="files"
                            accept="image/jpeg,image/png,image/webp"
                            multiple
                        />
                    </label>
                    <label>
                        Layout
                        <select name="layout">
                            <option value="mono">360° equirectangular · 2:1</option>
                            <option value="top-bottom-left-first">Top / bottom · left eye first</option>
                            <option value="top-bottom-right-first">
                                Top / bottom · right eye first
                            </option>
                        </select>
                    </label>
                    <p>
                        JPEG, PNG or WebP. Up to {cloud ? 16 : 64} MiB per image.{' '}
                        {cloud
                            ? 'Originals stay private to your cloud account.'
                            : browserOnly
                              ? 'Saved in this browser. Keep a backup of your originals.'
                              : 'Originals stay on this computer.'}
                    </p>
                    <p>
                        Depth runs on this device. The first use downloads about 66 MB. Add a return
                        hotspot to preserve your gaze during a walk.
                    </p>
                    <button class="primary">Add to tour</button>
                </form>,
            )
        case 'pin':
            return scene && pin
                ? content(
                      'Hotspot',
                      <PinForm
                          pin={pin}
                          scene={scene}
                          tour={tour}
                          others={others}
                          save={updatePin}
                          remove={
                              scene.pins.some((p) => p.id === pin.id)
                                  ? () =>
                                        updateScene({
                                            ...scene,
                                            pins: scene.pins.filter((p) => p.id !== pin.id),
                                        })
                                  : undefined
                          }
                      />,
                  )
                : null
        case 'settings':
            return content(
                'Tour details',
                <form
                    onSubmit={(e) => {
                        const data = choose(e)
                        void save({
                            ...tour,
                            title: words(data, 'title'),
                            description: words(data, 'description'),
                            exit: words(data, 'exit'),
                        })
                    }}
                >
                    <label>
                        Title
                        <input name="title" required maxLength={100} defaultValue={tour.title} />
                    </label>
                    <label>
                        Description
                        <input name="description" maxLength={4096} defaultValue={tour.description} />
                    </label>
                    <label>
                        Exit link
                        <input type="url" name="exit" placeholder="https://…" defaultValue={tour.exit} />
                    </label>
                    <button class="primary">Save details</button>
                </form>,
            )
        case 'rename':
            return scene
                ? content(
                      'Rename scene',
                      <form
                          onSubmit={(e) => updateScene({ ...scene, title: words(choose(e), 'title') })}
                      >
                          <input
                              name="title"
                              required
                              maxLength={100}
                              aria-label="Scene title"
                              defaultValue={scene.title}
                          />
                          <button class="primary">Save name</button>
                      </form>,
                  )
                : null
        case 'delete':
            return scene
                ? content(
                      'Remove ' + scene.title + '?',
                      <>
                          <p>
                              Removes this scene and its incoming links from the draft. The published
                              version stays unchanged.
                          </p>
                          <button class="danger" onClick={() => remove(scene)}>
                              Remove scene
                          </button>
                      </>,
                  )
                : null
        case 'publish':
            return content(
                cloud ? 'Publish by link' : 'Publish locally',
                <>
                    <p>
                        Revision {revision} · {tour.scenes.length} scenes · Opens on{' '}
                        {tour.scenes.find((s) => s.id === tour.entry)?.title}.
                    </p>
                    <p>
                        {cloud
                            ? 'Anyone with the link can view this revision, its display images and outbound links. Later draft edits stay private.'
                            : browserOnly
                              ? 'This saves a viewer copy in this browser only. Nothing is uploaded or shared publicly.'
                              : 'The viewer on this computer will switch to this revision. Later edits stay private to the studio.'}
                    </p>
                    {live && (
                        <a href={previewLink} target="_blank" rel="noopener">
                            View current publication ↗
                        </a>
                    )}
                    {cloud && !!live && (
                        <button
                            class="danger"
                            onClick={() => {
                                if (
                                    confirm(
                                        'Withdraw this link for all visitors? Already downloaded copies remain.',
                                    )
                                )
                                    void revoke()
                            }}
                        >
                            Withdraw link
                        </button>
                    )}
                    <button class="primary" onClick={publish}>
                        {links.length > fitted
                            ? 'Fit missing walks and publish'
                            : 'Publish revision ' + revision}
                    </button>
                </>,
            )
        case 'published':
            return content(
                cloud ? 'Your share link' : 'Published locally',
                <>
                    <p>
                        {cloud
                            ? 'Share this URL with anyone. Visitors can view your tour without signing in.'
                            : browserOnly
                              ? 'This link opens the saved revision in this browser profile only. Clearing site data removes your tours.'
                              : 'Only available on this computer while the server is running.'}
                    </p>
                    {links.length > 0 && (
                        <p>
                            Revision {revision} · Local depth on {fitted} of {links.length} scene links.
                            {fitted < links.length && ' Remaining links use standard movement.'}
                        </p>
                    )}
                    <a href={previewLink} target="_blank" rel="noopener">
                        {previewLink} ↗
                    </a>
                    <button class="primary" onClick={copyLink}>
                        Copy link
                    </button>
                </>,
            )
    }
}
