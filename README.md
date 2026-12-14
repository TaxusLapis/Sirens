# Sirens

Zwei Max-for-Live-Geräte für Ableton Live 12.3+. Sie würfeln eine zufällige Kette aus Ableton-Werkseffekten und stellen deren Parameter zufällig ein.

> Dieses Gerät wurde mit Claude (Anthropic) geplant und programmiert.

## Installation

1. Live auf **12.3 oder neuer** aktualisieren (Hilfe › Über Live zeigt die Version).
2. Die beiden Dateien aus [`release/`](release/) in deine User Library kopieren, z. B. nach
   `Dokumente\Ableton\User Library\Presets\Audio Effects\Max Audio Effect\` bzw. `…\MIDI Effects\Max MIDI Effect\`.
   Alternativ ziehst du sie direkt aus dem Explorer auf eine Spur.

## Benutzung

- **Sirens Audio** auf eine Audio- oder MIDI-Spur hinter das Instrument legen.
- **Sirens MIDI** auf eine MIDI-Spur vor das Instrument legen.
- **Kette würfeln** setzt rechts von Sirens 1 bis „Länge max“ zufällige Effekte ein.
- **Nur Parameter** würfelt nur die Werte neu.

| Bedienelement | Wirkung |
|---|---|
| Länge max | höchste Kettenlänge (1–16) |
| Wdh. max | wie oft derselbe Effekt höchstens vorkommen darf |
| Stärke | 100 % = komplett neu, weniger = Variation um die aktuellen Werte |
| Wildheit | Mandrake = Leise (Lautes begrenzt + Limiter) · Panda = Wild (voll zufällig + Limiter) · Moo Deng = Chaos (ohne Schutz). Die gewählte Stufe zeigt ihr wütendes Bild. |
| Bereich | *Eigene*: nur von Sirens eingefügte Geräte ersetzen · *Alle rechts*: alles Nicht-Fixierte rechts von Sirens |
| Kette / Fixierung | Gerät wählen, dann fixieren: an seinem Ort, am Anfang oder am Ende |
| Automatisch würfeln | alle N Takte (während der Wiedergabe) oder alle N Sekunden |

Sirens merkt sich seine Geräte über ein Kürzel im Gerätenamen, zum Beispiel `Echo [S]`. Fixierte Geräte tragen zusätzlich `=`, `<` oder `>`. Du kannst auch eigene Geräte von Hand fixieren, indem du sie umbenennst, etwa in `Mein EQ [=]`.

**Achtung:** Bei *Chaos* gibt es keinen Lautstärkeschutz. Lautstärke vorher herunterdrehen! *Alle rechts* löscht auch deine eigenen, nicht fixierten Geräte. Rückgängig machen (Strg+Z) funktioniert.

## Selbst bauen

```powershell
node --test tests
node tools/build.js
```

Node.js genügt, weitere Abhängigkeiten gibt es nicht. Nur wenn sich die Icon-Vorlagen ändern: `python tools/icons.py "<Ordner>"` (braucht Pillow). Details stehen in der [SPEZIFIKATION.md](SPEZIFIKATION.md).

## Lizenz

[AGPLv3](LICENSE). Max for Live und Ableton Live sind Produkte von Cycling '74 bzw. Ableton und nicht Teil dieses Repos.
