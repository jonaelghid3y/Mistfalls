import { describe, expect, it, beforeEach } from 'vitest'
import { Vector3 } from 'three'
import { hittables, type Hittable } from './hittables'
import { blinkChain, segDist, segmentTargets } from './skills'

function target(id: string, x: number, z: number): Hittable {
  return {
    id,
    material: 'flesh',
    radius: 0.4,
    position: (o) => o.set(x, 0.5, z),
    onHit: () => {},
    alive: () => true,
  }
}

describe('skills', () => {
  beforeEach(() => hittables.clear())

  it('segDist measures distance to a segment', () => {
    expect(segDist(0, 0, 0, 10, 1, 5).d).toBeCloseTo(1)
    expect(segDist(0, 0, 0, 10, 0, 12).d).toBeCloseTo(2)
  })

  it('iaido path hits targets along the dash only', () => {
    for (const h of [target('enemy1', 0.5, 3), target('enemy2', 3, 3), target('enemy3', 0, 9)]) hittables.set(h.id, h)
    const got = segmentTargets(new Vector3(0, 0.5, 0), new Vector3(0, 0.5, 6.5), 1.1).map((h) => h.id)
    expect(got).toEqual(['enemy1'])
  })

  it('blink chains nearest-next, starting ahead', () => {
    for (const h of [target('enemy_back', 0, -2), target('enemy_a', 0, 4), target('enemy_b', 3, 6), target('enemy_far', 30, 30)])
      hittables.set(h.id, h)
    const got = blinkChain(new Vector3(0, 0.5, 0), 0, 6, 11, 7).map((h) => h.id)
    expect(got[0]).toBe('enemy_a')
    expect(got).toContain('enemy_b')
    expect(got).not.toContain('enemy_far')
  })

  it('blink never targets props', () => {
    for (const h of [target('crate1', 0, 3), target('enemy_a', 0, 8)]) hittables.set(h.id, h)
    expect(blinkChain(new Vector3(0, 0.5, 0), 0, 6, 11, 7).map((h) => h.id)).toEqual(['enemy_a'])
  })
})
