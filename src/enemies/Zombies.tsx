/**
 * The level's zombies, placed per encounter.
 */
import { Suspense } from 'react'
import { Zombie } from './Zombie'
import { ZOMBIES, type ZombieKind } from './zombieDefs'
import { terrainHeight } from '../world/level'

const P = new URLSearchParams(window.location.search)
/** Dev aid: `?nozombies` leaves them out. */
const OFF = P.has('nozombies')

/** Encounters from the level plan (docs/05-banplan.md section 4). They wait underground and
 * dig out when you come near. */
const SPAWNS: Array<[ZombieKind, number, number, number, boolean?]> = [
  // the jump scare: the walk from the jetty is quiet, then one bursts out of the path
  ['boy', -3.6, 36.6, 2.6, true],
  // A: the little churchyard where the path meets the village: they climb out of the graves
  ['boy', -8.6, 27.8, 1.4],
  ['boy', -7, 30.4, 1.9],
  ['boy', -10.2, 30.8, 1.6],
  // B: the plaza
  ['boy', 3, -0.5, Math.PI],
  ['boy', -3.2, -6.2, 2.8],
  ['boy', 4.2, -7.2, 3.4],
  ['boy', -2.4, 1.2, 3.1],
  ['knight', 0.4, -9.5, Math.PI],
  // C: Kvarnbacken and the gardens
  ['boy', -14, -8.2, 1.2],
  ['boy', -19.5, -0.5, 1.6],
  ['boy', -20.5, 6.5, 1.9],
  // D: along the water on the far bank
  ['knight', -44.2, -16.5, 0.2],
  ['knight', -47.6, -32, 0],
  // Kråkstigen
  ['boy', -25, -36.6, -1.5],
  // Tornplatsen: the brute waits before the tower
  ['brute', 0, -47, 0],
  ['boy', -5, -47, 0.5],
  ['boy', 5.5, -42, -0.6],
]

export function Zombies() {
  if (OFF) return null
  return (
    <Suspense fallback={null}>
      {SPAWNS.map(([kind, x, z, r, ambush], i) => (
        <Zombie key={i} def={ZOMBIES[kind]} spawn={[x, terrainHeight(x, z), z]} rotY={r} ambush={ambush} />
      ))}
    </Suspense>
  )
}
