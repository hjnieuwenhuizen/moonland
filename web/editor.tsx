import type { JSX, ComponentChildren } from 'preact'
import { useEffect, useRef, useState } from 'preact/hooks'
import {
    align,
    sceneName,
    wrap,
    type Destination,
    type Listing,
    type Pin,
    type Scene,
    type Tour,
} from '../domain/tour.ts'
import { thumbnail } from './api.ts'
import type { Camera } from './camera.ts'
import { Icon } from './icons.tsx'

export function Modal({
    title,
    children,
    close,
}: {
    title: string
    children: ComponentChildren
    close: () => void
}): JSX.Element {
    const ref = useRef<HTMLDialogElement>(null)
    useEffect(() => {
        ref.current?.showModal()
    }, [])
    return (
        <dialog
            ref={ref}
            onCancel={(e) => {
                e.preventDefault()
                close()
            }}
        >
            <button class="close" title="Close" onClick={close}>
                <Icon name="x" />
            </button>
            <small>MoonLand / Meridian</small>
            <h2>{title}</h2>
            {children}
        </dialog>
    )
}
export function PinForm({
    pin,
    tour,
    scene,
    others,
    save,
    remove,
}: {
    pin: Pin
    tour: Tour
    scene: Scene
    others: Listing[]
    save: (pin: Pin, refit: boolean) => void
    remove?: () => void
}): JSX.Element {
    const [kind, setKind] = useState(pin.target.kind)
    const [destination, setDestination] = useState(pin.target.kind === 'url' ? '' : pin.target.id)
    const walk =
        kind === 'scene' && pin.target.kind === 'scene' && pin.target.id === destination
            ? pin.walk
            : undefined
    const choices = kind === 'scene' ? tour.scenes.filter((s) => s.id !== scene.id) : others
    return (
        <form
            onSubmit={(e) => {
                e.preventDefault()
                const data = new FormData(e.currentTarget)
                const value = String(data.get('destination')).trim()
                const target: Destination = kind === 'url' ? { kind, url: value } : { kind, id: value }
                save(
                    { ...pin, label: String(data.get('label')).trim(), target },
                    e.submitter?.getAttribute('name') === 'refit',
                )
            }}
        >
            <label>
                Action
                <select
                    value={kind}
                    onChange={(e) => {
                        setKind(e.currentTarget.value as Destination['kind'])
                        setDestination('')
                    }}
                >
                    <option value="scene" disabled={tour.scenes.length < 2}>
                        Walk to scene
                    </option>
                    <option value="tour" disabled={!others.length}>
                        Open tour
                    </option>
                    <option value="url">Visit website</option>
                </select>
            </label>
            <label>
                Destination
                {kind === 'url' ? (
                    <input
                        name="destination"
                        type="url"
                        pattern="https?://.+"
                        required
                        placeholder="https://…"
                        defaultValue={pin.target.kind === 'url' ? pin.target.url : ''}
                    />
                ) : (
                    <select
                        key={kind}
                        name="destination"
                        required
                        value={destination || choices[0]?.id}
                        onChange={(e) => setDestination(e.currentTarget.value)}
                    >
                        {choices.map((s) => (
                            <option value={s.id} key={s.id}>
                                {s.title}
                            </option>
                        ))}
                    </select>
                )}
            </label>
            <label>
                Marker label
                <input
                    name="label"
                    defaultValue={pin.label}
                    maxLength={100}
                    placeholder="Use destination name"
                />
            </label>
            {kind === 'scene' && (
                <p>
                    {walk
                        ? 'Local depth · ' +
                          (walk.opening ? (walk.opening.radius ? 'Arch' : 'Doorway') : 'Open walk') +
                          ' · ' +
                          (walk.duration / 1000).toFixed(2) +
                          ' s'
                        : 'Depth is fitted on this device. Add a return hotspot to align the walk both ways.'}
                </p>
            )}
            <button class="primary">Save hotspot</button>
            {walk && (
                <button name="refit" type="submit">
                    Save and refit walk
                </button>
            )}
            {remove && (
                <button type="button" class="danger" onClick={remove}>
                    Remove hotspot
                </button>
            )}
        </form>
    )
}
interface InspectorProps {
    camera: Camera
    tour: Tour
    placing: boolean
    open: (panel: 'upload' | 'delete' | 'settings' | 'rename' | 'publish') => void
    save: (tour: Tour) => void
    editPin: (pin: Pin) => void
    navigate: (scene: Scene) => void
    togglePlace: () => void
}
export function Inspector({
    camera,
    tour,
    placing,
    open,
    save,
    editPin,
    navigate,
    togglePlace,
}: InspectorProps): JSX.Element {
    const { scene } = camera
    const [heading, setHeading] = useState('')
    const [editingHeading, setEditingHeading] = useState(false)
    function setPose(active: Scene, opening: boolean): void {
        save({
            ...tour,
            entry: opening ? active.id : tour.entry,
            scenes: tour.scenes.map((s) => (s === active ? { ...s, start: { ...camera.pose } } : s)),
        })
    }
    return (
        <div class="inspector">
            <button class="project" onClick={() => open('settings')}>
                <strong>{tour.title}</strong>
                <Icon name="more" />
            </button>
            <div class="strip">
                {tour.scenes.map((s) => (
                    <button
                        key={s.id}
                        title={s.title}
                        class={s === scene ? 'active' : ''}
                        onClick={() => navigate(s)}
                    >
                        <img src={thumbnail(s.asset)} alt={s.title} />
                    </button>
                ))}
                <button class="add" title="Upload panoramas" onClick={() => open('upload')}>
                    <Icon name="plus" />
                </button>
            </div>
            {scene && (
                <>
                    <div class="line">
                        <button onClick={() => open('rename')}>
                            <strong>{scene.title}</strong>
                            <Icon name="edit" />
                        </button>
                        <button title="Delete scene" onClick={() => open('delete')}>
                            <Icon name="x" />
                        </button>
                    </div>
                    <button
                        class="entry"
                        disabled={camera.status !== 'ready'}
                        onClick={() => setPose(scene, true)}
                    >
                        <Icon name={scene.id === tour.entry ? 'check' : 'pin'} /> Set this view as
                        opening
                    </button>
                    {scene.id !== tour.entry && (
                        <button
                            class="entry"
                            disabled={camera.status !== 'ready'}
                            onClick={() => setPose(scene, false)}
                        >
                            <Icon name="eye" /> Save arrival view
                        </button>
                    )}
                    <div class="line">
                        <small>Hotspots / {scene.pins.length}</small>
                    </div>
                    {scene.pins.map((pin) => (
                        <div class="line pin" key={pin.id}>
                            <button onClick={() => camera.face(pin)}>
                                <Icon name="compass" />
                                {sceneName(tour, pin)}
                            </button>
                            <button title="Edit hotspot" onClick={() => editPin(pin)}>
                                <Icon name="edit" />
                            </button>
                        </div>
                    ))}
                    <button class="place" onClick={togglePlace}>
                        <Icon name={placing ? 'x' : 'plus'} />
                        {placing ? 'Cancel placement' : 'Add hotspot'}
                    </button>
                    <p>Drag a marker to reposition it. Click to edit where it leads.</p>
                    <button
                        class="line calibration"
                        onClick={() => {
                            setHeading(String(scene.heading ?? 0))
                            setEditingHeading(!editingHeading)
                        }}
                    >
                        <Icon name="compass" />
                        {scene.heading === null
                            ? 'Align heading'
                            : 'Heading offset · ' + scene.heading.toFixed(1) + '°'}
                    </button>
                    {editingHeading && (
                        <form
                            onSubmit={(e) => {
                                e.preventDefault()
                                const updated = align(scene, wrap(Number(heading)))
                                save({
                                    ...tour,
                                    scenes: tour.scenes.map((s) => (s.id === scene.id ? updated : s)),
                                })
                                setEditingHeading(false)
                            }}
                        >
                            <p>
                                Face the same distant landmark in each panorama and set it to 0°. This
                                keeps markers on the image.
                            </p>
                            <button
                                type="button"
                                onClick={() =>
                                    setHeading(wrap((scene.heading ?? 0) + camera.pose.yaw).toFixed(1))
                                }
                            >
                                Use current bearing as 0°
                            </button>
                            <input
                                type="number"
                                min="-180"
                                max="180"
                                step="any"
                                aria-label="Heading offset"
                                value={heading}
                                onInput={(e) => setHeading(e.currentTarget.value)}
                                required
                            />
                            <button class="primary">Apply alignment</button>
                        </form>
                    )}
                </>
            )}
            <button class="primary" disabled={!scene} onClick={() => open('publish')}>
                Publish tour <Icon name="next" />
            </button>
        </div>
    )
}
