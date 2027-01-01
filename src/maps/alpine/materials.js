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

export function terrainMaterial(map) {
  return new ShaderMaterial({
    uniforms: { atlas: { value: map }, detail: { value: surfaceNoise() } },
    vertexShader,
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
      // Two rotated scales of mipmapped, world-anchored microrelief.
      // Include elevation in the projection to break up steep rock faces.
      vec2 p = coords + vec2(.23,.68)*world.y;
      float coarse = texture2D(detail,p/121.).r-.5;
      float fine = texture2D(detail,mat2(.8,.6,-.6,.8)*p/27.).r-.5;
      float nearWeight = 1.-smoothstep(300.,4900.,distance(world,cameraPosition));
      c *= 1. + (coarse*.83+fine*.52)*nearWeight + grain(floor(coords*.53))*.09;
      gl_FragColor = vec4(atmosphere(c),1.);
    }`,
  })
}

export function river() {
  const water = new Mesh(
    new PlaneGeometry(65536, 65536),
    new ShaderMaterial({
      vertexShader,
      fragmentShader:
        haze +
        `
    void main(){
      float ripple = grain(floor(world.xz * vec2(.2,1.)));
      float glint = .5+.5*sin(world.z*.004+sin(world.x*.016)*.7);
      vec3 water = mix(vec3(.12,.34,.36),vec3(.35,.56,.67),glint*.74+ripple*.24);
      gl_FragColor = vec4(atmosphere(water),1.);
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

export function pineMaterial() {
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
      vec3 right=normalize(vec3(viewMatrix[0][0],0.,viewMatrix[2][0]));
      world=tree.xyz + tree.w*(right*local.x*.24+vec3(0.,local.y-.22,0.));
      gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
    }`,
    fragmentShader:
      haze +
      `
    varying vec2 local;
    varying float tone;
    void main(){
      float bark = grain(floor(local*vec2(13.,47.)));
      float width = (1.-local.y)*(.86+.16*sin(local.y*42.+tone*11.)+bark*.38);
      if(abs(local.x)>width || local.y<.06) discard;
      float light=(.48+.5*local.y-.34*local.x+.24*bark)*tone;
      gl_FragColor=vec4(atmosphere(vec3(.023,.049,.043)+light*vec3(.19,.245,.10)),1.);
    }`,
  })
}
