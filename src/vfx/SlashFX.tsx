/**
 * Anime-style cut lines: a razor-thin white core with a violet glow that flashes, thickens
 * and fades. Used by the iaido dash, blink strikes and delayed cuts (`slashLine` events).
 * One dynamic mesh of camera-facing ribbons; additive, so it blooms.
 */
import { useEffect, useMemo } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  DynamicDrawUsage,
  Mesh,
  ShaderMaterial,
  Vector3,
} from 'three'
import { events } from '../core/events'
import { gameLoop } from '../core/loop'

const MAX = 32

interface Line {
  a: Vector3
  b: Vector3
  width: number
  life: number
  max: number
  alive: boolean
}

const VERT = /* glsl */ `
  attribute vec2 aUv;
  attribute float aFade;
  varying vec2 vUv;
  varying float vFade;
  void main() {
    vUv = aUv;
    vFade = aFade;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`
const FRAG = /* glsl */ `
  varying vec2 vUv;
  varying float vFade;
  void main() {
    float d = abs(vUv.y - 0.5) * 2.0;           // 0 centre .. 1 edge
    float ends = smoothstep(0.0, 0.08, vUv.x) * smoothstep(1.0, 0.85, vUv.x);
    float core = smoothstep(0.12, 0.0, d);
    float glow = pow(1.0 - d, 3.0);
    vec3 col = vec3(1.0) * core * 4.0 + vec3(0.55, 0.45, 1.0) * glow * 1.6;
    float a = (core + glow * 0.6) * ends * vFade;
    if (a < 0.003) discard;
    gl_FragColor = vec4(col * a, a);
  }
`

export function SlashFX() {
  const camera = useThree((s) => s.camera)
  const lines = useMemo<Line[]>(
    () =>
      Array.from({ length: MAX }, () => ({ a: new Vector3(), b: new Vector3(), width: 1, life: 0, max: 1, alive: false })),
    [],
  )
  const mesh = useMemo(() => {
    const g = new BufferGeometry()
    const pos = new BufferAttribute(new Float32Array(MAX * 4 * 3), 3).setUsage(DynamicDrawUsage)
    const uv = new BufferAttribute(new Float32Array(MAX * 4 * 2), 2)
    const fade = new BufferAttribute(new Float32Array(MAX * 4), 1).setUsage(DynamicDrawUsage)
    const idx: number[] = []
    for (let i = 0; i < MAX; i++) {
      uv.setXY(i * 4, 0, 0)
      uv.setXY(i * 4 + 1, 1, 0)
      uv.setXY(i * 4 + 2, 1, 1)
      uv.setXY(i * 4 + 3, 0, 1)
      idx.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3)
    }
    g.setAttribute('position', pos)
    g.setAttribute('aUv', uv)
    g.setAttribute('aFade', fade)
    g.setIndex(idx)
    const m = new Mesh(
      g,
      new ShaderMaterial({
        vertexShader: VERT,
        fragmentShader: FRAG,
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
      }),
    )
    m.frustumCulled = false
    m.renderOrder = 10
    return m
  }, [])

  useEffect(
    () =>
      events.on('slashLine', (e) => {
        const l = lines.find((x) => !x.alive) ?? lines[0]!
        l.a.set(e.from.x, e.from.y, e.from.z)
        l.b.set(e.to.x, e.to.y, e.to.z)
        l.width = e.width
        l.max = l.life = e.life
        l.alive = true
      }),
    [lines],
  )

  const t = useMemo(() => ({ d: new Vector3(), v: new Vector3(), s: new Vector3(), m: new Vector3() }), [])
  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05) * gameLoop.timeScale
    const pos = mesh.geometry.getAttribute('position') as BufferAttribute
    const fade = mesh.geometry.getAttribute('aFade') as BufferAttribute
    for (let i = 0; i < MAX; i++) {
      const l = lines[i]!
      if (l.alive) {
        l.life -= dt
        if (l.life <= 0) l.alive = false
      }
      if (!l.alive) {
        for (let k = 0; k < 4; k++) fade.setX(i * 4 + k, 0)
        continue
      }
      const age = 1 - l.life / l.max // 0 -> 1
      // flash in thin, swell, then thin out as it fades
      const w = l.width * (0.04 + 0.22 * Math.sin(Math.min(1, age * 1.4) * Math.PI)) + 0.015
      const f = age < 0.06 ? age / 0.06 : Math.pow(1 - age, 1.4)
      t.d.subVectors(l.b, l.a)
      t.m.addVectors(l.a, l.b).multiplyScalar(0.5)
      t.v.subVectors(camera.position, t.m)
      t.s.crossVectors(t.d, t.v).normalize().multiplyScalar(w)
      // a touch of overshoot past both ends
      const ext = t.d.clone().multiplyScalar(0.06)
      pos.setXYZ(i * 4, l.a.x - ext.x - t.s.x, l.a.y - ext.y - t.s.y, l.a.z - ext.z - t.s.z)
      pos.setXYZ(i * 4 + 1, l.b.x + ext.x - t.s.x, l.b.y + ext.y - t.s.y, l.b.z + ext.z - t.s.z)
      pos.setXYZ(i * 4 + 2, l.b.x + ext.x + t.s.x, l.b.y + ext.y + t.s.y, l.b.z + ext.z + t.s.z)
      pos.setXYZ(i * 4 + 3, l.a.x - ext.x + t.s.x, l.a.y - ext.y + t.s.y, l.a.z - ext.z + t.s.z)
      for (let k = 0; k < 4; k++) fade.setX(i * 4 + k, f)
    }
    pos.needsUpdate = true
    fade.needsUpdate = true
  })

  return <primitive object={mesh} />
}
