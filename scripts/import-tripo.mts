/**
 * Bring a raw Tripo generation (one ~1.4M-triangle mesh, 2k textures) into the game:
 * split it into pieces, re-centre each piece on its base, simplify to the level budget
 * (docs/05-banplan.md §8.1), add far LODs, shrink the textures and drop the metalness.
 * Writes assets-src/models/levels/<out>.glb; `npm run assets -- <that file>` then makes the
 * compressed copy in public/.
 *
 *   npx tsx scripts/import-tripo.mts <raw.glb> <out-name> <mode> <lod0> [lod1] [--names a,b,c]
 *
 * mode: whole            one piece
 *       islands          connected parts, grouped where their footprints overlap (kits laid
 *                        out with gaps)
 *       slices:<x|z>:<n> n pieces cut across the long axis at the emptiest gaps between
 *                        them (kits standing on one joined base plate)
 */
import path from 'node:path'
import { Document, NodeIO, type Primitive, type Texture } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { prune, simplifyPrimitive, weld } from '@gltf-transform/functions'
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer'
import sharp from 'sharp'

const args = process.argv.slice(2)
const [input, outName, mode, lod0s, lod1s] = args
if (!input || !outName || !mode || !lod0s) throw new Error('usage: import-tripo <raw.glb> <out-name> <mode> <lod0> [lod1]')
const LOD0 = Number(lod0s)
const LOD1 = lod1s && !lod1s.startsWith('--') ? Number(lod1s) : 0
const names = args.includes('--names') ? args[args.indexOf('--names') + 1]!.split(',') : []
const TEX = 1024

await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready, MeshoptSimplifier.ready])
const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder })
const doc = await io.read(input)
await doc.transform(weld())
const root = doc.getRoot()
const srcNode = root.listNodes().find((n) => n.getMesh())!
const srcPrim = srcNode.getMesh()!.listPrimitives()[0]!
const pos = srcPrim.getAttribute('POSITION')!.getArray()!
const idx = srcPrim.getIndices()!.getArray()!
const nV = pos.length / 3
const nT = idx.length / 3
console.log(`${path.basename(input)}: ${nT} tris`)

// ------------------------------------------------------------------ assign triangles

const pieceOf = new Int32Array(nT)
let nPieces = 1

if (mode === 'islands') {
  const p = new Int32Array(nV).map((_, i) => i)
  const find = (a: number) => {
    while (p[a] !== a) a = p[a] = p[p[a]!]!
    return a
  }
  for (let t = 0; t < nT; t++) {
    const a = find(idx[t * 3]!)
    p[a] = find(idx[t * 3 + 1]!)
    p[find(idx[t * 3 + 1]!)] = find(idx[t * 3 + 2]!)
  }
  // footprint of each island, then merge islands whose XZ boxes overlap
  const box = new Map<number, number[]>()
  const count = new Map<number, number>()
  for (let v = 0; v < nV; v++) {
    const r = find(v)
    const x = pos[v * 3]!
    const z = pos[v * 3 + 2]!
    const b = box.get(r)
    if (!b) box.set(r, [x, z, x, z])
    else {
      b[0] = Math.min(b[0]!, x)
      b[1] = Math.min(b[1]!, z)
      b[2] = Math.max(b[2]!, x)
      b[3] = Math.max(b[3]!, z)
    }
    count.set(r, (count.get(r) ?? 0) + 1)
  }
  const roots = [...box.keys()].filter((r) => count.get(r)! > 30)
  const g = new Map(roots.map((r) => [r, r]))
  const gf = (a: number): number => (g.get(a) === a ? a : gf(g.get(a)!))
  const pad = 0.004
  for (let changed = true; changed; ) {
    changed = false
    for (let i = 0; i < roots.length; i++)
      for (let j = i + 1; j < roots.length; j++) {
        const a = gf(roots[i]!)
        const b = gf(roots[j]!)
        if (a === b) continue
        const A = box.get(a)!
        const B = box.get(b)!
        if (A[0]! - pad < B[2]! && B[0]! - pad < A[2]! && A[1]! - pad < B[3]! && B[1]! - pad < A[3]!) {
          g.set(a, b)
          for (let k = 0; k < 4; k++) B[k] = k < 2 ? Math.min(A[k]!, B[k]!) : Math.max(A[k]!, B[k]!)
          changed = true
        }
      }
  }
  const groups = [...new Set(roots.map(gf))]
  // order pieces along x then z so the names stay stable
  groups.sort((a, b) => box.get(a)![1]! - box.get(b)![1]! || box.get(a)![0]! - box.get(b)![0]!)
  const gid = new Map(groups.map((r, i) => [r, i]))
  for (let t = 0; t < nT; t++) pieceOf[t] = gid.get(gf(find(idx[t * 3]!))) ?? -1
  nPieces = groups.length
} else if (mode.startsWith('slices')) {
  const [, axisName, nStr] = mode.split(':')
  const ax = axisName === 'x' ? 0 : 2
  const n = Number(nStr)
  // occupancy along the axis of everything above the base plate
  let minY = Infinity
  let maxY = -Infinity
  let lo = Infinity
  let hi = -Infinity
  for (let v = 0; v < nV; v++) {
    minY = Math.min(minY, pos[v * 3 + 1]!)
    maxY = Math.max(maxY, pos[v * 3 + 1]!)
    lo = Math.min(lo, pos[v * 3 + ax]!)
    hi = Math.max(hi, pos[v * 3 + ax]!)
  }
  const B = 200
  const hist = new Float32Array(B)
  const cut = minY + (maxY - minY) * 0.3
  for (let v = 0; v < nV; v++) if (pos[v * 3 + 1]! > cut) hist[Math.min(B - 1, Math.floor(((pos[v * 3 + ax]! - lo) / (hi - lo)) * B))]! += 1
  // smooth, then take the n-1 lowest valleys that are well apart
  const sm = hist.map((_, i) => {
    let s = 0
    for (let k = -3; k <= 3; k++) s += hist[Math.min(B - 1, Math.max(0, i + k))]!
    return s
  })
  const cand = [...sm.keys()].filter((i) => i > 8 && i < B - 8).sort((a, b) => sm[a]! - sm[b]!)
  const cuts: number[] = []
  for (const c of cand) {
    if (cuts.length >= n - 1) break
    if (cuts.every((k) => Math.abs(k - c) > B / (n * 1.6))) cuts.push(c)
  }
  cuts.sort((a, b) => a - b)
  const cutAt = cuts.map((c) => lo + ((c + 0.5) / B) * (hi - lo))
  console.log('cuts at', cutAt.map((c) => c.toFixed(3)).join(', '))
  for (let t = 0; t < nT; t++) {
    const c = (pos[idx[t * 3]! * 3 + ax]! + pos[idx[t * 3 + 1]! * 3 + ax]! + pos[idx[t * 3 + 2]! * 3 + ax]!) / 3
    pieceOf[t] = cutAt.filter((k) => c > k).length
  }
  nPieces = n
}

if (mode.startsWith('grid')) {
  // footprints of everything standing above the base, as islands on a 2D grid; the base
  // plate (and anything else low) goes to whichever footprint is nearest
  const [, cellS, fracS, minS, topS] = mode.split(':')
  const cell = Number(cellS ?? 0.01)
  const frac = Number(fracS ?? 0.1)
  const minCells = Number(minS ?? 40)
  let minY = Infinity, maxY = -Infinity, x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity
  for (let v = 0; v < nV; v++) {
    minY = Math.min(minY, pos[v * 3 + 1]!)
    maxY = Math.max(maxY, pos[v * 3 + 1]!)
    x0 = Math.min(x0, pos[v * 3]!)
    x1 = Math.max(x1, pos[v * 3]!)
    z0 = Math.min(z0, pos[v * 3 + 2]!)
    z1 = Math.max(z1, pos[v * 3 + 2]!)
  }
  const W = Math.ceil((x1 - x0) / cell) + 1
  const D = Math.ceil((z1 - z0) / cell) + 1
  const ci = (x: number, z: number) => Math.min(D - 1, Math.max(0, Math.floor((z - z0) / cell))) * W + Math.min(W - 1, Math.max(0, Math.floor((x - x0) / cell)))
  const occ = new Uint8Array(W * D)
  const yCut = minY + (maxY - minY) * frac
  const yTop = minY + (maxY - minY) * Number(topS ?? 1)
  for (let v = 0; v < nV; v++) if (pos[v * 3 + 1]! > yCut && pos[v * 3 + 1]! < yTop) occ[ci(pos[v * 3]!, pos[v * 3 + 2]!)] = 1
  // close small holes
  const dil = occ.slice()
  for (let j = 1; j < D - 1; j++)
    for (let i = 1; i < W - 1; i++)
      if (occ[j * W + i]) for (const d of [1, -1, W, -W]) dil[j * W + i + d] = 1
  const lab = new Int32Array(W * D).fill(-1)
  const sizes: number[] = []
  for (let k = 0; k < W * D; k++) {
    if (!dil[k] || lab[k]! >= 0) continue
    const id = sizes.length
    let n = 0
    const st = [k]
    lab[k] = id
    while (st.length) {
      const c = st.pop()!
      n++
      const i = c % W
      for (const d of [1, -1, W, -W]) {
        const q = c + d
        if (q < 0 || q >= W * D || (d === 1 && i === W - 1) || (d === -1 && i === 0)) continue
        if (dil[q] && lab[q]! < 0) {
          lab[q] = id
          st.push(q)
        }
      }
    }
    sizes.push(n)
  }
  // keep the big footprints, renumber them in reading order (by z, then x)
  const keep = sizes.map((n, i) => (n >= minCells ? i : -1)).filter((i) => i >= 0)
  const cen = new Map<number, [number, number]>()
  for (let k = 0; k < W * D; k++) {
    const l = lab[k]!
    if (l < 0 || !keep.includes(l)) continue
    const c = cen.get(l) ?? [0, 0]
    c[0] += k % W
    c[1] += Math.floor(k / W)
    cen.set(l, c)
  }
  keep.sort((a, b) => cen.get(a)![1] / sizes[a]! - cen.get(b)![1] / sizes[b]! || cen.get(a)![0] / sizes[a]! - cen.get(b)![0] / sizes[b]!)
  const newId = new Map(keep.map((l, i) => [l, i]))
  // nearest kept footprint for every cell: multi-source BFS
  const near = new Int32Array(W * D).fill(-1)
  let q: number[] = []
  for (let k = 0; k < W * D; k++) if (lab[k]! >= 0 && newId.has(lab[k]!)) {
    near[k] = newId.get(lab[k]!)!
    q.push(k)
  }
  while (q.length) {
    const nq: number[] = []
    for (const c of q) {
      const i = c % W
      for (const d of [1, -1, W, -W]) {
        const r = c + d
        if (r < 0 || r >= W * D || (d === 1 && i === W - 1) || (d === -1 && i === 0) || near[r]! >= 0) continue
        near[r] = near[c]!
        nq.push(r)
      }
    }
    q = nq
  }
  for (let t = 0; t < nT; t++) {
    let x = 0
    let z = 0
    for (let j = 0; j < 3; j++) {
      x += pos[idx[t * 3 + j]! * 3]!
      z += pos[idx[t * 3 + j]! * 3 + 2]!
    }
    pieceOf[t] = near[ci(x / 3, z / 3)]!
  }
  nPieces = keep.length
  console.log(`${sizes.length} footprints, ${keep.length} kept`)
}

if (mode.startsWith('seeds:')) {
  // hand-picked piece centres (x,z;x,z;...): each triangle goes to the nearest one
  const seeds = mode.slice(6).split(';').map((p) => p.split(',').map(Number) as [number, number])
  for (let t = 0; t < nT; t++) {
    let x = 0
    let z = 0
    for (let j = 0; j < 3; j++) {
      x += pos[idx[t * 3 + j]! * 3]! / 3
      z += pos[idx[t * 3 + j]! * 3 + 2]! / 3
    }
    let best = 0
    let bd = Infinity
    seeds.forEach(([sx, sz], i) => {
      const d = (x - sx) ** 2 + (z - sz) ** 2
      if (d < bd) {
        bd = d
        best = i
      }
    })
    pieceOf[t] = best
  }
  nPieces = seeds.length
}

// ------------------------------------------------------------------ build pieces

const out = new Document()
// one buffer, one material copied over by hand (textures shrunk)
out.createBuffer()
const srcMat = srcPrim.getMaterial()!
async function shrink(t: Texture | null) {
  if (!t) return null
  const img = t.getImage()!
  const isPng = t.getMimeType() === 'image/png'
  const s = sharp(img).resize(TEX, TEX)
  const data = isPng ? await s.png({ compressionLevel: 9 }).toBuffer() : await s.jpeg({ quality: 88 }).toBuffer()
  return out.createTexture(t.getName()).setImage(new Uint8Array(data)).setMimeType(t.getMimeType())
}
const mat = out
  .createMaterial(outName)
  .setBaseColorTexture(await shrink(srcMat.getBaseColorTexture()))
  .setNormalTexture(await shrink(srcMat.getNormalTexture()))
  .setMetallicRoughnessTexture(await shrink(srcMat.getMetallicRoughnessTexture()))
  .setMetallicFactor(0)
  .setRoughnessFactor(1)
const scene = out.createScene()

const attrs = srcPrim.listSemantics()
function subPrimitive(tris: number[]): { prim: Primitive; base: [number, number, number] } {
  const remap = new Map<number, number>()
  const order: number[] = []
  const newIdx = new Uint32Array(tris.length * 3)
  tris.forEach((t, k) => {
    for (let j = 0; j < 3; j++) {
      const v = idx[t * 3 + j]!
      let m = remap.get(v)
      if (m === undefined) {
        m = order.length
        remap.set(v, m)
        order.push(v)
      }
      newIdx[k * 3 + j] = m
    }
  })
  // pivot: centre of the footprint, at the bottom
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity, y0 = Infinity
  for (const v of order) {
    x0 = Math.min(x0, pos[v * 3]!)
    x1 = Math.max(x1, pos[v * 3]!)
    z0 = Math.min(z0, pos[v * 3 + 2]!)
    z1 = Math.max(z1, pos[v * 3 + 2]!)
    y0 = Math.min(y0, pos[v * 3 + 1]!)
  }
  const base: [number, number, number] = [(x0 + x1) / 2, y0, (z0 + z1) / 2]
  const prim = out.createPrimitive().setMaterial(mat)
  for (const sem of attrs) {
    const a = srcPrim.getAttribute(sem)!
    const size = a.getElementSize()
    const src = a.getArray()!
    const arr = new Float32Array(order.length * size)
    order.forEach((v, i) => {
      for (let k = 0; k < size; k++) arr[i * size + k] = src[v * size + k]!
      if (sem === 'POSITION') for (let k = 0; k < 3; k++) arr[i * 3 + k]! -= base[k]!
    })
    prim.setAttribute(sem, out.createAccessor().setType(a.getType()).setArray(arr))
  }
  prim.setIndices(out.createAccessor().setType('SCALAR').setArray(newIdx))
  return { prim, base }
}

const tris = (p: Primitive) => p.getIndices()!.getCount() / 3
// --error e: allow more shape error (foliage of many loose strands won't reach its budget otherwise)
const ERR = args.includes('--error') ? Number(args[args.indexOf('--error') + 1]) : 0
// --prune: after the normal pass, let the simplifier drop tiny loose pieces too (a willow's
// thousands of loose leaf strands lock the normal simplifier long before the budget)
const PRUNE = args.includes('--prune')
function simplify(p: Primitive, target: number) {
  const n = tris(p)
  if (target < n) simplifyPrimitive(p, { simplifier: MeshoptSimplifier, ratio: target / n, error: ERR || (target < 2000 ? 0.05 : 0.02) })
  if (PRUNE && tris(p) > target * 1.1) pruned(p, target)
}
function pruned(p: Primitive, target: number) {
  const idx = Uint32Array.from(p.getIndices()!.getArray()!)
  const posArr = p.getAttribute('POSITION')!.getArray() as Float32Array
  // UV seams split the vertices; 'Permissive' lets edges collapse across them (UVs weigh in)
  const uv = p.getAttribute('TEXCOORD_0')!.getArray() as Float32Array
  const [next] = MeshoptSimplifier.simplifyWithAttributes(idx, posArr, 3, uv, 2, [0.3, 0.3], null, target * 3, ERR || 0.05, ['Prune', 'Permissive'])
  // keep only the vertices still in use
  const remap = new Int32Array(posArr.length / 3).fill(-1)
  let used = 0
  const outIdx = new Uint32Array(next.length)
  for (let i = 0; i < next.length; i++) {
    const v = next[i]!
    if (remap[v] === -1) remap[v] = used++
    outIdx[i] = remap[v]!
  }
  for (const sem of p.listSemantics()) {
    const a = p.getAttribute(sem)!
    const src = a.getArray()!
    const k = a.getElementSize()
    const dst = new (src.constructor as Float32ArrayConstructor)(used * k)
    for (let v = 0; v < remap.length; v++) if (remap[v]! >= 0) for (let c = 0; c < k; c++) dst[remap[v]! * k + c] = src[v * k + c]!
    p.setAttribute(sem, out.createAccessor().setType(a.getType()).setArray(dst))
  }
  p.setIndices(out.createAccessor().setType('SCALAR').setArray(outIdx))
}
function clonePrim(p: Primitive) {
  const c = out.createPrimitive().setMaterial(mat)
  for (const sem of p.listSemantics()) c.setAttribute(sem, p.getAttribute(sem)!.clone())
  return c.setIndices(p.getIndices()!.clone())
}

// --strip <frac>: drop the base plate (triangles lying entirely in the bottom frac of the height)
if (args.includes('--strip')) {
  const frac = Number(args[args.indexOf('--strip') + 1])
  let minY = Infinity
  let maxY = -Infinity
  for (let v = 0; v < nV; v++) {
    minY = Math.min(minY, pos[v * 3 + 1]!)
    maxY = Math.max(maxY, pos[v * 3 + 1]!)
  }
  const cut = minY + (maxY - minY) * frac
  let n = 0
  for (let t = 0; t < nT; t++) {
    if (Math.max(pos[idx[t * 3]! * 3 + 1]!, pos[idx[t * 3 + 1]! * 3 + 1]!, pos[idx[t * 3 + 2]! * 3 + 1]!) < cut) {
      pieceOf[t] = -1
      n++
    }
  }
  console.log(`stripped ${n} base triangles below ${cut.toFixed(3)}`)
}
const lists: number[][] = Array.from({ length: nPieces }, () => [])
for (let t = 0; t < nT; t++) if (pieceOf[t]! >= 0) lists[pieceOf[t]!]!.push(t)
let total = 0
for (let i = 0; i < nPieces; i++) {
  if (lists[i]!.length < 50) continue
  const name = names[i] ?? (nPieces === 1 ? outName : `${outName}_${i}`)
  const { prim, base } = subPrimitive(lists[i]!)
  const before = tris(prim)
  // small pieces of a kit get a budget by their share of the triangles
  const budget = nPieces === 1 || args.includes('--fixed') ? LOD0 : Math.max(800, Math.min(LOD0, Math.round((LOD0 * 2.5 * before) / nT)))
  if (LOD1 > 0) {
    const far = clonePrim(prim)
    simplify(far, Math.max(300, Math.round((LOD1 * budget) / LOD0)))
    scene.addChild(out.createNode(`${name}__lod1`).setMesh(out.createMesh(`${name}__lod1`).addPrimitive(far)).setTranslation(base))
  }
  simplify(prim, budget)
  total += tris(prim)
  scene.addChild(out.createNode(name).setMesh(out.createMesh(name).addPrimitive(prim)).setTranslation(base))
  const p = prim.getAttribute('POSITION')!
  const h = p.getMax([])[1]! - p.getMin([])[1]!
  console.log(`  ${name.padEnd(22)} ${before} -> ${tris(prim)}  height ${h.toFixed(3)}  at ${base.map((v) => v.toFixed(3)).join(',')}`)
}
await out.transform(prune())
const dest = path.join('assets-src/models/levels', `${outName}.glb`)
await io.write(dest, out)
console.log(`wrote ${dest}: ${total} tris`)
