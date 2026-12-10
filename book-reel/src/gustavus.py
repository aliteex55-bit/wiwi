"""Gustavus Adolphus's German campaign, 1630-1632: one camera flight over the tilted relief map (src/map3d.py,
period variant) in the look of the Viking voyage, whose route, sprite and label helpers it uses (src/vikings.py).

What the nine seconds show (research brief: Geijer, The History of the Swedes; Schiller, Geschichte des
Dreissigjaehrigen Kriegs; the battle articles of Britannica and Wikipedia; local histories of Muskoe, Erfelden,
Rain and Wemding):
  - the fleet sails from Alvsnabben in the Stockholm archipelago (June 1630) over the open Baltic, between Gotland
    and Oeland and west of Bornholm, and lands at Peenemuende on Usedom: 6 Jul 1630 (26 Jun O.S.), about 13,000 men;
  - the king crosses the lagoon by ship to Stettin (Jul 1630); then the march: up the Oder to Frankfurt an der
    Oder (stormed, Apr 1631), Spandau, the Elbe and the camp at Werben, back south east of the Elbe (never into
    Magdeburg, which Tilly sacked) to Wittenberg, Dueben and BREITENFELD (17 Sep 1631, 7 Sep O.S.);
  - the 'Priests' Alley': Halle, Erfurt, over the Thuringian Forest to Wuerzburg, down the Main to Frankfurt am Main,
    over the Rhine at Erfelden / Oppenheim and north along the left bank to MAINZ (Dec 1631, winter quarters);
  - 1632: Frankfurt, Wuerzburg, Nuremberg, the Danube at Donauwoerth, RAIN on the Lech (15 Apr 1632, 5 Apr O.S.),
    Augsburg, Ingolstadt (a failed siege: a dot, no claim, and no line through it afterwards), Landshut (occupied
    early May) and Freising, MUNICH (May 1632, surrendered without a fight), in June back north by Donauwoerth to
    the camp at Nuremberg (the Alte Veste), Erfurt, Naumburg and LUETZEN: 16 Nov 1632 (6 Nov O.S.), a Swedish
    victory in which the king fell.
Simplified as the brief allows: no winter zig-zags of 1630-31, no move to the Danube in Sep-Oct 1632.
Line grammar: by ship = gold dashes with a small ship of c. 1630 (three masts, high stern, no flag); on the march =
solid gold line. Where the army used the same road twice in opposite directions (the Main below Wuerzburg, the
Thuringian Forest road, Nuremberg - Donauwoerth) the two passes run side by side, each on its right (on its left
between Nuremberg and Donauwoerth, which keeps the June return clear of Rain). Battles: crossed swords.
Dates are New Style (the Gregorian calendar of the Catholic states and of most reference works) with Sweden's Old
Style in brackets on every full date. No borders, no states: the Holy Roman Empire of 1630 had none of today's.

While the title card is up the map keeps its labels, marks and the head of the route between y = 800 and 1260,
under the card's plate (y 220-780) and above the captions; whatever drifts out of that band fades and comes back
once the card has gone.

Cue times are given in DESIGN time; inside, everything runs on OUTPUT time anchored at those cues.
"""
from functools import lru_cache
import math

import cv2
import numpy as np
from PIL import Image, ImageDraw

from common import H, W, clamp, smooth, text_layer
import maps
import map3d
from scenes import Scene
from vikings import GLOSS, GLOW, LINE, NAME, WATER, Leg, _fx, _halo, _premult, glow_sprite, ring_sprite, stamp

# design-time cues: the scene, the title card over it, and the words the route is timed to
CUES = dict(start=64.9, card=(65.4, 71.0), land=66.3, stettin=67.62, march=(68.1, 68.95),
            sweep=(69.03, 72.78), end=73.9)

# ---------------------------------------------------------------- places (lon, lat)
P = dict(
    alvsnabben=(18.1837, 58.9843),      # fleet anchorage by Muskoe, Stockholm archipelago
    peenemunde=(13.776, 54.142), stettin=(14.56, 53.426), ffo=(14.551, 52.347), spandau=(13.212, 52.541),
    werben=(11.983, 52.862), wittenberg=(12.646, 51.866), duben=(12.585, 51.594), breitenfeld=(12.378, 51.418),
    halle=(11.97, 51.483), erfurt=(11.029, 50.978), wurzburg=(9.921, 49.79), ffm=(8.682, 50.111),
    oppenheim=(8.36, 49.855), mainz=(8.274, 49.999), nuremberg=(11.076, 49.458), donauworth=(10.778, 48.718),
    rain=(10.918, 48.691), augsburg=(10.898, 48.371), ingolstadt=(11.426, 48.767), munich=(11.575, 48.137),
    alteveste=(10.957, 49.463), naumburg=(11.81, 51.154),
    lutzen=(12.157, 51.256),            # the Schwedenstein, about 1 km east of the town on the Leipzig road
)
ARNSTADT, SCHLEUSINGEN, KONIGSHOFEN, SCHWEINFURT = (10.95, 50.83), (10.75, 50.51), (10.47, 50.30), (10.23, 50.05)
ASCHAFFENBURG, HANAU = (9.15, 49.97), (8.92, 50.13)
WEISSENBURG, MONHEIM = (10.97, 49.03), (10.86, 48.84)
LANDSHUT, MOOSBURG, FREISING = (12.152, 48.537), (11.935, 48.47), (11.749, 48.401)

# The voyage. No course was recorded: an open-water track (Landsort, between Gotland and Oeland, south of Oeland,
# north of Bornholm and down its west side, Greifswalder Oie), then Geijer's crossing of the lagoon: the Peenestrom
# past Wolgast, the Stettiner Haff, the Oder mouth and up the river to Stettin.
SEA = [P["alvsnabben"], (17.87, 58.70), (17.6, 57.3), (16.8, 56.0), (15.45, 55.56), (14.8, 55.42), (14.38, 55.12),
       (13.93, 54.25), P["peenemunde"]]
LAGOON = [P["peenemunde"], (13.78, 54.05), (13.815, 53.99), (13.87, 53.92), (14.0, 53.82), (14.3, 53.75), (14.584, 53.639),
          (14.61, 53.584), (14.618, 53.526), P["stettin"]]
# The march: (place key or None, lon, lat, lane, corner). lane 1 (-1) = this pass keeps to its right (left) of the
# road (roads used twice, in opposite directions); corner = the line turns
# sharply there (the smoothing restarts). Stettin - Frankfurt an der Oder lies on the Oder (Natural Earth 1:50m).
ODER = [(14.446, 53.275), (14.369, 53.106), (14.293, 53.027), (14.194, 52.982), (14.139, 52.933), (14.129, 52.878),
        (14.254, 52.783), (14.514, 52.646), (14.619, 52.528), (14.57, 52.431)]
MARCH = ([("stettin", *P["stettin"], 0, 0)] + [(None, lo, la, 0, 0) for lo, la in ODER] + [
    ("ffo", *P["ffo"], 0, 1),                     # Apr 1631, then west
    ("spandau", *P["spandau"], 0, 0), (None, 12.55, 52.41, 0, 0),          # Brandenburg
    (None, 11.97, 52.54, 0, 0),                   # the Elbe at Tangermuende
    ("werben", *P["werben"], 0, 1),               # the entrenched camp, Jul-Aug 1631; back south, east of the Elbe
    (None, 12.17, 52.70, 0, 0), (None, 12.32, 52.36, 0, 0), (None, 12.42, 52.06, 0, 0),
    ("wittenberg", *P["wittenberg"], 0, 0), ("duben", *P["duben"], 0, 0),
    ("breitenfeld", *P["breitenfeld"], 0, 1),     # 17 Sep 1631; then west
    ("halle", *P["halle"], 0, 0), ("erfurt", *P["erfurt"], 0, 0),
    (None, *ARNSTADT, 1, 0), (None, *SCHLEUSINGEN, 1, 0), (None, *KONIGSHOFEN, 1, 0), (None, *SCHWEINFURT, 1, 0),
    ("wurzburg", *P["wurzburg"], 1, 0), (None, *ASCHAFFENBURG, 1, 0), (None, *HANAU, 1, 0),
    ("ffm", *P["ffm"], 0, 1),                     # 27 Nov 1631; then south-west through the Ried
    (None, 8.41, 49.83, 0, 0),                    # over the Rhine at Erfelden, 17 Dec 1631
    ("oppenheim", *P["oppenheim"], 0, 0),
    ("mainz", *P["mainz"], 0, 1),                 # Dec 1631 - Mar 1632; then east
    (None, *P["ffm"], 0, 0), (None, *HANAU, 1, 0), (None, *ASCHAFFENBURG, 1, 0), (None, *P["wurzburg"], 1, 0),
    ("nuremberg", *P["nuremberg"], 0, 1),         # 31 Mar 1632; then south
    (None, *WEISSENBURG, -1, 0), (None, *MONHEIM, -1, 0),
    ("donauworth", *P["donauworth"], 0, 1), ("rain", *P["rain"], 0, 1), ("augsburg", *P["augsburg"], 0, 1),
    ("ingolstadt", *P["ingolstadt"], 0, 1),       # given up early May; never through it
    (None, *LANDSHUT, 0, 1), (None, *MOOSBURG, 0, 0), (None, *FREISING, 0, 0),
    ("munich", *P["munich"], 0, 1),               # 17 May 1632; in June back north by Donauwoerth
    (None, *P["donauworth"], -1, 0), (None, *MONHEIM, -1, 0), (None, *WEISSENBURG, -1, 0),
    ("alteveste", *P["alteveste"], 0, 1),         # the summer camp; the failed assault of 3-4 Sep 1632; then north
    (None, *SCHWEINFURT, 1, 0), (None, *KONIGSHOFEN, 1, 0), (None, *SCHLEUSINGEN, 1, 0), (None, *ARNSTADT, 1, 0),
    ("erfurt2", *P["erfurt"], 0, 1),
    ("naumburg", *P["naumburg"], 0, 0), (None, 11.97, 51.20, 0, 0),        # Weissenfels
    ("lutzen", *P["lutzen"], 0, 0)])
LANE = 4.5 / 6371.0                               # half the gap between two passes of one road: 4.5 km


# ---------------------------------------------------------------- routes
def _crom(pts, step):
    """Centripetal Catmull-Rom through projected points (N, 2), about `step` apart; returns the dense polyline and
    the index of every input point in it. Centripetal: no cusps or loops where segment lengths differ a lot."""
    pts = np.asarray(pts, np.float64)
    if len(pts) == 2:
        n = max(1, int(math.ceil(np.hypot(*(pts[1] - pts[0])) / step)))
        return pts[0] + (pts[1] - pts[0]) * np.linspace(0, 1, n + 1)[:, None], [0, n]
    p = np.vstack([2 * pts[0] - pts[1], pts, 2 * pts[-1] - pts[-2]])
    out, idx = [pts[0]], [0]
    for i in range(1, len(p) - 2):
        p0, p1, p2, p3 = p[i - 1], p[i], p[i + 1], p[i + 2]
        t0 = 0.0
        t1 = t0 + max(1e-9, np.hypot(*(p1 - p0))) ** 0.5
        t2 = t1 + max(1e-9, np.hypot(*(p2 - p1))) ** 0.5
        t3 = t2 + max(1e-9, np.hypot(*(p3 - p2))) ** 0.5
        n = max(1, int(math.ceil(np.hypot(*(p2 - p1)) / step)))
        for t in np.linspace(t1, t2, n + 1)[1:]:
            a1 = (t1 - t) / (t1 - t0) * p0 + (t - t0) / (t1 - t0) * p1
            a2 = (t2 - t) / (t2 - t1) * p1 + (t - t1) / (t2 - t1) * p2
            a3 = (t3 - t) / (t3 - t2) * p2 + (t - t2) / (t3 - t2) * p3
            b1 = (t2 - t) / (t2 - t0) * a1 + (t - t0) / (t2 - t0) * a2
            b2 = (t3 - t) / (t3 - t1) * a2 + (t - t1) / (t3 - t1) * a3
            out.append((t2 - t) / (t2 - t1) * b1 + (t - t1) / (t2 - t1) * b2)
        idx.append(len(out) - 1)
    return np.array(out), idx


def _track(ll, lanes=None, corners=None, step=0.00025):
    """Smoothed track through lon/lat waypoints -> (Leg, index of every waypoint on it). The smoothing restarts at
    corners; lane weights push the line sideways (to the right of travel) by up to LANE."""
    n = len(ll)
    lanes = np.zeros(n) if lanes is None else np.asarray(lanes, np.float64)
    cut = [0] + [i for i in range(1, n - 1) if corners is not None and corners[i]] + [n - 1]
    xy = map3d.xy([p[0] for p in ll], [p[1] for p in ll])
    dense, wts, idx = [xy[:1]], [lanes[:1]], [0]
    for a, b in zip(cut[:-1], cut[1:]):
        d, ix = _crom(xy[a:b + 1], step)
        w = np.interp(np.arange(len(d)), ix, lanes[a:b + 1])
        dense.append(d[1:])
        wts.append(w[1:])
        base = sum(len(q) for q in dense[:-1]) - 1
        idx += [base + k for k in ix[1:]]
    dense, wts = np.vstack(dense), np.concatenate(wts)
    if wts.any():
        tg = np.gradient(dense, axis=0)
        tg /= np.maximum(1e-12, np.hypot(tg[:, 0], tg[:, 1]))[:, None]
        dense = dense + np.stack([tg[:, 1], -tg[:, 0]], 1) * (wts * LANE)[:, None]
    lon, lat = map3d.unproject(dense[:, 0], dense[:, 1])
    return Leg([(a, b, "land") for a, b in zip(lon, lat)]), idx


@lru_cache(maxsize=1)
def routes():
    """dict(ship=Leg Alvsnabben - Stettin, march=Leg Stettin - Luetzen), arc length of the landing on the ship leg,
    and the arc length of every named stop of the march."""
    ship, si = _track(SEA + LAGOON[1:], corners=[0] * (len(SEA) - 1) + [1] + [0] * (len(LAGOON) - 1))
    march, mi = _track([m[1:3] for m in MARCH], [m[3] for m in MARCH], [m[4] for m in MARCH])
    stops = {m[0]: float(march.cum[i]) for m, i in zip(MARCH, mi) if m[0]}
    return dict(ship=ship, march=march), float(ship.cum[si[len(SEA) - 1]]), stops


# ---------------------------------------------------------------- sprites (float32, premultiplied RGB + alpha 0..1)
@lru_cache(maxsize=1)
def ship_sprite():
    """A ship of c. 1630 from the side, bow to the right: three masts, courses and topsails on the fore and main
    masts, a lateen mizzen, a spritsail under the bowsprit, the high square stern and the low beakhead of the
    period (the Vasa of 1628 has this rig). No flag. The anchor is the waterline."""
    S = 8
    im = Image.new("RGBA", (104 * S, 86 * S), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    wood, dark, pale, rope = (214, 172, 100, 255), (92, 62, 30, 255), (246, 238, 220, 255), (150, 126, 88, 255)

    def poly(pts, fill, outline=None, w=0.6):
        q = [(x * S, y * S) for x, y in pts]
        d.polygon(q, fill=fill)
        if outline:
            d.line(q + q[:1], fill=outline, width=max(1, int(w * S)))

    def line(pts, fill, w):
        d.line([(x * S, y * S) for x, y in pts], fill=fill, width=max(1, int(w * S)))

    for x0, y0, x1 in ((50, 4, 50), (74, 12, 74), (26, 17, 26)):             # main, fore, mizzen masts
        line([(x0, y0), (x1, 52)], wood, 1.3)
    line([(83, 49), (100, 37)], wood, 1.2)                                     # bowsprit
    for a, b in (((50, 5), (85, 47)), ((50, 5), (27, 18)), ((74, 13), (99, 38)), ((26, 18), (12, 38))):   # stays
        line([a, b], (214, 172, 100, 130), 0.45)

    def square(x, y0, y1, top, bot, belly):
        pts = [(x - top, y0), (x + top, y0), (x + bot, y1)]
        pts += [(x + bot * (1 - 2 * k / 8), y1 + belly * math.sin(math.pi * k / 8)) for k in range(1, 8)]
        pts += [(x - bot, y1)]
        poly(pts, pale, rope)
        line([(x - top - 1.2, y0), (x + top + 1.2, y0)], wood, 1.2)          # yard

    square(50, 7, 22, 10, 12.5, 2.2)                                          # main topsail
    square(50, 25, 43, 14.5, 16.5, 2.8)                                       # main course
    square(74, 14, 26, 7.5, 9.5, 1.8)                                         # fore topsail
    square(74, 29, 42, 11, 12.5, 2.4)                                         # fore course
    poly([(93, 41), (99, 41), (99.5, 50), (92.5, 50)], pale, rope, 0.5)      # spritsail
    line([(92, 41), (100, 41)], wood, 1.0)
    poly([(33, 16), (15, 35), (31, 37)], pale, rope)                         # lateen mizzen
    line([(34.5, 14.5), (13.5, 36.5)], wood, 1.1)
    hull = [(12, 34), (27, 36), (29, 40), (38, 41), (40, 46), (66, 47), (68, 43), (82, 44), (84, 49),
            (95, 52), (84, 54), (82, 60), (76, 64.5), (22, 64.5), (16, 60), (13.5, 48)]
    poly(hull, wood, dark, 0.7)
    line([(15, 55), (40, 56.5), (78, 56.5), (83, 53)], (150, 108, 56, 255), 0.8)   # the wales
    line([(14, 44), (38, 46.5), (66, 51), (83, 50)], (150, 108, 56, 255), 0.7)
    for x in range(44, 70, 6):                                                # gun ports
        d.rectangle([x * S, 51.5 * S, (x + 2.2) * S, 53.6 * S], fill=(70, 46, 22, 255))
    poly([(12, 34), (19, 35), (20, 46), (13.5, 48)], (232, 196, 120, 255), dark, 0.5)   # the carved stern
    return _premult(_halo(im.reduce(S // 2), 6).reduce(2))      # 104 x 86, waterline at y = 64.5


@lru_cache(maxsize=1)
def swords_sprite():
    """Crossed swords, the battle sign of the old atlases: straight blades, cross guards, pommels."""
    S, n = 8, 46
    im = Image.new("RGBA", (n * S, n * S), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    c = n / 2
    for sgn in (1, -1):
        ang = math.radians(45)
        u = np.array([sgn * math.cos(ang), -math.sin(ang)])         # from the hilt towards the point
        v = np.array([u[1], -u[0]])
        base = np.array([c, c]) - u * 15.5
        guard = base + u * 6.5
        tip = base + u * 31

        def P(q):
            return (q[0] * S, q[1] * S)

        d.polygon([P(guard + v * 1.5), P(tip - u * 3 + v * 1.1), P(tip), P(tip - u * 3 - v * 1.1), P(guard - v * 1.5)],
                  fill=NAME + (255,))
        d.line([P(guard + u * 2), P(tip - u * 5)], fill=(176, 140, 84, 255), width=int(0.6 * S))   # the fuller
        d.line([P(guard + v * 5), P(guard - v * 5)], fill=NAME + (255,), width=int(2.0 * S))       # cross guard
        d.line([P(base + u * 1.5), P(guard)], fill=(160, 112, 58, 255), width=int(2.2 * S))        # grip
        d.ellipse([P(base - np.array([2.0, 2.0])), P(base + np.array([2.0, 2.0]))], fill=NAME + (255,))  # pommel
    return _premult(_halo(im.reduce(S // 2), 5, 0.75).reduce(2))


@lru_cache(maxsize=1)
def cross_sprite():
    """A small ivory Latin cross: where the king fell at Luetzen."""
    S = 8
    im = Image.new("RGBA", (30 * S, 40 * S), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    ivory = (246, 240, 226, 255)
    d.rectangle([13.6 * S, 6 * S, 16.4 * S, 34 * S], fill=ivory)
    d.rectangle([7.5 * S, 12.6 * S, 22.5 * S, 15.4 * S], fill=ivory)
    return _premult(_halo(im.reduce(S // 2), 4, 0.8).reduce(2))


@lru_cache(maxsize=64)
def tag_sprite(name, lines=(), size=30, align="l", lsize=26):
    """Label block: the place name in Cinzel, then one or two italic lines (date, gloss). Returns (sprite, offset
    from the reference point to the sprite centre); the reference point is the middle of the name line at its
    left edge, right edge or centre."""
    rows = [text_layer(name, "cinzel", size, color=NAME, tracking=size * 0.07, shadow=6, shadow_alpha=0.95)]
    rows += [text_layer(t, "cormi", lsize, color=GLOSS, tracking=0.6, shadow=5, shadow_alpha=0.95) for t in lines]
    m = [26] + [23] * len(lines)                         # text_layer margins (shadow * 3 + 8)
    tw = [r.width - 2 * mm for r, mm in zip(rows, m)]
    wid = max(tw) + 2 * 26
    ys = [0]
    for i in range(1, len(rows)):
        ys.append(ys[-1] + (int(size * 0.98) if i == 1 else int(lsize * 1.02)))
    ys = [y + (rows[0].height - r.height) // 2 + (5 if i else 0) for i, (y, r) in enumerate(zip(ys, rows))]
    hgt = max(y + r.height for y, r in zip(ys, rows))
    im = Image.new("RGBA", (wid, hgt), (0, 0, 0, 0))
    for i, r in enumerate(rows):
        x = 26 if align == "l" else wid - 26 - tw[i] if align == "r" else (wid - tw[i]) // 2
        im.alpha_composite(r, (x - m[i], ys[i]))
    rx = 26 if align == "l" else wid - 26 if align == "r" else wid / 2
    return _premult(im), (wid / 2 - rx, hgt / 2 - rows[0].height / 2)


# ---------------------------------------------------------------- crisp coastline
@lru_cache(maxsize=1)
def coast():
    """Natural Earth 1:50m coastline near the map (projected points and the cuts between the lines): drawn crisp
    in screen space over the soft coast of the texture, like the rivers."""
    lines = []
    lo, hi = map3d.xy([2.0, 28.0], [44.0, 63.0])
    for ln in maps.geodata()["coast"]:
        if ln[:, 0].max() < lo[0] - 0.05 or ln[:, 0].min() > hi[0] + 0.05 or ln[:, 1].max() < -0.12 or ln[:, 1].min() > 0.2:
            continue
        lines.append(ln)
    return np.concatenate(lines), np.cumsum([len(x) for x in lines])[:-1]


def draw_coast(cam, out, row_alpha, color=(150, 182, 218)):
    pts, cuts = coast()
    sx, sy, zc = cam.screen(pts)
    sp = np.round(np.clip(np.stack([sx, sy], 1), -20000, 20000) * 16).astype(np.int32)
    groups = []
    for p, z in zip(np.split(sp, cuts), np.split(zc, cuts)):
        if z.min() <= 2e-3 or p[:, 0].max() < 0 or p[:, 0].min() > W * 16 or p[:, 1].max() < 0 or p[:, 1].min() > H * 16:
            continue
        groups.append(p)
    if not groups:
        return
    mask = np.zeros((H, W), np.uint8)
    cv2.polylines(mask, groups, False, 255, 1, cv2.LINE_AA, 4)
    ys = np.nonzero(mask.any(1))[0]
    if len(ys):
        y0, y1 = ys[0], ys[-1] + 1
        a = (mask[y0:y1].astype(np.float32) * (1 / 255.0) * row_alpha[y0:y1, None].astype(np.float32))[..., None]
        out[y0:y1] += (np.array(color, np.float32) - out[y0:y1]) * a


# ---------------------------------------------------------------- the scene
DATE = dict(land="6 Jul 1630 (26 Jun O.S.)", breit="17 Sep 1631 (7 Sep O.S.)", rain="15 Apr 1632 (5 Apr O.S.)",
            lutzen="16 Nov 1632 (6 Nov O.S.)")
# Labels: (key, name, lines, place, dx, dy, align, size). dx, dy: screen offset of the reference point.
LABELS = [
    ("alvsnabben", "ÄLVSNABBEN", ("the fleet sails, Jun 1630",), P["alvsnabben"], 22, -6, "l", 26),
    ("peenemunde", "USEDOM · PEENEMÜNDE", ("landing, " + DATE["land"], "about 13,000 men"), P["peenemunde"],
     -46, -8, "r", 27),
    ("stettin", "STETTIN", ("Jul 1630 · today Szczecin",), P["stettin"], -22, 4, "r", 26),
    ("ffo", "FRANKFURT", ("an der Oder, Apr 1631",), P["ffo"], 0, 40, "c", 27),       # the other Frankfurt is
    ("breitenfeld", "BREITENFELD", (DATE["breit"],), P["breitenfeld"], 26, 6, "l", 29),  # left unnamed
    ("mainz", "MAINZ", ("on the Rhine", "Dec 1631"), P["mainz"], -22, -6, "r", 29),
    ("nuremberg", "NUREMBERG", ("1632",), P["nuremberg"], 22, -4, "l", 26),
    ("rain", "RAIN", ("on the Lech", DATE["rain"]), P["rain"], -36, -4, "r", 29),
    ("munich", "MUNICH", ("May 1632",), P["munich"], 22, -2, "l", 29),
    ("lutzen", "LÜTZEN", (DATE["lutzen"], "a victory · the king falls"), P["lutzen"], 34, 62, "c", 32),
    ("baltic", "Baltic Sea", (), (16.15, 55.05), 0, 0, "c", 30),
    ("elbe", "Elbe", (), (11.12, 53.12), 0, 0, "c", 26),
    ("rhine", "Rhine", (), (8.36, 49.36), 0, 0, "c", 26),
    ("danube", "Danube", (), (12.55, 48.86), 0, 0, "c", 26),
]
WATER_LABELS = {"baltic", "elbe", "rhine", "danube"}
DOTS = ["alvsnabben", "peenemunde", "stettin", "spandau", "werben", "wittenberg", "erfurt", "wurzburg", "ffm",
        "oppenheim", "mainz", "nuremberg", "augsburg", "ingolstadt", "munich", "naumburg"]
BATTLES = ["ffo", "breitenfeld", "rain", "lutzen"]


class GustavusCampaign(Scene):
    """Relief-map flight from the Stockholm archipelago to Luetzen. cues (DESIGN time): start, card=(a, b) the
    title card over the map, land (the fleet at Peenemuende), stettin, march=(a, b) Stettin - Frankfurt an der
    Oder, sweep=(a, b) "And his revolutionary campaigns across Europe.", end."""
    fin = 0.5
    fog = 0.05
    fog_color = (110, 130, 170)

    def __init__(self, t0, t1=None, cues=None, **kw):
        super().__init__(t0, t1, **kw)
        self.c = dict(CUES, **(cues or {}))
        self.relief = map3d.Relief("period")              # loaded here, before the render workers fork
        self.legs, self.s_land, self.stops = routes()
        self._tl = {}
        ship_sprite(), swords_sprite(), cross_sprite(), glow_sprite(), coast()
        for lb in LABELS:
            self._label(lb)

    @staticmethod
    def shifted(dt):
        """The default cues moved by dt seconds (for a cut where the section sits elsewhere)."""
        return {k: tuple(x + dt for x in v) if isinstance(v, tuple) else v + dt for k, v in CUES.items()}

    @staticmethod
    def _label(lb):
        key, name, lines, _pl, _dx, _dy, align, size = lb
        if key in WATER_LABELS:
            return _premult(text_layer(name, "cormi", size, color=WATER, tracking=1.0, shadow=5, shadow_alpha=0.9)), (0, 0)
        return tag_sprite(name, lines, size, align)

    # ---- timing: output-time anchors of the cues, the camera path and the arrival time of every stop
    def timing(self):
        c, o = self.c, self.out_time
        key = tuple(round(o(x), 4) for x in (c["start"], *c["card"], c["land"], c["stettin"], *c["march"],
                                               *c["sweep"], c["end"]))
        if key in self._tl:
            return self._tl[key]
        from scipy.interpolate import PchipInterpolator
        T0, Tc0, Tc1, Tl, Ts, Tm0, Tm1, Tw0, Tw1, T1 = key
        L, st = self.legs, self.stops
        tl = dict(T0=T0, T1=T1, card=(Tc0, Tc1))
        # the ship: sails just before the cut, lands, and crosses the lagoon to Stettin
        n_ship = L["ship"].length
        tl["ship"] = PchipInterpolator([T0 - 1.4, T0 - 0.35, Tl, Tl + 0.12, Ts, Ts + 1],
                                       [0, 0, self.s_land, self.s_land, n_ship, n_ship])
        # the march: slow up the Oder to Frankfurt, then the sweep, timed to the words; Luetzen just after "Europe."
        dw = Tw1 - Tw0
        sched = [(Tm0 - 1.0, 0.0), (Tm0, 0.0), (Tm1, "ffo"), (Tw0 + 0.08 * dw, "werben"),
                 (Tw0 + 0.27 * dw, "breitenfeld"), (Tw0 + 0.37 * dw, "erfurt"), (Tw0 + 0.565 * dw, "mainz"),
                 (Tw0 + 0.69 * dw, "nuremberg"), (Tw0 + 0.743 * dw, "rain"), (Tw0 + 0.857 * dw, "munich"),
                 (Tw0 + 0.947 * dw, "alteveste"), (Tw0 + 1.051 * dw, "erfurt2"), (Tw1 + 0.32, "lutzen")]
        tt = [a for a, _ in sched] + [Tw1 + 1.32]
        ss = [b if isinstance(b, float) else st[b] for _, b in sched] + [L["march"].length]
        tl["march"] = PchipInterpolator(tt, ss)
        grid = np.linspace(Tm0, Tw1 + 0.4, 800)
        sg = np.maximum.accumulate(np.clip(tl["march"](grid), 0, L["march"].length))

        def when(s):                                       # output time at which the march has come s far
            return float(np.interp(s, sg + np.arange(len(grid)) * 1e-12, grid))

        tl["at"] = {k: when(v) for k, v in st.items()}
        on = {k: tl["at"].get(k, 0.0) - 0.05 for k in P}
        on.update(alvsnabben=T0 - 1.0, peenemunde=Tl - 0.1, stettin=Ts - 0.12, baltic=T0 + 0.1,
                  elbe=Tc1 + 0.1, rhine=Tc1 + 0.2, danube=Tc1 + 0.45)
        tl["on"] = on
        tl["off"] = dict(baltic=Tl + 0.4)
        # the flight: down the Baltic behind the ship, the landing, Pomerania, then the whole campaign region in the
        # band under the title card, and the overview once the card has gone
        H8 = 8.0                                          # north up in central Germany (meridians converge)

        def frame(keys, box, pitch, zoom=1.0):
            cam = map3d.fit([P[k][0] for k in keys], [P[k][1] for k in keys], box=box, pitch=pitch, heading=H8, fov=40)
            v = cam.vec.copy()
            v[2] -= math.log(zoom)
            return map3d.Cam.from_vec(v)

        sweep = ["werben", "ffo", "spandau", "breitenfeld", "mainz", "wurzburg", "ffm", "erfurt"]
        whole = ["peenemunde", "stettin", "ffo", "werben", "mainz", "munich", "rain", "lutzen", "nuremberg"]
        tl["path"] = map3d.CamPath([
            (T0 - 0.6, map3d.Cam(18.05, 58.85, 0.135, pitch=46, heading=3, fov=40, cx=560, cy=900)),
            (T0 + 0.55, map3d.Cam(16.7, 56.55, 0.16, pitch=48, heading=4, fov=40, cx=540, cy=930)),
            (Tl - 0.05, map3d.Cam(14.15, 54.05, 0.115, pitch=50, heading=6, fov=40, cx=590, cy=960)),
            (Ts + 0.2, map3d.Cam(14.2, 53.55, 0.112, pitch=51, heading=6.5, fov=40, cx=600, cy=1010)),
            (Tm1 - 0.1, frame(sweep, (190, 860, 930, 1215), 53)),
            (Tw0 + 0.5 * dw, frame(sweep, (190, 860, 930, 1215), 53, 1.02)),
            (Tw0 + 0.78 * dw, frame(whole, (200, 330, 900, 1225), 57)),
            (T1 + 0.6, frame(whole, (200, 330, 900, 1225), 57, 1.035))])
        self._tl[key] = tl
        return tl

    # ---- drawing
    def _card(self, T, tl):
        """Strength of the title card over the map (0..1)."""
        a, b = tl["card"]
        return smooth((T - a) / 0.45) * (1 - smooth((T - (b - 0.45)) / 0.45))

    @staticmethod
    def _band(y0, y1, card):
        """Visibility of something spanning rows y0..y1 while the card is up: only between its plate and the captions."""
        f = smooth((y0 - 772) / 36) * smooth((1296 - y1) / 36)
        return 1 - card * (1 - f)

    def _dashes(self, cam, leg, s, mask, period=0.0042, duty=0.58, width=4):
        """The travelled part of a ship leg as dashes fixed to the map."""
        k = 0
        while k * period < s:
            a, b = k * period, min(s, k * period + period * duty)
            k += 1
            if b <= a:
                continue
            i0, i1 = np.searchsorted(leg.cum, [a, b])
            pts = np.vstack([leg.point(a)[0], leg.xy[i0:i1], leg.point(b)[0]])
            for sp in cam.lines(pts):
                cv2.polylines(mask, [_fx(sp)], False, 255, width, cv2.LINE_AA, 4)

    def render(self, t):
        T = self.out_time(t)
        tl = self.timing()
        cam = tl["path"].at(T)
        out = self.relief.render(cam)
        fogrow = self.relief.row_fog
        self.last_depth = np.repeat((1 - fogrow[::4, None]).astype(np.float32), W // 4, 1)
        draw_coast(cam, out, (1 - fogrow) * 0.55)
        card = self._card(T, tl)
        L = self.legs

        # routes: the voyage in dashes, the march as a solid line, both gold with a warm glow
        s_ship = float(np.clip(tl["ship"](T), 0, L["ship"].length))
        s_march = float(np.clip(tl["march"](T), 0, L["march"].length))
        core = np.zeros((H, W), np.uint8)
        if s_ship > 0:
            self._dashes(cam, L["ship"], s_ship, core)
        if s_march > 0:
            runs, _head = L["march"].drawn(s_march)
            for _kd, pts, _done in runs:
                for sp in cam.lines(pts):
                    cv2.polylines(core, [_fx(sp)], False, 255, 5, cv2.LINE_AA, 4)
        ys = np.nonzero(core.any(1))[0]
        if len(ys):
            y0, y1 = max(0, ys[0] - 40), min(H, ys[-1] + 41)
            y0 -= y0 % 2
            y1 += (y1 - y0) % 2
            rows = np.arange(y0, y1)
            dim = (1 - card * 0.7 * (1 - np.clip((rows - 740) / 60.0, 0, 1)))[:, None].astype(np.float32)
            c = core[y0:y1].astype(np.float32) * (1 / 255.0) * dim
            g = cv2.GaussianBlur(cv2.resize(core[y0:y1], None, fx=0.5, fy=0.5, interpolation=cv2.INTER_AREA), (0, 0), 5.0)
            g = cv2.resize(g, (W, y1 - y0), interpolation=cv2.INTER_LINEAR).astype(np.float32) * (2.0 / 255.0) * dim
            roi = out[y0:y1]
            roi += (GLOW - roi) * np.clip(g, 0, 0.62)[..., None]
            roi += (LINE - roi) * c[..., None]

        on, off = tl["on"], tl["off"]

        def alpha(key, fade=0.25):
            a = smooth((T - on[key]) / fade)
            return a * (1 - smooth((T - off[key]) / 0.35)) if key in off else a

        # town markers, battle marks
        for key in DOTS:
            sx, sy, z = cam.ll(*P[key])
            if z > 1e-3:
                big = key in ("peenemunde",)
                stamp(out, ring_sprite(6 if big else 4.5, big), sx, sy, alpha(key, 0.2) * self._band(sy - 8, sy + 8, card))
        # the march's head: a bright point that goes out at Luetzen, where a small cross marks the king's death
        done = smooth((T - tl["at"]["lutzen"] - 0.1) / 0.6)
        sw = swords_sprite()
        for key in BATTLES:
            sx, sy, z = cam.ll(*P[key])
            if z > 1e-3:
                a = alpha(key, 0.18) * (1 - 0.8 * done if key == "lutzen" else 1)
                pop = 1 + 0.35 * math.exp(-max(0.0, T - on[key]) / 0.12) * (T >= on[key])
                stamp(out, sw, sx, sy, a * self._band(sy - 16, sy + 16, card), 0.64 * pop)

        if 0 < s_march:
            head = L["march"].point(s_march)[0]
            sx, sy, z = cam.screen(head[None])
            if z[0] > 1e-3:
                stamp(out, glow_sprite(), sx[0], sy[0], 0.9 * (1 - 0.75 * done), 0.34, add=True)
        if done > 0:                                       # on Luetzen's own swords, never beside Breitenfeld's
            sx, sy, z = cam.ll(*P["lutzen"])
            if z > 1e-3:
                stamp(out, glow_sprite(), sx, sy - 5, 0.3 * done, 0.28, add=True)
                stamp(out, cross_sprite(), sx, sy - 5, done, 0.95)
        # the ship: sails ahead of its wake; it faces the way it is going
        if 0 < s_ship:
            leg = L["ship"]
            hs = min(s_ship, leg.length - 0.0006)
            p0, p1 = leg.point(max(0, hs - 0.004))[0], leg.point(min(leg.length, hs + 0.004))[0]
            sx, sy, z = cam.screen(np.vstack([p0, p1, leg.point(hs)[0]]))
            if z[2] > 1e-3:
                left = smooth((sx[0] - sx[1]) / 6.0 + 0.5)
                bob = math.sin(T * 5.2)
                kk = float(np.clip((cam.f / z[2] / 2300.0) ** 0.4, 0.62, 0.95))
                a_ship = 1 - smooth((T - tl["at"].get("ffo", T + 9) + 0.6) / 0.5)
                for flip, wgt in ((True, left), (False, 1 - left)):
                    stamp(out, ship_sprite(), sx[2], sy[2] - (64.5 - 43) * kk + 2 + bob * 1.2, a_ship * wgt, kk,
                          flip=flip, rot=bob * 0.03)

        for lb in LABELS:
            key, name, lines, (lon, lat), dx, dy, align, size = lb
            a = alpha(key)
            if a <= 0:
                continue
            sx, sy, z = cam.ll(lon, lat)
            if z <= 1e-3:
                continue
            spr, (ox, oy) = self._label(lb)
            cy = sy + dy + oy
            a *= self._band(cy - spr.shape[0] / 2 + 16, cy + spr.shape[0] / 2 - 16, card)
            stamp(out, spr, sx + dx + ox, cy, a * (0.85 if key in WATER_LABELS else 1.0))
        return out
