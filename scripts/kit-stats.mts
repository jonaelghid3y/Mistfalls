/** Print each kit node's triangle count: npx tsx scripts/kit-stats.mts [kit.glb] */
import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { MeshoptDecoder } from 'meshoptimizer'
await MeshoptDecoder.ready
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder })
const doc = await io.read(process.argv[2] ?? 'public/assets/models/levels/village_kit.glb')
let total = 0
for (const n of doc.getRoot().listNodes()) {
  const m = n.getMesh()
  if (!m) continue
  const tris = m.listPrimitives().reduce((s, p) => s + (p.getIndices()?.getCount() ?? 0) / 3, 0)
  total += tris
  console.log(n.getName().padEnd(24), tris)
}
console.log('total', total)
