/**
 * Street lamp: the kit's lamppost (its lantern glass glows through the kit's lantern glow)
 * plus one steady warm fire light. No flicker and no extra bulb: the flame sits inside the
 * lantern and burns evenly.
 */
import { KitProp } from './KitProp'

export function Lamp({ pos, rotY = 0 }: { pos: [number, number, number]; rotY?: number; flickerSeed?: number }) {
  // the lantern hangs on the post's arm
  const s = Math.sin(rotY)
  const c = Math.cos(rotY)
  const ox = 0.45
  return (
    <>
      <KitProp name="lamppost_banner" pos={pos} rotY={rotY} scale={16} solid={0.3} />
      <pointLight
        position={[pos[0] + c * ox, pos[1] + 1.9, pos[2] - s * ox]}
        color="#ffa552"
        distance={11}
        decay={1.6}
        intensity={8}
      />
    </>
  )
}
