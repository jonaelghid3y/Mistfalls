/**
 * Loads a character glb, auto-rigs it, attaches the weapon to the right hand and drives it
 * with the procedural animator. Swappable through CharacterDef (docs §15.1).
 */
import { useMemo, useRef, type RefObject } from 'react'
import { useFrame } from '@react-three/fiber'
import { useControls } from 'leva'
import { BufferAttribute, Color, Euler, Group, Mesh, MeshStandardMaterial, Object3D, Quaternion, Vector3 } from 'three'
import { clone as skeletonClone } from 'three/examples/jsm/utils/SkeletonUtils.js'
import { useModel } from '../core/gltf'
import { ANIM_URL } from './characterDef'
import { sfx } from '../audio/sfx'
import { autoRig, BONE_NAMES, type RigSpec } from './autoRig'
import type { AnimInput } from './procAnim'
import { ClipAnimator } from './clipAnimator'
import { weaponTips } from './weaponState'
import { buildProceduralKatana } from './proceduralKatana'

export interface WeaponDef {
  /** glb with the weapon; leave out for the code-built placeholder katana. */
  url?: string
  /** Build the weapon in code (proceduralKatana) instead of loading `url`. */
  procedural?: boolean
  /** Scabbard mouth in model units (top centre, where the guard rests). */
  mouth?: [number, number, number]
  /** Offset that slides the sword into the scabbard (model units). */
  slide?: [number, number, number]
  /** Extra scabbard scale per axis (the glb's scabbard had to be fattened). */
  sheathScale?: [number, number, number]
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

/** Source weapon socket -> our blade: their sword sits rotated π about Y with the blade on +Y;
 * our katana's blade runs along -Y from the grip. */
const SOCKET_FIX = new Quaternion().setFromEuler(new Euler(0, Math.PI, Math.PI))
const _q = new Quaternion()

interface Props {
  url: string
  rig: RigSpec
  height: number
  weapon?: WeaponDef
  anim?: RefObject<AnimInput>
  /** Dev contact sheets: simulate this script from 0 to `scrubTo` seconds once, then hold. */
  script?: (t: number) => AnimInput
  scrubTo?: number
}

/** Dev aid: `?weights` paints each vertex by the bone that owns it (rig debugging). */
const SHOW_WEIGHTS = new URLSearchParams(window.location.search).has('weights')
const BONE_COLORS: Partial<Record<string, string>> = {
  hips: '#888888', spine: '#aaaaaa', chest: '#cccccc', head: '#ffffff',
  'thigh.L': '#ff3030', 'shin.L': '#ff9a30', 'foot.L': '#ffe030',
  'thigh.R': '#3060ff', 'shin.R': '#30c0ff', 'foot.R': '#30ffd0',
  'upperArm.L': '#a040ff', 'foreArm.L': '#e040ff', 'hand.L': '#ff40a0',
  'upperArm.R': '#40a040', 'foreArm.R': '#80e040', 'hand.R': '#c0ff40',
}
function paintWeights(mesh: Mesh) {
  const g = mesh.geometry
  const si = g.getAttribute('skinIndex')
  const sw = g.getAttribute('skinWeight')
  const col = new Float32Array(si.count * 3)
  const c = new Color()
  const tmp = new Color()
  for (let i = 0; i < si.count; i++) {
    c.setRGB(0, 0, 0)
    for (let k = 0; k < 4; k++) {
      const w = sw.getComponent(i, k)
      if (w <= 0) continue
      tmp.set(BONE_COLORS[BONE_NAMES[si.getComponent(i, k)]!] ?? '#000000')
      c.r += tmp.r * w
      c.g += tmp.g * w
      c.b += tmp.b * w
    }
    col.set([c.r, c.g, c.b], i * 3)
  }
  g.setAttribute('color', new BufferAttribute(col, 3))
  mesh.material = new MeshStandardMaterial({ vertexColors: true, roughness: 0.8 })
}

/** Seconds for the reach-back sheathe. */
const SHEATHE_TIME = 0.5

export function CharacterModel({ url, rig, height, weapon, anim, script, scrubTo = 0 }: Props) {
  const gltf = useModel(url)
  const weaponGltf = useModel(weapon?.url ?? url)
  const animGltf = useModel(ANIM_URL)
  const root = useRef<Group>(null)
  const tilt = useRef<Group>(null)

  const weaponScene = useMemo(
    () => (weapon?.procedural ? buildProceduralKatana() : weaponGltf.scene),
    [weapon, weaponGltf],
  )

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
    if (SHOW_WEIGHTS) paintWeights(rigged.mesh)
    const animator = new ClipAnimator(
      skeletonClone(animGltf.scene),
      animGltf.animations,
      rigged.bones,
      rigged.rest,
      rig,
    )

    let blade: Object3D | null = null
    let sword: Group | null = null
    const bladeHidden = { value: 0 }
    const hip = new Group()
    const sheathedAt = new Vector3()
    const tip = new Object3D()
    const base = new Object3D()
    if (weapon) {
      const node = weaponScene.getObjectByName(weapon.node)
      if (node) {
        const holder = new Group()
        holder.name = 'weaponHolder'
        // keep the node's own transform: grip/tip/base are measured in the glb's scene space
        // (zeroing it shifted the blade half a metre off the fist - the "floating sword")
        const w = node.clone(true)
        w.traverse((o) => {
          if ((o as Mesh).isMesh) {
            o.castShadow = true
            ;(o as Mesh).frustumCulled = false
            const mesh = o as Mesh
            mesh.material = hideBladeMaterial(
              mesh.material as MeshStandardMaterial,
              bladeHidden,
              weapon.base[1],
              node,
            )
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
        // sit in the fist: halfway between the wrist joint and the hand tip (bone-local = model offsets)
        const j = rig.joints['hand.R']!
        const t = rig.tips['hand.R'] ?? j
        holder.position.set((t[0] - j[0]) * 0.5, (t[1] - j[1]) * 0.5, (t[2] - j[2]) * 0.5)
        rigged.bones['hand.R'].add(holder)
        blade = holder
        sword = scaled

        // scabbard across the back, hilt up over the right shoulder; the blade rests inside it
        // (in the glb, 'sheath_wrap' is the wooden scabbard body and 'sheath' its fittings)
        const parts = ['sheath_wrap', 'sheath']
          .map((n) => weaponScene.getObjectByName(n))
          .filter((o) => !!o)
        if (parts.length) {
          const k = weapon.scale / height
          const mouth = new Vector3(...(weapon.mouth ?? [0.108, 0.7, 0])) // top centre of the scabbard
          const shInner = new Group()
          for (const p of parts) {
            const c = p.clone(true)
            c.traverse((o) => {
              if ((o as Mesh).isMesh) o.castShadow = true
            })
            shInner.add(c)
          }
          shInner.position.copy(mouth).multiplyScalar(-1)
          const shScaled = new Group()
          // a chunkier scabbard than the glb's: it has to swallow the curved blade
          const ss = weapon.sheathScale ?? [1.3, 1, 2.0]
          shScaled.scale.set(k * ss[0], k * ss[1], k * ss[2])
          shScaled.add(shInner)
          hip.add(shScaled)
          hip.name = 'scabbard'
          // mouth behind the right shoulder, body running down to the left hip
          const chestJ = rig.joints.chest!
          hip.position.set(-0.2 - chestJ[0], 0.6 - chestJ[1], -0.19 - chestJ[2])
          hip.rotation.set(-0.15, 0, 1.0, 'XYZ')
          rigged.bones.chest.add(hip)
          // the sword sits beside the scabbard in the glb: slide it in, guard at the mouth
          const slide = new Vector3(...(weapon.slide ?? [0.118, 0.1, -0.021]))
          sheathedAt
            .set(...weapon.grip)
            .add(slide)
            .sub(mouth)
            .multiplyScalar(k)
        }
      }
    }
    return {
      rigged,
      animator,
      blade,
      tip,
      base,
      sword,
      hip,
      sheathedAt,
      holder: blade,
      bladeHidden,
    }
  }, [gltf, weaponScene, animGltf, rig, weapon, url, height])

  const tune = useControls(
    'Weapon grip',
    {
      rx: { value: weapon?.rotation[0] ?? 0, min: -Math.PI, max: Math.PI, step: 0.01 },
      ry: { value: weapon?.rotation[1] ?? 0, min: -Math.PI, max: Math.PI, step: 0.01 },
      rz: { value: weapon?.rotation[2] ?? 0, min: -Math.PI, max: Math.PI, step: 0.01 },
    },
    { collapsed: true },
  )
  const gripQ = useMemo(
    () => new Quaternion().setFromEuler(new Euler(tune.rx, tune.ry, tune.rz)),
    [tune],
  )

  const scrubbed = useRef(false)
  // sword drawn for combat, back in the scabbard after a few calm seconds
  const draw = useRef({ drawn: true, calm: 0, sheathT: -1 })
  const setDrawn = (on: boolean) => {
    const d = draw.current
    if (d.drawn === on || !built.sword || !built.holder) return
    d.drawn = on
    // the glb's straight scabbard can't hold its curved blade, so that one hides it; the
    // code-built katana fits its scabbard
    built.bladeHidden.value = on || weapon?.procedural ? 0 : 1
    if (on) {
      built.holder.add(built.sword)
      built.sword.position.set(0, 0, 0)
    } else {
      built.hip.add(built.sword)
      built.sword.position.copy(built.sheathedAt)
    }
    built.sword.quaternion.identity()
  }
  useFrame((_, delta) => {
    if (script) {
      if (scrubbed.current) return
      scrubbed.current = true
      const dt = 1 / 60
      for (let t = 0; t <= scrubTo + 1e-6; t += dt) step(dt, script(t))
      return
    }
    const a = anim?.current
    if (!a) return
    step(Math.min(delta, 0.05), a)
  }, -15)

  const step = (dt: number, a: AnimInput) => {
    const d = draw.current
    if (a.attack || a.charge > 0) {
      d.calm = 0
      d.sheathT = -1
      if (!d.drawn) {
        setDrawn(true)
        if (!script) sfx.draw()
      }
    } else {
      d.calm += dt
      // sheathe: reach back over the shoulder, slide the blade home at the top of the reach
      if (d.drawn && d.sheathT < 0 && d.calm > 2.6 && a.grounded && a.dodge < 0) d.sheathT = 0
      if (d.sheathT >= 0) {
        d.sheathT += dt
        if (d.drawn && d.sheathT >= SHEATHE_TIME * 0.5) {
          setDrawn(false)
          if (!script) sfx.sheathe()
        }
        if (d.sheathT >= SHEATHE_TIME || a.dodge >= 0) d.sheathT = -1
      }
    }
    built.animator.reach = d.sheathT >= 0 ? Math.sin((d.sheathT / SHEATHE_TIME) * Math.PI) : 0
    built.animator.armed = d.drawn
    built.animator.update(dt, a)
    const r = built.animator.rootOut
    const tg = tilt.current
    if (tg) tg.rotation.set(r.tiltX ?? 0, 0, r.tiltZ ?? 0)
    const g = root.current
    if (g) {
      // root motion pivots around the body centre (for flips and spins)
      g.position.y = r.y
      g.rotation.set(r.rotX, r.rotY, 0, 'YXZ')
      g.scale.set(r.scaleXZ, r.scaleY, r.scaleXZ)
    }
    if (built.blade) {
      // follow the clip's weapon socket: hand-local = inv(hand model rot) * socket * fix * tweak
      // (blended toward the fixed hand-keyed grip while an attack is posed by hand)
      const an = built.animator
      built.blade.quaternion
        .copy(_q.copy(an.rt.model['hand.R']).invert())
        .multiply(an.rt.handSlotR)
        .multiply(SOCKET_FIX)
      built.blade.quaternion.slerp(gripQ, an.weaponHandW)
    }
    built.tip.getWorldPosition(weaponTips.tip)
    built.base.getWorldPosition(weaponTips.base)
    weaponTips.valid = !!built.blade
  }

  return (
    <group scale={height}>
      {/* lean and bank pivot at the feet */}
      <group ref={tilt}>
        {/* pivot at body centre so rolls flip around the middle, not the feet */}
        <group position={[0, 0.4, 0]}>
          <group ref={root}>
            <group position={[0, -0.4, 0]}>
              <primitive object={built.rigged.mesh} />
            </group>
          </group>
        </group>
      </group>
    </group>
  )
}

/**
 * Sword material that can hide everything below the guard (the blade) while it is sheathed:
 * the glb's straight scabbard can't hold the curved blade, so only the hilt shows.
 * `guardY` is in glb scene space; the shader works in the node's object space.
 */
function hideBladeMaterial(
  base: MeshStandardMaterial,
  hidden: { value: number },
  guardY: number,
  node: Object3D,
) {
  const m = base.clone()
  const localGuard = (guardY - node.position.y) / (node.scale.y || 1)
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uHideBlade = hidden
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying float vObjY;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvObjY = position.y;')
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nvarying float vObjY;\nuniform float uHideBlade;',
      )
      .replace(
        '#include <clipping_planes_fragment>',
        `#include <clipping_planes_fragment>\nif (uHideBlade > 0.5 && vObjY < ${localGuard.toFixed(4)}) discard;`,
      )
  }
  m.customProgramCacheKey = () => 'katana-sheath'
  return m
}
