/**
 * The level's zombies, placed per encounter.
 */
import { Suspense } from 'react'
import { Zombie } from './Zombie'
import { ZOMBIES, type ZombieKind } from './zombieDefs'
import { terrainHeight } from '../world/level'
import type { Zone } from '../game/mission'

const P = new URLSearchParams(window.location.search)
/** Dev aid: `?nozombies` leaves them out. */
const OFF = P.has('nozombies')

/** Encounters from the level plan (docs/05-banplan.md section 4). They wait underground and
 * dig out when you come near. */
const SPAWNS: Array<[ZombieKind, number, number, number, boolean?, Zone?]> = [
  // the jump scare: the walk from the jetty is quiet, then one bursts out of the path
  ['boy', -3.6, 36.6, 2.6, true],
  // A: the little churchyard where the path meets the village: they climb out of the graves
  ['boy', -8.6, 27.8, 1.4, false, 'graveyard'],
  ['boy', -7, 30.4, 1.9, false, 'graveyard'],
  ['boy', -10.2, 30.8, 1.6, false, 'graveyard'],
  // B: the plaza
  ['boy', 3, -0.5, Math.PI, false, 'square'],
  ['boy', -3.2, -6.2, 2.8, false, 'square'],
  ['boy', 4.2, -7.2, 3.4, false, 'square'],
  ['boy', -2.4, 1.2, 3.1, false, 'square'],
  ['knight', 0.4, -9.5, Math.PI, false, 'square'],
  // C: up the main street, a knight bars the way
  ['knight', -1, -22, Math.PI, false, 'street'],
  ['boy', 3, -28, Math.PI, false, 'street'],
  ['boy', -3.5, -30, Math.PI, false, 'street'],
  // Tornplatsen: the brute waits before the tower
  ['brute', 0, -47, 0, false, 'boss'],
  ['boy', -5, -47, 0.5, false, 'boss'],
  ['boy', 5.5, -42, -0.6, false, 'boss'],
  ['knight', 6, -50, -0.4, false, 'boss'],
]

export function Zombies() {
  if (OFF) return null
  return (
    <Suspense fallback={null}>
      {SPAWNS.map(([kind, x, z, r, ambush, zone], i) => (
        <Zombie key={i} def={ZOMBIES[kind]} spawn={[x, terrainHeight(x, z), z]} rotY={r} ambush={ambush} zone={zone} />
      ))}
    </Suspense>
  )
}
