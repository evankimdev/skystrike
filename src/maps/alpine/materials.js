import ground from './ground.glsl?raw'
import { west, south, width, length } from './route.js'
import { surfaceNoise } from './detail.js'
import {
  ShaderMaterial,
  BackSide,
  Mesh,
  SphereGeometry,
  PlaneGeometry,
} from 'three'

// The baked textures and palette use display RGB. Blend aerial perspective
// in that same space, then write directly to the default sRGB framebuffer.
const haze = `
varying vec3 world;
vec3 atmosphere(vec3 color) {
  float d = distance(world, cameraPosition);
  float mist = 1. - exp(-d * .000046 * (1.32 - .65 * smoothstep(0.,2400.,world.y)));
  vec3 air = mix(vec3(.28,.46,.68),vec3(.76,.86,.94),smoothstep(11000.,36000.,d));
  return mix(mix(color, air, mist), vec3(.792,.878,.961),smoothstep(22000.,28500.,d));
}
float grain(vec2 p) {
  vec3 a = fract(p.xyx * vec3(.1031,.103,.0973));
  a += dot(a,a.yzx + 33.33);
  return fract((a.x+a.y)*a.z)-.5;
}`
const vertexShader = `
varying vec3 world;
void main(){
  world = (modelMatrix * vec4(position,1.)).xyz;
  gl_Position = projectionMatrix * viewMatrix * vec4(world,1.);
}`

export function terrainMaterial(map, heights, config) {
  return new ShaderMaterial({
    uniforms: {
      atlas: { value: map },
      heights: { value: heights },
      altitude: { value: 0 },
      ends: { value: config.lodEnds },
      detail: { value: surfaceNoise(config.textureSize, config.anisotropy) },
    },
    vertexShader: ground,
    fragmentShader:
      haze +
      `
    uniform sampler2D atlas;
    uniform sampler2D detail;
    void main(){
      vec2 coords = vec2(world.x,-world.z);
      vec2 extent = vec2(${width}.,${length}.);
      vec2 local = (coords - vec2(${west}.,${south}.)) / extent;
      vec2 uv = 1. - abs(mod(local,2.) - 1.);
      vec3 c = texture2D(atlas,uv+4./extent).rgb;
      c = (c-.26)*1.12+.26;
      float localWeight = 1.-smoothstep(600.,5200.,distance(world,cameraPosition));
      if(localWeight>0.){
        vec3 n = normalize(cross(dFdx(world),dFdy(world)));
        vec2 p = coords + vec2(.32,.79)*world.y;
        // Blend a side projection into steep faces. Stretch strata along
        // the slope, with a second frequency breaking up straight bands.
        vec2 wall = vec2(dot(coords,vec2(.63,.77)),world.y+.16*world.x);
        vec4 strata = texture2D(detail,wall/vec2(262.,113.));
        vec4 stone = texture2D(detail,wall/vec2(71.,46.));
        vec4 macro=texture2D(detail,p/179.);
        vec4 grains=texture2D(detail,mat2(.8,.6,-.6,.8)*p/31.);
        vec4 grit=texture2D(detail,(p+macro.r*1.3)/7.);
        float variation=macro.r-.5;
        float forest=(1.-smoothstep(.12,.32,c.g))*smoothstep(.0,.05,c.g-c.r);
        float snow=smoothstep(.52,.86,c.b+variation*.16)*smoothstep(830.,1550.,world.y);
        float rock=max(1.-smoothstep(.58,.92,n.y+variation*.24),smoothstep(.0,.07,c.b-c.g));
        float dirt=1.-smoothstep(4.,19.,world.y+variation*9.);
        vec3 tint=mix(vec3(.10,.135,.036),vec3(.09,.064,.04),dirt);
        tint=mix(tint,vec3(.034,.069,.039),forest);
        tint=mix(tint,vec3(.16,.14,.12),rock);
        vec2 bump=(grains.gb-.5)+.52*(grit.gb-.5);
        float sun=dot(bump,vec2(.8,.24))*(.32+.44*rock);
        float fissures = 1.-smoothstep(.0,.105,abs(strata.r-.5+.23*(stone.r-.5)));
        float facets = dot(n,vec3(-.8,.6,0.))-.6;
        float rockLight = facets*.31 + (stone.r-.5)*.66 + (strata.r-.5)*.53 - fissures*.23;
        float grainLight=(grains.r-.5)*.6+(grit.a-.5)*.34;
        c+=localWeight*(1.-.8*snow)*(tint*variation+c*(grainLight+sun+rock*rockLight));
      }
      gl_FragColor = vec4(atmosphere(c),1.);
    }`,
  })
}

export function river(clouds) {
  const water = new Mesh(
    new PlaneGeometry(65536, 65536),
    new ShaderMaterial({
      vertexShader,
      uniforms: {
        seconds: { value: 0 },
        clouds: { value: clouds },
        waves: { value: surfaceNoise(256, 2) },
      },
      fragmentShader:
        haze +
        `
    uniform float seconds;
    uniform sampler2D waves;
    uniform sampler2D clouds;

    // Follow the main bends of the baked channel (tools/bake.cpp). Only
    // ripple coordinates move; the terrain continues to define the banks.
    vec2 riverUV(vec2 xz){
      vec2 extent=vec2(${width}.,${length}.);
      vec2 start=vec2(${west}.,${south}.);
      vec2 p=start+extent-abs(mod(vec2(xz.x,-xz.y)-start,2.*extent)-extent);
      float center=570.*sin(p.y*.00132+2.4)+310.*sin(p.y*.00068-1.8)+120.*sin(p.y*.0027);
      return vec2(p.x-center,xz.y);
    }
    void main(){
      vec2 p=riverUV(world.xz);
      vec2 a=texture2D(waves,(p-vec2(.12,2.8)*seconds)/vec2(62.,28.)).gb-.5;
      vec2 b=texture2D(waves,(p-vec2(-.28,1.9)*seconds)/vec2(23.,11.)).gb-.5;
      vec4 swell=texture2D(waves,(p-vec2(.15,2.2)*seconds)/vec2(530.,215.));
      vec4 crossWave=texture2D(waves,(p-vec2(-.12,1.65)*seconds)/vec2(173.,92.));
      float phase=p.y*.65+p.x*.14-seconds*1.55;
      float crest=sin(phase+7.*swell.r+6.*crossWave.r)*(1.-smoothstep(.6,2.6,fwidth(phase)));
      float attenuation=1.-smoothstep(450.,3500.,distance(world,cameraPosition));
      vec2 slope=(a*.21+b*.12+vec2(.008,.012)*crest)*attenuation;
      slope+=(vec2(swell.r,crossWave.r)-.5)*vec2(.085,.12);
      slope+=(swell.gb+crossWave.gb-1.)*.042;
      vec3 normal=normalize(vec3(slope.x,1.,slope.y));
      vec3 view=normalize(cameraPosition-world);
      vec3 ray=reflect(-view,normal);
      float e=max(0.,ray.y)/max(.001,length(ray.xz));
      float angle=atan(ray.x,-ray.z);
      float u=angle/3.14159;
      for(int i=0;i<4;i++) u-=(u+2.14159265*u*u*u-angle)/(1.+6.424778*u*u);
      vec3 skyColor=textureLod(clouds,vec2(.5+.5*u,e/.56),3.5).rgb;
      skyColor=mix(skyColor,vec3(.15,.32,.58),smoothstep(.35,.56,e));
      float fresnel=pow(1.-clamp(dot(view,normal),0.,1.),4.);
      vec3 sun=normalize(vec3(-16.,12.,3.));
      float shimmer=pow(max(dot(ray,sun),0.),120.);
      float depth=.5+.5*sin(world.z*.004+sin(world.x*.016)*.7);
      vec3 water=mix(vec3(.065,.26,.265),vec3(.19,.39,.45),depth);
      water=mix(water,skyColor,.19+.42*fresnel);
      water+=vec3(1.,.91,.75)*shimmer*.75 + vec3(-slope.x*.32+slope.y*.48);
      gl_FragColor=vec4(atmosphere(water),1.);
    }`,
    }),
  )
  water.rotation.x = -Math.PI / 2
  return water
}

export function sky(map) {
  const dome = new Mesh(
    new SphereGeometry(36000, 48, 24),
    new ShaderMaterial({
      side: BackSide,
      depthWrite: false,
      vertexShader,
      uniforms: { clouds: { value: map } },
      fragmentShader: `
    varying vec3 world;
    uniform sampler2D clouds;
    void main(){
      vec3 ray=normalize(world-cameraPosition);
      float elevation=ray.y/max(.001,length(ray.xz));
      float angle=atan(ray.x,-ray.z);
      float s=angle/3.14159;
      for(int i=0;i<5;i++) s-=(s+2.14159265*s*s*s-angle)/(1.+6.424778*s*s);
      vec2 uv=vec2(.5+.5*s,elevation/.56);
      vec3 c=texture2D(clouds,uv).rgb;
      gl_FragColor=vec4(mix(c,vec3(.11,.28,.55),smoothstep(.41,.56,elevation)),1.);
    }`,
    }),
  )
  dome.renderOrder = 10
  return dome
}

export function pineMaterial(range) {
  return new ShaderMaterial({
    vertexShader: `
    attribute vec4 tree;
    attribute float tint;
    varying vec3 world;
    varying vec2 local;
    varying float tone;
    void main(){
      tone=tint;
      local=position.xy;
      vec3 toward=normalize(cameraPosition-tree.xyz);
      vec3 right=normalize(vec3(toward.z+.00001,0.,-toward.x));
      // Lean the canopy toward the screen plane in steep overhead views.
      vec3 trunk=mix(vec3(0.,1.,0.),cross(toward,right),smoothstep(.45,1.,toward.y)*.64);
      float fade=1.-smoothstep(${(range * 0.72).toFixed(2)},${range.toFixed(2)},distance(cameraPosition,tree.xyz));
      world=tree.xyz + tree.w*fade*(right*local.x*.24+trunk*(local.y-.12));
      gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
    }`,
    fragmentShader:
      haze +
      `
    varying vec2 local;
    varying float tone;
    void main(){
      float bark = grain(floor(local*vec2(13.,47.)));
      float tier=fract(local.y*8.+tone*.3+bark*.08);
      float width=(1.-local.y)*(.97-.4*tier+bark*.42);
      if(local.y<.19 && abs(local.x)<.047){
        gl_FragColor=vec4(atmosphere(vec3(.18,.12,.08)*tone),1.);
        return;
      }
      if(abs(local.x)>width || local.y<.17) discard;
      float light=(.48+.5*local.y-.34*local.x+.34*bark+.16*tier)*tone;
      gl_FragColor=vec4(atmosphere(vec3(.023,.049,.043)+light*vec3(.19,.245,.10)),1.);
    }`,
  })
}
