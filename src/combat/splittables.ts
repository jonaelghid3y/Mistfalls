/**
 * Structures the R slash wave can cut in half (houses). Each registers a footprint circle and
 * a split callback; the wave calls it with the cut line (a vertical plane along its path).
 */
export interface Splittable {
  id: string
  x: number
  z: number
  radius: number
  /**
   * Cut it. 'vertical': a vertical plane along (dirX, dirZ) through the origin, halves fall
   * apart sideways. 'horizontal': cut through the walls (tilted by `tilt` radians, rising to
   * the left of dir), the top slides off away from the origin.
   */
  split(mode: 'vertical' | 'horizontal', originX: number, originZ: number, dirX: number, dirZ: number, tilt?: number): void
  intact(): boolean
}

export const splittables = new Map<string, Splittable>()

export function registerSplittable(s: Splittable): () => void {
  splittables.set(s.id, s)
  return () => {
    if (splittables.get(s.id) === s) splittables.delete(s.id)
  }
}
