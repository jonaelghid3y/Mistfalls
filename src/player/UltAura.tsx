/**
 * The ultimate is charged: the hero powers up. A blazing yellow aura with a white-hot core
 * wraps the whole body in a spiky flame shape that flickers and licks upward, small bolts of
 * static crackle round him, sparks stream off and it roars (sfx.aura / sfx.crackle).
 *
 * The aura is drawn as two screen-facing cards: one behind the hero with the full glow, one in
 * front with only the spiky rim, so the body shows through the core. Bolts are a few ribbon
 * quads rebuilt in place each frame (one draw call, no allocation). Sparks move on the GPU.
 */
import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  DynamicDrawUsage,
  type Group,
  type Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  RingGeometry,
  ShaderMaterial,
  Vector3,
} from 'three'
import { playerState } from './playerState'
import { ult } from '../combat/skills'
import { sfx } from '../audio/sfx'

/** The card, in metres: wide enough for the spikes, tall enough to flare over the head. */
const W = 2.3
const H = 3.2
/** Card centre above the feet. */
const CY = 1.25
/** The egg's centre above the feet (the hero is 1.1 m). */
const EGG_Y = 0.6

const CARD_VERT = /* glsl */ `
  varying vec2 vP;
  void main() {
    vP = vec2((uv.x - 0.5) * ${W.toFixed(2)}, (uv.y - 0.5) * ${H.toFixed(2)} + ${(CY - EGG_Y).toFixed(2)});
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`
const CARD_FRAG = /* glsl */ `
  uniform float uT;
  uniform float uA;
  uniform float uFlare;
  /** 1 = the full aura (back card); 0 = only the rim and spikes (front card). */
  uniform float uCore;
  varying vec2 vP;
  float hash(float n) { return fract(sin(n) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    float n = i.x + i.y * 57.0;
    return mix(mix(hash(n), hash(n + 1.0), u.x), mix(hash(n + 57.0), hash(n + 58.0), u.x), u.y);
  }
  void main() {
    // an egg round the body, narrower at the feet
    vec2 q = vP;
    float up = clamp(q.y / 1.2, -1.0, 1.0);
    vec2 e = q / vec2(0.52 - 0.14 * max(-up, 0.0), 0.95);
    float r = length(e);
    float ang = atan(q.x, q.y); // 0 straight up
    float upness = 0.5 + 0.5 * cos(ang); // 1 at the top, 0 at the bottom
    // spikes: a saw of flame tongues round the rim whose phase and length flicker fast,
    // tall at the top and short at the sides
    float t = floor(uT * 14.0) / 14.0; // anime flicker: the shape snaps, not slides
    float k = ang * 7.0 + noise(vec2(ang * 3.0, t * 9.0)) * 2.2;
    float saw = 1.0 - abs(fract(k) * 2.0 - 1.0);
    float len = 0.25 + 0.75 * noise(vec2(floor(k) * 1.7, t * 6.0));
    float spike = pow(saw, 2.6) * len * (0.25 + 1.05 * upness * upness);
    float edge = 1.0 + spike * (1.0 + 0.6 * uFlare);
    float body = 1.0 - smoothstep(edge - 0.06, edge, r);
    // streaks of light racing up through it
    float streak = noise(vec2(ang * 10.0, q.y * 2.5 - uT * 7.0));
    float core = 1.0 - smoothstep(0.15, 0.85, r);
    vec3 yellow = vec3(1.9, 1.55, 0.35);
    vec3 white = vec3(2.1, 2.05, 1.8);
    vec3 col = mix(yellow, white, core);
    col *= 0.8 + 0.45 * streak;
    // front card: keep only the outer band so the hero is not washed out
    float rim = smoothstep(0.55, 0.9, r);
    float a = body * mix(rim, 0.55 + 0.45 * rim, uCore) * uA;
    gl_FragColor = vec4(col * a, a);
  }
`

const SPARK_VERT = /* glsl */ `
  uniform float uT;
  uniform float uA;
  attribute vec3 seed;
  varying float vLife;
  void main() {
    float life = fract(uT * (0.7 + seed.y * 0.6) + seed.x);
    float ang = seed.z * 6.2831853;
    float r = 0.3 + 0.35 * seed.y;
    vec3 p = vec3(cos(ang) * r, life * 2.4, sin(ang) * r);
    vLife = life;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_PointSize = (24.0 + 20.0 * seed.x) * (1.0 - life * 0.7) / -mv.z * uA;
    gl_Position = projectionMatrix * mv;
  }
`
const SPARK_FRAG = /* glsl */ `
  uniform float uA;
  varying float vLife;
  void main() {
    float d = length(gl_PointCoord - 0.5) * 2.0;
    float a = (1.0 - smoothstep(0.0, 1.0, d)) * sin(vLife * 3.14159) * uA;
    gl_FragColor = vec4(vec3(2.0, 1.8, 0.9) * a, a);
  }
`

const POOL_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`
const POOL_FRAG = /* glsl */ `
  uniform float uA;
  varying vec2 vUv;
  void main() {
    float r = length(vUv - 0.5) * 2.0;
    float a = pow(1.0 - smoothstep(0.0, 1.0, r), 2.0) * uA;
    gl_FragColor = vec4(vec3(1.0, 0.85, 0.35) * a, a);
  }
`

const SPARKS = 40
/** Static bolts: how many at once and how many kinks each. */
const BOLTS = 4
const SEGS = 6
const QUAD = [0, 1, 2, 0, 2, 3]

function additive(vertexShader: string, fragmentShader: string, uniforms: Record<string, { value: number }>) {
  return new ShaderMaterial({ uniforms, vertexShader, fragmentShader, transparent: true, depthWrite: false, blending: AdditiveBlending })
}

/** Rebuild a bolt: from a point on the body's shell, a short jagged hop up and out. */
function strike(path: Vector3[]) {
  const ang = Math.random() * Math.PI * 2
  const y = 0.15 + Math.random() * 1.2
  const r = 0.25 + Math.random() * 0.25
  path[0]!.set(Math.cos(ang) * r, y, Math.sin(ang) * r)
  const dx = Math.cos(ang) * 0.5
  const dz = Math.sin(ang) * 0.5
  for (let i = 1; i <= SEGS; i++) {
    const p = path[i - 1]!
    path[i]!.set(
      p.x + (dx + (Math.random() - 0.5) * 1.6) * 0.09,
      p.y + (0.35 + (Math.random() - 0.5) * 1.8) * 0.11,
      p.z + (dz + (Math.random() - 0.5) * 1.6) * 0.09,
    )
  }
}

export function UltAura() {
  const g = useRef<Group>(null)
  const cards = useRef<Group>(null)
  const boltMesh = useRef<Mesh>(null)
  const res = useMemo(() => {
    const cardGeo = new PlaneGeometry(W, H)
    const back = additive(CARD_VERT, CARD_FRAG, { uT: { value: 0 }, uA: { value: 0 }, uFlare: { value: 0 }, uCore: { value: 1 } })
    const front = additive(CARD_VERT, CARD_FRAG, { uT: { value: 0 }, uA: { value: 0 }, uFlare: { value: 0 }, uCore: { value: 0 } })
    const sparkGeo = new BufferGeometry()
    const seed = new Float32Array(SPARKS * 3)
    for (let i = 0; i < seed.length; i++) seed[i] = Math.random()
    sparkGeo.setAttribute('seed', new BufferAttribute(seed, 3))
    sparkGeo.setAttribute('position', new BufferAttribute(new Float32Array(SPARKS * 3), 3))
    const sparks = additive(SPARK_VERT, SPARK_FRAG, { uT: { value: 0 }, uA: { value: 0 } })
    const poolGeo = new RingGeometry(0, 1.3, 40, 1)
    const pool = additive(POOL_VERT, POOL_FRAG, { uA: { value: 0 } })
    // bolts: SEGS ribbon quads each, two triangles per quad
    const boltGeo = new BufferGeometry()
    const bp = new Float32Array(BOLTS * SEGS * 6 * 3)
    const attr = new BufferAttribute(bp, 3)
    attr.setUsage(DynamicDrawUsage)
    boltGeo.setAttribute('position', attr)
    const boltMat = new MeshBasicMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending, toneMapped: false })
    boltMat.color.setRGB(2.4, 2.6, 3.6)
    const paths = Array.from({ length: BOLTS }, () => Array.from({ length: SEGS + 1 }, () => new Vector3()))
    const life = new Float32Array(BOLTS)
    const corners = new Float32Array(12)
    return { cardGeo, back, front, sparkGeo, sparks, poolGeo, pool, boltGeo, bp, attr, boltMat, paths, life, corners }
  }, [])
  const st = useMemo(() => ({ a: 0, flare: 0, was: false, crackT: 0, fwd: new Vector3(), w: new Vector3() }), [])

  useFrame(({ camera }, dt) => {
    const ready = ult.meter >= 1 && playerState.dead < 0
    if (ready && !st.was) st.flare = 1
    st.was = ready
    st.flare = Math.max(0, st.flare - dt * 1.4)
    const want = ready ? 1 : 0
    st.a += (want - st.a) * (1 - Math.exp(-(want ? 6 : 9) * dt))
    sfx.aura(st.a > 0.02 ? st.a : 0)
    const o = g.current
    if (!o) return
    o.visible = st.a > 0.01
    if (!o.visible) return
    const { back, front, sparks, pool, life, paths, bp, attr, corners: v } = res
    const t = (back.uniforms.uT!.value += dt)
    front.uniforms.uT!.value = t
    sparks.uniforms.uT!.value = t
    const a = st.a * (0.9 + 0.1 * Math.sin(t * 31)) + st.flare * 0.6
    back.uniforms.uA!.value = a * 0.85
    front.uniforms.uA!.value = a * 0.9
    back.uniforms.uFlare!.value = st.flare
    front.uniforms.uFlare!.value = st.flare
    sparks.uniforms.uA!.value = st.a
    pool.uniforms.uA!.value = a * 0.55
    o.position.copy(playerState.feet)

    // the cards face the screen; the back one just behind the hero, the front one just ahead
    const c = cards.current!
    c.quaternion.copy(camera.quaternion)
    c.scale.setScalar(1 + st.flare * 0.3)
    camera.getWorldDirection(st.fwd)

    // static: bolts strike, hold a few frames, re-strike elsewhere, and now and then it snaps
    let k = 0
    for (let b = 0; b < BOLTS; b++) {
      life[b] = life[b]! - dt
      if (life[b]! <= -0.05 - Math.random() * 0.25) {
        strike(paths[b]!)
        life[b] = 0.05 + Math.random() * 0.06
        if (t - st.crackT > 0.16) {
          st.crackT = t
          sfx.crackle()
        }
      }
      const on = life[b]! > 0 && st.a > 0.5
      const p = paths[b]!
      for (let i = 0; i < SEGS; i++) {
        const p0 = p[i]!
        const p1 = p[i + 1]!
        // a ribbon across the segment, flat to the screen, thinning to the tip
        const w = st.w.subVectors(p1, p0).cross(st.fwd).normalize().multiplyScalar(on ? 0.032 * (1 - i / (SEGS * 1.5)) : 0)
        v[0] = p0.x - w.x; v[1] = p0.y - w.y; v[2] = p0.z - w.z
        v[3] = p0.x + w.x; v[4] = p0.y + w.y; v[5] = p0.z + w.z
        v[6] = p1.x + w.x; v[7] = p1.y + w.y; v[8] = p1.z + w.z
        v[9] = p1.x - w.x; v[10] = p1.y - w.y; v[11] = p1.z - w.z
        for (const vi of QUAD) {
          bp[k++] = v[vi * 3]!
          bp[k++] = v[vi * 3 + 1]!
          bp[k++] = v[vi * 3 + 2]!
        }
      }
    }
    attr.needsUpdate = true
    boltMesh.current!.visible = st.a > 0.5
  })

  return (
    <group ref={g} visible={false}>
      <mesh geometry={res.poolGeo} material={res.pool} rotation-x={-Math.PI / 2} position-y={0.04} renderOrder={2} />
      <group ref={cards} position-y={CY}>
        <mesh geometry={res.cardGeo} material={res.back} position-z={-0.55} renderOrder={3} frustumCulled={false} />
        <mesh geometry={res.cardGeo} material={res.front} position-z={0.5} renderOrder={6} frustumCulled={false} />
      </group>
      <mesh ref={boltMesh} geometry={res.boltGeo} material={res.boltMat} renderOrder={7} frustumCulled={false} />
      <points geometry={res.sparkGeo} material={res.sparks} renderOrder={5} frustumCulled={false} />
    </group>
  )
}
