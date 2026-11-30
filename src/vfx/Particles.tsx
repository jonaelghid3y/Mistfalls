import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import {
  BoxGeometry,
  Color,
  DynamicDrawUsage,
  Euler,
  IcosahedronGeometry,
  InstancedMesh,
  Matrix4,
  MeshStandardMaterial,
  Quaternion,
  Vector3,
} from 'three'
import { events } from '../core/events'
import { gameLoop } from '../core/loop'
import { playerState } from '../player/playerState'
import { MAX_PARTICLES, burst, particles, stepParticles } from './particles'

/** Renders the shared particle pool and spawns debris/blood on every hit. */
export function Particles() {
  const mesh = useRef<InstancedMesh>(null)
  const blood = useRef<InstancedMesh>(null)
  const geo = useMemo(() => new BoxGeometry(1, 1, 1), [])
  // round, wet-looking drops for blood (boxes read as debris)
  const dropGeo = useMemo(() => new IcosahedronGeometry(1, 1), [])
  const dropMat = useMemo(() => new MeshStandardMaterial({ roughness: 0.18, metalness: 0.15 }), [])
  const mat = useMemo(() => new MeshStandardMaterial({ roughness: 0.55, metalness: 0 }), [])
  const tmp = useMemo(
    () => ({
      m: new Matrix4(),
      q: new Quaternion(),
      e: new Euler(),
      s: new Vector3(),
      c: new Color(),
      p: new Vector3(),
      up: new Vector3(0, 1, 0),
      d: new Vector3(),
    }),
    [],
  )

  useEffect(
    () =>
      events.on('hit', (h) => {
        tmp.p.set(h.point.x, h.point.y, h.point.z)
        burst(h.material, tmp.p, -h.normal.x, -h.normal.z, h.heavy, playerState.feet.y)
      }),
    [tmp],
  )

  useFrame((_, delta) => {
    const im = mesh.current
    if (!im) return
    const dt = Math.min(delta, 0.05) * gameLoop.timeScale
    stepParticles(dt)
    const bm = blood.current
    let n = 0
    let nb = 0
    for (const p of particles) {
      if (!p.alive) continue
      if (p.kind === 2 && bm) {
        const v2 = p.vel.lengthSq()
        if (v2 > 0) {
          // in flight: a drop stretched along its velocity
          tmp.d.copy(p.vel).normalize()
          tmp.q.setFromUnitVectors(tmp.up, tmp.d)
          const st = 1 + Math.min(2.5, Math.sqrt(v2) * 0.25)
          tmp.s.set(p.size, p.size * st, p.size)
        } else {
          // landed: a flat stain that spreads a little, then soaks away
          const age = p.maxLife - p.life
          const spread = 1.6 + Math.min(1, age * 3) * 0.8
          const fade = Math.min(1, p.life / 1.2)
          tmp.e.set(0, p.rot.y, 0)
          tmp.q.setFromEuler(tmp.e)
          tmp.s.set(p.size * spread * fade, p.size * 0.12, p.size * spread * 0.8 * fade)
        }
        tmp.m.compose(p.pos, tmp.q, tmp.s)
        bm.setMatrixAt(nb, tmp.m)
        bm.setColorAt(nb, p.color)
        nb++
        continue
      }
      const fade = Math.min(1, p.life / 0.35)
      const sz = p.size * fade
      tmp.e.set(p.rot.x, p.rot.y, p.rot.z)
      tmp.q.setFromEuler(tmp.e)
      if (p.kind === 1) tmp.s.set(sz, sz, sz * 4)
      else tmp.s.set(sz, sz * 0.45, sz * 1.6)
      tmp.m.compose(p.pos, tmp.q, tmp.s)
      im.setMatrixAt(n, tmp.m)
      tmp.c.copy(p.color)
      if (p.kind === 1) tmp.c.multiplyScalar(6) // sparks glow into bloom
      im.setColorAt(n, tmp.c)
      n++
    }
    im.count = n
    im.instanceMatrix.needsUpdate = true
    if (im.instanceColor) im.instanceColor.needsUpdate = true
    if (bm) {
      bm.count = nb
      bm.instanceMatrix.needsUpdate = true
      if (bm.instanceColor) bm.instanceColor.needsUpdate = true
    }
  })

  return (
    <>
      <instancedMesh
        ref={(m) => {
          mesh.current = m
          if (m) {
            m.instanceMatrix.setUsage(DynamicDrawUsage)
            if (!m.instanceColor) m.setColorAt(0, new Color())
          }
        }}
        args={[geo, mat, MAX_PARTICLES]}
        castShadow
        frustumCulled={false}
      />
      <instancedMesh
        ref={(m) => {
          blood.current = m
          if (m) {
            m.instanceMatrix.setUsage(DynamicDrawUsage)
            // nothing to draw until the first drop (unset instances are 1 m spheres at the origin)
            m.count = 0
            if (!m.instanceColor) m.setColorAt(0, new Color())
          }
        }}
        args={[dropGeo, dropMat, MAX_PARTICLES]}
        frustumCulled={false}
      />
    </>
  )
}
