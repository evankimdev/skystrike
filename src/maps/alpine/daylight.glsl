// Display-space transport approximation shared by sky, haze and water.
uniform sampler2D clouds;
uniform sampler2D zenith;
const vec3 sunDir=vec3(-.79115,.59336,.14834);
vec3 horizon(vec3 ray){
  float forwardLight=pow(max(0.,dot(ray,sunDir)),5.);
  return vec3(.774,.872,.968)+vec3(.18,.105,.035)*forwardLight;
}
vec3 daylight(vec3 ray,float blur){
  float slope=ray.y/max(.001,length(ray.xz));
  // Invert the nonuniform azimuth spacing of tools/bake.cpp.
  float az=atan(ray.x,-ray.z);
  float s=az/3.14159265;
  for(int i=0;i<5;i++)s-=(s+2.14159265*s*s*s-az)/(1.+6.424778*s*s);
  vec2 uv=vec2(.5+.5*s,slope/.56);
  // Correct the derivative across +pi/-pi before mip selection. Otherwise
  // adjacent pixels sample the coarsest mip along a single meridian.
  vec2 dx=dFdx(uv),dy=dFdy(uv);
  dx.x-=round(dx.x);
  dy.x-=round(dy.x);
  vec3 low=blur>0.?textureLod(clouds,uv,blur).rgb:textureGrad(clouds,uv,dx,dy).rgb;
  vec2 cap=.5+vec2(ray.x,-ray.z)/(4.8*max(.4,ray.y));
  vec3 high=blur>0.?textureLod(zenith,cap,blur).rgb:texture2D(zenith,cap).rgb;
  vec3 c=mix(low,high,smoothstep(.43,.55,slope));
  float cloud=smoothstep(.12,.85,c.r);
  float mu=clamp(dot(ray,sunDir),0.,1.);
  float altitude=smoothstep(900.,9600.,cameraPosition.y);
  float optical=1.-exp(-.12/max(.04,ray.y+.045));
  vec3 blue=mix(vec3(.077,.227,.485),vec3(.39,.66,.95),optical);
  blue*=1.-.24*altitude;
  c=mix(c,blue,.57*(1.-cloud)*smoothstep(.055,.4,ray.y));
  c+=cloud*(1.-cloud)*vec3(.045,.032,.012);
  c+=vec3(1.,.85,.64)*(.12*pow(mu,6.)+.25*pow(mu,96.)+.8*smoothstep(.99993,.99998,mu))*(1.-.87*cloud);
  return mix(horizon(ray),c,smoothstep(.0,.07,ray.y));
}
