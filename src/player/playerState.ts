import { Vector3 } from 'three'

/**
 * Live player state shared with camera, HUD, AI and VFX. Mutated every step by Player.tsx;
 * read it, never write it from elsewhere. Not React state (no re-renders).
 */
export const playerState = {
  /** Interpolated render position of the capsule centre. */
  position: new Vector3(0, 0.55, 0),
  /** Feet position (render, interpolated). */
  feet: new Vector3(),
  velocity: new Vector3(),
  facing: 0,
  speed: 0,
  grounded: true,
  sprinting: false,
  dodging: false,
  invulnerable: false,
  stamina: 100,
  staminaMax: 100,
  /** Set to true by Player for one frame when landing from a fall; strength 0..1. */
  landed: 0,
  bodyHandle: -1,
  /**
   * A blow from an enemy, consumed by Player on its next step: shove, shake, damage (in
   * half hearts) and an optional stun in seconds.
   */
  hitBy: null as null | { dirX: number; dirZ: number; force: number; damage?: number; stun?: number },
  /** Held in an enemy's fist (the brute's grab): the capsule centre is pinned here. */
  held: null as null | { x: number; y: number; z: number },
  /** Seconds since the hero fell, or -1 while alive (death animation, game-over screen). */
  dead: -1,
  /** Set by the game-over screen's Play again; Player consumes it. */
  revive: false,
  /** Health in half hearts. */
  health: 12,
  healthMax: 12,
  /** Seconds of stun left (can't act: dodge the rocks and the knights' charges). */
  stun: 0,
  stunMax: 1,
  /** Seconds since the last time the player was hurt (HUD red pulse). */
  hurtT: 99,
  /** Counts deaths (HUD message). */
  deaths: 0,
}

// dev aid: headless tests read the player's state
if (import.meta.env.DEV) (window as unknown as { __ps: typeof playerState }).__ps = playerState
