/**
 * Placeholder katana built in code (until the final sword comes from Tripo): a straight,
 * slim blade, round tsuba, wrapped handle and a matching black lacquer scabbard, so the
 * sword slides fully into its scabbard on the back (no hidden-blade trick needed).
 *
 * Laid out like the glb it replaces: blade along -Y from the guard, all in model units of
 * about 0.9 for the whole sword. Nodes: 'sword' (the drawn weapon) and 'sheath_wrap' (the
 * scabbard), so CharacterModel can treat both the same way.
 */
import {
  BoxGeometry,
  BufferGeometry,
  CylinderGeometry,
  Float32BufferAttribute,
  Group,
  Mesh,
  MeshStandardMaterial,
  type Material,
} from 'three'

/** Key points of the layout, shared with the WeaponDef (model units). */
export const PROC_KATANA = {
  grip: [0, 0.74, 0] as [number, number, number],
  base: [0, 0.6, 0] as [number, number, number],
  tip: [0, 0.02, 0] as [number, number, number],
  /** Scabbard mouth: the guard rests here when sheathed. */
  mouth: [0, 0.6, 0] as [number, number, number],
}

const steel = () => new MeshStandardMaterial({ color: '#b9c0cc', metalness: 0.45, roughness: 0.5 })
const edge = () => new MeshStandardMaterial({ color: '#e3e7ef', metalness: 0.3, roughness: 0.45 })
const gold = () => new MeshStandardMaterial({ color: '#b8893a', metalness: 0.85, roughness: 0.35 })
const wrap = () => new MeshStandardMaterial({ color: '#2a1a24', roughness: 0.85 })
const lacquer = () => new MeshStandardMaterial({ color: '#141018', metalness: 0.2, roughness: 0.3 })

const mesh = (g: BufferGeometry, m: Material, x = 0, y = 0, z = 0) => {
  const o = new Mesh(g, m)
  o.position.set(x, y, z)
  o.castShadow = true
  return o
}

/** A flat blade: wedge cross-section (thick spine, sharp edge) with a slanted kissaki tip. */
function bladeGeometry(len: number, width: number, thick: number, tipLen: number): BufferGeometry {
  // cross-section points (x across the blade, z thickness), spine at -x, edge at +x
  const top = 0
  const bot = -len
  const tipY = bot + tipLen
  const hw = width / 2
  const ht = thick / 2
  // vertices: guard end ring, shoulder ring (where the tip starts), point
  const v = [
    // 0..3 guard end: spine-front, spine-back, edge-front, edge-back
    -hw, top, ht, -hw, top, -ht, hw, top, 0.0005, hw, top, -0.0005,
    // 4..7 shoulder
    -hw, tipY, ht, -hw, tipY, -ht, hw, tipY, 0.0005, hw, tipY, -0.0005,
    // 8 point (on the spine side, angled tip)
    -hw * 0.6, bot, 0,
  ]
  const idx = [
    // front face
    0, 4, 6, 0, 6, 2,
    // back face
    1, 3, 7, 1, 7, 5,
    // spine
    0, 1, 5, 0, 5, 4,
    // edge
    2, 6, 7, 2, 7, 3,
    // tip
    4, 8, 6, 5, 7, 8, 4, 5, 8, 6, 8, 7,
    // guard cap
    0, 2, 3, 0, 3, 1,
  ]
  const g = new BufferGeometry()
  g.setAttribute('position', new Float32BufferAttribute(v, 3))
  g.setIndex(idx)
  const ng = g.toNonIndexed()
  ng.computeVertexNormals()
  return ng
}

export function buildProceduralKatana(): Group {
  const scene = new Group()

  // ---- the sword ----
  const sword = new Group()
  sword.name = 'sword'
  const bladeLen = 0.58
  const blade = mesh(bladeGeometry(bladeLen, 0.034, 0.009, 0.07), steel(), 0, PROC_KATANA.base[1] - 0.005)
  // a bright line along the edge reads as a honed (slightly magic) edge
  const edgeLine = mesh(new BoxGeometry(0.004, bladeLen - 0.08, 0.002), edge(), 0.0155, PROC_KATANA.base[1] - 0.005 - (bladeLen - 0.08) / 2)
  const habaki = mesh(new BoxGeometry(0.04, 0.02, 0.014), gold(), 0, PROC_KATANA.base[1] - 0.004)
  const tsuba = mesh(new CylinderGeometry(0.042, 0.042, 0.01, 20), gold(), 0, PROC_KATANA.base[1] + 0.01)
  tsuba.scale.set(1, 1, 0.8)
  const handle = mesh(new CylinderGeometry(0.016, 0.018, 0.22, 10), wrap(), 0, PROC_KATANA.base[1] + 0.125)
  handle.scale.set(1.15, 1, 0.8)
  // diamond wrap bumps
  for (let i = 0; i < 6; i++) {
    const d = mesh(new BoxGeometry(0.014, 0.014, 0.004), gold(), 0, PROC_KATANA.base[1] + 0.04 + i * 0.034, 0.0145)
    d.rotation.z = Math.PI / 4
    sword.add(d)
    const d2 = d.clone()
    d2.position.z = -0.0145
    sword.add(d2)
  }
  const pommel = mesh(new CylinderGeometry(0.019, 0.017, 0.016, 12), gold(), 0, PROC_KATANA.base[1] + 0.243)
  pommel.scale.set(1.15, 1, 0.8)
  sword.add(blade, edgeLine, habaki, tsuba, handle, pommel)

  // ---- the scabbard: black lacquer, gold throat, chape and a cord band ----
  const sheath = new Group()
  sheath.name = 'sheath_wrap'
  const sLen = bladeLen + 0.02
  const my = PROC_KATANA.mouth[1]
  const body = mesh(new CylinderGeometry(0.021, 0.018, sLen, 12), lacquer(), 0, my - sLen / 2)
  body.scale.set(1.25, 1, 0.75)
  const koiguchi = mesh(new CylinderGeometry(0.024, 0.024, 0.02, 12), gold(), 0, my - 0.01)
  koiguchi.scale.set(1.25, 1, 0.75)
  const kurikata = mesh(new BoxGeometry(0.012, 0.026, 0.022), gold(), -0.026, my - 0.09)
  const band = mesh(new CylinderGeometry(0.0225, 0.0225, 0.016, 12), wrap(), 0, my - 0.12)
  band.scale.set(1.25, 1, 0.75)
  const kojiri = mesh(new CylinderGeometry(0.019, 0.016, 0.025, 12), gold(), 0, my - sLen + 0.012)
  kojiri.scale.set(1.25, 1, 0.75)
  sheath.add(body, koiguchi, kurikata, band, kojiri)

  scene.add(sword, sheath)
  scene.updateMatrixWorld(true)
  return scene
}
