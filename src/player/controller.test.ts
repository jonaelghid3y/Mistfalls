import { describe, expect, it } from 'vitest'
import {
  approachFactor,
  cameraRelative,
  dodgeSpeed,
  facingFromDir,
  rotateToward,
  spendStamina,
  updateStamina,
  wrapAngle,
} from './controller'
import { ADVENTURER } from './characterDef'

const DT = 1 / 60
const T = ADVENTURER.movement

describe('approachFactor', () => {
  it('reaches ~95 % of target in accelTime, independent of step size', () => {
    // a fixed time constant that the step sizes divide evenly (the tuning may be snappier)
    const tau = 0.2
    for (const dt of [1 / 30, 1 / 60, 1 / 144]) {
      let v = 0
      for (let t = 0; t < tau - 1e-9; t += dt) v += (1 - v) * approachFactor(dt, tau)
      expect(v).toBeGreaterThan(0.93)
      expect(v).toBeLessThan(0.97)
    }
  })
})

describe('angles', () => {
  it('wrapAngle stays in [-π, π)', () => {
    expect(wrapAngle(3 * Math.PI)).toBeCloseTo(-Math.PI)
    expect(wrapAngle(-Math.PI / 2)).toBeCloseTo(-Math.PI / 2)
  })
  it('rotateToward takes the short way round and respects max step', () => {
    const a = rotateToward(Math.PI - 0.1, -Math.PI + 0.1, 0.05)
    expect(wrapAngle(a - (Math.PI - 0.05))).toBeCloseTo(0)
    expect(rotateToward(0, 0.01, 1)).toBe(0.01)
  })
})

describe('cameraRelative', () => {
  it('forward goes where the camera looks', () => {
    // yaw 0 looks toward -Z
    const f = cameraRelative({ x: 0, y: 1 }, 0)
    expect(f.x).toBeCloseTo(0)
    expect(f.y).toBeCloseTo(-1)
    // yaw 90° looks toward -X
    const g = cameraRelative({ x: 0, y: 1 }, Math.PI / 2)
    expect(g.x).toBeCloseTo(-1)
    expect(g.y).toBeCloseTo(0)
  })
  it('right is to the right of the camera', () => {
    const r = cameraRelative({ x: 1, y: 0 }, 0)
    expect(r.x).toBeCloseTo(1)
    expect(r.y).toBeCloseTo(0)
  })
  it('facingFromDir matches three.js Y rotation (0 faces +Z)', () => {
    expect(facingFromDir(0, 1)).toBeCloseTo(0)
    expect(facingFromDir(1, 0)).toBeCloseTo(Math.PI / 2)
  })
})

describe('stamina', () => {
  it('drains 20/s while sprinting and regenerates 30/s after 0.8 s', () => {
    const s = { value: 100, sinceUse: 0 }
    for (let i = 0; i < 60; i++) updateStamina(s, T.stamina, true, true, DT)
    expect(s.value).toBeCloseTo(80, 3)
    for (let i = 0; i < 47; i++) updateStamina(s, T.stamina, false, true, DT) // inside the 0.8 s delay
    expect(s.value).toBeCloseTo(80, 3)
    for (let i = 0; i < 30; i++) updateStamina(s, T.stamina, false, true, DT)
    expect(s.value).toBeGreaterThan(93)
  })
  it('cannot sprint when empty or standing still', () => {
    const s = { value: 0, sinceUse: 0 }
    expect(updateStamina(s, T.stamina, true, true, DT)).toBe(false)
    s.value = 50
    expect(updateStamina(s, T.stamina, true, false, DT)).toBe(false)
  })
  it('a roll needs enough stamina', () => {
    const s = { value: 20, sinceUse: 5 }
    expect(spendStamina(s, 25)).toBe(false)
    s.value = 30
    expect(spendStamina(s, 25)).toBe(true)
    expect(s.value).toBe(5)
    expect(s.sinceUse).toBe(0)
  })
})

describe('dodge', () => {
  it('covers the configured distance over the configured duration', () => {
    const { duration, distance } = T.dodge
    let d = 0
    const n = 10000
    for (let i = 0; i < n; i++) d += dodgeSpeed(((i + 0.5) / n) * duration, duration, distance) * (duration / n)
    expect(d).toBeCloseTo(distance, 2)
  })
})
