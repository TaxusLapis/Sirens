# Sirens

Zwei Max-for-Live-Geräte für Ableton Live 12.3+. Sie würfeln eine zufällige Kette aus Ableton-Werkseffekten und stellen deren Parameter zufällig ein.

> Dieses Gerät wurde mit Claude (Anthropic) geplant und programmiert.

## Installation

1. Live auf **12.3 oder neuer** aktualisieren (Hilfe › Über Live zeigt die Version).
2. Die beiden Dateien aus [`release/`](release/) in deine User Library kopieren, z. B. nach
   `Dokumente\Ableton\User Library\Presets\Audio Effects\Max Audio Effect\` bzw. `…\MIDI Effects\Max MIDI Effect\`.
   Alternativ ziehst du sie direkt aus dem Explorer auf eine Spur.

## Benutzung

Wohin welches Gerät gehört (Live gibt die Reihenfolge vor: MIDI-Effekte → Instrument → Audio-Effekte):

| Gerät | Spur | Position |
|---|---|---|
| **Sirens Audio** | Audiospur | beliebig |
| **Sirens Audio** | MIDI-Spur | rechts vom Instrument |
| **Sirens MIDI** | nur MIDI-Spur | links vom Instrument |

Instrumente (auch VST-Instrumente) gehen nur auf MIDI-Spuren. Auf einer Audiospur lehnt Live sie ab („Only audio effects can be inserted into an audio track“). Vor Sirens MIDI lässt Live kein Instrument zu, denn MIDI-Effekte stehen immer vor dem Instrument.
- **Kette würfeln** setzt 1 bis „Länge max“ zufällige Effekte ein. Sie liegen gemeinsam in einer Gruppe (Effect Rack „Sirens-Kette [SR]“) direkt rechts von Sirens.
- **Nur Parameter** würfelt nur die Werte neu.

| Bedienelement | Wirkung |
|---|---|
| Länge max | höchste Kettenlänge (1–16) |
| Wdh. max | wie oft derselbe Effekt höchstens vorkommen darf |
| Stärke | 100 % = komplett neu, weniger = Variation um die aktuellen Werte |
| Wildheit | Panda = Leise (Lautes begrenzt + Limiter) · Moo Deng = Wild (voll zufällig + Limiter) · Mandrake = Chaos (ohne Schutz). Leise und Wild verhindern Stille (keine tiefen Pegel, kein Mute, ohne Beat Repeat/Gate/Looper/Vocoder). Bild anklicken oder den Schalter darunter nutzen; die gewählte Stufe zeigt ihr wütendes Bild. Ein Stufenwechsel würfelt die Parameter der Kette passend neu (wie „Nur Parameter“). |
| Bereich | *Eigene*: nur von Sirens eingefügte Geräte ersetzen · *Alle rechts*: alles Nicht-Fixierte rechts von Sirens |
| Kette / Fixierung | Gerät in der Kettenleiste anklicken (Nummer, Name, Fixierzeichen = < >), dann fixieren: an seinem Ort, am Anfang oder am Ende |
| an / AUS unter der Kette | schaltet das Gerät darüber ab (Bypass) und wieder an |
| Kette: an / AUS | schaltet die ganze Gruppe ab und wieder an, samt Schutz-Limiter; bleibt auch beim Neuwürfeln so |
| Automatisch würfeln | alle N Takte (während der Wiedergabe) oder alle N Sekunden |

Sirens merkt sich seine Geräte über ein Kürzel im Gerätenamen, zum Beispiel `Echo [S]`. Fixierte Geräte tragen zusätzlich `=`, `<` oder `>`. Du kannst auch eigene Geräte von Hand fixieren, indem du sie umbenennst, etwa in `Mein EQ [=]`; beim nächsten Würfeln holt Sirens sie in die Gruppe. Den Namen der Gruppe bitte nicht ändern, sonst erkennt Sirens sie nicht mehr und legt eine neue an.

**Achtung:** Bei *Chaos* gibt es keinen Lautstärkeschutz. Lautstärke vorher herunterdrehen! *Alle rechts* löscht auch deine eigenen, nicht fixierten Geräte. Rückgängig machen (Strg+Z) funktioniert.

## Selbst bauen

```powershell
node --test tests
node tools/build.js
```

Node.js genügt, weitere Abhängigkeiten gibt es nicht. Nur wenn sich die Icon-Vorlagen ändern: `python tools/icons.py "<Ordner>"` (braucht Pillow). Details stehen in der [SPEZIFIKATION.md](SPEZIFIKATION.md).

## Lizenz

[AGPLv3](LICENSE). Max for Live und Ableton Live sind Produkte von Cycling '74 bzw. Ableton und nicht Teil dieses Repos.
