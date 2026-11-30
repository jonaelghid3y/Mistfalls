/**
 * Input: raw keyboard / mouse -> game actions.
 *
 * - Bindings use `KeyboardEvent.code`, so WASD works on any keyboard layout (incl. Swedish).
 * - Mouse look uses pointer lock.
 * - Button presses are recorded in an InputBuffer. Gameplay calls `consume(action)` when it
 *   is able to act; a press made up to 150 ms too early is still honoured. This is what makes
 *   combos and dodges feel responsive. See docs/03-teknisk-arkitektur.md §3.2.
 *
 * Gamepad will plug into the same action layer later.
 */

export const BUTTON_ACTIONS = [
  'sprint',
  'dodge',
  'attackLight',
  'attackHeavy',
  'kick',
  'skillE',
  'skillQ',
  'skillR',
  'interact',
  'lantern',
  'throw',
  'rage',
  'pause',
] as const

export type ButtonAction = (typeof BUTTON_ACTIONS)[number]

export const INPUT_BUFFER_MS = 150

/** Mouse buttons are bound as `Mouse0` (left), `Mouse1` (middle), `Mouse2` (right). */
export type InputCode = string

export interface Bindings {
  moveForward: InputCode[]
  moveBack: InputCode[]
  moveLeft: InputCode[]
  moveRight: InputCode[]
  buttons: Record<ButtonAction, InputCode[]>
}

export const DEFAULT_BINDINGS: Bindings = {
  moveForward: ['KeyW', 'ArrowUp'],
  moveBack: ['KeyS', 'ArrowDown'],
  moveLeft: ['KeyA', 'ArrowLeft'],
  moveRight: ['KeyD', 'ArrowRight'],
  buttons: {
    sprint: ['ShiftLeft', 'ShiftRight'],
    dodge: ['Space'],
    attackLight: ['Mouse0'],
    attackHeavy: ['Mouse2'],
    kick: ['KeyF'],
    skillE: ['KeyE'],
    skillQ: ['KeyQ'],
    skillR: ['KeyR'],
    interact: ['KeyV'],
    lantern: ['KeyL'],
    throw: ['KeyG'],
    rage: ['KeyT'],
    pause: ['Escape', 'KeyP'],
  },
}

/** Pure, time-injected buffer of recent presses. Unit tested. */
export class InputBuffer {
  private readonly presses = new Map<ButtonAction, number>()

  constructor(readonly windowMs: number = INPUT_BUFFER_MS) {}

  /** Record a press at time `now` (ms). A newer press replaces an older one. */
  press(action: ButtonAction, now: number): void {
    this.presses.set(action, now)
  }

  /** True if there is an unconsumed press that is still within the buffer window. */
  peek(action: ButtonAction, now: number): boolean {
    const t = this.presses.get(action)
    if (t === undefined) return false
    if (now - t > this.windowMs) {
      this.presses.delete(action)
      return false
    }
    return true
  }

  /** Use up a buffered press. Returns true at most once per press. */
  consume(action: ButtonAction, now: number): boolean {
    const ok = this.peek(action, now)
    if (ok) this.presses.delete(action)
    return ok
  }

  clear(action?: ButtonAction): void {
    if (action) this.presses.delete(action)
    else this.presses.clear()
  }
}

export interface Vec2 {
  x: number
  y: number
}

export type Clock = () => number

export class Input {
  readonly buffer: InputBuffer
  bindings: Bindings
  mouseSensitivity = 1
  invertY = false

  private readonly down = new Set<InputCode>()
  private readonly downSince = new Map<ButtonAction, number>()
  private readonly look: Vec2 = { x: 0, y: 0 }
  private readonly codeToActions = new Map<InputCode, ButtonAction[]>()
  private target: HTMLElement | null = null
  private detachFns: Array<() => void> = []

  constructor(
    private readonly clock: Clock = () => performance.now(),
    bindings: Bindings = DEFAULT_BINDINGS,
    bufferMs: number = INPUT_BUFFER_MS,
  ) {
    this.buffer = new InputBuffer(bufferMs)
    this.bindings = bindings
    this.rebuildLookup()
  }

  setBindings(bindings: Bindings): void {
    this.bindings = bindings
    this.rebuildLookup()
  }

  // ---- Raw events (public so tests and gamepad code can feed them directly) ----

  codeDown(code: InputCode): void {
    if (this.down.has(code)) return // ignore key repeat
    this.down.add(code)
    const now = this.clock()
    for (const action of this.codeToActions.get(code) ?? []) {
      if (!this.downSince.has(action)) this.downSince.set(action, now)
      this.buffer.press(action, now)
    }
  }

  codeUp(code: InputCode): void {
    this.down.delete(code)
    for (const action of this.codeToActions.get(code) ?? []) {
      if (!this.isDown(action)) this.downSince.delete(action)
    }
  }

  addLook(dx: number, dy: number): void {
    this.look.x += dx * this.mouseSensitivity
    this.look.y += dy * this.mouseSensitivity * (this.invertY ? -1 : 1)
  }

  /** Release everything, e.g. when the window loses focus. */
  releaseAll(): void {
    this.down.clear()
    this.downSince.clear()
    this.buffer.clear()
  }

  // ---- Queries used by gameplay ----

  isDown(action: ButtonAction): boolean {
    return this.bindings.buttons[action].some((c) => this.down.has(c))
  }

  /** How long (ms) the action has been held, 0 if not held. Used for the charged heavy attack. */
  heldFor(action: ButtonAction): number {
    const since = this.downSince.get(action)
    return since === undefined ? 0 : this.clock() - since
  }

  consume(action: ButtonAction): boolean {
    return this.buffer.consume(action, this.clock())
  }

  peek(action: ButtonAction): boolean {
    return this.buffer.peek(action, this.clock())
  }

  /** Movement intent in input space: x = right, y = forward. Length is at most 1. */
  move(out: Vec2 = { x: 0, y: 0 }): Vec2 {
    const any = (codes: InputCode[]) => codes.some((c) => this.down.has(c))
    let x = (any(this.bindings.moveRight) ? 1 : 0) - (any(this.bindings.moveLeft) ? 1 : 0)
    let y = (any(this.bindings.moveForward) ? 1 : 0) - (any(this.bindings.moveBack) ? 1 : 0)
    const len = Math.hypot(x, y)
    if (len > 1) {
      x /= len
      y /= len
    }
    out.x = x
    out.y = y
    return out
  }

  /** Accumulated mouse look since the last call, then reset. */
  takeLook(out: Vec2 = { x: 0, y: 0 }): Vec2 {
    out.x = this.look.x
    out.y = this.look.y
    this.look.x = 0
    this.look.y = 0
    return out
  }

  // ---- DOM wiring ----

  get pointerLocked(): boolean {
    return typeof document !== 'undefined' && document.pointerLockElement === this.target
  }

  requestPointerLock(): void {
    if (this.target && !this.pointerLocked) {
      // Safari returns undefined, Chrome returns a promise that may reject; both are fine.
      const result = this.target.requestPointerLock() as unknown
      if (result instanceof Promise) result.catch(() => {})
    }
  }

  attach(target: HTMLElement): void {
    this.detach()
    this.target = target

    const onKeyDown = (e: KeyboardEvent) => {
      if (this.codeToActions.has(e.code) || this.isMoveCode(e.code)) e.preventDefault()
      this.codeDown(e.code)
    }
    const onKeyUp = (e: KeyboardEvent) => this.codeUp(e.code)
    const onMouseDown = (e: MouseEvent) => {
      if (!this.pointerLocked) {
        this.requestPointerLock()
        return // the click that grabs the mouse is not an attack
      }
      this.codeDown(`Mouse${e.button}`)
    }
    const onMouseUp = (e: MouseEvent) => this.codeUp(`Mouse${e.button}`)
    const onMouseMove = (e: MouseEvent) => {
      // Locked: normal mouse look. Unlocked (lock refused/unsupported): drag to look.
      if (this.pointerLocked || e.buttons !== 0) this.addLook(e.movementX, e.movementY)
    }
    const onContextMenu = (e: Event) => e.preventDefault()
    const onBlur = () => this.releaseAll()
    const onLockChange = () => {
      if (!this.pointerLocked) this.releaseAll()
    }

    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    target.addEventListener('mousedown', onMouseDown)
    window.addEventListener('mouseup', onMouseUp)
    window.addEventListener('mousemove', onMouseMove)
    target.addEventListener('contextmenu', onContextMenu)
    window.addEventListener('blur', onBlur)
    document.addEventListener('pointerlockchange', onLockChange)

    this.detachFns = [
      () => window.removeEventListener('keydown', onKeyDown),
      () => window.removeEventListener('keyup', onKeyUp),
      () => target.removeEventListener('mousedown', onMouseDown),
      () => window.removeEventListener('mouseup', onMouseUp),
      () => window.removeEventListener('mousemove', onMouseMove),
      () => target.removeEventListener('contextmenu', onContextMenu),
      () => window.removeEventListener('blur', onBlur),
      () => document.removeEventListener('pointerlockchange', onLockChange),
    ]
  }

  detach(): void {
    for (const fn of this.detachFns) fn()
    this.detachFns = []
    this.target = null
    this.releaseAll()
  }

  private isMoveCode(code: InputCode): boolean {
    const b = this.bindings
    return [...b.moveForward, ...b.moveBack, ...b.moveLeft, ...b.moveRight].includes(code)
  }

  private rebuildLookup(): void {
    this.codeToActions.clear()
    for (const action of BUTTON_ACTIONS) {
      for (const code of this.bindings.buttons[action]) {
        const list = this.codeToActions.get(code) ?? []
        list.push(action)
        this.codeToActions.set(code, list)
      }
    }
  }
}

/** The single input instance used by the running game. */
/** `?inputbuffer=ms` widens the press buffer (dev aid for slow headless runs). */
const BUFFER_OVERRIDE =
  typeof window !== 'undefined' ? Number(new URLSearchParams(window.location.search).get('inputbuffer')) || 0 : 0
export const input = new Input(undefined, DEFAULT_BINDINGS, BUFFER_OVERRIDE || INPUT_BUFFER_MS)
