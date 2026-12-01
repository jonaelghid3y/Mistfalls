/**
 * R: the slash wave. A wide horizontal crescent leaves the blade on the landing sweep and
 * races outward in a fan, cutting every target in it (made for a chasing horde) and slicing
 * through the walls of any house it reaches: the top slides off (see KitProp).
 */
import { useEffect, useMemo } from 'react'
import { useFrame } from '@react-three/fiber'
import { AdditiveBlending, CircleGeometry, DoubleSide, Group, Mesh, ShaderMaterial, Vector3 } from 'three'
import { events } from '../core/events'
import { FIXED_STEP, gameLoop } from '../core/loop'
import { useFixedStep } from '../core/useFixedStep'
import { addTrauma } from '../camera/cameraState'
import { sfx } from '../audio/sfx'
import { burst } from '../vfx/particles'
import { hittables } from './hittables'
import { SKILLS } from './skills'
import { splittables } from './splittables'
import { wrapAngle } from '../player/controller'

interface Wave {
  origin: Vector3
  dirX: number
  dirZ: number
  dist: number
  hit: Set<string>
  /** Houses cut by this wave (capped: splitting is heavy). */
  splits: number
  alive: boolean
  group: Group
  mat: ShaderMaterial
}

const MAX = 3
/** Houses one wave may cut (each cut house costs a second copy of its meshes). */
const MAX_SPLITS = 2
/** Band thickness of the crescent in metres. */
const BAND = 1.1

const VERT = /* glsl */ `
  varying vec2 vP;
  void main() { vP = vec2(position.x, position.z); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`
// a hot band along the outer rim, constant width in metres, fading to the sides of the fan
const FRAG = /* glsl */ `
  uniform float uRadius;
  uniform float uFade;
  uniform float uHalf;
  varying vec2 vP;
  void main() {
    float r = length(vP);
    float d = (1.0 - r) * uRadius;               // metres in from the rim
    float band = smoothstep(${BAND.toFixed(2)}, 0.0, d) * step(0.0, d);
    float core = smoothstep(0.18, 0.0, abs(d - 0.12));
    float ang = abs(atan(vP.x, vP.y)) / uHalf;    // 0 centre .. 1 edge of the fan
    float sides = smoothstep(1.0, 0.7, ang);
    vec3 col = vec3(0.55, 0.42, 1.0) * band * 1.4 + vec3(1.0) * core * 3.5;
    float a = (band * 0.7 + core) * sides * uFade;
    if (a < 0.003) discard;
    gl_FragColor = vec4(col * a, a);
  }
`

export function SunderWaves() {
  const half = SKILLS.sunder.halfAngle
  const waves = useMemo<Wave[]>(() => {
    const geo = new CircleGeometry(1, 48, -Math.PI / 2 - half, half * 2)
    geo.rotateX(-Math.PI / 2) // lie flat: (x, y) -> (x, -y as z), so the fan points along +z
    return Array.from({ length: MAX }, () => {
      const mat = new ShaderMaterial({
        vertexShader: VERT,
        fragmentShader: FRAG,
        uniforms: { uRadius: { value: 1 }, uFade: { value: 1 }, uHalf: { value: half } },
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
        side: DoubleSide,
      })
      const g = new Group()
      // two sheets a little apart read as a thick slice of light
      for (const y of [0, 0.25]) {
        const m = new Mesh(geo, mat)
        m.position.y = y
        m.frustumCulled = false
        m.renderOrder = 11
        g.add(m)
      }
      g.visible = false
      return { origin: new Vector3(), dirX: 0, dirZ: 1, dist: 0, hit: new Set<string>(), splits: 0, alive: false, group: g, mat }
    })
  }, [half])

  useEffect(
    () =>
      events.on('sunderWave', (e) => {
        const w = waves.find((x) => !x.alive) ?? waves[0]!
        w.origin.set(e.origin.x, e.origin.y, e.origin.z)
        w.dirX = e.dirX
        w.dirZ = e.dirZ
        w.dist = 0.6
        w.hit.clear()
        w.splits = 0
        w.alive = true
        w.group.visible = true
      }),
    [waves],
  )

  const tp = useMemo(() => new Vector3(), [])
  useFixedStep((dt) => {
    const S = SKILLS.sunder
    for (const w of waves) {
      if (!w.alive) continue
      const d0 = w.dist
      w.dist = Math.min(S.range, w.dist + S.speed * dt)
      const facing = Math.atan2(w.dirX, w.dirZ)
      const inFan = (x: number, z: number, r: number) => {
        const dx = x - w.origin.x
        const dz = z - w.origin.z
        const d = Math.hypot(dx, dz)
        if (d - r > w.dist || d + r < d0 - BAND) return -1
        const ang = Math.abs(wrapAngle(Math.atan2(dx, dz) - facing))
        return ang <= half + Math.atan2(r, Math.max(d, 0.5)) ? d : -1
      }
      // targets
      for (const h of hittables.values()) {
        if (!h.alive() || w.hit.has(h.id)) continue
        h.position(tp)
        if (Math.abs(tp.y - w.origin.y) > 3) continue
        const d = inFan(tp.x, tp.z, h.radius)
        if (d < 0) continue
        w.hit.add(h.id)
        const kx = (tp.x - w.origin.x) / Math.max(d, 0.01)
        const kz = (tp.z - w.origin.z) / Math.max(d, 0.01)
        h.onHit({ attacker: 'player', dirX: kx, dirZ: kz, damage: 18, knockback: 14, lift: 0.5, heavy: true, hitStopMs: 90, cut: true })
        gameLoop.localFreeze(h.id, 90)
        events.emit('hit', {
          attacker: 'player',
          target: h.id,
          damage: 18,
          knockback: 10,
          heavy: true,
          material: h.material,
          point: { x: tp.x, y: tp.y, z: tp.z },
          normal: { x: -kx, y: 0, z: -kz },
        })
        sfx.hit(h.material, true)
      }
      // houses: the walls are cut once the rim reaches the middle of the house. The rim grows
      // outward, so the first ones reached are the nearest; at most MAX_SPLITS per wave.
      for (const s of splittables.values()) {
        if (w.splits >= MAX_SPLITS) break
        if (!s.intact() || w.hit.has(s.id)) continue
        const d = inFan(s.x, s.z, s.radius * 0.6)
        if (d < 0 || d > w.dist) continue
        w.hit.add(s.id)
        w.splits++
        s.split('horizontal', w.origin.x, w.origin.z, w.dirX, w.dirZ, S.tilt)
        events.emit('structureSplit', { id: s.id, position: { x: s.x, y: 0, z: s.z } })
        addTrauma(0.15)
        sfx.swing(true)
      }
      // grit thrown up along the rim every ~2 m
      if (Math.floor(w.dist / 2) !== Math.floor(d0 / 2)) {
        for (const a of [-0.6, 0, 0.6]) {
          const ang = facing + a * half
          tp.set(w.origin.x + Math.sin(ang) * w.dist, w.origin.y - 0.45, w.origin.z + Math.cos(ang) * w.dist)
          burst('stone', tp, Math.sin(ang), Math.cos(ang), false, w.origin.y - 0.55)
        }
      }
      if (w.dist >= S.range) {
        w.alive = false
        w.group.visible = false
      }
    }
  }, 5)

  useFrame(() => {
    const a = gameLoop.alpha
    for (const w of waves) {
      if (!w.alive) continue
      // interpolate between fixed steps
      const d = Math.min(SKILLS.sunder.range, w.dist + SKILLS.sunder.speed * FIXED_STEP * a)
      w.group.position.set(w.origin.x, w.origin.y - 0.1, w.origin.z)
      w.group.rotation.set(0, Math.atan2(w.dirX, w.dirZ), SKILLS.sunder.tilt, 'YXZ') // slanted slash
      w.group.scale.set(d, 1, d)
      w.mat.uniforms.uRadius!.value = d
      w.mat.uniforms.uFade!.value = Math.min(1, (SKILLS.sunder.range - d) / 7)
    }
  })

  return (
    <>
      {waves.map((w, i) => (
        <primitive key={i} object={w.group} />
      ))}
    </>
  )
}
