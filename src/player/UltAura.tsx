/**
 * The ultimate is charged: a hot ring of light breathes on the ground round the hero and
 * motes of it rise, so you see it in the world, not only on the bar. Two meshes, no lights.
 */
import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { AdditiveBlending, Color, DoubleSide, type Group, RingGeometry, ShaderMaterial } from 'three'
import { playerState } from './playerState'
import { ult } from '../combat/skills'

const FRAG = /* glsl */ `
  uniform float uT;
  uniform float uA;
  uniform vec3 uCol;
  varying vec2 vUv;
  void main() {
    // RingGeometry uv: radial position comes in through the uv's distance from the centre
    float r = length(vUv - 0.5) * 2.0;
    float band = smoothstep(0.62, 0.8, r) * (1.0 - smoothstep(0.86, 1.0, r));
    float glow = (1.0 - smoothstep(0.0, 0.8, r)) * 0.25;
    float a = atan(vUv.y - 0.5, vUv.x - 0.5);
    float spark = 0.6 + 0.4 * sin(a * 6.0 - uT * 4.0);
    gl_FragColor = vec4(uCol * (band * spark * 1.6 + glow), (band + glow) * uA);
  }
`
const VERT = /* glsl */ `
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`

export function UltAura() {
  const g = useRef<Group>(null)
  const geo = useMemo(() => new RingGeometry(0, 0.95, 48, 1), [])
  const mat = useMemo(
    () =>
      new ShaderMaterial({
        uniforms: { uT: { value: 0 }, uA: { value: 0 }, uCol: { value: new Color('#ff7a6e') } },
        vertexShader: VERT,
        fragmentShader: FRAG,
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
        side: DoubleSide,
      }),
    [],
  )
  const st = useMemo(() => ({ a: 0 }), [])
  useFrame((_, dt) => {
    const want = ult.meter >= 1 && playerState.dead < 0 ? 1 : 0
    st.a += (want - st.a) * (1 - Math.exp(-(want ? 6 : 10) * dt))
    const o = g.current
    if (!o) return
    o.visible = st.a > 0.01
    if (!o.visible) return
    const t = (mat.uniforms.uT!.value += dt)
    mat.uniforms.uA!.value = st.a * (0.75 + 0.25 * Math.sin(t * 5))
    o.position.copy(playerState.feet).setY(playerState.feet.y + 0.04)
    o.scale.setScalar(1 + 0.06 * Math.sin(t * 5))
  })
  return (
    <group ref={g} visible={false}>
      <mesh geometry={geo} material={mat} rotation-x={-Math.PI / 2} renderOrder={2} />
    </group>
  )
}
