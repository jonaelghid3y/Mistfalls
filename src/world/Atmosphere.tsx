/**
 * Dusk: low orange sun through purple mist, cold sky fill, dense exponential fog.
 * The fog colour is also the background so the world dissolves at the edges.
 */
import { Environment } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import { useRef } from 'react'
import type { DirectionalLight } from 'three'
import { playerState } from '../player/playerState'

export const FOG = '#3b3448'
const NO_FOG = new URLSearchParams(window.location.search).has('nofog') // dev: layout shots

export function Atmosphere() {
  const sun = useRef<DirectionalLight>(null)
  // keep the shadow camera centred on the player so the shadow map stays sharp
  useFrame(() => {
    const l = sun.current
    if (!l) return
    const p = playerState.position
    l.position.set(p.x - 18, 14, p.z - 10)
    l.target.position.set(p.x, 0, p.z)
    l.target.updateMatrixWorld()
  })
  return (
    <>
      <color attach="background" args={[FOG]} />
      <fogExp2 attach="fog" args={[FOG, NO_FOG ? 0.002 : 0.045]} />
      <Environment files="/assets/hdri/sunset.exr" environmentIntensity={0.35} />
      <hemisphereLight args={['#7c6f9e', '#2a2418', 0.55]} />
      <directionalLight
        ref={sun}
        color="#ff9a5a"
        intensity={2.2}
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-camera-left={-22}
        shadow-camera-right={22}
        shadow-camera-top={22}
        shadow-camera-bottom={-22}
        shadow-camera-near={1}
        shadow-camera-far={60}
        shadow-bias={-0.0004}
        shadow-normalBias={0.03}
      />
    </>
  )
}
