import { depthHeight, depthWidth } from '../domain/tour.ts'

// The color panoramas occupy units 0 and 1. Keep just the active pair of
// depth grids on the GPU and reuse their storage on the next walk.
export class Parallax {
    private gl: WebGL2RenderingContext
    private enabled: WebGLUniformLocation | null
    private textures: WebGLTexture[]

    constructor(gl: WebGL2RenderingContext, program: WebGLProgram) {
        this.gl = gl
        this.enabled = gl.getUniformLocation(program, 'parallax')
        this.textures = ['beforeDepth', 'afterDepth'].map((name, index) => {
            const texture = gl.createTexture()
            if (!texture) throw Error('Cannot allocate depth texture')
            gl.uniform1i(gl.getUniformLocation(program, name), index + 2)
            gl.activeTexture(gl.TEXTURE2 + index)
            gl.bindTexture(gl.TEXTURE_2D, texture)
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
            gl.texStorage2D(gl.TEXTURE_2D, 3, gl.R8, depthWidth, depthHeight)
            return texture
        })
        gl.activeTexture(gl.TEXTURE0)
    }

    load(from: string, to: string): void {
        const gl = this.gl
        for (const [index, grid] of [from, to].entries()) {
            const pixels = Uint8Array.from(atob(grid), (c) => c.charCodeAt(0))
            gl.activeTexture(gl.TEXTURE2 + index)
            gl.bindTexture(gl.TEXTURE_2D, this.textures[index])
            gl.texSubImage2D(
                gl.TEXTURE_2D,
                0,
                0,
                0,
                depthWidth,
                depthHeight,
                gl.RED,
                gl.UNSIGNED_BYTE,
                pixels,
            )
            gl.generateMipmap(gl.TEXTURE_2D)
        }
        gl.activeTexture(gl.TEXTURE0)
    }

    use(enabled: boolean): void {
        this.gl.uniform1i(this.enabled, enabled ? 1 : 0)
    }

    dispose(): void {
        for (const texture of this.textures) this.gl.deleteTexture(texture)
    }
}
