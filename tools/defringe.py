# Halo fix: half-transparent edge pixels still carry the studio white. Give each one the colour of
# the nearest solid product pixel a little inside the edge, so the rim reads as product on a dark page.
# Alpha is untouched, so the shape and the anti-aliasing stay as cut.
import sys
import numpy as np
from PIL import Image
from scipy import ndimage

def defringe(src, dst):
    a = np.array(Image.open(src).convert('RGBA'))
    al = a[..., 3]
    core = ndimage.binary_erosion(al >= 230, iterations=2)
    if core.sum() < 500:
        return False
    rim = (al > 0) & ~core & ndimage.binary_dilation(al < 230, iterations=2)
    _, (iy, ix) = ndimage.distance_transform_edt(~core, return_indices=True)
    a[..., :3][rim] = a[..., :3][iy[rim], ix[rim]]
    Image.fromarray(a).save(dst, 'WEBP', quality=94, method=6)
    return True

if __name__ == '__main__':
    # PHOTO_PIPELINE.md runs `defringe.py --halo` (whole images/cut) or bare names from images/cut
    import os, glob
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    if '--halo' in sys.argv and not args:
        args = sorted(glob.glob('images/cut/*.webp'))
    for f in args:
        p = f if os.path.exists(f) else os.path.join('images/cut', f)
        if '--list' in sys.argv: print(p); continue
        print(p, defringe(p, p))
