# 18 – Interaktion: Ball spielen mit Lenny

Stand 16.12.2026. Seite `interaktion.html` (`src/interaktion-seite.js`), Verhalten `src/animation/verhalten.js`, Ball `src/animation/ball.js`, Tests `tests/interaktion.test.js`.

## Ziel

Patrick (16.12.2026): Bereich „Interaktion“ im Querformat. Lenny etwas kleiner auf einem Spielfeld. Ball aufheben und werfen (Touch oder Maus). Lenny läuft hinterher, muss aber erst animiert werden: Ball vor seinem Gesicht halten und wedeln. Ohne Ball läuft Lenny von selbst herum, legt sich hin, ruht, steht auf und schnuppert woanders.

## Aufbau

- **Spielfeld:** etwa 5 m breit (3000 px), feste Kamera, Seitenansicht wie die Simulation (2D, während einer Wende 3D). Kraft-Rumpf an.
- **Verhalten** (`verhalten.js`): eine Zustandsmaschine über Simulation und Wende. Sie gibt nur die Befehle, die es auch als Knöpfe gibt (Gangart, Tempo, Stehen, Sitz, Platz, Umdrehen), dazu den Kopf.
  - Allein: bummeln (Gehen 0,6–1,0 m/s zu einem Zufallsziel), danach schnuppern (2,5–5 s), liegen (anfangs Platz 6–12 s, seit 16.12. schlafen, s. u.) oder kurz stehen.
  - Ball nah am Gesicht bewegt: „neugierig“ (bleibt stehen, Rute aufmerksam). Wedeln füllt die Spiellaune (900 px Weg). Voll = „animiert“: steht auf, dreht sich zum Ball, Rute aufgeregt.
  - Wurf (nur animiert): rennt zum Ruhepunkt des Balls (Laufen 3 m/s, kürzer Trab oder Gehen), nimmt ihn auf, trabt zum Wurfpunkt zurück, legt ab, setzt sich und wartet 15 s. Danach verliert er die Lust.
  - Ball wegnehmen geht immer, auch aus dem Maul.
- **Anhalten an einem Punkt:** Bremsweg ≈ K × Tempo (gemessen, Kraft-Rumpf: Gehen 1,0–1,14 s, Trab und Laufen 0,61 s, beim Beschleunigen bis 1,07 s). Lenny gibt den Halt-Befehl mit dem größeren Wert und schleicht im langsamsten Schritt nach. Fehler am Ball im Test < 50 px (8 cm), meist < 35.
- **Umdrehen:** Wende aus `wende.js` (Halbkreis, Mitte bleibt). Liegt das Ziel näher als 650 px hinter dem Maul, geht Lenny erst ein Stück weiter, dann dreht er. Vor der Wende wird das Gehtempo auf das langsamste gesetzt, sonst beschleunigt er danach und schießt über das Ziel.
- **Kopf senken** (`kopfSenken`): Der Hals des Rigs ist zu kurz, um allein den Boden zu erreichen (Maul blieb ~15 cm darüber). Deshalb kippt der Rumpf um die Hüfte nach vorn (14°, Biegung verteilt von Hüfte bis Widerrist), die Vorderbeine beugen sich per IK mit stehenden Pfoten, dann der Hals um seine Wurzel (62°) und der Kopf ums Hinterhaupt (18°). Gelenke bleiben in ihren Grenzen (Test).
- **Ball** (`ball.js`): Schwerkraft, Abprallen (45 %), Rollreibung 2,2 m/s², Wände an den Büschen. `ruhe()` rechnet den Ruhepunkt voraus; dorthin läuft Lenny.
- Neue Simulations-Eigenschaft `sim.rute` (Rutenausdruck zur Laufzeit, Federschicht lässt die Rute überschwingen).

## Nachtrag 16.12.2026: zügiger, Energie, Spielfeld

Patrick: „Das muss ein bisschen zügiger gehen … so ein Energielevel … isometrischer … der Ball verschwindet nicht hinter Lenny“.

- **Energie-Regler** (0 träge … 1 munter, Standard 0,7, im Gerät gespeichert). `nachEnergie(e)` in `verhalten.js` setzt:
  - `sim.schwung` 0,8–1,8: Anlaufen, Anhalten und Tempowechsel so viel schneller (neu in `simulation.js`, Standard 1 = bisher).
  - `wd.drehTempo` 0,45–1,0 m/s: Gehtempo in der Wende (neu in `wende.js`, Standard = langsamster Schritt). Wende 5,3 s → 2,7 s, Gelenke in ihren Grenzen (Test).
  - Bummeln 0,6–1,3 m/s, bei Energie öfter Trab; Jagen Laufen 2,4–3,4 m/s, ab Energie 0,6 Galopp bis 6 m/s (kurz vor dem Ball Laufen); Bringen Trab 1,2–2,3 m/s.
  - Ruhezeiten ×1,4 … ×0,6, Hinlegen seltener, Wedeln für volle Spiellaune 1300 … 450 px, Aufnehmen schneller, Warten 10 … 22 s.
- Platz für die Wende hinter dem Maul wächst mit dem Wendetempo (er läuft aus der schnelleren Wende länger aus).
- **Spielfeld mehr von oben:** Tiefe mit 22° statt 8° (Spuren auf dem Bildschirm ~180 px auseinander), Horizont höher, Wiese mit Verlauf, Grasbüschel nach hinten kleiner, Büsche vom Horizont bis vorn. Die 3D-Wende wird mit denselben 22° gezeichnet. Lenny selbst bleibt die Seitenansicht (das 2D-Rig hat keine Draufsicht).
- **Ball immer vorn:** wird nach Lenny gezeichnet, sein Schatten liegt auf seiner Spur.

## Nachtrag 16.12.2026: Spur und Verdeckung

Patrick: „Lenny hebt den Ball auf, der ganz woanders liegt. Die Achse stimmt nicht“ und „der Ball liegt vor Lenny beim Halten“.

- **Spur:** Der Ball landet auf der Spur, auf der Lenny ihn erreicht. Vorher wurde das nur aus „Ball vor oder hinter ihm“ geschätzt. Drehte Lenny sich beim Wurf gerade zur Hand um, galt noch die alte Spur, und nach der Wende lag der Ball oft wieder hinter ihm (zweite Wende, falsche Spur). Jetzt entscheidet das Verhalten beim Loslassen sofort, `wende.ziel` liefert Spur und Richtung nach der laufenden Wende, und eine zweite Wende wird mitgezählt. Prüfung im Browser: 8 Würfe in beide Richtungen, Ballspur = Lennys Spur bei jedem Aufnehmen.
- **Ball im Maul:** liegt jetzt zwischen den Kiefern. Er sitzt eine halbe Ballbreite vor dem Maulpunkt und wird hinter den Kopf gezeichnet, die Schnauze deckt seine hintere Hälfte. In der 3D-Wende liegt er nur vorn, solange der Kopf zum Betrachter zeigt. Am Boden liegt er hinter Lenny, wenn er auf der hinteren Spur liegt. In der Hand ist er immer vorn.

## Nachtrag 16.12.2026: Blick, Aufnehmen im Lauf, größeres Feld

Patrick: „Der Kopf muss immer Richtung Ball zeigen … beim Laufen nimmt er den Ball auf und bleibt stehen und dreht sich um … Spielfeld größer, mit Scrollen“.

- **Ball fixieren:** In den Zuständen neugierig, bereit, jagen und warten neigt sich der Kopf zum Ball (`kopfNeigen`, Hals 60 %, Kopf 40 %, −40…45°, geglättet). Bei Ball über dem Kopf schaut er hoch, beim Rollen folgt er ihm.
- **Aufnehmen im Lauf:** Kurz vor dem Ball wechselt Galopp auf Laufen (2,6 m/s). Der Kopf senkt sich rechtzeitig (Rest < 0,5·v + 80 px), Lenny greift im Vorbeilaufen, auch einen noch rollenden Ball. Dann Zustand `abbremsen` (Status „hat den Ball!“), Anhalten, Wende, Zurückbringen. Fliegt der Ball noch, wartet er darunter.
- **Spielfeld 6000 px (~10 m)**, Bildausschnitt 3000 px. Die Kamera folgt Lenny weich; fliegt oder rollt der Ball, zeigt sie Lenny und Ball zusammen. Solange die Hand den Ball hält, steht die Kamera still.

## Nachtrag 16.12.2026: Ausruhen = schlafen

Patrick: „Ausruhen = schlafen“.

- Beim Ausruhen nimmt Lenny die Pose „Schlafen“ aus dem Generator ein (erst Platz, dann Beine ausstrecken, Kopf zwischen die Pfoten). Dazu ist `schlafen` ein neuer Befehl in `simulation.js` (`POSEN`, Übergang 3,2 s).
- Liegt er, schließen sich die Augen (Mimik „schlafen“) und er atmet tief und langsam (`atemFuer('schlafen')`). Beim Aufstehen sind die Augen schon wieder offen.
- Schlafdauer 15–28 s (mal Energie-Faktor). Wedeln weckt ihn wie bisher. Erst wenn er steht, plant er den Weg zum Ball.
- Nebenbei: Stand Lenny unter einem noch fliegenden Ball, blieb er stehen und schlich danach in kleinen Schritten heran. Jetzt wird er langsamer (Gehen) und nimmt den Ball im Vorbeigehen; ist er doch zu kurz gestoppt, geht er weiter und greift im Gehen.
- Test „munter holt schneller“ startet beide Hunde jetzt gleich (vorher nach 20 s Bummeln an verschiedenen Orten, evtl. schlafend).

## Nachtrag 16.12.2026: Schlafen entspannt, Kopf auf der Pfote

Patrick: „Schlafen heißt entspannen … auch die Rute muss locker auf dem Boden liegen … Und da gibt es noch eine Schlafposition, mit dem Kopf auf den Vorderpfoten“.

- Generator-Pose „Schlafen“: Die Rute fällt vom Ansatz ab und liegt flach am Boden (`rute: [-10, -5, 5, 20, 30, 20]`). In der Seitenansicht liegt sie über dem gestreckten Hinterbein; dafür das Feld `darstellung.ruteAmBoden` (Umriss-Test erlaubt dort Rute über Hinterbein). Ein stärkerer Knick am Ansatz lässt den Rutenumriss sich selbst schneiden.
- Neue Generator-Pose `schlafenPfote` („Schlafen, Kopf auf der Pfote“): gleicher Körper, Hals etwas höher, das Kinn liegt auf dem nahen Unterarm. In der Simulation als Befehl; beim Ausruhen wählt Lenny zufällig eine der beiden Schlafposen.
- Einrollen: Im 2D-Rig nicht darstellbar (Seitenansicht, Biegung nur nach oben/unten). Mit dem 3D-Körper biegt sich der Rücken seitlich (Versuch `seitbiegen` bis 140°), die Beine bleiben aber gestreckt; für echtes Einrollen braucht es eine eigene 3D-Pose (auf der Seite, Beine angezogen, Nase an der Rute).

## Nachtrag 16.12.2026: Eingerollt (3D)

Patrick wählte „Ja, als 3D-Pose bauen“.

- Preset `eingerollt` (nur Simulation, `nur3d`: nicht im Generator, nicht im Website-Export): 2D-Grundlage Platz mit Kopf und Rute tief, dazu `dreh3d` = Seitbiegung 170°, Kopf 150° zur Hüfte, Rute 120° zur Nase (`pose3d`).
- Auf der Seite: Liegt Lenny in `eingerollt`, wird er als 3D-Körper gezeichnet (Überblendung in 0,6 s), die Biegung wächst in 2,5 s; beim Aufstehen rollt er sich in 0,8 s auf. Er rollt sich zum Betrachter hin ein, damit Kopf und Ring sichtbar sind. Augen zu und Atmen wie beim Schlafen.
- Beim Ausruhen wählt Lenny zufällig eine von drei Schlafposen.
- Grenzen: liegt auf dem Bauch, nicht auf der Seite. Die Vorderbeine bleiben wie im Platz (unter den Körper gefaltete Vorderbeine verletzten Gelenkgrenzen und Boden im Übergang).

## Nachtrag 16.12.2026: Antritt in der Wende

Patrick: „dass er beim Drehen schon beschleunigt. Also damit Lenny schon fast läuft, wenn er den Ball jagt“.

- `wende.umdrehen({ schnell: true })` bzw. `wende.beeilen()` für eine schon laufende Wende: Das Gehtempo wächst im Halbkreis vom Wendetempo bis zum schnellsten Schritt, ab 55 % des Bogens trabt er (2,4 m/s, `ANTRITT`) und verlässt die Wende im Trab statt im Stand. Danach übernimmt der Jagdgang (Laufen/Galopp).
- Nur beim Jagen und nur, wenn der Ball weit genug liegt (`antrittWeg` 500 px + Platz der Wende). Bei einem nahen Ball käme er zu schnell aus der Wende und müsste wieder umdrehen.
- Aus dem Antritt heraus hält er nicht erst an, wenn noch ≥ 350 px (`durchMin`) bis zum Ball sind: er senkt den Kopf und nimmt den Ball im Vorbeilaufen.
- Tests: Wende mit Antritt hält die Gelenkgrenzen und endet im Trab über 1,4 m/s; Würfe hinter Lenny (3 Stärken) werden geholt.

## Grenzen

- Nur zwei Spuren (Seitenansicht). Der Ball liegt auf der Spur, auf der Lenny ihn erreicht.
- Eine Wende dauert je nach Energie 2,7 bis 5 s.
- Zweiter Hund: noch nicht umgesetzt.
- Beim Aufnehmen gleitet der Ball das letzte Stück (bis ~8 cm) ins Maul.
- `?debug` an der URL legt `window.ia` für Aufnahmen und Prüfungen an.
