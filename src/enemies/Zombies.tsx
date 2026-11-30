/**
 * The village's zombies: a few of each kind up the main street (north of the training
 * dummies), so they shamble toward you as you walk in.
 */
import { Suspense } from 'react'
import { Zombie } from './Zombie'
import { ZOMBIES, type ZombieKind } from './zombieDefs'

const P = new URLSearchParams(window.location.search)
/** Dev aid: `?nozombies` leaves them out. */
const OFF = P.has('nozombies')

const SPAWNS: Array<[ZombieKind, number, number, number]> = [
  ['boy', 0.6, 3, Math.PI],
  ['boy', -1.8, 0.5, 2.8],
  ['knight', 2.2, -2.5, 3.4],
  ['boy', -0.6, -6, 3.1],
  ['brute', 0.8, -10, Math.PI],
  ['knight', -2.4, -13, 2.9],
]

export function Zombies() {
  if (OFF) return null
  return (
    <Suspense fallback={null}>
      {SPAWNS.map(([kind, x, z, r], i) => (
        <Zombie key={i} def={ZOMBIES[kind]} spawn={[x, 0, z]} rotY={r} />
      ))}
    </Suspense>
  )
}
