// Raycast in a coordinate system with +Z along the link, regardless of gaze.
export const walkingShader = `
uniform vec3 position, room;
uniform vec4 captures, opening;
uniform float exposureStops, reveal;

uniform bool parallax;
uniform sampler2D beforeDepth, afterDepth;

vec2 panoUV(vec3 ray, float offset){
    vec3 d=normalize(ray);
    return vec2((atan(d.x,d.z)+offset)/6.2831853,-asin(clamp(d.y,-1.,1.))/3.14159265)+.5;
}

vec3 samplePano(sampler2D tex, vec3 ray, float offset){
    return texture(tex,panoUV(ray,offset)).rgb;
}

// Intersect the translated eye ray with a sphere at the measured range.
// Its perpendicular component is invariant along the ray. Only the
// component parallel to the ray needs solving, in capture coordinates.
vec3 reproject(sampler2D grid, vec3 ray, vec3 delta, float proxy, float offset, float height, float freedom){
    vec3 seed=ray+delta*proxy;
    if(!parallax || freedom<=0.) return seed;
    // A low roof over an open view often puts thin posts against the sky.
    // Keep each upright on one horizontal range across the floor boundary.
    if(room.z>6. && opening.x==0. && textureLod(grid,vec2(.5,0.),2.).r>.48){
        float horizon=textureLod(grid,vec2(panoUV(ray,offset).x,.5),2.).r;
        float radial=mix(.075,.19,smoothstep(.04,.42,horizon))/height;
        float horizontal=length(ray.xz);
        vec3 upright=ray+delta*horizontal*radial;
        float edge=smoothstep(.32,.76,abs(ray.y));
        seed=mix(upright,seed,edge);
        freedom*=edge;
    }
    float scale=max(length(seed),.0001);
    vec3 base=seed/scale;
    vec3 lateral=delta-ray*dot(ray,delta);
    float baseline=length(delta)/height;
    float lod=2.*smoothstep(.12,1.85,baseline);
    float encoded=textureLod(grid,panoUV(base,offset),lod).r;
    float invRange=2.*encoded*encoded/height;
    vec3 tangent=lateral*invRange;
    float cosine=sqrt(max(0.,1.-dot(tangent,tangent)));
    vec3 projected=tangent+ray*cosine;

    // A single photograph cannot reveal occluded surfaces. Soften large
    // corrections and return to the fitted planes near grazing intersections.
    float facing=smoothstep(.05,.55,min(dot(base,ray),cosine));
    float visible=smoothstep(0.,.25,cosine-dot(ray,delta)*invRange);
    vec3 correction=projected-base;
    // The longer the baseline, the less reliable a single depth sample is.
    // In particular, avoid bending windows seen through a distant opening.
    float trust=1./(1.+.32*baseline*baseline);
    // Keep interior ceiling lines level above the viewer.
    trust*=1.-.8*smoothstep(.18,.55,ray.y)*(1.-smoothstep(5.,9.,room.z));
    float weight=freedom*facing*visible*trust*inversesqrt(1.+225.*dot(correction,correction));
    return (base+correction*weight)*scale;
}

vec3 sampleMoving(sampler2D tex, vec3 ray, vec3 axis, float offset, float blur){
    vec3 center=samplePano(tex, ray, offset);
    if(blur<.001) return center;
    vec3 early=samplePano(tex, ray-axis*blur, offset);
    vec3 late=samplePano(tex, ray+axis*blur, offset);
    return .5*center+.25*(early+late);
}

float aperture(vec2 point){
    // Signed distance to a door with square or rounded upper corners.
    vec2 q=vec2(abs(point.x),point.y)-opening.yz+opening.w;
    float outside=length(max(q,0.))+min(max(q.x,q.y),0.)-opening.w;
    float edge=max(.025,.12*opening.y);
    return 1.-smoothstep(-edge,edge,max(outside,-point.y));
}

vec3 walk(vec3 worldRay, vec3 axis){
    vec3 right=vec3(axis.z,0.,-axis.x);
    vec3 ray=vec3(dot(worldRay,right),worldRay.y,dot(worldRay,axis));
    float distance=room.x;
    float z=position.z;
    // Work in reciprocal distances to avoid division by a grazing ray.
    float walls=abs(ray.x)/(room.y-sign(ray.x)*position.x);
    float vertical=max(-ray.y/position.y,ray.y/(room.z-position.y));
    float ends=max(-ray.z/(captures.z+z),ray.z/(captures.w+distance-z));
    float depth=max(max(walls,vertical),ends);
    float before=depth, after=depth;
    // Shorten overlap on exposed skylines. Grass and close side detail
    // change over later in the stride, when their projected speed peaks.
    float outdoors=smoothstep(6.,9.,room.z);
    float overlap=mix(.11,.052,outdoors);
    // Let the destination grow out from the vanishing point. Changing the
    // whole horizon at once leaves two visible skylines on long approaches.
    float peripheral=smoothstep(.02,.72,length(ray.xy));
    float lead=.13*ray.z*mix(1.,1.38-1.28*peripheral,outdoors);
    float blend=smoothstep(.5-overlap,.5+overlap,travel+lead);
    float adaptation=1.;
    float freeBefore=1., freeAfter=1.;

    if(opening.x>0.){
        // Only rays passing through the opening can see the other photograph.
        // The jambs stay attached to the near wall until they leave the frame.
        // A dark interior is still in shadow when seen from the bright side.
        float entry=exposureStops<0.?1.-travel:travel;
        adaptation=exp2(-abs(exposureStops)*(1.-smoothstep(.42,.94,entry)));
        float gap=opening.x-z;
        float side=gap>0.?1.:-1.;
        float plane=max(0.,ray.z*side)/max(abs(gap),.0001);
        vec2 hit=position.xy+ray.xy/max(plane,.0001);
        float through=plane>0.?aperture(hit):0.;
        float clearance=smoothstep(1.5,3.,abs(hit.x)/opening.y);
        float unlocked=mix(1.,clearance,smoothstep(.7,1.,plane/depth));
        if(gap>0.){
            freeBefore=unlocked;
            before=max(depth,plane);
            blend=through*smoothstep(0.,reveal,z/opening.x);
        }else{
            freeAfter=unlocked;
            after=max(depth,plane);
            blend=1.-through*smoothstep(0.,reveal,(distance-z)/(distance-opening.x));
        }
    }

    vec3 stepOffset=right*position.x+vec3(0.,position.y,0.);
    float shutter=.008*distance*4.*travel*(1.-travel);
    vec3 light=vec3(0.);
    if(blend<1.){
        float weight=(1.-blend)*(exposureStops<0.?adaptation:1.);
        vec3 delta=stepOffset+axis*z-vec3(0.,captures.x,0.);
        vec3 a=reproject(beforeDepth,worldRay,delta,before,heading.x,captures.x,freeBefore);
        light+=weight*sampleMoving(beforeImage,a,axis,heading.x,shutter*before);
    }
    if(blend>0.){
        float weight=blend*(exposureStops>0.?adaptation:1.);
        vec3 delta=stepOffset+axis*(z-distance)-vec3(0.,captures.y,0.);
        vec3 b=reproject(afterDepth,worldRay,delta,after,heading.y,captures.y,freeAfter);
        light+=weight*sampleMoving(afterImage,b,axis,heading.y,shutter*after);
    }
    return light;
}
`
