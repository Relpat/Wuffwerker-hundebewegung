# Stufe E5 – Comic-Kopf auf dem 3D-Körper

Entscheidung Patrick (14.12.2026): Der berechnete 3D-Kopf wirkte surreal, der gezeichnete
Comic-Kopf (Kopf A, menschlich wirkende Augen, Mimik) soll bleiben. Darum:
**Körper rechnet in 3D, Kopf wird gezeichnet.**

## Ansichten (`src/3d/kopf.js`)

| Ansicht | wann (Kopfrichtung zur Kamera) | Inhalt |
|---|---|---|
| `seite` | Profil (±22,5°) | ein Auge, Braue, Nase vorn, Bart, Ohr |
| `halb` | 22,5° bis 67,5° zum Betrachter | **Kopf A unverändert** (`lennyKopf` aus dem Baukasten) |
| `vorn` | ab 67,5° zum Betrachter | beide Augen, Brauen, Nase, Maul, beide Ohren |
| `halbHinten` | 22,5° bis 67,5° abgewandt | Hinterkopf, nahes Ohr, Nase und Bart blitzen vorn heraus |
| `hinten` | ab 67,5° abgewandt | Hinterkopf, beide Ohren, kein Gesicht |
| `oben` | Blick mehr als 72° von oben auf den Kopf | Schädel und Fang, Brauen, Ohren seitlich |

Die andere Seite ist gespiegelt. Alle 9 Mimiken (`mimiken` aus dem Baukasten) gehen in jeder
Ansicht; Augen, Brauen und Maul haben dieselben Formen wie Kopf A. Angelegte Ohren (Angst) liegen
von vorn und hinten schmal am Kopf.

- **Comic-Wechsel:** In den 9° um jede Grenze wird der Kopf um bis zu 22 % schmaler gestaucht.
  Der Tausch der Zeichnung liegt im schmalsten Moment und liest sich als schnelle Drehung.
- **Lage:** Drehpunkt jeder Zeichnung = Schädelmitte des 3D-Skeletts; Neigung im Bild = wohin
  „oben“ des Kopfes zeigt; Größe wie im 2D-Generator × 1,3 (`KOPF_MASS`).
- **Vor oder hinter dem Körper:** Ist der Kopf mehr als 60 px weiter weg als die Brust
  (`KOPF_HINTEN`), wird er vor dem Körper gezeichnet (Lenny läuft weg).
- Der 3D-Schädel, Fang, Bart und die 3D-Ohren entfallen im Lenny-Look. Damit ist auch die
  Schnauze, die von oben unter dem Kopf zu sehen war, weg. `look: 'grau'` und
  `kopf: 'volumen'` zeigen weiter die Volumen.

## Skelett

`kopfDrehen` hält den Kopf jetzt waagerecht: Der steile Hals biegt sich seitlich und hätte den
Kopf mitgekippt; danach wird der Kopf um seine Längsachse zurückgerollt, bis die Ohren gleich hoch
sind. `kopfNeigen` wirkt danach wie bisher.

## Abnahme

`node scripts/e5-comic-kopf.mjs <ordner>`: Kamerafahrt einmal um Lenny, langsame Kopfdrehung
(±110°), alle Mimiken in Seite, Halbprofil und vorn.

## Grenzen

- Zwischen zwei Ansichten gibt es keinen fließenden Übergang, nur das Stauchen.
- `kopfDrehen` 110° ergibt etwa 55° Blickrichtung (Hals verteilt die Drehung, E1).
- `oben` und `halbHinten` sind neue Zeichnungen und noch nicht von Patrick abgenommen.
- Die Website nutzt das erst mit E6.
