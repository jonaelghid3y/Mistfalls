import { Leva } from 'leva'

/** The leva tweak panel. Lazy-loaded so release builds skip it. */
export default function DebugPanel() {
  return <Leva collapsed={false} titleBar={{ title: 'Mistfall debug' }} />
}
