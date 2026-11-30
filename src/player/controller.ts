/**
 * Pure movement math for the player. No three.js, no Rapier: easy to unit test and tune.
 * Values come from docs/01-designdokument.md §6.1 and live in a CharacterDef so a second
 * playable character can have its own feel.
 */

export interface MovementTuning {
  runSpeed: number
  sprintSpeed: number
  /** Seconds to reach ~95 % of target speed from standstill. */
  accelTime: number
  /** Seconds to stop from full speed (~95 %). A bit longer than accel reads as weight. */
  decelTime: number
  /** Turn rate when changing direction while moving, deg/s. */
  turnRate: number
  /** Turn sharper than this (deg) at speed triggers a quick pivot instead of a wide arc. */
  pivotAngle: number
  gravity: number
  maxFallSpeed: number
  stamina: {
    max: number
    sprintDrain: number
    regen: number
    regenDelay: number
  }
  dodge: {
    duration: number
    distance: number
    iFrames: number
    cost: number
    /** Last part of the roll during which a new action may cancel it. */
    recover: number
  }
}

export interface Vec2 {
  x: number
  y: number
}

/** Frame-rate independent exponential approach. Reaches ~95 % of the way in `time95` seconds. */
export function approachFactor(dt: number, time95: number): number {
  if (time95 <= 0) return 1
  return 1 - Math.exp((-3 * dt) / time95)
}

export function wrapAngle(a: number): number {
  a = (a + Math.PI) % (Math.PI * 2)
  if (a < 0) a += Math.PI * 2
  return a - Math.PI
}

/** Rotate `current` toward `target` (radians) by at most `maxStep`. */
export function rotateToward(current: number, target: number, maxStep: number): number {
  const diff = wrapAngle(target - current)
  if (Math.abs(diff) <= maxStep) return target
  return wrapAngle(current + Math.sign(diff) * maxStep)
}

/**
 * Turn input (x = right, y = forward) into a world-space direction relative to the camera.
 * Camera yaw 0 looks toward -Z.
 */
export function cameraRelative(input: Vec2, cameraYaw: number, out: Vec2 = { x: 0, y: 0 }): Vec2 {
  const s = Math.sin(cameraYaw)
  const c = Math.cos(cameraYaw)
  // right = (c, -s), forward = (-s, -c) in (x, z)
  out.x = c * input.x - s * input.y
  out.y = -s * input.x - c * input.y
  return out
}

/** Facing angle (radians, Y rotation) for a world-space (x, z) direction. */
export function facingFromDir(x: number, z: number): number {
  return Math.atan2(x, z)
}

export interface StaminaState {
  value: number
  sinceUse: number
}

/** Update stamina. Returns true if sprinting is allowed this step. */
export function updateStamina(
  s: StaminaState,
  tuning: MovementTuning['stamina'],
  wantsSprint: boolean,
  moving: boolean,
  dt: number,
): boolean {
  const canSprint = wantsSprint && moving && s.value > 0
  if (canSprint) {
    s.value = Math.max(0, s.value - tuning.sprintDrain * dt)
    s.sinceUse = 0
  } else {
    s.sinceUse += dt
    if (s.sinceUse >= tuning.regenDelay) s.value = Math.min(tuning.max, s.value + tuning.regen * dt)
  }
  return canSprint
}

export function spendStamina(s: StaminaState, amount: number): boolean {
  if (s.value < amount) return false
  s.value -= amount
  s.sinceUse = 0
  return true
}

/**
 * Roll speed profile: fast burst that eases out, so the roll feels punchy and lands softly.
 * Integrates to exactly `distance` over `duration`.
 */
export function dodgeSpeed(t: number, duration: number, distance: number): number {
  if (t < 0 || t > duration) return 0
  const u = t / duration
  // speed ∝ (1 - u)^1.5 ; ∫0..1 (1-u)^1.5 du = 0.4
  return (distance / duration / 0.4) * Math.pow(1 - u, 1.5)
}
