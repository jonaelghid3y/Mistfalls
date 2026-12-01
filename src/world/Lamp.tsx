/**
 * Street lamps: the kit's lamppost (its lantern glass glows through the kit's lantern glow)
 * and the warm fire light. Every lit point light costs every lit pixel on screen, so the
 * lamps share a small pool of lights that follows the camera to the nearest lanterns; the
 * far ones keep only their glowing glass, which is all you see of them through the mist.
 */
import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import type { PointLight } from 'three'
import { KitProp } from './KitProp'

/** Where a lamp's flame sits for a post at pos turned rotY (the lantern hangs on the arm). */
export function lampFlame(pos: [number, number, number], rotY: number): [number, number, number] {
  const ox = 0.45
  return [pos[0] + Math.cos(rotY) * ox, pos[1] + 1.9, pos[2] - Math.sin(rotY) * ox]
}

export function Lamp({ pos, rotY = 0 }: { pos: [number, number, number]; rotY?: number; flickerSeed?: number }) {
  return <KitProp name="lamppost_banner" pos={pos} rotY={rotY} scale={16} solid={0.3} />
}

const INTENSITY = 8
/** Lights in the pool (a fixed count, so no shader ever recompiles as they move). */
const POOL = 4

export function LampLights({ flames }: { flames: Array<[number, number, number]> }) {
  const refs = useRef<Array<PointLight | null>>([])
  const order = useMemo(() => flames.map((_, i) => i), [flames])
  const d2 = useMemo(() => new Float32Array(flames.length), [flames])
  useFrame(({ camera }) => {
    const c = camera.position
    for (let i = 0; i < flames.length; i++) {
      const f = flames[i]!
      d2[i] = (f[0] - c.x) ** 2 + (f[2] - c.z) ** 2
    }
    order.sort((a, b) => d2[a]! - d2[b]!)
    // the last light of the pool fades as the next lamp comes nearly as close: no pops
    const edge = flames.length > POOL ? Math.sqrt(d2[order[POOL]!]!) : Infinity
    for (let k = 0; k < POOL; k++) {
      const l = refs.current[k]
      if (!l) continue
      const i = order[k]
      if (i === undefined) {
        l.intensity = 0
        continue
      }
      const f = flames[i]!
      l.position.set(f[0], f[1], f[2])
      const d = Math.sqrt(d2[i]!)
      const fade = Math.min(1, Math.max(0, (edge - d) / 4))
      l.intensity = INTENSITY * (k < POOL - 1 ? 1 : fade)
    }
  })
  return (
    <>
      {Array.from({ length: POOL }, (_, k) => (
        <pointLight key={k} ref={(l) => void (refs.current[k] = l)} color="#ffa552" distance={11} decay={1.6} intensity={0} />
      ))}
    </>
  )
}
