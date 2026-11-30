import { lazy, Suspense, useEffect } from 'react'
import { Canvas } from '@react-three/fiber'
import { Physics } from '@react-three/rapier'
import { ACESFilmicToneMapping, PCFShadowMap, SRGBColorSpace } from 'three'
import { LoopDriver } from '../core/LoopDriver'
import { useInputAttach } from '../core/useInput'
import { input } from '../core/input'
import { FIXED_STEP } from '../core/loop'
import { loadManifest, preloadAll } from '../core/assets'
import { useGame } from '../state/game'
import { QUALITY_PRESETS, useSettings } from '../state/settings'
import { LoadingScreen } from '../ui/LoadingScreen'
import { DebugHud } from '../ui/DebugHud'

const DebugCanvas = lazy(() => import('../debug/DebugCanvas'))
const DebugPanel = lazy(() => import('../debug/DebugPanel'))

/** Lives inside the Canvas: wires input and global hotkeys into the loop. */
function Systems() {
  useInputAttach()
  const setPhase = useGame((s) => s.setPhase)

  // Pause is read outside the fixed step, otherwise it could never un-pause (timeScale 0).
  useEffect(() => {
    let raf = 0
    const tick = () => {
      if (input.consume('pause')) {
        const phase = useGame.getState().phase
        if (phase === 'playing') setPhase('paused')
        else if (phase === 'paused') setPhase('playing')
      }
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [setPhase])

  return null
}

function usePreload() {
  const setLoad = useGame((s) => s.setLoad)
  const setPhase = useGame((s) => s.setPhase)
  const setLoadErrors = useGame((s) => s.setLoadErrors)
  useEffect(() => {
    let cancelled = false
    ;(async () => {
      const manifest = await loadManifest()
      const { failed } = await preloadAll(manifest, (p) => !cancelled && setLoad(p))
      if (cancelled) return
      setLoadErrors(failed)
      // Title screen arrives in M6; for now go straight into the scene.
      setPhase('playing')
    })()
    return () => {
      cancelled = true
    }
  }, [setLoad, setPhase, setLoadErrors])
}

export function App() {
  const debug = useGame((s) => s.debug)
  const phase = useGame((s) => s.phase)
  const quality = useSettings((s) => s.quality)
  const preset = QUALITY_PRESETS[quality]
  usePreload()

  return (
    <>
      <Canvas
        shadows={{ type: PCFShadowMap }}
        dpr={[preset.dpr, Math.min(window.devicePixelRatio, 2) * preset.dpr]}
        camera={{ fov: 50, near: 0.1, far: 200, position: [0, 4, 9] }}
        gl={{ antialias: true, powerPreference: 'high-performance' }}
        onCreated={({ gl }) => {
          gl.toneMapping = ACESFilmicToneMapping
          gl.outputColorSpace = SRGBColorSpace
        }}
      >
        <Suspense fallback={null}>
          <Physics timeStep={FIXED_STEP} paused={phase !== 'playing'}>
            <LoopDriver />
            <Systems />
            {debug && <DebugCanvas />}
          </Physics>
        </Suspense>
      </Canvas>
      {debug && (
        <Suspense fallback={null}>
          <DebugPanel />
        </Suspense>
      )}
      {debug && phase !== 'loading' && <DebugHud />}
      {phase === 'paused' && <div className="pause">Paused</div>}
      <LoadingScreen />
    </>
  )
}
