/**
 * Public file URL that respects Vite's `base`, so the build works both at a site root and
 * from a sub-path (test links, GitHub Pages). Pass the root-relative path, e.g. `/assets/x.glb`.
 */
export function pub(path: string): string {
  const base = import.meta.env.BASE_URL ?? '/'
  // The shareable web build stores models as JSON glTF with embedded buffers
  // (scripts/build-web.mts), because the host only serves standard web file types.
  if (import.meta.env.VITE_EMBEDDED_GLTF) path = path.replace(/\.glb$/, '.gltf.json')
  return base.replace(/\/$/, '') + (path.startsWith('/') ? path : '/' + path)
}
