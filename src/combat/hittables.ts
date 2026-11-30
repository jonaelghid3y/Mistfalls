/**
 * Everything the player's weapon can hit registers here: props now, zombies next.
 * Kept deliberately simple (a sphere per target); the arc test happens in combat.ts.
 */
import type { Vector3 } from 'three'
import type { SurfaceMaterial } from '../core/events'

export interface HitInfo {
  attacker: string
  /** Horizontal unit direction from attacker to target. */
  dirX: number
  dirZ: number
  damage: number
  knockback: number
  lift: number
  heavy: boolean
  hitStopMs: number
  /** A clean cut (R wave, iaido): targets that can be cut in half are. */
  cut?: boolean
}

export interface Hittable {
  id: string
  material: SurfaceMaterial
  /** Collision radius used by the weapon arc. */
  radius: number
  /** Current world position (centre of mass-ish). */
  position(out: Vector3): Vector3
  onHit(hit: HitInfo): void
  alive(): boolean
}

export const hittables = new Map<string, Hittable>()

export function registerHittable(h: Hittable): () => void {
  hittables.set(h.id, h)
  return () => {
    if (hittables.get(h.id) === h) hittables.delete(h.id)
  }
}
