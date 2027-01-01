import { canopy } from './canopy.js'
import {
  Scene,
  DirectionalLight,
  HemisphereLight,
  Vector3,
  Quaternion,
} from 'three'
import { avionics } from './avionics.js'

// Share the GLB buffers and textures. Only one aircraft is drawn per frame.
// The near pass stays in aircraft coordinates for precision far from spawn.
export function cockpitScene(jet, sky) {
  const model = jet.clone()
  model.position.set(0, 0, 0)
  model.quaternion.identity()
  const scene = new Scene()
  const anchor = model.getObjectByName('Pilot_Eye')
  const sun = new DirectionalLight(0xffefd6, 3.15)
  sun.castShadow = jet.getObjectByName('Airframe').castShadow
  Object.assign(sun.shadow.camera, {
    left: -1.6,
    right: 1.6,
    top: 1.6,
    bottom: -1.6,
    near: 0.1,
    far: 8,
  })
  sun.shadow.normalBias = 0.002
  sun.shadow.bias = -0.0002
  sun.target.position.copy(anchor.position)
  model.getObjectByName('Tinted_canopy').visible = false
  model.traverse((part) => {
    if (part.material?.transparent) part.castShadow = false
  })
  model.getObjectByName('Canopy_Inside').renderOrder = 1
  scene.add(
    model,
    sun,
    sun.target,
    new HemisphereLight(0xdbeaff, 0x988e83, 1.65),
  )
  // Retain only the silhouette and seat behind the exterior canopy.
  const cabin = jet.getObjectByName('Cockpit_Interior')
  for (const child of cabin.children) {
    child.visible = [
      'Cockpit_Structure',
      'Instrument_Panel',
      'Ejection_Seat',
    ].includes(child.name)
    child.castShadow = false
  }
  jet.getObjectByName('Tinted_canopy').castShadow = false
  const reflect = canopy(model.getObjectByName('Canopy_Inside'), sky)
  const instruments = avionics(model)
  return {
    scene,
    anchor,
    sun,
    update(jet, flight, dt) {
      reflect(jet.quaternion)
      instruments(jet, flight, dt)
    },
    inverse: new Quaternion(),
    lightDirection: new Vector3(-16, 12, 3).setLength(3),
  }
}
