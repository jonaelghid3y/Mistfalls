/**
 * Katana cut arcs: a crescent of light that sweeps round the swordsman along the line of
 * the cut, sharp at both ends and thickest in the middle, then fades. This is what makes a
 * swing read as a committed blade stroke rather than an arm waving (`slashArc` events).
 */
import { useEffect, useMemo } from 'react'
import { useFrame } from '@react-three/fiber'
import { AdditiveBlending, BufferAttribute, Color, BufferGeometry, DoubleSide, Group, Mesh, ShaderMaterial } from 'three'
import { events } from '../core/events'
import { gameLoop } from '../core/loop'

const MAX = 8
const SEGS = 48

const VERT = /* glsl */ `
  attribute vec2 aArc;
  varying vec2 vArc;
  void main() {
    vArc = aArc;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`
// aArc.x: 0 at the start of the cut .. 1 at its end; aArc.y: 0 inner .. 1 outer edge
const FRAG = /* glsl */ `
  uniform float uHead;
  uniform float uFade;
  uniform vec3 uCol;
  uniform float uWhite;
  varying vec2 vArc;
  void main() {
    float a = vArc.x;
    if (a > uHead) discard;
    // crescent: pointed ends, fat middle, the blade's edge on the outside
    float w = pow(sin(3.14159 * a), 0.7);
    float r = vArc.y;
    float inside = smoothstep(1.0 - w - 0.04, 1.0 - w + 0.08, r);
    // the newest part of the cut is brightest; the tail thins out behind the blade
    float tail = smoothstep(uHead - 0.75, uHead, a);
    // light only along the blade's edge: a razor rim with a thin violet haze inside it
    float edge = smoothstep(0.78, 0.98, r);
    float rim = smoothstep(0.9, 0.985, r) * (1.0 - smoothstep(0.985, 1.0, r));
    vec3 col = mix(uCol, vec3(1.0), rim * uWhite) * (1.0 + 2.5 * rim);
    float alpha = inside * tail * uFade * (0.06 + 0.5 * edge * edge + 0.6 * rim);
    if (alpha < 0.004) discard;
    gl_FragColor = vec4(col * alpha, alpha);
  }
`

/** A flat arc in the XZ plane round the origin: angle 0 points along +Z (forward). */
function arcGeometry(sweepDeg: number): BufferGeometry {
  const sweep = (sweepDeg * Math.PI) / 180
  const pos: number[] = []
  const arc: number[] = []
  const idx: number[] = []
  for (let i = 0; i <= SEGS; i++) {
    const a = i / SEGS
    // sweep from the character's right (-X) round to its left (+X)
    const th = -sweep / 2 + a * sweep
    for (const [r, k] of [[0.72, 0], [1, 1]] as const) {
      pos.push(Math.sin(th) * r, 0, Math.cos(th) * r)
      arc.push(a, k)
    }
    if (i < SEGS) {
      const b = i * 2
      idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2)
    }
  }
  const g = new BufferGeometry()
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3))
  g.setAttribute('aArc', new BufferAttribute(new Float32Array(arc), 2))
  g.setIndex(idx)
  return g
}

interface Arc {
  root: Group
  tilt: Group
  mesh: Mesh
  mat: ShaderMaterial
  t: number
  life: number
  sweepT: number
  radius: number
  alive: boolean
}

export function SlashArcs() {
  const geos = useMemo(() => new Map<number, BufferGeometry>(), [])
  const arcs = useMemo<Arc[]>(
    () =>
      Array.from({ length: MAX }, () => {
        const mat = new ShaderMaterial({
          vertexShader: VERT,
          fragmentShader: FRAG,
          uniforms: { uHead: { value: 0 }, uFade: { value: 1 }, uCol: { value: new Color(0.5, 0.38, 1.0) }, uWhite: { value: 1 } },
          transparent: true,
          depthWrite: false,
          blending: AdditiveBlending,
          side: DoubleSide,
        })
        const mesh = new Mesh(arcGeometry(180), mat)
        mesh.frustumCulled = false
        mesh.renderOrder = 12
        const tilt = new Group()
        tilt.add(mesh)
        const root = new Group()
        root.add(tilt)
        root.visible = false
        return { root, tilt, mesh, mat, t: 0, life: 0.3, sweepT: 0.1, radius: 2, alive: false }
      }),
    [],
  )

  useEffect(
    () =>
      events.on('slashArc', (e) => {
        const s = arcs.find((x) => !x.alive) ?? arcs[0]!
        const key = Math.round(e.sweep)
        let g = geos.get(key)
        if (!g) {
          g = arcGeometry(key)
          geos.set(key, g)
        }
        s.mesh.geometry = g
        s.root.position.set(e.position.x, e.position.y, e.position.z)
        s.root.rotation.set(0, e.facing, 0)
        // roll the cut plane about the forward axis (diagonal cuts); dir mirrors left/right
        s.tilt.rotation.set(0, 0, e.tilt)
        s.tilt.scale.set(e.dir, 1, 1)
        s.radius = e.radius
        const col = e.color ?? [0.5, 0.38, 1.0]
        ;(s.mat.uniforms.uCol!.value as Color).setRGB(col[0], col[1], col[2])
        // the hero's cuts burn white at the edge; an enemy's keep their own colour
        s.mat.uniforms.uWhite!.value = e.white ?? (e.color ? 0.25 : 1)
        s.life = e.life
        s.sweepT = e.sweepTime ?? e.life * 0.3
        s.t = 0
        s.alive = true
        s.root.visible = true
      }),
    [arcs, geos],
  )

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05) * Math.max(gameLoop.timeScale, 0.15)
    for (const s of arcs) {
      if (!s.alive) continue
      s.t += dt
      const u = Math.min(1, s.t / s.life)
      const sw = Math.min(1, s.t / s.sweepT)
      s.mat.uniforms.uHead!.value = 1 - (1 - sw) * (1 - sw) * (1 - sw)
      s.mat.uniforms.uFade!.value = 1 - Math.max(0, (u - 0.35) / 0.65) ** 1.5
      const r = s.radius * (0.92 + 0.1 * u)
      s.mesh.scale.set(r, r, r)
      if (u >= 1) {
        s.alive = false
        s.root.visible = false
      }
    }
  })

  return (
    <>
      {arcs.map((s, i) => (
        <primitive key={i} object={s.root} />
      ))}
    </>
  )
}
