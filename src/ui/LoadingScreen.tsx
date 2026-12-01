import { useGame } from '../state/game'

function formatMB(bytes: number) {
  return (bytes / (1024 * 1024)).toFixed(1)
}

export function LoadingScreen() {
  const phase = useGame((s) => s.phase)
  const load = useGame((s) => s.load)
  const errors = useGame((s) => s.loadErrors)
  const ready = useGame((s) => s.worldReady)
  // stays up while the world builds and its shaders compile, so nothing pops in or stutters
  const visible = phase === 'loading' || (phase === 'title' && !ready)

  return (
    <div className={`loading ${visible ? '' : 'loading--done'}`} aria-hidden={!visible}>
      <h1 className="loading__title">MISTFALL</h1>
      <div className="loading__bar" role="progressbar" aria-valuenow={Math.round(load.ratio * 100)}>
        <div className="loading__fill" style={{ transform: `scaleX(${load.ratio})` }} />
      </div>
      <p className="loading__meta">
        {phase !== 'loading'
          ? 'Lighting the lanterns…'
          : load.totalBytes > 0
            ? `${formatMB(load.loadedBytes)} / ${formatMB(load.totalBytes)} MB`
            : 'Preparing…'}
      </p>
      {errors.length > 0 && (
        <p className="loading__error">Some files failed to load. Check the console.</p>
      )}
    </div>
  )
}
