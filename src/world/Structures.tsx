/**
 * Placeholder crossings built in code until proper models exist: Stenbron (the stone bridge
 * over the river west of the windmill), the jetty where the boat lands, the stumps of the
 * ruined bridge in the south-west and stepping stones where Kråkstigen fords the creek.
 */
import { useMemo } from 'react'
import { CuboidCollider, RigidBody } from '@react-three/rapier'
import {
  BoxGeometry,
  BufferGeometry,
  CircleGeometry,
  CylinderGeometry,
  DodecahedronGeometry,
  MeshBasicMaterial,
  MeshStandardMaterial,
} from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { BRIDGE, JETTY, LANDMARKS, rng, terrainHeight } from './level'

const stone = new MeshStandardMaterial({ color: '#4b4652', roughness: 0.95, flatShading: true })
const wood = new MeshStandardMaterial({ color: '#3a2a24', roughness: 0.9, flatShading: true })
const shadowMat = new MeshBasicMaterial({ color: '#07060a' })

function bridgeGeo() {
  const len = BRIDGE.x1 - BRIDGE.x0
  const wid = BRIDGE.z1 - BRIDGE.z0
  const cx = (BRIDGE.x0 + BRIDGE.x1) / 2
  const parts: BufferGeometry[] = []
  // the body, deep enough to stand in the riverbed
  parts.push(new BoxGeometry(len - 2, 2.2, wid).translate(cx, BRIDGE.top - 1.1, BRIDGE.z))
  // tapering ramps at either end
  parts.push(new BoxGeometry(1.2, 0.5, wid).translate(BRIDGE.x0 + 0.6, BRIDGE.top - 0.25, BRIDGE.z))
  parts.push(new BoxGeometry(1.2, 0.5, wid).translate(BRIDGE.x1 - 0.6, BRIDGE.top - 0.25, BRIDGE.z))
  // parapets, broken in places
  const r = rng(5)
  for (const side of [-1, 1]) {
    for (let x = BRIDGE.x0 + 1.2; x < BRIDGE.x1 - 1.2; x += 1.1) {
      if (r() < 0.12) continue
      const h = 0.55 + r() * 0.2
      parts.push(new BoxGeometry(1.05, h, 0.32).translate(x + 0.55, BRIDGE.top + h / 2, BRIDGE.z + side * (wid / 2 - 0.16)))
    }
  }
  const g = mergeGeometries(parts.map((p) => p.toNonIndexed()))!
  g.computeVertexNormals()
  return g
}

/** Dark arch openings on both faces, so the water seems to run under. */
function archGeo() {
  const wid = BRIDGE.z1 - BRIDGE.z0
  const parts: BufferGeometry[] = []
  for (const x of [-37.4, -32.4]) {
    for (const side of [-1, 1]) {
      const a = new CircleGeometry(1.6, 14, 0, Math.PI)
      if (side < 0) a.rotateY(Math.PI)
      a.translate(x, -1.8, BRIDGE.z + side * (wid / 2 + 0.01))
      parts.push(a)
    }
  }
  return mergeGeometries(parts)!
}

function jettyGeo() {
  const parts: BufferGeometry[] = []
  const r = rng(12)
  const cx = (JETTY.x0 + JETTY.x1) / 2
  const w = JETTY.x1 - JETTY.x0
  for (let z = JETTY.z0 + 0.2; z < JETTY.z1; z += 0.42) {
    if (z > JETTY.z1 - 1.6 && r() < 0.3) continue // a few planks rotted through at the end
    parts.push(
      new BoxGeometry(w + (r() - 0.5) * 0.3, 0.08, 0.36)
        .rotateY((r() - 0.5) * 0.06)
        .translate(cx + (r() - 0.5) * 0.12, JETTY.top - 0.04 - r() * 0.03, z),
    )
  }
  for (let z = JETTY.z0 + 1.2; z < JETTY.z1; z += 2.1) {
    for (const x of [JETTY.x0 + 0.1, JETTY.x1 - 0.1]) {
      const h = 2.4 + r() * 0.5
      parts.push(new CylinderGeometry(0.11, 0.13, h, 6).translate(x, JETTY.top + 0.25 - h / 2, z))
    }
  }
  // two mooring posts sticking up at the end
  parts.push(new CylinderGeometry(0.12, 0.14, 1.1, 6).translate(JETTY.x0 + 0.1, JETTY.top + 0.4, JETTY.z1 - 0.3))
  parts.push(new CylinderGeometry(0.12, 0.14, 0.9, 6).translate(JETTY.x1 - 0.1, JETTY.top + 0.3, JETTY.z1 - 0.3))
  const g = mergeGeometries(parts.map((p) => p.toNonIndexed()))!
  g.computeVertexNormals()
  return g
}

function ruinGeo() {
  const [rx, rz] = LANDMARKS.ruinedBridge
  const parts: BufferGeometry[] = []
  // a stump on each bank with a broken-off stretch of deck reaching out over the water
  for (const side of [-1, 1]) {
    const x = rx + side * 5.2
    const y = terrainHeight(x, rz)
    parts.push(new BoxGeometry(2.4, 3, 3).translate(x, y - 0.6, rz))
    parts.push(new BoxGeometry(2.2, 0.5, 2.8).rotateZ(side * 0.12).translate(x - side * 2.2, y + 0.75, rz))
  }
  // a pier standing alone mid-stream and the rubble of the fallen span
  parts.push(new BoxGeometry(1.4, 2.6, 2.4).rotateZ(0.08).translate(rx, -1.0, rz))
  const r = rng(3)
  for (let i = 0; i < 7; i++)
    parts.push(new DodecahedronGeometry(0.45 + r() * 0.35, 0).translate(rx + (r() - 0.5) * 5, -0.55, rz + (r() - 0.5) * 3))
  const g = mergeGeometries(parts.map((p) => (p.index ? p.toNonIndexed() : p)))!
  g.computeVertexNormals()
  return g
}

function steppingStones() {
  const parts: BufferGeometry[] = []
  const pts: Array<[number, number]> = [
    [-36.7, -37.5],
    [-35.8, -37.1],
    [-34.9, -36.6],
  ]
  for (const [x, z] of pts) parts.push(new CylinderGeometry(0.45, 0.55, 0.5, 7).toNonIndexed().translate(x, -0.18, z))
  const g = mergeGeometries(parts)!
  g.computeVertexNormals()
  return g
}

export function Structures() {
  const g = useMemo(
    () => ({ bridge: bridgeGeo(), arches: archGeo(), jetty: jettyGeo(), ruin: ruinGeo(), stones: steppingStones() }),
    [],
  )
  const wid = BRIDGE.z1 - BRIDGE.z0
  return (
    <>
      <mesh geometry={g.bridge} material={stone} castShadow receiveShadow />
      <mesh geometry={g.arches} material={shadowMat} />
      <mesh geometry={g.jetty} material={wood} castShadow receiveShadow />
      <mesh geometry={g.ruin} material={stone} receiveShadow />
      <mesh geometry={g.stones} material={stone} receiveShadow />
      <RigidBody type="fixed" colliders={false}>
        {/* decks: flat tops to walk on */}
        <CuboidCollider
          args={[(BRIDGE.x1 - BRIDGE.x0) / 2, 0.6, wid / 2]}
          position={[(BRIDGE.x0 + BRIDGE.x1) / 2, BRIDGE.top - 0.6, BRIDGE.z]}
        />
        <CuboidCollider
          args={[(JETTY.x1 - JETTY.x0) / 2, 0.4, (JETTY.z1 - JETTY.z0) / 2]}
          position={[(JETTY.x0 + JETTY.x1) / 2, JETTY.top - 0.4, (JETTY.z0 + JETTY.z1) / 2]}
        />
      </RigidBody>
    </>
  )
}
