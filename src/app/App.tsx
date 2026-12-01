import { lazy, Suspense, useEffect, useState } from 'react'
import { PerformanceMonitor } from '@react-three/drei'
import { WarmUp } from './WarmUp'
import { Canvas } from '@react-three/fiber'
import { Physics } from '@react-three/rapier'
import { Leva } from 'leva'
import { ACESFilmicToneMapping, PCFShadowMap, SRGBColorSpace } from 'three'
import { LoopDriver } from '../core/LoopDriver'
import { useInputAttach } from '../core/useInput'
import { input } from '../core/input'
import { FIXED_STEP } from '../core/loop'
import { loadManifest, preloadAll } from '../core/assets'
import { useGame } from '../state/game'
import { QUALITY_PRESETS, useSettings } from '../state/settings'
import { TestLevel } from '../debug/TestLevel'
import { Player } from '../player/Player'
import { FollowCamera } from '../camera/FollowCamera'
import { Village } from '../world/Village'
import { VILLAGE_SPAWN, VILLAGE_SPAWN_FACING } from '../world/layout'
import { standHeight } from '../world/level'
import { PostFX } from '../world/PostFX'
import { SlashArcs } from '../vfx/SlashArcs'
import { Craters } from '../vfx/Craters'
import { StunStars } from '../vfx/StunStars'
import { DevCam } from '../debug/DevCam'
import { AnimLab } from '../debug/AnimLab'
import { Particles } from '../vfx/Particles'
import { SwordTrail } from '../vfx/SwordTrail'
import { SlashFX } from '../vfx/SlashFX'
import { ShockRings } from '../vfx/ShockRings'
import { SunderWaves } from '../combat/SunderWaves'
import { SkillBar } from '../ui/SkillBar'
import { Hud } from '../ui/Hud'
import { BossBar } from '../ui/BossBar'
import { GameOver } from '../ui/GameOver'
import { MissionHud } from '../ui/MissionHud'
import { mission } from '../game/mission'
import { playerState } from '../player/playerState'
import { Minimap } from '../ui/Minimap'
import { FlashLight, ScreenFX } from '../vfx/ScreenFX'

/** `?level=test` opens the greybox movement course instead of the village. */
const PARAMS = new URLSearchParams(window.location.search)
/** Dev aid: `?spawn=x,z` starts the player elsewhere. */
const SPAWN_OVERRIDE = PARAMS.get('spawn')?.split(',').map(Number) as [number, number] | undefined
const LEVEL =
  new URLSearchParams(window.location.search).get('level') === 'test' ? 'test' : 'village'
import { LoadingScreen } from '../ui/LoadingScreen'
import { DebugHud } from '../ui/DebugHud'
import { PlayOverlay } from '../ui/PlayOverlay'

const DebugCanvas = lazy(() => import('../debug/DebugCanvas'))

/** Lives inside the Canvas: wires input, pointer lock and pause. */
function Systems() {
  useInputAttach()

  useEffect(() => {
    const { setPhase } = useGame.getState()
    // Losing pointer lock (Esc, alt-tab) pauses the game.
    const onLockChange = () => {
      const { phase } = useGame.getState()
      // (not while the hero lies dead: the game-over screen has the mouse)
      if (!document.pointerLockElement && phase === 'playing' && playerState.dead < 0 && mission.stage !== 'won') setPhase('paused')
    }
    // P toggles pause. Read outside the fixed step, which does not run while paused.
    let raf = 0
    const tick = () => {
      if (input.consume('pause')) {
        const { phase } = useGame.getState()
        if (phase === 'playing') {
          setPhase('paused')
          if (document.pointerLockElement) document.exitPointerLock()
        }
      }
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    document.addEventListener('pointerlockchange', onLockChange)
    return () => {
      cancelAnimationFrame(raf)
      document.removeEventListener('pointerlockchange', onLockChange)
    }
  }, [])
  return null
}

function usePreload() {
  useEffect(() => {
    let cancelled = false
    const { setLoad, setPhase, setLoadErrors } = useGame.getState()
    ;(async () => {
      const manifest = await loadManifest()
      const { failed } = await preloadAll(manifest, (p) => !cancelled && setLoad(p))
      if (cancelled) return
      setLoadErrors(failed)
      // Wait for a click to start (pointer lock needs a user gesture).
      setPhase('title')
    })()
    return () => {
      cancelled = true
    }
  }, [])
}

export function App() {
  const debug = useGame((s) => s.debug)
  const phase = useGame((s) => s.phase)
  const quality = useSettings((s) => s.quality)
  const preset = QUALITY_PRESETS[quality]
  usePreload()
  // sharp on high-density screens, but never more than 1.5x the pixels (2x is 78 % more work
  // for detail the mist and the grain hide); steps down by itself if frames start to drop
  const maxDpr = Math.min(window.devicePixelRatio, 1.5) * preset.dpr
  const [dpr, setDpr] = useState(maxDpr)

  return (
    <>
      <Canvas
        shadows={{ type: PCFShadowMap }}
        dpr={dpr}
        camera={{ fov: 50, near: 0.1, far: PARAMS.has('nofog') ? 400 : 90, position: [0, 4, 9] }}
        // (the post chain renders off-screen and smooths edges with SMAA: MSAA here is wasted)
        gl={{ antialias: LEVEL !== 'village', powerPreference: 'high-performance' }}
        onCreated={({ gl, scene }) => {
          // dev aid: headless profiling reads the renderer's counters
          if (import.meta.env.DEV) Object.assign(window, { __gl: gl, __scene: scene })
          gl.toneMapping = ACESFilmicToneMapping
          gl.outputColorSpace = SRGBColorSpace
        }}
      >
        {/* the world mounts once every file is preloaded, so models load from the cache */}
        {phase !== 'loading' && (
          <Suspense fallback={null}>
            <PerformanceMonitor
              onDecline={() => setDpr((d) => Math.max(preset.dpr * 0.8, d - 0.25))}
              onIncline={() => setDpr((d) => Math.min(maxDpr, d + 0.25))}
              flipflops={3}
            />
            <Physics timeStep={FIXED_STEP} paused={phase !== 'playing'}>
              <LoopDriver />
              <Systems />
              {PARAMS.has('animlab') ? <AnimLab /> : LEVEL === 'test' ? <TestLevel /> : <Village />}
              <Player
                spawn={
                  SPAWN_OVERRIDE
                    ? [SPAWN_OVERRIDE[0], standHeight(SPAWN_OVERRIDE[0], SPAWN_OVERRIDE[1]) + 0.05, SPAWN_OVERRIDE[1]]
                    : LEVEL === 'test'
                      ? [0, 0, 0]
                      : VILLAGE_SPAWN
                }
                spawnFacing={
                  PARAMS.has('face')
                    ? Number(PARAMS.get('face'))
                    : LEVEL === 'village' && !SPAWN_OVERRIDE
                      ? VILLAGE_SPAWN_FACING
                      : undefined
                }
              />
              <FollowCamera />
              <Particles />
              <SwordTrail />
              <SlashFX />
              <SlashArcs />
              <Craters />
              <StunStars />
              <ShockRings />
              <SunderWaves />
              <FlashLight />
              <DevCam />
              <WarmUp />
              {debug && <DebugCanvas />}
            </Physics>
            {LEVEL === 'village' && <PostFX />}
          </Suspense>
        )}
      </Canvas>
      {/* useControls is used by gameplay for tuning; keep the panel hidden outside debug. */}
      <Leva
        hidden={!debug || phase === 'playing'}
        collapsed={false}
        titleBar={{ title: 'Tuning' }}
      />
      {debug && phase === 'playing' && <DebugHud />}
      <ScreenFX />
      {phase === 'playing' && <SkillBar />}
      {phase === 'playing' && <Hud />}
      {phase === 'playing' && <BossBar />}
      {phase === 'playing' && <GameOver />}
      {phase === 'playing' && <MissionHud />}
      {phase === 'playing' && LEVEL === 'village' && <Minimap />}
      <PlayOverlay />
      <LoadingScreen />
    </>
  )
}
