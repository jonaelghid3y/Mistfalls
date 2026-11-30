import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { BoxGeometry, Color, DynamicDrawUsage, Euler, InstancedMesh, Matrix4, MeshStandardMaterial, Quaternion, Vector3 } from 'three'
import { events } from '../core/events'
import { gameLoop } from '../core/loop'
import { playerState } from '../player/playerState'
import { MAX_PARTICLES, burst, particles, stepParticles } from './particles'

/** Renders the shared particle pool and spawns debris/blood on every hit. */
export function Particles() {
  const mesh = useRef<InstancedMesh>(null)
  const geo = useMemo(() => new BoxGeometry(1, 1, 1), [])
  const mat = useMemo(() => new MeshStandardMaterial({ roughness: 0.55, metalness: 0 }), [])
  const tmp = useMemo(
    () => ({ m: new Matrix4(), q: new Quaternion(), e: new Euler(), s: new Vector3(), c: new Color(), p: new Vector3() }),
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
    let n = 0
    for (const p of particles) {
      if (!p.alive) continue
      const fade = Math.min(1, p.life / 0.35)
      const sz = p.size * fade
      tmp.e.set(p.rot.x, p.rot.y, p.rot.z)
      tmp.q.setFromEuler(tmp.e)
      if (p.kind === 2) tmp.s.set(sz * 1.6, sz * (p.vel.lengthSq() === 0 ? 0.15 : 1), sz * 1.6)
      else if (p.kind === 1) tmp.s.set(sz, sz, sz * 4)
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
  })

  return (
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
  )
}

