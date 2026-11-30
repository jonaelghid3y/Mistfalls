/**
 * Fixed-timestep game loop.
 *
 * Game logic runs at a fixed rate (60 Hz by default) regardless of display refresh rate.
 * Rendering reads `alpha` to interpolate between the previous and current simulation state.
 *
 * - `timeScale` scales simulation time globally (0 = paused, 1.5 = rage mode, etc.).
 * - `localFreeze(id, ms)` freezes a single entity for hit-stop. Freezes count down in
 *   simulation time, so pausing the game also pauses an active hit-stop.
 *
 * Logic mutates refs, never React state. See docs/03-teknisk-arkitektur.md §1 and §3.1.
 */

export const FIXED_STEP = 1 / 60

/** Largest real frame delta we accept. Longer gaps (tab switch, breakpoint) are clamped. */
export const MAX_FRAME_DELTA = 0.25

export type StepFn = (dt: number, simTime: number) => void

interface Subscriber {
  fn: StepFn
  priority: number
}

export interface GameLoopOptions {
  step?: number
  maxFrameDelta?: number
}

export class GameLoop {
  readonly step: number
  readonly maxFrameDelta: number

  /** Global time scale. 0 pauses simulation without unmounting anything. */
  timeScale = 1

  private accumulator = 0
  private _simTime = 0
  private _stepCount = 0
  private _alpha = 0
  private readonly freezes = new Map<string, number>()
  private subscribers: Subscriber[] = []

  constructor(options: GameLoopOptions = {}) {
    this.step = options.step ?? FIXED_STEP
    this.maxFrameDelta = options.maxFrameDelta ?? MAX_FRAME_DELTA
  }

  /** Simulation time in seconds (scaled, excludes paused time). */
  get simTime(): number {
    return this._simTime
  }

  /** Total number of fixed steps executed. */
  get stepCount(): number {
    return this._stepCount
  }

  /** Interpolation factor 0..1 between the last two simulation states. */
  get alpha(): number {
    return this._alpha
  }

  get paused(): boolean {
    return this.timeScale === 0
  }

  /**
   * Register a fixed-step callback. Lower priority runs first.
   * Returns an unsubscribe function.
   */
  onStep(fn: StepFn, priority = 0): () => void {
    const sub: Subscriber = { fn, priority }
    this.subscribers = [...this.subscribers, sub].sort((a, b) => a.priority - b.priority)
    return () => {
      this.subscribers = this.subscribers.filter((s) => s !== sub)
    }
  }

  /**
   * Advance by a real frame delta (seconds). Runs zero or more fixed steps.
   * Returns the scaled delta that was fed into the accumulator, so other fixed-step
   * systems (e.g. Rapier) can be advanced by exactly the same amount and stay in lockstep.
   */
  advance(realDelta: number): number {
    const clamped = Math.min(Math.max(realDelta, 0), this.maxFrameDelta)
    const scaled = clamped * this.timeScale
    this.accumulator += scaled

    // Small epsilon so float drift (e.g. 6 × 1/60 summing to 0.0999…) never loses a step.
    const eps = this.step * 1e-6
    while (this.accumulator + eps >= this.step) {
      this.accumulator -= this.step
      this.runStep()
    }
    if (this.accumulator < 0) this.accumulator = 0

    this._alpha = this.accumulator / this.step
    return scaled
  }

  /** Freeze one entity for `ms` milliseconds of simulation time (hit-stop). */
  localFreeze(id: string, ms: number): void {
    if (ms <= 0) return
    const current = this.freezes.get(id) ?? 0
    // Overlapping hit-stops do not stack; the longer one wins.
    this.freezes.set(id, Math.max(current, ms))
  }

  /** Freeze several entities at once, e.g. attacker and target on a hit. */
  hitStop(ids: readonly string[], ms: number): void {
    for (const id of ids) this.localFreeze(id, ms)
  }

  isFrozen(id: string): boolean {
    return (this.freezes.get(id) ?? 0) > 0
  }

  freezeRemaining(id: string): number {
    return this.freezes.get(id) ?? 0
  }

  /** The delta an entity should integrate with this step: 0 while frozen. */
  entityDelta(id: string): number {
    return this.isFrozen(id) ? 0 : this.step
  }

  clearFreezes(): void {
    this.freezes.clear()
  }

  reset(): void {
    this.accumulator = 0
    this._simTime = 0
    this._stepCount = 0
    this._alpha = 0
    this.timeScale = 1
    this.freezes.clear()
  }

  private runStep(): void {
    // Entities query isFrozen() during the step, then the freeze ticks down.
    for (const sub of this.subscribers) sub.fn(this.step, this._simTime)

    const stepMs = this.step * 1000
    for (const [id, remaining] of this.freezes) {
      const next = remaining - stepMs
      if (next <= 1e-6) this.freezes.delete(id)
      else this.freezes.set(id, next)
    }

    this._simTime += this.step
    this._stepCount++
  }
}

/** The single game loop instance used by the running game. */
export const gameLoop = new GameLoop()
