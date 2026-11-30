/**
 * Straw training dummy: an "enemy" target until the zombies arrive, so Q (blink), E (iaido)
 * and R (sunder) have something to lock on to. Never dies: it wobbles on a spring, flashes
 * white when hit, and clean cuts (iaido, sunder) take its head, its arm or its whole top
 * off. The pieces fly, bounce and lie in the street for a few seconds, then it pops back.
 * The same dismemberment idea carries over to the zombies.
 */
import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { CylinderCollider, RigidBody } from '@react-three/rapier'
import { Color, Group, MeshStandardMaterial, Vector3 } from 'three'
import { registerHittable } from '../combat/hittables'
import { gameLoop } from '../core/loop'
import { shatter } from '../vfx/particles'

let counter = 0

type PartId = 'head' | 'arm' | 'top'

interface Piece {
  off: boolean
  t: number
  pos: Vector3
  vel: Vector3
  rot: Vector3
  spin: Vector3
  home: Vector3
}

const RESPAWN = 4.5

export function TrainingDummy({ pos, rotY = 0 }: { pos: [number, number, number]; rotY?: number }) {
  const tilt = useRef<Group>(null)
  const refs = { head: useRef<Group>(null), arm: useRef<Group>(null), top: useRef<Group>(null) }
  const st = useMemo(
    () => ({ id: `enemy_dummy${counter++}`, ax: 0, az: 0, vx: 0, vz: 0, flash: 0, spinV: 0, spin: 0 }),
    [],
  )
  const pieces = useMemo<Record<PartId, Piece>>(() => {
    const p = (home: Vector3): Piece => ({ off: false, t: 0, pos: home.clone(), vel: new Vector3(), rot: new Vector3(), spin: new Vector3(), home })
    return { head: p(new Vector3(0, 1.1, 0)), arm: p(new Vector3(0, 0.82, 0)), top: p(new Vector3(0, 0.45, 0)) }
  }, [])
  const straw = useMemo(() => new MeshStandardMaterial({ color: '#b48a4a', roughness: 0.9, emissive: new Color('#ffffff'), emissiveIntensity: 0 }), [])
  const cloth = useMemo(() => new MeshStandardMaterial({ color: '#5b3a3a', roughness: 0.85, emissive: new Color('#ffffff'), emissiveIntensity: 0 }), [])
  const wood = useMemo(() => new MeshStandardMaterial({ color: '#4a3424', roughness: 0.8 }), [])

  useEffect(() => {
    const world = new Vector3()
    const cutOff = (id: PartId, dirX: number, dirZ: number, power: number) => {
      const p = pieces[id]
      if (p.off || pieces.top.off) return
      p.off = true
      p.t = 0
      p.pos.copy(p.home)
      // fly with the blow, up, and spinning hard (local frame of the dummy, close enough)
      const side = Math.random() < 0.5 ? -1 : 1
      p.vel.set(dirX * power + side * 0.8, 3.2 + Math.random() * 1.8 + Math.min(power, 10) * 0.25, dirZ * power)
      p.rot.set(0, 0, 0)
      p.spin.set((Math.random() - 0.5) * 18, (Math.random() - 0.5) * 10, (Math.random() - 0.5) * 18)
      world.set(pos[0] + p.home.x, pos[1] + p.home.y, pos[2] + p.home.z)
      shatter('wood', world, id === 'top' ? 0.9 : 0.4, pos[1])
    }
    return registerHittable({
      id: st.id,
      material: 'wood',
      radius: 0.35,
      alive: () => true,
      position: (out) => out.set(pos[0], pos[1] + 0.75, pos[2]),
      onHit(hit) {
        // the blow direction in the dummy's own frame (it may be turned)
        const c = Math.cos(rotY)
        const sn = Math.sin(rotY)
        const h = { ...hit, dirX: hit.dirX * c - hit.dirZ * sn, dirZ: hit.dirX * sn + hit.dirZ * c }
        // tip away from the blow (springs back)
        const k = Math.min(3, 0.6 + h.knockback * 0.18)
        st.vx += h.dirZ * k
        st.vz -= h.dirX * k
        st.spinV += (Math.random() - 0.5) * 8
        st.flash = 1
        if (!h.cut && h.knockback >= 14) {
          // a kick or a full blast knocks the whole top clean off and sends it flying far
          cutOff('top', h.dirX, h.dirZ, h.knockback * 0.5)
        } else if (h.cut) {
          // big cuts take the whole top half, clean draws a head or an arm
          const pick: PartId = h.damage >= 8 ? 'top' : Math.random() < 0.55 ? 'head' : 'arm'
          cutOff(pick, h.dirX, h.dirZ, 2.5 + h.knockback * 0.3)
        }
      },
    })
  }, [st, pos, rotY, pieces])

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05) * gameLoop.timeScale
    if (!gameLoop.isFrozen(st.id)) {
      // damped spring on the tilt angles
      for (const [a, v] of [['ax', 'vx'], ['az', 'vz']] as const) {
        st[v] += (-st[a] * 90 - st[v] * 7) * dt
        st[a] += st[v] * dt
      }
      st.spinV *= Math.exp(-4 * dt)
      st.spin += st.spinV * dt
      st.flash = Math.max(0, st.flash - dt * 6)
    }
    const g = tilt.current
    if (g) g.rotation.set(st.ax, st.spin, st.az)
    straw.emissiveIntensity = cloth.emissiveIntensity = st.flash * 0.8

    for (const id of ['head', 'arm', 'top'] as PartId[]) {
      const p = pieces[id]
      const o = refs[id].current
      if (!o) continue
      if (p.off) {
        p.t += dt
        // ballistic, bounce on the street, then lie still
        p.vel.y -= 16 * dt
        p.pos.addScaledVector(p.vel, dt)
        p.rot.addScaledVector(p.spin, dt)
        const floor = id === 'top' ? -0.05 : -0.1
        if (p.pos.y < floor) {
          p.pos.y = floor
          p.vel.y = Math.abs(p.vel.y) * 0.35
          p.vel.x *= 0.6
          p.vel.z *= 0.6
          p.spin.multiplyScalar(0.55)
        }
        o.position.copy(p.pos).sub(p.home)
        o.rotation.set(p.rot.x, p.rot.y, p.rot.z)
        if (p.t > RESPAWN) {
          p.off = false
          p.t = 0
        }
      } else {
        // pop back in after a respawn
        p.t = Math.min(1, p.t + dt * 4)
        o.position.set(0, 0, 0)
        o.rotation.set(0, 0, 0)
        o.scale.setScalar(0.3 + 0.7 * Math.sin((p.t * Math.PI) / 2))
      }
    }
  })

  return (
    <group position={pos} rotation-y={rotY}>
      <RigidBody type="dynamic" colliders={false} lockTranslations lockRotations position={[0, 0.7, 0]}>
        <CylinderCollider args={[0.7, 0.28]} />
      </RigidBody>
      <mesh material={wood} position={[0, 0.12, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[0.32, 0.38, 0.24, 10]} />
      </mesh>
      <group ref={tilt} position={[0, 0.2, 0]}>
        {/* the stump that stays: post and the lower half of the straw body */}
        <mesh material={wood} position={[0, 0.3, 0]} castShadow>
          <cylinderGeometry args={[0.05, 0.06, 0.6, 8]} />
        </mesh>
        <mesh material={straw} position={[0, 0.42, 0]} castShadow>
          <cylinderGeometry args={[0.24, 0.2, 0.2, 12]} />
        </mesh>
        {/* the top half: body, sash, and the head and arm that can come off on their own */}
        <group ref={refs.top} position={[0, 0, 0]}>
          <mesh material={straw} position={[0, 0.7, 0]} castShadow>
            <capsuleGeometry args={[0.24, 0.2, 4, 10]} />
          </mesh>
          <mesh material={cloth} position={[0, 0.6, 0]} castShadow>
            <cylinderGeometry args={[0.255, 0.255, 0.1, 12]} />
          </mesh>
          <group ref={refs.head}>
            <mesh material={cloth} position={[0, 1.1, 0]} castShadow>
              <sphereGeometry args={[0.2, 12, 10]} />
            </mesh>
          </group>
          <group ref={refs.arm}>
            <mesh material={wood} position={[0, 0.82, 0]} rotation-z={Math.PI / 2} castShadow>
              <cylinderGeometry args={[0.035, 0.035, 0.9, 6]} />
            </mesh>
          </group>
        </group>
      </group>
    </group>
  )
}
