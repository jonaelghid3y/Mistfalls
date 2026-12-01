import { useEffect, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import type { PointLight } from 'three'
import { level, screenFx } from './screenFx'

/** Strongest a flash overlay ever gets (opacity). */
const MAX_FLASH = 0.22

/** DOM overlay for flash / impact frame / darkening (cheap: no extra render pass). */
export function ScreenFX() {
  const flashRef = useRef<HTMLDivElement>(null)
  const darkRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    let raf = 0
    const tick = () => {
      // Photosensitivity: flashes are capped low and soft, and the inverted impact frame
      // (a full-screen colour flip) is not drawn at all; its hit-stop timing still applies.
      if (flashRef.current) flashRef.current.style.opacity = String(Math.min(MAX_FLASH, level(screenFx.flash) * 0.3))
      if (darkRef.current) darkRef.current.style.opacity = String(Math.min(1, level(screenFx.dark)))
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [])
  return (
    <>
      <div ref={darkRef} className="sfx-dark" />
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
    // one smooth swell and fade: no strobing
    l.intensity = v * 420
    // never toggle visibility: a light appearing changes the light count and recompiles
    // every material in the scene (a long hitch on every R slam and house cut)
    l.position.copy(screenFx.light.pos)
  })
  return <pointLight ref={ref} color="#cfd8ff" distance={60} decay={1.6} intensity={0} />
}
