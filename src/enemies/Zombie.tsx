/**
 * One zombie: Jonael's Tripo model, auto-rigged and shambling (zombieAnimator), chasing the
 * player and swinging when close. Hits stagger it, big blows throw it through the air and
 * knock it down, clean cuts (iaido, sunder, blink) take a head or an arm off. Green blood.
 * Zombies lie buried until you come near, then claw up out of a crater of broken street.
 * It dies, lies there, sinks into the street and later shambles back in from its spawn.
 *
 * Body: a dynamic Rapier capsule with locked rotation, driven by setting its velocity each
 * fixed step, so walls stop it, zombies shove each other, and the player's skills (which
 * move through dynamic bodies) pass through it.
 */
import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { CapsuleCollider, RigidBody, type RapierRigidBody } from '@react-three/rapier'
import { AdditiveBlending, CanvasTexture, Color, DodecahedronGeometry, Euler, Sprite, SpriteMaterial, type Texture, Group, MathUtils, Matrix4, Mesh, MeshStandardMaterial, Quaternion, Vector3, type Material } from 'three'
import { clone as skeletonClone } from 'three/examples/jsm/utils/SkeletonUtils.js'
import { useModel } from '../core/gltf'
import { gameLoop } from '../core/loop'
import { useFixedStep } from '../core/useFixedStep'
import { events } from '../core/events'
import { registerHittable } from '../combat/hittables'
import { autoRig, type BoneName } from '../player/autoRig'
import { ANIM_URL } from '../player/characterDef'
import { pub } from '../core/paths'

const COMBO_URL = pub('/assets/anims/knight_combo.glb')
/** The zombie pack's walk, run and idle (Mixamo), the base for every zombie's movement. */
const MOVES_URL = pub('/assets/anims/zombie_moves.glb')
import { playerState } from '../player/playerState'
import { wrapAngle } from '../player/controller'
import { burst, eruptDirt } from '../vfx/particles'
import { addTrauma } from '../camera/cameraState'
import { flash, impactFrame } from '../vfx/screenFx'
import { ZombieAnimator, type ZombieAnimIn } from './zombieAnimator'
import { partGeometry, prepareZombieGeometry } from './zombieMesh'
import type { ZombieDef } from './zombieDefs'
import { terrainHeight } from '../world/level'
import { zombieSfx } from '../audio/sfx'
import { bossState } from '../state/boss'
import { claimRespawn, escaping, mayRise, registerZombie, reportKill, unregisterZombie, type Zone } from '../game/mission'

let counter = 0

type Part = 'head' | 'armL' | 'armR'
/** Dev aid: `?zrest` leaves the zombies in their rest pose (rig checks). */
/** Dev pose lab: `window.__zanim = { knight: { combo: { step: 1, u: 0.5 } } }` holds that pose. */
function devPose(kind: string): Partial<ZombieAnimIn> | null {
  return (window as unknown as { __zanim?: Record<string, Partial<ZombieAnimIn>> }).__zanim?.[kind] ?? null
}
const ZOMBIE_REST = new URLSearchParams(window.location.search).has('zrest')

/** Source weapon socket -> a blade running along -Y from the grip (see CharacterModel). */
const SOCKET_FIX = new Quaternion().setFromEuler(new Euler(0, Math.PI, Math.PI))

const PART_BONES: Record<Part, BoneName[]> = {
  head: ['head'],
  armL: ['foreArm.L', 'hand.L'],
  armR: ['foreArm.R', 'hand.R'],
}
/** The bone that is collapsed when the part comes off. */
const PART_ROOT: Record<Part, BoneName> = { head: 'head', armL: 'foreArm.L', armR: 'foreArm.R' }

interface Piece {
  part: Part
  group: Group
  vel: Vector3
  spin: Vector3
  t: number
}

/** Beyond this the zombie stands and sways; inside it, it comes for you. */
const AGGRO = 22

/** Skin grade: grey the bright Tripo texture down toward a sickly per-kind tint, darken it,
 * and add a thin cold rim so they read against the dark. */
function gradeSkin(mat: MeshStandardMaterial, def: ZombieDef) {
  const tint = new Color(def.grade.tint)
  const rim = new Color(def.grade.rim)
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTint = { value: tint }
    sh.uniforms.uRim = { value: rim }
    sh.uniforms.uDesat = { value: def.grade.desat }
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uTint; uniform vec3 uRim; uniform float uDesat;')
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        {
          float l = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11));
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(l), uDesat) * uTint * 0.9;
        }`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        {
          float rimK = pow(1.0 - abs(dot(normalize(-vViewPosition), normal)), 4.0);
          totalEmissiveRadiance += uRim * rimK * 0.1;
        }`,
      )
  }
  mat.customProgramCacheKey = () => 'zombie-grade-' + def.kind
}
/** Buried zombies dig out when the player comes this close. */
const RISE_NEAR = 12
/** Seconds to climb out of the ground. */
const RISE_TIME = 1.3
/** Gravity on a thrown rock, m/s². */
const ROCK_G = 14
let glowTex: Texture | null = null
/** A soft round glow (eyes): one small canvas texture shared by every zombie. */
function glowTexture(): Texture {
  if (glowTex) return glowTex
  const c = document.createElement('canvas')
  c.width = c.height = 64
  const g = c.getContext('2d')!
  const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32)
  grd.addColorStop(0, 'rgba(255,255,255,1)')
  grd.addColorStop(0.25, 'rgba(255,255,255,0.85)')
  grd.addColorStop(1, 'rgba(255,255,255,0)')
  g.fillStyle = grd
  g.fillRect(0, 0, 64, 64)
  glowTex = new CanvasTexture(c)
  return glowTex
}
const rockGeo = new DodecahedronGeometry(1, 0)
const rockMat = new MeshStandardMaterial({ color: '#6c655e', roughness: 0.95, flatShading: true })
/** It has to sink out of sight before it may come back. */
const RESPAWN_MIN = 4.5
const PIECE_LIFE = 6

export function Zombie({
  def,
  spawn,
  rotY = 0,
  ambush = false,
  zone,
}: {
  def: ZombieDef
  spawn: [number, number, number]
  rotY?: number
  /** Waits until you're almost on top of it, then bursts out screaming (a jump scare). */
  ambush?: boolean
  /** Which part of the mission it belongs to (counts kills, may come back, wakes when). */
  zone?: Zone
}) {
  const riseNear = ambush ? 3.6 : RISE_NEAR
  const riseTime = ambush ? RISE_TIME * 0.45 : RISE_TIME
  const gltf = useModel(def.url)
  const animGltf = useModel(ANIM_URL)
  const comboGltf = useModel(COMBO_URL)
  const movesGltf = useModel(MOVES_URL)
  const body = useRef<RapierRigidBody>(null)
  const visual = useRef<Group>(null)
  const tilt = useRef<Group>(null)

  const built = useMemo(() => {
    let src: Mesh | null = null
    gltf.scene.updateMatrixWorld(true)
    gltf.scene.traverse((o) => {
      if (!src && (o as Mesh).isMesh) src = o as Mesh
    })
    if (!src) throw new Error(`no mesh in ${def.url}`)
    const m = src as Mesh
    const mat = (m.material as MeshStandardMaterial).clone()
    mat.roughness = Math.max(mat.roughness, 0.6)
    mat.emissive = new Color('#ffffff')
    mat.emissiveIntensity = 0
    gradeSkin(mat, def)
    const raw = m.geometry.clone().applyMatrix4(m.matrixWorld)
    const { body: geo, prop } = prepareZombieGeometry(raw, def.prep)
    const rigged = autoRig(geo, mat, def.rig)
    let swordHolder: Group | null = null
    const comboClips = def.combo ? def.combo.map((c) => comboGltf.animations.find((a) => a.name === c.clip)!).filter(Boolean) : []
    const animator = new ZombieAnimator(
      skeletonClone(animGltf.scene),
      animGltf.animations,
      rigged.bones,
      rigged.rest,
      def.rig,
      def.style,
      comboClips.length ? { root: skeletonClone(comboGltf.scene), clips: comboClips } : undefined,
      { root: skeletonClone(movesGltf.scene), clips: movesGltf.animations },
    )
    if (prop) {
      // the sword lay on the ground in the scene: lay its blade along -Y from the grip (the
      // same convention as the player's katana), then the clip's hand socket swings it
      const hj = rigged.rest['hand.R']
      const pos = prop.getAttribute('position')
      const idx = prop.getIndex()!.array
      const v = new Vector3()
      const grip = new Vector3()
      const tip = new Vector3()
      let near = Infinity
      let far = -Infinity
      for (let i = 0; i < idx.length; i++) {
        v.fromBufferAttribute(pos, idx[i]!)
        const d = v.distanceTo(hj)
        if (d < near) {
          near = d
          grip.copy(v)
        }
        if (d > far) {
          far = d
          tip.copy(v)
        }
      }
      const q = new Quaternion().setFromUnitVectors(tip.clone().sub(grip).normalize(), new Vector3(0, -1, 0))
      const pm = new Mesh(prop, mat)
      pm.castShadow = true
      // rotate about the grip, then put the grip at the holder's origin
      pm.quaternion.copy(q)
      pm.position.copy(grip).applyQuaternion(q).multiplyScalar(-1)
      // a short way into the blade so the fist closes round the hilt, not the pommel
      pm.position.y += 0.03
      const j = def.rig.joints['hand.R']!
      const t = def.rig.tips['hand.R'] ?? j
      swordHolder = new Group()
      swordHolder.position.set((t[0] - j[0]) * 0.5, (t[1] - j[1]) * 0.5, (t[2] - j[2]) * 0.5)
      swordHolder.add(pm)
      rigged.bones['hand.R'].add(swordHolder)
    }
    let eyes: { mat: SpriteMaterial; sprites: Sprite[] } | null = null
    if (def.eyes) {
      // glowing eyes in the dark of the visor (bone-local = rest offsets from the head joint)
      const E = def.eyes
      const mat = new SpriteMaterial({ map: glowTexture(), color: E.color, blending: AdditiveBlending, depthWrite: false, toneMapped: false })
      const hj = rigged.rest.head
      const sprites = [1, -1].map((side) => {
        const sp = new Sprite(mat)
        sp.position.set(E.x * side - hj.x, E.y - hj.y, E.z - hj.z)
        sp.scale.setScalar(E.size)
        rigged.bones.head.add(sp)
        return sp
      })
      eyes = { mat, sprites }
    }
    const parts = {} as Record<Part, ReturnType<typeof partGeometry>>
    for (const p of Object.keys(PART_BONES) as Part[]) parts[p] = partGeometry(rigged.mesh.geometry, PART_BONES[p])
    return { rigged, animator, mat, parts, swordHolder, eyes }
  }, [gltf, animGltf, comboGltf, movesGltf, def])

  const st = useMemo(
    () => ({
      id: `enemy_zombie_${def.kind}_${counter++}`,
      hp: def.hp,
      facing: rotY,
      // knockback velocity on top of walking
      kx: 0,
      kz: 0,
      air: false,
      airT: 0,
      launch: 0,
      speed: 0,
      attackT: -1,
      comboStep: 0,
      struck: false,
      cooldown: 1 + Math.random(),
      hitT: -1,
      stuckT: 0,
      groanT: 1 + Math.random() * 4,
      downT: -1,
      deadT: -1,
      // -2 buried and waiting, 0.. climbing out, -1 up
      riseT: -2,
      throwT: -1,
      grabT: -1,
      animAcc: 0,
      animTick: Math.floor(Math.random() * 3),
      grabCd: 3,
      holding: false,
      screamT: -1,
      chargeT: -1,
      chargeCd: 3 + Math.random() * 3,
      chargeX: 0,
      chargeZ: 0,
      rockCd: 2 + Math.random() * 2,
      rock: { live: false, held: false, pos: new Vector3(), vel: new Vector3(), spin: 0, floor: 0 },
      flash: 0,
      squash: 0,
      off: new Set<Part>(),
      pos: new Vector3(...spawn),
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [def],
  )
  const pieces = useRef<Piece[]>([])
  const scene = useRef<Group>(null)
  const rockMesh = useRef<Mesh>(null)

  const anim = useMemo<ZombieAnimIn>(() => ({ speed: 0, attack: -1, hit: -1, dead: -1, down: -1, frozen: false }), [])
  const tmp = useMemo(() => ({ v: new Vector3(), q: new Quaternion(), s: new Vector3(), m: new Matrix4() }), [])

  /** Throw a severed part: hide it on the body, spawn the piece where it was. */
  const sever = (part: Part, dirX: number, dirZ: number, power: number) => {
    if (st.off.has(part)) return
    const root = scene.current
    const bone = built.rigged.bones[PART_ROOT[part]]
    if (!root) return
    st.off.add(part)
    bone.updateWorldMatrix(true, false)
    bone.matrixWorld.decompose(tmp.v, tmp.q, tmp.s)
    const g = new Group()
    g.position.copy(tmp.v)
    g.quaternion.copy(tmp.q)
    g.scale.copy(tmp.s)
    const mesh = new Mesh(built.parts[part], built.mat as Material)
    mesh.castShadow = true
    const r = built.rigged.rest[PART_ROOT[part]]
    mesh.position.set(-r.x, -r.y, -r.z)
    g.add(mesh)
    root.add(g)
    const side = Math.random() < 0.5 ? -1 : 1
    pieces.current.push({
      part,
      group: g,
      vel: new Vector3(dirX * power + side * 0.6, 3.5 + Math.random() * 2, dirZ * power - side * 0.6 * dirX),
      spin: new Vector3((Math.random() - 0.5) * 16, (Math.random() - 0.5) * 10, (Math.random() - 0.5) * 16),
      t: 0,
    })
    bone.scale.setScalar(0.001)
    // a gush of blood from the stump
    for (let i = 0; i < 3; i++) burst('flesh', tmp.v, dirX + (Math.random() - 0.5), dirZ + (Math.random() - 0.5), true, st.pos.y - def.height * 0.5)
  }

  useEffect(() => {
    registerZombie(zone)
    return () => unregisterZombie(zone)
  }, [zone])
  useEffect(() => {
    return registerHittable({
      id: st.id,
      material: def.kind === 'knight' ? 'metal' : 'flesh',
      radius: def.radius,
      alive: () => st.hp > 0 && st.riseT !== -2,
      position: (out) => out.set(st.pos.x, st.pos.y + def.height * 0.1, st.pos.z),
      onHit(h) {
        st.hp -= h.damage
        zombieSfx.pain(def.kind, st.pos.x, st.pos.z)
        // only a real blow breaks a scream or a charge
        if (h.damage >= (def.poise ?? 0)) {
          st.screamT = -1
          st.chargeT = -1
        }
        st.flash = 1
        st.squash = 1
        const k = h.knockback * def.knockScale
        st.kx += h.dirX * k * 0.55
        st.kz += h.dirZ * k * 0.55
        if (k >= 7) {
          // thrown: up and away, tumbling
          st.launch = k * h.lift * 0.6 + 2
          st.air = true
          st.airT = 0
          st.attackT = -1
        } else if (st.downT < 0 && h.damage >= (def.poise ?? 0) + (def.combo && st.attackT >= 0 && st.comboStep > 0 ? 3 : 0) + (st.grabT >= 0 ? 99 : 0)) {
          st.hitT = 0
          st.attackT = -1
          st.cooldown = Math.max(st.cooldown, 0.5)
        }
        // face the blow a little (the heavy ones don't turn for a scratch)
        if (h.damage >= (def.poise ?? 0)) st.facing = Math.atan2(-h.dirX, -h.dirZ)
        // a cut can take a head clean off, but never the boss's while he still has life in him:
        // his bar is the truth
        if (h.cut && (!def.boss || st.hp <= 0)) {
          const lethal = st.hp <= 0 || (!def.boss && Math.random() < 0.4)
          if (lethal && !st.off.has('head')) {
            sever('head', h.dirX, h.dirZ, 2 + k * 0.25)
            st.hp = Math.min(st.hp, 0)
          } else {
            const opts: Part[] = def.kind === 'knight' ? ['armL'] : ['armL', 'armR']
            const p = opts[Math.floor(Math.random() * opts.length)]!
            sever(p, h.dirX, h.dirZ, 2 + k * 0.25)
          }
        }
        if (st.hp <= 0 && st.deadT < 0) {
          st.deadT = 0
          st.attackT = -1
          st.hitT = -1
          events.emit('enemyKilled', { id: st.id, type: def.kind, position: { x: st.pos.x, y: st.pos.y, z: st.pos.z } })
          if (def.boss) {
            zombieSfx.bossDeath(st.pos.x, st.pos.z)
            addTrauma(0.7)
          }
          reportKill(zone, !!def.boss)
        }
      },
    })
    // sever reads refs only
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [st, def])

  const respawn = () => {
    const rb = body.current
    // while you run for it, what climbs back out is twice as hard to put down
    st.hp = def.hp * (escaping() ? 2 : 1)
    st.deadT = -1
    st.downT = -1
    st.hitT = -1
    st.attackT = -1
    st.air = false
    st.kx = st.kz = 0
    st.cooldown = 1.5
    st.riseT = -2
    st.throwT = -1
    st.screamT = -1
    st.chargeT = -1
    st.grabT = -1
    if (st.holding) {
      st.holding = false
      playerState.held = null
    }
    for (const p of st.off) built.rigged.bones[PART_ROOT[p]].scale.setScalar(1)
    st.off.clear()
    st.pos.set(...spawn)
    st.facing = rotY
    if (rb) {
      rb.setTranslation({ x: spawn[0], y: spawn[1] + def.height * 0.5 + 0.05, z: spawn[2] }, true)
      rb.setLinvel({ x: 0, y: 0, z: 0 }, true)
    }
  }

  useFixedStep((dt) => {
    const rb = body.current
    if (!rb) return
    const t = rb.translation()
    st.pos.set(t.x, t.y, t.z)
    if (import.meta.env.DEV && devPose(def.kind) && st.riseT === -1) {
      // dev pose lab: stand still where it is, the pose comes from window.__zanim
      rb.setLinvel({ x: 0, y: 0, z: 0 }, true)
      ;(window as unknown as { __zpos?: Record<string, number[]> }).__zpos ??= {}
      ;(window as unknown as { __zpos: Record<string, number[]> }).__zpos[def.kind] = [t.x, t.y, t.z, st.facing]
      return
    }
    if (gameLoop.isFrozen(st.id)) {
      rb.setLinvel({ x: 0, y: 0, z: 0 }, true)
      return
    }
    const lv = rb.linvel()
    let vx = 0
    let vz = 0
    let vy = lv.y
    if (st.launch > 0) {
      vy = st.launch
      st.launch = 0
    }

    const dx = playerState.feet.x - t.x
    const dz = playerState.feet.z - t.z
    const dist = Math.hypot(dx, dz)
    const toPlayer = Math.atan2(dx, dz)
    // a grab that was broken off (death, a fall) lets go
    if (st.holding && (st.grabT < 0 || st.hp <= 0)) {
      st.holding = false
      playerState.held = null
    }
    if (def.boss) {
      // the mini-boss's bar: up while it's out of the ground, alive and near
      bossState.active = st.riseT === -1 && st.hp > 0 && st.deadT < 0 && dist < 26
      bossState.name = def.boss
      bossState.hp = Math.max(0, st.hp)
      bossState.max = def.hp
      bossState.rage = !!def.enrage && st.hp < def.hp * def.enrage
    }

    if (st.riseT === -2) {
      // buried: no body until it digs out
      if (rb.isEnabled()) rb.setEnabled(false)
      if (dist < riseNear * (escaping() ? 1.6 : 1) && mayRise(zone)) {
        st.riseT = 0
        if (ambush || def.kind === 'brute') zombieSfx.scream(def.kind, t.x, t.z, ambush ? 1.3 : 1)
        else zombieSfx.groan(def.kind, t.x, t.z)
        if (ambush) addTrauma(0.35)
        st.facing = toPlayer
        rb.setEnabled(true)
        const floor = t.y - def.height * 0.5
        tmp.v.set(t.x, floor, t.z)
        const r = Math.max(0.9, def.radius * 2.6)
        events.emit('crater', { position: { x: t.x, y: floor, z: t.z }, radius: r })
        eruptDirt(tmp.v, r, floor)
        burst('stone', tmp.v, 0, 0, true, floor)
        addTrauma((def.kind === 'brute' ? 0.45 : 0.2) * MathUtils.clamp(1 - dist / riseNear, 0.2, 1))
      }
    } else if (st.riseT >= 0) {
      // clawing up out of the street
      st.riseT += dt
      st.facing += wrapAngle(toPlayer - st.facing) * Math.min(1, dt * 2)
      if (st.riseT >= riseTime) st.riseT = -1
    } else if (st.deadT >= 0) {
      st.deadT += dt
      if (st.deadT > 4 && rb.isEnabled()) rb.setEnabled(false) // sinking: stop colliding
      // the mission says whether (and how soon) it climbs back out
      if (st.deadT > RESPAWN_MIN && claimRespawn(zone, st.deadT)) respawn()
    } else if (st.air) {
      st.airT += dt
      if (st.airT > 0.15 && Math.abs(lv.y) < 0.4) {
        st.air = false
        // a hard landing puts it on its back for a moment
        st.downT = 0
        burst('stone', st.pos, 0, 0, true, t.y - def.height * 0.5)
      }
    } else if (st.downT >= 0) {
      st.downT += dt
      if (st.downT > 2.2) st.downT = -1
    } else if (st.hitT >= 0) {
      st.hitT += dt / 0.45
      if (st.hitT >= 1) st.hitT = -1
    } else if (st.attackT >= 0) {
      // one blow, or the current step of the knight's combo
      const step = def.combo?.[st.comboStep]
      const A = {
        time: step?.time ?? def.attackTime,
        hitAt: step?.hitAt ?? def.attackHitAt,
        reach: step?.reach ?? def.reach,
        slam: step ? step.slam : def.slam,
        force: step?.force ?? def.force,
        damage: step?.damage ?? def.damage,
      }
      const u0 = st.attackT
      st.attackT += dt / A.time
      st.facing += wrapAngle(toPlayer - st.facing) * Math.min(1, dt * (st.attackT < A.hitAt ? (step ? 6 : 4) : 0))
      // the wind-up carries it forward into the blow
      if (step && st.attackT > 0.15 && st.attackT < A.hitAt && dist > 1.0) {
        vx = Math.sin(st.facing) * step.lunge
        vz = Math.cos(st.facing) * step.lunge
      }
      // the knight's sweep, cut like the hero's: a snap-fast crescent burning white at the
      // edge with a red echo behind it, a heavy whoosh, and the camera feels it when close
      const lead = A.hitAt - 0.06
      if (def.sweep && (step || !A.slam) && u0 < lead && st.attackT >= lead) {
        const big = step ? 1 + st.comboStep * 0.15 : 1
        const tilt = A.slam ? 1.5 : (step?.tilt ?? 0.12)
        const dir = st.comboStep % 2 ? -1 : 1
        const sweep = A.slam ? 150 : (step?.arc ?? def.sweep.deg)
        const r = (A.reach + 0.5) * big
        const pos = { x: st.pos.x, y: t.y + 0.1, z: st.pos.z }
        events.emit('slashArc', { position: pos, facing: st.facing, tilt, dir, sweep, radius: r, life: 0.4, sweepTime: 0.06, color: def.sweep.color, white: 0.75 })
        events.emit('slashArc', { position: pos, facing: st.facing, tilt, dir, sweep: sweep + 20, radius: r * 1.22, life: 0.55, sweepTime: 0.09, color: [0.7, 0.05, 0.05], white: 0 })
        zombieSfx.whoosh(st.pos.x, st.pos.z, big)
        addTrauma(0.14 * big * MathUtils.clamp(1 - dist / 7, 0, 1))
      }
      if (u0 < A.hitAt && st.attackT >= A.hitAt) {
        const fx = Math.sin(st.facing)
        const fz = Math.cos(st.facing)
        const ahead = (dx * fx + dz * fz) / Math.max(dist, 1e-3)
        const safe = playerState.invulnerable || playerState.dodging
        let landed = false
        if (A.slam) {
          // ground slam: the blow hits the street ahead and a shockwave rolls out from there
          tmp.v.set(st.pos.x + fx * A.reach * 0.8, t.y - def.height * 0.5, st.pos.z + fz * A.reach * 0.8)
          events.emit('shockRing', { position: { x: tmp.v.x, y: tmp.v.y + 0.05, z: tmp.v.z }, radius: A.slam, life: 0.45 })
          events.emit('crater', { position: { x: tmp.v.x, y: tmp.v.y, z: tmp.v.z }, radius: 1.3 })
          for (let i = 0; i < 4; i++) burst('stone', tmp.v, Math.random() - 0.5, Math.random() - 0.5, true, tmp.v.y)
          zombieSfx.slam(tmp.v.x, tmp.v.z)
          const px = playerState.position.x - tmp.v.x
          const pz = playerState.position.z - tmp.v.z
          const pd = Math.hypot(px, pz)
          // the ground shakes for anyone close, more the nearer the blow
          const near = MathUtils.clamp(1 - pd / (A.slam * 4), 0, 1)
          addTrauma(0.75 * near)
          if (near > 0.4) flash(0.25 * near, 0.18)
          if (pd < A.slam && !safe) {
            const fall = 1 - 0.5 * (pd / A.slam)
            playerState.hitBy = { dirX: pd > 1e-3 ? px / pd : fx, dirZ: pd > 1e-3 ? pz / pd : fz, force: A.force * fall, damage: A.damage }
            landed = true
          }
        } else if (dist < A.reach + 0.35 && ahead > ((step?.arc ?? 0) > 300 ? -1 : (def.sweep?.cone ?? 0.5)) && !safe) {
          playerState.hitBy = { dirX: dx / Math.max(dist, 1e-3), dirZ: dz / Math.max(dist, 1e-3), force: A.force, damage: A.damage }
          landed = true
        }
        if (landed && step) {
          // the blade bites: freeze both for a beat, an impact frame and a heavy cut
          const ms = 70 + st.comboStep * 30
          gameLoop.hitStop([st.id, 'player'], ms)
          impactFrame(0.05 + st.comboStep * 0.015)
          addTrauma(0.35 + st.comboStep * 0.1)
          zombieSfx.cleave(st.pos.x, st.pos.z)
        }
      }
      if (st.attackT >= 1) {
        if (step && st.comboStep < def.combo!.length - 1 && dist < A.reach * 1.8 && playerState.health > 0) {
          // you're still in reach: the next blow follows straight on
          st.comboStep++
          st.attackT = 0
          zombieSfx.attack(def.kind, t.x, t.z)
        } else {
          st.attackT = -1
          st.cooldown = step ? 1.8 + Math.random() * 0.8 : 1.2 + Math.random() * 0.8
          st.comboStep = 0
        }
      }
    } else if (st.grabT >= 0) {
      // the grab: lunge, close a fist round the hero, hoist them overhead, slam them down
      const G = def.grab!
      const u0 = st.grabT
      st.grabT += dt / G.time
      const fx = Math.sin(st.facing)
      const fz = Math.cos(st.facing)
      if (st.grabT < 0.22) {
        st.facing += wrapAngle(toPlayer - st.facing) * Math.min(1, dt * 8)
        if (dist > 1.0) {
          vx = fx * 3.5
          vz = fz * 3.5
        }
      }
      if (u0 < 0.22 && st.grabT >= 0.22) {
        if (dist < G.reach + 0.3 && !playerState.invulnerable && !playerState.dodging && !playerState.held) {
          st.holding = true
          zombieSfx.scream(def.kind, t.x, t.z, 0.8)
          addTrauma(0.3)
          gameLoop.hitStop([st.id, 'player'], 60)
        } else {
          // closed on air
          st.grabT = -1
          st.grabCd = G.cooldown * 0.5
          st.cooldown = Math.max(st.cooldown, 0.8)
        }
      }
      if (st.holding && st.grabT >= 0.22) {
        // held up in front of its face, then hurled down into the street ahead
        const ground = terrainHeight(t.x + fx * 1.2, t.z + fz * 1.2) + 0.55
        const top = t.y + def.height * 0.75
        const up = MathUtils.smoothstep(st.grabT, 0.22, 0.62)
        const down = MathUtils.smoothstep(st.grabT, 0.7, 0.8)
        const reach = 0.85 + 0.35 * down
        const y = MathUtils.lerp(MathUtils.lerp(playerState.feet.y + 0.55, top, up), ground, down)
        const shake = st.grabT < 0.7 ? Math.sin(gameLoop.simTime * 40) * 0.04 : 0
        playerState.held = { x: t.x + fx * reach + shake, y, z: t.z + fz * reach }
        if (u0 < 0.8 && st.grabT >= 0.8) {
          st.holding = false
          playerState.held = null
          tmp.v.set(t.x + fx * 1.2, ground - 0.55, t.z + fz * 1.2)
          playerState.hitBy = { dirX: fx, dirZ: fz, force: 4, damage: G.damage, stun: G.stun }
          events.emit('shockRing', { position: { x: tmp.v.x, y: tmp.v.y + 0.05, z: tmp.v.z }, radius: 2.4, life: 0.4 })
          events.emit('crater', { position: { x: tmp.v.x, y: tmp.v.y, z: tmp.v.z }, radius: 1.1 })
          for (let i = 0; i < 4; i++) burst('stone', tmp.v, Math.random() - 0.5, Math.random() - 0.5, true, tmp.v.y)
          zombieSfx.slam(tmp.v.x, tmp.v.z)
          addTrauma(0.85)
          impactFrame(0.08)
          flash(0.4, 0.2)
          gameLoop.hitStop([st.id, 'player'], 140)
        }
      }
      if (st.grabT >= 1) {
        st.grabT = -1
        st.grabCd = G.cooldown * (0.8 + Math.random() * 0.4)
        st.cooldown = Math.max(st.cooldown, 1.0)
      }
    } else if (st.screamT >= 0) {
      // the scream: stops dead, eyes flare, a shriek you can see; then it comes for you
      const C = def.charge!
      const u0 = st.screamT
      st.screamT += dt / C.scream
      st.facing += wrapAngle(toPlayer - st.facing) * Math.min(1, dt * 6)
      if (u0 < 0.15 && st.screamT >= 0.15) {
        events.emit('shockRing', { position: { x: t.x, y: t.y - def.height * 0.5, z: t.z }, radius: 2.6, life: 0.4 })
        addTrauma(0.3 * MathUtils.clamp(1 - dist / 12, 0, 1))
      }
      if (u0 < 0.5 && st.screamT >= 0.5) {
        events.emit('shockRing', { position: { x: t.x, y: t.y - def.height * 0.5, z: t.z }, radius: 3.4, life: 0.45 })
      }
      if (st.screamT >= 1) {
        st.screamT = -1
        st.chargeT = 0
        st.chargeX = Math.sin(st.facing)
        st.chargeZ = Math.cos(st.facing)
      }
    } else if (st.chargeT >= 0) {
      // headlong charge along a locked line: dodge sideways and it thunders past
      const C = def.charge!
      st.chargeT += dt
      const ramp = Math.min(1, st.chargeT / 0.2)
      vx = st.chargeX * C.speed * ramp
      vz = st.chargeZ * C.speed * ramp
      st.facing = Math.atan2(st.chargeX, st.chargeZ)
      const hitR = def.radius + 0.5
      const pdx = playerState.position.x - t.x
      const pdz = playerState.position.z - t.z
      const along = pdx * st.chargeX + pdz * st.chargeZ
      let done = st.chargeT >= C.time
      if (Math.hypot(pdx, pdz) < hitR && along > -0.1) {
        if (!playerState.invulnerable && !playerState.dodging) {
          playerState.hitBy = { dirX: st.chargeX, dirZ: st.chargeZ, force: C.force, damage: C.damage, stun: C.stun }
          tmp.v.set(playerState.position.x, playerState.feet.y, playerState.position.z)
          burst('stone', tmp.v, st.chargeX, st.chargeZ, true, tmp.v.y)
          events.emit('shockRing', { position: { x: tmp.v.x, y: tmp.v.y, z: tmp.v.z }, radius: 1.4, life: 0.25 })
          done = true
        }
      }
      if (done) {
        st.chargeT = -1
        st.chargeCd = C.cooldown * (0.8 + Math.random() * 0.4)
        st.cooldown = Math.max(st.cooldown, 0.9)
      }
    } else if (st.throwT >= 0) {
      // rock throw: heave it overhead, hurl it at where the player is heading
      const R = def.rock!
      const u0 = st.throwT
      st.throwT += dt / 1.5
      if (st.throwT < 0.45) st.facing += wrapAngle(toPlayer - st.facing) * Math.min(1, dt * 5)
      if (u0 < 0.12 && st.throwT >= 0.12) {
        // tears a chunk out of the street
        st.rock.held = true
        st.rock.live = true
        tmp.v.set(t.x + Math.sin(st.facing) * 0.6, t.y - def.height * 0.5, t.z + Math.cos(st.facing) * 0.6)
        burst('stone', tmp.v, 0, 0, true, tmp.v.y)
      }
      if (u0 < 0.5 && st.throwT >= 0.5 && st.rock.held) {
        st.rock.held = false
        const ro = st.rock
        // aim ahead of a moving player
        const lead = Math.min(0.9, dist / R.speed)
        const tx = playerState.feet.x + playerState.velocity.x * lead * 0.7
        const tz = playerState.feet.z + playerState.velocity.z * lead * 0.7
        const ddx = tx - ro.pos.x
        const ddz = tz - ro.pos.z
        const flat = Math.hypot(ddx, ddz)
        const tf = Math.max(0.35, flat / R.speed)
        ro.floor = playerState.feet.y
        ro.vel.set(ddx / tf, (playerState.feet.y + 0.3 - ro.pos.y + 0.5 * ROCK_G * tf * tf) / tf, ddz / tf)
        ro.spin = 8
        addTrauma(0.12)
      }
      if (st.throwT >= 1) {
        st.throwT = -1
        st.rockCd = R.cooldown * (0.8 + Math.random() * 0.4)
        st.cooldown = Math.max(st.cooldown, 0.6)
      }
    } else if (dist < (escaping() ? AGGRO * 2 : AGGRO) && !st.off.has('head')) {
      // shamble toward the player, turning slowly; swing when close
      const rage = def.enrage && st.hp < def.hp * def.enrage ? 1.45 : 1
      st.groanT -= dt
      if (st.groanT <= 0) {
        st.groanT = 3 + Math.random() * 5
        if (dist < 16) zombieSfx.groan(def.kind, t.x, t.z)
      }
      st.facing += wrapAngle(toPlayer - st.facing) * Math.min(1, dt * 4 * rage)
      st.cooldown = Math.max(0, st.cooldown - dt * rage)
      st.rockCd = Math.max(0, st.rockCd - dt)
      st.chargeCd = Math.max(0, st.chargeCd - dt)
      st.grabCd = Math.max(0, st.grabCd - dt)
      const R = def.rock
      const C = def.charge
      const G = def.grab
      let grab = false
      if (G && st.grabCd === 0 && dist < G.reach && Math.abs(wrapAngle(toPlayer - st.facing)) < 0.7 && playerState.stun === 0) {
        // when it's in reach it decides once: grab you, or just swing
        grab = Math.random() < G.chance
        if (!grab) st.grabCd = 2.5
      }
      if (grab) {
        st.grabT = 0
        zombieSfx.attack(def.kind, t.x, t.z)
      } else if (C && st.chargeCd === 0 && dist > C.min && dist < C.max && Math.abs(wrapAngle(toPlayer - st.facing)) < 0.7 && playerState.stun === 0) {
        st.screamT = 0
        zombieSfx.scream(def.kind, t.x, t.z)
      } else if (R && st.rockCd === 0 && !st.rock.live && dist > R.min && dist < R.max && Math.abs(wrapAngle(toPlayer - st.facing)) < 0.5 && !st.off.has('armR')) {
        st.throwT = 0
        zombieSfx.attack(def.kind, t.x, t.z)
      } else if (dist < def.reach && st.cooldown === 0 && Math.abs(wrapAngle(toPlayer - st.facing)) < 0.6) {
        st.attackT = 0
        st.comboStep = 0
        zombieSfx.attack(def.kind, t.x, t.z)
      } else if (dist > def.reach * 0.75) {
        // surge and stall with the lurch, so a group never moves in lockstep
        const surge = 0.85 + 0.25 * Math.sin(gameLoop.simTime * 2.4 + counterPhase(st.id))
        // a stunned player draws the horde in fast
        const hunger = playerState.stun > 0 ? 1.45 : 1
        // they rush the gap, then lunge the last couple of metres
        const rush = dist > 5 ? 1.3 : dist < def.reach * 2.2 ? 1.5 : 1
        // (and they hunt you down faster on the way out)
        const v = def.speed * surge * hunger * rush * rage * (escaping() ? 1.5 : 1)
        vx = Math.sin(st.facing) * v
        vz = Math.cos(st.facing) * v
      }
    }

    // kicked onto something it can't get off (a roof's collider, a crate): if it hangs above
    // the ground without falling for a moment, drop it back down beside the obstacle
    if (st.hp > 0 && st.riseT === -1 && !st.air) {
      const ground = terrainHeight(t.x, t.z)
      const lift = t.y - def.height * 0.5 - ground
      if (lift > 0.45 && Math.abs(lv.y) < 0.6) st.stuckT += dt
      else st.stuckT = 0
      if (st.stuckT > 0.5) {
        st.stuckT = 0
        rb.setTranslation({ x: t.x + st.kx * 0.05, y: ground + def.height * 0.5 + 0.05, z: t.z + st.kz * 0.05 }, true)
        vy = -1
      }
    }

    // knockback slides off fast on the ground, carries in the air
    const kd = Math.exp(-(st.air ? 0.4 : 7) * dt)
    st.kx *= kd
    st.kz *= kd
    rb.setLinvel({ x: vx + st.kx, y: vy, z: vz + st.kz }, true)
    st.speed = Math.hypot(vx, vz)
  }, 4)

  useFrame(({ camera }, delta) => {
    const dt = Math.min(delta, 0.05) * gameLoop.timeScale
    const frozen = gameLoop.isFrozen(st.id)
    anim.frozen = frozen
    anim.speed = st.speed
    const comboOn = !!def.combo && st.attackT >= 0 && st.throwT < 0
    // the grab plays the overhead chop slowly: arms up while it holds you, the chop is the slam
    const gu = st.grabT
    const grabU = gu < 0 ? -1 : gu < 0.22 ? (gu / 0.22) * 0.2 : gu < 0.7 ? 0.2 + ((gu - 0.22) / 0.48) * 0.22 : gu < 0.8 ? 0.42 + ((gu - 0.7) / 0.1) * 0.14 : 0.56 + ((gu - 0.8) / 0.2) * 0.44
    anim.attack = st.throwT >= 0 ? st.throwT : grabU >= 0 ? grabU : comboOn ? -1 : st.attackT
    anim.combo = comboOn ? { step: st.comboStep, u: st.attackT } : undefined
    anim.roar = st.screamT
    anim.hit = st.hitT
    anim.dead = st.deadT
    anim.down = st.air ? 0.2 + Math.min(0.5, st.airT) : st.downT < 0 ? -1 : st.downT < 1.2 ? Math.min(1, 0.7 + st.downT) : 1 + (st.downT - 1.2)
    const dp = import.meta.env.DEV ? devPose(def.kind) : null
    if (dp && st.riseT === -1) ((window as unknown as { __zbuilt?: Record<string, unknown> }).__zbuilt ??= {})[def.kind] = built
    if (dp) Object.assign(anim, { speed: 0, attack: -1, hit: -1, dead: -1, down: -1, roar: -1, combo: undefined, frozen: false }, dp)
    // buried ones cost nothing: no pose, no skinned draw
    // animation LOD: far ones pose every 2nd / 3rd frame with the time they missed
    st.animAcc += dt
    st.animTick++
    const cd = camera.position.distanceTo(st.pos)
    const every = cd > 32 ? 3 : cd > 18 ? 2 : 1
    if (!ZOMBIE_REST && st.riseT !== -2 && (every === 1 || st.animTick % every === 0)) {
      built.animator.update(st.animAcc, anim)
      st.animAcc = 0
    }
    if (built.swordHolder) {
      // follow the clip's weapon socket, as the player's katana does
      const hs = built.animator.handSlot()
      built.swordHolder.quaternion.copy(tmp.q.copy(hs.hand).invert()).multiply(hs.slot).multiply(SOCKET_FIX)
    }
    const ro = st.rock
    const rm = rockMesh.current
    if (rm && def.rock) {
      rm.visible = ro.live
      if (ro.held) {
        // in the fists, raised overhead with the heave
        built.rigged.bones['hand.R'].getWorldPosition(tmp.v)
        built.rigged.bones['hand.L'].getWorldPosition(tmp.s)
        ro.pos.addVectors(tmp.v, tmp.s).multiplyScalar(0.5)
        ro.pos.y += def.rock.size * 0.6
      } else if (ro.live && !frozen) {
        ro.vel.y -= ROCK_G * dt
        ro.pos.addScaledVector(ro.vel, dt)
        rm.rotation.x += ro.spin * dt
        rm.rotation.z += ro.spin * 0.6 * dt
        const pd = Math.hypot(ro.pos.x - playerState.position.x, ro.pos.z - playerState.position.z)
        const hitBody = pd < 0.55 && Math.abs(ro.pos.y - playerState.position.y) < 0.7
        if (ro.pos.y <= ro.floor + def.rock.size * 0.5 || hitBody) {
          // smash: the rock bursts into chips and shoves whoever is near
          ro.live = false
          const floor = ro.floor
          tmp.v.set(ro.pos.x, Math.max(ro.pos.y, floor), ro.pos.z)
          burst('stone', tmp.v, 0, 0, true, floor)
          burst('stone', tmp.v, ro.vel.x * 0.05, ro.vel.z * 0.05, true, floor)
          events.emit('shockRing', { position: { x: ro.pos.x, y: floor, z: ro.pos.z }, radius: 1.3, life: 0.25 })
          const fx = playerState.feet.x - ro.pos.x
          const fz = playerState.feet.z - ro.pos.z
          const fd = Math.hypot(fx, fz)
          addTrauma(0.35 * MathUtils.clamp(1 - fd / 8, 0, 1))
          if (fd < 1.2 && !playerState.invulnerable && !playerState.dodging) {
            const l = Math.max(fd, 1e-3)
            playerState.hitBy = { dirX: fd > 1e-3 ? fx / l : ro.vel.x / (Math.hypot(ro.vel.x, ro.vel.z) || 1), dirZ: fd > 1e-3 ? fz / l : ro.vel.z / (Math.hypot(ro.vel.x, ro.vel.z) || 1), force: def.rock.force, damage: def.rock.damage, stun: def.rock.stun }
          }
        }
      }
      rm.position.copy(ro.pos)
    }
    if (!frozen) {
      st.flash = Math.max(0, st.flash - dt * 9)
      st.squash = Math.max(0, st.squash - dt * 8)
    }
    built.mat.emissiveIntensity = st.flash * 0.7
    if (built.eyes && def.eyes) {
      // eyes flare with the scream and burn hot through the charge; die out with the body
      const flare = st.screamT >= 0 ? 1 + 1.6 * Math.sin(Math.min(1, st.screamT * 1.6) * Math.PI * 0.5) : st.chargeT >= 0 ? 1.8 : 1
      const flick = 0.85 + 0.15 * Math.sin(gameLoop.simTime * 13 + counterPhase(st.id))
      const on = st.hp > 0 && st.riseT !== -2 ? 1 : 0
      for (const sp of built.eyes.sprites) sp.scale.setScalar(def.eyes.size * flare * on)
      built.eyes.mat.opacity = flick
    }
    const g = visual.current
    if (g) {
      // facing lives on the tilt group, so leans and tumbles are relative to the body
      g.rotation.y = 0
      g.visible = st.riseT !== -2
      let sinkY = st.deadT > 4 ? -Math.min(1, (st.deadT - 4) / 2) * def.height * 0.6 : 0
      if (st.riseT === -2) sinkY = -def.height * 1.2
      else if (st.riseT >= 0) {
        // lurches up in heaves, not a smooth lift
        const u = Math.min(1, st.riseT / riseTime)
        const heave = u + Math.sin(u * Math.PI * 3) * 0.06 * (1 - u)
        sinkY = -(1 - Math.min(1, heave)) * def.height * 1.05
      }
      g.position.y = -def.height * 0.5 + built.animator.root.bob + sinkY
      const sq = Math.sin(st.squash * Math.PI) * 0.1
      g.scale.set(def.height * (1 + sq * 0.5), def.height * (1 - sq), def.height * (1 + sq * 0.5))
    }
    const tg = tilt.current
    if (tg) {
      // the lurch, and a backward tumble while thrown
      const tumble = st.air ? -Math.min(1.3, st.airT * 5) : 0
      // head down, leaning into the charge
      const lean = st.chargeT >= 0 ? 0.35 : 0
      tg.rotation.set(tumble + lean, st.facing, built.animator.root.lean, 'YXZ')
    }

    // severed parts: fly, bounce, lie, sink away
    const list = pieces.current
    for (let i = list.length - 1; i >= 0; i--) {
      const p = list[i]!
      p.t += dt
      p.vel.y -= 16 * dt
      p.group.position.addScaledVector(p.vel, dt)
      p.group.rotation.x += p.spin.x * dt
      p.group.rotation.y += p.spin.y * dt
      p.group.rotation.z += p.spin.z * dt
      const floor = 0.08 - (p.t > PIECE_LIFE - 1 ? (p.t - PIECE_LIFE + 1) * 0.3 : 0)
      if (p.group.position.y < floor) {
        p.group.position.y = floor
        if (p.vel.y < -1.5 && p.t < 2) burst('flesh', p.group.position, p.vel.x * 0.1, p.vel.z * 0.1, false, floor)
        p.vel.y = Math.abs(p.vel.y) * 0.3
        p.vel.x *= 0.5
        p.vel.z *= 0.5
        p.spin.multiplyScalar(0.5)
      }
      if (p.t > PIECE_LIFE) {
        p.group.removeFromParent()
        list.splice(i, 1)
      }
    }
  })

  const half = Math.max(0.05, def.height / 2 - def.radius)
  return (
    <>
      <RigidBody
        ref={body}
        type="dynamic"
        colliders={false}
        position={[spawn[0], spawn[1] + def.height * 0.5 + 0.05, spawn[2]]}
        lockRotations
        gravityScale={2.2}
        friction={0}
        linearDamping={0}
        canSleep={false}
        mass={def.kind === 'brute' ? 120 : 50}
      >
        <CapsuleCollider args={[half, def.radius]} />
        <group ref={tilt} position={[0, -def.height * 0.05, 0]}>
          <group ref={visual}>
            <primitive object={built.rigged.mesh} />
          </group>
        </group>
      </RigidBody>
      <group ref={scene} />
      {def.rock && <mesh ref={rockMesh} geometry={rockGeo} material={rockMat} scale={def.rock.size} castShadow visible={false} />}
    </>
  )
}

/** A stable per-zombie phase from its id. */
function counterPhase(id: string) {
  let h = 0
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) | 0
  return (h % 628) / 100
}
