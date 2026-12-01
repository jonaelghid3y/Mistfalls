/**
 * The ultimate is charged: the hero is wreathed in a roaring aura. Flame tongues lick up
 * round the body, hot white-gold at the core and crimson at the tips, sparks stream up off
 * it and a glow pools on the ground. It flares as it ignites. All of it is shader work on
 * four meshes: no lights, no per-frame allocation, and the sparks move on the GPU.
 */
import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  CylinderGeometry,
  DoubleSide,
  type Group,
  RingGeometry,
  ShaderMaterial,
} from 'three'
import { playerState } from './playerState'
import { ult } from '../combat/skills'

const NOISE = /* glsl */ `
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
  }
  float fbm(vec2 p) { return noise(p) * 0.55 + noise(p * 2.1 + 3.7) * 0.3 + noise(p * 4.3 + 1.3) * 0.15; }
`

const SHELL_VERT = /* glsl */ `
  uniform float uT;
  uniform float uFlare;
  varying vec2 vUv;
  varying float vRim;
  void main() {
    vUv = uv;
    vec3 p = position;
    // the shell flickers outward in tongues, more so higher up
    float wob = sin(uv.x * 37.7 + uT * 9.0) * sin(uv.x * 18.8 - uT * 6.0);
    p.xz *= 1.0 + (0.08 * wob + 0.25 * uFlare) * uv.y;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    vec3 n = normalize(normalMatrix * normal);
    vRim = 1.0 - abs(dot(n, normalize(-mv.xyz)));
    gl_Position = projectionMatrix * mv;
  }
`
const SHELL_FRAG = /* glsl */ `
  uniform float uT;
  uniform float uA;
  uniform float uSpeed;
  uniform float uScale;
  uniform vec3 uCore;
  uniform vec3 uMid;
  uniform vec3 uTip;
  varying vec2 vUv;
  varying float vRim;
  ${NOISE}
  void main() {
    float y = vUv.y;
    // flames scroll up; the uv wraps round the body, so sample on a seamless circle
    float ang = vUv.x * 6.2831853;
    vec2 q = vec2(cos(ang), sin(ang)) * uScale;
    float n = fbm(q + vec2(0.0, -uT * uSpeed + y * 2.6));
    float n2 = fbm(q * 1.7 + vec2(5.0, -uT * uSpeed * 1.5 + y * 4.0));
    // tongues: tall where the noise is high, gone where it is low
    float flame = smoothstep(y * 1.15 - 0.15, y * 1.15 + 0.25, n * 0.75 + n2 * 0.55);
    float base = smoothstep(0.0, 0.12, y);
    float edge = 0.12 + 0.88 * pow(vRim, 1.6);
    float a = flame * base * edge;
    vec3 col = mix(uCore, uMid, smoothstep(0.05, 0.45, y));
    col = mix(col, uTip, smoothstep(0.45, 0.95, y + (1.0 - flame) * 0.3));
    gl_FragColor = vec4(col * a * 1.7, a * uA);
    gl_FragColor.rgb *= uA;
  }
`

const SPARK_VERT = /* glsl */ `
  uniform float uT;
  uniform float uA;
  attribute vec3 seed;
  varying float vLife;
  void main() {
    // each spark loops from the feet up past the head, spiralling a little
    float life = fract(uT * (0.55 + seed.y * 0.5) + seed.x);
    float ang = seed.z * 6.2831853 + life * 2.5;
    float r = 0.28 + 0.3 * seed.y + 0.12 * life;
    vec3 p = vec3(cos(ang) * r, life * 2.1, sin(ang) * r);
    vLife = life;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_PointSize = (28.0 + 26.0 * seed.x) * (1.0 - life * 0.6) / -mv.z * uA;
    gl_Position = projectionMatrix * mv;
  }
`
const SPARK_FRAG = /* glsl */ `
  uniform float uA;
  varying float vLife;
  void main() {
    float d = length(gl_PointCoord - 0.5) * 2.0;
    float a = (1.0 - smoothstep(0.0, 1.0, d)) * sin(vLife * 3.14159) * uA;
    vec3 col = mix(vec3(1.0, 0.97, 0.8), vec3(1.0, 0.45, 0.3), vLife);
    gl_FragColor = vec4(col * a * 1.6, a);
  }
`

const POOL_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`
const POOL_FRAG = /* glsl */ `
  uniform float uT;
  uniform float uA;
  varying vec2 vUv;
  void main() {
    float r = length(vUv - 0.5) * 2.0;
    float glow = pow(1.0 - smoothstep(0.0, 1.0, r), 2.0);
    float ring = smoothstep(0.55, 0.7, r) * (1.0 - smoothstep(0.7, 0.95, r)) * (0.6 + 0.4 * sin(uT * 7.0));
    vec3 col = mix(vec3(1.0, 0.85, 0.5), vec3(1.0, 0.35, 0.3), r);
    float a = (glow * 0.8 + ring * 0.5) * uA;
    gl_FragColor = vec4(col * a, a);
  }
`

const SPARKS = 36
const H = 1.9

function shell(speed: number, scale: number, core: string, mid: string, tip: string) {
  const c = (hex: string) => ({ value: new Color(hex) })
  return new ShaderMaterial({
    uniforms: {
      uT: { value: 0 },
      uA: { value: 0 },
      uFlare: { value: 0 },
      uSpeed: { value: speed },
      uScale: { value: scale },
      uCore: c(core),
      uMid: c(mid),
      uTip: c(tip),
    },
    vertexShader: SHELL_VERT,
    fragmentShader: SHELL_FRAG,
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    side: DoubleSide,
  })
}

export function UltAura() {
  const g = useRef<Group>(null)
  const res = useMemo(() => {
    // tapered open tube from the feet to well over the head, uv.y running up it
    const outerGeo = new CylinderGeometry(0.42, 0.62, H, 28, 1, true)
    outerGeo.translate(0, H / 2, 0)
    const innerGeo = new CylinderGeometry(0.26, 0.44, H * 0.78, 24, 1, true)
    innerGeo.translate(0, (H * 0.78) / 2, 0)
    const outer = shell(1.5, 1.3, '#fff4c8', '#ffb43c', '#e0283c')
    const inner = shell(2.3, 1.9, '#ffffff', '#ffe08a', '#ff7a3a')
    const sparkGeo = new BufferGeometry()
    const seed = new Float32Array(SPARKS * 3)
    for (let i = 0; i < seed.length; i++) seed[i] = Math.random()
    sparkGeo.setAttribute('seed', new BufferAttribute(seed, 3))
    sparkGeo.setAttribute('position', new BufferAttribute(new Float32Array(SPARKS * 3), 3))
    const sparks = new ShaderMaterial({
      uniforms: { uT: { value: 0 }, uA: { value: 0 } },
      vertexShader: SPARK_VERT,
      fragmentShader: SPARK_FRAG,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
    })
    const poolGeo = new RingGeometry(0, 1.25, 40, 1)
    const pool = new ShaderMaterial({
      uniforms: { uT: { value: 0 }, uA: { value: 0 } },
      vertexShader: POOL_VERT,
      fragmentShader: POOL_FRAG,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
    })
    return { outerGeo, innerGeo, outer, inner, sparkGeo, sparks, poolGeo, pool }
  }, [])
  const st = useMemo(() => ({ a: 0, flare: 0, was: false }), [])
  useFrame((_, dt) => {
    const ready = ult.meter >= 1 && playerState.dead < 0
    // it ignites with a burst, then settles into a steady roar
    if (ready && !st.was) st.flare = 1
    st.was = ready
    st.flare = Math.max(0, st.flare - dt * 1.6)
    const want = ready ? 1 : 0
    st.a += (want - st.a) * (1 - Math.exp(-(want ? 5 : 9) * dt))
    const o = g.current
    if (!o) return
    o.visible = st.a > 0.01
    if (!o.visible) return
    const { outer, inner, sparks, pool } = res
    const t = (outer.uniforms.uT!.value += dt)
    inner.uniforms.uT!.value = t
    sparks.uniforms.uT!.value = t
    pool.uniforms.uT!.value = t
    const pulse = 0.85 + 0.15 * Math.sin(t * 6)
    const a = st.a * pulse + st.flare * 0.8
    outer.uniforms.uA!.value = a * 0.9
    inner.uniforms.uA!.value = a * 0.75
    outer.uniforms.uFlare!.value = st.flare
    inner.uniforms.uFlare!.value = st.flare
    sparks.uniforms.uA!.value = st.a
    pool.uniforms.uA!.value = a * 0.7
    o.position.copy(playerState.feet)
    o.scale.setScalar(1 + st.flare * 0.35)
  })
  return (
    <group ref={g} visible={false}>
      <mesh geometry={res.poolGeo} material={res.pool} rotation-x={-Math.PI / 2} position-y={0.04} renderOrder={2} />
      <mesh geometry={res.outerGeo} material={res.outer} renderOrder={3} frustumCulled={false} />
      <mesh geometry={res.innerGeo} material={res.inner} renderOrder={4} frustumCulled={false} />
      <points geometry={res.sparkGeo} material={res.sparks} renderOrder={5} frustumCulled={false} />
    </group>
  )
}
