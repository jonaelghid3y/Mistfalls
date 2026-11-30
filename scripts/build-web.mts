/**
 * Shareable web build (test links): `npx tsx scripts/build-web.mts [outDir]`.
 *
 * Builds with a relative base and wraps every .glb as base64 in a JSON file
 * (`*.glb.json`), because the link host only serves standard web file types.
 * The preloader unwraps them when VITE_EMBEDDED_GLTF is set.
 */
import { execSync } from 'node:child_process'
import { readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const out = process.argv[2] ?? 'dist-web'
execSync(`npx vite build --base ./ --outDir ${out} --emptyOutDir`, {
  stdio: 'inherit',
  env: { ...process.env, VITE_EMBEDDED_GLTF: '1' },
})

const walk = (d: string): string[] =>
  readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? walk(join(d, f)) : [join(d, f)]))

for (const f of walk(out)) {
  if (f.endsWith('.gitkeep') || f.endsWith('.exr') || f.includes('/test/')) {
    rmSync(f)
    continue
  }
  if (!f.endsWith('.glb')) continue
  // base64 inside a JSON string: served as .json, decoded by the preloader (src/core/paths.ts)
  writeFileSync(f + '.json', JSON.stringify(readFileSync(f).toString('base64')))
  rmSync(f)
  console.log(`${f} -> ${f}.json (${(statSync(f + '.json').size / 1e6).toFixed(1)} MB)`)
}

const manifestPath = join(out, 'assets/assets.json')
const m = JSON.parse(readFileSync(manifestPath, 'utf8'))
m.assets = m.assets.filter((a: { url: string }) => !a.url.endsWith('.exr') && !a.url.includes('/test/'))
for (const a of m.assets) {
  const p = join(out, a.url.endsWith('.glb') ? a.url + '.json' : a.url)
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
  `<meta charset="utf-8" />
<title>Mistfall</title>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Creepster&family=Inter:wght@400;600&display=swap" />
<style>${css}</style>
<style>html,body{height:100%;margin:0;padding:0;background:#3b3448;overflow:hidden}:root{padding:0!important;color-scheme:dark}#root{position:fixed;inset:0}</style>
<div id="root"></div>
${errorBox}
<script type="module">${js}</script>
`,
)
console.log('done', out)
