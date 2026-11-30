/**
 * Cinematic screen effects driven by gameplay: white flash, anime "impact frame" (inverted
 * colours for a few frames), darkening, slow motion and lightning light. Plain state +
 * timers; <ScreenFX/> draws the DOM overlay, <FlashLight/> the world light, LoopDriver reads
 * `timeScale()`.
 */
import { Vector3 } from 'three'

interface Timer {
  v: number
  t: number
  dur: number
}
const T = (): Timer => ({ v: 0, t: 0, dur: 1 })

export const screenFx = {
  flash: T(),
  invert: T(),
  dark: T(),
  slow: { v: 1, t: 0, dur: 1 },
  light: { ...T(), pos: new Vector3() },
}

const set = (tm: Timer, v: number, dur: number) => {
  tm.v = v
  tm.t = 0
  tm.dur = dur
}

/** White flash that fades out over `dur` seconds (real time). */
export const flash = (v: number, dur: number) => set(screenFx.flash, v, dur)
/** Inverted-colour impact frame for `dur` seconds. */
export const impactFrame = (dur = 0.07) => set(screenFx.invert, 1, dur)
/** Darken the screen edges-in by `v` (0..1), held then released over `dur`. */
export const darken = (v: number, dur: number) => set(screenFx.dark, v, dur)
/** Slow the game to `scale` for `dur` real seconds, easing back. */
export const slowMo = (scale: number, dur: number) => {
  screenFx.slow.v = scale
  screenFx.slow.t = 0
  screenFx.slow.dur = dur
}
/** A burst of cold light at a world point (lightning). */
export const lightning = (x: number, y: number, z: number, v = 1, dur = 0.5) => {
  set(screenFx.light, v, dur)
  screenFx.light.pos.set(x, y, z)
}

/** Current strength of a timer: full for the first 30 %, then eased out. */
export function level(tm: Timer): number {
  if (tm.v <= 0 || tm.t >= tm.dur) return 0
  const u = tm.t / tm.dur
  return tm.v * (u < 0.3 ? 1 : 1 - (u - 0.3) / 0.7)
}

/** Advance all timers by real (unscaled) time. */
export function tickScreenFx(dt: number) {
  for (const tm of [screenFx.flash, screenFx.invert, screenFx.dark, screenFx.light]) tm.t += dt
  screenFx.slow.t += dt
}

/** Game time multiplier from slow motion (1 = normal). */
export function fxTimeScale(): number {
  const s = screenFx.slow
  if (s.t >= s.dur) return 1
  const u = s.t / s.dur
  return u < 0.7 ? s.v : s.v + (1 - s.v) * ((u - 0.7) / 0.3)
}
