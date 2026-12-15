# 16 – Gelenkgrenzen

Stand 15.12.2026. Code: `src/skeleton/gelenke.js`, Prüfung in `generatePose`, Tests `tests/gelenke.test.js`, Abnahme-Bilder `node scripts/gelenke.mjs <ordner>`.

## Was neu ist

- Jedes Beingelenk hat eine **Richtung** und einen **Umfang**. Gemessen wird wie in der Tiermedizin auf der Beugeseite: 180° = gestreckt, kleiner = gebeugt, über 180° = überstreckt.
- Beugerichtung: Schulter nach hinten, Ellbogen nach vorn, Handwurzel nach hinten, Hüfte nach vorn, Knie nach hinten, Sprunggelenk nach vorn. Ein Knie, das nach vorn knickt, zählt als überstreckt.
- `pruefeGelenke(joints)` listet Gelenke außerhalb der Grenzen. Jede Pose aus `generatePose` und `pose()` trägt die Liste als `gelenke`.
- `generatePose(spec, anteil, { gelenkgrenzen: true })` hält die Gelenke an der Grenze an. Die Pfote erreicht ein unmögliches Ziel dann nicht. Ohne die Option bleiben Posen unverändert.

## Grenzen

| Gelenk | Beugung bis | Streckung bis | Stand im Rig |
|---|---|---|---|
| Schulter | 55° | 165° | 110° |
| Ellbogen | 38° | 168° | 142° |
| Handwurzel | 32° | 200° | 192° |
| Hüfte (Beckenachse–Oberschenkel) | 50° | 165° | 96° |
| Knie | 42° | 165° | 132° |
| Sprunggelenk | 39° | 168° | 144° |

Quellen: Goniometrie Französische Bulldogge (Formenton 2019, PMC6923198), Zwergdackel (Thomovsky 2016, PMC4925976), Labrador (Jaegger 2002, zitierte Werte). Schulterblatt-Kippung gegen den Rumpf (`schulterblattKippung`) nur als Info, Grenzwerte geschätzt.

## Befund der heutigen Posen

| Pose | außerhalb |
|---|---|
| Sitz, Pfote geben | Knie 27° (Grenze 42°) |
| Platz | Ellbogen 26°, Hüfte 36°, Knie 35° |
| Spielverbeugung | Ellbogen 13–23° |
| Schlafen | Hüfte 194°, Sprunggelenk 185° (überstreckt) |
| Stand, Schnüffeln, Starr, Angst, Wegsehen | – |

Gangarten bleiben in den Grenzen, bewegen die Gelenke aber zu wenig: Hüfte im Schritt 88–101° (13°), in Studien etwa 45–50° (Fischer 2018). Knie 116–135° (19°), Studien 29° im Schritt und 54° im Trab (Beagle).
