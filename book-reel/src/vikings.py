"""The Viking voyage east as one camera flight over the tilted relief map (src/map3d.py, period variant).

What the seven seconds show, after the research brief (Primary Chronicle; Constantine VII, De Administrando
Imperio ch. 9; Ibn Khordadbeh):
  - origin: a glow on the Malaren valley (Birka) and on Gotland, not a modern Sweden;
  - the trunk: Baltic - Gulf of Finland - Neva - Lake Ladoga - Aldeigjuborg - Volkhov - Holmgardr;
  - "toward Baghdad": Msta - portage - Volga - Caspian by boat; from the south-east shore the line turns into a
    dotted camel caravan, because no boat ever reached Baghdad;
  - "and Constantinople": Lovat - two portages - Dnieper past Koenugardr and the rapids - the WEST coast of the
    Black Sea - Miklagardr.
Line grammar: sea and lake = solid line, river = finer line lying on the river, portage = white dashed stitch,
rapids = white ticks, caravan = dots. Routes come from assets/geo/viking_routes.json (lon, lat, kind).

Cue times are given in DESIGN time; inside, everything runs on OUTPUT time anchored at those cues, so the
flight and the drawing stay even where the narration was retimed.
"""
from functools import lru_cache
import json
import math

import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

from common import ASSETS, H, W, clamp, smooth, text_layer
import map3d
from maps import catmull
from scenes import Scene

CUES = dict(start=52.9, east=(52.96, 54.50), sweden=(55.32, 55.90), baghdad=(56.31, 57.46),
            miklagard=(57.46, 59.16), end=60.2)

LINE = np.array([246, 210, 128], np.float32)        # route core
GLOW = np.array([226, 160, 62], np.float32)
WHITE = np.array([240, 245, 252], np.float32)
NAME = (250, 228, 168)
GLOSS = (226, 232, 242)
WATER = (150, 182, 224)

BIRKA, GOTLAND = (17.55, 59.34), (18.55, 57.45)
LADOGA, HOLMGARD, KYIV = (32.30, 60.00), (31.30, 58.49), (30.52, 50.45)
MIKLAGARD, BAGHDAD, RAPIDS = (28.98, 41.02), (44.40, 33.34), (35.14, 48.17)
# the trading stops of the Volga road (Ibn Fadlan met the Rus at Bolghar in 922; Ibn Khordadbeh's merchants
# pass the Khazar capital Itil and land at Jurjan on the south-east shore of the Caspian)
BOLGHAR, ITIL, JURJAN = (49.06, 54.98), (47.75, 46.35), (54.43, 36.84)


# ---------------------------------------------------------------- routes
class Leg:
    """A stretch of route: projected points, arc length, and the kind of every segment (that of its end point).
    Hand-entered sea and caravan runs are rounded with a spline; river runs are kept exactly as surveyed."""

    def __init__(self, pts):
        ll, kinds = [pts[0][:2]], []
        i = 1
        while i < len(pts):
            j = i
            while j < len(pts) and pts[j][2] == pts[i][2]:
                j += 1
            run = [p[:2] for p in pts[i - 1:j]]
            if pts[i][2] in ("sea", "caravan") and len(run) >= 3:
                run = catmull(run, 6).tolist()
            ll += run[1:]
            kinds += [pts[i][2]] * (len(run) - 1)
            i = j
        self.ll = np.array(ll, np.float64)
        self.kind = kinds
        self.xy = map3d.xy(self.ll[:, 0], self.ll[:, 1])
        self.cum = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(self.xy, axis=0).T))])
        self.length = float(self.cum[-1])
        self.runs = []                                   # (kind, first vertex, last vertex)
        for k, kd in enumerate(kinds):
            if self.runs and self.runs[-1][0] == kd:
                self.runs[-1][2] = k + 1
            else:
                self.runs.append([kd, k, k + 1])
        sail = np.array([1.0] + [1.0 if kd in ("sea", "lake") else 0.0 for kd in kinds])
        grid = np.linspace(0, self.length, 400)
        s = np.interp(grid, self.cum, sail)
        self._sail = (grid, np.convolve(np.pad(s, 6, mode="edge"), np.ones(13) / 13, "valid"))

    def near(self, lon, lat):
        """Arc length of the vertex nearest to a place."""
        return float(self.cum[np.argmin(((self.xy - map3d.xy(lon, lat)) ** 2).sum(1))])

    def point(self, s):
        """Projected position at arc length s and the index of the segment it lies on."""
        s = clamp(s, 0.0, self.length)
        j = int(np.clip(np.searchsorted(self.cum, s, side="right") - 1, 0, len(self.xy) - 2))
        f = (s - self.cum[j]) / max(1e-12, self.cum[j + 1] - self.cum[j])
        return self.xy[j] + (self.xy[j + 1] - self.xy[j]) * f, j

    def drawn(self, s):
        """Runs travelled up to arc length s: [(kind, points (N, 2), complete)], and the head point."""
        head, j = self.point(s)
        out = []
        for kd, a, b in self.runs:
            if s <= 0 or a > j:
                break
            pts = np.vstack([self.xy[a:j + 1], head]) if b > j else self.xy[a:b + 1]
            out.append((kd, pts, b <= j or s >= self.length))
        return out, head

    def sail(self, s):
        """1 under sail (sea, lake), 0 rowing (river), blended over a short distance."""
        return float(np.interp(s, *self._sail))


@lru_cache(maxsize=1)
def legs():
    """trunk (Birka - Holmgardr, shared), the Volga boat leg, the camel caravan, and the Dnieper leg."""
    r = json.load(open(ASSETS / "geo" / "viking_routes.json"))["routes"]
    dn, vo = r["dnieper"], r["volga"]
    n = 0
    while dn[n][:2] == vo[n][:2]:
        n += 1
    c = next(i for i, p in enumerate(vo) if p[2] == "caravan")
    return dict(trunk=Leg(dn[:n]), volga=Leg(vo[n - 1:c]), caravan=Leg(vo[c - 1:]), dnieper=Leg(dn[n - 1:]))


# ---------------------------------------------------------------- sprites (float32, premultiplied RGB + alpha 0..1)
def _premult(im):
    a = np.asarray(im.convert("RGBA"), np.float32)
    al = a[..., 3:] / 255.0
    return np.concatenate([a[..., :3] * al, al], -1)


def _halo(im, radius=3, strength=0.55):
    """Soft dark halo behind a sprite so it separates from the bright route line."""
    sh = im.getchannel("A").filter(ImageFilter.GaussianBlur(radius)).point(lambda v: int(min(255, v * 2.2) * strength))
    bg = Image.new("RGBA", im.size, (4, 8, 16, 0))
    bg.putalpha(sh)
    return Image.alpha_composite(bg, im)


@lru_cache(maxsize=4)
def boat_sprite(rowing=False):
    """Small plain river boat from the side: clinker hull, double-ended, one square sail (or oars out, mast
    lowered, on the rivers). No beast head, no shields on the rail. The anchor is the waterline, bow to the right."""
    S = 8
    im = Image.new("RGBA", (76 * S, 68 * S), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    xs = np.linspace(6, 70, 60)
    u = (xs - 38) / 32
    sheer = 47 - 9.5 * np.abs(u) ** 2.6                     # rising to the stem and stern posts
    keel = 55 - 17.5 * np.abs(u) ** 3.2
    hull = [(x * S, y * S) for x, y in zip(xs, sheer)] + [(x * S, y * S) for x, y in zip(xs[::-1], keel[::-1])]
    wood, dark, pale = (214, 172, 100, 255), (92, 62, 30, 255), (246, 238, 220, 255)
    if rowing:
        for x in (24, 32, 40, 48):                          # oars slanting aft into the water, heads of the crew
            d.line([(x * S, 47 * S), ((x - 7) * S, 60.5 * S)], fill=(236, 214, 164, 255), width=int(1.3 * S))
            d.ellipse([(x - 3.6) * S, 41.2 * S, (x - 0.4) * S, 44.4 * S], fill=(236, 214, 164, 255))
    else:
        d.line([(38 * S, 48 * S), (38 * S, 9 * S)], fill=wood, width=int(1.5 * S))                 # mast
        for x in (8.5, 67.5):                               # stays
            d.line([(38 * S, 9.5 * S), (x * S, 39.5 * S)], fill=(214, 172, 100, 120), width=max(1, int(0.5 * S)))
        sail = [(21, 13.5), (55, 13.5), (57, 36), (48, 39), (38, 40), (28, 39), (19, 36)]
        d.polygon([(x * S, y * S) for x, y in sail], fill=pale)
        g = Image.new("RGBA", im.size, (0, 0, 0, 0))        # a soft shade on the belly of the sail
        ImageDraw.Draw(g).polygon([(x * S, y * S) for x, y in [(21, 28), (57, 28), (57, 36), (38, 40), (19, 36)]],
                                  fill=(170, 150, 118, 70))
        im.alpha_composite(g.filter(ImageFilter.GaussianBlur(2 * S)).crop((0, 0) + im.size))
        d = ImageDraw.Draw(im)
        d.line([(x * S, y * S) for x, y in sail + sail[:1]], fill=(150, 126, 88, 255), width=max(1, int(0.6 * S)))
        d.line([(19.5 * S, 13.2 * S), (56.5 * S, 13.2 * S)], fill=wood, width=int(1.5 * S))        # yard
    d.line([(13 * S, 44 * S), (8.5 * S, 59 * S)], fill=(236, 214, 164, 255), width=int(1.4 * S))  # steering oar, aft
    d.polygon(hull, fill=wood)
    for f in (0.36, 0.68):                                  # overlapping strakes
        d.line([(x * S, (a + (b - a) * f) * S) for x, a, b in zip(xs[3:-3], sheer[3:-3], keel[3:-3])],
               fill=(150, 108, 56, 255), width=max(1, int(0.7 * S)))
    d.line(hull + hull[:1], fill=dark, width=max(1, int(0.7 * S)))
    return _premult(_halo(im.reduce(S // 2), 6).reduce(2))    # 76 x 68, waterline at y = 55


@lru_cache(maxsize=1)
def camel_sprite():
    """Tiny loaded dromedary walking to the left."""
    S = 8
    im = Image.new("RGBA", (56 * S, 48 * S), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    c = (238, 208, 150, 255)

    def P(pts, **kw):
        d.polygon([(x * S, y * S) for x, y in pts], fill=c, **kw)

    d.ellipse([18 * S, 17 * S, 44 * S, 30 * S], fill=c)                         # body
    d.ellipse([24 * S, 10 * S, 38 * S, 24 * S], fill=c)                         # hump
    P([(20, 21), (12, 9), (15.5, 7.5), (25, 20), (24, 27)])                    # neck
    P([(15.5, 6), (16, 10.5), (9, 12), (5, 11.2), (5.2, 8.8), (11, 6.2)])      # head
    for (x0, x1) in ((21, 19.5), (25, 26), (38, 36.5), (41.5, 43)):            # legs
        d.line([(x0 * S, 27 * S), (x1 * S, 42 * S)], fill=c, width=int(1.9 * S))
    d.line([(43.5 * S, 21 * S), (46 * S, 28 * S)], fill=c, width=int(1.1 * S))  # tail
    d.rounded_rectangle([25 * S, 13 * S, 37 * S, 21.5 * S], radius=2 * S, fill=(150, 104, 52, 255))   # the bale
    return _premult(_halo(im.reduce(S // 2), 6).reduce(2))    # 56 x 48, feet at y = 42


@lru_cache(maxsize=8)
def ring_sprite(r, big=False):
    """Town marker: a gold ring; the destination gets a second ring and a glow."""
    S, n = 4, int(r * 2 + 28)
    im = Image.new("RGBA", (n * S, n * S), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    c = n * S / 2
    d.ellipse([c - r * S, c - r * S, c + r * S, c + r * S], fill=(8, 14, 26, 235), outline=NAME + (255,), width=int(2.2 * S))
    d.ellipse([c - r * S * 0.34, c - r * S * 0.34, c + r * S * 0.34, c + r * S * 0.34], fill=NAME + (255,))
    if big:
        q = r + 6
        d.ellipse([c - q * S, c - q * S, c + q * S, c + q * S], outline=NAME + (200,), width=int(1.2 * S))
    im = im.reduce(S)
    if big:
        gl = Image.new("RGBA", im.size, (236, 176, 70, 0))
        gl.putalpha(im.getchannel("A").filter(ImageFilter.GaussianBlur(6)).point(lambda v: int(min(255, v * 1.3))))
        im = Image.alpha_composite(gl, im)
    return _premult(im)


@lru_cache(maxsize=1)
def glow_sprite():
    """Unit radial glow (additive), 128 px."""
    y, x = np.mgrid[0:128, 0:128].astype(np.float32)
    r = np.hypot(x - 63.5, y - 63.5) / 64.0
    a = np.clip(1 - r, 0, 1) ** 2.2
    return np.dstack([a * 255, a * 196, a * 96, a]).astype(np.float32)


@lru_cache(maxsize=64)
def label_sprite(name, gloss="", size=32, align="c", italic=False, gsize=29):
    """Label block: the period name in Cinzel (or a sea / river name in italics) with a small modern gloss
    under it. Returns (sprite, offset from the reference point to the sprite centre); the reference point is
    the middle of the name line at its left edge, right edge or centre."""
    if italic:
        top = text_layer(name, "cormi", size, color=WATER, tracking=1.0, shadow=5, shadow_alpha=0.9)
    else:
        top = text_layer(name, "cinzel", size, color=NAME, tracking=size * 0.07, shadow=6, shadow_alpha=0.95)
    lines = [top]
    if gloss:
        lines.append(text_layer(gloss, "cormi", gsize, color=GLOSS, tracking=0.6, shadow=5, shadow_alpha=0.95))
    m = [26 if (i == 0 and not italic) else 23 for i in range(len(lines))]     # text_layer margins (shadow * 3 + 8)
    tw = [ln.width - 2 * mm for ln, mm in zip(lines, m)]
    wid = max(tw) + 2 * 26
    step = int(size * 0.98)
    hgt = top.height + (step if gloss else 0)
    im = Image.new("RGBA", (wid, hgt), (0, 0, 0, 0))
    for i, ln in enumerate(lines):
        x = 26 if align == "l" else wid - 26 - tw[i] if align == "r" else (wid - tw[i]) // 2
        im.alpha_composite(ln, (x - m[i], i * step + (top.height - ln.height) // 2 * (i > 0) + (6 if i else 0)))
    rx = 26 if align == "l" else wid - 26 if align == "r" else wid / 2
    return _premult(im), (wid / 2 - rx, hgt / 2 - top.height / 2)


def stamp(out, spr, x, y, alpha=1.0, sx=1.0, sy=None, add=False, flip=False, rot=0.0):
    """Composite a sprite centred on (x, y) with sub-pixel placement, optional scale, mirror and rotation."""
    if alpha <= 0.003:
        return
    sy = sx if sy is None else sy
    h, w = spr.shape[:2]
    rad = math.hypot(w * sx, h * sy) / 2 if rot else None
    hw, hh = (rad, rad) if rot else (w * sx / 2, h * sy / 2)
    x0, y0 = max(0, int(math.floor(x - hw)) - 1), max(0, int(math.floor(y - hh)) - 1)
    x1, y1 = min(W, int(math.ceil(x + hw)) + 1), min(H, int(math.ceil(y + hh)) + 1)
    if x1 <= x0 or y1 <= y0:
        return
    c, s = math.cos(rot), math.sin(rot)
    a = np.array([[c * sx * (-1 if flip else 1), -s * sy], [s * sx * (-1 if flip else 1), c * sy]])
    t = a @ np.array([0.5 - w / 2, 0.5 - h / 2]) + np.array([x - x0 - 0.5, y - y0 - 0.5])
    patch = cv2.warpAffine(spr, np.hstack([a, t[:, None]]), (x1 - x0, y1 - y0), flags=cv2.INTER_LINEAR,
                           borderMode=cv2.BORDER_CONSTANT, borderValue=0)
    roi = out[y0:y1, x0:x1]
    if not add:
        roi *= 1 - patch[..., 3:] * alpha
    roi += patch[..., :3] * alpha


def _fx(p):
    """Screen points -> cv2 fixed-point coordinates (4 fractional bits)."""
    return np.round(np.clip(np.asarray(p, np.float64), -20000, 20000) * 16).astype(np.int32)


# ---------------------------------------------------------------- the scene
# Labels: (key, name, gloss, place, dx, dy, align, size, italic). dx, dy: screen offset of the reference point.
LABELS = [
    ("birka", "BIRKA", "", BIRKA, -10, -104, "l", 32, False),   # high above the dot (clear of the sail), reading
                                                                    # rightwards so it stays inside the left edge
    ("baltic", "Baltic Sea", "", (19.9, 56.3), 0, 0, "c", 32, True),
    ("ladoga", "ALDEIGJUBORG", "Staraya Ladoga", LADOGA, 20, -30, "l", 30, False),
    ("holm", "HÓLMGARÐR", "Novgorod", HOLMGARD, -16, 22, "r", 30, False),
    ("portage", "PORTAGE", "boats hauled overland", (31.8, 54.85), 118, 4, "c", 28, False),
    ("volga", "Volga", "", (46.03, 51.53), -14, 0, "r", 30, True),        # on the west bank of the gold line
    ("bolghar", "BOLGHAR", "Volga Bulgars", BOLGHAR, 16, -4, "l", 24, False),
    ("itil", "ITIL", "Khazar capital", ITIL, -16, -4, "r", 24, False),
    ("jurjan", "JURJAN", "", JURJAN, 24, 46, "r", 24, False),       # under the moored ship, above the caravan
    ("caspian", "Caspian Sea", "", (51.6, 43.6), 0, 0, "c", 30, True),
    ("camel", "BY CAMEL", "", (50.0, 35.2), -13, 80, "c", 28, False),
    ("serkland", "BAGHDAD", "capital of Serkland", BAGHDAD, -24, 4, "r", 32, False),   # Serkland: the caliphate
    ("kyiv", "KŒNUGARÐR", "Kyiv", KYIV, 52, -26, "l", 30, False),          # clear of the passing boat
    ("dnieper", "Dnieper", "", (32.06, 49.44), -16, 0, "r", 30, True),     # beside the line, not on the Bug
    ("rapids", "RAPIDS", "", RAPIDS, 30, 4, "l", 28, False),
    ("black", "Black Sea", "", (33.9, 43.95), 0, 0, "c", 30, True),
    ("mikla", "MIKLAGARÐR", "Constantinople", MIKLAGARD, 36, 10, "l", 38, False),
]
DOTS = [("birka", BIRKA, 7, False), ("ladoga", LADOGA, 6, False), ("holm", HOLMGARD, 6, False),
        ("kyiv", KYIV, 6, False), ("mikla", MIKLAGARD, 9, True), ("serkland", BAGHDAD, 7, False),
        ("bolghar", BOLGHAR, 5, False), ("itil", ITIL, 5, False), ("jurjan", JURJAN, 5, False)]


class VikingVoyage(Scene):
    """Relief-map flight from the Malaren valley to the two ends of the eastern routes.
    cues (DESIGN time): start, east=(a, b) "their voyages eastward", sweden=(a, b) "From Sweden",
    baghdad=(a, b) "toward Baghdad", miklagard=(a, b) "and Constantinople", end."""
    fin = 0.6
    fog = 0.05
    fog_color = (110, 130, 170)

    def __init__(self, t0, t1=None, cues=None, **kw):
        super().__init__(t0, t1, **kw)
        self.c = dict(CUES, **(cues or {}))
        self.relief = map3d.Relief("period")              # loaded here, before the render workers fork
        self.legs = legs()
        self._tl = {}
        boat_sprite(False), boat_sprite(True), camel_sprite(), glow_sprite()
        for lb in LABELS:
            label_sprite(lb[1], lb[2], lb[7], lb[6], lb[8])

    @staticmethod
    def shifted(dt):
        """The default cues moved by dt seconds (for a cut where the section sits elsewhere)."""
        return {k: tuple(x + dt for x in v) if isinstance(v, tuple) else v + dt for k, v in CUES.items()}

    # ---- timing: output-time anchors of the cues, the camera path and the arrival time of every label
    def timing(self):
        c, o = self.c, self.out_time
        key = tuple(round(o(x), 4) for x in (c["start"], *c["east"], *c["sweden"], *c["baghdad"], *c["miklagard"], c["end"]))
        if key in self._tl:
            return self._tl[key]
        from scipy.interpolate import PchipInterpolator
        T0, Te0, Te1, Ts0, Ts1, Tb0, Tb1, Tm0, Tm1, T1 = key
        L = self.legs
        tl = dict(T0=T0, T1=T1)
        # boat 1: the trunk, then without a stop down the Volga to the Caspian shore; then the caravan
        t_go, t_holm, t_casp, t_bagh = Te0 + 0.05, Ts0 + 0.15, Tb1 - 0.45, Tb1 + 0.08
        n1 = L["trunk"].length
        n2 = n1 + L["volga"].length
        tl["boat"] = PchipInterpolator([t_go - 1, t_go, t_holm, t_casp, t_casp + 1], [0, 0, n1, n2, n2])
        tl["caravan"] = (t_casp, t_bagh)
        tl["dnieper"] = (Tm0 - 0.25, Tm1 - 0.1)
        tl["n1"] = n1
        grid = np.linspace(T0, T1, 600)
        sb = np.clip(tl["boat"](grid), 0, n2)

        def when(s):                                       # output time at which boat 1 has travelled s
            return float(np.interp(s, sb + np.arange(len(grid)) * 1e-9, grid))

        def when_d(s):
            a, b = tl["dnieper"]
            return a + (b - a) * self._unease(s / L["dnieper"].length)

        port = [r for r in L["dnieper"].runs if r[0] == "portage"]
        pv = [r for r in L["volga"].runs if r[0] == "portage"][0]
        tl["stitch"] = [("volga", pv, when(n1 + L["volga"].cum[pv[1]]))] + \
                       [("dnieper", r, when_d(L["dnieper"].cum[r[1]])) for r in port]
        tl["on"] = dict(
            birka=T0 - 60.0, baltic=T0 + 0.35,
            ladoga=when(L["trunk"].near(*LADOGA)) - 0.1, holm=t_holm - 0.2,
            portage=tl["stitch"][0][2], volga=when(n1 + L["volga"].near(44.0, 56.33)),
            caspian=when(n1 + L["volga"].near(47.65, 45.66)), camel=t_casp + 0.05, serkland=t_bagh - 0.3,
            bolghar=when(n1 + L["volga"].near(*BOLGHAR)) - 0.05, itil=when(n1 + L["volga"].near(*ITIL)) + 0.3,
            jurjan=t_casp - 0.15,
            kyiv=when_d(L["dnieper"].near(*KYIV)) - 0.1, dnieper=when_d(L["dnieper"].near(*KYIV)) + 0.05,
            rapids=when_d(L["dnieper"].near(*RAPIDS)), black=when_d(L["dnieper"].near(31.41, 46.60)),
            mikla=tl["dnieper"][1] - 0.2)
        tl["off"] = dict(baltic=Ts0 - 0.15)
        # the flight: low over the Malaren valley, pulling back and tilting up to the wide view of the east
        end = map3d.fit([17.55, 32.3, 49.1, 55.17, 44.4, 28.98], [59.34, 60.0, 55.8, 37.25, 33.34, 41.02],
                        box=(120, 306, 900, 1236), pitch=54, heading=-20, fov=43)
        v = end.vec.copy()
        v[2] += math.log(1.035)
        v[4] -= 2.0
        tl["path"] = map3d.CamPath([
            (T0 - 4.5, map3d.Cam(19.7, 59.7, 0.255, pitch=35, heading=31, fov=46, cx=540, cy=1010)),   # pre-roll glide
            (T0, map3d.Cam(20.4, 59.75, 0.30, pitch=37, heading=26, fov=46, cx=540, cy=1010)),
            (Te1, map3d.Cam(26.2, 59.0, 0.50, pitch=43, heading=12, fov=45, cx=530, cy=900)),
            (t_holm + 0.1, map3d.Cam(33.0, 56.6, 0.69, pitch=48, heading=-5, fov=44, cx=515, cy=810)),
            (Tb0 + 0.55, end),
            (T1, map3d.Cam.from_vec(v))])
        self._tl[key] = tl
        return tl

    @staticmethod
    def _ease(u):
        u = clamp(u)
        return 0.35 * u + 0.65 * u * u * (3 - 2 * u)

    def _unease(self, p):
        lo, hi = 0.0, 1.0
        for _ in range(30):
            mid = (lo + hi) / 2
            lo, hi = (mid, hi) if self._ease(mid) < p else (lo, mid)
        return (lo + hi) / 2

    # ---- drawing
    def _routes(self, cam, T, tl, core, white):
        """Draw the travelled parts into the gold and white masks; return the heads for the tokens."""
        L = self.legs
        s1 = float(np.clip(tl["boat"](T), 0, tl["n1"] + L["volga"].length))
        a, b = tl["caravan"]
        sc = self._ease((T - a) / (b - a)) * L["caravan"].length
        a, b = tl["dnieper"]
        sd = self._ease((T - a) / (b - a)) * L["dnieper"].length
        heads = {}
        for name, s in (("trunk", min(s1, tl["n1"])), ("volga", s1 - tl["n1"]), ("caravan", sc), ("dnieper", sd)):
            if s <= 0 and name != "trunk":                # the boat waits at Birka before it sets out
                continue
            leg = L[name]
            runs, head = leg.drawn(s)
            for kd, pts, _done in runs:
                if kd == "portage":
                    continue
                if kd == "caravan":                        # dots at fixed places along the road
                    n = int(leg.length / 0.0072)
                    for q in np.linspace(0, leg.length, n)[1:]:
                        if q <= s:
                            sx, sy, z = cam.screen(leg.point(q)[0][None])
                            if z[0] > 1e-3:
                                cv2.circle(core, tuple(_fx([sx[0], sy[0]])), int(2.7 * 16), 255, -1, cv2.LINE_AA, 4)
                    continue
                for sp in cam.lines(pts):
                    cv2.polylines(core, [_fx(sp)], False, 255, 3 if kd == "river" else 6, cv2.LINE_AA, 4)
            heads[name] = (head, max(s, 0.0))
        for name, (kd, i0, i1), t_on in tl["stitch"]:      # portages: a white dashed stitch that breaks the line
            al = smooth((T - t_on) / 0.18)
            if al <= 0:
                continue
            sx, sy, z = cam.screen(L[name].xy[[i0, i1]])
            p0, p1 = np.array([sx[0], sy[0]]), np.array([sx[1], sy[1]])
            mid, dv = (p0 + p1) / 2, p1 - p0
            ln = max(float(np.hypot(*dv)), 21.0)             # never shorter than two readable dashes
            dv = dv / max(1e-6, float(np.hypot(*dv)))
            cv2.line(core, tuple(_fx(mid - dv * (ln / 2 + 1))), tuple(_fx(mid + dv * (ln / 2 + 1))), 0, 10, cv2.LINE_AA, 4)
            for k in (-1, 1):
                c0 = mid + dv * (k * ln * 0.27)
                cv2.line(white, tuple(_fx(c0 - dv * ln * 0.16)), tuple(_fx(c0 + dv * ln * 0.16)), int(255 * al), 3, cv2.LINE_AA, 4)
        al = smooth((T - tl["on"]["rapids"]) / 0.2)         # rapids: white ticks across the river
        if al > 0:
            j = int(np.argmin(((L["dnieper"].xy - map3d.xy(*RAPIDS)) ** 2).sum(1)))
            sx, sy, _z = cam.screen(L["dnieper"].xy[[j - 2, j, j + 2]])
            dv = np.array([sx[2] - sx[0], sy[2] - sy[0]])
            dv /= max(1e-6, float(np.hypot(*dv)))
            nv = np.array([-dv[1], dv[0]])
            for k in (-1.5, -0.5, 0.5, 1.5):
                c0 = np.array([sx[1], sy[1]]) + dv * k * 8.0
                cv2.line(white, tuple(_fx(c0 - nv * 8)), tuple(_fx(c0 + nv * 8)), int(255 * al), 2, cv2.LINE_AA, 4)
        return heads, s1

    def render(self, t):
        T = self.out_time(t)
        tl = self.timing()
        cam = tl["path"].at(T)
        out = self.relief.render(cam)
        fogrow = self.relief.row_fog
        self.last_depth = np.repeat((1 - fogrow[::4, None]).astype(np.float32), W // 4, 1)
        squash = math.sin(math.radians(cam.pitch))

        # origin: the Malaren valley and Gotland glow (no modern Sweden, no borders)
        pulse = 0.88 + 0.12 * math.sin(T * 2.4)
        a0 = pulse
        for (lon, lat), r, amp in (((17.25, 59.42), 0.016, 0.85), (BIRKA, 0.006, 0.7), (GOTLAND, 0.011, 0.6)):
            sx, sy, z = cam.ll(lon, lat)
            if z > 1e-3:
                k = cam.f / z * r / 64.0
                stamp(out, glow_sprite(), sx, sy, a0 * amp, k, k * squash, add=True)

        core, white = np.zeros((H, W), np.uint8), np.zeros((H, W), np.uint8)
        heads, s1 = self._routes(cam, T, tl, core, white)
        self._leaders(cam, T, tl, white)
        ys = np.nonzero(core.any(1))[0]
        if len(ys):                                        # gold line with a warm glow
            y0, y1 = max(0, ys[0] - 40), min(H, ys[-1] + 41)
            y0 -= y0 % 2
            y1 += (y1 - y0) % 2
            c = core[y0:y1]
            g = cv2.GaussianBlur(cv2.resize(c, None, fx=0.5, fy=0.5, interpolation=cv2.INTER_AREA), (0, 0), 5.0)
            g = cv2.resize(g, (W, y1 - y0), interpolation=cv2.INTER_LINEAR).astype(np.float32) * (2.0 / 255.0)
            roi = out[y0:y1]
            roi += (GLOW - roi) * np.clip(g, 0, 0.62)[..., None]
            roi += (LINE - roi) * (c.astype(np.float32) * (1 / 255.0))[..., None]
        ys = np.nonzero(white.any(1))[0]
        if len(ys):
            y0, y1 = ys[0], ys[-1] + 1
            out[y0:y1] += (WHITE - out[y0:y1]) * (white[y0:y1].astype(np.float32) * (1 / 255.0))[..., None]

        on, off = tl["on"], tl["off"]

        def alpha(key, fade=0.3):
            a = smooth((T - on[key]) / fade)
            return a * (1 - smooth((T - off[key]) / 0.4)) if key in off else a

        for key, (lon, lat), r, big in DOTS:               # town markers
            sx, sy, z = cam.ll(lon, lat)
            if z > 1e-3:
                stamp(out, ring_sprite(r, big), sx, sy, alpha(key, 0.25))

        # tokens: the boat leads the line (sail at sea, oars on the rivers); a camel walks the caravan road
        bob = math.sin(T * 5.2)
        for name, facing_left in (("volga", False), ("trunk", False), ("dnieper", True)):
            if name not in heads or (name == "trunk" and "volga" in heads):
                continue
            head, s = heads[name]
            if name == "dnieper":                          # moor just short of the city, so its marker stays visible
                head = self.legs[name].point(min(s, self.legs[name].length - 0.0085))[0]
            sx, sy, z = cam.screen(head[None])
            if z[0] <= 1e-3:
                continue
            k = float(np.clip((cam.f / z[0] / 2300.0) ** 0.4, 0.92, 1.3))
            a_in = smooth((T - tl["dnieper"][0]) / 0.25) if name == "dnieper" else 1.0
            w_sail = self.legs[name].sail(s)
            for spr, w in ((boat_sprite(True), 1 - w_sail), (boat_sprite(False), w_sail)):
                stamp(out, spr, sx[0], sy[0] - (55 - 34) * k + 3 + bob * 1.2, a_in * w, k, flip=facing_left, rot=bob * 0.035)
        if "caravan" in heads:
            head, s = heads["caravan"]
            head = self.legs["caravan"].point(min(s, self.legs["caravan"].length - 0.012))[0]
            sx, sy, z = cam.screen(head[None])
            if z[0] > 1e-3:
                step = abs(math.sin(T * 9.0)) * 1.6 if s < self.legs["caravan"].length else 0.0
                stamp(out, camel_sprite(), sx[0], sy[0] - (42 - 24) * 1.15 - 2 - step, smooth((T - tl["caravan"][0]) / 0.25), 1.15)

        for key, name, gloss, (lon, lat), dx, dy, align, size, italic in LABELS:
            a = alpha(key)
            if a <= 0:
                continue
            sx, sy, z = cam.ll(lon, lat)
            if z <= 1e-3:
                continue
            spr, (ox, oy) = label_sprite(name, gloss, size, align, italic)
            stamp(out, spr, sx + dx + ox, sy + dy + oy, a)
        return out

    def _leaders(self, cam, T, tl, white):
        """Hairlines from the PORTAGE label to each stitch."""
        lb = next(x for x in LABELS if x[0] == "portage")
        lx, ly, z = cam.ll(*lb[3])
        if z <= 1e-3:
            return
        spr, _ = label_sprite(lb[1], lb[2], lb[7], lb[6], lb[8])
        half = (spr.shape[1] - 52) / 2 + 6
        c0 = np.array([lx + lb[4], ly + lb[5]])
        for name, (kd, i0, i1), t_on in tl["stitch"]:
            al = smooth((T - t_on - 0.1) / 0.25)
            if al <= 0:
                continue
            sx, sy, _z = cam.screen(self.legs[name].xy[[i0, i1]].mean(0)[None])
            p = np.array([sx[0], sy[0]])
            q = c0 + np.array([np.clip(p[0] - c0[0], -half, half), -15.0 if p[1] < c0[1] - 12 else 0.0])
            if abs(p[0] - c0[0]) > half:
                q[1] = c0[1]
            dv = p - q
            n = float(np.hypot(*dv))
            if n > 26:
                cv2.line(white, tuple(_fx(q + dv / n * 4)), tuple(_fx(p - dv / n * 15)), int(150 * al), 1, cv2.LINE_AA, 4)
