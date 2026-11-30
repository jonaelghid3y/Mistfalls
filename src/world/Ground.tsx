/**
 * Village ground: one big plane that blends three Poly Haven CC0 surfaces (cobblestone
 * streets, mossy cobbles at the worn edges, forest dirt everywhere else) through a painted
 * mask. World-space UVs keep the texel density the same everywhere.
 */
import { useMemo } from 'react'
import { useTexture } from '@react-three/drei'
import { RigidBody, TrimeshCollider, useRapier } from '@react-three/rapier'
import {
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  LinearFilter,
  MeshStandardMaterial,
  RepeatWrapping,
  SRGBColorSpace,
  type Texture,
  Vector2,
} from 'three'
import { pub } from '../core/paths'
import { BOUNDS, CLEARINGS, terrainHeight, type StreetShape } from './level'

const T = pub('/assets/textures/ground/')
const W = BOUNDS.x1 - BOUNDS.x0
const D = BOUNDS.z1 - BOUNDS.z0
/** Metres per terrain grid cell. */
const CELL = 1

export type { StreetShape }

let maskCache: Texture | undefined

function paintMask(streets: StreetShape[], trails: StreetShape[]): Texture {
  const ppm = 10 // mask pixels per metre
  const c = document.createElement('canvas')
  c.width = W * ppm
  c.height = D * ppm
  const g = c.getContext('2d')!
  const toX = (v: number) => (v - BOUNDS.x0) * ppm
  const toZ = (v: number) => (v - BOUNDS.z0) * ppm
  g.fillStyle = '#000'
  g.fillRect(0, 0, c.width, c.height)
  g.lineCap = 'round'
  g.lineJoin = 'round'
  g.globalCompositeOperation = 'lighter'
  // B: packed earth of the forest trails, soft edges
  g.filter = 'blur(9px)'
  g.strokeStyle = g.fillStyle = '#00f'
  for (const s of trails) drawShape(g, s, toX, toZ, ppm, 0.6)
  for (const [x, z, r] of CLEARINGS) {
    g.beginPath()
    g.arc(toX(x), toZ(z), r * 0.8 * ppm, 0, Math.PI * 2)
    g.fill()
  }
  // G: mossy worn band (wider, soft)
  g.filter = 'blur(9px)'
  g.strokeStyle = g.fillStyle = '#0f0'
  for (const s of streets) drawShape(g, s, toX, toZ, ppm, 2.6)
  // R: clean cobbles
  g.filter = 'blur(4px)'
  g.strokeStyle = g.fillStyle = '#f00'
  for (const s of streets) drawShape(g, s, toX, toZ, ppm, 0)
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
  toX: (v: number) => number,
  toZ: (v: number) => number,
  m: number,
  grow: number,
) {
  if (s.path) {
    g.lineWidth = ((s.width ?? 4) + grow) * m
    g.beginPath()
    s.path.forEach(([x, z], i) => (i ? g.lineTo(toX(x), toZ(z)) : g.moveTo(toX(x), toZ(z))))
    g.stroke()
  }
  if (s.circle) {
    const [x, z, r] = s.circle
    g.beginPath()
    g.arc(toX(x), toZ(z), (r + grow / 2) * m, 0, Math.PI * 2)
    g.fill()
  }
}

let terrainCache: ReturnType<typeof buildTerrain> | undefined
/** Built once: React may render this many times before it commits (suspense retries). */
const getTerrain = () => (terrainCache ??= buildTerrain())

/** The terrain as a grid in world space (no transform), shared by the mesh and the collider. */
function buildTerrain() {
  const nx = Math.round(W / CELL)
  const nz = Math.round(D / CELL)
  const pos = new Float32Array((nx + 1) * (nz + 1) * 3)
  const uv = new Float32Array((nx + 1) * (nz + 1) * 2)
  for (let j = 0; j <= nz; j++)
    for (let i = 0; i <= nx; i++) {
      const k = j * (nx + 1) + i
      const x = BOUNDS.x0 + i * CELL
      const z = BOUNDS.z0 + j * CELL
      pos[k * 3] = x
      pos[k * 3 + 1] = terrainHeight(x, z)
      pos[k * 3 + 2] = z
      // same orientation as the old rotated plane: v runs toward -Z
      uv[k * 2] = i / nx
      uv[k * 2 + 1] = 1 - j / nz
    }
  const idx = new Uint32Array(nx * nz * 6)
  let n = 0
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      const a = j * (nx + 1) + i
      const b = a + 1
      const c = a + nx + 1
      const d = c + 1
      idx[n++] = a
      idx[n++] = c
      idx[n++] = b
      idx[n++] = b
      idx[n++] = c
      idx[n++] = d
    }
  const geo = new BufferGeometry()
  geo.setAttribute('position', new BufferAttribute(pos, 3))
  geo.setAttribute('uv', new BufferAttribute(uv, 2))
  geo.setIndex(new BufferAttribute(idx, 1))
  geo.computeVertexNormals()
  geo.computeBoundingSphere()
  return { geo, pos, idx }
}

export function Ground({ streets, trails }: { streets: StreetShape[]; trails: StreetShape[] }) {
  const terrain = getTerrain()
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
    const mask = (maskCache ??= paintMask(streets, trails))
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
        uMin: { value: new Vector2(BOUNDS.x0, BOUNDS.z0) },
        uSize: { value: new Vector2(W, D) },
      })
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec2 vWXZ;\nvarying float vWY;\nvarying float vUpN;')
        .replace(
          '#include <worldpos_vertex>',
          '#include <worldpos_vertex>\nvWXZ = (modelMatrix * vec4(transformed, 1.0)).xz;\nvWY = (modelMatrix * vec4(transformed, 1.0)).y;\nvUpN = normalize(mat3(modelMatrix) * objectNormal).y;',
        )
      sh.fragmentShader = sh.fragmentShader
        .replace(
          '#include <common>',
          /* glsl */ `#include <common>
          varying vec2 vWXZ;
          varying float vWY;
          varying float vUpN;
          uniform sampler2D uMask, uMosD, uMosN, uMosR, uDirD, uDirN, uDirR;
          uniform vec2 uMin, uSize;
          vec3 gW; // weights: cobble, moss, dirt
          vec3 gMk; float gN;
          vec2 gUv;
          float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
          float vnoise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
            return mix(mix(hash(i),hash(i+vec2(1,0)),f.x), mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x), f.y); }`,
        )
        .replace(
          '#include <map_fragment>',
          /* glsl */ `
          {
            vec2 muv = vec2((vWXZ.x - uMin.x) / uSize.x, 1.0 - (vWXZ.y - uMin.y) / uSize.y); // canvas row 0 = -Z (flipY)
            vec3 mk = texture2D(uMask, muv).rgb;
            float n = vnoise(vWXZ * 0.45) * 0.6 + vnoise(vWXZ * 1.7) * 0.4;
            float cob = smoothstep(0.35, 0.65, mk.r + (n - 0.5) * 0.5);
            float mos = smoothstep(0.2, 0.6, mk.g + (n - 0.5) * 0.6) * (1.0 - cob);
            // a little moss creeps into the streets too
            float creep = smoothstep(0.62, 0.8, n) * cob * 0.7;
            cob -= creep; mos += creep;
            gW = vec3(cob, mos, max(0.0, 1.0 - cob - mos));
            gUv = vWXZ / 2.2; // ~2.2 m per tile
            gMk = mk; gN = n;
          }
          vec4 sampledDiffuseColor = texture2D(map, gUv) * gW.x + texture2D(uMosD, gUv) * gW.y + texture2D(uDirD, gUv * 0.8) * gW.z;
          {
            float nn = vnoise(vWXZ * 0.3);
            // trails: packed, paler earth with moss creeping in at the edges
            float trail = smoothstep(0.25, 0.7, gMk.b + (gN - 0.5) * 0.5) * gW.z;
            sampledDiffuseColor.rgb = mix(sampledDiffuseColor.rgb, mix(sampledDiffuseColor.rgb * vec3(1.45, 1.32, 1.2), texture2D(uMosD, gUv).rgb, 0.25), trail);
            // the forest floor away from paths is darker, damp, with leaf-litter patches
            sampledDiffuseColor.rgb *= mix(vec3(1.0), (0.55 + 0.2 * nn) * vec3(0.82, 0.84, 1.0), gW.z * (1.0 - trail));
            // bare rock on steep faces (the north cliff), streaked and cold
            float rock = smoothstep(0.82, 0.55, vUpN);
            vec3 rockCol = vec3(0.30, 0.29, 0.33) * (0.65 + 0.5 * vnoise(vec2(vWXZ.x * 0.8, vWY * 3.0))) ;
            sampledDiffuseColor.rgb = mix(sampledDiffuseColor.rgb, rockCol, rock);
            // grade toward the kit's cold dusk palette (Tripo models are blue-violet): the raw
            // forest-floor photo is warm orange, so pull its saturation down and tint it cool
            {
              float l = dot(sampledDiffuseColor.rgb, vec3(0.3, 0.55, 0.15));
              vec3 cool = l * vec3(0.78, 0.76, 0.98);
              sampledDiffuseColor.rgb = mix(sampledDiffuseColor.rgb, cool, 0.35 + 0.35 * gW.z);
            }
            // wet dark mud below the waterline
            float mud = smoothstep(-0.05, -0.45, vWY);
            sampledDiffuseColor.rgb = mix(sampledDiffuseColor.rgb, sampledDiffuseColor.rgb * vec3(0.32, 0.3, 0.3), mud);
          }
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
  }, [tex, streets, trails])

  return <mesh receiveShadow material={material} geometry={terrain.geo} />
}

/** The terrain's collision, kept outside the textured mesh's Suspense so the floor exists
 * from the first physics step even while the ground textures are still decoding. */
export function GroundCollider() {
  const terrain = getTerrain()
  const { world, rapier } = useRapier()
  // dev aid: headless tests raycast the level
  if (import.meta.env.DEV) Object.assign(window, { __world: world, __rapier: rapier })
  return (
    <RigidBody type="fixed" colliders={false}>
      <TrimeshCollider args={[terrain.pos, terrain.idx]} />
    </RigidBody>
  )
}
