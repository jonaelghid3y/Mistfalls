import { create } from 'zustand'

export type GraphicsQuality = 'low' | 'medium' | 'high'

export interface SettingsState {
  quality: GraphicsQuality
  masterVolume: number
  musicVolume: number
  sfxVolume: number
  mouseSensitivity: number
  invertY: boolean
  cameraShake: boolean
  set: (patch: Partial<Omit<SettingsState, 'set'>>) => void
}

const STORAGE_KEY = 'mistfall.settings.v1'

type Persisted = Omit<SettingsState, 'set'>

const defaults: Persisted = {
  quality: 'medium',
  masterVolume: 0.8,
  musicVolume: 0.7,
  sfxVolume: 0.9,
  mouseSensitivity: 1,
  invertY: false,
  cameraShake: true,
}

function load(): Persisted {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw) return { ...defaults, ...(JSON.parse(raw) as Partial<Persisted>) }
  } catch {
    // Private mode or blocked storage: fall back to defaults.
  }
  return defaults
}

export const useSettings = create<SettingsState>((set, get) => ({
  ...load(),
  set: (patch) => {
    set(patch)
    try {
      const { set: _omit, ...rest } = get()
      localStorage.setItem(STORAGE_KEY, JSON.stringify(rest))
    } catch {
      // ignore
    }
  },
}))

/** Per-quality values. Read by rendering, lighting, VFX and physics systems. */
export const QUALITY_PRESETS = {
  low: {
    dpr: 0.75,
    shadowMapSize: 1024,
    maxLights: 3,
    fogCards: 8,
    grassDensity: 0.3,
    post: false,
    ragdolls: 0,
  },
  medium: {
    dpr: 1,
    shadowMapSize: 2048,
    maxLights: 6,
    fogCards: 20,
    grassDensity: 0.7,
    post: true,
    ragdolls: 2,
  },
  high: {
    dpr: 1,
    shadowMapSize: 2048,
    maxLights: 8,
    fogCards: 32,
    grassDensity: 1,
    post: true,
    ragdolls: 4,
  },
} as const satisfies Record<GraphicsQuality, unknown>
