import { Matrix3, Matrix4, ShaderMaterial } from 'three'

// Reflect the same sky as the river. The cabin is rendered in local space,
// so rotate the reflected ray back into world space before sampling the sky.
export function canopy(mesh, sky) {
  const rotation = new Matrix3(),
    matrix = new Matrix4()
  mesh.material = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      rotation: { value: rotation },
      clouds: { value: sky.clouds },
      zenith: { value: sky.zenith },
    },
    vertexShader: `
 varying vec3 surface;
 varying vec3 inward;
 void main(){
 surface=(modelMatrix*vec4(position,1.)).xyz;
 inward=mat3(modelMatrix)*normal;
 gl_Position=projectionMatrix*viewMatrix*vec4(surface,1.);
 }`,
    fragmentShader:
      sky.daylight +
      `
 varying vec3 surface;
 varying vec3 inward;
 uniform mat3 rotation;
 void main(){
 vec3 ray=normalize(surface-cameraPosition);
 vec3 n=normalize(inward);
 float edge=pow(1.-clamp(abs(dot(ray,n)),0.,1.),2.);
 vec3 cabinRay=reflect(ray,n);
 vec3 reflected=rotation*cabinRay;
 vec3 light=daylight(reflected,3.);
 float glint=pow(max(0.,dot(reflected,sunDir)),90.);
 vec3 tint=vec3(.075,.12,.155);
 vec3 c=mix(tint,light,(.32+.43*edge)*smoothstep(-.23,.25,reflected.y));
 c+=vec3(.42,.50,.56)*edge+vec3(.38,.31,.22)*glint;
 // A narrow rim near the canopy seal and grazing highlights on the bubble.
 float rim=1.-smoothstep(.0,.055,surface.y-.405-.08*(surface.z+4.));
 c+=vec3(.29,.34,.37)*rim;
 gl_FragColor=vec4(c,.135+.16*edge+.045*glint);
 }`,
  })
  return (q) => rotation.setFromMatrix4(matrix.makeRotationFromQuaternion(q))
}
