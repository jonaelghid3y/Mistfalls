/**
 * Procedural animation for an auto-rigged chibi (no animation clips exist yet).
 *
 * Every frame we build one pose (Euler offsets per bone, order YXZ) from layers:
 *   1. idle stance (breathing, weight shift, combat crouch)
 *   2. locomotion (stride from real distance travelled, so feet never slide)
 *   3. sword-arm guard / sprint "ninja run"
 *   4. heavy-attack charge
 *   5. attack clip (keyframes from attacks.ts), cross-faded in and out
 *   6. roll tuck, landing squash, skid
 * and write it to the bones. Root motion (flip, spin, hop) goes to `rootOut`.
 */
import { Euler, MathUtils, type Bone } from 'three'
import type { BoneName } from './autoRig'
import { ATTACKS, CHARGE_POSE, sampleTrack, type AttackId, type Channel } from './attacks'

export interface AnimInput {
  speed: number
  /** 0..1 of sprint speed */
  speed01: number
  sprint: boolean
  grounded: boolean
  /** Roll progress 0..1, or -1. */
  dodge: number
  /** Landing impact 0..1 (consumed). */
  landed: number
  /** Forward acceleration -1..1 */
  lean: number
  skid: number
  attack: AttackId | null
  /** Attack time in seconds (frozen during hit-stop). */
  attackT: number
  /** Heavy charge 0..1 (0 = not charging). */
  charge: number
  /** True while this entity is frozen by hit-stop. */
  frozen: boolean
  /** Turning speed, rad/s (+ = turning left), for banking into turns. */
  turn?: number
  /** Seconds since the hero fell, or -1 / undefined while alive. */
  dead?: number
}

export interface RootOut {
  y: number
  rotX: number
  rotY: number
  /** Lean (pitch) and bank (roll), pivoting at the feet. */
  tiltX?: number
  tiltZ?: number
  scaleY: number
  scaleXZ: number
}

type Pose = Map<Channel, number>

const STRIDE = 0.8 // metres per full gait cycle (short chibi legs)

export class ProcAnimator {
  private pose: Pose = new Map()
  private phase = 0
  private time = 0
  private idle = 1
  private squash = 0
  private attackBlend = 0
  private lastAttack: AttackId | null = null
  private lastAttackT = 0
  private euler = new Euler(0, 0, 0, 'YXZ')
  private smoothed = new Map<Channel, number>()
  readonly rootOut: RootOut = { y: 0, rotX: 0, rotY: 0, scaleY: 1, scaleXZ: 1 }

  constructor(private readonly bones: Record<BoneName, Bone>) {}

  private set(ch: Channel, v: number, w = 1) {
    const cur = this.pose.get(ch) ?? 0
    this.pose.set(ch, cur + (v - cur) * w)
  }
  private add(ch: Channel, v: number) {
    this.pose.set(ch, (this.pose.get(ch) ?? 0) + v)
  }

  update(dt: number, a: AnimInput): void {
    const frozen = a.frozen
    // During hit-stop the pose holds still (that IS the impact frame), plus a tiny tremble.
    const tdt = frozen ? 0 : dt
    this.time += tdt
    this.pose.clear()

    const moving = a.speed > 0.12 && a.grounded
    this.phase += (a.speed / STRIDE) * Math.PI * 2 * tdt
    this.idle += ((moving ? 0 : 1) - this.idle) * (1 - Math.exp(-10 * tdt))
    const run = 1 - this.idle
    const sprint = a.sprint ? 1 : 0
    const t = this.time

    // ---- 1. idle stance ----
    const breathe = Math.sin(t * 2.1)
    this.set('thigh.L.x', -0.12)
    this.set('thigh.R.x', -0.12)
    this.set('shin.L.x', 0.22)
    this.set('shin.R.x', 0.22)
    this.set('foot.L.x', -0.1)
    this.set('foot.R.x', -0.1)
    this.set('thigh.L.z', 0.05)
    this.set('thigh.R.z', -0.05)
    this.set('chest.x', 0.05 + breathe * 0.025 * this.idle)
    this.set('head.x', -0.03 - breathe * 0.015 * this.idle)
    this.set('head.y', Math.sin(t * 0.37) * 0.18 * this.idle)
    this.set('hips.z', Math.sin(t * 0.8) * 0.03 * this.idle)
    this.set('upperArm.L.x', 0.05)
    this.set('upperArm.L.z', 0.15 + breathe * 0.02)
    this.set('foreArm.L.x', -0.35)
    // sword arm: guard, blade forward-down
    this.set('upperArm.R.x', -0.35)
    this.set('upperArm.R.z', -0.25)
    this.set('foreArm.R.x', -0.9)
    this.set('root.y', -0.015 * this.idle + breathe * 0.004 * this.idle)

    // ---- 2. locomotion ----
    if (run > 0.001) {
      const s = Math.sin(this.phase)
      const c = Math.cos(this.phase)
      const legA = (0.5 + sprint * 0.25) * Math.min(1, a.speed01 * 1.6 + 0.2)
      const lift = (p: number) => Math.max(0, Math.sin(p))
      this.set('thigh.L.x', -s * legA - 0.1, run)
      this.set('thigh.R.x', s * legA - 0.1, run)
      this.set('shin.L.x', 0.15 + lift(this.phase + Math.PI * 0.5) * (0.7 + sprint * 0.3), run)
      this.set('shin.R.x', 0.15 + lift(this.phase + Math.PI * 1.5) * (0.7 + sprint * 0.3), run)
      this.set('foot.L.x', s * 0.25, run)
      this.set('foot.R.x', -s * 0.25, run)
      this.set('hips.y', s * 0.14, run)
      this.set('chest.y', -s * 0.18, run)
      this.set('chest.x', 0.1 + a.speed01 * 0.12 + sprint * 0.18, run)
      this.set('head.x', -0.08 - sprint * 0.12, run)
      this.set('head.y', s * 0.05, run)
      this.set('upperArm.L.x', s * (0.55 + sprint * 0.4), run)
      this.set('upperArm.L.z', 0.2, run)
      this.set('foreArm.L.x', -0.5 - sprint * 0.5 + Math.max(0, s) * 0.3, run)
      // sword arm: guard with a little swing; sprint = blade swept back (ninja run)
      this.set('upperArm.R.x', -0.35 - s * 0.12 + sprint * 0.95, run)
      this.set('upperArm.R.z', -0.25 - sprint * 0.2, run)
      this.set('foreArm.R.x', -0.9 + sprint * 0.55, run)
      // body bob: lowest at foot contact (twice per cycle)
      this.set('root.y', (Math.abs(c) - 0.6) * 0.045 * Math.min(1, a.speed01 * 2), run)
    }

    // ---- 3. lean into acceleration, skid ----
    this.add('chest.x', a.lean * 0.18 - a.skid * 0.4)
    this.add('thigh.L.x', -a.skid * 0.35)
    this.add('thigh.R.x', -a.skid * 0.2)
    this.add('head.x', a.skid * 0.2)

    // ---- 4. heavy charge ----
    if (a.charge > 0) {
      const w = MathUtils.smoothstep(a.charge, 0, 0.35)
      for (const [ch, v] of Object.entries(CHARGE_POSE) as Array<[Channel, number]>) this.set(ch, v, w)
      // trembling with power as it fills
      const tr = a.charge >= 1 ? 0.035 : 0.012 * a.charge
      this.add('upperArm.R.y', Math.sin(t * 61) * tr)
      this.add('chest.y', Math.sin(t * 47) * tr)
    }

    // ---- 5. attack ----
    const target = a.attack ? 1 : 0
    if (a.attack) {
      this.lastAttack = a.attack
      this.lastAttackT = a.attackT
    }
    // fast in (the anticipation must read instantly), a bit slower out
    this.attackBlend += (target - this.attackBlend) * (1 - Math.exp(-(target ? 40 : 14) * tdt))
    if (this.attackBlend > 0.001 && this.lastAttack) {
      const clip = ATTACKS[this.lastAttack]
      const u = Math.min(1, this.lastAttackT / clip.duration)
      for (const [ch, keys] of Object.entries(clip.tracks) as Array<[Channel, Parameters<typeof sampleTrack>[0]]>) {
        if (ch === 'root.rotY') continue
        this.set(ch, sampleTrack(keys, u), this.attackBlend)
      }
      const spin = clip.tracks['root.rotY']
      this.rootOut.rotY = spin && a.attack ? sampleTrack(spin, u) : 0
    } else {
      this.rootOut.rotY = 0
    }

    // ---- 6. roll ----
    let rotX = 0
    if (a.dodge >= 0) {
      const r = a.dodge
      const tuck = Math.sin(Math.min(1, r * 1.15) * Math.PI)
      this.set('thigh.L.x', -1.3, tuck)
      this.set('thigh.R.x', -1.2, tuck)
      this.set('shin.L.x', 1.6, tuck)
      this.set('shin.R.x', 1.5, tuck)
      this.set('upperArm.L.x', -0.9, tuck)
      this.set('upperArm.R.x', -0.7, tuck)
      this.set('chest.x', 0.6, tuck)
      this.set('head.x', 0.5, tuck)
      const e = 1 - Math.pow(1 - Math.min(1, r * 1.1), 2.2)
      rotX = e * Math.PI * 2
    }
    this.rootOut.rotX = rotX

    // ---- landing squash ----
    if (a.landed > 0) this.squash = Math.max(this.squash, a.landed)
    this.squash = Math.max(0, this.squash - tdt * 5)
    const sq = Math.sin(Math.min(1, this.squash) * Math.PI) * 0.18
    this.rootOut.scaleY = 1 - sq
    this.rootOut.scaleXZ = 1 + sq * 0.5
    if (this.squash > 0) {
      this.add('thigh.L.x', -this.squash * 0.4)
      this.add('thigh.R.x', -this.squash * 0.4)
      this.add('shin.L.x', this.squash * 0.7)
      this.add('shin.R.x', this.squash * 0.7)
    }

    this.rootOut.y = this.pose.get('root.y') ?? 0

    // ---- write bones ----
    // A light low-pass keeps state switches (attack -> run) from popping.
    const k = frozen ? 0 : 1 - Math.exp(-30 * dt)
    for (const [ch, v] of this.pose) {
      if (ch.startsWith('root.')) continue
      const prev = this.smoothed.get(ch)
      this.smoothed.set(ch, prev === undefined ? v : prev + (v - prev) * k)
    }
    // channels no layer drives any more relax back to rest
    for (const [ch, prev] of this.smoothed) if (!this.pose.has(ch)) this.smoothed.set(ch, prev * (1 - k))
    const per = new Map<BoneName, [number, number, number]>()
    for (const [ch, v] of this.smoothed) {
      const dot = ch.lastIndexOf('.')
      const bone = ch.slice(0, dot) as BoneName
      const axis = ch.slice(dot + 1)
      const e = per.get(bone) ?? [0, 0, 0]
      e[axis === 'x' ? 0 : axis === 'y' ? 1 : 2] = v
      per.set(bone, e)
    }
    // impact tremble while frozen
    const tremble = frozen ? 0.02 : 0
    for (const [bone, e] of per) {
      const b = this.bones[bone]
      if (!b) continue
      this.euler.set(e[0] + (tremble ? (Math.random() - 0.5) * tremble : 0), e[1], e[2], 'YXZ')
      b.quaternion.setFromEuler(this.euler)
    }
  }
}
