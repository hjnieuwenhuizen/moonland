import { type Pose, type Scene } from '../domain/tour.ts'
import { Registration } from '../web/registration.ts'
import { Parallax } from '../web/parallax.ts'
import { walkingShader } from '../web/walking-shader.ts'
import { eyePosition, thresholdProgress, type Walk } from '../web/walk.ts'

const vertex = `#version 300 es
out vec2 screen;
void main(){
    screen=vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.);
    gl_Position=vec4(screen,0.,1.);
}`
const fragment = `#version 300 es
precision highp float;
in vec2 screen;
out vec4 color;
uniform sampler2D beforeImage,afterImage;
uniform vec2 lens,eye,heading;
uniform float travel,course;
uniform int display;

${walkingShader}

void main(){
    vec2 p=screen*lens;
    vec3 ray=normalize(vec3(p.x,p.y*cos(eye.y)+sin(eye.y),cos(eye.y)-p.y*sin(eye.y)));
    ray.xz=mat2(cos(eye.x),-sin(eye.x),sin(eye.x),cos(eye.x))*ray.xz;
    if(display==1){
        float d=samplePano(beforeImage,ray,heading.x).r;
        vec3 tone=mix(vec3(.04,.055,.12),vec3(.62,.46,1.),smoothstep(0.,.58,d));
        color=vec4(mix(tone,vec3(.84,1.,.4),smoothstep(.56,1.,d)),1.);
        return;
    }
    vec3 axis=vec3(sin(course),0.,cos(course));
    if(room.x>0.){color=vec4(walk(ray,axis),1.);return;}
    // A jump between unaligned views retains Meridian's short directional blend.
    float forward=dot(ray,axis);
    vec3 a=ray+axis*min(travel*(1.38+.74*forward),.80+max(0.,forward)*1.25);
    vec3 b=ray-axis*min((1.-travel)*(.60-.10*forward),.70);
    float center=.49+.14*(1.-forward);
    color=vec4(mix(samplePano(beforeImage,a,heading.x),samplePano(afterImage,b,heading.y),
        smoothstep(center-.135,center+.135,travel)),1.);
}`

const rad = Math.PI / 180

interface Frame {
    gaze: Pose
    progress: number
    from: Scene
    to: Scene
    bearing: number
    current?: Walk
    estimated?: Walk
    mode: 'pair' | 'current' | 'estimated' | 'depth'
}

export class Comparison {
    private gl: WebGL2RenderingContext
    private registration: Registration
    private parallax: Parallax
    private uniforms: Record<string, WebGLUniformLocation> = {}
    private textures = new Map<string, WebGLTexture>()
    private canvas: HTMLCanvasElement
    focal = 1
    constructor(canvas: HTMLCanvasElement) {
        this.canvas = canvas
        const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false })
        if (!gl) throw Error('Enable WebGL 2 for the depth comparison.')
        this.gl = gl
        const program = gl.createProgram()!
        for (const [type, code] of [
            [gl.VERTEX_SHADER, vertex],
            [gl.FRAGMENT_SHADER, fragment],
        ] as const) {
            const shader = gl.createShader(type)!
            gl.shaderSource(shader, code)
            gl.compileShader(shader)
            if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS))
                throw Error(gl.getShaderInfoLog(shader)!)
            gl.attachShader(program, shader)
            gl.deleteShader(shader)
        }
        gl.linkProgram(program)
        if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program)!)
        gl.useProgram(program)
        for (let i = 0; i < gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS); i++) {
            const key = gl.getActiveUniform(program, i)!.name
            this.uniforms[key] = gl.getUniformLocation(program, key)!
        }
        gl.uniform1i(this.uniforms.beforeImage, 0)
        gl.uniform1i(this.uniforms.afterImage, 1)
        this.parallax = new Parallax(gl, program)
        this.registration = new Registration(gl, program)
    }

    async load(from: Scene, to: Scene, signal: AbortSignal): Promise<void> {
        const { gl, textures } = this
        const size =
            matchMedia('(pointer:coarse),(max-width:740px)').matches ||
            gl.getParameter(gl.MAX_TEXTURE_SIZE) < 4096
                ? 'small'
                : 'large'
        const files = [from.asset, to.asset].flatMap((id) => [
            '/photos/' + id + '-' + size + '.webp',
            '/depth/' + id,
        ])
        for (const [url, texture] of textures)
            if (!files.includes(url)) {
                gl.deleteTexture(texture)
                textures.delete(url)
            }
        for (const url of files) {
            if (textures.has(url)) continue
            const response = await fetch(url, { signal })
            if (!response.ok) throw Error('Could not load ' + url)
            const bytes = url.startsWith('/depth/')
                ? new Uint8Array(await response.arrayBuffer())
                : await createImageBitmap(await response.blob())
            try {
                signal.throwIfAborted()
                const texture = gl.createTexture()
                if (!texture) throw Error('Could not allocate texture')
                gl.bindTexture(gl.TEXTURE_2D, texture)
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT)
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
                if (bytes instanceof Uint8Array)
                    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, 1036, 518, 0, gl.RED, gl.UNSIGNED_BYTE, bytes)
                else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, bytes)
                if (gl.getError() !== gl.NO_ERROR) {
                    gl.deleteTexture(texture)
                    throw Error('Unable to display this panorama.')
                }
                textures.set(url, texture)
            } finally {
                if (bytes instanceof ImageBitmap) bytes.close()
            }
        }
        if (from.depth && to.depth) this.parallax.load(from.depth, to.depth)
        this.size = size
    }
    private size = 'large'
    draw(frame: Frame): void {
        const { gl, canvas, uniforms: u } = this
        const { mode, from, to, progress: t, gaze } = frame
        const pair = mode === 'pair' || mode === 'depth'
        const stacked = pair && matchMedia('(max-width:720px)').matches
        const w = canvas.clientWidth,
            h = canvas.clientHeight
        if (!w || !h) return
        const dpr = Math.min(devicePixelRatio, 2, Math.sqrt(2600000 / (w * h)))
        const width = Math.round((w * dpr) / 2) * 2,
            height = Math.round((h * dpr) / 2) * 2
        if (canvas.width !== width || canvas.height !== height) {
            canvas.width = width
            canvas.height = height
        }
        const pw = pair && !stacked ? width / 2 : width,
            ph = stacked ? height / 2 : height
        const f = Math.max(pw * 0.54, ph * 0.7)
        this.focal = f / dpr
        gl.uniform2f(u.lens, pw / (2 * f), ph / (2 * f))
        gl.uniform1i(u.display, mode === 'depth' ? 1 : 0)
        for (let i = 0; i < (pair ? 2 : 1); i++) {
            const path = mode === 'estimated' || i === 1 ? frame.estimated : frame.current
            const maps = mode === 'depth'
            const image = maps && i === 1 ? to : from
            gl.viewport(i && !stacked ? pw : 0, !i && stacked ? ph : 0, pw, ph)
            gl.activeTexture(gl.TEXTURE0)
            gl.bindTexture(
                gl.TEXTURE_2D,
                this.textures.get(
                    maps ? '/depth/' + image.asset : '/photos/' + from.asset + '-' + this.size + '.webp',
                )!,
            )
            gl.activeTexture(gl.TEXTURE1)
            gl.bindTexture(
                gl.TEXTURE_2D,
                this.textures.get('/photos/' + to.asset + '-' + this.size + '.webp')!,
            )
            const unaligned = !path
            const pitch =
                maps || !unaligned ? gaze.pitch : gaze.pitch + (to.start.pitch - gaze.pitch) * t
            const offset = unaligned ? to.start.yaw - (maps ? frame.bearing : gaze.yaw) : 0
            gl.uniform2f(u.eye, gaze.yaw * rad, pitch * rad)
            gl.uniform2f(
                u.heading,
                ((image.heading ?? 0) + (maps && i === 1 ? offset : 0)) * rad,
                ((to.heading ?? 0) + offset) * rad,
            )
            const fitted = path && path === frame.estimated
            this.parallax.use(Boolean(fitted && from.depth && to.depth))
            const travel = fitted ? thresholdProgress(path, t) : t
            gl.uniform1f(u.reveal, fitted ? 0.44 : 0.65)

            gl.uniform1f(u.course, (path?.bearing ?? frame.bearing) * rad)
            if (path) {
                gl.uniform3f(u.room, path.length, path.halfWidth, path.ceiling)
                gl.uniform4f(u.captures, path.startHeight, path.endHeight, path.behind, path.ahead)
                const door = path.opening
                gl.uniform4f(
                    u.opening,
                    door?.distance ?? 0,
                    door?.halfWidth ?? 0,
                    door?.height ?? 0,
                    door?.radius ?? 0,
                )
                gl.uniform1f(u.exposureStops, door?.exposureStops ?? 0)
            } else gl.uniform3f(u.room, 0, 0, 0)
            this.registration.apply(fitted && !maps && from.depth && to.depth ? path : undefined)
            gl.uniform1f(u.travel, travel)
            if (path) gl.uniform3f(u.position, ...eyePosition(path, travel, fitted))
            gl.drawArrays(gl.TRIANGLES, 0, 3)
        }
    }
}
