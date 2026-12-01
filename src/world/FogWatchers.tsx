/**
 * Eyes in the fog: now and then a pair of glowing eyes opens at the edge of sight, watches,
 * blinks, and is gone. Walk toward them and they are never there. Only sprites (cheap).
 */
import { useMemo } from 'react'
import { useFrame } from '@react-three/fiber'
import { AdditiveBlending, CanvasTexture, Group, Sprite, SpriteMaterial } from 'three'
import { playerState } from '../player/playerState'

const PAIRS = 4

interface Watcher {
  g: Group
  mat: SpriteMaterial
  t: number
  life: number
  wait: number
  blinkAt: number
  on: boolean
}

function glow(): CanvasTexture {
  const c = document.createElement('canvas')
  c.width = c.height = 32
  const x = c.getContext('2d')!
  const grd = x.createRadialGradient(16, 16, 0, 16, 16, 16)
  grd.addColorStop(0, 'rgba(255,255,255,1)')
  grd.addColorStop(0.3, 'rgba(255,255,255,0.7)')
  grd.addColorStop(1, 'rgba(255,255,255,0)')
  x.fillStyle = grd
  x.fillRect(0, 0, 32, 32)
  return new CanvasTexture(c)
}

export function FogWatchers() {
  const watchers = useMemo<Watcher[]>(() => {
    const tex = glow()
    return Array.from({ length: PAIRS }, (_, i) => {
      const mat = new SpriteMaterial({ map: tex, color: i % 2 ? '#ff3020' : '#a8ff40', blending: AdditiveBlending, depthWrite: false, toneMapped: false, transparent: true })
      const g = new Group()
      for (const side of [-1, 1]) {
        const s = new Sprite(mat)
        s.position.set(side * 0.09, 0, 0)
        s.scale.setScalar(0.16)
        g.add(s)
      }
      g.visible = false
      return { g, mat, t: 0, life: 0, wait: 6 + i * 7 + Math.random() * 8, blinkAt: 0, on: false }
    })
  }, [])

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05)
    const p = playerState.position
    for (const w of watchers) {
      if (!w.on) {
        w.wait -= dt
        if (w.wait > 0) continue
        // open somewhere at the edge of sight, low, as if something crouches there
        const a = Math.random() * Math.PI * 2
        const d = 15 + Math.random() * 7
        w.g.position.set(p.x + Math.sin(a) * d, (p.y - 0.5) + 0.5 + Math.random() * 0.9, p.z + Math.cos(a) * d)
        w.on = true
        w.t = 0
        w.life = 3 + Math.random() * 4
        w.blinkAt = 0.8 + Math.random() * (w.life - 1.5)
        w.g.visible = true
      }
      w.t += dt
      const near = Math.hypot(w.g.position.x - p.x, w.g.position.z - p.z) < 10
      const fadeIn = Math.min(1, w.t / 0.6)
      const fadeOut = Math.min(1, (w.life - w.t) / 0.3)
      const blink = Math.abs(w.t - w.blinkAt) < 0.08 ? 0 : 1
      w.mat.opacity = Math.max(0, fadeIn * fadeOut * blink) * 0.9
      if (w.t >= w.life || near) {
        // gone the instant you get close
        w.on = false
        w.g.visible = false
        w.wait = 8 + Math.random() * 14
      }
    }
  })

  return (
    <>
      {watchers.map((w, i) => (
        <primitive key={i} object={w.g} />
      ))}
    </>
  )
}
