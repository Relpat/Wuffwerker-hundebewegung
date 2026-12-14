# 14 – Lenny-Look in 3D (E4)

## Locken am Körper (`src/3d/locken.js`)

Bis E3 entstand der lockige Rand entlang des 2D-Umrisses (`wolke`), mit
Abstand ab dem ersten Umrisspunkt. Beim Drehen wanderten alle Locken.

Jetzt ist jede Locke eine kleine Kugel auf der Oberfläche eines Volumens:
Fibonacci-Punkte auf Ellipsoiden, Ringe auf Kegeln, in jedem Bild in
derselben Reihenfolge. Die Locken drehen mit dem Körper. Der Rand ist
einfach der Umriss von Körper und Locken. Gezeichnet werden nur Locken nahe
am Rand ihres Körperteils.

- Lockengröße folgt dem Körperteil (`lockenRadius`: 38 % des Teilradius,
  7–14 px): klein an Rute und Unterbeinen, groß am Rumpf.
- Abstand 1,8 Lockenradien, Locken sinken 45 % ihres Radius ein.

## Bart

Unterkiefer und Fangspitze sind eigene Volumen (`bart: true`) in
`fellBart`. Sie werden wie die Ohren per Tiefentest verdeckt: Von hinten ist
der Bart unsichtbar, von vorn liegen die Backen darüber.

## Atmen

`atem` 0…1 weitet Brustkorb (Breite und Tiefe) und Bauch um bis zu 4 %.
Kurve und Dauer wie im 2D-Rig (`atemKurve`).

## Schulterblatt

Das Gleiten des Schulterblatts kommt aus dem 2D-Rig (Posen in
`presets.js`). E1 übernimmt die Gelenke, die Schultervolumen folgen ihnen.

## Rechenzeit

Node, ein Bild: 45 ms mit 3-px-Raster, 15 ms mit `cell: 5`. Für die
Website sind das fertige SVGs. Für die App kommt das gröbere Raster oder
ein Worker.

`node scripts/e4-look.mjs <ordner> [ältere-kopie]`: Vorher/Nachher-Drehung
mit Atmen, 6 Ansichten je Pose.
