# 18 – Interaktion: Ball spielen mit Lenny

Stand 16.12.2026. Seite `interaktion.html` (`src/interaktion-seite.js`), Verhalten `src/animation/verhalten.js`, Ball `src/animation/ball.js`, Tests `tests/interaktion.test.js`.

## Ziel

Patrick (16.12.2026): Bereich „Interaktion“ im Querformat. Lenny etwas kleiner auf einem Spielfeld. Ball aufheben und werfen (Touch oder Maus). Lenny läuft hinterher, muss aber erst animiert werden: Ball vor seinem Gesicht halten und wedeln. Ohne Ball läuft Lenny von selbst herum, legt sich hin, ruht, steht auf und schnuppert woanders.

## Aufbau

- **Spielfeld:** etwa 5 m breit (3000 px), feste Kamera, Seitenansicht wie die Simulation (2D, während einer Wende 3D). Kraft-Rumpf an.
- **Verhalten** (`verhalten.js`): eine Zustandsmaschine über Simulation und Wende. Sie gibt nur die Befehle, die es auch als Knöpfe gibt (Gangart, Tempo, Stehen, Sitz, Platz, Umdrehen), dazu den Kopf.
  - Allein: bummeln (Gehen 0,6–1,0 m/s zu einem Zufallsziel), danach schnuppern (2,5–5 s), liegen (Platz 6–12 s) oder kurz stehen.
  - Ball nah am Gesicht bewegt: „neugierig“ (bleibt stehen, Rute aufmerksam). Wedeln füllt die Spiellaune (900 px Weg). Voll = „animiert“: steht auf, dreht sich zum Ball, Rute aufgeregt.
  - Wurf (nur animiert): rennt zum Ruhepunkt des Balls (Laufen 3 m/s, kürzer Trab oder Gehen), nimmt ihn auf, trabt zum Wurfpunkt zurück, legt ab, setzt sich und wartet 15 s. Danach verliert er die Lust.
  - Ball wegnehmen geht immer, auch aus dem Maul.
- **Anhalten an einem Punkt:** Bremsweg ≈ K × Tempo (gemessen, Kraft-Rumpf: Gehen 1,0–1,14 s, Trab und Laufen 0,61 s, beim Beschleunigen bis 1,07 s). Lenny gibt den Halt-Befehl mit dem größeren Wert und schleicht im langsamsten Schritt nach. Fehler am Ball im Test < 50 px (8 cm), meist < 35.
- **Umdrehen:** Wende aus `wende.js` (Halbkreis, Mitte bleibt). Liegt das Ziel näher als 650 px hinter dem Maul, geht Lenny erst ein Stück weiter, dann dreht er. Vor der Wende wird das Gehtempo auf das langsamste gesetzt, sonst beschleunigt er danach und schießt über das Ziel.
- **Kopf senken** (`kopfSenken`): Der Hals des Rigs ist zu kurz, um allein den Boden zu erreichen (Maul blieb ~15 cm darüber). Deshalb kippt der Rumpf um die Hüfte nach vorn (14°, Biegung verteilt von Hüfte bis Widerrist), die Vorderbeine beugen sich per IK mit stehenden Pfoten, dann der Hals um seine Wurzel (62°) und der Kopf ums Hinterhaupt (18°). Gelenke bleiben in ihren Grenzen (Test).
- **Ball** (`ball.js`): Schwerkraft, Abprallen (45 %), Rollreibung 2,2 m/s², Wände an den Büschen. `ruhe()` rechnet den Ruhepunkt voraus; dorthin läuft Lenny.
- Neue Simulations-Eigenschaft `sim.rute` (Rutenausdruck zur Laufzeit, Federschicht lässt die Rute überschwingen).

## Grenzen

- Nur zwei Spuren (Seitenansicht). Der Ball liegt auf der Spur, auf der Lenny ihn erreicht.
- Eine Wende dauert etwa 5 s (Gehen im langsamsten Tempo). Ein Apportier-Durchgang mit zwei Wenden dauert 10–15 s.
- Beim Aufnehmen gleitet der Ball das letzte Stück (bis ~8 cm) ins Maul.
- `?debug` an der URL legt `window.ia` für Aufnahmen und Prüfungen an.
