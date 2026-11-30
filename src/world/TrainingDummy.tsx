/**
 * Straw training dummy: an "enemy" target until the zombies arrive, so Q (blink) and E
 * (iaido) have something to lock on to. Never dies; it wobbles on a spring, flashes white
 * and spits straw when hit, and a few seconds after a cut it "heals" (resets its tilt).
 */
import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { CylinderCollider, RigidBody } from '@react-three/rapier'
import { Color, Group, MeshStandardMaterial } from 'three'
import { registerHittable } from '../combat/hittables'
import { gameLoop } from '../core/loop'

let counter = 0

export function TrainingDummy({ pos, rotY = 0 }: { pos: [number, number, number]; rotY?: number }) {
  const tilt = useRef<Group>(null)
  const st = useMemo(
    () => ({ id: `enemy_dummy${counter++}`, ax: 0, az: 0, vx: 0, vz: 0, flash: 0, spinV: 0, spin: 0 }),
    [],
  )
  const straw = useMemo(() => new MeshStandardMaterial({ color: '#b48a4a', roughness: 0.9, emissive: new Color('#ffffff'), emissiveIntensity: 0 }), [])
  const cloth = useMemo(() => new MeshStandardMaterial({ color: '#5b3a3a', roughness: 0.85, emissive: new Color('#ffffff'), emissiveIntensity: 0 }), [])
  const wood = useMemo(() => new MeshStandardMaterial({ color: '#4a3424', roughness: 0.8 }), [])

  useEffect(
    () =>
      registerHittable({
        id: st.id,
        material: 'wood',
        radius: 0.35,
        alive: () => true,
        position: (out) => out.set(pos[0], pos[1] + 0.75, pos[2]),
        onHit(h) {
          // tip away from the blow (springs back)
          const k = Math.min(3, 0.6 + h.knockback * 0.18)
          st.vx += h.dirZ * k
          st.vz -= h.dirX * k
          st.spinV += (Math.random() - 0.5) * 8
          st.flash = 1
        },
      }),
    [st, pos],
  )

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05) * gameLoop.timeScale
    if (gameLoop.isFrozen(st.id)) return
    // damped spring on the tilt angles
    for (const [a, v] of [['ax', 'vx'], ['az', 'vz']] as const) {
      st[v] += (-st[a] * 90 - st[v] * 7) * dt
      st[a] += st[v] * dt
    }
    st.spinV *= Math.exp(-4 * dt)
    st.spin += st.spinV * dt
    st.flash = Math.max(0, st.flash - dt * 6)
    const g = tilt.current
    if (g) g.rotation.set(st.ax, st.spin, st.az)
    straw.emissiveIntensity = cloth.emissiveIntensity = st.flash * 0.8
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
        <mesh material={wood} position={[0, 0.55, 0]} castShadow>
          <cylinderGeometry args={[0.05, 0.06, 1.1, 8]} />
        </mesh>
        {/* straw body, cloth sash, sack head, arm beam */}
        <mesh material={straw} position={[0, 0.62, 0]} castShadow>
          <capsuleGeometry args={[0.24, 0.32, 4, 10]} />
        </mesh>
        <mesh material={cloth} position={[0, 0.6, 0]} castShadow>
          <cylinderGeometry args={[0.255, 0.255, 0.1, 12]} />
        </mesh>
        <mesh material={cloth} position={[0, 1.1, 0]} castShadow>
          <sphereGeometry args={[0.2, 12, 10]} />
        </mesh>
        <mesh material={wood} position={[0, 0.82, 0]} rotation-z={Math.PI / 2} castShadow>
          <cylinderGeometry args={[0.035, 0.035, 0.9, 6]} />
        </mesh>
      </group>
    </group>
  )
}
