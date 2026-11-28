# 🏰 Blokkenfort

Een schoolproject: een webspel waarin je met **echte houten blokken** (Kapla, 11,7 × 2,34 × 0,78 cm)
een fort bouwt, er een **foto** van neemt, en dat fort daarna **digitaal** kapot schiet met een katapult,
zoals in Angry Birds, maar dan met je eigen bouwwerk.

## Hoe speel je?

1. Twee spelers bouwen elk thuis een fort met houten blokken.
2. In elk fort zet je een **Lego-poppetje**: dat is je **leider**.
3. Neem in de app een foto van je fort, **recht van voren**, met een lichte, egale achtergrond.
4. De app maakt er een digitaal fort van. Klopt iets niet? Verschuif, draai, wis of voeg blokken toe.
5. Om beurten schiet je met de katapult op het fort van de ander (op hetzelfde scherm).
6. **Wie als eerste de leider van de tegenstander raakt, wint!**

## Starten

Het spel is gewoon HTML + JavaScript, je hoeft niets te installeren.

**Online (aanrader):** zet GitHub Pages aan (Settings → Pages → branch kiezen → map `/root`).
Daarna kan iedereen, ook op een gsm, het spel openen via de link.

**Lokaal:** start een kleine webserver in deze map, bijvoorbeeld:

```bash
python3 -m http.server 8000
```

Open dan <http://localhost:8000>.
(Gewoon dubbelklikken op `index.html` werkt ook, maar dan kan de knop "Voorbeeldfoto gebruiken"
de foto niet lezen. Een eigen foto kiezen lukt wel.)

## Hoe werkt de fotoherkenning? (voor de spreekbeurt)

Zie `js/detect.js`. In het kort:

1. **Verkleinen.** De foto wordt verkleind tot max. 360 pixels, zodat de computer snel kan rekenen.
2. **Kleuren herkennen.** Voor elke pixel bekijken we de kleur in *HSV*
   (tint, verzadiging, helderheid):
   - Hout = licht oranje-bruin (tint ±6°–30°, een beetje verzadigd).
   - Lego = felle kleuren: rood, geel, blauw, groen (sterk verzadigd).
3. **Ruis weghalen.** Kleine gaatjes worden opgevuld en losse puntjes weggegooid
   (*morfologische bewerkingen*).
4. **Fort en leider vinden.** Het grootste samenhangende stuk hout is het fort, het grootste
   stuk "lego" is de leider.
5. **Raster.** We leggen een raster over het fort. Eén hokje = **0,78 cm**, de dikte van een blok.
   Een Kapla-blok is dan precies **1 × 3 × 15 hokjes**. Van voren zie je een blok dus als
   3×15 (staand), 1×15 (staand op de smalle kant), 15×3 of 15×1 (liggend), of 3×1 / 1×3 (kopse kant).
6. **Puzzelen.** Van onder naar boven legt de computer virtuele blokken op plaatsen waar hout is.
7. **Beste schaal zoeken.** De computer weet niet hoe ver de camera stond. Hij probeert daarom
   40 verschillende rastergroottes en kiest degene waarbij de blokken het best passen.
   Het Lego-poppetje (± 4 cm hoog) helpt om in de juiste buurt te zoeken.

Met **"Toon wat de computer ziet"** zie je welke pixels als hout herkend worden.
Dat is leuk om tijdens de spreekbeurt te tonen.

De computer doet een **voorstel**; de speler kan het altijd verbeteren. Zo blijft het spel eerlijk,
ook als de foto niet perfect is.

## Het spel

- De natuurkunde (zwaartekracht, botsingen, wrijving, omvallende blokken) wordt berekend door
  de open-source bibliotheek [Matter.js](https://brm.io/matter-js/) (`lib/matter.min.js`).
- Beide forten krijgen dezelfde schaal, zodat niemand een voordeel heeft.
- Sleep de steen in de katapult naar achteren. Hoe verder, hoe harder. De witte puntjes tonen
  het begin van de baan.
- De kogel is een kleine knikker (± 1,2 cm). Hij **doorboort** blokken in plaats van ze weg te duwen:
  - Per stukje hout dat hij doorboort, verliest hij snelheid. Een blok in de lengte doorboren is
    dus veel moeilijker dan door de dunne kant. Dikke muren beschermen je leider beter.
  - Gaat hij erdoor, dan breekt het blok. Is hij te traag, dan blijft hij in het blok steken.
- **Geen puinhoop:** aan het einde van elke beurt verdwijnen blokken die omgevallen
  (meer dan ±20° gekanteld) of naar beneden gevallen zijn. Zo raakt de leider nooit bedolven.
  De instellingen `PIERCE_COST`, `DEBRIS_ANGLE` en `DEBRIS_DROP` staan bovenaan `js/game.js`.
- Het spel stopt zodra de kogel een leider raakt.

## Bestanden

| Bestand | Wat doet het? |
|---|---|
| `index.html` | De drie schermen: start, fort maken, spel |
| `css/style.css` | Opmaak |
| `js/detect.js` | Foto → blokken (beeldherkenning) |
| `js/editor.js` | Fort controleren en aanpassen |
| `js/game.js` | Het katapultspel met natuurkunde |
| `js/draw.js` | Tekenen van houten blokken en Lego-leiders |
| `js/main.js` | Verbindt alles: schermen en beurten |
| `assets/voorbeeld-fort.webp` | Voorbeeldfoto |

## Grenzen en ideeën voor later

- Het spel is **2D**: blokken die achter elkaar staan, ziet de camera als één laag.
  Daarom vraagt de app één foto recht van voren.
- Een **korte video** van links naar rechts zou diepte kunnen geven (3D), maar dat is veel moeilijker.
  Dat is een mooi "volgende stap"-idee voor je spreekbeurt.
- Andere ideeën: wind, verschillende soorten projectielen, punten per omgevallen blok,
  spelen via internet op twee toestellen.
- Tips voor een goede foto: lichte muur of laken erachter, camera op hoogte van het fort,
  goed licht, geen andere houten dingen in beeld.
