import { useEffect, useMemo, useRef, useState } from 'react'
import { useFrame } from '@react-three/fiber'
import { CuboidCollider, RigidBody } from '@react-three/rapier'
import {
  DoubleSide,
  Frustum,
  Group,
  InstancedMesh,
  Matrix4,
  MeshStandardMaterial,
  Plane,
  Quaternion,
  Sphere,
  Vector3,
  Vector4,
  type Material,
  type WebGLProgramParametersWithUniforms,
} from 'three'
import { Detailed } from '@react-three/drei'
import { LOD_DISTANCE, useKit, type KitPiece } from './kit'
import { registerSplittable } from '../combat/splittables'
import { gameLoop } from '../core/loop'
import { shatter } from '../vfx/particles'
import { events } from '../core/events'
import { addTrauma } from '../camera/cameraState'
import { sfx } from '../audio/sfx'
import { playerState } from '../player/playerState'
import { flash, impactFrame, lightning } from '../vfx/screenFx'

/** The cut glows on the still-standing house this long before it falls apart. */
const SPLIT_DELAY = 0.75
const UP = new Vector3(0, 1, 0)
const tmpAxis = new Vector3()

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
  /** Which kit glb the piece comes from (default: the village kit). */
  kit?: string
}

/** A static piece of the village kit with a simple box collider. */
export function KitProp(props: PropPlacement & { shadow?: boolean }) {
  const kit = useKit(props.kit)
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
      <PieceMesh piece={piece} scale={scale} shadow={shadow} />
    </RigidBody>
  )
}

/**
 * Many static kit pieces drawn as one InstancedMesh per piece (one draw call each instead of
 * one per placement), with their box colliders on a single fixed body.
 */
export function KitBatch({ items, shadow = true, kit: url }: { items: PropPlacement[]; shadow?: boolean; kit?: string }) {
  const kit = useKit(url)
  const groups = useMemo(() => {
    const m = new Map<string, PropPlacement[]>()
    for (const p of items) {
      if (!kit.has(p.name)) continue
      const list = m.get(p.name) ?? []
      list.push(p)
      m.set(p.name, list)
    }
    return m
  }, [items, kit])
  return (
    <>
      {[...groups].map(([name, list]) => (
        <PieceInstances key={name} piece={kit.get(name)!} list={list} shadow={shadow} />
      ))}
      <RigidBody type="fixed" colliders={false}>
        {items.map((p, i) => {
          const piece = kit.get(p.name)
          const solid = p.solid ?? 0.9
          if (!piece || solid <= 0) return null
          const sx = (piece.size.x * p.scale) / 2
          const sy = (piece.size.y * p.scale) / 2
          const sz = (piece.size.z * p.scale) / 2
          const sh = p.solidH ?? 1
          return (
            <CuboidCollider
              key={i}
              args={[sx * solid, sy * sh, sz * solid]}
              position={[p.pos[0], p.pos[1] + sy * sh, p.pos[2]]}
              rotation={[0, p.rotY ?? 0, 0]}
            />
          )
        })}
      </RigidBody>
    </>
  )
}

/** Past this (from the camera) the fog has swallowed everything: props aren't drawn at all. */
const CULL = 44
/** Shadow casters within this of the hero are drawn even out of view (the moon's shadow square). */
const SHADOW_KEEP = 34

function PieceInstances({ piece, list, shadow }: { piece: KitPiece; list: PropPlacement[]; shadow: boolean }) {
  const { mesh, mats, pos, spheres } = useMemo(() => {
    const im = new InstancedMesh(piece.geometry, piece.material, list.length)
    const q = new Quaternion()
    const up = new Vector3(0, 1, 0)
    const s = new Vector3()
    const mats = list.map((p) => {
      q.setFromAxisAngle(up, p.rotY ?? 0)
      s.setScalar(p.scale)
      return new Matrix4().compose(new Vector3(...p.pos), q, s)
    })
    mats.forEach((m, i) => im.setMatrixAt(i, m))
    im.instanceMatrix.needsUpdate = true
    im.computeBoundingSphere()
    im.castShadow = shadow
    im.receiveShadow = true
    // the instances spread over the whole village, so the mesh-wide frustum test never
    // culls anything; instead only the pieces inside the fog are kept (below)
    im.frustumCulled = false
    piece.geometry.computeBoundingSphere()
    const r0 = piece.geometry.boundingSphere!
    const spheres = list.map((p) => new Sphere(r0.center.clone().multiplyScalar(p.scale).add(new Vector3(...p.pos)), r0.radius * p.scale + 3))
    return { mesh: im, mats, pos: list.map((p) => p.pos), spheres }
  }, [piece, list, shadow])
  const st = useMemo(() => ({ t: 1, fr: new Frustum(), pv: new Matrix4() }), [])
  useFrame(({ camera }, dt) => {
    st.t += dt
    if (st.t < 0.1) return
    st.t = 0
    st.fr.setFromProjectionMatrix(st.pv.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse))
    const cx = camera.position.x
    const cz = camera.position.z
    let n = 0
    for (let i = 0; i < mats.length; i++) {
      const p = pos[i]!
      // in the fog's reach and in view; anything near the hero stays regardless, since it
      // may throw a shadow into view from behind the camera
      const near = shadow && Math.hypot(p[0] - playerState.position.x, p[2] - playerState.position.z) < SHADOW_KEEP
      if (Math.hypot(p[0] - cx, p[2] - cz) < CULL && (near || st.fr.intersectsSphere(spheres[i]!))) mesh.setMatrixAt(n++, mats[i]!)
    }
    mesh.count = n
    mesh.visible = n > 0
    if (n > 0) mesh.instanceMatrix.needsUpdate = true
  })
  return <primitive object={mesh} />
}

/** A whole house (measured to its middle) is lost in the fog past this. */
const FOGGED = 50

/** A kit piece's mesh, switching to its far LOD beyond LOD_DISTANCE when it has one, and to
 * nothing once the fog has it. */
function PieceMesh({ piece, scale, shadow }: { piece: KitPiece; scale: number; shadow: boolean }) {
  if (!piece.far)
    return (
      <Detailed distances={[0, FOGGED]}>
        <mesh geometry={piece.geometry} material={piece.material} scale={scale} castShadow={shadow} receiveShadow />
        <group />
      </Detailed>
    )
  return (
    <Detailed distances={[0, LOD_DISTANCE, FOGGED]}>
      <mesh geometry={piece.geometry} material={piece.material} scale={scale} castShadow={shadow} receiveShadow />
      <mesh geometry={piece.far} material={piece.material} scale={scale} castShadow={shadow} receiveShadow />
      <group />
    </Detailed>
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
  mode: 'vertical' | 'horizontal'
  /** Horizontal mode: where the cut runs (world y) and the bottom half's resting pivot. */
  cutY: number
  base: Vector3
}

let splitId = 0
/** Kit materials whose cut shader has been compiled (once, at load, not mid-fight). */
const warmed = new WeakSet<Material>()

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
  // compile the cut shader up front: compiling it on the first cut froze the game
  const [warm, setWarm] = useState(() => !warmed.has(piece.material))
  const warmMat = useMemo(() => (warm ? cutMaterial(piece.material, new Vector4(0, 1, 0, 1e4)) : null), [warm, piece.material])
  const warmFrames = useRef(0)
  useFrame(() => {
    if (!warm) return
    warmed.add(piece.material)
    if (++warmFrames.current > 2) setWarm(false)
  })

  useEffect(() => {
    const r = Math.max(piece.size.x, piece.size.z) * scale * 0.5
    return registerSplittable({
      id,
      x: pos[0],
      z: pos[2],
      radius: r,
      intact: () => !cutRef.current,
      split: (mode, ox, oz, dx, dz, tilt = 0) => {
        const world = new Matrix4().compose(
          new Vector3(...pos),
          new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), rotY),
          new Vector3(scale, scale, scale),
        )
        const height = piece.size.y * scale
        const cutY = pos[1] + height * 0.36
        let dir: Vector3
        let normal: Vector3
        let pivot: Vector3
        let plane: Plane
        if (mode === 'horizontal') {
          // the top slides off away from the swordsman, tipping over its far edge
          dir = new Vector3(pos[0] - ox, 0, pos[2] - oz)
          if (dir.lengthSq() < 1e-6) dir.set(dx, 0, dz)
          dir.normalize()
          // slanted cut: up, rolled about the wave's direction so it rises to its left
          const f = Math.atan2(dx, dz)
          normal = new Vector3(-Math.sin(tilt) * Math.cos(f), Math.cos(tilt), Math.sin(tilt) * Math.sin(f))
          pivot = new Vector3(pos[0], cutY, pos[2]).addScaledVector(dir, r * 0.75)
          plane = new Plane().setFromNormalAndCoplanarPoint(normal, new Vector3(pos[0], cutY, pos[2]))
        } else {
          dir = new Vector3(dx, 0, dz).normalize()
          normal = new Vector3(dir.z, 0, -dir.x)
          // pivot: the house centre projected onto the cut line
          const t = (pos[0] - ox) * dir.x + (pos[2] - oz) * dir.z
          pivot = new Vector3(ox + dir.x * t, pos[1], oz + dir.z * t)
          plane = new Plane().setFromNormalAndCoplanarPoint(normal, pivot)
        }
        // world plane -> mesh object space
        const local = plane.applyMatrix4(world.clone().invert())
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
          center: new Vector3(pos[0], pos[1] + height * 0.4, pos[2]),
          height,
          mode,
          cutY,
          base: new Vector3(...pos),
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
    if (c.mode === 'horizontal') {
      const top = halves[0]!.current
      const bottom = halves[1]!.current
      if (bottom) bottom.position.copy(c.base)
      if (top) {
        // slide off the stump, tip over the far edge, crash down
        const slide = c.released ? Math.min(1, u / 0.35) : 0
        const tip = c.released ? Math.min(1, Math.max(0, u - 0.12) ** 2 / 0.45) : 0
        const axis = tmpAxis.crossVectors(UP, c.dir).normalize()
        top.quaternion.copy(tq.setFromAxisAngle(axis, tip * 1.35 * c.fall[0]! * 2.2))
        top.position.copy(c.pivot).addScaledVector(c.dir, slide * 0.9 + tip * 1.4)
        top.position.y = c.pivot.y - (c.cutY - c.base.y) * 0.9 * tip
      }
      const heat = c.released ? Math.max(0, 1 - u / 3) : Math.min(1, c.t * 4)
      for (const m of c.mats) {
        const sh = (m.userData as { shader?: WebGLProgramParametersWithUniforms }).shader
        if (sh) sh.uniforms.uHeat!.value = heat
      }
      return
    }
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
        <PieceMesh piece={piece} scale={scale} shadow={shadow} />
        {warmMat && <mesh geometry={piece.geometry} material={warmMat} scale={0.001} position={[0, -60, 0]} frustumCulled={false} receiveShadow />}
      </RigidBody>
    )
  }
  const pivots = cut.mode === 'horizontal' ? [cut.pivot, cut.base] : [cut.pivot, cut.pivot]
  return (
    <>
      {[0, 1].map((i) => (
        <group key={i} ref={halves[i]} position={pivots[i]}>
          <mesh
            geometry={piece.geometry}
            material={cut.mats[i]}
            position={[pos[0] - pivots[i]!.x, pos[1] - pivots[i]!.y, pos[2] - pivots[i]!.z]}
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
