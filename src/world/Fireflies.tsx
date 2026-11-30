/**
 * Fireflies and drifting will-o'-wisps along the forest paths and in the clearings: a few
 * hundred soft points in one draw call. They drift and slowly breathe brighter and dimmer
 * (never blink fast), warm gold mixed with a little lilac and cyan magic.
 */
import { useMemo } from 'react'
import { useFrame } from '@react-three/fiber'
import { AdditiveBlending, BufferAttribute, BufferGeometry, Color, ShaderMaterial } from 'three'
import { CLEARINGS, TRAILS, rng, terrainHeight, walkDist } from './level'

const COUNT = 180

const PALETTE = ['#ffd27a', '#ffd27a', '#ffe6a6', '#c9a6ff', '#8fe6ff'].map((c) => new Color(c))

function build() {
  const r = rng(91)
  const pos: number[] = []
  const col: number[] = []
  const seed: number[] = []
  const add = (x: number, z: number) => {
    if (walkDist(x, z) > 9) return
    pos.push(x, terrainHeight(x, z) + 0.5 + r() * 2.6, z)
    const c = PALETTE[(r() * PALETTE.length) | 0]!
    col.push(c.r, c.g, c.b)
    seed.push(r() * 100)
  }
  // along the trails, a little off to the sides
  const trailPts: Array<[number, number]> = []
  for (const t of TRAILS) {
    const p = t.path!
    for (let i = 1; i < p.length; i++) {
      const [ax, az] = p[i - 1]!
      const [bx, bz] = p[i]!
      const n = Math.ceil(Math.hypot(bx - ax, bz - az) / 2)
      for (let k = 0; k < n; k++) trailPts.push([ax + ((bx - ax) * k) / n, az + ((bz - az) * k) / n])
    }
  }
  for (let guard = 0; pos.length / 3 < COUNT * 0.65 && guard < 4000; guard++) {
    const [x, z] = trailPts[(r() * trailPts.length) | 0]!
    const a = r() * Math.PI * 2
    const d = 1.5 + r() * 5
    add(x + Math.cos(a) * d, z + Math.sin(a) * d)
  }
  // and gathered in the clearings
  for (let guard = 0; pos.length / 3 < COUNT && guard < 4000; guard++) {
    const [cx, cz, cr] = CLEARINGS[(r() * CLEARINGS.length) | 0]!
    const a = r() * Math.PI * 2
    const d = cr * (0.6 + r() * 0.8)
    add(cx + Math.cos(a) * d, cz + Math.sin(a) * d)
  }
  const g = new BufferGeometry()
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3))
  g.setAttribute('color', new BufferAttribute(new Float32Array(col), 3))
  g.setAttribute('aSeed', new BufferAttribute(new Float32Array(seed), 1))
  return g
}

export function Fireflies() {
  const { geo, mat } = useMemo(() => {
    const mat = new ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uScale: { value: 1 } },
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      vertexColors: true,
      vertexShader: /* glsl */ `
        uniform float uTime;
        attribute float aSeed;
        varying vec3 vCol;
        varying float vA;
        void main() {
          vec3 p = position;
          float s = aSeed;
          p.x += sin(uTime * 0.31 + s) * 0.9 + sin(uTime * 0.83 + s * 2.1) * 0.25;
          p.z += cos(uTime * 0.27 + s * 1.3) * 0.9;
          p.y += sin(uTime * 0.5 + s * 0.7) * 0.35;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          float d = -mv.z;
          // a slow breath (3 to 7 s), never a flash
          float breathe = 0.5 + 0.5 * sin(uTime * (0.9 + fract(s) * 1.2) + s * 6.0);
          vA = (0.25 + 0.75 * breathe * breathe) * (1.0 - smoothstep(22.0, 40.0, d));
          vCol = color;
          gl_PointSize = clamp(240.0 / d, 3.0, 26.0);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        varying vec3 vCol;
        varying float vA;
        void main() {
          vec2 q = gl_PointCoord - 0.5;
          float r = length(q) * 2.0;
          float core = exp(-r * r * 9.0);
          float halo = exp(-r * r * 2.5) * 0.35;
          float a = (core + halo) * vA;
          if (a < 0.01) discard;
          gl_FragColor = vec4(vCol * a * 1.6, a);
        }`,
    })
    return { geo: build(), mat }
  }, [])
  useFrame((_, dt) => {
    mat.uniforms.uTime!.value += Math.min(dt, 0.05)
  })
  return <points geometry={geo} material={mat} frustumCulled={false} renderOrder={5} />
}
