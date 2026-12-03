# News pictures always carry our logo, in one colour that suits the picture (owner, 3 Dec 2026).
#
#   python3 tools/news-cover.py <article-id> <picture>   fits the picture on its own edge colour
#   python3 tools/news-cover.py <article-id> --stamp     logo on covers tools/blog-cover.py just made
#
# Writes images/blog/<id>.webp (1600x900), -card.webp (800x450) and .jpg (1200x630), each with the
# better. wordmark bottom-left: ink on light pictures, ivory on dark ones. --stamp must run on fresh
# covers only (a second run would stamp twice), so always run blog-cover.py first.
import sys
from PIL import Image, ImageDraw, ImageFilter

INK, IVORY = (22, 28, 40), (247, 243, 236)
LOGO = Image.open('images/brand/better-wordmark-mono.png').convert('RGBA').split()[3]
SIZES = [('.webp', 1600, 900, 86), ('-card.webp', 800, 450, 82), ('.jpg', 1200, 630, 88)]


def stamp(c):
    w = round(c.width * 0.15); h = round(LOGO.height * w / LOGO.width)
    m = round(c.width * 0.04); x, y = m, c.height - m - h
    corner = c.crop((x, y, x + w, y + h)).convert('L')
    lum = sum(corner.getdata()) / (w * h)
    colour = INK if lum > 140 else IVORY
    c.paste(Image.new('RGB', (w, h), colour), (x, y), LOGO.resize((w, h), Image.LANCZOS))
    return c


def fit(src, W, H):
    im = Image.open(src).convert('RGB'); w, h = im.size
    edge = [im.getpixel(p) for p in [(4, 4), (w - 5, 4), (4, h - 5), (w - 5, h - 5), (w // 2, 4), (w // 2, h - 5)]]
    bg = tuple(sum(c[i] for c in edge) // len(edge) for i in range(3))
    s = min(W / w, H / h); t = im.resize((round(w * s), round(h * s)), Image.LANCZOS)
    f = round(min(t.size) * 0.06)
    mask = Image.new('L', t.size, 0); ImageDraw.Draw(mask).rectangle([f, f, t.width - f, t.height - f], 255)
    c = Image.new('RGB', (W, H), bg); c.paste(t, ((W - t.width) // 2, (H - t.height) // 2), mask.filter(ImageFilter.GaussianBlur(f / 2)))
    return c


aid, src = sys.argv[1], sys.argv[2]
for suf, W, H, q in SIZES:
    out = f'images/blog/{aid}{suf}'
    c = Image.open(out).convert('RGB') if src == '--stamp' else fit(src, W, H)
    c = stamp(c)
    c.save(out, quality=q, **({'optimize': True, 'progressive': True} if suf.endswith('.jpg') else {'method': 6}))
    print(out, c.size)
