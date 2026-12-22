import type { JSX } from 'preact'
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
export function Icon({ name }: { name: string }): JSX.Element {
    return (
        <svg aria-hidden="true" viewBox="0 0 24 24">
            <path d={paths[name]} />
        </svg>
    )
}
export function Logo(): JSX.Element {
    return (
        <span class="brand">
            <svg viewBox="0 0 42 38" aria-hidden="true">
                <circle cx="21" cy="19" r="15" fill="currentColor" />
                <path
                    d="M8 14C-12 32 8 35 28 22 43 13 44 6 32 9"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="1.7"
                />
                <path d="M7 25Q20 25 36 13" fill="none" stroke="var(--ink)" stroke-width="2.4" />
            </svg>
            MoonLand
        </span>
    )
}
