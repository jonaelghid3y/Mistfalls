/**
 * One zombie: Jonael's Tripo model, auto-rigged and shambling (zombieAnimator), chasing the
 * player and swinging when close. Hits stagger it, big blows throw it through the air and
 * knock it down, clean cuts (iaido, sunder, blink) take a head or an arm off. Dark blood.
 * It dies, lies there, sinks into the street and later shambles back in from its spawn.
 *
 * Body: a dynamic Rapier capsule with locked rotation, driven by setting its velocity each
 * fixed step, so walls stop it, zombies shove each other, and the player's skills (which
 * move through dynamic bodies) pass through it.
 */
import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { CapsuleCollider, RigidBody, type RapierRigidBody } from '@react-three/rapier'
import { Color, Euler, Group, MathUtils, Matrix4, Mesh, MeshStandardMaterial, Quaternion, Vector3, type Material } from 'three'
import { clone as skeletonClone } from 'three/examples/jsm/utils/SkeletonUtils.js'
import { useModel } from '../core/gltf'
import { gameLoop } from '../core/loop'
import { useFixedStep } from '../core/useFixedStep'
import { events } from '../core/events'
import { registerHittable } from '../combat/hittables'
import { autoRig, type BoneName } from '../player/autoRig'
import { ANIM_URL } from '../player/characterDef'
import { playerState } from '../player/playerState'
import { wrapAngle } from '../player/controller'
import { burst } from '../vfx/particles'
import { addTrauma } from '../camera/cameraState'
import { ZombieAnimator, type ZombieAnimIn } from './zombieAnimator'
import { partGeometry, prepareZombieGeometry } from './zombieMesh'
import type { ZombieDef } from './zombieDefs'

let counter = 0

type Part = 'head' | 'armL' | 'armR'
/** Dev aid: `?zrest` leaves the zombies in their rest pose (rig checks). */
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
const AGGRO = 15
const RESPAWN = 9
const PIECE_LIFE = 6

export function Zombie({ def, spawn, rotY = 0 }: { def: ZombieDef; spawn: [number, number, number]; rotY?: number }) {
  const gltf = useModel(def.url)
  const animGltf = useModel(ANIM_URL)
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
    const raw = m.geometry.clone().applyMatrix4(m.matrixWorld)
    const { body: geo, prop } = prepareZombieGeometry(raw, def.prep)
    const rigged = autoRig(geo, mat, def.rig)
    let swordHolder: Group | null = null
    const animator = new ZombieAnimator(skeletonClone(animGltf.scene), animGltf.animations, rigged.bones, rigged.rest, def.rig, def.style)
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
    const parts = {} as Record<Part, ReturnType<typeof partGeometry>>
    for (const p of Object.keys(PART_BONES) as Part[]) parts[p] = partGeometry(rigged.mesh.geometry, PART_BONES[p])
    return { rigged, animator, mat, parts, swordHolder }
  }, [gltf, animGltf, def])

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
      struck: false,
      cooldown: 1 + Math.random(),
      hitT: -1,
      downT: -1,
      deadT: -1,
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
    // a gush of dark blood from the stump
    for (let i = 0; i < 3; i++) burst('flesh', tmp.v, dirX + (Math.random() - 0.5), dirZ + (Math.random() - 0.5), true, st.pos.y - def.height * 0.5)
  }

  useEffect(() => {
    return registerHittable({
      id: st.id,
      material: 'flesh',
      radius: def.radius,
      alive: () => st.hp > 0,
      position: (out) => out.set(st.pos.x, st.pos.y + def.height * 0.1, st.pos.z),
      onHit(h) {
        st.hp -= h.damage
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
        } else if (st.downT < 0) {
          st.hitT = 0
          st.attackT = -1
          st.cooldown = Math.max(st.cooldown, 0.5)
        }
        // face the blow a little
        st.facing = Math.atan2(-h.dirX, -h.dirZ)
        if (h.cut) {
          const lethal = st.hp <= 0 || Math.random() < 0.4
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
        }
      },
    })
    // sever reads refs only
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [st, def])

  const respawn = () => {
    const rb = body.current
    st.hp = def.hp
    st.deadT = -1
    st.downT = -1
    st.hitT = -1
    st.attackT = -1
    st.air = false
    st.kx = st.kz = 0
    st.cooldown = 1.5
    for (const p of st.off) built.rigged.bones[PART_ROOT[p]].scale.setScalar(1)
    st.off.clear()
    st.pos.set(...spawn)
    st.facing = rotY
    if (rb) {
      rb.setEnabled(true)
      rb.setTranslation({ x: spawn[0], y: spawn[1] + def.height * 0.5 + 0.05, z: spawn[2] }, true)
      rb.setLinvel({ x: 0, y: 0, z: 0 }, true)
    }
  }

  useFixedStep((dt) => {
    const rb = body.current
    if (!rb) return
    const t = rb.translation()
    st.pos.set(t.x, t.y, t.z)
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

    if (st.deadT >= 0) {
      st.deadT += dt
      if (st.deadT > 4 && rb.isEnabled()) rb.setEnabled(false) // sinking: stop colliding
      if (st.deadT > RESPAWN) respawn()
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
      const u0 = st.attackT
      st.attackT += dt / def.attackTime
      st.facing += wrapAngle(toPlayer - st.facing) * Math.min(1, dt * (st.attackT < def.attackHitAt ? 4 : 0))
      if (u0 < def.attackHitAt && st.attackT >= def.attackHitAt) {
        const fx = Math.sin(st.facing)
        const fz = Math.cos(st.facing)
        const ahead = (dx * fx + dz * fz) / Math.max(dist, 1e-3)
        const safe = playerState.invulnerable || playerState.dodging
        if (def.slam) {
          // ground slam: the fists hit the street ahead and a shockwave rolls out from there
          tmp.v.set(st.pos.x + fx * def.reach * 0.8, t.y - def.height * 0.5, st.pos.z + fz * def.reach * 0.8)
          events.emit('shockRing', { position: { x: tmp.v.x, y: tmp.v.y + 0.05, z: tmp.v.z }, radius: def.slam, life: 0.45 })
          for (let i = 0; i < 3; i++) burst('stone', tmp.v, Math.random() - 0.5, Math.random() - 0.5, true, tmp.v.y)
          const px = playerState.position.x - tmp.v.x
          const pz = playerState.position.z - tmp.v.z
          const pd = Math.hypot(px, pz)
          // the ground shakes for anyone close, more the nearer the blow
          addTrauma(0.6 * MathUtils.clamp(1 - pd / (def.slam * 4), 0, 1))
          if (pd < def.slam && !safe) {
            const fall = 1 - 0.5 * (pd / def.slam)
            playerState.hitBy = { dirX: pd > 1e-3 ? px / pd : fx, dirZ: pd > 1e-3 ? pz / pd : fz, force: def.force * fall }
          }
        } else if (dist < def.reach + 0.35 && ahead > 0.5 && !safe) {
          playerState.hitBy = { dirX: dx / Math.max(dist, 1e-3), dirZ: dz / Math.max(dist, 1e-3), force: def.force }
        }
      }
      if (st.attackT >= 1) {
        st.attackT = -1
        st.cooldown = 1.2 + Math.random() * 0.8
      }
    } else if (dist < AGGRO && !st.off.has('head')) {
      // shamble toward the player, turning slowly; swing when close
      st.facing += wrapAngle(toPlayer - st.facing) * Math.min(1, dt * 2.2)
      st.cooldown = Math.max(0, st.cooldown - dt)
      if (dist < def.reach && st.cooldown === 0 && Math.abs(wrapAngle(toPlayer - st.facing)) < 0.6) {
        st.attackT = 0
      } else if (dist > def.reach * 0.75) {
        // surge and stall with the lurch, so a group never moves in lockstep
        const surge = 0.75 + 0.35 * Math.sin(gameLoop.simTime * 2.4 + counterPhase(st.id))
        vx = Math.sin(st.facing) * def.speed * surge
        vz = Math.cos(st.facing) * def.speed * surge
      }
    }

    // knockback slides off fast on the ground, carries in the air
    const kd = Math.exp(-(st.air ? 0.4 : 7) * dt)
    st.kx *= kd
    st.kz *= kd
    rb.setLinvel({ x: vx + st.kx, y: vy, z: vz + st.kz }, true)
    st.speed = Math.hypot(vx, vz)
  }, 4)

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05) * gameLoop.timeScale
    const frozen = gameLoop.isFrozen(st.id)
    anim.frozen = frozen
    anim.speed = st.speed
    anim.attack = st.attackT
    anim.hit = st.hitT
    anim.dead = st.deadT
    anim.down = st.air ? 0.2 + Math.min(0.5, st.airT) : st.downT < 0 ? -1 : st.downT < 1.2 ? Math.min(1, 0.7 + st.downT) : 1 + (st.downT - 1.2)
    if (!ZOMBIE_REST) built.animator.update(dt, anim)
    if (built.swordHolder) {
      // follow the clip's weapon socket, as the player's katana does
      const rt = built.animator.rt
      built.swordHolder.quaternion.copy(tmp.q.copy(rt.model['hand.R']).invert()).multiply(rt.handSlotR).multiply(SOCKET_FIX)
    }
    if (!frozen) {
      st.flash = Math.max(0, st.flash - dt * 9)
      st.squash = Math.max(0, st.squash - dt * 8)
    }
    built.mat.emissiveIntensity = st.flash * 0.7
    const g = visual.current
    if (g) {
      g.rotation.y = st.facing
      const sinkY = st.deadT > 4 ? -Math.min(1, (st.deadT - 4) / 2) * def.height * 0.6 : 0
      g.position.y = -def.height * 0.5 + built.animator.root.bob + sinkY
      const sq = Math.sin(st.squash * Math.PI) * 0.1
      g.scale.set(def.height * (1 + sq * 0.5), def.height * (1 - sq), def.height * (1 + sq * 0.5))
    }
    const tg = tilt.current
    if (tg) {
      // the lurch, and a backward tumble while thrown
      const tumble = st.air ? -Math.min(1.3, st.airT * 5) : 0
      tg.rotation.set(tumble, 0, built.animator.root.lean, 'YXZ')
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
    </>
  )
}

/** A stable per-zombie phase from its id. */
function counterPhase(id: string) {
  let h = 0
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) | 0
  return (h % 628) / 100
}
