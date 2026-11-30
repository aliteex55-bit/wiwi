"""Everything the 3D models wear is cut or grown from the poster itself:
faces (with a hand-sculpted height map each), whole-body skins, fin membranes."""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from PIL import Image, ImageDraw, ImageFilter, ImageChops, ImageEnhance
import numpy as np
import relief

SRC, OUT = sys.argv[1], sys.argv[2]
im = Image.open(SRC).convert('RGB')
rng = np.random.default_rng(7)

def smooth(x, lo, hi):
    t = np.clip((x - lo) / (hi - lo), 0, 1)
    return t * t * (3 - 2 * t)

def save(img, name, q=86):
    img.save(f'{OUT}/{name}', quality=q, method=6)

# ---------------------------------------------------------------- faces + their sculpts
# name: (cx, cy, a, b, rotate_deg)
FACES = [(528, 288, 276, 204, -6), (300, 566, 184, 142, 7), (712, 738, 182, 198, -7), (360, 946, 196, 186, 12)]
for i, (cx, cy, a, b, rot) in enumerate(FACES):
    pad = int(max(a, b) * 1.5)
    big = im.crop((cx - pad, cy - pad, cx + pad, cy + pad)).rotate(rot, resample=Image.BICUBIC, center=(pad, pad))
    crop = big.crop((pad - a, pad - b, pad + a, pad + b))
    w, h = crop.size
    yy, xx = np.mgrid[0:h, 0:w]
    rho = np.sqrt(((xx - w / 2 + .5) / (w / 2)) ** 2 + ((yy - h / 2 + .5) / (h / 2)) ** 2)
    alpha = 1 - smooth(rho, 0.80, 0.99)
    spr = Image.fromarray(np.dstack([np.asarray(crop), (alpha * 255).astype(np.uint8)]), 'RGBA')
    s = 512 / max(w, h)
    spr = spr.resize((round(w * s), round(h * s)), Image.LANCZOS)
    save(spr, f'f{i}.webp', 88)
    hmap, _ = relief.build(i, crop)
    relief.encode(hmap).save(f'{OUT}/h{i}.png', optimize=True)
    print('face', i, spr.size, 'relief', round(float(hmap.min()), 3), round(float(hmap.max()), 3))

# ---------------------------------------------------------------- helpers for skins
def patch(box):
    return im.crop(box)

def tile(p, w, h, scale=1.0):
    """turn a patch into a seamless tile (edges cross-faded with its own centre) and repeat it"""
    if scale != 1.0:
        p = p.resize((max(8, round(p.size[0] * scale)), max(8, round(p.size[1] * scale))), Image.LANCZOS)
    a = np.asarray(p).astype(np.float32)
    ph, pw = a.shape[:2]
    sh = np.roll(np.roll(a, ph // 2, 0), pw // 2, 1)
    yy, xx = np.mgrid[0:ph, 0:pw]
    m = np.maximum(np.abs((xx + .5) / pw * 2 - 1), np.abs((yy + .5) / ph * 2 - 1))
    m = smooth(m, 0.5, 0.96)[..., None]
    t = np.clip(sh * m + a * (1 - m), 0, 255)
    reps = (h // ph + 1, w // pw + 1, 1)
    return np.tile(t, reps)[:h, :w]

def detail(arr, k=1.0):
    """a patch as pure texture: brightness wobble around 1, no colour of its own"""
    lum = arr @ np.array([0.299, 0.587, 0.114], np.float32)
    return (1 + (lum / (lum.mean() + 1e-6) - 1) * k)[..., None]

def noise(w, h, cell, seed):
    r = np.random.default_rng(seed)
    small = Image.fromarray((r.random((max(2, h // cell + 2), max(2, w // cell + 2))) * 255).astype(np.uint8), 'L')
    return np.asarray(small.resize((w, h), Image.BICUBIC)).astype(np.float32) / 255

def to_img(a):
    return Image.fromarray(np.clip(a, 0, 255).astype(np.uint8), 'RGB')

BW, BH = 1024, 512      # x: nose -> tail, y: back -> belly (mirrored left and right on the model)
yy, xx = np.mgrid[0:BH, 0:BW].astype(np.float32)
u, v = (xx + .5) / BW, (yy + .5) / BH

# ---- great white: slate back, ragged line, white belly, five gill slits, old scars
grain = (noise(BW, BH, 3, 11) - 0.5) * 0.10 + (noise(BW, BH, 9, 12) - 0.5) * 0.10 + (noise(BW, BH, 40, 13) - 0.5) * 0.16
back = np.array([56, 78, 95], np.float32) * (1 + grain)[..., None] * detail(tile(patch((474, 64, 638, 104)), BW, BH, 2.2), 0.14)
belly = np.array([234, 230, 221], np.float32) * (1 + grain * 0.45)[..., None]
line = 0.50 + 0.035 * np.sin(u * 9.4 + 1.0) + (noise(BW, BH, 22, 3) - 0.5) * 0.09
m = smooth(v, line - 0.028, line + 0.03)[..., None]
sk = back * (1 - m) + belly * m
sk *= (0.80 + 0.20 * smooth(v, 0.0, 0.22))[..., None]                 # darker along the spine
sk *= (0.93 + 0.14 * noise(BW, BH, 60, 4))[..., None]
for k in range(5):                                                    # gill slits
    uk = 0.215 + 0.021 * k
    cu = uk - 0.011 * np.sin(np.pi * np.clip((v - 0.30) / 0.36, 0, 1))
    inside = smooth(v, 0.29, 0.33) * (1 - smooth(v, 0.62, 0.66))
    d = (u - cu) * BW
    sk *= (1 - 0.62 * np.exp(-0.5 * (d / 1.8) ** 2) * inside)[..., None]
    sk *= (1 + 0.16 * np.exp(-0.5 * ((d - 4.5) / 2.2) ** 2) * inside)[..., None]
scar = Image.new('L', (BW, BH), 0); dr = ImageDraw.Draw(scar)
for _ in range(16):
    x0, y0 = rng.uniform(0.3, 0.95) * BW, rng.uniform(0.05, 0.42) * BH
    ln, an = rng.uniform(18, 60), rng.uniform(-0.5, 0.5)
    dr.line([(x0, y0), (x0 + ln * np.cos(an), y0 + ln * np.sin(an))], fill=int(rng.uniform(60, 130)), width=1)
sk *= (1 + np.asarray(scar.filter(ImageFilter.GaussianBlur(0.7))).astype(np.float32) / 255 * 0.5)[..., None]
save(to_img(sk), 'b0.webp', 84)

# ---- cod: marbled olive-brown, pale belly, the arched white lateral line
spots = tile(patch((928, 702, 990, 764)), BW, BH, 1.9)
sk = spots * (0.74 + 0.30 * smooth(v, 0.0, 0.38))[..., None]
m = (smooth(v, 0.60, 0.93) * 0.86)[..., None]
sk = sk * (1 - m) + np.array([236, 226, 194], np.float32) * detail(spots, 0.25) * m
lv = 0.47 - 0.115 * np.exp(-((u - 0.22) / 0.13) ** 2)
ln = np.exp(-0.5 * (((v - lv) * BH) / 2.3) ** 2) * smooth(u, 0.13, 0.20) * 0.85
sk = sk * (1 - ln[..., None]) + np.array([240, 238, 224], np.float32) * ln[..., None]
save(to_img(sk), 'b2.webp', 84)

# ---- goldfish: big metallic scales, deeper orange on the back, pale gold underneath
sc = tile(patch((198, 927, 256, 1010)), BW, BH, 2.3)
sk = sc * (0.82 + 0.22 * smooth(v, 0.0, 0.3))[..., None]
sk[..., 1] *= (0.86 + 0.14 * smooth(v, 0.0, 0.35))                     # redder along the back
m = (smooth(v, 0.62, 1.0) * 0.62)[..., None]
sk = sk * (1 - m) + np.array([255, 224, 168], np.float32) * detail(sc, 0.3) * m
save(to_img(sk), 'b3.webp', 84)

# ---- turtle: skin of the neck and flippers, and a patch of real shell to grow the carapace from
save(to_img(tile(patch((127, 562, 205, 650)), 512, 256, 1.6)), 'b1.webp', 84)
save(to_img(tile(patch((397, 674, 490, 738)), 256, 256, 1.5)), 'fl1.webp', 84)
save(patch((10, 515, 128, 610)).resize((256, 256), Image.LANCZOS), 'sh1.webp', 84)

# ---------------------------------------------------------------- fin membranes (base on the left, tips on the right)
def ragged(w, h, start, seed, edge=0.035):
    """alpha that frays along the rays near the tip and softens at the two side edges"""
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    uu, vv = (xx + .5) / w, (yy + .5) / h
    r = np.random.default_rng(seed).random(h // 3 + 2)
    ray = np.interp(np.arange(h), np.arange(len(r)) * 3, r)[:, None]
    a = np.clip((1 - uu - (1 - start) * ray * 0.6) / 0.03 + 0.5, 0, 1)
    a *= np.clip(vv / edge, 0, 1) * np.clip((1 - vv) / edge, 0, 1)
    return a

fw, fh = 512, 256
g3 = np.asarray(patch((450, 1100, 690, 1170)).resize((fw, fh), Image.LANCZOS)).astype(np.float32)
yy, xx = np.mgrid[0:fh, 0:fw].astype(np.float32); fu = (xx + .5) / fw
g3 = g3 * (1.0 + 0.12 * np.sin(yy * 0.9 + xx * 0.02))[..., None]
g3 = g3 * (1 - 0.35 * smooth(fu, 0.55, 1.0))[..., None] + np.array([226, 240, 244], np.float32) * (0.35 * smooth(fu, 0.55, 1.0))[..., None]
save(Image.fromarray(np.dstack([np.clip(g3, 0, 255), ragged(fw, fh, 0.9, 5) * 255]).astype(np.uint8), 'RGBA'), 'fin3.webp', 86)

fw, fh = 256, 128
yy, xx = np.mgrid[0:fh, 0:fw].astype(np.float32); fu, fv = (xx + .5) / fw, (yy + .5) / fh
ray = 0.86 + 0.14 * np.sin(fv * 58 + fu * 3)
col = np.array([150, 122, 64], np.float32)[None, None, :] * (1 - fu[..., None]) + np.array([222, 198, 128], np.float32)[None, None, :] * fu[..., None]
col = col * ray[..., None]
sp = tile(patch((928, 702, 990, 764)), fw, fh, 1.2)
col = col * (1 - (0.55 * (1 - smooth(fu, 0.0, 0.45)))[..., None]) + sp * (0.55 * (1 - smooth(fu, 0.0, 0.45)))[..., None]
save(Image.fromarray(np.dstack([np.clip(col, 0, 255), ragged(fw, fh, 0.92, 9) * 255]).astype(np.uint8), 'RGBA'), 'fin2.webp', 86)

# ---------------------------------------------------------------- poster art for the first paint
save(im.crop((0, 0, 1024, 1192)), 'hero.webp', 78)
strip = np.asarray(im.crop((30, 1188, 994, 1512))).astype(np.float32)
R, G, B = strip[..., 0], strip[..., 1], strip[..., 2]
lum = 0.299 * R + 0.587 * G + 0.114 * B
al = Image.fromarray((smooth(B, 118, 176) * smooth(lum, 150, 205) * 255).astype(np.uint8), 'L')
al2 = al.filter(ImageFilter.MaxFilter(3)).filter(ImageFilter.MinFilter(3))
core = al2.point(lambda v: 255 if v > 128 else 0).filter(ImageFilter.MinFilter(15)).filter(ImageFilter.MaxFilter(25))
al2 = ImageChops.multiply(al2, core)
logo = Image.merge('RGBA', (*Image.fromarray(strip.astype(np.uint8), 'RGB').split(), al2))
logo = logo.crop(al2.point(lambda v: 255 if v > 40 else 0).getbbox())
logo = logo.resize((880, round(logo.size[1] * 880 / logo.size[0])), Image.LANCZOS)
save(logo, 'logo.webp', 88)
print('done')
