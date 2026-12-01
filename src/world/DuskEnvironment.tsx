/**
 * Image-based lighting without an HDRI file: a tiny procedural moonlit night sky (deep blue
 * above, a faint violet glow along the horizon from the magic in the woods, a high cold
 * moon) rendered once into the env map. Keeps the look tied to the scene's own palette.
 */
import { Environment, Lightformer } from '@react-three/drei'
import { BackSide } from 'three'

export function DuskEnvironment({ intensity = 0.35 }: { intensity?: number }) {
  return (
    <Environment resolution={64} environmentIntensity={intensity}>
      <mesh scale={50}>
        <sphereGeometry args={[1, 24, 12]} />
        <meshBasicMaterial color="#1f2638" side={BackSide} />
      </mesh>
      {/* faint violet horizon glow */}
      <Lightformer form="ring" color="#6a7cb4" intensity={0.7} scale={[60, 6, 1]} position={[0, 2, 0]} rotation-x={Math.PI / 2} />
      {/* the moon, high in the north-west */}
      <Lightformer form="circle" color="#d6e0ff" intensity={6} scale={5} position={[-18, 30, -20]} target={[0, 0, 0]} />
    </Environment>
  )
}
