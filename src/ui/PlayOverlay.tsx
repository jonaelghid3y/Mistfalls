import { input } from '../core/input'
import { useGame } from '../state/game'
import { useEffect } from 'react'
import { prepareAudio, unlockAudio } from '../audio/sfx'
import { prepareMinimap } from './Minimap'

const CONTROLS: Array<[string, string]> = [
  ['Mouse', 'Look'],
  ['W A S D', 'Move'],
  ['Shift', 'Sprint'],
  ['Space', 'Roll'],
  ['Left click', 'Slash (tap for combo)'],
  ['Right click', 'Hold to charge, release to spin'],
  ['E', 'Iaido: dash through, they fall apart'],
  ['Q', 'Blink strike from enemy to enemy'],
  ['R', 'Sunder: a slash wave that splits houses'],
  ['F', 'Kick'],
  ['Esc / P', 'Pause'],
]

/** "Click to play" / pause screen. Clicking grabs the mouse (pointer lock) and starts. */
export function PlayOverlay() {
  const phase = useGame((s) => s.phase)
  const setPhase = useGame((s) => s.setPhase)
  const ready = useGame((s) => s.worldReady)
  // while the title screen is up, do the work the first click used to stall on
  useEffect(() => {
    if (!ready) return
    const id = window.setTimeout(() => {
      prepareAudio()
      prepareMinimap()
    }, 200)
    return () => window.clearTimeout(id)
  }, [ready])
  if (phase !== 'title' && phase !== 'paused') return null
  if (phase === 'title' && !ready) return null

  const start = () => {
    unlockAudio()
    input.requestPointerLock()
    setPhase('playing')
  }

  return (
    <div className="overlay" onClick={start} role="button" tabIndex={0}>
      <div className="overlay__card">
        <h1 className="overlay__title">{phase === 'title' ? 'MISTFALL' : 'Paused'}</h1>
        <p className="overlay__cta">{phase === 'title' ? 'Click to play' : 'Click to continue'}</p>
        <ul className="overlay__controls">
          {CONTROLS.map(([k, v]) => (
            <li key={k}>
              <kbd>{k}</kbd>
              <span>{v}</span>
            </li>
          ))}
        </ul>
        <p className="overlay__note">Follow the forest path to the village. Something waits there.</p>
      </div>
    </div>
  )
}
