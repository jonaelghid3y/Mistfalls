/**
 * Mesh preparation for the zombies: Tripo bakes extra stuff into a model (the knight stands
 * on a stone slab with pebbles, its sword is fused to the scene), so the geometry is split
 * into connected components and sorted into body / dropped / prop. The body is then
 * normalised to height 1 (feet at 0), which is what the rig specs assume.
 *
 * Also builds the dismemberment pieces: the triangles skinned to a bone set, in rest pose.
 */
import { Box3, BufferAttribute, BufferGeometry, Vector3 } from 'three'
import { BONE_NAMES, type BoneName } from '../player/autoRig'

export interface Comp {
  tris: number[]
  box: Box3
}

/** Connected components by shared (welded) vertex positions. */
function components(geo: BufferGeometry): Comp[] {
  const pos = geo.getAttribute('position')
  const n = pos.count
  const index = geo.getIndex()
  const idx = index ? Array.from(index.array) : Array.from({ length: n }, (_, i) => i)
  const weld = new Map<string, number>()
  const rep = new Int32Array(n)
  for (let i = 0; i < n; i++) {
    const k = `${pos.getX(i).toFixed(5)},${pos.getY(i).toFixed(5)},${pos.getZ(i).toFixed(5)}`
    let r = weld.get(k)
    if (r === undefined) {
      r = i
      weld.set(k, i)
    }
    rep[i] = r
  }
  const par = Int32Array.from({ length: n }, (_, i) => i)
  const find = (x: number) => {
    while (par[x] !== x) {
      par[x] = par[par[x]!]!
      x = par[x]!
    }
    return x
  }
  for (let t = 0; t < idx.length; t += 3) {
    const a = find(rep[idx[t]!]!)
    const b = find(rep[idx[t + 1]!]!)
    const c = find(rep[idx[t + 2]!]!)
    par[a] = b
    par[find(c)] = find(b)
  }
  const map = new Map<number, Comp>()
  const v = new Vector3()
  for (let t = 0; t < idx.length; t += 3) {
    const r = find(rep[idx[t]!]!)
    let c = map.get(r)
    if (!c) {
      c = { tris: [], box: new Box3() }
      map.set(r, c)
    }
    c.tris.push(t)
    for (let k = 0; k < 3; k++) c.box.expandByPoint(v.fromBufferAttribute(pos, idx[t + k]!))
  }
  return [...map.values()]
}

/** A new indexed geometry holding only the given triangles (attributes shared, unused verts kept). */
function subset(geo: BufferGeometry, tris: number[]): BufferGeometry {
  const index = geo.getIndex()
  const src = index ? index.array : Array.from({ length: geo.getAttribute('position').count }, (_, i) => i)
  const out = new Uint32Array(tris.length * 3)
  tris.forEach((t, i) => {
    out[i * 3] = src[t]!
    out[i * 3 + 1] = src[t + 1]!
    out[i * 3 + 2] = src[t + 2]!
  })
  const g = new BufferGeometry()
  for (const [name, attr] of Object.entries(geo.attributes)) g.setAttribute(name, attr)
  g.setIndex(new BufferAttribute(out, 1))
  return g
}

export interface PrepRules {
  /** Drop components whose box matches (slab, pebbles). */
  drop?: (box: Box3) => boolean
  /** Components that become a rigid prop in the right hand (the knight's sword). */
  prop?: (box: Box3) => boolean
}

export function prepareZombieGeometry(geo: BufferGeometry, rules: PrepRules): { body: BufferGeometry; prop: BufferGeometry | null } {
  const comps = components(geo)
  const bodyTris: number[] = []
  const propTris: number[] = []
  for (const c of comps) {
    if (rules.drop?.(c.box)) continue
    if (rules.prop?.(c.box)) propTris.push(...c.tris)
    else bodyTris.push(...c.tris)
  }
  const body = subset(geo, bodyTris)
  const prop = propTris.length ? subset(geo, propTris) : null
  // normalise: feet on 0, height 1 (positions are shared, so scale a copy once)
  const box = new Box3()
  const pos = geo.getAttribute('position')
  const v = new Vector3()
  const bi = body.getIndex()!.array
  for (let i = 0; i < bi.length; i++) box.expandByPoint(v.fromBufferAttribute(pos, bi[i]!))
  const k = 1 / Math.max(1e-6, box.max.y - box.min.y)
  const scaled = pos.clone()
  for (let i = 0; i < scaled.count; i++) scaled.setXYZ(i, scaled.getX(i) * k, (scaled.getY(i) - box.min.y) * k, scaled.getZ(i) * k)
  body.setAttribute('position', scaled)
  if (prop) prop.setAttribute('position', scaled)
  // uniform scale: the original normals stay valid (and are shared, so never recompute
  // them on one subset: that would zero the other's)
  return { body, prop }
}

/**
 * Triangles whose vertices are all mostly skinned to `bones`: a severable part in rest pose
 * (model space). Used as the flying piece when that part is cut off.
 */
export function partGeometry(skinned: BufferGeometry, bones: BoneName[]): BufferGeometry {
  const si = skinned.getAttribute('skinIndex')
  const sw = skinned.getAttribute('skinWeight')
  const want = new Set(bones.map((b) => BONE_NAMES.indexOf(b)))
  const inPart = (v: number) => {
    let w = 0
    for (let k = 0; k < 4; k++) if (want.has(si.getComponent(v, k))) w += sw.getComponent(v, k)
    return w > 0.5
  }
  const index = skinned.getIndex()
  const src = index ? index.array : Array.from({ length: skinned.getAttribute('position').count }, (_, i) => i)
  const tris: number[] = []
  for (let t = 0; t < src.length; t += 3) if (inPart(src[t]!) && inPart(src[t + 1]!) && inPart(src[t + 2]!)) tris.push(t)
  const g = subset(skinned, tris)
  g.deleteAttribute('skinIndex')
  g.deleteAttribute('skinWeight')
  return g
}
