/**
 * Ground shockwave rings: a bright ring that races out flat along the street and fades.
 * Used by the heavy spin (everything around you is blown back) and the kicks.
 */
import { useEffect, useMemo } from 'react'
import { useFrame } from '@react-three/fiber'
import { AdditiveBlending, DoubleSide, Mesh, RingGeometry, ShaderMaterial } from 'three'
import { events } from '../core/events'
import { gameLoop } from '../core/loop'

const MAX = 10

const VERT = /* glsl */ `
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`
// ring geometry from 0.8 to 1.0: uv.x is not radial for RingGeometry, so use position length
const FRAG = /* glsl */ `
  uniform float uFade;
  varying vec2 vUv;
  void main() {
    float r = length(vUv - 0.5) * 2.0;          // 0.8 inner .. 1.0 outer
    float t = clamp((r - 0.8) / 0.2, 0.0, 1.0);
    float core = smoothstep(0.35, 0.0, abs(t - 0.75));
    float glow = smoothstep(0.0, 0.75, t) * smoothstep(1.0, 0.75, t);
    vec3 col = vec3(1.0) * core * 3.0 + vec3(0.6, 0.5, 1.0) * glow * 1.4;
    float a = (core + glow * 0.6) * uFade;
    if (a < 0.003) discard;
    gl_FragColor = vec4(col * a, a);
  }
`

interface Ring {
  mesh: Mesh
  mat: ShaderMaterial
  t: number
  life: number
  radius: number
  inward: boolean
  alive: boolean
}

export function ShockRings() {
  const rings = useMemo<Ring[]>(() => {
    const geo = new RingGeometry(0.8, 1, 48, 1)
    geo.rotateX(-Math.PI / 2)
    return Array.from({ length: MAX }, () => {
      const mat = new ShaderMaterial({
        vertexShader: VERT,
        fragmentShader: FRAG,
        uniforms: { uFade: { value: 1 } },
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
        side: DoubleSide,
      })
      const mesh = new Mesh(geo, mat)
      mesh.visible = false
      mesh.frustumCulled = false
      mesh.renderOrder = 11
      return { mesh, mat, t: 0, life: 0.35, radius: 3, inward: false, alive: false }
    })
  }, [])

  useEffect(
    () =>
      events.on('shockRing', (e) => {
        const r = rings.find((x) => !x.alive) ?? rings[0]!
        r.mesh.position.set(e.position.x, e.position.y + 0.06, e.position.z)
        r.radius = e.radius
        r.life = e.life
        r.inward = !!e.inward
        r.t = 0
        r.alive = true
        r.mesh.visible = true
      }),
    [rings],
  )

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05) * Math.max(gameLoop.timeScale, 0.15)
    for (const r of rings) {
      if (!r.alive) continue
      r.t += dt
      const u = Math.min(1, r.t / r.life)
      // outward: a blast racing out; inward: energy rushing in to the centre
      const e = 1 - (1 - u) * (1 - u)
      const s = r.inward ? r.radius * (1 - 0.9 * e) : r.radius * (0.25 + 0.75 * e)
      r.mesh.scale.set(s, 1, s)
      r.mat.uniforms.uFade!.value = r.inward ? Math.sin(u * Math.PI) * 0.8 : 1 - u * u
      if (u >= 1) {
        r.alive = false
        r.mesh.visible = false
      }
    }
  })

  return (
    <>
      {rings.map((r, i) => (
        <primitive key={i} object={r.mesh} />
      ))}
    </>
  )
}
