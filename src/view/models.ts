import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import type { Power } from '../game/flight'
import { plate } from './effects'

export interface Models {
  ship: THREE.Group
  /** Where the flames start, in the ship's own space. */
  engines: THREE.Vector3[]
  pod: THREE.Group
  podEngine: THREE.Vector3
  saucer: THREE.Group
  rocks: THREE.BufferGeometry[]
  rockColors: THREE.Color[]
  powers: Record<Power, THREE.Object3D>
  crystal: THREE.Object3D
  cockpit: THREE.Object3D
}

const LENGTH = 2.75

/**
 * Centres a model and makes it a fixed length, so a ship exported from Blender fits the game even
 * when its size or position is a little off.
 */
export function fit(model: THREE.Object3D, length: number): THREE.Group {
  const box = new THREE.Box3().setFromObject(model)
  const size = box.getSize(new THREE.Vector3())
  const middle = box.getCenter(new THREE.Vector3())
  const inner = new THREE.Group()
  inner.add(model)
  model.position.sub(middle)
  inner.scale.setScalar(size.z > 0 ? length / size.z : 1)
  const outer = new THREE.Group()
  outer.add(inner)
  outer.updateMatrixWorld(true)
  return outer
}

function find(root: THREE.Object3D, name: string): THREE.Vector3 | null {
  const o = root.getObjectByName(name)
  return o ? root.worldToLocal(o.getWorldPosition(new THREE.Vector3())) : null
}

export async function loadModels(): Promise<Models> {
  const loader = new GLTFLoader()
  const load = async (name: string) => (await loader.loadAsync(`${import.meta.env.BASE_URL}models/${name}.glb`)).scene
  const [shipFile, podFile, saucerFile, powerFile, crystal, cockpit, ...rockFiles] = await Promise.all(
    ['ship', 'pod', 'saucer', 'powers', 'crystal', 'cockpit', 'asteroid_0', 'asteroid_1', 'asteroid_2', 'asteroid_3'].map(load))
  for (const f of [shipFile, podFile, saucerFile]) f.traverse(o => {
    if (!(o instanceof THREE.Mesh)) return
    o.castShadow = o.receiveShadow = true
    const m = o.material as THREE.MeshStandardMaterial
    if (['hull', 'shell', 'metal'].includes(m.name)) plate(m)
  })
  const ship = fit(shipFile, LENGTH)
  const tail = LENGTH / 2
  const marked = [find(ship, 'engine_left'), find(ship, 'engine_right')].filter(v => v !== null)
  const pod = fit(podFile, 1.3)
  const rocks: THREE.BufferGeometry[] = []
  const rockColors: THREE.Color[] = []
  for (const f of rockFiles) f.traverse(o => {
    if (!(o instanceof THREE.Mesh)) return
    rocks.push(o.geometry)
    rockColors.push((o.material as THREE.MeshStandardMaterial).color.clone())
  })
  const power = (p: Power) => powerFile.getObjectByName(`power_${p}`)!
  return {
    ship, engines: marked.length ? marked : [new THREE.Vector3(0, 0, tail)],
    pod, podEngine: find(pod, 'engine') ?? new THREE.Vector3(0, 0, 0.65),
    saucer: saucerFile, rocks, rockColors, crystal, cockpit,
    powers: { shield: power('shield'), triple: power('triple'), rapid: power('rapid'), nova: power('nova') },
  }
}
