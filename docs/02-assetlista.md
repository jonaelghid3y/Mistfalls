# Mistfall – Assetlista och produktionspipeline

> Det här dokumentet svarar på frågan: *vad behöver vi faktiskt för att spelet inte ska se ut som lådor?*
> Varje rad säger **vad**, **hur många**, **var det kommer ifrån** och **tekniska krav**.

## 1. Varför förra versionen kändes fattig, och hur vi undviker det

| Problem | Orsak | Lösning nu |
|---|---|---|
| Hus var lådor | Geometri gjordes i kod | **Ingen miljögeometri skapas i kod.** Allt är glTF-modeller från Tripo, asset-paket eller Blender. |
| Platt, tråkigt ljus | Bara realtidsljus utan bakning | **Bakade lightmaps** i Blender + ett fåtal dynamiska ljus + dimma + postprocessing. |
| Spretig stil | Assets från olika håll | **En stilreferens** (Jonaels bilder i `referenser/`) styr alla Tripo-genereringar, och allt får samma färgpalett och texturbehandling. |
| Stel rörelse | Få eller inga animationer | Riktigt riggade figurer med 30+ animationer och blending. |
| Tyst | Lite ljud | 150+ ljud, lagrade och slumpade. |

**Grundregel:** Koden placerar, animerar och ljussätter assets. Koden *bygger* dem aldrig.

## 2. Källor och licenser

| Källa | Använd för | Licens | Notering |
|---|---|---|---|
| **Tripo** (Jonael har, kommersiell licens) | Figurer, zombies, hero-props, unika föremål | Enligt din Tripo-plan, kontrollera kommersiell rätt | Image-to-3D med stilreferens ger mest konsekvent resultat. Har auto-rigg. |
| **Quaternius** (quaternius.com) | Universella animationer, extra props, stadspaket | CC0 | "Universal Animation Library" passar humanoida riggar |
| **Kenney** (kenney.nl) | Platshållare, UI-ikoner, ljud | CC0 | Bra under utveckling |
| **Poly Haven** (polyhaven.com) | HDRI för skymning/natt, texturer | CC0 | T.ex. kvälls-HDRI som `kloppenheim_02`/`moonless_golf` (välj efter test) |
| **ambientCG** (ambientcg.com) | PBR-texturer: kullersten, murad sten, trä, skiffer, gräs, mossa | CC0 | Stilisera med färgfilter i Blender/bildprogram |
| **Mixamo** (mixamo.com) | Animationer för humanoida riggar | Gratis med Adobe-konto, får användas i spel | Chibi-proportioner kräver test: armar kan klippa i stora huvuden |
| **Synty POLYGON** (syntystore.com) | Valfritt: modulära fantasybyar (t.ex. POLYGON Fantasy Kingdom) | Betald, licens per person | Stilen är lowpoly, inte chibi, och matchar referenserna sämre än Tripo. Bara om Tripo inte räcker för byggnader. |
| **Sketchfab** | Enstaka modeller | Varierar, filtrera på CC0/CC-BY | Kräv licenskontroll och kreditering |
| **Freesound** (freesound.org) | Ljudeffekter, ambiens | CC0/CC-BY | Logga attribution i `CREDITS.md` |
| **Sonniss GDC Bundle** | Professionella ljudeffekter | Royalty-free | Stor kvalitetshöjning för slag och miljö |
| **Pixabay Music / OpenGameArt** | Musik | Kontrollera per spår | Eller beställ/generera egen musik |
| **Google Fonts** | Typsnitt | OFL | Creepster/Nosifer + Inter |

## 3. Figurer (Tripo)

**Process för varje figur:**
1. Ta fram en **konceptbild** (framifrån, T-pose eller A-pose, neutral bakgrund) i samma stil. Generera bilder med valfritt bildverktyg eller rita. Samma prompt-stil för alla.
2. Kör **Tripo image-to-3D**, välj stiliserad stil, quad-topologi om det finns, och **auto-rigg (humanoid)**.
3. Rensa i Blender: decimera till budget, kontrollera vikter runt huvudet, fixa UV, baka textur till 2048 eller 1024.
4. Testa en gång- och en slagsanimation innan man går vidare till nästa figur.

| # | Figur | Antal varianter | Tris-budget | Textur | Notering |
|---|---|---|---|---|---|
| C1 | **Spelaren** (ung äventyrare med kort kappa, ryggsäck, stövlar, halsduk) | 1 | 15–20k | 2048² | Hero-asset. Ansiktet ska kunna visa rädsla och ilska (blendshapes eller texturbyte för ögon) |
| C2 | **Shambler** | 4 varianter (bonde, bagare med förkläde, nattsärk, fiskare med regnrock) | 8–10k | 1024² | Samma rigg för alla. Byt färg via materialparametrar för fler varianter. Mossa och svamp växer på dem. |
| C3 | **Runner** | 2 (budpojke, vaktman) | 8k | 1024² | Smalare, framåtlutad |
| C4 | **Crawler** | 1 | 6k | 1024² | Saknar ben, egen rigg eller special-animation |
| C5 | **Bloater** | 1 | 10k | 1024² | Uppsvullen, täckt av glödande svampar som spricker (passar ref-01) |
| C6 | **Brute** (klockaren) | 1 | 20–25k | 2048² | 2,5× spelarens storlek, läderförkläde, kedjor, bär klockans kläpp som vapen |
| C7 | **The Pale One** | 1 | 5k | 512² | Lång, smal, vit, slöja. Ingen rigg behövs, bara 2–3 poser. |

**Prompt-stil för konceptbilder (exempel):**
> "Chibi character, big head small body (1:2.5 proportion), stylized hand-painted fantasy style, soft shapes, horror-cute, young adventurer with short dark green cloak, scarf, leather backpack and boots, A-pose, front view, plain grey background, game asset, consistent with [stilreferens]"

## 4. Animationer

Alla humanoida figurer delar en rigg-standard (se arkitekturen). Källa: Mixamo/Quaternius, retargetade i Blender, eller Tripo-animationer.

### Spelaren (cirka 30 klipp)

| Grupp | Klipp |
|---|---|
| Rörelse | idle, idle_scared (variant), walk, run, sprint, stop_skid, turn_180, strafe_l/r (valfritt) |
| Undan | dodge_roll, stumble, get_up |
| Strid (per vapen: trä/spade) | light_1, light_2, light_3, heavy_charge, heavy_release, run_attack, kick, finisher |
| Skada | hit_front, hit_back, grabbed_struggle, knockdown, death |
| Interaktion | pickup, open_door, push, throw, use_extinguisher, flashlight_idle (överkropp) |
| Filmiskt | look_around, wave_at_bus, enter_car |

### Zombies (delad uppsättning, cirka 20 klipp)

idle ×2, shamble_walk ×3 (variation), run, crawl, alert_roar, attack_swipe, attack_grab, grab_hold, stagger_light, stagger_heavy, knockdown, get_up_front, get_up_back, death ×2, bloater_explode, brute_charge, brute_stuck, brute_slam.

**Krav:** Rotfri rörelse (in-place) för rörelseklipp, rotmotion för attacker och rullning. 30 fps räcker, exportera som separata klipp i samma glTF.

## 5. Miljö: byggnader

**Rekommenderat upplägg:** Byggnader är **hela, unika modeller** per hus (Tripo eller handgjorda i Blender) med **separata förstörbara delar** (fönster, dörrar, staket) som egna objekt. Tripo är bra på hus som helheter men ger rörig topologi, så räkna med städning.

| # | Byggnad | Källa | Tris | Förstörbara delar | Interiör |
|---|---|---|---|---|---|
| B1 | Brygga och båthus vid kajen | Tripo | 8k | Plank, lådor | – |
| B2–B4 | **Stenhus med torn** ×3 (som ref-02: skiffertak, runda torn, bågfönster, balkong) | Tripo, 2 grundmodeller + variation | 30k st | Fönster, fönsterluckor, balkongräcke, dörr | Nej (ljus i fönster via emissive) |
| B5 | **Mosterns hus** (stenhus med spiraltrappa) | Tripo exteriör + Blender-interiör | 40k | Bakdörr, fönster, möbler | **Ja, 2 våningar** |
| B6–B9 | **Svamphus** ×4 (som ref-01, 2 stora, 2 små) | Tripo | 10–15k st | Dörr, små fönster | Nej |
| B10 | Smedja med skorsten | Tripo | 20k | Port, verktygsställ | Delvis (glöd syns) |
| B11 | Marknadsstånd ×4 | Tripo | 3k st | Hela ståndet (medel) | – |
| B12 | **Klocktorn** med kyrkogårdsgrind | Tripo + Blender för toppen | 45k | Port, toppen (skriptad) | Nej i demon (Brute bryter ut) |
| B13 | **Stora stenbron** med räcke | Blender (modulär: valv + räckesbitar) eller Tripo | 15k | Räckesbitar | – |
| B14 | Små broar ×2 (sten och trä) | Tripo | 5k st | Träräcke | – |
| B15 | Slussport med spak | Tripo | 10k | – (animeras) | – |
| B16 | Ravinväggar, klippor och stödmurar | Blender + stentexturer, Tripo för klippblock | – | – | – |

**Viktigt om broar och trappor:** De måste vara gångbara och ha korrekt kollision. Tripo-modeller har sällan rena trappsteg, så trappor och brodäck byggs enklast i Blender med rena ytor och dekoreras sedan med Tripo-detaljer (räcken, lyktor, murgröna).

**Interiörer:** Bara mosterns hus har spelbar interiör. Andra hus får *fejkade interiörer* (interior mapping-shader eller en enkel plan med bild bakom fönstret). Det är ett beprövat knep som ger mycket djup billigt.

## 6. Miljö: props

| Kategori | Props | Antal unika | Källa | Förstörbar |
|---|---|---|---|---|
| Ljus | Hängande lykta, lyktstolpe i järn, väggfackla, ljusslinga, ljus i fönster | 5 | Tripo | Lyktor (krossas, eld) |
| Kaj | Förtöjd roddbåt, fiskenät, åror, pollare, rep, fiskekorgar | 6 | Tripo | Korgar |
| Trädgård | Trästaket (3 typer), grind, kruka, fågelskrämma, brunn, vattenkanna, skottkärra, häckar | 12 | Tripo/Quaternius | Staket, krukor, fågelskrämma, skottkärra |
| Marknad | Vagn, tunnor, lådor, säckar, korgar med frukt, tygmarkiser, skyltar | 8 | Tripo/Quaternius | De flesta |
| Smedja | Städ, verktygsställ, kolhög, bälg, hängande verktyg | 5 | Tripo | Verktygsställ |
| Torg | Brunn, staty (sprucken), bänkar, blomlådor, anslagstavla med lappar | 5 | Tripo | Bänkar, blomlådor |
| Kyrkogård | Gravstenar ×5, järnstaket, kors, döda träd ×3, gravlyktor | 10 | Tripo/Quaternius | Gravstenar (sprickor) |
| Magi/natur | **Kristallkluster** ×3 storlekar, glödande svampar ×4, jättesvampar ×2 | 9 | Tripo | Kristaller och små svampar |
| Övergivenhet | Plank över dörr, nedfallen skylt, trasig barnvagn, krossad kruka, löv-/skräphögar, spindelnät | 8 | Tripo + decals | Plank |
| Interiör | Soffa, bord, stolar, säng, byrå, spis, bokhylla, tavlor, porslin, ljusstakar, spiraltrappa | 20 | Tripo/Quaternius | Porslin, stolar, tavlor |
| Plock | Spade, smedhammare, lykta (kastbar), krutkruka, bjällra, läkesvamp, örtflaska, slussnyckel | 8 | Tripo | – |
| Natur | Stora vridna träd (som ref-01), lila blommande träd ×2, granar ×2, buskar ×3, ormbunkar, murgröna (kort/plan), mossa, stenar ×3, blommor ×3 | 16 | Tripo + Quaternius "Stylized Nature" | – |

**Förfraktade versioner:** Varje förstörbar prop behöver en sprucken variant med 6–20 bitar. Görs i Blender med **Cell Fracture**-tillägget och exporteras som separata objekt i samma glTF (`fence_A` + `fence_A_broken`).

## 7. Mark och texturer

| Yta | Källa | Behandling |
|---|---|---|
| Kullersten (som ref-01, rundade stenar) | ambientCG / Poly Haven | Stilisera: mjukare normal, lila/grå tint |
| Stenplattor och trappsteg | ambientCG | – |
| Murad sten (husväggar, bro, murar) | ambientCG | Med mossa via vertex color i fogarna |
| Skiffertak | ambientCG | – |
| Trä (bryggor, plank, dörrar) | ambientCG | Slitet och mörkt |
| Gräs (blåaktigt som i ref-01) | ambientCG + instansierade gräs-tuvor | Vindanimering i vertex-shader, hue-shift mot blått |
| Mossa, jord, lera | ambientCG | Blandas på mark och sten |
| Vatten | Shader i kod + normal-textur | Reflexer, flöde, skum vid kanter |
| Decals | Egna/Kenney | Löv, mossa, smuts, mörka blodfläckar, lappar, kristalldamm |

**Terräng:** Ravin med terrasser, flodfåra och höjdskillnader, modellerad i Blender som en mesh (inte heightmap-terräng i koden). Texturblandning via vertex color eller splatmap.

## 8. Himmel och ljus

| Asset | Källa | Notering |
|---|---|---|
| HDRI skymning | Poly Haven | För reflektioner och ambient i akt 1–2 |
| HDRI natt | Poly Haven | Akt 3–5 |
| Himmelsshader | Kod (gradient + moln) | Bättre kontroll för animerad övergång än statisk HDRI |
| Måne | Textur | Sprite med bloom |
| Lightmaps | **Bakas i Blender** (Cycles) per byggnad och för marken | 2 set: skymning och natt, eller natt + dynamisk skymning |
| LUT-filer | Egna (justera en skärmdump i bildprogram) | En per akt |

## 9. VFX

| Effekt | Teknik | Textur/asset |
|---|---|---|
| Träffgnistor, träflisor, glasskärvor | GPU-partiklar | Sprite-atlas (Kenney "Particle Pack" som start) |
| Mörkt zombieblod | Partiklar + decal (nästan svart, dov röd ton) | Egen sprite och decal-atlas |
| Bloater-gasmoln | Volymartade partiklar | Rök-flipbook |
| Dimkort | Mjuka partiklar, långsamt rörliga | Rök/dim-textur |
| Höjddimma | Shader (fog med höjd + brus) | 3D-brus |
| Ljuskoner | Volumetriska koner med additive shader | – |
| Fönsterkross | Förfraktad glasmesh + partiklar | – |
| Fotspår/damm | Små partiklar vid fötter | – |
| Rage-läge | Skärm-shader (röd tint, kromatisk aberration) + partiklar runt spelaren | – |
| Eld (akt 5, kastad lykta) | Flipbook-sprites | Eld-flipbook (t.ex. från Unity/Godot CC0-paket eller OpenGameArt) |
| Spelarens lykta | Punktljus med flimmer + glödande glas | – |
| Kristall- och svampglöd | Emissive + bloom + svaga punktljus (bara närmaste) | – |
| Svävande ljusprickar och sporer | GPU-partiklar | Mjuk rund sprite |
| Vattenfall och sluss | Rullande textur + skumpartiklar | Vatten-flipbook |

## 10. Ljud

| Kategori | Antal ljud | Källa |
|---|---|---|
| Fotsteg (sten, gräs, trä, vattenpöl) | 4 × 6 varianter | Sonniss/Freesound |
| Slag: svisch, träff kött, träff trä, träff metall, glaskross | 30 | Sonniss |
| Förstörelse: trä splittras, glas krossas, metall bucklas | 15 | Sonniss |
| Zombies: stön, morrningar, skrik, grab, död | 40 (fördelat på typer) | Freesound/Sonniss + tonhöjdsvariation |
| Brute: vrål, laddning, krasch | 8 | Sonniss |
| Spelaren: andning, ansträngning, skada, rädsla | 15 | Freesound eller egen inspelning |
| Ambiens: flod, vattenfall, vind i träd, syrsor, tornklocka, vindspel, knarrande trä, dimbrus | 10 loopar | Freesound |
| UI: klick, hover, pickup, checkpoint | 8 | Kenney UI Audio |
| Musik: 3 lager (lugn, spänning, strid) + titel + slut | 5 spår | Pixabay/OpenGameArt eller beställ |
| Stingers | 5 | Freesound/Sonniss |

Format: `.ogg` för loopar och musik, `.webm/opus` eller `.mp3` som reserv för Safari. Normalisera till -16 LUFS för musik och -12 LUFS för effekter.

## 11. UI-assets

- Hjärtikon (full/halv/tom), adrenalinmätare, interaktionsikoner (E, Q, R), vapenikoner, logotyp *MISTFALL* (handritad med dimma).
- Kenney "Input Prompts" för tangentikoner (CC0).
- Typsnitt: Creepster/Nosifer + Inter.

## 12. Tekniska krav för alla 3D-assets

| Krav | Värde |
|---|---|
| Format | glTF 2.0 binärt (`.glb`) |
| Enhet | 1 enhet = 1 meter, Y uppåt, spelaren 1,1 m lång (chibi) |
| Komprimering | Meshopt eller Draco för geometri, **KTX2 (Basis)** för texturer |
| Texturstorlek | Hero 2048², vanliga 1024², små props 512². Allt i atlas där det går. |
| Material | Metallic/roughness PBR. Inga 4K-texturer från Tripo direkt till spelet. |
| Kollision | Enkel kollisionsform per prop: `*_col`-objekt (box/kapsel/convex) i samma glb |
| LOD | Byggnader och träd: LOD0 + LOD1 (50 %). Små props: ingen LOD. |
| Pivot | Vid objektets fot, centrerad |
| Namngivning | `kategori_namn_variant` t.ex. `prop_fence_wood_A`, `prop_fence_wood_A_broken` |
| Total nedladdning | Mål < 80 MB för hela demon |

## 13. Produktionsordning (vad du ska ta fram först)

1. **Stilreferens:** 3–5 konceptbilder (spelaren, en zombie, ett stenhus, ett svamphus). Jonaels två bilder är redan stämningsreferens för miljön. Allt annat mäts mot dessa.
2. **Vertical slice-paket:** Spelaren + 1 Shambler + spade + 1 stenhus + 1 svamphus + staket + hängande lykta + kristallkluster + kullersten/gräs. Med detta byggs första spelbara testet och vi bedömer känslan innan vi producerar resten.
3. Resten av zombies och animationer.
4. Resten av byggnader och props, zon för zon i demoflödets ordning.
5. Ljud löpande, men slag- och fotstegsljud måste finnas redan i steg 2.

## 14. Blender som monteringsverktyg

Du har Blender kopplat. Rekommendationen är att **staden monteras i Blender** och exporteras som en eller flera glb-filer per zon, med:
- placerade byggnader och props (props som ska vara interaktiva markeras med custom property `interactive=true` och ersätts av kod med fysik-objekt),
- bakade lightmaps för statisk geometri,
- spawnpunkter, triggers och checkpoints som tomma objekt med namn som `spawn_shambler_01`, `trigger_act3`, `checkpoint_02`,
- navmesh-yta som en separat mesh `nav_walkable`.

Kodens nivåladdare läser dessa markörer. Det betyder att banan kan finslipas visuellt utan kodändringar.
