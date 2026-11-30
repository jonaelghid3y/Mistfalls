/** Scripted inputs for the AnimLab contact sheets: each returns the animator input at time t. */
import { ATTACKS, type AttackId } from '../player/attacks'
import type { AnimInput } from '../player/procAnim'

const base = (): AnimInput => ({
  speed: 0,
  speed01: 0,
  sprint: false,
  grounded: true,
  dodge: -1,
  landed: 0,
  lean: 0,
  skid: 0,
  attack: null,
  attackT: 0,
  charge: 0,
  frozen: false,
})

function chain(ids: AttackId[], t: number, a: AnimInput) {
  let t0 = 0
  for (const id of ids) {
    const d = ATTACKS[id].duration
    if (t < t0 + d) {
      a.attack = id
      a.attackT = t - t0
      return a
    }
    t0 += d
  }
  return a
}

export const SCRIPTS: Record<string, { length: number; at: (t: number) => AnimInput }> = {
  idle: { length: 1, at: () => base() },
  // calm for 3 s (sword goes back in the scabbard), then run
  sheathed: { length: 4, at: (t) => (t < 3.2 ? base() : { ...base(), speed: 4.5, speed01: 0.7 }) },
  run: { length: 0.5, at: () => ({ ...base(), speed: 4.5, speed01: 0.7 }) },
  sprint: { length: 0.5, at: () => ({ ...base(), speed: 6.5, speed01: 1, sprint: true }) },
  roll: {
    length: 0.6,
    at: (t) => ({ ...base(), speed: 5, speed01: 0.8, dodge: t >= 0.1 && t < 0.55 ? (t - 0.1) / 0.45 : -1 }),
  },
  land: { length: 0.6, at: (t) => ({ ...base(), grounded: t > 0.25, landed: Math.abs(t - 0.2667) < 0.009 ? 1 : 0 }) },
  combo: { length: 1.46, at: (t) => chain(['light1', 'light2', 'light3'], t, base()) },
  light1: { length: 0.42, at: (t) => chain(['light1'], t, base()) },
  light2: { length: 0.42, at: (t) => chain(['light2'], t, base()) },
  light3: { length: 0.62, at: (t) => chain(['light3'], t, base()) },
  heavy: {
    length: 1.4,
    at: (t) => (t < 0.75 ? { ...base(), charge: Math.min(1, t / 0.7) } : chain(['heavy'], t - 0.75, base())),
  },
  iaido: { length: 1.0, at: (t) => chain(['iaido'], t, base()) },
  sunder: { length: 1.15, at: (t) => chain(['sunder'], t, base()) },
  kick: { length: 0.5, at: (t) => chain(['kick'], t, base()) },
  flyKick: { length: 0.66, at: (t) => chain(['flyKick'], t, { ...base(), speed: 6, sprint: true }) },
  runSlash: { length: 0.5, at: (t) => chain(['runSlash'], t, { ...base(), speed: 6, sprint: true }) },
}
