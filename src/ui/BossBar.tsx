/**
 * The mini-boss's health bar: top centre, its name over a long blood-red bar with a pale
 * trail that drains after the hit. Updated straight from bossState each frame.
 */
import { useEffect, useRef } from 'react'
import { bossState } from '../state/boss'

export function BossBar() {
  const root = useRef<HTMLDivElement>(null)
  const fill = useRef<HTMLDivElement>(null)
  const trail = useRef<HTMLDivElement>(null)
  const name = useRef<HTMLDivElement>(null)
  useEffect(() => {
    let raf = 0
    let shown = 1
    let last = performance.now()
    const tick = () => {
      const now = performance.now()
      const dt = Math.min(0.1, (now - last) / 1000)
      last = now
      const f = Math.max(0, bossState.hp / Math.max(1, bossState.max))
      // the pale trail catches up a moment after the blow
      shown = shown < f ? f : shown + (f - shown) * Math.min(1, dt * 3)
      if (root.current) {
        root.current.classList.toggle('bossbar--on', bossState.active)
        root.current.classList.toggle('bossbar--rage', bossState.rage)
      }
      if (fill.current) fill.current.style.transform = `scaleX(${f})`
      if (trail.current) trail.current.style.transform = `scaleX(${shown})`
      if (name.current && name.current.textContent !== bossState.name) name.current.textContent = bossState.name
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [])
  return (
    <div className="bossbar" ref={root}>
      <div className="bossbar__name" ref={name} />
      <div className="bossbar__track">
        <div className="bossbar__trail" ref={trail} />
        <div className="bossbar__fill" ref={fill} />
      </div>
    </div>
  )
}
