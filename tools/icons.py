"""Bereitet die Wildheits-Icons für das Gerät auf (nur nötig, wenn sich die Vorlagen ändern).

Aufruf: python tools/icons.py "<Ordner mit den Vorlagen>"
Erwartet je Stufe ein „calm“- (nicht gewählt) und ein „threat“-Bild (gewählt) als PNG mit
durchsichtigem Hintergrund. Schreibt art/<name>_calm.png und art/<name>_threat.png:
zugeschnitten, quadratisch, 96 px, reines Schwarz mit der Transparenz der Vorlage.
"""
import pathlib
import sys

from PIL import Image

SOURCES = {  # Ausgabename: (calm-Datei, threat-Datei); Stufen-Reihenfolge steht in build.js
    "mandrake": ("mandrake calm.png", "mandrake threat.png"),
    "panda": ("panda calm.png", "pandathreat.png"),
    "moodeng": ("moo deng calm.png", "moo deng threat.png"),
}
SIZE = 96  # doppelte Anzeigegröße, damit es auf hochauflösenden Bildschirmen scharf bleibt


def prepare(src: pathlib.Path) -> Image.Image:
    alpha = Image.open(src).convert("RGBA").getchannel("A")
    box = alpha.getbbox()
    if box is None:
        raise SystemExit(f"{src.name}: Bild ist leer oder hat keinen durchsichtigen Hintergrund")
    alpha = alpha.crop(box)
    side = int(max(alpha.size) * 1.06)  # etwas Rand
    square = Image.new("L", (side, side), 0)
    square.paste(alpha, ((side - alpha.width) // 2, (side - alpha.height) // 2))
    out = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
    out.putalpha(square.resize((SIZE, SIZE), Image.LANCZOS))
    return out


def main() -> None:
    src_dir = pathlib.Path(sys.argv[1])
    art = pathlib.Path(__file__).resolve().parent.parent / "art"
    for name, (calm, threat) in SOURCES.items():
        for state, file in (("calm", calm), ("threat", threat)):
            target = art / f"{name}_{state}.png"
            prepare(src_dir / file).save(target, optimize=True)
            print("geschrieben:", target.name)


if __name__ == "__main__":
    main()
