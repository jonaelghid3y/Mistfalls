/**
 * The forest that walls the level in: the Tripo tree kit (fir, oak, dead tree, birch) with
 * wind sway and distance LOD, plus code-built boulders. Thick right at the path edges so the
 * boundary always looks like a reason, thinner further in where the fog takes over.
 *
 * The walls themselves are one smooth invisible curtain traced along the edge of the walkable
 * field (marching squares), so you slide along them instead of catching on corners.
 */
import { useFrame } from '@react-three/fiber'
import { RigidBody, TrimeshCollider } from '@react-three/rapier'
import { useMemo } from 'react'
import { useThree } from '@react-three/fiber'
import {
  Frustum,
  Sphere,
  BufferGeometry,
  Color,
  DodecahedronGeometry,
  Float32BufferAttribute,
  InstancedMesh,
  Matrix4,
  MeshBasicMaterial,
  MeshDepthMaterial,
  RGBADepthPacking,
  MeshStandardMaterial,
  Object3D,
  PlaneGeometry,
  SRGBColorSpace,
  TextureLoader,
  Quaternion,
  Vector3,
} from 'three'
import { WALL_GROUPS } from './groups'
import { pub } from '../core/paths'
import { KITS, addWindowGlow, useKit } from './kit'
import { BOUNDS, BRIDGE, JETTY, LANDMARKS, cliffZ, inWater, onDeck, rng, terrainHeight, walkDist, riverAt } from './level'
import { MOON_OFFSET, SHADOW_ONLY_LAYER } from './Atmosphere'
import { playerState } from '../player/playerState'

type Kind = 'fir' | 'oak' | 'dead' | 'birch' | 'willow' | 'rock'
/** Tripo tree kit piece per kind. */
const PIECE: Record<Exclude<Kind, 'rock'>, string> = { fir: 'fir', oak: 'oak', dead: 'dead_tree', birch: 'birch', willow: 'willow' }
/** Height in metres the tree is scaled to (before the per-tree variation). */
const HEIGHT: Record<Exclude<Kind, 'rock'>, number> = { fir: 10.5, oak: 8, dead: 8.5, birch: 9, willow: 7 }

function tint(g: BufferGeometry, c: string, vary = 0, seed = 1) {
  const geo = g.index ? g.toNonIndexed() : g
  const col = new Color(c)
  const r = rng(seed)
  const n = geo.getAttribute('position').count
  const arr = new Float32Array(n * 3)
  for (let i = 0; i < n; i += 3) {
    const k = 1 + (r() - 0.5) * vary
    for (let j = 0; j < 3 && i + j < n; j++) {
      arr[(i + j) * 3] = col.r * k
      arr[(i + j) * 3 + 1] = col.g * k
      arr[(i + j) * 3 + 2] = col.b * k
    }
  }
  geo.setAttribute('color', new Float32BufferAttribute(arr, 3))
  geo.deleteAttribute('uv')
  return geo
}

/** A low mossy boulder (code-built). */
function rockGeometry() {
  const g = tint(new DodecahedronGeometry(0.8, 0).scale(1.3, 0.75, 1).translate(0, 0.25, 0), '#3a3840', 0.35, 31)
  g.computeVertexNormals()
  g.computeBoundingSphere()
  return g
}

interface Placed {
  kind: Kind
  x: number
  y: number
  z: number
  rot: number
  s: number
}

/** Grid of 1 m cells: which sit right on the edge of the walkable field (they become walls). */
function edgeCells() {
  const x0 = BOUNDS.x0
  const z0 = BOUNDS.z0
  const nx = BOUNDS.x1 - BOUNDS.x0
  const nz = BOUNDS.z1 - BOUNDS.z0
  const walk = new Uint8Array(nx * nz)
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) walk[j * nx + i] = walkDist(x0 + i + 0.5, z0 + j + 0.5) < 0 ? 1 : 0
  const wall = new Uint8Array(nx * nz)
  for (let j = 1; j < nz - 1; j++)
    for (let i = 1; i < nx - 1; i++) {
      if (walk[j * nx + i]) continue
      let near = 0
      for (let dj = -1; dj <= 1 && !near; dj++) for (let di = -1; di <= 1; di++) if (walk[(j + dj) * nx + i + di]) near = 1
      wall[j * nx + i] = near
    }
  // merge each row into runs: far fewer colliders
  const boxes: Array<{ x: number; z: number; hx: number }> = []
  for (let j = 0; j < nz; j++) {
    let i = 0
    while (i < nx) {
      if (!wall[j * nx + i]) {
        i++
        continue
      }
      const a = i
      while (i < nx && wall[j * nx + i]) i++
      boxes.push({ x: x0 + (a + i) / 2, z: z0 + j + 0.5, hx: (i - a) / 2 })
    }
  }
  return { boxes, wall, nx, nz }
}

const nearDeck = (x: number, z: number, m: number) =>
  [JETTY, BRIDGE].some((r) => x > r.x0 - m && x < r.x1 + m && z > r.z0 - m && z < r.z1 + m)

function scatterTrees(wall: Uint8Array, nx: number): Placed[] {
  const r = rng(91)
  const out: Placed[] = []
  const pick = (x: number, z: number): Kind => {
    // Kråkstigen and the churchyard: dead wood. Near the falls: more broadleaves
    const crow = z < -28 && z > -52 && x > -40 && x < 14
    const u = r()
    // a living, enchanted wood: only the odd dead tree, a few more along Kråkstigen
    if (crow) return u < 0.2 ? 'dead' : u < 0.8 ? 'fir' : u < 0.9 ? 'birch' : 'oak'
    if (x < -38 && z < -15) return u < 0.6 ? 'fir' : u < 0.8 ? 'oak' : u < 0.97 ? 'birch' : 'dead'
    return u < 0.78 ? 'fir' : u < 0.88 ? 'oak' : u < 0.98 ? 'birch' : 'dead'
  }
  const add = (x: number, z: number, edge: boolean) => {
    const wd = walkDist(x, z)
    if (wd < (edge ? 1.0 : 1.6)) return // trunks and crowns stay off the path
    if (onDeck(x, z) || inWater(x, z, 0.8)) return
    if (nearDeck(x, z, 2.5)) return
    const rv = riverAt(x, z)
    if (rv.d < rv.p.hw + rv.p.bank * 0.8) return
    const pd = Math.hypot(x - LANDMARKS.pond[0], z - LANDMARKS.pond[1])
    if (pd < 7.5) return
    // keep the cliff face itself bare, trees crown the top
    const up = cliffZ(x) - z
    if (up > -1.5 && up < 5) return
    // the far forest thins out (the fog covers it anyway)
    if (!edge && wd > 14 && r() < 0.45) return
    // purple weeping willows stand where you'll see them: by the paths and clearings
    // (not around the jetty, where the camera starts: the opening view stays open)
    const kind = wd > 4.5 && wd < 12 && !edge && Math.hypot(x + 13, z - 54) > 15 && r() < 0.32 ? 'willow' : pick(x, z)
    out.push({ kind, x, y: terrainHeight(x, z) - 0.25, z, rot: r() * Math.PI * 2, s: 0.8 + r() * 0.65 + (edge ? 0 : Math.min(0.35, wd * 0.02)) })
  }
  // a jittered grid fills the forest
  const SP = 3.4
  for (let z = BOUNDS.z0 + 1; z < BOUNDS.z1 - 1; z += SP)
    for (let x = BOUNDS.x0 + 1; x < BOUNDS.x1 - 1; x += SP) add(x + (r() - 0.5) * SP * 0.9, z + (r() - 0.5) * SP * 0.9, false)
  // plus a ragged line of trunks right along the walls
  for (let k = 0; k < wall.length; k++) {
    if (!wall[k] || r() > 0.16) continue
    const x = BOUNDS.x0 + (k % nx) + r()
    const z = BOUNDS.z0 + Math.floor(k / nx) + r()
    add(x, z, true)
  }
  // a few mossy boulders where the trees leave room
  for (let k = 0; k < wall.length; k++) {
    if (!wall[k] || r() > 0.025) continue
    const x = BOUNDS.x0 + (k % nx) + 0.5
    const z = BOUNDS.z0 + Math.floor(k / nx) + 0.5
    if (inWater(x, z, 0.3) || onDeck(x, z)) continue
    out.push({ kind: 'rock', x, y: terrainHeight(x, z), z, rot: r() * 6.28, s: 0.6 + r() * 0.9 })
  }
  return out
}

const WIND = /* glsl */ `
  {
    // sway grows with height; each tree gets its own phase from where it stands
    vec3 ip = vec3(instanceMatrix[3][0], 0.0, instanceMatrix[3][2]);
    float ph = ip.x * 0.37 + ip.z * 0.23;
    float k = pow(max(0.0, transformed.y / 0.55 - 0.2), 1.6);
    transformed.x += (sin(uTime * 0.9 + ph) * 0.6 + sin(uTime * 2.3 + ph * 1.7) * 0.25) * 0.012 * k;
    transformed.z += cos(uTime * 0.7 + ph * 1.3) * 0.008 * k;
  }`

/** The hero's chest, for the see-through cut in the trees between him and the camera. */
const uPlayer = { value: new Vector3() }

/** The kit's own material (same grading as the houses: rough, no metal, lantern glow) plus wind. */
function treeMaterial(base: MeshStandardMaterial, uTime: { value: number }, orbs = false) {
  const m = new MeshStandardMaterial().copy(base)
  addWindowGlow(
    m,
    (sh) => {
      sh.uniforms.uTime = uTime
      sh.uniforms.uPlayer = uPlayer
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float uTime;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + WIND)
        .replace('#include <common>', '#include <common>\nvarying vec3 vTreeW;')
        .replace(
          '#include <project_vertex>',
          '#include <project_vertex>\nvTreeW = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;',
        )
      // leaves turn a moonlit teal-lilac with a faint glow of their own: the woods are
      // enchanted, not dead (bark and trunks keep their colour)
      sh.fragmentShader = sh.fragmentShader.replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        {
          vec3 c = diffuseColor.rgb;
          float leaf = smoothstep(0.015, 0.08, c.g - max(c.r, c.b * 0.85));
          float l = dot(c, vec3(0.3, 0.59, 0.11));
          ${orbs
            ? '// the willows keep their purple: the one magic colour of the woods\n          vec3 magic = mix(vec3(0.42, 0.62, 0.78), vec3(0.66, 0.52, 0.86), smoothstep(0.35, 0.75, vTreeW.y / 9.0 + 0.2 * sin(vTreeW.x * 0.11 + vTreeW.z * 0.07)));'
            : `// the rest is a real night forest: deep moss green to cold teal, with stands of
          // turning amber here and there
          float n1 = 0.5 + 0.5 * sin(vTreeW.x * 0.13 + vTreeW.z * 0.09) * cos(vTreeW.z * 0.07 - vTreeW.x * 0.05);
          vec3 magic = mix(vec3(0.34, 0.6, 0.38), vec3(0.36, 0.62, 0.66), smoothstep(0.2, 0.8, n1 + vTreeW.y / 18.0));
          magic = mix(magic, vec3(0.86, 0.56, 0.26), smoothstep(0.78, 0.95, 0.5 + 0.5 * sin(vTreeW.x * 0.071 - vTreeW.z * 0.113)) * 0.8);`}
          diffuseColor.rgb = mix(c, l * magic * 1.6, leaf * 0.75);
          vLeaf = leaf;
        }`,
      ).replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vLeaf * diffuseColor.rgb * 0.3;')
        .replace('#include <common>', '#include <common>\nfloat vLeaf = 0.0;')
      // the willow's little light orbs (its brightest texels) glow
      if (orbs)
        sh.fragmentShader = sh.fragmentShader.replace(
          '#include <emissivemap_fragment>',
          '#include <emissivemap_fragment>\n{ float lum = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11)); totalEmissiveRadiance += vec3(1.0, 0.92, 1.0) * smoothstep(0.6, 0.85, lum) * 1.4 + diffuseColor.rgb * 0.12; }',
        )
      // trees right by the camera, and any branch between the camera and the hero, dissolve
      // (dithered), so the narrow forest paths never turn into a screen full of bark
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vTreeW;\nuniform vec3 uPlayer;').replace(
        '#include <clipping_planes_fragment>',
        `#include <clipping_planes_fragment>
        {
          float cd = distance(vTreeW, cameraPosition);
          float keep = smoothstep(3.0, 6.5, cd);
          vec3 cp = uPlayer - cameraPosition;
          float L = length(cp);
          vec3 dir = cp / max(L, 1e-3);
          float tp = dot(vTreeW - cameraPosition, dir);
          float rd = distance(vTreeW, cameraPosition + dir * clamp(tp, 0.0, L));
          // a soft tube round the line of sight, ending just short of the hero
          float inLine = (1.0 - smoothstep(1.4, 3.0, rd)) * (1.0 - smoothstep(L - 1.2, L - 0.4, tp));
          keep = min(keep, 1.0 - inLine * 0.92);
          float dith = fract(dot(floor(gl_FragCoord.xy), vec2(0.5, 0.25)) + fract(gl_FragCoord.y * 0.5) * 0.5);
          if (keep < 0.999 && dith > keep) discard;
        }`,
      )
    },
    orbs ? 'kit-glow-wind-orbs' : 'kit-glow-wind',
  )
  return m
}

/** Width/height of each kind's impostor picture (public/assets/textures/impostor_<kind>.png). */
const IMPOSTOR: Record<Exclude<Kind, 'rock'>, number> = { willow: 1.0098, fir: 0.522, oak: 0.622, birch: 0.6123, dead: 0.555 }

/**
 * Far trees are impostors: one quad per tree with a picture of the full-detail tree, turned
 * to face the camera about its trunk. A willow's hanging strands (and every tree's bark and
 * needles) can't be simplified far enough without turning to mush, but past NEAR in the
 * fog a picture is indistinguishable, and it costs two triangles.
 */
const BILLBOARD = /* glsl */ `vec3 ip = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
  float sc = length(vec3(instanceMatrix[0][0], instanceMatrix[0][1], instanceMatrix[0][2]));
  vec2 tc = normalize(cameraPosition.xz - ip.xz + 1e-4);
  vec3 world = ip + vec3(tc.y, 0.0, -tc.x) * transformed.x * sc + vec3(0.0, transformed.y * sc, 0.0);
  vec4 mvPosition = viewMatrix * vec4(world, 1.0);
  gl_Position = projectionMatrix * mvPosition;`

const MOON_XZ = new Vector3(MOON_OFFSET.x, 0, MOON_OFFSET.z).normalize()
const SHADOW_BILLBOARD = BILLBOARD.replace(
  'vec2 tc = normalize(cameraPosition.xz - ip.xz + 1e-4);',
  `vec2 tc = vec2(${MOON_XZ.x.toFixed(5)}, ${MOON_XZ.z.toFixed(5)});`,
)

function impostor(kind: Exclude<Kind, 'rock'>, heightUnits: number) {
  const tex = new TextureLoader().load(pub(`/assets/textures/impostor_${kind}.png`))
  tex.colorSpace = SRGBColorSpace
  tex.anisotropy = 4
  const h = heightUnits
  const geo = new PlaneGeometry(h * IMPOSTOR[kind], h).translate(0, h / 2, 0)
  const mat = new MeshBasicMaterial({ map: tex, alphaTest: 0.45 })
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <project_vertex>', BILLBOARD)
    // the same teal-lilac leaves as the lit trees, dimmed to the moonlit night; a willow's
    // little light orbs keep shining
    sh.fragmentShader = sh.fragmentShader.replace(
      '#include <map_fragment>',
      `#include <map_fragment>
      { vec3 c = diffuseColor.rgb;
        float leaf = smoothstep(0.015, 0.08, c.g - max(c.r, c.b * 0.85));
        float l = dot(c, vec3(0.3, 0.59, 0.11));
        c = mix(c, l * ${kind === 'willow' ? 'vec3(0.5, 0.56, 0.84)' : 'vec3(0.38, 0.62, 0.5)'} * 1.6, leaf * 0.75);
        diffuseColor.rgb = c * vec3(0.3, 0.3, 0.38) + ${kind === 'willow' ? 'vec3(1.0, 0.92, 1.0) * smoothstep(0.62, 0.85, l) * 1.2' : 'vec3(0.0)'}; }`,
    )
  }
  mat.customProgramCacheKey = () => 'impostor-' + kind
  // far trees cast shadows too (the picture's outline, turned to the light), so a tree's
  // shadow doesn't vanish as it switches from mesh to picture
  const depth = new MeshDepthMaterial({ depthPacking: RGBADepthPacking, map: tex, alphaTest: 0.45 })
  depth.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <project_vertex>', BILLBOARD)
  }
  depth.customProgramCacheKey = () => 'impostor-depth'
  // the shadow card: the same picture turned to face the moon, whatever the camera does, so
  // a tree's shadow keeps one steady shape from every angle and at every distance
  const shadowDepth = new MeshDepthMaterial({ depthPacking: RGBADepthPacking, map: tex, alphaTest: 0.45 })
  shadowDepth.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <project_vertex>', SHADOW_BILLBOARD)
  }
  shadowDepth.customProgramCacheKey = () => 'impostor-shadow-depth'
  return { geo, mat, depth, shadowDepth }
}

/**
 * The edge of the walkable field as a smooth wall: marching squares on walkDist at 0.5 m,
 * each contour segment becomes a 5 m tall quad of one trimesh. The old one-metre boxes made
 * a staircase on every diagonal edge that the hero (and zombies) snagged on.
 */
function wallMesh() {
  const C = 0.5
  const nx = Math.round((BOUNDS.x1 - BOUNDS.x0) / C) + 1
  const nz = Math.round((BOUNDS.z1 - BOUNDS.z0) / C) + 1
  const v = new Float32Array(nx * nz)
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) v[j * nx + i] = walkDist(BOUNDS.x0 + i * C, BOUNDS.z0 + j * C)
  const pos: number[] = []
  const idx: number[] = []
  const P = (i: number, j: number) => [BOUNDS.x0 + i * C, BOUNDS.z0 + j * C] as const
  const cross = (i0: number, j0: number, i1: number, j1: number): [number, number] => {
    const a = v[j0 * nx + i0]!
    const b = v[j1 * nx + i1]!
    const t = a / (a - b)
    const [ax, az] = P(i0, j0)
    const [bx, bz] = P(i1, j1)
    return [ax + (bx - ax) * t, az + (bz - az) * t]
  }
  const seg = (p: [number, number], q: [number, number]) => {
    const n = pos.length / 3
    const ya = terrainHeight(p[0], p[1])
    const yb = terrainHeight(q[0], q[1])
    pos.push(p[0], ya - 1, p[1], q[0], yb - 1, q[1], q[0], yb + 4, q[1], p[0], ya + 4, p[1])
    idx.push(n, n + 1, n + 2, n, n + 2, n + 3)
  }
  for (let j = 0; j < nz - 1; j++)
    for (let i = 0; i < nx - 1; i++) {
      // corners: 0 (i,j) 1 (i+1,j) 2 (i+1,j+1) 3 (i,j+1); inside = walkable
      const k =
        (v[j * nx + i]! < 0 ? 1 : 0) |
        (v[j * nx + i + 1]! < 0 ? 2 : 0) |
        (v[(j + 1) * nx + i + 1]! < 0 ? 4 : 0) |
        (v[(j + 1) * nx + i]! < 0 ? 8 : 0)
      if (k === 0 || k === 15) continue
      const e = [
        () => cross(i, j, i + 1, j),
        () => cross(i + 1, j, i + 1, j + 1),
        () => cross(i, j + 1, i + 1, j + 1),
        () => cross(i, j, i, j + 1),
      ]
      const pairs: Record<number, number[][]> = {
        1: [[0, 3]], 2: [[0, 1]], 3: [[1, 3]], 4: [[1, 2]], 5: [[0, 1], [2, 3]], 6: [[0, 2]], 7: [[2, 3]],
        8: [[2, 3]], 9: [[0, 2]], 10: [[0, 3], [1, 2]], 11: [[1, 2]], 12: [[1, 3]], 13: [[0, 1]], 14: [[0, 3]],
      }
      for (const [a, b] of pairs[k]!) seg(e[a!]!(), e[b!]!())
    }
  return { pos: new Float32Array(pos), idx: new Uint32Array(idx) }
}

let dataCache: { walls: ReturnType<typeof wallMesh>; trees: Placed[] } | undefined
/** Built once: React may render this many times before it commits (suspense retries). */
function forestData() {
  if (!dataCache) {
    const { wall, nx } = edgeCells()
    dataCache = { walls: wallMesh(), trees: scatterTrees(wall, nx) }
    if (import.meta.env.DEV) Object.assign(window, { __forest: dataCache })
  }
  return dataCache
}

/** The invisible walls along the walkable edge (no suspense: they must exist from the start). */
export function ForestWalls() {
  const { walls } = forestData()
  return (
    <RigidBody type="fixed" colliders={false}>
      <TrimeshCollider args={[walls.pos, walls.idx]} collisionGroups={WALL_GROUPS} />
    </RigidBody>
  )
}

/** Within this distance trees draw at full detail; beyond FAR they are left to the fog. */
const NEAR = 14
/** A tree that went detailed stays so until this much further out, so it can't flick back
 * and forth at the edge. */
const NEAR_HYST = 4
const FAR = 46
/** Trees within this of the hero cast shadow cards (covers the moon's shadow square). */
const SHADOW_R = 52

/** A placed tree's height in metres. */
const HEIGHT_OF = (set: KindSet, t: Placed) => set.height * t.s

interface KindSet {
  /** The kit piece's height times the kind's scale (metres at s = 1). */
  height: number
  list: Placed[]
  /** 1 while drawn as the full mesh (with hysteresis), per tree. */
  isNear: Uint8Array
  near: InstancedMesh
  far: InstancedMesh
  shadow: InstancedMesh
  scale: number
}

/**
 * The trees, drawn from the Tripo kit. Every few frames each tree is sorted into the near
 * (full mesh), far (simplified) or hidden set by its distance to the camera, so the GPU only
 * ever sees a few dozen detailed trees and a few hundred light ones.
 */
export function ForestTrees() {
  const kit = useKit(KITS.trees)
  const willowKit = useKit(KITS.willow)
  const camera = useThree((st) => st.camera)
  const { sets, rocks, uTime } = useMemo(() => {
    const { trees } = forestData()
    const uTime = { value: 0 }
    const sets: KindSet[] = []
    let mat: MeshStandardMaterial | null = null
    for (const kind of ['fir', 'oak', 'dead', 'birch', 'willow'] as const) {
      const piece = (kind === 'willow' ? willowKit : kit).get(PIECE[kind])
      if (!piece) continue
      const m = kind === 'willow' ? treeMaterial(piece.material as MeshStandardMaterial, uTime, true) : (mat ??= treeMaterial(piece.material as MeshStandardMaterial, uTime))
      const list = trees.filter((t) => t.kind === kind)
      const near = new InstancedMesh(piece.geometry, m, list.length)
      const imp = impostor(kind, piece.size.y)
      const far = new InstancedMesh(imp.geo, imp.mat, list.length)
      // every tree's shadow comes from its card on the shadow-only layer, near or far: the
      // shadow doesn't change shape (or blink) when the tree itself swaps mesh for picture
      const shadow = new InstancedMesh(imp.geo, imp.mat, list.length)
      shadow.customDepthMaterial = imp.shadowDepth
      shadow.castShadow = true
      shadow.layers.set(SHADOW_ONLY_LAYER)
      for (const m of [near, far, shadow]) {
        m.count = 0
        m.frustumCulled = false
        m.receiveShadow = true
      }
      sets.push({ height: HEIGHT[kind], list, isNear: new Uint8Array(list.length), near, far, shadow, scale: HEIGHT[kind] / piece.size.y })
    }
    // boulders stay simple code-built rocks
    const rockList = trees.filter((t) => t.kind === 'rock')
    const rocks = new InstancedMesh(rockGeometry(), new MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.95 }), rockList.length)
    const d = new Object3D()
    rockList.forEach((t, i) => {
      d.position.set(t.x, t.y, t.z)
      d.rotation.set(0, t.rot, 0)
      d.scale.setScalar(t.s)
      d.updateMatrix()
      rocks.setMatrixAt(i, d.matrix)
    })
    rocks.computeBoundingSphere()
    rocks.receiveShadow = true
    return { sets, rocks, uTime }
  }, [kit, willowKit])

  const st = useMemo(() => ({ t: 1, fr: new Frustum(), pv: new Matrix4(), sp: new Sphere(), m: new Matrix4(), q: new Quaternion(), s: new Vector3(), p: new Vector3(), up: new Vector3(0, 1, 0) }), [])
  useFrame((_, dt) => {
    uTime.value += Math.min(dt, 0.05)
    uPlayer.value.set(playerState.position.x, playerState.position.y + 0.5, playerState.position.z)
    st.t += dt
    if (st.t < 0.1) return
    st.t = 0
    const cx = camera.position.x
    const cz = camera.position.z
    // only what the camera can see gets drawn (with slack, since this runs every 0.1 s and the
    // camera can turn in between); shadow cards are kept regardless
    st.fr.setFromProjectionMatrix(st.pv.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse))
    const px = playerState.position.x
    const pz = playerState.position.z
    for (const set of sets) {
      let n = 0
      let f = 0
      let sh = 0
      for (let i = 0; i < set.list.length; i++) {
        const t = set.list[i]!
        const d = Math.hypot(t.x - cx, t.z - cz)
        // shadow cards around the hero (the moon's shadow square), drawn or not
        const sd = Math.hypot(t.x - px, t.z - pz)
        if (d > FAR && sd > SHADOW_R) continue
        st.q.setFromAxisAngle(st.up, t.rot)
        st.s.setScalar(set.scale * t.s)
        st.m.compose(st.p.set(t.x, t.y, t.z), st.q, st.s)
        if (sd < SHADOW_R) set.shadow.setMatrixAt(sh++, st.m)
        if (d > FAR) continue
        const h = HEIGHT_OF(set, t)
        st.sp.center.set(t.x, t.y + h * 0.5, t.z)
        st.sp.radius = h * 0.6 + 4
        const seen = st.fr.intersectsSphere(st.sp)
        // detail goes by the hero's distance, not the camera's: swinging the camera round
        // him then never swaps trees, only walking does, and with slack either way
        const nd = sd < NEAR ? 1 : sd > NEAR + NEAR_HYST ? 0 : set.isNear[i]!
        set.isNear[i] = nd
        if (!seen) continue
        if (nd) set.near.setMatrixAt(n++, st.m)
        else set.far.setMatrixAt(f++, st.m)
      }
      set.near.count = n
      set.far.count = f
      set.shadow.count = sh
      set.near.instanceMatrix.needsUpdate = true
      set.far.instanceMatrix.needsUpdate = true
      set.shadow.instanceMatrix.needsUpdate = true
    }
  })

  return (
    <>
      {sets.map((s, i) => (
        <group key={i}>
          <primitive object={s.near} />
          <primitive object={s.far} />
          <primitive object={s.shadow} />
        </group>
      ))}
      <primitive object={rocks} />
    </>
  )
}
