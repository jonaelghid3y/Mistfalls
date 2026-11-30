/**
 * Thin stamina arc on the ground around the player. Only visible while stamina is not full
 * (docs/01-designdokument.md §11).
 */
import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { MathUtils, type Mesh, type MeshBasicMaterial, RingGeometry } from 'three'
import { playerState } from './playerState'

const SEGMENTS = 48

export function StaminaRing() {
  const mesh = useRef<Mesh>(null)
  const geo = useMemo(() => new RingGeometry(0.5, 0.56, SEGMENTS, 1, 0, Math.PI * 2), [])
  const st = useMemo(() => ({ shown: 0, last: -1 }), [])

  useFrame((_, delta) => {
    const m = mesh.current
    if (!m) return
    const ratio = playerState.stamina / playerState.staminaMax
    const want = ratio < 0.999 ? 1 : 0
    st.shown += (want - st.shown) * (1 - Math.exp(-(want ? 12 : 3) * delta))
    const mat = m.material as MeshBasicMaterial
    mat.opacity = st.shown * 0.85
    m.visible = st.shown > 0.01
    m.position.copy(playerState.feet).setY(playerState.feet.y + 0.03)
    // Rebuild the arc only when it changes noticeably.
    const q = Math.round(ratio * SEGMENTS)
    if (q !== st.last) {
      st.last = q
      const next = new RingGeometry(0.5, 0.56, SEGMENTS, 1, Math.PI / 2, Math.max(0.001, (q / SEGMENTS) * Math.PI * 2))
      m.geometry.dispose()
      m.geometry = next
    }
    mat.color.setHSL(MathUtils.lerp(0.0, 0.1, ratio), 0.9, 0.6)
  })

  return (
    <mesh ref={mesh} geometry={geo} rotation-x={-Math.PI / 2} renderOrder={5}>
      <meshBasicMaterial transparent depthWrite={false} toneMapped={false} />
    </mesh>
  )
}
