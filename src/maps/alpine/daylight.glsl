// Continuous in viewing direction, including the zenith and both poles.
const vec3 sunDir=vec3(-.79115,.59336,.14834);
#ifdef CABIN
uniform float eyeAltitude;
#else
#define eyeAltitude cameraPosition.y
#endif

vec3 horizon(vec3 ray){
  float height=smoothstep(0.,11000.,eyeAltitude);
  float glow=pow(max(0.,dot(ray,sunDir)),5.);
  return mix(vec3(.79,.875,.964),vec3(.59,.755,.92),height)
    +vec3(.21,.12,.038)*glow;
}
vec3 daylight(vec3 ray,float blur){
  float height=smoothstep(0.,11000.,eyeAltitude);
  float mu=clamp(dot(ray,sunDir),0.,1.);
  float y=max(ray.y,0.);
  float depth=exp(-eyeAltitude*.000082);
  float optical=1.-exp(-.155*depth/(.065+y));
  vec3 zenith=mix(vec3(.062,.235,.502),vec3(.018,.088,.243),height);
  vec3 blue=mix(zenith,vec3(.38,.675,.972),sqrt(optical));
  // Longer paths through the lower air scatter toward the horizon colour.
  vec3 c=mix(horizon(ray),blue,1.-exp(-y*(7.2+height*5.)));
  c+=vec3(1.,.87,.65)*(.105*pow(mu,5.)+.19*pow(mu,55.)+.29*pow(mu,600.));
  c+=vec3(1.,.95,.83)*smoothstep(.99991-.00012*blur,.999981,mu);
  return c;
}
