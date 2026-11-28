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

1. **Uitsnijden.** De speler sleept een kader rond het fort. Alles daarbuiten (tafel, muur,
   laptop…) telt niet mee. Daarna wordt de foto verkleind zodat de computer snel kan rekenen.
2. **Hout aanduiden.** De speler tikt één keer op een blok. De computer meet daar de kleur in
   *HSV* (tint, verzadiging, helderheid). Zo leert hij welke kleur het hout op **deze** foto
   heeft. Licht en camera zijn immers altijd anders. Pixels die op die kleur lijken, zijn hout.
   Met de schuifregelaar "Gevoeligheid" kies je hoe streng hij is.
3. **Leider vinden.** Lego is fel gekleurd (rood, geel, blauw, groen). Het grootste felgekleurde
   stuk (liefst met een geel hoofd) is de leider. Een Lego-kleur die een groot deel van de foto
   vult, is achtergrond: een groene Lego-plaat erachter wordt dus niet als poppetje gezien.
   Vindt de computer de leider niet, dan sleept de speler er een kader rond.
4. **Ruis weghalen.** Kleine gaatjes worden opgevuld en losse puntjes weggegooid
   (*morfologische bewerkingen*). Het grootste stuk hout is het fort.
5. **IJkpunt: het Lego-poppetje.** Een poppetje is altijd ±3,9 cm hoog. We leggen een raster
   over het fort met hokjes van **0,78 cm**, de dikte van een blok. Het poppetje is dus 5 hokjes
   hoog, en zo weet de computer hoe groot één hokje op de foto is. Een Kapla-blok is precies
   **1 × 3 × 15 hokjes**. Van voren zie je een blok dus als 3×15 (staand), 1×15 (staand op de
   smalle kant), 15×3 of 15×1 (liggend), of 3×1 / 1×3 (kopse kant).
6. **Puzzelen.** Van onder naar boven legt de computer virtuele blokken op plaatsen waar hout is.
   Hij schuift het raster een fractie van een hokje heen en weer en kiest de beste pasvorm.

Met **"Toon wat de computer ziet"** zie je welke pixels als hout herkend worden.
Dat is leuk om tijdens de spreekbeurt te tonen.

De computer doet een **voorstel**; de speler kan het altijd verbeteren. Zo blijft het spel eerlijk,
ook als de foto niet perfect is.

## Het spel

- De natuurkunde (zwaartekracht, botsingen, wrijving, omvallende blokken) wordt berekend door
  de open-source bibliotheek [Matter.js](https://brm.io/matter-js/) (`lib/matter.min.js`).
- Beide forten krijgen dezelfde schaal, zodat niemand een voordeel heeft.
- Bij de start zakt elk blok recht naar beneden tot het op de grond of op een ander blok staat
  (de herkenning zet blokken soms een hokje te hoog). Daarna rekent de computer even door tot
  alles stil ligt, en pas dan begint het spel.
- Sleep de steen in de katapult naar achteren. Hoe verder, hoe harder. De witte puntjes tonen
  het begin van de baan.
- De kogel is een kleine knikker (± 1,2 cm). Hij **doorboort** blokken in plaats van ze weg te duwen.
- Elk blok heeft **levenspunten**, afhankelijk van zijn grootte: een dun plankje (1×15 hokjes) is
  zwakker dan een breed blok (3×15).
  - Is de kogel snel genoeg, dan breekt het blok en vliegt de kogel trager verder.
  - Is hij te traag, dan blijft hij steken en krijgt het blok **barsten**. Na een paar treffers
    breekt ook een sterk blok. Zo wordt geen enkel fort onkwetsbaar, en verdwijnt er ook niet
    alles in één schot.
- **Geen puinhoop:** aan het einde van elke beurt verdwijnen blokken die omgevallen
  (meer dan ±20° gekanteld) of naar beneden gevallen zijn. Zo raakt de leider nooit bedolven.
  De instellingen `POWER` (kracht van de katapult), `PIERCE_COST` (levenspunten per hokje hout),
  `DEBRIS_ANGLE` en `DEBRIS_DROP` staan bovenaan `js/game.js`.
- Het spel stopt zodra de kogel een leider raakt.

## Bestanden

| Bestand | Wat doet het? |
|---|---|
| `index.html` | De drie schermen: start, fort maken, spel |
| `css/style.css` | Opmaak |
| `js/detect.js` | Foto → blokken (beeldherkenning) |
| `js/phototool.js` | Foto uitsnijden, hout en leider aanduiden |
| `js/editor.js` | Fort controleren en aanpassen |
| `js/game.js` | Het katapultspel met natuurkunde |
| `js/draw.js` | Tekenen van houten blokken en Lego-leiders |
| `js/main.js` | Verbindt alles: schermen en beurten |
| `assets/voorbeeld-fort-groen.webp` | Voorbeeldfoto (groene achtergrond) |
| `assets/voorbeeld-fort.webp` | Eerste testfoto (moeilijke achtergrond) |

## Grenzen en ideeën voor later

- Het spel is **2D**: blokken die achter elkaar staan, ziet de camera als één laag.
  Daarom vraagt de app één foto recht van voren.
- Een **korte video** van links naar rechts zou diepte kunnen geven (3D), maar dat is veel moeilijker.
  Dat is een mooi "volgende stap"-idee voor je spreekbeurt.
- Andere ideeën: wind, verschillende soorten projectielen, punten per omgevallen blok,
  spelen via internet op twee toestellen.
- Tips voor een goede foto (staan ook in de app):
  - een effen blauw of groen laken achter én onder het fort;
  - ±1 m ver staan en inzoomen, camera op halve hoogte, recht van voren (zo weinig mogelijk perspectief);
  - geen raam of lamp achter het fort;
  - één laag dik bouwen;
  - de leider rechtop en goed zichtbaar, op dezelfde diepte als de voorkant van het fort
    (staat hij verder naar achteren, dan lijkt hij kleiner en klopt de schaal minder goed).
