/**
 * Night: cold moonlight through blue-violet mist, dense fog that breathes in and out, and
 * lightning far off in the hills now and then.
 * The fog colour is also the background so the world dissolves at the edges.
 */
import { DuskEnvironment } from './DuskEnvironment'
import { useFrame } from '@react-three/fiber'
import { useRef } from 'react'
import { Color, Vector3, type DirectionalLight, type FogExp2 } from 'three'
import { useThree } from '@react-three/fiber'
import { lightning } from '../vfx/screenFx'
import { playerState } from '../player/playerState'

export const FOG = '#1d2231'
const FOG_C = new Color(FOG)
const STORM_C = new Color('#7d8eb0')
const NO_FOG = new URLSearchParams(window.location.search).has('nofog') // dev: layout shots

/** Moonlight: high and cold from the north-west (offset from the lit point to the light). */
export const MOON_OFFSET = new Vector3(-12, 24, -14)
/** Half the width of the square the moon's shadow map covers, metres. */
const SHADOW_HALF = 26
const SHADOW_RES = 2048
/** Layer of the things only the shadow pass draws (the trees' shadow cards). */
export const SHADOW_ONLY_LAYER = 1

// the shadow camera's own axes, fixed because the moon doesn't move
const L_DIR = MOON_OFFSET.clone().negate().normalize()
const L_RIGHT = new Vector3().crossVectors(L_DIR, new Vector3(0, 1, 0)).normalize()
const L_UP = new Vector3().crossVectors(L_RIGHT, L_DIR).normalize()
const TEXEL = (SHADOW_HALF * 2) / SHADOW_RES
const tv = new Vector3()
const tc = new Vector3()

export function Atmosphere() {
  const sun = useRef<DirectionalLight>(null)
  const scene = useThree((st) => st.scene)
  const camera = useThree((st) => st.camera)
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
    // the shadow square sits a little ahead of the hero, where the camera looks, and moves
    // in whole shadow-map texels: a map that slides by fractions of a texel makes every
    // shadow edge crawl and flicker as you walk
    const p = playerState.position
    camera.getWorldDirection(tc)
    tc.y = 0
    if (tc.lengthSq() > 1e-6) tc.normalize()
    tv.set(p.x + tc.x * 8, 0, p.z + tc.z * 8)
    const r = Math.round(tv.dot(L_RIGHT) / TEXEL) * TEXEL
    const u = Math.round(tv.dot(L_UP) / TEXEL) * TEXEL
    const f = tv.dot(L_DIR)
    tv.copy(L_RIGHT).multiplyScalar(r).addScaledVector(L_UP, u).addScaledVector(L_DIR, f)
    l.target.position.copy(tv)
    l.position.copy(tv).add(MOON_OFFSET)
    l.target.updateMatrixWorld()
  })
  return (
    <>
      <color attach="background" args={[FOG]} />
      <fogExp2 attach="fog" args={[FOG, NO_FOG ? 0.002 : 0.05]} />
      <DuskEnvironment intensity={0.28} />
      <hemisphereLight args={['#4f6684', '#17140f', 0.5]} />
      <directionalLight
        ref={(l) => {
          sun.current = l
          // the shadow pass also draws the shadow-only layer (the trees' shadow cards)
          l?.shadow.camera.layers.enable(SHADOW_ONLY_LAYER)
        }}
        color="#b4c6ea"
        intensity={1.25}
        castShadow
        shadow-mapSize={[SHADOW_RES, SHADOW_RES]}
        shadow-camera-left={-SHADOW_HALF}
        shadow-camera-right={SHADOW_HALF}
        shadow-camera-top={SHADOW_HALF}
        shadow-camera-bottom={-SHADOW_HALF}
        shadow-camera-near={1}
        shadow-camera-far={60}
        shadow-bias={-0.0004}
        shadow-normalBias={0.03}
      />
    </>
  )
}
