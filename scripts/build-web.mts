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
// The link host only runs inline code, so also write a single page with the JS and CSS
// inlined (plus a small error box, since a blank page tells the tester nothing).
const jsFile = readdirSync(join(out, 'assets')).find((f) => /^index-.*\.js$/.test(f))!
const cssFile = readdirSync(join(out, 'assets')).find((f) => /^index-.*\.css$/.test(f))!
const js = readFileSync(join(out, 'assets', jsFile), 'utf8').replaceAll('</script', '<\\/script')
const css = readFileSync(join(out, 'assets', cssFile), 'utf8')
const errorBox = readFileSync(new URL('./web-error-box.html', import.meta.url), 'utf8')
writeFileSync(
  join(out, 'mistfall.html'),
  `<title>Mistfall</title>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Creepster&family=Inter:wght@400;600&display=swap" />
<style>${css}</style>
<style>html,body{height:100%;margin:0;padding:0;background:#3b3448;overflow:hidden}:root{padding:0!important;color-scheme:dark}#root{position:fixed;inset:0}</style>
<div id="root"></div>
${errorBox}
<script type="module">${js}</script>
`,
)
console.log('done', out)
