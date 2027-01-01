attribute vec2 origin;
uniform highp isampler2D heights;
uniform vec4 ends;
uniform float altitude;
varying vec3 world;

// Mirror the source lattice exactly like the CPU collision sampler.
float readHeight(vec2 cell) {
  ivec2 extent=ivec2(1536,2048);
  ivec2 p=ivec2(cell)+ivec2(768,256);
  p=extent-abs(ivec2(mod(vec2(p),vec2(extent*2)))-extent);
  return float(texelFetch(heights,p,0).r)*.5;
}
float elevation(vec2 p) {
  vec2 cell=floor(p/16.);
  vec2 f=fract(p/16.);
  float h=readHeight(cell);
  if(f.x+f.y==0.) return h;
  // Subdivide the original heightfield locally, preserving the banks.
  h=mix(mix(h,readHeight(cell+vec2(1,0)),f.x),
    mix(readHeight(cell+vec2(0,1)),readHeight(cell+1.),f.x),f.y);
  float relief=fract(sin(dot(mod(p,8192.),vec2(.0271,.0613)))*151.73)-.5;
  return h+relief*smoothstep(8.,60.,h)*mix(.45,2.4,smoothstep(500.,1600.,h));
}
void main(){
  vec2 p=origin+position.xy;
  float h=elevation(p);
  float spacing=16.;
  // Shared world-space morph: odd vertices converge on their parent grid
  // before switching index buffers. Adjacent batches agree along every edge.
  for(int i=0;i<4;i++){
    float dist=length(vec3(p-vec2(cameraPosition.x,-cameraPosition.z),altitude));
    float a=ends[i]==0. ? 1. : smoothstep(ends[i]*.74,ends[i],dist);
    if(a==0.) break;
    vec2 parent=floor(p/spacing)*spacing;
    if(any(notEqual(p,parent))){
      h=mix(h,elevation(parent),a);
      p=mix(p,parent,a);
    }
    if(a<1.) break;
    spacing*=2.;
  }
  world=vec3(p.x,h,-p.y);
  gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
}
