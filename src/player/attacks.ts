/**
 * Attack clips as data: keyframed bone rotations (procedural "animation clips") plus the
 * gameplay timeline from docs/03-teknisk-arkitektur.md §3.6/§3.7.
 *
 * Times are normalised 0..1 over `duration`. Every strike follows the same recipe for feel:
 *   anticipation (ease-out wind-up) -> strike (very fast, ease-in) -> impact (hit-stop) ->
 *   follow-through (overshoot, ease-out) -> recovery (cancellable).
 *
 * Rotation channels are `bone.axis` in radians, Euler order YXZ (X lifts limbs forward,
 * then Y sweeps them horizontally). Model faces +Z, character's left is +X, so on the right
 * arm y < 0 means "out to the right", y > 0 "across the body".
 */
import type { BoneName } from './autoRig'

export type Ease = 'linear' | 'in' | 'out' | 'inOut' | 'snap'
export type Channel = `${BoneName}.${'x' | 'y' | 'z'}` | 'root.y' | 'root.rotY' | 'root.rotX'
/** [time 0..1, value, ease INTO this key] */
export type Key = [number, number, Ease?]

export type AttackId = 'light1' | 'light2' | 'light3' | 'heavy' | 'kick' | 'flyKick' | 'runSlash' | 'iaido' | 'sunder'

export interface AttackClip {
  id: AttackId
  duration: number
  tracks: Partial<Record<Channel, Key[]>>
  /** Active hitbox window (normalised). */
  hitStart: number
  hitEnd: number
  /** From here a buffered light attack chains into `next`. */
  canCombo?: number
  next?: AttackId
  /** From here a roll may cancel the recovery. */
  canCancel: number
  // ---- gameplay ----
  damage: number
  /** Impulse strength (m/s-ish) given to what is hit. */
  knockback: number
  /** Upward share of the knockback. */
  lift: number
  range: number
  /** Total hit arc in degrees, centred on facing. 360 = all round. */
  arc: number
  hitStopMs: number
  trauma: number
  heavy: boolean
  /** Forward lunge: metres travelled between lungeStart and lungeEnd. */
  lunge: number
  lungeStart: number
  lungeEnd: number
  /** Sword trail between these times. */
  trailStart: number
  trailEnd: number
  /** All-round blast: hits everything within this radius (outward) and throws a ground ring. */
  blast?: number
  /** Screen punch when a hit lands: impact frame + white flash, 0..1. */
  impact?: number
  /** Skills (E/R) run their own gameplay in Player; the generic arc test is skipped. */
  skill?: boolean
  /** The crescent of light the cut leaves (see SlashArcs), emitted at `at`. */
  cutArc?: { at: number; tilt: number; dir: 1 | -1; sweep: number; radius: number; life: number; y?: number; sweepTime?: number }
  /** Heavy: a dash before the swing; the streak it leaves runs from start to lungeEnd. */
  dash?: boolean
}

const base = {
  canCancel: 0.6,
  lift: 0.25,
  heavy: false,
  trauma: 0.15,
  hitStopMs: 55,
}

export const ATTACKS: Record<AttackId, AttackClip> = {
  // Horizontal slash, right to left.
  light1: {
    ...base,
    id: 'light1',
    duration: 0.42,
    hitStart: 0.31,
    hitEnd: 0.5,
    canCombo: 0.42,
    next: 'light2',
    canCancel: 0.55,
    damage: 1,
    knockback: 2,
    range: 2.4,
    arc: 170,
    lunge: 1.4,
    lungeStart: 0.22,
    lungeEnd: 0.45,
    trailStart: 0.26,
    trailEnd: 0.6,
    impact: 0.15,
    cutArc: { at: 0.3, tilt: 0.55, dir: 1, sweep: 200, radius: 1.9, life: 0.34, y: 0.15, sweepTime: 0.06 },
    tracks: {
      // the whole body commits: coil away, then snap through and lean into the cut
      'root.rotY': [[0, 0], [0.24, -0.5, 'out'], [0.42, 0.55, 'in'], [0.66, 0.6, 'out'], [1, 0, 'inOut']],
      'root.rotX': [[0, 0], [0.24, -0.06, 'out'], [0.42, 0.2, 'in'], [0.66, 0.16, 'out'], [1, 0, 'inOut']],
      'root.y': [[0, 0], [0.24, 0.02, 'out'], [0.42, -0.05, 'in'], [0.66, -0.04, 'out'], [1, 0, 'inOut']],
      'upperArm.R.x': [[0, -0.35], [0.24, -1.0, 'out'], [0.42, -1.45, 'in'], [0.62, -1.3, 'out'], [1, -0.35, 'inOut']],
      'upperArm.R.y': [[0, 0], [0.24, -1.0, 'out'], [0.42, 1.0, 'in'], [0.62, 1.3, 'out'], [1, 0, 'inOut']],
      'upperArm.R.z': [[0, -0.25], [0.24, -0.9, 'out'], [0.42, -0.45, 'in'], [1, -0.25, 'inOut']],
      'foreArm.R.x': [[0, -0.9], [0.24, -1.4, 'out'], [0.42, -0.15, 'in'], [0.62, -0.35, 'out'], [1, -0.9, 'inOut']],
      'hand.R.z': [[0, 0], [0.24, 0.5, 'out'], [0.42, -0.2, 'in'], [1, 0, 'inOut']],
      'chest.y': [[0, 0], [0.24, -0.6, 'out'], [0.42, 0.55, 'in'], [0.62, 0.7, 'out'], [1, 0, 'inOut']],
      'chest.x': [[0, 0], [0.24, -0.08, 'out'], [0.42, 0.22, 'in'], [1, 0, 'inOut']],
      'hips.y': [[0, 0], [0.24, -0.3, 'out'], [0.42, 0.3, 'in'], [0.62, 0.35, 'out'], [1, 0, 'inOut']],
      'head.y': [[0, 0], [0.24, 0.35, 'out'], [0.42, -0.3, 'in'], [1, 0, 'inOut']],
      'upperArm.L.z': [[0, 0.15], [0.24, 0.5, 'out'], [0.42, 0.7, 'in'], [1, 0.15, 'inOut']],
      'thigh.L.x': [[0, -0.1], [0.42, -0.45, 'in'], [1, -0.1, 'inOut']],
      'shin.L.x': [[0, 0.2], [0.42, 0.5, 'in'], [1, 0.2, 'inOut']],
      'thigh.R.x': [[0, -0.1], [0.42, 0.25, 'in'], [1, -0.1, 'inOut']],
    },
  },
  // Backhand, left to right.
  light2: {
    ...base,
    id: 'light2',
    duration: 0.42,
    hitStart: 0.3,
    hitEnd: 0.5,
    canCombo: 0.42,
    next: 'light3',
    canCancel: 0.55,
    damage: 1,
    knockback: 2,
    range: 2.4,
    arc: 170,
    lunge: 1.4,
    lungeStart: 0.2,
    lungeEnd: 0.45,
    trailStart: 0.24,
    trailEnd: 0.6,
    impact: 0.15,
    cutArc: { at: 0.29, tilt: -0.6, dir: -1, sweep: 200, radius: 1.9, life: 0.34, y: 0.15, sweepTime: 0.06 },
    tracks: {
      'root.rotY': [[0, 0], [0.24, 0.5, 'out'], [0.42, -0.55, 'in'], [0.66, -0.6, 'out'], [1, 0, 'inOut']],
      'root.rotX': [[0, 0], [0.24, -0.06, 'out'], [0.42, 0.2, 'in'], [0.66, 0.16, 'out'], [1, 0, 'inOut']],
      'root.y': [[0, 0], [0.24, 0.02, 'out'], [0.42, -0.05, 'in'], [0.66, -0.04, 'out'], [1, 0, 'inOut']],
      'upperArm.R.x': [[0, -0.35], [0.24, -1.35, 'out'], [0.42, -1.4, 'in'], [0.62, -1.15, 'out'], [1, -0.35, 'inOut']],
      'upperArm.R.y': [[0, 0], [0.24, 1.2, 'out'], [0.42, -0.9, 'in'], [0.62, -1.15, 'out'], [1, 0, 'inOut']],
      'upperArm.R.z': [[0, -0.25], [0.24, -0.15, 'out'], [0.42, -1.0, 'in'], [0.62, -1.1, 'out'], [1, -0.25, 'inOut']],
      'foreArm.R.x': [[0, -0.9], [0.24, -1.7, 'out'], [0.42, -0.2, 'in'], [0.62, -0.3, 'out'], [1, -0.9, 'inOut']],
      'hand.R.z': [[0, 0], [0.24, -0.6, 'out'], [0.42, 0.3, 'in'], [1, 0, 'inOut']],
      'chest.y': [[0, 0], [0.24, 0.65, 'out'], [0.42, -0.55, 'in'], [0.62, -0.75, 'out'], [1, 0, 'inOut']],
      'chest.x': [[0, 0], [0.24, -0.05, 'out'], [0.42, 0.2, 'in'], [1, 0, 'inOut']],
      'hips.y': [[0, 0], [0.24, 0.3, 'out'], [0.42, -0.3, 'in'], [0.62, -0.35, 'out'], [1, 0, 'inOut']],
      'head.y': [[0, 0], [0.24, -0.3, 'out'], [0.42, 0.3, 'in'], [1, 0, 'inOut']],
      'upperArm.L.z': [[0, 0.15], [0.42, 0.6, 'in'], [1, 0.15, 'inOut']],
      'thigh.R.x': [[0, -0.1], [0.42, -0.45, 'in'], [1, -0.1, 'inOut']],
      'shin.R.x': [[0, 0.2], [0.42, 0.5, 'in'], [1, 0.2, 'inOut']],
      'thigh.L.x': [[0, -0.1], [0.42, 0.25, 'in'], [1, -0.1, 'inOut']],
    },
  },
  // Combo finisher: hop into the air, full spinning slash, land in a low pose.
  light3: {
    ...base,
    id: 'light3',
    duration: 0.66,
    hitStart: 0.3,
    hitEnd: 0.56,
    canCancel: 0.74,
    damage: 2,
    knockback: 10,
    lift: 0.5,
    range: 2.8,
    arc: 360,
    hitStopMs: 100,
    blast: 3.0,
    impact: 0.5,
    trauma: 0.32,
    heavy: true,
    lunge: 2.0,
    lungeStart: 0.12,
    lungeEnd: 0.5,
    trailStart: 0.24,
    trailEnd: 0.62,
    cutArc: { at: 0.26, tilt: 0.12, dir: 1, sweep: 360, radius: 2.4, life: 0.42, y: 0.1, sweepTime: 0.2 },
    tracks: {
      'root.rotY': [[0, 0], [0.2, -0.5, 'out'], [0.56, Math.PI * 2, 'inOut'], [1, Math.PI * 2]],
      'root.y': [[0, 0], [0.14, -0.06, 'out'], [0.36, 0.3, 'out'], [0.58, 0, 'in'], [0.7, -0.07, 'out'], [1, 0, 'inOut']],
      'upperArm.R.x': [[0, -0.35], [0.18, -0.9, 'out'], [0.3, -1.55, 'in'], [0.56, -1.5], [0.7, -0.9, 'out'], [1, -0.35, 'inOut']],
      'upperArm.R.y': [[0, 0], [0.18, 1.1, 'out'], [0.3, -1.0, 'in'], [0.56, -1.1], [1, 0, 'inOut']],
      'upperArm.R.z': [[0, -0.25], [0.3, -1.1, 'in'], [0.56, -1.2], [1, -0.25, 'inOut']],
      'foreArm.R.x': [[0, -0.9], [0.18, -1.5, 'out'], [0.3, -0.05, 'in'], [0.56, -0.1], [1, -0.9, 'inOut']],
      'upperArm.L.z': [[0, 0.15], [0.3, 1.2, 'in'], [0.56, 1.2], [1, 0.15, 'inOut']],
      'upperArm.L.x': [[0, 0], [0.3, -0.4], [1, 0, 'inOut']],
      'chest.y': [[0, 0], [0.18, 0.6, 'out'], [0.3, -0.3, 'in'], [1, 0, 'inOut']],
      'chest.x': [[0, 0], [0.14, 0.3, 'out'], [0.36, -0.15, 'out'], [0.62, 0.45, 'in'], [1, 0, 'inOut']],
      'thigh.L.x': [[0, -0.1], [0.14, -0.6, 'out'], [0.36, -1.2, 'out'], [0.6, -0.5, 'in'], [0.72, -0.9, 'out'], [1, -0.1, 'inOut']],
      'shin.L.x': [[0, 0.2], [0.14, 0.8, 'out'], [0.36, 1.6, 'out'], [0.6, 0.6, 'in'], [0.72, 1.1, 'out'], [1, 0.2, 'inOut']],
      'thigh.R.x': [[0, -0.1], [0.14, -0.6, 'out'], [0.36, -0.7, 'out'], [0.6, 0.3, 'in'], [0.72, 0.5, 'out'], [1, -0.1, 'inOut']],
      'shin.R.x': [[0, 0.2], [0.14, 0.8, 'out'], [0.36, 1.5, 'out'], [0.6, 0.4, 'in'], [0.72, 0.8, 'out'], [1, 0.2, 'inOut']],
    },
  },
  // Charged spin: hold right mouse, release: a short dash, then a spin that hits all round.
  heavy: {
    ...base,
    id: 'heavy',
    duration: 0.8,
    hitStart: 0.2,
    hitEnd: 0.6,
    canCancel: 0.78,
    damage: 3,
    knockback: 16,
    lift: 0.55,
    range: 3.0,
    arc: 360,
    hitStopMs: 110,
    blast: 4.6,
    impact: 1,
    trauma: 0.55,
    heavy: true,
    lunge: 3.6,
    lungeStart: 0,
    lungeEnd: 0.27,
    trailStart: 0.2,
    trailEnd: 0.68,
    dash: true,
    cutArc: { at: 0.25, tilt: 0.08, dir: 1, sweep: 360, radius: 3.2, life: 0.5, y: 0.05, sweepTime: 0.24 },
    tracks: {
      // the dash: low, leaning hard into it, blade still held back from the charge
      'root.rotX': [[0, 0.1], [0.08, 0.42, 'out'], [0.22, 0.38], [0.32, 0, 'inOut'], [1, 0]],
      'root.rotY': [[0, 0], [0.26, 0], [0.6, Math.PI * 2, 'out'], [1.0, Math.PI * 2]],
      'upperArm.R.x': [[0, -0.6], [0.26, -0.6], [0.319, -1.5, 'in'], [0.6, -1.5], [1.0, -0.35, 'inOut']],
      'upperArm.R.y': [[0, -1.2], [0.26, -1.2], [0.319, -0.6, 'in'], [0.6, -0.4], [1.0, 0, 'inOut']],
      'upperArm.R.z': [[0, -0.6], [0.26, -0.6], [0.319, -1.25, 'in'], [0.6, -1.2], [1.0, -0.25, 'inOut']],
      'foreArm.R.x': [[0, -0.8], [0.26, -0.8], [0.319, -0.1, 'in'], [0.6, -0.15], [1.0, -0.9, 'inOut']],
      'chest.y': [[0, -0.8], [0.26, -0.8], [0.349, 0.3, 'in'], [0.6, 0.4], [1.0, 0, 'inOut']],
      'chest.x': [[0, 0.25], [0.26, 0.25], [0.349, 0.1], [1.0, 0, 'inOut']],
      'hips.y': [[0, -0.4], [0.26, -0.4], [0.349, 0.2, 'in'], [1.0, 0, 'inOut']],
      'upperArm.L.z': [[0, 0.3], [0.26, 0.3], [0.349, 1.1, 'in'], [0.6, 1.1], [1.0, 0.15, 'inOut']],
      'thigh.L.x': [[0, -0.35], [0.26, -0.35], [0.6, -0.35], [1.0, -0.1, 'inOut']],
      'thigh.R.x': [[0, 0.35], [0.26, 0.35], [0.6, 0.35], [1.0, -0.1, 'inOut']],
      'shin.L.x': [[0, 0.5], [0.26, 0.5], [1.0, 0.2, 'inOut']],
      'shin.R.x': [[0, 0.5], [0.26, 0.5], [1.0, 0.2, 'inOut']],
      'root.y': [[0, -0.06], [0.26, -0.06], [0.408, 0.05, 'out'], [0.6, 0, 'in'], [1.0, 0, 'inOut']],
    },
  },
  // Standing kick (F): chamber the knee high, then a straight push kick that launches.
  kick: {
    ...base,
    id: 'kick',
    duration: 0.5,
    hitStart: 0.3,
    hitEnd: 0.46,
    canCancel: 0.62,
    damage: 1,
    knockback: 14,
    lift: 0.35,
    range: 2.0,
    arc: 100,
    hitStopMs: 110,
    trauma: 0.42,
    heavy: true,
    impact: 0.8,
    lunge: 0.55,
    lungeStart: 0.24,
    lungeEnd: 0.4,
    trailStart: 1,
    trailEnd: 1,
    tracks: {
      'thigh.L.x': [[0, -0.1], [0.22, -1.5, 'out'], [0.32, -1.7, 'in'], [0.56, -1.55, 'out'], [1, -0.1, 'inOut']],
      'shin.L.x': [[0, 0.2], [0.22, 2.0, 'out'], [0.32, 0.0, 'in'], [0.56, 0.15, 'out'], [1, 0.2, 'inOut']],
      'foot.L.x': [[0, 0], [0.22, 0.4, 'out'], [0.32, -0.5, 'in'], [1, 0, 'inOut']],
      'thigh.R.x': [[0, -0.1], [0.22, 0.2, 'out'], [0.32, 0.3, 'in'], [1, -0.1, 'inOut']],
      'shin.R.x': [[0, 0.2], [0.22, 0.5, 'out'], [1, 0.2, 'inOut']],
      'chest.x': [[0, 0], [0.22, 0.25, 'out'], [0.32, -0.45, 'in'], [0.56, -0.35, 'out'], [1, 0, 'inOut']],
      'spine.x': [[0, 0], [0.32, -0.2, 'in'], [1, 0, 'inOut']],
      'chest.y': [[0, 0], [0.22, -0.35, 'out'], [0.32, 0.15, 'in'], [1, 0, 'inOut']],
      'upperArm.L.z': [[0, 0.15], [0.22, 0.4, 'out'], [0.32, 1.1, 'in'], [1, 0.15, 'inOut']],
      'upperArm.L.x': [[0, 0], [0.22, -0.9, 'out'], [0.32, 0.4, 'in'], [1, 0, 'inOut']],
      'upperArm.R.z': [[0, -0.25], [0.32, -1.0, 'in'], [1, -0.25, 'inOut']],
      'upperArm.R.x': [[0, -0.35], [0.32, 0.5, 'in'], [1, -0.35, 'inOut']],
      'root.y': [[0, 0], [0.2, 0.08, 'out'], [0.34, 0.04, 'in'], [1, 0, 'inOut']],
      'root.rotX': [[0, 0], [0.22, 0.1, 'out'], [0.32, -0.45, 'in'], [0.56, -0.38, 'out'], [1, 0, 'inOut']],
    },
  },
  // Running kick (F while running): a leaping flying kick. The whole body lays back in the
  // air so the short legs become a battering ram, kicking foot first.
  flyKick: {
    ...base,
    id: 'flyKick',
    duration: 0.66,
    hitStart: 0.22,
    hitEnd: 0.56,
    canCancel: 0.78,
    damage: 2,
    knockback: 20,
    lift: 0.45,
    range: 2.2,
    arc: 120,
    hitStopMs: 130,
    trauma: 0.55,
    heavy: true,
    impact: 1,
    lunge: 3.8,
    lungeStart: 0.04,
    lungeEnd: 0.56,
    trailStart: 1,
    trailEnd: 1,
    tracks: {
      'root.rotX': [[0, 0], [0.1, 0.2, 'out'], [0.26, -0.95, 'in'], [0.56, -0.85], [0.74, 0.15, 'inOut'], [1, 0, 'inOut']],
      'root.y': [[0, 0], [0.08, -0.06, 'out'], [0.3, 0.45, 'out'], [0.6, 0.05, 'in'], [0.72, -0.06, 'out'], [1, 0, 'inOut']],
      // kicking leg: chambered on take-off, then locked straight out ahead
      'thigh.L.x': [[0, -0.1], [0.12, -1.6, 'out'], [0.26, -1.45, 'in'], [0.56, -1.4], [0.76, -0.1, 'inOut']],
      'shin.L.x': [[0, 0.2], [0.12, 2.2, 'out'], [0.26, 0.0, 'in'], [0.56, 0.05], [0.76, 0.3, 'inOut'], [1, 0.2]],
      'foot.L.x': [[0, 0], [0.26, -0.6, 'in'], [0.76, 0, 'inOut']],
      // trailing leg tucked tight under
      'thigh.R.x': [[0, -0.1], [0.12, -0.4, 'out'], [0.3, -0.9, 'out'], [0.56, -0.8], [0.74, 0.2, 'in'], [1, -0.1, 'inOut']],
      'shin.R.x': [[0, 0.2], [0.3, 2.2, 'out'], [0.56, 2.1], [0.74, 0.6, 'in'], [1, 0.2, 'inOut']],
      // chest curls forward to look down the leg, arms flung back for balance
      'chest.x': [[0, 0.2], [0.26, 0.45, 'in'], [0.56, 0.4], [0.8, 0.1, 'inOut'], [1, 0, 'inOut']],
      'head.x': [[0, 0], [0.26, 0.3, 'in'], [0.56, 0.3], [0.8, 0, 'inOut']],
      'upperArm.L.x': [[0, 0], [0.26, 1.1, 'in'], [0.56, 1.0], [0.85, 0, 'inOut']],
      'upperArm.L.z': [[0, 0.15], [0.26, 0.7, 'in'], [0.85, 0.15, 'inOut']],
      'upperArm.R.x': [[0, -0.35], [0.26, 1.1, 'in'], [0.56, 1.0], [0.85, -0.35, 'inOut']],
      'upperArm.R.z': [[0, -0.25], [0.26, -0.7, 'in'], [0.85, -0.25, 'inOut']],
    },
  },
  // Sprint attack: dashing horizontal cut.
  runSlash: {
    ...base,
    id: 'runSlash',
    duration: 0.5,
    hitStart: 0.2,
    hitEnd: 0.45,
    canCancel: 0.6,
    damage: 2,
    knockback: 6,
    lift: 0.3,
    range: 2.4,
    arc: 160,
    hitStopMs: 75,
    trauma: 0.25,
    heavy: true,
    lunge: 3.0,
    lungeStart: 0,
    lungeEnd: 0.45,
    trailStart: 0.12,
    trailEnd: 0.55,
    cutArc: { at: 0.19, tilt: 0.05, dir: 1, sweep: 220, radius: 2.0, life: 0.32, y: 0.1, sweepTime: 0.08 },
    tracks: {
      'upperArm.R.x': [[0, 0.5], [0.15, -0.6, 'out'], [0.3, -1.45, 'in'], [0.55, -1.3, 'out'], [1, -0.35, 'inOut']],
      'upperArm.R.y': [[0, -0.4], [0.15, -1.1, 'out'], [0.3, 1.1, 'in'], [0.55, 1.3, 'out'], [1, 0, 'inOut']],
      'upperArm.R.z': [[0, -0.3], [0.15, -0.9], [0.3, -0.5, 'in'], [1, -0.25, 'inOut']],
      'foreArm.R.x': [[0, -0.3], [0.15, -1.2], [0.3, -0.1, 'in'], [1, -0.9, 'inOut']],
      'chest.y': [[0, 0], [0.15, -0.6], [0.3, 0.6, 'in'], [0.55, 0.75, 'out'], [1, 0, 'inOut']],
      'chest.x': [[0, 0.35], [0.3, 0.35], [1, 0, 'inOut']],
      'thigh.L.x': [[0, -0.6], [0.3, -0.8, 'in'], [1, -0.1, 'inOut']],
      'shin.L.x': [[0, 0.4], [0.3, 0.6], [1, 0.2, 'inOut']],
      'thigh.R.x': [[0, 0.5], [0.3, 0.6], [1, -0.1, 'inOut']],
      'shin.R.x': [[0, 0.6], [1, 0.2, 'inOut']],
      'root.y': [[0, 0], [0.3, -0.05, 'in'], [1, 0, 'inOut']],
    },
  },
  // E - iaido: low draw stance, a flash dash through everything in front, a held pose,
  // then the sheath click and everything that was passed falls apart (delayed cut).
  iaido: {
    ...base,
    id: 'iaido',
    skill: true,
    duration: 1.0,
    hitStart: 0.78,
    hitEnd: 0.8,
    canCancel: 0.88,
    damage: 6,
    knockback: 6,
    lift: 0.35,
    range: 1.3,
    arc: 360,
    hitStopMs: 130,
    trauma: 0.5,
    heavy: true,
    lunge: 0,
    lungeStart: 0,
    lungeEnd: 0,
    trailStart: 0.28,
    trailEnd: 0.42,
    tracks: {
      'root.y': [[0, 0], [0.26, -0.09, 'out'], [0.3, -0.09], [0.36, -0.05, 'out'], [0.76, -0.06], [0.9, 0, 'inOut']],
      'thigh.L.x': [[0, -0.1], [0.26, -0.95, 'out'], [0.3, -0.95], [0.36, -1.15, 'out'], [0.76, -1.1], [1, -0.1, 'inOut']],
      'shin.L.x': [[0, 0.2], [0.26, 1.35, 'out'], [0.3, 1.35], [0.36, 0.9, 'out'], [0.76, 0.95], [1, 0.2, 'inOut']],
      'thigh.R.x': [[0, -0.1], [0.26, -0.3, 'out'], [0.3, -0.3], [0.36, 0.75, 'out'], [0.76, 0.7], [1, -0.1, 'inOut']],
      'shin.R.x': [[0, 0.2], [0.26, 1.3, 'out'], [0.3, 1.3], [0.36, 0.6, 'out'], [0.76, 0.6], [1, 0.2, 'inOut']],
      'chest.x': [[0, 0], [0.26, 0.55, 'out'], [0.3, 0.55], [0.36, 0.35, 'out'], [0.76, 0.3], [1, 0, 'inOut']],
      'chest.y': [[0, 0], [0.26, -0.7, 'out'], [0.3, -0.75], [0.36, 0.75, 'in'], [0.76, 0.7], [0.84, 0.2, 'out'], [1, 0, 'inOut']],
      'head.x': [[0, 0], [0.26, -0.35, 'out'], [0.36, -0.25], [1, 0, 'inOut']],
      // right hand at the left hip on the hilt, then the draw sweeps it out wide to the right
      'upperArm.R.x': [[0, -0.35], [0.26, -0.45, 'out'], [0.3, -0.45], [0.36, -1.45, 'in'], [0.76, -1.4], [0.84, -0.6, 'out'], [1, -0.35, 'inOut']],
      'upperArm.R.y': [[0, 0], [0.26, 1.15, 'out'], [0.3, 1.2], [0.36, -1.35, 'in'], [0.76, -1.3], [0.84, 0.9, 'snap'], [1, 0, 'inOut']],
      'upperArm.R.z': [[0, -0.25], [0.26, 0.2, 'out'], [0.36, -0.7, 'in'], [0.76, -0.7], [1, -0.25, 'inOut']],
      'foreArm.R.x': [[0, -0.9], [0.26, -1.3, 'out'], [0.3, -1.3], [0.36, -0.05, 'in'], [0.76, -0.1], [0.84, -1.2, 'out'], [1, -0.9, 'inOut']],
      'upperArm.L.x': [[0, 0], [0.26, -0.5, 'out'], [0.36, 0.5, 'in'], [0.76, 0.45], [1, 0, 'inOut']],
      'upperArm.L.y': [[0, 0], [0.26, -0.8, 'out'], [0.36, 0.3, 'in'], [1, 0, 'inOut']],
      'upperArm.L.z': [[0, 0.15], [0.26, 0.1], [0.36, 0.9, 'in'], [0.76, 0.9], [1, 0.15, 'inOut']],
      'foreArm.L.x': [[0, -0.4], [0.26, -1.1, 'out'], [0.36, -0.3, 'in'], [1, -0.4, 'inOut']],
    },
  },
  // R - sunder: a deep coiled stance (time slows), then one huge rising diagonal sweep
  // from low right to high left. A slanted crescent of light flies out in a wide fan and
  // cuts through enemies and houses alike.
  sunder: {
    ...base,
    id: 'sunder',
    skill: true,
    duration: 1.15,
    hitStart: 0.46,
    hitEnd: 0.5,
    canCancel: 0.82,
    damage: 12,
    knockback: 12,
    lift: 0.6,
    range: 3,
    arc: 150,
    hitStopMs: 160,
    trauma: 0.8,
    heavy: true,
    lunge: 1.2,
    lungeStart: 0.4,
    lungeEnd: 0.5,
    trailStart: 0.38,
    trailEnd: 0.62,
    tracks: {
      'root.y': [[0, 0], [0.36, -0.12, 'out'], [0.44, -0.13], [0.5, -0.04, 'in'], [0.82, -0.06], [1, 0, 'inOut']],
      'root.rotY': [[0, 0], [0.36, 0.35, 'out'], [0.44, 0.4], [0.5, -0.35, 'in'], [0.82, -0.3], [1, 0, 'inOut']],
      // legs: wide low stance, weight shifts from back to front foot in the sweep
      'thigh.L.x': [[0, -0.1], [0.36, -1.15, 'out'], [0.44, -1.2], [0.5, -1.0, 'in'], [0.82, -0.95], [1, -0.1, 'inOut']],
      'shin.L.x': [[0, 0.2], [0.36, 1.2, 'out'], [0.5, 0.8, 'in'], [0.82, 0.8], [1, 0.2, 'inOut']],
      'thigh.R.x': [[0, -0.1], [0.36, 0.45, 'out'], [0.44, 0.5], [0.5, 0.7, 'in'], [0.82, 0.65], [1, -0.1, 'inOut']],
      'shin.R.x': [[0, 0.2], [0.36, 0.9, 'out'], [0.5, 0.5, 'in'], [1, 0.2, 'inOut']],
      'thigh.L.z': [[0, 0.05], [0.36, 0.35, 'out'], [0.82, 0.35], [1, 0.05, 'inOut']],
      'thigh.R.z': [[0, -0.05], [0.36, -0.35, 'out'], [0.82, -0.35], [1, -0.05, 'inOut']],
      'chest.x': [[0, 0], [0.36, 0.55, 'out'], [0.44, 0.6], [0.5, -0.25, 'in'], [0.82, -0.2], [1, 0, 'inOut']],
      // coiled far to the right, then the whole torso whips through to the left and up
      'chest.y': [[0, 0], [0.36, -0.95, 'out'], [0.44, -1.0], [0.5, 0.95, 'in'], [0.82, 0.85], [1, 0, 'inOut']],
      'head.y': [[0, 0], [0.36, 0.7, 'out'], [0.5, -0.4, 'in'], [1, 0, 'inOut']],
      'head.x': [[0, 0], [0.36, -0.3, 'out'], [0.5, 0.15, 'in'], [1, 0, 'inOut']],
      // blade low and back on the right...
      'upperArm.R.x': [[0, -0.35], [0.36, 0.55, 'out'], [0.44, 0.6], [0.5, -2.3, 'in'], [0.82, -2.2], [1, -0.35, 'inOut']],
      'upperArm.R.y': [[0, 0], [0.36, -0.7, 'out'], [0.44, -0.75], [0.5, 1.0, 'in'], [0.82, 0.95], [1, 0, 'inOut']],
      'upperArm.R.z': [[0, -0.25], [0.36, -0.7, 'out'], [0.5, -0.5, 'in'], [1, -0.25, 'inOut']],
      // ...to high on the left, arm fully extended
      'foreArm.R.x': [[0, -0.9], [0.36, -0.4, 'out'], [0.5, -0.05, 'in'], [0.82, -0.1], [1, -0.9, 'inOut']],
      'upperArm.L.x': [[0, 0], [0.36, -0.9, 'out'], [0.5, 0.5, 'in'], [0.82, 0.45], [1, 0, 'inOut']],
      'upperArm.L.z': [[0, 0.15], [0.36, -0.1], [0.5, 1.1, 'in'], [0.82, 1.05], [1, 0.15, 'inOut']],
      'foreArm.L.x': [[0, -0.4], [0.36, -1.4, 'out'], [0.5, -0.2, 'in'], [1, -0.4, 'inOut']],
    },
  },
}

/** Charge pose held while the heavy attack is being charged (blended in by charge 0..1). */
export const CHARGE_POSE: Partial<Record<Channel, number>> = {
  'upperArm.R.x': -0.6,
  'upperArm.R.y': -1.2,
  'upperArm.R.z': -0.6,
  'foreArm.R.x': -0.8,
  'chest.y': -0.8,
  'chest.x': 0.25,
  'hips.y': -0.4,
  'upperArm.L.z': 0.3,
  'thigh.L.x': -0.35,
  'thigh.R.x': 0.35,
  'shin.L.x': 0.5,
  'shin.R.x': 0.5,
  'root.y': -0.06,
}

const EASE: Record<Ease, (t: number) => number> = {
  linear: (t) => t,
  in: (t) => t * t * t,
  out: (t) => 1 - Math.pow(1 - t, 3),
  inOut: (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
  snap: (t) => (t < 1 ? 0 : 1),
}

/** Sample a track at normalised time t. */
export function sampleTrack(keys: Key[], t: number): number {
  if (t <= keys[0]![0]) return keys[0]![1]
  for (let i = 1; i < keys.length; i++) {
    const [t1, v1, ease] = keys[i]!
    if (t <= t1) {
      const [t0, v0] = keys[i - 1]!
      const u = (t - t0) / Math.max(1e-6, t1 - t0)
      return v0 + (v1 - v0) * EASE[ease ?? 'inOut'](u)
    }
  }
  return keys[keys.length - 1]![1]
}
