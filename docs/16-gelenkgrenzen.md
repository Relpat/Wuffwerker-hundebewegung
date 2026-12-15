# 16 – Gelenkgrenzen

Stand 15.12.2026. Code: `src/skeleton/gelenke.js`, Prüfung in `generatePose`, Tests `tests/gelenke.test.js`, Abnahme-Bilder `node scripts/gelenke.mjs <ordner>`.

## Was neu ist

- Jedes Beingelenk hat eine **Richtung** und einen **Umfang**. Gemessen wird wie in der Tiermedizin auf der Beugeseite: 180° = gestreckt, kleiner = gebeugt, über 180° = überstreckt.
- Beugerichtung: Schulter nach hinten, Ellbogen nach vorn, Handwurzel nach hinten, Hüfte nach vorn, Knie nach hinten, Sprunggelenk nach vorn. Ein Knie, das nach vorn knickt, zählt als überstreckt.
- `pruefeGelenke(joints)` listet Gelenke außerhalb der Grenzen. Jede Pose aus `generatePose` und `pose()` trägt die Liste als `gelenke`.
- `generatePose` hält die Gelenke an der Grenze an (Standard). Die Pfote erreicht ein unmögliches Ziel dann nicht. `{ gelenkgrenzen: false }` schaltet das für Studien ab.
- Die Gangarten klemmen ebenfalls (`poseAt`).

## Grenzen

| Gelenk | Beugung bis | Streckung bis | Stand im Rig |
|---|---|---|---|
| Schulter | 55° | 165° | 110° |
| Ellbogen | 38° | 168° | 142° |
| Handwurzel | 32° | 200° | 192° |
| Hüfte (Beckenachse–Oberschenkel) | 50° | 180° | 96° |
| Knie | 42° | 165° | 132° |
| Sprunggelenk | 39° | 175° | 144° |

Quellen: Goniometrie Französische Bulldogge (Formenton 2019, PMC6923198), Zwergdackel (Thomovsky 2016, PMC4925976), Labrador (Jaegger 2002, zitierte Werte). Schulterblatt-Kippung gegen den Rumpf (`schulterblattKippung`) nur als Info, Grenzwerte geschätzt.

Hüfte und Sprunggelenk dürfen weiter strecken als beim Labrador (162/164°), weil das Froschliegen (Schlafen) volle Streckung braucht. Französische Bulldoggen erreichen 180/188° (Formenton 2019).

## Befund vor der Anpassung (main ad92a02)

| Pose | außerhalb |
|---|---|
| Sitz, Pfote geben | Knie 27° (Grenze 42°) |
| Platz | Ellbogen 26°, Hüfte 36°, Knie 35° |
| Spielverbeugung | Ellbogen 13–23° |
| Schlafen | Hüfte 194°, Sprunggelenk 185° (überstreckt) |
| Stand, Schnüffeln, Starr, Angst, Wegsehen | – |

Gangarten bleiben in den Grenzen, bewegen die Gelenke aber zu wenig: Hüfte im Schritt 88–101° (13°), in Studien etwa 45–50° (Fischer 2018). Knie 116–135° (19°), Studien 29° im Schritt und 54° im Trab (Beagle).

## Anpassung (15.12.2026, Patrick wählte „Alles in einem Paket“)

### Posen

| Pose | Änderung | Ergebnis |
|---|---|---|
| Sitz, Pfote geben | Hinterpfote weiter vor (`pawAhead` 70 → 105) | Knie 45°, Sprunggelenk 57° |
| Platz | Oberarm steiler (156 → 140°), Lende/Becken runder, Hinterpfoten 80 px vor der Hüfte | Ellbogen 42°, Hüfte 53°, Knie 45° |
| Spielverbeugung | Oberarm steiler (163 → 136°), Brust etwas höher | Ellbogen 40–42° |
| Schlafen | Hinterbeine weniger weit nach hinten, Becken kippt 8° | Hüfte 178°, Sprunggelenk 174° |

### Reihenfolge (Regel Patrick 15.12.2026)

Bewegungen haben eine Vorbewegung. Nie alles gleichzeitig.

- `folge` im Preset: Anteil des Übergangs, in dem hinten und vorn sich bewegen. Rückwärts läuft die Reihenfolge umgekehrt (Aufstehen: vorn zuerst).
- Platz: hinten 0–65 %, vorn 30–100 %. Der Kopf geht mit vorn.
- Pfote geben: erst Sitz (0–60 %), dann Pfote (50–100 %).
- Spielverbeugung: vorn zuerst.
- Schlafen: noch ohne Reihenfolge. Hinten zuerst würde die gestreckten Hinterbeine durch den Boden schwingen. Braucht zwei Stufen (erst Platz, dann Beine nach hinten strecken).

### Boden (Patrick 15.12.2026: „Knochen gehen durch den Boden“)

Kein Knochen darf unter den Boden. Vorher gingen die Vorderbeine bei Platz, Spielverbeugung und Schlafen im Übergang bis 11–14 cm durch den Boden (auch auf main).

- `BODEN_Y = groundY − 3` (generator.js). Liegt ein Bein mit festen Winkeln (`winkel`) tiefer, beugen sich zuerst die unteren Glieder (Handwurzel, Zehen) früher, bis das Bein über dem Boden bleibt. Die Endpose ändert sich dadurch nicht.
- Endwinkel angepasst: Platz vorn [62,140,−1,4,8], Schlafen vorn [30,50,0,0,2], hinten [150,172,167,180], Rumpf vorn −142 / hinten −165.
- Test: alle Presets in 51 Schritten, kein Gelenkpunkt unter der Bodenlinie.

### Gang

- Pfote in vier Phasen: klebt im Stand am Boden, rollt ab (Zehen zuletzt, `ROLL` 12 % des Zyklus), hängt im Schwung locker (Handwurzel faltet bis kurz vor Mitte, öffnet bis 88 %), setzt mit Bodentempo auf. Tempo ist an allen Phasengrenzen stetig.
- Vorher: Spitze 2,8 m/s und rund 55 g am Schwungbeginn. Jetzt höchstens etwa 1,1 m/s relativ zum Körper, Beschleunigung etwa 1,3 g (Schritt), 2 g (Trab), 4 g (Laufen).
- Schrittlängen größer, Standmitte hinter Hüfte und Schulterblatt. Hüfte schwingt im Schritt 39°, im Laufen 40° (Studien 43–53°). Die Vorschau „Große Schritte“ ist damit Standard, der Schalter entfällt.
- Hüfte weit gestreckt: Umriss an Oberschenkel-Rückseite und Rutenansatz bleibt gerade (wie beim Schlafen).
