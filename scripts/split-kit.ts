/**
 * Split a Tripo "kit" glb (many props baked into one mesh) into one glb per object.
 *
 *   npx tsx scripts/split-kit.ts <in.glb> <outDir> [--prefix kit_] [--gap 0.004]
 *
 * 1. Weld, then find connected triangle islands (union-find on vertex indices).
 * 2. Group islands whose XZ footprints overlap (roof tiles, windows, etc. belong to their house).
 * 3. Write ONE glb with a named node per object (sharing the kit's single texture atlas),
 *    each re-centred so the pivot is at its base centre (docs/02-assetlista.md §12) and
 *    simplified to a triangle budget. Node translation keeps the original kit layout.
 *
 * Options: --gap <cell size>, --floor <ignore below this y>, --erode <cells>.
 */
import path from 'node:path'
import { promises as fs } from 'node:fs'
import { NodeIO, type Primitive } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { weld, prune, simplifyPrimitive } from '@gltf-transform/functions'
import { MeshoptSimplifier } from 'meshoptimizer'

const args = process.argv.slice(2)
const [input, outDir] = args
const prefix = args.includes('--prefix') ? args[args.indexOf('--prefix') + 1]! : 'kit_'
const gap = args.includes('--gap') ? Number(args[args.indexOf('--gap') + 1]) : 0.004
if (!input || !outDir) throw new Error('usage: split-kit <in.glb> <outDir>')

class UF {
  p: Int32Array
  constructor(n: number) {
    this.p = new Int32Array(n)
    for (let i = 0; i < n; i++) this.p[i] = i
  }
  find(a: number): number {
    while (this.p[a] !== a) {
      this.p[a] = this.p[this.p[a]!]!
      a = this.p[a]!
    }
    return a
  }
  union(a: number, b: number) {
    a = this.find(a)
    b = this.find(b)
    if (a !== b) this.p[a] = b
  }
}

interface Box {
  min: [number, number, number]
  max: [number, number, number]
}

async function main() {
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)
  const src = await io.read(input!)
  await src.transform(weld())
  const prim = src.getRoot().listMeshes()[0]!.listPrimitives()[0]! as Primitive
  const pos = prim.getAttribute('POSITION')!.getArray()!
  const idx = prim.getIndices()!.getArray()!
  const nV = pos.length / 3
  const nT = idx.length / 3

  // 1. islands
  const uf = new UF(nV)
  for (let t = 0; t < nT; t++) {
    uf.union(idx[t * 3]!, idx[t * 3 + 1]!)
    uf.union(idx[t * 3]!, idx[t * 3 + 2]!)
  }
  const islandOf = new Int32Array(nV)
  const boxes = new Map<number, Box>()
  for (let v = 0; v < nV; v++) {
    const r = uf.find(v)
    islandOf[v] = r
    const x = pos[v * 3]!, y = pos[v * 3 + 1]!, z = pos[v * 3 + 2]!
    let b = boxes.get(r)
    if (!b) boxes.set(r, (b = { min: [x, y, z], max: [x, y, z] }))
    b.min[0] = Math.min(b.min[0], x); b.min[1] = Math.min(b.min[1], y); b.min[2] = Math.min(b.min[2], z)
    b.max[0] = Math.max(b.max[0], x); b.max[1] = Math.max(b.max[1], y); b.max[2] = Math.max(b.max[2], z)
  }
  console.log(`${boxes.size} islands`)
  if (args.includes('--debug')) {
    const big = [...boxes.entries()].map(([id, b]) => ({ id, w: Math.max(b.max[0] - b.min[0], b.max[2] - b.min[2]), b })).sort((a, b) => b.w - a.w).slice(0, 12)
    for (const x of big) console.log('island', x.id, 'w', x.w.toFixed(3), 'min', x.b.min.map((v) => v.toFixed(3)).join(','), 'max', x.b.max.map((v) => v.toFixed(3)).join(','))
  }

  // 2. group islands by 3D proximity: voxelize every vertex, flood-fill touching voxels
  //    (26-neighbourhood). Roof tiles touch their roof; a cart under an eave does not
  //    touch the house, so they separate even though they overlap seen from above.
  let minX = Infinity, minY = Infinity, minZ = Infinity, maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity
  for (let v = 0; v < nV; v++) {
    minX = Math.min(minX, pos[v * 3]!); maxX = Math.max(maxX, pos[v * 3]!)
    minY = Math.min(minY, pos[v * 3 + 1]!); maxY = Math.max(maxY, pos[v * 3 + 1]!)
    minZ = Math.min(minZ, pos[v * 3 + 2]!); maxZ = Math.max(maxZ, pos[v * 3 + 2]!)
  }
  const cell = gap
  const floorY = args.includes('--floor') ? Number(args[args.indexOf('--floor') + 1]) : 0.02
  const W = Math.ceil((maxX - minX) / cell) + 1
  const Hy = Math.ceil((maxY - minY) / cell) + 1
  const D = Math.ceil((maxZ - minZ) / cell) + 1
  const voxelOf = (v: number) =>
    (Math.floor((pos[v * 3 + 2]! - minZ) / cell) * Hy + Math.floor((pos[v * 3 + 1]! - minY) / cell)) * W +
    Math.floor((pos[v * 3]! - minX) / cell)
  const label = new Int32Array(W * Hy * D).fill(-2) // -2 empty, -1 occupied unlabelled
  // Ignore the ground layer (grass, skirts) when deciding what touches what.
  for (let v = 0; v < nV; v++) if (pos[v * 3 + 1]! > floorY) label[voxelOf(v)] = -1
  let nLabels = 0
  const stack: number[] = []
  for (let c = 0; c < label.length; c++) {
    if (label[c] !== -1) continue
    label[c] = nLabels
    stack.push(c)
    while (stack.length) {
      const q = stack.pop()!
      const x = q % W, y = Math.floor(q / W) % Hy, z = Math.floor(q / (W * Hy))
      for (let dz = -1; dz <= 1; dz++) for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx, ny = y + dy, nz = z + dz
        if (nx < 0 || ny < 0 || nz < 0 || nx >= W || ny >= Hy || nz >= D) continue
        const nc = (nz * Hy + ny) * W + nx
        if (label[nc] === -1) { label[nc] = nLabels; stack.push(nc) }
      }
    }
    nLabels++
  }
  const cellOf = voxelOf
  const H = D
  void H
  // island -> majority region
  const votes = new Map<number, Map<number, number>>()
  for (let v = 0; v < nV; v++) {
    const isl = islandOf[v]!
    let m = votes.get(isl)
    if (!m) votes.set(isl, (m = new Map()))
    const l = label[cellOf(v)]!
    if (l >= 0) m.set(l, (m.get(l) ?? 0) + 1)
  }
  const regionOf = new Map<number, number>()
  for (const [isl, m] of votes) {
    let best = -1, bestN = -1
    for (const [l, n] of m) if (n > bestN) { best = l; bestN = n }
    regionOf.set(isl, best)
  }
  // Islands entirely below the floor line (grass, ground skirts): nearest region by XZ.
  const regionCentre = new Map<number, [number, number, number]>()
  for (let v = 0; v < nV; v++) {
    const l = label[voxelOf(v)]!
    if (l < 0) continue
    const c = regionCentre.get(l) ?? [0, 0, 0]
    c[0] += pos[v * 3]!; c[1] += pos[v * 3 + 2]!; c[2]++
    regionCentre.set(l, c)
  }
  for (const [isl, l] of regionOf) {
    if (l >= 0) continue
    const b = boxes.get(isl)!
    const x = (b.min[0] + b.max[0]) / 2, z = (b.min[2] + b.max[2]) / 2
    let best = -1, bestD = Infinity
    // nearest vertex of a labelled region (sampled) beats centroid distance for big houses
    for (let v = 0; v < nV; v += 7) {
      const lv = label[voxelOf(v)]!
      if (lv < 0) continue
      const d = (pos[v * 3]! - x) ** 2 + (pos[v * 3 + 2]! - z) ** 2
      if (d < bestD) { bestD = d; best = lv }
    }
    regionOf.set(isl, best)
  }
  console.log(`${nLabels} regions`)
  const groupTris = new Map<number, number[]>()
  for (let t = 0; t < nT; t++) {
    const isl = islandOf[idx[t * 3]!]!
    const fg = regionOf.get(isl)!
    let arr = groupTris.get(fg)
    if (!arr) groupTris.set(fg, (arr = []))
    arr.push(t)
  }
  // Floating groups (shutters on a side wall, a vane above a roof) belong to the nearest
  // grounded object. Then drop tiny debris (< 60 tris).
  const info = new Map<number, Box & { tris: number }>()
  for (const [gid, tris] of groupTris) {
    const b = { min: [Infinity, Infinity, Infinity] as [number, number, number], max: [-Infinity, -Infinity, -Infinity] as [number, number, number], tris: tris.length }
    for (const t of tris) for (let c = 0; c < 3; c++) {
      const v = idx[t * 3 + c]!
      for (let k = 0; k < 3; k++) { b.min[k] = Math.min(b.min[k]!, pos[v * 3 + k]!); b.max[k] = Math.max(b.max[k]!, pos[v * 3 + k]!) }
    }
    info.set(gid, b)
  }
  for (const [gid, b] of info) {
    if (b.min[1] < 0.05) continue
    let best = -1, bestD = Infinity
    for (const [oid, o] of info) {
      if (oid === gid || o.min[1] >= 0.05) continue
      const dx = Math.max(0, o.min[0] - b.max[0], b.min[0] - o.max[0])
      const dz = Math.max(0, o.min[2] - b.max[2], b.min[2] - o.max[2])
      const d = Math.hypot(dx, dz)
      if (d < bestD) { bestD = d; best = oid }
    }
    if (best >= 0) {
      groupTris.get(best)!.push(...groupTris.get(gid)!)
      groupTris.delete(gid)
    }
  }
  const groups = [...groupTris.entries()].filter(([, t]) => t.length >= 60).sort((a, b) => b[1].length - a[1].length)
  console.log(`${groups.length} objects`)

  // 3. one output glb, one named node + mesh per object, all sharing the source material
  //    (one texture atlas for the whole kit), each simplified to its own budget.
  await MeshoptSimplifier.ready
  const material = prim.getMaterial()
  const root = src.getRoot()
  const scene = root.listScenes()[0]!
  for (const n of root.listNodes()) n.dispose()
  const attrs = prim.listSemantics()
  const buffer = root.listBuffers()[0]!
  const manifest: unknown[] = []
  const budget = (tris: number) => (tris > 300000 ? 40000 : tris > 50000 ? 12000 : tris > 10000 ? 5000 : tris)
  let n = 0
  for (const [, tris] of groups) {
    const used = new Map<number, number>()
    const newIdx = new Uint32Array(tris.length * 3)
    let k = 0
    for (const t of tris) for (let c = 0; c < 3; c++) {
      const v = idx[t * 3 + c]!
      let nv = used.get(v)
      if (nv === undefined) used.set(v, (nv = used.size))
      newIdx[k++] = nv
    }
    const box: Box = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] }
    for (const v of used.keys()) for (let c = 0; c < 3; c++) {
      box.min[c] = Math.min(box.min[c]!, pos[v * 3 + c]!); box.max[c] = Math.max(box.max[c]!, pos[v * 3 + c]!)
    }
    const cx = (box.min[0] + box.max[0]) / 2, cz = (box.min[2] + box.max[2]) / 2, by = box.min[1]
    const p2 = src.createPrimitive().setMaterial(material)
    for (const sem of attrs) {
      const srcAcc = prim.getAttribute(sem)!
      const srcArr = srcAcc.getArray()!
      const size = srcAcc.getElementSize()
      const out = new Float32Array(used.size * size)
      for (const [ov, nv] of used) for (let c = 0; c < size; c++) out[nv * size + c] = srcArr[ov * size + c]!
      if (sem === 'POSITION') for (let i = 0; i < used.size; i++) { out[i * 3] -= cx; out[i * 3 + 1] -= by; out[i * 3 + 2] -= cz }
      p2.setAttribute(sem, src.createAccessor().setType(srcAcc.getType()).setArray(out).setBuffer(buffer))
    }
    p2.setIndices(src.createAccessor().setType('SCALAR').setArray(newIdx).setBuffer(buffer))
    const target = budget(tris.length)
    if (target < tris.length) simplifyPrimitive(p2, { simplifier: MeshoptSimplifier, ratio: target / tris.length, error: 0.008 })
    const outTris = p2.getIndices()!.getCount() / 3
    const name = `${prefix}${String(n).padStart(2, '0')}`
    const mesh = src.createMesh(name).addPrimitive(p2)
    scene.addChild(src.createNode(name).setMesh(mesh).setTranslation([cx, by, cz]))
    const size = [box.max[0] - box.min[0], box.max[1] - box.min[1], box.max[2] - box.min[2]]
    manifest.push({ name, tris: outTris, sourceTris: tris.length, center: [cx, by, cz], size })
    console.log(name, tris.length, '->', outTris, 'tris', 'size', size.map((v) => v.toFixed(3)).join(' × '), 'at', [cx, by, cz].map((v) => v.toFixed(3)).join(','))
    n++
  }
  prim.dispose()
  await src.transform(prune())
  await fs.mkdir(outDir!, { recursive: true })
  await io.write(path.join(outDir!, `${prefix}kit.glb`), src)
  await fs.writeFile(path.join(outDir!, `${prefix}kit.json`), JSON.stringify(manifest, null, 2))
}
main().catch((e) => { console.error(e); process.exit(1) })
