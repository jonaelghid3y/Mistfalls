# Mistfall – Dokumentation (start här)

| Fil | Innehåll |
|---|---|
| [01-designdokument.md](01-designdokument.md) | Vision, demoflöde, karta, strid, fiender, kamera, UI/UX, visuell stil, ljud, beslut |
| [02-assetlista.md](02-assetlista.md) | Alla modeller, animationer, texturer, VFX och ljud, med källor och tekniska krav |
| [03-teknisk-arkitektur.md](03-teknisk-arkitektur.md) | Stack (React, TypeScript, Three.js/R3F, Rapier), struktur, system, prestandabudget, risker |
| [04-implementationsspecar.md](04-implementationsspecar.md) | Assetproduktion och milstolpar M0–M6 med uppgifter och acceptanskriterier |
| [05-banplan.md](05-banplan.md) | Banans layout: zoner, skog, flod, vattenfall, fiendemöten, dimma, assets och Tripo-förslag, prestanda |
| [referenser/](referenser/) | Jonaels stämningsbilder |

---

## Beslut (2026-11-30)

| Fråga | Beslut |
|---|---|
| Huvudperson | En fast figur nu, kanske en till senare |
| Blod | Grönt blod på zombies (ändrat från mörkt, 2026-11-30) |
| Språk i spelet | Engelska |
| Vem bygger assets och bana | Claude bygger allt, Jonael granskar |
| Tripo-licens | Kommersiell |
| Teknisk miljö | Claude väljer: Vite + React + TypeScript + React Three Fiber + Rapier (se arkitekturen) |

## Vad som förväntas av Jonael

Claude bygger allt, men några saker kräver dig:

1. **Ha datorn igång med Blender öppet** när assets och banan byggs, eftersom Blender-kopplingen går via din dator.
2. **Tripo-åtkomst:** Om Tripo inte går att nå från Blender-kopplingen behöver du antingen lägga in din Tripo API-nyckel i Blender-tillägget eller köra genereringar från en färdig lista som Claude förbereder.
3. **Godkänn konceptbilderna** innan 3D-generering börjar.
4. **Spela och godkänn känslan** vid M1, M2 och M3. De är inte klara utan ditt ja.
5. **Ljud (valfritt men rekommenderat):** Ladda ner Sonniss GDC Game Audio Bundle (gratis, royalty-free) till en mapp på datorn. Den ger mycket bättre slag- och miljöljud.
6. **Godkänn publicering** innan något deployas.

## Kvarstående osäkerheter

- **Hur bra Tripo riggar chibi-figurer.** Största tekniska risken. Spelarfiguren testas med animationer innan resten genereras.
- **Referensbilderna är målade** och mer detaljrika än vad som går i realtid i en webbläsare. Stämningen (färg, dimma, glöd, lyktor) går att komma nära, detaljrikedomen inte fullt ut.
