import { useEffect, useRef, useState } from 'preact/hooks'
import { wrap, type Pose, type Scene, type Tour } from '../domain/tour.ts'
import { Panorama, clamp, rad, type Motion } from './renderer.ts'
import { media } from './api.ts'

export function useCamera(tour: Tour) {
    const canvas = useRef<HTMLCanvasElement>(null)
    const engine = useRef<Panorama | null>(null)
    const locked = useRef(false)
    const [sceneId, setScene] = useState(tour.entry)
    const [status, setStatus] = useState<'loading' | 'walking' | 'ready' | 'error'>('loading')
    const [error, setError] = useState('')
    const [motion, setMotion] = useState<Motion>(
        matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'glide',
    )
    const [, redraw] = useState(0)
    const scene = tour.scenes.find((s) => s.id === sceneId)
    const paint = () => {
        engine.current?.draw()
        redraw((n) => n + 1)
    }
    const warm = (active: Scene) => {
        const target = active.pins.find((pin) => pin.target.kind === 'scene')?.target
        if (target?.kind === 'scene') engine.current?.warm(tour.scenes.find((s) => s.id === target.id))
    }
    async function visit(next: Scene, bearing?: number): Promise<boolean> {
        const renderer = engine.current
        if (!renderer || locked.current) return false
        locked.current = true
        setError('')
        setStatus('loading')
        try {
            await renderer.visit(next, bearing, motion, () => setStatus('walking'))
            if (renderer !== engine.current) return false
            setScene(next.id)
            setStatus('ready')
            warm(next)
            return true
        } catch {
            setStatus(renderer.scene ? 'ready' : 'error')
            setError('Could not load the panorama. Try again.')
            return false
        } finally {
            locked.current = false
        }
    }
    useEffect(() => {
        const element = canvas.current!
        let renderer: Panorama
        try {
            renderer = new Panorama(element, media)
        } catch {
            setStatus('error')
            setError('WebGL 2 is unavailable. Enable graphics acceleration.')
            return
        }
        engine.current = renderer
        const resize = new ResizeObserver(() => {
            if (!locked.current) paint()
        })
        resize.observe(element)
        const lost = () => {
            setError('Graphics context lost. Reload to resume.')
            setStatus('error')
        }
        element.addEventListener('webglcontextlost', lost)
        if (scene) void visit(scene)
        else setStatus('ready')
        return () => {
            resize.disconnect()
            element.removeEventListener('webglcontextlost', lost)
            renderer.dispose()
            engine.current = null
        }
    }, [])
    useEffect(() => {
        const active = engine.current
        if (!active || !scene || active.scene?.id !== scene.id) return
        const previous = active.scene.heading ?? 0
        active.camera.yaw = wrap(active.camera.yaw + previous - (scene.heading ?? 0))
        active.scene = scene
        paint()
        warm(scene)
    }, [scene])
    async function face(pose: Pose) {
        const active = engine.current
        if (!active || locked.current) return
        locked.current = true
        setStatus('walking')
        await active.face(pose, motion === 'instant')
        locked.current = false
        setStatus('ready')
    }
    function look(yaw: number, pitch: number, zoom?: number) {
        const active = engine.current
        if (!active || locked.current) return
        active.camera = { yaw: wrap(yaw), pitch: clamp(pitch, -86, 86) }
        if (zoom !== undefined) active.zoom = clamp(zoom, 0.75, 2.5)
        paint()
    }
    const renderer = engine.current
    const pose = renderer?.camera ?? { yaw: 0, pitch: 0 }
    const zoom = renderer?.zoom ?? 1
    const arc = renderer ? (2 * Math.atan(renderer.canvas.clientWidth / 2 / renderer.focal)) / rad : 80
    return {
        canvas,
        renderer,
        scene,
        pose,
        zoom,
        arc,
        visit,
        face,
        look,
        motion,
        setMotion,
        status,
        error,
        dismiss: () => setError(''),
        cancel: () => engine.current?.cancel(),
    }
}
export type Camera = ReturnType<typeof useCamera>
