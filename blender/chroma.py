# Chroma-key a generated green / magenta screen portrait into a clean transparent cut-out.
# usage: python3 chroma.py <src> <out.webp> [green|magenta]
import sys, numpy as np
from PIL import Image
from scipy import ndimage
src, out = sys.argv[1], sys.argv[2]
mode = sys.argv[3] if len(sys.argv) > 3 else 'green'
im = np.asarray(Image.open(src).convert('RGB')).astype(np.float32)
r, g, b = im[..., 0], im[..., 1], im[..., 2]
if mode == 'green':
    key = g - np.maximum(r, b)
else:
    key = np.minimum(r, b) - g
a = 1.0 - np.clip((key - 40) / (150 - 40), 0, 1)
# keep only the largest solid component (drops leftover bag scraps floating above the head)
solid = a > 0.5
solid = ndimage.binary_opening(solid, iterations=2)
lab, n = ndimage.label(solid)
if n >= 1:
    sizes = ndimage.sum(solid, lab, range(1, n + 1))
    keep = lab == (np.argmax(sizes) + 1)
    keep = ndimage.binary_fill_holes(keep)
    keep = ndimage.binary_dilation(keep, iterations=3)
    a = a * keep
# despill
if mode == 'green':
    spill = np.clip(g - np.maximum(r, b), 0, None)
    rgb = np.stack([r + spill * 0.3, g - spill * 0.92 + spill * 0.2, b + spill * 0.3], -1)
else:
    spill = np.clip(np.minimum(r, b) - g, 0, None)
    rgb = np.stack([r - spill * 0.9 + spill * 0.25, g + spill * 0.25, b - spill * 0.9 + spill * 0.25], -1)
rgb = np.clip(rgb, 0, 255)
# erode the soft fringe a touch
a = np.where(a < 0.08, 0, a)
rgba = np.dstack([rgb, a * 255]).astype(np.uint8)
ys, xs = np.where(a > 0.05)
pad = 12
y0, y1, x0, x1 = max(ys.min() - pad, 0), ys.max() + pad, max(xs.min() - pad, 0), xs.max() + pad
img = Image.fromarray(rgba[y0:y1, x0:x1])
H = 1100
img = img.resize((round(img.width * H / img.height), H), Image.LANCZOS)
img.save(out, 'WEBP', quality=90, method=6)
print(out, img.size)
