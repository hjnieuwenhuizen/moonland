import type { JSX } from 'preact'
import type { Scene, Tour } from '../domain/tour.ts'
import type { Camera } from './camera.ts'
import { Icon } from './icons.tsx'
import { useEffect, useRef } from 'preact/hooks'
import { gallery, thumbnail } from './api.ts'

export const number = (i: number): string => String(i + 1).padStart(2, '0')
const contours = Array.from({ length: 45 }, (_, n) => {
    const x = 235 - n * 7
    const d = `M${x + 20} -10 C${x + 100} 35 ${x - 85} 55 ${x - 20 + 18 * Math.sin(n * 0.3)} 120 S${x - 80} 202 ${x - 65} 260`
    return <path key={n} d={d} />
})
interface RouteProps {
    camera: Camera
    tour: Tour
    navigate: (s: Scene) => void
}
export function RouteMap({ camera, tour, navigate }: RouteProps): JSX.Element {
    const { scene, arc, pose } = camera
    const neighbors =
        scene?.pins.flatMap((pin) => {
            const target = pin.target
            const next = target.kind === 'scene' && tour.scenes.find((s) => s.id === target.id)
            return next ? [next] : []
        }) ?? []
    const sample = scene?.id === 'deck' || scene?.id === 'overlook'
    const nodes =
        gallery || (sample && tour.scenes.length === 2)
            ? tour.scenes
            : ([...new Set([scene, ...neighbors])].filter(Boolean).slice(0, 5) as Scene[])
    const points = nodes.map((s, i) => {
        if (gallery) {
            const progress = i / (nodes.length - 1)
            return {
                s,
                x: 17 + 66 * progress,
                y: nodes.length === 4 ? [74, 34, 64, 23][i] : [73, 47, 24][i],
            }
        }
        const x = nodes.length === 1 ? 50 : i === 0 ? 24 : 74
        const y =
            nodes.length === 1
                ? 50
                : nodes.length === 2
                  ? i
                      ? 27
                      : 70
                  : i === 0
                    ? 50
                    : 14 + ((i - 1) * 72) / (nodes.length - 2)
        return { s, x, y }
    })
    const active = points.find((p) => p.s === scene)
    return (
        <div class="chart" aria-label="Schematic route">
            <svg viewBox="0 0 320 230" preserveAspectRatio="none" aria-hidden="true">
                <path class="ocean" d="M278 -10 Q324 28 262 70T241 143 Q253 181 176 240H330V-10Z" />
                <g class="iso">{contours}</g>
                {points
                    .slice(1)
                    .map((p, i) =>
                        gallery ? (
                            <path
                                key={p.s.id}
                                class="trail"
                                d={`M${points[i].x * 3.2} ${points[i].y * 2.3} L${p.x * 3.2} ${p.y * 2.3}`}
                            />
                        ) : (
                            <path
                                key={p.s.id}
                                class="trail"
                                d={`M${points[0].x * 3.2} ${points[0].y * 2.3} C130 ${points[0].y * 2.3} 170 ${p.y * 2.3} ${p.x * 3.2} ${p.y * 2.3}`}
                            />
                        ),
                    )}
            </svg>
            {active && (
                <div
                    class="beam"
                    style={{
                        left: active.x + '%',
                        top: active.y + '%',
                        '--arc': arc + 'deg',
                        '--azimuth': pose.yaw + 66 + 'deg',
                    }}
                />
            )}
            {points.map(({ s, x, y }) => (
                <button
                    key={s.id}
                    title={s.title}
                    aria-label={s.title}
                    class={s === scene ? 'here' : ''}
                    style={{ left: x + '%', top: y + '%' }}
                    onClick={() => navigate(s)}
                >
                    {number(tour.scenes.indexOf(s))}
                </button>
            ))}
            <span class="rose">✳</span>
            <small>Route / {number(tour.scenes.length - 1)}</small>
        </div>
    )
}
export function Stops({ camera, tour, navigate }: RouteProps): JSX.Element {
    const rail = useRef<HTMLDivElement>(null)
    useEffect(() => {
        if (gallery)
            rail.current
                ?.querySelector('.current')
                ?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    }, [camera.scene?.id])
    return (
        <div class="cuts" ref={rail}>
            {tour.scenes.map((scene, i) => (
                <button
                    key={scene.id}
                    onClick={() => navigate(scene)}
                    class={scene === camera.scene ? 'current' : ''}
                >
                    <img loading="lazy" src={thumbnail(scene.asset)} alt="" />
                    <small>{number(i)}</small>
                    <strong>{scene.title}</strong>
                    {scene === camera.scene ? <i class="live" /> : <Icon name="next" />}
                </button>
            ))}
        </div>
    )
}
