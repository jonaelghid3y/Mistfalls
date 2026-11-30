/** Street lamp: the kit's lamppost plus a warm flickering light and a glowing bulb. */
import { useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import type { Mesh, MeshStandardMaterial, PointLight } from 'three'
import { KitProp } from './KitProp'

export function Lamp({ pos, rotY = 0, flickerSeed = 0 }: { pos: [number, number, number]; rotY?: number; flickerSeed?: number }) {
  const light = useRef<PointLight>(null)
  const bulb = useRef<Mesh>(null)
  useFrame(({ clock }) => {
    const t = clock.elapsedTime + flickerSeed * 13.7
    // mostly steady, with the odd stutter like a dying flame
    let f = 0.9 + Math.sin(t * 7.3) * 0.04 + Math.sin(t * 23.1) * 0.03
    if (Math.sin(t * 0.7) > 0.96) f *= 0.4 + 0.6 * Math.abs(Math.sin(t * 40))
    // now and then it gutters out completely for a breath, then sputters back
    const dark = Math.sin(t * 0.23 + flickerSeed * 2.1)
    if (dark > 0.985) f *= Math.abs(Math.sin(t * 55)) > 0.8 ? 0.5 : 0.02
    if (light.current) light.current.intensity = 9 * f
    if (bulb.current) (bulb.current.material as MeshStandardMaterial).emissiveIntensity = 6 * f
  })
  // the lantern hangs ~2.3 m up on the post's arm
  const s = Math.sin(rotY)
  const c = Math.cos(rotY)
  const ox = 0.45
  return (
    <>
      <KitProp name="lamppost_banner" pos={pos} rotY={rotY} scale={16} solid={0.3} />
      <pointLight
        ref={light}
        position={[pos[0] + c * ox, pos[1] + 2.2, pos[2] - s * ox]}
        color="#ffb35c"
        distance={11}
        decay={1.6}
        intensity={9}
      />
      <mesh ref={bulb} position={[pos[0] + c * ox, pos[1] + 2.2, pos[2] - s * ox]}>
        <sphereGeometry args={[0.07, 10, 8]} />
        <meshStandardMaterial color="#ffcf8a" emissive="#ffa24a" emissiveIntensity={6} />
      </mesh>
    </>
  )
}
