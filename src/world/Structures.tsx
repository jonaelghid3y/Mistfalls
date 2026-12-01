/**
 * The jetty where the boat lands, built in code until a proper model exists.
 */
import { useMemo } from 'react'
import { CuboidCollider, RigidBody } from '@react-three/rapier'
import { BoxGeometry, BufferGeometry, CylinderGeometry, MeshStandardMaterial } from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { JETTY, rng } from './level'

const wood = new MeshStandardMaterial({ color: '#3a2a24', roughness: 0.9, flatShading: true })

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

export function Structures() {
  const g = useMemo(
    // (Stenbron, the ruined bridge and the stepping stones went with the west of the map)
    () => ({ jetty: jettyGeo() }),
    [],
  )
  return (
    <>
      <mesh geometry={g.jetty} material={wood} castShadow receiveShadow />
      <RigidBody type="fixed" colliders={false}>
        {/* the jetty deck: a flat top to walk on */}
        <CuboidCollider
          args={[(JETTY.x1 - JETTY.x0) / 2, 0.4, (JETTY.z1 - JETTY.z0) / 2]}
          position={[(JETTY.x0 + JETTY.x1) / 2, JETTY.top - 0.4, (JETTY.z0 + JETTY.z1) / 2]}
        />
      </RigidBody>
    </>
  )
}
