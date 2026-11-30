import { useEffect, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import type { PointLight } from 'three'
import { level, screenFx } from './screenFx'

/** DOM overlay for flash / impact frame / darkening (cheap: no extra render pass). */
export function ScreenFX() {
  const flashRef = useRef<HTMLDivElement>(null)
  const invRef = useRef<HTMLDivElement>(null)
  const darkRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    let raf = 0
    const tick = () => {
      if (flashRef.current) flashRef.current.style.opacity = String(Math.min(1, level(screenFx.flash)))
      if (invRef.current) invRef.current.style.opacity = level(screenFx.invert) > 0 ? '1' : '0'
      if (darkRef.current) darkRef.current.style.opacity = String(Math.min(1, level(screenFx.dark)))
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [])
  return (
    <>
      <div ref={darkRef} className="sfx-dark" />
      <div ref={invRef} className="sfx-invert" />
      <div ref={flashRef} className="sfx-flash" />
    </>
  )
}

/** Lightning light in the world. */
export function FlashLight() {
  const ref = useRef<PointLight>(null)
  useFrame(() => {
    const l = ref.current
    if (!l) return
    const v = level(screenFx.light)
    // lightning flickers: two or three pulses inside the fade
    const flick = v > 0 ? 0.6 + 0.4 * Math.sign(Math.sin(screenFx.light.t * 70)) : 0
    l.intensity = v * flick * 900
    // never toggle visibility: a light appearing changes the light count and recompiles
    // every material in the scene (a long hitch on every R slam and house cut)
    l.position.copy(screenFx.light.pos)
  })
  return <pointLight ref={ref} color="#cfd8ff" distance={60} decay={1.6} intensity={0} />
}
