/**
 * Asset manifest, preloading and progress.
 *
 * `npm run assets` writes `public/assets/assets.json` listing every optimized file and its size.
 * At startup we download everything in the manifest with byte-accurate progress and put the
 * bytes into THREE.Cache. Three's loaders (GLTFLoader, EXRLoader, KTX2Loader, …) all read
 * through FileLoader, which checks THREE.Cache first, so nothing is downloaded twice.
 *
 * See docs/03-teknisk-arkitektur.md §5 and docs/01-designdokument.md §11 (one loading screen).
 */
import { Cache } from 'three'
import { decodeWrappedGlb, pub, WRAPPED_GLB } from './paths'

export type AssetKind = 'model' | 'texture' | 'hdri' | 'audio' | 'data' | 'other'

export interface AssetEntry {
  /** Public URL path, e.g. `/assets/models/props/prop_lantern_A.glb`. */
  url: string
  bytes: number
  kind: AssetKind
}

export interface AssetManifest {
  version: 1
  generatedAt: string
  totalBytes: number
  assets: AssetEntry[]
}

export interface LoadProgress {
  loadedBytes: number
  totalBytes: number
  loadedFiles: number
  totalFiles: number
  /** 0..1 */
  ratio: number
  current?: string
}

export function kindFromPath(path: string): AssetKind {
  const ext = path.toLowerCase().split('.').pop() ?? ''
  if (ext === 'glb' || ext === 'gltf') return 'model'
  if (ext === 'ktx2' || ext === 'png' || ext === 'jpg' || ext === 'jpeg' || ext === 'webp')
    return 'texture'
  if (ext === 'exr' || ext === 'hdr') return 'hdri'
  if (ext === 'ogg' || ext === 'mp3' || ext === 'webm' || ext === 'wav' || ext === 'opus')
    return 'audio'
  if (ext === 'json' || ext === 'bin') return 'data'
  return 'other'
}

const MANIFEST_URL = pub('/assets/assets.json')

export async function loadManifest(url = MANIFEST_URL): Promise<AssetManifest> {
  const res = await fetch(url)
  if (!res.ok) {
    console.warn(`[assets] no manifest at ${url} (${res.status}); run \`npm run assets\``)
    return { version: 1, generatedAt: '', totalBytes: 0, assets: [] }
  }
  return (await res.json()) as AssetManifest
}

/** Audio is handled by Howler (which needs its own decoding), so keep it out of THREE.Cache. */
function cacheable(entry: AssetEntry): boolean {
  return entry.kind !== 'audio'
}

async function fetchWithProgress(
  url: string,
  onBytes: (delta: number) => void,
): Promise<ArrayBuffer> {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`[assets] ${url}: HTTP ${res.status}`)
  if (!res.body) {
    const buf = await res.arrayBuffer()
    onBytes(buf.byteLength)
    return buf
  }
  const reader = res.body.getReader()
  const chunks: Uint8Array[] = []
  let size = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    chunks.push(value)
    size += value.byteLength
    onBytes(value.byteLength)
  }
  const out = new Uint8Array(size)
  let offset = 0
  for (const c of chunks) {
    out.set(c, offset)
    offset += c.byteLength
  }
  return out.buffer
}

/**
 * Download every asset in the manifest (a few in parallel), reporting progress.
 * Failed files are reported and skipped; the game decides whether that is fatal.
 */
export async function preloadAll(
  manifest: AssetManifest,
  onProgress: (p: LoadProgress) => void,
  concurrency = 4,
): Promise<{ failed: string[] }> {
  Cache.enabled = true
  const entries = manifest.assets
  const totalBytes = entries.reduce((sum, e) => sum + e.bytes, 0)
  const progress: LoadProgress = {
    loadedBytes: 0,
    totalBytes,
    loadedFiles: 0,
    totalFiles: entries.length,
    ratio: entries.length === 0 ? 1 : 0,
  }
  const failed: string[] = []
  const emit = () => {
    progress.ratio =
      totalBytes > 0
        ? Math.min(1, progress.loadedBytes / totalBytes)
        : progress.loadedFiles / Math.max(1, progress.totalFiles)
    onProgress({ ...progress })
  }
  emit()

  let next = 0
  const worker = async () => {
    while (next < entries.length) {
      const entry = entries[next++]!
      progress.current = entry.url
      try {
        const wrapped = WRAPPED_GLB && entry.url.endsWith('.glb')
        let buf = await fetchWithProgress(pub(wrapped ? entry.url + '.json' : entry.url), (d) => {
          progress.loadedBytes += d
          emit()
        })
        if (wrapped) buf = decodeWrappedGlb(new TextDecoder().decode(buf))
        // FileLoader (glTF, KTX2, EXR) looks files up under a 'file:' key
        if (cacheable(entry)) Cache.add(`file:${pub(entry.url)}`, buf)
      } catch (err) {
        console.error(err)
        failed.push(entry.url)
      }
      progress.loadedFiles++
      emit()
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, entries.length) }, worker))
  progress.current = undefined
  progress.loadedBytes = totalBytes
  emit()
  return { failed }
}
