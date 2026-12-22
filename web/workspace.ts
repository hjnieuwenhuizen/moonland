import { useEffect, useRef, useState } from 'preact/hooks'
import {
    removeScene,
    type Edition,
    type Layout,
    type Listing,
    type Pin,
    type Pose,
    type Scene,
    type Tour,
} from '../domain/tour.ts'
import { id, owner, studio, library, previewLink, tourPath, unpublish } from './api.ts'
import { useCamera } from './camera.ts'

type Panel =
    'tours' | 'settings' | 'rename' | 'delete' | 'pin' | 'upload' | 'publish' | 'published' | 'motion'
const initialEdit = studio && owner === 'local' && location.hash === '#edit'
export const words = (data: FormData, key: string) => String(data.get(key) ?? '').trim()

export function useWorkspace(initial: Edition, projects: Listing[]) {
    const [version, setVersion] = useState(initial)
    const { tour, revision } = version
    const camera = useCamera(tour)
    const { scene, status } = camera
    const [editing, setEditing] = useState(initialEdit || !tour.scenes.length)
    const [clean, setClean] = useState(false)
    const [placing, setPlacing] = useState(false)
    const [panel, setPanel] = useState<Panel | null>(null)
    const [pin, setPin] = useState<Pin | null>(null)
    const [saving, setSaving] = useState(false)
    const [message, setMessage] = useState('')
    const [error, setError] = useState('')
    const [live, setLive] = useState(projects.find((p) => p.id === id)?.live)
    const lock = useRef(false)
    const others = projects.filter((p) => p.id !== id)
    const open = (name: Panel | null) => {
        if (lock.current || (name && scene && (status === 'walking' || status === 'loading'))) return
        setError('')
        setPanel(name)
        setPlacing(false)
    }
    useEffect(() => {
        const escape = (e: KeyboardEvent) => {
            if (e.key === 'Escape' && !panel) {
                setClean(false)
                setPlacing(false)
            }
        }
        window.addEventListener('keydown', escape)
        return () => window.removeEventListener('keydown', escape)
    }, [panel])
    useEffect(() => {
        if (!message) return
        const timeout = setTimeout(() => setMessage(''), 2200)
        return () => clearTimeout(timeout)
    }, [message])

    async function run(action: () => Promise<void>) {
        if (lock.current) return
        lock.current = true
        setSaving(true)
        setError('')
        try {
            await action()
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Operation failed.')
        } finally {
            setSaving(false)
            lock.current = false
        }
    }
    async function persist(next: Tour) {
        const updated = await library.save(revision, next)
        setVersion(updated)
        setPanel(null)
        setPlacing(false)
        setMessage('Draft saved')
        return updated
    }
    const save = (next: Tour) =>
        run(async () => {
            await persist(next)
        })
    function updateScene(next: Scene) {
        void save({ ...tour, scenes: tour.scenes.map((s) => (s.id === next.id ? next : s)) })
    }
    function editPin(value: Pin) {
        setPin(value)
        open('pin')
    }
    function add(pose: Pose) {
        const next = tour.scenes.find((s) => s.id !== scene?.id)
        editPin({
            ...pose,
            id: crypto.randomUUID(),
            label: '',
            scale: 1,
            target: next ? { kind: 'scene', id: next.id } : { kind: 'url', url: '' },
        })
    }
    function updatePin(value: Pin) {
        if (!scene) return
        const pins = [...scene.pins]
        const index = pins.findIndex((pin) => pin.id === value.id)
        if (index === -1) pins.push(value)
        else pins[index] = value
        updateScene({ ...scene, pins })
    }
    function navigate(next: Scene) {
        if (lock.current) return
        setPlacing(false)
        if (next === scene && status !== 'error') {
            void camera.face(next.start)
            return
        }
        const link = scene?.pins.find((p) => p.target.kind === 'scene' && p.target.id === next.id)
        void camera.visit(next, editing ? undefined : link?.yaw)
    }
    function upload(data: FormData) {
        void run(async () => {
            const layout = words(data, 'layout') as Layout
            const additions: Scene[] = []
            for (const file of data.getAll('files')) {
                if (!(file instanceof File) || !file.size) throw Error('Choose a panorama.')
                const { asset } = await library.upload(file, layout)
                additions.push({
                    id: crypto.randomUUID(),
                    asset,
                    title: file.name.replace(/\.[^.]+$/, '').slice(0, 96) || 'View',
                    layout,
                    heading: null,
                    start: { yaw: 0, pitch: 0 },
                    pins: [],
                })
            }
            const updated = await persist({
                ...tour,
                scenes: [...tour.scenes, ...additions],
                entry: tour.entry ?? additions[0].id,
            })
            await camera.visit(updated.tour.scenes[tour.scenes.length])
        })
    }
    function toggleEditing(): void {
        setPlacing(false)
        history.replaceState(null, '', location.pathname + (editing ? '' : '#edit'))
        setEditing(!editing)
    }
    const create = (title: string) =>
        run(async () => {
            const item = await library.create(title)
            location.assign(tourPath(item.owner, item.id) + '#edit')
        })
    const remove = (scene: Scene) =>
        run(async () => {
            await persist(removeScene(tour, scene.id))
            location.reload()
        })
    const publish = () =>
        run(async () => {
            await library.publish(revision)
            setLive(revision)
            setPanel('published')
        })
    const revoke = () =>
        run(async () => {
            await unpublish(revision)
            setLive(null)
            setPanel(null)
            setMessage('Viewer link withdrawn')
        })
    const copyLink = () =>
        run(async () => {
            await navigator.clipboard.writeText(previewLink)
            setPanel(null)
            setMessage('Viewer link copied')
        })
    return {
        tour,
        revision,
        camera,
        scene,
        status,
        editing,
        clean,
        placing,
        panel,
        pin,
        saving,
        message,
        error,
        live,
        projects,
        others,
        open,
        save,
        editPin,
        add,
        updatePin,
        navigate,
        upload,
        updateScene,
        create,
        remove,
        publish,
        copyLink,
        revoke,
        toggleEditing,
        togglePlace: () => setPlacing(!placing),
        toggleClean: () => setClean(!clean),
        dismiss: () => {
            setMessage('')
            setError('')
        },
    }
}

export type Workspace = ReturnType<typeof useWorkspace>
