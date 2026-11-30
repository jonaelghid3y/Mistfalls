/**
 * The Tripo set pieces placed per the level plan: the clock tower on the cliff edge north of
 * the tower square, Lyktträdet by the forest path, the small churchyard where the path
 * meets the village, and the glowing mushrooms, crystals and shrine around the waterfall pond (with a
 * few crystals down by the jetty too).
 *
 * Everything shares the kit look (kit.ts: rough, no metal, warm lantern glow), and the magic
 * kit also glows faintly in its own colours.
 */
import { useMemo } from 'react'
import { Color, type MeshStandardMaterial } from 'three'
import { KitBatch, KitProp, type PropPlacement } from './KitProp'
import { KITS, useKit } from './kit'
import { LANDMARKS, TRAILS, inWater, rng, terrainHeight, walkDist } from './level'

const at = (x: number, z: number, sink = 0.05): [number, number, number] => [x, terrainHeight(x, z) - sink, z]

const G = 4.2 // graveyard kit: metres per unit (a headstone ~1.4 m)
const M = 4.6 // magic kit

/** A small churchyard at the village's edge, where the forest path comes in: the first
 * graves you pass, and the first dead you see climb out. Plus the tower square's statues. */
function churchyard(): PropPlacement[] {
  const r = rng(44)
  const out: PropPlacement[] = []
  const stones = ['tomb_tall', 'tomb_round', 'tomb_wide', 'cross_grave', 'cross_grave_b']
  const g = (name: string, x: number, z: number, rotY: number, s = 1, solid = 0.8): PropPlacement => ({
    kit: KITS.graveyard,
    name,
    pos: at(x, z, 0.08),
    rotY,
    scale: G * s,
    solid,
  })
  // two crooked rows of graves facing the path
  const rows: Array<[number, number]> = [
    [-9.6, 26.4], [-7.8, 25.9], [-5.9, 26.2],
    [-10, 29.2], [-8.1, 29.6], [-6.2, 29.1],
    [-9.2, 31.8],
  ]
  for (const [x, z] of rows) out.push(g(stones[(r() * stones.length) | 0]!, x, z, Math.PI / 2 + (r() - 0.5) * 0.5, 0.85 + r() * 0.3))
  // iron fence on the forest sides, the side to the path left open
  for (const [x, z, rot] of [
    [-11.6, 26.6, Math.PI / 2],
    [-11.7, 29.4, Math.PI / 2 + 0.05],
    [-10.2, 24.2, 0.05],
    [-7.2, 24.1, -0.04],
    [-10.1, 33.3, 0.1],
  ] as const)
    out.push(g(r() < 0.5 ? 'iron_fence' : 'iron_fence_b', x, z, rot, 1, 0.7))
  out.push(g('angel', -11, 31.6, Math.PI / 2 + 0.3, 1.05, 0.6))
  out.push(g('grave_lantern', -3.4, 27, r() * 6, 1, 0.6))
  // the tower square: angels flank the tower door, lanterns at the way in
  out.push(g('angel', -4.6, -55.4, 0.3, 1.15, 0.6))
  out.push(g('angel', 4.6, -55.4, -0.3, 1.15, 0.6))
  for (const [x, z] of [
    [2.8, -33.4],
    [-2.8, -33.4],
    [-11.4, -42.4],
  ] as const)
    out.push(g('grave_lantern', x, z, r() * 6, 1, 0.6))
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
    ...trailside(),
  ]
}

/** Glowing mushroom patches (and the odd crystal) at the edges of the forest trails, so the
 * woods feel enchanted rather than dead. Few and well placed: one every ~16 m, sides
 * alternating, never on the path itself or in the water. */
function trailside(): PropPlacement[] {
  const r = rng(57)
  const out: PropPlacement[] = []
  let side = 1
  for (const t of TRAILS) {
    const p = t.path!
    let next = 6
    for (let i = 1; i < p.length; i++) {
      const [ax, az] = p[i - 1]!
      const [bx, bz] = p[i]!
      const len = Math.hypot(bx - ax, bz - az)
      let d = next
      for (; d < len; d += 16) {
        const k = d / len
        const nx = -(bz - az) / len
        const nz = (bx - ax) / len
        const off = (t.width ?? 3) / 2 + 1.1 + r() * 0.8
        const x = ax + (bx - ax) * k + nx * off * side
        const z = az + (bz - az) * k + nz * off * side
        side = -side
        const wd = walkDist(x, z)
        if (wd < 0.3 || wd > 3 || inWater(x, z, 0.5)) continue
        const crystal = r() < 0.2
        out.push(
          crystal
            ? { kit: KITS.magic, name: r() < 0.5 ? 'crystal_a' : 'crystal_b', pos: at(x, z, 0.08), rotY: r() * Math.PI * 2, scale: M * 0.55, solid: 0 }
            : { kit: KITS.glowshroom, name: 'glowshroom', pos: at(x, z, 0.06), rotY: r() * Math.PI * 2, scale: 2.2 + r() * 0.9, solid: 0 },
        )
        if (out.length >= 18) return out
      }
      next = d - len
    }
  }
  return out
}

export function Landmarks() {
  const magicKit = useKit(KITS.magic)
  const shroomKit = useKit(KITS.glowshroom)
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
  // the toadstool caps glow softly violet (only the brighter, pinker texels)
  useMemo(() => {
    const mat = shroomKit.values().next().value?.material as MeshStandardMaterial | undefined
    if (!mat || mat.userData.glow) return
    mat.userData.glow = true
    mat.onBeforeCompile = (sh) => {
      sh.fragmentShader = sh.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        { vec3 c = diffuseColor.rgb; float pink = smoothstep(0.05, 0.2, c.r - c.g) * smoothstep(0.25, 0.55, c.b);
          totalEmissiveRadiance += c * pink * 1.6 + vec3(0.6, 0.3, 1.0) * pink * 0.15; }`,
      )
    }
    mat.customProgramCacheKey = () => 'glowshroom'
    mat.needsUpdate = true
  }, [shroomKit])
  const [tx, tz] = LANDMARKS.tower
  const [lx, lz] = LANDMARKS.lanternTree
  return (
    <>
      <KitProp kit={KITS.tower} name="clock_tower" pos={at(tx, tz - 1, 0.3)} rotY={0} scale={18} solid={0.55} solidH={0.9} />
      <KitProp kit={KITS.lanternTree} name="lantern_tree" pos={at(lx, lz, 0.2)} rotY={-0.6} scale={8.5} solid={0.18} solidH={0.5} />
      <KitBatch kit={KITS.graveyard} items={items.graves} />
      <KitBatch kit={KITS.magic} items={items.magic.filter((p) => p.kit === KITS.magic)} />
      <KitBatch kit={KITS.glowshroom} items={items.magic.filter((p) => p.kit === KITS.glowshroom)} />
    </>
  )
}
