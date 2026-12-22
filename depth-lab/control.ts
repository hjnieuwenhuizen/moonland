import { wrap, type Pose, type Scene } from '../domain/tour.ts'
import { exhibits } from '../hosting/showcase.ts'
import { planWalk, reverse as reversed, type Walk } from '../web/walk.ts'
import { Comparison } from './view.ts'

const element = <T extends HTMLElement = HTMLElement>(selector: string) =>
    document.querySelector<T>(selector)!
const canvas = element<HTMLCanvasElement>('canvas')
const timeline = element<HTMLInputElement>('#timeline')
const speed = element<HTMLSelectElement>('#speed')
const message = element('#message')
const play = element<HTMLButtonElement>('#play')
const loop = element<HTMLButtonElement>('#loop')
const reverse = element<HTMLButtonElement>('#reverse')
const viewport = element('#viewport')
const modeButtons = document.querySelectorAll<HTMLButtonElement>('#modes button')
const reduced = matchMedia('(prefers-reduced-motion:reduce)').matches
let viewer: Comparison
let paths: Record<string, Walk>
let tour = 0
let step = 0
let mode: 'pair' | 'current' | 'estimated' | 'depth' = 'pair'
let backward = false
let ready = false
let looping = false
let playback = 0
let clock = 0
let time = 0
let gaze: Pose
let from: Scene
let to: Scene
let current: Walk | undefined
let estimated: Walk | undefined
let bearing = 0
let active: AbortController | undefined

function draw() {
    timeline.value = String(Math.round(time * 1000))
    element('#percent').textContent = Math.round(time * 100) + '%'
    if (!ready) return
    const progress = 0.5 - 0.5 * Math.cos(Math.PI * time)
    viewer.draw({ from, to, gaze, mode, bearing, progress, current, estimated })
}
function pause() {
    cancelAnimationFrame(playback)
    playback = 0
    play.textContent = time >= 1 ? '↻   Replay' : '▶   Play walk'
}
function tick(now: number) {
    if (!ready) return
    if (now < clock) {
        playback = requestAnimationFrame(tick)
        return
    }
    time = Math.min(1, time + ((now - clock) * Number(speed.value)) / (current?.duration ?? 390))
    clock = now
    draw()
    if (time === 1) {
        if (!looping) return pause()
        time = 0
        clock = now + 650
    }
    playback = requestAnimationFrame(tick)
}
function toggle() {
    if (playback) return pause()
    if (!ready || mode === 'depth') return
    if (time === 1) time = 0
    play.textContent = 'Ⅱ   Pause'
    clock = performance.now()
    playback = requestAnimationFrame(tick)
}
function center() {
    const pose = from.start
    gaze = {
        yaw: bearing,
        pitch: Math.abs(wrap(pose.yaw - bearing)) < 15 && Math.abs(pose.pitch) < 25 ? pose.pitch : 0,
    }
    draw()
}

function display() {
    viewport.dataset.mode = mode
    const maps = mode === 'depth'
    for (const button of modeButtons)
        button.setAttribute('aria-pressed', String(button.dataset.mode === mode))
    const a = 'A · Previous walk'
    const b = 'B · AI depth'
    element('#first').textContent = maps ? from.title : mode === 'estimated' ? b : a
    element('#second').textContent = maps ? to.title : b
    element('#note').textContent = maps
        ? 'Relative depth in each photo. Lime is close, violet is farther away and dark areas are most distant. Drag to look around.'
        : !current
          ? 'Saved-view jump on both sides. There is no shared heading for this link. Choose Maps to inspect both depth estimates.'
          : estimated?.opening
            ? 'AI detected an opening in both photos. Compare the doorway edges as you move through it.'
            : 'AI estimated the surrounding surfaces. Check the horizon and foreground for stretching during the blend.'
    for (const control of [timeline, play, loop, speed]) control.disabled = maps || !ready
    if (maps) pause()
    draw()
}

function choices(
    selector: string,
    labels: string[],
    selected: number,
    select: (n: number) => void,
    scenes?: Scene[],
) {
    const items = labels.map((label, index) => {
        const button = document.createElement('button')
        button.setAttribute('aria-pressed', String(index === selected))
        const caption = document.createElement('span')
        caption.textContent = label
        if (scenes) {
            const thumb = document.createElement('img')
            thumb.src = '/photos/' + scenes[index].asset + '-thumb.webp'
            thumb.alt = ''
            const origin = document.createElement('small')
            origin.textContent = scenes[index].title + ' →'
            caption.prepend(origin)
            button.append(thumb)
        }
        button.append(caption)
        button.onclick = () => select(index)
        return button
    })
    element(selector).replaceChildren(...items)
}

async function open(t: number, index: number, back = false, initial = false) {
    active?.abort()
    active = new AbortController()
    const { signal } = active
    ready = false
    message.textContent = 'Preparing panoramas…'
    message.hidden = false
    tour = t
    step = index
    backward = back
    const { edition } = exhibits[tour]
    const scenes = edition.tour.scenes
    const first = scenes[index],
        second = scenes[index + 1]
    from = back ? second : first
    to = back ? first : second
    const link = from.pins.find((p) => p.target.kind === 'scene' && p.target.id === to.id)!
    bearing = link.yaw
    current = planWalk(from, to, bearing)
    estimated = paths[first.asset]
    if (estimated && back) estimated = reversed(estimated)
    if (current && !estimated) throw Error('The depth estimate is missing.')
    choices(
        '#tours',
        exhibits.map((item) => item.edition.tour.title),
        tour,
        (n) => void open(n, 0),
    )
    choices(
        '#links',
        scenes.slice(1).map((s) => s.title),
        index,
        (n) => void open(tour, n),
        scenes,
    )
    const arrow = document.createElement('span')
    arrow.textContent = '→'
    element('#route').replaceChildren(from.title, arrow, to.title)
    reverse.setAttribute('aria-pressed', String(back))
    history.replaceState(null, '', '#' + [edition.id, index + 1, back ? 'back' : 'out'].join('/'))
    time = 0
    pause()
    center()
    display()
    try {
        await viewer.load(from, to, signal)
        if (signal.aborted) return
        ready = true
        message.hidden = true
        display()
        if (!reduced && !initial && mode !== 'depth') toggle()
    } catch (error) {
        if (!signal.aborted) fail(error)
    }
}

function fail(error: unknown) {
    message.hidden = false
    message.textContent = error instanceof Error ? error.message : 'Could not load preview.'
}
play.onclick = toggle
loop.onclick = () => {
    looping = !looping
    loop.setAttribute('aria-pressed', String(looping))
    if (looping && !playback) toggle()
}
reverse.onclick = () => void open(tour, step, !backward)
element('#center').onclick = center
timeline.oninput = () => {
    time = Number(timeline.value) / 1000
    pause()
    draw()
}
for (const button of modeButtons)
    button.onclick = () => {
        mode = button.dataset.mode as typeof mode
        display()
    }

let drag: { x: number; y: number; pose: Pose } | undefined
canvas.onpointerdown = (e) => {
    if (!ready) return
    drag = { x: e.clientX, y: e.clientY, pose: gaze }
    canvas.setPointerCapture(e.pointerId)
}
canvas.onpointermove = (e) => {
    if (!drag) return
    const degrees = 180 / Math.PI / viewer.focal
    gaze = {
        yaw: wrap(drag.pose.yaw - (e.clientX - drag.x) * degrees),
        pitch: Math.max(-85, Math.min(85, drag.pose.pitch + (e.clientY - drag.y) * degrees)),
    }
    draw()
}
canvas.onlostpointercapture = () => {
    drag = undefined
}
window.onkeydown = (e) => {
    if (!ready || e.altKey || e.ctrlKey || e.metaKey) return
    if (
        e.code === 'Space' &&
        !(e.target instanceof HTMLButtonElement || e.target instanceof HTMLSelectElement)
    ) {
        e.preventDefault()
        toggle()
    } else if (e.target === canvas && e.key.startsWith('Arrow')) {
        e.preventDefault()
        gaze.yaw = wrap(gaze.yaw + (e.key === 'ArrowRight' ? 5 : e.key === 'ArrowLeft' ? -5 : 0))
        gaze.pitch = Math.min(
            85,
            Math.max(-85, gaze.pitch + (e.key === 'ArrowUp' ? 5 : e.key === 'ArrowDown' ? -5 : 0)),
        )
        draw()
    }
}
document.onvisibilitychange = () => {
    if (document.hidden) pause()
}
new ResizeObserver(draw).observe(canvas)
try {
    viewer = new Comparison(canvas)
    const { estimates, grids } = await (await fetch('/paths')).json()
    paths = estimates
    for (const { edition } of exhibits)
        for (const scene of edition.tour.scenes) scene.depth = grids[scene.asset]
    const [id, n, direction] = location.hash.slice(1).split('/')
    const start = Math.max(
        0,
        exhibits.findIndex((item) => item.edition.id === id),
    )
    const count = exhibits[start].edition.tour.scenes.length
    await open(
        start,
        Number.isInteger(+n) && +n > 0 && +n < count ? +n - 1 : 0,
        direction === 'back',
        true,
    )
} catch (error) {
    fail(error)
}
