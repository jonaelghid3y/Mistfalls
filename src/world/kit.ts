/**
 * The village kit: one glb with named nodes sharing one texture atlas (split from Jonael's
 * Tripo village by scripts/split-kit.ts). Each piece is re-centred so its origin sits at the
 * bottom centre of its bounds, which makes placement in metres trivial.
 */
import { useMemo } from 'react'
import { Box3, BufferGeometry, Material, Mesh, MeshStandardMaterial, Vector3, type Object3D } from 'three'
import { useModel } from '../core/gltf'
import { pub } from '../core/paths'

export const KIT_URL = pub('/assets/models/levels/village_kit.glb')
/** The Tripo level kits (scripts/import-tripo.mts), same layout as the village kit. */
export const KITS = {
  village: KIT_URL,
  tower: pub('/assets/models/levels/clock_tower.glb'),
  lanternTree: pub('/assets/models/levels/lantern_tree.glb'),
  trees: pub('/assets/models/levels/trees.glb'),
  graveyard: pub('/assets/models/levels/graveyard.glb'),
  magic: pub('/assets/models/levels/magic.glb'),
  willow: pub('/assets/models/levels/willow.glb'),
  glowshroom: pub('/assets/models/levels/glowshroom.glb'),
}

export interface KitPiece {
  geometry: BufferGeometry
  material: Material
  /** Size in kit units. */
  size: Vector3
  /** Far LOD (`<name>__lod1` in the kit), if the piece is big enough to have one. */
  far?: BufferGeometry
}

/** Beyond this distance (metres) pieces with a far LOD switch to it. */
export const LOD_DISTANCE = 20

const cache = new WeakMap<Object3D, Map<string, KitPiece>>()

/** Windows in the atlas are painted warm yellow; let them glow at dusk. */
export function addWindowGlow(
  mat: MeshStandardMaterial,
  extra?: (shader: Parameters<MeshStandardMaterial['onBeforeCompile']>[0]) => void,
  key = 'kit-window-glow',
) {
  mat.onBeforeCompile = (shader) => {
    extra?.(shader)
    shader.uniforms.uGlow = { value: 2.6 }
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uGlow;')
      .replace(
        '#include <emissivemap_fragment>',
        /* glsl */ `#include <emissivemap_fragment>
        {
          vec3 c = diffuseColor.rgb;
          float warm = smoothstep(0.35, 0.6, c.r) * smoothstep(0.2, 0.42, c.g) * (1.0 - smoothstep(0.12, 0.3, c.b));
          float sat = smoothstep(0.25, 0.45, c.r - c.b);
          totalEmissiveRadiance += c * warm * sat * uGlow;
        }`,
      )
  }
  mat.customProgramCacheKey = () => key
}

/**
 * Where the piece meets the ground. Houses in the kit stand on a plinth with a few stray
 * low vertices (steps, posts) poking below it; if the lowest 1 % sits far below the lowest
 * 5 %, the plinth is the real base and the strays sink into the ground.
 */
function baseLevel(g: BufferGeometry, minY: number): number {
  const pos = g.getAttribute('position')
  const ys = new Float32Array(pos.count)
  for (let i = 0; i < pos.count; i++) ys[i] = pos.getY(i)
  ys.sort()
  const p1 = ys[Math.floor(ys.length * 0.01)]!
  const p5 = ys[Math.floor(ys.length * 0.05)]!
  return p5 - p1 > 0.05 ? p5 - 0.004 : minY
}

export function useKit(url: string = KIT_URL): Map<string, KitPiece> {
  const gltf = useModel(url)
  return useMemo(() => {
    const hit = cache.get(gltf.scene)
    if (hit) return hit
    const out = new Map<string, KitPiece>()
    let shared: MeshStandardMaterial | null = null
    const box = new Box3()
    const offsets = new Map<string, Vector3>()
    gltf.scene.updateMatrixWorld(true)
    for (const node of gltf.scene.children) {
      let mesh: Mesh | null = null
      node.traverse((o) => {
        if (!mesh && (o as Mesh).isMesh) mesh = o as Mesh
      })
      if (!mesh) continue
      const m = mesh as Mesh
      const g = m.geometry.clone()
      g.applyMatrix4(m.matrixWorld)
      g.computeBoundingBox()
      box.copy(g.boundingBox!)
      // a far LOD must sit exactly where its piece sits: reuse the piece's offset
      const baseName = node.name.endsWith('__lod1') ? node.name.slice(0, -6) : null
      const known = baseName ? offsets.get(baseName) : undefined
      const c = box.getCenter(new Vector3())
      const off = known ?? new Vector3(c.x, baseLevel(g, box.min.y), c.z)
      offsets.set(node.name, off)
      g.translate(-off.x, -off.y, -off.z)
      g.computeBoundingSphere()
      if (!shared) {
        shared = (m.material as MeshStandardMaterial).clone()
        shared.roughness = 0.85
        shared.metalness = 0
        addWindowGlow(shared)
      }
      g.computeBoundingBox()
      const size = new Vector3(box.max.x - box.min.x, g.boundingBox!.max.y, box.max.z - box.min.z)
      out.set(node.name, { geometry: g, material: shared, size })
    }
    // far LODs are fitted onto their piece: the kit's __lod1 nodes don't carry the piece's
    // node scale (they come out ~4x too big), so scale each to its piece's height and stand
    // it on the same footprint
    for (const [name, piece] of out) {
      if (!name.endsWith('__lod1')) continue
      const base = out.get(name.slice(0, -6))
      if (base) {
        const g = piece.geometry
        g.computeBoundingBox()
        base.geometry.computeBoundingBox()
        const fb = g.boundingBox!
        const bb = base.geometry.boundingBox!
        const k = (bb.max.y - bb.min.y) / Math.max(1e-6, fb.max.y - fb.min.y)
        g.translate(-(fb.min.x + fb.max.x) / 2, -fb.min.y, -(fb.min.z + fb.max.z) / 2)
        g.scale(k, k, k)
        g.translate((bb.min.x + bb.max.x) / 2, bb.min.y, (bb.min.z + bb.max.z) / 2)
        g.computeBoundingBox()
        g.computeBoundingSphere()
        base.far = g
      }
      out.delete(name)
    }
    cache.set(gltf.scene, out)
    return out
  }, [gltf])
}
