/**
 * The river and the pond under the falls: a ribbon mesh along the river's centre line and a
 * disc for the pond, sharing one material. The surface is a standard material (so it takes
 * the fog, the dusk sky and the lamps' highlights) with ripples worked into its normal and
 * pale foam where it laps the shore. No reflection pass: cheap.
 */
import { useMemo } from 'react'
import { useFrame } from '@react-three/fiber'
import { BufferAttribute, BufferGeometry, CircleGeometry, Color, MeshStandardMaterial } from 'three'
import { LANDMARKS, POND, RIVER, riverParams } from './level'

function riverGeometry() {
  const pos: number[] = []
  const flow: number[] = []
  const edge: number[] = []
  const idx: number[] = []
  const ACROSS = [-1, -0.5, 0, 0.5, 1]
  // resample the centre line every ~1 m so the width can change smoothly
  const pts: Array<[number, number, number]> = []
  let s = 0
  for (let i = 0; i < RIVER.length - 1; i++) {
    const [ax, az] = RIVER[i]!
    const [bx, bz] = RIVER[i + 1]!
    const l = Math.hypot(bx - ax, bz - az)
    const n = Math.max(1, Math.ceil(l))
    for (let k = 0; k < n; k++) pts.push([ax + ((bx - ax) * k) / n, az + ((bz - az) * k) / n, s + (l * k) / n])
    s += l
  }
  const last = RIVER[RIVER.length - 1]!
  pts.push([last[0], last[1], s])
  pts.forEach(([x, z, sa], i) => {
    const [px, pz] = pts[Math.max(0, i - 1)]!
    const [nx, nz] = pts[Math.min(pts.length - 1, i + 1)]!
    let tx = nx - px
    let tz = nz - pz
    const tl = Math.hypot(tx, tz) || 1
    tx /= tl
    tz /= tl
    const p = riverParams(sa)
    const half = p.hw + p.bank
    for (const a of ACROSS) {
      // across = (-tz, tx)
      pos.push(x - tz * a * half, p.surface, z + tx * a * half)
      flow.push(tx * (1.1 - 0.6 * Math.abs(a)), tz * (1.1 - 0.6 * Math.abs(a)))
      edge.push((Math.abs(a) * half) / p.shore)
    }
    if (i > 0) {
      const b0 = (i - 1) * ACROSS.length
      const b1 = i * ACROSS.length
      for (let k = 0; k < ACROSS.length - 1; k++) idx.push(b0 + k, b0 + k + 1, b1 + k, b0 + k + 1, b1 + k + 1, b1 + k)
    }
  })
  const g = new BufferGeometry()
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3))
  g.setAttribute('aFlow', new BufferAttribute(new Float32Array(flow), 2))
  g.setAttribute('aEdge', new BufferAttribute(new Float32Array(edge), 1))
  g.setIndex(idx)
  g.computeVertexNormals()
  g.computeBoundingSphere()
  return g
}

function pondGeometry() {
  const r = POND.hw + POND.bank
  const g = new CircleGeometry(r, 40, 0, Math.PI * 2)
  g.rotateX(-Math.PI / 2)
  g.translate(LANDMARKS.pond[0], POND.surface, LANDMARKS.pond[1])
  const p = g.getAttribute('position')
  const flow = new Float32Array(p.count * 2)
  const edge = new Float32Array(p.count)
  for (let i = 0; i < p.count; i++) {
    const dx = p.getX(i) - LANDMARKS.pond[0]
    const dz = p.getZ(i) - LANDMARKS.pond[1]
    const d = Math.hypot(dx, dz)
    // the falls stir it from the north and it drains out to the south-east
    flow[i * 2] = 0.15
    flow[i * 2 + 1] = 0.25
    edge[i] = d / POND.shore
  }
  g.setAttribute('aFlow', new BufferAttribute(flow, 2))
  g.setAttribute('aEdge', new BufferAttribute(edge, 1))
  return g
}

function waterMaterial() {
  const m = new MeshStandardMaterial({
    color: new Color('#141a29'),
    roughness: 0.12,
    metalness: 0.1,
    transparent: true,
    opacity: 0.9,
    depthWrite: false,
  })
  const uTime = { value: 0 }
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = uTime
    sh.vertexShader = sh.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nattribute vec2 aFlow;\nattribute float aEdge;\nvarying vec2 vFlow;\nvarying float vEdge;\nvarying vec2 vW;',
      )
      .replace(
        '#include <worldpos_vertex>',
        '#include <worldpos_vertex>\nvFlow = aFlow; vEdge = aEdge; vW = (modelMatrix * vec4(transformed, 1.0)).xz;',
      )
    sh.fragmentShader = sh.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `#include <common>
        uniform float uTime;
        varying vec2 vFlow;
        varying float vEdge;
        varying vec2 vW;
        float wh(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float wn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
          return mix(mix(wh(i),wh(i+vec2(1,0)),f.x), mix(wh(i+vec2(0,1)),wh(i+vec2(1,1)),f.x), f.y); }
        float ripples(vec2 p){
          vec2 f = vFlow * uTime;
          return wn(p * 1.3 - f * 1.4) * 0.5 + wn(p * 2.9 - f * 2.2 + 7.0) * 0.3 + wn(p * 6.0 - f * 3.0 + 3.0) * 0.2;
        }`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        /* glsl */ `#include <normal_fragment_maps>
        {
          float e = 0.12;
          float h0 = ripples(vW);
          vec2 g = vec2(ripples(vW + vec2(e, 0.0)) - h0, ripples(vW + vec2(0.0, e)) - h0) / e;
          vec3 pw = vec3(-g.x, 0.0, -g.y) * 0.22;
          normal = normalize(normal + (viewMatrix * vec4(pw, 0.0)).xyz);
        }`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        /* glsl */ `#include <emissivemap_fragment>
        {
          // foam where the water laps the shore and streaks of it riding the current
          float lap = smoothstep(0.72, 0.97, vEdge + (ripples(vW * 1.7) - 0.5) * 0.25);
          float streak = smoothstep(0.78, 0.92, ripples(vW * vec2(2.2, 2.2) + 11.0)) * 0.25;
          float foam = max(lap, streak) * (1.0 - smoothstep(1.02, 1.15, vEdge));
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.4, 0.4, 0.5), foam * 0.4);
          totalEmissiveRadiance += vec3(0.02, 0.02, 0.04) * foam;
          // deep water darkens toward the middle, shallows show the bed
          diffuseColor.a *= mix(0.95, 0.55, smoothstep(0.6, 1.0, vEdge));
        }`,
      )
  }
  m.customProgramCacheKey = () => 'mistfall-water'
  return { m, uTime }
}

export function Water() {
  const { river, pond, mat } = useMemo(() => ({ river: riverGeometry(), pond: pondGeometry(), mat: waterMaterial() }), [])
  useFrame((_, dt) => {
    mat.uTime.value += Math.min(dt, 0.05)
  })
  return (
    <>
      <mesh geometry={river} material={mat.m} renderOrder={1} receiveShadow />
      <mesh geometry={pond} material={mat.m} renderOrder={1} receiveShadow />
    </>
  )
}
