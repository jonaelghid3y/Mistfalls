# Asset-status

Logg över varje asset i spelet: källa, licens, trianglar och texturstorlek. Uppdateras vid varje leverans (se `04-implementationsspecar.md`, avsnitt A).

| Fil | Vad | Källa | Licens | Tris | Textur | Status |
|---|---|---|---|---|---|---|
| `public/assets/hdri/sunset.exr` | Skymnings-HDRI (debug och reflektioner) | Poly Haven via `@pmndrs/assets` | CC0 | – | 1k EXR | Platshållare tills rätt skymnings-HDRI valts |
| `public/assets/hdri/night.exr` | Natt-HDRI | Poly Haven via `@pmndrs/assets` | CC0 | – | 1k EXR | Platshållare |
| `public/assets/test/pipeline_test.glb` | Testkub för asset-pipelinen | Genererad av `scripts/make-test-fixture.ts` | – | 12 | 1024² KTX2 | Bara pipeline-test, aldrig spelinnehåll |
| `public/assets/models/characters/player_wanderer.glb` | Spelaren "Wanderer" (huva, katana). Riggas i körning av `src/player/autoRig.ts` | Jonael (Tripo) | Jonaels egen | ~31k | 2048² | I spel, procedurella animationer |
| `public/assets/models/props/weapon_katana.glb` | Katana + skida (noder `sword`, `sheath`, `sheath_wrap`) | Jonael (Tripo), omdöpt och anpassad | Jonaels egen | ~15k | 1024² | I spel |
| `public/assets/models/levels/village_kit.glb` | Byn uppdelad i 28 bitar (hus, väderkvarn, brunn, kärra, staket, lyktstolpe, lådor, tunnor, säckar, gräs) med en gemensam textur | Jonael (Tripo), delad med `scripts/split-kit.ts` | Jonaels egen | hus 64k–157k | 2048² atlas | I spel. Husen har många trianglar, förenklas senare |
| `public/assets/textures/ground/cobblestone_floor_08_*` | Gatsten (diff, nor_gl, rough) | Poly Haven | CC0 | – | 1k webp | I spel |
| `public/assets/textures/ground/mossy_cobblestone_*` | Mossig gatsten vid kanterna | Poly Haven | CC0 | – | 1k webp | I spel |
| `public/assets/textures/ground/forest_ground_04_*` | Jord mellan husen | Poly Haven | CC0 | – | 1k webp | I spel |

## Råfiler som väntar (assets-raw/, ej incheckade)

- `zombie_boy.glb`: vanlig zombie (nästa leverans).
- `zombie_knight.glb`: tuffare fiende. Stenplattan under ska klippas bort.
- `ghoul_brute.glb`: semi-boss.

## Saknas fortfarande

- Träd och fler husvarianter (Jonael levererar från Tripo).
- Riktiga ljud. Nu syntetiseras alla ljud i `src/audio/sfx.ts` som platshållare.
