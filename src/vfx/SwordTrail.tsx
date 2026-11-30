/**
 * Sword trail: a ribbon through the last N blade positions (base -> tip), shown only inside
 * the attack's trail window. Additive, fades along its length and over time.
 */
import { useMemo } from 'react'
import { useFrame } from '@react-three/fiber'
import { AdditiveBlending, BufferAttribute, BufferGeometry, DoubleSide, ShaderMaterial, Vector3 } from 'three'
import { ATTACKS } from '../player/attacks'
import { combatState } from '../player/combatState'
import { weaponTips } from '../player/weaponState'

const N = 14

export function SwordTrail() {
  const { geo, mat, pts } = useMemo(() => {
    const g = new BufferGeometry()
    const pos = new Float32Array(N * 2 * 3)
    const age = new Float32Array(N * 2)
    const side = new Float32Array(N * 2)
    for (let i = 0; i < N; i++) {
      age[i * 2] = age[i * 2 + 1] = i / (N - 1)
      side[i * 2] = 0
      side[i * 2 + 1] = 1
    }
    const idx: number[] = []
    for (let i = 0; i < N - 1; i++) {
      const a = i * 2
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2)
    }
    g.setAttribute('position', new BufferAttribute(pos, 3))
    g.setAttribute('age', new BufferAttribute(age, 1))
    g.setAttribute('side', new BufferAttribute(side, 1))
    g.setIndex(idx)
    const m = new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      side: DoubleSide,
      uniforms: { uOpacity: { value: 0 }, uHeavy: { value: 0 } },
      vertexShader: /* glsl */ `
        attribute float age; attribute float side;
        varying float vAge; varying float vSide;
        void main(){ vAge = age; vSide = side; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }`,
      fragmentShader: /* glsl */ `
        uniform float uOpacity; uniform float uHeavy;
        varying float vAge; varying float vSide;
        void main(){
          float a = pow(1. - vAge, 1.6) * smoothstep(0., .55, vSide) * uOpacity;
          vec3 c = mix(vec3(.75,.85,1.), vec3(1.,.55,.25), uHeavy);
          gl_FragColor = vec4(c * (1.2 + vSide), a * .75);
        }`,
    })
    const p = Array.from({ length: N }, () => ({ tip: new Vector3(), base: new Vector3() }))
    return { geo: g, mat: m, pts: p }
  }, [])

  useFrame(() => {
    const id = combatState.attack
    const clip = id ? ATTACKS[id] : null
    const on = !!clip && weaponTips.valid && combatState.attackU >= clip.trailStart && combatState.attackU <= clip.trailEnd
    const target = on ? 1 : 0
    const u = mat.uniforms.uOpacity!
    u.value += (target - u.value) * (on ? 0.6 : 0.25)
    mat.uniforms.uHeavy!.value = clip?.heavy ? 1 : 0
    // shift history
    for (let i = N - 1; i > 0; i--) {
      pts[i]!.tip.copy(pts[i - 1]!.tip)
      pts[i]!.base.copy(pts[i - 1]!.base)
    }
    pts[0]!.tip.copy(weaponTips.tip)
    pts[0]!.base.copy(weaponTips.base)
    if (!on && u.value < 0.02) {
      for (const p of pts) {
        p.tip.copy(weaponTips.tip)
        p.base.copy(weaponTips.base)
      }
    }
    const pos = geo.getAttribute('position') as BufferAttribute
    for (let i = 0; i < N; i++) {
      pos.setXYZ(i * 2, pts[i]!.base.x, pts[i]!.base.y, pts[i]!.base.z)
      pos.setXYZ(i * 2 + 1, pts[i]!.tip.x, pts[i]!.tip.y, pts[i]!.tip.z)
    }
    pos.needsUpdate = true
  }, -5)

  return <mesh geometry={geo} material={mat} frustumCulled={false} renderOrder={10} />
}
