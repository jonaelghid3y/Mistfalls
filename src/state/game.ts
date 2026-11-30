import { create } from 'zustand'
import type { LoadProgress } from '../core/assets'

export type GamePhase = 'loading' | 'title' | 'playing' | 'paused' | 'gameOver'

export interface GameState {
  phase: GamePhase
  load: LoadProgress
  loadErrors: string[]
  /** Debug tools (perf panel, leva, test geometry). On with `?debug` or in dev. */
  debug: boolean
  setPhase: (phase: GamePhase) => void
  setLoad: (load: LoadProgress) => void
  setLoadErrors: (errors: string[]) => void
}

function initialDebug(): boolean {
  if (typeof window === 'undefined') return false
  const params = new URLSearchParams(window.location.search)
  if (params.has('debug')) return params.get('debug') !== '0'
  return import.meta.env.DEV
}

export const useGame = create<GameState>((set) => ({
  phase: 'loading',
  load: { loadedBytes: 0, totalBytes: 0, loadedFiles: 0, totalFiles: 0, ratio: 0 },
  loadErrors: [],
  debug: initialDebug(),
  setPhase: (phase) => set({ phase }),
  setLoad: (load) => set({ load }),
  setLoadErrors: (loadErrors) => set({ loadErrors }),
}))
