"""Edit decisions for each version: audio edit, scenes, overlays, weather, captions."""
import json

import numpy as np
from scipy.ndimage import gaussian_filter1d

from common import BUILD
from captions import Captions
from fx import Weather
from overlays import DateStamp, Lines, OpeningCounter, TitleCard, YearRoll
from flag3d import ClothFlagScene
from lower3 import Labels
from vikings import VikingVoyage
from gustavus import GustavusCampaign
from book3d import Book3DScene
from scenes import (Dark, EmberScene, IcyEurope, NatoMap, Night, NorwayMap,
                    PaintingScene, SwedenFracture)


def load_words(name="words.json"):
    return json.load(open(BUILD / name))


# The edit (scenes, titles, cues, music) was authored against the first narration take, whose word
# timings are kept in build/words_v1.json ("design time"). The current take (build/words.json) reads
# the same script, so word i of one is word i of the other: a map anchored on every word turns design
# time into output time, and the whole edit follows the new voice.
class Warp:
    """Monotone map from design time to output time through (design, output) anchor pairs, smoothed
    so that motion speeds change gently; slope 1 outside the anchors."""

    def __init__(self, pairs, smooth=0.25, step=0.01):
        pairs = sorted(pairs)
        xs, ys = [], []
        for x, y in pairs:
            if not xs or (x > xs[-1] + 1e-6 and y > ys[-1] + 1e-6):
                xs.append(x)
                ys.append(y)
        xs = [xs[0] - 1000] + xs + [xs[-1] + 1000]
        ys = [ys[0] - 1000] + ys + [ys[-1] + 1000]
        self.gx = np.arange(xs[1] - 30, xs[-2] + 90, step)
        gy = np.interp(self.gx, xs, ys)
        self.gy = gaussian_filter1d(gy, smooth / step, mode="nearest") if smooth > 0 else gy

    def fwd(self, t):
        return self._map(t, self.gx, self.gy)

    def inv(self, t):
        return self._map(t, self.gy, self.gx)

    @staticmethod
    def _map(t, a, b):
        t = float(t)
        if t < a[0]:
            return float(b[0] - (a[0] - t))
        if t > a[-1]:
            return float(b[-1] + (t - a[-1]))
        return float(np.interp(t, a, b))


def word_pairs(old, new):
    assert len(old) == len(new) and all(o["t"] == n["t"] for o, n in zip(old, new)), "takes differ"
    return [(o["s"], n["s"]) for o, n in zip(old, new)] + [(o["e"], n["e"]) for o, n in zip(old, new)]


_LEVEL = None


def speech_level(t):
    """Loudest 300-4000 Hz level (dB) of the current take within 40 ms of t."""
    global _LEVEL
    if _LEVEL is None:
        from align import speech_band_db
        _LEVEL = speech_band_db()[0]
    i = int(round(t * 100))
    w = _LEVEL[max(0, i - 4):i + 5]
    return float(w.max()) if len(w) else -120.0


def quiet_point(target, lo, hi, quiet=-45.0):
    """The point of [lo, hi] nearest target where the voice is quiet (else the quietest one)."""
    if hi <= lo:
        return (lo + hi) / 2
    ts = np.arange(lo, hi + 1e-9, 0.01)
    lv = np.array([speech_level(t) for t in ts])
    ok = lv <= quiet
    cost = np.abs(ts - np.clip(target, lo, hi)) + np.where(ok, 0.0, 100.0 + lv)
    return float(ts[int(np.argmin(cost))])


def cut_points(seg, v1, cur, take_end):
    """A cut of the first take -> the same cut in the current one: the same words, with the old lead-in
    and tail where the new pauses allow, never reaching into a neighbouring word, and snapped to silence."""
    a, b = seg[:2]
    ids = [i for i, w in enumerate(v1) if w["s"] >= a - 0.02 and w["e"] <= b + 0.35 and w["s"] < b]
    f, l = ids[0], ids[-1]
    if a <= 0:
        a2 = 0.0 if cur[f]["s"] < 0.15 else quiet_point(cur[f]["s"] - 0.12, 0.0, cur[f]["s"] - 0.03)
    else:
        prev = cur[f - 1]["e"] if f else 0.0
        gap = cur[f]["s"] - prev
        a2 = quiet_point(cur[f]["s"] - (v1[f]["s"] - a), prev + 0.4 * gap, cur[f]["s"] - 0.03)
    if l + 1 >= len(cur):
        b2 = min(take_end, cur[l]["e"] + (b - v1[l]["e"]))
    else:
        nxt = cur[l + 1]["s"]
        gap = nxt - cur[l]["e"]
        b2 = quiet_point(cur[l]["e"] + (b - v1[l]["e"]), cur[l]["e"] + 0.05, nxt - max(0.12, 0.5 * gap))
    return a2, b2


def take_length():
    import subprocess
    from common import ROOT
    return float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0",
                                 str(ROOT / "assets" / "narration.mp3")], capture_output=True, text=True,
                                check=True).stdout)


def retime(segments):
    """Design-time segments -> (Warp for output time, segments cut from the current take)."""
    v1, cur = load_words("words_v1.json"), load_words()
    end = take_length()
    out, pairs = [], []
    for k, seg in enumerate(segments):
        a, b, o = seg[:3]
        a2, b2 = cut_points(seg, v1, cur, end)
        if k == 0:
            o2 = o
        else:
            pa, pb, po = segments[k - 1][:3]
            qa, qb, qo = out[-1][:3]
            o2 = qo + (qb - qa) + (o - (po + pb - pa))     # keep the gap between pieces
        out.append((a2, b2, o2) + tuple(seg[3:]))
        pairs += [(o, o2), (o + b - a, o2 + b2 - a2)]
    pairs += word_pairs(map_words(v1, segments), map_words(cur, out))
    return Warp(pairs), out


class Version:
    def __init__(self, name, duration, segments, scenes, overlays, weather, flashes, suppress, music, lift=()):
        # scenes, overlays, flashes, weather, suppress and music are given in design time
        self.name = name
        self.design_duration = duration
        self.design_segments = segments
        self.scenes = scenes
        self.overlays = overlays
        self.flashes = flashes            # [(t, strength, (r,g,b))]
        self.warp, self.segments = retime(segments)   # segments: [(src_a, src_b, out_t)] of the current take
        self.duration = self.warp.fwd(duration)
        f = self.warp.fwd
        self.weather = Weather([(f(k[0]),) + tuple(k[1:]) for k in weather.keys], self.duration + 1)
        self.music = retime_music(music, f)
        self.words = map_words(load_words(), self.segments)    # output time
        self.captions = Captions(self.words, [(f(a), f(b)) for a, b in suppress],
                                 [(f(a), f(b), y) for a, b, y in lift])
        # each scene lasts until the next one has fully faded in
        for i, s in enumerate(scenes):
            if i + 1 < len(scenes):
                s.t1 = scenes[i + 1].t0 + scenes[i + 1].fin
            else:
                s.t1 = duration + 1
            s.clock = f                   # design time -> output time, for motion that must stay even


def retime_music(m, f):
    return dict(chords=[(f(t), c, v) for t, c, v in m["chords"]],
                hits=[(f(t), k, g) for t, k, g in m["hits"]],
                risers=[(f(t), d) for t, d in m["risers"]],
                pulse=[(f(a), f(b), v) for a, b, v in m["pulse"]],
                wind=[(f(t), v) for t, v in m["wind"]],
                dips=[(f(a), f(b), v) for a, b, v in m.get("dips", [])],
                end=f(m["end"]))


def map_words(words, segments):
    out = []
    for seg in segments:
        a, b, o = seg[:3]
        for w in words:
            if w["s"] >= a - 0.02 and w["e"] <= b + 0.35 and w["s"] < b:
                out.append(dict(w, s=w["s"] - a + o, e=min(w["e"], b) - a + o))
    return out


GOLDF = (255, 214, 140)
WHITE = (255, 255, 255)
REDF = (255, 90, 70)


# ======================================================================= motion layers on the stills (src/motion.py;
# masks: src/motion_masks.py). Positions in key-frame px, speeds in key px per second.
# the river runs past the moored boat: ripples travel over the mirror, the reflections stay and wobble
# and mist drifts through the far forest behind the boat (only at far depths, so it passes behind the near trunks)
RIVER_RUS = [dict(kind="water_ripple", mask="water", hold="hold", horizon=560, scale=40, amp=2.0, drift=(-14, 0),
                  squash=3.0, shimmer=0.04),
             dict(kind="mist", mask="mist", flow=(10, 0), scale=70, stretch=2.5, opacity=0.3, cover=0.6, soft=1.4,
                  evolve=0.04)]
# the smoke over the far end of the street rises and churns behind the palms; a faint dust haze drifts over the far
# street (far depth only: it never crosses the walkers or the cars)
IRAQ_SMOKE = [dict(kind="smoke_drift", mask="smoke", hold="hold", layers="bg", flow=(-3.5, -12), period=3.5,
                   spread=0.02, axis=480, turb=2.5, turb_scale=50, turb_speed=0.15),
              dict(kind="mist", mask="dust", flow=(12, 0), scale=60, stretch=3.0, opacity=0.14, cover=0.5, soft=1.0,
                   evolve=0.06)]
# Stockholm at night from above: the reflected city lights shimmer in the channel (the moored boats stay still)
NOW_STOCKHOLM = [dict(kind="water_ripple", mask="water", horizon=-800, bottom=390, scale=22, amp=1.6, drift=(-9, 0),
                      squash=2.0, aspect=3.0, chop=0.5, shimmer=0.06)]
# Stockholm in a storm: wind-driven chop travels over the harbour, the clouds roll in from the right (faster
# overhead); the quay, the boats, the roofs, chimneys and antennas never move
STORM = [dict(kind="water_flow", mask="water", hold="hold", flow=(-12, 3), horizon=700, period=4.0,
              ripple=dict(horizon=700, scale=55, amp=3.0, drift=(-22, 5), squash=3.0, chop=0.6, shimmer=0.06)),
         dict(kind="sky_drift", mask="sky", hold="hold", field="skyflow", vmax=20, period=4.0, turb=1.5, turb_scale=90,
              turb_speed=0.1)]
# the police car: wind ripples run over the puddles, so the reflections of the lamp and the blue lights shimmer
POLICE_PUDDLES = [dict(kind="water_ripple", mask="water", horizon=500, scale=30, amp=1.6, drift=(-6, 3), squash=3.0,
                       chop=0.6, shimmer=0.04)]
# the cracked street: meltwater ripples run down the crack toward us (the ice slabs and snow banks stay still),
# the distant street lights twinkle softly
CRACKED_STREET = [dict(kind="water_ripple", mask="water", hold="hold", horizon=350, scale=30, amp=1.8, drift=(0, 22),
                       squash=3.0, aspect=2.0, chop=0.6, shimmer=0.05),
                  dict(kind="light_flicker", mask="bokeh", amp=0.07, rate=0.45, sync=0.15, bloom=0.0)]
# the ski patrol: thin mist drifts among the far pines (far depth only: never over the near trunks or the skiers)
SKI_MIST = [dict(kind="mist", mask="mist", flow=(-9, 0), scale=70, stretch=3.0, opacity=0.22, cover=0.45, soft=0.9,
                 evolve=0.06)]
# the home front: steam curls up from the two open cups and fades below the faces
_CUP = dict(kind="plume", mask="steam", depth="front", masked=True, width=(5, 18), rise=10, opacity=0.6, scale=12,
            core=0.4, base=0.12, color=(215, 212, 208))
HOME_STEAM = [dict(_CUP, seed=1, source=(300, 845), height=42),
              dict(_CUP, seed=2, source=(457, 773), height=55, lean=0.1)]
# HSwMS Karlstad (a real photo): the sea's wavelets travel and shimmer, the waterjets' foam streams off the transom
# and the spray churns; the ship, her masts and antennas never move
_SEA_RIPPLE = dict(horizon=-3000, scale=14, amp=0.8, drift=(-6, 2), squash=1.5, aspect=2.0, chop=0.5, shimmer=0.02)
CORVETTE = [dict(kind="water_flow", mask="sea", hold="hold", flow=(-5, 1.5), period=2.5, ripple=_SEA_RIPPLE),
            dict(kind="water_flow", mask="wake", hold="hold", field="wakeflow", vmax=40),
            dict(kind="smoke_drift", mask="spray", hold="hold", flow=(-16, -7), turb=3.0, turb_scale=22,
                 turb_speed=0.3)]
# the opening's winter evening: small wind ripples on the mirror-calm lake, firelight in the cabin's open door
# flickering together with its reflection
WINTER_CALM = [dict(kind="water_ripple", mask="water", horizon=640, bottom=1000, scale=40, amp=1.6, drift=(-4, 6),
                    squash=2.5, shimmer=0.03),
               dict(kind="fire_flicker", mask="light", amp=0.07, rate=1.2, sync=1.0, bloom=0.25, dance=0.0)]
# thin smoke from three chimneys of the village, leaning left with the evening breeze
_CHIMNEY = dict(kind="plume", mask="smoke", masked=True, rise=7.0, scale=10.0, lean=-0.35, base=0.06, core=0.8,
                color=(196, 202, 212))
IMMIGRANT_SMOKE = [dict(_CHIMNEY, seed=1, source=(177, 685), height=85, width=(2.5, 20), opacity=1.0),
                   dict(_CHIMNEY, seed=2, source=(203, 676), height=70, width=(2.5, 16), opacity=0.8),
                   dict(_CHIMNEY, seed=3, source=(303.5, 608), height=95, width=(2.5, 20), opacity=1.0)]
# the march across the Belts: mist blowing over the far ice and the columns, spindrift skimming the near floes
ICE_MIST = [dict(kind="mist", mask="haze", seed=1, flow=(-30, 0), scale=110, stretch=3.0, opacity=0.35, cover=0.5,
                 soft=2.5, evolve=0.05),
            dict(kind="mist", mask="drift", seed=2, horizon=400, bottom=1792, flow=(-120, 0), scale=22, stretch=7.0,
                 opacity=0.35, cover=0.45, soft=0.9, evolve=0.3, color=(236, 242, 250))]
# the charge: the regimental flag waves in the storm (its outline moves over the sky), the clouds race left; the
# pike, the sword and the rider never move
CHARGE_FLAG = [dict(kind="flag_wave", mask="flag", hold="hold", matte=True, pole=((1018, 150), (980, 325)),
                    fly=(-0.977, -0.212), length=290, wavelength=140, speed=230, amp=3.5, grow=1.3, shade=0.10),
               dict(kind="sky_drift", mask="sky", hold="hold", flow=(-14, 2), period=4.0, turb=1.5, turb_scale=80)]
# Poltava: the smoke of the burning camp rises and churns, the small fires flicker
POLTAVA_SMOKE = [dict(kind="smoke_drift", mask="smoke", flow=(2.5, -9), period=3.5, turb=1.6, turb_scale=22,
                      turb_speed=0.2),
                 dict(kind="fire_flicker", mask="fire", amp=0.18, rate=2.5, sync=0.2, bloom=0.35, dance=0.0)]
# the women: steam rises from the pot (behind the hands, the ladle and the handle), the camp burns behind
WOMEN_STEAM = [dict(kind="plume", mask="steam", hold="hold", masked=True, source=(650, 714), height=220,
                    width=(48, 85), rise=14.0, scale=24.0, opacity=0.5, core=0.25, base=0.08, lean=0.06,
                    color=(206, 208, 210)),
               dict(kind="smoke_drift", mask="smoke", flow=(2.0, -8.0), period=3.5, turb=1.6, turb_scale=22,
                    turb_speed=0.2),
               dict(kind="fire_flicker", mask="fire", amp=0.18, rate=2.5, sync=0.2, bloom=0.35, dance=0.0)]


# ======================================================================= FULL
FRACTURES = [142.4, 144.08, 144.96, 147.16, 149.36]


def full():
    D = 227.5
    scenes = [
        # "peace is taken for granted": a quiet winter evening under the counter
        PaintingScene(0.0, "m_winter_calm", (384, 672, 1344), (384, 704, 1236), fin=0.0, sat=0.9, bright=0.7,
                      animate=WINTER_CALM),
        EmberScene(11.6, key="m_iraq_ruins", k0=(384, 769, 1150), k1=(384, 844, 1000), fin=0.0, blur=0, sat=0.85, bright=0.72,
                   tint=(1.12, 0.95, 0.8), fog=0.22, embers=0.0, animate=IRAQ_SMOKE),
        ClothFlagScene(17.3, fin=0.9),
        Book3DScene(23.2, "reveal", fin=0.9, sheen_at=26.0),
        PaintingScene(33.6, "m_immigrant_view", (384, 672, 1344), (392, 690, 1290), fin=0.5, sat=0.95, bright=0.84,
                      animate=IMMIGRANT_SMOKE),
        # bokeh=0 on the close-ups of faces: no out-of-focus snow disc drifts over an eye (fx.draw_snow)
        PaintingScene(40.3, "women", (1700, 640, 900), (1610, 620, 800), fin=0.5, sat=0.5, bright=0.78, bokeh=0.0),
        # hard cuts on the flashes (a 0.06 s dissolve left one double-exposed frame of the two paintings)
        PaintingScene(44.0, "charge", (380, 820, 680), (430, 800, 600), fin=0.0, tint=(1.18, 0.88, 0.84), bokeh=0.0),
        PaintingScene(44.92, "ice", (1080, 1150, 680), (1030, 1130, 600), fin=0.0),
        PaintingScene(45.56, "cover", (540, 870, 820), (540, 860, 760), fin=0.0),
        # the Vikings: how they really went east - small rowing boats on the rivers, then the route itself
        PaintingScene(48.2, "v_river_rus", (384, 672, 1344), (398, 748, 1080), fin=0.9, trans="dip", sat=0.92, bright=0.86,
                      animate=RIVER_RUS),
        PaintingScene(51.05, "v_sword_x", (398, 450, 840), (398, 430, 700), fin=0.08, bright=0.95),
        # "their ships": the voyage map opens on the square-sailed ship at Birka (no AI still of a Viking sea-going
        # ship came out right: they had booms, topmasts, painted hulls)
        VikingVoyage(52.1, fin=0.5),
        # Sandberg's Mora painting: Vasa (top left) calls the Dalecarlians to rise, the start of the War of Liberation
        PaintingScene(60.2, "vasa", (600, 604, 1200), (560, 545, 1040), fin=0.4),
        # "the Lion of the North, Gustavus Adolphus, and his revolutionary campaigns across Europe": his real German
        # campaign of 1630-32 drawn on a relief map of the time, from the landing on Usedom to his death at Lutzen
        GustavusCampaign(64.9, fin=0.5),
        PaintingScene(73.9, "ice", (640, 640, 1250), (640, 1150, 1450), fin=0.5, animate=ICE_MIST),
        NorwayMap(81.7, None, split=83.3, fin=0.6),
        # the owner's charge painting shows the Carolean army of c. 1700 (tricornes, bayonets): it carries "the fall
        # of the Swedish Empire, on the snow-covered plains", then the retreat painting "of Ukraine, at Poltava"
        PaintingScene(86.2, "charge", (1000, 576, 1152), (1280, 565, 1040), fin=0.5, animate=CHARGE_FLAG),
        PaintingScene(90.5, "poltava", (1250, 600, 1100), (1060, 640, 960), fin=0.5, sat=0.9, animate=POLTAVA_SMOKE),
        PaintingScene(93.8, "women", (560, 576, 1152), (1480, 600, 1060), fin=0.5, even=True, bokeh=0.0,
                      animate=WOMEN_STEAM,
                      regrade=(105.9, 107.2, 0.0, 0.45)),
        Dark(106.9, fin=0.9),
        # ---- modern day: photographic images (src/genimages.py) from here on
        PaintingScene(110.72, "m_now_stockholm_b", (384, 700, 1344), (384, 660, 1190), fin=0.12, sat=0.95, bright=0.85,
                      animate=NOW_STOCKHOLM),
        NatoMap(112.5, None, dict(out=(113.6, 117.4), invasion=116.54, abandon=121.82, nato=124.68, zoom=(125.9, 128.3)), fin=0.6),
        PaintingScene(127.9, "m_stockholm_storm_b", (384, 700, 1344), (384, 610, 1110), fin=0.5, sat=0.75, bright=0.78,
                      animate=STORM),
        SwedenFracture(134.0, None, cracks=FRACTURES, dims=[(141.9, 142.6, 0.62), (152.6, 153.6, 0.4)], fin=1.0),
        # each fracture of the list cuts to an image of it
        PaintingScene(142.4, "m_metro_crowd", (384, 960, 760), (384, 970, 740), fin=0.1, sat=0.6, bright=0.55),
        PaintingScene(144.08, "m_suburb_blocks_b", (384, 672, 1344), (384, 690, 1270), fin=0.1, sat=0.6, bright=0.55),
        PaintingScene(144.96, "m_police_lights", (384, 672, 1344), (390, 690, 1240), fin=0.1, sat=0.85, bright=0.7,
                      glow=dict(mask="modern/police_lights_glow.png", color=(70, 120, 255), rate=1.4),
                      animate=POLICE_PUDDLES),
        PaintingScene(147.16, "m_divided_square", (384, 672, 1344), (384, 672, 1210), fin=0.1, sat=0.6, bright=0.55),
        PaintingScene(149.36, "m_cracked_street", (384, 700, 1344), (384, 720, 1180), fin=0.1, sat=0.6, bright=0.55,
                      animate=CRACKED_STREET),
        SwedenFracture(152.4, None, cracks=FRACTURES, dims=[(141.9, 142.6, 0.62), (152.6, 153.6, 0.4)], fin=0.8),
        PaintingScene(165.2, "m_ski_patrol_b", (384, 700, 1344), (400, 720, 1150), fin=0.5, sat=0.6, bright=0.72,
                      animate=SKI_MIST),
        Book3DScene(172.5, "hero", fin=0.9, trans="dip", push=(1.0, 1.05), sheen_at=173.3),
        PaintingScene(175.6, "m_together", (384, 672, 1344), (384, 749, 1190), fin=0.5, sat=0.8, bright=0.8,
                      bokeh=0.0),
        Dark(179.4, fin=0.6),
        # a real Swedish Gripen ("advanced weapons"), then the allied Czech Gripen flying with it ("foreign alliances"):
        # the jets sit low in the frame, under the lines of text
        PaintingScene(184.5, "gripen", (585, 470, 940), (588, 480, 860), fin=0.5, sat=0.5, bright=0.5),
        PaintingScene(187.9, "gripen", (1650, 745, 760), (1655, 760, 700), fin=0.35, sat=0.5, bright=0.5),
        PaintingScene(190.6, "m_home_front", (384, 500, 1000), (384, 490, 960), fin=0.5, sat=0.5, bright=0.42,
                      regrade=(194.9, 196.8, 0.85, 0.62), bokeh=0.0, animate=HOME_STEAM),
        Book3DScene(197.5, "rise", fin=0.9, trans="dip", start=0.4, push=(1.0, 1.025), sheen_at=200.6),
        # a real Swedish Visby-class stealth corvette, HSwMS Karlstad, under way in the Baltic (the camera follows her)
        PaintingScene(208.5, "corvette", (1300, 800, 1400), (1352, 776, 1200), fin=1.4, sat=0.5, bright=0.62,
                      animate=CORVETTE),
        IcyEurope(213.4, fin=0.6),
        Book3DScene(220.3, "end", fin=0.9, trans="dip", start=0.4, sheen_at=222.6),
    ]
    overlays = [
        OpeningCounter(0.0, 11.45, roll=(5.0, 9.6), y=570),
        Lines(28.0, 33.4, [dict(text="A BOOK BY AQEEL LOABI", t=28.2, y=272, font="cinzel600", size=40, tracking=8,
                                color=(240, 214, 150))]),
        DateStamp(34.4, 40.1, "WORLD I", "THE IMMIGRANT'S PERSPECTIVE", y=305),
        DateStamp(40.9, 43.9, "WORLD II", "SWEDEN'S FORGOTTEN MEMORY"),
        Lines(43.9, 48.0, [dict(text="BLOOD", t=44.05, y=880, size=170, gold=True, out=44.78, fout=0.14, fin=0.2),
                           dict(text="IRON", t=44.95, y=880, size=170, gold=True, out=45.42, fout=0.14, fin=0.2),
                           dict(text="DREAMS", t=45.6, y=820, size=140, gold=True, fin=0.3, sheen=46.0),
                           dict(text="OF EMPIRE", t=46.1, y=960, size=96, gold=True, fin=0.3)], band_mid=0.8),
        TitleCard(48.5, 51.0, "c. 800 – 1050", "THE VIKINGS", "Swords, ships and voyages east", y=470),
        TitleCard(60.6, 64.7, "1521 – 1523", "GUSTAV VASA", "The War of Liberation", y=1110, band_top=0.0),
        TitleCard(65.4, 71.0, "GUSTAVUS ADOLPHUS · 1611 – 1632", "THE LION OF THE NORTH", "Campaigns across Europe"),
        TitleCard(74.4, 79.8, "CHARLES X GUSTAV · 1658", "THE MARCH ACROSS THE BELTS", "Over the frozen Danish straits"),
        TitleCard(82.0, 86.0, "1905", "NORWAY", "A peaceful divorce", y=470),
        TitleCard(91.0, 93.7, "1709", "POLTAVA", "The fall of the Swedish Empire"),
        TitleCard(94.3, 100.6, "THE WOMEN OF SWEDEN", "THE INVISIBLE DEFENSE", "Both the sword and the bread", y=440),
        YearRoll(105.95, 112.1, past_t=106.1, roll=(108.9, 110.55), now_t=110.76, band_mid=0.7),
        DateStamp(112.7, 116.3, "1814 – 2024", "TWO CENTURIES OF NON-ALIGNMENT"),
        DateStamp(116.6, 122.6, "24 FEBRUARY 2022", "RUSSIA INVADES UKRAINE"),
        DateStamp(124.7, 128.3, "7 MARCH 2024", "SWEDEN JOINS NATO"),
        DateStamp(128.8, 133.8, "AT THE SAME TIME", "A PROFOUND INTERNAL TRIAL"),
        Lines(138.8, 152.4, [dict(text="FOLKHEMMET", t=139.0, y=330, size=96, gold=True, sheen=139.4),
                             dict(text="The People’s Home", t=140.4, y=425, font="cormi", size=54, tracking=0)],
              band_top=0.7),
        Labels(142.3, 152.4, [(FRACTURES[0], "RAPID DEMOGRAPHIC SHIFTS"), (FRACTURES[1], "SEGREGATED SUBURBS"),
                              (FRACTURES[2], "ESCALATING GANG CRIME"), (FRACTURES[3], "DEEP CLASHES OF VALUES"),
                              (FRACTURES[4], "GROWING POLARIZATION")]),
        Lines(153.9, 165.9, [dict(text="ONE DECISIVE QUESTION", t=154.1, y=330, size=58, font="cinzel", color=(236, 240, 246)),
                             dict(text="INTERNAL COHESION?", t=159.2, y=640, size=66, gold=True),
                             dict(text="INSPIRING LEADERSHIP?", t=161.5, y=760, size=66, gold=True),
                             dict(text="FIGHTING MORALE?", t=163.9, y=880, size=66, gold=True)], band_top=0.6,
              band_mid=0.8),                 # dims the gold cracks behind the gold questions
        Lines(173.0, 175.7, [dict(text="A PRESSING WAKE-UP CALL", t=173.1, y=262, font="cinzel", size=46, color=(240, 214, 150))]),
        Lines(179.5, 184.6, [dict(text="It reminds us that", t=180.6, y=640, font="cormi", size=62, tracking=0),
                             dict(text="PEACE", t=181.62, y=800, size=200, gold=True, sheen=181.9, glow=26),
                             dict(text="IS NEVER", t=182.1, y=950, size=82, font="cinzel"),
                             dict(text="A FREE GIFT", t=183.0, y=1080, size=122, gold=True, sheen=183.3)]),
        Lines(184.7, 197.4, [dict(text="ARMIES DO NOT TRIUMPH THROUGH", t=184.8, y=350, size=40, font="cinzel600", dim=190.6),
                             dict(text="ADVANCED WEAPONS", t=186.9, y=450, size=70, dim=190.4),
                             dict(text="FOREIGN ALLIANCES", t=188.2, y=550, size=70, dim=190.6),
                             dict(text="ALONE", t=189.35, y=655, size=60, font="cinzel", gold=True, sheen=189.6),
                             dict(text="BUT THROUGH", t=190.8, y=785, size=44, font="cinzel600", color=(240, 214, 150)),
                             dict(text="CIVIC TRUST", t=191.6, y=890, size=88, gold=True),
                             dict(text="SOCIAL JUSTICE", t=193.0, y=995, size=86, gold=True),
                             dict(text="A UNITED HOME FRONT", t=195.2, y=1095, size=72, gold=True, sheen=195.6)],
              band_mid=0.62),
        Lines(198.4, 208.4, [dict(text="READ THE BOOK", t=198.6, y=262, font="cinzel", size=50, gold=True, sheen=199.2)]),
        Lines(220.8, 230.0, [dict(text="PEACE IS NEVER A FREE GIFT", t=221.0, y=1255, size=46, gold=True, sheen=221.6),
                             dict(text="AQEEL LOABI", t=221.7, y=1345, font="cinzel600", size=42, tracking=14),
                             dict(text="READ THE BOOK", t=222.5, y=1450, font="cinzel600", size=32, tracking=10,
                                  color=(240, 214, 150))]),
    ]
    weather = Weather([
        (0, .38, 14, .8), (11.5, .38, 14, .8), (11.62, 0, 14, .8), (17.2, 0, 10, .8), (17.6, .3, 10, .7),
        (33.5, .3, 10, .7), (33.7, 0, 10, .7), (40.2, 0, 10, .7), (40.6, .4, 20, .9), (48.0, .4, 20, .9),
        (48.7, .15, 10, .7), (59.4, .15, 10, .7), (60.2, .5, 60, 1.0), (64.9, .5, 60, 1.0),
        (65.6, .15, 10, .7), (73.4, .15, 10, .7), (74.5, .62, 120, 1.3),
        (81.4, .62, 120, 1.3), (82.0, .15, 10, .7), (86.0, .15, 10, .7), (86.7, .48, 40, 1.0), (93.6, .48, 40, 1.0),
        (94.3, .4, 15, .8), (106.0, .4, 15, .8), (107.2, .2, 10, .6), (112, .12, 10, .6), (165.0, .12, 10, .6),
        (166.2, 1.0, 380, 2.2), (172.2, 1.0, 380, 2.2), (172.9, .3, 15, .8), (179.2, .3, 15, .8),
        (179.7, .5, 5, .5), (184.4, .5, 5, .5), (185.0, .35, 15, .8), (208.4, .35, 15, .8), (209.9, .8, 300, 1.8),
        (213.2, 1.0, 400, 2.2), (214.2, 1.0, -430, 2.0), (219.8, 1.0, -430, 2.0), (221.2, .4, 20, .7), (D + 1, .4, 20, .7),
    ], D + 1)
    flashes = [(11.6, 0.30, (255, 170, 110)), (44.0, 0.45, REDF), (44.92, 0.35, WHITE), (45.56, 0.35, GOLDF),
               (110.76, 0.45, GOLDF), (124.68, 0.14, GOLDF), (181.62, 0.26, GOLDF), (220.3, 0.20, WHITE)]
    suppress = [(43.5, 47.6), (105.9, 111.6), (142.2, 151.9), (179.6, 184.4), (184.7, 197.2)]
    music = full_music()
    # "The immigrant's perspective, which knows...": these two captions sit higher, on the empty snow, off the man
    return Version("full", D, [(0.0, 222.38, 0.0)], scenes, overlays, weather, flashes, suppress, music,
                   lift=[(34.8, 40.2, 1205)])


def full_music():
    """Score cues in output time. chords: (t, name, level). hits: (t, kind, gain)."""
    chords = [
        (0.0, "Dm", 0.45), (11.6, "Bbm7", 0.55), (17.3, "F", 0.45), (21.2, "C", 0.5),
        (23.2, "Dm", 0.55), (27.6, "Bb", 0.6), (31.0, "F", 0.6), (33.6, "Gm", 0.5), (37.2, "Dm", 0.5),
        (40.3, "Bb", 0.55), (43.6, "C", 0.62), (45.56, "Dm", 0.7),
        (48.2, "Dm", 0.6), (53.0, "Bb", 0.62), (57.0, "C", 0.65), (59.6, "F", 0.62), (64.9, "Dm", 0.66),
        (68.8, "Bb", 0.68), (73.9, "Gm", 0.66), (77.6, "A", 0.7), (81.7, "F", 0.5), (86.2, "Gm", 0.68),
        (89.4, "A", 0.72), (93.8, "Dm", 0.55), (97.9, "Bb", 0.55), (101.6, "F", 0.55),
        (105.9, "Dsus2", 0.30), (110.76, "Dm", 0.7),
        (111.9, "Dm", 0.6), (116.5, "Bbm7", 0.66), (120.3, "Gm", 0.62), (124.68, "Bb", 0.72),
        (127.7, "Dm", 0.5), (133.9, "Bb", 0.5), (139.0, "F", 0.5), (142.4, "Dm", 0.55), (147.2, "A", 0.58),
        (152.6, "Dsus2", 0.45), (158.8, "Bb", 0.5), (163.8, "A", 0.58), (165.2, "Dm", 0.7),
        (172.5, "F", 0.5), (175.6, "C", 0.5), (177.4, "Dm", 0.5), (179.4, "Bb", 0.45), (181.62, "F", 0.75),
        (184.5, "Dm", 0.6), (187.9, "Bb", 0.62), (190.8, "F", 0.68), (193.0, "C", 0.72), (195.2, "Bb", 0.8),
        (197.5, "F", 0.6), (201.6, "C", 0.6), (205.0, "Dm", 0.6), (208.5, "Bbm7", 0.68), (213.4, "Gm", 0.72),
        (217.0, "A", 0.75), (220.3, "Dm", 0.85), (224.5, "Dm", 0.0),
    ]
    hits = [
        (11.6, "boom", 1.0), (23.2, "swell", 0.5), (44.0, "taiko", 0.9), (44.92, "taiko", 0.9), (45.56, "boom", 0.9),
        (48.5, "boom", 0.8), (60.33, "taiko", 0.8), (65.2, "boom", 0.85), (74.2, "taiko", 0.85), (82.0, "swell", 0.5),
        (86.46, "boom", 0.9), (94.18, "swell", 0.5), (110.76, "boom", 1.1), (116.54, "boom", 0.9),
        (124.68, "boom", 1.0), (142.4, "crack", 0.9), (144.08, "crack", 0.9), (144.96, "crack", 0.9),
        (147.16, "crack", 0.9), (149.36, "crack", 1.0), (154.1, "swell", 0.5), (159.14, "taiko", 0.6),
        (161.48, "taiko", 0.6), (163.88, "taiko", 0.7), (165.4, "boom", 0.9), (181.62, "boom", 1.1),
        (191.6, "taiko", 0.7), (193.0, "taiko", 0.7), (195.2, "boom", 1.0), (208.66, "swell", 0.6),
        (213.5, "boom", 0.8), (220.3, "boom", 1.2),
    ]
    risers = [(110.76, 2.4), (181.62, 1.8), (220.3, 2.5), (11.6, 1.2), (124.68, 2.0)]
    pulse = [(48.2, 59.6, 0.5), (64.9, 81.7, 0.7), (86.2, 93.8, 0.75), (111.9, 127.7, 0.55),
             (184.5, 197.5, 0.6), (208.5, 220.3, 0.75)]
    wind = [(0, 0.3), (11.6, 0.15), (17.3, 0.25), (40.3, 0.3), (59.6, 0.35), (73.9, 0.55), (81.7, 0.2),
            (86.2, 0.45), (105.9, 0.2), (165.2, 0.9), (172.5, 0.25), (179.4, 0.3), (208.5, 0.7), (213.4, 1.0),
            (220.3, 0.45), (227.5, 0.2)]
    silences = [(105.9, 108.6, 0.35)]  # dip the score for "not just a book about the past"
    return dict(chords=chords, hits=hits, risers=risers, pulse=pulse, wind=wind, dips=silences, end=227.5)


# ======================================================================= REEL (short)
def reel():
    """~100 s Instagram cut: hook -> contrast -> the book -> 'right now' -> NATO ->
    'peace is never a free gift' -> call to action. Cuts sit in narration pauses."""
    D = 100.5
    segs = [(0.0, 10.75, 0.0), (11.40, 22.75, 10.95, 0.06), (23.05, 47.7, 22.45),
            (104.97, 111.6, 47.25, 0.015), (112.3, 125.95, 54.1), (180.3, 184.65, 68.05, 0.03, 0.25),
            (198.55, 222.38, 72.6, 0.15)]
    mB = lambda t: t - 0.45      # noqa: E731
    mC = lambda t: t - 0.60      # noqa: E731
    mD = lambda t: t - 57.72     # noqa: E731
    mE = lambda t: t - 58.2      # noqa: E731
    mF = lambda t: t - 112.25    # noqa: E731
    mG = lambda t: t - 125.95    # noqa: E731
    desat = (47.3, 50.6, 0.0, 0.45)
    scenes = [
        # "peace is taken for granted": a quiet winter evening under the counter
        PaintingScene(0.0, "m_winter_calm", (384, 672, 1344), (384, 704, 1236), fin=0.0, sat=0.9, bright=0.7,
                      animate=WINTER_CALM),
        EmberScene(mB(11.6), key="m_iraq_ruins", k0=(384, 769, 1150), k1=(384, 844, 1000), fin=0.0, blur=0, sat=0.85, bright=0.72,
                   tint=(1.12, 0.95, 0.8), fog=0.22, embers=0.0, animate=IRAQ_SMOKE),
        ClothFlagScene(mB(17.3), fin=0.9),
        Book3DScene(mC(23.2), "reveal", fin=0.9, sheen_at=mC(26.0)),
        PaintingScene(mC(33.6), "m_immigrant_view", (384, 672, 1344), (392, 690, 1290), fin=0.5, sat=0.95, bright=0.84,
                      animate=IMMIGRANT_SMOKE),
        PaintingScene(mC(40.3), "women", (1700, 640, 900), (1610, 620, 800), fin=0.5, sat=0.5, bright=0.78, bokeh=0.0),
        PaintingScene(mC(44.0), "charge", (380, 820, 680), (430, 800, 600), fin=0.0, tint=(1.18, 0.88, 0.84),
                      bokeh=0.0),
        PaintingScene(mC(44.92), "ice", (1080, 1150, 680), (1030, 1130, 600), fin=0.0),
        PaintingScene(mC(45.56), "cover", (540, 870, 820), (540, 860, 760), fin=0.0),
        # 'not just a book about the past': the eras flash by and drain of colour
        PaintingScene(47.25, "ice", (640, 700, 1250), (640, 900, 1150), fin=0.25, regrade=desat),
        PaintingScene(48.2, "charge", (1300, 560, 1050), (1250, 560, 950), fin=0.2, regrade=desat),
        PaintingScene(49.1, "poltava", (1060, 640, 940), (1020, 630, 860), fin=0.2, regrade=desat),
        PaintingScene(50.0, "women", (1480, 600, 1060), (1450, 600, 980), fin=0.2, regrade=desat, bokeh=0.0),
        Dark(mD(108.75), fin=0.5),
        PaintingScene(mD(110.72), "m_now_stockholm_b", (384, 700, 1344), (384, 670, 1250), fin=0.12, sat=0.95, bright=0.85,
                      animate=NOW_STOCKHOLM),
        NatoMap(mE(111.9) + 0.7, None, dict(out=(mE(113.6), mE(117.4)), invasion=mE(116.54), abandon=mE(121.82),
                                            nato=mE(124.68)), fin=0.6),
        Dark(mF(180.2), fin=0.5),
        Book3DScene(72.3, "rise", fin=0.9, trans="dip", start=0.4, push=(1.0, 1.025), sheen_at=75.4),
        PaintingScene(mG(208.5), "corvette", (1300, 800, 1400), (1352, 776, 1200), fin=1.4, sat=0.5, bright=0.62,
                      animate=CORVETTE),
        IcyEurope(mG(213.4), fin=0.6),
        Book3DScene(mG(220.3), "end", fin=0.9, trans="dip", start=0.4, sheen_at=mG(222.6)),
    ]
    overlays = [
        OpeningCounter(0.0, 10.85, roll=(5.0, 9.6), y=570),
        Lines(mC(28.0), mC(33.4), [dict(text="A BOOK BY AQEEL LOABI", t=mC(28.2), y=272, font="cinzel600", size=40,
                                        tracking=8, color=(240, 214, 150))]),
        DateStamp(mC(34.4), mC(40.1), "WORLD I", "THE IMMIGRANT'S PERSPECTIVE", y=305),
        DateStamp(mC(40.9), mC(43.9), "WORLD II", "SWEDEN'S FORGOTTEN MEMORY"),
        Lines(mC(43.9), mC(47.6), [dict(text="BLOOD", t=mC(44.05), y=880, size=170, gold=True, out=mC(44.78),
                                        fout=0.14, fin=0.2),
                                   dict(text="IRON", t=mC(44.95), y=880, size=170, gold=True, out=mC(45.42),
                                        fout=0.14, fin=0.2),
                                   dict(text="DREAMS", t=mC(45.6), y=820, size=140, gold=True, fin=0.3, sheen=mC(46.0)),
                                   dict(text="OF EMPIRE", t=mC(46.1), y=960, size=96, gold=True, fin=0.3)],
              band_mid=0.8),
        YearRoll(48.7, mD(112.1), past_t=mD(106.55), roll=(mD(108.9), mD(110.55)), now_t=mD(110.76), band_mid=0.7),
        DateStamp(mE(112.7), mE(116.3), "1814 – 2024", "TWO CENTURIES OF NON-ALIGNMENT"),
        DateStamp(mE(116.6), mE(122.6), "24 FEBRUARY 2022", "RUSSIA INVADES UKRAINE"),
        DateStamp(mE(124.7), mE(126.3), "7 MARCH 2024", "SWEDEN JOINS NATO"),
        Lines(mF(180.3), mF(184.75), [dict(text="It reminds us that", t=mF(180.6), y=640, font="cormi", size=62, tracking=0),
                                      dict(text="PEACE", t=mF(181.62), y=800, size=200, gold=True, sheen=mF(181.9), glow=26),
                                      dict(text="IS NEVER", t=mF(182.1), y=950, size=82, font="cinzel"),
                                      dict(text="A FREE GIFT", t=mF(183.0), y=1080, size=122, gold=True, sheen=mF(183.3))]),
        Lines(72.8, mG(208.4), [dict(text="READ THE BOOK", t=73.0, y=262, font="cinzel", size=50, gold=True, sheen=73.6)]),
        Lines(mG(220.8), D + 2, [dict(text="PEACE IS NEVER A FREE GIFT", t=mG(221.0), y=1255, size=46, gold=True,
                                      sheen=mG(221.6)),
                                 dict(text="AQEEL LOABI", t=mG(221.7), y=1345, font="cinzel600", size=42, tracking=14),
                                 dict(text="READ THE BOOK", t=mG(222.5), y=1450, font="cinzel600", size=32, tracking=10,
                                      color=(240, 214, 150))]),
    ]
    weather = Weather([
        (0, .38, 14, .8), (10.9, .38, 14, .8), (11.15, 0, 14, .8), (16.75, 0, 10, .8), (17.1, .3, 10, .7),
        (mC(33.5), .3, 10, .7), (mC(33.7), 0, 10, .7), (mC(40.2), 0, 10, .7), (mC(40.6), .4, 20, .9),
        (47.0, .4, 20, .9), (47.4, .3, 10, .7), (53.6, .2, 10, .6), (54.4, .12, 10, .6), (67.9, .12, 10, .6),
        (68.3, .5, 5, .5), (72.2, .5, 5, .5), (72.7, .3, 15, .8), (mG(208.4), .3, 15, .8), (mG(209.9), .8, 300, 1.8),
        (mG(213.2), 1.0, 400, 2.2), (mG(214.2), 1.0, -430, 2.0), (mG(219.8), 1.0, -430, 2.0), (mG(221.2), .4, 20, .7),
        (D + 1, .4, 20, .7),
    ], D + 1)
    flashes = [(mB(11.6), 0.30, (255, 170, 110)), (mC(44.0), 0.45, REDF), (mC(44.92), 0.35, WHITE),
               (mC(45.56), 0.35, GOLDF), (48.2, 0.12, WHITE), (49.1, 0.12, WHITE), (50.0, 0.12, WHITE),
               (mD(110.76), 0.45, GOLDF), (mE(124.68), 0.14, GOLDF), (mF(181.62), 0.26, GOLDF), (mG(220.3), 0.20, WHITE)]
    suppress = [(mC(43.5), mC(47.6)), (47.2, mD(111.6)), (mF(180.0), mF(184.7))]
    chords = [
        (0.0, "Dm", 0.45), (mB(11.6), "Bbm7", 0.55), (mB(17.3), "F", 0.45), (mB(21.2), "C", 0.5),
        (mC(23.2), "Dm", 0.55), (mC(27.6), "Bb", 0.6), (mC(31.0), "F", 0.6), (mC(33.6), "Gm", 0.5),
        (mC(37.2), "Dm", 0.5), (mC(40.3), "Bb", 0.55), (mC(43.6), "C", 0.62), (mC(45.56), "Dm", 0.7),
        (47.25, "Dsus2", 0.32), (mD(110.76), "Dm", 0.7), (mE(116.5), "Bbm7", 0.66), (mE(120.3), "Gm", 0.62),
        (mE(124.68), "Bb", 0.72), (mF(180.2), "Bb", 0.45), (mF(181.62), "F", 0.75), (72.3, "F", 0.6),
        (mG(201.6), "C", 0.6), (mG(205.0), "Dm", 0.6), (mG(208.5), "Bbm7", 0.68), (mG(213.4), "Gm", 0.72),
        (mG(217.0), "A", 0.75), (mG(220.3), "Dm", 0.85), (D - 3.0, "Dm", 0.0),
    ]
    hits = [
        (mB(11.6), "boom", 1.0), (mC(23.2), "swell", 0.5), (mC(44.0), "taiko", 0.9), (mC(44.92), "taiko", 0.9),
        (mC(45.56), "boom", 0.9), (47.25, "swell", 0.4), (48.2, "taiko", 0.5), (49.1, "taiko", 0.55),
        (50.0, "taiko", 0.6), (mD(110.76), "boom", 1.1), (mE(116.54), "boom", 0.9), (mE(124.68), "boom", 1.0),
        (mF(181.62), "boom", 1.1), (mG(208.66), "swell", 0.6), (mG(213.5), "boom", 0.8), (mG(220.3), "boom", 1.2),
    ]
    risers = [(mD(110.76), 2.4), (mF(181.62), 1.4), (mG(220.3), 2.5), (mB(11.6), 1.2), (mE(124.68), 2.0)]
    pulse = [(mE(111.9) + 0.4, 67.8, 0.55), (mG(208.5), mG(220.3), 0.75)]
    wind = [(0, 0.3), (11.15, 0.15), (16.85, 0.25), (39.7, 0.3), (47.25, 0.25), (54.1, 0.2), (68.0, 0.3),
            (72.3, 0.3), (mG(208.5), 0.7), (mG(213.4), 1.0), (mG(220.3), 0.45), (D, 0.2)]
    music = dict(chords=chords, hits=hits, risers=risers, pulse=pulse, wind=wind,
                 dips=[(47.3, mD(108.6), 0.35)], end=D)
    return Version("reel", D, segs, scenes, overlays, weather, flashes, suppress, music,
                   lift=[(mC(34.8), mC(40.2), 1205)])


VERSIONS = {"full": full, "reel": reel}
