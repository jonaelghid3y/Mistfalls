/**
 * PLACEHOLDER character visual, used only until the Tripo player model (C1) is rigged.
 * It exists so movement feel can be judged now: chibi proportions (1:2.5), a procedural
 * walk/run cycle driven by actual speed (no foot sliding), lean into acceleration,
 * skid on hard stops, squash on landing and a full roll on dodge.
 * The real model replaces this through CharacterDef.visual; Player.tsx does not change.
 */
import { useMemo, useRef, type RefObject } from 'react'
import { useFrame } from '@react-three/fiber'
import { Group, MathUtils } from 'three'

export interface BodyAnim {
  speed: number
  speed01: number
  grounded: boolean
  /** Roll progress 0..1, or -1 when not rolling. */
  dodge: number
  /** Landing impact 0..1, decays here. */
  landed: number
  /** Forward acceleration signal -1..1 (smoothed). */
  lean: number
  turn: number
  /** Skid amount 0..1. */
  skid: number
  sprint: boolean
}

const STRIDE = 0.75 // metres per full step cycle at run speed (short chibi legs)

export function PlaceholderBody({ anim, color }: { anim: RefObject<BodyAnim>; color: string }) {
  const root = useRef<Group>(null)
  const roll = useRef<Group>(null)
  const torso = useRef<Group>(null)
  const head = useRef<Group>(null)
  const footL = useRef<Group>(null)
  const footR = useRef<Group>(null)
  const handL = useRef<Group>(null)
  const handR = useRef<Group>(null)
  const cloak = useRef<Group>(null)
  const st = useMemo(() => ({ phase: 0, time: 0, squash: 0, idleBlend: 1 }), [])

  useFrame((_, delta) => {
    const a = anim.current
    if (!a || !root.current) return
    st.time += delta
    const moving = a.speed > 0.15
    st.phase += (a.speed / STRIDE) * Math.PI * 2 * delta
    st.idleBlend += ((moving ? 0 : 1) - st.idleBlend) * (1 - Math.exp(-10 * delta))
    const run = 1 - st.idleBlend
    const sprintAmt = a.sprint ? 1 : 0

    // Landing squash
    if (a.landed > 0) {
      st.squash = Math.max(st.squash, a.landed)
      a.landed = 0
    }
    st.squash = Math.max(0, st.squash - delta * 5)
    const sq = Math.sin(Math.min(1, st.squash) * Math.PI) * 0.22 + st.squash * 0.08

    // Step bounce: two bounces per cycle
    const bounce = Math.abs(Math.sin(st.phase)) * 0.06 * run * (a.grounded ? 1 : 0)
    const breathe = Math.sin(st.time * 2.2) * 0.012 * st.idleBlend

    root.current.position.y = bounce
    root.current.scale.set(1 + sq * 0.6, 1 - sq + breathe, 1 + sq * 0.6)
    // Lean forward into acceleration and speed, back when skidding
    const leanFwd = a.lean * 0.18 + a.speed01 * 0.12 + sprintAmt * 0.06 - a.skid * 0.35
    root.current.rotation.x = MathUtils.lerp(root.current.rotation.x, leanFwd, 1 - Math.exp(-14 * delta))

    // Roll: full forward flip around the body centre
    if (roll.current) {
      const r = a.dodge >= 0 ? a.dodge : 0
      const eased = r < 1 ? 1 - Math.pow(1 - r, 2.2) : 1
      roll.current.rotation.x = a.dodge >= 0 ? eased * Math.PI * 2 : 0
      const tuck = a.dodge >= 0 ? Math.sin(r * Math.PI) * 0.25 : 0
      roll.current.scale.setScalar(1 - tuck)
    }

    // Legs and arms
    const swing = Math.sin(st.phase)
    const lift = (p: number) => Math.max(0, Math.cos(p)) * 0.12 * run
    const stride = 0.16 * run * (1 + sprintAmt * 0.3)
    if (footL.current && footR.current) {
      footL.current.position.z = swing * stride
      footR.current.position.z = -swing * stride
      footL.current.position.y = 0.06 + lift(st.phase)
      footR.current.position.y = 0.06 + lift(st.phase + Math.PI)
    }
    if (handL.current && handR.current) {
      const arm = 0.14 * run * (1 + sprintAmt * 0.5)
      handL.current.position.z = -swing * arm
      handR.current.position.z = swing * arm
      handL.current.position.y = 0.42 + Math.abs(swing) * 0.03 * run + sprintAmt * 0.04
      handR.current.position.y = 0.42 + Math.abs(swing) * 0.03 * run + sprintAmt * 0.04
    }
    if (torso.current) torso.current.rotation.y = swing * 0.12 * run
    if (head.current) {
      head.current.rotation.y = -swing * 0.08 * run
      head.current.rotation.z = Math.sin(st.time * 1.3) * 0.03 * st.idleBlend
      head.current.position.y = 0.8 + Math.sin(st.phase * 2) * 0.012 * run
    }
    if (cloak.current) {
      // Cloak trails behind with speed
      cloak.current.rotation.x = -a.speed01 * 0.5 - Math.abs(swing) * 0.05 * run
    }
  })

  const skin = '#f1d2b8'
  const leather = '#5a3a26'
  const scarf = '#c99a2e'

  return (
    <group ref={root}>
      <group position={[0, 0.5, 0]}>
        <group ref={roll}>
          <group position={[0, -0.5, 0]}>
            {/* Torso */}
            <group ref={torso}>
              <mesh position={[0, 0.36, 0]} castShadow>
                <capsuleGeometry args={[0.18, 0.16, 6, 16]} />
                <meshStandardMaterial color="#6b4a33" roughness={0.9} />
              </mesh>
              {/* Backpack */}
              <mesh position={[0, 0.42, -0.19]} castShadow>
                <boxGeometry args={[0.24, 0.26, 0.12]} />
                <meshStandardMaterial color={leather} roughness={0.8} />
              </mesh>
              {/* Scarf */}
              <mesh position={[0, 0.55, 0]} rotation-x={Math.PI / 2} castShadow>
                <torusGeometry args={[0.15, 0.055, 8, 20]} />
                <meshStandardMaterial color={scarf} roughness={1} />
              </mesh>
              {/* Cloak */}
              <group ref={cloak} position={[0, 0.58, -0.04]}>
                <mesh position={[0, -0.2, -0.04]} castShadow>
                  <coneGeometry args={[0.26, 0.42, 16, 1, true]} />
                  <meshStandardMaterial color={color} roughness={0.85} side={2} />
                </mesh>
              </group>
            </group>
            {/* Head with hood */}
            <group ref={head} position={[0, 0.8, 0]}>
              <mesh castShadow>
                <sphereGeometry args={[0.27, 24, 18]} />
                <meshStandardMaterial color={skin} roughness={0.7} />
              </mesh>
              <mesh position={[0, 0.03, -0.03]} scale={[1.08, 1.08, 1.08]} castShadow>
                <sphereGeometry args={[0.27, 24, 18, Math.PI * 0.12, Math.PI * 1.76]} />
                <meshStandardMaterial color={color} roughness={0.85} side={2} />
              </mesh>
              <mesh position={[-0.09, 0.0, 0.24]}>
                <sphereGeometry args={[0.045, 12, 10]} />
                <meshStandardMaterial color="#1a1420" roughness={0.3} />
              </mesh>
              <mesh position={[0.09, 0.0, 0.24]}>
                <sphereGeometry args={[0.045, 12, 10]} />
                <meshStandardMaterial color="#1a1420" roughness={0.3} />
              </mesh>
            </group>
            {/* Hands */}
            <group ref={handL} position={[-0.23, 0.42, 0]}>
              <mesh castShadow>
                <sphereGeometry args={[0.06, 10, 8]} />
                <meshStandardMaterial color={skin} roughness={0.7} />
              </mesh>
            </group>
            <group ref={handR} position={[0.23, 0.42, 0]}>
              <mesh castShadow>
                <sphereGeometry args={[0.06, 10, 8]} />
                <meshStandardMaterial color={skin} roughness={0.7} />
              </mesh>
            </group>
            {/* Boots */}
            <group ref={footL} position={[-0.09, 0.06, 0]}>
              <mesh castShadow scale={[1, 0.8, 1.35]}>
                <sphereGeometry args={[0.075, 12, 8]} />
                <meshStandardMaterial color={leather} roughness={0.8} />
              </mesh>
            </group>
            <group ref={footR} position={[0.09, 0.06, 0]}>
              <mesh castShadow scale={[1, 0.8, 1.35]}>
                <sphereGeometry args={[0.075, 12, 8]} />
                <meshStandardMaterial color={leather} roughness={0.8} />
              </mesh>
            </group>
          </group>
        </group>
      </group>
    </group>
  )
}
