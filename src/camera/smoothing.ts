/**
 * Critically damped spring (Unity-style SmoothDamp). Frame-rate independent, never overshoots.
 * `state.v` holds the velocity between calls.
 */
export function smoothDamp(
  current: number,
  target: number,
  state: { v: number },
  smoothTime: number,
  dt: number,
  maxSpeed = Infinity,
): number {
  if (dt <= 0) return current
  smoothTime = Math.max(0.0001, smoothTime)
  const omega = 2 / smoothTime
  const x = omega * dt
  const exp = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x)
  let change = current - target
  const maxChange = maxSpeed * smoothTime
  change = Math.max(-maxChange, Math.min(maxChange, change))
  const t = current - change
  const temp = (state.v + omega * change) * dt
  state.v = (state.v - omega * temp) * exp
  let out = t + (change + temp) * exp
  // Prevent overshoot
  if (target - current > 0 === out > target) {
    out = target
    state.v = (out - target) / dt
  }
  return out
}

/** Smooth 1D noise in [-1, 1] from a few incommensurate sines. Cheap and good enough for shake. */
export function shakeNoise(t: number, seed: number): number {
  return (
    Math.sin(t * 1.0 + seed * 12.9898) * 0.5 +
    Math.sin(t * 2.31 + seed * 78.233) * 0.3 +
    Math.sin(t * 4.77 + seed * 37.719) * 0.2
  )
}
