/**
 * Writes assets-src/test/pipeline_test.glb: a cube with 2048² colour + normal textures.
 * Only used to verify that `npm run assets` resizes, KTX2-encodes and meshopt-compresses.
 * It is a pipeline fixture, never game content.
 */
import path from 'node:path'
import { Document, NodeIO } from '@gltf-transform/core'
import sharp from 'sharp'

const OUT = path.resolve(import.meta.dirname, '..', 'assets-src', 'test', 'pipeline_test.glb')

async function noisePng(size: number, base: [number, number, number]): Promise<Uint8Array> {
  const px = Buffer.alloc(size * size * 3)
  for (let i = 0; i < size * size; i++) {
    const n = ((i % size) / size + Math.floor(i / size) / size) / 2
    for (let c = 0; c < 3; c++) px[i * 3 + c] = Math.max(0, Math.min(255, base[c]! + n * 40))
  }
  return new Uint8Array(
    await sharp(px, { raw: { width: size, height: size, channels: 3 } })
      .png()
      .toBuffer(),
  )
}

async function main() {
  const doc = new Document()
  const buffer = doc.createBuffer()
  // 24-vertex cube (unique normals/uvs per face)
  const faces = [
    [
      [1, 0, 0],
      [0, 0, -1],
    ],
    [
      [-1, 0, 0],
      [0, 0, 1],
    ],
    [
      [0, 1, 0],
      [1, 0, 0],
    ],
    [
      [0, -1, 0],
      [1, 0, 0],
    ],
    [
      [0, 0, 1],
      [1, 0, 0],
    ],
    [
      [0, 0, -1],
      [-1, 0, 0],
    ],
  ] as const
  const pos: number[] = [],
    nrm: number[] = [],
    uv: number[] = [],
    idx: number[] = []
  faces.forEach(([n, u], f) => {
    const v = [n[1] * u[2] - n[2] * u[1], n[2] * u[0] - n[0] * u[2], n[0] * u[1] - n[1] * u[0]]
    const corners = [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ] as const
    for (const [a, b] of corners) {
      for (let k = 0; k < 3; k++) pos.push(0.5 * (n[k]! + a * u[k]! + b * v[k]!))
      nrm.push(...n)
      uv.push((a + 1) / 2, (1 - b) / 2)
    }
    const o = f * 4
    idx.push(o, o + 1, o + 2, o, o + 2, o + 3)
  })
  const acc = (
    type: 'VEC3' | 'VEC2' | 'SCALAR',
    arr: Float32Array<ArrayBuffer> | Uint16Array<ArrayBuffer>,
  ) => doc.createAccessor().setType(type).setArray(arr).setBuffer(buffer)
  const color = doc
    .createTexture('color')
    .setImage(await noisePng(2048, [120, 90, 160]))
    .setMimeType('image/png')
  const normal = doc
    .createTexture('normal')
    .setImage(await noisePng(2048, [128, 128, 255]))
    .setMimeType('image/png')
  const mat = doc
    .createMaterial('test')
    .setBaseColorTexture(color)
    .setNormalTexture(normal)
    .setRoughnessFactor(0.8)
  const prim = doc
    .createPrimitive()
    .setAttribute('POSITION', acc('VEC3', new Float32Array(pos)))
    .setAttribute('NORMAL', acc('VEC3', new Float32Array(nrm)))
    .setAttribute('TEXCOORD_0', acc('VEC2', new Float32Array(uv)))
    .setIndices(acc('SCALAR', new Uint16Array(idx)))
    .setMaterial(mat)
  const mesh = doc.createMesh('pipeline_test').addPrimitive(prim)
  doc.createScene().addChild(doc.createNode('pipeline_test').setMesh(mesh))
  await new NodeIO().write(OUT, doc)
  console.log('wrote', OUT)
}
main()
