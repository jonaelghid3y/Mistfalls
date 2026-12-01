/**
 * The three sword skills (E / Q / R): tuning, cooldowns and the pure target queries.
 *   E  iaido   low draw stance, flash dash through a line of enemies, delayed cut
 *   Q  blink   teleport from enemy to enemy, one strike each
 *   R  sunder  leap, flip, overhead slam: a slash wave that cuts through houses
 */
import type { Vector3 } from 'three'
import { hittables, type Hittable } from './hittables'
import { wrapAngle } from '../player/controller'

export type SkillId = 'iaido' | 'blink' | 'sunder'

export const SKILLS = {
  iaido: { cooldown: 8, distance: 6.5, width: 1.1, dashStart: 0.3, dashEnd: 0.36, cutAt: 0.78 },
  blink: { cooldown: 12, maxTargets: 6, minStrikes: 5, range: 11, hop: 7, step: 0.17, boomAt: 0.3, finish: 0.62, damage: 2 },
  sunder: { cooldown: 9, slamAt: 0.47, tilt: 0.22, speed: 26, range: 24, halfAngle: (55 * Math.PI) / 180 },
} as const

/** Seconds left per skill (HUD reads this). */
export const skillCooldown: Record<SkillId, number> = { iaido: 0, blink: 0, sunder: 0 }

/**
 * The ultimate (R) is not on a timer: it charges from fighting. Every blow you land (and a
 * little from every blow you take) fills the meter; full, Sunder is ready.
 */
export const ult = { meter: 0 }
/** Damage that fills the meter from empty. */
export const ULT_FILL = 100
export function addUlt(damage: number) {
  ult.meter = Math.min(1, ult.meter + damage / ULT_FILL)
}

export function tickCooldowns(dt: number) {
  for (const k of Object.keys(skillCooldown) as SkillId[]) skillCooldown[k] = Math.max(0, skillCooldown[k] - dt)
}

const tp = { x: 0, y: 0, z: 0, set(x: number, y: number, z: number) { this.x = x; this.y = y; this.z = z; return this } }

/** Distance from point (px,pz) to segment a-b in the ground plane, and the segment param t. */
export function segDist(ax: number, az: number, bx: number, bz: number, px: number, pz: number) {
  const dx = bx - ax
  const dz = bz - az
  const l2 = dx * dx + dz * dz
  const t = l2 > 1e-9 ? Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / l2)) : 0
  return { d: Math.hypot(ax + dx * t - px, az + dz * t - pz), t }
}

/** Live targets whose sphere touches the swept capsule a-b of half-width `width`. */
export function segmentTargets(a: Vector3, b: Vector3, width: number, out: Hittable[] = []): Hittable[] {
  out.length = 0
  for (const h of hittables.values()) {
    if (!h.alive()) continue
    h.position(tp as unknown as Vector3)
    if (Math.abs(tp.y - (a.y + b.y) / 2) > 2) continue
    if (segDist(a.x, a.z, b.x, b.z, tp.x, tp.z).d <= width + h.radius) out.push(h)
  }
  return out
}

/**
 * Blink chain: greedy nearest-next over enemies only (never props). The first target must be
 * roughly ahead (±110°) and in range; each next one within `hop` metres of the previous.
 */
export function blinkChain(
  origin: Vector3,
  facing: number,
  max: number,
  range: number,
  hop: number,
  out: Hittable[] = [],
): Hittable[] {
  out.length = 0
  const pool = [...hittables.values()].filter((h) => h.alive() && h.id.startsWith('enemy'))
  const used = new Set<string>()
  let cx = origin.x
  let cz = origin.z
  for (let i = 0; i < max; i++) {
    let best: Hittable | null = null
    let bestScore = Infinity
    for (const h of pool) {
      if (used.has(h.id)) continue
      h.position(tp as unknown as Vector3)
      if (Math.abs(tp.y - origin.y) > 2.5) continue
      const d = Math.hypot(tp.x - cx, tp.z - cz)
      if (d > (i === 0 ? range : hop)) continue
      if (i === 0) {
        const ang = Math.abs(wrapAngle(Math.atan2(tp.x - cx, tp.z - cz) - facing))
        if (ang > (110 * Math.PI) / 180) continue
      }
      const score = d
      if (score < bestScore) {
        bestScore = score
        best = h
      }
    }
    if (!best) break
    used.add(best.id)
    out.push(best)
    best.position(tp as unknown as Vector3)
    cx = tp.x
    cz = tp.z
  }
  return out
}

// dev aid: headless tests can fill the ultimate
if (import.meta.env.DEV) Object.assign(window, { __ult: ult })
