/**
 * Zombie animation: KayKit CC0 clips (walk, idle, hit, death, an attack) retargeted onto the
 * auto-rig, with a shamble layer on top that makes them zombies: a slow, swaying, lurching
 * walk with a dragged foot, a hunched spine, a lolling head and arms reaching for you.
 */
import { MathUtils, Quaternion, Euler, Vector3, type AnimationAction, type AnimationClip, type Bone, type Object3D } from 'three'
import { BONE_NAMES } from '../player/autoRig'
import type { BoneName, RigSpec } from '../player/autoRig'
import { MIXAMO_MAP, MIXAMO_NAMES, Retargeter } from '../player/retarget'

export interface ShambleStyle {
  /** Walk clip playback rate (1 = KayKit's own pace). */
  walkRate: number
  /** Metres per walk cycle at our scale (keeps the feet planted at the chase speed). */
  stride: number
  /** Arms raised forward, radians (0 = hanging). Per side so one can hold a weapon low. */
  reachL: number
  reachR: number
  /** Forward hunch of the spine. */
  hunch: number
  /** Side-to-side lurch amplitude. */
  sway: number
  /** Which foot drags (1 = right, -1 = left). */
  limp: 1 | -1
  attackClip: string
  /**
   * 0..1: pull arms and legs back toward the model's own rest pose (outside attacks). For a
   * body whose proportions the human clips fit badly (the brute's long hanging arms).
   */
  restPull?: number
  /** Head loll amount (1 = full floppy zombie head). */
  loll?: number
  /**
   * The Mixamo zombie walk/run/idle (zombie pack) as the base: 0 off .. 1 full. locoArms
   * false keeps the arms out of it (the brute's long arms hang their own way).
   */
  loco?: number
  locoArms?: boolean
  /** Speed (m/s) at which the walk turns into the run. */
  runAt?: number
}

export interface ZombieAnimIn {
  /** Ground speed, m/s. */
  speed: number
  /** 0..1 through the attack, or -1. */
  attack: number
  /** 0..1 through the hit flinch, or -1. */
  hit: number
  /** Seconds since death (death clip), or -1. */
  dead: number
  /** Knocked down: 0..1 = falling/lying, then 1..2 getting back up; -1 when standing. */
  down: number
  frozen: boolean
  /** 0..1 through a scream (head thrown back, arms flung wide), or -1. */
  roar?: number
  /** A step of a Mixamo combo (knight): which clip, and 0..1 through it; or undefined. */
  combo?: { step: number; u: number }
}

/** Extra Mixamo clips played through their own retargeter (the knight's great-sword combo). */
export interface ComboSource {
  root: Object3D
  clips: AnimationClip[]
}

/** The zombie pack's locomotion (Mixamo, /assets/anims/zombie_moves.glb). */
export interface MoveSource {
  root: Object3D
  clips: AnimationClip[]
}

const CLIP = { idle: 'Idle', walk: 'Walking_A', hit: 'Hit_A', death: 'Death_A' }

const PULL_ARMS: BoneName[] = ['upperArm.L', 'foreArm.L', 'hand.L', 'upperArm.R', 'foreArm.R', 'hand.R']
const PULL_LEGS: BoneName[] = ['thigh.L', 'shin.L', 'foot.L', 'thigh.R', 'shin.R', 'foot.R']

const ease = (k: number, dt: number) => 1 - Math.exp(-k * dt)

export class ZombieAnimator {
  readonly rt: Retargeter
  private readonly actions = new Map<string, AnimationAction>()
  private walkW = 0
  private attackW = 0
  private hitW = 0
  private deadW = 0
  private comboW = 0
  private readonly combo: Retargeter | null = null
  private readonly comboActs: AnimationAction[] = []
  private readonly moves: Retargeter | null = null
  private readonly moveActs = new Map<string, { act: AnimationAction; speed: number }>()
  private runW = 0
  private locoW = 0
  private readonly saved = {} as Record<BoneName, Quaternion>
  private readonly savedHips = new Vector3()
  private time = Math.random() * 10
  private readonly q = new Quaternion()
  private readonly tq = new Quaternion()
  private readonly e = new Euler(0, 0, 0, 'YXZ')
  /** Body sway for the root (applied by the component): side lean and bob. */
  readonly root = { lean: 0, bob: 0 }

  constructor(
    srcRoot: Object3D,
    clips: AnimationClip[],
    private readonly bones: Record<BoneName, Bone>,
    rest: Record<BoneName, Vector3>,
    spec: RigSpec,
    private readonly style: ShambleStyle,
    comboSrc?: ComboSource,
    moveSrc?: MoveSource,
  ) {
    this.rt = new Retargeter(srcRoot, bones, rest, spec)
    for (const b of BONE_NAMES) this.saved[b] = new Quaternion()
    if (moveSrc && style.loco) {
      this.moves = new Retargeter(moveSrc.root, bones, rest, spec, MIXAMO_MAP, MIXAMO_NAMES, this.rt.slotRest)
      // how far each clip carries the body per second at our scale (its hips travel), so the
      // feet stay planted at any chase speed
      const hips = moveSrc.root.getObjectByName('mixamorigHips')
      const ws = hips?.parent ? hips.parent.getWorldScale(new Vector3()).z : 1
      for (const c of moveSrc.clips) {
        const a = this.moves.clip(c)
        a.play()
        a.setEffectiveWeight(0)
        const tr = c.tracks.find((t) => t.name.endsWith('.position') && t.name.includes('Hips'))
        let speed = 0
        if (tr) {
          const v = tr.values
          speed = (Math.abs(v[v.length - 1]! - v[2]!) * ws * this.moves.legScale) / c.duration
        }
        this.moveActs.set(c.name, { act: a, speed })
      }
    }
    if (comboSrc) {
      this.combo = new Retargeter(comboSrc.root, bones, rest, spec, MIXAMO_MAP, MIXAMO_NAMES, this.rt.slotRest)
      for (const c of comboSrc.clips) {
        const a = this.combo.clip(c)
        a.play()
        a.timeScale = 0
        a.setEffectiveWeight(0)
        this.comboActs.push(a)
      }
    }
    for (const n of [CLIP.idle, CLIP.walk, CLIP.hit, CLIP.death, style.attackClip]) {
      const c = clips.find((x) => x.name === n)
      if (!c || this.actions.has(n)) continue
      const a = this.rt.clip(c)
      a.play()
      a.setEffectiveWeight(0)
      this.actions.set(n, a)
    }
    // one-shots are scrubbed by hand
    for (const n of [CLIP.hit, CLIP.death, style.attackClip]) {
      const a = this.actions.get(n)
      if (a) a.timeScale = 0
    }
  }

  update(dt: number, a: ZombieAnimIn): void {
    const tdt = a.frozen ? 0 : dt
    this.time += tdt
    const st = this.style
    const moving = a.speed > 0.1
    this.walkW += ((moving ? 1 : 0) - this.walkW) * ease(5, tdt)
    this.attackW += ((a.attack >= 0 ? 1 : 0) - this.attackW) * ease(a.attack >= 0 ? 18 : 6, tdt)
    this.hitW += ((a.hit >= 0 ? 1 : 0) - this.hitW) * ease(a.hit >= 0 ? 30 : 8, tdt)
    this.comboW += ((a.combo ? 1 : 0) - this.comboW) * ease(a.combo ? 20 : 7, tdt)
    const lying = a.dead >= 0 || a.down >= 0
    this.deadW += ((lying ? 1 : 0) - this.deadW) * ease(lying ? 14 : 6, tdt)

    const walk = this.actions.get(CLIP.walk)
    if (walk) walk.timeScale = moving ? MathUtils.clamp((a.speed / st.stride) * walk.getClip().duration, 0.3, 1.6) : st.walkRate
    const scrub = (name: string, u: number) => {
      const act = this.actions.get(name)
      if (act) act.time = act.getClip().duration * MathUtils.clamp(u, 0, 0.999)
    }
    if (a.attack >= 0) scrub(st.attackClip, a.attack)
    if (a.hit >= 0) scrub(CLIP.hit, 0.1 + a.hit * 0.7)
    if (a.dead >= 0) scrub(CLIP.death, a.dead / 1.6)
    else if (a.down >= 0) scrub(CLIP.death, a.down <= 1 ? 0.25 + a.down * 0.74 : 0.99 - (a.down - 1) * 0.9)

    const w = new Map<string, number>()
    w.set(CLIP.idle, 1 - this.walkW)
    w.set(CLIP.walk, this.walkW)
    const over = (name: string, o: number) => {
      if (o <= 0) return
      for (const [k, v] of w) w.set(k, v * (1 - o))
      w.set(name, (w.get(name) ?? 0) + o)
    }
    over(st.attackClip, this.attackW)
    over(CLIP.hit, this.hitW * 0.85)
    over(CLIP.death, this.deadW)
    // the zombie pack's walk/run/idle as the base, faded out under attacks, flinches and falls
    const lw = this.moves ? (st.loco ?? 0) * (1 - this.attackW) * (1 - this.hitW) * (1 - this.deadW) * (1 - this.comboW) : 0
    this.locoW = lw
    // fully covered by the pack's walk (and no arms of its own to keep): skip the KayKit pass
    const covered = lw > 0.995 && st.locoArms !== false
    for (const [name, act] of this.actions) act.setEffectiveWeight(w.get(name) ?? 0)
    if (!covered) {
      this.rt.mixer.update(tdt)
      this.rt.apply()
    }
    const pull = covered ? 0 : (st.restPull ?? 0) * (1 - this.deadW)
    if (pull > 0) {
      const armPull = pull * (1 - this.attackW)
      for (const b of PULL_ARMS) this.bones[b].quaternion.slerp(this.q.identity(), armPull)
      for (const b of PULL_LEGS) this.bones[b].quaternion.slerp(this.q.identity(), pull * 0.6)
      this.rt.settleHips(pull)
    }
    if (this.moves && lw > 0.01) {
      const running = a.speed > (st.runAt ?? 3)
      this.runW += ((running ? 1 : 0) - this.runW) * ease(6, tdt)
      const walk = this.moveActs.get('walk')
      const run = this.moveActs.get('run')
      const idle = this.moveActs.get('idle')
      if (idle) idle.act.setEffectiveWeight(1 - this.walkW)
      if (walk) {
        walk.act.setEffectiveWeight(this.walkW * (1 - this.runW))
        walk.act.timeScale = walk.speed > 0 ? MathUtils.clamp(a.speed / walk.speed, 0.5, 3) : 1
      }
      if (run) {
        run.act.setEffectiveWeight(this.walkW * this.runW)
        run.act.timeScale = run.speed > 0 ? MathUtils.clamp(a.speed / run.speed, 0.5, 1.8) : 1
      }
      for (const b of BONE_NAMES) this.saved[b].copy(this.bones[b].quaternion)
      this.savedHips.copy(this.bones.hips.position)
      this.moves.mixer.update(tdt)
      this.moves.apply()
      const keepArms = st.locoArms === false
      for (const b of BONE_NAMES) {
        if (keepArms && PULL_ARMS.includes(b)) this.bones[b].quaternion.copy(this.saved[b])
        else {
          // (take the new pose before putting the old one back)
          this.tq.copy(this.bones[b].quaternion)
          this.bones[b].quaternion.copy(this.saved[b]).slerp(this.tq, lw)
        }
      }
      const hy = this.bones.hips.position.y
      this.bones.hips.position.copy(this.savedHips)
      this.bones.hips.position.y = MathUtils.lerp(this.savedHips.y, hy, lw)
    }

    // the combo: the Mixamo swing laid over everything else
    if (this.combo && this.comboW > 0.01) {
      for (const b of BONE_NAMES) this.saved[b].copy(this.bones[b].quaternion)
      this.savedHips.copy(this.bones.hips.position)
      if (a.combo) {
        this.comboActs.forEach((act, i) => {
          act.setEffectiveWeight(i === a.combo!.step ? 1 : 0)
          if (i === a.combo!.step) act.time = act.getClip().duration * MathUtils.clamp(a.combo!.u, 0, 0.999)
        })
      }
      this.combo.mixer.update(0)
      this.combo.apply()
      const w = this.comboW * (1 - this.deadW)
      for (const b of BONE_NAMES) {
          // (take the new pose before putting the old one back)
          this.tq.copy(this.bones[b].quaternion)
          this.bones[b].quaternion.copy(this.saved[b]).slerp(this.tq, w)
        }
      // keep the zombie's own footing: only the clip's crouch and rise, no sliding
      const hy = this.bones.hips.position.y
      this.bones.hips.position.copy(this.savedHips)
      this.bones.hips.position.y = MathUtils.lerp(this.savedHips.y, hy, w)
    }

    // ---- the shamble layer (fades out while lying, attacking or flinching) ----
    // (the pack's walk already shambles: only a touch of ours on top of it)
    const sh = (1 - this.deadW) * (1 - this.attackW * 0.8) * (1 - this.hitW * 0.6) * (1 - this.comboW * 0.92) * (1 - this.locoW * 0.8)
    if (sh < 0.01) {
      this.root.lean = 0
      this.root.bob = 0
      return
    }
    const cyc = walk ? (walk.time / walk.getClip().duration) * Math.PI * 2 : this.time * 2
    const s1 = Math.sin(cyc)
    const mw = this.walkW * sh
    // the lurch: lean over the planted leg, a heavy dip on the dragged one
    this.root.lean = s1 * st.sway * (0.4 + 0.6 * mw)
    this.root.bob = -Math.max(0, st.limp * s1) * 0.035 * mw
    this.mul('spine', st.hunch * sh, 0, s1 * st.sway * 0.6 * sh)
    this.mul('chest', 0.05 * sh, Math.sin(cyc + 0.6) * 0.12 * sh, 0)
    // head lolls and wobbles, slower than the steps
    const ll = sh * (st.loll ?? 1)
    this.mul('head', 0.15 * ll + Math.sin(this.time * 1.3) * 0.08 * ll, Math.sin(this.time * 0.9) * 0.18 * ll, 0.22 * ll + Math.sin(this.time * 1.7) * 0.1 * ll)
    // arms reach for you, swaying out of step
    const reach = (b: BoneName, r: number, side: number) => {
      if (r <= 0) return
      this.bones[b].quaternion.slerp(this.q.setFromEuler(this.e.set(-r, side * 0.15, side * 0.25, 'YXZ')), 0.85 * sh)
      this.mul(b, Math.sin(cyc + side) * 0.12 * sh, 0, 0)
    }
    reach('upperArm.L', st.reachL, 1)
    reach('upperArm.R', st.reachR, -1)
    const roar = a.roar !== undefined && a.roar >= 0 ? Math.sin(Math.min(1, a.roar / 0.85) * Math.PI * 0.5) * (1 - Math.max(0, (a.roar - 0.85) / 0.15)) : 0
    if (roar > 0) {
      // the scream: rear up, head thrown back and shaking, arms flung wide
      const shake = Math.sin(this.time * 55) * 0.06 * roar
      this.mul('chest', -0.3 * roar, 0, 0)
      this.mul('head', -0.6 * roar + shake, shake, 0)
      this.mul('upperArm.L', -0.3 * roar, 0, 0.9 * roar)
      this.mul('upperArm.R', -0.3 * roar, 0, -0.9 * roar)
    }
    if (st.reachL > 0) this.mul('foreArm.L', -0.25 * sh, 0, 0)
    if (st.reachR > 0) this.mul('foreArm.R', -0.25 * sh, 0, 0)
    // the dragged foot: that leg barely lifts, toe scrapes the street
    const drag = st.limp > 0 ? 'R' : 'L'
    const q = this.bones[`thigh.${drag}`].quaternion
    q.copy(this.q.identity().slerp(q, 1 - 0.55 * mw))
    this.mul(`foot.${drag}`, 0.45 * mw, 0, 0)
    this.mul(`thigh.${drag}`, 0, st.limp * -0.15 * mw, 0)
  }

  /** The right hand's model rotation and its weapon socket, from whichever animation leads. */
  handSlot(): { hand: Quaternion; slot: Quaternion } {
    const r = this.combo && this.comboW > 0.5 ? this.combo : this.moves && this.locoW > 0.5 ? this.moves : this.rt
    return { hand: r.model['hand.R'], slot: r.handSlotR }
  }

  private mul(b: BoneName, x: number, y: number, z: number) {
    this.e.set(x, y, z, 'YXZ')
    this.bones[b].quaternion.multiply(this.q.setFromEuler(this.e))
  }
}
