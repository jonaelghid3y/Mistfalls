/**
 * Mixamo FBX clips -> one small glb with just the skeleton and the clips, for the
 * retargeter (src/player/retarget.ts, MIXAMO_MAP).
 *   npx tsx scripts/fbx-anims.mts out.glb name=file.fbx [name=file.fbx ...]
 * Each clip is resampled to 30 fps; scale tracks are dropped; the hips keep their position track.
 */
import { readFileSync } from 'node:fs'
import { Document, NodeIO, type Node as GNode } from '@gltf-transform/core'
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js'
import type { Object3D, KeyframeTrack } from 'three'

const [out, ...pairs] = process.argv.slice(2)
if (!out || !pairs.length) throw new Error('usage: fbx-anims out.glb name=file.fbx ...')
const parse = (f: string) => {
  const b = readFileSync(f)
  return new FBXLoader().parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.length) as ArrayBuffer, '')
}
const doc = new Document()
const buf = doc.createBuffer()
const scene = doc.createScene()
const nodes = new Map<string, GNode>()
// skeleton from the first file
const first = parse(pairs[0]!.split('=')[1]!)
const walk = (o: Object3D, parent: GNode | null) => {
  if (!(o as { isBone?: boolean }).isBone && o !== first) {
    for (const c of o.children) walk(c, parent)
    return
  }
  let n = parent
  if (o !== first) {
    n = doc.createNode(o.name).setTranslation(o.position.toArray() as [number, number, number]).setRotation(o.quaternion.toArray() as [number, number, number, number])
    nodes.set(o.name, n)
    if (parent) parent.addChild(n)
    else scene.addChild(n)
  }
  for (const c of o.children) walk(c, n)
}
walk(first, null)
for (const p of pairs) {
  const [name, file] = p.split('=') as [string, string]
  const clip = parse(file).animations[0]!
  const anim = doc.createAnimation(name)
  for (const t of clip.tracks as KeyframeTrack[]) {
    const [bone, prop] = t.name.split('.') as [string, string]
    const node = nodes.get(bone)
    if (!node || prop === 'scale') continue
    if (prop === 'position' && !/Hips$/.test(bone)) continue
    const path = prop === 'quaternion' ? 'rotation' : 'translation'
    const input = doc.createAccessor().setType('SCALAR').setArray(new Float32Array(t.times)).setBuffer(buf)
    const output = doc.createAccessor().setType(path === 'rotation' ? 'VEC4' : 'VEC3').setArray(new Float32Array(t.values)).setBuffer(buf)
    const s = doc.createAnimationSampler().setInput(input).setOutput(output).setInterpolation('LINEAR')
    anim.addSampler(s).addChannel(doc.createAnimationChannel().setTargetNode(node).setTargetPath(path).setSampler(s))
  }
  console.log(name, clip.duration.toFixed(2) + 's')
}
await new NodeIO().write(out, doc)
