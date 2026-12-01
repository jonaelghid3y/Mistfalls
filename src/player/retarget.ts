/**
 * Retargets humanoid clips from a different skeleton (KayKit Adventurers, CC0) onto our
 * runtime auto-rig.
 *
 * Our rig's bones all have identity rest orientation (built in model space), so each bone's
 * model-space rotation is all we need. Per bone:
 *
 *   delta  = srcModel(animated) * srcModel(rest)^-1   how the source bone turned from rest
 *   align  = rotation taking our rest bone direction to the source rest bone direction
 *   ours   = delta * align                            so our bone points where theirs points
 *   local  = ours(parent)^-1 * ours
 *
 * Matching directions instead of raw rotations absorbs the different rest poses (their
 * T-pose vs our relaxed A-pose) and the chibi proportions. Hip height is scaled by leg length.
 */
import { AnimationMixer, Matrix4, Object3D, PropertyBinding, Quaternion, Vector3, type AnimationClip, type Bone } from 'three'
import { BONE_NAMES, type BoneName, type RigSpec } from './autoRig'

interface MapEntry {
  src: string
  /** Source child used to measure the bone's direction. */
  srcChild?: string
}

/** KayKit Adventurers skeleton -> our bone names. Their `.l` is the character's left (+X), like ours. */
export const KAYKIT_MAP: Partial<Record<BoneName, MapEntry>> = {
  hips: { src: 'hips', srcChild: 'spine' },
  spine: { src: 'spine', srcChild: 'chest' },
  chest: { src: 'chest', srcChild: 'head' },
  head: { src: 'head' },
  'upperArm.L': { src: 'upperarm.l', srcChild: 'lowerarm.l' },
  'foreArm.L': { src: 'lowerarm.l', srcChild: 'wrist.l' },
  'hand.L': { src: 'wrist.l', srcChild: 'handslot.l' },
  'upperArm.R': { src: 'upperarm.r', srcChild: 'lowerarm.r' },
  'foreArm.R': { src: 'lowerarm.r', srcChild: 'wrist.r' },
  'hand.R': { src: 'wrist.r', srcChild: 'handslot.r' },
  'thigh.L': { src: 'upperleg.l', srcChild: 'lowerleg.l' },
  'shin.L': { src: 'lowerleg.l', srcChild: 'foot.l' },
  'foot.L': { src: 'foot.l', srcChild: 'toes.l' },
  'thigh.R': { src: 'upperleg.r', srcChild: 'lowerleg.r' },
  'shin.R': { src: 'lowerleg.r', srcChild: 'foot.r' },
  'foot.R': { src: 'foot.r', srcChild: 'toes.r' },
}

/** Mixamo skeleton (names as the FBX loader leaves them) -> our bone names. Their Left is the character's left too. */
export const MIXAMO_MAP: Partial<Record<BoneName, MapEntry>> = {
  hips: { src: 'mixamorigHips', srcChild: 'mixamorigSpine' },
  spine: { src: 'mixamorigSpine1', srcChild: 'mixamorigSpine2' },
  chest: { src: 'mixamorigSpine2', srcChild: 'mixamorigNeck' },
  head: { src: 'mixamorigHead' },
  'upperArm.L': { src: 'mixamorigLeftArm', srcChild: 'mixamorigLeftForeArm' },
  'foreArm.L': { src: 'mixamorigLeftForeArm', srcChild: 'mixamorigLeftHand' },
  'hand.L': { src: 'mixamorigLeftHand', srcChild: 'mixamorigLeftHandMiddle1' },
  'upperArm.R': { src: 'mixamorigRightArm', srcChild: 'mixamorigRightForeArm' },
  'foreArm.R': { src: 'mixamorigRightForeArm', srcChild: 'mixamorigRightHand' },
  'hand.R': { src: 'mixamorigRightHand', srcChild: 'mixamorigRightHandMiddle1' },
  'thigh.L': { src: 'mixamorigLeftUpLeg', srcChild: 'mixamorigLeftLeg' },
  'shin.L': { src: 'mixamorigLeftLeg', srcChild: 'mixamorigLeftFoot' },
  'foot.L': { src: 'mixamorigLeftFoot', srcChild: 'mixamorigLeftToeBase' },
  'thigh.R': { src: 'mixamorigRightUpLeg', srcChild: 'mixamorigRightLeg' },
  'shin.R': { src: 'mixamorigRightLeg', srcChild: 'mixamorigRightFoot' },
  'foot.R': { src: 'mixamorigRightFoot', srcChild: 'mixamorigRightToeBase' },
}

/** Source names the retargeter needs besides the mapped bones. */
export interface SrcNames {
  hips: string
  upperLeg: string
  foot: string
  /** Weapon socket on the right hand (KayKit has one; Mixamo doesn't). */
  slot?: string
}
const KAYKIT_NAMES: SrcNames = { hips: 'hips', upperLeg: 'upperleg.l', foot: 'foot.l', slot: 'handslot.r' }
export const MIXAMO_NAMES: SrcNames = { hips: 'mixamorigHips', upperLeg: 'mixamorigLeftUpLeg', foot: 'mixamorigLeftFoot' }

const OUR_CHILD: Partial<Record<BoneName, BoneName>> = {
  hips: 'spine',
  spine: 'chest',
  chest: 'head',
  'upperArm.L': 'foreArm.L',
  'foreArm.L': 'hand.L',
  'upperArm.R': 'foreArm.R',
  'foreArm.R': 'hand.R',
  'thigh.L': 'shin.L',
  'shin.L': 'foot.L',
  'thigh.R': 'shin.R',
  'shin.R': 'foot.R',
}

export class Retargeter {
  readonly mixer: AnimationMixer
  /** Model-space rotation of each of our bones from the last apply(). */
  readonly model = {} as Record<BoneName, Quaternion>
  /** Source hand slot (weapon socket) rotation, model space, from the last apply(). */
  readonly handSlotR = new Quaternion()
  /** Hip lift in our rig units from the last apply() (vertical body motion of the clip). */
  hipLift = 0
  /** The weapon socket's rest rotation, model space (KayKit). */
  readonly slotRest = new Quaternion()
  private readonly handDelta = new Quaternion()

  private readonly src = new Map<string, Object3D>()
  private readonly srcRestInv = new Map<string, Quaternion>()
  private readonly align = {} as Record<BoneName, Quaternion>
  private readonly order: BoneName[]
  private readonly parent = {} as Record<BoneName, BoneName | null>
  private readonly srcHipsRest = new Vector3()
  /** Our leg length over the source's (scales the clip's body travel). */
  readonly legScale: number
  private readonly hipsRestLocal = new Vector3()
  private readonly tv = new Vector3()
  private readonly ts = new Vector3()
  private readonly rootInv = new Quaternion()
  private readonly wq = new Quaternion()

  constructor(
    private readonly srcRoot: Object3D,
    private readonly bones: Record<BoneName, Bone>,
    rest: Record<BoneName, Vector3>,
    spec: RigSpec,
    private readonly map: Partial<Record<BoneName, MapEntry>> = KAYKIT_MAP,
    private readonly names: SrcNames = KAYKIT_NAMES,
    /**
     * For a source without a weapon socket: the socket's rest rotation (model space) taken
     * from another rig; the socket then turns with this source's right hand.
     */
    private readonly slotRestFrom?: Quaternion,
  ) {
    this.mixer = new AnimationMixer(srcRoot)
    srcRoot.updateMatrixWorld(true)
    // GLTFLoader sanitises node names ('upperarm.l' -> 'upperarml'); index both spellings
    srcRoot.traverse((o) => this.src.set(o.name, o))
    for (const [b, m] of Object.entries(map)) {
      void b
      for (const n of [m.src, m.srcChild]) {
        if (n && !this.src.has(n)) {
          const o = srcRoot.getObjectByName(PropertyBinding.sanitizeNodeName(n))
          if (o) this.src.set(n, o)
        }
      }
    }
    for (const n of [names.slot, names.hips, names.upperLeg, names.foot]) {
      if (!n) continue
      if (!this.src.has(n)) {
        const o = srcRoot.getObjectByName(PropertyBinding.sanitizeNodeName(n))
        if (o) this.src.set(n, o)
      }
    }
    const rootInv = srcRoot.getWorldQuaternion(new Quaternion()).invert()

    const srcPos = (name: string) => {
      const o = this.src.get(name)
      return o ? o.getWorldPosition(new Vector3()) : null
    }
    for (const b of BONE_NAMES) {
      this.model[b] = new Quaternion()
      this.align[b] = new Quaternion()
      const p = bones[b].parent as Bone | null
      this.parent[b] = p && (BONE_NAMES as readonly string[]).includes(p.name) ? (p.name as BoneName) : null
      const m = map[b]
      if (!m) continue
      const so = this.src.get(m.src)
      if (!so) continue
      this.srcRestInv.set(m.src, rootInv.clone().multiply(so.getWorldQuaternion(new Quaternion())).invert())
      // direction alignment
      const ourChild = OUR_CHILD[b]
      const ourTip = spec.tips[b]
      const ourEnd = ourChild ? rest[ourChild] : ourTip ? new Vector3(...ourTip) : null
      const a = srcPos(m.src)
      const c = m.srcChild ? srcPos(m.srcChild) : null
      if (ourEnd && a && c) {
        const dOurs = ourEnd.clone().sub(rest[b]).normalize()
        const dSrc = c.sub(a).applyQuaternion(rootInv).normalize()
        this.align[b].setFromUnitVectors(dOurs, dSrc)
      }
    }
    // breadth-first so parents are solved before children
    this.order = [...BONE_NAMES].sort((x, y) => depth(bones[x]) - depth(bones[y]))

    const sh = this.src.get(names.hips)
    if (sh) this.srcHipsRest.copy(sh.getWorldPosition(new Vector3()))
    const slot = names.slot ? this.src.get(names.slot) : undefined
    if (slot) this.slotRest.copy(rootInv).multiply(slot.getWorldQuaternion(new Quaternion()))
    const srcLeg = (srcPos(names.upperLeg)?.y ?? 0.52) - (srcPos(names.foot)?.y ?? 0.15)
    const ourLeg = rest['thigh.L'].y - rest['foot.L'].y
    this.legScale = ourLeg / Math.max(1e-3, srcLeg)
    this.hipsRestLocal.copy(bones.hips.position)
  }

  /** World rotation from an already-updated matrixWorld. */
  private worldQ(o: Object3D, out: Quaternion) {
    tm.copy(o.matrixWorld).decompose(this.tv, out, this.ts)
    return out
  }

  /** Ease the hips back toward their rest position (0..1), undoing the clip's crouch. */
  settleHips(k: number) {
    this.bones.hips.position.lerp(this.hipsRestLocal, k)
  }

  clip(c: AnimationClip) {
    return this.mixer.clipAction(c)
  }

  /** Copy the source skeleton's current pose onto our bones. */
  apply(): void {
    // one pass over the source skeleton, then read each world rotation straight out of its
    // matrix (getWorldQuaternion would walk and update the parent chain again for every bone)
    this.srcRoot.updateMatrixWorld(true)
    const rootInv = this.worldQ(this.srcRoot, this.rootInv).invert()
    for (const b of this.order) {
      const m = this.map[b]
      const out = this.model[b]
      const so = m ? this.src.get(m.src) : undefined
      if (m && so) {
        out.copy(rootInv).multiply(this.worldQ(so, this.wq)).multiply(this.srcRestInv.get(m.src)!)
        if (b === 'hand.R') this.handDelta.copy(out)
        out.multiply(this.align[b])
      } else {
        const p = this.parent[b]
        out.copy(p ? this.model[p] : IDENTITY)
      }
      const p = this.parent[b]
      const bone = this.bones[b]
      if (p) bone.quaternion.copy(this.model[p]).invert().multiply(out)
      else bone.quaternion.copy(out)
    }
    const slot = this.names.slot ? this.src.get(this.names.slot) : undefined
    if (slot) this.handSlotR.copy(rootInv).multiply(this.worldQ(slot, this.wq))
    else if (this.slotRestFrom) this.handSlotR.copy(this.handDelta).multiply(this.slotRestFrom)
    const sh = this.src.get(this.names.hips)
    if (sh) {
      this.tv.setFromMatrixPosition(sh.matrixWorld).sub(this.srcHipsRest).multiplyScalar(this.legScale)
      this.hipLift = this.tv.y
      this.bones.hips.position.copy(this.hipsRestLocal).add(this.tv.set(this.tv.x * 0.5, this.tv.y, this.tv.z * 0.5))
    }
  }
}

const IDENTITY = new Quaternion()
const tm = new Matrix4()

function depth(o: Object3D) {
  let d = 0
  for (let p = o.parent; p; p = p.parent) d++
  return d
}
