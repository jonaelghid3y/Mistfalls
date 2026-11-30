import { Vector3 } from 'three'

/** World positions of the player's blade tip and base, updated every render frame. */
export const weaponTips = {
  tip: new Vector3(),
  base: new Vector3(),
  valid: false,
}
