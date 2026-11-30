import { useGame } from '../state/game'

export function DebugHud() {
  const phase = useGame((s) => s.phase)
  return (
    <div className="debug-hud">
      <strong>M0 debug scene</strong> · {phase}
      <br />
      Click to lock mouse · WASD move · Space dash · Left click hit nearest cube · P/Esc pause
    </div>
  )
}
