import { wrap, type Pose, type Scene } from '../domain/tour.ts'
import { eyePosition, planWalk, previousWalk, thresholdProgress, type Walk } from './walk.ts'
import { Registration } from './registration.ts'
import { Parallax } from './parallax.ts'
import { walkingShader } from './walking-shader.ts'

export const rad = Math.PI / 180
export const clamp = (x: number, min: number, max: number): number => Math.max(min, Math.min(x, max))
export type Motion = 'walk' | 'depth' | 'planes' | 'previous' | 'glide' | 'ground' | 'instant'
type LoadMedia = (asset: string, size: 'small' | 'large', signal: AbortSignal) => Promise<Blob>
type Texture = { asset: string; texture: WebGLTexture }
type Load = { asset: string; controller: AbortController; promise: Promise<Texture> }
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
uniform sampler2D beforeImage, afterImage;
uniform vec2 lens, eye, heading;
uniform float travel, course, ground;
${walkingShader}
void main(){
    vec2 p=screen*lens;
    vec3 ray=normalize(vec3(p.x,p.y*cos(eye.y)+sin(eye.y),cos(eye.y)-p.y*sin(eye.y)));
    ray.xz=mat2(cos(eye.x),-sin(eye.x),sin(eye.x),cos(eye.x))*ray.xz;
    if(travel==0.){ color=vec4(samplePano(beforeImage,ray,heading.x),1.);return; }
    vec3 axis=vec3(sin(course),0.,cos(course));
    if(room.x>0.){ color=vec4(walk(ray,axis),1.);return; }
    float forward=dot(ray,axis);
    float advance=1.38+.74*forward;
    float retreat=.60-.10*forward;
    if(ground>0.){
        // Hand-fitted reciprocal ray distances. A ground-only proxy bends
        // the posts at the horizon. Bound the pavilion with vertical planes.
        float floorDepth=max(0.,-ray.y);
        float deck=max(max(abs(ray.z),.76*abs(ray.x)),max(1.15*floorDepth,.78*ray.y));
        float lawn=max(max(.20,-ray.z),2.35*floorDepth);
        bool fromDeck=ground==1.;
        advance=(fromDeck?deck:lawn)*mix(.65,2.25,smoothstep(-.65,.45,forward));
        retreat=(fromDeck?lawn:deck)*.54;
    }
    vec3 a=ray+axis*min(travel*advance,.80+max(0.,forward)*1.25);
    vec3 b=ray-axis*min((1.-travel)*retreat,.70);
    // The destination breaks through along the travel axis first.
    float center=.49+.14*(1.-forward);
    float blend=smoothstep(center-.135,center+.135,travel);
    vec3 src=samplePano(beforeImage,a,heading.x);
    vec3 dest=samplePano(afterImage,b,heading.y);
    color=vec4(mix(src,dest,blend),1.);
}`
export class Panorama {
    private gl: WebGL2RenderingContext
    private program: WebGLProgram
    private registration: Registration
    private parallax: Parallax
    private uniforms: Record<string, WebGLUniformLocation> = {}
    private source?: Texture
    private neighbor?: Texture
    private pending?: Load
    private closed = false
    private media: LoadMedia
    camera: Pose = { yaw: 0, pitch: 0 }
    zoom = 1
    focal = 1
    scene?: Scene
    readonly canvas: HTMLCanvasElement
    constructor(canvas: HTMLCanvasElement, media: LoadMedia) {
        this.media = media
        this.canvas = canvas
        const gl = canvas.getContext('webgl2', {
            alpha: false,
            antialias: false,
            depth: false,
        })
        if (!gl) throw Error('Enable WebGL 2 to open the panorama')
        this.gl = gl
        const program = (this.program = gl.createProgram()!)
        for (const [type, code] of [
            [gl.VERTEX_SHADER, vertex],
            [gl.FRAGMENT_SHADER, fragment],
        ] as const) {
            const s = gl.createShader(type)!
            gl.shaderSource(s, code)
            gl.compileShader(s)
            if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(s)!)
            gl.attachShader(program, s)
        }
        gl.linkProgram(program)
        if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program)!)
        gl.useProgram(program)
        for (const key of [
            'lens',
            'eye',
            'heading',
            'travel',
            'ground',
            'position',
            'room',
            'captures',
            'exposureStops',
            'reveal',
            'opening',
            'course',
            'beforeImage',
            'afterImage',
        ])
            this.uniforms[key] = gl.getUniformLocation(program, key)!
        gl.uniform1i(this.uniforms.beforeImage, 0)
        gl.uniform1i(this.uniforms.afterImage, 1)
        this.parallax = new Parallax(gl, program)
        this.registration = new Registration(gl, program)
    }
    private async upload(asset: string, signal: AbortSignal): Promise<Texture> {
        const gl = this.gl
        const mobile =
            matchMedia('(pointer:coarse),(max-width:740px)').matches ||
            gl.getParameter(gl.MAX_TEXTURE_SIZE) < 4096
        const bytes = await this.media(asset, mobile ? 'small' : 'large', signal)
        signal.throwIfAborted()
        const image = await createImageBitmap(bytes)
        try {
            signal.throwIfAborted()
            const texture = gl.createTexture()
            if (!texture) throw Error('Texture unavailable')
            gl.bindTexture(gl.TEXTURE_2D, texture)
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT)
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image)
            if (gl.getError() !== gl.NO_ERROR) {
                gl.deleteTexture(texture)
                throw Error('Cannot upload panorama')
            }
            return { asset, texture }
        } finally {
            image.close()
        }
    }
    private prepare(asset: string): Promise<Texture> {
        if (asset === this.source?.asset) return Promise.resolve(this.source)
        if (asset === this.neighbor?.asset) return Promise.resolve(this.neighbor)
        if (asset === this.pending?.asset) return this.pending.promise
        this.cancel()
        if (this.neighbor) this.gl.deleteTexture(this.neighbor.texture)
        this.neighbor = undefined
        const controller = new AbortController()
        const timeout = window.setTimeout(() => controller.abort(), 20000)
        const promise = this.upload(asset, controller.signal)
            .then((texture) => {
                if (controller.signal.aborted) {
                    this.gl.deleteTexture(texture.texture)
                    throw Error('Cancelled')
                }
                this.neighbor = texture
                return texture
            })
            .finally(() => {
                clearTimeout(timeout)
                if (this.pending?.controller === controller) this.pending = undefined
            })
        this.pending = { asset, controller, promise }
        return promise
    }
    warm(scene?: Scene): void {
        const net = navigator as Navigator & { connection?: { saveData?: boolean } }
        if (scene && !net.connection?.saveData && !this.closed)
            void this.prepare(scene.asset).catch(() => {})
    }
    cancel(): void {
        this.pending?.controller.abort()
        this.pending = undefined
    }
    private animate(duration: number, frame: (t: number) => void): Promise<void> {
        return new Promise((resolve) => {
            let start: number
            const tick = (now: number) => {
                if (this.closed) return resolve()
                start ??= now
                const t = Math.min(1, (now - start) / duration)
                frame(0.5 - 0.5 * Math.cos(t * Math.PI))
                if (t < 1) requestAnimationFrame(tick)
                else resolve()
            }
            requestAnimationFrame(tick)
        })
    }
    async visit(
        next: Scene,
        bearing: number | undefined,
        motion: Motion,
        onReady: () => void,
    ): Promise<void> {
        const texture = await this.prepare(next.asset)
        if (this.closed) return
        onReady()
        const current = this.scene
        const linked = bearing !== undefined && current !== undefined
        const aligned = linked && current.heading !== null && next.heading !== null
        const depth = motion === 'walk' || motion === 'depth'
        const automatic = depth || motion === 'planes'
        const planner = automatic ? planWalk : motion === 'previous' ? previousWalk : undefined
        const path = linked ? planner?.(current, next, bearing) : undefined
        const arrival = aligned
            ? this.camera
            : path?.turn !== undefined
              ? { yaw: wrap(this.camera.yaw + path.turn), pitch: this.camera.pitch }
              : { ...next.start }
        if (linked && this.source !== texture && motion !== 'instant') {
            // Uncalibrated pairs land on the author's chosen frame.
            const offset = (next.heading ?? 0) + arrival.yaw - this.camera.yaw
            const proxy = motion === 'ground' && aligned ? (current.id === 'deck' ? 1 : 2) : 0
            const { gl, uniforms: u } = this
            gl.uniform1f(u.course, (path?.bearing ?? bearing) * rad)
            gl.uniform1f(u.ground, proxy)
            const fitted = automatic && path?.opening
            const measured = automatic && !!path && current.pins.some((pin) => pin.walk === path)
            const grids =
                measured && current.depth && next.depth
                    ? ([current.depth, next.depth] as const)
                    : undefined
            if (depth && grids) this.parallax.load(...grids)
            this.parallax.use(depth && !!grids)
            gl.uniform1f(u.reveal, fitted ? 0.44 : 0.65)
            this.setGeometry(path)
            if (grids && motion === 'walk' && this.source) {
                this.bindImages(this.source, texture, current, offset)
                this.registration.apply(path, offset)
            } else this.registration.apply()
            await this.animate(path?.duration ?? (aligned ? 680 : 390), (t) => {
                if (path && fitted) t = thresholdProgress(path, t)
                if (path) gl.uniform3f(u.position, ...eyePosition(path, t, !!grids))
                this.draw(t, arrival.pitch, offset)
            })
        }
        if (this.closed) return
        if (this.source !== texture) {
            this.neighbor = this.source
            this.source = texture
        }
        this.scene = next
        this.camera = arrival
        if (!linked) this.zoom = 1
        this.draw()
    }
    async face(pose: Pose, instant: boolean): Promise<void> {
        const start = { ...this.camera }
        const delta = wrap(pose.yaw - start.yaw)
        const frame = (p: number) => {
            this.camera = {
                yaw: wrap(start.yaw + p * delta),
                pitch: start.pitch + p * (pose.pitch - start.pitch),
            }
            this.draw()
        }
        if (instant) frame(1)
        else await this.animate(clamp(Math.abs(delta) * 4.4, 250, 780), frame)
    }
    dispose(): void {
        this.closed = true
        this.cancel()
        if (this.neighbor) this.gl.deleteTexture(this.neighbor.texture)
        if (this.source) this.gl.deleteTexture(this.source.texture)
        this.parallax.dispose()
        this.gl.deleteProgram(this.program)
    }
    private setGeometry(path?: Walk): void {
        const { gl, uniforms: u } = this
        if (!path) {
            gl.uniform3f(u.room, 0, 0, 0)
            return
        }
        const { length, halfWidth, ceiling, startHeight, endHeight, behind, ahead, opening } = path
        gl.uniform3f(u.room, length, halfWidth, ceiling)
        gl.uniform4f(u.captures, startHeight, endHeight, behind, ahead)
        gl.uniform1f(u.exposureStops, opening?.exposureStops ?? 0)
        if (opening)
            gl.uniform4f(u.opening, opening.distance, opening.halfWidth, opening.height, opening.radius)
        else gl.uniform4f(u.opening, 0, 0, 0, 0)
    }
    private bindImages(source: Texture, neighbor: Texture, scene: Scene, offset: number): void {
        const { gl, uniforms: u } = this
        gl.activeTexture(gl.TEXTURE0)
        gl.bindTexture(gl.TEXTURE_2D, source.texture)
        gl.activeTexture(gl.TEXTURE1)
        gl.bindTexture(gl.TEXTURE_2D, neighbor.texture)
        gl.uniform2f(u.heading, (scene.heading ?? 0) * rad, offset * rad)
    }
    draw(t = 0, arrivalPitch = this.camera.pitch, offset = 0): void {
        const { canvas, gl, uniforms: u, scene, camera } = this
        const w = canvas.clientWidth,
            h = canvas.clientHeight
        this.focal = Math.max(w * 0.54, h * 0.7) * this.zoom
        if (!w || !h || !this.source || !scene || this.closed) return
        const dpr = Math.min(devicePixelRatio, 2, Math.sqrt(2600000 / (w * h)))
        if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
            canvas.width = Math.round(w * dpr)
            canvas.height = Math.round(h * dpr)
            gl.viewport(0, 0, canvas.width, canvas.height)
        }
        this.bindImages(this.source, t && this.neighbor ? this.neighbor : this.source, scene, offset)
        gl.uniform2f(u.lens, w / (2 * this.focal), h / (2 * this.focal))
        gl.uniform2f(u.eye, camera.yaw * rad, (camera.pitch + (arrivalPitch - camera.pitch) * t) * rad)
        gl.uniform1f(u.travel, t)
        gl.drawArrays(gl.TRIANGLES, 0, 3)
    }
    project(pin: Pose): number[] {
        const yaw = (pin.yaw - this.camera.yaw) * rad,
            pitch = this.camera.pitch * rad
        const x = Math.sin(yaw),
            y = Math.tan(pin.pitch * rad),
            z = Math.cos(yaw)
        const depth = z * Math.cos(pitch) + y * Math.sin(pitch)
        return [
            this.canvas.clientWidth / 2 + (x * this.focal) / depth,
            this.canvas.clientHeight / 2 -
                ((y * Math.cos(pitch) - z * Math.sin(pitch)) * this.focal) / depth,
            depth,
        ]
    }
    unproject(event: PointerEvent): Pose {
        const rect = this.canvas.getBoundingClientRect(),
            p = this.camera.pitch * rad
        const x = (event.clientX - rect.left - rect.width / 2) / this.focal
        const y = (rect.height / 2 - event.clientY + rect.top) / this.focal
        return {
            yaw: wrap(this.camera.yaw + Math.atan2(x, Math.cos(p) - y * Math.sin(p)) / rad),
            pitch: Math.asin((Math.sin(p) + y * Math.cos(p)) / Math.hypot(x, y, 1)) / rad,
        }
    }
}
