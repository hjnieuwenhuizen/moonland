// Raycast in a coordinate system with +Z along the link, regardless of gaze.
export const walkingShader = `
uniform vec3 position, room;
uniform vec4 captures, opening;
uniform float exposureStops, reveal;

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

    if(opening.x>0.){
        // Only rays passing through the opening can see the other photograph.
        // The jambs stay attached to the near wall until they leave the frame.
        // A dark interior is still in shadow when seen from the bright side.
        float entry=exposureStops<0.?1.-travel:travel;
        adaptation=exp2(-abs(exposureStops)*(1.-smoothstep(.42,.94,entry)));
        float gap=opening.x-z;
        float side=gap>0.?1.:-1.;
        float plane=max(0.,ray.z*side)/max(abs(gap),.0001);
        float through=plane>0.?aperture(position.xy+ray.xy/plane):0.;
        if(gap>0.){
            before=max(depth,plane);
            blend=through*smoothstep(0.,reveal,z/opening.x);
        }else{
            after=max(depth,plane);
            blend=1.-through*smoothstep(0.,reveal,(distance-z)/(distance-opening.x));
        }
    }

    vec3 stepOffset=right*position.x+vec3(0.,position.y,0.);
    vec3 a=worldRay+(stepOffset+axis*z-vec3(0.,captures.x,0.))*before;
    vec3 b=worldRay+(stepOffset+axis*(z-distance)-vec3(0.,captures.y,0.))*after;
    float shutter=.008*distance*4.*travel*(1.-travel);
    vec3 light=vec3(0.);
    if(blend<1.){
        float weight=(1.-blend)*(exposureStops<0.?adaptation:1.);
        light+=weight*sampleMoving(beforeImage,a,axis,heading.x,shutter*before);
    }
    if(blend>0.){
        float weight=blend*(exposureStops>0.?adaptation:1.);
        light+=weight*sampleMoving(afterImage,b,axis,heading.y,shutter*after);
    }
    return light;
}
`
