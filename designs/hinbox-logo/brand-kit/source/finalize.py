"""Package platform icons, validate exports, render the guide and zip the kit."""
from pathlib import Path
import os
import sys
import json
import shutil
import hashlib
import xml.etree.ElementTree as ET
import zipfile

sys.path.insert(0, str(Path(os.environ.get('TEMP', '/tmp')) / 'hinbox-logo-build-deps'))
from PIL import Image
import pymupdf

kit = Path(__file__).resolve().parents[1]
image = Image.open(kit / 'icons/hinbox-1024.png')
ico_sizes = [16, 20, 24, 32, 40, 48, 64, 128, 256]
image.save(kit / 'icons/hinbox.ico', sizes=[(n, n) for n in ico_sizes])
square = Image.open(kit / 'png/hinbox-app-square-1024.png')
square.save(kit / 'icons/hinbox.icns')
Image.open(kit / 'icons/hinbox-1024.png').save(kit / 'web/favicon.ico', sizes=[(n, n) for n in [16, 32, 48]])
shutil.copyfile(kit / 'svg/hinbox-app-gradient.svg', kit / 'web/favicon.svg')
(kit / 'web/site.webmanifest').write_text(json.dumps({
    'name': 'Hinbox', 'short_name': 'Hinbox', 'start_url': '/', 'scope': '/',
    'display': 'standalone', 'background_color': '#fcfcff', 'theme_color': '#5260eb',
    'icons': [
        {'src': 'icon-192.png', 'sizes': '192x192', 'type': 'image/png', 'purpose': 'any'},
        {'src': 'icon-512.png', 'sizes': '512x512', 'type': 'image/png', 'purpose': 'any'},
        {'src': 'icon-maskable-512.png', 'sizes': '512x512', 'type': 'image/png', 'purpose': 'maskable'},
    ],
}, indent=2), encoding='utf-8')
(kit / 'web/head-snippet.html').write_text('''<!-- Copy the web/ files to your public icon directory and adjust URLs. -->
<link rel="icon" href="/icons/favicon.svg" type="image/svg+xml">
<link rel="icon" href="/icons/favicon.ico" sizes="any">
<link rel="apple-touch-icon" href="/icons/apple-touch-icon.png">
<link rel="manifest" href="/icons/site.webmanifest">
<meta name="theme-color" content="#5260eb">
''', encoding='utf-8')

manifest = json.loads((kit / 'manifest.json').read_text(encoding='utf-8'))
for asset in manifest['assets']:
    root = ET.parse(kit / asset['svg']).getroot()
    assert not any(node.tag.endswith('text') or node.tag.endswith('image') for node in root.iter()), asset['svg']
    assert not any('href' in key for node in root.iter() for key in node.attrib), asset['svg']
    sizes = [512, 1024] if asset['category'] in ['mark', 'app'] else [1200, 2400]
    for size in sizes:
        path = kit / f'png/{asset["name"]}-{size}.png'
        with Image.open(path) as png:
            assert png.width == size and png.height == round(size * asset['height'] / asset['width']), str(path)
            assert png.getbbox(), str(path)
            if asset['category'] != 'app':
                alpha = png.convert('RGBA').getchannel('A')
                assert alpha.getextrema() == (0, 255), str(path)
with Image.open(kit / 'icons/hinbox.ico') as ico:
    assert ico.info['sizes'] == {(n, n) for n in ico_sizes}
with Image.open(kit / 'icons/hinbox.icns') as icns:
    assert icns.size == (1024, 1024)
for file in (kit / 'web').glob('*.png'):
    with Image.open(file) as png:
        assert png.convert('RGBA').getchannel('A').getextrema() == (255, 255), str(file)

pdf = pymupdf.open(kit / 'guide/Hinbox-Brand-Guide.pdf')
assert len(pdf) == 3, f'Expected 3 pages, got {len(pdf)}'
for i, page in enumerate(pdf):
    assert page.get_text().strip(), f'Empty PDF page {i+1}'
    page.get_pixmap(matrix=pymupdf.Matrix(1, 1)).save(kit / f'guide/pdf-page-{i+1}.png')
pdf.close()
files = [p for p in kit.rglob('*') if p.is_file() and '__pycache__' not in p.parts]
report = dict(svgAssets=len(manifest['assets']), pngExports=len(list((kit/'png').glob('*.png'))),
              icoSizes=ico_sizes, icnsMaxSize=1024, pdfPages=3,
              checks=['SVG parses; wordmarks outlined; no external asset references',
                      'PNG dimensions and transparency verified', 'ICO sizes and ICNS dimensions verified',
                      'Web tiles opaque', 'PDF three pages and extractable text verified'],
              fileCountBeforeChecksums=len(files))
(kit / 'source/validation.json').write_text(json.dumps(report, indent=2), encoding='utf-8')
files = sorted(p for p in kit.rglob('*') if p.is_file() and p.name != 'SHA256SUMS.txt' and '__pycache__' not in p.parts)
hashes = '\n'.join(hashlib.sha256(p.read_bytes()).hexdigest() + '  ' + p.relative_to(kit).as_posix() for p in files)
(kit / 'SHA256SUMS.txt').write_text(hashes + '\n', encoding='utf-8')
archive = kit.parent / 'Hinbox-Logo-Kit-v1.0.zip'
with zipfile.ZipFile(archive, 'w', zipfile.ZIP_DEFLATED) as z:
    for p in sorted(kit.rglob('*')):
        if p.is_file() and '__pycache__' not in p.parts:
            z.write(p, Path('Hinbox-Logo-Kit-v1.0') / p.relative_to(kit))
with zipfile.ZipFile(archive) as z:
    assert z.testzip() is None
print(json.dumps(report, indent=2))
print(f'ZIP: {archive} ({archive.stat().st_size:,} bytes)')
