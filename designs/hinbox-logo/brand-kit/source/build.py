"""Build Hinbox's selected round-06 vector logo assets. Run from any directory."""
from pathlib import Path
import os
import sys
import json
import shutil
import re

sys.path.insert(0, str(Path(os.environ.get('TEMP', '/tmp')) / 'hinbox-logo-build-deps'))
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont
from fontTools.pens.svgPathPen import SVGPathPen

KIT = Path(__file__).resolve().parents[1]
REPO = KIT.parents[2]
FONT_SOURCE = REPO / 'node_modules/@fontsource-variable/manrope'
for name in ['svg', 'png', 'icons', 'web', 'fonts', 'guide']:
    (KIT / name).mkdir(exist_ok=True)
font = instantiateVariableFont(TTFont(FONT_SOURCE / 'files/manrope-latin-wght-normal.woff2'), {'wght': 650})
glyphs = font.getGlyphSet()
cmap = font.getBestCmap()
units = font['head'].unitsPerEm
MARK = 'M31 20H53Q58 20 58 25V42H73Q86 42 86 55V77Q86 84 79 84H75L63 94Q60 96 60 92V57Q60 50 53 50H46V74Q46 80 40 80H31Q25 80 25 74V26Q25 20 31 20Z'
manifest = []

def mark(color, transform=''):
    return f'<g transform="{transform}"><g transform="matrix(1 0 -.29 1 15.66 0)" fill="{color}"><path d="{MARK}"/></g></g>'

def word(size, color, x, baseline, text='Hinbox', tracking=-25):
    scale = size / units
    cursor = 0
    paths = []
    for char in text:
        name = cmap[ord(char)]
        pen = SVGPathPen(glyphs)
        glyphs[name].draw(pen)
        paths.append(f'<path transform="translate({cursor} 0)" d="{pen.getCommands()}"/>')
        cursor += font['hmtx'][name][0] + tracking
    width = (cursor - tracking) * scale
    return f'<g fill="{color}" transform="translate({x} {baseline}) scale({scale} {-scale})">{"".join(paths)}</g>', width

def save(name, width, height, body, category, **extra):
    width = round(width, 3)
    svg = f'<svg xmlns="http://www.w3.org/2000/svg" width="{width}" height="{height}" viewBox="0 0 {width} {height}" role="img" aria-label="Hinbox"><title>Hinbox</title>{body}</svg>\n'
    (KIT / 'svg' / (name + '.svg')).write_text(svg, encoding='utf-8')
    manifest.append(dict(name=name, svg='svg/' + name + '.svg', width=width, height=height, category=category, **extra))

variants = {
    'primary': ('#5260eb', '#222642'),
    'reverse': ('#b3baff', '#ffffff'),
    'indigo': ('#5260eb', '#5260eb'),
    'black': ('#000000', '#000000'),
    'white': ('#ffffff', '#ffffff'),
}
for variant, (symbol, ink) in variants.items():
    save('hinbox-mark-' + variant, 108, 108, mark(symbol), 'mark')
    letters, width = word(96, ink, 142, 111)
    save('hinbox-horizontal-' + variant, 142 + width + 24, 160,
         mark(symbol, 'translate(0 6) scale(1.2)') + letters, 'horizontal')
    letters, width = word(80, ink, 0, 246)
    letters, _ = word(80, ink, (400 - width) / 2, 246)
    save('hinbox-stacked-' + variant, 400, 280,
         mark(symbol, 'translate(105.5 0) scale(1.75)') + letters, 'stacked')
    letters, width = word(96, ink, 24, 106)
    save('hinbox-wordmark-' + variant, width + 48, 144, letters, 'wordmark')

for variant, color in [('primary', '#5260eb'), ('black', '#000000'), ('white', '#ffffff')]:
    letters, width = word(96, color, 142, 102)
    tagline, tw = word(21, color, 144, 145, 'All your chats. One inbox.', tracking=0)
    save('hinbox-horizontal-tagline-' + variant, max(142 + width, 144 + tw) + 24, 174,
         mark(color, 'translate(0 5) scale(1.2)') + letters + tagline, 'tagline', optionalTagline=True)

gradient = '<defs><linearGradient id="bg" x1="0" y1="0" x2=".7" y2="1"><stop stop-color="#5866ed"/><stop offset="1" stop-color="#4049d9"/></linearGradient></defs>'
for variant, bg in [('gradient', 'url(#bg)'), ('solid', '#5260eb'), ('dark', '#222642')]:
    save('hinbox-app-' + variant, 108, 108,
         gradient + f'<rect width="108" height="108" rx="25" fill="{bg}"/>' + mark('#ffffff'), 'app')
# Unrounded opaque tiles allow Apple/Android/Windows surfaces to apply their own mask.
save('hinbox-app-square', 108, 108, gradient + '<rect width="108" height="108" fill="url(#bg)"/>' + mark('#ffffff'), 'app')
# Android maskable safe zone: the mark fits the central 80% circle, not just an 80% box.
save('hinbox-app-maskable', 108, 108,
     '<rect width="108" height="108" fill="#5260eb"/>' + mark('#ffffff', 'translate(13.5 13.5) scale(.75)'), 'app')

(KIT / 'source/geometry.json').write_text(json.dumps(dict(source='round-06', path=MARK, transform=[1, 0, -.29, 1, 15.66, 0], connector=8, wordmarkFont='Manrope', wordmarkWeight=650), indent=2), encoding='utf-8')
(KIT / 'manifest.json').write_text(json.dumps(dict(name='Hinbox Logo Kit', version='1.0', date='2026-11-07', assets=manifest), indent=2), encoding='utf-8')
shutil.copyfile(FONT_SOURCE / 'LICENSE', KIT / 'fonts/OFL-Manrope.txt')
for subset in ['latin', 'latin-ext', 'vietnamese']:
    shutil.copyfile(FONT_SOURCE / f'files/manrope-{subset}-wght-normal.woff2', KIT / f'fonts/manrope-{subset}.woff2')
print(f'Built {len(manifest)} self-contained SVG assets, with outlined wordmarks.')
