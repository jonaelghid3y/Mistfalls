/**
 * Asset pipeline: assets-src/**\/*.glb  ->  public/assets/**\/*.glb (compressed) + assets.json
 *
 *   npm run assets               optimize every glb that is new or changed
 *   npm run assets -- --force    re-optimize everything
 *   npm run assets -- path.glb   optimize only the given source file(s)
 *
 * Steps per model (docs/03-teknisk-arkitektur.md §5):
 *   dedup, prune, weld  ->  resize textures to the category limit  ->  KTX2
 *   (ETC1S for colour/ORM/emissive, UASTC for normal maps)  ->  meshopt geometry compression.
 *
 * Texture limits by folder (docs/02-assetlista.md §12):
 *   characters/ 2048, levels/ 2048, props/ 1024, props/small/ 512, everything else 1024.
 *
 * Finally every file under public/assets (except test/) is listed in public/assets/assets.json
 * with its size, so the loading screen can show byte-accurate progress.
 */
import { promises as fs } from 'node:fs'
import path from 'node:path'
import { NodeIO, type Document } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { dedup, prune, weld, meshopt, textureCompress } from '@gltf-transform/functions'
import { MeshoptEncoder, MeshoptDecoder } from 'meshoptimizer'
import { ktx2 } from 'ktx2-encoder/gltf-transform'
import sharp from 'sharp'

const ROOT = path.resolve(import.meta.dirname, '..')
const SRC = path.join(ROOT, 'assets-src')
const OUT = path.join(ROOT, 'public', 'assets')
const MANIFEST = path.join(OUT, 'assets.json')
/** Folders under public/assets that are never preloaded by the game. */
const MANIFEST_EXCLUDE = ['test/']

type Kind = 'model' | 'texture' | 'hdri' | 'audio' | 'data' | 'other'

function textureLimit(relPath: string): number {
  const p = relPath.replaceAll('\\', '/')
  if (p.includes('characters/') || p.includes('levels/')) return 2048
  if (p.includes('props/small/')) return 512
  return 1024
}

function kindFromPath(p: string): Kind {
  const ext = path.extname(p).slice(1).toLowerCase()
  if (ext === 'glb' || ext === 'gltf') return 'model'
  if (['ktx2', 'png', 'jpg', 'jpeg', 'webp'].includes(ext)) return 'texture'
  if (ext === 'exr' || ext === 'hdr') return 'hdri'
  if (['ogg', 'mp3', 'webm', 'wav', 'opus'].includes(ext)) return 'audio'
  if (ext === 'json' || ext === 'bin') return 'data'
  return 'other'
}

async function walk(dir: string): Promise<string[]> {
  const out: string[] = []
  let entries: import('node:fs').Dirent[]
  try {
    entries = await fs.readdir(dir, { withFileTypes: true })
  } catch {
    return out
  }
  for (const e of entries) {
    const full = path.join(dir, e.name)
    if (e.isDirectory()) out.push(...(await walk(full)))
    else out.push(full)
  }
  return out
}

const imageDecoder = async (buffer: Uint8Array) => {
  const { data, info } = await sharp(buffer)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true })
  return { data: new Uint8Array(data), width: info.width, height: info.height }
}

async function optimize(doc: Document, maxTexture: number): Promise<void> {
  await doc.transform(
    dedup(),
    prune(),
    weld(),
    // Resize (keeps PNG/JPEG for now) so the KTX2 encoder never sees 4K Tripo textures.
    textureCompress({ encoder: sharp, resize: [maxTexture, maxTexture] }),
    // Normal maps: UASTC keeps them clean. Everything else: ETC1S, much smaller.
    ktx2({
      slots: /^normalTexture$/,
      isUASTC: true,
      generateMipmap: true,
      imageDecoder,
      enableDebug: false,
    }),
    ktx2({
      slots: /^(?!normalTexture$).*/,
      isUASTC: false,
      qualityLevel: 160,
      generateMipmap: true,
      imageDecoder,
      enableDebug: false,
    }),
    meshopt({ encoder: MeshoptEncoder, level: 'medium' }),
  )
}

async function isStale(src: string, dst: string): Promise<boolean> {
  try {
    const [a, b] = await Promise.all([fs.stat(src), fs.stat(dst)])
    return a.mtimeMs > b.mtimeMs
  } catch {
    return true
  }
}

async function writeManifest(): Promise<void> {
  const files = (await walk(OUT)).filter((f) => f !== MANIFEST)
  const assets = []
  for (const f of files.sort()) {
    const rel = path.relative(OUT, f).replaceAll('\\', '/')
    if (MANIFEST_EXCLUDE.some((x) => rel.startsWith(x)) || path.basename(rel).startsWith('.'))
      continue
    const { size } = await fs.stat(f)
    assets.push({ url: `/assets/${rel}`, bytes: size, kind: kindFromPath(rel) })
  }
  const totalBytes = assets.reduce((s, a) => s + a.bytes, 0)
  const manifest = { version: 1, generatedAt: new Date().toISOString(), totalBytes, assets }
  await fs.writeFile(MANIFEST, JSON.stringify(manifest, null, 2) + '\n')
  console.log(
    `manifest: ${assets.length} files, ${(totalBytes / 1024 / 1024).toFixed(2)} MB -> ${path.relative(ROOT, MANIFEST)}`,
  )
}

async function main() {
  const args = process.argv.slice(2)
  const force = args.includes('--force')
  const explicit = args.filter((a) => !a.startsWith('--')).map((a) => path.resolve(a))
  const sources = explicit.length
    ? explicit
    : (await walk(SRC)).filter((f) => /\.(glb|gltf)$/i.test(f))

  await MeshoptEncoder.ready
  await MeshoptDecoder.ready
  const io = new NodeIO()
    .registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder })

  let done = 0
  let failed = 0
  for (const src of sources) {
    const rel = path.relative(SRC, src)
    const dst = path.join(OUT, rel).replace(/\.gltf$/i, '.glb')
    if (!force && !(await isStale(src, dst))) continue
    const t0 = performance.now()
    try {
      const doc = await io.read(src)
      await optimize(doc, textureLimit(rel))
      await fs.mkdir(path.dirname(dst), { recursive: true })
      await io.write(dst, doc)
      const [a, b] = await Promise.all([fs.stat(src), fs.stat(dst)])
      const pct = ((1 - b.size / a.size) * 100).toFixed(0)
      console.log(
        `✓ ${rel}  ${(a.size / 1024).toFixed(0)} KB -> ${(b.size / 1024).toFixed(0)} KB (-${pct}%)  ${(performance.now() - t0).toFixed(0)} ms`,
      )
      done++
    } catch (err) {
      console.error(`✗ ${rel}`, err)
      failed++
    }
  }
  if (sources.length === 0) console.log('no source models in assets-src/')
  else
    console.log(`${done} optimized, ${sources.length - done - failed} up to date, ${failed} failed`)

  await writeManifest()
  if (failed > 0) process.exitCode = 1
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
