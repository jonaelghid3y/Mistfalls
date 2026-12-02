/**
 * The mission on screen: the hero's line typed out in a dialogue box, a banner each
 * time the mission moves on, the tower's scream when the boss falls, and the end screen
 * when you make it back to the jetty.
 */
import { useEffect, useRef, useState } from 'react'
import { events } from '../core/events'
import { mission, STAGES, type Stage } from '../game/mission'
import { sfx } from '../audio/sfx'
import { addTrauma } from '../camera/cameraState'
import { flash } from '../vfx/screenFx'

/** What the banner says as each stage begins: a heading and the objective under it. */
const BANNERS: Partial<Record<Stage, string>> = {
  graveyard: 'The dead are rising',
  toSquare: 'Graveyard cleared',
  square: 'They are everywhere',
  toStreet: 'Square cleared',
  street: 'Break through',
  toBoss: 'Street cleared',
  boss: 'The Gravewarden',
  escape: 'Something woke in the tower',
}

/** The opening line: who says it and what. */
const SPEAKER = 'Wanderer'
const LINE = 'What is this feeling in the air...? Something is wrong.'
const LINE_AT = 1.4
const TYPE_CPS = 30
/** Seconds the box stays up once the line has finished typing. */
const HOLD = 3.4

export function MissionHud() {
  const dlg = useRef<HTMLDivElement>(null)
  const txt = useRef<HTMLDivElement>(null)
  const [banner, setBanner] = useState<{ head: string; text: string; key: number } | null>(null)
  const [won, setWon] = useState(() => mission.stage === 'won')
  useEffect(() => {
    let raf = 0
    let said = false
    let t0 = 0
    let shown = 0
    let voiced = false
    const tick = () => {
      raf = requestAnimationFrame(tick)
      const box = dlg.current
      const el = txt.current
      if (!box || !el) return
      // the opening line, once, a moment after you arrive
      if (!said && mission.stage === 'intro' && mission.t > LINE_AT) {
        said = true
        t0 = performance.now()
        box.classList.add('dialogue--open')
        voiced = false
      }
      if (!said || !t0) return
      const s = (performance.now() - t0) / 1000
      // the voice starts with the text; if the clip is still loading, it catches up briefly
      if (!voiced && s < 1.5) voiced = sfx.say('hero_wrong')
      const n = Math.min(LINE.length, Math.floor(s * TYPE_CPS))
      if (n !== shown) {
        shown = n
        el.textContent = LINE.slice(0, n)
      }
      box.classList.toggle('dialogue--done', n >= LINE.length)
      if (s > LINE.length / TYPE_CPS + HOLD) {
        box.classList.remove('dialogue--open')
        t0 = 0
      }
    }
    raf = requestAnimationFrame(tick)
    const off = events.on('mission', ({ stage }) => {
      const st = stage as Stage
      if (st === 'won') {
        setWon(true)
        if (document.pointerLockElement) document.exitPointerLock()
        return
      }
      if (st === 'escape') {
        // a shriek from the tower, higher and thinner than any of them: something worse is up there
        // after the boss's own death roar has rolled away
        window.setTimeout(() => {
          sfx.towerScream(0, -60)
          addTrauma(0.5)
          flash(0.35, 0.6)
        }, 2600)
      }
      const head = BANNERS[st]
      if (head) setBanner({ head, text: STAGES[st].text, key: mission.version })
    })
    return () => {
      cancelAnimationFrame(raf)
      off()
    }
  }, [])
  // the banner clears itself
  useEffect(() => {
    if (!banner) return
    const id = window.setTimeout(() => setBanner(null), 3600)
    return () => window.clearTimeout(id)
  }, [banner])
  return (
    <>
      <div className="dialogue" ref={dlg}>
        <div className="dialogue__name">{SPEAKER}</div>
        <div className="dialogue__text" ref={txt} />
        <div className="dialogue__more" />
      </div>
      {banner && (
        <div className={`mbanner${mission.stage === 'escape' ? ' mbanner--alarm' : ''}`} key={banner.key}>
          <div className="mbanner__head">{banner.head}</div>
          <div className="mbanner__text">{banner.text}</div>
        </div>
      )}
      {won && (
        <div className="gameover gameover--won">
          <div className="gameover__card">
            <h1 className="gameover__title">You Escaped</h1>
            <p className="gameover__sub">The mist swallows the village behind you. For now.</p>
            <button className="gameover__btn" onClick={() => window.location.reload()} autoFocus>
              Play again
            </button>
          </div>
        </div>
      )}
    </>
  )
}
