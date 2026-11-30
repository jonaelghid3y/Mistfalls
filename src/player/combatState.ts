import type { AttackId } from './attacks'

/** What the player's sword is doing right now (render rate). Read by trails, HUD and VFX. */
export const combatState = {
  attack: null as AttackId | null,
  /** Normalised clip time 0..1. */
  attackU: 0,
  charge: 0,
}
