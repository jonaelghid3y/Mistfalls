/**
 * Loads a character glb, auto-rigs it, attaches the weapon to the right hand and drives it
 * with the procedural animator. Swappable through CharacterDef (docs §15.1).
 */
import { useEffect, useMemo, useRef, type RefObject } from 'react'
import { useFrame } from '@react-three/fiber'
import { useControls } from 'leva'
import { Group, Mesh, MeshStandardMaterial, Object3D, Vector3 } from 'three'
import { useModel } from '../core/gltf'
import { autoRig, type RigSpec } from './autoRig'
import { ProcAnimator, type AnimInput } from './procAnim'
import { weaponTips } from './weaponState'

export interface WeaponDef {
  url: string
  node: string
  /** Grip point in the weapon model's own units (handle centre). */
  grip: [number, number, number]
  /** Blade tip and base in model units, for trails and hit sweeps. */
  tip: [number, number, number]
  base: [number, number, number]
  /** World length scale: model units -> metres. */
  scale: number
  /** Rotation of the weapon in the hand bone frame (radians, XYZ). */
  rotation: [number, number, number]
}

interface Props {
  url: string
  rig: RigSpec
  height: number
  weapon?: WeaponDef
  anim: RefObject<AnimInput>
}

export function CharacterModel({ url, rig, height, weapon, anim }: Props) {
  const gltf = useModel(url)
  const weaponGltf = useModel(weapon?.url ?? url)
  const root = useRef<Group>(null)

  const built = useMemo(() => {
    let src: Mesh | null = null
    gltf.scene.traverse((o) => {
      if (!src && (o as Mesh).isMesh) src = o as Mesh
    })
    if (!src) throw new Error(`no mesh in ${url}`)
    const m = src as Mesh
    const mat = (m.material as MeshStandardMaterial).clone()
    mat.roughness = Math.max(mat.roughness, 0.6)
    // Tripo nests the mesh under a scaled, offset node: bake that in so the geometry is in
    // model space (feet at y 0, height 1), which is what the RigSpec joints assume.
    gltf.scene.updateMatrixWorld(true)
    const geo = m.geometry.clone().applyMatrix4(m.matrixWorld)
    const rigged = autoRig(geo, mat, rig)
    const animator = new ProcAnimator(rigged.bones)

    let blade: Object3D | null = null
    const tip = new Object3D()
    const base = new Object3D()
    if (weapon) {
      const node = weaponGltf.scene.getObjectByName(weapon.node)
      if (node) {
        const holder = new Group()
        holder.name = 'weaponHolder'
        const w = node.clone(true)
        w.position.set(0, 0, 0)
        w.traverse((o) => {
          if ((o as Mesh).isMesh) {
            o.castShadow = true
            ;(o as Mesh).frustumCulled = false
          }
        })
        // inner: model units, pivot at grip
        const inner = new Group()
        inner.add(w)
        inner.position.set(-weapon.grip[0], -weapon.grip[1], -weapon.grip[2])
        tip.position.set(...weapon.tip).sub(new Vector3(...weapon.grip))
        base.position.set(...weapon.base).sub(new Vector3(...weapon.grip))
        const scaled = new Group()
        // the rig lives in model units (height 1); weapon scale is in metres
        scaled.scale.setScalar(weapon.scale / height)
        scaled.add(inner, tip, base)
        holder.add(scaled)
        rigged.bones['hand.R'].add(holder)
        blade = holder
      }
    }
    return { rigged, animator, blade, tip, base }
  }, [gltf, weaponGltf, rig, weapon, url, height])

  const tune = useControls(
    'Weapon grip',
    {
      rx: { value: weapon?.rotation[0] ?? 0, min: -Math.PI, max: Math.PI, step: 0.01 },
      ry: { value: weapon?.rotation[1] ?? 0, min: -Math.PI, max: Math.PI, step: 0.01 },
      rz: { value: weapon?.rotation[2] ?? 0, min: -Math.PI, max: Math.PI, step: 0.01 },
    },
    { collapsed: true },
  )

  useEffect(() => {
    built.blade?.rotation.set(tune.rx, tune.ry, tune.rz)
  }, [built, tune])

  useFrame((_, delta) => {
    const a = anim.current
    if (!a) return
    built.animator.update(Math.min(delta, 0.05), a)
    const r = built.animator.rootOut
    const g = root.current
    if (g) {
      // root motion pivots around the body centre (for flips and spins)
      g.position.y = r.y
      g.rotation.set(r.rotX, r.rotY, 0, 'YXZ')
      g.scale.set(r.scaleXZ, r.scaleY, r.scaleXZ)
    }
    built.tip.getWorldPosition(weaponTips.tip)
    built.base.getWorldPosition(weaponTips.base)
    weaponTips.valid = !!built.blade
  }, -15)

  return (
    <group scale={height}>
      {/* pivot at body centre so rolls flip around the middle, not the feet */}
      <group position={[0, 0.4, 0]}>
        <group ref={root}>
          <group position={[0, -0.4, 0]}>
            <primitive object={built.rigged.mesh} />
          </group>
        </group>
      </group>
    </group>
  )
}
