import { useEffect } from 'react'
import { useFrame } from '@react-three/fiber'
import { gameLoop } from './loop'
import { useGame } from '../state/game'

/**
 * Drives the fixed-step game loop from R3F's render loop.
 * Runs before Rapier's own stepper (priority -50 < 0), so gameplay writes kinematic targets
 * before physics steps. Both use the same 1/60 step and the same frame delta, so they stay
 * in lockstep, and Rapier keeps its render interpolation.
 */
/** Dev aid: `?slowmo=0.1` slows gameplay (headless screenshots of attacks). */
const SLOWMO = Number(new URLSearchParams(window.location.search).get('slowmo') ?? 1) || 1

export function LoopDriver() {
  const phase = useGame((s) => s.phase)

  useEffect(() => {
    gameLoop.timeScale = phase === 'playing' ? SLOWMO : 0
  }, [phase])

  useFrame((_, delta) => {
    gameLoop.advance(delta)
  }, -50)

  return null
}
