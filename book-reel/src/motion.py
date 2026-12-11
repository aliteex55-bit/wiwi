"""Motion layers for the stills: cinemagraph-style movement (water, smoke, clouds, flames, flags) inside masked
regions of a picture, locked to the depth camera.

depthfx.shoot() maps every output pixel to a position in the picture (fx, fy on the foreground layer, bx, by on the
background plate). Motion is made in PICTURE space: inside a mask those sampling positions are displaced before the
picture is sampled again, and procedural layers (billowing smoke) are drawn at the same positions. So everything
moves with the parallax camera, and what lies outside the masks is exactly the old picture.

A PaintingScene opts in with `animate=[dict(kind=..., mask=..., ...), ...]` (default: none, the old code path,
bit-identical). Every effect is a pure function of the output time T, so segments render in parallel.

Units: positions and lengths in KEY-FRAME px (the units of PaintingScene k0/k1 = render px / 2), speeds in key px
per second, periods in seconds. Masks: greyscale PNGs aligned with the stored picture, assets/motion/<key>_<name>.png
(any size, white = 1), rebuilt from the recipes in src/motion_masks.py.

Common parameters of every effect
    mask     region where it acts (soft edge: the motion fades out over it)
    hold     mask name or list of names of things in front that must never move (boat, palms, a pole): they stay
             exactly as they are and the motion is filled in behind them (union over all effects of the scene)
    layers   "both" (default), "fg" or "bg": which depth layer is displaced (the other stays still)
    seed     any value: another noise pattern for effects that share a mask and kind (default: none)
    matte    True: the foreground matte moves with the displacement (a flag whose outline waves over the sky)

kinds
  water_ripple   still or slow water: wind ripples that travel over a mirror surface. Reflections stay where they are
                 and wobble, the ripples move (that is how a river looks: its texture is its reflection).
                 horizon=y of the water's vanishing line, scale=ripple wavelength at the picture bottom, amp=wobble
                 (px at the bottom), drift=(vx, vy) ripple travel at the bottom, squash=foreshortening at the
                 bottom (3: ripples 3x wider than tall), aspect=crest length / wavelength, shimmer=brightness of the
                 slopes (0.04), chop=share of a second, finer ripple set (0.5), bottom=y where scale/amp/drift hold
                 (default the picture's bottom)
  water_flow     moving water whose texture travels (rapids, waves, foam, wakes): Eulerian flow loop. flow=(vx, vy)
                 or field=<mask name of an RGB flow PNG: R, G = 128 + 127 * v / vmax, B = mask>, vmax=, period=,
                 horizon= (speed and size shrink with distance), plus optional ripple=dict(water_ripple params)
  sky_drift      clouds sliding with the same flow loop: flow=(vx, vy), period=
  smoke_drift    a plume that rises and churns: flow loop along flow=(vx, vy) (up = negative vy), spread= (sideways
  steam          growth rate 1/s away from axis=x), turb= / turb_scale= / turb_speed= (swirl of a curl-noise field
                 carried with the smoke), period=; billow=dict(source=(x, y), height=, width=(w0, w1), rise=, opacity=,
                 scale=, color=None (from the picture), depth="behind" | "front", lean=, core=0 (0..1: a continuous
                 column near the source), masked=False (True: drawn only inside the mask)) adds a procedural plume
                 of advected fractal noise that grows out of source and fades
  plume          that procedural plume alone, its parameters given in the effect (chimney smoke, steam over a pot)
  mist           drifting mist, haze or blowing snow drawn over the picture (no pixel moves): flow=(vx, vy), scale=
                 (puff size), stretch= (elongation along x), opacity=, cover= (0..1 misty share), soft=, evolve=
                 (rate of change of shape), color=None (the brighter quarter of the picture in the mask), horizon= /
                 bottom= (a ground plane: puffs shrink and slow down toward the horizon, and fade before they alias)
  fire_flicker   lamps, windows, candles, fires: brightness modulated by smooth noise, each blob of the mask on its own
  light_flicker  phase; amp= (share of brightness), rate= (Hz), floor=, bloom= (glow gain), color= (glow colour; None:
                 the lamps' own colour), dance= (px of rising heat shimmer, fires only), sync= (0..1 shared flicker)
  flag_wave      travelling waves across a flag or cloth: pole=((x0, y0), (x1, y1)) the hoist edge, fly=(dx, dy)
  cloth_sway     direction from pole to fly end, length=, wavelength=, speed= (px/s of the waves), amp=, grow=
                 (exponent of the amplitude's growth away from the pole), shade= (fold shading)
"""
from functools import lru_cache
import math
import os
import sys
import zlib

import cv2
import numpy as np
from PIL import Image

sys.path.insert(0, os.path.dirname(__file__))
from common import ASSETS, H, W  # noqa: E402

MOTION = ASSETS / "motion"
U = 2.0                         # render px per key-frame px
R = 2                           # motion fields are computed at 1/R of the output size (they are smooth)
LOOP_KINDS = ("water_flow", "sky_drift", "smoke_drift", "steam")


# ---------------------------------------------------------------- noise textures (tileable, built once)
@lru_cache(maxsize=None)
def noise_tex(kind, n=512, seed=1):
    """Periodic noise with its exact gradient: float32 (n, n, 3) = (h, dh/dx, dh/dy), h with unit std, the gradient
    in units of h per texture px. kind "ripple": a band around a wavelength of n/16 px (wind ripples);
    "fbm": power-law fractal noise from n/4 down to ~4 px (swirl, flames); "smoke": steeper, n/3 down to ~15 px
    (billows); "soft": smooth, n/4 and larger (phases, warps)."""
    rng = np.random.default_rng(seed + 1000 * ["ripple", "fbm", "soft", "smoke"].index(kind))
    kx = np.fft.fftfreq(n)[None, :]
    ky = np.fft.fftfreq(n)[:, None]
    f = np.sqrt(kx * kx + ky * ky)
    f[0, 0] = 1.0
    if kind == "ripple":
        f0 = 1.0 / 16
        amp = np.exp(-0.5 * (np.log(f / f0) / 0.35) ** 2)
    elif kind == "fbm":
        amp = f ** -1.4 * np.exp(-(f / 0.12) ** 2) * (1 - np.exp(-(f / (2.0 / n)) ** 2))
    elif kind == "smoke":
        amp = f ** -1.8 * np.exp(-(f / 0.04) ** 2) * (1 - np.exp(-(f / (3.0 / n)) ** 2))
    else:
        amp = f ** -1.0 * np.exp(-(f / (4.0 / n)) ** 2)
    amp[0, 0] = 0.0
    spec = amp * np.exp(2j * np.pi * rng.random((n, n)))
    h = np.fft.ifft2(spec).real
    hx = np.fft.ifft2(spec * 2j * np.pi * kx).real
    hy = np.fft.ifft2(spec * 2j * np.pi * ky).real
    s = h.std()
    return np.ascontiguousarray(np.stack([h / s, hx / s, hy / s], -1).astype(np.float32))


def sample(tex, u, v):
    """Bilinear lookup of a tileable texture at texture px (u, v) (any range)."""
    n = tex.shape[0]
    u = np.mod(u, n, dtype=np.float32)
    v = np.mod(v, n, dtype=np.float32)
    return cv2.remap(tex, u, v, cv2.INTER_LINEAR, borderMode=cv2.BORDER_WRAP)


def smooth_noise(T, seed, rate):
    """Smooth 1D noise in about -1..1 at time T: a few incommensurate sines with hashed phases (pure function)."""
    r = np.random.default_rng(seed)
    fr = rate * np.array([0.47, 0.91, 1.73, 3.1])
    ph = r.random(4) * 2 * np.pi
    w = np.array([0.45, 0.3, 0.17, 0.08])
    return float((w * np.sin(2 * np.pi * fr * T + ph)).sum() / 0.62)


# ---------------------------------------------------------------- masks
def mask_path(key, name):
    return MOTION / f"{key}_{name}.png"


_M = {}


def load_mask(key, name, size):
    """Mask at picture size (W, H) as float32 0..1 (a missing file is an error: masks belong to the shot)."""
    k = (key, name, size)
    if k not in _M:
        p = mask_path(key, name)
        m = Image.open(p).convert("L")
        if m.size != size:
            m = m.resize(size, Image.BICUBIC)
        _M[k] = np.asarray(m, np.float32) / 255.0
    return _M[k]


def load_flow(key, name, size, vmax):
    """RGB flow PNG -> (vx, vy, m) at picture size, v in key px/s."""
    im = Image.open(mask_path(key, name)).convert("RGB")
    if im.size != size:
        im = im.resize(size, Image.BICUBIC)
    a = np.asarray(im, np.float32)
    return (a[..., 0] - 128) / 127 * vmax, (a[..., 1] - 128) / 127 * vmax, a[..., 2] / 255.0


def _fill(img, hole):
    """Paint img (uint8 RGB) where hole (bool) by spreading the colours around it (normalised convolution at half
    size, coarse to fine): what moving water or smoke shows when it slides out from behind a held object."""
    h, w = hole.shape
    if h * w > 12e6:            # a big photo with a small held thing (the corvette): fill only around it, the
        ys, xs = np.nonzero(hole)   # picture far away has no weight (the margin is 4 times the widest blur)
        if len(ys) and (np.ptp(ys) + 1) * (np.ptp(xs) + 1) < 0.25 * h * w:
            y0, y1 = max(0, ys.min() - 800), min(h, ys.max() + 801)
            x0, x1 = max(0, xs.min() - 800), min(w, xs.max() + 801)
            res = img.copy()
            res[y0:y1, x0:x1] = _fill(np.ascontiguousarray(img[y0:y1, x0:x1]), hole[y0:y1, x0:x1])
            return res
    sm = cv2.resize(img, (w // 2, h // 2), interpolation=cv2.INTER_AREA).astype(np.float32)
    ok = cv2.resize((~hole).astype(np.float32), (w // 2, h // 2), interpolation=cv2.INTER_AREA)
    ok = (ok > 0.999).astype(np.float32)
    out = np.empty_like(sm)
    for c in range(3):
        out[..., c] = _fill_ch(sm[..., c], ok)
    big = cv2.resize(out, (w, h), interpolation=cv2.INTER_LINEAR)
    res = img.copy()
    res[hole] = np.clip(big[hole] + 0.5, 0, 255).astype(np.uint8)
    return res


def _fill_ch(val, ok):
    out = np.full(val.shape, float((val * ok).sum() / max(ok.sum(), 1.0)), np.float32)
    for s in (96, 32, 10, 3, 1.2):
        den = cv2.GaussianBlur(ok, (0, 0), s)
        est = cv2.GaussianBlur(val * ok, (0, 0), s) / np.maximum(den, 1e-6)
        wgt = np.clip(den / 0.05, 0, 1)
        out = out * (1 - wgt) + est * wgt
    return np.where(ok > 0, val, out)


# ---------------------------------------------------------------- effects
class Effect:
    loop = False

    def __init__(self, motion, spec):
        self.m, self.spec = motion, dict(spec)
        self.seed = zlib.crc32(f"{motion.key}{spec.get('mask')}{spec['kind']}{spec.get('seed', '')}".encode()) & 0xFFFF
        self.region = motion.mask(spec["mask"])
        self.layers = spec.get("layers", "both")
        self.r4 = cv2.resize(self.region, motion.quarter, interpolation=cv2.INTER_AREA)

    def p(self, name, default=None):
        return self.spec.get(name, default)

    # per frame, on the 1/R grid of one layer: x, y = picture px (render size)
    def disp(self, x, y, T, reg):
        return None

    def vel(self, x, y, reg):
        return None

    def shade(self, x, y, T, reg):
        return None

    def layer(self, x, y, T):
        return None

    def light(self, out, shot, T):
        return None


def _persp(y, horizon, bottom):
    """Perspective factor of a ground or water plane: 1 at row `bottom`, 0 at the horizon (render px)."""
    return np.clip((y - horizon) / max(bottom - horizon, 1.0), 1e-3, None)


class Ripple(Effect):
    """Travelling wind ripples on a reflecting surface (see the module docstring)."""

    def __init__(self, motion, spec):
        super().__init__(motion, spec)
        Hi = motion.size[1]
        self.yh = self.p("horizon", 0) * U
        self.yb = self.p("bottom", Hi / U) * U
        self.lam = self.p("scale", 40) * U                 # render px per ripple wavelength at the bottom
        self.amp = self.p("amp", 2.0) * U
        self.squash = self.p("squash", 3.0)
        self.aspect = self.p("aspect", 2.5)
        self.drift = np.array(self.p("drift", (-10.0, 0.0)), np.float64) * U
        self.chop = self.p("chop", 0.5)
        self.shimmer = self.p("shimmer", 0.04)
        self.xc = motion.size[0] / 2

    def _field(self, x, y, T):
        """-> (gx, gz, s, fade): normalised slope across / along the view, perspective factor and the fade that
        keeps ripples smaller than ~2 output px from aliasing."""
        s = _persp(y, self.yh, self.yb)
        K = self.squash * (self.yb - self.yh) / self.lam        # plane units (wavelengths) along the view
        X = (x - self.xc) / (s * self.lam * self.aspect)       # wavelengths across, crests stretched by aspect
        Z = K / s
        tex = noise_tex("ripple")
        n = tex.shape[0]
        lt = n / 16.0                                           # texture px per wavelength
        dX = self.drift[0] / (self.lam * self.aspect) * T
        dZ = -self.drift[1] * self.squash / self.lam * T
        a = sample(tex, (X - dX) * lt, (Z - dZ) * lt + 37.0)
        gx, gz = a[..., 1] * (lt / (2 * np.pi)), a[..., 2] * (lt / (2 * np.pi))
        if self.chop > 0:                                       # finer set, another heading and speed: the
            c, sn = math.cos(0.5), math.sin(0.5)                # pattern changes as it travels
            X2, Z2 = (X * c - Z * sn) * 2.1, (X * sn + Z * c) * 2.1
            dX2, dZ2 = 2.1 * 0.6 * (dX * c - dZ * sn), 2.1 * 0.6 * (dX * sn + dZ * c)
            b = sample(tex, (X2 - dX2) * lt + 151.0, (Z2 - dZ2) * lt + 91.0)
            gx2 = (b[..., 1] * c + b[..., 2] * sn) * (lt / (2 * np.pi)) / 2.1
            gz2 = (-b[..., 1] * sn + b[..., 2] * c) * (lt / (2 * np.pi)) / 2.1
            gx, gz = gx + self.chop * gx2 * 2.1, gz + self.chop * gz2 * 2.1
        # wavelength on screen along the view: lam * s^2 / squash render px; fade it out below ~5 output px
        scr = self.lam * s * s / self.squash * self.m.zoom
        fade = np.clip((scr - 3.0) / 6.0, 0, 1)
        return gx * 0.7, gz * 0.7, s, fade

    def disp(self, x, y, T, reg):
        gx, gz, s, fade = self._field(x, y, T)
        k = self.amp * s * fade * reg
        self._cache = (gz, s, fade)
        return gx * k * 0.6, gz * k

    def shade(self, x, y, T, reg):
        gz, s, fade = self._cache
        return np.clip(gz, -2.5, 2.5) * (self.shimmer * fade * reg)


class FlowLoop(Effect):
    """Texture carried along a velocity field, looped by two cross-faded phases (water_flow, sky_drift,
    smoke_drift, steam)."""
    loop = True

    def __init__(self, motion, spec):
        super().__init__(motion, spec)
        self.period = self.p("period", 4.0)
        self.yh = self.p("horizon", None)
        self.yb = self.p("bottom", motion.size[1] / U) * U
        if self.p("field"):
            vx, vy, mm = load_flow(motion.key, self.p("field"), motion.size, self.p("vmax", 20.0))
            q = motion.quarter
            self.vfield = np.ascontiguousarray(np.stack([cv2.resize(vx * U, q, interpolation=cv2.INTER_AREA),
                                                         cv2.resize(vy * U, q, interpolation=cv2.INTER_AREA)], -1))
        else:
            self.vfield = None
        self.flow = np.array(self.p("flow", (0.0, 0.0)), np.float32) * U
        self.spread = self.p("spread", 0.0)
        self.axis = self.p("axis", motion.size[0] / (2 * U)) * U
        self.turb = self.p("turb", 0.0) * U
        self.turb_scale = self.p("turb_scale", 60.0) * U
        self.turb_speed = self.p("turb_speed", 0.15)
        rip = self.p("ripple")
        self.ripple = Ripple(motion, dict(rip, kind="water_ripple", mask=spec["mask"])) if rip else None
        b = self.p("billow")
        self.billow = Billow(motion, b, self) if b else None

    def vel(self, x, y, reg):
        if self.vfield is not None:
            q = self.m.quarter
            v = cv2.remap(self.vfield, x * (q[0] / self.m.size[0]) - 0.5, y * (q[1] / self.m.size[1]) - 0.5,
                          cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
            vx, vy = v[..., 0], v[..., 1]
        else:
            vx = np.full(x.shape, self.flow[0], np.float32)
            vy = np.full(x.shape, self.flow[1], np.float32)
        if self.spread:
            vx = vx + self.spread * (x - self.axis)
        if self.yh is not None:
            s = _persp(y, self.yh * U, self.yb)
            vx, vy = vx * s, vy * s
        return vx * reg, vy * reg

    def disp(self, x, y, T, reg):
        dx = dy = None
        if self.turb > 0:
            # swirl: a divergence-free (curl) field, carried up with the smoke and slowly changing its shape
            tex = noise_tex("fbm", seed=self.seed % 97)
            n = tex.shape[0]
            k = n / 4.0 / self.turb_scale                       # texture px per render px
            fx_, fy_ = self.flow
            u = (x - fx_ * T * 0.8) * k
            v = (y - fy_ * T * 0.8) * k
            a = sample(tex, u + T * self.turb_speed * n * 0.05, v)
            b = sample(tex, u * 1.9 + 211.0, v * 1.9 - T * self.turb_speed * n * 0.08)
            dx = (a[..., 2] + 0.5 * b[..., 2]) * (self.turb * reg / (k * n / 4.0 / 2.6))
            dy = -(a[..., 1] + 0.5 * b[..., 1]) * (self.turb * reg / (k * n / 4.0 / 2.6))
        if self.ripple is not None:
            rx, ry = self.ripple.disp(x, y, T, reg)
            dx = rx if dx is None else dx + rx
            dy = ry if dy is None else dy + ry
        return None if dx is None else (dx, dy)

    def shade(self, x, y, T, reg):
        return self.ripple.shade(x, y, T, reg) if self.ripple is not None else None

    def layer(self, x, y, T):
        return self.billow.layer(x, y, T) if self.billow is not None else None


class Billow:
    """Procedural plume: advected fractal noise inside an envelope rising from a source, coloured from the
    picture, fading with height (part of a smoke_drift / steam effect)."""

    def __init__(self, motion, spec, parent):
        self.m, self.parent = motion, parent
        self.src = np.array(spec["source"], np.float32) * U
        self.height = spec.get("height", 300.0) * U
        w = spec.get("width", (30.0, 160.0))
        self.w0, self.w1 = w[0] * U, w[1] * U
        self.rise = spec.get("rise", 25.0) * U
        self.opacity = spec.get("opacity", 0.5)
        self.scale = spec.get("scale", 70.0) * U
        self.lean = spec.get("lean", 0.0)                   # sideways px per px of height
        self.front = spec.get("depth", "behind") == "front"
        self.base = spec.get("base", 0.15)                  # share of the height over which it fades in at the source
        self.seed = parent.seed
        self.masked = spec.get("masked", False)             # True: drawn only inside the effect's mask
        self.core = spec.get("core", 0.0)                   # 0..1: a continuous column at the source (thin wisps)
        c = spec.get("color")
        if c is None:                                       # the colour of the denser part of the picture's smoke
            img = motion.L.img
            reg = cv2.resize(parent.region, (img.shape[1], img.shape[0])) > 0.6
            hold = cv2.resize(motion.hold, (img.shape[1], img.shape[0])) < 0.1
            px = img[reg & hold].astype(np.float32)
            if len(px):
                lum = px @ np.array([0.299, 0.587, 0.114], np.float32)
                c = px[lum <= np.percentile(lum, 30)].mean(0)
            else:
                c = (150, 140, 130)
        self.color = np.array(c, np.float32)

    def layer(self, x, y, T):
        h = (self.src[1] - y) / self.height                 # 0 at the source, 1 at the top
        hc = np.clip(h, 0, 1)
        cx = self.src[0] + self.lean * (self.src[1] - y)
        wid = self.w0 + (self.w1 - self.w0) * np.sqrt(hc)
        env = np.exp(-((x - cx) / wid) ** 2 * 1.6)
        env *= np.clip(h / self.base, 0, 1) ** 1.5 * np.clip((1 - h) / 0.45, 0, 1) ** 1.2
        tex = noise_tex("smoke", seed=5 + self.seed % 13)
        soft = noise_tex("soft", seed=5 + self.seed % 13)
        n = tex.shape[0]
        k = n / 4.0 / self.scale
        # the puffs grow as they rise: the noise is sampled in coordinates that widen with height, and is warped
        # by a slower, larger noise that rises with it (billows that roll over as they climb)
        gx = (x - cx) * (self.w1 / wid)
        rise = self.rise * T
        w1 = sample(soft, gx * k * 0.5 + 50.0, (y + rise * 0.7) * k * 0.5)
        u = gx * k + w1[..., 0] * 22.0
        v = (y + rise) * k + w1[..., 0] * 14.0
        a = sample(tex, u, v)[..., 0] + 0.45 * sample(tex, u * 2.03 + 97.0, v * 2.03 + rise * k * 0.6)[..., 0]
        dens = np.clip((a + 0.6) / 2.6, 0, 1) ** 1.3
        if self.core > 0:                                   # solid near the source, breaking up as it rises
            dens = dens + (self.core * np.clip(1 - h / 0.5, 0, 1) ** 2) * (1 - dens)
        dens = dens * env
        alpha = np.clip(dens * self.opacity, 0, 1)
        if self.masked:
            k4 = self.m.quarter[0] / self.m.size[0]
            alpha *= cv2.remap(self.parent.r4, (x + 0.5) * k4 - 0.5, (y + 0.5) * k4 - 0.5, cv2.INTER_LINEAR,
                               borderMode=cv2.BORDER_CONSTANT)
        return self.color, alpha, self.front


class Flicker(Effect):
    """Lamps, windows, candles, fires: smooth-noise brightness per blob, with bloom after the grade."""

    def __init__(self, motion, spec):
        super().__init__(motion, spec)
        q = motion.quarter
        r4 = cv2.resize(self.region, q, interpolation=cv2.INTER_AREA)
        n, lab = cv2.connectedComponents(cv2.dilate((r4 > 0.03).astype(np.uint8), np.ones((5, 5), np.uint8)))
        self.lab = lab.astype(np.float32)
        self.nlab = n
        self.amp = self.p("amp", 0.25 if spec["kind"] == "fire_flicker" else 0.12)
        self.rate = self.p("rate", 1.6 if spec["kind"] == "fire_flicker" else 0.5)
        self.sync = self.p("sync", 0.3)
        self.bloom = self.p("bloom", 0.6)
        self.dance = self.p("dance", 1.2 if spec["kind"] == "fire_flicker" else 0.0) * U
        c = self.p("color")
        if c is None:
            img = motion.L.img
            reg = cv2.resize(self.region, (img.shape[1], img.shape[0])) > 0.5
            c = img[reg].mean(0) * 1.15 if reg.any() else (255, 190, 120)
        self.color = np.array(c, np.float32)

    def levels(self, T):
        g = smooth_noise(T, self.seed, self.rate)
        lv = np.zeros(self.nlab, np.float32)
        for i in range(1, self.nlab):
            own = smooth_noise(T, self.seed * 131 + i, self.rate * (0.8 + 0.4 * ((i * 0.618) % 1)))
            lv[i] = self.sync * g + (1 - self.sync) * own
        return lv

    def _lab_at(self, x, y):
        q = self.m.quarter
        return cv2.remap(self.lab, x * (q[0] / self.m.size[0]) - 0.5, y * (q[1] / self.m.size[1]) - 0.5,
                         cv2.INTER_NEAREST, borderMode=cv2.BORDER_CONSTANT).astype(np.int32)

    def disp(self, x, y, T, reg):
        if self.dance <= 0:
            return None
        tex = noise_tex("fbm", seed=3)
        k = 512 / 4.0 / (12.0 * U)
        a = sample(tex, x * k, (y + 40.0 * U * T) * k)
        return a[..., 1] * self.dance * reg * 0.15, a[..., 2] * self.dance * reg * 0.08

    def shade(self, x, y, T, reg):
        lv = self.levels(T)[self._lab_at(x, y)]
        return lv * self.amp * reg

    def light(self, out, shot, T):
        if self.bloom <= 0:
            return
        lv = self.levels(T)
        f = self.m.layer_maps(shot, 8)
        e = 0
        k = self.m.quarter[0] / self.m.size[0]
        for (mx, my), wgt in f:
            mx, my = (mx + 0.5) * k - 0.5, (my + 0.5) * k - 0.5
            r = cv2.remap(self.r4, mx, my, cv2.INTER_LINEAR, borderMode=cv2.BORDER_CONSTANT)
            lab = cv2.remap(self.lab, mx, my, cv2.INTER_NEAREST, borderMode=cv2.BORDER_CONSTANT).astype(np.int32)
            e = e + r * (1 + lv[lab] * self.amp * 2) * wgt
        halo = cv2.GaussianBlur(e, (0, 0), 1.5) * 0.5 + cv2.GaussianBlur(e, (0, 0), 5.0) * 0.8 + \
            cv2.GaussianBlur(e, (0, 0), 16.0) * 0.6
        out += cv2.resize(halo, (W, H), interpolation=cv2.INTER_CUBIC)[..., None] * (self.color * (self.bloom * 0.35))


class FlagWave(Effect):
    """Travelling waves across a flag or a hanging cloth, growing away from the pole."""

    def __init__(self, motion, spec):
        super().__init__(motion, spec)
        (x0, y0), (x1, y1) = spec["pole"]
        self.p0 = np.array([x0, y0], np.float32) * U
        self.p1 = np.array([x1, y1], np.float32) * U
        fly = np.array(spec.get("fly", (1.0, 0.0)), np.float32)
        self.fly = fly / np.linalg.norm(fly)
        self.nrm = np.array([-self.fly[1], self.fly[0]], np.float32)
        cloth = spec["kind"] == "cloth_sway"
        self.length = spec.get("length", 200.0) * U
        self.lam = spec.get("wavelength", 300.0 if cloth else 120.0) * U
        self.speed = spec.get("speed", 40.0 if cloth else 140.0) * U
        self.amp = spec.get("amp", 3.0 if cloth else 6.0) * U
        self.grow = spec.get("grow", 1.3)
        self.shade_k = spec.get("shade", 0.05 if cloth else 0.12)

    def _phase(self, x, y, T):
        # distance from the hoist line along the fly direction
        d = (x - self.p0[0]) * self.fly[0] + (y - self.p0[1]) * self.fly[1]
        d = np.clip(d, 0, None)
        along = (x - self.p0[0]) * self.nrm[0] + (y - self.p0[1]) * self.nrm[1]
        tex = noise_tex("soft", seed=self.seed % 7)
        wob = sample(tex, d / self.lam * 64 + T * 9.0, along / self.lam * 64)[..., 0] * 0.6
        ph = 2 * np.pi * (d - self.speed * T) / self.lam + wob
        g = np.clip(d / self.length, 0, 1.2) ** self.grow
        return ph, g

    def disp(self, x, y, T, reg):
        ph, g = self._phase(x, y, T)
        a = self.amp * g * reg
        s, c = np.sin(ph), np.cos(ph)
        self._c = (c, g)
        dn = a * s
        da = a * 0.35 * c                                   # the cloth bunches along the fly as it waves
        return dn * self.nrm[0] + da * self.fly[0], dn * self.nrm[1] + da * self.fly[1]

    def shade(self, x, y, T, reg):
        c, g = self._c
        return c * np.clip(g * 2, 0, 1) * self.shade_k * reg


KINDS = {"water_ripple": Ripple, "water_flow": FlowLoop, "sky_drift": FlowLoop, "smoke_drift": FlowLoop,
         "steam": FlowLoop, "fire_flicker": Flicker, "light_flicker": Flicker, "flag_wave": FlagWave,
         "cloth_sway": FlagWave}


class Plume(Effect):
    """A procedural plume on its own (chimney smoke, steam over a pot): the billow of smoke_drift without moving
    any picture pixel. The billow parameters are given in the effect itself (source=, height=, width=, ...)."""

    def __init__(self, motion, spec):
        super().__init__(motion, spec)
        self.billow = Billow(motion, spec, self)

    def layer(self, x, y, T):
        return self.billow.layer(x, y, T)


class Mist(Effect):
    """Procedural mist, drifting haze or blowing snow over the picture inside the mask: soft fractal noise carried
    along flow and slowly changing shape. No picture pixel moves (nothing slides); the veil thickens and thins as
    it passes. With horizon= the puffs shrink and slow down toward it (a ground plane)."""

    def __init__(self, motion, spec):
        super().__init__(motion, spec)
        self.flow = np.array(self.p("flow", (-8.0, 0.0)), np.float32) * U
        self.scale = self.p("scale", 80.0) * U
        self.stretch = self.p("stretch", 2.5)
        self.opacity = self.p("opacity", 0.25)
        self.cover = self.p("cover", 0.5)
        self.soft = self.p("soft", 1.0)
        self.evolve = self.p("evolve", 0.05)
        self.yh = self.p("horizon", None)
        self.yb = self.p("bottom", motion.size[1] / U) * U
        self.front = self.p("depth", "behind") == "front"
        self.xc = motion.size[0] / 2
        c = self.p("color")
        if c is None:                                       # the brighter quarter of the picture in the mask
            img = motion.L.img
            reg = cv2.resize(self.region, (img.shape[1], img.shape[0])) > 0.5
            px = img[reg].astype(np.float32)
            if len(px):
                lum = px @ np.array([0.299, 0.587, 0.114], np.float32)
                c = px[lum >= np.percentile(lum, 75)].mean(0)
            else:
                c = (200, 205, 210)
        self.color = np.array(c, np.float32)

    def layer(self, x, y, T):
        k4 = self.m.quarter[0] / self.m.size[0]
        reg = cv2.remap(self.r4, (x + 0.5) * k4 - 0.5, (y + 0.5) * k4 - 0.5, cv2.INTER_LINEAR,
                        borderMode=cv2.BORDER_CONSTANT)
        tex = noise_tex("smoke", seed=7 + self.seed % 17)
        kk = tex.shape[0] / 4.0                             # texture px per puff
        sx, sy = self.scale * self.stretch, self.scale
        fade = 1.0
        if self.yh is None:
            u, v = (x - self.xc) / sx, y / sy
        else:                                               # on a ground plane: across = x / s, along = -1 / s
            s = _persp(y, self.yh * U, self.yb)
            u, v = (x - self.xc) / (s * sx), -(self.yb - self.yh * U) / (s * sy)
            fade = np.clip((sy * s * s * self.m.zoom - 4.0) / 8.0, 0, 1)    # puffs under ~4 output px: gone
        u = u - self.flow[0] * T / sx
        v = v - self.flow[1] * T / sy
        a = sample(tex, u * kk, v * kk)[..., 0]
        b = sample(tex, (u * 2.03 - self.evolve * T) * kk + 157.0, (v * 2.03 + 0.6 * self.evolve * T) * kk + 61.0)
        d = (a + 0.5 * b[..., 0]) / 1.12
        th = 1.6 * (0.5 - self.cover)
        dens = np.clip((d - th) / self.soft + 0.5, 0, 1)
        dens = dens * dens * (3 - 2 * dens)
        return self.color, np.clip(dens * reg * fade * self.opacity, 0, 1).astype(np.float32), self.front


KINDS["plume"] = Plume
KINDS["mist"] = Mist


# ---------------------------------------------------------------- per-still engine
class Motion:
    """The effects of one still. apply(shot, T) redraws the moving regions of the shot in place (before the
    grade); light(out, shot, T) adds glows after the grade."""

    def __init__(self, key, L, specs):
        self.key, self.L = key, L
        self.size = L.size
        Wi, Hi = L.size
        self.quarter = (Wi // 4, Hi // 4)
        self.zoom = 1.0
        self._masks = {}
        holds = set()
        for s in specs:
            h = s.get("hold") or []
            holds.update([h] if isinstance(h, str) else h)
        hold = np.zeros((Hi, Wi), np.float32)
        for h in sorted(holds):
            hold = np.maximum(hold, self.mask(h))
        self.hold = hold
        self.has_hold = bool(holds)
        self.fx = [KINDS[s["kind"]](self, s) for s in specs]
        # where anything can move (quarter size, for the bounding box of each frame)
        self.reg4 = {}
        for name in ("fg", "bg"):
            r4 = None
            for e in self.fx:
                if e.layers in ("both", name):
                    r4 = e.r4 if r4 is None else np.maximum(r4, e.r4)
            self.reg4[name] = None if r4 is None else cv2.dilate(r4, np.ones((9, 9), np.uint8))
        # the sources the moving regions are sampled from: held things painted out (filled with their surroundings)
        if self.has_hold:
            hole = hold > 0.5
            self.img = _fill(L.img, hole)
            self.plate = _fill(L.plate, hole)
        else:
            self.img, self.plate = L.img, L.plate
        self.hold8 = (np.clip(hold, 0, 1) * 255 + 0.5).astype(np.uint8)
        self.loop = [e for e in self.fx if e.loop]
        self.period = self.loop[0].period if self.loop else 4.0
        self.phase_tex = noise_tex("soft", seed=11)
        # matte=True on an effect (a flag in front of the sky): the foreground's silhouette moves with the cloth
        self.warp_matte = any(s.get("matte") for s in specs)

    def mask(self, name):
        if name not in self._masks:
            self._masks[name] = load_mask(self.key, name, self.size)
        return self._masks[name]

    @staticmethod
    def layer_maps(shot, f):
        """Maps of both layers at 1/f of the output size, with the share of each layer."""
        fx_, fy, bx, by = shot.maps
        sz = (W // f, H // f)
        A = cv2.resize(shot.matte, sz, interpolation=cv2.INTER_AREA)
        res = []
        for mx, my, wgt in ((fx_, fy, A), (bx, by, 1 - A)):
            res.append(((cv2.resize(mx, sz, interpolation=cv2.INTER_AREA),
                         cv2.resize(my, sz, interpolation=cv2.INTER_AREA)), wgt))
        return res

    def _boxes(self, shot):
        """Groups of output-pixel boxes (multiples of 4) that can change this frame: a list of {"fg"|"bg": box},
        one per band of rows that moves (the sky and the water of a harbour are drawn as two bands)."""
        fx_, fy, bx, by = shot.maps
        k = self.quarter[0] / self.size[0]
        Aq = shot.matte[2::4, 2::4]
        hits = {}
        for name, mx, my, present in (("fg", fx_, fy, Aq > 0.002), ("bg", bx, by, Aq < 0.998)):
            if self.reg4[name] is None:
                continue
            hit = cv2.remap(self.reg4[name], (mx[2::4, 2::4] + 0.5) * k - 0.5, (my[2::4, 2::4] + 0.5) * k - 0.5,
                            cv2.INTER_LINEAR, borderMode=cv2.BORDER_CONSTANT) > 0.002
            hit &= present
            if hit.any():
                hits[name] = hit
        if not hits:
            return []
        rows = np.nonzero(np.any(np.stack([h.any(1) for h in hits.values()]), 0))[0]
        cuts = np.nonzero(np.diff(rows) > 24)[0]          # gaps of more than 96 output rows split the bands
        bands = np.split(rows, cuts + 1)
        groups = []
        for band in bands:
            r0, r1 = band[0], band[-1] + 1
            g = {}
            for name, hit in hits.items():
                ys, xs = np.nonzero(hit[r0:r1])
                if len(ys):
                    g[name] = (max(0, r0 + ys.min() - 2) * 4, min(H // 4, r0 + ys.max() + 3) * 4,
                               max(0, xs.min() - 2) * 4, min(W // 4, xs.max() + 3) * 4)
            if g:
                groups.append(g)
        return groups

    def _layer(self, name, box, shot, T, pic):
        """Redraw one depth layer inside its box -> float32 (h, w, 3)."""
        y0, y1, x0, x1 = box
        hh, ww = y1 - y0, x1 - x0
        i = 0 if name == "fg" else 2
        mx, my = shot.maps[i][y0:y1, x0:x1], shot.maps[i + 1][y0:y1, x0:x1]
        src = self.img if name == "fg" else self.plate
        sz = (max(1, ww // R), max(1, hh // R))
        x = cv2.resize(mx, sz, interpolation=cv2.INTER_AREA)
        y = cv2.resize(my, sz, interpolation=cv2.INTER_AREA)
        k = self.quarter[0] / self.size[0]
        dx = np.zeros(x.shape, np.float32)
        dy = np.zeros(x.shape, np.float32)
        vx = vy = sh = None
        for e in self.fx:
            if e.layers not in ("both", name):
                continue
            reg = cv2.remap(e.r4, (x + 0.5) * k - 0.5, (y + 0.5) * k - 0.5, cv2.INTER_LINEAR,
                            borderMode=cv2.BORDER_CONSTANT)
            if reg.max() <= 0.002:
                continue
            d = e.disp(x, y, T, reg)
            if d is not None:
                dx += d[0]
                dy += d[1]
            if e.loop:
                v = e.vel(x, y, reg)
                vx = v[0] if vx is None else vx + v[0]
                vy = v[1] if vy is None else vy + v[1]
            s = e.shade(x, y, T, reg)
            if s is not None:
                sh = s if sh is None else sh + s
            p = e.layer(x, y, T)
            if p is not None:
                pic.append((p, name, box))
        up = lambda a: cv2.resize(a, (ww, hh), interpolation=cv2.INTER_LINEAR)  # noqa: E731
        if self.warp_matte and name == "fg":
            self._dfg = (up(dx), up(dy))
        if vx is None:
            img = cv2.remap(src, mx + up(dx), my + up(dy), cv2.INTER_CUBIC, borderMode=cv2.BORDER_REFLECT_101)
            img = img.astype(np.float32)
        else:
            # two phases of the flow, half a period apart, each fading in and out; a smooth noise offsets the
            # phase over the picture so the cross-fade never pulses all at once
            ph = sample(self.phase_tex, x * (512 / (300.0 * U)), y * (512 / (300.0 * U)))[..., 0]
            img = 0
            for j in range(2):
                fr = np.mod(T / self.period + 0.35 * ph + 0.5 * j, 1.0)
                tau = (fr - 0.5) * self.period
                wgt = 1 - np.abs(2 * fr - 1)
                im = cv2.remap(src, mx + up(dx - vx * tau), my + up(dy - vy * tau), cv2.INTER_CUBIC,
                               borderMode=cv2.BORDER_REFLECT_101).astype(np.float32)
                img = img + im * up(wgt)[..., None]
        if sh is not None:
            img *= 1 + up(sh)[..., None]
        return img

    def apply(self, shot, T):
        for boxes in self._boxes(shot):
            self._apply(shot, T, boxes)
        return shot

    def _plain(self, name, box, shot):
        """One depth layer inside box exactly as shoot() drew it (no motion) -> float32 (h, w, 3)."""
        y0, y1, x0, x1 = box
        i = 0 if name == "fg" else 2
        src = self.L.img if name == "fg" else self.L.plate
        return cv2.remap(src, shot.maps[i][y0:y1, x0:x1], shot.maps[i + 1][y0:y1, x0:x1], cv2.INTER_CUBIC,
                         borderMode=cv2.BORDER_REFLECT_101).astype(np.float32)

    def _apply(self, shot, T, boxes):
        bs = list(boxes.values())
        y0, y1 = min(b[0] for b in bs), max(b[1] for b in bs)
        x0, x1 = min(b[2] for b in bs), max(b[3] for b in bs)
        cur = shot.rgb[y0:y1, x0:x1].astype(np.float32)
        A = np.ascontiguousarray(shot.matte[y0:y1, x0:x1])
        # output px per render px (for the aliasing limit of ripples)
        fx_ = shot.maps[0]
        self.zoom = float((W - 1) / max(1.0, abs(fx_[H // 2, -1] - fx_[H // 2, 0])))
        pic = []
        res = {}
        for name, (b0, b1, b2, b3) in boxes.items():
            img = self._layer(name, (b0, b1, b2, b3), shot, T, pic)
            if (b0, b1, b2, b3) == (y0, y1, x0, x1):
                res[name] = img
            else:               # outside its box the layer does not move: the still layer stands in
                lay = self._plain(name, (y0, y1, x0, x1), shot)
                lay[b0 - y0:b1 - y0, b2 - x0:b3 - x0] = img
                res[name] = lay
        # procedural layers: behind -> on the background layer only, front -> over both
        for (color, alpha, front), name, (b0, b1, b2, b3) in pic:
            a = cv2.resize(alpha, (b3 - b2, b1 - b0), interpolation=cv2.INTER_LINEAR)
            for nm in res:
                if front or nm == name:
                    r = res[nm][b0 - y0:b1 - y0, b2 - x0:b3 - x0]
                    r[...] = cv2.blendLinear(np.full_like(r, 0) + np.asarray(color, np.float32), r, a, 1 - a)
        if self.warp_matte and "fg" in boxes:
            # the matte follows the foreground's displacement (picture px -> output px), so the edge of a waving
            # flag moves out over the sky and back instead of clipping the cloth at its old outline
            b0, b1, b2, b3 = boxes["fg"]
            ddx = np.zeros(A.shape, np.float32)
            ddy = np.zeros(A.shape, np.float32)
            ddx[b0 - y0:b1 - y0, b2 - x0:b3 - x0] = self._dfg[0] * self.zoom
            ddy[b0 - y0:b1 - y0, b2 - x0:b3 - x0] = self._dfg[1] * self.zoom
            gx = np.arange(x1 - x0, dtype=np.float32)[None, :] + ddx
            gy = np.arange(y1 - y0, dtype=np.float32)[:, None] + ddy
            A = cv2.remap(A, gx, gy, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
        B1 = 1 - A
        if "fg" in res and "bg" in res:
            mov = cv2.blendLinear(res["fg"], res["bg"], A, B1)
        elif "fg" in res:       # the other layer as it is (not the frame: they mix where the matte is soft)
            mov = cv2.blendLinear(res["fg"], self._plain("bg", (y0, y1, x0, x1), shot), A, B1)
        else:
            mov = cv2.blendLinear(self._plain("fg", (y0, y1, x0, x1), shot), res["bg"], A, B1)
        if self.has_hold:
            sl = (slice(y0, y1), slice(x0, x1))
            fx_, fy, bx, by = (m[sl] for m in shot.maps)
            hf = cv2.remap(self.hold8, fx_, fy, cv2.INTER_LINEAR, borderMode=cv2.BORDER_CONSTANT)
            hb = cv2.remap(self.hold8, bx, by, cv2.INTER_LINEAR, borderMode=cv2.BORDER_CONSTANT)
            hold = cv2.blendLinear(hf.astype(np.float32), hb.astype(np.float32), A, B1) * (1 / 255.0)
            mov = cv2.blendLinear(cur, mov, hold, 1 - hold)
        shot.rgb[y0:y1, x0:x1] = cv2.convertScaleAbs(mov)       # rounds and saturates to 0..255 (mov >= 0)
        return shot

    def light(self, out, shot, T):
        for e in self.fx:
            e.light(out, shot, T)
        return out


_C = {}


def motion_for(key, L, specs):
    """The (cached) Motion of a still for a list of effect dicts."""
    k = (key, repr(specs))
    if k not in _C:
        _C[k] = Motion(key, L, specs)
    return _C[k]
