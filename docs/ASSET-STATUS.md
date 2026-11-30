# Asset-status

Logg över varje asset i spelet: källa, licens, trianglar och texturstorlek. Uppdateras vid varje leverans (se `04-implementationsspecar.md`, avsnitt A).

| Fil | Vad | Källa | Licens | Tris | Textur | Status |
|---|---|---|---|---|---|---|
| `public/assets/hdri/sunset.exr` | Skymnings-HDRI (debug och reflektioner) | Poly Haven via `@pmndrs/assets` | CC0 | – | 1k EXR | Platshållare tills rätt skymnings-HDRI valts |
| `public/assets/hdri/night.exr` | Natt-HDRI | Poly Haven via `@pmndrs/assets` | CC0 | – | 1k EXR | Platshållare |
| `public/assets/test/pipeline_test.glb` | Testkub för asset-pipelinen | Genererad av `scripts/make-test-fixture.ts` | – | 12 | 1024² KTX2 | Bara pipeline-test, aldrig spelinnehåll |

## Saknas för M1 (spelarfigur)

- C1 Spelaren: riggad modell + idle, walk, run, sprint, stop_skid, dodge_roll. Genereras i Tripo **först efter Jonaels godkännande**.
