/**
 * Keep only the skeleton and animations of a rigged glb (e.g. KayKit Adventurers, CC0),
 * so the game can retarget its clips onto our own characters.
 *   npx tsx scripts/extract-anims.mts in.glb out.glb [ClipName ...]
 */
import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { prune, dedup, resample } from '@gltf-transform/functions'

const [input, output, ...keep] = process.argv.slice(2)
if (!input || !output) throw new Error('usage: extract-anims in.glb out.glb [clips...]')
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)
const doc = await io.read(input)
const root = doc.getRoot()
for (const n of root.listNodes()) {
  if (n.getMesh()) {
    n.getMesh()!.dispose()
  }
  n.setSkin(null)
}
for (const s of root.listSkins()) s.dispose()
if (keep.length) for (const a of root.listAnimations()) if (!keep.includes(a.getName())) a.dispose()
await doc.transform(resample(), dedup(), prune({ keepLeaves: true }))
await io.write(output, doc)
console.log('animations:', root.listAnimations().map((a) => a.getName()).join(', '))
