/**
 * Runtime auto-rig for an unrigged chibi mesh (Tripo exports without a skeleton).
 *
 * The character is one static mesh. We build a small humanoid skeleton from a RigSpec
 * (joint positions in model space, Y up, model faces +Z, height normalised to 1) and
 * compute skin weights from body regions with smooth blends at the joints. The result is a
 * normal three.js SkinnedMesh that the procedural animator drives bone by bone.
 *
 * When a properly rigged model arrives (Tripo "Rig" or Blender), CharacterDef switches to it
 * and this file is no longer used for that character.
 */
import {
  Bone,
  BufferAttribute,
  type BufferGeometry,
  type Material,
  Skeleton,
  SkinnedMesh,
  Uint16BufferAttribute,
  Vector3,
} from 'three'

export const BONE_NAMES = [
  'root',
  'hips',
  'spine',
  'chest',
  'head',
  'upperArm.L',
  'foreArm.L',
  'hand.L',
  'upperArm.R',
  'foreArm.R',
  'hand.R',
  'thigh.L',
  'shin.L',
  'foot.L',
  'thigh.R',
  'shin.R',
  'foot.R',
] as const
export type BoneName = (typeof BONE_NAMES)[number]

const PARENT: Record<BoneName, BoneName | null> = {
  root: null,
  hips: 'root',
  spine: 'hips',
  chest: 'spine',
  head: 'chest',
  'upperArm.L': 'chest',
  'foreArm.L': 'upperArm.L',
  'hand.L': 'foreArm.L',
  'upperArm.R': 'chest',
  'foreArm.R': 'upperArm.R',
  'hand.R': 'foreArm.R',
  'thigh.L': 'hips',
  'shin.L': 'thigh.L',
  'foot.L': 'shin.L',
  'thigh.R': 'hips',
  'shin.R': 'thigh.R',
  'foot.R': 'shin.R',
}

/** Joint positions and region boundaries, model space (height 1). L = +X (character's left). */
export interface RigSpec {
  joints: Partial<Record<BoneName, [number, number, number]>>
  /** Optional explicit bone tips (end points) for bones without a child, e.g. hands, feet. */
  tips: Partial<Record<BoneName, [number, number, number]>>
  /** Capsule radius per bone: how thick that body part is. */
  radius: Partial<Record<BoneName, number>>
  /** Hard limits on where a bone may have influence (soft 4 mm edge). */
  gates: Partial<Record<BoneName, BoneGate>>
  /** Distance falloff exponent; higher = harder joints. */
  sharpness: number
  /** Head takes everything above this (blend width headBlend). */
  headY: number
  headBlend: number
  /** Arms: |x| beyond armX (blend armBlend), between armMinY and armMaxY. */
  armX: number
  armBlend: number
  armMinY: number
  armMaxY: number
  /** Hands: everything within this radius of the hand centre is hand (big chibi fists). */
  handRadius: number
  /** Hand centre offset from the hand joint (fists hang a bit below the wrist). */
  handCenter: [number, number, number]
  /** Legs: below legY (blend legBlend) the torso bones have no influence. */
  legY: number
  legBlend: number
}

export interface BoneGate {
  minAbsX?: number
  maxAbsX?: number
  minY?: number
  maxY?: number
}

const smooth = (e0: number, e1: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)))
  return t * t * (3 - 2 * t)
}


export interface Rig {
  mesh: SkinnedMesh
  bones: Record<BoneName, Bone>
  /** Rest world-space joint positions (model space). */
  rest: Record<BoneName, Vector3>
}

export function autoRig(geometry: BufferGeometry, material: Material | Material[], spec: RigSpec): Rig {
  const rest = {} as Record<BoneName, Vector3>
  for (const name of BONE_NAMES) {
    const j = spec.joints[name] ?? [0, 0, 0]
    rest[name] = new Vector3(...j)
  }

  // Bones with local positions relative to their parent.
  const bones = {} as Record<BoneName, Bone>
  for (const name of BONE_NAMES) {
    const b = new Bone()
    b.name = name
    bones[name] = b
  }
  for (const name of BONE_NAMES) {
    const parent = PARENT[name]
    const b = bones[name]
    if (parent) {
      bones[parent].add(b)
      b.position.copy(rest[name]).sub(rest[parent])
    } else {
      b.position.copy(rest[name])
    }
  }
  const index = Object.fromEntries(BONE_NAMES.map((n, i) => [n, i])) as Record<BoneName, number>

  const pos = geometry.getAttribute('position')
  const n = pos.count
  const skinIndex = new Uint16Array(n * 4)
  const skinWeight = new Float32Array(n * 4)
  const w = new Map<BoneName, number>()
  const add = (b: BoneName, v: number) => {
    if (v > 1e-4) w.set(b, (w.get(b) ?? 0) + v)
  }

  // Each bone is a capsule from its joint to its child joint (or an explicit tip).
  // Weight = inverse distance to the capsule surface, sharpened; the head takes over above
  // headY. Nearest-capsule weighting keeps sleeves on arms and the robe on the torso.
  const segs = BONE_NAMES.filter((nm) => nm !== 'root' && nm !== 'head').map((nm) => {
    const a = rest[nm]
    const tip = spec.tips[nm]
    const child = BONE_NAMES.find((c) => PARENT[c] === nm && !(nm === 'chest' && c !== 'head'))
    const b = tip ? new Vector3(...tip) : child ? rest[child] : a.clone().add(new Vector3(0, -0.05, 0))
    return { name: nm, a, b, r: spec.radius[nm] ?? 0.06 }
  })
  const tmpP = new Vector3()
  const ab = new Vector3()
  const ap = new Vector3()
  const segDist = (p: Vector3, a: Vector3, b: Vector3) => {
    ab.subVectors(b, a)
    ap.subVectors(p, a)
    const t = Math.min(1, Math.max(0, ap.dot(ab) / Math.max(1e-9, ab.lengthSq())))
    return ap.sub(ab.multiplyScalar(t)).length()
  }
  for (let i = 0; i < n; i++) {
    const y = pos.getY(i)
    tmpP.set(pos.getX(i), y, pos.getZ(i))
    w.clear()
    const head = smooth(spec.headY - spec.headBlend, spec.headY + spec.headBlend, y)
    add('head', head)
    const rem = 1 - head
    if (rem > 0) {
      const scores: Array<[BoneName, number]> = []
      const ax = Math.abs(tmpP.x)
      for (const sg of segs) {
        const g = spec.gates[sg.name]
        let gate = 1
        if (g) {
          if (g.minAbsX !== undefined) gate *= smooth(g.minAbsX - 0.004, g.minAbsX + 0.004, ax)
          if (g.maxAbsX !== undefined) gate *= 1 - smooth(g.maxAbsX - 0.004, g.maxAbsX + 0.004, ax)
          if (g.minY !== undefined) gate *= smooth(g.minY - 0.004, g.minY + 0.004, y)
          if (g.maxY !== undefined) gate *= 1 - smooth(g.maxY - 0.004, g.maxY + 0.004, y)
        }
        // below legY the legs own the mesh: the torso capsules (whose round bottoms reach
        // far down) must not swallow the thighs, or only the feet would move
        if (sg.name === 'hips' || sg.name === 'spine' || sg.name === 'chest') gate *= smooth(spec.legY - spec.legBlend, spec.legY + spec.legBlend, y)
        if (gate <= 0) continue
        const d = Math.max(0.004, segDist(tmpP, sg.a, sg.b) - sg.r)
        scores.push([sg.name, gate / Math.pow(d, spec.sharpness)])
      }
      if (!scores.length) {
        // every bone gated out (a seam between gates): take the nearest one, ungated, so no
        // vertex is left unskinned (it would collapse to the origin with a zero normal, and
        // the NaN lighting blacks out the whole frame through bloom)
        let best: BoneName = 'hips'
        let bd = Infinity
        for (const sg of segs) {
          const d = segDist(tmpP, sg.a, sg.b) - sg.r
          if (d < bd) {
            bd = d
            best = sg.name
          }
        }
        scores.push([best, 1])
      }
      const tot = scores.reduce((acc, [, v]) => acc + v, 0)
      for (const [nm, v] of scores) add(nm, (rem * v) / tot)
    }

    // Keep the 4 strongest, normalise.
    const top = [...w.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4)
    const sum = top.reduce((s, [, v]) => s + v, 0) || 1
    for (let k = 0; k < 4; k++) {
      const e = top[k]
      skinIndex[i * 4 + k] = e ? index[e[0]] : 0
      skinWeight[i * 4 + k] = e ? e[1] / sum : 0
    }
  }

  // Tripo fuses touching parts (fist resting on the hip). Triangles that bridge an arm and
  // the torso/legs would stretch into a sheet when the arm moves, so drop them: at rest
  // they are hidden inside the contact, in motion a tiny gap beats a torn membrane.
  const group = (bi: number) => {
    const nm = BONE_NAMES[bi]!
    if (nm.startsWith('foreArm') || nm.startsWith('hand')) return nm.endsWith('L') ? 1 : 2
    if (nm === 'hips' || nm === 'spine' || nm.startsWith('thigh') || nm.startsWith('shin') || nm.startsWith('foot')) return 3
    return 0
  }
  const idxAttr = geometry.getIndex()
  if (idxAttr) {
    const src = idxAttr.array
    const kept: number[] = []
    let dropped = 0
    for (let t = 0; t < src.length; t += 3) {
      const g = [src[t]!, src[t + 1]!, src[t + 2]!].map((v) => group(skinIndex[v * 4]!))
      const hasArm = g.some((x) => x === 1 || x === 2)
      const hasBody = g.includes(3)
      if (hasArm && hasBody) {
        dropped++
        continue
      }
      kept.push(src[t]!, src[t + 1]!, src[t + 2]!)
    }
    geometry.setIndex(kept)
    if (dropped && import.meta.env?.DEV) console.debug(`[autoRig] dropped ${dropped} arm↔body bridge triangles`)
  }

  geometry.setAttribute('skinIndex', new Uint16BufferAttribute(skinIndex, 4))
  geometry.setAttribute('skinWeight', new BufferAttribute(skinWeight, 4))

  const mesh = new SkinnedMesh(geometry, material)
  mesh.add(bones.root)
  mesh.bind(new Skeleton(BONE_NAMES.map((nm) => bones[nm])))
  mesh.castShadow = true
  mesh.receiveShadow = true
  mesh.frustumCulled = false
  return { mesh, bones, rest }
}
