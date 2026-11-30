/**
 * Clip-based animation for the auto-rigged chibi.
 *
 * Motion-captured / hand-keyed clips (KayKit Adventurers, CC0) play on an invisible source
 * skeleton; the Retargeter copies that pose onto our bones. Clips blend on the source side
 * (so blends are real pose blends), and gameplay drives them:
 *
 *   base     idle / run / sprint / air, run speed matched to the real ground speed
 *   overlays roll, landing, heavy charge, attacks (each fades in fast and out a bit slower)
 *
 * Attacks keep their gameplay timeline from attacks.ts: the clip is time-warped so its
 * impact frames land exactly inside the hit window, whatever the clip's own length.
 * On top we add what clips can't know: root motion (flips, hops, spins), lean into
 * acceleration, landing squash and the hit-stop freeze with a small tremble.
 */
import { MathUtils, Quaternion, Euler, type AnimationAction, type AnimationClip, type Bone, type Object3D, type Vector3 } from 'three'
import type { BoneName, RigSpec } from './autoRig'
import { ATTACKS, CHARGE_POSE, sampleTrack, type AttackId, type Channel, type Key } from './attacks'
import type { AnimInput, RootOut } from './procAnim'
import { Retargeter } from './retarget'

/** Extra body motion per attack on top of the keyed pose: [peak time 0..1, hop height]. */
const ATTACK_FX: Record<AttackId, { hop?: [number, number] }> = {
  light1: { hop: [0.4, 0.03] },
  light2: { hop: [0.4, 0.03] },
  light3: {},
  heavy: { hop: [0.2, 0.1] },
  kick: {},
  flyKick: {},
  runSlash: { hop: [0.25, 0.08] },
  iaido: {},
  sunder: {},
}

const CLIPS = {
  idle: 'Idle',
  idleArmed: '2H_Melee_Idle',
  run: 'Running_A',
  sprint: 'Running_B',
  air: 'Jump_Idle',
  land: 'Jump_Land',
  tuck: 'Jump_Land',
  death: 'Death_A',
}
/** Metres travelled per run cycle at our scale: drives clip speed so feet don't slide. */
// long, driving strides: an athlete, not a toddler
const RUN_STRIDE = 1.15
const SPRINT_STRIDE = 1.7

/** Sprint: the ninja run. Body pitched forward, both arms swept straight back. */
const NINJA_ARMS: Partial<Record<Channel, number>> = {
  'upperArm.L.x': 1.15,
  'upperArm.L.z': 0.25,
  'upperArm.R.x': 1.15,
  'upperArm.R.z': -0.25,
  'foreArm.L.x': -0.15,
  'foreArm.R.x': -0.15,
}

/** Bones whose keyed attack rotation is exaggerated. */
const SWING_BONES: BoneName[] = ['chest', 'spine', 'upperArm.R', 'foreArm.R', 'hips']

/** Sheathing: the sword hand reaches up and back over the right shoulder. */
const REACH_POSE: Partial<Record<Channel, number>> = {
  'upperArm.R.x': -2.5,
  'upperArm.R.y': 0.3,
  'upperArm.R.z': -0.35,
  'foreArm.R.x': -1.7,
  'chest.y': -0.25,
  'head.y': -0.2,
}

/** Roll: a tight ball, knees to chest, arms hugging the shins. */
const ROLL_POSE: Partial<Record<Channel, number>> = {
  'thigh.L.x': -1.75,
  'thigh.R.x': -1.65,
  'shin.L.x': 2.3,
  'shin.R.x': 2.2,
  'chest.x': 0.85,
  'spine.x': 0.4,
  'head.x': 0.6,
  'upperArm.L.x': -1.25,
  'upperArm.R.x': -1.15,
  'foreArm.L.x': -1.1,
  'foreArm.R.x': -1.0,
  'upperArm.L.z': 0.35,
  'upperArm.R.z': -0.35,
}

const ease = (k: number, dt: number) => 1 - Math.exp(-k * dt)

export class ClipAnimator {
  readonly rootOut: RootOut = { y: 0, rotX: 0, rotY: 0, scaleY: 1, scaleXZ: 1 }
  readonly rt: Retargeter
  private readonly actions = new Map<string, AnimationAction>()
  private attackW = 0
  private readonly pose = new Map<Channel, number>()
  /** 0 = weapon follows the clip's socket, 1 = held in the hand-keyed grip (attacks). */
  weaponHandW = 0
  /** Sword drawn (combat stance) or sheathed (relaxed idle). Set by the character. */
  armed = false
  /** 0..1 reach-back pose while the sword is put away. */
  reach = 0
  private armedW = 0
  private wasRolling = false
  private idleW = 1
  private sprintW = 0
  private airW = 0
  private dodgeW = 0
  private deadW = 0
  private chargeW = 0
  private landT = 1
  private bodyLean = 0
  private bodyBank = 0
  private landW = 0
  private squash = 0
  private time = 0
  private lastAttack: AttackId | null = null
  private lastAttackT = 0
  private readonly q = new Quaternion()
  private readonly e = new Euler(0, 0, 0, 'YXZ')

  constructor(
    srcRoot: Object3D,
    clips: AnimationClip[],
    private readonly bones: Record<BoneName, Bone>,
    rest: Record<BoneName, Vector3>,
    spec: RigSpec,
  ) {
    this.rt = new Retargeter(srcRoot, bones, rest, spec)
    const names = new Set<string>(Object.values(CLIPS))
    for (const n of names) {
      const c = clips.find((x) => x.name === n)
      if (!c) {
        console.warn('[anim] missing clip', n)
        continue
      }
      const a = this.rt.clip(c)
      a.play()
      a.setEffectiveWeight(0)
      this.actions.set(n, a)
    }
    // manual-time actions
    for (const n of [CLIPS.land, CLIPS.death]) {
      const a = this.actions.get(n)
      if (a) a.timeScale = 0
    }
  }

  update(dt: number, a: AnimInput): void {
    const frozen = a.frozen
    const tdt = frozen ? 0 : dt
    this.time += tdt

    // ---- base locomotion ----
    const moving = a.speed > 0.15 && a.grounded
    this.idleW += ((moving ? 0 : 1) - this.idleW) * ease(10, tdt)
    this.sprintW += ((a.sprint && moving ? 1 : 0) - this.sprintW) * ease(6, tdt)
    this.airW += ((a.grounded ? 0 : 1) - this.airW) * ease(a.grounded ? 18 : 8, tdt)
    const run = this.act(CLIPS.run)
    const sprint = this.act(CLIPS.sprint)
    if (run) run.timeScale = MathUtils.clamp((a.speed / RUN_STRIDE) * run.getClip().duration, 0.6, 3.2)
    if (sprint) sprint.timeScale = MathUtils.clamp((a.speed / SPRINT_STRIDE) * sprint.getClip().duration, 0.6, 3.2)
    const idle = this.act(CLIPS.idle)
    if (idle) idle.timeScale = 1.15
    this.armedW += ((this.armed ? 1 : 0) - this.armedW) * ease(8, tdt)

    const w = new Map<string, number>()
    const move = 1 - this.idleW
    w.set(CLIPS.idle, this.idleW * (1 - this.armedW))
    w.set(CLIPS.idleArmed, this.idleW * this.armedW)
    w.set(CLIPS.run, move * (1 - this.sprintW))
    w.set(CLIPS.sprint, (w.get(CLIPS.sprint) ?? 0) + move * this.sprintW)
    const over = (name: string, o: number) => {
      if (o <= 0) return
      for (const [k, v] of w) w.set(k, v * (1 - o))
      w.set(name, (w.get(name) ?? 0) + o)
    }
    over(CLIPS.air, this.airW * 0.9)

    // ---- landing ----
    const land = this.act(CLIPS.land)
    if (a.landed > 0) {
      this.squash = Math.max(this.squash, a.landed)
      if (a.landed > 0.25) this.landT = 0
      a.landed = 0 // consumed
    }
    this.landT = Math.min(1, this.landT + tdt * 2.6)
    this.landW = this.landT < 1 ? Math.sin(Math.min(1, this.landT * 1.6) * Math.PI) * 0.8 : 0
    if (land && this.landW > 0 && this.dodgeW < 0.1) {
      land.time = land.getClip().duration * MathUtils.lerp(0.2, 0.55, this.landT)
      over(CLIPS.land, this.landW * (1 - move * 0.5))
    }

    // ---- roll: crouch base (landing clip) + a hand-keyed ball tuck below + flip ----
    this.dodgeW += ((a.dodge >= 0 ? 1 : 0) - this.dodgeW) * ease(a.dodge >= 0 ? 30 : 12, tdt)
    if (this.dodgeW > 0.01 && land) {
      land.time = land.getClip().duration * 0.4
      over(CLIPS.tuck, this.dodgeW)
    }
    const rolling = a.dodge >= 0
    if (this.wasRolling && !rolling) this.squash = Math.max(this.squash, 0.25) // land out of the roll
    this.wasRolling = rolling

    // ---- attacks and charge are hand-keyed (attacks.ts), layered on after the retarget ----
    this.chargeW += ((a.charge > 0 ? 1 : 0) - this.chargeW) * ease(a.charge > 0 ? 14 : 20, tdt)
    if (a.attack) {
      this.lastAttack = a.attack
      this.lastAttackT = a.attackT
    }
    // fast in (the anticipation must read instantly), a bit slower out
    this.attackW += ((a.attack ? 1 : 0) - this.attackW) * ease(a.attack ? 40 : 12, tdt)
    // the legs keep running under an attack started at a sprint
    if (this.attackW > 0.01) over(CLIPS.idle, this.attackW * (moving ? 0.35 : 0.8))

    // ---- the hero falls: the death clip over everything ----
    const dying = (a.dead ?? -1) >= 0
    this.deadW += ((dying ? 1 : 0) - this.deadW) * ease(dying ? 16 : 10, tdt)
    const death = this.act(CLIPS.death)
    if (death && this.deadW > 0.01) {
      death.time = death.getClip().duration * MathUtils.clamp((a.dead ?? 0) / 1.3, 0, 0.999)
      over(CLIPS.death, this.deadW)
    }

    for (const [name, act] of this.actions) act.setEffectiveWeight(w.get(name) ?? 0)
    this.rt.mixer.update(tdt)
    this.rt.apply()
    let hop = 0
    let spin = 0
    let flip = 0
    // ball tuck
    if (this.dodgeW > 0.01) {
      const tuck = this.dodgeW * (rolling ? Math.sin(Math.min(1, a.dodge * 1.2 + 0.15) * Math.PI) * 0.5 + 0.5 : 1)
      this.pose.clear()
      for (const [ch, v] of Object.entries(ROLL_POSE) as Array<[Channel, number]>) this.pose.set(ch, v)
      this.blendPose(tuck)
    }
    // smooth, snappy run (party-game feel): quick light steps, a soft bob, the whole body
    // leaning into speed and banking into turns. Feel over realism: legs stay simple.
    const runAct = this.act(a.sprint ? CLIPS.sprint : CLIPS.run)
    const bodyW = move * (1 - this.airW) * (1 - this.attackW) * (1 - this.dodgeW)
    let lowY = 0
    if (runAct && bodyW > 0.01) {
      const p = (runAct.time / runAct.getClip().duration) * Math.PI * 2
      const s1 = Math.sin(p)
      // calm the clip down: small quick steps, arms tucked, no busy twisting
      for (const b of ['thigh.L', 'thigh.R', 'shin.L', 'shin.R'] as const) this.amp(b, 1 + 0.1 * bodyW)
      for (const b of ['upperArm.L', 'foreArm.L'] as const) this.amp(b, 1 - 0.35 * bodyW)
      this.mulLocal('chest', 0, s1 * 0.06 * bodyW, 0)
      this.mulLocal('head', -0.06 * bodyW, -s1 * 0.04 * bodyW, 0)
      // a soft bounce, one per step, rounded (never a hop)
      lowY = (Math.abs(Math.cos(p)) * 0.022 - 0.012) * bodyW
      const ninja = this.sprintW * bodyW
      if (ninja > 0.01) {
        this.pose.clear()
        for (const [ch, v] of Object.entries(NINJA_ARMS) as Array<[Channel, number]>) this.pose.set(ch, v)
        this.blendPose(ninja * 0.7)
      }
    } else if (bodyW <= 0.01 && this.airW < 0.5 && this.dodgeW < 0.1 && this.attackW < 0.5) {
      // standing: a slightly lower, ready stance
      this.mulLocal('spine', 0.05 * this.armedW, 0, 0)
    }
    if (this.reach > 0.001) {
      this.pose.clear()
      for (const [ch, v] of Object.entries(REACH_POSE) as Array<[Channel, number]>) this.pose.set(ch, v)
      this.blendPose(this.reach * (1 - this.attackW))
    }
    if (this.chargeW > 0.001) {
      const cw = this.chargeW * MathUtils.smoothstep(a.charge || 1, 0, 0.35)
      this.pose.clear()
      for (const [ch, v] of Object.entries(CHARGE_POSE) as Array<[Channel, number]>) this.pose.set(ch, v)
      this.blendPose(cw)
    }
    if (this.attackW > 0.001 && this.lastAttack) {
      const clip = ATTACKS[this.lastAttack]
      const u = Math.min(1, this.lastAttackT / clip.duration)
      this.pose.clear()
      for (const [ch, keys] of Object.entries(clip.tracks) as Array<[Channel, Key[]]>) this.pose.set(ch, sampleTrack(keys, u))
      this.blendPose(this.attackW)
      // big, readable swings: exaggerate the keyed upper body (wider wind-ups, longer follow-through)
      if (!clip.skill) for (const b of SWING_BONES) this.amp(b, 1 + 0.25 * this.attackW)
      const vis = ATTACK_FX[this.lastAttack]
      if (a.attack) {
        if (vis.hop) hop = hopCurve(u, vis.hop[0]) * vis.hop[1]
        spin = this.pose.get('root.rotY') ?? 0
        flip = this.pose.get('root.rotX') ?? 0
        hop += this.pose.get('root.y') ?? 0
      }
    }
    this.weaponHandW = Math.max(this.attackW, this.chargeW)

    // ---- additive layers on our bones ----
    const lean = a.lean * 0.08 - a.skid * 0.25
    if (Math.abs(lean) > 1e-3) this.mulLocal('spine', lean, 0, 0)
    if (frozen) {
      // impact tremble: the frozen frame shivers
      const tr = 0.03
      this.mulLocal('chest', (Math.random() - 0.5) * tr, (Math.random() - 0.5) * tr, 0)
      this.mulLocal('upperArm.R', (Math.random() - 0.5) * tr, 0, (Math.random() - 0.5) * tr)
    }
    if (a.charge >= 1) {
      const tr = 0.03
      this.mulLocal('chest', Math.sin(this.time * 61) * tr, Math.sin(this.time * 47) * tr, 0)
    }

    // ---- root motion ----
    let rotX = 0
    if (a.dodge >= 0) {
      const e = 1 - Math.pow(1 - Math.min(1, a.dodge * 1.1), 2.2)
      rotX = e * Math.PI * 2
    }
    // whole-body lean into speed and acceleration, bank into turns (smoothed)
    const groundW = (1 - this.airW) * (1 - this.dodgeW) * (1 - this.attackW)
    const leanT = (move * (0.12 + 0.1 * this.sprintW) + a.lean * 0.12) * groundW
    const bankT = MathUtils.clamp(-(a.turn ?? 0) * 0.03 * Math.min(1, a.speed / 3), -0.25, 0.25) * groundW
    this.bodyLean += (leanT - this.bodyLean) * ease(14, tdt)
    this.bodyBank += (bankT - this.bodyBank) * ease(12, tdt)
    this.rootOut.rotX = rotX + flip
    this.rootOut.rotY = spin
    this.rootOut.tiltX = this.bodyLean
    this.rootOut.tiltZ = this.bodyBank
    this.squash = Math.max(0, this.squash - tdt * 5)
    const sq = Math.sin(Math.min(1, this.squash) * Math.PI) * 0.08
    const st = MathUtils.clamp(hop, -0.1, 0.3)
    hop = MathUtils.clamp(hop, -0.1, 0.6)
    const ball = rolling ? Math.sin(Math.min(1, a.dodge) * Math.PI) : 0
    this.rootOut.scaleY = 1 - sq + st * 0.2
    this.rootOut.scaleXZ = 1 + sq * 0.4 - st * 0.1
    this.rootOut.y = hop + lowY + ball * 0.05
  }

  /** Slerp each posed bone's local rotation toward the hand-keyed Euler pose (order YXZ). */
  private blendPose(w: number) {
    const per = new Map<BoneName, [number, number, number]>()
    for (const [ch, v] of this.pose) {
      if (ch.startsWith('root.')) continue
      const dot = ch.lastIndexOf('.')
      const bone = ch.slice(0, dot) as BoneName
      const e = per.get(bone) ?? [0, 0, 0]
      e['xyz'.indexOf(ch.slice(dot + 1))] = v
      per.set(bone, e)
    }
    for (const [b, e] of per) {
      this.e.set(e[0], e[1], e[2], 'YXZ')
      this.bones[b].quaternion.slerp(this.q.setFromEuler(this.e), w)
    }
  }

  private act(name: string) {
    return this.actions.get(name)
  }

  /** Scale a bone's current local rotation away from rest (k > 1 exaggerates). */
  private amp(b: BoneName, k: number) {
    const q = this.bones[b].quaternion
    q.copy(this.q.identity().slerp(q, k))
  }

  private mulLocal(b: BoneName, x: number, y: number, z: number) {
    this.e.set(x, y, z, 'YXZ')
    this.bones[b].quaternion.multiply(this.q.setFromEuler(this.e))
  }
}

/** 0 -> 1 at peak -> 0, a quick jump arc. */
function hopCurve(u: number, peak: number) {
  if (u <= 0 || u >= 1) return 0
  return u < peak ? Math.sin((u / peak) * Math.PI * 0.5) : Math.cos(((u - peak) / (1 - peak)) * Math.PI * 0.5) ** 2
}
