/**
 * R: the slash wave. Leaves the blade on the slam, races forward along the ground, cuts every
 * target it passes and splits any house standing on its line. Rendered as a tall glowing
 * crescent (two crossed additive sheets) plus a trail of sparks and dust.
 */
import { useEffect, useMemo } from 'react'
import { useFrame } from '@react-three/fiber'
import { AdditiveBlending, DoubleSide, Group, Mesh, PlaneGeometry, ShaderMaterial, Vector3 } from 'three'
import { events } from '../core/events'
import { FIXED_STEP, gameLoop } from '../core/loop'
import { useFixedStep } from '../core/useFixedStep'
import { addTrauma } from '../camera/cameraState'
import { sfx } from '../audio/sfx'
import { burst } from '../vfx/particles'
import { hittables } from './hittables'
import { segDist, SKILLS } from './skills'
import { splittables } from './splittables'

interface Wave {
  origin: Vector3
  dirX: number
  dirZ: number
  dist: number
  hit: Set<string>
  alive: boolean
  group: Group
}

const MAX = 3
const HEIGHT = 4.2

const VERT = /* glsl */ `
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`
// crescent: a bright arc that bulges toward +x (forward in its sheet), hot core, violet rim
const FRAG = /* glsl */ `
  uniform float uFade;
  varying vec2 vUv;
  void main() {
    vec2 p = vUv * 2.0 - 1.0;               // -1..1
    float y = p.y;
    float bulge = 0.55 * (1.0 - y * y);       // arc shape
    float d = abs(p.x - bulge + 0.25) / (0.05 + 0.32 * (1.0 - y * y));
    float body = smoothstep(1.0, 0.0, d);
    float core = smoothstep(0.25, 0.0, d);
    float tips = smoothstep(1.0, 0.75, abs(y));
    vec3 col = vec3(0.6, 0.45, 1.0) * body * 1.6 + vec3(1.0) * core * 3.5;
    float a = (body * 0.8 + core) * tips * uFade;
    if (a < 0.003) discard;
    gl_FragColor = vec4(col * a, a);
  }
`

export function SunderWaves() {
  const mat = useMemo(
    () =>
      new ShaderMaterial({
        vertexShader: VERT,
        fragmentShader: FRAG,
        uniforms: { uFade: { value: 1 } },
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
        side: DoubleSide,
      }),
    [],
  )
  const waves = useMemo<Wave[]>(() => {
    const side = new PlaneGeometry(2.6, HEIGHT) // in the forward/up plane
    const front = new PlaneGeometry(1.1, HEIGHT) // facing the camera behind
    return Array.from({ length: MAX }, () => {
      const g = new Group()
      const a = new Mesh(side, mat.clone())
      a.rotation.y = -Math.PI / 2 // plane x axis -> forward (+z of the group)
      const b = new Mesh(front, mat.clone())
      for (const m of [a, b]) {
        m.position.y = HEIGHT / 2 - 0.3
        m.frustumCulled = false
        m.renderOrder = 11
      }
      g.add(a, b)
      g.visible = false
      return { origin: new Vector3(), dirX: 0, dirZ: 1, dist: 0, hit: new Set<string>(), alive: false, group: g }
    })
  }, [mat])

  useEffect(
    () =>
      events.on('sunderWave', (e) => {
        const w = waves.find((x) => !x.alive) ?? waves[0]!
        w.origin.set(e.origin.x, e.origin.y, e.origin.z)
        w.dirX = e.dirX
        w.dirZ = e.dirZ
        w.dist = 0
        w.hit.clear()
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
      const ax = w.origin.x + w.dirX * d0
      const az = w.origin.z + w.dirZ * d0
      const bx = w.origin.x + w.dirX * w.dist
      const bz = w.origin.z + w.dirZ * w.dist
      // targets
      for (const h of hittables.values()) {
        if (!h.alive() || w.hit.has(h.id)) continue
        h.position(tp)
        if (Math.abs(tp.y - w.origin.y) > HEIGHT) continue
        if (segDist(ax, az, bx, bz, tp.x, tp.z).d > S.width + h.radius) continue
        w.hit.add(h.id)
        const side = Math.sign((tp.x - ax) * w.dirZ - (tp.z - az) * w.dirX) || 1
        const kx = w.dirX * 0.6 + w.dirZ * side * 0.8
        const kz = w.dirZ * 0.6 - w.dirX * side * 0.8
        h.onHit({ attacker: 'player', dirX: kx, dirZ: kz, damage: 8, knockback: 10, lift: 0.6, heavy: true, hitStopMs: 90 })
        gameLoop.localFreeze(h.id, 90)
        events.emit('hit', {
          attacker: 'player',
          target: h.id,
          damage: 8,
          knockback: 10,
          heavy: true,
          material: h.material,
          point: { x: tp.x, y: tp.y, z: tp.z },
          normal: { x: -kx, y: 0, z: -kz },
        })
        sfx.hit(h.material, true)
      }
      // houses on the line
      for (const s of splittables.values()) {
        if (!s.intact() || w.hit.has(s.id)) continue
        const { d, t } = segDist(w.origin.x, w.origin.z, bx, bz, s.x, s.z)
        if (d > s.radius * 0.85 || t < 0.999) continue // wait until the wave reaches the centre
        w.hit.add(s.id)
        s.split(w.origin.x, w.origin.z, w.dirX, w.dirZ)
        events.emit('structureSplit', { id: s.id, position: { x: s.x, y: 0, z: s.z } })
        addTrauma(0.6)
        sfx.hit('wood', true)
      }
      // ground scar: a puff of grit every ~1.5 m
      if (Math.floor(w.dist / 1.5) !== Math.floor(d0 / 1.5)) {
        tp.set(bx, w.origin.y - 0.45, bz)
        burst('stone', tp, w.dirX, w.dirZ, false, w.origin.y - 0.55)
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
      w.group.position.set(w.origin.x + w.dirX * d, w.origin.y - 0.55, w.origin.z + w.dirZ * d)
      w.group.rotation.y = Math.atan2(w.dirX, w.dirZ)
      const fade = Math.min(1, (SKILLS.sunder.range - w.dist) / 6) * Math.min(1, 0.4 + w.dist / 3)
      for (const c of w.group.children) ((c as Mesh).material as ShaderMaterial).uniforms.uFade!.value = fade
      w.group.scale.setScalar(0.85 + Math.min(1, w.dist / 8) * 0.35)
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
