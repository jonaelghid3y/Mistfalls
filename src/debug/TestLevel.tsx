/**
 * GREYBOX movement & camera test course (M1). Test geometry only, never shipped as a level:
 * the real village comes from Blender zone files (M3). It contains exactly what M1 must prove:
 *
 *   stairs (0.2 m steps) · ramps at 20°, 40° (climbable) and 55° (too steep) · a bridge with
 *   railings · a narrow alley with a covered tunnel (camera collision) · pillars · step-up
 *   ledges at 0.3 m (auto-step) and 0.5 m (blocked) · pushable crates.
 *
 * Surfaces use a 1 m prototype grid texture so speed and distances can be read on screen.
 */
import { useMemo } from 'react'
import { CuboidCollider, RigidBody } from '@react-three/rapier'
import { Environment } from '@react-three/drei'
import {
  CanvasTexture,
  Color,
  MeshStandardMaterial,
  RepeatWrapping,
  SRGBColorSpace,
  type Texture,
} from 'three'

function makeGridTexture(base: string, line: string, accent: string): Texture {
  const size = 256
  const c = document.createElement('canvas')
  c.width = c.height = size
  const g = c.getContext('2d')!
  g.fillStyle = base
  g.fillRect(0, 0, size, size)
  // subtle quarter lines
  g.strokeStyle = line
  g.globalAlpha = 0.35
  g.lineWidth = 1
  for (let i = 1; i < 4; i++) {
    const p = (i * size) / 4
    g.beginPath()
    g.moveTo(p, 0)
    g.lineTo(p, size)
    g.moveTo(0, p)
    g.lineTo(size, p)
    g.stroke()
  }
  // 1 m border
  g.globalAlpha = 1
  g.strokeStyle = accent
  g.lineWidth = 4
  g.strokeRect(0, 0, size, size)
  const tex = new CanvasTexture(c)
  tex.wrapS = tex.wrapT = RepeatWrapping
  tex.colorSpace = SRGBColorSpace
  tex.anisotropy = 8
  return tex
}

type Mat = 'floor' | 'wall' | 'accent' | 'warn'

function useMaterials(): Record<Mat, (sx: number, sy: number) => MeshStandardMaterial> {
  return useMemo(() => {
    const textures: Record<Mat, Texture> = {
      floor: makeGridTexture('#3a3350', '#7d72a8', '#5b5080'),
      wall: makeGridTexture('#4a4560', '#8b84a8', '#6a6390'),
      accent: makeGridTexture('#5d4b7a', '#b9a3e6', '#8a6fc0'),
      warn: makeGridTexture('#6a3a3a', '#d88a8a', '#a05050'),
    }
    const cache = new Map<string, MeshStandardMaterial>()
    const make = (kind: Mat) => (sx: number, sy: number) => {
      const key = `${kind}:${sx.toFixed(2)}:${sy.toFixed(2)}`
      let m = cache.get(key)
      if (!m) {
        const t = textures[kind].clone()
        t.repeat.set(sx, sy)
        t.needsUpdate = true
        m = new MeshStandardMaterial({ map: t, roughness: 0.92, color: new Color('#ffffff') })
        cache.set(key, m)
      }
      return m
    }
    return { floor: make('floor'), wall: make('wall'), accent: make('accent'), warn: make('warn') }
  }, [])
}

interface BlockProps {
  pos: [number, number, number]
  size: [number, number, number]
  rot?: [number, number, number]
  mat?: Mat
}

type Mats = ReturnType<typeof useMaterials>

/** A static box with a collider. Texture repeats once per metre on its largest face. */
function Block({ pos, size, rot = [0, 0, 0], mat = 'wall', mats }: BlockProps & { mats: Mats }) {
  const [x, y, z] = size
  const dims = [x, y, z].sort((p, q) => q - p)
  return (
    <RigidBody type="fixed" colliders={false} position={pos} rotation={rot}>
      <CuboidCollider args={[x / 2, y / 2, z / 2]} />
      <mesh castShadow receiveShadow material={mats[mat](dims[0]!, dims[1]!)}>
        <boxGeometry args={size} />
      </mesh>
    </RigidBody>
  )
}

export function TestLevel() {
  const mats = useMaterials()


  // Stairs: 10 steps × 0.2 m up to a 2 m platform (full-height blocks, no gaps underneath)
  const stairBlocks = Array.from({ length: 10 }, (_, i) => {
    const h = 0.2 * (i + 1)
    return <Block mats={mats} key={`sb${i}`} pos={[-10, h / 2, -6 - i * 0.4]} size={[3, h, 0.4]} mat="accent" />
  })

  const ramp = (x: number, deg: number, height: number, mat: Mat) => {
    const r = (deg * Math.PI) / 180
    const len = height / Math.sin(r)
    const run = height / Math.tan(r)
    const t = 0.3
    // Box centred on the slope line, rotated about X; its top surface is the ramp.
    const cy = height / 2 - (t / 2) * Math.cos(r)
    const cz = 8 + run / 2 - (t / 2) * Math.sin(r)
    return (
      <group key={`r${deg}`}>
        <Block mats={mats} pos={[x, cy, cz]} size={[3, t, len]} rot={[r, 0, 0]} mat={mat} />
        <Block mats={mats} pos={[x, height / 2, 8 - 2]} size={[3, height, 4]} mat="floor" />
      </group>
    )
  }

  return (
    <>
      <color attach="background" args={['#241d38']} />
      <fog attach="fog" args={['#2c2444', 18, 70]} />
      <Environment files="/assets/hdri/sunset.exr" environmentIntensity={0.55} />
      <hemisphereLight args={['#9d8ee0', '#1d1628', 0.5]} />
      <directionalLight
        position={[12, 18, 8]}
        intensity={1.6}
        color="#ffd2a6"
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-bias={-0.0004}
        shadow-normalBias={0.03}
        shadow-camera-left={-35}
        shadow-camera-right={35}
        shadow-camera-top={35}
        shadow-camera-bottom={-35}
        shadow-camera-far={80}
      />

      {/* Ground 80 × 80 */}
      <RigidBody type="fixed" colliders={false}>
        <CuboidCollider args={[40, 0.5, 40]} position={[0, -0.5, 0]} />
        <mesh rotation-x={-Math.PI / 2} receiveShadow material={mats.floor(80, 80)}>
          <planeGeometry args={[80, 80]} />
        </mesh>
      </RigidBody>

      {/* --- Stairs to a platform, bridge across, ramp down --- */}
      {stairBlocks}
      <Block mats={mats} pos={[-10, 1, -12]} size={[4, 2, 4]} mat="floor" />
      {/* Bridge 12 m, 2 m wide, with railings */}
      <Block mats={mats} pos={[-10, 1.9, -20]} size={[2, 0.2, 12]} mat="accent" />
      <Block mats={mats} pos={[-11.05, 2.5, -20]} size={[0.1, 1, 12]} mat="wall" />
      <Block mats={mats} pos={[-8.95, 2.5, -20]} size={[0.1, 1, 12]} mat="wall" />
      <Block mats={mats} pos={[-10, 1, -28]} size={[4, 2, 4]} mat="floor" />
      {/* Gentle ramp down from far platform */}
      {(() => {
        const r = Math.atan2(2, 8)
        const len = Math.hypot(2, 8)
        return <Block mats={mats} pos={[-10, 1 - 0.15, -34]} size={[3, 0.3, len]} rot={[-r, 0, 0]} mat="accent" />
      })()}

      {/* --- Ramps: 20°, 40° climbable, 55° too steep --- */}
      {ramp(4, 20, 2, 'accent')}
      {ramp(8, 40, 2, 'accent')}
      {ramp(12, 55, 2, 'warn')}

      {/* --- Step-up ledges: 0.3 m (auto-step), 0.5 m (blocked) --- */}
      <Block mats={mats} pos={[6, 0.15, -4]} size={[3, 0.3, 3]} mat="accent" />
      <Block mats={mats} pos={[10, 0.25, -4]} size={[3, 0.5, 3]} mat="warn" />

      {/* --- Narrow alley with a covered tunnel (camera collision) --- */}
      <Block mats={mats} pos={[18.8, 4, -12]} size={[1, 8, 16]} />
      <Block mats={mats} pos={[21.2, 4, -12]} size={[1, 8, 16]} />
      <Block mats={mats} pos={[20, 3.2, -12]} size={[3.4, 0.4, 5]} mat="accent" />

      {/* --- Pillar field --- */}
      {Array.from({ length: 12 }, (_, i) => {
        const x = -4 + (i % 4) * 2.6
        const z = -14 - Math.floor(i / 4) * 2.6
        return <Block mats={mats} key={`p${i}`} pos={[x, 2, z]} size={[0.8, 4, 0.8]} />
      })}

      {/* --- Boundary walls so you can't walk off the world --- */}
      <Block mats={mats} pos={[0, 1.5, -40.5]} size={[82, 3, 1]} />
      <Block mats={mats} pos={[0, 1.5, 40.5]} size={[82, 3, 1]} />
      <Block mats={mats} pos={[-40.5, 1.5, 0]} size={[1, 3, 82]} />
      <Block mats={mats} pos={[40.5, 1.5, 0]} size={[1, 3, 82]} />

      {/* --- Pushable crates --- */}
      {Array.from({ length: 6 }, (_, i) => (
        <RigidBody key={`c${i}`} position={[-3 + (i % 3) * 1.1, 0.4 + Math.floor(i / 3) * 0.8, 6]} colliders="cuboid" mass={4} friction={0.9}>
          <mesh castShadow receiveShadow material={mats.accent(1, 1)}>
            <boxGeometry args={[0.7, 0.7, 0.7]} />
          </mesh>
        </RigidBody>
      ))}
    </>
  )
}
