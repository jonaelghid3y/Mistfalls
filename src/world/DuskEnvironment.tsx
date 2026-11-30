/**
 * Image-based lighting without an HDRI file: a tiny procedural dusk sky (cold purple
 * above, warm band at the horizon, a bright low sun) rendered once into the env map.
 * Cheaper than loading an EXR and keeps the look tied to the scene's own palette.
 */
import { Environment, Lightformer } from '@react-three/drei'
import { BackSide } from 'three'

export function DuskEnvironment({ intensity = 0.35 }: { intensity?: number }) {
  return (
    <Environment resolution={64} environmentIntensity={intensity}>
      <mesh scale={50}>
        <sphereGeometry args={[1, 24, 12]} />
        <meshBasicMaterial color="#4a3f66" side={BackSide} />
      </mesh>
      {/* warm horizon band */}
      <Lightformer form="ring" color="#ff9a5a" intensity={1.2} scale={[60, 6, 1]} position={[0, 2, 0]} rotation-x={Math.PI / 2} />
      {/* low sun in the west */}
      <Lightformer form="circle" color="#ffb070" intensity={8} scale={6} position={[-30, 8, -15]} target={[0, 0, 0]} />
    </Environment>
  )
}
