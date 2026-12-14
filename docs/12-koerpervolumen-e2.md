# 12 – Körpervolumen (E2)

Ziel: Die Volumen in `src/3d/volumes.js` sollen in der Seitenansicht den
heutigen, von Hand abgestimmten Umriss treffen und von vorn und oben
plausible Breiten haben.

## Breiten und Quellen

| Teil | Breite (mit 1,5 cm Fell je Seite) | Grundlage |
|---|---|---|
| Brustkorb | 22,7 cm (140 px) | Brustumfang erwachsener Beagles 66,8 cm bei 46,5 cm Widerrist (BMC Vet Res 2013, 9:203). Ellipse mit 22,5 cm Tiefe → ≈ 20 cm Breite, plus Fell |
| Schädel | 13,6 cm (84 px) | Schädelbreite ≈ 55 % der Länge bei mittelköpfigen Hunden (Schädelindex, PLoS ONE 2010, PMC2909913), Kopflänge 18 cm, plus Fell |
| Kruppe mit Oberschenkeln | 19,4 cm (120 px) | Schätzung, etwas schmaler als der Brustkorb |
| Spur (Pfotenmitte) | 11 cm (68 px) | wie E0 |

## Änderungen

- Neuer Rückenkegel vom Widerrist zur Kruppe: Die Rückenlinie bleibt
  gerade wie im 2D-Umriss statt hinter dem Widerrist einzusinken.
- Brustkorb breiter, Kruppe weiter hinten und breiter, Hals schlanker oben.
- Ellenbogen und Knie näher an der Mittellinie: Keine Muskeln stehen mehr
  seitlich über den Rumpf hinaus (Test), deshalb keine Beulen von oben.

## Abnahme

`node scripts/e2-volumen.mjs <ordner>`: Überlagerung des 2D-Umrisses (rot)
über die neue Seitenansicht für Stehen, Sitz, Platz; 6 Ansichten je Pose;
graues Drehteller-Video bis zur Draufsicht.
