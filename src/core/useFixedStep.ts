import { useEffect, useRef } from 'react'
import { gameLoop } from './loop'

/** Subscribe a component to the fixed-step loop for its lifetime. */
export function useFixedStep(fn: (dt: number, simTime: number) => void, priority = 0) {
  const ref = useRef(fn)
  useEffect(() => {
    ref.current = fn
  })
  useEffect(() => gameLoop.onStep((dt, t) => ref.current(dt, t), priority), [priority])
}
