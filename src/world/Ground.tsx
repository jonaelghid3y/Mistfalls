/**
 * Village ground: one big plane that blends three Poly Haven CC0 surfaces (cobblestone
 * streets, mossy cobbles at the worn edges, forest dirt everywhere else) through a painted
 * mask. World-space UVs keep the texel density the same everywhere.
 */
import { useMemo } from 'react'
import { useTexture } from '@react-three/drei'
import { CuboidCollider, RigidBody } from '@react-three/rapier'
import {
  CanvasTexture,
  LinearFilter,
  MeshStandardMaterial,
  RepeatWrapping,
  SRGBColorSpace,
  type Texture,
} from 'three'
import { pub } from '../core/paths'

const T = pub('/assets/textures/ground/')
export const GROUND_SIZE = 90

export interface StreetShape {
  /** Polyline of street centre points (x, z), metres. */
  path?: Array<[number, number]>
  width?: number
  /** Or a round plaza. */
  circle?: [number, number, number]
}

function paintMask(shapes: StreetShape[]): Texture {
  const px = 1024
  const c = document.createElement('canvas')
  c.width = c.height = px
  const g = c.getContext('2d')!
  const toPx = (v: number) => ((v + GROUND_SIZE / 2) / GROUND_SIZE) * px
  const m = px / GROUND_SIZE
  g.fillStyle = '#000'
  g.fillRect(0, 0, px, px)
  g.lineCap = 'round'
  g.lineJoin = 'round'
  // G: mossy worn band (wider, soft)
  g.filter = 'blur(10px)'
  g.strokeStyle = g.fillStyle = '#0f0'
  for (const s of shapes) drawShape(g, s, toPx, m, 2.6)
  // R: clean cobbles
  g.filter = 'blur(4px)'
  g.globalCompositeOperation = 'lighter'
  g.strokeStyle = g.fillStyle = '#f00'
  for (const s of shapes) drawShape(g, s, toPx, m, 0)
  g.globalCompositeOperation = 'source-over'
  g.filter = 'none'
  const t = new CanvasTexture(c)
  t.minFilter = LinearFilter
  t.magFilter = LinearFilter
  t.generateMipmaps = false
  return t
}

function drawShape(
  g: CanvasRenderingContext2D,
  s: StreetShape,
  toPx: (v: number) => number,
  m: number,
  grow: number,
) {
  if (s.path) {
    g.lineWidth = ((s.width ?? 4) + grow) * m
    g.beginPath()
    s.path.forEach(([x, z], i) => (i ? g.lineTo(toPx(x), toPx(z)) : g.moveTo(toPx(x), toPx(z))))
    g.stroke()
  }
  if (s.circle) {
    const [x, z, r] = s.circle
    g.beginPath()
    g.arc(toPx(x), toPx(z), (r + grow / 2) * m, 0, Math.PI * 2)
    g.fill()
  }
}

export function Ground({ streets }: { streets: StreetShape[] }) {
  const tex = useTexture({
    cobD: T + 'cobblestone_floor_08_diff.webp',
    cobN: T + 'cobblestone_floor_08_nor_gl.webp',
    cobR: T + 'cobblestone_floor_08_rough.webp',
    mosD: T + 'mossy_cobblestone_diff.webp',
    mosN: T + 'mossy_cobblestone_nor_gl.webp',
    mosR: T + 'mossy_cobblestone_rough.webp',
    dirD: T + 'forest_ground_04_diff.webp',
    dirN: T + 'forest_ground_04_nor_gl.webp',
    dirR: T + 'forest_ground_04_rough.webp',
  })

  const material = useMemo(() => {
    for (const [k, t] of Object.entries(tex)) {
      t.wrapS = t.wrapT = RepeatWrapping
      t.anisotropy = 8
      if (k.endsWith('D')) t.colorSpace = SRGBColorSpace
    }
    const mask = paintMask(streets)
    const mat = new MeshStandardMaterial({ map: tex.cobD, normalMap: tex.cobN, roughnessMap: tex.cobR, roughness: 1 })
    mat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, {
        uMask: { value: mask },
        uMosD: { value: tex.mosD },
        uMosN: { value: tex.mosN },
        uMosR: { value: tex.mosR },
        uDirD: { value: tex.dirD },
        uDirN: { value: tex.dirN },
        uDirR: { value: tex.dirR },
        uSize: { value: GROUND_SIZE },
      })
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec2 vWXZ;')
        .replace(
          '#include <worldpos_vertex>',
          '#include <worldpos_vertex>\nvWXZ = (modelMatrix * vec4(transformed, 1.0)).xz;',
        )
      sh.fragmentShader = sh.fragmentShader
        .replace(
          '#include <common>',
          /* glsl */ `#include <common>
          varying vec2 vWXZ;
          uniform sampler2D uMask, uMosD, uMosN, uMosR, uDirD, uDirN, uDirR;
          uniform float uSize;
          vec3 gW; // weights: cobble, moss, dirt
          vec2 gUv;
          float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
          float vnoise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
            return mix(mix(hash(i),hash(i+vec2(1,0)),f.x), mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x), f.y); }`,
        )
        .replace(
          '#include <map_fragment>',
          /* glsl */ `
          {
            vec2 muv = vec2(0.5 + vWXZ.x / uSize, 0.5 - vWXZ.y / uSize); // canvas row 0 = -Z (flipY)
            vec3 mk = texture2D(uMask, muv).rgb;
            float n = vnoise(vWXZ * 0.45) * 0.6 + vnoise(vWXZ * 1.7) * 0.4;
            float cob = smoothstep(0.35, 0.65, mk.r + (n - 0.5) * 0.5);
            float mos = smoothstep(0.2, 0.6, mk.g + (n - 0.5) * 0.6) * (1.0 - cob);
            // a little moss creeps into the streets too
            float creep = smoothstep(0.62, 0.8, n) * cob * 0.7;
            cob -= creep; mos += creep;
            gW = vec3(cob, mos, max(0.0, 1.0 - cob - mos));
            gUv = vWXZ / 2.2; // ~2.2 m per tile
          }
          vec4 sampledDiffuseColor = texture2D(map, gUv) * gW.x + texture2D(uMosD, gUv) * gW.y + texture2D(uDirD, gUv * 0.8) * gW.z;
          diffuseColor *= sampledDiffuseColor;`,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          /* glsl */ `float roughnessFactor = roughness * (texture2D(roughnessMap, gUv).g * gW.x + texture2D(uMosR, gUv).g * gW.y + texture2D(uDirR, gUv * 0.8).g * gW.z);`,
        )
        .replace(
          '#include <normal_fragment_maps>',
          /* glsl */ `
          vec3 mapN = (texture2D(normalMap, gUv).xyz * gW.x + texture2D(uMosN, gUv).xyz * gW.y + texture2D(uDirN, gUv * 0.8).xyz * gW.z) * 2.0 - 1.0;
          mapN.y = -mapN.y; // plane v runs toward -Z, world uv toward +Z
          mapN.xy *= normalScale;
          normal = normalize(tbn * mapN);`,
        )
    }
    mat.customProgramCacheKey = () => 'village-ground'
    return mat
  }, [tex, streets])

  return (
    <RigidBody type="fixed" colliders={false}>
      <CuboidCollider args={[GROUND_SIZE / 2, 0.5, GROUND_SIZE / 2]} position={[0, -0.5, 0]} />
      <mesh rotation-x={-Math.PI / 2} receiveShadow material={material}>
        <planeGeometry args={[GROUND_SIZE, GROUND_SIZE, 1, 1]} />
      </mesh>
    </RigidBody>
  )
}
