/**
 * Act 1 slice: a small abandoned village at dusk. Jonael's Tripo kit pieces placed along a
 * cobbled main street that opens onto a plaza with a well, mist everywhere.
 *
 * Coordinates are metres. The player spawns at the south end (+Z) looking north (-Z).
 */
import { Suspense } from 'react'
import { CuboidCollider, RigidBody } from '@react-three/rapier'
import { Ground, type StreetShape } from './Ground'
import { KitBatch, KitProp, type PropPlacement } from './KitProp'
import { Breakable } from './Breakable'
import { TrainingDummy } from './TrainingDummy'
import { Zombies } from '../enemies/Zombies'
import { Lamp } from './Lamp'
import { Atmosphere } from './Atmosphere'
import { FogWatchers } from './FogWatchers'

const H = 20 // houses: metres per kit unit (cottage ≈ 6 m wide, 11 m to the chimney, chibi scale)
const P = 13 // props

const STREETS: StreetShape[] = [
  { path: [[0, 26], [0, 8], [0.5, -2], [0, -12], [0.5, -26]], width: 4.2 },
  { path: [[2, -5], [10, -6.5], [22, -8]], width: 3.2 },
  { circle: [0, -4, 6.5] },
]

const R = Math.PI / 2
const STATIC: PropPlacement[] = [
  // west side of the main street (fronts face +X toward the street)
  { name: 'house_cottage', pos: [-6.4, 0, 15.5], rotY: R, scale: H, solid: 0.8, solidH: 0.6, splittable: true },
  { name: 'house_shop', pos: [-6.6, 0, 8.8], rotY: R + 0.05, scale: H, solid: 0.8, solidH: 0.6, splittable: true },
  { name: 'house_cottage', pos: [-7.4, 0, 2.2], rotY: R + 0.2, scale: H, solid: 0.8, solidH: 0.6, splittable: true },
  // east side (fronts face -X)
  { name: 'house_shop', pos: [6.4, 0, 16.5], rotY: -R, scale: H, solid: 0.8, solidH: 0.6, splittable: true },
  { name: 'house_cottage', pos: [6.6, 0, 9.8], rotY: -R - 0.06, scale: H, solid: 0.8, solidH: 0.6, splittable: true },
  { name: 'house_shop', pos: [7.6, 0, 2.8], rotY: -R - 0.25, scale: H, solid: 0.8, solidH: 0.6, splittable: true },
  // around the plaza and the north end
  { name: 'house_cottage', pos: [-8.2, 0, -11], rotY: R * 0.55, scale: H, solid: 0.8, solidH: 0.6, splittable: true },
  { name: 'house_shop', pos: [8.6, 0, -13.5], rotY: -R * 0.5, scale: H, solid: 0.8, solidH: 0.6, splittable: true },
  { name: 'house_cottage', pos: [-3.6, 0, -20.5], rotY: 0.12, scale: H, solid: 0.8, solidH: 0.6, splittable: true },
  { name: 'house_shop', pos: [4.2, 0, -21.5], rotY: -0.2, scale: H, solid: 0.8, solidH: 0.6, splittable: true },
  { name: 'windmill', pos: [-16, 0, -4], rotY: 0.6, scale: 24, solid: 0.55, solidH: 0.8 },
  // plaza
  { name: 'well', pos: [0, 0, -4], scale: P, solid: 0.85 },
  { name: 'market_stall', pos: [5.2, 0, -1.2], rotY: -R * 1.2, scale: 14, solid: 0.8, solidH: 0.5 },
  { name: 'cart', pos: [-4.6, 0, -7.5], rotY: 0.7, scale: P, solid: 0.85 },
  { name: 'signpost', pos: [2.6, 0, 9], rotY: -0.4, scale: P, solid: 0.4 },
  // fences and low walls along the edges
  { name: 'fence', pos: [-4.2, 0, 21], rotY: 0.1, scale: P, solid: 0.9 },
  { name: 'fence', pos: [4.4, 0, 21.5], rotY: -0.15, scale: P, solid: 0.9 },
  { name: 'fence', pos: [-9.5, 0, -4.5], rotY: R, scale: P, solid: 0.9 },
  { name: 'fence', pos: [-9.6, 0, -2.3], rotY: R + 0.1, scale: P, solid: 0.9 },
  { name: 'wall_long', pos: [5.5, 0, -10], rotY: 0.25, scale: 16, solid: 0.95 },
  { name: 'wall_corner', pos: [-5.5, 0, -15.8], rotY: 1.1, scale: 16, solid: 0.95 },
  { name: 'wall_long', pos: [13, 0, -2.5], rotY: -0.2, scale: 16, solid: 0.95 },
  { name: 'flower_box', pos: [-3.3, 0, 12], rotY: R, scale: P, solid: 0.9 },
  { name: 'flower_box', pos: [3.4, 0, 13.2], rotY: -R, scale: P, solid: 0.9 },
]

/** Dev aid: `?lite` skips houses and grass (fast headless screenshots of combat). */
const LITE = new URLSearchParams(window.location.search).has('lite')
/** With `?lite`, `&house=x,z` keeps the one house nearest that point (testing the R split). */
const KEEP = new URLSearchParams(window.location.search).get('house')?.split(',').map(Number)
const keepHouse = (p: PropPlacement) =>
  !!KEEP &&
  STATIC.filter((q) => q.name.startsWith('house')).reduce((a, b) =>
    Math.hypot(a.pos[0] - KEEP[0]!, a.pos[2] - KEEP[1]!) < Math.hypot(b.pos[0] - KEEP[0]!, b.pos[2] - KEEP[1]!) ? a : b,
  ) === p

const GRASS = ['grass_A', 'grass_B', 'grass_C', 'grass_D', 'grass_E', 'grass_F', 'grass_G']

/** Deterministic scatter so the layout never shifts between reloads. */
function scatter(seed: number, n: number) {
  let s = seed
  const r = () => ((s = (s * 16807) % 2147483647) / 2147483647)
  const out: PropPlacement[] = []
  while (out.length < n) {
    const x = (r() - 0.5) * 34
    const z = (r() - 0.5) * 54
    // keep the streets clear
    if (Math.abs(x) < 3.2) continue
    if (Math.hypot(x, z + 4) < 7.2) continue
    if (x > 0 && z < -3 && z > -10) continue
    out.push({ name: GRASS[(r() * GRASS.length) | 0]!, pos: [x, 0, z], rotY: r() * 6.28, scale: 22 + r() * 18, solid: 0 })
  }
  return out
}
const FOLIAGE = scatter(7, 90)
const HOUSES = STATIC.filter((p) => p.splittable)
const PROPS = STATIC.filter((p) => !p.splittable)

const LAMPS: Array<[number, number, number, number]> = [
  [-2.9, 0, 18.5, 0],
  [2.9, 0, 12.5, Math.PI],
  [-2.9, 0, 5.5, 0],
  [4.6, 0, -8.6, Math.PI],
  [-2.7, 0, -14.5, 0],
  [11, 0, -9.2, Math.PI],
]

export function Village() {
  return (
    <>
      <Atmosphere />
      <FogWatchers />
      <Suspense fallback={null}>
        <Ground streets={STREETS} />
      </Suspense>
      {/* houses one by one (each can be cut in half), everything else instanced */}
      {HOUSES.filter((p) => !LITE || keepHouse(p)).map((p, i) => (
        <KitProp key={i} {...p} />
      ))}
      <KitBatch items={PROPS} />
      {!LITE && <KitBatch items={FOLIAGE} shadow={false} />}
      {LAMPS.map(([x, y, z, r], i) => (
        <Lamp key={i} pos={[x, y, z]} rotY={r} flickerSeed={i} />
      ))}

      {/* things to smash */}
      <Breakable name="crate" pos={[-2.2, 0, 12]} rotY={0.3} scale={P} />
      <Breakable name="crate" pos={[-2.4, 0, 10.9]} rotY={-0.2} scale={P} />
      <Breakable name="barrel" pos={[-1.7, 0, 11.6]} scale={P} hp={25} />
      <Breakable name="crate" pos={[3.6, 0, -0.5]} rotY={0.5} scale={P} />
      <Breakable name="barrel" pos={[4.2, 0, 0.6]} scale={P} />
      <Breakable name="sacks" pos={[6.4, 0, -3]} rotY={1} scale={P} hp={18} mass={4} />
      <Breakable name="bucket" pos={[1.6, 0, -6.2]} scale={P} hp={8} mass={1.5} />
      <Breakable name="crate" pos={[-3.8, 0, -9.6]} rotY={0.9} scale={P} />
      <Breakable name="barrel" pos={[-2.9, 0, -10.5]} scale={P} />
      <Breakable name="crate" pos={[2.4, 0, 3]} rotY={-0.4} scale={P} />
      <Breakable name="sacks" pos={[-3, 0, 5]} rotY={2} scale={P} hp={18} mass={4} />
      <Breakable name="crate" pos={[8.5, 0, -7]} rotY={0.1} scale={P} />
      <Breakable name="crate" pos={[9.3, 0, -6.4]} rotY={0.6} scale={P} />
      <Breakable name="barrel" pos={[1, 0, -16]} scale={P} />
      {/* straw training dummies: stand-in enemies for Q / E until the zombies arrive */}
      <TrainingDummy pos={[-0.9, 0, 14]} rotY={0.3} />
      <TrainingDummy pos={[1.5, 0, 12.4]} rotY={-0.4} />
      <TrainingDummy pos={[-0.4, 0, 10.4]} />
      <TrainingDummy pos={[1.3, 0, 8.6]} rotY={0.8} />

      <Zombies />

      {/* invisible boundary: the mist hides the edge */}
      <RigidBody type="fixed" colliders={false}>
        <CuboidCollider args={[0.5, 4, 30]} position={[-12, 4, 0]} />
        <CuboidCollider args={[0.5, 4, 30]} position={[15, 4, 0]} />
        <CuboidCollider args={[16, 4, 0.5]} position={[0, 4, 24]} />
        <CuboidCollider args={[16, 4, 0.5]} position={[0, 4, -26]} />
      </RigidBody>
    </>
  )
}
