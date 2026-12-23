#!/usr/bin/env python3
"""Builds the logo files offered on /brand into public/brand/: SVG, PNG and one ZIP.

    pip install fonttools brotli && python3 scripts/brand-files.py

The mark's path is the one in src/components/shared/Logo.tsx. The name is Archivo Bold at 112 % width,
as in the header, turned into outlines so that the files need no font. PNGs are rendered with
Chromium (CHROMIUM, default /opt/pw-browsers/chromium).
"""
import os
import subprocess
import tempfile
import zipfile
from pathlib import Path

from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

WEB = Path(__file__).resolve().parent.parent
OUT = WEB / "public" / "brand"
FONT = WEB / "src/assets/fonts/Archivo/archivo-latin-standard-normal.woff2"
CHROMIUM = os.environ.get("CHROMIUM", "/opt/pw-browsers/chromium")

# Palette of src/application/shared/themes.ts
BLUE, BLUE_DARK, INK, INK_DARK, PAGE, PAGE_DARK = "#1B4B9B", "#86AEF2", "#15212B", "#E7EDF2", "#F4F6F8", "#0E1620"

MARK = "M371 162l124 270-226 486H22zM659 162l121 270-225 486H310zM945 162l124 270-225 486H598z"
X, Y, W, H = 22, 162, 1047, 756


def wordmark():
    """The name as one path in the mark's units, set as in the header: type size = the mark's height."""
    font = instantiateVariableFont(TTFont(FONT), {"wght": 700, "wdth": 112})
    glyphs, cmap, advance = font.getGlyphSet(), font.getBestCmap(), font["hmtx"]
    scale = H / font["head"].unitsPerEm
    cap = font["OS/2"].sCapHeight * scale
    # Header: gap 10 px beside a 22 px mark; capitals centred on the mark.
    x, baseline = X + W + H * 10 / 22, Y + (H + cap) / 2
    d = []
    for letter in "Meterz":
        name = cmap[ord(letter)]
        pen = SVGPathPen(glyphs, ntos=lambda v: f"{v:.1f}".rstrip("0").rstrip("."))
        glyphs[name].draw(TransformPen(pen, (scale, 0, 0, -scale, x, baseline)))
        d.append(pen.getCommands())
        x += advance[name][0] * scale - 0.02 * H
    return "".join(d), x + 0.02 * H


def svg(box, body, title="Meterz"):
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{" ".join(f"{v:g}" for v in box)}" role="img">'
        f"<title>{title}</title>{body}</svg>\n"
    )


def path(d, fill):
    return f'<path fill="{fill}" d="{d}"/>'


def png(source, target, width, height):
    """Renders an SVG on a transparent page of exactly width x height pixels."""
    with tempfile.TemporaryDirectory() as tmp:
        page = Path(tmp) / "page.html"
        page.write_text(
            f'<style>html,body{{margin:0;background:transparent}}svg{{display:block;width:{width}px;height:{height}px}}</style>{source}'
        )
        subprocess.run(
            [CHROMIUM, "--headless", "--no-sandbox", "--hide-scrollbars", "--force-device-scale-factor=1",
             "--default-background-color=00000000", f"--window-size={width},{height}", f"--screenshot={target}", page.as_uri()],
            check=True, capture_output=True, timeout=60,
        )


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    name, end = wordmark()
    wide = (X, Y, round(end - X), H)
    mark = (X, Y, W, H)
    files = {}

    for suffix, blue, ink in (("light", BLUE, INK), ("dark", BLUE_DARK, INK_DARK), ("ink", INK, INK), ("white", "#FFFFFF", "#FFFFFF")):
        files[f"meterz_logo_{suffix}.svg"] = svg(wide, path(MARK, blue) + path(name, ink))
        files[f"meterz_mark_{suffix}.svg"] = svg(mark, path(MARK, blue))
    for file, content in files.items():
        (OUT / file).write_text(content)

    width = 2000
    for suffix in ("light", "dark"):
        png(files[f"meterz_logo_{suffix}.svg"], OUT / f"meterz_logo_{suffix}.png", width, round(width * H / wide[2]))

    # Profile pictures: a square tile with the clear space inside a round crop.
    side = W * 1.9
    tile = (X + W / 2 - side / 2, Y + H / 2 - side / 2, side, side)
    for suffix, ground, fill in (("blue", BLUE, "#FFFFFF"), ("light", PAGE, BLUE), ("dark", PAGE_DARK, BLUE_DARK)):
        rect = f'<rect x="{tile[0]:g}" y="{tile[1]:g}" width="{side:g}" height="{side:g}" fill="{ground}"/>'
        png(svg(tile, rect + path(MARK, fill)), OUT / f"meterz_avatar_{suffix}_1024.png", 1024, 1024)

    pack = OUT / "Meterz_Logo-Pack.zip"
    pack.unlink(missing_ok=True)
    with zipfile.ZipFile(pack, "w", zipfile.ZIP_DEFLATED) as archive:
        for file in sorted(OUT.glob("meterz_*")):
            # A fixed date, so an unchanged pack stays the same file.
            info = zipfile.ZipInfo(f"Meterz_Logo-Pack/{file.name}", (2026, 1, 1, 0, 0, 0))
            info.compress_type = zipfile.ZIP_DEFLATED
            archive.writestr(info, file.read_bytes())
    print(*(f"{f.name}  {f.stat().st_size}" for f in sorted(OUT.iterdir())), sep="\n")


if __name__ == "__main__":
    main()
