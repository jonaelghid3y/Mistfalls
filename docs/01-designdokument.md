# Mistfall – Designdokument (demo v0.1)

> Ägare: Game Designer & Architect-tråden. Utvecklartråden implementerar härifrån.
> Status: **Utkast för godkännande.** Regler och siffror är startvärden som får justeras. Känsla, kvalitet och smoothness är låsta prioriteringar.

## 1. Vision i en mening

En kort, snygg och kuslig skräck/slasher-demo i 3D i webbläsaren. Du styr en liten chibi-figur som kommer till en övergiven sagoby i skymningen, där lyktorna fortfarande lyser fast ingen bor där längre. Dimman stiger ur floden, de döda vaknar, och du slår dig fram genom en by som går sönder omkring dig.

**Stämningsreferenser:** [ref-01-svampby.png](referenser/ref-01-svampby.png) och [ref-02-fantasystad.png](referenser/ref-02-fantasystad.png). Ta deras färger, varma fönster, lyktor, stenbroar, murgröna, kristaller och svamphus, och lägg till **mycket mer dimma** och **tydliga tecken på övergivenhet**: krossade fönster, igenvuxna trappor, nedfallna skyltar, slocknade lyktor bredvid tända, bortglömda saker.

## 2. Pelare (i prioritetsordning)

1. **Känsla före regler.** Varje slag ska kännas tungt: hit-stop, kameraskak, ljud, partiklar och knockback. Rörelsen ska vara mjuk med acceleration, inbromsning och blandade animationer, aldrig stela övergångar.
2. **Liten men handgjord.** Hellre ett kvarter som ser ut som ett riktigt spel än en stor bana av lådor. Varje hus är en texturerad modell med detaljer som fönsterkarmar, takrännor, skyltar och ljus i fönstren.
3. **Vacker och kuslig kontrast.** Gulliga chibi-proportioner och varmt lyktljus möter kall dimma, siluetter och plötsligt våld. Kontrasten är spelets identitet.
4. **Interaktivitet.** Det mesta i närheten av spelaren ska reagera: staket splittras, fönster krossas, lådor välter, skyltar svänger, lampor flimrar när man slår på dem.
5. **60 fps på en vanlig laptop.** Smoothness är ett krav. Prestandabudgeten i arkitekturdokumentet är lika viktig som grafiken.

## 3. Målplattform och omfattning

| Område | Beslut |
|---|---|
| Plattform | Dator i webbläsare (Chrome, Edge, Firefox, Safari 17+). Mobil ingår inte i demon. |
| Kontroller | Tangentbord + mus. Handkontroll (Gamepad API) är ett bra tillägg i fas 2. |
| Spelare | En spelare. |
| Längd | 10–15 minuter för en första genomspelning. |
| Bana | En by i en ravin på ungefär 120 × 140 m med 10–12 byggnader, en flod, 2–3 broar, ett torg, ett klocktorn och en skogskant. |

## 4. Berättelse och demoflöde

**Premiss:** Du ror en liten båt nerför floden till byn **Hollowmere** för att hitta din moster, som slutade skriva brev för ett år sedan. Det är skymning och lyktorna längs kajen lyser, men byn är tom och igenvuxen. Båten driver iväg medan du kliver i land.

**Demoflöde i fem akter:**

| # | Akt | Tid | Vad händer | Känsla |
|---|---|---|---|---|
| 1 | **Ankomst** | 0–2 min | Kajen vid floden. Violett skymning, glödande kristaller i strandkanten. Du går fritt, läser en nedfallen anslagstavla, plockar upp en spade vid en trädgård. Tutorial-tips för rörelse och slag. | Vackert, nyfiket, lite fel |
| 2 | **Tystnaden** | 2–4 min | Du går uppför trapporna mot mosterns hus. Ljud av något som släpas. En siluett på en bro försvinner in i dimman. Ett tänt fönster slocknar när du tittar på det. Första zombien bryter genom ett staket. Tutorial i strid. | Spänning byggs upp |
| 3 | **Dimfallet** | 4–8 min | Tornklockan ringer. Dimman stiger ur floden och sveper över broarna, himlen blir mörkblå och zombies väller ut ur gränder och svamphus. Målet är att hitta mosterns nyckel till slussporten. Du kan slå dig igenom eller ta smitvägar genom trädgårdar och över mindre broar. | Jakt, panik, action |
| 4 | **Mosterns hus** | 8–11 min | Inomhus med lyktljus. Nyckeln ligger på övervåningen. När du kommer ut har huset omringats och du måste slå sönder bakdörren. | Klaustrofobiskt, sen explosivt |
| 5 | **Flykten** | 11–14 min | Spurt över den stora stenbron till slussen medan en **Brute** bryter sig ut ur klocktornet. Kort bossmöte eller flykt. Slussporten öppnas, vattnet forsar och din båt glider ut genom dimman. Skärmen tonar till svart med titeln *MISTFALL*. | Klimax, lättnad |

## 5. Karta och miljöer

### 5.1 Översikt (skiss)

Byn ligger i en ravin där en flod rinner igenom. Husen klättrar uppför båda sidor och binds ihop av stenbroar. Det ger höjdskillnader och vackra vyer utan att banan blir stor.

```
                       N
          [Vattenfall, dimman väller ner härifrån]
   ┌────────────────────────────────────────────────┐
   │  KLOCKTORNET (Brute) ── Stora stenbron ──┐      │
   │     │                       ║            │      │
   │  Kyrkogård           ~~ FLODEN ~~     SLUSSEN    │
   │     │                       ║          (mål)     │
   │  Övre terrassen ── Liten bro ── Marknadstorget   │
   │  (Mosterns hus)             ║            │      │
   │     │                       ║    Hantverkargränd │
   │  Trappgränd ── Svamphusen   ║            │      │
   │     │          (glänta)     ║            │      │
   │  Trädgårdar ────────── KAJEN (start, båt)        │
   └────────────────────────────────────────────────┘
          [Floden ut ur byn, blockerad av raserad bro]
```

### 5.2 Zoner

| Zon | Innehåll | Interaktiva objekt | Ljus |
|---|---|---|---|
| Kajen (start) | Träbrygga, förtöjd båt, fiskenät, lådor, anslagstavla, kristaller i strandkanten | Lådor, tunnor, anslagstavla, lyktor | Skymning + 2 lyktor + kristallglöd |
| Trädgårdar | Igenvuxna trädgårdar, staket, brunnar, fågelskrämma, lila blommande träd | Staket, krukor, fågelskrämma, vattenkannor | Varmt ljus i ett fåtal fönster |
| Svamphusen (glänta) | 3–4 svamphus (som ref-01), kullerstensstig, kristaller, jättesvampar | Små svampar (puffar sporer), dörrar, kristaller (splittras) | Glödande svamphattar, kristaller |
| Trappgränd | Smala stentrappor mellan hus, murgröna, hängande lyktor | Lyktor (svänger, slocknar), krukor, tvättlinor | Hängande lyktor |
| Övre terrassen | Mosterns hus och 2 grannhus i sten med torn och spetsiga tak (som ref-02) | Fönster, dörrar, balkongräcken | Varma bågfönster |
| Mosterns hus | Interiör i två våningar: hall, kök, vardagsrum, spiraltrappa, sovrum | Möbler, tavlor, porslin, bokhyllor, bakdörr | Bärbar lykta, enstaka ljus |
| Marknadstorget | Brunn, övergivna marknadsstånd med tyg, vagnar, staty, ljusslingor | Stånd, vagnar, korgar, ljusslingor | Lyktor + slingor |
| Hantverkargränd | Smedja, snickeri, tunnor, verktyg | Tunnor, lådor, verktygsställ, smedjans dörr | Glöd från smedjan |
| Broarna | 1 stor stenbro med räcken, 1–2 mindre broar | Räcken (delvis), lyktor | Lyktor, reflexer i vattnet |
| Klocktornet och kyrkogården | Torn med klocka, gravstenar, järnstaket, döda träd | Gravstenar, grind | Månljus, kall dimma |
| Slussen (mål) | Slussport i trä och järn, spak, båt | Spak (interaktion) | Lyktor |
| Kanterna | Ravinväggar, vattenfall, tät skog, dimvägg | Inga | Mörker och dimma |

### 5.3 Banregler

- Spelytan begränsas naturligt av ravinväggar, floden, raserade broar, skog och dimvägg. Inga osynliga väggar utan visuell anledning.
- **Floden:** Man kan inte simma. Den som hamnar i vattnet sköljs tillbaka till närmaste brygga med ett hjärta mindre. Zombies som knuffas i floden försvinner, vilket är ett roligt verktyg.
- **Landmärken:** Klocktornet syns överallt och är spelarens kompass. Den stora stenbron och vattenfallet är de andra landmärkena.
- **Övergivenhet i detaljerna:** Varje zon ska ha minst tre berättande detaljer, till exempel en dukad middag med mögel, en barnvagn på bron, en dörr igenspikad med plank eller en lapp på en dörr.
- **Smitvägar:** Varje huvudväg har minst en alternativ väg genom trädgårdar eller bakgårdar, ofta bakom ett staket man kan slå sönder.
- **Ljus som vägledning:** Varmt ljus visar vart man ska, kallt blått visar fara.

## 6. Spelaren

### 6.1 Rörelse

| Handling | Tangent | Startvärde |
|---|---|---|
| Gå/springa | WASD (springer som standard) | 4,5 m/s, acceleration 0,12 s till full fart |
| Sprinta | Shift | 6,5 m/s, drar stamina 20/s |
| Undanrullning | Mellanslag | 0,45 s, 3,5 m, 0,25 s i-frames, 25 stamina |
| Interagera | E | Plocka upp, öppna dörr, läsa |
| Lykta | F | Höj/sänk bärbar lykta, inomhus och i akt 3+ |
| Kamera | Mus | Tredjeperson, se 8.2 |

- Rörelsen är kamera-relativ. Figuren roterar mjukt mot rörelseriktningen med en vinkelhastighet på cirka 720°/s.
- Inbromsning har en kort animation, inget direkt stopp.
- **Stamina** är 100 och laddas med 30/s efter 0,8 s utan förbrukning.

### 6.2 Hälsa

- 5 hjärtan, där en zombieträff tar ett hjärta. Det är tydligt och passar chibi-stilen.
- Hälsa återfås av läkande svampar och örtflaskor i miljön.
- Vid låg hälsa blir skärmkanten röd, hjärtslag hörs och färgerna mattas.

## 7. Strid

### 7.1 Grundidé

Enkel att lära sig och tung att känna. Tre knappar räcker: lätt slag, tungt slag och undanrullning. Djupet kommer från positionering, knockback in i andra zombies och att använda miljön.

### 7.2 Attacker

| Attack | Input | Skada | Effekt |
|---|---|---|---|
| Lätt kombo | Vänsterklick ×3 | 1 / 1 / 2 | Tredje slaget ger knockback 3 m |
| Tungt slag | Håll högerklick 0,4 s | 3 | Knockback 6 m, välter zombies, slår sönder objekt i en båge |
| Spark/knuff | Q | 0 | Knuffar bort en zombie som grabbar dig, cooldown 3 s |
| Löpattack | Vänsterklick under sprint | 2 | Spelaren glider framåt |
| Avslut | E vid omkullslagen zombie | Dödar | Kort kamerazoom och tung effekt |

**Vapen i demon:** Spade (start), smedhammare (i smedjan, tyngre och långsammare med större båge) och lykta (kastas en gång, krossas i en liten eldsvåda som bedövar). Vapen kan gå sönder efter cirka 40 träffar som en mjuk resurs. Det är valfritt och kan stängas av.

### 7.3 Game feel – detta är det viktigaste avsnittet

Varje träff ska trigga hela kedjan nedan. Utvecklaren bygger detta som ett återanvändbart `ImpactFeedback`-system.

1. **Hit-stop:** Tiden fryses 50 ms vid lätt träff och 90 ms vid tung, bara för de inblandade.
2. **Kameraskak:** Trauma-baserat skak, 0,15 för lätt och 0,35 för tung, som klingar av.
3. **Ljud:** Lagrat ljud med svisch + duns + krasch, slumpad tonhöjd ±8 %.
4. **VFX:** Gnistor, träflisor eller mörkt blod beroende på material, plus en kort ljusblixt.
5. **Knockback:** Fysikimpuls på zombien, och vid tungt slag ragdoll i 1–2 s innan den reser sig.
6. **Squash & stretch:** Zombiens mesh trycks ihop 10 % i 80 ms. Det passar chibi-stilen perfekt.
7. **Vit blinkning:** Zombiens material blinkar vitt i 60 ms.
8. **Hand-rumble** för handkontroll i fas 2.

### 7.4 Förstörbar miljö

Allt förstörbart har en **intakt** och en **förfraktad** version. Vid tillräcklig skada byts den intakta mot bitarna, som får fysik och försvinner efter 8 s.

| Klass | Exempel | HP | Resultat |
|---|---|---|---|
| Lätt | Brevlåda, kruka, stol, kartong | 1 | Splittras direkt |
| Medel | Trästaket, lastpall, bord, fönster | 3 | Splittras, öppnar väg |
| Tung | Dörr, smedjans port, bodvägg, marknadsstånd | 6 (bara tunga slag) | Öppnar genvägar |
| Dekorativ reaktion | Lyktstolpe, skylt, gunga, ljusslinga | – | Svänger, flimrar, slocknar |

**Hela byggnader rasar inte i demon.** Det är för dyrt för kvalitet och prestanda. Istället har byggnader *förstörbara delar*: fönster, dörrar, balkongräcken, fönsterluckor, markiser, skorstenstoppar och plank. Det ger samma känsla av förstörelse till en bråkdel av kostnaden. Ett skriptat ras (klocktornets topp i akt 5) görs som en förbakad animation.

## 8. Fiender

### 8.1 Typer

| Fiende | Roll | HP | Fart | Beteende | När |
|---|---|---|---|---|---|
| **Shambler** | Basfiende | 3 | 1,6 m/s | Lunkar mot ljud och spelaren, grabbar på nära håll (Q eller rullning för att bryta loss) | Akt 2+ |
| **Runner** | Tryck | 2 | 5,0 m/s | Sprintar i rak linje, snubblar om man rullar undan | Akt 3+ |
| **Crawler** | Överraskning | 1 | 2,5 m/s | Ligger under vagnar, bryggor och trappor, griper fötter | Akt 3+ |
| **Bloater** | Miljöhot | 4 | 1,2 m/s | Exploderar i grön gas när den dör och skadar zombies omkring sig. Bra att knuffa in i grupper. | Akt 3+ |
| **Brute** (boss) | Klimax | 30 | 2,0 / laddning 7,0 m/s | Laddar rakt fram och krossar allt i vägen. Fastnar i väggen efter missad laddning, då kan man slå 3–4 gånger. | Akt 5 |
| **The Pale One** (stalker) | Atmosfär | Odödlig | – | En lång vit siluett som syns i dimman på avstånd och försvinner när man tittar. Attackerar aldrig i demon. | Akt 1–4 |

### 8.2 AI-regler

- Tillståndsmaskin: `Idle → Wander → Alert (hör ljud) → Chase → Attack → Stagger → Ragdoll → GetUp → Dead`.
- Navigation via navmesh (Recast). Max 25 aktiva zombies samtidigt, och zombies längre bort än 40 m sover eller tas bort.
- **Ljud lockar:** Krossat glas och tunga slag lockar zombies inom 15 m. Det skapar ett val mellan att smyga och att slå sig igenom.
- **Grupptryck:** Max 3 zombies attackerar samtidigt ("attack tokens"), resten cirklar och stönar. Det är rättvist och filmiskt.
- **Telegrafering:** Varje attack har 0,4–0,6 s förvarning med animation, ljud och ett svagt ljussken i ögonen.

## 9. Förmågor och progression (lätt i demon)

Demon har inget kompetensträd. Istället:

- **Adrenalinmätare:** Fylls av träffar. Vid full mätare trycker man R för **Rage** i 6 s, då man slår 50 % snabbare, varje slag får knockback och färgerna blir mättade röda. Det blir en wow-stund.
- **Fynd i miljön:** Oljelyktor (kasta med G, exploderar i eld), krutkrukor från smedjan, klockor/bjällror (kastas för att locka zombies bort).
- Idéer för fullversionen: fler figurer, permanenta uppgraderingar, fler städer och co-op.

## 10. Kamera

- **Tredjeperson, lätt ovanifrån** (cirka 25° ner, 6 m bakom, 1,2 m till höger). Det visar chibi-figuren tydligt och ger överblick vid strid mot grupper.
- Mjuk följning med fjäderdämpning, kollision mot väggar (kameran glider fram istället för att klippa genom).
- Kameran zoomar in till 4 m inomhus och ut till 8 m vid bossen.
- **Ingen hård lock-on**, men en mjuk riktningshjälp: slaget riktas mot närmaste zombie inom 60° och 2,5 m.
- Filmiska stunder (tornklockan, Brute, slussen) använder kort styrda kameraåkningar på 2–4 s som går att hoppa över.

## 11. UI/UX

**Princip: minimalt HUD, diegetiskt där det går.**

| Element | Placering | Beskrivning |
|---|---|---|
| Hjärtan | Uppe till vänster | 5 handritade hjärtan som skakar vid skada |
| Stamina | Under figuren i världen | Tunn båge som bara syns när den inte är full |
| Adrenalin | Under hjärtan | Röd mätare som pulserar när den är full |
| Mål | Uppe i mitten, tonas bort efter 4 s | "Hitta mosterns hus" i handskriven stil |
| Interaktion | Vid objektet i världen | Liten "E"-ikon med etikett |
| Skadeindikator | Skärmkanter | Röd riktad vinjett |

**Menyer:** Titelskärm med 3D-scenen i bakgrunden (kajen och stenbron i skymning, dimma över floden och kameran som långsamt glider), pausmeny, inställningar (grafiknivå Låg/Medel/Hög, volym, muskänslighet, invertera Y, kameraskak av/på) och en game over-skärm med "Försök igen" som startar från senaste checkpoint.

**Typsnitt:** Ett handskrivet/skräckigt rubriktypsnitt (t.ex. *Creepster* eller *Nosifer* från Google Fonts, OFL) och ett rent typsnitt för text (*Inter*).

**Checkpoints:** Vid start av varje akt. Laddningstider ska döljas, och hela demon laddas en gång med en laddningsskärm med progressbar.

## 12. Visuell stil

### 12.1 Riktning

**"Stiliserad diorama-skräck".** Tänk handmålade texturer, mjuka former, chibi-figurer med stora huvuden (cirka 1:2,5 i proportion), men med riktigt ljus, dimma, volymetrik och färggradering som i ett modernt indiespel.

- **Figurer:** Chibi med stora huvuden, enkla men uttrycksfulla ansikten och tydliga siluetter. Zombies är gulliga på avstånd och groteska på nära håll: sydda munnar, saknade ögon, gröna glödande pupiller.
- **Miljö:** Sagoby i sten och trä som i ref-02: spetsiga skiffertak, runda torn, bågfönster med blyspröjs, stentrappor, broar, murgröna och lila blommande träd. Plus svamphus och kristaller som i ref-01. Lätt överdrivna proportioner med handmålade eller stiliserade PBR-texturer. Inga platta färger.
- **Övergivenhet:** Murgröna och mossa har tagit över, takpannor saknas, fönsterluckor hänger snett, plank över dörrar, löv och skräp i hörnen. Ungefär hälften av fönstren är mörka eller krossade, resten lyser varmt, och ingen vet vem som tänt dem.
- **Palett:** Djupt violett, indigo och blågrönt i skuggor och dimma. Varmt orange/bärnsten i fönster och lyktor. Lila/magenta i kristaller och blommor. Giftgrönt reserveras för zombieögon och Bloaterns gas så att de alltid syns mot miljön.
- **Material:** Stiliserad PBR: färg + normal + roughness. Lätt toon-ramp i ljussättningen men inte hård cel-shading.

### 12.2 Färg och ljus per akt

| Akt | Himmel | Nyckelljus | Dimma | Gradering |
|---|---|---|---|---|
| 1 Ankomst | Violett skymning med rosa horisont | Lyktor + kristaller, svagt kvarvarande dagsljus | Medel, lila, ligger lågt över floden | Drömsk, mättad (som ref-01) |
| 2 Tystnaden | Violett → djupblå | Lyktorna tänds av sig själva | Medel, grå | Neutral |
| 3 Dimfallet | Mörkblå natt, måne bakom dimma | Lyktor + måne | **Mycket tät**, blågrå, rullar över broarna, sikt cirka 25 m | Kall, kontrastrik |
| 4 Huset | – (inomhus) | Bärbar lykta | Lätt inomhusdis | Mörk, varmt lyktsken |
| 5 Flykten | Röd glöd över klocktornet | Eld, lyktor, slussens fyr | Tät, rödtonad nära tornet | Dramatisk |

### 12.3 Effekter som gör skillnaden

- **Höjddimma + volymetriska ljuskoner** från lyktor och spelarens lykta.
- **Bloom** på fönster, lyktor, kristaller, svamphattar och ögon.
- **Färggradering via LUT** per akt.
- **Vinjett, filmkorn och lätt kromatisk aberration** i skräckstunder.
- **Partiklar:** Svävande lila ljusprickar och sporer (som i ref-02), fallande kronblad, eldflugor runt lyktor, aska i akt 5 och regnstänk som tillval.
- **Vatten:** Floden med reflexer av lyktorna, mjuk strömning och skum vid vattenfall och sluss. Viktigt för känslan i ref-02.
- **Rörliga dimkort** (soft particles) mellan husen.

## 13. Ljud och musik

Ljud är halva skräcken. Se assetlistan för källor.

- **Ambiens:** Porlande flod och avlägset vattenfall, vind i träden, syrsor (akt 1), knarrande trä, klingande vindspel, dimbrus och lågt mullrande (akt 3).
- **Adaptiv musik:** Tre lager (lugn → spänning → strid) som tonas efter antal zombies i jakt.
- **Positionellt 3D-ljud** för zombies så att man hör dem bakom sig.
- **Stingers:** Kort ljud när The Pale One syns, när Brute bryter sig ut.

## 14. Utanför demons omfattning

Ingen multiplayer, inget sparsystem utöver checkpoints, ingen mobil, ingen inventarieskärm, ingen dialog med röstskådespel (textbubblor går bra) och inga fullt rasande byggnader.

## 15. Beslut från Jonael (2026-11-30)

1. **Huvudperson:** En fast figur i demon, en ung äventyrare med grön kappa. En andra spelbar figur kan komma senare, så spelarkoden ska inte hårdkoda modell eller animationer (ladda dem via en figurdefinition).
2. **Blod:** Zombies blöder **mörkt blod**, nästan svart med en dov röd ton. Det ersätter grönt slem i träff-VFX och decals. Giftgrönt finns kvar för zombieögon och Bloaterns gas.
3. **Språk:** All text i spelet är på **engelska**. Dokumentationen är på svenska.
4. **Vem bygger:** Claude bygger allt, inklusive assets och banan i Blender. Jonael granskar och godkänner känslan vid varje milstolpe.
5. **Licens:** Jonaels Tripo-plan har kommersiell licens.
