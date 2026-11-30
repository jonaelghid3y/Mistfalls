/**
 * M0 debug scene. Everything here is test geometry and exists ONLY behind the debug flag.
 * It is not level content: the real world comes from Blender zone glb files (M3).
 *
 * What it proves:
 * - fixed-step loop + render interpolation (the probe moves smoothly at any refresh rate)
 * - input mapping, pointer lock and the 150 ms input buffer (Space dash, left-click hit)
 * - local hit-stop (`localFreeze`) on a single entity
 * - Rapier physics, HDRI lighting, perf panel and leva tweaks
 */
import { Suspense, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { Environment, Grid } from '@react-three/drei'
import { RigidBody, CuboidCollider, type RapierRigidBody } from '@react-three/rapier'
import { useControls, button } from 'leva'
import { Color, MathUtils, Vector3, type Mesh, type MeshStandardMaterial } from 'three'
import { gameLoop } from '../core/loop'
import { input } from '../core/input'
import { events } from '../core/events'
import { useFixedStep } from '../core/useFixedStep'
import { useModel } from '../core/gltf'

const PROBE_ID = 'debug.probe'

function TestCubes({ bodies }: { bodies: React.RefObject<(RapierRigidBody | null)[]> }) {
  const cubes = useMemo(
    () =>
      Array.from({ length: 12 }, (_, i) => ({
        position: [((i % 4) - 1.5) * 1.6, 1 + Math.floor(i / 4) * 1.2, -4 - (i % 3)] as const,
        color: new Color().setHSL(0.75 + (i % 5) * 0.03, 0.35, 0.45),
      })),
    [],
  )
  return (
    <>
      {cubes.map((c, i) => (
        <RigidBody
          key={i}
          ref={(b) => {
            bodies.current[i] = b
          }}
          position={c.position}
          colliders="cuboid"
          restitution={0.2}
          friction={0.8}
        >
          <mesh castShadow receiveShadow>
            <boxGeometry args={[0.8, 0.8, 0.8]} />
            <meshStandardMaterial color={c.color} roughness={0.7} />
          </mesh>
        </RigidBody>
      ))}
    </>
  )
}

/** A kinematic sphere driven by the fixed-step loop and drawn with interpolation. */
function Probe({ cubes }: { cubes: React.RefObject<(RapierRigidBody | null)[]> }) {
  const mesh = useRef<Mesh>(null)
  const sim = useRef({
    pos: new Vector3(0, 0.5, 2),
    prev: new Vector3(0, 0.5, 2),
    vel: new Vector3(),
    dash: 0,
    flash: 0,
  })
  const { camera } = useThree()
  const tmp = useMemo(
    () => ({ move: { x: 0, y: 0 }, target: new Vector3(), look: new Vector3() }),
    [],
  )

  const cfg = useControls('Probe', {
    speed: { value: 4.5, min: 1, max: 10, step: 0.1 },
    accelTime: { value: 0.12, min: 0.02, max: 0.5, step: 0.01 },
    hitStopMs: { value: 90, min: 0, max: 300, step: 5 },
    impulse: { value: 6, min: 0, max: 20, step: 0.5 },
  })

  useFixedStep((step) => {
    const s = sim.current
    s.prev.copy(s.pos)
    const dt = gameLoop.entityDelta(PROBE_ID)
    if (dt === 0) return // hit-stop: this entity is frozen, the rest of the world keeps going

    input.move(tmp.move)
    const targetVx = tmp.move.x * cfg.speed
    const targetVz = -tmp.move.y * cfg.speed
    // Exponential approach: reaches ~95 % of target speed in accelTime.
    const k = 1 - Math.exp((-3 * dt) / cfg.accelTime)
    s.vel.x += (targetVx - s.vel.x) * k
    s.vel.z += (targetVz - s.vel.z) * k

    if (s.dash <= 0 && input.consume('dodge')) {
      s.dash = 0.2
      const len = Math.hypot(s.vel.x, s.vel.z) || 1
      s.vel.x = (s.vel.x / len) * 12
      s.vel.z = (s.vel.z / len) * 12
    }
    s.dash = Math.max(0, s.dash - dt)

    if (input.consume('attackLight')) {
      // Hit the nearest cube within 2.5 m.
      let best: RapierRigidBody | null = null
      let bestD = 2.5
      for (const b of cubes.current) {
        if (!b) continue
        const p = b.translation()
        const d = Math.hypot(p.x - s.pos.x, p.z - s.pos.z)
        if (d < bestD) {
          bestD = d
          best = b
        }
      }
      if (best) {
        const p = best.translation()
        const dir = new Vector3(p.x - s.pos.x, 0.4, p.z - s.pos.z).normalize()
        best.applyImpulse(dir.multiplyScalar(cfg.impulse), true)
        gameLoop.localFreeze(PROBE_ID, cfg.hitStopMs)
        s.flash = 0.06
        events.emit('hit', {
          attacker: PROBE_ID,
          target: `cube.${best.handle}`,
          damage: 1,
          knockback: cfg.impulse,
          heavy: false,
          material: 'wood',
          point: p,
          normal: { x: -dir.x, y: 0, z: -dir.z },
        })
      }
    }
    s.flash = Math.max(0, s.flash - step)

    s.pos.addScaledVector(s.vel, dt)
    s.pos.x = MathUtils.clamp(s.pos.x, -14, 14)
    s.pos.z = MathUtils.clamp(s.pos.z, -14, 14)
  })

  useFrame((_, delta) => {
    const s = sim.current
    const m = mesh.current
    if (!m) return
    m.position.lerpVectors(s.prev, s.pos, gameLoop.alpha)
    const frozen = gameLoop.isFrozen(PROBE_ID)
    // Squash while frozen, white flash right after a hit.
    m.scale.set(frozen ? 1.1 : 1, frozen ? 0.9 : 1, frozen ? 1.1 : 1)
    const mat = m.material as MeshStandardMaterial
    mat.emissiveIntensity = s.flash > 0 ? 2 : 0.15

    // Simple damped follow camera, just for the debug scene.
    tmp.target.set(m.position.x, m.position.y + 3.2, m.position.z + 6)
    camera.position.lerp(tmp.target, 1 - Math.exp(-6 * delta))
    tmp.look.set(m.position.x, m.position.y + 0.4, m.position.z)
    camera.lookAt(tmp.look)
  })

  return (
    <mesh ref={mesh} castShadow position={[0, 0.5, 2]}>
      <sphereGeometry args={[0.45, 32, 16]} />
      <meshStandardMaterial
        color="#2f6b4f"
        emissive="#ffffff"
        emissiveIntensity={0.15}
        roughness={0.5}
      />
    </mesh>
  )
}

/** The `npm run assets` output (KTX2 + meshopt), loaded through the real game loader path. */
function PipelineTestModel() {
  const { scene } = useModel('/assets/test/pipeline_test.glb')
  return <primitive object={scene} position={[4, 0.5, 1]} castShadow />
}

export function DebugScene() {
  const cubes = useRef<(RapierRigidBody | null)[]>([])

  useControls('Loop', {
    timeScale: {
      value: 1,
      min: 0,
      max: 2,
      step: 0.05,
      onChange: (v: number) => {
        gameLoop.timeScale = v
      },
    },
    'freeze probe 500 ms': button(() => gameLoop.localFreeze(PROBE_ID, 500)),
  })

  return (
    <>
      <color attach="background" args={['#1a1428']} />
      <fog attach="fog" args={['#2a2140', 12, 40]} />
      <Environment files="/assets/hdri/sunset.exr" environmentIntensity={0.6} />
      <hemisphereLight args={['#8a7bd1', '#1b1426', 0.4]} />
      <directionalLight
        position={[6, 10, 4]}
        intensity={1.4}
        color="#ffcf9e"
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-camera-left={-15}
        shadow-camera-right={15}
        shadow-camera-top={15}
        shadow-camera-bottom={-15}
      />

      <RigidBody type="fixed" colliders={false}>
        <CuboidCollider args={[15, 0.1, 15]} position={[0, -0.1, 0]} />
        <mesh rotation-x={-Math.PI / 2} receiveShadow>
          <planeGeometry args={[30, 30]} />
          <meshStandardMaterial color="#2b2338" roughness={0.95} />
        </mesh>
      </RigidBody>
      <Grid
        position={[0, 0.01, 0]}
        args={[30, 30]}
        cellColor="#4b3f66"
        sectionColor="#8d6fd1"
        fadeDistance={35}
        infiniteGrid={false}
      />

      <TestCubes bodies={cubes} />
      <Probe cubes={cubes} />
      <Suspense fallback={null}>
        <PipelineTestModel />
      </Suspense>
    </>
  )
}
