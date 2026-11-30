/**
 * Synthesised placeholder SFX (Web Audio). Real recorded sounds replace these later
 * (docs/02-assetlista.md §10); until then every hit still has layered audio:
 * whoosh + thud + crack, with random pitch ±8 % (docs §7.3).
 */
import { useSettings } from '../state/settings'

/**
 * Jonael asked for zombie voices and hit feedback; those play. The hero's own sounds
 * (swings, rolls, charge-ups) stay off until they are planned together.
 */
const SOUND_ENABLED = true
const HERO_SOUNDS = false

let ctx: AudioContext | null = null
let master: GainNode | null = null
let noiseBuf: AudioBuffer | null = null

function ac(): AudioContext | null {
  if (!SOUND_ENABLED || typeof window === 'undefined') return null
  if (!ctx) {
    const C = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
    if (!C) return null
    ctx = new C()
    master = ctx.createGain()
    master.connect(ctx.destination)
    const len = ctx.sampleRate * 1
    noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate)
    const d = noiseBuf.getChannelData(0)
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1
  }
  if (ctx.state === 'suspended') void ctx.resume()
  const s = useSettings.getState()
  master!.gain.value = s.masterVolume * s.sfxVolume
  return ctx
}

/** Call from a user gesture (click to play) so browsers allow audio. */
export function unlockAudio(): void {
  ac()
}

const jitter = (v: number, pct = 0.08) => v * (1 + (Math.random() * 2 - 1) * pct)

function noise(c: AudioContext, t: number, dur: number, f0: number, f1: number, q: number, gain: number, type: BiquadFilterType = 'bandpass') {
  const src = c.createBufferSource()
  src.buffer = noiseBuf
  src.playbackRate.value = jitter(1)
  const f = c.createBiquadFilter()
  f.type = type
  f.Q.value = q
  f.frequency.setValueAtTime(jitter(f0), t)
  f.frequency.exponentialRampToValueAtTime(Math.max(20, jitter(f1)), t + dur)
  const g = c.createGain()
  g.gain.setValueAtTime(0.0001, t)
  g.gain.exponentialRampToValueAtTime(gain, t + Math.min(0.012, dur * 0.2))
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
  src.connect(f).connect(g).connect(master!)
  src.start(t, Math.random() * 0.5)
  src.stop(t + dur + 0.05)
}

function tone(c: AudioContext, t: number, dur: number, f0: number, f1: number, gain: number, type: OscillatorType = 'sine') {
  const o = c.createOscillator()
  o.type = type
  o.frequency.setValueAtTime(jitter(f0), t)
  o.frequency.exponentialRampToValueAtTime(Math.max(20, jitter(f1)), t + dur)
  const g = c.createGain()
  g.gain.setValueAtTime(gain, t)
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
  o.connect(g).connect(master!)
  o.start(t)
  o.stop(t + dur + 0.05)
}

export const sfx = {
  swing(heavy = false) {
    const c = HERO_SOUNDS ? ac() : null
    if (!c) return
    const t = c.currentTime
    noise(c, t, heavy ? 0.28 : 0.18, heavy ? 500 : 900, heavy ? 2600 : 4200, 1.2, heavy ? 0.35 : 0.22)
  },
  hit(material: string, heavy = false) {
    const c = ac()
    if (!c) return
    const t = c.currentTime
    const k = heavy ? 1.4 : 1
    // body thud
    tone(c, t, 0.18 * k, heavy ? 110 : 160, 45, 0.55 * k)
    if (material === 'flesh') {
      noise(c, t, 0.16 * k, 700, 180, 0.9, 0.45 * k, 'lowpass')
      noise(c, t + 0.01, 0.12, 2600, 900, 2, 0.12)
    } else if (material === 'wood') {
      noise(c, t, 0.12 * k, 1800, 600, 3, 0.5 * k)
      tone(c, t, 0.08, 420, 260, 0.18, 'triangle')
    } else if (material === 'metal') {
      tone(c, t, 0.4, 1240, 1180, 0.12, 'triangle')
      tone(c, t, 0.35, 1870, 1800, 0.07, 'sine')
      noise(c, t, 0.08, 5000, 3000, 2, 0.25)
    } else {
      noise(c, t, 0.14 * k, 1200, 300, 1.5, 0.45 * k)
    }
  },
  roll() {
    const c = HERO_SOUNDS ? ac() : null
    if (!c) return
    noise(c, c.currentTime, 0.22, 400, 200, 0.8, 0.12, 'lowpass')
  },
  land(strength: number) {
    const c = HERO_SOUNDS ? ac() : null
    if (!c) return
    tone(c, c.currentTime, 0.12, 120, 50, 0.3 * strength)
    noise(c, c.currentTime, 0.1, 600, 200, 0.8, 0.15 * strength, 'lowpass')
  },
  footstep() {
    const c = HERO_SOUNDS ? ac() : null
    if (!c) return
    noise(c, c.currentTime, 0.05, 1400, 500, 1.2, 0.05)
  },
  charged() {
    const c = HERO_SOUNDS ? ac() : null
    if (!c) return
    tone(c, c.currentTime, 0.25, 600, 1300, 0.08, 'triangle')
  },
  /** Blade leaving the scabbard: a bright metallic ring. */
  draw() {
    const c = HERO_SOUNDS ? ac() : null
    if (!c) return
    const t = c.currentTime
    noise(c, t, 0.22, 3000, 7000, 4, 0.12, 'highpass')
    tone(c, t + 0.02, 0.5, 2300, 2250, 0.05, 'sine')
  },
  /** Blade back home: a short wooden click. */
  sheathe() {
    const c = HERO_SOUNDS ? ac() : null
    if (!c) return
    const t = c.currentTime
    noise(c, t, 0.15, 3500, 1500, 2, 0.08)
    tone(c, t + 0.12, 0.05, 900, 700, 0.12, 'triangle')
  },
  /** Iaido: long singing ring as the cut lands. */
  ring() {
    const c = HERO_SOUNDS ? ac() : null
    if (!c) return
    const t = c.currentTime
    tone(c, t, 1.4, 3100, 3000, 0.07, 'sine')
    tone(c, t, 1.1, 4650, 4600, 0.035, 'sine')
    noise(c, t, 0.35, 6000, 2000, 1, 0.2, 'highpass')
  },
  /** Thunder crack and rumble. */
  thunder() {
    const c = HERO_SOUNDS ? ac() : null
    if (!c) return
    const t = c.currentTime
    noise(c, t, 0.25, 4000, 800, 0.5, 0.6, 'highpass')
    noise(c, t + 0.05, 2.2, 900, 60, 0.4, 0.7, 'lowpass')
    tone(c, t, 0.9, 70, 30, 0.6)
  },
}

// ---------------------------------------------------------------- zombie voices

/** Where the listener is, for distance fall-off and left/right panning (set by the game). */
export const listener = { x: 0, z: 0, yaw: 0 }

let curve: Float32Array | null = null
function rasp(): Float32Array {
  if (!curve) {
    curve = new Float32Array(1024)
    for (let i = 0; i < 1024; i++) {
      const x = (i / 1023) * 2 - 1
      curve[i] = Math.tanh(x * 4) * 0.9 + Math.sign(x) * 0.1 * Math.abs(x) ** 0.3
    }
  }
  return curve
}

interface Voice {
  /** Pitch path: [seconds, Hz] points. */
  pitch: Array<[number, number]>
  dur: number
  /** Vowel formants (Hz) at the start and the end. */
  from: [number, number, number]
  to: [number, number, number]
  /** Vocal fry: amplitude flutter rate (Hz) and depth (0..1). */
  fry: [number, number]
  /** Breath noise level and the voice level. */
  breath: number
  gain: number
  /** Distortion drive (1 = clean-ish). */
  drive: number
  attack: number
}

/** A throat: sawtooth + breath noise, torn up by a waveshaper, shaped by three formant filters. */
function voice(c: AudioContext, v: Voice, x: number, z: number) {
  const dx = x - listener.x
  const dz = z - listener.z
  const d = Math.hypot(dx, dz)
  const fall = 1 / (1 + (d / 7) ** 2)
  if (fall < 0.03) return
  const t = c.currentTime + 0.01
  const end = t + v.dur
  const out = c.createGain()
  out.gain.setValueAtTime(0.0001, t)
  out.gain.exponentialRampToValueAtTime(v.gain * fall, t + v.attack)
  out.gain.setValueAtTime(v.gain * fall, end - v.dur * 0.35)
  out.gain.exponentialRampToValueAtTime(0.0001, end)
  // left/right relative to where the camera looks
  const pan = c.createStereoPanner()
  const ang = Math.atan2(dx, dz) - (listener.yaw + Math.PI)
  pan.pan.value = Math.max(-0.85, Math.min(0.85, Math.sin(ang)))
  out.connect(pan).connect(master!)

  const shaper = c.createWaveShaper()
  shaper.curve = rasp() as Float32Array<ArrayBuffer>
  const pre = c.createGain()
  pre.gain.value = v.drive
  // formants in parallel
  const bank = c.createGain()
  for (let i = 0; i < 3; i++) {
    const f = c.createBiquadFilter()
    f.type = 'bandpass'
    f.Q.value = [6, 9, 12][i]!
    f.frequency.setValueAtTime(jitter(v.from[i]!, 0.06), t)
    f.frequency.linearRampToValueAtTime(jitter(v.to[i]!, 0.06), end)
    const g = c.createGain()
    g.gain.value = [1, 0.6, 0.3][i]!
    shaper.connect(f).connect(g).connect(bank)
  }
  // vocal fry: the amplitude flutters
  const fry = c.createGain()
  fry.gain.value = 1 - v.fry[1] * 0.5
  const lfo = c.createOscillator()
  lfo.frequency.value = jitter(v.fry[0], 0.15)
  const lfoG = c.createGain()
  lfoG.gain.value = v.fry[1] * 0.5
  lfo.connect(lfoG).connect(fry.gain)
  bank.connect(fry).connect(out)
  pre.connect(shaper)

  const o = c.createOscillator()
  o.type = 'sawtooth'
  const k = jitter(1, 0.1)
  o.frequency.setValueAtTime(v.pitch[0]![1] * k, t)
  for (const [at, hz] of v.pitch.slice(1)) o.frequency.exponentialRampToValueAtTime(hz * k, t + at)
  // a wobble in the throat
  const vib = c.createOscillator()
  vib.frequency.value = jitter(7, 0.3)
  const vibG = c.createGain()
  vibG.gain.value = v.pitch[0]![1] * 0.05
  vib.connect(vibG).connect(o.frequency)
  o.connect(pre)

  const n = c.createBufferSource()
  n.buffer = noiseBuf
  const nG = c.createGain()
  nG.gain.value = v.breath
  n.connect(nG).connect(pre)

  for (const s of [o, vib, lfo, n]) {
    s.start(t)
    s.stop(end + 0.05)
  }
}

export type ZombieVoice = 'boy' | 'knight' | 'brute'

export const zombieSfx = {
  /** The bone-chilling one: rising out of the ground, the knight's charge cry, the ambush. */
  scream(kind: ZombieVoice, x: number, z: number, loud = 1) {
    const c = ac()
    if (!c) return
    if (kind === 'brute') {
      voice(c, { pitch: [[0, 62], [0.4, 80], [1.7, 48]], dur: 1.9, from: [420, 900, 2300], to: [380, 700, 1900], fry: [34, 0.8], breath: 0.6, gain: 0.55 * loud, drive: 9, attack: 0.08 }, x, z)
      return
    }
    const hi = kind === 'knight' ? 1 : 1.25
    voice(c, { pitch: [[0, 300 * hi], [0.25, 560 * hi], [0.9, 470 * hi], [1.45, 210 * hi]], dur: 1.5, from: [820, 1250, 2700], to: [560, 2100, 3000], fry: [42, 0.55], breath: 0.9, gain: 0.42 * loud, drive: 7, attack: 0.05 }, x, z)
    // a second, cracked voice under it makes it sound wrong
    voice(c, { pitch: [[0, 210 * hi], [0.3, 390 * hi], [1.4, 150 * hi]], dur: 1.4, from: [700, 1100, 2500], to: [500, 1600, 2600], fry: [23, 0.8], breath: 0.4, gain: 0.22 * loud, drive: 10, attack: 0.08 }, x, z)
  },
  /** The snarl as it swings. */
  attack(kind: ZombieVoice, x: number, z: number) {
    const c = ac()
    if (!c) return
    const p = kind === 'brute' ? 0.55 : kind === 'knight' ? 0.85 : 1.15
    voice(c, { pitch: [[0, 150 * p], [0.12, 190 * p], [0.45, 95 * p]], dur: 0.5, from: [650, 1150, 2400], to: [500, 900, 2200], fry: [30, 0.7], breath: 0.7, gain: 0.32, drive: 8, attack: 0.02 }, x, z)
  },
  /** Low hungry groan now and then while it closes in. */
  groan(kind: ZombieVoice, x: number, z: number) {
    const c = ac()
    if (!c) return
    const p = kind === 'brute' ? 0.6 : kind === 'knight' ? 0.85 : 1
    const dur = 0.9 + Math.random() * 0.7
    voice(c, { pitch: [[0, 105 * p], [dur * 0.4, 125 * p], [dur, 78 * p]], dur, from: [480, 850, 2200], to: [620, 1000, 2300], fry: [22, 0.85], breath: 0.5, gain: 0.16, drive: 4, attack: 0.15 }, x, z)
  },
  /** A short pained grunt when you cut it (on top of the hit thud). */
  pain(kind: ZombieVoice, x: number, z: number) {
    const c = ac()
    if (!c) return
    const p = kind === 'brute' ? 0.6 : kind === 'knight' ? 0.9 : 1.2
    voice(c, { pitch: [[0, 230 * p], [0.18, 130 * p]], dur: 0.24, from: [700, 1200, 2500], to: [600, 1000, 2400], fry: [35, 0.6], breath: 0.5, gain: 0.22, drive: 6, attack: 0.01 }, x, z)
  },
}
