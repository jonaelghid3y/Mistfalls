/**
 * One shared particle pool (instanced boxes): wood splinters, stone chips, sparks, dark blood.
 * Spawned from gameplay events; simulated at render rate (cheap, purely visual).
 */
import { Color, Vector3 } from 'three'
import type { SurfaceMaterial } from '../core/events'

export const MAX_PARTICLES = 900

export interface Particle {
  pos: Vector3
  vel: Vector3
  rot: Vector3
  spin: Vector3
  size: number
  life: number
  maxLife: number
  color: Color
  /** 0 = solid chip (bounces), 1 = glowing spark, 2 = liquid (sticks, flattens). */
  kind: 0 | 1 | 2
  gravity: number
  floor: number
  alive: boolean
}

export const particles: Particle[] = Array.from({ length: MAX_PARTICLES }, () => ({
  pos: new Vector3(),
  vel: new Vector3(),
  rot: new Vector3(),
  spin: new Vector3(),
  size: 0.05,
  life: 0,
  maxLife: 1,
  color: new Color(),
  kind: 0,
  gravity: 9.8,
  floor: 0,
  alive: false,
}))

let cursor = 0
function take(): Particle {
  for (let i = 0; i < MAX_PARTICLES; i++) {
    const p = particles[(cursor + i) % MAX_PARTICLES]!
    if (!p.alive) {
      cursor = (cursor + i + 1) % MAX_PARTICLES
      return p
    }
  }
  // pool full: recycle the oldest slot
  const p = particles[cursor]!
  cursor = (cursor + 1) % MAX_PARTICLES
  return p
}

const PALETTE: Record<string, string[]> = {
  wood: ['#6b4a2b', '#8a623a', '#a77d4d', '#4e331c'],
  stone: ['#6f6a66', '#8b857f', '#57524e'],
  metal: ['#ffd27a', '#fff2c0', '#ff9a3c'],
  glass: ['#cfe8ff', '#9cc8ee', '#ffffff'],
  crystal: ['#b9a0ff', '#e0d4ff'],
  flesh: ['#24400c', '#335a12', '#182c08', '#3f6a16'], // sickly green zombie blood
}

const rnd = (a: number, b: number) => a + Math.random() * (b - a)

/** Burst of debris at `point`, thrown along `dir` (unit, horizontal) and up. */
export function burst(material: SurfaceMaterial, point: Vector3, dirX: number, dirZ: number, heavy: boolean, floor: number) {
  const pal = PALETTE[material] ?? PALETTE.stone!
  const isBlood = material === 'flesh'
  if (isBlood) return bleed(point, dirX, dirZ, heavy, floor)
  const n = heavy ? 26 : 14
  for (let i = 0; i < n; i++) {
    const p = take()
    p.alive = true
    p.pos.copy(point)
    const sp = rnd(1.5, heavy ? 6 : 4.2)
    const sx = rnd(-0.6, 0.6)
    const sz = rnd(-0.6, 0.6)
    p.vel.set((dirX + sx) * sp, rnd(1.2, heavy ? 5.5 : 4), (dirZ + sz) * sp)
    p.rot.set(rnd(0, 6), rnd(0, 6), rnd(0, 6))
    p.spin.set(rnd(-15, 15), rnd(-15, 15), rnd(-15, 15))
    p.color.set(pal[(Math.random() * pal.length) | 0]!)
    p.kind = isBlood ? 2 : 0
    p.size = isBlood ? rnd(0.03, 0.07) : rnd(0.03, material === 'wood' ? 0.1 : 0.07)
    p.maxLife = p.life = isBlood ? rnd(2.5, 4) : rnd(1.2, 2.2)
    p.gravity = 14
    p.floor = floor
  }
  // a few hot sparks on hard surfaces
  if (material === 'metal' || material === 'stone') {
    for (let i = 0; i < (heavy ? 10 : 5); i++) {
      const p = take()
      p.alive = true
      p.pos.copy(point)
      const sp = rnd(3, 8)
      p.vel.set((dirX + rnd(-0.9, 0.9)) * sp, rnd(1, 4), (dirZ + rnd(-0.9, 0.9)) * sp)
      p.rot.set(0, 0, 0)
      p.spin.set(0, 0, 0)
      p.color.set(PALETTE.metal![(Math.random() * 3) | 0]!)
      p.kind = 1
      p.size = rnd(0.015, 0.03)
      p.maxLife = p.life = rnd(0.2, 0.45)
      p.gravity = 9
      p.floor = floor
    }
  }
}

/**
 * Dark zombie blood: a spray of glossy droplets (fine mist plus a few heavy blobs) that
 * stretch along their flight and splat flat on the street, where they linger as stains.
 */
export function bleed(point: Vector3, dirX: number, dirZ: number, heavy: boolean, floor: number) {
  const pal = PALETTE.flesh!
  const n = heavy ? 34 : 20
  for (let i = 0; i < n; i++) {
    const p = take()
    p.alive = true
    p.pos.copy(point)
    const blob = i < 4
    const sp = blob ? rnd(1, 3) : rnd(2, heavy ? 7 : 5)
    p.vel.set((dirX + rnd(-0.5, 0.5)) * sp, rnd(0.8, heavy ? 4.5 : 3.2), (dirZ + rnd(-0.5, 0.5)) * sp)
    p.rot.set(0, rnd(0, 6), 0)
    p.spin.set(0, 0, 0)
    p.color.set(pal[(Math.random() * pal.length) | 0]!)
    p.kind = 2
    p.size = blob ? rnd(0.05, 0.08) : rnd(0.012, 0.035)
    p.maxLife = p.life = rnd(5, 8)
    p.gravity = 15
    p.floor = floor
  }
}

const DIRT = ['#3b2a1c', '#4f3824', '#2a1d12', '#5d4a3a', '#6f6a66']

/**
 * Earth bursting up where something digs out of the ground: clods and cobble chips thrown
 * up and out in a ring round `center`.
 */
export function eruptDirt(center: Vector3, radius: number, floor: number) {
  const n = 46
  for (let i = 0; i < n; i++) {
    const p = take()
    p.alive = true
    const a = rnd(0, Math.PI * 2)
    const r = rnd(0, radius * 0.6)
    p.pos.set(center.x + Math.sin(a) * r, floor + 0.05, center.z + Math.cos(a) * r)
    const out = rnd(0.8, 3.2)
    p.vel.set(Math.sin(a) * out, rnd(3, 7.5), Math.cos(a) * out)
    p.rot.set(rnd(0, 6), rnd(0, 6), rnd(0, 6))
    p.spin.set(rnd(-12, 12), rnd(-12, 12), rnd(-12, 12))
    p.color.set(DIRT[(Math.random() * DIRT.length) | 0]!)
    p.kind = 0
    p.size = i < 10 ? rnd(0.07, 0.14) : rnd(0.025, 0.06)
    p.maxLife = p.life = rnd(1.6, 3)
    p.gravity = 16
    p.floor = floor
  }
}

/** Large chunks when an object breaks apart. */
export function shatter(material: SurfaceMaterial, center: Vector3, size: number, floor: number) {
  const pal = PALETTE[material] ?? PALETTE.stone!
  const n = Math.round(18 + size * 30)
  for (let i = 0; i < n; i++) {
    const p = take()
    p.alive = true
    p.pos.set(center.x + rnd(-size, size) * 0.5, center.y + rnd(-size, size) * 0.5, center.z + rnd(-size, size) * 0.5)
    p.vel.set(rnd(-3, 3), rnd(2, 6), rnd(-3, 3))
    p.rot.set(rnd(0, 6), rnd(0, 6), rnd(0, 6))
    p.spin.set(rnd(-12, 12), rnd(-12, 12), rnd(-12, 12))
    p.color.set(pal[(Math.random() * pal.length) | 0]!)
    p.kind = 0
    p.size = rnd(0.05, 0.16) * Math.max(0.6, size)
    p.maxLife = p.life = rnd(2.5, 4)
    p.gravity = 16
    p.floor = floor
  }
}

/** Advance the simulation. */
export function stepParticles(dt: number) {
  for (const p of particles) {
    if (!p.alive) continue
    p.life -= dt
    if (p.life <= 0) {
      p.alive = false
      continue
    }
    p.vel.y -= p.gravity * dt
    const drag = p.kind === 1 ? 0.5 : 0.15
    p.vel.multiplyScalar(1 - drag * dt)
    p.pos.addScaledVector(p.vel, dt)
    p.rot.addScaledVector(p.spin, dt)
    if (p.pos.y < p.floor + p.size * 0.3) {
      p.pos.y = p.floor + p.size * 0.3
      if (p.kind === 2) {
        // blood sticks to the ground as a flat drop
        p.vel.set(0, 0, 0)
        p.spin.set(0, 0, 0)
        p.rot.set(0, p.rot.y, 0)
      } else if (p.kind === 1) {
        p.life = Math.min(p.life, 0.05)
      } else {
        p.vel.y = -p.vel.y * 0.3
        p.vel.x *= 0.55
        p.vel.z *= 0.55
        p.spin.multiplyScalar(0.5)
        if (Math.abs(p.vel.y) < 0.4) {
          p.vel.y = 0
          p.spin.set(0, 0, 0)
        }
      }
    }
  }
}
