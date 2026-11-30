import { describe, expect, it } from 'vitest'
import { GameLoop } from './loop'

const STEP = 1 / 60

describe('GameLoop fixed step', () => {
  it('runs exactly one step per 1/60 s regardless of frame rate', () => {
    const at144 = new GameLoop()
    const at30 = new GameLoop()
    for (let i = 0; i < 144; i++) at144.advance(1 / 144)
    for (let i = 0; i < 30; i++) at30.advance(1 / 30)
    expect(at144.stepCount).toBe(60)
    expect(at30.stepCount).toBe(60)
  })

  it('passes the fixed step to subscribers, never the frame delta', () => {
    const loop = new GameLoop()
    const dts: number[] = []
    loop.onStep((dt) => dts.push(dt))
    loop.advance(0.05)
    expect(dts).toEqual([STEP, STEP, STEP])
  })

  it('exposes interpolation alpha for the leftover time', () => {
    const loop = new GameLoop()
    loop.advance(STEP * 1.5)
    expect(loop.stepCount).toBe(1)
    expect(loop.alpha).toBeCloseTo(0.5, 5)
  })

  it('clamps huge frame gaps instead of spiralling', () => {
    const loop = new GameLoop()
    loop.advance(10) // e.g. tab was in the background
    expect(loop.stepCount).toBe(Math.round(0.25 / STEP))
  })

  it('timeScale 0 pauses and timeScale 0.5 halves simulation', () => {
    const loop = new GameLoop()
    loop.timeScale = 0
    for (let i = 0; i < 60; i++) loop.advance(STEP)
    expect(loop.stepCount).toBe(0)
    loop.timeScale = 0.5
    for (let i = 0; i < 60; i++) loop.advance(STEP)
    expect(loop.stepCount).toBe(30)
    expect(loop.simTime).toBeCloseTo(0.5, 5)
  })

  it('runs subscribers in priority order and supports unsubscribe', () => {
    const loop = new GameLoop()
    const order: string[] = []
    loop.onStep(() => order.push('physics'), 10)
    const off = loop.onStep(() => order.push('input'), -10)
    loop.onStep(() => order.push('ai'), 0)
    loop.advance(STEP)
    expect(order).toEqual(['input', 'ai', 'physics'])
    off()
    order.length = 0
    loop.advance(STEP)
    expect(order).toEqual(['ai', 'physics'])
  })
})

describe('GameLoop localFreeze (hit-stop)', () => {
  it('freezes only the given entity for the given time', () => {
    const loop = new GameLoop()
    let zombieSteps = 0
    let playerSteps = 0
    loop.onStep(() => {
      if (!loop.isFrozen('zombie')) zombieSteps++
      if (!loop.isFrozen('player')) playerSteps++
    })
    loop.localFreeze('zombie', 50) // 50 ms = 3 steps at 60 Hz
    for (let i = 0; i < 10; i++) loop.advance(STEP)
    expect(playerSteps).toBe(10)
    expect(zombieSteps).toBe(7)
    expect(loop.isFrozen('zombie')).toBe(false)
  })

  it('entityDelta is 0 while frozen and the fixed step otherwise', () => {
    const loop = new GameLoop()
    const seen: number[] = []
    loop.onStep(() => seen.push(loop.entityDelta('a')))
    loop.localFreeze('a', 90) // ceil(90 / 16.67) = 6 steps
    for (let i = 0; i < 8; i++) loop.advance(STEP)
    expect(seen).toEqual([0, 0, 0, 0, 0, 0, STEP, STEP])
  })

  it('overlapping freezes take the longest, they do not stack', () => {
    const loop = new GameLoop()
    loop.localFreeze('a', 90)
    loop.localFreeze('a', 50)
    expect(loop.freezeRemaining('a')).toBe(90)
    loop.localFreeze('a', 120)
    expect(loop.freezeRemaining('a')).toBe(120)
  })

  it('hitStop freezes attacker and target together', () => {
    const loop = new GameLoop()
    loop.hitStop(['player', 'zombie'], 50)
    expect(loop.isFrozen('player')).toBe(true)
    expect(loop.isFrozen('zombie')).toBe(true)
    expect(loop.isFrozen('other')).toBe(false)
  })

  it('freezes do not tick down while the game is paused', () => {
    const loop = new GameLoop()
    loop.localFreeze('a', 50)
    loop.timeScale = 0
    for (let i = 0; i < 100; i++) loop.advance(STEP)
    expect(loop.isFrozen('a')).toBe(true)
    loop.timeScale = 1
    for (let i = 0; i < 3; i++) loop.advance(STEP)
    expect(loop.isFrozen('a')).toBe(false)
  })
})
