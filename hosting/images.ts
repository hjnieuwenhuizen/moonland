import type { Layout } from '../domain/tour.ts'

export interface Derivatives {
    original: File
    small: Blob
    large: Blob
    thumb: Blob
}

export async function processImage(file: File, layout: Layout): Promise<Derivatives> {
    if (file.size > 64 * 1024 * 1024 || !['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
        throw Error('Select a JPEG, PNG or WebP file up to 64 MiB.')
    }
    const source = await createImageBitmap(file)
    const canvas = document.createElement('canvas')
    const top = layout === 'top-bottom-right-first' ? source.height / 2 : 0
    const resize = async (limit: number): Promise<Blob> => {
        canvas.width = Math.min(limit, source.width)
        canvas.height = canvas.width / 2
        const ctx = canvas.getContext('2d')
        if (!ctx) throw Error('Image resizing unavailable.')
        ctx.drawImage(source, 0, top, source.width, source.width / 2, 0, 0, canvas.width, canvas.height)
        return new Promise((resolve, reject) =>
            canvas.toBlob(
                (blob) => {
                    if (blob) resolve(blob)
                    else reject(Error('Unable to resize this image.'))
                },
                'image/jpeg',
                0.92,
            ),
        )
    }
    try {
        const { width, height } = source
        if (
            width < 512 ||
            width % 2 ||
            width * height > 90_000_000 ||
            width !== height * (layout === 'mono' ? 2 : 1)
        ) {
            throw Error(
                'Choose a 2:1 panorama or square stereo pair, at least 512 px wide and up to 90 MP.',
            )
        }
        const large = await resize(4096)
        const small = source.width <= 2048 ? large : await resize(2048)
        return { original: file, large, small, thumb: await resize(320) }
    } finally {
        source.close()
        canvas.width = canvas.height = 0
    }
}
