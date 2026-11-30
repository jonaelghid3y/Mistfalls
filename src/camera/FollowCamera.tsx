/**
 * Third-person follow camera (docs/01-designdokument.md §10, arkitektur §3.5).
 *
 * - Mouse orbits (yaw/pitch). Camera sits ~25° above, 6 m behind, with a small shoulder offset.
 * - The pivot follows the player with critically damped springs: snappy horizontally,
 *   softer vertically so stairs and landings don't bob the view.
 * - Light look-ahead in the direction of travel.
 * - Collision: a sphere is shape-cast from the pivot toward the camera. When something is in
 *   the way the camera jumps in immediately (never clips) and eases back out slowly.
 * - Trauma-based shake (`addTrauma`), FOV kick while sprinting.
 */
import { CAMERA_GROUPS } from '../world/groups'
import { listener } from '../audio/sfx'
import { useMemo } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { useRapier } from '@react-three/rapier'
import { useControls } from 'leva'
import { MathUtils, PerspectiveCamera, Vector3 } from 'three'
import { input } from '../core/input'
import { useGame } from '../state/game'
import { useSettings } from '../state/settings'
import { playerState } from '../player/playerState'
import { cameraState } from './cameraState'
import { shakeNoise, smoothDamp } from './smoothing'

const RAD_PER_PIXEL = 0.0024

export function FollowCamera() {
  const camera = useThree((s) => s.camera) as PerspectiveCamera
  const { world, rapier } = useRapier()

  const cfg = useControls(
    'Camera',
    {
      distance: { value: 6, min: 2, max: 12, step: 0.1 },
      height: { value: 0.85, min: 0, max: 2, step: 0.05 },
      shoulder: { value: 0.45, min: -2, max: 2, step: 0.05 },
      followXZ: { value: 0.07, min: 0, max: 0.5, step: 0.01 },
      followY: { value: 0.2, min: 0, max: 0.8, step: 0.01 },
      lookAhead: { value: 0.18, min: 0, max: 0.6, step: 0.01 },
      fov: { value: 50, min: 30, max: 80, step: 1 },
      sprintFov: { value: 5, min: 0, max: 15, step: 0.5 },
      returnTime: { value: 0.35, min: 0.05, max: 1.5, step: 0.05 },
    },
    { collapsed: true },
  )

  const st = useMemo(
    () => ({
      pivot: new Vector3().copy(playerState.position),
      vx: { v: 0 },
      vy: { v: 0 },
      vz: { v: 0 },
      dist: 6,
      vd: { v: 0 },
      fov: 50,
      time: 0,
      initialized: false,
      look: { x: 0, y: 0 },
      tmp: new Vector3(),
      dir: new Vector3(),
      right: new Vector3(),
      shoulderPt: new Vector3(),
      ball: null as InstanceType<typeof rapier.Ball> | null,
    }),
    [rapier],
  )

  useFrame((_, rawDelta) => {
    const delta = Math.min(rawDelta, 0.1)
    const phase = useGame.getState().phase
    const shakeOn = useSettings.getState().cameraShake
    st.time += delta
    if (!st.ball) st.ball = new rapier.Ball(0.22)

    // ---- orbit from mouse (only while playing) ----
    input.takeLook(st.look)
    if (phase === 'playing') {
      cameraState.yaw -= st.look.x * RAD_PER_PIXEL
      cameraState.pitch = MathUtils.clamp(cameraState.pitch + st.look.y * RAD_PER_PIXEL, -0.2, 1.25)
    }

    // ---- pivot follow ----
    const p = playerState.position
    const ahead = cfg.lookAhead
    const tx = p.x + playerState.velocity.x * ahead
    const ty = p.y + cfg.height
    const tz = p.z + playerState.velocity.z * ahead
    if (!st.initialized) {
      st.pivot.set(tx, ty, tz)
      st.initialized = true
    }
    st.pivot.x = smoothDamp(st.pivot.x, tx, st.vx, cfg.followXZ, delta)
    st.pivot.z = smoothDamp(st.pivot.z, tz, st.vz, cfg.followXZ, delta)
    st.pivot.y = smoothDamp(st.pivot.y, ty, st.vy, cfg.followY, delta)

    // ---- orbit direction ----
    const cy = Math.cos(cameraState.yaw)
    const sy = Math.sin(cameraState.yaw)
    const cp = Math.cos(cameraState.pitch)
    const sp = Math.sin(cameraState.pitch)
    st.dir.set(sy * cp, sp, cy * cp) // from pivot toward camera
    st.right.set(cy, 0, -sy)

    // ---- collision ----
    const exclude = playerState.bodyHandle >= 0 ? world.getRigidBody(playerState.bodyHandle) : undefined
    const castFrom = (from: Vector3, dir: Vector3, max: number): number => {
      const hit = world.castShape(
        from,
        { x: 0, y: 0, z: 0, w: 1 },
        dir,
        st.ball!,
        0,
        max,
        true,
        rapier.QueryFilterFlags.EXCLUDE_SENSORS | rapier.QueryFilterFlags.EXCLUDE_DYNAMIC,
        CAMERA_GROUPS, // the invisible forest walls don't push the camera in
        undefined,
        exclude,
      )
      return hit ? Math.max(0, hit.time_of_impact - 0.05) : max
    }

    // Shoulder offset first (so a wall beside the player pulls it in), then back along the orbit.
    const sh = cfg.shoulder
    let shoulderLen = Math.abs(sh)
    if (shoulderLen > 0.001) {
      st.tmp.copy(st.right).multiplyScalar(Math.sign(sh))
      shoulderLen = castFrom(st.pivot, st.tmp, shoulderLen)
      st.shoulderPt.copy(st.pivot).addScaledVector(st.tmp, shoulderLen)
    } else {
      st.shoulderPt.copy(st.pivot)
    }
    const free = castFrom(st.shoulderPt, st.dir, cfg.distance)
    if (free < st.dist) {
      st.dist = free // pull in instantly: never see through walls
      st.vd.v = 0
    } else {
      st.dist = smoothDamp(st.dist, free, st.vd, cfg.returnTime, delta)
    }
    st.dist = Math.max(0.6, st.dist)
    // the ears sit on the player, facing where the camera looks
    listener.x = playerState.position.x
    listener.z = playerState.position.z
    listener.yaw = cameraState.yaw

    camera.position.copy(st.shoulderPt).addScaledVector(st.dir, st.dist)
    camera.lookAt(st.shoulderPt)

    // ---- shake ----
    cameraState.trauma = Math.max(0, cameraState.trauma - delta * 1.4)
    if (shakeOn && cameraState.trauma > 0) {
      const s = cameraState.trauma * cameraState.trauma
      const f = st.time * 22
      camera.rotateX(0.045 * s * shakeNoise(f, 1))
      camera.rotateY(0.045 * s * shakeNoise(f, 2))
      camera.rotateZ(0.07 * s * shakeNoise(f, 3))
    }

    // ---- FOV ----
    const targetFov = cfg.fov + (playerState.sprinting ? cfg.sprintFov : 0) + cameraState.zoom
    st.fov += (targetFov - st.fov) * (1 - Math.exp(-(cameraState.zoom !== 0 ? 9 : 4) * delta))
    cameraState.zoom *= Math.exp(-2.5 * delta)
    if (Math.abs(cameraState.zoom) < 0.05) cameraState.zoom = 0
    if (Math.abs(camera.fov - st.fov) > 0.01) {
      camera.fov = st.fov
      camera.updateProjectionMatrix()
    }
  }, -10)

  return null
}
