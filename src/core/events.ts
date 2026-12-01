/**
 * Typed event bus. Audio, VFX, AI and UI listen; gameplay emits.
 * Systems should talk through events instead of calling each other directly.
 * See docs/03-teknisk-arkitektur.md §3.3.
 */

export interface Vec3Like {
  x: number
  y: number
  z: number
}

export type SurfaceMaterial = 'flesh' | 'wood' | 'stone' | 'glass' | 'metal' | 'crystal'

export interface HitEvent {
  attacker: string
  target: string
  damage: number
  knockback: number
  heavy: boolean
  material: SurfaceMaterial
  point: Vec3Like
  normal: Vec3Like
}

/** Every event in the game and its payload. Add new events here. */
export interface GameEvents {
  hit: HitEvent
  enemyKilled: { id: string; type: string; position: Vec3Like }
  objectDestroyed: { id: string; class: string; material: SurfaceMaterial; position: Vec3Like }
  noise: { position: Vec3Like; radius: number; source: string }
  playerDamaged: { amount: number; health: number; from: string }
  playerDied: Record<string, never>
  checkpointReached: { id: string }
  actStarted: { act: number }
  footstep: { surface: string; position: Vec3Like; sprint: boolean }
  /** A bright cut line in the air (iaido dash, blink strikes, delayed cuts). */
  slashLine: { from: Vec3Like; to: Vec3Like; width: number; life: number }
  /**
   * A crescent of light swept round a swordsman along a cut. tilt rolls the cut plane about
   * the forward axis (0 flat, ±0.6 diagonal); dir 1 cuts right-to-left, -1 left-to-right.
   */
  slashArc: { position: Vec3Like; facing: number; tilt: number; dir: 1 | -1; sweep: number; radius: number; life: number; sweepTime?: number; color?: [number, number, number]; white?: number }
  /** Cracked, broken earth where something dug its way out of the ground. */
  crater: { position: Vec3Like; radius: number }
  /** R: a giant slash wave leaves the blade. */
  sunderWave: { origin: Vec3Like; dirX: number; dirZ: number }
  /** A ground shockwave ring (heavy spin, kicks). */
  shockRing: { position: Vec3Like; radius: number; life: number; inward?: boolean }
  /** A building was cut in half. */
  structureSplit: { id: string; position: Vec3Like }
  /** The mini mission moved on to a new stage. */
  mission: { stage: string }
}

export type EventName = keyof GameEvents
export type Listener<K extends EventName> = (payload: GameEvents[K]) => void

export class EventBus<Events extends object = GameEvents> {
  private listeners = new Map<keyof Events, Set<(payload: never) => void>>()

  on<K extends keyof Events>(name: K, fn: (payload: Events[K]) => void): () => void {
    let set = this.listeners.get(name)
    if (!set) {
      set = new Set()
      this.listeners.set(name, set)
    }
    set.add(fn as (payload: never) => void)
    return () => this.off(name, fn)
  }

  once<K extends keyof Events>(name: K, fn: (payload: Events[K]) => void): () => void {
    const off = this.on(name, (payload) => {
      off()
      fn(payload)
    })
    return off
  }

  off<K extends keyof Events>(name: K, fn: (payload: Events[K]) => void): void {
    this.listeners.get(name)?.delete(fn as (payload: never) => void)
  }

  emit<K extends keyof Events>(name: K, payload: Events[K]): void {
    const set = this.listeners.get(name)
    if (!set) return
    // Copy so listeners may unsubscribe while we iterate.
    for (const fn of [...set]) {
      try {
        ;(fn as (p: Events[K]) => void)(payload)
      } catch (err) {
        // One broken listener must never take down the game loop.
        console.error(`[events] listener for "${String(name)}" threw`, err)
      }
    }
  }

  clear(): void {
    this.listeners.clear()
  }

  listenerCount(name: keyof Events): number {
    return this.listeners.get(name)?.size ?? 0
  }
}

/** The single event bus used by the running game. */
export const events = new EventBus<GameEvents>()
