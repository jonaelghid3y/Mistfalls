import { useEffect, useRef } from 'react'
import { playerState } from '../player/playerState'

/** Small live readout for tuning feel: speed, stamina, state. */
export function DebugHud() {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    let raf = 0
    const tick = () => {
      const p = playerState
      if (ref.current) {
        const state = p.dodging ? (p.invulnerable ? 'roll (i-frames)' : 'roll') : p.sprinting ? 'sprint' : p.speed > 0.1 ? 'run' : 'idle'
        ref.current.textContent = `${p.speed.toFixed(2)} m/s · stamina ${p.stamina.toFixed(0)} · ${state}${p.grounded ? '' : ' · air'}`
      }
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [])
  return <div className="debug-hud" ref={ref} />
}
