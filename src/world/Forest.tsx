/**
 * The forest that walls the level in: placeholder low-poly trees (dark pines, round
 * broadleaves, dead snags) built in code, vertex-coloured and flat-shaded, drawn as one
 * InstancedMesh per kind with a little wind sway. Thick right at the path edges so the
 * boundary always looks like a reason, thinner further in where the fog takes over.
 * Swapped for the Tripo trees (T2/T3) once they exist.
 *
 * The walls themselves are invisible boxes laid along the edge of the walkable field.
 */
import { useFrame } from '@react-three/fiber'
import { CuboidCollider, RigidBody } from '@react-three/rapier'
import {
  BufferGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DodecahedronGeometry,
  Float32BufferAttribute,
  IcosahedronGeometry,
  InstancedMesh,
  Matrix4,
  MeshStandardMaterial,
  Object3D,
} from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { WALL_GROUPS } from './groups'
import { BOUNDS, BRIDGE, JETTY, LANDMARKS, cliffZ, inWater, onDeck, rng, terrainHeight, walkDist, riverAt } from './level'

type Kind = 'pine' | 'broad' | 'dead' | 'rock'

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

function treeGeometry(kind: Kind) {
  const parts: BufferGeometry[] = []
  const bark = '#2a2026'
  if (kind === 'pine') {
    parts.push(tint(new CylinderGeometry(0.12, 0.2, 2.2, 5).translate(0, 1.1, 0), bark, 0.2))
    const tiers: Array<[number, number, number]> = [
      [1.7, 3.2, 2.4],
      [1.35, 2.7, 4.0],
      [0.95, 2.3, 5.4],
      [0.55, 1.8, 6.6],
    ]
    tiers.forEach(([r, h, y], i) => parts.push(tint(new ConeGeometry(r, h, 7).translate(0, y, 0), i % 2 ? '#1d2a29' : '#202f2c', 0.35, i + 3)))
  } else if (kind === 'broad') {
    parts.push(tint(new CylinderGeometry(0.16, 0.28, 3.2, 6).translate(0, 1.6, 0), bark, 0.2))
    const blobs: Array<[number, number, number, number]> = [
      [0, 4.4, 0, 1.9],
      [0.9, 3.7, 0.5, 1.3],
      [-0.8, 3.9, -0.4, 1.4],
      [0.2, 5.4, -0.3, 1.2],
    ]
    blobs.forEach(([x, y, z, r], i) => parts.push(tint(new IcosahedronGeometry(r, 0).translate(x, y, z), i % 2 ? '#2b2b32' : '#262a2e', 0.4, i + 9)))
  } else if (kind === 'dead') {
    parts.push(tint(new CylinderGeometry(0.07, 0.24, 5.2, 5).translate(0, 2.6, 0), '#2b2428', 0.25))
    const limbs: Array<[number, number, number, number]> = [
      [2.4, 0.9, 1.6, 0],
      [3.2, -1.0, 1.3, 2.1],
      [3.9, 0.8, 1.1, 4.0],
      [1.6, -0.7, 1.0, 5.2],
    ]
    limbs.forEach(([y, tilt, len, rot], i) => {
      const l = new CylinderGeometry(0.025, 0.07, len, 4).translate(0, len / 2, 0)
      l.rotateZ(tilt)
      l.rotateY(rot)
      l.translate(0, y, 0)
      parts.push(tint(l, '#2b2428', 0.2, i + 20))
    })
  } else {
    parts.push(tint(new DodecahedronGeometry(0.8, 0).scale(1.3, 0.75, 1).translate(0, 0.25, 0), '#3a3840', 0.35, 31))
  }
  const g = mergeGeometries(parts)!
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
    if (crow) return u < 0.65 ? 'dead' : u < 0.85 ? 'pine' : 'broad'
    if (x < -38 && z < -15) return u < 0.35 ? 'pine' : u < 0.9 ? 'broad' : 'dead'
    return u < 0.58 ? 'pine' : u < 0.9 ? 'broad' : 'dead'
  }
  const add = (x: number, z: number, edge: boolean) => {
    const wd = walkDist(x, z)
    if (wd < (edge ? 0.6 : 1.2)) return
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
    const kind = pick(x, z)
    out.push({ kind, x, y: terrainHeight(x, z) - 0.15, z, rot: r() * Math.PI * 2, s: 0.8 + r() * 0.65 + (edge ? 0 : Math.min(0.35, wd * 0.02)) })
  }
  // a jittered grid fills the forest
  const SP = 3.2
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

function forestMaterial(uTime: { value: number }) {
  const m = new MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.95 })
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = uTime
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime;').replace(
      '#include <begin_vertex>',
      /* glsl */ `#include <begin_vertex>
      {
        // sway grows with height; each tree gets its own phase from where it stands
        vec3 ip = vec3(instanceMatrix[3][0], 0.0, instanceMatrix[3][2]);
        float ph = ip.x * 0.37 + ip.z * 0.23;
        float k = pow(max(0.0, transformed.y - 1.0) * 0.16, 1.6);
        transformed.x += (sin(uTime * 0.9 + ph) * 0.6 + sin(uTime * 2.3 + ph * 1.7) * 0.25) * 0.09 * k;
        transformed.z += cos(uTime * 0.7 + ph * 1.3) * 0.06 * k;
      }`,
    )
  }
  m.customProgramCacheKey = () => 'mistfall-forest'
  return m
}

export function Forest() {
  const { meshes, boxes, uTime } = getForest()

  useFrame((_, dt) => {
    uTime.value += Math.min(dt, 0.05)
  })

  return (
    <>
      {meshes.map((m, i) => (
        <primitive key={i} object={m} />
      ))}
      <RigidBody type="fixed" colliders={false}>
        {boxes.map((b, i) => (
          <CuboidCollider key={i} args={[b.hx, 4, 0.5]} position={[b.x, 2, b.z]} collisionGroups={WALL_GROUPS} />
        ))}
      </RigidBody>
    </>
  )
}

let forestCache: ReturnType<typeof buildForest> | undefined
/** Built once: React may render this many times before it commits (suspense retries). */
const getForest = () => (forestCache ??= buildForest())

function buildForest() {
  const { boxes, wall, nx } = edgeCells()
  const trees = scatterTrees(wall, nx)
  const uTime = { value: 0 }
  const mat = forestMaterial(uTime)
  const dummy = new Object3D()
  const m4 = new Matrix4()
  const meshes = (['pine', 'broad', 'dead', 'rock'] as Kind[]).map((kind) => {
    const list = trees.filter((t) => t.kind === kind)
    const mesh = new InstancedMesh(treeGeometry(kind), mat, list.length)
    list.forEach((t, i) => {
      dummy.position.set(t.x, t.y, t.z)
      dummy.rotation.set(0, t.rot, 0)
      dummy.scale.setScalar(t.s)
      dummy.updateMatrix()
      mesh.setMatrixAt(i, m4.copy(dummy.matrix))
    })
    mesh.instanceMatrix.needsUpdate = true
    mesh.computeBoundingSphere()
    mesh.castShadow = false
    mesh.receiveShadow = kind === 'rock'
    return mesh
  })
  return { meshes, boxes, uTime }
}
