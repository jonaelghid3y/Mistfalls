/**
 * Craters: a decal of broken, cracked earth on the street where a zombie dug its way out.
 * A dark pit, a heaved-up rim of loose dirt and jagged cracks radiating out into the
 * cobbles. Punches in fast, lingers, then soaks away (`crater` events).
 */
import { useEffect, useMemo } from 'react'
import { useFrame } from '@react-three/fiber'
import { Mesh, PlaneGeometry, ShaderMaterial } from 'three'
import { events } from '../core/events'

const MAX = 10
const LIFE = 22

const VERT = /* glsl */ `
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`
const FRAG = /* glsl */ `
  uniform float uFade;
  uniform float uSeed;
  varying vec2 vUv;
  float h(float x) { return fract(sin(x * 127.1 + uSeed * 311.7) * 43758.5453); }
  float n1(float x) { float i = floor(x); float f = fract(x); return mix(h(i), h(i + 1.0), f * f * (3.0 - 2.0 * f)); }
  void main() {
    vec2 p = (vUv - 0.5) * 2.0;
    float r = length(p);
    if (r > 1.0) discard;
    float ang = atan(p.y, p.x) / 6.28318 + 0.5;
    // ragged outline
    float edge = 0.42 + 0.08 * n1(ang * 9.0) + 0.04 * n1(ang * 23.0);
    // the pit: near black, earthy
    float pit = 1.0 - smoothstep(edge * 0.55, edge * 0.85, r);
    // the heaved rim of loose dirt
    float rim = smoothstep(edge * 0.6, edge * 0.9, r) * (1.0 - smoothstep(edge * 0.95, edge * 1.25, r));
    // cracks: a few jagged lines radiating into the street, thinning out
    float cracks = 0.0;
    for (int i = 0; i < 9; i++) {
      float fi = float(i);
      float a0 = h(fi * 3.1) ;
      float wob = (n1(r * 7.0 + fi * 5.0) - 0.5) * 0.06 + (n1(r * 19.0 + fi) - 0.5) * 0.02;
      float d = abs(fract(ang - a0 - wob + 0.5) - 0.5) * 6.28318 * r;
      float len = 0.65 + 0.35 * h(fi + 7.0);
      float w = mix(0.035, 0.004, smoothstep(edge, len, r));
      cracks = max(cracks, (1.0 - smoothstep(w * 0.4, w, d)) * step(edge * 0.8, r) * (1.0 - smoothstep(len - 0.1, len, r)));
    }
    vec3 pitCol = vec3(0.035, 0.025, 0.02);
    vec3 rimCol = mix(vec3(0.13, 0.09, 0.06), vec3(0.2, 0.14, 0.09), n1(ang * 40.0 + r * 13.0));
    vec3 col = pitCol;
    float a = pit;
    col = mix(col, rimCol, rim * (1.0 - pit));
    a = max(a, rim * 0.95);
    col = mix(col, vec3(0.03, 0.02, 0.015), cracks * (1.0 - a));
    a = max(a, cracks * 0.9);
    a *= uFade;
    if (a < 0.01) discard;
    gl_FragColor = vec4(col, a);
  }
`

interface Crater {
  mesh: Mesh
  mat: ShaderMaterial
  t: number
  radius: number
  alive: boolean
}

export function Craters() {
  const pool = useMemo<Crater[]>(() => {
    const geo = new PlaneGeometry(2, 2)
    geo.rotateX(-Math.PI / 2)
    return Array.from({ length: MAX }, () => {
      const mat = new ShaderMaterial({
        vertexShader: VERT,
        fragmentShader: FRAG,
        uniforms: { uFade: { value: 1 }, uSeed: { value: 0 } },
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      })
      const mesh = new Mesh(geo, mat)
      mesh.visible = false
      mesh.renderOrder = 2
      mesh.receiveShadow = true
      return { mesh, mat, t: 0, radius: 1, alive: false }
    })
  }, [])

  useEffect(
    () =>
      events.on('crater', (e) => {
        const c = pool.find((x) => !x.alive) ?? pool.reduce((a, b) => (a.t > b.t ? a : b))
        c.mesh.position.set(e.position.x, e.position.y + 0.02, e.position.z)
        c.mesh.rotation.y = Math.random() * Math.PI * 2
        c.mat.uniforms.uSeed!.value = Math.random() * 100
        c.radius = e.radius
        c.t = 0
        c.alive = true
        c.mesh.visible = true
      }),
    [pool],
  )

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05)
    for (const c of pool) {
      if (!c.alive) continue
      c.t += dt
      // punches open, then lingers and soaks away
      const s = c.radius * (0.55 + 0.45 * Math.min(1, c.t / 0.12))
      c.mesh.scale.set(s, 1, s)
      c.mat.uniforms.uFade!.value = 1 - Math.max(0, (c.t - (LIFE - 4)) / 4)
      if (c.t >= LIFE) {
        c.alive = false
        c.mesh.visible = false
      }
    }
  })

  return (
    <>
      {pool.map((c, i) => (
        <primitive key={i} object={c.mesh} />
      ))}
    </>
  )
}
