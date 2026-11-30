/**
 * The Tripo set pieces placed per the level plan: the clock tower on the cliff edge north of
 * the churchyard, Lyktträdet by the forest path, the churchyard's graves, statues and iron
 * fences, and the glowing mushrooms, crystals and shrine around the waterfall pond (with a
 * few crystals down by the jetty too).
 *
 * Everything shares the kit look (kit.ts: rough, no metal, warm lantern glow), and the magic
 * kit also glows faintly in its own colours.
 */
import { useMemo } from 'react'
import { Color, type MeshStandardMaterial } from 'three'
import { KitBatch, KitProp, type PropPlacement } from './KitProp'
import { KITS, useKit } from './kit'
import { LANDMARKS, rng, terrainHeight } from './level'

const at = (x: number, z: number, sink = 0.05): [number, number, number] => [x, terrainHeight(x, z) - sink, z]

const G = 4.2 // graveyard kit: metres per unit (a headstone ~1.4 m)
const M = 4.6 // magic kit

/** Headstones, crosses and statues ringed around the churchyard, iron fence at the rim. */
function churchyard(): PropPlacement[] {
  const [cx, cz] = [0, -44]
  const r = rng(44)
  const out: PropPlacement[] = []
  const stones = ['tomb_tall', 'tomb_round', 'tomb_wide', 'cross_grave', 'cross_grave_b']
  // two loose rings of graves, leaving the middle open for the fight and gaps at the paths
  for (const [rad, n] of [
    [8.2, 16],
    [10.6, 20],
  ] as const) {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + r() * 0.12
      const sx = Math.sin(a)
      const sz = Math.cos(a)
      // keep the south (village), west (Kråkstigen) and north (tower) ways open
      if (sz > 0.93 || sx < -0.93 || sz < -0.93) continue
      if (r() < 0.18) continue
      const x = cx + sx * (rad + (r() - 0.5) * 0.8)
      const z = cz + sz * (rad + (r() - 0.5) * 0.8)
      out.push({
        kit: KITS.graveyard,
        name: stones[(r() * stones.length) | 0]!,
        pos: at(x, z, 0.08),
        rotY: Math.atan2(cx - x, cz - z) + (r() - 0.5) * 0.5 + (r() < 0.3 ? 0.3 : 0),
        scale: G * (0.85 + r() * 0.3),
        solid: 0.8,
      })
    }
  }
  // iron fence around the rim
  for (let i = 0; i < 26; i++) {
    const a = (i / 26) * Math.PI * 2
    const sx = Math.sin(a)
    const sz = Math.cos(a)
    if (sz > 0.9 || sx < -0.9 || sz < -0.9) continue
    if (r() < 0.15) continue // fallen sections
    const x = cx + sx * 12.6
    const z = cz + sz * 12.6
    out.push({
      kit: KITS.graveyard,
      name: r() < 0.5 ? 'iron_fence' : 'iron_fence_b',
      pos: at(x, z, 0.1),
      rotY: a + Math.PI / 2 + (r() - 0.5) * 0.1,
      scale: G,
      solid: 0.7,
    })
  }
  // angels watching the gates, lanterns by the paths
  out.push({ kit: KITS.graveyard, name: 'angel', pos: at(-3.4, -32.8), rotY: Math.PI + 0.2, scale: G * 1.1, solid: 0.6 })
  out.push({ kit: KITS.graveyard, name: 'angel', pos: at(3.6, -55.2), rotY: -0.25, scale: G * 1.1, solid: 0.6 })
  for (const [x, z] of [
    [2.4, -32.6],
    [-11.8, -40.6],
    [-11.6, -47.2],
    [-2.6, -55.8],
  ] as const)
    out.push({ kit: KITS.graveyard, name: 'grave_lantern', pos: at(x, z), rotY: r() * 6, scale: G, solid: 0.6 })
  return out
}

function magic(): PropPlacement[] {
  const [px, pz] = LANDMARKS.pond
  const m = (name: string, x: number, z: number, rot: number, s = 1, solid = 0.6): PropPlacement => ({
    kit: KITS.magic,
    name,
    pos: at(x, z, 0.08),
    rotY: rot,
    scale: M * s,
    solid,
  })
  return [
    // the shrine where the key lies, at the pond's southern shore
    m('shrine', px + 1.5, pz + 7.6, Math.PI, 1, 0.5),
    m('mushrooms', px - 6.5, pz + 11, 0.8, 1.1, 0.4),
    m('mushrooms', px + 7.8, pz + 4.5, 2.6, 0.9, 0.4),
    m('crystal_a', px + 5.6, pz + 1.2, 0.3),
    m('crystal_c', px - 6.2, pz + 2.6, 1.9, 1.2),
    m('crystal_b', px - 1.5, pz + 13.5, 4.1),
    // and a few glinting at Bryggan, so the very first view has a little magic
    m('crystal_b', -7.6, 45.6, 0.7, 0.9),
    m('crystal_a', -17.4, 46.6, 2.2, 0.8),
  ]
}

export function Landmarks() {
  const magicKit = useKit(KITS.magic)
  const items = useMemo(() => ({ graves: churchyard(), magic: magic() }), [])
  // the magic kit glows a little in its own colours (mushroom caps, crystals)
  useMemo(() => {
    const mat = magicKit.values().next().value?.material as MeshStandardMaterial | undefined
    if (!mat || mat.emissiveMap) return
    mat.emissiveMap = mat.map
    mat.emissive = new Color('#8a7dff')
    mat.emissiveIntensity = 0.55
    mat.needsUpdate = true
  }, [magicKit])
  const [tx, tz] = LANDMARKS.tower
  const [lx, lz] = LANDMARKS.lanternTree
  return (
    <>
      <KitProp kit={KITS.tower} name="clock_tower" pos={at(tx, tz - 1, 0.3)} rotY={0} scale={18} solid={0.55} solidH={0.9} />
      <KitProp kit={KITS.lanternTree} name="lantern_tree" pos={at(lx, lz, 0.2)} rotY={-0.6} scale={8.5} solid={0.18} solidH={0.5} />
      <KitBatch kit={KITS.graveyard} items={items.graves} />
      <KitBatch kit={KITS.magic} items={items.magic} />
    </>
  )
}
