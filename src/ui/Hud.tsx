/**
 * Player HUD: hearts (top left), a STUNNED bar when knocked senseless, and a red pulse at
 * the screen edges when hurt. Updated straight from playerState each frame (no re-renders).
 */
import { useEffect, useRef } from 'react'
import { playerState } from '../player/playerState'

const HEARTS = 6

export function Hud() {
  const hearts = useRef<Array<HTMLDivElement | null>>([])
  const stun = useRef<HTMLDivElement>(null)
  const stunFill = useRef<HTMLDivElement>(null)
  const hurt = useRef<HTMLDivElement>(null)
  const died = useRef<HTMLDivElement>(null)
  useEffect(() => {
    let raf = 0
    let lastHp = -1
    let deaths = playerState.deaths
    let diedT = 99
    let last = performance.now()
    const tick = () => {
      const now = performance.now()
      const dt = (now - last) / 1000
      last = now
      const hp = playerState.health
      if (hp !== lastHp) {
        hearts.current.forEach((el, i) => {
          if (!el) return
          const v = Math.max(0, Math.min(2, hp - i * 2))
          el.dataset.fill = String(v)
          // the heart that just broke gives a little jolt
          if (lastHp >= 0 && hp < lastHp && v < Math.max(0, Math.min(2, lastHp - i * 2))) {
            el.classList.remove('heart--hit')
            void el.offsetWidth
            el.classList.add('heart--hit')
          }
        })
        lastHp = hp
      }
      const s = playerState.stun
      if (stun.current) stun.current.style.opacity = s > 0 ? '1' : '0'
      if (stunFill.current) stunFill.current.style.transform = `scaleX(${s > 0 ? s / Math.max(0.01, playerState.stunMax) : 0})`
      if (hurt.current) {
        const h = Math.max(0, 1 - playerState.hurtT / 0.5)
        const low = hp <= 2 ? 0.25 + 0.15 * Math.sin(now / 180) : 0
        hurt.current.style.opacity = String(Math.max(h, low))
      }
      if (playerState.deaths !== deaths) {
        deaths = playerState.deaths
        diedT = 0
      }
      diedT += dt
      if (died.current) died.current.style.opacity = diedT < 2.2 ? String(Math.min(1, (2.2 - diedT) * 2)) : '0'
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [])
  return (
    <>
      <div className="hurt" ref={hurt} />
      <div className="hearts">
        {Array.from({ length: HEARTS }, (_, i) => (
          <div key={i} className="heart" data-fill="2" ref={(el) => void (hearts.current[i] = el)} />
        ))}
      </div>
      <div className="stunbar" ref={stun}>
        <svg className="stunbar__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
          <path d="M12 12m-2 0a2 2 0 1 0 4 0a4 4 0 1 0 -8 0a6 6 0 1 0 12 0a8 8 0 1 0 -16 0" />
          <path d="M19 3l.8 1.6 1.7.3-1.2 1.2.3 1.7-1.6-.8-1.6.8.3-1.7-1.2-1.2 1.7-.3Z" fill="currentColor" stroke="none" />
        </svg>
        <div className="stunbar__track">
          <div className="stunbar__fill" ref={stunFill} />
        </div>
      </div>
      <div className="died" ref={died}>
        You fell
      </div>
    </>
  )
}
