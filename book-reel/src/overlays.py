"""Typographic overlays drawn above the scene (titles, counters, kinetic lines)."""
from functools import lru_cache

import numpy as np
from PIL import Image, ImageDraw

from common import (GOLD, GOLD_DEEP, GOLD_LIGHT, ICE, W, clamp, ease_out, font, lerp, ornament_rule,
                    paste, progress, smooth, text_layer, window)

GOLD_GRAD = (GOLD_LIGHT, GOLD_DEEP)


def fit_size(text, fkey, size, tracking, max_w):
    f = font(fkey, size)
    w = sum(f.getlength(c) for c in text) + tracking * (len(text) - 1)
    while w > max_w and size > 20:
        size -= 2
        f = font(fkey, size)
        w = sum(f.getlength(c) for c in text) + tracking * (len(text) - 1)
    return size


@lru_cache(maxsize=4)
def plate(w=1080, h=560, alpha=0.62):
    """Soft dark ellipse that sits behind titles over busy paintings."""
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    d = np.sqrt(((xx - w / 2) / (w * 0.52)) ** 2 + ((yy - h / 2) / (h * 0.42)) ** 2)
    a = np.clip(1 - d, 0, 1) ** 0.9 * alpha
    rgba = np.zeros((h, w, 4), np.uint8)
    rgba[..., :3] = (4, 7, 14)
    rgba[..., 3] = (a * 255).astype(np.uint8)
    return Image.fromarray(rgba, "RGBA")


@lru_cache(maxsize=64)
def rule(width):
    return ornament_rule(width, GOLD, 2, 8)


def sheen(layer, pos):
    """Add a moving diagonal highlight to a text layer (pos 0..1 across)."""
    if pos <= -0.2 or pos >= 1.2:
        return layer
    a = np.asarray(layer, dtype=np.float32).copy()
    h, w = a.shape[:2]
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    d = xx / w + yy / h * 0.25 - pos * 1.25
    band = np.exp(-(d / 0.07) ** 2)
    a[..., :3] = a[..., :3] + (255 - a[..., :3]) * band[..., None] * 0.75
    return Image.fromarray(np.clip(a, 0, 255).astype(np.uint8), "RGBA")


class Overlay:
    band_top = 0.0     # darken the top of the frame while visible
    band_mid = 0.0     # darken the middle (for text over busy pictures)

    def __init__(self, t0, t1, **kw):
        self.t0, self.t1 = t0, t1
        for k, v in kw.items():
            setattr(self, k, v)

    def active(self, t):
        return self.t0 - 0.05 <= t <= self.t1 + 0.05

    def env(self, t):
        return window(t, self.t0, self.t1, 0.5, 0.5)


class TitleCard(Overlay):
    """Chapter card: eyebrow, ornament, gold title with light sweep, italic subtitle."""
    band_top = 0.8
    plate_alpha = 1.0

    def __init__(self, t0, t1, eyebrow, title, subtitle=None, y=520, size=96, **kw):
        super().__init__(t0, t1, **kw)
        self.eyebrow, self.title, self.subtitle, self.y = eyebrow, title, subtitle, y
        self.size = fit_size(title, "cinzel", size, 6, 940)

    def draw(self, frame, t):
        out = smooth(progress(t, self.t1 - 0.55, self.t1))
        drift = -14 * out
        a_e = smooth(progress(t, self.t0, self.t0 + 0.5)) * (1 - out)
        a_t = smooth(progress(t, self.t0 + 0.15, self.t0 + 0.85)) * (1 - out)
        a_s = smooth(progress(t, self.t0 + 0.55, self.t0 + 1.15)) * (1 - out)
        sc = lerp(1.07, 1.0, ease_out(progress(t, self.t0 + 0.15, self.t0 + 1.4), 3))
        y = self.y + drift
        paste(frame, plate(), W / 2, y - 20, max(a_e, a_t) * self.plate_alpha)
        if self.eyebrow:
            e = text_layer(self.eyebrow, "cinzel600", 30, GOLD, 7, shadow=8)
            paste(frame, e, W / 2, y - 118, a_e)
        rw = int(lerp(120, 420, ease_out(progress(t, self.t0, self.t0 + 1.0))))
        paste(frame, rule(420).crop(((420 - rw) // 2, 0, (420 + rw) // 2, rule(420).height)), W / 2, y - 72, a_e)
        tl = text_layer(self.title, "cinzel", self.size, tracking=6, gradient=GOLD_GRAD, glow=14,
                        glow_color=(200, 150, 60), glow_alpha=0.35, shadow=10)
        tl = sheen(tl, (t - self.t0 - 0.9) / 1.1)
        paste(frame, tl, W / 2, y, a_t, scale=sc)
        if self.subtitle:
            s = text_layer(self.subtitle, "cormi", 50, ICE, 0, shadow=8)
            paste(frame, s, W / 2, y + self.size * 0.5 + 44, a_s)


class DateStamp(Overlay):
    band_top = 0.75

    def __init__(self, t0, t1, date, text, y=330, **kw):
        super().__init__(t0, t1, **kw)
        self.date, self.text, self.y = date, text, y
        self.size = fit_size(text, "cinzel", 44, 4, 960)

    def draw(self, frame, t):
        a = self.env(t)
        a2 = window(t, self.t0 + 0.25, self.t1, 0.5, 0.5)
        paste(frame, plate(1080, 380, 0.55), W / 2, self.y + 30, a)
        d = text_layer(self.date, "cinzel600", 34, GOLD_LIGHT, 8, shadow=8)
        paste(frame, d, W / 2, self.y, a)
        x = text_layer(self.text, "cinzel", self.size, ICE, 4, shadow=10)
        paste(frame, x, W / 2, self.y + 64, a2)


class Lines(Overlay):
    """Kinetic lines. Each line: dict(text, t, y, size, font, color|gold, tracking, dim, strike, out)."""

    def __init__(self, t0, t1, lines, **kw):
        super().__init__(t0, t1, **kw)
        self.lines = []
        for ln in lines:
            ln = dict(ln)
            ln.setdefault("font", "cinzel")
            ln.setdefault("size", 80)
            ln.setdefault("tracking", 4)
            ln["size"] = fit_size(ln["text"], ln["font"], ln["size"], ln["tracking"], ln.get("maxw", 960))
            self.lines.append(ln)

    def draw(self, frame, t):
        out = smooth(progress(t, self.t1 - 0.5, self.t1))
        for ln in self.lines:
            if t < ln["t"]:
                continue
            ap = ease_out(progress(t, ln["t"], ln["t"] + ln.get("fin", 0.45)), 3)
            a = ap * (1 - out)
            if "out" in ln:
                a *= 1 - smooth(progress(t, ln["out"], ln["out"] + ln.get("fout", 0.4)))
            if "dim" in ln:
                a *= lerp(1, 0.32, smooth(progress(t, ln["dim"], ln["dim"] + 0.5)))
            if a <= 0.01:
                continue
            if ln.get("gold"):
                lay = text_layer(ln["text"], ln["font"], ln["size"], tracking=ln["tracking"], gradient=GOLD_GRAD,
                                 glow=ln.get("glow", 16), glow_color=(210, 160, 70), glow_alpha=0.4, shadow=10)
            else:
                lay = text_layer(ln["text"], ln["font"], ln["size"], ln.get("color", ICE), ln["tracking"],
                                 glow=ln.get("glow", 0), shadow=10)
            if ln.get("sheen") is not None:
                lay = sheen(lay, (t - ln["sheen"]) / 1.0)
            sc = lerp(ln.get("from_scale", 1.06), 1.0, ap)
            rise = (1 - ap) * ln.get("rise", 22)
            paste(frame, lay, W / 2, ln["y"] + rise, a, scale=sc)
            if "strike" in ln and t >= ln["strike"]:
                sp = ease_out(progress(t, ln["strike"], ln["strike"] + 0.45), 2)
                tw = lay.width - 2 * int(10 * 3 + 8)
                x0 = W / 2 - tw / 2
                d = ImageDraw.Draw(frame)
                x1 = x0 + tw * sp
                d.line([(x0, ln["y"] + 2), (x1, ln["y"] + 2)], fill=(200, 60, 50, int(230 * (1 - out))), width=5)


class OpeningCounter(Overlay):
    """'Sweden's last war: 1814' then a counter to 200+ years of peace."""
    band_mid = 0.0
    y = 800             # centre line of the big number

    def __init__(self, t0, t1, roll=(5.0, 9.6), **kw):
        super().__init__(t0, t1, **kw)
        self.roll = roll

    def draw(self, frame, t):
        out = smooth(progress(t, self.t1 - 0.35, self.t1))
        ra, rb = self.roll
        a1 = (1 - smooth(progress(t, ra - 0.6, ra))) * (1 - out)
        a2 = smooth(progress(t, ra - 0.3, ra + 0.4)) * (1 - out)
        y = self.y
        if a1 > 0.01:
            e = text_layer("SWEDEN'S LAST WAR", "cinzel600", 38, GOLD, 9, shadow=10)
            paste(frame, e, W / 2, y - 175, a1)
            paste(frame, rule(460), W / 2, y - 120, a1)
            big = text_layer("1814", "cinzel900", 250, tracking=10, gradient=GOLD_GRAD, glow=26,
                             glow_color=(210, 160, 70), glow_alpha=0.45, shadow=14)
            big = sheen(big, (t - 0.6) / 1.4)
            sc = lerp(1.0, 1.05, progress(t, 0, ra))
            paste(frame, big, W / 2, y, a1, scale=sc)
        if a2 > 0.01:
            u = ease_out(progress(t, ra, rb), 2.2)
            n = int(round(200 * u))
            label = f"{n}+" if u >= 0.999 else f"{n}"
            e = text_layer("PEACE SINCE 1814", "cinzel600", 38, GOLD, 9, shadow=10)
            paste(frame, e, W / 2, y - 175, a2)
            paste(frame, rule(460), W / 2, y - 120, a2)
            big = text_layer(label, "cinzel900", 250, tracking=10, gradient=GOLD_GRAD, glow=26,
                             glow_color=(210, 160, 70), glow_alpha=0.45, shadow=14)
            if u >= 0.999:
                big = sheen(big, (t - rb) / 1.0)
            paste(frame, big, W / 2, y, a2)
            lab = text_layer("YEARS OF PEACE", "cinzel", 60, ICE, 8, shadow=10)
            paste(frame, lab, W / 2, y + 175, a2 * smooth(progress(t, ra + 0.4, ra + 1.0)))


class YearRoll(Overlay):
    """'Not just a book about the past' -> years roll forward -> RIGHT NOW."""

    def __init__(self, t0, t1, past_t, roll, now_t, **kw):
        super().__init__(t0, t1, **kw)
        self.past_t, self.roll, self.now_t = past_t, roll, now_t

    def draw(self, frame, t):
        out = smooth(progress(t, self.t1 - 0.4, self.t1))
        a_l = smooth(progress(t, self.past_t, self.past_t + 0.5)) * (1 - smooth(progress(t, self.now_t - 0.2, self.now_t + 0.2)))
        l1 = text_layer("NOT JUST A BOOK", "cinzel600", 46, ICE, 8, shadow=10)
        l2 = text_layer("ABOUT THE PAST", "cinzel", 70, ICE, 6, shadow=10)
        paste(frame, l1, W / 2, 640, a_l * (1 - out))
        paste(frame, l2, W / 2, 720, a_l * (1 - out))
        ra, rb = self.roll
        if ra <= t < self.now_t:
            u = progress(t, ra, rb) ** 1.6
            year = int(round(lerp(1709, 2026, u)))
            a = smooth(progress(t, ra, ra + 0.25)) * (1 - smooth(progress(t, self.now_t - 0.12, self.now_t)))
            big = text_layer(str(year), "cinzel900", 220, (200, 210, 225), 10, shadow=12)
            paste(frame, big, W / 2, 950, a)
        if t >= self.now_t:
            ap = ease_out(progress(t, self.now_t, self.now_t + 0.5), 3)
            big = text_layer("RIGHT NOW", "cinzel900", fit_size("RIGHT NOW", "cinzel900", 150, 8, 900), tracking=8,
                             gradient=GOLD_GRAD, glow=30,
                             glow_color=(220, 170, 80), glow_alpha=0.55, shadow=14)
            big = sheen(big, (t - self.now_t - 0.2) / 0.9)
            paste(frame, big, W / 2, 900, ap * (1 - out), scale=lerp(1.25, 1.0, ap))
