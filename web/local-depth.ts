import { media } from './api.ts'
import { depthURL } from './depth-url.ts'
import type { Prediction } from './depth.ts'

// A single session per open editor, with a bounded in-memory cache. Keep
// pending work serialized so a batch import cannot start multiple models.
export class LocalDepth {
    private worker?: Worker
    private idle?: number
    private queue: Promise<void> = Promise.resolve()
    private maps = new Map<string, Promise<Prediction>>()
    private cancel?: () => void
    private closed = false
    private abort = new AbortController()

    predict = (asset: string): Promise<Prediction> => {
        const cached = this.maps.get(asset)
        if (cached) return cached
        const result = this.queue.then(() => this.run(asset))
        this.maps.set(asset, result)
        this.queue = result.then(
            () => {
                if (this.maps.size > 16) this.maps.delete(this.maps.keys().next().value!)
            },
            () => {
                this.maps.delete(asset)
                this.release()
            },
        )
        return result
    }

    private async run(asset: string): Promise<Prediction> {
        if (this.closed) throw Error('Editor closed')
        const signal = AbortSignal.any([this.abort.signal, AbortSignal.timeout(30000)])
        const blob = await media(asset, 'small', signal)
        signal.throwIfAborted()
        clearTimeout(this.idle)
        const worker = (this.worker ??= new Worker(depthURL + 'worker.js', { type: 'module' }))
        try {
            return await new Promise<Prediction>((resolve, reject) => {
                const fail = () => reject(Error('Local depth unavailable'))
                const timer = window.setTimeout(fail, 90000)
                this.cancel = () => {
                    clearTimeout(timer)
                    fail()
                }
                worker.onerror = worker.onmessageerror = () => {
                    clearTimeout(timer)
                    fail()
                }
                worker.onmessage = ({ data }: MessageEvent<Prediction | null>) => {
                    clearTimeout(timer)
                    if (data) resolve(data)
                    else fail()
                }
                worker.postMessage(blob)
            })
        } finally {
            this.cancel = undefined
            this.idle = window.setTimeout(() => this.release(), 45000)
        }
    }

    private release(): void {
        clearTimeout(this.idle)
        this.worker?.terminate()
        this.worker = undefined
    }

    close(): void {
        this.closed = true
        this.abort.abort()
        this.cancel?.()
        this.release()
        this.maps.clear()
    }
}
