import { Bloom, EffectComposer, SMAA, Vignette } from '@react-three/postprocessing'

/** Bloom for lamps, windows and sparks; a heavy vignette for the horror framing. */
export function PostFX() {
  return (
    <EffectComposer multisampling={0}>
      <Bloom intensity={0.9} luminanceThreshold={0.85} luminanceSmoothing={0.2} mipmapBlur />
      <Vignette offset={0.25} darkness={0.75} />
      <SMAA />
    </EffectComposer>
  )
}
