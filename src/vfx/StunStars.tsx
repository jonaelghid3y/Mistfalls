/**
 * Stars circling the player's head while stunned: the clearest "you can't act" tell.
 */
import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { Group, MeshBasicMaterial, OctahedronGeometry } from 'three'
import { playerState } from '../player/playerState'

const N = 4

export function StunStars() {
  const g = useRef<Group>(null)
  const geo = useMemo(() => new OctahedronGeometry(0.06, 0), [])
  const mat = useMemo(() => new MeshBasicMaterial({ color: '#ffe27a', toneMapped: false }), [])
  const t = useRef(0)
  useFrame((_, delta) => {
    const grp = g.current
    if (!grp) return
    const on = playerState.stun > 0
    grp.visible = on
    if (!on) return
    t.current += delta
    grp.position.set(playerState.position.x, playerState.position.y + 0.72, playerState.position.z)
    grp.children.forEach((c, i) => {
      const a = t.current * 5 + (i / N) * Math.PI * 2
      c.position.set(Math.sin(a) * 0.3, Math.sin(a * 2) * 0.04, Math.cos(a) * 0.3)
      c.rotation.y = a * 2
    })
  })
  return (
    <group ref={g} visible={false}>
      {Array.from({ length: N }, (_, i) => (
        <mesh key={i} geometry={geo} material={mat} />
      ))}
    </group>
  )
}
