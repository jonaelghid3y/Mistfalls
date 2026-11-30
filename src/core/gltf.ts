/**
 * glTF loading with the decoders our pipeline produces:
 * - EXT_meshopt_compression (drei enables MeshoptDecoder by default)
 * - KHR_texture_basisu (KTX2), transcoded on the GPU-friendly format the device supports
 *
 * Always load models through `useModel` so KTX2 is configured once for the whole app.
 * The Basis transcoder lives in public/basis/ (copied from three/examples/jsm/libs/basis).
 */
import { useGLTF } from '@react-three/drei'
import { useThree } from '@react-three/fiber'
import type { WebGLRenderer } from 'three'
import { KTX2Loader, type GLTFLoader } from 'three-stdlib'
import { pub } from './paths'

let ktx2: KTX2Loader | null = null

function getKTX2(gl: WebGLRenderer): KTX2Loader {
  if (!ktx2) {
    ktx2 = new KTX2Loader().setTranscoderPath(pub('/basis/')).detectSupport(gl)
  }
  return ktx2
}

export function useModel(url: string) {
  const gl = useThree((s) => s.gl)
  return useGLTF(url, false, true, (loader: GLTFLoader) => {
    loader.setKTX2Loader(getKTX2(gl))
  })
}
