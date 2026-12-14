# 11 – 3D-Skelett (E1)

`src/3d/skeleton3d.js` macht aus jeder 2D-Rig-Pose ein 3D-Skelett und ergänzt
die Drehungen, die die Seitenansicht nicht zeigen kann.

## Aufbau

1. `lift(pose)`: Jedes Gelenk bekommt eine Tiefe z. Beine liegen links und
   rechts der Mittellinie (`LEG_Z`), die nahen Beine sind Lennys rechte Beine.
   Jeder Knochen trägt eine starre Transformation (Drehmatrix) vom Bind-Pose
   zur aktuellen Pose.
2. `pose3d(pose, dreh)`: Drehungen in 3D, von außen nach innen angewendet:

| Wert | Wirkung | Verteilt auf |
|---|---|---|
| `abspreizen.{vornNah, vornFern, hintenNah, hintenFern}` | Bein nach außen, um die Körperlängsachse | Schulterblatt- bzw. Hüftpunkt |
| `rute` | Rute seitlich (Wedeln) | 5 Rutenglieder |
| `kopfNeigen` | Kopf schief, um die Schädelachse | Hinterhaupt |
| `kopfDrehen` | Hals und Kopf zur Seite | C7 40 %, C4 30 %, C1 30 % |
| `seitbiegen` | Rücken seitlich, Hinterhand und Rute folgen | T8 40 %, T13 30 %, L4 30 % |

Winkel in Grad, positiv = zu Lennys linker Seite (+z) bzw. beim Bein nach außen.

3. `volumes.js` hängt die Körpervolumen an die 3D-Knochen (Ellipsoide mit
   drei Halbachsen als Weltvektoren), `render3d.js` zeichnet Volumen oder
   Skelett (`skeletonSvg`) aus jedem Blickwinkel.

## Prüfungen (tests/e1-skelett.test.js)

- Ohne 3D-Drehung liegt jedes Gelenk in der Seitenansicht exakt wie im 2D-Rig.
- Alle Knochenlängen bleiben bei allen Drehungen gleich.
- Richtungen und Spiegelbarkeit der Drehungen.
- Die E0-Bilder sind bitgleich zu vorher.

`node scripts/e1-skelett.mjs <ordner>` schreibt Drehteller- und Bewegungs-Frames.

## Grenzen

- Kein Bodenkontakt bei 3D-Drehungen: Ein abgespreiztes Standbein hebt ab
  (gewollt für „Bein heben“), Seitbiegen verschiebt die Hinterpfoten seitlich.
  Füße am Boden halten kommt mit den Bewegungsabläufen der App.
- Schulterblätter gleiten noch nicht seitlich mit.
