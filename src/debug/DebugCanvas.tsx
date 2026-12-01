import { Perf } from 'r3f-perf'

/** Debug tools that live inside the Canvas. Lazy-loaded so release builds skip them. */
export default function DebugCanvas() {
  return <Perf position="bottom-right" />
}
