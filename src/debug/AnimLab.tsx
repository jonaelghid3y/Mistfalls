/**
 * Dev contact sheet for the real in-game animator: `?animlab&seq=combo&n=8` shows the player
 * character in a row, each one simulated through the scripted input up to an even step of the
 * sequence (weapon included). `?animlab&clip=Running_A` shows a raw retargeted clip instead.
 * Use with `?cam=`.
 */
import { useMemo } from 'react'
import { Mesh, MeshStandardMaterial, type Object3D } from 'three'
import { clone as skeletonClone } from 'three/examples/jsm/utils/SkeletonUtils.js'
import { useModel } from '../core/gltf'
import { autoRig } from '../player/autoRig'
import { Retargeter } from '../player/retarget'
import { ANIM_URL, WANDERER } from '../player/characterDef'
import { WANDERER_RIG } from '../player/rigSpecs'
import { CharacterModel } from '../player/CharacterModel'
import { SCRIPTS } from './animScripts'

const P = new URLSearchParams(window.location.search)

export function AnimLab() {
  const n = Number(P.get('n') ?? 6)
  const seq = P.get('seq')
  const v = WANDERER.visual
  if (P.has('kat') && v.kind === 'autorig' && v.weapon?.url) return <KatanaView url={v.weapon.url} />
  return (
    <>
      <color attach="background" args={['#2b2833']} />
      <hemisphereLight args={['#ffffff', '#444455', 1.2]} />
      <directionalLight position={[2, 4, 5]} intensity={2} />
      {seq && SCRIPTS[seq] && v.kind === 'autorig' ? (
        Array.from({ length: n }, (_, i) => (
          <group key={i} position={[(i - (n - 1) / 2) * 0.9, 0, 0]} rotation-y={Number(P.get('ry') ?? 0)}>
            <CharacterModel
              url={v.url}
              rig={v.rig}
              height={WANDERER.height}
              weapon={v.weapon}
              script={SCRIPTS[seq]!.at}
              scrubTo={P.has('at') ? Number(P.get('at')) : (SCRIPTS[seq]!.length * i) / Math.max(1, n - 1)}
            />
          </group>
        ))
      ) : (
        <RawClips n={n} />
      )}
      <mesh rotation-x={-Math.PI / 2}>
        <planeGeometry args={[30, 30]} />
        <meshStandardMaterial color="#3a3640" />
      </mesh>
    </>
  )
}

function RawClips({ n }: { n: number }) {
  const char = useModel(WANDERER.visual.kind === 'autorig' ? WANDERER.visual.url : '')
  const anims = useModel(ANIM_URL)
  const clipName = P.get('clip') ?? 'Idle'
  const items = useMemo(() => {
    const out: Object3D[] = []
    let src: Mesh | null = null
    char.scene.updateMatrixWorld(true)
    char.scene.traverse((o) => {
      if (!src && (o as Mesh).isMesh) src = o as Mesh
    })
    const m = src as unknown as Mesh
    const clip = anims.animations.find((a) => a.name === clipName)
    if (!clip) console.warn('no clip', clipName, anims.animations.map((a) => a.name))
    for (let i = 0; i < n; i++) {
      const geo = m.geometry.clone().applyMatrix4(m.matrixWorld)
      const rig = autoRig(geo, (m.material as MeshStandardMaterial).clone(), WANDERER_RIG)
      const rt = new Retargeter(skeletonClone(anims.scene), rig.bones, rig.rest, WANDERER_RIG)
      if (clip) {
        rt.clip(clip).play()
        rt.mixer.setTime((clip.duration * i) / Math.max(1, n - (P.has('loop') ? 0 : 1)))
      }
      rt.apply()
      rig.mesh.position.x = (i - (n - 1) / 2) * 0.75
      out.push(rig.mesh)
    }
    return out
  }, [char, anims, clipName, n])
  return (
    <group scale={1.1}>
      {items.map((o, i) => (
        <primitive key={i} object={o} />
      ))}
    </group>
  )
}

/** `?animlab&kat`: the raw weapon glb, to see how sword and scabbard are laid out. */
function KatanaView({ url }: { url: string }) {
  const g = useModel(url)
  const scene = useMemo(() => {
    const c = g.scene.clone(true)
    const sh = c.getObjectByName('sheath')
    if (sh) sh.position.x += 0.4
    const wr = c.getObjectByName('sheath_wrap')
    if (wr) wr.position.x += 0.8
    return c
  }, [g])
  return (
    <>
      <color attach="background" args={['#2b2833']} />
      <hemisphereLight args={['#ffffff', '#444455', 1.5]} />
      <primitive object={scene} />
    </>
  )
}
