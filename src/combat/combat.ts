/**
 * Weapon arc test and soft aim assist (docs/01-designdokument.md §7.2, §10).
 */
import { Vector3 } from 'three'
import { hittables, type Hittable } from './hittables'
import { wrapAngle } from '../player/controller'

const tmp = new Vector3()

/** Targets inside `range` (+their radius) and within ±arc/2 of `facing`. */
export function findTargetsInArc(
  origin: Vector3,
  facing: number,
  range: number,
  arcDeg: number,
  out: Hittable[] = [],
): Hittable[] {
  out.length = 0
  const half = (arcDeg * Math.PI) / 360
  for (const h of hittables.values()) {
    if (!h.alive()) continue
    h.position(tmp)
    const dx = tmp.x - origin.x
    const dz = tmp.z - origin.z
    const dy = tmp.y - origin.y
    if (Math.abs(dy) > 1.6) continue
    const d = Math.hypot(dx, dz)
    if (d > range + h.radius) continue
    if (arcDeg < 360 && d > 0.3) {
      // widen the arc for close/large targets so a fat crate at your feet still gets hit
      const extra = Math.atan2(h.radius, Math.max(d, 0.01))
      const ang = Math.abs(wrapAngle(Math.atan2(dx, dz) - facing))
      if (ang > half + extra) continue
    }
    out.push(h)
  }
  return out
}

/**
 * Soft aim assist: the nearest live target within `maxAngleDeg` and `maxDist` of `facing`.
 * Returns the facing toward it, or null.
 */
export function assistFacing(origin: Vector3, facing: number, maxAngleDeg = 60, maxDist = 2.5): number | null {
  let best: number | null = null
  let bestScore = Infinity
  const max = (maxAngleDeg * Math.PI) / 180
  for (const h of hittables.values()) {
    if (!h.alive() || !h.id.startsWith('enemy')) continue
    h.position(tmp)
    const dx = tmp.x - origin.x
    const dz = tmp.z - origin.z
    const d = Math.hypot(dx, dz)
    if (d > maxDist + h.radius) continue
    const a = Math.atan2(dx, dz)
    const diff = Math.abs(wrapAngle(a - facing))
    if (diff > max) continue
    const score = d + diff * 1.5
    if (score < bestScore) {
      bestScore = score
      best = a
    }
  }
  return best
}
