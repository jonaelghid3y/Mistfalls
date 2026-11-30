# Mistfall – Banplan: skogen, floden och byn som en bana

> Ägare: Game Designer & Architect-tråden. Bara planering, ingen kod. Utvecklartråden bygger härifrån.
> Status: **Förslag för godkännande** (2026-11-30). Inget har genererats i Tripo. Tripo-listan i avsnitt 7 väntar på Jonaels ja.

![Karta över banan](bilder/banplan-karta.png)

*Kartan i vektorform: [bilder/banplan-karta.svg](bilder/banplan-karta.svg). Norr är uppåt, ca 110 × 135 m.*

## 1. Utgångsläge

Det som finns i spelet nu (grenen `claude/project-thread-12b568`, `src/world/Village.tsx`):

- En gata nord–syd (z = +26 till −26) med 10 hus från Jonaels Tripo-kit, ett torg med brunn vid (0, −4), marknadsstånd, kärra, staket, murar, lyktstolpar, lådor och gräs.
- Väderkvarnen står väster om torget (−16, −4). En sidogata går österut mot (22, −8).
- Spelytan är ca 27 × 50 m och stängs av med osynliga väggar som dimman döljer.
- Fiender: zombiepojke, riddare och Brute står längs huvudgatan.

**Problemet:** Byn är en korridor. Det finns ingen skog, inget vatten, inga landmärken och inget som får en att vilja gå någonstans. Planen nedan behåller allt som är byggt (gatan och torget blir bankens hjärta) och bygger ut runt det, så inget arbete går förlorat.

## 2. Idé i en mening

Du kommer till byn genom en mörk skog, går upp genom den övergivna huvudgatan mot klocktornet som syns hela tiden, tar en omväg över floden till ett magiskt vattenfall och kommer tillbaka genom skogen till kyrkogården där Brute väntar.

Banan blir ungefär **110 × 135 m** (designdokumentet sa 120 × 140, så det stämmer). Koordinater nedan är i meter i samma system som koden: x österut, −z norrut.

## 3. Zoner

| # | Zon | Ungefärlig plats | Roll | Känsla |
|---|---|---|---|---|
| 1 | **Bryggan** (start) | (−12, +50) | Båten lägger till vid en trasig brygga i en liten glänta vid floden. Rörelse-tutorial. | Vackert, tyst, lite fel |
| 2 | **Skogsstigen** | (−10, +45) → (0, +26) | Slingrig stig genom tät skog. Halvvägs står **Lyktträdet**, ett vridet träd med gamla lyktor i grenarna som tänds en i taget när du går förbi. Första glimten av The Pale One mellan stammarna. | Spänning byggs |
| 3 | **Huvudgatan + Torget** | (0, +24) → (0, −26) | Det som redan finns. Södra porten (staketen vid z = +21) blir ingången från skogen. Torget är första riktiga striden. Norra porten mot kyrkogården är låst. | Övergivet, sen panik |
| 4 | **Kvarnbacken + Trädgårdarna** | (−16, −4) och (−22, +8) | Väderkvarnen på en liten kulle, igenvuxna trädgårdar söder om den. En smitväg från huvudgatan genom trädgårdarna. Stigen fortsätter västerut till **Stenbron**. | Kusligt, smygande |
| 5 | **Vattenfallsskogen** | (−46, −10) → (−48, −56) | Andra sidan floden. Stigen följer vattnet norrut till en glänta med en damm och ett vattenfall som faller från klippan. Glödande svampar, kristaller och eldflugor. Här ligger **kyrkogårdsnyckeln**. | Vacker andningspaus, sen fara |
| – | **Kråkstigen** | (−44, −38) → (−11, −40) | Smal stig genom skogen tillbaka österut, rakt in i kyrkogårdens västra sida. Döda träd, kråkor som lyfter. | Obehaglig |
| 6 | **Kyrkogården** (Brute-arena) | (0, −44), radie ca 12 m | Rund, öppen arena med gravstenar i kanterna, järnstaket och döda träd. Klocktornet står i norr (0, −60). | Klimax |
| 7 | **Hantverkargränden** | (22, −8) → (10, −36) | Förlängning av sidogatan österut med 2–3 nya hus och en smedja. Efter Brute öppnas den östra kyrkogårdsgrinden och gränden blir en **genväg** tillbaka till torget. | Lättnad, belöning |

**Bankanter:** Tät skog runt allt, floden i väster och söder, och en klippvägg i norr bakom klocktornet och vattenfallet. Den raserade bron i sydväst förklarar varför man inte kan gå ut den vägen. De osynliga väggarna i `Village.tsx` flyttas ut till skogskanten och ersätts med trädstammar och stenar som kolliderar, så att det alltid finns en synlig anledning att inte gå vidare.

## 4. Flöde och fiendemöten

Ordningen är en slinga: syd → norr genom byn, väst över floden, norr till vattenfallet, öst tillbaka till kyrkogården och sedan genvägen ner till torget. Varje zon är max 30–40 sekunders gång från nästa.

| Möte | Plats | Fiender | Vad som händer | Lärdom |
|---|---|---|---|---|
| – | Skogsstigen | Inga | The Pale One står mellan träden och är borta när kameran vänder sig. Ett tänt fönster i byn slocknar. | Skräck utan strid |
| **A** | Södra huvudgatan (0, +12) | 2 zombiepojkar | En bryter igenom ett staket. Skicklighetsträning med Q/E på riktiga fiender. | Strid-tutorial |
| **B** | Torget | 4–6 pojkar + 1 riddare | Tornklockan ringer, dimman tätnar och zombies kommer ut ur gränderna från tre håll. Norra porten är låst med kedja. | Första riktiga striden |
| **C** | Kvarnbacken | 3 pojkar + kärran att slå sönder | Zombies kommer ur trädgårdarna. Smitvägen genom staketen leder runt dem. | Välj: slå eller smyg |
| **D** | Vattenfallsskogens stig | 2 riddare + crawlers under rötter | Fiender längs vattnet. Knuffa zombies i floden. | Använd miljön |
| – | Vattenfallsgläntan | Inga | Ett lugnt, magiskt ögonblick. Nyckeln ligger på en stenaltare vid dammen. Ingen fiende här, så spelaren hinner andas och ta en skärmdump. | Kontrast |
| – | Kråkstigen | 1–2 som följer efter | Ljud bakom dig, men inget anfall förrän kyrkogården. | Stress |
| **☠** | Kyrkogården | **Brute** + 2 pojkar efter halva HP | Brute bryter ut ur tornets port. Gravstenar går sönder när den laddar. | Boss |
| **E** | Hantverkargränden | 3–4 pojkar | Sista striden på väg tillbaka. Sen kan nästa del av demon börja (mosterns hus, slussen) när den byggs. | Avslut |

Max 12 aktiva zombies i taget i denna del (budgeten tillåter 25), och zombies som är mer än 40 m bort sover.

## 5. Landmärken, siktlinjer och dimma

### 5.1 Siktlinjer

- **Klocktornet är kompassen.** Huvudgatan pekar rakt mot det. Från skogsstigens slut, södra porten och torget ser man tornets silhuett i dimman med ett svagt varmt sken i urtavlan. Därför ska tornet vara högt (ca 22 m) och stå på klippkanten i gatans förlängning.
- **Vattenfallet hörs innan det syns.** Ljudet tas med 3D-ljud från torget. Från Kvarnbacken syns ett blekt, ljust sken mellan träden i nordväst. Det lockar dit.
- **Lyktträdet** är den första vackra bilden i spelet och kan också användas i titelskärmen.
- **Kvarnen** syns från huvudgatan genom en lucka mellan husen väster om torget och visar vägen ut ur byn.
- **Inga raka linjer längre än ca 40 m** utom huvudgatan. Skogsstigar slingrar sig så att dimman alltid döljer vad som kommer.

### 5.2 Dimma per zon

Dimman är både stämning och prestandaverktyg: det man inte ser behöver inte ritas.

| Zon | Sikt (dimman täcker helt) | Färg | Extra |
|---|---|---|---|
| Bryggan | 55 m | Lila, ligger lågt över vattnet | Kristallglöd i strandkanten |
| Skogsstigen | 30 m | Kall blågrå, tät nära marken | Ljusstrålar mellan stammarna (fejkade koner) |
| Huvudgatan | 45 m (nu) → 25 m efter klockan | Lila → blågrå | Rullande dimkort mellan husen |
| Kvarnbacken | 40 m | Grå | – |
| Vattenfallsskogen | 35 m, gläntan 50 m | Turkos och lila, ljusare | Vattendimma vid fallet, eldflugor |
| Kyrkogården | 30 m | Kall blå, röd nära tornet under bossen | Låg markdimma som Brute "plöjer" genom |

Dimman ändras mjukt över 3–5 s när spelaren går mellan zoner (zoner som enkla rutor eller cirklar i koden, samma idé som `STREETS`).

## 6. Levande och magiska detaljer

Det här är det som gör skogen "levande" och läskig. Allt är billigt att göra (shaders och partiklar) och kräver nästan inga nya modeller.

| Detalj | Var | Hur |
|---|---|---|
| Träd och gräs som svajar i vinden | Överallt | Vertex shader med vind (en uniform för vindstyrka) |
| Eldflugor och svävande lila sporer | Skogen, vattenfallet | Instansierade partiklar, ca 200 st |
| Lyktor som tänds av sig själva när du går förbi | Lyktträdet, huvudgatan | Trigger-zoner som tänder emissive och punktljus |
| Kristaller som pulserar i takt med tornklockan | Bryggan, vattenfallet | Emissive-puls |
| Glödande svampar som slocknar när zombies är nära | Skogsstigen, vattenfallet | Avstånd till närmaste zombie |
| Kråkor som lyfter när du närmar dig | Kråkstigen, kyrkogården | Enkla flygande sprites eller lågpolymodeller |
| Ögon som blinkar i mörkret mellan träden | Skogsstigen, Kråkstigen | Två små emissive-punkter som tonas in och ut |
| Löv och kronblad som faller | Lyktträdet, trädgårdarna | Partiklar |
| Floden med lyktreflexer, skum och vattendimma | Floden, vattenfallet | Se 8.3 |
| The Pale One | Skogsstigen, torget, Kråkstigen | Redan i designdokumentet |

## 7. Assets

### 7.1 Från Jonaels befintliga kit (`village_kit.glb`), inget nytt behövs

| Bit | Används till |
|---|---|
| `house_cottage`, `house_shop` | Alla hus, även de 4 nya i Hantverkargränden och trädgårdarna. Variation med rotation, spegling, skala och en färgnyans per hus. |
| `windmill` | Kvarnbacken (finns redan) |
| `market_stall`, `well`, `cart`, `signpost`, `flower_box` | Torget, Kvarnbacken, Hantverkargränden |
| `fence`, `wall_long`, `wall_corner` | Trädgårdar, södra och norra porten, kyrkogårdens mur |
| `lamppost_banner`, `lantern` | Huvudgatan, bryggan, stenbron |
| `crate`, `barrel`, `sacks`, `bucket` | Förstörbara saker i alla zoner |
| `grass_A`–`grass_K` | Gräs och buskar i skogsbotten och trädgårdar |

### 7.2 Från CC0-bibliotek (gratis, ingen kostnad)

| Vad | Källa | Notering |
|---|---|---|
| **Fyllnadsträd, buskar, ormbunkar, stenar, blommor, stubbar** | Quaternius "Stylized Nature MegaKit" (CC0) | Stiliserad stil som passar. Färgas om mot vår palett (mörkare, mer lila). Används i skogsväggen där detaljer inte syns. |
| Texturer: skogsbotten, lera, flodsten, klippa, bark, mossa | Poly Haven (CC0) | Samma pipeline som marktexturerna som redan finns (1k webp) |
| Vattennormal till floden | three.js-exemplets `waternormals.jpg` (MIT) eller Poly Haven | En textur räcker |
| Partikeltexturer (dimma, gnistor, eldflugor, löv) | Kenney Particle Pack (CC0) | |
| Ljud: flod, vattenfall, vind i träd, kråkor, syrsor | Freesound (CC0) | När ljudet planeras (allt ljud är avstängt nu) |

### 7.3 Förslag på Tripo-genereringar (väntar på Jonaels ja)

**Ingenting genereras förrän Jonael säger ja.** Bara det som gör banan unik och inte finns i CC0-bibliotek står här.

**Kostnad:** Tripos API tar ungefär 20–50 krediter per texturerad modell beroende på kvalitet, och 1 kredit är ca $0,01. Jag räknar försiktigt med **ca $0,50 per generering**. Exakta priser ska kontrolleras på Tripos prissida innan första körningen.

**Kit-tricket:** Jonaels by var *en* generering som innehöll många saker, och `scripts/split-kit.ts` delade upp den. Samma knep används här: flera saker i samma generering ger mycket mer för pengarna. Alla prompter ber om samma stil som byn.

Gemensam stiltext i alla prompter: *"stylized hand-painted fantasy game asset, chibi diorama style, dusk, dark purple and teal palette with warm amber lights, abandoned and overgrown, moss and ivy, matching a cozy-spooky medieval village"*.

| # | Vad | Prioritet | Prompt (+ stiltexten) | Kostnad |
|---|---|---|---|---|
| T1 | **Klocktorn** med port och kyrkogårdsmur | Måste | "tall narrow gothic stone clock tower, crooked spire with slate roof, large glowing clock face, heavy wooden double door at the base, cracked stones, ivy, a small section of low churchyard wall with iron gate, isolated object, full view" | ~$0,50 |
| T2 | **Lyktträdet** | Måste | "huge ancient gnarled twisted tree with thick exposed roots, sparse dark purple leaves, a dozen old iron lanterns hanging from the branches, single tree, isolated object" | ~$0,50 |
| T3 | **Trädkit**: 4 skogsträd | Måste | "set of four stylized spooky forest trees standing apart on a flat ground: a twisted dark oak, a tall dark fir, a dead bare tree with crooked branches, a leaning birch with pale bark, evenly spaced" | ~$0,50 |
| T4 | **Kyrkogårdskit** | Måste | "set of churchyard props evenly spaced on flat ground: five different old gravestones, a tilted stone cross, a stone angel statue with broken wing, a wrought iron fence segment, a grave lantern, a dead bush" | ~$0,50 |
| T5 | **Magikit** | Måste | "set of magical forest props evenly spaced on flat ground: three clusters of glowing teal and purple mushrooms in different sizes, one giant mushroom, three purple crystal clusters in different sizes, a mossy stone altar" | ~$0,50 |
| T6 | **Stenbro** | Bör | "small mossy arched stone footbridge with low stone railings and one iron lantern post, old and cracked, isolated object" | ~$0,50 |
| T7 | **Brygga och båt** | Bör | "small broken wooden jetty with mooring posts and rope, a small wooden rowboat beside it, a lantern on a post, fishing basket, isolated" | ~$0,50 |
| T8 | **Övergivenhetskit** | Bör | "set of abandoned village props evenly spaced on flat ground: wooden planks nailed in an X, a broken baby pram, a fallen wooden shop sign, a broken cart wheel, a torn hanging banner, a pile of dead leaves, a child's doll" | ~$0,50 |
| T9 | **Klippkit** | Kan vänta | "set of mossy cliff rock chunks and boulders in different sizes evenly spaced, stylized" (CC0-stenar kan räcka) | ~$0,50 |
| T10 | **Smedja** | Kan vänta | "small medieval blacksmith workshop with stone chimney, open front with anvil and forge glowing orange, tools on the wall, abandoned" | ~$0,50 |

**Summa:** T1–T5 ≈ **$2,50**, T1–T8 ≈ **$4**, alla tio ≈ **$5**. Det lämnar ungefär hälften av Jonaels $10 kvar för omtag om något blir fel (räkna med 1–3 omtag).

**Rekommendation:** Börja med T1–T5 (~$2,50). T6–T8 kan göras i Blender eller med CC0 om pengarna behövs till figurer senare.

**Tips för bättre resultat:** Om det går, generera först en konceptbild (eller använd en ref-bild) och kör image-to-3D istället för text-to-3D. Det gav byn dess sammanhållna stil. Exportera som glb med en gemensam textur per kit.

### 7.4 Byggs i Blender eller kod (inga krediter)

| Vad | Hur |
|---|---|
| Terräng: flodfåra, kulle för kvarnen, kyrkogårdsplatå, klippvägg i norr | En mesh i Blender via Jonaels Blender-koppling, texturblandning med vertex color (gräs, jord, sten, lera) |
| Flodens vattenyta | En bandformad mesh längs en kurva (Blender) + vattenshader i koden |
| Vattenfallet | 2–3 lager rullande, halvgenomskinliga plan + skum och vattendimma som partiklar |
| Stigar | Samma `Ground`-system som gatorna nu (`STREETS`), men med skogsbottentextur och mjukare kanter |
| Kollision för broar, trappor och klippor | Enkla lådor och ramper i koden, inte modellens trianglar |

## 8. Prestanda

### 8.1 Det största problemet just nu

Husen i kitet har **135 000–157 000 trianglar var**. Tio hus är redan ca **1,45 miljoner trianglar**, vilket är hela budgeten för "Hög" och mer än dubbelt budgeten för "Låg" (600 k). Med fler hus, träd och kyrkogård går det inte utan förenkling. Det här måste göras **innan** banan byggs ut.

| Bit | Nu | LOD0 (nära) | LOD1 (> 25 m) |
|---|---|---|---|
| `house_shop`, `house_cottage` | 135–157 k | **25 k** | 6 k |
| `windmill` | 64 k | 15 k | 4 k |
| `market_stall` | 40 k | 8 k | 2 k |
| `well`, `cart`, `fence`, `flower_box`, `lamppost_banner` | 12–14 k | 3 k | – |
| Lådor, tunnor, säckar, hinkar | 5 k | 1,5 k | – |
| Nya Tripo-modeller: tornet / Lyktträdet / kits | – | 30 k / 15 k / 3–5 k per bit | 50 % |

Förenkla med samma meshopt-förenklare som `split-kit.ts` redan använder, och baka normaler från originalet till en normalkarta så att detaljerna syns trots färre trianglar.

### 8.2 Budget för hela banan

| Del | Antal | Trianglar i bild (värsta fall) |
|---|---|---|
| Hus (LOD0 nära, LOD1 längre bort) | 14 | ca 200 k |
| Klocktorn, kvarn, bro, brygga | 4 | ca 60 k |
| Props och förstörbara saker | ca 120 | ca 120 k |
| Träd nära (< 25 m, LOD0 ≤ 4 k) | ca 30 | ca 120 k |
| Träd längre bort (LOD1 ≤ 800, bortom 50 m korsade plan med 4 trianglar) | ca 300 | ca 60 k |
| Gräs och buskar (instansierat, tonas bort vid 25 m) | ca 1500 | ca 80 k |
| Figurer: spelare + 12 zombies | 13 | ca 250 k |
| **Summa** | | **ca 900 k** |

Det ligger under "Hög" (1,5 M) med god marginal. På "Låg" halveras gräset, LOD1 används tidigare och trädväggen blir korsade plan redan vid 30 m, vilket ger ca 550 k.

### 8.3 Verktyg

- **Instansering:** Alla bitar i kitet delar en textur. Rita varje bit (staket, lykta, gräs, träd) som en `InstancedMesh` istället för en mesh per placering. Det ger runt 40–60 draw calls för hela miljön istället för flera hundra.
- **Dimman som gräns:** Kamerans `far` sätts strax bakom där dimman blir helt tät (ca 60–70 m). Allt bortom det ritas inte.
- **Zonavskärning:** Varje zon har en ruta. Zoner som är mer än ca 60 m bort hoppas över helt (props, ljus, partiklar), utöver vanlig frustum culling.
- **Ljus:** Max 8 punktljus aktiva samtidigt, de närmaste till spelaren. Övriga lyktor lyser bara med emissive och bloom.
- **Skuggor:** Bara inom 30 m runt spelaren. Träd i skogsväggen kastar inga skuggor.
- **Vatten:** En shader med två rullande normalkartor, en fejkad reflektion av himlen och lyktorna (ingen riktig spegling) och skum där vattnet är grunt.
- **Nedladdning:** Kitet är 8,8 MB nu. Förenklade hus och nya kits bör hamna kring 20–25 MB totalt för miljön, väl under 80 MB-gränsen.

## 9. Byggordning för utvecklartråden

1. **Förenkla husen** till LOD0/LOD1 och gör kit-bitarna instansierade. Mät fps före och efter.
2. **Terräng i Blender:** flodfåra, kulle, kyrkogårdsplatå, klippor. Lägg in den och flytta de osynliga väggarna till skogskanten.
3. **Stigar och floden** (vattenshader, stenbron som enkel modell eller CC0 tills T6 finns).
4. **Skogen** med CC0-träd först, så att banan går att spela och mäta. Byt till Tripo-träd när T2/T3 finns.
5. **Kyrkogården och klocktornet** (T1, T4) och flytta Brute dit.
6. **Vattenfallet och magin** (T5, partiklar, eldflugor).
7. **Möten A–E, dimma per zon och levande detaljer.**
8. **Hantverkargränden** och genvägen.

Varje steg ska gå att spela och visas för Jonael innan nästa börjar.

## 10. Det som behövs från Jonael

1. **Ja eller nej till Tripo-listan** (rekommenderat: T1–T5, ca $2,50). Inget körs utan ditt ja.
2. Om du vill ändra något på kartan, säg det. Annars utgår utvecklartråden från den här.
