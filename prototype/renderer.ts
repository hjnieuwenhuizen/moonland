// Local movement experiment. Coordinates in degrees relative to the terrace axis.
export type Pose = { yaw: number; pitch: number }
export type Motion = 'glide' | 'ground' | 'cut'
export const rad = Math.PI / 180
export const origin = [8.5, -66]
export const names = ['deck', 'overlook']
export const clamp = (x: number, min: number, max: number): number => Math.max(min, Math.min(max, x))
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
vec3 samplePano(sampler2D tex, vec3 v, float offset){
    vec3 d=normalize(v);
    vec2 uv=vec2((atan(d.x,d.z)+offset)/6.2831853, -asin(clamp(d.y,-1.,1.))/3.14159265)+.5;
    return texture(tex,uv).rgb;
}
void main(){
    vec2 p=screen*lens;
    vec3 ray=normalize(vec3(p.x,p.y*cos(eye.y)+sin(eye.y),cos(eye.y)-p.y*sin(eye.y)));
    ray.xz=mat2(cos(eye.x),-sin(eye.x),sin(eye.x),cos(eye.x))*ray.xz;
    if(travel==0.){ color=vec4(samplePano(beforeImage,ray,heading.x),1.);return; }
    vec3 axis=vec3(sin(course),0.,cos(course));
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
    private textures: WebGLTexture[] = []
    private loads = new Map<number, Promise<void>>()
    private uniforms: Record<string, WebGLUniformLocation> = {}
    camera: Pose = { yaw: -18, pitch: -4 }
    zoom = 1
    scene = 0
    focal = 1
    readonly canvas: HTMLCanvasElement
    constructor(canvas: HTMLCanvasElement) {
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
            'course',
            'beforeImage',
            'afterImage',
        ])
            this.uniforms[key] = gl.getUniformLocation(program, key)!
        gl.uniform1i(this.uniforms.beforeImage, 0)
        gl.uniform1i(this.uniforms.afterImage, 1)
    }
    load(index: number): Promise<void> {
        if (!this.loads.has(index)) {
            this.loads.set(
                index,
                this.upload(index).catch((e) => {
                    this.loads.delete(index)
                    throw e
                }),
            )
        }
        return this.loads.get(index)!
    }
    private async upload(index: number): Promise<void> {
        const gl = this.gl
        const small =
            matchMedia('(max-width: 720px), (pointer: coarse)').matches ||
            gl.getParameter(gl.MAX_TEXTURE_SIZE) < 4096
        const img = new Image()
        img.src = 'assets/' + names[index] + (small ? '-small' : '') + '.jpg'
        await img.decode()
        const texture = gl.createTexture()!
        gl.bindTexture(gl.TEXTURE_2D, texture)
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT)
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img)
        if (gl.getError() !== gl.NO_ERROR) {
            gl.deleteTexture(texture)
            throw Error('Texture unavailable')
        }
        this.textures[index] = texture
    }
    draw(t = 0, course = 0, proxy = false): void {
        const { canvas, gl, uniforms: u, scene, camera } = this
        const w = canvas.clientWidth,
            h = canvas.clientHeight
        this.focal = Math.max(w * 0.54, h * 0.7) * this.zoom
        if (!w || !h || !this.textures[scene]) return
        const dpr = Math.min(devicePixelRatio, 2, Math.sqrt(2600000 / (w * h)))
        if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
            canvas.width = Math.round(w * dpr)
            canvas.height = Math.round(h * dpr)
            gl.viewport(0, 0, canvas.width, canvas.height)
        }
        gl.activeTexture(gl.TEXTURE0)
        gl.bindTexture(gl.TEXTURE_2D, this.textures[scene])
        gl.activeTexture(gl.TEXTURE1)
        gl.bindTexture(gl.TEXTURE_2D, this.textures[t ? 1 - scene : scene])
        gl.uniform2f(u.lens, w / (2 * this.focal), h / (2 * this.focal))
        gl.uniform2f(u.eye, camera.yaw * rad, camera.pitch * rad)
        gl.uniform2f(u.heading, origin[scene] * rad, origin[1 - scene] * rad)
        gl.uniform1f(u.travel, t)
        gl.uniform1f(u.course, course * rad)
        gl.uniform1f(u.ground, proxy ? scene + 1 : 0)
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
            yaw: this.camera.yaw + Math.atan2(x, Math.cos(p) - y * Math.sin(p)) / rad,
            pitch: Math.asin((Math.sin(p) + y * Math.cos(p)) / Math.hypot(x, y, 1)) / rad,
        }
    }
}
