import { render, type JSX } from 'preact'
import { useEffect, useState } from 'preact/hooks'
import { Icon, Logo } from '../web/icons.tsx'
import { demoURL, exhibits, imageURL } from './showcase.ts'

function Explore({ studio }: { studio: string }): JSX.Element {
    const [index, setIndex] = useState(
        Math.max(
            0,
            exhibits.findIndex((item) => item.edition.id === location.hash.slice(1)),
        ),
    )
    const { edition, cover, coordinates, photographer } = exhibits[index]
    const { tour } = edition
    function select(next: number) {
        const position = (next + exhibits.length) % exhibits.length
        history.replaceState(null, '', '#' + exhibits[position].edition.id)
        setIndex(position)
    }
    useEffect(() => {
        const change = (event: KeyboardEvent) => {
            if (event.altKey || event.ctrlKey || event.metaKey) return
            if (event.key === 'ArrowLeft') select(index - 1)
            if (event.key === 'ArrowRight') select(index + 1)
        }
        window.addEventListener('keydown', change)
        return () => window.removeEventListener('keydown', change)
    }, [index])
    return (
        <main class="explore">
            <div class="exhibit">
                {exhibits.map((item, i) => (
                    <img
                        key={item.cover}
                        class="landscape"
                        data-active={index === i}
                        fetchPriority={index === i ? 'high' : 'low'}
                        src={imageURL(item.cover, 'cover')}
                        alt=""
                    />
                ))}
                <div class="gallery-top">
                    <Logo />
                    <small>Meridian &nbsp; / &nbsp; 360° tours</small>
                    <a class="studio-link" href={studio}>
                        Open studio <Icon name="next" />
                    </a>
                </div>
                <div class="gallery-focus" aria-live="polite">
                    <div key={edition.id} class="location">
                        <small>
                            <i class="live" />
                            {tour.description}
                        </small>
                        <h1>{tour.title}</h1>
                        <div class="gallery-action">
                            <a href={demoURL(edition.id)}>
                                Enter tour <Icon name="next" />
                            </a>
                            <small>{tour.scenes.length} viewpoints &nbsp; / &nbsp; 360°</small>
                        </div>
                    </div>
                    <div class="byline">
                        <small>{coordinates}</small>
                        <a href={'https://polyhaven.com/a/' + cover} target="_blank" rel="noreferrer">
                            {photographer} · Poly Haven ↗
                        </a>
                    </div>
                </div>
            </div>
            <nav class="gallery-rail" aria-label="Featured tours">
                {exhibits.map(({ edition: item, cover: preview }, i) => (
                    <button key={item.id} aria-pressed={i === index} onClick={() => select(i)}>
                        <img alt="" src={imageURL(preview, 'thumb')} />
                        <span>
                            <small>
                                0{i + 1} &nbsp; / &nbsp; {item.tour.description.split(' · ')[1]}
                            </small>
                            <strong>{item.tour.title}</strong>
                        </span>
                    </button>
                ))}
                <div class="gallery-arrows">
                    <button aria-label="Previous tour" onClick={() => select(index - 1)}>
                        <Icon name="left" />
                    </button>
                    <button aria-label="Next tour" onClick={() => select(index + 1)}>
                        <Icon name="right" />
                    </button>
                </div>
            </nav>
        </main>
    )
}

export function explore(root: Element, studio: string): void {
    document.title = 'Explore 360° tours · MoonLand'
    render(<Explore studio={studio} />, root)
}
