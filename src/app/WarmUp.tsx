/**
 * Gets the world ready before the title card offers "Click to play": waits until the scene
 * has stopped growing (the nested Suspense parts: ground, trees, landmarks, zombies), compiles
 * every material, hidden ones included (buried zombies, the rock, effects), and draws a few
 * frames so the shadow map and the first view are already in place. Without it the first
 * second of play stutters as shaders compile and things pop in.
 */
import { useEffect } from 'react'
import { useThree } from '@react-three/fiber'
import type { Object3D } from 'three'
import { useGame } from '../state/game'

export function WarmUp() {
  const { gl, scene, camera } = useThree()
  useEffect(() => {
    let alive = true
    let last = -1
    let stable = 0
    const count = () => {
      let n = 0
      scene.traverse(() => n++)
      return n
    }
    const done = async () => {
      // compile everything, including what's hidden right now
      const hidden: Object3D[] = []
      scene.traverse((o) => {
        if (!o.visible) {
          hidden.push(o)
          o.visible = true
        }
      })
      try {
        await gl.compileAsync(scene, camera)
      } catch {
        gl.compile(scene, camera)
      }
      for (const o of hidden) o.visible = false
      if (!alive) return
      // a few frames: the shadow map, the instanced trees sorted, textures uploaded
      for (let i = 0; i < 3; i++) await new Promise((r) => requestAnimationFrame(r))
      if (alive) useGame.setState({ worldReady: true })
    }
    const tick = () => {
      if (!alive) return
      const n = count()
      stable = n === last ? stable + 1 : 0
      last = n
      if (stable >= 4) void done()
      else window.setTimeout(tick, 150)
    }
    tick()
    return () => {
      alive = false
    }
  }, [gl, scene, camera])
  return null
}
