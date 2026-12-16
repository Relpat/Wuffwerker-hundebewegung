# 17 – Simulation: Bewegungen verbinden (S1–S2)

Stand 15.12.2026. Code: `src/animation/simulation.js`, Seite `simulation.html` (`src/simulation-seite.js`), Tests `tests/simulation.test.js`.

## Ziel

Patrick (15.12.2026): ein Reiter „Simulation“. Ein Klick auf einen Knopf führt die laufende Bewegung flüssig in die neue über, z. B. Trab → Gehen → Stehen. Später auch in Sitz, Platz und Pfote geben.

## Was neu ist

- **Welt statt Laufband.** Die Gangarten in `gaits.js` laufen auf der Stelle. Die Simulation bewegt den Hund durch eine Welt. Eine Pfote am Boden bleibt in der Welt stehen, bis sie angehoben wird (Regel „Pfoten kleben“).
- **Schwung in Weltkoordinaten.** Ein Schritt beginnt, wo die Pfote abgehoben hat, und endet um die halbe Schrittlänge vor der Standmitte, dort, wo der Körper bei der Landung sein wird. Bei gleichem Tempo ist das genau die Bahn von `pawPath`.
- **Gangwechsel.** Alle Werte einer Gangart (Takt, Stützanteil, Hub, Phasenversatz, Standmitte, Rumpf, Kopf, Rute) werden über etwa 1,5 Schrittzyklen gemischt. Jedes Bein hat eine eigene Uhr. Sie wird nur in der Schwungphase um höchstens 40 % schneller oder langsamer, bis die Beinfolge der neuen Gangart stimmt. Ein Bein springt nie in seinem Zyklus.
- **Anhalten.** Das Tempo fällt in 1,6 s auf null. Schrittlänge = Tempo × Takt, also werden die Schritte von selbst kürzer. Steht eine Pfote danach mehr als 8 px (1,3 cm) neben ihrem Standplatz, setzt Lenny sie mit einem kleinen, geraden Schritt nach.
- **Anlaufen.** Aus dem Stand verlassen die Beine den Boden nacheinander in der Reihenfolge der Gangart, das Tempo steigt in 1 s.
- **Kurze Schritte heben weniger.** Hub und Handwurzel-Beugung wachsen mit der Schrittlänge (mindestens 40 %).

## Prüfungen (`tests/simulation.test.js`)

- Eine stehende Pfote bewegt sich in der Welt nicht.
- Eine schwingende Pfote bewegt sich nur nach vorn (außer beim Nachsetzen).
- IK-Fehler < 4 px, alle Gelenke in ihren Grenzen, nichts unter dem Boden.
- Kein Gelenk springt mehr als 25 px zwischen zwei Bildern (60 Bilder/s), auch beim Wechsel.
- Aus jeder Gangart: nach 5 s steht Lenny, alle Pfoten auf ihrem Platz, 1 bis 5 immer kürzere Schritte je Bein.

## Grenzen

- Nur Gangarten und Stehen. Sitz, Platz und Pfote aus der Bewegung kommen in Stufe S3.
- Das Tempo der Gangarten ist das der Studie (Gehen 31 cm/s, Trab 69 cm/s). Echte Hunde gehen schneller; das ist noch nicht kalibriert.
- Galopp: siehe Abschnitt „Galopp mit Flugphasen“.

## Nachträge 15.12.2026

- Kopf: Bei Trab, Laufen und Passgang schaut Lenny nach vorn (Seitenprofil, `lennyKopf({ blick: 1 })`), bei Stehen und Gehen zum Leser. Die Drehung folgt der Gangmischung.
- Passgang leicht versetzt: das Hinterbein setzt 5 % des Zyklus vor dem Vorderbein derselben Seite auf (`PASS_VERSATZ`, nur in der Simulation; `gaits.js` behält v7.5.1).
- Anlaufen in der Phasenfolge der Gangart, kein Flug beim Start in den Passgang.
- Angehobene Pfoten haben eine runde Sohle (`fell.js`).

## S3: Sitz, Platz, Pfote (15.12.2026)

- Knöpfe Sitz, Platz, Pfote. Aus einer Gangart bremst Lenny erst ab. Dabei senkt sich die Hüfte schon um 9 px (`VORSITZ`). Der Übergang Stand → Pose startet an der Stelle, an der die Pose die Hüfte genauso tief hat (`startUhr`), also ohne Sprung.
- Stand ↔ Pose: die Presets (`pose(name, ablauf(t))`, rückwärts `zurueck(t)`), mit allen Regeln dort (Platz hinten zuerst, Pfote erst Sitz).
- Pose ↔ Pose direkt (`src/animation/posenfolge.js`, `verbinde`): Sitz → Platz: das Hinterteil bleibt, die Vorderpfoten laufen nacheinander vor, die Brust geht danach runter. Sitz → Pfote: nur die nahe Vorderpfote hebt sich. Platz ↔ Pfote geht über Sitz.
- Knochen werden Winkel für Winkel gemischt (keine Längenänderung), klebende Pfoten per IK auf ihrem Platz, Gelenke an ihren Grenzen gehalten.
- Pose → Gangart ohne Zwischenstand: der Gang übernimmt, sobald beim Aufstehen alle vier Pfoten auf ihrem Platz stehen (`aufsprung`, ±2 px), nicht erst am Ende. Der Rest des Aufrichtens läuft mit derselben Geschwindigkeit weiter und klingt aus (Hermite, `aufstehRest`). Der Körper behält sein Vorwärtstempo (Gang startet mit passendem Anteil). Was sonst noch abweicht (Neigung, Beinwinkel), blendet in 0,25 s aus (`KORR_ZEIT`). Kopf, Hals und Rute blenden aus der weiterlaufenden Rückwärts-Pose über (`mischeZweige`).
  Vorher stand Lenny nach dem Aufrichten 0,25–0,4 s still, weil die Pose fertig war, bevor der Gang begann (Patrick: „immer noch ein Haken“). Test: ab der ersten Bewegung kein Bild ohne Bewegung, kein Ruck über 5 px/Bild.
- Aufstehen aus dem Sitz in eine Gangart (`AUFBRUCH`, Patrick 15.12.2026: „Hinterbeine kleben fest … Vorderpfoten gehen los … Schub“): die Hinterpfoten bleiben stehen, der Körper wird über sie nach vorn geschoben, die Vorderpfoten machen nacheinander den ersten Schritt (`verbinde` mit `kleben` und `anlauf`: Rumpf kommt mit Tempo an). Platz nutzt noch das Preset rückwärts (die liegenden Unterarme passen nicht zur IK, die Pfote hob ab).
- Aus Sitz oder Platz ins Laufen ist ein Absprung (`ABSPRUNG`, `SPRUNG_WEG`, Patrick 15.12.2026: „hinten abgestoßen, die Vorderpfoten strecken sich, wie ein Sprung nach vorne, dann fängt das Laufen an“): die Hinterpfoten bleiben stehen, die Hinterbeine drücken durch, der Rumpf steigt im Bogen (`bogen` 28 px, sonst schließt das Knie unter seine Grenze) und wird lang, die Vorderbeine strecken sich vom Boden nach vorn. Bei 96 % übernimmt der Lauf: Vorderpfoten sind im Schwung und landen vorn, Hinterpfoten rollen ab und folgen.
- Körperwelle (`KOERPER_WELLE`, Patrick 15.12.2026: „nicht steif wie eine Puppe“): beim Aufstehen und Absprung bekommen Lende, Becken, Rücken, Hals, Kopf und Rute je eine eigene Zusatzdrehung in eigenem Zeitfenster (Rücken rundet sich beim Sammeln, streckt sich im Schub, Hals taucht ein, Rute schwingt nach). Aus dem Platz lösen sich die Vorderbeine sofort vom Boden und greifen weiter nach vorn (eigene Uhr je Bein).
- Federschicht (`src/animation/federn.js`, Patrick 15.12.2026: Rute, Hals, Kopf): jeder Punkt von Rute und Hals ist eine kleine Masse in der Welt, mit gedämpfter Feder an die Stelle gezogen, an die die Bewegung ihn setzt. Dämpfung gegen das Eigentempo des Ziels: gleichmäßige Bewegung = keine Verzögerung, nur Tempowechsel lassen nachschwingen. Knochenlängen bleiben, Abweichung je Knochen begrenzt (Rute 35°, Hals 14°). Der Kopf folgt dem letzten Halsknochen. Ohren: ein Winkel aus der Beschleunigung des Kopfes (`ohrSchwung` in lennyKopf, ±22°). Beine und Wirbelsäule federn nicht (Pfoten kleben, Muskeln halten). `simulation({ federn: false })` = ohne.
- Übergänge ohne Ruck (Patrick 15.12.2026: „jede Bewegung muss von irgendwo aus starten“): `src/animation/glaetten.js` beobachtet Rumpf, Hals, Kopf und Rute in der Welt. Beschleunigt ein Gelenk stärker als ein Muskel kann (`RUCK_MAX` 30 000 px/s²), läuft die Darstellung mit Lage UND Tempo weiter und holt die Bewegung über eine Hermite-Kurve ein (Dauer aus der Lücke bei 12 000 px/s²). Beine hängen am Becken bzw. Schulterblatt, stehende Pfoten bleiben. Beim Übergang Pose → Gang trägt auch die Korrektur der Gelenke (`korr`) das Tempo der Pose weiter; die Vorderpfoten starten ihren Schwung aus dem Absprung mit ihrem Tempo (Hermite in der Schwungbahn). Test: alle 56 Befehlswechsel, Rumpf/Hals/Kopf/Rute < 8 px/Bild². Beine: ein Vorderbein im Schwung streckt die Handwurzel, wenn das Ziel weit weg ist, und kein Schwungziel liegt jenseits der Reichweite (`REICHWEITE` 292/247 px; vorher sprang die Handwurzel bei Lauf → Gehen um 20 px). Nach dem Absprung heben die Hinterpfoten ohne Abrollen ab. Offen: Abheben der Hinterpfoten nach dem Absprung (≈ 16 px/Bild², gleichmäßiger Lauf ≈ 7), Trab → Gehen und Pfote → Stehen Sprunggelenk (≈ 11).
- Kamera folgt dem Widerrist in der Welt; der Rahmen einer Pose darf springen, das Bild nicht.

Grenzen: die Rutenspitze liegt im Preset Platz unter der Bodenlinie, und eine Hinterpfote rutscht beim Platz aus dem Stand bis 7 px (beides vorher schon im Preset). Schlafen, Spielverbeugung usw. sind noch nicht als Knöpfe da.

## Haut ohne Gummi (15.12.2026)

Patrick: „die Haut zieht sich … nach innen oder außen … wie Gummi“.

- Ursache: Haut-Korrekturen (Falten von Sitz/Platz, `correctives`) endeten bei einer Übergabe (Pose → Gang, Ende einer Überblendung) in einem Bild. Die Haut sprang bis 57 px/Bild² (Oberarm vorn, Ellbogen, Flanke).
- `hautGlaetter` (glaetten.js): Springt ein Korrekturgewicht um mehr als `HAUT_SPRUNG` (0,08), blenden die zuletzt gezeigten Korrekturen über `HAUT_ZEIT` (0,25 s) in die neuen über. Feste Punkte wandern mit dem nächsten Gelenk.
- In `verbinde` folgen feste Korrekturpunkte dem nächsten Gelenk (sonst zieht der Sprung die Haut zum alten Ort zurück).
- Körperwelle schwächer, Knochenlängen bleiben beim Glätten (`knochenTreu`).
- Test: alle 56 Befehlswechsel, Rumpf-Haut < 12 px/Bild² (vorher 57, jetzt 9,6).
- Geprüft und verworfen: Dual-Quaternion-Skinning (kein sichtbarer Unterschied), Form-Erhalt über Nachbarpunkte (Beine lösten sich von den Knochen).

## Ferne Hinterbeine (15.12.2026)

Patrick: „mit den Beinen auf der hinteren Seite nicht in Ordnung“ (Lennys linke Seite).

- Ursache: Die fernen Beine waren einfache Röhren um die Knochen. Bei gebeugtem Knie überschnitt sich der Umriss, im Schwung endete die Pfote als Haken, ein Oberschenkel fehlte.
- Neu (`far-limbs.js`, `gehaeutet`): Beide fernen Beine nutzen die Haut der nahen Beine. Der Körperumriss wird mit den fernen Gelenken gehäutet und der Bein-Teil ausgeschnitten. Die Breite ist gleich wie beim nahen Bein.
- Fell: eigene Locken-Verteilung `haut-hind`/`haut-front` (lenny.js). Die erste Fassung nutzte die Verteilung der alten Röhren, daher die dicken Beulen.
- Gilt in der ganzen Simulation (auch Sitz, Platz, Pfote), damit beim Wechsel nichts umspringt.
- Vorerst nur in der Simulation. Die Standbilder der Website behalten die alten fernen Beine, bis Patrick die neuen abgenommen hat.

## Pfoten statt Hufe (15.12.2026)

Patrick: „sieht aus, als ob Lenny Hufen hätte … der Boden so steif“.

- Der Schatten an der Kontur ließ unter jeder Pfote ein 8 px dunkles Band stehen. Das sah aus wie das Horn eines Hufs. An den Pfoten bleibt jetzt nur ein Viertel der Verschiebung (`PFOTE_LICHT`).
- Zehen: Die Fingerknöchel wölben sich höher (contour.js). Kleine Locken über den Zehen (`ZEHEN_Y`) lesen sich als Zehen.
- Sohle: Sie ist eine Kurve statt einer Linie. Das Fell folgt ihr mit 4 Punkten, Zehenspitze und Ballen sind runder.
- Gilt auch für die Standbilder im Generator. Auf der Website erscheint es erst nach dem nächsten Export.

## Tempo-Regler

- Maßstab: 278 px = 45 cm Widerrist, also `PX_PRO_M = 278 / .45`.
- Je Gangart gilt `TEMPO[gang] = {min, max, voll, schwung, boden}`.
  - `min` = Tempo aus der Gangtabelle. Alle Übergänge sind darauf abgestimmt, deshalb ist es auch der Standard.
  - `max` = Grenze des Rigs. Bis dahin bleiben Pfoten und Zehen über dem Boden, und die Beine erreichen ihr Ziel.
  - Mit dem Tempo wachsen Schrittlänge (`schwung`) und Flugzeit (sinkender Bodenanteil `boden`) bis `voll`.
- Grenzen des Rigs: Gehen 0,3–1,3 m/s, Trab 0,7–2,4, Laufen 0,8–3,4, Passgang 0,5–2,0.
- Echte Hunde dieser Größe (Froude-Abschätzung, Beinlänge 0,45 m): Gehen bis etwa 1,4 m/s, Trab bis 3,5, Galopp bis etwa 8 m/s. Schneller als 3,4 m/s übernimmt der Galopp (siehe unten).
- Das Tempo folgt dem Regler mit höchstens `TEMPO_BESCHL` = 2,5 m/s² (kein Sprung).
- „Gangart automatisch“ (`sim.fahrt(mps)`) wählt die Gangart mit Hysterese: hoch bei Gehen 1,3 / Trab 2,4, runter 0,15 bzw. 0,2 m/s darunter, unter 0,25 m/s stehen.
- `zehenUeberBoden` dreht eine Zehe, die unter den Boden geriete, um den Ballen nach oben.

## Allee im Hintergrund

- Patrick: Ohne Hintergrund fehlt jeder Bezug, wie schnell Lenny läuft.
- Bäume stehen alle 1,2 m in der Welt (`ALLEE_M`). Sie stehen weiter hinten und ziehen deshalb mit 55 % von Lennys Tempo vorbei (`TIEFE`, Parallaxe).
- Form bewusst einfach: Stamm plus Kreise als Krone, leicht ungleich je Baum (fester Zufall nach Baumnummer).

## Galopp mit Flugphasen (15.12.2026)

Patrick: „das mit dem Galopp machen wir dann auch und den Flugphasen“. Code: `src/animation/galopp.js`, eingebunden in `simulation.js`.

- **Fußfolge:** Rotationsgalopp wie bei Hunden im schnellen Galopp (Hildebrand 1977; Walter & Carrier 2007): hinten links → hinten rechts → vorn rechts → vorn links. Nahe Beine = Lennys rechte.
- **Zwei Flugphasen je Sprung:** gestreckt (nach dem Abstoß hinten) und gesammelt (nach dem Abstoß vorn, Hinterbeine schwingen unter den Bauch). Anteil aller vier Pfoten in der Luft: etwa 28 % bei 3 m/s, 35 % bei 5,5 m/s, 47 % bei 8 m/s.
- **Höhe ist Physik:** Vorder- und Hinterteil sind je eine Masse, getragen von ihrem Beinpaar (dynamischer Index ≈ 1, Bertram & Gutmann 2009). Jede stehende Pfote drückt als Halbsinus, die Pfoten eines Endes tragen über den Sprung genau sein Gewicht. In der Luft fällt der Körper mit g (Test: Mittel von Hüfte und Schulter fällt mit g ± 15 %). Die Neigung des reinen Zwei-Massen-Modells (±12°) ist auf die Hälfte gedämpft (`NICKEN`, Schätzung). Im Galopp läuft der Rumpf bis 16 px tiefer als im Stand (`SENKUNG`).
- **Jedes Ende folgt seinen Beinen:** Die Höhe wird aus den Uhren der eigenen Beine gelesen (`beinPhase`), nicht aus einer gemeinsamen Phase. Beim Übergang finden die Beine ihre Reihenfolge erst nach und nach; sonst sprang der Rumpf um 50 px.
- **Rücken:** Lende, Brustwirbel und Becken runden sich am stärksten kurz vor dem Landen der Hinterpfoten und strecken sich beim Landen der Vorderpfoten (±9°/4°/4° bei 8 m/s, 60 % bei 3 m/s).
- **Schwung:** Die Pfote wird nach vorn „gepeitscht“ (`peitsche`): Weltgeschwindigkeit 0 beim Abheben und Aufsetzen, dazwischen gleichmäßig. Mit der weichen S-Kurve der anderen Gangarten blieb die Pfote weit hinter dem Körper zurück (außer Reichweite). Pfoten werden sofort hoch gerissen (`GALOPP_FRUEH`), Hub 55 px.
- **Tempo:** 3,0 bis 8,0 m/s. Bodenanteil sinkt von 0,23 auf 0,12, Pfotenweg unter dem Körper 185 → 200 px (Reichweite der Beine laut `limbs.js reach`: etwa ±95 px um Schulterblatt bzw. Hüfte). Bei 8 m/s: 2,7 m je Sprung, knapp 3 Sprünge je Sekunde. Echte Hunde setzen über die Wirbelsäule weiter um; deshalb ist die Bodenzeit kürzer als echt (0,04 s statt etwa 0,08 s).
- **Übergänge:** In den Galopp und heraus geht es über „Laufen“ (kein Galoppsprung aus dem Gehen). Aus mehr als 3,4 m/s bremst Lenny erst im Galopp mit 5 m/s² (`BREMS_BESCHL`), dann wechselt er. Anhalten aus dem Galopp läuft über Laufen. Aus Sitz/Platz in den Galopp: Absprung ins Laufen, dann Galopp. Der neue Gang startet beim Tempo, das Lenny gerade hat.
- **Automatisch:** Gehen bis 1,3 · Trab bis 2,4 · Laufen bis 3,4 · dann Galopp bis 8 m/s; zurück in Laufen unter 3,2 m/s.
- **Rute:** im Galopp gehalten (`alert`) statt wedelnd; das Wedeln ließ die Rute ruckeln.
- **Boden:** Die Bodenstriche liegen unregelmäßig; bei etwa 80 px je Bild wirkten gleichmäßige Striche wie stehend (Stroboskop).
- Nur in der Simulation. Die Bewegungsstudie (`gaits.js`) läuft auf der Stelle und kann keinen Flug zeigen.

Prüfungen (`tests/simulation.test.js`): Flug ab 3 m/s und zwei Flüge je Sprung ab 5 m/s; Fußfolge; Pfoten kleben, IK-Fehler < 1 px, Gelenke in Grenzen, nichts unter dem Boden bei 3, 5,5 und 8 m/s; Fall mit g; Rücken rund/gestreckt; Laufen → Galopp → Laufen → Stehen ohne Ruck. Bei allen Befehlswechseln mit Galopp gilt: der Wechsel ruckt nicht stärker als der Galopp selbst (× 1,1), IK-Fehler < 4 px. Diese Wechsel rechnet der Test wie die Seite in Schritten von 1/120 s.

Offen / Befund nebenbei: In 1/120-s-Schritten (wie auf der Seite) erreichen zwei ältere Wechsel die Testgrenzen nicht ganz: Sitz → Laufen (fernes Knie 25,8 px/Bild², Grenze 18; IK 6,5 px bei 1/60 s) und Gehen → Sitz (Haut 13,3, Grenze 12). Gleich auf main, nicht vom Galopp.

## Kraft-Rumpf (Hybrid, Stufe K1, 15.12.2026)

Patrick: „die Beine stoßen sich ab und dadurch ergeben sich alle anderen Bewegungen am Körper, inklusive Geschwindigkeit“. Gewählt: Kraft-Rumpf (Hybrid). Code: `src/animation/kraftrumpf.js`, eingebunden in `simulation.js` über `simulation({ antrieb: 'kraft' })`. Auf der Seite Standard (Schalter „Kraft-Rumpf“); `simulation()` ohne Angabe bleibt vorerst `'kinematisch'`, bis Laufen und Galopp abgestimmt sind.

- **Was den Rumpf bewegt:** nur die Schwerkraft und die Kräfte der Pfoten am Boden. Kein Wert setzt Lage oder Tempo direkt. In der Luft fällt der Rumpf mit g.
- **Rumpf:** zwei Massen über Vorder- und Hinterbeinen (60 : 40, Lee et al. 1999), gemeinsames x, verbunden durch den Rücken als Feder (`RUECKEN_FEDER`). Nicken = Höhenunterschied der Enden.
- **Abstoß je Bein:** Gehen, Stehen: das Gewicht eines Endes verteilt sich auf seine stehenden Pfoten; der Reflex hält das Schulterblatt bzw. die Hüfte auf der Höhe einer geraden Stütze über der Pfote (der Körper schwingt über das Bein, am höchsten bei senkrechtem Bein). Laufgänge (`flug`, ab Bodenanteil < 0,55): die stehenden Pfoten geben zusammen den Stoß, der den Körper durch die kommende Flugphase trägt (Raiberts Sprungschub, Zeiten aus den Bein-Uhren). Die Kraft zeigt dabei auf den Schwerpunkt (Walter & Carrier 2007): hinten schiebt, vorn bremst.
- **Tempo:** Muskeln schieben oder bremsen waagrecht, begrenzt durch Reibung (μ 0,9), nach Tempo-Fehler plus aufsummiertem Fehler. Die Pfoten setzt Lenny dorthin, wo der Körper bei der Landung wirklich ist, plus Raibert-Anteil (`RAIBERT` 0,06 s je m/s Fehler).
- **Pfoten kleben** wie bisher; Bein-Uhren, Schwungbahnen, Posen und Übergänge bleiben aus der kinematischen Simulation.
- **Kräfte zeigen:** Pfeile an den Pfoten, Körpergewicht = 130 px.
- **Anschläge:** Höhe je Ende höchstens ±45 px (`GRENZE`); die Tests prüfen, dass sie nicht erreicht werden.

Abgestimmt (Tests `tests/kraftrumpf.test.js`): Stehen in Ruhe; Gehen 0,31 und 1,3 m/s, Trab 0,69 und 2,4, Passgang 0,49 und 2,0: Tempo ±4 %, Rumpf −4 … +12 px, Nicken < 3°, IK < 1,5 px, Gelenke in Grenzen, nichts unter dem Boden, Pfoten kleben; Tempo springt nie (< 6 m/s²); Anhalten, Sitz, Aufstehen in Trab; kein Ruck über Gänge und Posen (< 8 px/Bild², wie kinematisch).

### K2: Laufen und Galopp (15.12.2026)

- **Laufen ab 2 m/s** (`KRAFT_MIN`): Laut Gangtabelle bleibt bei 0,8 m/s jedes Körperende 0,5 s in der Luft, ein Fall um 40 px. Darunter trabt Lenny.
- **Sprungschub:** Die stehenden Pfoten geben zusammen den Stoß, der den Körper durch die nächste Flugphase trägt und wieder auf seiner Höhe landet. Die Zeiten (Rest der Bodenzeit, Flugzeit bis zur nächsten Landung) kommen aus den Bein-Uhren.
- **Kraft hebt den ganzen Rumpf** (`MITTE` 0,8): Hunde richten die Bodenkraft im Galopp ungefähr auf den Schwerpunkt (Walter & Carrier 2007). Ein Stoß hebt beide Enden nach ihrer Masse, nur 20 % bleiben beim eigenen Ende (der Rumpf schaukelt leicht). Ein starrer Rumpf nickte vorher ±17° und schlug an.
- **Waagrecht** wirkt die Kraft entlang des Beins. Zielte sie auf den Schwerpunkt, lief der Galopp 12 % zu schnell (die Hinterpfoten weit hinten schieben zu stark).
- **Neuer Gang startet beim echten Tempo:** Jeder Wechsel (und das Auslaufen beim Anhalten) beginnt beim Tempo, das der Körper hat. Aus dem Laufen läuft Lenny im Trab aus, das Gehen ist zu langsam. Vorher fiel der Plan schneller ab, als die Beine bremsen konnten, und alle Beine standen außer Reichweite.
- **Bein hebt vor dem Überstrecken ab:** Ein stehendes Bein, das gleich weiter als seine Reichweite gestreckt wäre (`LOS_RAND` 5 px, mit dem Weg während des Abrollens), beginnt sofort abzurollen; seine Uhr holt auf.
- **Ruhe:** Steht Lenny auf vier Pfoten und ist fast still, halten Haftreibung und Gelenke den Rumpf fest (kein endloses Kriechen).
- **Tempo-Regler** summiert den Fehler nur bei gleichbleibendem Wunschtempo (beim Bremsen lief er sonst auf, Lenny lief nach dem Anhalten rückwärts).
- **Galopp tiefer** (`KRAFT_SENKUNG` 1,8 × `SENKUNG`), sonst erreichen die Beine ihre Abdrücke nicht.
- Gehen: der Rumpf folgt nur 40 % des Bogens einer geraden Stütze (`BOGEN`); die gebeugten Gelenke nehmen den Rest auf.

Gemessen im gleichmäßigen Lauf (Kraft-Rumpf): Laufen 2 und 3,4 m/s und Galopp 3 m/s: Tempo ±5 %, IK < 4 px, Pfoten kleben, nichts unter dem Boden (Tests). Galopp 5,5 m/s: Tempo 5,35–5,64, IK bis 5 px in 1 % der Bilder; 8 m/s: IK bis 20 px in 5 % der Bilder.

### K3: Bein-Uhren folgen dem Körpertempo (15.12.2026)

Patrick wählte „K3: Beine folgen dem Körpertempo“.

- **Hauptursache Galopp über 4 m/s:** Das Landeziel jeder Pfote wurde mit der Körperlage des *vorigen* Bildes gerechnet. Der Kraft-Rumpf setzt seine Lage erst nach den Beinen. Bei 8 m/s fehlten dadurch 41 px je Bild, die Pfoten landeten zu kurz. Jetzt rechnet die Simulation vor den Beinen mit der Lage nach diesem Schritt.
- **Bein-Uhren am echten Tempo:** Periode und Bodenanteil jedes Gangs kommen aus dem Tempo, das der Körper wirklich hat (`vUhr`, geglättet über `UHR_GLAETTUNG` 0,15 s, weil die Stöße das Tempo innerhalb eines Schritts schwanken lassen). Der Plan (`k`, Wunschtempo) setzt nur noch das Wunschtempo des Rumpfs.
- **Landeziel aus der Körpervorhersage:** Die Vorschau rechnet, wie der Rumpf dem Plan mit seiner eigenen Trägheit folgt (`TEMPO_ZUG`), statt den Plan selbst anzunehmen. Raibert-Anteil bleibt.
- **Grenzen des Landeziels:** höchstens Reichweite − 8 px vor dem Drehpunkt (`LANDE_RAND`, beim starken Bremsen landete die Pfote sonst außer Reichweite); mindestens dort, wo die Pfote abhob (der erste Schritt aus dem Stand schwang sonst zurück). Hebt eine Pfote schon mit Tempo ab (aus dem Absprung), landet sie mindestens ein Drittel ihres Tempos × Schwungzeit weiter (die Hermite-Bahn kehrt dann nicht um). Bremst der Körper im Schwung, bleibt die Pfote stehen statt zurückzuschwingen. Nachsetzschritte nach dem Anhalten dürfen zurück.
- **Anhalten:** Steht Lenny (`halt`), tragen die Beine als Stützen ohne eigenen Hebelschub. Vorher blieb der Rumpf nach dem Laufen 3 px neben seinem Platz hängen und kam nie zur Ruhe; aus dem Galopp stand Lenny nach 5 s noch nicht.
- **Galopphöhe neu:** `KRAFT_SENKUNG` 1,4 × `SENKUNG` × (0,5 + 0,3 × Tempoanteil) statt 1,8 × (0,5 + 0,5 ×). `KRAFT_RUNDUNG` 0,7: Mit dem Kraft-Rumpf rundet sich der Rücken im Galopp nur zu 70 %; die volle Rundung brachte die Hüfte bei 8 m/s ans Ende ihres Bereichs, die abrollende Hinterpfote lag dann bis 15 px neben ihrem Abdruck.
- **Absprung aus Sitz/Platz:** Die Vorderpfoten landen schneller (`SPRUNG_SCHWUNG_KRAFT` 0,8 statt 0,6), der Rumpf startet mit der Aufwärtsgeschwindigkeit, die ihn bis zur Landung trägt (kurzer Hüpfer). Vorher fiel das vordere Ende 0,25 s ohne Stütze und schlug am Anschlag (45 px) an. Bis zum vollen Tempoanteil darf die Lauf-Uhr dabei unter `KRAFT_MIN` laufen (`ausSprung`).

Gemessen (Kraft-Rumpf, 1/120 s, je 2 s gleichmäßiger Galopp): 3, 4, 5,5, 6,5 und 8 m/s: IK-Fehler 0, jede Pfote auf ihrem Abdruck, Gelenke in Grenzen, kein Anschlag. Neue Tests in `tests/kraftrumpf.test.js` (Galopp 3–8 m/s, Anhalten aus jedem Gang, Start ohne Zurückschwingen, Absprung ohne Anschlag).

Ältere Simulationstests mit `antrieb: 'kraft'` als Standard: 8 von 29 scheitern (vorher 15 bei gleichem Stand der Tests; die Übergabe nannte 13).
- Zwei setzen das alte Verhalten voraus: Laufen ab 0,81 m/s (Kraft-Rumpf: 2 m/s) und Tempoänderung ≤ 2,5 m/s² je Bild.
- Drei feste Grenzen stammen vom langsamen Laufen (0,81 m/s): Gelenk springt < 25 bzw. 30 px je Bild, Laufen → Galopp → Laufen ruckt < 10 px/Bild². Das gleichmäßige Laufen mit 2 m/s erreicht selbst Beingelenke 19,7 px/Bild² (Grenze 18) und Haut 12,4 (Grenze 12); der Galopp mit 7 m/s selbst 10,0 (Grenze 10).
- Drei echte Restfehler, alle beim Absprung aus Sitz/Platz ins Laufen: Vorderpfote ändert ihr Tempo um 13,8 px/Bild (Grenze 3,5), Handwurzel ruckt 53,8 px/Bild², Haut-Punkt 33 bis 33,8 px/Bild². Ursache: Der Absprung übergibt bei etwa 1 m/s mit weit gestreckten Beinen an ein Laufen, das erst ab 2 m/s stimmt.

### K4: Absprung und Testgrenzen (15.12.2026)

Patrick wählte „Absprung zuerst glätten“.

- **Hinterpfoten rollten nach dem Absprung nie mehr ab:** Die Übergabe setzt sie einmal flach ab (`ohneRoll`), der Wert blieb danach für immer. Die Beine hoben im Laufen flach ab, Knie und Sprunggelenk sprangen bis 35 px/Bild². Jetzt gilt das nur für den ersten Schritt (`'sprung'`).
- **Rumpf übernimmt das Aufstehen:** Höhe und Senkrechttempo von Hüfte und Schulter gehen bei der Übergabe in den Kraft-Rumpf, statt als Versatz auszublenden.
- **Kurzer Hüpfer:** Die Vorderpfoten landen nach 25 % ihres Schwungs (`SPRUNG_SCHWUNG_KRAFT` 0,75), der Rumpf startet mit 60 % der Aufwärtsgeschwindigkeit, die ihn bis dahin tragen würde (`SPRUNG_HUB`). Im Flug rechnet das Landeziel die Schulterhöhe mit Fall nach g.
- **Bremsweg der Vorderpfote:** Eine Pfote, die mit Tempo abhebt, landet mindestens Tempo × Schwungzeit / 2 weiter (gleichmäßiges Abbremsen statt Hermite-Knick).
- **Nachsetzschritt:** Eine flach abhebende Pfote zuckte einen Frame lang mit der Handwurzel (Abroll-Beugung bei u = 0). Behoben, gilt auch kinematisch.

Testgrenzen, die vom alten Laufen (0,81 m/s) stammten, gelten jetzt relativ zum Gang selbst (× 1,1, wie beim Galopp): Gelenksprung je Bild, Ruck von Rumpf, Beinen und Haut bei jedem Befehlswechsel, Laufen → Galopp → Laufen. Tempobereich je Gang aus `sim.bereich()`. Tempoänderung im Kraft-Rumpf gemittelt über 0,3 s (die Stöße lassen das Tempo innerhalb eines Schritts schwanken).

Mit `antrieb: 'kraft'` als Standard scheitern noch 2 von 29 älteren Simulationstests:
- Absprung aus dem Sitz: Die Vorderpfote ändert ihr Tempo um 7,7 px/Bild (Grenze 3,5). Sie muss in 0,1 s etwa 40 px tief landen, sonst fehlt dem vorderen Rumpfende die Stütze. Länger (0,6 wie kinematisch) fällt der Rumpf an den Anschlag, ein stärkerer Hüpfer hebt die Schulter aus der Reichweite.
- Laufen (2 m/s) → Passgang: Die Handwurzel ruckt 29,5 px/Bild² (Grenze: Laufen selbst × 1,1 = 21,7). Die Kopplung der Bein-Uhren an den neuen Gang verkürzt den Schwung eines langen Laufschritts. Schwächere Kopplung (0,15–0,25) bricht Gehen, Trab und Galopp.

### K5: Absprung aus Kraft (15.12.2026)

Patrick wählte „Absprung aus Kraft rechnen“. Code: `src/animation/absprung.js`, `sprungSchritt` in `simulation.js`.

- **Rumpf als starrer Körper** von Hüfte bis Schulterblatt (Massen 40 : 60 wie der Kraft-Rumpf). Ihn bewegen nur die Schwerkraft und die Bodenkräfte der Pfoten. Eine Pfote drückt nur, zieht nie, höchstens `MAX_KRAFT` Körpergewichte, seitlich höchstens μ mal ihr Druck.
- **Was die Muskeln wollen:** den abgenommenen Absprung-Ablauf (ABSPRUNG-Pose und ihre Uhr), als Feder und Dämpfer zum Rumpf der Pose (`ZIEL_FEDER`, `ZIEL_DAEMPFUNG`). Verlangt die Pose mehr, als Pfoten geben können, geht der Körper seinen eigenen Weg. Die Pose liefert nur noch die Form von Rücken, Hals, Kopf, Rute und angehobenen Beinen; der Rumpf wird auf die Physik gedreht und verschoben, Beine mit Pfote am Boden per IK auf ihren Fleck.
- **Befund:** Mit den Hinterpfoten allein lässt sich der Rumpf aus dem steilen Sitz (−61°) nicht aufrichten, ohne ihn nach vorn zu werfen (bis 2,8 m/s) oder ihn zu drehen (7–11 rad/s, Nase voran). Die Vorderpfoten stützen deshalb, bis ihr Bein gestreckt ist (`VORN_RAND`). Dann übernimmt das Laufen.
- **Übergabe ans Laufen:** Der Kraft-Rumpf bekommt Lage und Tempo beider Enden. Die Bein-Uhren starten in der Reihenfolge des Laufens. Angehobene Vorderpfoten landen, wenn das vordere Ende im freien Fall wieder auf Höhe ist (`SPRUNG_LANDUNG`, Schwung mindestens `SPRUNG_SCHWUNG_MIN` 0,26 s); Pfoten am Boden bleiben im Stand, die Reichweiten-Regel hebt gestreckte Beine. Der erste Schwung der Vorderpfoten geht hoch nach vorn (`SPRUNG_HUB_VORN`, Patrick: „die Vorderpfoten strecken sich“).
- **Im Laufen:** Die Kopplung der Bein-Uhren drückt einen Schwung nicht unter `SCHWUNG_MIN` 0,18 s, das Abrollen dauert mindestens `ROLL_ZEIT` 0,05 s (nicht im Galopp), die Handwurzel beugt sich erst `BEUGE_RAND` 80 px vor der Reichweite weniger. Das behebt Laufen → Passgang (Handwurzel 29,5 → unter 21) und Pfote → Laufen (24 → 14,5).
- `GRENZE.z` 80 px (aus dem Sitz startet die Hüfte bis 64 px tiefer als im Stand).

Tests: K5 in `tests/kraftrumpf.test.js` (Pfoten drücken nur, rutschen nicht; Hinterpfoten bleiben im Absprung auf ihrem Fleck; Widerrist ruckt nicht). Der Absprung-Test prüft die gestreckten Vorderpfoten bis zur ersten Landung; die Tempoänderung der Vorderpfote gilt relativ zum Laufen selbst (× 1,1).

Mit `antrieb: 'kraft'` als Standard: 152 von 153 Tests grün. Offen: Laufen → Passgang, Sprunggelenk 21,1 px/Bild² (Grenze: Laufen selbst × 1,1 = 20,9). Kleine Änderungen an Kopplung und Abrollen verschieben den Ruck zwischen Laufen → Passgang, Laufen → Stehen und Trab → Laufen (je 21–27). Standard bleibt deshalb `'kinematisch'`; die Seite nutzt den Kraft-Rumpf.

## Umdrehen (16.12.2026)

Patrick: „läuft er nach rechts, bleibt er stehen, läuft nach links, bleibt er stehen und so weiter“. Code: `src/animation/wende.js`, Tests `tests/wende.test.js`.

- **Weg in der Bodenebene:** Die Simulation kennt nur eine Richtung (ihr `x` wächst beim Laufen). `wende.js` legt diesen Weg in die Bodenebene: X entlang des Bildes, Z vom Betrachter weg (wie im 3D-Rig). Gerade Strecken haben die Richtung 0 (nach rechts) oder π (nach links).
- **Wende:** Lenny hält an und geht dann einen Halbkreis: Der Widerrist folgt 760 px Weg (etwa 1,2 m), die Richtung dreht sich dabei weich um 180°. Hunde drehen im kleinen Bogen, nicht auf der Stelle. Gangart: Gehen mit dem Tempo der Gangtabelle; danach geht es mit der vorigen Gangart weiter.
- **3D während der Wende:** Die Seitenansicht kann keinen Hund von vorn zeigen. Während der Wende zeichnet die Seite deshalb den 3D-Körper (`layers3d`, Comic-Kopf in Größe des 2D-Kopfs, `kopfMass: 1`). Der Rücken biegt sich in die Kurve (`seitbiegen`, höchstens 45°, das Hinterteil folgt dem Weg), der Kopf schaut voraus (`kopfDrehen`), die Rute folgt der Biegung. Der 3D-Körper blendet ein, während Lenny steht (0,25 s), und aus, wenn er nach der Wende weiterläuft (0,25 s); beide Bilder liegen dann genau übereinander (geprüft).
- **Pfoten kleben:** Eine Pfote am Boden behält ihren Fleck in der Bodenebene. Was die Simulation selbst an der Pfote bewegt (Abrollen), läuft in Gehrichtung weiter. Dreht sich der Körper darüber, wird das Bein in seiner Ebene neu gelöst (`solveFrontPad`/`solveHind`, Knie und Ellbogen beugen oder strecken sich, innen kürzere, außen längere Schritte) und dann um Schulterblatt bzw. Hüfte zum Fleck geschwenkt (`pose3d` mit `ziele`). Reicht ein Bein innerhalb seiner Gelenkgrenzen nicht hin, wird die Pfote nachgezogen. Mit dem Kraft-Rumpf kommt das nicht vor; kinematisch bis 16 px je Wende (Test: höchstens 25 px mehr, als die Simulation die Pfote selbst bewegt).
- **Spuren:** Die erste Wende geht zum Betrachter hin (Lenny zeigt das Gesicht), Lenny läuft auf der vorderen Spur zurück. Die nächste Wende geht vom Betrachter weg, zurück auf die hintere Spur. Die Kamera schaut 8° von oben (`WENDE.pitch`); die vordere Spur liegt deshalb 51 px tiefer im Bild. Das Bild ist dafür 40 px höher.
- **Nach links gespiegelt:** Das 2D-Bild wird gespiegelt, nahe und ferne Beine tauschen (`seitenTausch`). Vorn sieht man dann Lennys linke Beine, wie im 3D-Bild nach der halben Drehung.
- **Knöpfe:** „Umdrehen“ (anhalten, wenden, weiter wie vorher) und „Hin und her“ (4 s laufen, anhalten, 1 s stehen, wenden, zurücklaufen …). Ein Befehl während der Wende wartet bis zu ihrem Ende.
- **Tempo:** Ein 3D-Bild kostet etwa 7 ms (Raster 4 px, Chromium), nur während der Wende.

Grenzen: Die Wende geht immer im Gehen. Rückwärtsgehen, Wenden aus dem Trab oder Galopp und Drehen auf der Stelle (über die Hinterbeine) fehlen. Der 3D-Körper sieht in der Seitenansicht fast gleich aus wie der 2D-Körper, aber nicht ganz (Schatten, Locken); beim Überblenden kann man das kurz sehen. „Moment festhalten“ hält während der Wende nur die 2D-Pose fest.
