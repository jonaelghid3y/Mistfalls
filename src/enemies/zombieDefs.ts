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
    hp: 6,
    speed: 1.5,
    knockScale: 1,
    force: 5,
    damage: 1,
    reach: 0.95,
    attackTime: 1.1,
    attackHitAt: 0.5,
    style: { walkRate: 0.7, stride: 0.9, reachL: 1.25, reachR: 1.1, hunch: 0.2, sway: 0.16, limp: 1, attackClip: '1H_Melee_Attack_Slice_Diagonal' },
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
    hp: 12,
    speed: 1.2,
    // armour: heavy, hard to throw
    knockScale: 0.45,
    force: 6.5,
    damage: 2,
    charge: { min: 3.5, max: 10, cooldown: 7, scream: 0.9, speed: 6.5, time: 1.3, force: 11, damage: 2, stun: 1.0 },
    eyes: { x: 0.075, y: 0.66, z: 0.2, size: 0.09, color: '#ff3a1a' },
    reach: 1.25,
    attackTime: 1.25,
    attackHitAt: 0.52,
    style: { walkRate: 0.6, stride: 0.8, reachL: 1.15, reachR: 0, hunch: 0.15, sway: 0.12, limp: -1, attackClip: '1H_Melee_Attack_Chop' },
  },
  brute: {
    kind: 'brute',
    url: pub('/assets/models/enemies/zombie_brute.glb'),
    rig: BRUTE_RIG,
    prep: {},
    height: 1.85,
    radius: 0.6,
    hp: 60,
    speed: 1.0,
    // mini-boss: barely budges
    knockScale: 0.12,
    force: 13,
    slam: 2.6,
    reach: 1.9,
    attackTime: 1.9,
    attackHitAt: 0.52,
    damage: 2,
    rock: { min: 4, max: 13, cooldown: 5, speed: 12, force: 9, size: 0.32, damage: 2, stun: 1.4 },
    // long ogre arms hang from its own pose; the human clips only nudge them
    style: { walkRate: 0.5, stride: 1.0, reachL: 0, reachR: 0, hunch: 0.1, sway: 0.2, limp: 1, attackClip: '2H_Melee_Attack_Chop', restPull: 0.75, loll: 0.35 },
  },
}
