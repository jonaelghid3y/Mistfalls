# Mistfall – Teknisk arkitektur

> Målgrupp: utvecklartråden. Beskriver stack, struktur, system och prestandabudget. Inga implementationsdetaljer på radnivå, de finns i `04-implementationsspecar.md`.

## 1. Stack

| Del | Val | Varför |
|---|---|---|
| Språk | TypeScript (strict) | Krav |
| Byggverktyg | Vite | Snabb dev-server, enkel asset-hantering |
| UI | React 18+ | Krav. Används för menyer, HUD och scen-komposition |
| 3D | Three.js via **@react-three/fiber** (R3F) | Deklarativ scen i React, fullt Three.js under huven |
| Hjälpbibliotek | **@react-three/drei** | glTF-laddning, KTX2, kameror, `useAnimations`, `Detailed` (LOD), `Instances` |
| Fysik | **@react-three/rapier** (Rapier WASM) | Snabb, deterministisk, stödjer kinematiska karaktärer, sensorer och många kroppar |
| Karaktärsstyrning | Rapier `KinematicCharacterController` | Stabil på trappor, ramper och broar |
| Navigering | **recast-navigation-js** (navcat eller `@recast-navigation/three`) | Navmesh + crowd för zombies |
| Tillstånd | **zustand** | Litet, snabbt, fungerar utanför React-render |
| Postprocessing | **@react-three/postprocessing** (pmndrs postprocessing) | Bloom, vinjett, LUT, brus, kromatisk aberration, SMAA |
| Ljud | **Howler.js** för 2D/musik + Three.js `PositionalAudio` eller Howler spatial för 3D | Robust på alla webbläsare, inklusive Safari |
| Animation-blending | Three.js `AnimationMixer` via drei `useAnimations` + eget lager för blending | – |
| Partiklar | Egen instansierad GPU-partikelmotor eller **three.quarks** | three.quarks har editor och bra prestanda |
| Asset-pipeline | **gltf-transform** CLI (meshopt + KTX2/ETC1S/UASTC) | Små filer, snabb laddning |
| Debug | **leva** (reglage), **r3f-perf** (fps, draw calls) | Snabb finjustering av game feel |
| Test | Vitest för logik, Playwright för rök-test i webbläsare | – |

**Viktig princip:** Spellogik körs i en fast tidsstegsloop (`useFrame` + ackumulator, 60 Hz) och muterar refs, inte React-state. React-state används bara för UI som ändras sällan (meny, HUD-värden via zustand-selectors). Annars blir det hack och fps-fall.

## 2. Mappstruktur

```
mistfall/
├─ docs/                      ← designdokumenten (kopieras från projektet)
├─ public/
│  └─ assets/
│     ├─ models/              ← .glb (komprimerade)
│     │  ├─ characters/
│     │  ├─ props/
│     │  └─ levels/           ← zon-glb från Blender
│     ├─ textures/            ← .ktx2, LUT, sprites
│     ├─ audio/{sfx,music,ambience}/
│     └─ hdri/
├─ assets-src/                ← råfiler (Tripo-export, .blend), ej i bygget
├─ scripts/
│  └─ optimize-assets.ts      ← gltf-transform-pipeline
└─ src/
   ├─ main.tsx
   ├─ app/                    ← App, routing mellan Title/Game/Pause
   ├─ core/
   │  ├─ loop.ts              ← fast tidssteg, hit-stop, tidskala
   │  ├─ input.ts             ← tangentbord/mus/gamepad → actions
   │  ├─ events.ts            ← typad event-buss
   │  └─ assets.ts            ← manifest, preload, laddningsprogress
   ├─ state/                  ← zustand-stores (game, player, settings)
   ├─ world/
   │  ├─ Level.tsx            ← laddar zon-glb, läser markörer
   │  ├─ markers.ts           ← spawn_, trigger_, checkpoint_, interactive=true
   │  ├─ Lighting.tsx         ← ljusrigg per akt
   │  ├─ Fog.tsx              ← höjddimma + dimkort
   │  ├─ Water.tsx
   │  └─ Sky.tsx
   ├─ player/
   │  ├─ Player.tsx
   │  ├─ controller.ts        ← rörelse, rullning, stamina
   │  ├─ combat.ts            ← kombo, laddat slag, hitboxes
   │  └─ animationGraph.ts    ← tillstånd → klipp, blending
   ├─ camera/
   │  └─ FollowCamera.tsx     ← fjäderkamera, kollision, skak, filmiska åkningar
   ├─ enemies/
   │  ├─ EnemyManager.tsx     ← pool, spawn, sömn på avstånd, attack tokens
   │  ├─ brain.ts             ← tillståndsmaskin
   │  ├─ types/{shambler,runner,crawler,bloater,brute,paleOne}.ts
   │  └─ navigation.ts        ← navmesh + crowd
   ├─ destruction/
   │  ├─ Destructible.tsx     ← intakt ↔ förfraktad, HP, impuls
   │  └─ debrisPool.ts        ← återanvänd bitar, städa efter 8 s
   ├─ feedback/
   │  ├─ ImpactFeedback.ts    ← hit-stop, skak, flash, squash, ljud, vfx
   │  └─ materials.ts         ← material → ljud/vfx-uppslag
   ├─ vfx/                    ← partikelsystem, dimkort, blod, eld
   ├─ audio/                  ← AudioManager, adaptiv musik, ljudbanker
   ├─ story/
   │  ├─ acts.ts              ← akt 1–5 som data: mål, triggers, ljus, spawns
   │  └─ cutscenes.ts
   ├─ ui/                     ← HUD, menyer, laddningsskärm, interaktionsprompter
   └─ debug/                  ← leva-paneler, navmesh-visning, fysikvisning
```

## 3. Kärnsystem

### 3.1 Spelloop och tid
- `loop.ts` exponerar `timeScale` (global) och `localFreeze(entityId, ms)` för hit-stop på enskilda entiteter.
- Fysik stegas med fast steg 1/60. Rendering interpolerar.
- Paus sätter `timeScale = 0` utan att avmontera scenen.

### 3.2 Input
- Rå input mappas till actions: `move`, `look`, `sprint`, `dodge`, `attackLight`, `attackHeavy`, `kick`, `interact`, `lantern`, `throw`, `rage`, `pause`.
- **Input buffering:** Attack och rullning som trycks upp till 150 ms för tidigt sparas och utförs när det går. Det är avgörande för "smoothness".
- Pointer lock för musen. Gamepad stöds i fas 2 via samma action-lager.

### 3.3 Event-buss
Typade events, t.ex. `hit`, `enemyKilled`, `objectDestroyed`, `noise(position, radius)`, `checkpointReached`, `actStarted`. Ljud, VFX, AI och UI lyssnar. Inga system anropar varandra direkt där det går att undvika.

### 3.4 Nivå och markörer
- Varje zon är en glb från Blender. `Level.tsx` traverserar scenen och tolkar namn och custom properties:
  - `*_col` → statisk Rapier-kollider (dold mesh)
  - `interactive=true` + `destructible=<klass>` → ersätts av `Destructible` med fysik
  - `spawn_<typ>_<nr>`, `trigger_<namn>`, `checkpoint_<nr>`, `light_<typ>` → logikobjekt
  - `nav_walkable` → indata till navmesh-generering (förbakas till fil i bygget)
- Lightmaps läses från glb (`lightMap` i material via `KHR_materials`-extension eller andra UV-kanalen + separat textur).

### 3.5 Kamera
Fjäderdämpad följning, sfärisk kollision (Rapier shape-cast), trauma-baserat skak (Perlin), zoom per zon och stöd för filmiska spline-åkningar.

### 3.6 Animation
- En **animationsgraf** per figur: tillstånd (`locomotion`, `attack`, `dodge`, `hit`, `ragdoll`, `getUp`, `dead`) med blendtid per övergång (standard 0,15 s).
- Locomotion är en 1D-blend av idle, walk, run och sprint efter hastighet.
- Attacker har **events** i tidslinjen (`hitStart`, `hitEnd`, `canCombo`, `canCancel`) definierade i en JSON per klipp. Hitboxar är bara aktiva mellan `hitStart` och `hitEnd`.
- Övre kroppen kan maskas för att bära lyktan medan benen springer.

### 3.7 Strid
- Vapnet har en hitbox (kapsel) som sveps mellan frames för att inte missa snabba slag.
- Träffar ger `hit`-event med `{attacker, target, damage, knockback, material, point, normal}`.
- `ImpactFeedback` lyssnar och kör hela kedjan i designdokumentet 7.3.

### 3.8 Fiender
- Pool med förskapade instanser per typ (inga allokeringar under spel).
- Max 25 aktiva. Fiender utanför 40 m har AI avstängd och renderas inte om de inte syns.
- **Animation-LOD:** Zombies långt bort uppdaterar animation var 2:a–4:e frame.
- **Attack tokens:** Global pool om 3.
- Ragdoll: förenklad med 6–10 Rapier-kroppar per zombie, aktiveras bara vid tunga slag och max 4 samtidigt. Alternativt fejkad ragdoll med fysikkapsel + "knockdown"-animation om prestandan inte räcker.

### 3.9 Förstörelse
- `Destructible` håller intakt mesh + referens till förfraktad variant i samma glb.
- Vid förstörelse: göm intakt, aktivera bitar från `debrisPool` med impuls från träffens riktning, städa efter 8 s (krymp och ta bort).
- Max 150 aktiva fysikbitar. Äldst försvinner först.

### 3.10 Ljud
- `AudioManager` med ljudbanker (`hit.wood`, `hit.flesh`, `zombie.groan` …), slumpat val och tonhöjd, max-instanser per bank.
- Adaptiv musik: 3 lager i synk, volym styrs av `threatLevel` (antal zombies i jakt + spelarens hälsa).
- 3D-ljud med avståndsdämpning för zombies, lyktor (surr) och vatten.

### 3.11 Ljus, dimma och post
- **Statiskt ljus:** Bakade lightmaps (Blender Cycles) för byggnader och mark.
- **Dynamiskt ljus:** Högst 8 punkt-/spotljus aktiva samtidigt, de närmaste lyktorna väljs dynamiskt. Spelarens lykta är alltid aktiv.
- **Skuggor:** En riktad måne/sol med skugga över ett begränsat område runt spelaren (CSM eller ett skuggområde på 30 m som följer). Inga skuggor från punktljus utom spelarens lykta på Hög.
- **Dimma:** Egen höjddimma i shader (ersätter `scene.fog` via `onBeforeCompile` eller en global shader-chunk) + mjuka dimkort som partiklar.
- **Post:** Bloom (selektiv via emissive), LUT per akt, vinjett, brus, SMAA. Kromatisk aberration bara vid skräckstunder.
- Akt-övergångar interpolerar himmel, dimma, LUT och ljus över 5–10 s.

## 4. Prestandabudget (krav)

| Mått | Mål (Hög) | Mål (Låg) |
|---|---|---|
| FPS | 60 på laptop med integrerad grafik (t.ex. M1, Intel Iris Xe) på Medel | 60 |
| Draw calls | < 250 | < 150 |
| Trianglar i bild | < 1,5 M | < 600 k |
| Texturminne | < 400 MB | < 200 MB |
| Aktiva dynamiska ljus | 8 | 3 |
| Aktiva zombies | 25 | 15 |
| Fysikbitar | 150 | 60 |
| Nedladdning totalt | < 80 MB | – |
| Första laddning till spelbart | < 10 s på 50 Mbit | – |

**Verktyg:** Instansering för upprepade props (staket, gräs, lyktor, kristaller), sammanslagning av statisk geometri per zon, frustum culling, LOD för byggnader och träd, KTX2 överallt.

**Grafiknivåer:** Låg/Medel/Hög styr upplösningsskala (0,75/1/1), skuggupplösning, antal ljus, dimkort, gräsdensitet, postprocessing och ragdoll.

## 5. Asset-pipeline

1. Tripo → export `.glb` till `assets-src/`.
2. Blender: städa, decimera, UV, baka textur, rigga/skinna kontroll, lägg till `_col` och `_broken`-varianter, exportera `.glb`.
3. `npm run assets` kör `gltf-transform`: dedup, prune, weld, meshopt-komprimering, texturer till KTX2 (ETC1S för färg, UASTC för normaler), max-storlek enligt kategori.
4. Resultat till `public/assets/`. Ett manifest (`assets.json`) genereras med storlekar för laddningsskärmen.

## 6. Risker och hur vi hanterar dem

| Risk | Konsekvens | Åtgärd |
|---|---|---|
| Tripo-modeller har rörig topologi och för många trianglar | Dålig prestanda, konstiga skuggor | Decimera och baka i Blender. Budget per asset i assetlistan. |
| Tripo-rigg passar inte chibi-proportioner | Klipp mellan arm och huvud | Testa rigg och 3 animationer på spelaren **först**. Justera vikter eller använd Tripo-animationer. |
| Stilen spretar mellan assets | Billig känsla | Allt genereras från samma konceptbildsstil. Gemensam LUT och dimma limmar ihop. |
| Safari/WebGL-skillnader | Krascher, svart skärm | Testa Safari varje milstolpe. Undvik WebGPU-only-funktioner. |
| Bakade lightmaps + dynamiska akt-övergångar | Ljus ser fel ut i natt-akter | Baka natt-version, skymning simuleras med himmel/dimma/LUT och ambient-tint. |
| För stor nedladdning | Lång laddning | KTX2, meshopt, laddning per zon i bakgrunden efter akt 1. |
