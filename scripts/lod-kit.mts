/**
 * Make the village kit light enough for a whole level: each piece is simplified to a
 * triangle budget (LOD0), and the big pieces also get a far LOD1 node named `<name>__lod1`.
 * Grass is left alone. The full-detail source stays in assets-src/.
 *
 *   npx tsx scripts/lod-kit.mts [in.glb] [out.glb]
 *
 * Budgets come from docs/05-banplan.md §8.1.
 */
import { NodeIO, type Document, type Primitive } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { prune, simplifyPrimitive, weld } from '@gltf-transform/functions'
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer'

const input = process.argv[2] ?? 'assets-src/village_kit_full.glb'
const output = process.argv[3] ?? 'public/assets/models/levels/village_kit.glb'

/** [LOD0, LOD1] triangle budgets; LOD1 0 = none. */
const BUDGET: Record<string, [number, number]> = {
  house_shop: [25000, 6000],
  house_cottage: [25000, 6000],
  windmill: [15000, 4000],
  market_stall: [8000, 2000],
  well: [3000, 0],
  cart: [3000, 0],
  fence: [3000, 0],
  flower_box: [3000, 0],
  lamppost_banner: [3000, 0],
  wall_long: [2000, 0],
  wall_corner: [2000, 0],
  signpost: [2000, 0],
  crate: [1500, 0],
  sacks: [1500, 0],
  barrel: [1500, 0],
  bucket: [1500, 0],
  lantern: [1500, 0],
}

const tris = (p: Primitive) => (p.getIndices()?.getCount() ?? 0) / 3

/** A primitive with its own copies of every accessor (so simplifying it leaves the source alone). */
function deepClone(doc: Document, p: Primitive): Primitive {
  const out = doc.createPrimitive().setMaterial(p.getMaterial())
  for (const sem of p.listSemantics()) out.setAttribute(sem, p.getAttribute(sem)!.clone())
  out.setIndices(p.getIndices()!.clone())
  return out
}

function simplify(p: Primitive, target: number) {
  const n = tris(p)
  if (target >= n) return
  // error is a fraction of the mesh extent: allow a little more for far LODs
  simplifyPrimitive(p, { simplifier: MeshoptSimplifier, ratio: target / n, error: target < 5000 ? 0.04 : 0.02 })
}

await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready, MeshoptSimplifier.ready])
const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder })
const doc = await io.read(input)
await doc.transform(weld())
const scene = doc.getRoot().listScenes()[0]!
let before = 0
let after = 0
for (const node of [...doc.getRoot().listNodes()]) {
  const mesh = node.getMesh()
  const name = node.getName()
  const b = BUDGET[name]
  if (!mesh || !b) continue
  const prim = mesh.listPrimitives()[0]!
  before += tris(prim)
  if (b[1] > 0) {
    const far = deepClone(doc, prim)
    simplify(far, b[1])
    const m1 = doc.createMesh(`${name}__lod1`).addPrimitive(far)
    scene.addChild(doc.createNode(`${name}__lod1`).setMesh(m1).setTranslation(node.getTranslation()))
    console.log(`${name}__lod1`.padEnd(26), tris(far))
  }
  simplify(prim, b[0])
  after += tris(prim)
  console.log(name.padEnd(26), tris(prim))
}
await doc.transform(prune())
await io.write(output, doc)
console.log(`simplified pieces: ${before} -> ${after} tris`)
