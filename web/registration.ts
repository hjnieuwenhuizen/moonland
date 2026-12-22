import { alignFeatures, probeWidth as width, probeHeight as height } from './features.ts'
import { eyePosition, type Walk } from './walk.ts'

type Correction = [x: number, y: number, scaleDelta: number]
const none: Correction = [0, 0, 0]

function correction(pixels: Uint8Array, start: number, span: number): Correction {
    const a = new Uint8Array(width * height)
    const b = new Uint8Array(width * height)
    for (let i = 0; i < a.length; i++) {
        a[i] = pixels[start + i * 4]
        b[i] = pixels[start + i * 4 + 1]
    }
    const fit = alignFeatures(a, b)
    if (!fit) return none
    const unit = (2 * span) / width
    if (Math.hypot(fit.dx, fit.dy) * unit > 0.085) return none
    return [fit.dx * unit, fit.dy * unit, fit.scale - 1]
}

// Reuse the actual walking shader for the two overlap views. Red and green
// hold the two exposures, so both directions need only one small readback.
export class Registration {
    private gl: WebGL2RenderingContext
    private uniforms: Record<string, WebGLUniformLocation>
    private cache = new WeakMap<Walk, { offset: number; pair: [Correction, Correction] }>()

    constructor(gl: WebGL2RenderingContext, program: WebGLProgram) {
        this.gl = gl
        this.uniforms = Object.fromEntries(
            ['probe', 'toward', 'away', 'travel', 'position', 'matching'].map((key) => [
                key,
                gl.getUniformLocation(program, key)!,
            ]),
        )
    }

    apply(path?: Walk, offset = 0): void {
        const { gl, uniforms: u } = this
        // A one-way, unaligned link can arrive with a different yaw on each visit.
        const cached = path && this.cache.get(path)
        let pair = cached?.offset === offset ? cached.pair : undefined
        if (path && !pair) {
            pair = this.capture(path)
            this.cache.set(path, { offset, pair })
        }
        gl.uniform1i(u.matching, path ? 1 : 0)
        gl.uniform3f(u.toward, ...(pair?.[0] ?? none))
        gl.uniform3f(u.away, ...(pair?.[1] ?? none))
    }

    private capture(path: Walk): [Correction, Correction] {
        const { gl, uniforms: u } = this
        const framebuffer = gl.createFramebuffer()
        const target = gl.createRenderbuffer()
        const previous = gl.getParameter(gl.VIEWPORT) as Int32Array | null
        const pixels = new Uint8Array(width * height * 8)
        const { opening, length } = path
        const sample = (forward: boolean): number => {
            const distance = opening ? (forward ? opening.distance : length - opening.distance) : length
            const span = opening ? Math.min(0.64, opening.halfWidth / distance) : 0.4
            // Halfway through the aperture reveal, or near the open walk's
            // central blend, where duplicate silhouettes are most obvious.
            const openBlend = path.ceiling > 7 ? 0.33 : 0.37
            const progress = opening ? (0.22 * distance) / length : openBlend
            const t = forward ? progress : 1 - progress
            gl.viewport(0, forward ? 0 : height, width, height)
            gl.uniform1f(u.probe, forward ? span : -span)
            gl.uniform1f(u.travel, t)
            gl.uniform3f(u.position, ...eyePosition(path, t, true))
            gl.drawArrays(gl.TRIANGLES, 0, 3)
            return span
        }
        try {
            if (!framebuffer || !target) return [none, none]
            gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer)
            gl.bindRenderbuffer(gl.RENDERBUFFER, target)
            gl.renderbufferStorage(gl.RENDERBUFFER, gl.RGBA8, width, height * 2)
            gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, target)
            if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE)
                return [none, none]
            const forward = sample(true)
            const back = sample(false)
            try {
                gl.readPixels(0, 0, width, height * 2, gl.RGBA, gl.UNSIGNED_BYTE, pixels)
            } catch {
                // Some browser privacy settings block canvas readback.
                return [none, none]
            }
            return [correction(pixels, 0, forward), correction(pixels, width * height * 4, back)]
        } finally {
            gl.uniform1f(u.probe, 0)
            gl.bindFramebuffer(gl.FRAMEBUFFER, null)
            gl.bindRenderbuffer(gl.RENDERBUFFER, null)
            gl.deleteFramebuffer(framebuffer)
            gl.deleteRenderbuffer(target)
            if (previous) gl.viewport(previous[0], previous[1], previous[2], previous[3])
        }
    }
}
