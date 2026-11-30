import { useEffect, useMemo, useRef, useState } from 'react'
import { useFrame } from '@react-three/fiber'
import { CuboidCollider, RigidBody } from '@react-three/rapier'
import {
  DoubleSide,
  Group,
  Matrix4,
  MeshStandardMaterial,
  Plane,
  Quaternion,
  Vector3,
  Vector4,
  type Material,
  type WebGLProgramParametersWithUniforms,
} from 'three'
import { useKit, type KitPiece } from './kit'
import { registerSplittable } from '../combat/splittables'
import { gameLoop } from '../core/loop'
import { shatter } from '../vfx/particles'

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
  /** The R slash wave can cut it in half (houses). */
  splittable?: boolean
}

/** A static piece of the village kit with a simple box collider. */
export function KitProp(props: PropPlacement & { shadow?: boolean }) {
  const kit = useKit()
  const piece = kit.get(props.name)
  if (!piece) return null
  return props.splittable ? <SplittableProp piece={piece} {...props} /> : <StaticProp piece={piece} {...props} />
}

function StaticProp({ piece, pos, rotY = 0, scale, solid = 0.9, solidH = 1, shadow = true }: PropPlacement & { piece: KitPiece; shadow?: boolean }) {
  const sx = (piece.size.x * scale) / 2
  const sy = (piece.size.y * scale) / 2
  const sz = (piece.size.z * scale) / 2
  return (
    <RigidBody type="fixed" colliders={false} position={pos} rotation={[0, rotY, 0]}>
      {solid > 0 && <CuboidCollider args={[sx * solid, sy * solidH, sz * solid]} position={[0, sy * solidH, 0]} />}
      <mesh geometry={piece.geometry} material={piece.material} scale={scale} castShadow={shadow} receiveShadow />
    </RigidBody>
  )
}

interface Cut {
  /** World pivot on the cut line at ground level. */
  pivot: Vector3
  /** Horizontal cut direction (the wave's travel) and the plane normal. */
  dir: Vector3
  normal: Vector3
  mats: [Material, Material]
  fall: [number, number]
  t: number
}

let splitId = 0

/**
 * A house that can be cut in half. Intact it is a normal static prop; once split, two copies
 * of the mesh each discard one side of the cut plane (object-space, so they can move freely),
 * show the hot glowing cut face, slide apart and topple.
 */
function SplittableProp({ piece, pos, rotY = 0, scale, solid = 0.9, solidH = 1, shadow = true }: PropPlacement & { piece: KitPiece; shadow?: boolean }) {
  const [cut, setCut] = useState<Cut | null>(null)
  const id = useMemo(() => `house${splitId++}`, [])
  const cutRef = useRef<Cut | null>(null)
  const halves = [useRef<Group>(null), useRef<Group>(null)]

  useEffect(() => {
    const r = Math.max(piece.size.x, piece.size.z) * scale * 0.5
    return registerSplittable({
      id,
      x: pos[0],
      z: pos[2],
      radius: r,
      intact: () => !cutRef.current,
      split: (ox, oz, dx, dz) => {
        const dir = new Vector3(dx, 0, dz).normalize()
        const normal = new Vector3(dir.z, 0, -dir.x)
        // pivot: the house centre projected onto the cut line
        const t = (pos[0] - ox) * dir.x + (pos[2] - oz) * dir.z
        const pivot = new Vector3(ox + dir.x * t, pos[1], oz + dir.z * t)
        // world plane -> mesh object space
        const world = new Matrix4().compose(
          new Vector3(...pos),
          new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), rotY),
          new Vector3(scale, scale, scale),
        )
        const local = new Plane().setFromNormalAndCoplanarPoint(normal, pivot).applyMatrix4(world.clone().invert())
        const a = new Vector4(local.normal.x, local.normal.y, local.normal.z, local.constant)
        const b = a.clone().multiplyScalar(-1)
        const c: Cut = {
          pivot,
          dir,
          normal,
          mats: [cutMaterial(piece.material, a), cutMaterial(piece.material, b)],
          fall: [0.22 + Math.random() * 0.25, 0.22 + Math.random() * 0.25],
          t: 0,
        }
        cutRef.current = c
        setCut(c)
        const center = new Vector3(pos[0], pos[1] + piece.size.y * scale * 0.4, pos[2])
        shatter('wood', center, 2.2, pos[1])
        shatter('stone', center, 1.8, pos[1])
      },
    })
  }, [id, piece, pos, rotY, scale])

  const tq = useMemo(() => new Quaternion(), [])
  useFrame((_, delta) => {
    const c = cutRef.current
    if (!c) return
    c.t += Math.min(delta, 0.05) * gameLoop.timeScale
    // a beat of stillness (the cut "registers"), then gravity takes the halves
    const u = Math.max(0, c.t - 0.18)
    const fallU = Math.min(1, (u * u) / 1.1)
    const bounce = u > 1.05 ? Math.sin(Math.min(1, (u - 1.05) / 0.35) * Math.PI) * 0.03 : 0
    for (let i = 0; i < 2; i++) {
      const g = halves[i]!.current
      if (!g) continue
      const side = i === 0 ? 1 : -1
      const ang = (c.fall[i]! * fallU - bounce) * -side
      g.quaternion.copy(tq.setFromAxisAngle(c.dir, ang))
      g.position.copy(c.pivot).addScaledVector(c.normal, side * (0.15 + 0.5 * Math.min(1, u * 1.5)))
      g.position.y = c.pivot.y - 0.25 * fallU
      const heat = Math.max(0, 1 - c.t / 3)
      for (const m of c.mats) {
        const sh = (m.userData as { shader?: WebGLProgramParametersWithUniforms }).shader
        if (sh) sh.uniforms.uHeat!.value = heat
      }
    }
  })

  const sx = (piece.size.x * scale) / 2
  const sy = (piece.size.y * scale) / 2
  const sz = (piece.size.z * scale) / 2
  if (!cut) {
    return (
      <RigidBody type="fixed" colliders={false} position={pos} rotation={[0, rotY, 0]}>
        {solid > 0 && <CuboidCollider args={[sx * solid, sy * solidH, sz * solid]} position={[0, sy * solidH, 0]} />}
        <mesh geometry={piece.geometry} material={piece.material} scale={scale} castShadow={shadow} receiveShadow />
      </RigidBody>
    )
  }
  const off: [number, number, number] = [pos[0] - cut.pivot.x, pos[1] - cut.pivot.y, pos[2] - cut.pivot.z]
  return (
    <>
      {[0, 1].map((i) => (
        <group key={i} ref={halves[i]} position={cut.pivot}>
          <mesh
            geometry={piece.geometry}
            material={cut.mats[i]}
            position={off}
            rotation={[0, rotY, 0]}
            scale={scale}
            castShadow={shadow}
            receiveShadow
          />
        </group>
      ))}
    </>
  )
}

/** Kit material that keeps one side of an object-space plane and glows on the fresh cut. */
function cutMaterial(base: Material, plane: Vector4): Material {
  const m = (base as MeshStandardMaterial).clone()
  m.side = DoubleSide
  const baseCompile = base.onBeforeCompile.bind(base)
  m.onBeforeCompile = (shader, r) => {
    baseCompile(shader, r)
    shader.uniforms.uCut = { value: plane }
    shader.uniforms.uHeat = { value: 1 }
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vCutPos;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvCutPos = position;')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vCutPos;\nuniform vec4 uCut;\nuniform float uHeat;')
      .replace(
        '#include <clipping_planes_fragment>',
        '#include <clipping_planes_fragment>\nfloat cutD = dot(vCutPos, uCut.xyz) + uCut.w;\nif (cutD < 0.0) discard;',
      )
      .replace(
        '#include <emissivemap_fragment>',
        /* glsl */ `#include <emissivemap_fragment>
        if (!gl_FrontFacing) {
          // inside of the walls, seen through the cut: dark, with the fresh cut glowing
          diffuseColor.rgb *= 0.25;
          totalEmissiveRadiance += vec3(1.0, 0.42, 0.12) * uHeat * 1.5;
        }
        totalEmissiveRadiance += vec3(1.0, 0.5, 0.2) * uHeat * 4.0 * smoothstep(0.006, 0.0, cutD);`,
      )
    m.userData.shader = shader
  }
  m.customProgramCacheKey = () => 'kit-cut'
  return m
}
