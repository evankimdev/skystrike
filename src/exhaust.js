import {
  AdditiveBlending,
  InstancedBufferGeometry,
  Mesh,
  PlaneGeometry,
  ShaderMaterial,
} from 'three'

// Integrate emission across slices perpendicular to the engine axis. The
// perspective projection of each slice supplies the correct plume foreshortening.
export function attachExhaust(aircraft) {
  const uniforms = { time: { value: 0 }, power: { value: 0 } }
  const material = new ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    vertexShader: `
      varying vec2 radial;
      varying float axial;
      uniform float power;
      void main(){
        axial = float(gl_InstanceID) / 23.;
        radial = position.xy;
        vec3 p = vec3(radial, axial * (0.92 + 5.4 * power));
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.);
      }`,
    fragmentShader: `
      varying vec2 radial;
      varying float axial;
      uniform float power;
      uniform float time;
      void main(){
        float z = axial;
        float phase = time * 31. - z * 39.;
        vec2 p = radial + z * .038 * vec2(sin(phase),cos(phase*1.4));
        float cell = .5+.5*cos(28.*z-1.2*sin(z*4.)+.2*sin(time*19.));
        float radius = .445 * (1.-.55*z+.12*sin(phase)*z-.11*cell*z);
        float r = length(p)/radius;
        float core = exp(-2.1*r*r);
        float sheath = exp(-.87*r*r);
        float glow = exp(-.25*r*r);
        float fade = pow(1.-z,1.45) * (.97+.03*sin(phase));
        vec3 dry = vec3(.054,.013,.003) * sheath * (1.-z);
        vec3 wet = vec3(.29,.085,.022)*sheath + vec3(.18,.19,.22)*core*(.5+cell)
                 + vec3(.038,.011,.004)*glow;
        gl_FragColor = vec4(mix(dry,wet,power)*fade,1.);
      }`,
  })
  const geometry = new InstancedBufferGeometry().copy(new PlaneGeometry(3, 3))
  geometry.instanceCount = 24
  const plume = new Mesh(geometry, material)
  plume.position.set(0, -0.175, 6.22)
  plume.frustumCulled = false
  aircraft.add(plume)
  return (dt, boosting) => {
    uniforms.time.value += dt
    const power = uniforms.power
    power.value +=
      (Number(boosting) - power.value) *
      (1 - Math.exp(-dt * (boosting ? 9 : 6)))
  }
}
