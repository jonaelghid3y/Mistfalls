/**
 * The ultimate is charged: no aura, just a threat. Thin crimson lightning crawls over the
 * hero now and then (a hot core inside a dark-red glow, fading over a few frames, sometimes
 * forking to the ground), embers drift up off him, and a low hum sits under it with a faint
 * snap at each strike (sfx.aura / sfx.crackle). Sparse on purpose: subtle, but menacing.
 *
 * Bolts are ribbon quads in one buffer, rebuilt in place each frame (one draw call, no
 * allocation); embers move entirely on the GPU.
 */
import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  DoubleSide,
  DynamicDrawUsage,
  type Group,
  MeshBasicMaterial,
  ShaderMaterial,
  Vector3,
} from 'three'
import { playerState } from './playerState'
import { ult } from '../combat/skills'
import { sfx } from '../audio/sfx'

const BOLTS = 3
const SEGS = 8
/** Each segment is drawn twice (glow, then core), six vertices per quad. */
const VERTS = BOLTS * SEGS * 2 * 6
/** How long a strike shows, seconds, and the quiet between strikes. */
const SHOW = 0.16
const GAP_MIN = 0.35
const GAP_MAX = 1.4
const EMBERS = 18

const GLOW = [0.85, 0.06, 0.1]
const CORE = [2.2, 1.1, 1.1]

const EMBER_VERT = /* glsl */ `
  uniform float uT;
  uniform float uA;
  attribute vec3 seed;
  varying float vLife;
  varying float vFlick;
  void main() {
    // slow embers lifting off the body, drifting and wavering
    float life = fract(uT * (0.22 + seed.y * 0.2) + seed.x);
    float ang = seed.z * 6.2831853 + sin(uT * 0.7 + seed.x * 9.0) * 0.4;
    float r = 0.22 + 0.22 * seed.y + life * 0.25;
    vec3 p = vec3(cos(ang) * r + sin(life * 9.0 + seed.z * 20.0) * 0.05, 0.2 + life * 1.5, sin(ang) * r);
    vLife = life;
    vFlick = 0.6 + 0.4 * sin(uT * (14.0 + seed.y * 10.0) + seed.x * 30.0);
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_PointSize = (9.0 + 7.0 * seed.y) / -mv.z * uA * 10.0 * (1.0 - life * 0.5);
    gl_Position = projectionMatrix * mv;
  }
`
const EMBER_FRAG = /* glsl */ `
  uniform float uA;
  varying float vLife;
  varying float vFlick;
  void main() {
    float d = length(gl_PointCoord - 0.5) * 2.0;
    float a = (1.0 - smoothstep(0.2, 1.0, d)) * sin(vLife * 3.14159) * vFlick * uA;
    vec3 col = mix(vec3(1.6, 0.55, 0.3), vec3(0.6, 0.04, 0.06), vLife);
    gl_FragColor = vec4(col * a, a);
  }
`

const JAG = new Vector3()

interface Bolt {
  pts: Vector3[]
  /** >0 while showing (counts down from SHOW), <=0 while waiting (seconds waited, negated). */
  t: number
  /** How long this wait lasts. */
  gap: number
}

/** A fresh strike: either a crawl over the body's surface or a fork down to the ground. */
function strike(b: Bolt) {
  const p = b.pts
  let ang = Math.random() * Math.PI * 2
  let y = 0.25 + Math.random() * 0.75
  const ground = Math.random() < 0.3
  const dir = Math.random() < 0.5 ? -1 : 1
  for (let i = 0; i <= SEGS; i++) {
    const f = i / SEGS
    if (ground) {
      // from the body out and down to the ground beside him
      const r = 0.34 + f * 0.55
      p[i]!.set(Math.cos(ang) * r, y * (1 - f) + 0.02 * f, Math.sin(ang) * r)
      ang += (Math.random() - 0.5) * 0.35
    } else {
      // crawling round the body just off its surface, kinking as it goes
      const r = 0.36 + (Math.random() - 0.5) * 0.08
      p[i]!.set(Math.cos(ang) * r, y, Math.sin(ang) * r)
      ang += dir * (0.18 + Math.random() * 0.12)
      y += (Math.random() - 0.4) * 0.1
    }
    // a little jag at every kink but the ends
    if (i > 0 && i < SEGS) p[i]!.add(JAG.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(0.09))
  }
}

export function UltAura() {
  const g = useRef<Group>(null)
  const res = useMemo(() => {
    const geo = new BufferGeometry()
    const pos = new BufferAttribute(new Float32Array(VERTS * 3), 3)
    const col = new BufferAttribute(new Float32Array(VERTS * 3), 3)
    pos.setUsage(DynamicDrawUsage)
    col.setUsage(DynamicDrawUsage)
    geo.setAttribute('position', pos)
    geo.setAttribute('color', col)
    const mat = new MeshBasicMaterial({ vertexColors: true, side: DoubleSide, transparent: true, depthWrite: false, blending: AdditiveBlending, toneMapped: false })
    const bolts: Bolt[] = Array.from({ length: BOLTS }, (_, i) => ({ pts: Array.from({ length: SEGS + 1 }, () => new Vector3()), t: 0, gap: 0.2 + i * 0.45 }))
    const emberGeo = new BufferGeometry()
    const seed = new Float32Array(EMBERS * 3)
    for (let i = 0; i < seed.length; i++) seed[i] = Math.random()
    emberGeo.setAttribute('seed', new BufferAttribute(seed, 3))
    emberGeo.setAttribute('position', new BufferAttribute(new Float32Array(EMBERS * 3), 3))
    const embers = new ShaderMaterial({
      uniforms: { uT: { value: 0 }, uA: { value: 0 } },
      vertexShader: EMBER_VERT,
      fragmentShader: EMBER_FRAG,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
    })
    return { geo, pos, col, mat, bolts, emberGeo, embers }
  }, [])
  const st = useMemo(() => ({ a: 0, was: false, fwd: new Vector3(), w: new Vector3(), q: new Float32Array(12) }), [])

  useFrame(({ camera }, dt) => {
    const ready = ult.meter >= 1 && playerState.dead < 0
    // the moment it charges, two strikes at once
    if (ready && !st.was) for (const b of res.bolts.slice(0, 2)) b.gap = 0
    st.was = ready
    const want = ready ? 1 : 0
    st.a += (want - st.a) * (1 - Math.exp(-(want ? 4 : 8) * dt))
    sfx.aura(st.a > 0.02 ? st.a : 0)
    const o = g.current
    if (!o) return
    o.visible = st.a > 0.01
    if (!o.visible) return
    o.position.copy(playerState.feet)
    if (import.meta.env.DEV) Object.assign(window, { __bolts: res.bolts })
    res.embers.uniforms.uT!.value += dt
    res.embers.uniforms.uA!.value = st.a
    camera.getWorldDirection(st.fwd)

    const P = res.pos.array as Float32Array
    const C = res.col.array as Float32Array
    const q = st.q
    let k = 0
    for (const b of res.bolts) {
      if (b.t > 0) {
        if (!(import.meta.env.DEV && (window as { __boltHold?: boolean }).__boltHold)) b.t -= dt
        if (b.t <= 0) {
          b.t = 0
          b.gap = GAP_MIN + Math.random() * (GAP_MAX - GAP_MIN)
        }
      } else {
        b.t -= dt
        if (ready && -b.t >= b.gap) {
          strike(b)
          b.t = SHOW
          sfx.crackle()
        }
      }
      // fade: full for the first frames, then out; a flicker so it reads as electric
      const life = b.t > 0 ? b.t / SHOW : 0
      const fade = life > 0 ? Math.min(1, life * 2.2) * (0.7 + 0.3 * Math.random()) * st.a : 0
      for (let pass = 0; pass < 2; pass++) {
        const width = pass === 0 ? 0.042 : 0.011
        const c = pass === 0 ? GLOW : CORE
        for (let i = 0; i < SEGS; i++) {
          const p0 = b.pts[i]!
          const p1 = b.pts[i + 1]!
          const taper = 1 - (i / SEGS) * 0.6
          const w = st.w.subVectors(p1, p0).cross(st.fwd).normalize().multiplyScalar(fade > 0 ? width * taper : 0)
          q[0] = p0.x - w.x; q[1] = p0.y - w.y; q[2] = p0.z - w.z
          q[3] = p0.x + w.x; q[4] = p0.y + w.y; q[5] = p0.z + w.z
          q[6] = p1.x + w.x; q[7] = p1.y + w.y; q[8] = p1.z + w.z
          q[9] = p1.x - w.x; q[10] = p1.y - w.y; q[11] = p1.z - w.z
          for (const vi of [0, 1, 2, 0, 2, 3]) {
            P[k] = q[vi * 3]!
            P[k + 1] = q[vi * 3 + 1]!
            P[k + 2] = q[vi * 3 + 2]!
            C[k] = c[0]! * fade
            C[k + 1] = c[1]! * fade
            C[k + 2] = c[2]! * fade
            k += 3
          }
        }
      }
    }
    res.pos.needsUpdate = true
    res.col.needsUpdate = true
  })

  return (
    <group ref={g} visible={false}>
      <mesh geometry={res.geo} material={res.mat} renderOrder={7} frustumCulled={false} />
      <points geometry={res.emberGeo} material={res.embers} renderOrder={5} frustumCulled={false} />
    </group>
  )
}
