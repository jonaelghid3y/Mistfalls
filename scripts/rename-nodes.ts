/** Rename nodes (and their meshes) in a glb: npx tsx scripts/rename-nodes.ts in.glb out.glb old=new ... */
import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'

const [input, output, ...pairs] = process.argv.slice(2)
const map = new Map(pairs.map((p) => p.split('=') as [string, string]))
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)
const doc = await io.read(input!)
for (const n of doc.getRoot().listNodes()) {
  const to = map.get(n.getName())
  if (!to) continue
  n.setName(to)
  n.getMesh()?.setName(to)
}
await io.write(output!, doc)
console.log(`renamed ${map.size} nodes -> ${output}`)
