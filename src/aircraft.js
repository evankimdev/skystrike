import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import aircraftUrl from '../F16C_Block50_Interior.glb?url'

export async function loadAircraft() {
  // The source uses +Y up and -Z forward, matching the camera convention.
  const gltf = await new GLTFLoader().loadAsync(aircraftUrl)
  return gltf.scene
}

import missileUrl from '../Missile_AAM_01.glb?url'
export async function loadMissile() {
  return (await new GLTFLoader().loadAsync(missileUrl)).scene.getObjectByName(
    'Missile_AAM_01',
  )
}
