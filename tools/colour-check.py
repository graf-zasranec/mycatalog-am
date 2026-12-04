# Checks that every colour photo the site shows looks like its colour.
#
#   python tools/colour-check.py [product-id ...]    report flags not yet reviewed (all products if none given)
#   python tools/colour-check.py --accept            mark every current flag as reviewed (data/colour-check-ok.json)
#
# The owner found "Grey" Kenwoods showing a green or a blue machine, a "Rose" speaker that was the
# Champagne photo, and duplicate names (Gray/Grey, Navy/Deep Blue) each with their own copy of one
# picture (2026-12-04). Four checks, on the photos build.mjs actually serves (aliases applied,
# photo-dupes.json left out):
#   empty            the cutout covers under 4% of its frame: an earphone cable, or a failed cut
#   closer-to-other  the photo's colour sits much nearer another listed colour's swatch than its own
#   swapped-set      some other assignment of the product's photos to its colour names fits far better
#   same-shot        two colours show one picture (re-encoded copies score 2-8, real finishes 9.6+)
# Many flags are fine on a look - a phone's wallpaper, a two-tone product, a name the swatch table
# guesses badly - so every flag is a thing to LOOK at, then --accept. Only unreviewed flags print.
# tools/place-cut.py runs this for the product it just placed.
import itertools
import json
import subprocess
import sys
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
CUT = ROOT / 'images' / 'cut'
OK = ROOT / 'data' / 'colour-check-ok.json'

# The colour list, photo map and swatch colours exactly as the site has them, from the site's own code.
ROWS_JS = r"""
import fs from 'node:fs';
const { canonicalColorPhotos, canonicalColors } = await import(process.cwd() + '/tools/canonical-colors.mjs');
const { applyVlvTitleColors } = await import(process.cwd() + '/tools/vlv-colors.mjs');
const app = fs.readFileSync('_app.js', 'utf8');
const swatch = new Function(app.slice(app.indexOf('const SWATCH = {'), app.indexOf('const CIMG =')) + '\nreturn swatch;')();
const P = JSON.parse(fs.readFileSync('data/phones.json', 'utf8')), list = Array.isArray(P) ? P : P.phones || Object.values(P);
const AL = JSON.parse(fs.readFileSync('data/color-aliases.json', 'utf8'));
applyVlvTitleColors(list, JSON.parse(fs.readFileSync('data/prices.json', 'utf8')).offers || {}, AL);  // as build.mjs does
const DUP = fs.existsSync('data/photo-dupes.json') ? JSON.parse(fs.readFileSync('data/photo-dupes.json', 'utf8')) : {};
const slug = s => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const m = {};
for (const f of fs.readdirSync('images/cut')) {
  if (!f.endsWith('.webp')) continue;
  const [id, rest] = f.replace(/\.webp$/, '').split('__');
  if (!id || !rest || (rest !== 'main' && (DUP[id] || []).includes(rest))) continue;
  (m[id] ||= {})[rest] = f;
}
const out = [];
for (const p of list) {
  const ph = canonicalColorPhotos(p.id, m[p.id] || {}, AL);
  for (const c of canonicalColors(p.id, p.colors || [], AL)) if (ph[slug(c)]) out.push({ id: p.id, colour: c, file: ph[slug(c)], hex: swatch(c) });
}
process.stdout.write(JSON.stringify(out));
"""


def rows():
    r = subprocess.run(['node', '--input-type=module', '-e', ROWS_JS], cwd=ROOT, capture_output=True, text=True, check=True)
    return json.loads(r.stdout)


def srgb_to_lab(rgb):
    c = rgb / 255.0
    c = np.where(c > 0.04045, ((c + 0.055) / 1.055) ** 2.4, c / 12.92)
    M = np.array([[0.4124, 0.3576, 0.1805], [0.2126, 0.7152, 0.0722], [0.0193, 0.1192, 0.9505]])
    xyz = c @ M.T / np.array([0.95047, 1.0, 1.08883])
    f = np.where(xyz > 0.008856, np.cbrt(xyz), 7.787 * xyz + 16 / 116)
    return np.stack([116 * f[..., 1] - 16, 500 * (f[..., 0] - f[..., 1]), 200 * (f[..., 1] - f[..., 2])], -1)


def hexlab(h):
    return srgb_to_lab(np.array([[int(h[i:i + 2], 16) for i in (1, 3, 5)]], float))[0]


_cache = {}


def look(f):
    """Mean Lab of the opaque pixels, mean Lab of their most saturated quarter, cover, and a
    96px thumbnail of the product framed on grey for the same-shot test."""
    if f in _cache:
        return _cache[f]
    im = Image.open(CUT / f).convert('RGBA')
    small = im.copy()
    small.thumbnail((160, 160))
    a = np.asarray(small).astype(float)
    opaque = a[..., 3] > 200
    cover = float(opaque.mean())
    px = a[..., :3][opaque]
    mean = top = None
    if len(px) >= 20:
        lab = srgb_to_lab(px)
        chroma = np.hypot(lab[:, 1], lab[:, 2])
        mean, top = lab.mean(0), lab[chroma >= np.quantile(chroma, 0.75)].mean(0)
    bb = im.getchannel('A').point(lambda v: 255 if v > 128 else 0).getbbox()
    thumb = None
    if bb:
        c = im.crop(bb)
        s = max(c.size)
        sq = Image.new('RGBA', (s, s), (128, 128, 128, 255))
        sq.alpha_composite(c, ((s - c.width) // 2, (s - c.height) // 2))
        thumb = np.asarray(sq.convert('RGB').resize((96, 96), Image.LANCZOS)).astype(float)
    _cache[f] = (mean, top, cover, thumb)
    return _cache[f]


def dist(mean, top, e):
    # lightness from the overall mean, hue and chroma from the saturated quarter
    return float(np.sqrt((mean[0] - e[0]) ** 2 * 0.5 + (top[1] - e[1]) ** 2 + (top[2] - e[2]) ** 2))


def check(rs):
    flags = []
    pid = rs[0]['id']
    for r in rs:
        mean, _, cover, _ = look(r['file'])
        if mean is None or cover < 0.04:
            flags.append({'id': pid, 'kind': 'empty', 'colours': [r['colour']], 'cover': round(cover, 3)})
    for a, b in itertools.combinations(rs, 2):
        ta, tb = look(a['file'])[3], look(b['file'])[3]
        if ta is not None and tb is not None:
            block = np.abs(ta - tb).mean(2).reshape(12, 8, 12, 8).mean((1, 3)).max()
            if block < 8:
                flags.append({'id': pid, 'kind': 'same-shot', 'colours': sorted([a['colour'], b['colour']]), 'score': round(float(block), 1)})
    rs = [r for r in rs if look(r['file'])[0] is not None]
    if len(rs) < 2:
        return flags
    E = [hexlab(r['hex']) for r in rs]
    C = np.array([[dist(*look(r['file'])[:2], e) for e in E] for r in rs])
    n = len(rs)
    for i, r in enumerate(rs):
        j = int(C[i].argmin())
        if j != i and C[i, i] - C[i, j] > 18 and np.linalg.norm(E[i] - E[j]) > 20:
            flags.append({'id': pid, 'kind': 'closer-to-other', 'colours': [r['colour']], 'looks': rs[j]['colour']})
    own = float(np.trace(C))
    best = min(sum(C[i, p[i]] for i in range(n)) for p in itertools.permutations(range(n))) if n <= 7 else float(C.min(1).sum())
    if own - best > 30:
        flags.append({'id': pid, 'kind': 'swapped-set', 'colours': sorted(r['colour'] for r in rs)})
    return flags


def key(f):
    return '|'.join([f['id'], f['kind'], *f['colours']])


def main():
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    by = {}
    for r in rows():
        if not args or r['id'] in args:
            by.setdefault(r['id'], []).append(r)
    flags = [f for rs in by.values() for f in check(rs)]
    ok = set(json.loads(OK.read_text(encoding='utf8'))) if OK.exists() else set()
    if '--accept' in sys.argv:
        ok |= {key(f) for f in flags}
        OK.write_text(json.dumps(sorted(ok), indent=1) + '\n', encoding='utf8')
        print(f'{len(ok)} reviewed flag(s) in {OK.relative_to(ROOT)}')
        return
    new = [f for f in flags if key(f) not in ok]
    for f in new:
        extra = f" looks like {f['looks']}" if 'looks' in f else ''
        print(f"  ! {f['id']:44} {f['kind']:16} {', '.join(f['colours'])}{extra}")
    print(f'colour-check: {sum(len(v) for v in by.values())} colour photo(s), {len(new)} new flag(s) to look at'
          + (' - fix the photo or alias the name, then --accept what is fine' if new else ''))


if __name__ == '__main__':
    main()
