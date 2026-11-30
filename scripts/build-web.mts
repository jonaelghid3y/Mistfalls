/**
 * Shareable web build (test links): `npx tsx scripts/build-web.mts [outDir]`.
 *
 * Builds with a relative base and converts every .glb into a JSON glTF with embedded
 * buffers (`*.gltf.json`), because the link host only serves standard web file types.
 * The game finds them through `pub()` when VITE_EMBEDDED_GLTF is set.
 */
import { execSync } from 'node:child_process'
import { readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer'

const out = process.argv[2] ?? 'dist-web'
execSync(`npx vite build --base ./ --outDir ${out} --emptyOutDir`, {
  stdio: 'inherit',
  env: { ...process.env, VITE_EMBEDDED_GLTF: '1' },
})

await MeshoptDecoder.ready
await MeshoptEncoder.ready
const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder })

const walk = (d: string): string[] =>
  readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? walk(join(d, f)) : [join(d, f)]))

for (const f of walk(out)) {
  if (f.endsWith('.gitkeep') || f.endsWith('.exr') || f.includes('/test/')) {
    rmSync(f)
    continue
  }
  if (!f.endsWith('.glb')) continue
  const doc = await io.read(f)
  doc.getRoot().listBuffers().forEach((b, i) => b.setURI(`buf${i}.bin`))
  doc.getRoot().listTextures().forEach((t, i) => {
    const ext = t.getMimeType() === 'image/ktx2' ? 'ktx2' : t.getMimeType().split('/')[1]
    t.setURI(`tex${i}.${ext}`)
  })
  const { json, resources } = await io.writeJSON(doc)
  for (const b of json.buffers ?? []) {
    const data = b.uri ? resources[b.uri] : undefined
    if (!data) {
      delete b.uri // meshopt fallback buffer: no data on purpose
      continue
    }
    b.uri = 'data:application/octet-stream;base64,' + Buffer.from(data).toString('base64')
  }
  for (const img of json.images ?? []) {
    if (img.uri && resources[img.uri]) {
      img.uri = `data:${img.mimeType ?? 'image/png'};base64,` + Buffer.from(resources[img.uri]!).toString('base64')
    }
  }
  const dst = f.replace(/\.glb$/, '.gltf.json')
  writeFileSync(dst, JSON.stringify(json))
  rmSync(f)
  console.log(`${f} -> ${dst} (${(statSync(dst).size / 1e6).toFixed(1)} MB)`)
}

const manifestPath = join(out, 'assets/assets.json')
const m = JSON.parse(readFileSync(manifestPath, 'utf8'))
m.assets = m.assets.filter((a: { url: string }) => !a.url.endsWith('.exr') && !a.url.includes('/test/'))
for (const a of m.assets) {
  const p = join(out, a.url.replace(/\.glb$/, '.gltf.json'))
  a.bytes = statSync(p).size
}
m.totalBytes = m.assets.reduce((s: number, a: { bytes: number }) => s + a.bytes, 0)
writeFileSync(manifestPath, JSON.stringify(m, null, 2))
console.log('done', out)
