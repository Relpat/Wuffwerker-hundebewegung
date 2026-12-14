# 13 – Tiefe ohne Springen (E3)

Bis E2 wurde jedes Bein und jedes Ohr an einem festen Winkel zwischen
„vor dem Körper“ und „hinter dem Körper“ umgeschaltet. Beim Drehen sprang
dadurch Farbe und Reihenfolge, und Ohren verschwanden schlagartig.

## Beine

- Jedes Bein hat einen stetigen Seitenwert `s` (`legSide`): Seite zur
  Kamera hin oder weg, dazu „hinter der Brust“ von vorn gesehen (auf
  Augenhöhe gemessen, damit der Blick von oben die Beine unter dem Körper
  nicht als „hinten“ zählt).
- Farbe: von `fellFern` zu `fell`, stufenlos über `RAMPE`. Bei `s = 0` ist
  das Bein genau körperfarben. Genau dort wechselt es von hinter den Körper
  vor den Körper, deshalb ist der Wechsel unsichtbar.
- Form: Vorn wird das Bein als weiche Vereinigung mit dem Körper gezeichnet
  (weicher Übergang an Schulter und Hüfte). Hinten allein, damit nichts über
  den Rücken ragt. Dazwischen wird stufenlos überblendet.

## Ohren

Ohren werden immer zuletzt gezeichnet. Je Rasterpunkt wird geprüft, ob eine
Körperoberfläche vor der Ohroberfläche liegt (Tiefentest mit exakter
Ellipsoid-Tiefe, Kegel angenähert). Dort ist das Ohr verdeckt. So schiebt
sich ein Ohr Stück für Stück hinter Kopf oder Hals. Die Farbe geht stufenlos
von dunkel (abgewandt) zu hell.

## Prüfungen (tests/e3-tiefe.test.js)

Volle Drehung in 3°-Schritten (Stehen 12°, Sitz 30°, Stehen 60°): Die Farbe
eines Beins ändert sich je Schritt höchstens um 30 % des Farbabstands
(≈ 10 RGB-Stufen). Die Reihenfolge wechselt nur in (fast) Körperfarbe.
Die Ohrfläche springt nicht.

## Grenzen

- Augen und Nase schalten noch hart um (E5).
- Locken wandern beim Drehen (E4).
- Rechenzeit je Bild etwa doppelt so hoch wie in E2 (Node: 15 ms mit
  3-px-Raster, 5 ms mit `cell: 5`). Für die App bleibt das gröbere Raster.

`node scripts/e3-tiefe.mjs <ordner> [ältere-kopie]` schreibt Vorher/Nachher-Frames.
