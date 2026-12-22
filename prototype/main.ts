// Design study. The B+C hybrid is the default.
import { sampleVersion } from './sample.ts'
import { Panorama, names, rad, clamp, type Motion, type Pose } from './renderer.ts'
const $ = <T extends HTMLElement = HTMLElement>(s: string): T => document.querySelector(s)!
const params = new URLSearchParams(location.search)
const keys = ['A', 'B', 'C', 'BC'],
    concepts = ['Solstice', 'Atlas', 'Reel', 'Meridian']
let variant = Math.max(0, keys.indexOf(params.get('variant') || 'BC'))
let editing = params.get('mode') === 'edit',
    phone = params.has('phone'),
    clean = false
let motion: Motion = matchMedia('(prefers-reduced-motion: reduce)').matches ? 'cut' : 'glide'
let busy = false,
    placing = false,
    selected = 0,
    slow = false,
    ready = false
let toastTimer = 0
const canvas = $<HTMLCanvasElement>('canvas')
const dialog = $<HTMLDialogElement>('dialog')
const app = $('#app')
const stage = $('#stage')
let pano: Panorama
try {
    pano = new Panorama(canvas)
} catch (e) {
    $('#toast').textContent = String(e)
    throw e
}
type Tour = { titles: string[]; pins: Pose[][]; entry: number }
function imported(branch: 'draft' | 'published'): Tour {
    const version = sampleVersion(branch)
    return {
        titles: version.scenes.map((s) => s.title),
        pins: version.scenes.map((s) => s.pins.map((p) => ({ ...p.pose! }))),
        entry: version.scenes.findIndex((s) => s.key === version.entry),
    }
}
const draft: Tour = imported('draft')
let comparing: 'draft' | 'published' | undefined
const originals = { draft: imported('draft'), published: imported('published') }
let snapshot: Tour | undefined,
    published = false
const tour = (): Tour => (comparing ? originals[comparing] : published ? snapshot! : draft)
const esc = (v: string) => v.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;')
const title = (i: number) => esc(tour().titles[i])
const paths: Record<string, string> = {
    history: 'M3 4v6h6M3 10a9 9 0 1 1 1 7M12 7v5l3 2',
    edit: 'M4 20l5-1L21 7l-4-4L5 15zM14 6l4 4',
    eye: 'M2 12Q12 -3 22 12Q12 27 2 12ZM15 12a3 3 0 1 1-6 0a3 3 0 1 1 6 0',
    right: 'M9 5l7 7-7 7',
    left: 'M15 5l-7 7 7 7',
    up: 'M5 15l7-7 7 7',
    next: 'M3 12h18m-8-8 8 8-8 8',
    go: 'M12 21V3m-8 8 8-8 8 8',
    full: 'M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6',
    exit: 'M9 3v6H3m12-6v6h6M3 15h6v6m6 0v-6h6',
    plus: 'M4 12h16M12 4v16',
    minus: 'M4 12h16',
    x: 'M6 6l12 12M6 18 18 6',
    phone: 'M7 2h10q1 0 1 1v18q0 1-1 1H7q-1 0-1-1V3q0-1 1-1M11 19h2',
    monitor: 'M2 4h20v13H2zM12 17v4m-5 0h10',
    motion: 'M2 8h7m-5 4h9m-11 4h7M14 5l7 7-7 7',
    compass: 'M12 3 20 21 12 16 4 21z',
    pin: 'M12 22S4 13 4 10a8 8 0 1 1 16 0c0 3-8 12-8 12ZM15 10a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
    drag: 'M2 12h20M6 8l-4 4 4 4M18 8l4 4-4 4M10 5h4m-4 14h4',
    reset: 'M3 5v6h6M3 11a9 9 0 1 1 2 7',
    check: 'M3 12l6 6L21 6',
    play: 'M6 4v16l14-8z',
    more: 'M4 8h16M4 16h16M8 5v6m8 2v6',
}
const icon = (name: string) =>
    `<svg aria-hidden="true" viewBox="0 0 24 24"><path d="${paths[name]}"/></svg>`
const button = (id: string, label: string, glyph: string, body = '', cls = '') =>
    `<button class="${cls}" data-do="${id}" title="${label}" aria-label="${label}">${glyph ? icon(glyph) : ''}${body}</button>`
const logo = `<span class="brand"><svg viewBox="0 0 42 38" aria-hidden="true"><circle cx="21" cy="19" r="15" fill="currentColor"/><path d="M8 14C-12 32 8 35 28 22 43 13 44 6 32 9" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M7 25Q20 25 36 13" fill="none" stroke="var(--ink)" stroke-width="2.4"/></svg>MoonLand</span>`
function actions(): string {
    return `<div class="actions">${button('edit', editing ? 'Preview' : 'Edit tour', editing ? 'eye' : 'edit', '<span>' + (editing ? 'Preview' : 'Edit tour') + '</span>', 'edit')}${button('clean', clean ? 'Show interface' : 'Hide interface', clean ? 'exit' : 'full')}</div>`
}
const pic = (i: number) => `<img src="assets/${names[i]}-thumb.jpg" alt="">`
const label = (i: number) => `<span class="serial">0${i + 1}</span>`
function thumbs(): string {
    return [0, 1]
        .map((i) =>
            button(
                'scene' + i,
                'View ' + title(i),
                '',
                pic(i) + label(i),
                i === pano.scene ? 'active' : '',
            ),
        )
        .join('')
}
function tools(): string {
    return `<div class="tools">${button('reset', 'Face the link', 'compass', '', 'compass')}<div>${button('in', 'Zoom in', 'plus')}${button('out', 'Zoom out', 'minus')}</div></div>`
}
function solstice(i: number): void {
    $('#layout').innerHTML = `<header>${logo}<span class="name">Sundowner</span>${actions()}</header>
 <footer><div class="chapter"><small><b>0${i + 1}</b><em></em>02 &nbsp; / &nbsp; KwaZulu-Natal</small><h1>${title(i)}</h1></div>
 <div class="photos">${thumbs()}</div></footer>`
    $('#hud').innerHTML = tools() + `<div class="hint">${icon('drag')} Drag to look around</div>`
}
function contours(): string {
    let strokes = ''
    for (let n = 0; n < 36; n++) {
        const y = 10 * n - 94
        strokes += `<path d="M-30 ${y + 10} Q50 ${y + 90} 126 ${y + 33 + Math.cos(n / 5) * 35} T345 ${y - 30}" />`
    }
    return `<svg viewBox="0 0 300 220" preserveAspectRatio="none" aria-hidden="true">${strokes}<path class="route" d="M65 153Q55 98 130 117T231 65"/></svg>`
}
function atlas(i: number): void {
    $('#layout').innerHTML =
        `<section class="index">${logo}<div class="atlasTitle"><small>Field guide &nbsp; / &nbsp; ZA — 01</small><h1>Sundowner</h1><p>KwaZulu-Natal, South Africa</p></div>
 <div class="map">${contours()}${[0, 1].map((j) => button('scene' + j, title(j), '', '0' + (j + 1), j === i ? 'active' : '')).join('')}</div>
 <div class="stops"><small>Route index</small>${[0, 1].map((j) => button('scene' + j, 'Go to ' + title(j), '', label(j) + title(j) + (i === j ? '<i></i>' : icon('next')), i === j ? 'active' : '')).join('')}</div></section>`
    $('#hud').innerHTML =
        `<header><div class="bearing"><span class="degrees"></span> &nbsp; / &nbsp; 360°</div>${actions()}</header>${tools()}<div class="mapCaption">${label(i)}${title(i)}</div>`
}
function reel(i: number): void {
    $('#layout').innerHTML =
        `<header>${logo}<span class="edition">PANORAMA &nbsp; / &nbsp; VOL. 01</span>${actions()}</header>
 <div class="bill"><h1>Sundowner<span>360°</span></h1><small>South Africa<br>KwaZulu-Natal</small></div>
 <footer><div class="cutTitle">${label(i)}<div><small>Now viewing</small><strong>${title(i)}</strong></div></div>
 <div class="reels">${[0, 1].map((j) => button('scene' + j, 'View ' + title(j), '', pic(j) + label(j), i === j ? 'active' : '')).join('')}</div></footer>`
    $('#hud').innerHTML =
        `<div class="scrub"><input type="range" min="-180" max="180" aria-label="Scrub panorama heading" id="scrubber"></div>${tools()}`
}
function chart(i: number): string {
    // Diagrammatic coast. The field of view rotates with the actual camera.
    const paths = Array.from({ length: 45 }, (_, n) => {
        const x = 235 - n * 7
        return `<path d="M${x + 20} -10 C${x + 100} 35 ${x - 85} 55 ${x - 20 + 18 * Math.sin(n * 0.3)} 120 S${x - 80} 202 ${x - 65} 260"/>`
    }).join('')
    const nodes = [0, 1]
        .map((j) => button('scene' + j, 'View ' + title(j), '', '0' + (j + 1), i === j ? 'here' : ''))
        .join('')
    return `<div class="chart" aria-label="Schematic route">
  <svg viewBox="0 0 320 230" preserveAspectRatio="none" aria-hidden="true">
   <path class="ocean" d="M278 -10 Q324 28 262 70T241 143 Q253 181 176 240H330V-10Z"/>
   <g class="iso">${paths}</g>
   <path class="trail" d="M81 161 C80 107 181 138 190 101 S206 65 231 62"/>
  </svg>
  <div class="beam"></div>${nodes}
  <div class="windrose">✳</div><small>Route &nbsp; / &nbsp; 02</small>
  </div>`
}
function meridian(i: number): void {
    const list = [0, 1]
        .map((j) =>
            button(
                'scene' + j,
                'View ' + title(j),
                '',
                pic(j) +
                    label(j) +
                    '<strong>' +
                    title(j) +
                    '</strong>' +
                    (i === j ? '<i class="live"></i>' : icon('next')),
                i === j ? 'current' : '',
            ),
        )
        .join('')
    $('#layout').innerHTML = `<section class="rail">
 <div class="mast">${logo}${button('compare', 'Inspect 2018 sample', 'history', '2018', 'archive')}</div>
 <div class="cover"><small>South Africa &nbsp; / &nbsp; KwaZulu-Natal</small><h1>Sundowner</h1></div>
 ${chart(i)}<div class="cuts">${list}</div></section>`
    $('#hud').innerHTML =
        `<header><div class="locator"><i></i> ${published ? 'Snapshot' : editing ? 'Draft' : '360° Tour'}</div>${actions()}</header>
 ${tools()}
 <div class="caption"><small>0${i + 1} &nbsp; / &nbsp; 02</small><strong>${title(i)}</strong></div>
 <div class="dial"><span class="degrees"></span><div class="scrub"><input type="range" min="-180" max="180" aria-label="Scrub panorama heading" id="scrubber"></div></div>`
}
function compare(): void {
    const archive = sampleVersion('published')
    const idx = pano.scene
    const row = (version: typeof archive, label: string) => {
        const view = version.scenes[idx],
            p = view.pins[0]
        return `<article><small>${label}</small><h3>${esc(view.title)}</h3><div>Entry · ${esc(version.scenes.find((s) => s.key === version.entry)!.title)}<br>Last view · ${esc(version.scenes.find((s) => s.key === version.current)!.title)}<br>Target · ${esc(version.scenes.find((s) => s.key === p.destination)!.title)}<br>Yaw · ${p.pose!.yaw.toFixed(1)}°</div></article>`
    }
    modal(`<small>2018 / Import study</small><h2>${title(idx)}</h2><p>Two synthetic versions of this scene, converted from the old tour format. Both use the same camera heading.</p><div class="versions">${row(sampleVersion('draft'), 'Draft')}${row(archive, 'Published')}</div>
 <p>Compare the original markers in place. Your working edits are kept separately.</p>
 ${button('compare-live', 'View 2018 publication', 'eye', 'View 2018 publication')}${button('compare-draft', 'View imported draft', 'eye', 'View imported draft')}${button('working', 'Resume working draft', 'edit', 'Resume working draft')}`)
}

function inspector(): string {
    const i = pano.scene,
        pin = draft.pins[i][selected]
    return `<div class="inspector"><small>Studio &nbsp; / &nbsp; Local draft</small><div class="scenes">${thumbs()}</div>
 <label>Scene name<input type="text" id="rename" maxlength="23" value="${title(i)}"></label>
 ${button('entry', 'Set entry scene', i === draft.entry ? 'check' : 'pin', i === draft.entry ? 'Opening scene' : 'Set as opening scene', 'entry')}
 <hr><small>Navigation</small>
 ${
     pin
         ? `<div class="target">${pic(1 - i)}<span>Goes to <strong>${title(1 - i)}</strong></span>${button('remove', 'Remove link', 'x')}</div>
 <div class="angles"></div>`
         : ''
 }
 ${button('place', 'Place link', placing ? 'x' : 'plus', placing ? 'Cancel placement' : 'Add link to ' + title(1 - i), 'place')}
 <p>${placing ? 'Tap the panorama to place your link.' : 'Drag a marker to reposition it. Preview to walk through.'}</p>
 ${button('publish', 'Simulate publish', 'next', 'Publish locally', 'publish')}</div>`
}
function switcher(): void {
    $('#switcher').innerHTML =
        `${button('prev', 'Previous direction', 'left')}${button('list', 'Choose direction', '', (variant === 3 ? 'B+C' : keys[variant]) + ' <span>' + concepts[variant] + '</span>')}${button('next', 'Next direction', 'right')}<i></i>${button('phone', phone ? 'Desktop view' : 'Mobile preview', phone ? 'monitor' : 'phone')}${button('motion', 'Movement options', 'motion', '', 'motion')}`
}
function render(): void {
    app.className =
        keys[variant] + (editing ? ' editing' : '') + (clean ? ' clean' : '') + (phone ? ' phone' : '')
    document.body.classList.toggle('minimal', clean)
    document.body.classList.toggle('device', phone)
    ;[solstice, atlas, reel, meridian][variant](pano.scene)
    $('#studio').innerHTML = editing ? inspector() : ''
    $('#markers').innerHTML =
        tour()
            .pins[pano.scene].map((pin, k) =>
                button(
                    'walk',
                    'Go to ' + title(1 - pano.scene),
                    '',
                    `<span class="sign">${editing ? 'Move · ' : ''}${title(1 - pano.scene)}</span><span class="ring">${icon(variant === 0 ? 'up' : variant === 1 || variant === 3 ? 'go' : 'play')}</span>`,
                    'hotspot',
                ),
            )
            .join('') +
        button('reset', 'Turn toward link', 'reset', 'Face ' + title(1 - pano.scene), 'turn')
    if (comparing) {
        $('#hud').insertAdjacentHTML(
            'beforeend',
            button(
                'compare',
                'Compare versions',
                'history',
                '2018 · ' + comparing + ' · Compare',
                'back',
            ),
        )
    }
    if (published)
        $('#hud').insertAdjacentHTML(
            'beforeend',
            button('draft', 'Return to draft', 'edit', 'Published copy · Return', 'back'),
        )
    document.body.classList.toggle('hybrid', variant === 3)
    app.dataset.scene = String(pano.scene)
    switcher()
    const q = new URLSearchParams({ variant: keys[variant] })
    if (editing) q.set('mode', 'edit')
    if (phone) q.set('phone', '1')
    history.replaceState(null, '', '?' + q)
    stage.classList.toggle('placing', placing)
    draw()
}
function draw(): void {
    if (busy) return
    pano.draw()
    let visible = false
    const pins = tour().pins[pano.scene]
    document.querySelectorAll<HTMLElement>('.hotspot').forEach((el, k) => {
        const [x, y, z] = pano.project(pins[k])
        const show =
            z > 0 && x > 32 && x < canvas.clientWidth - 32 && y > 74 && y < canvas.clientHeight - 44
        el.hidden = !show
        if (show) visible = true
        el.style.left = x + 'px'
        el.style.top = y + 'px'
    })
    $('.turn').hidden = visible || !pins.length || placing
    const yaw = ((((pano.camera.yaw + 540) % 360) + 360) % 360) - 180
    app.style.setProperty('--rotation', -yaw + 'deg')
    app.style.setProperty('--azimuth', yaw + 66 + 'deg')
    app.style.setProperty('--arc', (2 * Math.atan(canvas.clientWidth / 2 / pano.focal)) / rad + 'deg')
    if ($('.degrees')) $('.degrees').textContent = Math.round((yaw + 360) % 360) + '°'
    if ($('#scrubber')) $<HTMLInputElement>('#scrubber').value = String(yaw)
    if ($('.angles') && pins[selected])
        $('.angles').textContent =
            'Yaw ' +
            Math.round(pins[selected].yaw) +
            '°   /   Pitch ' +
            Math.round(pins[selected].pitch) +
            '°'
}
function notice(message: string, ms = 2500): void {
    clearTimeout(toastTimer)
    $('#toast').textContent = message
    if (ms) toastTimer = window.setTimeout(() => ($('#toast').textContent = ''), ms)
}
function turnToLink(): void {
    const pin = tour().pins[pano.scene][0]
    if (!pin || motion === 'cut') return face()
    const start = { ...pano.camera },
        initialZoom = pano.zoom
    const delta = (pin.yaw - start.yaw) * rad
    const yaw = Math.atan2(Math.sin(delta), Math.cos(delta)) / rad
    const duration = clamp(Math.abs(yaw) * 4.4, 240, 780)
    const t0 = performance.now()
    busy = true
    stage.classList.add('busy')
    function turn(now: number) {
        const p = 0.5 - 0.5 * Math.cos(Math.PI * clamp((now - t0) / duration, 0, 1))
        pano.camera.yaw = start.yaw + p * yaw
        pano.camera.pitch = start.pitch + p * (clamp(pin.pitch + 5, -85, 85) - start.pitch)
        pano.zoom = initialZoom + (1 - initialZoom) * p
        pano.draw()
        if (p < 1) requestAnimationFrame(turn)
        else {
            busy = false
            stage.classList.remove('busy')
            draw()
        }
    }
    requestAnimationFrame(turn)
}
function face(): void {
    const pin = tour().pins[pano.scene][0]
    pano.camera = pin ? { yaw: pin.yaw, pitch: clamp(pin.pitch + 5, -85, 85) } : { yaw: 0, pitch: 0 }
    pano.zoom = 1
    draw()
}
async function move(k = 0, jump = false): Promise<void> {
    if (!ready || busy || drag) return
    const next = 1 - pano.scene
    const heading = tour().pins[pano.scene][k]?.yaw ?? (next === 1 ? -12 : 180)
    busy = true
    stage.classList.add('busy')
    const wait = window.setTimeout(() => notice('Preparing ' + tour().titles[next] + '…', 0), 160)
    try {
        await pano.load(next)
        clearTimeout(wait)
        notice('')
        if (!jump && motion !== 'cut') {
            await new Promise<void>((resolve) => {
                let start: number
                function frame(now: number) {
                    start ??= now
                    const f = Math.min(1, (now - start) / (slow ? 2000 : 680))
                    pano.draw((1 - Math.cos(f * Math.PI)) / 2, heading, motion === 'ground')
                    if (f < 1) requestAnimationFrame(frame)
                    else resolve()
                }
                requestAnimationFrame(frame)
            })
        }
        pano.scene = next
        selected = 0
        placing = false
        if (jump) face()
    } catch {
        notice('Could not load this view. Tap to retry.')
    } finally {
        clearTimeout(wait)
        busy = false
        stage.classList.remove('busy')
        render()
    }
}
function modal(contents: string): void {
    dialog.innerHTML = button('close', 'Close', 'x', '', 'close') + contents
    dialog.showModal()
}
function choose(i: number): void {
    variant = (i + keys.length) % keys.length
    render()
}
function zoom(f: number): void {
    pano.zoom = clamp(pano.zoom * f, 0.77, 2.2)
    draw()
}
document.addEventListener('click', (e) => {
    const el = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-do]')
    if (!el || busy) return
    const id = el.dataset.do!
    if (dialog.open) dialog.close()
    if (id.startsWith('v-')) return choose(Number(id.slice(2)))
    if (id.startsWith('m-')) {
        motion = id.slice(2) as Motion
        notice(
            ['Glide', 'Ground plane', 'Instant'][['glide', 'ground', 'cut'].indexOf(motion)] +
                ' selected',
        )
        return
    }
    if (id.startsWith('scene')) {
        if (pano.scene !== Number(id.at(-1))) void move(0, editing)
        else turnToLink()
        return
    }
    switch (id) {
        case 'walk':
            if (!editing) void move(Array.from(document.querySelectorAll('.hotspot')).indexOf(el))
            return
        case 'prev':
            return choose(variant - 1)
        case 'next':
            return choose(variant + 1)
        case 'list':
            return modal(
                '<small>MoonLand / Directions</small>' +
                    concepts
                        .map((s, i) =>
                            button(
                                'v-' + i,
                                s,
                                i === variant ? 'check' : 'right',
                                (i === 3 ? 'B+C' : keys[i]) + ' · ' + s,
                            ),
                        )
                        .join(''),
            )
        case 'motion':
            return modal(
                '<small>Movement</small>' +
                    [
                        'Glide · directional blend',
                        'Ground plane · proxy depth',
                        'Instant · reduced motion',
                    ]
                        .map((s, i) =>
                            button(
                                'm-' + ['glide', 'ground', 'cut'][i],
                                s,
                                motion === ['glide', 'ground', 'cut'][i] ? 'check' : 'right',
                                s,
                            ),
                        )
                        .join('') +
                    button(
                        'slow',
                        'Slow demonstration',
                        slow ? 'check' : 'motion',
                        'Slow demonstration',
                    ) +
                    '<p>Applies to the next step. Ground depth is estimated from the horizon.</p>',
            )
        case 'slow':
            slow = !slow
            notice(slow ? '2 second steps' : '680 ms steps')
            return
        case 'phone':
            phone = !phone
            break
        case 'compare':
            return compare()
        case 'compare-live':
        case 'compare-draft':
        case 'working':
            comparing = id === 'working' ? undefined : id === 'compare-live' ? 'published' : 'draft'
            editing = false
            placing = false
            published = false
            selected = 0
            break
        case 'edit':
            comparing = undefined
            editing = !editing
            published = false
            placing = false
            break
        case 'clean':
            clean = !clean
            if (clean) {
                editing = false
                placing = false
            }
            break
        case 'in':
            return zoom(1.15)
        case 'out':
            return zoom(1 / 1.15)
        case 'reset':
            return turnToLink()
        case 'entry':
            draft.entry = pano.scene
            break
        case 'remove':
            draft.pins[pano.scene].splice(selected, 1)
            selected = 0
            break
        case 'place':
            placing = !placing
            break
        case 'publish':
            snapshot = structuredClone(draft)
            return modal(
                '<small>Local snapshot</small><h2>Sundowner</h2><p>Opening on ' +
                    title(snapshot.entry) +
                    '. This copy is held in memory. Nothing was uploaded. Reload to reset.</p>' +
                    button('copy', 'Open local snapshot', 'play', 'Open snapshot'),
            )
        case 'copy':
            published = true
            editing = false
            placing = false
            if (snapshot!.entry !== pano.scene) {
                void move(0, true)
                return
            }
            face()
            break
        case 'draft':
            published = false
            editing = true
            break
        default:
            return
    }
    render()
})
document.addEventListener('input', (e) => {
    const el = e.target as HTMLInputElement
    if (!busy && el.id === 'scrubber') {
        pano.camera.yaw = +el.value
        draw()
    }
    if (el.id === 'rename') draft.titles[pano.scene] = el.value.trim() || 'Untitled'
})
document.addEventListener('keydown', (e) => {
    if (dialog.open || busy || e.target instanceof HTMLInputElement) return
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight')
        return choose(variant + (e.key === 'ArrowLeft' ? -1 : 1))
    if (e.key === 'Escape') {
        clean = false
        placing = false
        render()
        return
    }
    if (!['w', 'a', 's', 'd'].includes(e.key)) return
    if (e.key === 'w' || e.key === 's')
        pano.camera.pitch = clamp(pano.camera.pitch + (e.key === 'w' ? 5 : -5), -85, 85)
    if (e.key === 'a' || e.key === 'd') pano.camera.yaw += e.key === 'a' ? -5 : 5
    draw()
})
let drag: { x: number; y: number; id: number; k: number } | undefined
stage.addEventListener('pointerdown', (e) => {
    const marker = (e.target as Element).closest<HTMLElement>('.hotspot')
    if (busy || e.button !== 0 || (!(editing && marker) && e.target !== canvas)) return
    const k = marker ? Array.from(document.querySelectorAll('.hotspot')).indexOf(marker) : -1
    if (k >= 0) {
        selected = k
        draw()
    }
    if (placing && k === -1) {
        selected = draft.pins[pano.scene].push(pano.unproject(e)) - 1
        placing = false
        render()
        return
    }
    if (drag) return
    drag = { x: e.clientX, y: e.clientY, id: e.pointerId, k }
    stage.setPointerCapture(e.pointerId)
})
stage.addEventListener('pointermove', (e) => {
    if (!drag || drag.id !== e.pointerId || busy) return
    if (drag.k >= 0) draft.pins[pano.scene][drag.k] = pano.unproject(e)
    else {
        pano.camera.yaw -= (e.clientX - drag.x) / pano.focal / rad
        pano.camera.pitch = clamp(pano.camera.pitch + (e.clientY - drag.y) / pano.focal / rad, -85, 85)
        drag.x = e.clientX
        drag.y = e.clientY
    }
    draw()
})
stage.addEventListener('lostpointercapture', () => {
    drag = undefined
})
canvas.addEventListener(
    'wheel',
    (e) => {
        e.preventDefault()
        if (!busy) zoom(Math.exp(-e.deltaY * 0.001))
    },
    { passive: false },
)
canvas.addEventListener('webglcontextlost', () => notice('GPU context lost. Reload to reopen.', 0))
new ResizeObserver(draw).observe(stage)
render()
async function openTour(): Promise<void> {
    try {
        await pano.load(0)
        ready = true
        notice('')
        draw()
        if (!(navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData)
            requestAnimationFrame(() => {
                void pano.load(1).catch(() => {})
            })
    } catch {
        notice('Unable to open the first panorama. Reload to retry.', 0)
    }
}
void openTour()
