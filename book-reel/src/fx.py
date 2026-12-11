"""Atmosphere: snow in depth (continuous wind; far flakes behind a still's foreground, near ones as bokeh),
embers, fog, vignette, paintings."""
from functools import lru_cache
import math

import numpy as np
from PIL import Image, ImageEnhance, ImageFilter

from common import ASSETS, H, W, FPS, clamp, lerp


# ---------------------------------------------------------------- paintings
def load_painting(name, scale=2.0, grade="cold"):
    im = Image.open(ASSETS / "images" / name).convert("RGB")
    if scale != 1.0:
        im = im.resize((int(im.width * scale), int(im.height * scale)), Image.LANCZOS)
        im = im.filter(ImageFilter.UnsharpMask(radius=2.2, percent=55, threshold=2))
    a = np.asarray(im).astype(np.float32) / 255.0
    if grade == "cold":
        lum = a @ np.array([0.299, 0.587, 0.114], dtype=np.float32)
        a = lum[..., None] * 0.14 + a * 0.86            # slight desaturation
        a = a * np.array([0.97, 1.0, 1.05], dtype=np.float32)  # cool tint
        a = np.clip((a - 0.5) * 1.06 + 0.49, 0, 1)        # gentle contrast, a touch darker
    return Image.fromarray((np.clip(a, 0, 1) * 255).astype(np.uint8), "RGB")


def ken_burns(img, cx, cy, vh):
    """View of img centred at (cx, cy) source px, view height vh source px, 9:16."""
    vw = vh * W / H
    vh = min(vh, img.height)
    vw = vh * W / H
    if vw > img.width:
        vw = img.width
        vh = vw * H / W
    cx = clamp(cx, vw / 2, img.width - vw / 2)
    cy = clamp(cy, vh / 2, img.height - vh / 2)
    sx, sy = vw / W, vh / H
    return img.transform((W, H), Image.AFFINE, (sx, 0, cx - vw / 2, 0, sy, cy - vh / 2),
                         resample=Image.BICUBIC)


def grade_array(arr, sat=1.0, bright=1.0, tint=(1, 1, 1), contrast=1.0):
    a = arr.astype(np.float32)
    if sat != 1.0:
        lum = a @ np.array([0.299, 0.587, 0.114], dtype=np.float32)
        a = lum[..., None] + (a - lum[..., None]) * sat
    if contrast != 1.0:
        a = (a - 128) * contrast + 128
    a = a * bright * np.array(tint, dtype=np.float32)
    return a


# ---------------------------------------------------------------- vignette / fog
@lru_cache(maxsize=1)
def vignette_map(strength=0.42):
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    dx = (xx - W / 2) / (W * 0.62)
    dy = (yy - H / 2) / (H * 0.60)
    d = np.sqrt(dx * dx + dy * dy)
    v = 1 - strength * np.clip(d - 0.35, 0, 1) ** 1.6
    return v[..., None].astype(np.float32)


@lru_cache(maxsize=1)
def caption_band():
    """Dark gradient behind the caption zone so text stays legible on bright snow."""
    y = np.arange(H, dtype=np.float32)
    c = 1390.0
    g = np.exp(-((y - c) / 230.0) ** 2) * 0.62
    return (1 - g)[:, None, None].astype(np.float32)


@lru_cache(maxsize=1)
def fog_texture(n=1024, seed=7):
    """Periodic fractal noise (tileable) via random-phase power-law spectrum."""
    rng = np.random.default_rng(seed)
    fx = np.fft.fftfreq(n)[:, None]
    fy = np.fft.rfftfreq(n)[None, :]
    f = np.sqrt(fx * fx + fy * fy)
    f[0, 0] = 1
    amp = 1 / f ** 1.6
    amp[0, 0] = 0
    amp[f > 0.08] *= np.exp(-(f[f > 0.08] - 0.08) * 40)
    spec = amp * np.exp(2j * np.pi * rng.random(amp.shape))
    tex = np.fft.irfft2(spec, s=(n, n))
    tex = (tex - tex.min()) / (tex.max() - tex.min())
    return tex.astype(np.float32)


def fog_layer(t, speed=(14.0, -4.0), scale=2.2, seed_off=(0, 0)):
    """Fog density in [0,1] for the frame at time t (drifting, tileable)."""
    tex = fog_texture()
    n = tex.shape[0]
    ys = np.floor(np.arange(H) / scale + seed_off[1] + t * speed[1]).astype(np.int64) % n
    xs = np.floor(np.arange(W) / scale + seed_off[0] + t * speed[0]).astype(np.int64) % n
    return tex[ys[:, None], xs[None, :]]


# ---------------------------------------------------------------- weather / snow
class Weather:
    """Keyframed snow parameters; positions integrate wind/speed so changes are smooth.
    keys: list of (t, density 0..1, wind px/s, fall speed multiplier)."""

    def __init__(self, keys, duration):
        self.keys = sorted(keys)
        self.n = int(duration * FPS) + 2
        ts = np.arange(self.n) / FPS
        self.density = np.interp(ts, [k[0] for k in self.keys], [k[1] for k in self.keys])
        self.wind = np.interp(ts, [k[0] for k in self.keys], [k[2] for k in self.keys])
        self.speed = np.interp(ts, [k[0] for k in self.keys], [k[3] for k in self.keys])
        self.X = np.cumsum(self.wind) / FPS
        self.Y = np.cumsum(self.speed) / FPS

    def at(self, t):
        i = int(clamp(t * FPS, 0, self.n - 1))
        return self.density[i], self.wind[i], self.speed[i], self.X[i], self.Y[i]


SNOW_N = 520
_rng = np.random.default_rng(2026)
SNOW = {
    "x0": _rng.random(SNOW_N) * (W + 80),
    "y0": _rng.random(SNOW_N) * (H + 80),
    "d": _rng.random(SNOW_N) ** 1.7,  # most flakes far away
    "r": _rng.random(SNOW_N),
    "ph": _rng.random(SNOW_N) * 6.283,
    "sw": 0.25 + _rng.random(SNOW_N) * 0.6,
}


SNOW_SPLIT = 0.42   # flakes with depth d below this are "far": they fall behind the foreground of a still
SNOW_BOKEH = 0.88   # flakes nearer than this are out of focus: large soft discs


@lru_cache(maxsize=4096)
def flake_sprite(size_q, blur_q, alpha_q, length_q=0, angle_q=0, disc=False):
    """Soft snow flake; optionally motion-streaked along an angle. disc: an out-of-focus flake close to the
    lens, a flat disc of diameter size_q px with a soft rim instead of a Gaussian dot."""
    r = size_q / 2.0
    blur = blur_q / 2.0
    L = length_q * 2
    pad = int(r + blur * 3 + L + 3)
    s = 2 * pad + 1
    yy, xx = np.mgrid[0:s, 0:s].astype(np.float32) - pad
    if L > 0:
        ang = math.radians(angle_q * 7.5)
        ux, uy = math.cos(ang), math.sin(ang)
        proj = xx * ux + yy * uy
        proj = np.clip(proj, -L / 2, L / 2)
        dx = xx - proj * ux
        dy = yy - proj * uy
        dist = np.sqrt(dx * dx + dy * dy)
    else:
        dist = np.sqrt(xx * xx + yy * yy)
    sig = max(0.6, r * 0.55 + blur)
    if disc:
        edge = max(1.5, 0.3 * r)
        a = np.clip((r - dist) / edge + 0.5, 0, 1)
        a = a * a * (3 - 2 * a) * (0.82 + 0.18 * np.clip(dist / r, 0, 1) ** 2)    # slightly brighter rim
    else:
        a = np.exp(-(dist ** 2) / (2 * sig * sig))
    if L > 0:
        a *= 1.0 / (1 + L / (3 * max(r, 1)))  # streaks are fainter
    a = np.clip(a * alpha_q / 20.0, 0, 1)
    rgba = np.zeros((s, s, 4), np.uint8)
    rgba[..., 0] = 240
    rgba[..., 1] = 245
    rgba[..., 2] = 252
    rgba[..., 3] = (a * 255).astype(np.uint8)
    return Image.fromarray(rgba, "RGBA")


def draw_snow(frame, t, weather, extra_density=0.0, layer="all", matte=None, bokeh=1.0):
    """Snow in depth. layer "far": the distant flakes, hidden where matte (float32 (H, W), the foreground of the
    still underneath) covers them; "near": the flakes in front of everything, the nearest ones as large soft
    bokeh discs; "all": both. bokeh scales the opacity of those discs (0: none; Scene.bokeh, for close faces)."""
    dens, wind, speed, X, Y = weather.at(t)
    dens = clamp(dens + extra_density, 0, 1.0)
    if dens <= 0.005:
        return
    S = SNOW
    d = S["d"]
    vis = S["r"] < dens
    if layer == "far":
        vis = vis & (d < SNOW_SPLIT)
    elif layer == "near":
        vis = vis & (d >= SNOW_SPLIT)
    if not vis.any():
        return
    fall = (38 + 150 * d) * (0.6 + 0.4 * d)
    windk = 0.45 + 0.9 * d
    sway = (6 + 18 * d) * np.sin(t * S["sw"] * 2.2 + S["ph"])
    x = (S["x0"] + X * windk + sway) % (W + 80) - 40
    y = (S["y0"] + Y * fall) % (H + 80) - 40
    vx = wind * windk
    vy = speed * fall
    vlen = np.sqrt(vx * vx + vy * vy) / FPS * 0.9  # px moved during shutter
    ang = (np.degrees(np.arctan2(vy, vx)) % 180)
    size = 1.6 + 7.0 * d ** 2
    blur = np.where(d > 0.72, (d - 0.72) * 9, 0.0)
    alpha = (0.30 + 0.62 * d) * np.clip((dens - S["r"]) * 12, 0, 1)
    bok = np.clip((d - SNOW_BOKEH) / (1 - SNOW_BOKEH), 0, 1)        # 0..1 over the few nearest flakes
    alpha = alpha * (1 - 0.74 * np.minimum(bok * 4, 1))             # a defocused flake spreads its light
    if bokeh != 1.0:
        alpha = np.where(bok > 0, alpha * bokeh, alpha)
    if matte is not None and layer != "near":                       # far flakes fall behind the foreground
        hid = matte[np.clip(y, 0, H - 1).astype(int), np.clip(x, 0, W - 1).astype(int)]
        alpha = np.where(d < SNOW_SPLIT, alpha * (1 - hid), alpha)
    for i in np.nonzero(vis)[0]:
        Lq = int(vlen[i] / 2) if vlen[i] > 3 else 0
        if alpha[i] < 0.025:
            continue
        if bok[i] > 0:
            spr = flake_sprite(int(7 + 15 * bok[i]) * 2, 0, int(alpha[i] * 40) / 2,
                               min(Lq, 18), int(ang[i] / 7.5) if Lq else 0, True)
        else:
            spr = flake_sprite(int(size[i] * 2) / 1, int(blur[i] * 2), int(alpha[i] * 20),
                               min(Lq, 18), int(ang[i] / 7.5) if Lq else 0)
        px = int(x[i] - spr.width / 2)
        py = int(y[i] - spr.height / 2)
        if px < -spr.width or py < -spr.height or px >= W or py >= H:
            continue
        if px < 0 or py < 0 or px + spr.width > W or py + spr.height > H:
            cx0, cy0 = max(0, -px), max(0, -py)
            cx1, cy1 = min(spr.width, W - px), min(spr.height, H - py)
            if cx1 <= cx0 or cy1 <= cy0:
                continue
            frame.alpha_composite(spr.crop((cx0, cy0, cx1, cy1)), dest=(px + cx0, py + cy0))
        else:
            frame.alpha_composite(spr, dest=(px, py))


# ---------------------------------------------------------------- embers
EMB_N = 150
_r2 = np.random.default_rng(1709)
EMB = {
    "x0": _r2.random(EMB_N) * W,
    "y0": _r2.random(EMB_N) * (H + 200),
    "d": _r2.random(EMB_N) ** 1.5,
    "ph": _r2.random(EMB_N) * 6.283,
    "f": 1.5 + _r2.random(EMB_N) * 4,
}


@lru_cache(maxsize=64)
def ember_sprite(size_q, heat_q):
    r = size_q / 2.0
    pad = int(r * 5 + 4)
    s = 2 * pad + 1
    yy, xx = np.mgrid[0:s, 0:s].astype(np.float32) - pad
    dist = np.sqrt(xx * xx + yy * yy)
    core = np.exp(-(dist ** 2) / (2 * (r * 0.6) ** 2))
    halo = np.exp(-(dist ** 2) / (2 * (r * 2.6) ** 2)) * 0.45
    a = np.clip(core + halo, 0, 1)
    heat = heat_q / 10.0
    col = np.array([255, 120 + 110 * heat, 40 + 120 * heat * heat])
    rgba = np.zeros((s, s, 4), np.uint8)
    rgba[..., :3] = col.astype(np.uint8)
    rgba[..., 3] = (a * 255).astype(np.uint8)
    return Image.fromarray(rgba, "RGBA")


def draw_embers(frame, t, amount=1.0):
    if amount <= 0.01:
        return
    E = EMB
    n = int(EMB_N * clamp(amount))
    d = E["d"][:n]
    rise = 40 + 160 * d
    y = (E["y0"][:n] - t * rise) % (H + 200) - 100
    x = E["x0"][:n] + 30 * np.sin(t * 0.7 + E["ph"][:n]) + 12 * np.sin(t * 2.3 + E["ph"][:n] * 2)
    flick = 0.55 + 0.45 * np.sin(t * E["f"][:n] + E["ph"][:n])
    for i in range(n):
        size = 1.5 + 4.5 * d[i]
        heat = int(clamp(flick[i]) * 10)
        spr = ember_sprite(int(size * 2), heat)
        a = (0.25 + 0.75 * d[i]) * flick[i] * clamp(amount * 1.5)
        # fade near the top
        a *= clamp(y[i] / (H * 0.35))
        if a < 0.03:
            continue
        spr2 = spr.copy()
        spr2.putalpha(spr.getchannel("A").point(lambda v, a=a: int(v * a)))
        px, py = int(x[i] - spr.width / 2), int(y[i] - spr.height / 2)
        if px < 0 or py < 0 or px + spr.width > W or py + spr.height > H:
            continue
        frame.alpha_composite(spr2, dest=(px, py))
