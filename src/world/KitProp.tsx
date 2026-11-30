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
import { events } from '../core/events'
import { addTrauma } from '../camera/cameraState'
import { sfx } from '../audio/sfx'
import { flash, impactFrame, lightning } from '../vfx/screenFx'

/** The cut glows on the still-standing house this long before it falls apart. */
const SPLIT_DELAY = 0.75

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
  released: boolean
  center: Vector3
  height: number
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
          fall: [0.38 + Math.random() * 0.25, 0.38 + Math.random() * 0.25],
          t: 0,
          released: false,
          center: new Vector3(pos[0], pos[1] + piece.size.y * scale * 0.4, pos[2]),
          height: piece.size.y * scale,
        }
        cutRef.current = c
        setCut(c)
      },
    })
  }, [id, piece, pos, rotY, scale])

  const tq = useMemo(() => new Quaternion(), [])
  useFrame((_, delta) => {
    const c = cutRef.current
    if (!c) return
    c.t += Math.min(delta, 0.05) * gameLoop.timeScale
    // the house stands for a beat with the cut glowing on it... then lightning, and it falls
    if (!c.released && c.t >= SPLIT_DELAY) {
      c.released = true
      const top = c.height + 6
      lightning(c.center.x, top, c.center.z, 1, 0.6)
      flash(0.9, 0.45)
      impactFrame(0.1)
      addTrauma(0.85)
      sfx.thunder()
      // the bolt: a jagged line from the sky into the roof
      let x = c.center.x + (Math.random() - 0.5) * 3
      let y = top + 18
      let z = c.center.z + (Math.random() - 0.5) * 3
      while (y > c.height * 0.8) {
        const ny = y - 2.5 - Math.random() * 2.5
        const nx = c.center.x + (x - c.center.x) * 0.6 + (Math.random() - 0.5) * 2.2
        const nz = c.center.z + (z - c.center.z) * 0.6 + (Math.random() - 0.5) * 2.2
        events.emit('slashLine', { from: { x, y, z }, to: { x: nx, y: ny, z: nz }, width: 2.2, life: 0.45 })
        x = nx
        y = ny
        z = nz
      }
      shatter('wood', c.center, 2.6, pos[1])
      shatter('stone', c.center, 2.2, pos[1])
    }
    const u = c.released ? c.t - SPLIT_DELAY : 0
    const fallU = Math.min(1, (u * u) / 0.55)
    const bounce = u > 0.74 ? Math.sin(Math.min(1, (u - 0.74) / 0.3) * Math.PI) * 0.04 : 0
    for (let i = 0; i < 2; i++) {
      const g = halves[i]!.current
      if (!g) continue
      const side = i === 0 ? 1 : -1
      const ang = (c.fall[i]! * fallU - bounce) * -side
      g.quaternion.copy(tq.setFromAxisAngle(c.dir, ang))
      g.position.copy(c.pivot).addScaledVector(c.normal, side * (c.released ? 0.1 + 0.9 * Math.min(1, u * 2) : 0))
      g.position.y = c.pivot.y - 0.3 * fallU
      const heat = c.released ? Math.max(0, 1 - u / 3) : Math.min(1, c.t * 4)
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
