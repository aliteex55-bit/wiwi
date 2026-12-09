"""Shared constants and drawing helpers for the book reel renderer."""
from functools import lru_cache
from pathlib import Path
import math

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = Path(__file__).resolve().parent.parent
ASSETS = ROOT / "assets"
BUILD = ROOT / "build"
OUT = ROOT / "output"
FONTS = ASSETS / "fonts"

W, H = 1080, 1920
FPS = 30

# palette
NAVY_DEEP = (5, 9, 17)
NAVY = (11, 21, 38)
SLATE = (28, 40, 58)
GOLD = (218, 178, 96)
GOLD_LIGHT = (248, 224, 158)
GOLD_DEEP = (168, 124, 52)
ICE = (238, 243, 249)
EMBER = (255, 128, 46)
CRIMSON = (150, 34, 30)
SWE_BLUE = (0, 106, 167)
SWE_YELLOW = (254, 204, 0)
NATO_BLUE = (52, 86, 132)

FONT_FILES = {
    "cinzel": "Cinzel-700.ttf",
    "cinzel600": "Cinzel-600.ttf",
    "cinzel400": "Cinzel-400.ttf",
    "cinzel900": "Cinzel-900.ttf",
    "corm": "Cormorant-600.ttf",
    "corm700": "Cormorant-700.ttf",
    "cormi": "CormorantItalic-600.ttf",
    "cormi500": "CormorantItalic-500.ttf",
    "garamond": "EBGaramond-600.ttf",
    "garamond700": "EBGaramond-700.ttf",
    "garamond500": "EBGaramond-500.ttf",
    "garamondi": "EBGaramondItalic-500.ttf",
}


@lru_cache(maxsize=256)
def font(key, size):
    return ImageFont.truetype(str(FONTS / FONT_FILES[key]), int(round(size)))


# ---------------------------------------------------------------- easing
def clamp(x, a=0.0, b=1.0):
    return a if x < a else b if x > b else x


def lerp(a, b, t):
    return a + (b - a) * t


def smooth(t):
    t = clamp(t)
    return t * t * (3 - 2 * t)


def ease_in_out(t):
    t = clamp(t)
    return 0.5 - 0.5 * math.cos(math.pi * t)


def ease_out(t, p=3):
    t = clamp(t)
    return 1 - (1 - t) ** p


def ease_in(t, p=2):
    t = clamp(t)
    return t ** p


def window(t, a, b, fin=0.5, fout=0.5):
    """Opacity envelope: 0 before a, ramps to 1 over fin, back to 0 at b."""
    if t < a or t > b:
        return 0.0
    v = 1.0
    if fin > 0:
        v = min(v, smooth((t - a) / fin))
    if fout > 0:
        v = min(v, smooth((b - t) / fout))
    return v


def progress(t, a, b):
    if b <= a:
        return 1.0 if t >= a else 0.0
    return clamp((t - a) / (b - a))


# ---------------------------------------------------------------- text
def _measure(text, f, tracking):
    if tracking == 0:
        bb = f.getbbox(text)
        return bb[2], f.getmetrics()
    w = 0.0
    for i, ch in enumerate(text):
        w += f.getlength(ch) + (tracking if i < len(text) - 1 else 0)
    return w, f.getmetrics()


@lru_cache(maxsize=2048)
def text_layer(text, fkey, size, color=ICE, tracking=0.0, gradient=None,
               glow=0, glow_color=None, glow_alpha=0.6, shadow=0, shadow_alpha=0.7, pad=None):
    """Render one line of text to a tight RGBA layer.
    tracking: extra px between characters. gradient: (top_rgb, bottom_rgb).
    glow: blur radius of a coloured halo. shadow: blur radius of a dark drop shadow."""
    f = font(fkey, size)
    tw, (asc, desc) = _measure(text, f, tracking)
    margin = int(max(glow, shadow) * 3 + 8) if pad is None else pad
    w = int(math.ceil(tw)) + 2 * margin
    h = asc + desc + 2 * margin
    mask = Image.new("L", (w, h), 0)
    d = ImageDraw.Draw(mask)
    if tracking == 0:
        d.text((margin, margin), text, font=f, fill=255)
    else:
        x = float(margin)
        for ch in text:
            d.text((x, margin), ch, font=f, fill=255)
            x += f.getlength(ch) + tracking
    if gradient:
        top, bot = gradient
        g = np.linspace(0, 1, h)[:, None, None]
        col = (np.array(top)[None, None, :] * (1 - g) + np.array(bot)[None, None, :] * g)
        col = np.broadcast_to(col, (h, w, 3)).astype(np.uint8)
        fill = Image.fromarray(col, "RGB").convert("RGBA")
    else:
        fill = Image.new("RGBA", (w, h), tuple(color) + (255,))
    fill.putalpha(mask)
    out = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    if shadow:
        sh = mask.filter(ImageFilter.GaussianBlur(shadow))
        sh = sh.point(lambda v: int(v * shadow_alpha))
        sl = Image.new("RGBA", (w, h), (0, 0, 0, 255))
        sl.putalpha(sh)
        out = Image.alpha_composite(out, sl.transform(sl.size, Image.AFFINE, (1, 0, 0, 0, 1, -max(2, shadow // 3))))
    if glow:
        gl = mask.filter(ImageFilter.GaussianBlur(glow))
        gl = gl.point(lambda v: int(min(255, v * glow_alpha * 1.6)))
        gc = glow_color or (color if not gradient else gradient[0])
        g2 = Image.new("RGBA", (w, h), tuple(gc) + (255,))
        g2.putalpha(gl)
        out = Image.alpha_composite(out, g2)
    out = Image.alpha_composite(out, fill)
    return out


def with_alpha(layer, a):
    if a >= 0.999:
        return layer
    if a <= 0.001:
        return None
    l2 = layer.copy()
    al = l2.getchannel("A").point(lambda v: int(v * a))
    l2.putalpha(al)
    return l2


def paste(frame, layer, cx, cy, alpha=1.0, scale=1.0, anchor="c"):
    """Alpha-composite layer onto RGBA frame, centred (anchor c) or by corner, clipped."""
    if layer is None or alpha <= 0.001:
        return
    if abs(scale - 1.0) > 1e-3:
        nw, nh = max(1, int(layer.width * scale)), max(1, int(layer.height * scale))
        layer = layer.resize((nw, nh), Image.BICUBIC)
    layer = with_alpha(layer, alpha)
    if layer is None:
        return
    if anchor == "c":
        x, y = int(round(cx - layer.width / 2)), int(round(cy - layer.height / 2))
    elif anchor == "tl":
        x, y = int(round(cx)), int(round(cy))
    elif anchor == "l":  # left-centre
        x, y = int(round(cx)), int(round(cy - layer.height / 2))
    else:
        raise ValueError(anchor)
    fw, fh = frame.size
    x0, y0 = max(0, x), max(0, y)
    x1, y1 = min(fw, x + layer.width), min(fh, y + layer.height)
    if x1 <= x0 or y1 <= y0:
        return
    crop = layer.crop((x0 - x, y0 - y, x1 - x, y1 - y))
    frame.alpha_composite(crop, dest=(x0, y0))


def ornament_rule(width, color=GOLD, thickness=2, diamond=9, alpha=1.0):
    """Thin horizontal rule with a small diamond in the centre."""
    h = diamond * 2 + 6
    im = Image.new("RGBA", (width, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    cy = h // 2
    gap = diamond + 8
    for x0, x1 in ((0, width // 2 - gap), (width // 2 + gap, width)):
        # fade toward the ends
        for x in range(x0, x1):
            edge = min(x - x0, x1 - x) if x0 == 0 else min(x - x0, x1 - x)
            fall = (x / (width / 2 - gap)) if x0 == 0 else ((width - x) / (width / 2 - gap))
            a = int(255 * alpha * clamp(fall * 1.6))
            d.line([(x, cy - thickness // 2), (x, cy + (thickness - 1) // 2)], fill=tuple(color) + (a,))
    c = width // 2
    d.polygon([(c, cy - diamond), (c + diamond, cy), (c, cy + diamond), (c - diamond, cy)],
              fill=tuple(color) + (int(255 * alpha),))
    return im


def to_rgba(arr):
    return Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), "RGB").convert("RGBA")


def radial_mask(w, h, cx, cy, rx, ry, power=2.0):
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    d = np.sqrt(((xx - cx) / rx) ** 2 + ((yy - cy) / ry) ** 2)
    return np.clip(1 - d, 0, 1) ** power
