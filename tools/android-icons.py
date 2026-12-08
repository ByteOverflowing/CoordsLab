#!/usr/bin/env python3
"""Replaces the launcher icons of the generated Android project with the CoordsLab icon.

usage: python3 tools/android-icons.py <android-project-dir>
"""
import pathlib
import sys

from PIL import Image

SOURCE = pathlib.Path(__file__).resolve().parent.parent / 'build' / 'icon.png'
BACKGROUND = '#101a24'
# density -> (legacy launcher size, adaptive layer size), both in px
DENSITIES = {'mdpi': (48, 108), 'hdpi': (72, 162), 'xhdpi': (96, 216), 'xxhdpi': (144, 324), 'xxxhdpi': (192, 432)}

res = pathlib.Path(sys.argv[1]) / 'app' / 'src' / 'main' / 'res'
icon = Image.open(SOURCE).convert('RGBA')

for density, (legacy, layer) in DENSITIES.items():
    folder = res / f'mipmap-{density}'
    folder.mkdir(parents=True, exist_ok=True)
    flat = icon.resize((legacy, legacy), Image.LANCZOS)
    flat.save(folder / 'ic_launcher.png')
    flat.save(folder / 'ic_launcher_round.png')
    # Adaptive icons crop the outer third, so the artwork sits in the central 61 %.
    foreground = Image.new('RGBA', (layer, layer), (0, 0, 0, 0))
    inner = int(layer * 0.61)
    foreground.paste(icon.resize((inner, inner), Image.LANCZOS), ((layer - inner) // 2, (layer - inner) // 2))
    foreground.save(folder / 'ic_launcher_foreground.png')

values = res / 'values'
values.mkdir(parents=True, exist_ok=True)
(values / 'ic_launcher_background.xml').write_text(
    f'<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">{BACKGROUND}</color>\n</resources>\n'
)
