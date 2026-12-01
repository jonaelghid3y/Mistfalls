/**
 * Minimap (top right): a round, moonlit map of the paths, streets and river around the
 * player, turned so that where the camera looks is always up. The next goal glows on it as
 * a gold star (pinned to the rim with an arrow when it's further away), and a short line
 * under the map says what to do. Drawn on a canvas straight from the level layout, so it
 * always matches the level.
 */
import { useEffect, useRef } from 'react'
import { playerState } from '../player/playerState'
import { cameraState } from '../camera/cameraState'
import { BOUNDS, LANDMARKS, STREETS, inWater, riverAt, walkDist } from '../world/level'

const PPM = 2 // base map pixels per metre
const SIZE = 172 // on-screen diameter, CSS px
const SCALE = 2.4 // on-screen px per metre (shows ~70 m across)

/** The way through the level, one goal at a time. */
const GOALS: Array<{ x: number; z: number; text: string; reach: number }> = [
  { x: 0, z: 24, text: 'Follow the forest path to the village', reach: 6 },
  { x: 0, z: -4, text: 'Find the village square', reach: 6 },
  { x: 0, z: -45, text: 'Go north to the clock tower', reach: 9 },
]

let baseCache: HTMLCanvasElement | null = null
function baseMap(): HTMLCanvasElement {
  if (baseCache) return baseCache
  const w = (BOUNDS.x1 - BOUNDS.x0) * PPM
  const h = (BOUNDS.z1 - BOUNDS.z0) * PPM
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const g = c.getContext('2d')!
  const img = g.createImageData(w, h)
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const x = BOUNDS.x0 + (i + 0.5) / PPM
      const z = BOUNDS.z0 + (j + 0.5) / PPM
      const k = (j * w + i) * 4
      const rv = riverAt(x, z)
      if (rv.d < rv.p.shore || inWater(x, z)) {
        img.data.set([38, 92, 112, 235], k)
        continue
      }
      const wd = walkDist(x, z)
      // packed earth where you can walk, a mossy fringe at its edge (the dark woods beyond)
      if (wd < 0) img.data.set([122, 104, 80, 240], k)
      else if (wd < 1.2) img.data.set([54, 74, 56, 200], k)
    }
  g.putImageData(img, 0, 0)
  // cobbled streets a shade brighter
  g.globalCompositeOperation = 'source-atop'
  g.strokeStyle = g.fillStyle = 'rgba(196, 188, 170, 0.7)'
  g.lineCap = g.lineJoin = 'round'
  for (const s of STREETS) {
    if (s.path) {
      g.lineWidth = (s.width ?? 4) * PPM * 0.8
      g.beginPath()
      s.path.forEach(([x, z], i) => {
        const u = (x - BOUNDS.x0) * PPM
        const v = (z - BOUNDS.z0) * PPM
        if (i) g.lineTo(u, v)
        else g.moveTo(u, v)
      })
      g.stroke()
    }
    if (s.circle) {
      g.beginPath()
      g.arc((s.circle[0] - BOUNDS.x0) * PPM, (s.circle[1] - BOUNDS.z0) * PPM, s.circle[2] * PPM * 0.9, 0, Math.PI * 2)
      g.fill()
    }
  }
  g.globalCompositeOperation = 'source-over'
  baseCache = c
  return c
}

/** Small landmark glyphs: tower, windmill, lantern tree. */
const MARKS: Array<{ x: number; z: number; glyph: string }> = [
  { x: LANDMARKS.tower[0], z: LANDMARKS.tower[1], glyph: '♜' },
  { x: LANDMARKS.windmill[0], z: LANDMARKS.windmill[1], glyph: '✣' },
  { x: LANDMARKS.lanternTree[0], z: LANDMARKS.lanternTree[1], glyph: '✦' },
]

export function Minimap() {
  const canvas = useRef<HTMLCanvasElement>(null)
  const label = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const cv = canvas.current!
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    cv.width = cv.height = SIZE * dpr
    const g = cv.getContext('2d')!
    let goal = 0
    let placed = false // the hero sits at the origin until the level places them
    let raf = 0
    let base: HTMLCanvasElement | null = null
    // build the base map after the first frames so it never stalls the start
    const t0 = window.setTimeout(() => (base = baseMap()), 300)
    const tick = () => {
      raf = requestAnimationFrame(tick)
      const px = playerState.position.x
      const pz = playerState.position.z
      const yaw = cameraState.yaw
      const rx = Math.cos(yaw)
      const rz = -Math.sin(yaw)
      const fx = -Math.sin(yaw)
      const fz = -Math.cos(yaw)
      const c = SIZE / 2
      const S = SCALE
      // world (x, z) -> map px, forward up
      const sx = (x: number, z: number) => c + S * ((x - px) * rx + (z - pz) * rz)
      const sy = (x: number, z: number) => c - S * ((x - px) * fx + (z - pz) * fz)

      // advance the goal when reached
      placed ||= px !== 0 || pz !== 0
      // (the way runs north, so walking past a goal counts as reaching it too)
      for (let G = GOALS[goal]!; placed && goal < GOALS.length - 1 && (Math.hypot(G.x - px, G.z - pz) < G.reach || pz < G.z - 4); G = GOALS[goal]!) goal++
      const cur = GOALS[goal]!
      if (label.current && label.current.textContent !== cur.text) label.current.textContent = cur.text

      g.setTransform(dpr, 0, 0, dpr, 0, 0)
      g.clearRect(0, 0, SIZE, SIZE)
      g.save()
      g.beginPath()
      g.arc(c, c, c - 3, 0, Math.PI * 2)
      g.clip()
      g.fillStyle = 'rgba(16, 24, 20, 0.85)'
      g.fillRect(0, 0, SIZE, SIZE)
      if (base) {
        const k = S / PPM
        g.setTransform(
          dpr * k * rx,
          dpr * -k * fx,
          dpr * k * rz,
          dpr * -k * fz,
          dpr * sx(BOUNDS.x0, BOUNDS.z0),
          dpr * sy(BOUNDS.x0, BOUNDS.z0),
        )
        g.imageSmoothingEnabled = true
        g.drawImage(base, 0, 0)
        g.setTransform(dpr, 0, 0, dpr, 0, 0)
      }
      // landmarks
      g.font = '11px serif'
      g.textAlign = 'center'
      g.textBaseline = 'middle'
      g.fillStyle = 'rgba(255, 226, 170, 0.95)'
      for (const m of MARKS) g.fillText(m.glyph, sx(m.x, m.z), sy(m.x, m.z))
      // the goal: a pulsing star, or an arrow on the rim when it's off the map
      const gx = sx(cur.x, cur.z) - c
      const gy = sy(cur.x, cur.z) - c
      const gd = Math.hypot(gx, gy)
      const pulse = 0.75 + 0.25 * Math.sin(performance.now() / 260)
      const rim = c - 14
      const ax = gd > rim ? (gx / gd) * rim : gx
      const ay = gd > rim ? (gy / gd) * rim : gy
      g.save()
      g.translate(c + ax, c + ay)
      g.shadowColor = '#ffb347'
      g.shadowBlur = 10 * pulse
      g.fillStyle = `rgba(255, 206, 110, ${0.75 + 0.25 * pulse})`
      if (gd > rim) {
        g.rotate(Math.atan2(gy, gx))
        g.beginPath()
        g.moveTo(8, 0)
        g.lineTo(-5, -6)
        g.lineTo(-2, 0)
        g.lineTo(-5, 6)
        g.closePath()
        g.fill()
      } else {
        g.beginPath()
        for (let i = 0; i < 8; i++) {
          const r = i % 2 ? 2.6 : 6.5 * pulse + 1
          const a = (i / 8) * Math.PI * 2 - Math.PI / 2
          g.lineTo(Math.cos(a) * r, Math.sin(a) * r)
        }
        g.closePath()
        g.fill()
      }
      g.restore()
      // the player: an arrow pointing where they face, relative to the view
      const pf = playerState.facing
      const dirX = Math.sin(pf) * rx + Math.cos(pf) * rz
      const dirY = -(Math.sin(pf) * fx + Math.cos(pf) * fz)
      g.save()
      g.translate(c, c)
      g.rotate(Math.atan2(dirY, dirX) + Math.PI / 2)
      g.fillStyle = '#ffffff'
      g.shadowColor = '#000'
      g.shadowBlur = 4
      g.beginPath()
      g.moveTo(0, -7)
      g.lineTo(5, 5)
      g.lineTo(0, 2.5)
      g.lineTo(-5, 5)
      g.closePath()
      g.fill()
      g.restore()
      g.restore()
      // the rim
      g.strokeStyle = 'rgba(214, 176, 106, 0.85)'
      g.lineWidth = 2
      g.beginPath()
      g.arc(c, c, c - 3, 0, Math.PI * 2)
      g.stroke()
      g.strokeStyle = 'rgba(12, 11, 15, 0.7)'
      g.lineWidth = 6
      g.beginPath()
      g.arc(c, c, c - 7, 0, Math.PI * 2)
      g.stroke()
    }
    raf = requestAnimationFrame(tick)
    return () => {
      cancelAnimationFrame(raf)
      window.clearTimeout(t0)
    }
  }, [])
  return (
    <div className="minimap">
      <canvas ref={canvas} style={{ width: SIZE, height: SIZE }} />
      <div ref={label} className="minimap-goal" />
    </div>
  )
}
