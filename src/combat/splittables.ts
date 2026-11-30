/**
 * Structures the R slash wave can cut in half (houses). Each registers a footprint circle and
 * a split callback; the wave calls it with the cut line (a vertical plane along its path).
 */
export interface Splittable {
  id: string
  x: number
  z: number
  radius: number
  split(originX: number, originZ: number, dirX: number, dirZ: number): void
  intact(): boolean
}

export const splittables = new Map<string, Splittable>()

export function registerSplittable(s: Splittable): () => void {
  splittables.set(s.id, s)
  return () => {
    if (splittables.get(s.id) === s) splittables.delete(s.id)
  }
}
