import { CuboidCollider, RigidBody } from '@react-three/rapier'
import { useKit } from './kit'

export interface PropPlacement {
  name: string
  pos: [number, number, number]
  rotY?: number
  /** Metres per kit unit. */
  scale: number
  /** Collider footprint as a share of the visual bounds (roofs overhang walls). 0 = no collider. */
  solid?: number
  /** Collider height as a share of the visual height. */
  solidH?: number
}

/** A static piece of the village kit with a simple box collider. */
export function KitProp({ name, pos, rotY = 0, scale, solid = 0.9, solidH = 1, shadow = true }: PropPlacement & { shadow?: boolean }) {
  const kit = useKit()
  const piece = kit.get(name)
  if (!piece) return null
  const sx = (piece.size.x * scale) / 2
  const sy = (piece.size.y * scale) / 2
  const sz = (piece.size.z * scale) / 2
  return (
    <RigidBody type="fixed" colliders={false} position={pos} rotation={[0, rotY, 0]}>
      {solid > 0 && (
        <CuboidCollider args={[sx * solid, sy * solidH, sz * solid]} position={[0, sy * solidH, 0]} />
      )}
      <mesh geometry={piece.geometry} material={piece.material} scale={scale} castShadow={shadow} receiveShadow />
    </RigidBody>
  )
}
