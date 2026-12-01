/**
 * The mini mission: a run of checkpoints through the level, read by the zombies (who may
 * rise and come back), the minimap (where to go), the HUD (what to do) and the player
 * (where to come back after a fall). Plain state, ticked each fixed step from the player's
 * position (no React state).
 *
 *   intro      the hero's line on the jetty; follow the path
 *   graveyard  kill 5 in the churchyard (they keep climbing out until you have)
 *   square     kill 8 on the village square
 *   street     kill 5 on the way up the main street
 *   boss       The Gravewarden wakes before the tower
 *   escape     a scream from the tower: run back to the jetty, the dead are faster and tougher
 *   won        you made it out
 */
import { events } from '../core/events'

export type Zone = 'graveyard' | 'square' | 'street' | 'boss'
export type Stage = 'intro' | 'toGraveyard' | 'graveyard' | 'toSquare' | 'square' | 'toStreet' | 'street' | 'toBoss' | 'boss' | 'escape' | 'won'

interface StageDef {
  /** The objective line. {n} / {need} are filled in for kill counts. */
  text: string
  /** Where the minimap points. */
  goal: [number, number]
  /** Kills to clear it (for a fight). */
  need?: number
  zone?: Zone
  /** A walk stage ends on arriving within r of goal. */
  reach?: number
}

export const STAGES: Record<Stage, StageDef> = {
  intro: { text: 'Follow the forest path', goal: [-7.5, 29.5] },
  toGraveyard: { text: 'Follow the forest path to the graveyard', goal: [-7.5, 29.5], reach: 8 },
  graveyard: { text: 'Clear the graveyard', goal: [-7.5, 29.5], need: 5, zone: 'graveyard' },
  toSquare: { text: 'Go to the village square', goal: [0, -3], reach: 8 },
  square: { text: 'Hold the square', goal: [0, -3], need: 8, zone: 'square' },
  toStreet: { text: 'Fight your way up the main street', goal: [0, -25], reach: 9 },
  street: { text: 'Break through the street', goal: [0, -25], need: 5, zone: 'street' },
  toBoss: { text: 'Go to the clock tower', goal: [0, -44], reach: 10 },
  boss: { text: 'Defeat The Gravewarden', goal: [0, -47], zone: 'boss' },
  escape: { text: 'Get out of there! Run back to the jetty', goal: [-13, 52], reach: 5 },
  won: { text: 'You escaped', goal: [-13, 52] },
}

const ORDER: Stage[] = ['intro', 'toGraveyard', 'graveyard', 'toSquare', 'square', 'toStreet', 'street', 'toBoss', 'boss', 'escape', 'won']

/** Where you come back after a fall, per stage reached (the start of that stretch). */
const CHECKPOINTS: Partial<Record<Stage, [number, number]>> = {
  graveyard: [-4.5, 33],
  square: [0, 6],
  street: [0, -14],
  boss: [0, -34],
  escape: [0, -34],
}

export const mission = {
  stage: 'intro' as Stage,
  kills: 0,
  /** Seconds since this stage began. */
  t: 0,
  /** The last checkpoint reached, or null (the jetty). */
  checkpoint: null as [number, number] | null,
  /** Bumped on every change, so the HUD knows to redraw. */
  version: 0,
}

export const stageDef = () => STAGES[mission.stage]

/** The objective as shown, counts filled in. */
export function objectiveText(): string {
  const d = stageDef()
  return d.need ? `${d.text}  ${Math.min(mission.kills, d.need)} / ${d.need}` : d.text
}

function go(stage: Stage) {
  mission.stage = stage
  mission.kills = 0
  mission.t = 0
  mission.version++
  const cp = CHECKPOINTS[stage]
  if (cp) mission.checkpoint = cp
  events.emit('mission', { stage })
}

/** May a zombie of this zone climb out of the ground now? */
export function mayRise(zone: Zone | undefined): boolean {
  // the boss sleeps until you come for him
  if (zone === 'boss') return ORDER.indexOf(mission.stage) >= ORDER.indexOf('toBoss')
  return true
}

/** May a fallen zombie of this zone come back (and how soon, seconds)? -1 = stays dead. */
export function respawnDelay(zone: Zone | undefined): number {
  if (mission.stage === 'escape') return 2.5 // everything that fell gets back up
  const d = stageDef()
  if (zone && d.zone === zone && d.need && mission.kills < d.need) return 3
  return -1
}

/** The dead are faster and tougher while you run for it. */
export const escaping = () => mission.stage === 'escape'

/** A zombie of `zone` fell. */
export function reportKill(zone: Zone | undefined, boss: boolean) {
  if (boss && mission.stage === 'boss') {
    go('escape')
    return
  }
  const d = stageDef()
  if (!zone || d.zone !== zone || !d.need) return
  mission.kills++
  mission.version++
  if (mission.kills >= d.need) go(ORDER[ORDER.indexOf(mission.stage) + 1]!)
}

/** Each fixed step, with the hero's position. */
export function tickMission(dt: number, x: number, z: number) {
  mission.t += dt
  const d = stageDef()
  if (mission.stage === 'intro' && mission.t > 6) go('toGraveyard')
  else if (d.reach !== undefined && Math.hypot(x - d.goal[0], z - d.goal[1]) < d.reach) {
    if (mission.stage === 'escape') go('won')
    else go(ORDER[ORDER.indexOf(mission.stage) + 1]!)
  }
}

// dev aid: headless tests can read and jump the mission
if (import.meta.env.DEV) Object.assign(window, { __mission: mission, __go: go })
