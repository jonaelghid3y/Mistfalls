import { Perf } from 'r3f-perf'
import { DebugScene } from './DebugScene'

/** Everything debug that lives inside the Canvas. Lazy-loaded so release builds skip it. */
export default function DebugCanvas() {
  return (
    <>
      <DebugScene />
      <Perf position="top-left" />
    </>
  )
}
