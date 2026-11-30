# Mistfall – Implementationsspecar

> För utvecklartråden. Byggs i milstolpar. Varje milstolpe har mål, uppgifter och **acceptanskriterier** som måste vara uppfyllda innan nästa påbörjas.
> Läs först `01-designdokument.md` och `03-teknisk-arkitektur.md`. Avvikelser från specen rapporteras till Designer-tråden innan de byggs.
> **Regel:** Ingen miljögeometri skapas i kod. Saknas en asset används en tydlig platshållare (Kenney/Quaternius) och det loggas i `docs/ASSET-STATUS.md`.

## Översikt

| Milstolpe | Innehåll | Assets som måste finnas |
|---|---|---|
| **M0** Grund | Projekt, pipeline, loop, input, debug | Nej |
| **M1** Rörelse och kamera | Spelare som känns bra att styra | Spelarfigur (C1) med rigg + rörelseanimationer |
| **M2** Strid och game feel | Slag, träffar, en zombie | Spade, Shambler (C2) + animationer, slagljud |
| **M3** Vertical slice | En liten zon som ser färdig ut | Vertical slice-paketet (assetlistan §13) + första Blender-zon |
| **M4** Förstörelse och AI | Förstörbara objekt, navmesh, flera fiendetyper | Förfraktade props, C3–C5 |
| **M5** Hela byn och akterna | Alla zoner, akt 1–5, Brute | Resterande assets |
| **M6** Polering och release | Menyer, inställningar, prestanda, buggar | Musik, slutliga ljud, logotyp |

## A – Assetproduktion (löper parallellt med M0–M5)

Claude bygger alla assets och banan. Jonael granskar.

**Arbetssätt**
1. **Konceptbilder** tas fram först i stilen från `referenser/` (spelaren, Shambler, stenhus, svamphus). Jonael godkänner dem innan 3D-generering.
2. **3D-generering** görs i Tripo (Jonaels konto, kommersiell licens) via Blender-kopplingen på Jonaels dator om Tripo går att nå därifrån, annars genom att Jonael kör en färdig lista med bilder och inställningar som Claude förbereder.
3. **Städning i Blender** via Blender-kopplingen: decimera till budget, UV, baka texturer, rigg-kontroll, `_col`- och `_broken`-varianter, export till `assets-src/`.
4. **Banan monteras i Blender** zon för zon med markörer enligt arkitekturen §3.4, lightmaps bakas och exporteras som zon-glb.
5. Varje leverans loggas i `docs/ASSET-STATUS.md` med källa, licens, tris och texturstorlek.

**Ordning:** Vertical slice-paketet (assetlistan §13) först, så att M1–M3 kan bli klara. Spelarfigurens rigg testas med animationer innan något annat genereras.

---

## M0 – Grund

**Uppgifter**
1. Vite + React + TypeScript (strict), ESLint, Prettier, Vitest.
2. Installera: three, @react-three/fiber, @react-three/drei, @react-three/rapier, @react-three/postprocessing, zustand, howler, leva, r3f-perf.
3. Mappstruktur enligt arkitekturen §2.
4. `core/loop.ts` med fast tidssteg, `timeScale` och `localFreeze`.
5. `core/input.ts` med action-mappning, pointer lock och **input buffer på 150 ms**.
6. `core/events.ts` typad event-buss.
7. `core/assets.ts` med manifest, preload och progress. Laddningsskärm.
8. `scripts/optimize-assets.ts` med gltf-transform (meshopt + KTX2).
9. Debugscen: plan, testkuber (bara i debug), HDRI, r3f-perf och leva.

**Acceptans**
- `npm run dev` startar en scen med 60 fps och perf-panel.
- `npm run assets` tar en glb från `assets-src/` och ger en komprimerad i `public/assets/`.
- Enhetstester för loop (fast steg, frys) och input buffer går igenom.

---

## M1 – Rörelse och kamera

**Uppgifter**
1. `Player.tsx` med Rapier `KinematicCharacterController`, kapsel 0,35 × 1,1 m, steg-höjd 0,3 m, max-lutning 45°.
2. Rörelse enligt designdokumentet 6.1: acceleration, inbromsning, kamera-relativ riktning, mjuk rotation 720°/s, sprint och stamina.
3. Undanrullning med i-frames och stamina.
4. Animationsgraf: locomotion-blend (idle/walk/run/sprint), stop_skid, dodge_roll. Blendtid 0,15 s.
5. `FollowCamera` med fjäder, kollision, zoomzoner och trauma-skak (exponera `addTrauma(0–1)`).
6. Testbana i Blender: trappor, ramp, bro, smal gränd, för att prova kamera och kontroller.

**Acceptans**
- Figuren startar, svänger och stannar utan ryck. Inga fotglidningar som syns vid normal fart.
- Trappor och broar går att gå uppför utan studs.
- Kameran klipper aldrig genom väggar i testbanan och känns lugn i smala gränder.
- Jonael har testat och godkänt känslan (milstolpen är inte klar utan det).

---

## M2 – Strid och game feel

**Uppgifter**
1. Vapen-hitbox som sveps mellan frames.
2. Lätt kombo ×3, laddat tungt slag, spark, löpattack, med tidslinje-events per klipp (`hitStart`, `hitEnd`, `canCombo`, `canCancel`) i `animations/*.json`.
3. Mjuk riktningshjälp (60°, 2,5 m).
4. `ImpactFeedback`: hit-stop, kameraskak, vit blinkning, squash & stretch, knockback, ljud, partiklar. Alla värden i leva-reglage.
5. Shambler med tillstånden `Idle → Chase → Attack → Stagger → Knockdown → GetUp → Dead` (enkel rak förföljelse räcker här).
6. Spelarens hälsa (5 hjärtan), skada, i-frames efter träff, grab + loss (Q eller rullning), död och omstart.
7. Material-uppslag: `flesh`, `wood`, `stone`, `glass`, `metal`, `crystal` → ljud och partiklar.

**Acceptans**
- Ett slag mot en zombie triggar alla 7 delar av feedbackkedjan, synligt i en inspelning.
- Kombo går att kedja genom att hålla rytm, och tidiga tryck buffras.
- Rullning kan avbryta slutet av en attack (`canCancel`).
- 10 Shamblers samtidigt utan fps-fall under 60 på Medel.
- Jonael har testat och godkänt känslan.

---

## M3 – Vertical slice (viktigaste milstolpen)

Mål: **en liten del av byn som ser ut och känns som det färdiga spelet.** Den här visar om kvaliteten håller innan resten produceras.

**Innehåll:** Kajen + en bit trädgård + ett stenhus + ett svamphus + kullerstensstig + lyktor + kristaller + floden, i skymning med dimma.

**Uppgifter**
1. `Level.tsx` som läser zon-glb och markörer (arkitekturen §3.4).
2. Lightmaps från Blender inlästa korrekt.
3. `Sky.tsx`, `Fog.tsx` (höjddimma + dimkort), `Water.tsx` (reflexer av lyktor, flöde).
4. Ljusrigg för akt 1 och akt 3 med växling över 8 s (testknapp i debug).
5. Postprocessing: bloom, LUT, vinjett, brus, SMAA.
6. Partiklar: svävande ljusprickar, eldflugor, sporer.
7. Ambiens: flod, vind, syrsor. Fotsteg per underlag.
8. Gräs med vind, instansierade lyktor och kristaller.
9. Grafiknivåer Låg/Medel/Hög.

**Acceptans**
- En skärmdump från spelet går att lägga bredvid ref-bilderna utan att det ser ut som ett annat spel (Jonael bedömer).
- 60 fps på Medel på en laptop med integrerad grafik.
- Inga synliga lådor, platta färger eller kodgenererad geometri.
- Akt 1 → akt 3-växlingen gör tydlig skillnad i stämning.

---

## M4 – Förstörelse och AI

**Uppgifter**
1. `Destructible` med klasserna Lätt/Medel/Tung/Dekorativ (designdokumentet 7.4), förfraktade bitar och debris-pool (max 150, städning efter 8 s).
2. Dekorativa reaktioner: lyktor svänger och slocknar, ljusslingor gungar, skyltar svänger.
3. Navmesh från `nav_walkable`, förbakad. Crowd-styrning för zombies.
4. Full tillståndsmaskin enligt designdokumentet 8.2, `noise`-event som lockar zombies inom 15 m.
5. Attack tokens (3), telegrafering 0,4–0,6 s, cirkling.
6. Runner, Crawler, Bloater (med gasmoln som skadar zombies).
7. Ragdoll för tunga slag (max 4 samtidigt) eller fejkad knockdown enligt arkitekturen §3.8.
8. Knuffa zombies i floden → de försvinner med plask.
9. Adrenalinmätare och Rage-läge.

**Acceptans**
- Staket, lådor, kristaller och fönster går sönder med rätt ljud och bitar.
- 25 aktiva zombies i vertical slice-zonen håller 60 fps på Medel.
- Zombies går runt hinder, tar sig upp för trappor och fastnar inte i dörrar.
- Max 3 attackerar samtidigt.

---

## M5 – Hela byn och akterna

**Uppgifter**
1. Alla zoner enligt designdokumentet 5.2, laddade per zon i bakgrunden.
2. `story/acts.ts`: akt 1–5 som data (mål-text, triggers, spawns, ljus, musik).
3. Checkpoints per akt.
4. Mosterns hus med interiör, bärbar lykta och utbrytning genom bakdörren.
5. The Pale One: syns på bestämda platser, försvinner när kameran riktas mot den eller man närmar sig.
6. Brute: laddning, fastnar i vägg, sårbar 3–4 slag, krossar förstörbara objekt i vägen.
7. Filmiska åkningar (tornklockan, Brute, slussen) som går att hoppa över.
8. Slutsekvens: slussen öppnas, båten glider ut, titel.
9. Adaptiv musik med 3 lager.

**Acceptans**
- Hela demon går att spela från start till slut på 10–15 minuter.
- Inga laddningspauser efter första laddningsskärmen.
- Varje zon har minst 3 berättande detaljer om övergivenhet.

---

## M6 – Polering och release

**Uppgifter**
1. Titelskärm med levande 3D-bakgrund, pausmeny, inställningar (grafik, volym, muskänslighet, invertera Y, kameraskak).
2. HUD enligt designdokumentet 11.
3. Prestandagenomgång mot budgeten i arkitekturen §4, på Chrome, Firefox och Safari.
4. Bugfix-runda, Playwright-röktest (starta, ladda, gå 5 s, inga konsolfel).
5. `CREDITS.md` med alla licenser och attributioner.
6. Deploy till statisk hosting (t.ex. Vercel/Netlify/GitHub Pages) **efter Jonaels godkännande**.

**Acceptans**
- Prestandabudgeten hålls.
- Inga konsolfel i de tre webbläsarna.
- Alla tredjepartsassets har licens dokumenterad.

---

## Format för rapportering från utvecklartråden

Vid varje milstolpe rapporterar utvecklaren:
1. Vad som är klart mot acceptanskriterierna (bocka av).
2. Skärmdump eller kort video.
3. Fps och draw calls i en standardvy (från r3f-perf).
4. Avvikelser från specen och varför.
5. Vilka assets som saknas eller är platshållare.
