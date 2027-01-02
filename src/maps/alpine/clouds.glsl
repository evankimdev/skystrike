uniform highp sampler3D field;
uniform float range;
uniform float quality;
uniform vec2 clipPlanes;
varying vec3 surface;
flat varying vec3 center;
flat varying vec3 radii;

float density(vec3 local,vec3 uv,float lod){
  vec3 p=local;
  p.y*=p.y<0.?1.6:1.;
  float envelope=1.-dot(p,p);
  float base=textureLod(field,uv,lod).r;
  float detail=textureLod(field,uv*3.83+vec3(.12,.51,.84),lod).r;
  float weather=base+.47*(detail-.5);
  // Break up the boundary with small turbulent lobes near the aircraft.
  if(lod<.76){
    float fringe=textureLod(field,uv*10.2,lod+1.).r;
    weather+=.23*(fringe-.5)*(1.-smoothstep(.2,.76,lod));
  }
  return smoothstep(.44,.68,envelope+1.93*(weather-.536))*smoothstep(0.,.31,envelope);
}
void main(){
  vec3 ray=normalize(surface-cameraPosition);
  // Solve the ellipsoid interval in normalized space, including rays starting inside.
  vec3 o=(cameraPosition-center)/radii;
  vec3 d=ray/radii;
  float a=dot(d,d),b=dot(o,d);
  float det=b*b-a*(dot(o,o)-1.);
  if(det<=0.)discard;
  float enter=max(0.,(-b-sqrt(det))/a),exitDist=(-b+sqrt(det))/a;
  if(exitDist<=enter)discard;
  float distanceToBank=length(center-cameraPosition);
  float fade=1.-smoothstep(.71*range,range,distanceToBank);
  float lod=smoothstep(2800.,19000.,distanceToBank);
  float samples=mix(26.,9.,lod)*quality;
  float stride=(exitDist-enter)/samples;
  float jitter=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
  float t=enter+stride*(.23+.54*jitter);
  float transmittance=1.;
  float first=exitDist;
  vec3 color=vec3(0.);
  float rim=pow(max(dot(ray,sunDir),0.),7.);
  float scale=1./max(1700.,radii.x*1.22);
  vec3 stepSun=sunDir*min(245.,radii.y*.49);
  vec3 seed=fract(radii*.00431);
  for(int i=0;i<27;i++){
    if(t>=exitDist||transmittance<.025)break;
    vec3 p=o+d*t;
    vec3 uv=p*radii*scale+seed;
    float rho=density(p,uv,lod*1.15);
    if(rho>.001){
      first=min(first,t);
      float shadow=density(p+stepSun/radii,uv+stepSun*scale,lod*1.15);
      float light=clamp(.39+.65*(rho-shadow)+.58*p.y+.35*dot(p,sunDir),0.,1.);
      vec3 c=mix(vec3(.45,.542,.678),vec3(1.065,1.034,1.01),light);
      c+=vec3(.12,.1,.067)*rim*(1.-shadow);
      float alpha=1.-exp(-rho*stride*.0058);
      color+=transmittance*alpha*c;
      transmittance*=1.-alpha;
    }
    t+=stride;
  }
  float opacity=1.-transmittance;
  if(opacity<.002)discard;
  float haze=1.-exp(-first*.000036*exp(-cameraPosition.y*.000075));
  color=mix(color,horizon(ray)*opacity,haze);
  gl_FragColor=vec4(color,opacity)*fade;
  // Store representative depth for compositing against terrain and aircraft.
  float z=max(65.,first)*max(.1,-(mat3(viewMatrix)*ray).z);
  gl_FragDepth=clamp((1.-clipPlanes.x/z)/(1.-clipPlanes.x/clipPlanes.y),0.,1.);
}
