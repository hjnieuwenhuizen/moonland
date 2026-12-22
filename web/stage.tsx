import type { JSX } from 'preact'
import { useEffect, useRef, useState } from 'preact/hooks'
import { sceneName, type Tour, type Pose, type Pin } from '../domain/tour.ts'
import { number } from './map.tsx'
import { Icon } from './icons.tsx'
import { gallery, owner, review, tourPath } from './api.ts'
import { rad } from './renderer.ts'
import type { Camera } from './camera.ts'

type Drag = { id: number; x: number; y: number; pin?: Pin }
interface StageProps {
    camera: Camera
    tour: Tour
    editing: boolean
    placing: boolean
    disabled: boolean
    clean: boolean
    toggleClean: () => void
    select: (pin: Pin) => void
    add: (pose: Pose) => void
    update: (pin: Pin) => void
    header: JSX.Element
}
export function Stage(props: StageProps): JSX.Element {
    const { camera, tour, editing, placing, disabled, clean, select, add, update } = props
    const { renderer, scene, pose, zoom, look, status } = camera
    const drag = useRef<Drag | null>(null)
    const dragged = useRef(false)
    const pinch = useRef<Drag | null>(null)
    const [moving, setMoving] = useState<Pin | null>(null)
    const [slow, setSlow] = useState(false)
    const ready = status === 'ready' && !disabled
    useEffect(() => {
        if (status !== 'loading') {
            setSlow(false)
            return
        }
        const timer = setTimeout(() => setSlow(true), 180)
        return () => clearTimeout(timer)
    }, [status])
    function start(event: PointerEvent, pin?: Pin) {
        if (!ready || !renderer || event.button !== 0) return
        const point = { id: event.pointerId, x: event.clientX, y: event.clientY }
        if (drag.current) {
            if (drag.current.pin || pin || pinch.current || event.pointerType !== 'touch') return
            pinch.current = point
            ;(event.currentTarget as Element).setPointerCapture(event.pointerId)
            return
        }
        if (placing && !pin) {
            add(renderer.unproject(event))
            return
        }
        dragged.current = false
        drag.current = { ...point, pin }
        ;(event.currentTarget as Element).setPointerCapture(event.pointerId)
    }
    function move(event: PointerEvent) {
        const d = drag.current
        if (!ready || !renderer || !d) return
        const second = pinch.current
        if (second) {
            const active = d.id === event.pointerId ? d : second.id === event.pointerId ? second : null
            if (!active) return
            const before = Math.hypot(d.x - second.x, d.y - second.y)
            active.x = event.clientX
            active.y = event.clientY
            const after = Math.hypot(d.x - second.x, d.y - second.y)
            if (before > 4 && after > 4) look(pose.yaw, pose.pitch, (renderer.zoom * after) / before)
            return
        }
        if (d.id !== event.pointerId) return
        if (d.pin) {
            if (dragged.current || Math.hypot(event.clientX - d.x, event.clientY - d.y) > 4) {
                dragged.current = true
                setMoving({ ...d.pin, ...renderer.unproject(event) })
            }
            return
        }
        const { yaw, pitch } = renderer.camera
        look(
            yaw - (event.clientX - d.x) / renderer.focal / rad,
            pitch + (event.clientY - d.y) / renderer.focal / rad,
        )
        d.x = event.clientX
        d.y = event.clientY
    }
    function finish(event: PointerEvent) {
        if (pinch.current?.id === event.pointerId) {
            pinch.current = null
            return
        }
        if (drag.current?.id !== event.pointerId) return
        if (pinch.current) {
            drag.current = pinch.current
            pinch.current = null
            return
        }
        const { pin } = drag.current
        if (pin && renderer && dragged.current && event.type === 'pointerup')
            update({ ...pin, ...renderer.unproject(event) })
        drag.current = null
        setMoving(null)
    }
    function activate(pin: Pin) {
        if (!ready) return
        if (editing) {
            select(pin)
            return
        }
        const target = pin.target
        if (target.kind === 'scene') {
            const next = tour.scenes.find((s) => s.id === target.id)
            if (next) void camera.visit(next, pin.yaw)
        } else if (target.kind === 'tour') location.href = tourPath(owner, target.id)
        else if (!review) window.open(target.url, '_blank', 'noopener,noreferrer')
    }
    const pins = scene?.pins ?? []
    const first = pins[0]
    const markers = pins.map((original) => {
        const pin = moving?.id === original.id ? moving : original
        if (!renderer || !ready) return null
        const [x, y, z] = renderer.project(pin)
        const { clientWidth: w, clientHeight: h } = renderer.canvas
        if (pin !== moving && (z <= 0 || x < 26 || x > w - 26 || y < 56 || y > h - 35)) return null
        const label = sceneName(tour, pin)
        return (
            <button
                key={pin.id}
                class="hotspot"
                style={{
                    left: x + 'px',
                    top: y + 'px',
                    '--scale': Math.min(1.6, Math.max(0.8, pin.scale)),
                }}
                onPointerDown={(e) => {
                    if (editing) start(e, pin)
                }}
                disabled={!!review && pin.target.kind === 'url'}
                onClick={(event) => {
                    if (!event.detail || !dragged.current || !editing) activate(pin)
                }}
                aria-label={label}
            >
                <span class="sign">{label}</span>
                <span class="ring">
                    <Icon name={pin.target.kind === 'scene' ? 'go' : 'next'} />
                </span>
            </button>
        )
    })
    const focus = () => scene && camera.face(first ?? scene.start)
    return (
        <section
            class={'stage' + (placing ? ' placing' : '')}
            onPointerMove={move}
            onPointerUp={finish}
            onPointerCancel={finish}
        >
            <canvas
                ref={camera.canvas}
                tabIndex={0}
                aria-label="360° view. Use arrow keys or drag to look around."
                onPointerDown={(e) => start(e)}
                onWheel={(e) => {
                    e.preventDefault()
                    look(pose.yaw, pose.pitch, zoom * Math.exp(-e.deltaY * 0.001))
                }}
                onKeyDown={(e) => {
                    if (!e.key.startsWith('Arrow')) return
                    e.preventDefault()
                    look(
                        pose.yaw + (e.key === 'ArrowRight' ? 5 : e.key === 'ArrowLeft' ? -5 : 0),
                        pose.pitch + (e.key === 'ArrowUp' ? 5 : e.key === 'ArrowDown' ? -5 : 0),
                    )
                }}
            />
            {markers}
            <header>
                {!clean && props.header}
                <button
                    class="glass"
                    title={clean ? 'Show controls' : 'Immersive view'}
                    onClick={props.toggleClean}
                >
                    <Icon name={clean ? 'exit' : 'full'} />
                </button>
            </header>
            {scene && !clean && (
                <>
                    <div class="tools">
                        <button
                            class="glass"
                            title="Face next link"
                            onClick={focus}
                            style={{ '--angle': -pose.yaw + 'deg' }}
                        >
                            <Icon name="compass" />
                        </button>
                        <button
                            class="glass"
                            title="Zoom in"
                            onClick={() => look(pose.yaw, pose.pitch, zoom * 1.15)}
                        >
                            <Icon name="plus" />
                        </button>
                        <button
                            class="glass"
                            title="Zoom out"
                            onClick={() => look(pose.yaw, pose.pitch, zoom / 1.15)}
                        >
                            <Icon name="minus" />
                        </button>
                    </div>
                    {!editing && (
                        <div class="caption">
                            <small>
                                {number(tour.scenes.indexOf(scene))} &nbsp; / &nbsp;{' '}
                                {number(tour.scenes.length - 1)}
                            </small>
                            <strong>{scene.title}</strong>
                        </div>
                    )}
                    <label class="dial">
                        {Math.round((pose.yaw + 360) % 360) % 360}°
                        <input
                            type="range"
                            min="-180"
                            max="180"
                            step=".1"
                            value={pose.yaw}
                            disabled={!ready}
                            aria-label="Heading"
                            onInput={(e) => look(+e.currentTarget.value, pose.pitch)}
                        />
                    </label>
                </>
            )}
            {ready && first && !markers.some(Boolean) && !placing && (
                <button class="turn glass" onClick={focus}>
                    <Icon name="reset" />
                    Face {sceneName(tour, gallery ? { ...first, label: '' } : first)}
                </button>
            )}
            {placing && <div class="notice">Tap the panorama to place the hotspot</div>}
            {slow && status === 'loading' && (
                <button class="notice" onClick={camera.cancel}>
                    Opening panorama · Cancel
                </button>
            )}
            {camera.error && (
                <button
                    class="notice"
                    onClick={() => (status === 'error' ? location.reload() : camera.dismiss())}
                >
                    {camera.error} ×
                </button>
            )}
        </section>
    )
}
