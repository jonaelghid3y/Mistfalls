/**
 * Night: cold moonlight through blue-violet mist, dense fog that breathes in and out, and
 * lightning far off in the hills now and then.
 * The fog colour is also the background so the world dissolves at the edges.
 */
import { DuskEnvironment } from './DuskEnvironment'
import { useFrame } from '@react-three/fiber'
import { useRef } from 'react'
import { Color, type DirectionalLight, type FogExp2 } from 'three'
import { useThree } from '@react-three/fiber'
import { lightning } from '../vfx/screenFx'
import { playerState } from '../player/playerState'

export const FOG = '#22243a'
const FOG_C = new Color(FOG)
const STORM_C = new Color('#7f86c0')
const NO_FOG = new URLSearchParams(window.location.search).has('nofog') // dev: layout shots

export function Atmosphere() {
  const sun = useRef<DirectionalLight>(null)
  const scene = useThree((st) => st.scene)
  const storm = useRef({ next: 12 + Math.random() * 15, t: 99 })
  // keep the shadow camera centred on the player so the shadow map stays sharp
  useFrame((_, delta) => {
    // the fog breathes: thickening and thinning slowly, so the street seems to close in
    const fog = scene.fog as FogExp2 | null
    const time = performance.now() / 1000
    const sm = storm.current
    sm.next -= delta
    sm.t += delta
    if (sm.next <= 0) {
      // far lightning: the sky and fog light up for a moment (no bolt, just the glow)
      sm.next = 16 + Math.random() * 26
      sm.t = 0
      const a = Math.random() * Math.PI * 2
      lightning(playerState.position.x + Math.sin(a) * 40, 25, playerState.position.z + Math.cos(a) * 40, 0.05, 0.7)
    }
    // one slow swell of sky light (no strobing)
    const glow = sm.t < 1.6 ? Math.sin((sm.t / 1.6) * Math.PI) ** 2 * 0.6 : 0
    if (fog && !NO_FOG) {
      fog.density = 0.05 + Math.sin(time * 0.13) * 0.006 + Math.sin(time * 0.31) * 0.003
      fog.color.copy(FOG_C).lerp(STORM_C, glow * 0.45)
      if (scene.background instanceof Color) scene.background.copy(fog.color)
    }
    const l = sun.current
    if (!l) return
    const p = playerState.position
    // moonlight: high and cold from the north-west
    l.position.set(p.x - 12, 24, p.z - 14)
    l.target.position.set(p.x, 0, p.z)
    l.target.updateMatrixWorld()
  })
  return (
    <>
      <color attach="background" args={[FOG]} />
      <fogExp2 attach="fog" args={[FOG, NO_FOG ? 0.002 : 0.05]} />
      <DuskEnvironment intensity={0.28} />
      <hemisphereLight args={['#4a5590', '#15131f', 0.5]} />
      <directionalLight
        ref={sun}
        color="#a9bcff"
        intensity={1.25}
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
