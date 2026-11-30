import { describe, expect, it, vi } from 'vitest'
import { EventBus, type GameEvents } from './events'

describe('EventBus', () => {
  it('delivers typed payloads and unsubscribes', () => {
    const bus = new EventBus<GameEvents>()
    const fn = vi.fn()
    const off = bus.on('noise', fn)
    bus.emit('noise', { position: { x: 1, y: 0, z: 2 }, radius: 15, source: 'glass' })
    expect(fn).toHaveBeenCalledWith({ position: { x: 1, y: 0, z: 2 }, radius: 15, source: 'glass' })
    off()
    bus.emit('noise', { position: { x: 0, y: 0, z: 0 }, radius: 1, source: 'x' })
    expect(fn).toHaveBeenCalledTimes(1)
  })

  it('once fires a single time', () => {
    const bus = new EventBus<GameEvents>()
    const fn = vi.fn()
    bus.once('actStarted', fn)
    bus.emit('actStarted', { act: 1 })
    bus.emit('actStarted', { act: 2 })
    expect(fn).toHaveBeenCalledTimes(1)
  })

  it('a throwing listener does not stop the others', () => {
    const bus = new EventBus<GameEvents>()
    const err = vi.spyOn(console, 'error').mockImplementation(() => {})
    const ok = vi.fn()
    bus.on('checkpointReached', () => {
      throw new Error('boom')
    })
    bus.on('checkpointReached', ok)
    bus.emit('checkpointReached', { id: 'cp1' })
    expect(ok).toHaveBeenCalled()
    err.mockRestore()
  })
})
