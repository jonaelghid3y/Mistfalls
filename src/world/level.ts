/**
 * The whole level's layout as data (docs/05-banplan.md): where the paths, clearings, river,
 * pond and cliffs are, plus the terrain height and the "can you walk here" field that
 * everything else (ground mesh, water, forest, boundary walls, spawns) is built from.
 *
 * Coordinates are metres: x east, -z north. The village (the old slice) stays flat at y = 0.
 */

export type XZ = [number, number]

export interface StreetShape {
  /** Polyline of centre points (x, z), metres. */
  path?: XZ[]
  width?: number
  /** Or a round plaza / clearing: [x, z, radius]. */
  circle?: [number, number, number]
  /** street = cobbles, trail = packed forest earth. */
  kind?: 'street' | 'trail'
}

/** Ground mesh extents. Wider than the walkable area so the forest and fog fill the edge. */
export const BOUNDS = { x0: -72, x1: 64, z0: -80, z1: 84 }

/** Old village slice: flat, open, everything already placed in it sits at y = 0. */
export const VILLAGE_RECT = { x0: -12, x1: 15, z0: -26, z1: 24 }

export const STREETS: StreetShape[] = [
  { path: [[0, 26], [0, 8], [0.5, -2], [0, -12], [0.5, -26], [0, -34]], width: 4.2 },
  { path: [[2, -5], [10, -6.5], [22, -8]], width: 3.2 },
  { circle: [0, -4, 6.5] },
  // Tornplatsen: the square before the clock tower, where the brute waits
  { circle: [0, -45, 10.5] },
]

export const TRAILS: StreetShape[] = [
  // Skogsstigen: from the jetty up through the forest to the south gate
  { path: [[-12, 47], [-8, 43], [-4.5, 38.5], [-2, 34], [0, 29], [0, 25]], width: 3.4, kind: 'trail' },
  // west out of the plaza, past the windmill, to Stenbron
  { path: [[-6.5, -4.6], [-10.5, -6.4], [-15, -9.6], [-21, -10], [-26, -8.6], [-29, -8]], width: 3, kind: 'trail' },
  // the far bank: Vattenfallsskogen, along the water north to the falls
  { path: [[-40, -8.2], [-43, -12], [-44.5, -17], [-46.5, -23], [-48.4, -29.2], [-47, -37.8], [-48, -44]], width: 3.2, kind: 'trail' },
  // Kråkstigen: back east through dead trees to the churchyard, over the creek
  { path: [[-45, -45], [-41.5, -39.5], [-35.5, -37], [-29.8, -35.4], [-22, -37.6], [-15.5, -40.2], [-10, -42.5]], width: 2.6, kind: 'trail' },
  // the gardens: a sneaky way from the south gate round the back to the windmill
  { path: [[-2.5, 19.8], [-10, 19.8], [-15, 16], [-19.5, 10], [-21, 3], [-20, -4], [-18.5, -9.4]], width: 2.4, kind: 'trail' },
]

export const CLEARINGS: Array<[number, number, number]> = [
  [-12, 48.5, 7.5], // Bryggan
  [4.6, 36.2, 4.2], // Lyktträdet
  [-17, -3, 8], // Kvarnbacken
  [-20, 9, 7], // the gardens
  [0, -44, 12.5], // Tornplatsen, the tower square
  [-6.6, 28.6, 4.8], // the little churchyard at the edge of the village
  [0, -55, 5], // before the clock tower
  [-47, -50.5, 8], // the waterfall glade
  [21, -8, 3.5], // end of the side street (Hantverkargränden comes later)
]

/** Decks over water: walkable even though the river runs underneath. */
export const JETTY = { x0: -14.6, x1: -12.4, z0: 50, z1: 57.8, top: 0.14 }
export const BRIDGE = { x0: -41, x1: -28.5, z0: -9.6, z1: -6.6, top: 0.22, z: -8.1 }

export const LANDMARKS = {
  windmill: [-16, -4] as XZ,
  tower: [0, -60] as XZ,
  pond: [-48, -58.5, 5.5] as [number, number, number],
  waterfall: [-48, -65] as XZ,
  ruinedBridge: [-28.6, 30] as XZ,
  lanternTree: [6.6, 37.4] as XZ,
}

/** Where the player steps off the boat: the end of the jetty, facing up the path. */
export const LEVEL_SPAWN: [number, number, number] = [-13.4, JETTY.top, 55.5]
export const LEVEL_SPAWN_FACING = Math.PI + 0.25

// ---------------------------------------------------------------- the river

function chaikin(pts: XZ[], n: number): XZ[] {
  let p = pts
  for (let k = 0; k < n; k++) {
    const out: XZ[] = [p[0]!]
    for (let i = 0; i < p.length - 1; i++) {
      const [ax, az] = p[i]!
      const [bx, bz] = p[i + 1]!
      out.push([ax * 0.75 + bx * 0.25, az * 0.75 + bz * 0.25], [ax * 0.25 + bx * 0.75, az * 0.25 + bz * 0.75])
    }
    out.push(p[p.length - 1]!)
    p = out
  }
  return p
}

/** Downstream from the pond under the falls, south past the village, east along the jetty. */
export const RIVER: XZ[] = chaikin(
  [
    [-47, -55], [-43.1, -51.1], [-36.5, -40.7], [-33.6, -29.2], [-35.5, -17.8], [-35.1, -8], [-34.6, 1.2],
    [-32.7, 16.5], [-27.9, 31.7], [-24, 46], [-14, 57], [2, 59.5], [20, 59], [46, 58], [80, 57],
  ],
  2,
)
const RIVER_LEN: number[] = [0]
for (let i = 1; i < RIVER.length; i++)
  RIVER_LEN.push(RIVER_LEN[i - 1]! + Math.hypot(RIVER[i]![0] - RIVER[i - 1]![0], RIVER[i]![1] - RIVER[i - 1]![1]))
/** Arc length where the shallow creek (north of z = -30) widens into the river. */
const CREEK_END = (() => {
  for (let i = 1; i < RIVER.length; i++) if (RIVER[i]![1] > -30) return RIVER_LEN[i]!
  return 0
})()

export interface WaterParams {
  /** Flat bed half-width, then the bank slopes up over `bank` metres. */
  hw: number
  bank: number
  bed: number
  /** Water surface height. */
  surface: number
  /** Distance from the centre line to the shore (where the bank meets the surface). */
  shore: number
}

const sstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}
const lerp = (a: number, b: number, t: number) => a + (b - a) * t

/** Fraction of the bank where 1 - smoothstep(t) = surface / bed. */
function shoreAt(hw: number, bank: number, bed: number, surface: number) {
  const target = 1 - surface / bed
  let lo = 0
  let hi = 1
  for (let i = 0; i < 20; i++) {
    const m = (lo + hi) / 2
    if (m * m * (3 - 2 * m) < target) lo = m
    else hi = m
  }
  return hw + bank * lo
}

export function riverParams(s: number): WaterParams {
  const k = sstep(CREEK_END - 6, CREEK_END + 6, s)
  const hw = lerp(0.6, 1.8, k)
  const bank = lerp(1.4, 2.4, k)
  const bed = lerp(-0.5, -1.7, k)
  const surface = lerp(-0.2, -0.5, k)
  return { hw, bank, bed, surface, shore: shoreAt(hw, bank, bed, surface) }
}

export const POND = { hw: 3.6, bank: 3, bed: -1.8, surface: -0.22, shore: 0 }
POND.shore = shoreAt(POND.hw, POND.bank, POND.bed, POND.surface)

/** Distance to a polyline and the arc length of the closest point. */
function polyDist(pts: XZ[], x: number, z: number, lens?: number[]) {
  let best = Infinity
  let bestS = 0
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, az] = pts[i]!
    const [bx, bz] = pts[i + 1]!
    const ex = bx - ax
    const ez = bz - az
    const l2 = ex * ex + ez * ez
    const t = l2 > 0 ? Math.min(1, Math.max(0, ((x - ax) * ex + (z - az) * ez) / l2)) : 0
    const d = Math.hypot(x - ax - ex * t, z - az - ez * t)
    if (d < best) {
      best = d
      bestS = lens ? lens[i]! + Math.sqrt(l2) * t : 0
    }
  }
  return { d: best, s: bestS }
}

export function riverAt(x: number, z: number) {
  const { d, s } = polyDist(RIVER, x, z, RIVER_LEN)
  return { d, s, p: riverParams(s) }
}

// ---------------------------------------------------------------- noise

function hash(x: number, z: number) {
  const h = Math.sin(x * 127.1 + z * 311.7) * 43758.5453
  return h - Math.floor(h)
}
function vnoise(x: number, z: number) {
  const ix = Math.floor(x)
  const iz = Math.floor(z)
  const fx = x - ix
  const fz = z - iz
  const ux = fx * fx * (3 - 2 * fx)
  const uz = fz * fz * (3 - 2 * fz)
  return lerp(lerp(hash(ix, iz), hash(ix + 1, iz), ux), lerp(hash(ix, iz + 1), hash(ix + 1, iz + 1), ux), uz)
}
export function fbm(x: number, z: number) {
  return vnoise(x, z) * 0.55 + vnoise(x * 2.1 + 5.2, z * 2.1 + 1.3) * 0.3 + vnoise(x * 4.3 - 2, z * 4.3 + 7) * 0.15
}

// ---------------------------------------------------------------- walkable field

function rectDist(r: { x0: number; x1: number; z0: number; z1: number }, x: number, z: number) {
  const dx = Math.max(r.x0 - x, 0, x - r.x1)
  const dz = Math.max(r.z0 - z, 0, z - r.z1)
  const out = Math.hypot(dx, dz)
  if (out > 0) return out
  return -Math.min(x - r.x0, r.x1 - x, z - r.z0, r.z1 - z)
}

const inRect = (r: { x0: number; x1: number; z0: number; z1: number }, x: number, z: number) =>
  x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1

/** Signed distance to the paths, streets and clearings (negative inside), ignoring water. */
export function openDist(x: number, z: number) {
  let d = rectDist(VILLAGE_RECT, x, z)
  for (const s of [...STREETS, ...TRAILS]) {
    if (s.path) d = Math.min(d, polyDist(s.path, x, z).d - (s.width ?? 3) / 2)
    if (s.circle) d = Math.min(d, Math.hypot(x - s.circle[0], z - s.circle[1]) - s.circle[2])
  }
  for (const [cx, cz, r] of CLEARINGS) d = Math.min(d, Math.hypot(x - cx, z - cz) - r)
  return d
}

export function onDeck(x: number, z: number) {
  return inRect(JETTY, x, z) || inRect(BRIDGE, x, z)
}

/** True where the water is deep enough that you'd be in it (river past the shore, the pond). */
export function inWater(x: number, z: number, margin = 0) {
  const r = riverAt(x, z)
  if (r.d < r.p.shore + margin && r.p.surface < -0.3) return true
  return Math.hypot(x - LANDMARKS.pond[0], z - LANDMARKS.pond[1]) < POND.shore + margin
}

/** Negative where a character may stand. */
export function walkDist(x: number, z: number) {
  if (onDeck(x, z)) return -1
  if (inWater(x, z, 0.1)) return 1
  return openDist(x, z)
}

// ---------------------------------------------------------------- terrain

/** Cliff line along the north edge (behind the tower and the falls). */
export function cliffZ(x: number) {
  return -64.5 + Math.sin(x * 0.11) * 1.4 + (vnoise(x * 0.2, 3.1) - 0.5) * 2.2
}

export function terrainHeight(x: number, z: number) {
  const od = openDist(x, z)
  // the village keeps its floor at 0, the rest blends in over a few metres
  const village = 1 - sstep(0, 4, rectDist(VILLAGE_RECT, x, z))
  let h = 0
  // gentle swell under the paths, forest floor heaves up into roots and mounds
  h += (fbm(x * 0.09, z * 0.09) - 0.5) * 0.5
  h += sstep(0.5, 7, od) * (0.25 + fbm(x * 0.22 + 4, z * 0.22) * 0.9)
  // Kvarnbacken: the windmill on its hill
  const [wx, wz] = LANDMARKS.windmill
  h += 1.1 * (1 - sstep(2.5, 11, Math.hypot(x - wx, z - wz)))
  // the churchyard sits on a low rise
  h += 0.45 * (1 - sstep(10, 16, Math.hypot(x, z + 44)))
  h *= 1 - village

  // north cliff face, with crags
  const cz = cliffZ(x)
  const up = cz - z
  if (up > -1) h += 10.5 * sstep(-0.5, 4.5, up) + sstep(0, 3, up) * (fbm(x * 0.35, z * 0.35) - 0.5) * 3

  // river and pond carve their beds
  const r = riverAt(x, z)
  const rw = 1 - sstep(r.p.hw, r.p.hw + r.p.bank, r.d)
  if (rw > 0) h = lerp(h, r.p.bed, rw)
  const pd = Math.hypot(x - LANDMARKS.pond[0], z - LANDMARKS.pond[1])
  const pw = 1 - sstep(POND.hw, POND.hw + POND.bank, pd)
  if (pw > 0) h = lerp(h, POND.bed, pw)
  return h
}

/** Height a thing standing at (x, z) rests on, decks included. */
export function standHeight(x: number, z: number) {
  if (inRect(JETTY, x, z)) return JETTY.top
  if (inRect(BRIDGE, x, z)) return BRIDGE.top
  return terrainHeight(x, z)
}

/** Deterministic random, so the layout never shifts between reloads. */
export function rng(seed: number) {
  let s = seed
  return () => (s = (s * 16807) % 2147483647) / 2147483647
}
