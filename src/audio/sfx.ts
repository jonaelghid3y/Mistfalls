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

import { pub } from '../core/paths'

let ctx: AudioContext | null = null
let master: GainNode | null = null
let noiseBuf: AudioBuffer | null = null
/** The aura loop's output gain, built on first use. */
let auraNodes: GainNode | null = null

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
  if (ctx.state === 'suspended' && !(ctx instanceof OfflineAudioContext)) void ctx.resume()
  const s = useSettings.getState()
  master!.gain.value = s.masterVolume * s.sfxVolume
  return ctx
}

/** Before the first click: build the audio graph and fetch and decode every sample while the
 * player is still reading the title screen, so starting the game doesn't stall on it. The
 * context stays suspended (browsers allow that) until unlockAudio resumes it. */
export function prepareAudio(): void {
  if (!SOUND_ENABLED || ctx || typeof window === 'undefined') return
  const C = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
  if (!C) return
  ctx = new C()
  master = ctx.createGain()
  master.connect(ctx.destination)
  const len = ctx.sampleRate * 1
  noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate)
  const d = noiseBuf.getChannelData(0)
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1
  loadSamples(ctx)
}

/** Call from a user gesture (click to play) so browsers allow audio. */
export function unlockAudio(): void {
  const c = ac()
  if (c) loadSamples(c)
}

/** Recorded zombie voices (public/assets/audio/zombie). Loaded once audio is unlocked. */
const SAMPLE_NAMES = ['scream', 'screech', 'king', 'roar', 'bite', 'groan1', 'groan2', 'groan3'] as const
/** Jonael's sword sounds (public/assets/audio/sword). */
const SWORD_NAMES = ['swing_light', 'swing_heavy', 'swing_slash', 'swing_big', 'hit', 'hit_heavy', 'hit_metal'] as const
/** Spoken lines in the made-up tongue (public/assets/audio/voice). */
const VOICE_NAMES = ['hero_wrong'] as const
export type VoiceLine = (typeof VOICE_NAMES)[number]
type SampleName = (typeof SAMPLE_NAMES)[number] | (typeof SWORD_NAMES)[number] | VoiceLine
const samples = new Map<SampleName, AudioBuffer>()
let samplesAsked = false
function loadSamples(c: AudioContext) {
  if (samplesAsked) return
  samplesAsked = true
  const all: Array<[SampleName, string]> = [
    ...SAMPLE_NAMES.map((n): [SampleName, string] => [n, `/assets/audio/zombie/${n}.mp3`]),
    ...SWORD_NAMES.map((n): [SampleName, string] => [n, `/assets/audio/sword/${n}.mp3`]),
    ...VOICE_NAMES.map((n): [SampleName, string] => [n, `/assets/audio/voice/${n}.mp3`]),
  ]
  for (const [n, url] of all)
    fetch(pub(url))
      .then((r) => r.arrayBuffer())
      .then((b) => c.decodeAudioData(b))
      .then((buf) => samples.set(n, buf))
      .catch(() => {})
}

let hitBus: AudioNode | null = null
/** Hits go through a fast compressor and a soft clip, so the transient cracks instead of thudding. */
function bus(c: AudioContext): AudioNode {
  if (hitBus) return hitBus
  const comp = c.createDynamicsCompressor()
  comp.threshold.value = -20
  comp.knee.value = 6
  comp.ratio.value = 5
  comp.attack.value = 0.001
  comp.release.value = 0.1
  const sh = c.createWaveShaper()
  const n = 1024
  const curve = new Float32Array(n)
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1
    curve[i] = Math.tanh(x * 1.8) / Math.tanh(1.8)
  }
  sh.curve = curve
  const g = c.createGain()
  g.gain.value = 1.15
  comp.connect(sh).connect(g).connect(master!)
  hitBus = comp
  return comp
}

/** A sword edge biting: a bright slice, a short metallic ring, a wet tear and a tight punch. */
function slash(c: AudioContext, t: number, heavy: boolean, wet: number, noRing = false) {
  const o = bus(c)
  const k = heavy ? 1.25 : 1
  // the slice: an instant bright hiss sweeping down (the "shhk")
  noise(c, t, 0.09 * k, 7800, 2600, 0.9, 0.55, 'highpass', o, 0.002)
  noise(c, t, 0.06, 4200, 2200, 3.5, 0.35, 'bandpass', o, 0.001)
  // the edge rings for a moment: a few inharmonic partials, quickly gone
  const base = jitter(heavy ? 1900 : 2500, 0.1)
  if (!noRing)
    for (const [m, a, d] of [[1, 0.07, 0.16], [1.53, 0.05, 0.12], [2.37, 0.035, 0.09]] as const)
      tone(c, t, d * k, base * m, base * m * 0.985, a, 'sine', o)
  // the cut: a short, rough burst of tearing texture
  if (wet > 0) {
    const n = heavy ? 6 : 4
    for (let i = 0; i < n; i++)
      noise(c, t + 0.008 + i * jitter(0.014, 0.4), 0.035, jitter(2000, 0.3), 700, 1.6, (0.4 - i * 0.05) * wet, 'bandpass', o, 0.002)
    noise(c, t + 0.01, 0.14 * k, 1100, 350, 1.1, 0.22 * wet, 'bandpass', o, 0.004)
  }
  // a tight punch with a click on top (no boomy pillow thump)
  noise(c, t, 0.012, 3000, 2000, 0.7, 0.5, 'lowpass', o, 0.0008)
  tone(c, t, heavy ? 0.1 : 0.08, heavy ? 160 : 190, 60, heavy ? 0.4 : 0.36, 'sine', o)
}

const jitter = (v: number, pct = 0.08) => v * (1 + (Math.random() * 2 - 1) * pct)

function noise(c: AudioContext, t: number, dur: number, f0: number, f1: number, q: number, gain: number, type: BiquadFilterType = 'bandpass', out: AudioNode = master!, attack = 0.012) {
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
  g.gain.exponentialRampToValueAtTime(gain, t + Math.min(attack, dur * 0.2))
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
  src.connect(f).connect(g).connect(out)
  src.start(t, Math.random() * 0.5)
  src.stop(t + dur + 0.05)
}

function tone(c: AudioContext, t: number, dur: number, f0: number, f1: number, gain: number, type: OscillatorType = 'sine', out: AudioNode = master!) {
  const o = c.createOscillator()
  o.type = type
  o.frequency.setValueAtTime(jitter(f0), t)
  o.frequency.exponentialRampToValueAtTime(Math.max(20, jitter(f1)), t + dur)
  const g = c.createGain()
  g.gain.setValueAtTime(gain, t)
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
  o.connect(g).connect(out)
  o.start(t)
  o.stop(t + dur + 0.05)
}

export const sfx = {
  swing(heavy = false) {
    // the blade through the air: Jonael's recorded swings (the other hero sounds stay off)
    const sc = ac()
    if (sc && sample(sc, heavy ? 'swing_heavy' : Math.random() < 0.5 ? 'swing_light' : 'swing_slash', listener.x, listener.z, { gain: heavy ? 0.75 : 0.6, vary: 0.08 })) return
    const c = HERO_SOUNDS ? ac() : null
    if (!c) return
    const t = c.currentTime
    noise(c, t, heavy ? 0.28 : 0.18, heavy ? 500 : 900, heavy ? 2600 : 4200, 1.2, heavy ? 0.35 : 0.22)
  },
  hit(material: string, heavy = false) {
    const c = ac()
    if (!c) return
    if (material === 'flesh') {
      // cutting into the dead: a wet synthesized cut (no steel ring) with the blade's own
      // slash on top, quieter, so it reads as a sword through flesh rather than on armour
      // a plain sword slash (Jonael's), with a soft wet cut underneath; the steel clang is
      // only for the armoured knight
      if (sample(c, 'swing_slash', listener.x, listener.z, { gain: heavy ? 0.8 : 0.65, vary: 0.1 })) {
        slash(c, c.currentTime, heavy, 0.7, true)
        return
      }
    }
    if (material === 'metal' && sample(c, 'hit_metal', listener.x, listener.z, { gain: 0.6, vary: 0.07 })) return
    const t = c.currentTime
    const o = bus(c)
    if (material === 'flesh') {
      slash(c, t, heavy, 1)
    } else if (material === 'wood') {
      slash(c, t, heavy, 0)
      noise(c, t, 0.1, 1800, 700, 3, 0.45, 'bandpass', o, 0.002)
      tone(c, t, 0.08, 420, 260, 0.16, 'triangle', o)
    } else if (material === 'metal') {
      // steel on steel: a clang that rings out
      noise(c, t, 0.05, 6000, 3500, 1.5, 0.5, 'highpass', o, 0.001)
      for (const [f, a, d] of [[1240, 0.13, 0.5], [1870, 0.08, 0.4], [2950, 0.05, 0.3], [4410, 0.03, 0.22]] as const)
        tone(c, t, d, f, f * 0.99, a, 'sine', o)
      tone(c, t, 0.07, 180, 70, 0.3, 'sine', o)
    } else {
      slash(c, t, heavy, 0)
      noise(c, t, 0.12, 1400, 350, 1.4, 0.4, 'bandpass', o, 0.002)
    }
  },
  /** A boot into a body: a deep punchy thump with a slap on top, no blade in it. */
  thud(heavy = false) {
    const c = ac()
    if (!c) return
    const t = c.currentTime
    const o = bus(c)
    const k = heavy ? 1.2 : 1
    tone(c, t, 0.18 * k, 150, 45, 0.9, 'sine', o)
    tone(c, t, 0.06, 320, 120, 0.35, 'triangle', o)
    noise(c, t, 0.05, 2600, 900, 0.9, 0.5, 'bandpass', o, 0.001)
    noise(c, t, 0.16 * k, 700, 120, 0.7, 0.55, 'lowpass', o, 0.002)
  },
  /** A leg or fist cutting the air: a short soft whoosh, nothing metallic. */
  air(big = false) {
    const c = ac()
    if (!c) return
    noise(c, c.currentTime, big ? 0.24 : 0.16, 400, 1400, 1.1, big ? 0.35 : 0.25, 'bandpass', master!, 0.04)
  },
  /** A spoken line, close and dry-ish (the hero's own voice, not out in the world). */
  say(line: VoiceLine): boolean {
    const c = ac()
    if (!c) return false
    // false while the clip is still loading: the caller tries again
    return sample(c, line, listener.x, listener.z, { gain: 1.5, vary: 0 })
  },

  /** The charged aura's roar: a loop of rushing air and a low electric drone, faded to
   * `level` (0 silences it; the nodes stay built and idle). */
  aura(level: number) {
    const c = level > 0 || auraNodes ? ac() : null
    if (!c) return
    if (!auraNodes) {
      const out = c.createGain()
      out.gain.value = 0
      out.connect(master!)
      // rushing air: looped noise through a sweeping bandpass
      const src = c.createBufferSource()
      src.buffer = noiseBuf
      src.loop = true
      const bp = c.createBiquadFilter()
      bp.type = 'bandpass'
      bp.frequency.value = 900
      bp.Q.value = 0.8
      const lfo = c.createOscillator()
      lfo.frequency.value = 3.3
      const lfoG = c.createGain()
      lfoG.gain.value = 350
      lfo.connect(lfoG).connect(bp.frequency)
      const airG = c.createGain()
      airG.gain.value = 0.22
      src.connect(bp).connect(airG).connect(out)
      // the drone: two detuned saws, low-passed, with a fast tremolo for the "charged" buzz
      const lp = c.createBiquadFilter()
      lp.type = 'lowpass'
      lp.frequency.value = 420
      const trem = c.createGain()
      trem.gain.value = 0.11
      const tl = c.createOscillator()
      tl.frequency.value = 23
      const tlG = c.createGain()
      tlG.gain.value = 0.05
      tl.connect(tlG).connect(trem.gain)
      for (const f of [55, 55.7, 110.4]) {
        const o = c.createOscillator()
        o.type = 'sawtooth'
        o.frequency.value = f
        o.connect(lp)
        o.start()
      }
      lp.connect(trem).connect(out)
      src.start()
      lfo.start()
      tl.start()
      auraNodes = out
    }
    auraNodes.gain.setTargetAtTime(level * 0.3, c.currentTime, 0.25)
  },
  /** A faint snap of static off the charged hero. */
  crackle() {
    const c = ac()
    if (!c) return
    const t = c.currentTime
    const n = 2 + Math.floor(Math.random() * 3)
    for (let i = 0; i < n; i++) noise(c, t + i * 0.022 + Math.random() * 0.015, 0.018 + Math.random() * 0.025, 2600, 5200, 1.4, 0.05, 'highpass', master!, 0.001)
  },
  /** From the tower when the boss falls: a shriek higher and thinner than any of them. */
  towerScream(x: number, z: number) {
    const c = ac()
    if (!c) return
    sample(c, 'screech', x, z, { gain: 1.3, rate: 1.35, vary: 0, reach: 60, dur: 3, fade: 1 })
    sample(c, 'scream', x, z, { gain: 0.8, rate: 1.55, vary: 0, reach: 60, dur: 2.6, fade: 1, offset: 0.1 })
  },
  /** The ultimate is charged: a rising shimmer and a low hum, once. */
  ultReady() {
    const c = ac()
    if (!c) return
    const t = c.currentTime
    const send = c.createGain()
    send.gain.value = 0.6
    send.connect(reverb(c))
    tone(c, t, 0.9, 520, 1040, 0.07, 'triangle', send)
    tone(c, t + 0.08, 0.9, 780, 1560, 0.05, 'sine', send)
    tone(c, t, 0.7, 70, 110, 0.25, 'sine', bus(c))
    noise(c, t, 0.6, 2000, 7000, 3, 0.08, 'bandpass', send, 0.2)
  },
  /** The ultimate coiling: a rumble and a rising, singing charge under the slow motion. */
  ultCharge() {
    const c = ac()
    if (!c) return
    const t = c.currentTime
    const o = bus(c)
    noise(c, t, 1.0, 80, 260, 0.7, 0.45, 'lowpass', o, 0.3)
    tone(c, t, 1.0, 55, 90, 0.35, 'sawtooth', o)
    tone(c, t + 0.1, 0.9, 400, 1600, 0.06, 'triangle', o)
    noise(c, t + 0.2, 0.8, 1500, 6000, 4, 0.12, 'bandpass', o, 0.5)
  },
  /** The ultimate landing: one enormous cut. The air tears open with a long rising whoosh
   * (Jonael's big swing and slash layered), the blade sings with a bright metallic ring that
   * hangs in the reverb, then the wave hits with a heavy blow and a deep boom underneath. */
  ultRelease() {
    const c = ac()
    if (!c) return
    const t = c.currentTime
    const o = bus(c)
    const x = listener.x
    const z = listener.z
    const send = c.createGain()
    send.gain.value = 0.9
    send.connect(reverb(c))
    // the tear through the air: recorded swings, slowed a touch for weight, plus a sweeping
    // band of wind that rises as the blade comes round
    sample(c, 'swing_big', x, z, { gain: 1.3, rate: 0.85, vary: 0.02 })
    sample(c, 'swing_slash', x, z, { gain: 1.1, rate: 0.9, vary: 0.02, at: 0.03 })
    sample(c, 'swing_heavy', x, z, { gain: 0.9, rate: 0.7, vary: 0.02, at: 0.01 })
    noise(c, t, 0.32, 350, 4200, 2.2, 0.55, 'bandpass', o, 0.18)
    noise(c, t + 0.02, 0.5, 600, 5000, 1.5, 0.3, 'bandpass', send, 0.2)
    // the blade sings: a crack of torn air, the metal ring, and long high partials into the hall
    noise(c, t + 0.16, 0.08, 6000, 3000, 0.7, 0.7, 'highpass', o, 0.001)
    sample(c, 'hit_metal', x, z, { gain: 0.8, rate: 1.0, vary: 0.02, at: 0.15 })
    sample(c, 'hit_metal', x, z, { gain: 0.5, rate: 0.72, vary: 0.02, at: 0.17 })
    tone(c, t + 0.15, 1.8, 2650, 2600, 0.06, 'sine', send)
    tone(c, t + 0.15, 1.4, 3980, 3930, 0.035, 'sine', send)
    tone(c, t + 0.15, 1.1, 5310, 5250, 0.02, 'sine', send)
    // the wave lands: a heavy blow and a deep boom under everything
    sample(c, 'hit_heavy', x, z, { gain: 1.1, rate: 0.75, vary: 0.02, at: 0.2 })
    tone(c, t + 0.2, 1.0, 85, 28, 0.9, 'sine', o)
    noise(c, t + 0.22, 1.6, 700, 50, 0.4, 0.45, 'lowpass', send, 0.01)
  },
  /** The hero falls: a heavy body blow, a low swell and a dull toll fading into the mist. */
  death() {
    const c = ac()
    if (!c) return
    const t = c.currentTime
    const o = bus(c)
    sample(c, 'hit_heavy', listener.x, listener.z, { gain: 0.9, rate: 0.7, vary: 0.02 })
    tone(c, t, 0.6, 120, 35, 0.7, 'sine', o)
    const send = c.createGain()
    send.gain.value = 0.8
    send.connect(reverb(c))
    // a bell somewhere far off: two detuned partials, slow to die
    tone(c, t + 0.35, 3.2, 196, 194, 0.12, 'sine', send)
    tone(c, t + 0.35, 2.6, 466, 462, 0.05, 'sine', send)
    noise(c, t + 0.1, 2.5, 300, 60, 0.5, 0.25, 'lowpass', send, 0.6)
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
  /** Formant levels (default 1, 0.6, 0.3); a shriek wants the upper ones loud. */
  fg?: [number, number, number]
  /** Start this long from now (s). */
  delay?: number
  /** Ring-modulate the throat at this rate (Hz): metallic, inhuman. */
  ring?: number
  /** Random pitch wander (fraction of pitch): an unsteady, broken voice. */
  wander?: number
}

let verb: ConvolverNode | null = null
/** A cold night-forest echo (made from decaying noise), shared by every zombie voice. */
function reverb(c: AudioContext): ConvolverNode {
  if (verb) return verb
  const len = Math.floor(c.sampleRate * 2.4)
  const ir = c.createBuffer(2, len, c.sampleRate)
  for (let ch = 0; ch < 2; ch++) {
    const d = ir.getChannelData(ch)
    let lp = 0
    for (let i = 0; i < len; i++) {
      const tt = i / c.sampleRate
      lp += ((Math.random() * 2 - 1) - lp) * (0.5 - 0.35 * Math.min(1, tt / 1.5)) // darker as it fades
      d[i] = lp * Math.exp(-tt * 2.6) * (tt < 0.012 ? tt / 0.012 : 1)
    }
  }
  verb = c.createConvolver()
  verb.buffer = ir
  const g = c.createGain()
  g.gain.value = 0.9
  verb.connect(g).connect(master!)
  return verb
}

/** A throat: sawtooth + breath noise, torn up by a waveshaper, shaped by three formant filters. */
function voice(c: AudioContext, v: Voice, x: number, z: number) {
  const dx = x - listener.x
  const dz = z - listener.z
  const d = Math.hypot(dx, dz)
  const fall = 1 / (1 + (d / 7) ** 2)
  if (fall < 0.03) return
  const t = c.currentTime + 0.01 + (v.delay ?? 0)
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
  // further away = more of it is echo
  const send = c.createGain()
  send.gain.value = 0.3 + 0.5 * (1 - fall)
  pan.connect(send).connect(reverb(c))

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
    g.gain.value = (v.fg ?? [1, 0.6, 0.3])[i]!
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
  bank.connect(fry)
  const extra: AudioScheduledSourceNode[] = []
  if (v.ring) {
    // half straight throat, half ring-modulated
    const rm = c.createGain()
    rm.gain.value = 0
    const car = c.createOscillator()
    car.frequency.setValueAtTime(jitter(v.ring, 0.1), t)
    car.frequency.linearRampToValueAtTime(jitter(v.ring * 0.8, 0.1), end)
    car.connect(rm.gain)
    fry.connect(rm).connect(out)
    const dry = c.createGain()
    dry.gain.value = 0.55
    fry.connect(dry).connect(out)
    extra.push(car)
  } else fry.connect(out)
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
  if (v.wander) {
    // an unsteady throat: slow random pitch drift from lowpassed noise
    const w = c.createBufferSource()
    w.buffer = noiseBuf
    w.playbackRate.value = 0.02
    const wl = c.createBiquadFilter()
    wl.type = 'lowpass'
    wl.frequency.value = 9
    const wg = c.createGain()
    wg.gain.value = v.pitch[0]![1] * v.wander * 6
    w.connect(wl).connect(wg).connect(o.frequency)
    extra.push(w)
  }
  o.connect(pre)

  const n = c.createBufferSource()
  n.buffer = noiseBuf
  const nG = c.createGain()
  nG.gain.value = v.breath
  n.connect(nG).connect(pre)

  for (const s of [o, vib, lfo, n, ...extra]) {
    s.start(t)
    s.stop(end + 0.05)
  }
}

/** A rattling in-breath that swells up (the sound before the scream). */
function gasp(c: AudioContext, x: number, z: number, gain: number) {
  const d = Math.hypot(x - listener.x, z - listener.z)
  const fall = 1 / (1 + (d / 7) ** 2)
  if (fall < 0.03) return
  const t = c.currentTime + 0.01
  const src = c.createBufferSource()
  src.buffer = noiseBuf
  const f = c.createBiquadFilter()
  f.type = 'bandpass'
  f.Q.value = 4
  f.frequency.setValueAtTime(900, t)
  f.frequency.exponentialRampToValueAtTime(2600, t + 0.32)
  const g = c.createGain()
  g.gain.setValueAtTime(0.0001, t)
  g.gain.exponentialRampToValueAtTime(gain * fall, t + 0.28)
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.34)
  // the rattle
  const lfo = c.createOscillator()
  lfo.frequency.value = 38
  const lg = c.createGain()
  lg.gain.value = gain * fall * 0.6
  lfo.connect(lg).connect(g.gain)
  src.connect(f).connect(g).connect(master!)
  g.connect(reverb(c))
  for (const s of [src, lfo]) {
    s.start(t)
    s.stop(t + 0.4)
  }
}

/**
 * Play a recorded voice in the world: distance fall-off, left/right pan, the night echo,
 * and a random pitch so no two sound the same. Returns false if it isn't loaded yet.
 */
function sample(
  c: AudioContext,
  name: SampleName,
  x: number,
  z: number,
  o: { gain?: number; rate?: number; vary?: number; offset?: number; dur?: number; fade?: number; reach?: number; at?: number } = {},
): boolean {
  const buf = samples.get(name)
  if (!buf) return false
  const dx = x - listener.x
  const dz = z - listener.z
  const fall = 1 / (1 + (Math.hypot(dx, dz) / (o.reach ?? 8)) ** 2)
  if (fall < 0.03) return true
  const t = c.currentTime + 0.005 + (o.at ?? 0)
  const src = c.createBufferSource()
  src.buffer = buf
  src.playbackRate.value = (o.rate ?? 1) * (1 + (Math.random() * 2 - 1) * (o.vary ?? 0.07))
  const g = c.createGain()
  const vol = (o.gain ?? 1) * fall
  const offset = o.offset ?? 0
  const dur = Math.min(o.dur ?? buf.duration, buf.duration - offset) / src.playbackRate.value
  const fade = Math.min(o.fade ?? 0.08, dur * 0.5)
  g.gain.setValueAtTime(vol, t)
  g.gain.setValueAtTime(vol, t + dur - fade)
  g.gain.linearRampToValueAtTime(0.0001, t + dur)
  const pan = c.createStereoPanner()
  const ang = Math.atan2(dx, dz) - (listener.yaw + Math.PI)
  pan.pan.value = Math.max(-0.85, Math.min(0.85, Math.sin(ang)))
  src.connect(g).connect(pan).connect(master!)
  const send = c.createGain()
  send.gain.value = 0.18 + 0.4 * (1 - fall)
  pan.connect(send).connect(reverb(c))
  src.start(t, offset)
  src.stop(t + dur + 0.02)
  return true
}

const pick = <T,>(a: readonly T[]) => a[(Math.random() * a.length) | 0]!
const GROANS = ['groan1', 'groan2', 'groan3'] as const

export type ZombieVoice = 'boy' | 'knight' | 'brute'

export const zombieSfx = {
  /** The final boss dies: a huge, ragged death roar dragged down an octave, a shriek tearing
   * through it, a deep boom and a long rumble rolling away through the reverb. */
  bossDeath(x: number, z: number) {
    const c = ac()
    if (!c) return
    const t = c.currentTime
    const o = bus(c)
    const send = c.createGain()
    send.gain.value = 1
    send.connect(reverb(c))
    sample(c, 'king', x, z, { gain: 1.8, rate: 0.62, vary: 0, reach: 40, fade: 1.5 })
    sample(c, 'roar', x, z, { gain: 1.5, rate: 0.55, vary: 0, reach: 40, dur: 3.2, fade: 1.2, at: 0.05 })
    sample(c, 'scream', x, z, { gain: 0.7, rate: 0.75, vary: 0, reach: 40, dur: 2.6, fade: 1, at: 0.25 })
    tone(c, t, 1.6, 70, 26, 0.9, 'sine', o)
    noise(c, t + 0.1, 3.2, 500, 40, 0.4, 0.5, 'lowpass', send, 0.3)
  },
  /** The bone-chilling one: rising out of the ground, the knight's charge cry, the ambush. */
  scream(kind: ZombieVoice, x: number, z: number, loud = 1) {
    const c = ac()
    if (!c) return
    // the real screams belong to the knight and the boss; the small dead snarl and roar
    if (kind === 'brute' && sample(c, 'king', x, z, { gain: 1.1 * loud, rate: 0.92, vary: 0.04, reach: 14, fade: 1.2 })) return
    if (kind === 'knight' && sample(c, Math.random() < 0.5 ? 'scream' : 'screech', x, z, { gain: 0.95 * loud, vary: 0.06, dur: 3.2, fade: 0.9, reach: 11 })) return
    if (kind === 'boy' && sample(c, 'roar', x, z, { gain: 0.9 * loud, rate: 1.12, vary: 0.08, dur: 2.2, fade: 0.6, reach: 9 })) return
    // a sharp, ragged in-breath first: the half second before it screams
    gasp(c, x, z, 0.35 * loud)
    const at = 0.32
    if (kind === 'brute') {
      // a huge torn roar, a metallic snarl over it and a shriek buried inside
      voice(c, { delay: at, pitch: [[0, 70], [0.35, 92], [1.9, 46]], dur: 2.1, from: [450, 950, 2300], to: [360, 680, 1900], fry: [31, 0.85], breath: 0.7, gain: 0.85 * loud, drive: 14, attack: 0.05, ring: 41, wander: 0.04, fg: [1, 0.9, 0.6] }, x, z)
      voice(c, { delay: at + 0.05, pitch: [[0, 140], [0.4, 190], [1.7, 95]], dur: 1.8, from: [700, 1300, 2600], to: [520, 1000, 2400], fry: [44, 0.6], breath: 0.5, gain: 0.4 * loud, drive: 12, attack: 0.06, wander: 0.05, fg: [0.8, 1, 0.7] }, x, z)
      voice(c, { delay: at + 0.15, pitch: [[0, 520], [0.5, 640], [1.4, 380]], dur: 1.4, from: [900, 2300, 3400], to: [700, 1800, 3000], fry: [55, 0.5], breath: 1, gain: 0.2 * loud, drive: 16, attack: 0.2, ring: 113, fg: [0.5, 1, 1] }, x, z)
      return
    }
    const hi = kind === 'knight' ? 0.85 : 1
    // the shriek: jumps up hard, wavers, cracks and falls away
    voice(c, { delay: at, pitch: [[0, 430 * hi], [0.1, 820 * hi], [0.75, 700 * hi], [1.05, 760 * hi], [1.6, 280 * hi]], dur: 1.7, from: [950, 2300, 3300], to: [780, 1600, 2900], fry: [48, 0.45], breath: 1, gain: 0.62 * loud, drive: 14, attack: 0.025, wander: 0.06, fg: [0.55, 1.1, 0.9] }, x, z)
    // a second throat a semitone off and ring-modulated: the dissonance is what makes it wrong
    voice(c, { delay: at + 0.02, pitch: [[0, 455 * hi], [0.12, 870 * hi], [0.8, 735 * hi], [1.5, 260 * hi]], dur: 1.6, from: [900, 2100, 3200], to: [700, 1500, 2800], fry: [37, 0.6], breath: 0.6, gain: 0.34 * loud, drive: 16, attack: 0.04, ring: 89, wander: 0.08, fg: [0.5, 1, 0.9] }, x, z)
    // and a wet growl underneath
    voice(c, { delay: at, pitch: [[0, 110 * hi], [0.3, 150 * hi], [1.5, 80 * hi]], dur: 1.55, from: [500, 900, 2300], to: [420, 760, 2100], fry: [24, 0.9], breath: 0.5, gain: 0.26 * loud, drive: 10, attack: 0.04, ring: 31 }, x, z)
  },
  /** The snarl as it swings. */
  attack(kind: ZombieVoice, x: number, z: number) {
    const c = ac()
    if (!c) return
    if (kind === 'brute' && sample(c, 'roar', x, z, { gain: 1, rate: 0.72, vary: 0.05, offset: 0.1, dur: 1.4, fade: 0.4, reach: 12 })) return
    if (sample(c, 'bite', x, z, { gain: kind === 'knight' ? 0.85 : 0.75, rate: kind === 'knight' ? 0.85 : 1.05, vary: 0.1 })) return
    const p = kind === 'brute' ? 0.55 : kind === 'knight' ? 0.85 : 1.15
    voice(c, { pitch: [[0, 150 * p], [0.12, 190 * p], [0.45, 95 * p]], dur: 0.5, from: [650, 1150, 2400], to: [500, 900, 2200], fry: [30, 0.7], breath: 0.8, gain: 0.55, drive: 12, attack: 0.015, ring: 67, wander: 0.05, fg: [0.8, 1, 0.7] }, x, z)
  },
  /**
   * A heavy blade cutting the air (the knight's big sweeps): Jonael's big swing with the
   * heavy one pitched down under it for weight, and a low push of air.
   */
  whoosh(x: number, z: number, big = 1) {
    const c = ac()
    if (!c) return
    const d = Math.hypot(x - listener.x, z - listener.z)
    const fall = 1 / (1 + (d / 10) ** 2)
    if (fall < 0.03) return
    const t = c.currentTime
    const got = sample(c, 'swing_big', x, z, { gain: 1.1 * big, rate: 0.9, vary: 0.05, reach: 12 })
    sample(c, 'swing_heavy', x, z, { gain: 0.8 * big, rate: 0.72, vary: 0.05, reach: 12 })
    noise(c, t, 0.4, 180, 900, 0.9, 0.35 * fall * big, 'lowpass', master!, 0.12)
    if (got) return
    noise(c, t, 0.32, 300, 1800, 1.4, 0.55 * fall, 'bandpass', master!, 0.18)
    noise(c, t + 0.1, 0.22, 2400, 900, 1.2, 0.3 * fall, 'bandpass', master!, 0.06)
  },
  /** The knight's blade landing on you: a heavy cut and a thump you feel. */
  cleave(x: number, z: number) {
    const c = ac()
    if (!c) return
    const t = c.currentTime
    sample(c, 'hit_heavy', x, z, { gain: 1, rate: 0.85, vary: 0.05, reach: 12 })
    slash(c, t, true, 0.6, true)
    tone(c, t, 0.25, 110, 40, 0.5, 'sine', bus(c))
  },
  /** The leaping slam hitting the ground: a deep boom, cracking stone, a rumble after. */
  slam(x: number, z: number) {
    const c = ac()
    if (!c) return
    const d = Math.hypot(x - listener.x, z - listener.z)
    const fall = 1 / (1 + (d / 14) ** 2)
    if (fall < 0.03) return
    const t = c.currentTime
    const o = bus(c)
    sample(c, 'hit_heavy', x, z, { gain: 1, rate: 0.6, vary: 0.04, reach: 14 })
    tone(c, t, 0.7, 85, 28, 0.85 * fall, 'sine', o)
    noise(c, t, 0.12, 3200, 900, 0.8, 0.45 * fall, 'bandpass', o, 0.002)
    noise(c, t + 0.03, 1.3, 700, 60, 0.5, 0.55 * fall, 'lowpass', o, 0.01)
  },
  /** Low hungry groan now and then while it closes in. */
  groan(kind: ZombieVoice, x: number, z: number) {
    const c = ac()
    if (!c) return
    const r = kind === 'brute' ? 0.7 : kind === 'knight' ? 0.85 : 1
    if (sample(c, pick(GROANS), x, z, { gain: 0.45, rate: r, vary: 0.1, offset: Math.random() * 0.6, dur: 1.2 + Math.random() * 0.8, fade: 0.4, reach: 6 })) return
    const p = kind === 'brute' ? 0.6 : kind === 'knight' ? 0.85 : 1
    const dur = 0.9 + Math.random() * 0.7
    voice(c, { pitch: [[0, 105 * p], [dur * 0.4, 125 * p], [dur, 78 * p]], dur, from: [480, 850, 2200], to: [620, 1000, 2300], fry: [22, 0.85], breath: 0.5, gain: 0.16, drive: 6, attack: 0.15, wander: 0.04 }, x, z)
  },
  /** A short pained grunt when you cut it (on top of the hit thud). */
  pain(kind: ZombieVoice, x: number, z: number) {
    const c = ac()
    if (!c) return
    const r = kind === 'brute' ? 0.75 : kind === 'knight' ? 0.95 : 1.2
    if (sample(c, pick(GROANS), x, z, { gain: 0.55, rate: r, vary: 0.12, offset: 0.2 + Math.random() * 1.2, dur: 0.32, fade: 0.12 })) return
    const p = kind === 'brute' ? 0.6 : kind === 'knight' ? 0.9 : 1.2
    voice(c, { pitch: [[0, 230 * p], [0.18, 130 * p]], dur: 0.24, from: [700, 1200, 2500], to: [600, 1000, 2400], fry: [35, 0.6], breath: 0.5, gain: 0.22, drive: 6, attack: 0.01 }, x, z)
  },
}

/** DEV: render a sound offline to a WAV (for listening outside the game). */
export async function renderToWav(play: () => void, seconds: number): Promise<Blob> {
  const live = { ctx, master, hitBus, verb }
  const sr = 44100
  const off = new OfflineAudioContext(2, Math.ceil(sr * seconds), sr)
  ac() // make sure the noise buffer exists
  ctx = off as unknown as AudioContext
  master = off.createGain()
  master.connect(off.destination)
  hitBus = null
  verb = null
  const lx = { ...listener }
  Object.assign(listener, { x: 0, z: 0, yaw: 0 })
  try {
    play()
  } finally {
    Object.assign(listener, lx)
  }
  const buf = await off.startRendering()
  ctx = live.ctx
  master = live.master
  hitBus = live.hitBus
  verb = live.verb
  const n = buf.length
  const out = new DataView(new ArrayBuffer(44 + n * 4))
  const str = (o: number, s: string) => [...s].forEach((ch, i) => out.setUint8(o + i, ch.charCodeAt(0)))
  str(0, 'RIFF'); out.setUint32(4, 36 + n * 4, true); str(8, 'WAVEfmt ')
  out.setUint32(16, 16, true); out.setUint16(20, 1, true); out.setUint16(22, 2, true)
  out.setUint32(24, sr, true); out.setUint32(28, sr * 4, true); out.setUint16(32, 4, true); out.setUint16(34, 16, true)
  str(36, 'data'); out.setUint32(40, n * 4, true)
  const L = buf.getChannelData(0)
  const R = buf.getChannelData(1)
  for (let i = 0; i < n; i++) {
    out.setInt16(44 + i * 4, Math.max(-1, Math.min(1, L[i]!)) * 32767, true)
    out.setInt16(46 + i * 4, Math.max(-1, Math.min(1, R[i]!)) * 32767, true)
  }
  return new Blob([out.buffer], { type: 'audio/wav' })
}
