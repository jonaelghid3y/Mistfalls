import { interactionGroups } from '@react-three/rapier'

/** Collision groups. Everything defaults to all groups; the level's invisible walls live
 * only in group 1 so the camera's collision probe (group 0 only) passes through them. */
export const WALL_GROUPS = interactionGroups(1)
export const CAMERA_GROUPS = interactionGroups(0, [0])
