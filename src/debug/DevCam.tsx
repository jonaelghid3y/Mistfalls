import { useFrame } from '@react-three/fiber'

/** Dev aid: `?cam=x,y,z,tx,ty,tz` pins the camera (screenshots, layout checks). */
const CAM = new URLSearchParams(window.location.search).get('cam')?.split(',').map(Number)

export function DevCam() {
  useFrame(({ camera }) => {
    const live = import.meta.env.DEV ? (window as unknown as { __devcam?: number[] }).__devcam : undefined
    if (live && live.length >= 6) {
      camera.position.set(live[0]!, live[1]!, live[2]!)
      camera.lookAt(live[3]!, live[4]!, live[5]!)
      return
    }
    if (!CAM || CAM.length < 6) return
    camera.position.set(CAM[0]!, CAM[1]!, CAM[2]!)
    camera.lookAt(CAM[3]!, CAM[4]!, CAM[5]!)
  }, 1)
  return null
}
