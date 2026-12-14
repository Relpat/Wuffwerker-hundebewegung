# 10 – 3D-Körper, Machbarkeitstest E0

Ziel: Prüfen, ob Lenny aus 3D-Körpervolumen in jedem Blickwinkel flach und im
heutigen Look gezeichnet werden kann. Erster Schritt des Umbauplans E0–E6.

## Aufbau (src/3d/)

- `view.js`: freie Kamera. `yaw` dreht den Hund um die Hochachse (0° = heutige
  Seitenansicht, 90° = von vorn), `pitch` neigt die Kamera (90° = Draufsicht).
- `volumes.js`: Volumen je Knochen. Ellipsoide (Brustkorb, Kruppe, Schädel,
  Schulter, Oberschenkel, Pfoten, Ohren) und Kugelkegel (Bauch, Hals, Beine,
  Rute, Fang). Die Gelenke kommen in E0 noch aus dem 2D-Rig, jedes Gelenk
  bekommt eine Tiefe z (Beine links/rechts). Breiten sind Schätzungen.
- `silhouette.js`: Projektion exakt (Ellipsoid → Ellipse, Kugelkegel →
  2D-Kugelkegel), weiche Vereinigung über ein Distanzfeld, Umriss per
  Marching Squares. Keine neue Abhängigkeit.
- `render3d.js`: Ebenen nach Tiefe (ferne Beine dunkler, Körper mit nahen
  Beinen, Ohren), Augen und Nase als Punkte auf dem Schädel, Locken-Rand
  mit `wolke`.

`node scripts/e0-drehteller.mjs <ordner>` schreibt Drehteller-Frames und Standbilder.

## Ergebnis

- Körper bleibt in allen Blickwinkeln ein zusammenhängender Umriss (Test).
- Alle vorhandenen Posen lassen sich drehen, weil E0 das 2D-Rig übernimmt.
- Tempo je Bild (Chromium, Umriss mit 3-px-Raster / 5-px-Raster):
  ungedrosselt 7 / 3 ms, 4× gedrosselt (Handy) 40 / 16 ms.
  Für die Website egal (fertige SVGs). Für die App: 5-px-Raster oder
  Worker nötig, um 60 Bilder/s zu halten.

## Bekannte Grenzen (kommen in späteren Etappen)

- Locken wandern beim Drehen, weil sie am Umriss verteilt werden (E4).
- Nahe/ferne Beine: Faustregel statt echter Tiefensortierung, kurzes
  Umspringen um 60° Drehung (E3).
- Schulter- und Oberschenkelmuskeln zeigen von oben kleine Beulen (E2).
- Kopf ist nur Volumen mit Augen- und Nasenpunkt, keine Mimik (E5).
- Keine eigenen 3D-Gelenke: Seitbiegen, Kopf drehen, Bein abspreizen fehlen (E1).
