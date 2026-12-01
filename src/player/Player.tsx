/**
 * The player: Rapier kinematic character controller driven by the fixed-step loop,
 * rendered with interpolation. See docs/04-implementationsspecar.md M1.
 */
import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import {
  CapsuleCollider,
  RigidBody,
  useRapier,
  type RapierCollider,
  type RapierRigidBody,
} from '@react-three/rapier'
import { QueryFilterFlags, type KinematicCharacterController } from '@dimforge/rapier3d-compat'
import { useControls, folder } from 'leva'
import { Group, MathUtils, Vector3 } from 'three'
import { gameLoop } from '../core/loop'
import { input } from '../core/input'
import { useFixedStep } from '../core/useFixedStep'
import { cameraState, addTrauma } from '../camera/cameraState'
import { WANDERER, type CharacterDef } from './characterDef'
import { ATTACKS, type AttackClip, type AttackId } from './attacks'
import type { AnimInput } from './procAnim'
import { CharacterModel } from './CharacterModel'
import { combatState } from './combatState'
import { assistFacing, findTargetsInArc } from '../combat/combat'
import type { Hittable } from '../combat/hittables'
import { events } from '../core/events'
import { addUlt, blinkChain, segmentTargets, SKILLS, skillCooldown, tickCooldowns, ult } from '../combat/skills'
import { darken, flash, impactFrame, lightning, slowMo } from '../vfx/screenFx'
import { weaponTips } from './weaponState'
import { sfx } from '../audio/sfx'
import {
  approachFactor,
  cameraRelative,
  dodgeSpeed,
  facingFromDir,
  rotateToward,
  spendStamina,
  updateStamina,
  wrapAngle,
} from './controller'
import { playerState } from './playerState'
import { PlaceholderBody, type BodyAnim } from './PlaceholderBody'
import { StaminaRing } from './StaminaRing'
import { UltAura } from './UltAura'
import { mission, tickMission } from '../game/mission'
import { terrainHeight } from '../world/level'

const PLAYER_ID = 'player'
const DEG = Math.PI / 180

interface Props {
  def?: CharacterDef
  spawn?: [number, number, number]
  spawnFacing?: number
}

export function Player({ def = WANDERER, spawn = [0, 0, 0], spawnFacing = Math.PI }: Props) {
  const { world, rapier } = useRapier()
  const body = useRef<RapierRigidBody>(null)
  const collider = useRef<RapierCollider>(null)
  const visual = useRef<Group>(null)
  const controller = useRef<KinematicCharacterController | null>(null)
  const lastFacing = useRef(0)

  const halfHeight = def.height / 2 - def.radius
  const centerY = def.height / 2

  // Live tuning (debug panel). Defaults come from the character definition.
  const t = useControls('Player', {
    movement: folder(
      {
        runSpeed: { value: def.movement.runSpeed, min: 1, max: 10, step: 0.1 },
        sprintSpeed: { value: def.movement.sprintSpeed, min: 1, max: 12, step: 0.1 },
        accelTime: { value: def.movement.accelTime, min: 0.02, max: 0.6, step: 0.01 },
        decelTime: { value: def.movement.decelTime, min: 0.02, max: 0.6, step: 0.01 },
        turnRate: { value: def.movement.turnRate, min: 180, max: 1440, step: 10 },
        gravity: { value: def.movement.gravity, min: 5, max: 60, step: 1 },
      },
      { collapsed: true },
    ),
    roll: folder(
      {
        rollTime: { value: def.movement.dodge.duration, min: 0.2, max: 1, step: 0.01 },
        rollDistance: { value: def.movement.dodge.distance, min: 1, max: 8, step: 0.1 },
      },
      { collapsed: true },
    ),
  })

  const sim = useMemo(
    () => ({
      pos: new Vector3(spawn[0], spawn[1] + centerY + 0.05, spawn[2]),
      prev: new Vector3(spawn[0], spawn[1] + centerY + 0.05, spawn[2]),
      spawn: new Vector3(spawn[0], spawn[1] + centerY + 0.05, spawn[2]),
      vel: new Vector3(),
      vy: 0,
      facing: spawnFacing,
      prevFacing: spawnFacing,
      grounded: true,
      floorSeen: false,
      airTime: 0,
      mode: 'move' as 'move' | 'dodge' | 'attack' | 'charge' | 'blink' | 'stunned' | 'dead',
      attack: null as AttackClip | null,
      attackT: 0,
      attackPower: 1,
      comboQueued: false,
      swung: false,
      blasted: false,
      impacted: false,
      arced: false,
      dashed: false,
      blinkBoom: false,
      regen: 0,
      hitIds: new Set<string>(),
      charge: 0,
      chargeT: 0,
      chargedCue: false,
      dodgeT: 0,
      dodgeDir: { x: 0, y: 0 },
      stamina: { value: def.movement.stamina.max, sinceUse: 10 },
      sprinting: false,
      landed: 0,
      skid: 0,
      accel: 0,
      // skills
      ghost: false,
      skillStep: 0,
      dashFrom: new Vector3(),
      pending: [] as Hittable[],
      chain: [] as Hittable[],
      blinkI: 0,
      blinkT: 0,
      blinkAnim: 0,
      ringT: 0,
    }),
    // spawn is a tuple literal; only the definition matters for identity
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [def],
  )

  const anim = useRef<BodyAnim & AnimInput>({
    attack: null,
    attackT: 0,
    charge: 0,
    frozen: false,
    speed: 0,
    speed01: 0,
    grounded: true,
    dodge: -1,
    landed: 0,
    lean: 0,
    turn: 0,
    skid: 0,
    sprint: false,
  })

  // Character controller lifetime
  useEffect(() => {
    const c = world.createCharacterController(0.02)
    c.setUp({ x: 0, y: 1, z: 0 })
    c.enableAutostep(def.stepHeight, 0.15, false)
    c.enableSnapToGround(0.35)
    c.setMaxSlopeClimbAngle(def.maxSlopeDeg * DEG)
    c.setMinSlopeSlideAngle((def.maxSlopeDeg + 5) * DEG)
    c.setSlideEnabled(true)
    c.setApplyImpulsesToDynamicBodies(true)
    c.setCharacterMass(40)
    controller.current = c
    cameraState.yaw = spawnFacing + Math.PI // camera behind the player
    return () => {
      world.removeCharacterController(c)
      controller.current = null
    }
  }, [world, def, spawnFacing])

  useEffect(() => {
    if (body.current) playerState.bodyHandle = body.current.handle
  })

  const tmp = useMemo(
    () => ({ move: { x: 0, y: 0 }, wish: { x: 0, y: 0 }, targets: [] as Hittable[], tp: new Vector3(), tp2: new Vector3() }),
    [],
  )

  /** Start an attack clip: face the wished direction (or a nearby enemy) and commit. */
  const startAttack = (id: AttackId, wishX: number, wishZ: number, moving: boolean, power = 1) => {
    const s = sim
    const clip = ATTACKS[id]
    s.mode = 'attack'
    s.attack = clip
    s.attackT = 0
    s.attackPower = power
    s.comboQueued = false
    s.swung = false
    s.blasted = false
    s.impacted = false
    s.arced = false
    s.dashed = false
    s.hitIds.clear()
    let f = moving ? facingFromDir(wishX, wishZ) : s.facing
    const assist = assistFacing(s.pos, f, 60, clip.range + 1)
    if (assist !== null) f = assist
    s.facing = f
    if (id !== 'runSlash' && id !== 'flyKick') s.vel.multiplyScalar(0.2)
    if (clip.dash) {
      // the heavy's dash: a snap of light and a push-in as it launches
      s.dashFrom.copy(s.pos)
      flash(0.18, 0.08)
      cameraState.zoom = -7
    }
  }

  const startDodge = (wishX: number, wishZ: number, moving: boolean) => {
    const s = sim
    spendStamina(s.stamina, def.movement.dodge.cost)
    s.mode = 'dodge'
    s.attack = null
    s.charge = 0
    s.dodgeT = 0
    if (moving) {
      s.dodgeDir.x = wishX
      s.dodgeDir.y = wishZ
    } else {
      s.dodgeDir.x = Math.sin(s.facing)
      s.dodgeDir.y = Math.cos(s.facing)
    }
    sfx.roll()
  }

  /** Land one hit on a target: damage, knockback, hit-stop, particles, sound. */
  const hitTarget = (
    h: Hittable,
    o: { damage: number; knockback: number; lift: number; heavy: boolean; hitStopMs: number; cut?: boolean; blunt?: boolean },
    fromX: number,
    fromZ: number,
  ) => {
    h.position(tmp.tp)
    let dx = tmp.tp.x - fromX
    let dz = tmp.tp.z - fromZ
    const l = Math.hypot(dx, dz) || 1
    dx /= l
    dz /= l
    h.onHit({ attacker: PLAYER_ID, dirX: dx, dirZ: dz, ...o })
    if (h.id.startsWith('enemy')) addUlt(o.damage)
    gameLoop.localFreeze(h.id, o.hitStopMs)
    events.emit('hit', {
      attacker: PLAYER_ID,
      target: h.id,
      damage: o.damage,
      knockback: o.knockback,
      heavy: o.heavy,
      material: h.material,
      point: { x: tmp.tp.x - dx * h.radius * 0.6, y: tmp.tp.y, z: tmp.tp.z - dz * h.radius * 0.6 },
      normal: { x: -dx, y: 0, z: -dz },
    })
    if (o.blunt) sfx.thud(o.heavy)
    else sfx.hit(h.material, o.heavy)
  }

  /** Q: pick a chain of targets and start blinking between them. */
  const startBlink = () => {
    const s = sim
    const B = SKILLS.blink
    blinkChain(s.pos, s.facing, B.maxTargets, B.range, B.hop, tmp.targets)
    // few enemies: keep cutting through them from new angles until the flurry is complete
    s.chain.length = 0
    const n = tmp.targets.length ? Math.max(tmp.targets.length, B.minStrikes) : 0
    for (let i = 0; i < n; i++) s.chain.push(tmp.targets[i % tmp.targets.length]!)
    s.mode = 'blink'
    s.attack = null
    s.blinkI = 0
    s.blinkT = SKILLS.blink.step // first hop on this step
    s.blinkBoom = false
    // the world holds its breath: a snap, the screen dims, the camera pulls in
    impactFrame(0.05)
    flash(0.25, 0.1)
    if (s.chain.length) darken(0.6, 1.4)
    s.vel.set(0, 0, 0)
    s.vy = 0
    skillCooldown.blink = SKILLS.blink.cooldown
  }

  /** Move the body through enemies (they are dynamic bodies; walls still stop us). */
  const ghostMove = (dx: number, dz: number) => {
    const c = controller.current
    const col = collider.current
    if (!c || !col) return
    c.computeColliderMovement(col, { x: dx, y: 0, z: dz }, QueryFilterFlags.EXCLUDE_DYNAMIC)
    const mv = c.computedMovement()
    sim.pos.x += mv.x
    sim.pos.z += mv.z
  }

  useFixedStep(() => {
    const s = sim
    s.prev.copy(s.pos)
    s.prevFacing = s.facing
    const dt = gameLoop.entityDelta(PLAYER_ID)
    const c = controller.current
    const col = collider.current
    const rb = body.current
    if (dt === 0 || !c || !col || !rb) return
    // Hold still until the physics world can see the floor: a freshly built world answers
    // queries only after its first step, and the player would drop through the decks.
    if (!s.floorSeen) {
      const hit = world.castRay(new rapier.Ray(s.pos, { x: 0, y: -1, z: 0 }), 50, true, undefined, undefined, col)
      if (!hit) return
      s.floorSeen = true
    }
    const m = def.movement
    tickCooldowns(dt)
    if (s.mode !== 'dead') tickMission(dt, s.pos.x, s.pos.z)
    s.ghost = false

    // ---- intent ----
    input.move(tmp.move)
    const mag = Math.min(1, Math.hypot(tmp.move.x, tmp.move.y))
    cameraRelative(tmp.move, cameraState.yaw, tmp.wish)
    const moving = mag > 0.01
    let wishX = 0
    let wishZ = 0
    if (moving) {
      const l = Math.hypot(tmp.wish.x, tmp.wish.y)
      wishX = tmp.wish.x / l
      wishZ = tmp.wish.y / l
    }

    const prevVx = s.vel.x
    const prevVz = s.vel.z
    playerState.hurtT += dt
    // slow mend when left alone for a while
    if (playerState.hurtT > 5 && playerState.health < playerState.healthMax && playerState.health > 0) {
      s.regen += dt
      if (s.regen >= 4) {
        s.regen = 0
        playerState.health++
      }
    } else s.regen = 0

    // ---- dead: lying there until Play again ----
    if (s.mode === 'dead') {
      playerState.dead += dt
      const k = approachFactor(dt, 0.2)
      s.vel.x -= s.vel.x * k
      s.vel.z -= s.vel.z * k
      if (playerState.revive) {
        // back at the last checkpoint (or the jetty), whole again
        playerState.revive = false
        playerState.dead = -1
        playerState.health = playerState.healthMax
        playerState.hurtT = 99
        s.mode = 'move'
        const cp = mission.checkpoint
        if (cp) s.pos.set(cp[0], terrainHeight(cp[0], cp[1]) + centerY + 0.3, cp[1])
        else s.pos.copy(s.spawn)
        s.prev.copy(s.pos)
        s.vel.set(0, 0, 0)
        s.vy = 0
      }
    }

    // ---- stunned: reeling, can't act; the horde closes in ----
    if (s.mode === 'stunned') {
      playerState.stun = Math.max(0, playerState.stun - dt)
      const k = approachFactor(dt, 0.25)
      s.vel.x -= s.vel.x * k
      s.vel.z -= s.vel.z * k
      if (playerState.stun === 0) s.mode = 'move'
    }

    // ---- roll ----
    if (s.mode === 'dodge') {
      s.dodgeT += dt
      const sp = dodgeSpeed(s.dodgeT, t.rollTime, t.rollDistance)
      s.vel.x = s.dodgeDir.x * sp
      s.vel.z = s.dodgeDir.y * sp
      // Allow slight steering during the roll so it never feels on rails.
      if (moving) {
        const target = facingFromDir(wishX, wishZ)
        const cur = facingFromDir(s.dodgeDir.x, s.dodgeDir.y)
        const a = rotateToward(cur, target, 90 * DEG * dt)
        s.dodgeDir.x = Math.sin(a)
        s.dodgeDir.y = Math.cos(a)
      }
      s.facing = rotateToward(s.facing, facingFromDir(s.dodgeDir.x, s.dodgeDir.y), 1440 * DEG * dt)
      if (s.dodgeT >= t.rollTime) {
        s.mode = 'move'
        // Come out of the roll already running if the player holds a direction.
        const exit = moving ? t.runSpeed * mag * 0.85 : 0
        s.vel.x = s.dodgeDir.x * exit
        s.vel.z = s.dodgeDir.y * exit
      }
    } else if (
      s.grounded &&
      (s.mode === 'move' || s.mode === 'charge' || (s.mode === 'attack' && s.attack && s.attackT / s.attack.duration >= s.attack.canCancel)) &&
      input.peek('dodge') &&
      s.stamina.value >= m.dodge.cost
    ) {
      input.consume('dodge')
      startDodge(wishX, wishZ, moving)
    }

    // ---- start attacks (from free movement) ----
    if (s.mode === 'move' && s.grounded) {
      if (input.consume('attackLight')) {
        const fast = s.sprinting && Math.hypot(s.vel.x, s.vel.z) > t.runSpeed * 1.05
        startAttack(fast ? 'runSlash' : 'light1', wishX, wishZ, moving)
      } else if (input.consume('kick')) {
        // standing: a launching push kick; on the run: a leaping side kick
        const running = moving && Math.hypot(s.vel.x, s.vel.z) > t.runSpeed * 0.6
        startAttack(running ? 'flyKick' : 'kick', wishX, wishZ, moving)
        if (running) sfx.air(true)
      } else if (input.peek('skillE') && skillCooldown.iaido === 0) {
        input.consume('skillE')
        startAttack('iaido', wishX, wishZ, moving)
        s.skillStep = 0
        skillCooldown.iaido = SKILLS.iaido.cooldown
        // the world holds its breath: dark edges, time crawls through the stance
        darken(0.75, 1.6)
        slowMo(0.4, 0.45)
        sfx.charged()
      } else if (input.peek('skillQ') && skillCooldown.blink === 0) {
        input.consume('skillQ')
        if (moving) s.facing = facingFromDir(wishX, wishZ)
        startBlink()
      } else if (input.peek('skillR') && ult.meter >= 1) {
        input.consume('skillR')
        startAttack('sunder', wishX, wishZ, moving)
        s.skillStep = 0
        ult.meter = 0
        // the ultimate wakes: a snap frame, the world goes dark and slow, light gathers
        impactFrame(0.06)
        darken(0.85, 1.5)
        slowMo(0.3, 0.6)
        lightning(s.pos.x, s.pos.y + 3, s.pos.z, 0.06, 0.35)
        addTrauma(0.25)
        s.ringT = 0
      } else if (input.consume('attackHeavy') || input.isDown('attackHeavy')) {
        s.mode = 'charge'
        s.chargeT = 0
        s.charge = 0
        s.chargedCue = false
      }
    }

    // ---- heavy charge: hold to power up, release to spin ----
    if (s.mode === 'charge') {
      s.chargeT += dt
      s.charge = Math.min(1, s.chargeT / 0.7)
      if (s.charge >= 1 && !s.chargedCue) {
        s.chargedCue = true
        sfx.charged()
      }
      // creep slowly while charging, facing the stick
      if (moving) s.facing = rotateToward(s.facing, facingFromDir(wishX, wishZ), 360 * DEG * dt)
      const k = approachFactor(dt, 0.12)
      s.vel.x += (wishX * 1.1 * mag - s.vel.x) * k
      s.vel.z += (wishZ * 1.1 * mag - s.vel.z) * k
      if (!input.isDown('attackHeavy') && s.chargeT > 0.08) {
        const power = 0.55 + 0.45 * s.charge + (s.charge >= 1 ? 0.25 : 0)
        s.charge = 0
        startAttack('heavy', wishX, wishZ, false, power)
      }
    }

    // ---- Q: blink chain ----
    if (s.mode === 'blink') {
      const B = SKILLS.blink
      s.vel.set(0, 0, 0)
      s.vy = 0
      s.ghost = true
      s.blinkT += dt
      if (s.blinkI < Math.max(1, s.chain.length) && s.blinkT >= B.step) {
        s.blinkT = 0
        const from = tmp.tp2.copy(s.pos)
        const h = s.chain[s.blinkI]
        let dx: number
        let dz: number
        if (h && h.alive()) {
          h.position(tmp.tp)
          dx = tmp.tp.x - s.pos.x
          dz = tmp.tp.z - s.pos.z
          const l = Math.hypot(dx, dz) || 1
          // land just past the target: the cut goes through it. Repeat visits come in at an
          // angle (alternating), so one enemy gets a star of cuts from all around.
          const ang = s.blinkI > 0 && s.chain[s.blinkI - 1] === h ? (s.blinkI % 2 ? 0.75 : -0.75) : 0
          const ux = dx / l
          const uz = dz / l
          const rx = ux * Math.cos(ang) - uz * Math.sin(ang)
          const rz = ux * Math.sin(ang) + uz * Math.cos(ang)
          dx = tmp.tp.x + rx * (h.radius + 0.8) - s.pos.x
          dz = tmp.tp.z + rz * (h.radius + 0.8) - s.pos.z
        } else {
          // nothing to chain to: a straight blink forward
          dx = Math.sin(s.facing) * 5
          dz = Math.cos(s.facing) * 5
        }
        s.facing = Math.atan2(dx, dz)
        s.prev.copy(s.pos)
        ghostMove(dx, dz)
        s.prev.copy(s.pos) // teleport: no interpolation smear
        events.emit('slashLine', {
          from: { x: from.x, y: from.y + 0.05, z: from.z },
          to: { x: s.pos.x, y: s.pos.y + 0.05, z: s.pos.z },
          width: 0.9,
          life: 0.45,
        })
        sfx.swing(true)
        if (h && h.alive()) {
          // a clear diagonal cut across the target, alternating direction each strike
          h.position(tmp.tp)
          const px = -Math.cos(s.facing) * 0.75
          const pz = Math.sin(s.facing) * 0.75
          const sd = s.blinkI % 2 ? 1 : -1
          events.emit('slashLine', {
            from: { x: tmp.tp.x + px * sd, y: tmp.tp.y + 0.55, z: tmp.tp.z + pz * sd },
            to: { x: tmp.tp.x - px * sd, y: tmp.tp.y - 0.35, z: tmp.tp.z - pz * sd },
            width: 0.45,
            life: 0.4,
          })
          hitTarget(h, { damage: B.damage, knockback: 4, lift: 0.3, heavy: true, hitStopMs: 60 }, from.x, from.z)
          addTrauma(0.15)
          cameraState.zoom = -5
          flash(0.12, 0.05)
          // the blade's crescent where we come out of the blink, alternating sides
          events.emit('slashArc', {
            position: { x: s.pos.x, y: s.pos.y + 0.1, z: s.pos.z },
            facing: s.facing + Math.PI,
            tilt: sd * 0.5,
            dir: sd > 0 ? 1 : -1,
            sweep: 170,
            radius: 1.5,
            life: 0.28,
            sweepTime: 0.05,
          })
        }
        s.blinkAnim = s.blinkI
        s.blinkI++
      } else if (s.blinkI >= Math.max(1, s.chain.length) && s.chain.length && !s.blinkBoom && s.blinkT >= B.boomAt) {
        // the pause, then every cut lands at once: each enemy bursts along its cuts
        s.blinkBoom = true
        darken(0, 0.01)
        impactFrame(0.08)
        flash(0.55, 0.22)
        addTrauma(0.45)
        cameraState.zoom = 8
        const seen = new Set<string>()
        for (const h of s.chain) {
          if (seen.has(h.id) || !h.alive()) continue
          seen.add(h.id)
          h.position(tmp.tp)
          for (const k of [1, -1]) {
            events.emit('slashLine', {
              from: { x: tmp.tp.x - 0.9 * k, y: tmp.tp.y + 0.75, z: tmp.tp.z - 0.4 },
              to: { x: tmp.tp.x + 0.9 * k, y: tmp.tp.y - 0.45, z: tmp.tp.z + 0.4 },
              width: 0.8,
              life: 0.55,
            })
          }
          events.emit('shockRing', { position: { x: tmp.tp.x, y: tmp.tp.y - 0.4, z: tmp.tp.z }, radius: 1.6, life: 0.3 })
          hitTarget(h, { damage: B.damage, knockback: 7, lift: 0.45, heavy: true, hitStopMs: 90, cut: true }, s.pos.x, s.pos.z)
        }
      } else if (s.blinkI >= Math.max(1, s.chain.length) && (s.blinkBoom || !s.chain.length) && (s.blinkT >= (s.chain.length ? B.finish : 0.18) || moving)) {
        // straight back to running: carry some speed out of the last blink
        s.mode = 'move'
        s.vel.set(Math.sin(s.facing) * t.runSpeed * 0.6, 0, Math.cos(s.facing) * t.runSpeed * 0.6)
      }
    }

    // ---- attack in progress ----
    if (s.mode === 'attack' && s.attack) {
      const clip = s.attack
      s.attackT += dt
      const u = s.attackT / clip.duration
      if (clip.id === 'iaido') {
        const I = SKILLS.iaido
        s.vel.set(0, 0, 0)
        const fx = Math.sin(s.facing)
        const fz = Math.cos(s.facing)
        if (s.skillStep === 0) {
          // stance: aim at the first thing in a line ahead
          if (moving) s.facing = rotateToward(s.facing, facingFromDir(wishX, wishZ), 720 * DEG * dt)
          if (u >= I.dashStart - 0.05 && !s.swung) {
            // the glint: a star of light on the blade just before the draw
            s.swung = true
            const gx = s.pos.x + fx * 0.25
            const gz = s.pos.z + fz * 0.25
            for (const [ax, ay] of [[0.35, 0], [0, 0.35], [0.22, 0.22], [0.22, -0.22]] as const) {
              events.emit('slashLine', {
                from: { x: gx - fz * ax, y: s.pos.y - 0.1 - ay, z: gz + fx * ax },
                to: { x: gx + fz * ax, y: s.pos.y - 0.1 + ay, z: gz - fx * ax },
                width: 0.35,
                life: 0.22,
              })
            }
          }
          if (u >= I.dashStart) {
            s.skillStep = 1
            s.dashFrom.copy(s.pos)
            sfx.swing(true)
            impactFrame(0.05)
            flash(0.35, 0.15)
          }
        }
        if (s.skillStep === 1) {
          s.ghost = true
          const win = (I.dashEnd - I.dashStart) * clip.duration
          ghostMove(fx * (I.distance / win) * dt, fz * (I.distance / win) * dt)
          if (u >= I.dashEnd) {
            s.skillStep = 2
            segmentTargets(s.dashFrom, s.pos, I.width, s.pending)
            events.emit('slashLine', {
              from: { x: s.dashFrom.x, y: s.dashFrom.y, z: s.dashFrom.z },
              to: { x: s.pos.x, y: s.pos.y, z: s.pos.z },
              width: 1.2,
              life: 0.9,
            })
            addTrauma(0.2)
            slowMo(0.55, 0.5) // hang in the follow-through
          }
        }
        if (s.skillStep === 2 && u >= I.cutAt) {
          // the sheath clicks: everything that was passed falls apart at once
          s.skillStep = 3
          for (const h of s.pending) {
            if (!h.alive()) continue
            h.position(tmp.tp)
            events.emit('slashLine', {
              from: { x: tmp.tp.x - fz * 0.8, y: tmp.tp.y + 0.5, z: tmp.tp.z + fx * 0.8 },
              to: { x: tmp.tp.x + fz * 0.8, y: tmp.tp.y - 0.4, z: tmp.tp.z - fx * 0.8 },
              width: 0.5,
              life: 0.4,
            })
            hitTarget(h, { damage: clip.damage, knockback: clip.knockback, lift: clip.lift, heavy: true, hitStopMs: clip.hitStopMs, cut: true }, s.dashFrom.x, s.dashFrom.z)
          }
          sfx.ring()
          impactFrame(0.09)
          flash(0.7, 0.35)
          darken(0, 0.01)
          addTrauma(s.pending.length ? clip.trauma : 0.15)
          if (s.pending.length) gameLoop.localFreeze(PLAYER_ID, clip.hitStopMs)
        }
        if (u >= 1 || (u >= clip.canCancel && moving)) {
          s.mode = 'move'
          s.attack = null
        }
      } else if (clip.id === 'sunder') {
        const R = SKILLS.sunder
        const fx = Math.sin(s.facing)
        const fz = Math.cos(s.facing)
        const lw = (clip.lungeEnd - clip.lungeStart) * clip.duration
        if (u >= clip.lungeStart && u < clip.lungeEnd) {
          s.vel.x = (fx * clip.lunge) / lw
          s.vel.z = (fz * clip.lunge) / lw
        } else {
          s.vel.multiplyScalar(1 - approachFactor(dt, 0.06))
        }
        if (s.skillStep === 0 && u >= 0.2) {
          s.skillStep = 2
          slowMo(0.3, 0.5) // the coil: time crawls while the blade drops back
          sfx.ultCharge()
        }
        if (s.skillStep < 3) {
          // charging: energy rings rush in, the blade burns, the camera pushes in, the ground shakes
          const k = Math.min(1, u / R.slamAt)
          cameraState.zoom = -14 * k
          addTrauma(0.012 + 0.02 * k)
          s.ringT -= dt
          if (s.ringT <= 0) {
            s.ringT = 0.05
            events.emit('shockRing', { position: { x: s.pos.x, y: s.pos.y - 0.45, z: s.pos.z }, radius: 3.2 - 1.6 * k, life: 0.22, inward: true })
          }
          if (weaponTips.valid) {
            events.emit('slashLine', {
              from: { x: weaponTips.base.x, y: weaponTips.base.y, z: weaponTips.base.z },
              to: { x: weaponTips.tip.x, y: weaponTips.tip.y, z: weaponTips.tip.z },
              width: 0.12 + 0.2 * k,
              life: 0.1,
            })
          }
        }
        if (s.skillStep === 2 && u >= R.slamAt) {
          s.skillStep = 3
          impactFrame(0.1)
          flash(0.8, 0.3)
          lightning(s.pos.x + fx * 3, s.pos.y + 3.5, s.pos.z + fz * 3, 0.14, 0.5)
          cameraState.zoom = 10 // punch out with the release
          darken(0, 0.01)
          events.emit('sunderWave', { origin: { x: s.pos.x + fx * 0.8, y: s.pos.y, z: s.pos.z + fz * 0.8 }, dirX: fx, dirZ: fz })
          findTargetsInArc(s.pos, s.facing, clip.range, clip.arc, tmp.targets)
          for (const h of tmp.targets) hitTarget(h, { ...clip, cut: true }, s.pos.x, s.pos.z)
          gameLoop.localFreeze(PLAYER_ID, clip.hitStopMs)
          addTrauma(clip.trauma)
          sfx.ultRelease()
        }
        if (u >= 1 || (u >= clip.canCancel && moving)) {
          s.mode = 'move'
          s.attack = null
        }
      }
    }
    if (s.mode === 'attack' && s.attack && !s.attack.skill) {
      const clip = s.attack
      const u = s.attackT / clip.duration
      // buffer the next light press for the combo
      if (clip.next && u > 0.12 && input.consume('attackLight')) s.comboQueued = true
      if (clip.next && s.comboQueued && u >= (clip.canCombo ?? 1)) {
        startAttack(clip.next, wishX, wishZ, moving)
      } else {
        // lunge: constant speed across the lunge window, otherwise brake hard
        const win = (clip.lungeEnd - clip.lungeStart) * clip.duration
        const fx = Math.sin(s.facing)
        const fz = Math.cos(s.facing)
        if (u >= clip.lungeStart && u < clip.lungeEnd && win > 0) {
          const sp = clip.lunge / win
          if (clip.dash) {
            // dash straight through the crowd (walls still stop it)
            s.vel.set(0, 0, 0)
            ghostMove(fx * sp * dt, fz * sp * dt)
            s.ghost = true
          } else {
            s.vel.x = fx * sp
            s.vel.z = fz * sp
          }
        } else {
          const k = approachFactor(dt, 0.08)
          s.vel.x -= s.vel.x * k
          s.vel.z -= s.vel.z * k
        }
        if (clip.dash && !s.dashed && u >= clip.lungeEnd) {
          s.dashed = true
          s.ghost = false
          events.emit('slashLine', {
            from: { x: s.dashFrom.x, y: s.dashFrom.y - 0.15, z: s.dashFrom.z },
            to: { x: s.pos.x, y: s.pos.y - 0.15, z: s.pos.z },
            width: 0.8,
            life: 0.4,
          })
        }
        const ca = clip.cutArc
        if (ca && !s.arced && u >= ca.at) {
          s.arced = true
          const pw = clip.id === 'heavy' ? Math.min(1.2, 0.85 + s.attackPower * 0.25) : 1
          events.emit('slashArc', {
            position: { x: s.pos.x, y: s.pos.y + (ca.y ?? 0), z: s.pos.z },
            facing: s.facing,
            tilt: ca.tilt,
            dir: ca.dir,
            sweep: ca.sweep,
            radius: ca.radius * pw,
            life: ca.life,
            sweepTime: ca.sweepTime,
          })
        }
        if (!s.swung && u >= clip.hitStart - 0.08) {
          s.swung = true
          if (clip.id === 'kick' || clip.id === 'flyKick') sfx.air(clip.id === 'flyKick')
          else sfx.swing(clip.heavy)
        }
        // active window: test the arc, each target once per swing
        if (u >= clip.hitStart && u <= clip.hitEnd) {
          const power = clip.id === 'heavy' ? Math.min(1.2, 0.85 + s.attackPower * 0.25) : 1
          let reach = clip.range * power
          let arc = clip.arc
          if (clip.blast) {
            // all-round blast: one ring out along the street, everything inside is thrown out
            const r = clip.blast * power
            if (!s.blasted) {
              s.blasted = true
              events.emit('shockRing', { position: { x: s.pos.x, y: s.pos.y - 0.45, z: s.pos.z }, radius: r * 1.15, life: 0.32 })
              if (clip.id === 'heavy') {
                flash(0.35 * power, 0.18)
                impactFrame(0.05)
                addTrauma(0.2)
              }
            }
            reach = Math.max(reach, r)
            arc = 360
          }
          findTargetsInArc(s.pos, s.facing, reach, arc, tmp.targets)
          let landed = false
          for (const h of tmp.targets) {
            if (s.hitIds.has(h.id)) continue
            s.hitIds.add(h.id)
            const p = s.attackPower
            hitTarget(
              h,
              {
                damage: clip.damage * p,
                knockback: clip.knockback * p,
                lift: clip.lift,
                heavy: clip.heavy,
                hitStopMs: clip.hitStopMs * (clip.heavy ? p : 1),
                blunt: clip.id === 'kick' || clip.id === 'flyKick',
              },
              s.pos.x,
              s.pos.z,
            )
            landed = true
          }
          if (landed) {
            gameLoop.localFreeze(PLAYER_ID, clip.hitStopMs * (clip.heavy ? s.attackPower : 1))
            addTrauma(clip.trauma * (clip.heavy ? s.attackPower : 1))
            if (clip.impact && !s.impacted) {
              s.impacted = true
              impactFrame(0.04 + 0.04 * clip.impact)
              flash(0.45 * clip.impact, 0.15)
              if (clip.id === 'kick' || clip.id === 'flyKick') {
                events.emit('shockRing', { position: { x: tmp.tp.x, y: s.pos.y - 0.2, z: tmp.tp.z }, radius: 1.1, life: 0.22 })
              }
            }
          }
        }
        if (u >= 1) {
          s.mode = 'move'
          s.attack = null
        } else if (u >= clip.canCancel && moving && !s.comboQueued) {
          // walking out of the recovery feels responsive
          s.mode = 'move'
          s.attack = null
        }
      }
    }

    // ---- locomotion ----
    if (s.mode === 'move') {
      s.sprinting = updateStamina(s.stamina, m.stamina, input.isDown('sprint'), moving, dt)
      const targetSpeed = (s.sprinting ? t.sprintSpeed : t.runSpeed) * mag
      const speed = Math.hypot(s.vel.x, s.vel.z)

      if (moving) {
        const targetFacing = facingFromDir(wishX, wishZ)
        const turn = Math.abs(wrapAngle(targetFacing - s.facing))
        // Sharp reversal at speed: quick skid-pivot instead of a wide, floaty arc.
        if (turn > m.pivotAngle * DEG && speed > t.runSpeed * 0.6 && s.grounded) {
          // a full reversal: a quick, light skid (no dead stop, it should feel smooth)
          s.vel.multiplyScalar(0.6)
          s.skid = 0.5
          s.facing = rotateToward(s.facing, targetFacing, t.turnRate * 2 * DEG * dt)
        } else {
          s.facing = rotateToward(s.facing, targetFacing, t.turnRate * DEG * dt)
        }
        const k = approachFactor(dt, s.grounded ? t.accelTime : t.accelTime * 3)
        s.vel.x += (wishX * targetSpeed - s.vel.x) * k
        s.vel.z += (wishZ * targetSpeed - s.vel.z) * k
      } else {
        const k = approachFactor(dt, s.grounded ? t.decelTime : t.decelTime * 4)
        if (speed > t.runSpeed * 0.7 && s.grounded) s.skid = Math.max(s.skid, 0.6)
        s.vel.x -= s.vel.x * k
        s.vel.z -= s.vel.z * k
        if (Math.hypot(s.vel.x, s.vel.z) < 0.02) s.vel.set(0, 0, 0)
      }
    } else {
      s.sprinting = false
      if (s.mode === 'dodge') s.stamina.sinceUse = 0
      else updateStamina(s.stamina, m.stamina, false, false, dt)
    }
    s.skid = Math.max(0, s.skid - dt * 4)

    // ---- enemy blows: shove, jolt, damage, maybe a stun ----
    const hb = playerState.hitBy
    if (hb) {
      playerState.hitBy = null
      if (s.mode !== 'dodge' && s.mode !== 'blink' && !s.ghost) {
        s.vel.x += hb.dirX * hb.force
        s.vel.z += hb.dirZ * hb.force
        addTrauma(0.3)
        playerState.health = Math.max(0, playerState.health - (hb.damage ?? 1))
        addUlt((hb.damage ?? 1) * 0.3)
        playerState.hurtT = 0
        if (hb.stun && hb.stun > 0) {
          // knocked senseless: drop whatever we were doing
          s.mode = 'stunned'
          s.attack = null
          s.charge = 0
          playerState.stun = Math.max(playerState.stun, hb.stun)
          playerState.stunMax = playerState.stun
        }
        if (playerState.health === 0) {
          // down: the hero falls, time slows, then the game-over screen offers another go
          playerState.deaths++
          playerState.dead = 0
          playerState.stun = 0
          playerState.held = null
          s.mode = 'dead'
          s.attack = null
          s.charge = 0
          slowMo(0.3, 1.4)
          darken(0.7, 2.5)
          flash(0.35, 0.3)
          addTrauma(0.6)
          sfx.death()
        }
      }
    }

    // ---- gravity ----
    if (s.mode === 'blink') s.vy = 0
    else if (s.grounded && s.vy <= 0) s.vy = -2
    else s.vy = Math.max(-m.maxFallSpeed, s.vy - t.gravity * dt)

    // ---- collide & slide ----
    const fallSpeed = -s.vy
    c.computeColliderMovement(
      col,
      { x: s.vel.x * dt, y: s.vy * dt, z: s.vel.z * dt },
      s.ghost ? QueryFilterFlags.EXCLUDE_DYNAMIC : undefined,
    )
    const mv = c.computedMovement()
    const wasGrounded = s.grounded
    s.grounded = c.computedGrounded()
    s.pos.x += mv.x
    s.pos.y += mv.y
    s.pos.z += mv.z

    // Lose speed into walls so it never builds up invisibly.
    if (s.mode === 'move') {
      const ax = mv.x / dt
      const az = mv.z / dt
      if (Math.hypot(ax, az) < Math.hypot(s.vel.x, s.vel.z) - 0.05) {
        s.vel.x = ax
        s.vel.z = az
      }
    }

    if (s.grounded) {
      if (!wasGrounded && s.airTime > 0.12) {
        s.landed = MathUtils.clamp(fallSpeed / 14, 0.15, 1)
        if (s.landed > 0.5) addTrauma(0.12 * s.landed)
      }
      s.airTime = 0
      if (s.vy < 0) s.vy = -2
    } else {
      s.airTime += dt
    }
    if (mv.y > -0.0001 && s.vy > 0) s.vy = 0

    // Fell out of the world: back to spawn.
    if (s.pos.y < -20) {
      s.pos.copy(s.spawn)
      s.prev.copy(s.spawn)
      s.vel.set(0, 0, 0)
      s.vy = 0
    }

    // in the brute's fist: pinned where it holds us, helpless
    const held = playerState.held
    if (held && s.mode !== 'dead') {
      s.pos.set(held.x, held.y, held.z)
      s.vel.set(0, 0, 0)
      s.vy = 0
      s.mode = 'stunned'
      s.attack = null
      s.charge = 0
      playerState.stun = Math.max(playerState.stun, 0.3)
      playerState.stunMax = Math.max(playerState.stunMax, playerState.stun)
    }

    rb.setTranslation(s.pos, true)
    world.propagateModifiedBodyPositionsToColliders()

    // accel signal for lean (m/s² along facing)
    const fx = Math.sin(s.facing)
    const fz = Math.cos(s.facing)
    const ax = (s.vel.x - prevVx) / dt
    const az = (s.vel.z - prevVz) / dt
    s.accel += ((ax * fx + az * fz) / 30 - s.accel) * approachFactor(dt, 0.15)
  }, 10)

  useFrame((_, delta) => {
    const s = sim
    const a = gameLoop.alpha
    const g = visual.current
    if (!g) return
    playerState.position.lerpVectors(s.prev, s.pos, a)
    playerState.feet.copy(playerState.position).setY(playerState.position.y - centerY)
    const facing = s.prevFacing + wrapAngle(s.facing - s.prevFacing) * a
    playerState.facing = facing
    playerState.velocity.set(s.vel.x, s.vy, s.vel.z)
    playerState.speed = Math.hypot(s.vel.x, s.vel.z)
    playerState.grounded = s.grounded
    playerState.sprinting = s.sprinting
    playerState.dodging = s.mode === 'dodge'
    playerState.invulnerable = (s.mode === 'dodge' && s.dodgeT < def.movement.dodge.iFrames) || s.mode === 'blink' || s.ghost || s.mode === 'dead'
    playerState.stamina = s.stamina.value
    playerState.staminaMax = def.movement.stamina.max

    g.position.copy(playerState.feet)
    g.rotation.y = facing

    const an = anim.current
    an.speed = playerState.speed
    an.speed01 = MathUtils.clamp(playerState.speed / t.sprintSpeed, 0, 1)
    an.grounded = s.grounded || s.airTime < 0.1
    an.dodge = s.mode === 'dodge' ? s.dodgeT / t.rollTime : -1
    an.sprint = s.sprinting
    an.skid = s.skid
    an.attack = s.mode === 'attack' && s.attack ? s.attack.id : null
    an.attackT = s.attack ? s.attackT : 0
    if (s.mode === 'blink') {
      // each blink shows the follow-through of a slash, alternating sides
      const clip = ATTACKS[s.blinkAnim % 2 ? 'light2' : 'light1']
      an.attack = clip.id
      // a full, readable swing through each strike: from just before the hit to the follow-through
      an.attackT = clip.duration * Math.min(0.92, clip.hitStart - 0.06 + (s.blinkT / SKILLS.blink.step) * 0.55)
    }
    an.charge = s.mode === 'charge' ? Math.max(0.02, s.charge) : 0
    an.dead = playerState.dead
    an.frozen = gameLoop.isFrozen(PLAYER_ID)
    combatState.attack = an.attack
    combatState.attackU = s.attack ? s.attackT / s.attack.duration : 0
    combatState.charge = an.charge
    an.lean += (MathUtils.clamp(s.accel, -1, 1) - an.lean) * (1 - Math.exp(-12 * delta))
    // turning speed (smoothed) for banking into turns
    const turnNow = delta > 0 ? wrapAngle(facing - lastFacing.current) / delta : 0
    lastFacing.current = facing
    an.turn = (an.turn ?? 0) + (MathUtils.clamp(turnNow, -12, 12) - (an.turn ?? 0)) * (1 - Math.exp(-10 * delta))
    if (s.landed > 0) {
      an.landed = Math.max(an.landed, s.landed)
      s.landed = 0
    }
  }, -20)

  const visualDef = def.visual
  return (
    <>
      <RigidBody
        ref={body}
        type="kinematicPosition"
        colliders={false}
        position={[sim.pos.x, sim.pos.y, sim.pos.z]}
        enabledRotations={[false, false, false]}
      >
        <CapsuleCollider ref={collider} args={[halfHeight, def.radius]} />
      </RigidBody>
      <group ref={visual}>
        {visualDef.kind === 'placeholder' && <PlaceholderBody anim={anim} color={visualDef.color} />}
        {visualDef.kind === 'autorig' && (
          <CharacterModel url={visualDef.url} rig={visualDef.rig} height={def.height} weapon={visualDef.weapon} anim={anim} />
        )}
      </group>
      <StaminaRing />
      <UltAura />
    </>
  )
}
