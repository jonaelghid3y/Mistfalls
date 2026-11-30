import { useEffect, useRef } from 'react'
import { SKILLS, skillCooldown, type SkillId } from '../combat/skills'

const SLOTS: Array<[SkillId, string, string]> = [
  ['blink', 'Q', 'Blink'],
  ['iaido', 'E', 'Iaido'],
  ['sunder', 'R', 'Sunder'],
]

/** Bottom-centre skill slots with a cooldown sweep. */
export function SkillBar() {
  const refs = useRef<Array<HTMLDivElement | null>>([])
  useEffect(() => {
    let raf = 0
    const tick = () => {
      SLOTS.forEach(([id], i) => {
        const el = refs.current[i]
        if (!el) return
        const f = skillCooldown[id] / SKILLS[id].cooldown
        el.style.setProperty('--cd', String(f))
        el.classList.toggle('skill--ready', f === 0)
      })
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [])
  return (
    <div className="skillbar">
      {SLOTS.map(([id, key, name], i) => (
        <div key={id} className="skill" ref={(el) => void (refs.current[i] = el)}>
          <kbd>{key}</kbd>
          <span>{name}</span>
        </div>
      ))}
    </div>
  )
}
