/**
 * A kit prop you can smack around and break: dynamic body, hit points, a white hit flash,
 * squash, and a shower of splinters when it gives way (docs §7: everything reacts).
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import { useFrame } from '@react-three/fiber'
import { CuboidCollider, RigidBody, type RapierRigidBody } from '@react-three/rapier'
import { Color, Group, MeshStandardMaterial, Vector3 } from 'three'
import type { SurfaceMaterial } from '../core/events'
import { events } from '../core/events'
import { registerHittable } from '../combat/hittables'
import { shatter } from '../vfx/particles'
import { sfx } from '../audio/sfx'
import { useKit } from './kit'

let counter = 0

interface Props {
  name: string
  pos: [number, number, number]
  rotY?: number
  scale: number
  hp?: number
  material?: SurfaceMaterial
  mass?: number
}

export function Breakable({ name, pos, rotY = 0, scale, hp = 30, material = 'wood', mass = 6 }: Props) {
  const kit = useKit()
  const piece = kit.get(name)
  const body = useRef<RapierRigidBody>(null)
  const visual = useRef<Group>(null)
  const [broken, setBroken] = useState(false)
  const st = useMemo(() => ({ hp, flash: 0, squash: 0, id: `prop_${name}_${counter++}` }), [hp, name])
  const mat = useMemo(() => {
    if (!piece) return null
    const m = (piece.material as MeshStandardMaterial).clone()
    m.onBeforeCompile = piece.material.onBeforeCompile
    m.customProgramCacheKey = piece.material.customProgramCacheKey
    m.emissive = new Color('#ffffff')
    m.emissiveIntensity = 0
    return m
  }, [piece])

  const half = piece ? new Vector3(piece.size.x, piece.size.y, piece.size.z).multiplyScalar(scale / 2) : new Vector3()

  useEffect(() => {
    if (broken || !piece) return
    const tmp = new Vector3()
    return registerHittable({
      id: st.id,
      material,
      radius: Math.max(half.x, half.z) + 0.1,
      alive: () => st.hp > 0,
      position(out) {
        const rb = body.current
        if (!rb) return out.set(...pos)
        const t = rb.translation()
        return out.set(t.x, t.y, t.z)
      },
      onHit(h) {
        st.hp -= h.damage
        st.flash = 1
        st.squash = 1
        const rb = body.current
        if (rb) {
          const k = h.knockback * rb.mass() * 0.35
          rb.applyImpulse({ x: h.dirX * k, y: k * (h.lift + 0.25), z: h.dirZ * k }, true)
          rb.applyTorqueImpulse({ x: h.dirZ * k * 0.15, y: (Math.random() - 0.5) * k * 0.2, z: -h.dirX * k * 0.15 }, true)
        }
        if (st.hp <= 0) {
          this.position(tmp)
          // break a moment after the impact frame so the hit-stop reads first
          setTimeout(() => {
            shatter(material, tmp, Math.max(half.x, half.y, half.z) * 2, 0)
            sfx.hit(material, true)
            events.emit('objectDestroyed', { id: st.id, class: name, material, position: { x: tmp.x, y: tmp.y, z: tmp.z } })
            setBroken(true)
          }, h.hitStopMs + 10)
        }
      },
    })
  }, [broken, piece, st, material, name, half.x, half.y, half.z, pos])

  useFrame((_, dt) => {
    if (!mat) return
    st.flash = Math.max(0, st.flash - dt * 9)
    mat.emissiveIntensity = st.flash * 0.9
    st.squash = Math.max(0, st.squash - dt * 6)
    const g = visual.current
    if (g) {
      const s = Math.sin(st.squash * Math.PI) * 0.12
      g.scale.set(scale * (1 + s), scale * (1 - s), scale * (1 + s))
    }
  })

  if (broken || !piece || !mat) return null
  return (
    <RigidBody
      ref={body}
      type="dynamic"
      colliders={false}
      position={[pos[0], pos[1] + half.y + 0.01, pos[2]]}
      rotation={[0, rotY, 0]}
      mass={mass}
      linearDamping={0.4}
      angularDamping={0.6}
    >
      <CuboidCollider args={[half.x * 0.92, half.y, half.z * 0.92]} friction={0.8} />
      <group ref={visual} position={[0, -half.y, 0]} scale={scale}>
        <mesh geometry={piece.geometry} material={mat} castShadow receiveShadow />
      </group>
    </RigidBody>
  )
}
