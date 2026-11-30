/**
 * The hero fell: once the death has played out, the screen bleeds to black-red and offers
 * another go. Play again puts you back on the jetty, whole (the dead stay dead).
 */
import { useEffect, useRef, useState } from 'react'
import { input } from '../core/input'
import { playerState } from '../player/playerState'

/** Seconds of the fall before the screen comes up. */
const SHOW_AT = 1.7

export function GameOver() {
  const [open, setOpen] = useState(false)
  const shade = useRef<HTMLDivElement>(null)
  useEffect(() => {
    let raf = 0
    const tick = () => {
      const d = playerState.dead
      // the world darkens as the hero goes down, then the card fades in
      if (shade.current) shade.current.style.opacity = d < 0 ? '0' : String(Math.min(1, d / SHOW_AT))
      const want = d >= SHOW_AT
      setOpen((o) => {
        if (want && !o && document.pointerLockElement) document.exitPointerLock()
        return want
      })
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [])
  const again = () => {
    playerState.revive = true
    input.requestPointerLock()
  }
  return (
    <>
      <div className="gameover__shade" ref={shade} />
      {open && (
        <div className="gameover">
          <div className="gameover__card">
            <h1 className="gameover__title">You Fell</h1>
            <p className="gameover__sub">The mist closes over the village.</p>
            <button className="gameover__btn" onClick={again} autoFocus>
              Play again
            </button>
          </div>
        </div>
      )}
    </>
  )
}
