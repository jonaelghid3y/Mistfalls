import { describe, expect, it } from 'vitest'
import { Input, InputBuffer, INPUT_BUFFER_MS } from './input'

describe('InputBuffer', () => {
  it('keeps a press for 150 ms', () => {
    expect(INPUT_BUFFER_MS).toBe(150)
    const b = new InputBuffer()
    b.press('attackLight', 1000)
    expect(b.peek('attackLight', 1100)).toBe(true)
    expect(b.consume('attackLight', 1150)).toBe(true)
  })

  it('drops a press older than the window', () => {
    const b = new InputBuffer()
    b.press('dodge', 1000)
    expect(b.consume('dodge', 1151)).toBe(false)
  })

  it('a press can only be consumed once', () => {
    const b = new InputBuffer()
    b.press('attackLight', 0)
    expect(b.consume('attackLight', 10)).toBe(true)
    expect(b.consume('attackLight', 20)).toBe(false)
  })

  it('actions are buffered independently', () => {
    const b = new InputBuffer()
    b.press('attackLight', 0)
    b.press('dodge', 50)
    expect(b.consume('dodge', 100)).toBe(true)
    expect(b.consume('attackLight', 100)).toBe(true)
  })

  it('a new press refreshes the window', () => {
    const b = new InputBuffer()
    b.press('attackLight', 0)
    b.press('attackLight', 140)
    expect(b.consume('attackLight', 280)).toBe(true)
  })
})

describe('Input', () => {
  const make = () => {
    let now = 0
    const inp = new Input(() => now)
    return { inp, tick: (ms: number) => (now += ms) }
  }

  it('an attack pressed during a swing is executed when the swing allows it', () => {
    const { inp, tick } = make()
    inp.codeDown('Mouse0')
    inp.codeUp('Mouse0')
    tick(120) // gameplay was busy (e.g. mid-combo) for 120 ms
    expect(inp.consume('attackLight')).toBe(true)
  })

  it('a press made too early is not executed', () => {
    const { inp, tick } = make()
    inp.codeDown('Space')
    tick(200)
    expect(inp.consume('dodge')).toBe(false)
  })

  it('key repeat does not refresh the buffer', () => {
    const { inp, tick } = make()
    inp.codeDown('Space')
    tick(100)
    inp.codeDown('Space') // OS key repeat
    tick(100)
    expect(inp.consume('dodge')).toBe(false)
  })

  it('maps WASD to a normalized move vector', () => {
    const { inp } = make()
    inp.codeDown('KeyW')
    inp.codeDown('KeyD')
    const m = inp.move()
    expect(Math.hypot(m.x, m.y)).toBeCloseTo(1, 5)
    expect(m.x).toBeGreaterThan(0)
    expect(m.y).toBeGreaterThan(0)
    inp.codeUp('KeyW')
    inp.codeUp('KeyD')
    expect(inp.move()).toEqual({ x: 0, y: 0 })
  })

  it('tracks hold time for the charged heavy attack', () => {
    const { inp, tick } = make()
    inp.codeDown('Mouse2')
    tick(400)
    expect(inp.heldFor('attackHeavy')).toBe(400)
    inp.codeUp('Mouse2')
    expect(inp.heldFor('attackHeavy')).toBe(0)
  })

  it('accumulates and resets mouse look, honouring invertY', () => {
    const { inp } = make()
    inp.invertY = true
    inp.addLook(3, 4)
    inp.addLook(1, 1)
    expect(inp.takeLook()).toEqual({ x: 4, y: -5 })
    expect(inp.takeLook()).toEqual({ x: 0, y: 0 })
  })

  it('releaseAll clears held keys and buffered presses (window blur)', () => {
    const { inp } = make()
    inp.codeDown('ShiftLeft')
    inp.codeDown('Mouse0')
    inp.releaseAll()
    expect(inp.isDown('sprint')).toBe(false)
    expect(inp.consume('attackLight')).toBe(false)
  })
})
