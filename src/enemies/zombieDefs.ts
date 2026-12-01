/**
 * The three zombies Jonael made (Tripo): the boy (common, quick-ish), the knight (sword,
 * tougher) and the brute (slow, heavy, hard to throw around).
 */
import type { Box3 } from 'three'
import type { RigSpec } from '../player/autoRig'
import { pub } from '../core/paths'
import type { ShambleStyle } from './zombieAnimator'
import type { PrepRules } from './zombieMesh'
import { BOY_RIG, BRUTE_RIG, KNIGHT_RIG } from './zombieRigs'

export type ZombieKind = 'boy' | 'knight' | 'brute'

export interface ZombieDef {
  kind: ZombieKind
  url: string
  rig: RigSpec
  prep: PrepRules
  /** Standing height in metres (the player is 1.1). */
  height: number
  /** Capsule radius, metres. */
  radius: number
  hp: number
  /** Chase speed, m/s (the player runs 4.5). */
  speed: number
  /** How far knockback throws it (1 = normal, brute shrugs most of it off). */
  knockScale: number
  /** Reach of its swing, metres from its centre. */
  reach: number
  /** Shove given to the player by a blow. */
  force: number
  /** Ground slam: the blow lands as a shockwave of this radius around the impact (brute). */
  slam?: number
  /** Attack timing: duration, and when the blow lands (0..1). */
  attackTime: number
  attackHitAt: number
  style: ShambleStyle
  /** Damage of its blow, in half hearts (the player has 12). */
  damage: number
  /** Screams, then charges headlong at the player (knight). Stuns on contact. */
  charge?: { min: number; max: number; cooldown: number; scream: number; speed: number; time: number; force: number; damage: number; stun: number }
  /** Glowing eyes, in rest model space (height 1): x offset of each eye, y, z, glow size. */
  eyes?: { x: number; y: number; z: number; size: number; color: string }
  /** Hits weaker than this (damage) don't interrupt it: armour and bulk shrug off light cuts. */
  poise?: number
  /** Colour grade of its skin: tint (multiplied after desaturating) and how much grey it loses. */
  grade: { tint: string; desat: number; rim: string }
  /** Below this share of its health it goes berserk: faster, shorter pauses (brute). */
  enrage?: number
  /** A big visible sword sweep (knight): the arc's angle (deg), and how wide the hit is (min cos to the player). */
  sweep?: { deg: number; cone: number; color: [number, number, number] }
  /**
   * A chain of big swings (knight, Mixamo great-sword clips in /assets/anims/knight_combo.glb):
   * each step its own timing, reach and blow; it carries on to the next while you stay close.
   * tilt rolls the red crescent (0 flat, ~1.5 a vertical chop); slam makes the blow a shockwave.
   */
  combo?: Array<{ clip: string; time: number; hitAt: number; reach: number; lunge: number; damage: number; force: number; tilt?: number; arc?: number; slam?: number }>
  /** Mini-boss: its name over a health bar at the top of the screen while you fight it. */
  boss?: string
  /**
   * Grabs the player, hoists them overhead and slams them into the street (brute). chance
   * of picking this over a plain blow when in reach.
   */
  grab?: { reach: number; chance: number; cooldown: number; damage: number; stun: number; time: number }
  /** Hurls a rock at a player who keeps their distance (brute). */
  rock?: { min: number; max: number; cooldown: number; speed: number; force: number; size: number; damage: number; stun: number }
}

export const ZOMBIES: Record<ZombieKind, ZombieDef> = {
  boy: {
    kind: 'boy',
    url: pub('/assets/models/enemies/zombie_boy.glb'),
    rig: BOY_RIG,
    prep: {},
    height: 1.0,
    radius: 0.3,
    hp: 7,
    speed: 2.5,
    knockScale: 1,
    force: 5,
    damage: 1,
    grade: { tint: '#a9c49a', desat: 0.55, rim: '#5dff9a' },
    eyes: { x: 0.06, y: 0.7, z: 0.19, size: 0.06, color: '#9dff6a' },
    reach: 0.95,
    attackTime: 1.1,
    attackHitAt: 0.5,
    style: { walkRate: 0.7, stride: 0.9, reachL: 1.25, reachR: 1.1, hunch: 0.2, sway: 0.16, limp: 1, attackClip: '1H_Melee_Attack_Slice_Diagonal', loco: 1, runAt: 3 },
  },
  knight: {
    kind: 'knight',
    url: pub('/assets/models/enemies/zombie_knight.glb'),
    rig: KNIGHT_RIG,
    prep: {
      // the stone slab it stands on and the pebbles on it
      drop: (b: Box3) => b.max.y < 0.045,
      // the sword fused to the scene: becomes a prop in the right hand
      prop: (b: Box3) => b.max.x < -0.185,
    },
    height: 1.05,
    radius: 0.32,
    hp: 24,
    speed: 2.1,
    // armour: heavy, hard to throw
    knockScale: 0.35,
    force: 8,
    damage: 3,
    poise: 2,
    grade: { tint: '#9aa6c8', desat: 0.6, rim: '#ff5a3a' },
    charge: { min: 3, max: 12, cooldown: 4.5, scream: 0.75, speed: 8.5, time: 1.4, force: 13, damage: 3, stun: 1.1 },
    eyes: { x: 0.075, y: 0.66, z: 0.2, size: 0.09, color: '#ff3a1a' },
    // a big two-handed sweep: a long wind-up you can read, then a wide cut
    reach: 1.7,
    attackTime: 1.65,
    attackHitAt: 0.38,
    sweep: { deg: 220, cone: -0.2, color: [1.0, 0.22, 0.12] },
    // three great-sword blows, like the hero's own chains: a wide diagonal cut, an overhead
    // chop, then a leaping slam that cracks the street
    combo: [
      { clip: 'k1', time: 1.1, hitAt: 0.5, reach: 1.8, lunge: 1.4, damage: 2, force: 7, tilt: 0.55, arc: 200 },
      // the high spin: blade up overhead, then a full turn through everything around him
      { clip: 'k2', time: 1.6, hitAt: 0.55, reach: 2.2, lunge: 1.8, damage: 3, force: 10, tilt: 0.1, arc: 340 },
      { clip: 'k3', time: 1.85, hitAt: 0.6, reach: 2.0, lunge: 3.2, damage: 4, force: 14, slam: 2.6 },
    ],
    style: { walkRate: 0.6, stride: 0.8, reachL: 1.15, reachR: 0, hunch: 0.15, sway: 0.12, limp: -1, attackClip: '2H_Melee_Attack_Slice', loco: 1, runAt: 2.4 },
  },
  brute: {
    kind: 'brute',
    url: pub('/assets/models/enemies/zombie_brute.glb'),
    rig: BRUTE_RIG,
    prep: {},
    height: 1.85,
    radius: 0.6,
    hp: 340,
    speed: 2.3,
    boss: 'The Gravewarden',
    // hunts you down: a bellow, then a thundering sprint along a line you can sidestep
    charge: { min: 4, max: 16, cooldown: 6, scream: 0.9, speed: 9, time: 1.5, force: 15, damage: 3, stun: 1.2 },
    grab: { reach: 2.1, chance: 0.4, cooldown: 7, damage: 4, stun: 1.3, time: 2.1 },
    // mini-boss: barely budges
    knockScale: 0.05,
    force: 15,
    slam: 3.3,
    poise: 4,
    enrage: 0.5,
    grade: { tint: '#b29ac0', desat: 0.5, rim: '#c45cff' },
    eyes: { x: 0.05, y: 0.72, z: 0.17, size: 0.07, color: '#ff2a55' },
    reach: 1.9,
    attackTime: 1.6,
    attackHitAt: 0.52,
    damage: 3,
    rock: { min: 4, max: 15, cooldown: 3.5, speed: 14, force: 11, size: 0.36, damage: 2, stun: 1.4 },
    // long ogre arms hang from its own pose; the human clips only nudge them
    style: { walkRate: 0.5, stride: 1.0, reachL: 0, reachR: 0, hunch: 0.25, sway: 0.06, limp: 1, attackClip: '2H_Melee_Attack_Chop', restPull: 0.75, loll: 0.35, loco: 1, locoArms: false, runAt: 2.6 },
  },
}
