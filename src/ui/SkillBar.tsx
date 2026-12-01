import { useEffect, useRef } from 'react'
import { SKILLS, skillCooldown, ult, type SkillId } from '../combat/skills'
import { sfx } from '../audio/sfx'

/** Skill glyphs (24×24, stroked): drawn as light, so they glow on the dark slots. */
const ICONS: Record<SkillId, React.ReactNode> = {
  // Blink: a zig-zag of afterimages ending in a cut
  blink: (
    <>
      <path d="M3 19 9 13 7 11 13 5" />
      <path d="M13 5h-4M13 5v4" />
      <path d="M14 20 21 13" opacity="0.9" />
      <circle cx="4" cy="6" r="1" fill="currentColor" stroke="none" opacity="0.6" />
      <circle cx="18" cy="5" r="1.2" fill="currentColor" stroke="none" opacity="0.8" />
    </>
  ),
  // Iaido: the blade drawn from the scabbard in one straight flash
  iaido: (
    <>
      <path d="M3 21 15 9" />
      <path d="M15 9 20 4 21 3" strokeWidth="1.2" />
      <path d="M6 15l3 3" />
      <path d="M2 12h6M12 22v-6" opacity="0.55" />
    </>
  ),
  // Sunder: the giant crescent wave
  sunder: (
    <>
      <path d="M4 17C7 8 15 5 21 6 15 8 10 12 8 19Z" fill="currentColor" fillOpacity="0.25" />
      <path d="M2 20c5 1 11 0 19-3" opacity="0.7" />
      <path d="M12 3l1 2M17 2v2M20 9h2" opacity="0.8" />
    </>
  ),
}

const SLOTS: Array<[SkillId, string]> = [
  ['blink', 'Q'],
  ['iaido', 'E'],
  ['sunder', 'R'],
]

/** Bottom-centre rune slots: glowing glyphs with a magic ring that fills as they recharge. */
export function SkillBar() {
  const refs = useRef<Array<HTMLDivElement | null>>([])
  const bar = useRef<HTMLDivElement>(null)
  useEffect(() => {
    let raf = 0
    const was = SLOTS.map(() => true)
    let full = ult.meter >= 1
    const tick = () => {
      SLOTS.forEach(([id], i) => {
        const el = refs.current[i]
        if (!el) return
        // the ultimate charges from fighting, not from time
        const f = id === 'sunder' ? 1 - ult.meter : skillCooldown[id] / SKILLS[id].cooldown
        el.style.setProperty('--cd', String(f))
        const ready = f === 0
        el.classList.toggle('rune--ready', ready)
        if (ready && !was[i]) {
          // back: a burst of light round the slot
          el.classList.remove('rune--burst')
          void el.offsetWidth
          el.classList.add('rune--burst')
        }
        was[i] = ready
        const cd = el.querySelector('.rune__cd')
        if (cd) cd.textContent = ready || id === 'sunder' ? '' : String(Math.ceil(skillCooldown[id]))
      })
      const m = ult.meter
      if (m >= 1 && !full) sfx.ultReady()
      full = m >= 1
      if (bar.current) {
        bar.current.style.setProperty('--fill', String(m))
        bar.current.classList.toggle('ultbar--full', m >= 1)
      }
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [])
  return (
    <>
    <div className="ultbar" ref={bar}>
      <div className="ultbar__label">
        <span>Sunder</span>
        <span className="ultbar__ready">Ready: press R</span>
      </div>
      <div className="ultbar__track">
        <div className="ultbar__fill" />
      </div>
    </div>
    <div className="runes">
      {SLOTS.map(([id, key], i) => (
        <div key={id} className={`rune rune--${id}`} ref={(el) => void (refs.current[i] = el)}>
          <div className="rune__ring" />
          <div className="rune__core">
            <svg className="rune__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              {ICONS[id]}
            </svg>
            <div className="rune__cd" />
          </div>
          <div className="rune__key">
            <span>{key}</span>
          </div>
        </div>
      ))}
    </div>
    </>
  )
}
