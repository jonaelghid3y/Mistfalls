import { BlendFunction } from 'postprocessing'
import { Bloom, EffectComposer, Noise, SMAA, Vignette } from '@react-three/postprocessing'

/** Bloom for lamps, windows and sparks; a heavy vignette and faint film grain for the horror framing. */
export function PostFX() {
  return (
    <EffectComposer multisampling={0}>
      <Bloom intensity={0.9} luminanceThreshold={0.85} luminanceSmoothing={0.2} mipmapBlur />
      <Vignette offset={0.22} darkness={0.85} />
      <Noise blendFunction={BlendFunction.MULTIPLY} opacity={0.14} />
      <SMAA />
    </EffectComposer>
  )
}
