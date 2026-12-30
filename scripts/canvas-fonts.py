# /// script
# requires-python = ">=3.11"
# dependencies = ["fonttools==4.60.1", "brotli==1.1.0"]
# ///
"""Builds the fonts the bot draws canvases with, from the ones the editor shows.

The editor loads variable WOFF2 subsets; the server's renderer needs whole static TTF files.
Run it after updating the @fontsource-variable packages: `uv run scripts/canvas-fonts.py`.
"""

import shutil
import tempfile
from pathlib import Path

from fontTools.merge import Merger
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

ROOT = Path(__file__).resolve().parent.parent
PACKAGES = ROOT / "web/node_modules/@fontsource-variable"
OUTPUT = ROOT / "crates/runtime/assets/canvas-fonts"
FAMILIES = {
    "inter": "Inter",
    "bricolage-grotesque": "Bricolage Grotesque",
    "instrument-sans": "Instrument Sans",
    "jetbrains-mono": "JetBrains Mono",
}
SUBSETS = ("latin", "latin-ext", "vietnamese", "cyrillic", "cyrillic-ext", "greek", "greek-ext")
WEIGHTS = {400: "Regular", 700: "Bold"}
# Layout rules stay out: canvases are measured glyph by glyph, in the editor as on the server.
DROPPED_TABLES = ("GSUB", "GPOS", "GDEF", "STAT", "DSIG", "HVAR", "MVAR", "avar")


def static_subset(source: Path, weight: int, target: Path) -> None:
    font = TTFont(source)
    font.flavor = None
    font = instantiateVariableFont(font, {"wght": weight})
    for tag in DROPPED_TABLES:
        if tag in font:
            del font[tag]
    font.save(target)


def name_font(font: TTFont, family: str, style: str) -> None:
    names = font["name"]
    postscript = f"{family.replace(' ', '')}-{style}"
    for record in list(names.names):
        if record.nameID in (1, 2, 4, 6, 16, 17, 21, 22, 25):
            names.removeNames(nameID=record.nameID)
    for name_id, value in ((1, family), (2, style), (4, f"{family} {style}"), (6, postscript)):
        names.setName(value, name_id, 3, 1, 0x409)


def build(package: str, family: str) -> None:
    for weight, style in WEIGHTS.items():
        with tempfile.TemporaryDirectory() as folder:
            parts = []
            for subset in SUBSETS:
                source = PACKAGES / package / f"files/{package}-{subset}-wght-normal.woff2"
                if source.exists():
                    part = Path(folder) / f"{subset}.ttf"
                    static_subset(source, weight, part)
                    parts.append(str(part))
            font = Merger().merge(parts)
        name_font(font, family, style)
        font["OS/2"].usWeightClass = weight
        target = OUTPUT / f"{package}-{weight}.ttf"
        font.save(target)
        print(f"{target.relative_to(ROOT)}: {target.stat().st_size // 1024} KiB")
    shutil.copyfile(PACKAGES / package / "LICENSE", OUTPUT / f"{package}-LICENSE.txt")


OUTPUT.mkdir(parents=True, exist_ok=True)
for package, family in FAMILIES.items():
    build(package, family)
