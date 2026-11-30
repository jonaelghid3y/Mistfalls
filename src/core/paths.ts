/**
 * Public file URL that respects Vite's `base`, so the build works both at a site root and
 * from a sub-path (test links, GitHub Pages). Pass the root-relative path, e.g. `/assets/x.glb`.
 */
export function pub(path: string): string {
  const base = import.meta.env.BASE_URL ?? '/'
  return base.replace(/\/$/, '') + (path.startsWith('/') ? path : '/' + path)
}

/**
 * The shareable web build (scripts/build-web.mts) ships each .glb as `<name>.glb.json`, a JSON
 * string of the file in base64, because the link host only serves standard web file types and
 * blocks data: URLs. The preloader decodes it and caches the bytes under the .glb URL.
 */
export const WRAPPED_GLB = !!import.meta.env.VITE_EMBEDDED_GLTF

export function decodeWrappedGlb(text: string): ArrayBuffer {
  const b64 = JSON.parse(text) as string
  const bin = atob(b64)
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out.buffer
}
