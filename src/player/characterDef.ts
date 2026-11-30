/**
 * A playable character is data: collider size, movement feel and which visual to use.
 * The player code never hardcodes a model, so a second character is a new entry here
 * (docs/01-designdokument.md §15.1).
 */
import type { MovementTuning } from './controller'
import type { RigSpec } from './autoRig'
import type { WeaponDef } from './CharacterModel'
import { WANDERER_RIG } from './rigSpecs'
import { pub } from '../core/paths'
import { PROC_KATANA } from './proceduralKatana'

export type CharacterVisual =
  | { kind: 'placeholder'; color: string }
  | { kind: 'autorig'; url: string; rig: RigSpec; weapon?: WeaponDef }

export interface CharacterDef {
  id: string
  name: string
  /** Total capsule height in metres (chibi player is 1.1 m). */
  height: number
  radius: number
  stepHeight: number
  maxSlopeDeg: number
  movement: MovementTuning
  visual: CharacterVisual
}

/** Humanoid animation clips (KayKit Adventurers, CC0), retargeted onto the auto-rig. */
export const ANIM_URL = pub('/assets/anims/kaykit_humanoid.glb')

export const KATANA: WeaponDef = {
  // placeholder built in code until the final sword arrives (old glb: weapon_katana.glb)
  procedural: true,
  node: 'sword',
  grip: PROC_KATANA.grip,
  tip: PROC_KATANA.tip,
  base: PROC_KATANA.base,
  mouth: PROC_KATANA.mouth,
  slide: [0, 0, 0],
  sheathScale: [1, 1, 1],
  scale: 1.25,
  rotation: [-0.35, Math.PI, 0],
}

const MOVEMENT: MovementTuning = {
  runSpeed: 4.5,
  sprintSpeed: 6.5,
  accelTime: 0.07,
  decelTime: 0.09,
  turnRate: 1260,
  pivotAngle: 175,
  gravity: 28,
  maxFallSpeed: 22,
  stamina: { max: 100, sprintDrain: 20, regen: 30, regenDelay: 0.8 },
  dodge: { duration: 0.45, distance: 3.5, iFrames: 0.25, cost: 25, recover: 0.12 },
}

/** Jonael's first character: hooded wanderer with a katana (Tripo, auto-rigged at runtime). */
export const WANDERER: CharacterDef = {
  id: 'wanderer',
  name: 'Wanderer',
  height: 1.1,
  radius: 0.35,
  stepHeight: 0.3,
  maxSlopeDeg: 45,
  movement: MOVEMENT,
  visual: {
    kind: 'autorig',
    url: pub('/assets/models/characters/player_wanderer.glb'),
    rig: WANDERER_RIG,
    weapon: KATANA,
  },
}

/** Procedural stand-in, kept for testing without assets. */
export const ADVENTURER: CharacterDef = {
  ...WANDERER,
  id: 'adventurer',
  name: 'Adventurer',
  visual: { kind: 'placeholder', color: '#2f5d46' },
}
