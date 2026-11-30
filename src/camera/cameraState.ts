/**
 * Camera state shared with the player controller (camera-relative movement) and gameplay
 * (screen shake). Yaw 0 looks toward -Z. Pitch > 0 looks down.
 */
export const cameraState = {
  yaw: 0,
  pitch: 0.42,
  trauma: 0,
  /** FOV kick in degrees (< 0 pushes in, > 0 punches out); eases back to 0. */
  zoom: 0,
}

/** Add screen shake, 0..1. Light hit ≈ 0.15, heavy ≈ 0.35 (docs/01-designdokument.md §7.3). */
export function addTrauma(amount: number): void {
  cameraState.trauma = Math.min(1, cameraState.trauma + amount)
}

// dev aid: headless tests read the camera
if (import.meta.env.DEV) Object.assign(window, { __cam: cameraState })
