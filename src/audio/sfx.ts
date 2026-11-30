/**
 * Synthesised placeholder SFX (Web Audio). Real recorded sounds replace these later
 * (docs/02-assetlista.md §10); until then every hit still has layered audio:
 * whoosh + thud + crack, with random pitch ±8 % (docs §7.3).
 */
import { useSettings } from '../state/settings'

/**
 * Sound is off until it is planned together with Jonael (no audio for now). The placeholder
 * synths stay in the code but nothing plays; flip this to bring them back.
 */
const SOUND_ENABLED = false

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
    const c = ac()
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
    const c = ac()
    if (!c) return
    noise(c, c.currentTime, 0.22, 400, 200, 0.8, 0.12, 'lowpass')
  },
  land(strength: number) {
    const c = ac()
    if (!c) return
    tone(c, c.currentTime, 0.12, 120, 50, 0.3 * strength)
    noise(c, c.currentTime, 0.1, 600, 200, 0.8, 0.15 * strength, 'lowpass')
  },
  footstep() {
    const c = ac()
    if (!c) return
    noise(c, c.currentTime, 0.05, 1400, 500, 1.2, 0.05)
  },
  charged() {
    const c = ac()
    if (!c) return
    tone(c, c.currentTime, 0.25, 600, 1300, 0.08, 'triangle')
  },
  /** Blade leaving the scabbard: a bright metallic ring. */
  draw() {
    const c = ac()
    if (!c) return
    const t = c.currentTime
    noise(c, t, 0.22, 3000, 7000, 4, 0.12, 'highpass')
    tone(c, t + 0.02, 0.5, 2300, 2250, 0.05, 'sine')
  },
  /** Blade back home: a short wooden click. */
  sheathe() {
    const c = ac()
    if (!c) return
    const t = c.currentTime
    noise(c, t, 0.15, 3500, 1500, 2, 0.08)
    tone(c, t + 0.12, 0.05, 900, 700, 0.12, 'triangle')
  },
  /** Iaido: long singing ring as the cut lands. */
  ring() {
    const c = ac()
    if (!c) return
    const t = c.currentTime
    tone(c, t, 1.4, 3100, 3000, 0.07, 'sine')
    tone(c, t, 1.1, 4650, 4600, 0.035, 'sine')
    noise(c, t, 0.35, 6000, 2000, 1, 0.2, 'highpass')
  },
  /** Thunder crack and rumble. */
  thunder() {
    const c = ac()
    if (!c) return
    const t = c.currentTime
    noise(c, t, 0.25, 4000, 800, 0.5, 0.6, 'highpass')
    noise(c, t + 0.05, 2.2, 900, 60, 0.4, 0.7, 'lowpass')
    tone(c, t, 0.9, 70, 30, 0.6)
  },
}
