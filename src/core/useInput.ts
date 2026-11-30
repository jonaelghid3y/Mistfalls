import { useEffect } from 'react'
import { useThree } from '@react-three/fiber'
import { input } from './input'
import { useSettings } from '../state/settings'

/** Attaches the global Input to the canvas and keeps its settings in sync. */
export function useInputAttach() {
  const gl = useThree((s) => s.gl)
  const sensitivity = useSettings((s) => s.mouseSensitivity)
  const invertY = useSettings((s) => s.invertY)

  useEffect(() => {
    input.attach(gl.domElement)
    return () => input.detach()
  }, [gl])

  useEffect(() => {
    input.mouseSensitivity = sensitivity
    input.invertY = invertY
  }, [sensitivity, invertY])
}
