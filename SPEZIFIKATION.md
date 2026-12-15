# Sirens – Spezifikation

Stand: 14.12.2026 · Ziel-DAW: Ableton Live 12 Suite **ab 12.3** · Plattform: Windows 11

## 1 Zweck

Zwei Max-for-Live-Geräte würfeln eine zufällige Kette aus Ableton-Werkseffekten und stellen deren Parameter zufällig ein:

- **Sirens Audio** (Audio-Effekt) würfelt Audio-Effekte rechts von sich.
- **Sirens MIDI** (MIDI-Effekt) würfelt MIDI-Effekte rechts von sich, vor dem Instrument.

## 2 Technische Entscheidungen

| Thema | Entscheidung | Begründung |
|---|---|---|
| Form | Max-for-Live-Gerät statt VST3 | Nur über die Live-Schnittstelle (`Track.insert_device`) lassen sich Ableton-Werkseffekte einfügen; ein VST kann das nicht. |
| Live-Version | 12.3 oder neuer | `insert_device` gibt es erst seit Live 12.3. |
| Effekt-Pool | alle nativen Werkseffekte des Typs | Max-for-Live-Werksgeräte (LFO, Shaper, Note Echo …) kann `insert_device` nicht; leere Racks hätten keine Wirkung; External Audio Effect fehlt bewusst (schickt Audio an die Hardware); Scale (MIDI) fehlt auf Wunsch. |
| Code | JavaScript im `v8.codebox` (Max 9) | Code steckt in der Gerätedatei, keine Zusatzdateien. Reine Logik (`src/core.js`) ist ohne Live in Node testbar. |
| Gedächtnis | Marker im Gerätenamen | Der Name wird mit dem Live-Set gespeichert und ist sichtbar. Ids der Live-API sind nicht dauerhaft. |

## 3 Anforderungen

- **A1 Kettenlänge:** Regler „Länge max“ X (1–16). Beim Würfeln wird n gleichverteilt aus 1…X gezogen.
- **A2 Wiederholungen:** Regler „Wdh. max“ W (1–16, wirkt höchstens bis X). Kein Effekt kommt öfter als W-mal vor. W = 1 heißt keine Duplikate.
- **A3 Wildheit** (drei quadratische Bilder nebeneinander, jedes anklickbar, darunter der speicher- und automatisierbare Schalter Leise/Wild/Chaos; das Bild der gewählten Stufe zeigt ihr „threat“-Bild, die anderen ihr „calm“-Bild):
  1. *Leise* (Roter Panda): Parameter zufällig, aber Lautstärke-, Gain-, Drive-, Feedback- und Level-Parameter nie über ihrem Standardwert. Schutz-Limiter am Kettenende (nur Audio).
  2. *Wild* (Moo Deng): alle Parameter voll zufällig plus Schutz-Limiter (nur Audio).

  Gegen Stille in Stufe 1 und 2: Pegel-Regler (Gain, Volume, Output, Level, Makeup) fallen höchstens ein Viertel des Wegs unter ihren Standardwert, Mute bleibt aus, und Beat Repeat, Gate, Looper, Vocoder kommen nicht in die Kette.
  3. *Chaos* (Mandrake): alles voll zufällig, kein Schutz.
- **A4 Stärke** (0–100 %): 100 % würfelt komplett neu, weniger variiert nur um den aktuellen Wert. Bei neu eingefügten Geräten ist das der Standardwert.
- **A5 Würfeln:**
  - Knopf „Kette würfeln“, automatisierbar und auf MIDI mappbar.
  - Knopf „Nur Parameter“ würfelt die Werte der würfelbaren Geräte neu, ohne die Geräte zu tauschen.
- **A6 Automatisch würfeln:** An/Aus, Intervall 1–64, Einheit Takte (folgt Taktart und Wiedergabe) oder Sekunden.
- **A7 Bereich:**
  - *Eigene:* Nur von Sirens eingefügte Geräte werden ersetzt. Andere Geräte bleiben, wo sie sind.
  - *Alle rechts:* Alle nicht fixierten Geräte rechts von Sirens werden ersetzt.
- **A8 Fixierung:** Gerät in der horizontalen Kettenleiste anklicken, dann *frei*, *Ort* (bleibt auf seinem Platz), *Anfang* (direkt nach Sirens) oder *Ende* (ans Kettenende). Fixierte Geräte und ihre Parameter bleiben beim Würfeln unverändert.
- **A9 Gruppe:** Die Kette liegt in einem Effect Rack direkt hinter Sirens, das beim ersten Würfeln entsteht und danach bleibt. Fixierte Geräte außerhalb kommen beim Würfeln mit hinein; fremde, nicht fixierte Geräte bleiben bei Bereich *Eigene* daneben stehen. Lässt sich das Rack nicht anlegen, bleibt die alte Kette unverändert.
- **A10 Bypass:** Ein Feld an/AUS je Gerät und eines für die ganze Gruppe; geschaltet wird der Live-Parameter „Device On“. Direkt in Live geschaltete Geräte zeigt Sirens spätestens nach einer halben Sekunde richtig an.

## 4 Namensmarker

| Marker | Bedeutung |
|---|---|
| `Echo [S]` | von Sirens eingefügt, würfelbar |
| `Echo [S=]` / `[S<]` / `[S>]` | von Sirens eingefügt, fixiert: Ort / Anfang / Ende |
| `Mein EQ [=]` | eigenes Gerät, fixiert (geht auch durch Umbenennen von Hand) |
| `Limiter [SL]` | Schutz-Limiter, wird bei jedem Würfeln neu gesetzt |
| `Sirens-Kette [SR]` | Gruppe (Rack) mit der Kette |

## 5 Dateien

| Datei | Inhalt |
|---|---|
| `src/core.js` | Würfel-Logik: Effektlisten, Namensmarker, Auswahl, Anordnung, Parameterwerte |
| `src/live.js` | Live-Anbindung: Geräte einfügen, löschen, verschieben, umbenennen; Oberfläche; Zeitsteuerung |
| `art/*_calm.png`, `art/*_threat.png` | Icons der drei Wildheitsstufen (aus den Vorlagen des Nutzers, aufbereitet mit `tools/icons.py`) |
| `tools/build.js` | erzeugt `release/Sirens Audio.amxd` und `release/Sirens MIDI.amxd` |
| `tests/*.test.js` | Tests der Logik und der Live-Anbindung gegen ein nachgebautes Mini-Live |

## 6 Offene Punkte (erst in Ableton prüfbar)

- Erster Start der erzeugten `.amxd`-Dateien in Live 12.3 (in 12.2.7 laden sie, Würfeln meldet dort „Braucht Live 12.3“).
- Kodierung von Objekt-Argumenten bei `Song.move_device` aus JavaScript (`"id", n`); nötig nur für fixierte Geräte.
- Anlegen und Füllen der Gruppe (`insert_device` mit „Audio/MIDI Effect Rack“, `insert_chain`) in echtem Live.
- `LiveAPI.getstring` im v8-Objekt.
