"""Background scenes. Each scene returns an RGB float32 array (H, W, 3) for time t."""
from functools import lru_cache
import math
import zlib

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

from common import (ASSETS, CRIMSON, GOLD, GOLD_LIGHT, H, ICE, NATO_BLUE, NAVY, NAVY_DEEP,
                    SWE_BLUE, SWE_YELLOW, W, clamp, ease_in_out, ease_out, lerp, paste,
                    progress, smooth, text_layer, window)
import depthfx
import fx
import maps
import motion as motionfx
from maps import Camera, Route, draw_map, lerp_cam, project, route_layer


# ---------------------------------------------------------------- asset cache
PAINTINGS = {
    "charge": "swedish_charge.jpg",
    "ice": "march_across_ice.jpg",
    "poltava": "poltava_retreat.jpg",
    "women": "women_home_front.jpg",
    "cover": "book_cover.jpg",
    # public domain: Johan Gustaf Sandberg, "Gustav Vasa addressing the men of Dalarna in Mora" (1836),
    # Nationalmuseum, Stockholm; see README
    "vasa": "vasa_mora_sandberg.jpg",
    # public domain: U.S. Air National Guard photo by Senior Airman Annaliese Billings, 123rd Airlift Wing (DVIDS
    # 9762015): a Swedish JAS 39 Gripen (left) and a Czech one over Finland, Ramstein Flag 2026; see README
    "gripen": "gripen_ramstein_flag_2026.jpg",
    # public domain: U.S. Navy photo by MC2 Damon Grosvenor (DVIDS 6242250): the Swedish Visby-class stealth
    # corvette HSwMS Karlstad (K35) in the Baltic during BALTOPS 2020, with the Danish HDMS Esbern Snare; see README
    "corvette": "visby_karlstad_baltops_2020.jpg",
}
# Modern-day images (src/genimages.py): stored already upscaled 2x (1536x2688), so they load at scale 1
# and PaintingScene key frames are given in their native 768x1344 pixels, like the paintings' originals.
MODERN = ["iraq_ruins", "now_stockholm_b", "metro_crowd", "suburb_blocks_b", "police_lights", "divided_square",
          "cracked_street", "together", "home_front", "immigrant_view", "stockholm_storm_b", "ski_patrol_b",
          "winter_calm"]
for _k in MODERN:
    PAINTINGS["m_" + _k] = ("modern/" + _k + ".jpg", 1.0)
# The Viking journeys east (src/genimages.py, folder "vikings"), same size convention as the modern images.
VIKINGS = ["river_rus", "sword_x"]
for _k in VIKINGS:
    PAINTINGS["v_" + _k] = ("vikings/" + _k + ".jpg", 1.0)
_P = {}


def painting(key):
    """Graded picture at render size (2x the key-frame pixels). A supplied painting comes from
    assets/images/hd/ (Real-ESRGAN x2, see README) when that file exists, else it is enlarged with Lanczos."""
    if key not in _P:
        name, scale = PAINTINGS[key] if isinstance(PAINTINGS[key], tuple) else (PAINTINGS[key], 2.0)
        if scale == 2.0 and (ASSETS / "images" / "hd" / name).exists():
            name, scale = "hd/" + name, 1.0
        _P[key] = fx.load_painting(name, scale=scale)
    return _P[key]


def depth_layers(key):
    """Foreground / background layers of a still for the depth camera (None without a depth map)."""
    v = PAINTINGS[key]
    return depthfx.layers(key, v[0] if isinstance(v, tuple) else v, painting(key))


def preload():
    """Load everything before the render workers fork. Depth layers only for the stills the version uses."""
    import render
    used = {s.key for s in render.V.scenes if hasattr(s, "key")} if getattr(render, "V", None) else set(PAINTINGS)
    for k in PAINTINGS:
        painting(k)
        if k in used:
            depth_layers(k)
    for s in (render.V.scenes if getattr(render, "V", None) else []):
        if getattr(s, "animate", None) and s.parallax > 0 and depth_layers(s.key) is not None:
            motionfx.motion_for(s.key, depth_layers(s.key), s.animate)
    maps.geodata()
    fx.fog_texture()
    fx.vignette_map()
    fx.caption_band()
    cover_rgba()


class Scene:
    fin = 0.6          # crossfade-in duration over the previous scene
    fog = 0.0          # fog amount
    fog_color = (150, 170, 200)
    embers = 0.0
    bokeh = 1.0        # opacity of the out-of-focus near snow discs on this scene; 0 where faces fill the frame,
                       # so a disc never drifts over an eye like a cataract (the in-focus snow is unchanged)
    band = True        # caption band allowed
    last_matte = None  # after render(): float32 (H, W) matte of the frame's foreground (far snow falls behind it)
    last_depth = None  # after render(): float32 (H/4, W/4) depth of the frame, 1 = near (fog thickens with distance)

    def __init__(self, t0, t1=None, **kw):
        self.t0, self.t1 = t0, t1
        for k, v in kw.items():
            setattr(self, k, v)

    @staticmethod
    def out_time(t):
        """Output time of design time t, for free-running motion (falls back to t outside a render)."""
        import render
        return float(render.V.warp.fwd(t)) if getattr(render, "V", None) else t

    def render(self, t):
        raise NotImplementedError


def night_bg(t, top=(4, 8, 16), bottom=(16, 30, 54), aurora=0.0):
    y = np.linspace(0, 1, H, dtype=np.float32)[:, None, None]
    bg = np.array(top, np.float32) * (1 - y) + np.array(bottom, np.float32) * y
    bg = np.broadcast_to(bg, (H, W, 3)).copy()
    if aurora > 0:
        n = fx.fog_layer(t * 0.6, speed=(6.0, 0.0), scale=6.0, seed_off=(300, 0))
        mask = np.clip((0.55 - y[..., 0]) / 0.55, 0, 1) ** 1.5
        band = np.clip((n - 0.45) * 2.6, 0, 1) * mask
        bg += band[..., None] * np.array([40, 150, 120], np.float32) * aurora
    return bg


# ---------------------------------------------------------------- simple scenes
class Night(Scene):
    """Calm Nordic night: gradient sky, faint aurora, snow and fog."""
    fog = 0.18
    aurora = 0.6

    def render(self, t):
        return night_bg(t, aurora=self.aurora)


class Dark(Scene):
    fog = 0.12

    def render(self, t):
        return night_bg(t, top=(3, 5, 10), bottom=(10, 16, 28))


class PaintingScene(Scene):
    """Virtual camera over a still and its depth map. k0/k1 = (cx, cy, view_height) in original image px: the
    2D framing, as before. On top of that move the camera travels a little and pushes in, so near things slide
    against far ones (two layers: the foreground over a background plate with the foreground painted out).
      parallax   strength; 0 = flat Ken Burns, exactly the old picture (also used when a still has no depth map)
      drift      (dx, dy) camera travel across the scene as a fraction of the view; None follows the pan
      push       how much more the nearest things grow than the farthest; None follows the zoom
      pivot      depth (0 far .. 1 near) that keeps the 2D framing
      dof        0..1 depth of field, sharp at focus = "near" / "far" / depth value
      depth_fog  haze on far things (fog_color), graded with the picture
      glow       dict(mask="modern/x_glow.png", color=(r, g, b), rate=Hz[, gain=, bloom=]): pulsing lamps from a
                 greyscale mask aligned with the still (alternating double flashes; a missing file is ignored)
      animate    list of motion layers, dict(kind="water_ripple" | "water_flow" | "sky_drift" | "smoke_drift" |
                 "steam" | "fire_flicker" | "light_flicker" | "flag_wave" | "cloth_sway", mask=..., ...): water,
                 smoke, clouds, flames and cloth that move inside masks, locked to the depth camera (src/motion.py;
                 masks from src/motion_masks.py). Empty: the still does not move."""
    fog = 0.10
    sat = 1.0
    bright = 1.0
    tint = (1.0, 1.0, 1.0)
    blur = 0
    motion = "linear"
    even = False        # True: the move runs on the output clock, so its speed ignores the voice retime
    # optional grade animation: (t_a, t_b, sat_to, bright_to)
    regrade = None
    parallax = 1.0
    drift = None
    push = None
    pivot = 0.5
    dof = 0.0
    focus = "near"
    soft_near = 1.0     # share of `blur` that the focus plane keeps (EmberScene: softness from depth)
    depth_fog = 0.08
    glow = None
    animate = ()

    def __init__(self, t0, key, k0, k1, **kw):
        super().__init__(t0, None, **kw)
        self.key, self.k0, self.k1 = key, k0, k1
        self._cam = None

    def _camera(self, L, dur):
        """Key-frame views kept inside the picture with room for the parallax, and the camera travel."""
        if self._cam is None:
            Wi, Hi = L.size
            a, b = [depthfx.fit_view(k[0] * 2, k[1] * 2, k[2] * 2, Wi, Hi) for k in (self.k0, self.k1)]
            vw, vh = max(a[2], b[2]), max(a[3], b[3])
            amt = self.parallax * clamp(dur / 5.0, 0.45, 1.15)       # short cuts travel less, long holds more
            if self.drift is None:
                px, py = (b[0] - a[0]) / vw, (b[1] - a[1]) / vh
                sgn = 1 if zlib.crc32(f"{self.key}{self.t0:.2f}".encode()) & 1 else -1
                dx = (math.copysign(1, px) if abs(px) > 0.04 else sgn) * (0.026 + 0.018 * min(abs(px), 1)) * amt
                dy = (math.copysign(1, py) if abs(py) > 0.04 else -sgn) * (0.007 + 0.014 * min(abs(py), 1)) * amt
            else:
                dx, dy = self.drift[0] * self.parallax, self.drift[1] * self.parallax
            dz = self.push * self.parallax if self.push is not None else 0.32 * math.log(a[3] / b[3]) * amt
            f = depthfx.travel((0, 0, vw, vh), (0.5 * dx * vw, 0.5 * dy * vh, 0.5 * dz)) * depthfx.SLOPE / 4
            if f > 0.8:                                             # more travel than the layers can take cleanly
                dx, dy, dz = dx * 0.8 / f, dy * 0.8 / f, dz * 0.8 / f
            k = 2 * max(self.pivot, 1 - self.pivot) * 1.2           # overscan: the largest shift, plus a little
            mx, my = (0.25 * abs(dx) + 0.13 * abs(dz)) * vw * k + 2, (0.25 * abs(dy) + 0.13 * abs(dz)) * vh * k + 2
            a, b = [depthfx.fit_view(k[0] * 2, k[1] * 2, k[2] * 2, Wi, Hi, mx, my) for k in (self.k0, self.k1)]
            self._cam = (a, b, dx, dy, dz)
        return self._cam

    def render(self, t):
        img = painting(self.key)
        span_a = self.t0
        span_b = (self.t1 if self.t1 else self.t0 + 6)
        if self.even:
            f = self.out_time
            u = progress(f(t), f(span_a), f(span_b))
        else:
            u = progress(t, span_a, span_b)
        if self.motion == "ease":
            u = ease_in_out(u)
        L = depth_layers(self.key) if self.parallax > 0 else None
        shot = None
        if L is None:                                               # flat Ken Burns
            self.last_matte = self.last_depth = None
            cx = lerp(self.k0[0], self.k1[0], u) * 2
            cy = lerp(self.k0[1], self.k1[1], u) * 2
            vh = lerp(self.k0[2], self.k1[2], u) * 2
            im = fx.ken_burns(img, cx, cy, vh)
            if self.blur:
                im = im.filter(ImageFilter.GaussianBlur(self.blur))
            a = np.asarray(im, dtype=np.float32)
        else:
            v0, v1, dx, dy, dz = self._camera(L, span_b - span_a)
            view = tuple(lerp(p, q, u) for p, q in zip(v0, v1))
            c = u - 0.5                                             # the middle of the scene is the neutral pose
            shot = depthfx.shoot(L, view, (dx * c * view[2], dy * c * view[3], dz * c), self.pivot)
            if self.animate:
                mot = motionfx.motion_for(self.key, L, self.animate)
                mot.apply(shot, self.out_time(t))
            self.last_matte, self.last_depth = shot.matte, shot.depth
            sig = self.blur + 14.0 * self.dof
            if sig > 0:
                off = np.clip(np.abs(shot.depth - depthfx.focus_depth(shot.depth, self.focus)) / 0.5, 0, 1)
                coc = (self.blur * (self.soft_near + (1 - self.soft_near) * off) + 14.0 * self.dof * off) / sig
                a = depthfx.soften(shot.rgb, coc, sig)
            else:
                a = shot.rgb.astype(np.float32)
            if self.depth_fog > 0:
                depthfx.haze(a, shot.depth, self.depth_fog, self.fog_color)
        sat, bright = self.sat, self.bright
        if self.regrade:
            ta, tb, s2, b2 = self.regrade
            v = smooth(progress(t, ta, tb))
            sat, bright = lerp(sat, s2, v), lerp(bright, b2, v)
        out = fx.grade_array(a, sat=sat, bright=bright, tint=self.tint)
        if shot is not None and self.animate:
            mot.light(out, shot, self.out_time(t))
        if shot is not None and self.glow:
            g = depthfx.glow_mask(self.key, self.glow["mask"], L)
            if g is not None:
                depthfx.add_glow(out, g, shot, self.out_time(t), **{k: v for k, v in self.glow.items() if k != "mask"})
        return out


class EmberScene(PaintingScene):
    """Warm, smoky impression of war: a soft painting region graded to fire. With a depth map the softness
    comes from depth: the nearest things keep some shape, the distance dissolves into smoke."""
    fog = 0.35
    fog_color = (120, 70, 40)
    embers = 1.0
    blur = 7
    soft_near = 0.5
    sat = 0.7
    bright = 0.55
    tint = (1.25, 0.82, 0.55)
    band = True


# ---------------------------------------------------------------- book cover
@lru_cache(maxsize=1)
def cover_rgba():
    im = Image.open(ASSETS / "images" / "book_cover.jpg").convert("RGB")
    return im.resize((900, 1350), Image.LANCZOS).convert("RGBA")


def persp_coeffs(dst, src):
    A, B = [], []
    for (x, y), (X, Y) in zip(dst, src):
        A.append([x, y, 1, 0, 0, 0, -X * x, -X * y]); B.append(X)
        A.append([0, 0, 0, x, y, 1, -Y * x, -Y * y]); B.append(Y)
    return np.linalg.solve(np.array(A, float), np.array(B, float)).tolist()


def book_layer(width, angle_deg, sheen_pos=None):
    """Book cover in light perspective (rotated around the vertical axis)."""
    cov = cover_rgba()
    cw, ch = cov.size
    if sheen_pos is not None and -0.3 < sheen_pos < 1.3:
        a = np.asarray(cov, dtype=np.float32).copy()
        yy, xx = np.mgrid[0:ch, 0:cw].astype(np.float32)
        d = (xx / cw * 0.8 + yy / ch * 0.5) - sheen_pos * 1.3
        band = np.exp(-(d / 0.06) ** 2) * 0.33
        a[..., :3] += band[..., None] * 255
        cov = Image.fromarray(np.clip(a, 0, 255).astype(np.uint8), "RGBA")
    scale = width / cw
    w2, h2 = width / 2, ch * scale / 2
    ang = math.radians(angle_deg)
    D = 2600.0
    pts = []
    for x, y in ((-w2, -h2), (w2, -h2), (w2, h2), (-w2, h2)):
        X, Z = x * math.cos(ang), x * math.sin(ang)
        f = D / (D + Z)
        pts.append((X * f, y * f))
    xs = [p[0] for p in pts]; ys = [p[1] for p in pts]
    pad = 4
    ox, oy = -min(xs) + pad, -min(ys) + pad
    ow, oh = int(max(xs) - min(xs) + 2 * pad), int(max(ys) - min(ys) + 2 * pad)
    dst = [(p[0] + ox, p[1] + oy) for p in pts]
    src = [(0, 0), (cw, 0), (cw, ch), (0, ch)]
    co = persp_coeffs(dst, src)
    out = cov.transform((ow, oh), Image.PERSPECTIVE, co, resample=Image.BICUBIC)
    return out


@lru_cache(maxsize=8)
def shadow_for(w, h, blur=38, alpha=0.75):
    pad = blur * 3
    m = Image.new("L", (w + 2 * pad, h + 2 * pad), 0)
    ImageDraw.Draw(m).rectangle([pad, pad + 18, pad + w, pad + h + 18], fill=int(255 * alpha))
    m = m.filter(ImageFilter.GaussianBlur(blur))
    lay = Image.new("RGBA", m.size, (0, 0, 0, 255))
    lay.putalpha(m)
    return lay


class CoverScene(Scene):
    """Book cover floating on a dark background with a warm halo and a light sweep."""
    fog = 0.16
    width = 640
    cy = 820
    cx = W / 2
    angle = (-22, -5)
    scale = (0.9, 1.0)
    sheen_at = None
    halo = 0.9
    enter = 1.2

    def render(self, t):
        bg = night_bg(t, top=(3, 6, 12), bottom=(12, 22, 40))
        u = progress(t, self.t0, (self.t1 or self.t0 + 8))
        e = ease_out(progress(t, self.t0, self.t0 + self.enter + 1.5), 3)
        ang = lerp(self.angle[0], self.angle[1], e) + 1.5 * math.sin(t * 0.6)
        sc = lerp(self.scale[0], self.scale[1], ease_in_out(u))
        width = int(self.width * sc)
        # halo
        hal = fx_halo(self.cx, self.cy)
        bg += hal[..., None] * np.array([200, 150, 70], np.float32) * self.halo
        frame = Image.fromarray(np.clip(bg, 0, 255).astype(np.uint8), "RGB").convert("RGBA")
        sheen = None
        if self.sheen_at is not None:
            sheen = (t - self.sheen_at) / 1.6
        bl = book_layer(width, ang, sheen)
        bob = 6 * math.sin(t * 0.8)
        sh = shadow_for(bl.width, bl.height)
        paste(frame, sh, self.cx + 14, self.cy + bob + 10, alpha=0.9)
        paste(frame, bl, self.cx, self.cy + bob)
        return np.asarray(frame.convert("RGB"), dtype=np.float32)


@lru_cache(maxsize=8)
def fx_halo(cx, cy):
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    d = np.sqrt(((xx - cx) / 620) ** 2 + ((yy - cy) / 820) ** 2)
    return (np.exp(-d * d * 2.2) * 0.32).astype(np.float32)


# ---------------------------------------------------------------- flag
@lru_cache(maxsize=1)
def flag_texture():
    fw, fh = 1600, 1000  # 16:10
    a = np.zeros((fh, fw, 3), np.float32)
    a[:] = SWE_BLUE
    # Nordic cross: 5:2:9 horizontally, 4:2:4 vertically
    a[:, 500:700] = SWE_YELLOW
    a[400:600, :] = SWE_YELLOW
    # subtle woven texture
    rng = np.random.default_rng(3)
    a *= (1 + (rng.random((fh, fw, 1)).astype(np.float32) - 0.5) * 0.04)
    return a


class FlagScene(Scene):
    """Close, slow-motion waving Swedish flag filling the frame."""
    fog = 0.08
    dim = 0.62

    def render(self, t):
        tex = flag_texture()
        th, tw = tex.shape[:2]
        gw, gh = 540, 960  # compute at half resolution, upscale
        yy, xx = np.mgrid[0:gh, 0:gw].astype(np.float32)
        # view: crop around the cross intersection, flag spans ~9 units wide of 16
        u = xx / gw
        v = yy / gh
        fx_ = 220 + u * 760
        fy_ = 500 + (v - 0.5) * 1350
        ph = fx_ * 0.010 - t * 1.6 + fy_ * 0.0025
        ph2 = fx_ * 0.0045 - t * 0.9
        disp_y = 26 * np.sin(ph) + 18 * np.sin(ph2 + 1.3)
        disp_x = 10 * np.sin(ph * 0.7 + 0.4)
        sx = np.clip(fx_ + disp_x, 0, tw - 1).astype(np.int32)
        sy = np.clip(fy_ + disp_y, 0, th - 1).astype(np.int32)
        col = tex[sy, sx]
        shade = 1 + 0.30 * np.cos(ph) + 0.18 * np.cos(ph2 + 1.3)
        col = col * shade[..., None] * self.dim
        im = Image.fromarray(np.clip(col, 0, 255).astype(np.uint8), "RGB").resize((W, H), Image.BILINEAR)
        return np.asarray(im, dtype=np.float32)


# ---------------------------------------------------------------- map helpers
def map_label(frame, cam, lon, lat, text, alpha, size=30, fkey="cinzel600", color=(205, 218, 232),
              tracking=4, dx=0, dy=0, dot=False, dot_color=GOLD_LIGHT):
    if alpha <= 0.01:
        return
    x, y = cam.ll(lon, lat)
    if dot:
        d = dot_sprite(dot_color)
        paste(frame, d, x, y, alpha=alpha)
    lay = text_layer(text, fkey, size, color, tracking, shadow=6, shadow_alpha=0.9)
    paste(frame, lay, x + dx, y + dy, alpha=alpha)


@lru_cache(maxsize=8)
def dot_sprite(color, r=7):
    s = 8 * r
    yy, xx = np.mgrid[0:s, 0:s].astype(np.float32) - s / 2
    d = np.sqrt(xx * xx + yy * yy)
    a = np.clip(np.exp(-(d / (r * 0.8)) ** 4) + np.exp(-(d / (r * 2.4)) ** 2) * 0.5, 0, 1)
    rgba = np.zeros((s, s, 4), np.uint8)
    rgba[..., :3] = color
    rgba[..., 3] = (a * 255).astype(np.uint8)
    return Image.fromarray(rgba, "RGBA")


def to_arr(frame):
    return np.asarray(frame.convert("RGB"), dtype=np.float32)


# ---------------------------------------------------------------- Viking map
VIK_COMMON = [(17.6, 59.35), (19.6, 59.55), (22.6, 59.75), (26.0, 60.0), (29.6, 60.0),
              (31.4, 60.35), (32.3, 60.0)]
VIK_CONST = VIK_COMMON + [(31.3, 58.5), (31.0, 56.6), (31.8, 54.8), (30.6, 50.5), (33.4, 48.2),
                          (32.4, 46.6), (31.0, 44.6), (29.7, 42.4), (28.98, 41.01)]
VIK_BAGH = VIK_COMMON + [(35.0, 58.6), (39.9, 57.6), (44.0, 56.3), (49.1, 55.0), (46.6, 51.5),
                         (48.0, 46.4), (49.6, 43.4), (51.4, 39.6), (53.4, 37.2), (51.4, 35.6),
                         (47.6, 34.4), (44.4, 33.3)]


class VikingMap(Scene):
    """Sweden lights up, then the eastern river routes draw to Constantinople and Baghdad.
    cues: dict(cam_move=(a,b), const=(a,b), bagh=(a,b), sweden=t)"""
    fog = 0.10
    fog_color = (110, 130, 170)

    def __init__(self, t0, t1, cues, **kw):
        super().__init__(t0, t1, **kw)
        self.c = cues
        self.r_const = Route(VIK_CONST)
        self.r_bagh = Route(VIK_BAGH)
        self.camA = Camera.lonlat(17.0, 61.5, 0.34)
        self.camB = fit_camera(np.vstack([self.r_const.pts, self.r_bagh.pts,
                                          np.vstack(maps.geodata()["countries"]["SWE"])]),
                               box=(110, 330, 970, 1230))

    def render(self, t):
        c = self.c
        cam = lerp_cam(self.camA, self.camB, ease_in_out(progress(t, *c["cam_move"])))
        sw = smooth(progress(t, c["sweden"], c["sweden"] + 1.0))
        hl = {"SWE": (200, 158, 74, int(150 * sw))}
        ol = {"SWE": ((246, 214, 140, int(255 * sw)), 2.0)}
        im = draw_map(cam, highlights=hl, outline_hl=ol).convert("RGBA")
        pc = ease_in_out(progress(t, *c["const"]))
        pb = ease_in_out(progress(t, *c["bagh"]))
        lay, heads = route_layer(cam, [(self.r_const, pc), (self.r_bagh, pb)])
        im.alpha_composite(lay)
        for hx, hy in heads:
            paste(im, dot_sprite((255, 240, 200), 8), hx, hy)
        a_sea = smooth(progress(t, c["sweden"] + 0.5, c["sweden"] + 1.5))
        map_label(im, cam, 13.2, 63.2, "SWEDEN", sw, size=34, color=(250, 226, 160), tracking=9)
        map_label(im, cam, 20.6, 56.4, "Baltic Sea", a_sea * 0.85, size=30, fkey="cormi", color=(130, 160, 200), tracking=1)
        a2 = smooth(progress(t, c["const"][0] + 1.0, c["const"][0] + 2.0))
        map_label(im, cam, 34.5, 43.3, "Black Sea", a2 * 0.85, size=30, fkey="cormi", color=(130, 160, 200), tracking=1)
        map_label(im, cam, 51.0, 42.0, "Caspian Sea", a2 * 0.85, size=30, fkey="cormi", color=(130, 160, 200), tracking=1)
        # waypoints appear as the line passes
        for lon, lat, name, route, frac in ((31.3, 58.5, "NOVGOROD", self.r_const, 0.36),
                                            (30.52, 50.45, "KYIV", self.r_const, 0.66)):
            p = pc
            a = smooth((p - frac) / 0.06)
            map_label(im, cam, lon, lat, name, a * 0.9, size=24, dx=-82 if name == "KYIV" else 98, dot=True,
                      dot_color=(230, 200, 140))
        a_c = smooth((pc - 0.97) / 0.03)
        a_b = smooth((pb - 0.97) / 0.03)
        map_label(im, cam, 28.98, 41.01, "CONSTANTINOPLE", a_c, size=34, color=(255, 232, 170), dy=-38, dot=True, tracking=5)
        map_label(im, cam, 44.4, 33.3, "BAGHDAD", a_b, size=34, color=(255, 232, 170), dy=40, dot=True, tracking=6)
        map_label(im, cam, 17.6, 59.35, "", 0, size=10)
        return to_arr(im)


# ---------------------------------------------------------------- Norway 1905
def not_norway_1905(ring):
    """Svalbard, Bear Island and Jan Mayen became Norwegian in the 1920s: they are not part of the 1905 map."""
    c = ring.mean(0)
    for lon, lat, r in ((18.0, 78.5, 0.085), (-8.3, 71.0, 0.02)):
        x, y = project(lon, lat)
        if (c[0] - float(x)) ** 2 + (c[1] - float(y)) ** 2 < r * r:
            return True
    return False


class NorwayMap(Scene):
    """Sweden-Norway shown united, then Norway separates (1905)."""
    fog = 0.10

    def __init__(self, t0, t1, split, **kw):
        super().__init__(t0, t1, **kw)
        self.split = split
        self.cam0 = Camera.lonlat(15.5, 64.4, 0.31)
        self.cam1 = Camera.lonlat(15.0, 64.2, 0.33)

    def render(self, t):
        cam = lerp_cam(self.cam0, self.cam1, progress(t, self.t0, self.t1 or self.t0 + 5))
        s = ease_in_out(progress(t, self.split, self.split + 1.1))
        gd = maps.geodata()
        union = (198, 158, 80)
        nor_col = tuple(int(lerp(union[i], c, s)) for i, c in enumerate((92, 118, 150)))
        off = -26 * s

        def extra(d, cam_, ss):
            for code, col, dx in (("SWE", union, 0.0), ("NOR", nor_col, off)):
                for ring in gd["countries"].get(code, []):
                    if code == "NOR" and not_norway_1905(ring):
                        continue
                    sp = cam_.to_screen(ring, ss)
                    sp[:, 0] += dx * ss
                    if len(sp) >= 3:
                        d.polygon(sp.ravel().tolist(), fill=col + (215,))
                        d.line(np.vstack([sp, sp[:1]]).ravel().tolist(),
                               fill=(250, 226, 160, 255) if code == "SWE" else (200, 215, 235, 220), width=int(2 * ss))

        im = draw_map(cam, extra=extra, borders=False).convert("RGBA")  # 1905: no modern borders
        # the union's label is gone before the two new ones come in (no double exposure); each new label sits
        # wholly inside its own country
        a_u = clamp(1 - 2 * s)
        a_n = clamp(2 * s - 1)
        map_label(im, cam, 14.0, 62.0, "SWEDEN · NORWAY", a_u * smooth(progress(t, self.t0 - 0.3, self.t0 + 0.5)),
                  size=30, color=(252, 232, 170), tracking=6)
        map_label(im, cam, 17.4, 64.3, "SWEDEN", a_n, size=32, color=(252, 232, 170), tracking=8)
        map_label(im, cam, 8.3, 61.5, "NORWAY", a_n, size=32, color=(215, 228, 242), tracking=8, dx=off)
        return to_arr(im)


# ---------------------------------------------------------------- NATO
NATO = ["ALB", "BEL", "BGR", "CAN", "HRV", "CZE", "DNK", "EST", "FIN", "FRA", "DEU", "GRC", "HUN",
        "ISL", "ITA", "LVA", "LTU", "LUX", "MNE", "NLD", "MKD", "NOR", "POL", "PRT", "ROU", "SVK",
        "SVN", "ESP", "SWE", "TUR", "GBR", "USA", "GRL", "FRO"]


class NatoMap(Scene):
    """Non-aligned Sweden -> Russia invades Ukraine -> Sweden joins NATO -> zoom to Sweden.
    cues: dict(sweden, out=(a,b), invasion, nato, zoom=(a,b))"""
    fog = 0.08
    icy = False

    def __init__(self, t0, t1, cues, **kw):
        super().__init__(t0, t1, **kw)
        self.c = cues
        self.camS = Camera.lonlat(17.0, 61.6, 0.34)
        self.camE = Camera.lonlat(19.0, 53.0, 0.62)
        self.camZ = sweden_camera()
        # NATO members fill in a wave spreading out from Sweden
        sx, sy = project(16.5, 62.0)
        self.order = {}
        for code in NATO:
            rings = maps.geodata()["countries"].get(code, [])
            if not rings:
                continue
            pts = np.vstack(rings)
            d = float(np.sqrt(((pts.mean(0) - [sx, sy]) ** 2).sum()))
            self.order[code] = d

    def render(self, t):
        c = self.c
        cam = lerp_cam(self.camS, self.camE, ease_in_out(progress(t, *c["out"])))
        if "zoom" in c:
            cam = lerp_cam(cam, self.camZ, ease_in_out(progress(t, *c["zoom"])))
        zf = smooth(progress(t, *c["zoom"])) if "zoom" in c else 0
        inv = smooth(progress(t, c["invasion"], c["invasion"] + 0.8)) if "invasion" in c else 0
        hl = {}
        ol = {}
        if inv > 0:
            hl["RUS"] = (120, 22, 24, int(150 * inv * (1 - zf)))
            pulse = 0.75 + 0.25 * math.sin((t - c["invasion"]) * 5)
            # Ukraine steps back when the NATO members fill in, so it does not read as part of the blue block
            nf = smooth(progress(t, c["nato"], c["nato"] + 0.8)) if "nato" in c else 0
            hl["UKR"] = (0, 87, 183, int(200 * inv * (1 - zf) * (1 - 0.7 * nf)))
            ol["UKR"] = ((255, 213, 0, int(230 * inv * pulse * (1 - zf))), 1.6)
        if "nato" in c:
            for code, d in self.order.items():
                if code == "SWE":
                    continue
                a = smooth((t - c["nato"] - d * 1.4) / 0.5)
                if a > 0:
                    hl[code] = NATO_BLUE + (int(190 * a * (1 - zf)),)
        sw_pulse = 1.0
        if "abandon" in c:
            sw_pulse = 1 + 0.35 * math.exp(-max(0, t - c["abandon"]) * 2) * (t >= c["abandon"])
        nato_flash = 0
        if "nato" in c:
            nato_flash = math.exp(-max(0, t - c["nato"]) * 2.5) * (t >= c["nato"])
        sw_col = (int(min(255, 210 * sw_pulse + 45 * nato_flash)), int(min(255, 170 * sw_pulse + 60 * nato_flash)),
                  int(min(255, 84 * sw_pulse + 60 * nato_flash)), int(205 * (1 - 0.6 * zf)))
        hl["SWE"] = sw_col
        ol["SWE"] = ((250, 226, 160, 255), 2.0 + 1.5 * nato_flash)
        dim = 1 - 0.55 * zf
        im = draw_map(cam, highlights=hl, outline_hl=ol, dim=dim).convert("RGBA")
        a_lbl = clamp(1 - 3 * zf)          # the labels are gone early in the zoom, before the frame edge cuts them
        map_label(im, cam, 15.9, 62.7, "SWEDEN", a_lbl * smooth(progress(t, self.t0, self.t0 + 1)), size=32,
                  color=(252, 232, 170), tracking=8)
        if inv > 0:
            map_label(im, cam, 31.5, 49.0, "UKRAINE", inv * a_lbl, size=28, color=(255, 236, 170), tracking=6)
            map_label(im, cam, 42.0, 57.5, "RUSSIA", inv * a_lbl * 0.85, size=28, color=(230, 170, 160), tracking=8)
        return to_arr(im)


def fit_camera(pts, box):
    """Camera that fits projected points pts inside the screen box (x0, y0, x1, y1)."""
    x0, y0 = pts.min(0)
    x1, y1 = pts.max(0)
    bx0, by0, bx1, by1 = box
    s = min((bx1 - bx0) / (x1 - x0), (by1 - by0) / (y1 - y0))
    span = W / s
    # centre of points maps to centre of box
    pcx, pcy = (x0 + x1) / 2, (y0 + y1) / 2
    bcx, bcy = (bx0 + bx1) / 2, (by0 + by1) / 2
    cx = pcx - (bcx - W / 2) / s
    cy = pcy + (bcy - H / 2) / s
    return Camera(cx, cy, span)


def sweden_camera(fill=0.70, lift=0.05):
    """Camera on Sweden: it fills `fill` of the frame height, raised by `lift` of its own height."""
    gd = maps.geodata()
    pts = np.vstack(gd["countries"]["SWE"])
    x0, y0 = pts.min(0)
    x1, y1 = pts.max(0)
    hgt = (y1 - y0)
    span = (hgt / fill) * W / H
    cx = (x0 + x1) / 2
    cy = (y0 + y1) / 2 - hgt * lift
    return Camera(cx, cy, span)


# ---------------------------------------------------------------- Sweden fractured
def _crack(rng, start, direction, length, steps=26, branch=0.35):
    pts = [np.array(start, float)]
    ang = direction
    segs = []
    for i in range(steps):
        ang += rng.normal(0, 0.45)
        step = length / steps * (0.6 + rng.random() * 0.8)
        nxt = pts[-1] + step * np.array([math.cos(ang), math.sin(ang)])
        pts.append(nxt)
        if rng.random() < branch * (1 - i / steps) and i > 2:
            sub = _crack(rng, nxt, ang + rng.choice([-1, 1]) * (0.5 + rng.random() * 0.7),
                         length * 0.35, max(6, steps // 3), 0.0)
            segs.append((i / steps, sub[0]))
    return np.array(pts), segs


class SwedenFracture(Scene):
    """Sweden's outline in gold; cracks spread across it on each named fault line.
    cracks: list of trigger times. dims: list of (t_a, t_b, level)."""
    fog = 0.10

    def __init__(self, t0, t1, cracks, dims=(), storm=None, **kw):
        super().__init__(t0, t1, **kw)
        self.cracks = cracks
        self.dims = dims
        # smaller and lower than the default framing, so the titles at the top (y 290-460) stay clear of it
        self.cam = sweden_camera(fill=0.56, lift=-0.063)
        gd = maps.geodata()
        self.rings = gd["countries"]["SWE"]
        rng = np.random.default_rng(1905)
        self.crack_paths = []
        ref = sweden_camera()   # the crack start points were laid out on the default framing

        def remap(p):
            w = np.stack([(p[:, 0] - W / 2) / ref.s + ref.cx, -(p[:, 1] - H / 2) / ref.s + ref.cy], 1)
            return self.cam.to_screen(w)
        # start points spread along Sweden, pointing inward/across
        anchors = [(0.52, 0.22, 2.4), (0.62, 0.48, 3.5), (0.38, 0.63, 0.2), (0.56, 0.78, 2.9), (0.45, 0.36, 5.6)]
        for i, (u, v, ang) in enumerate(anchors[:len(cracks)]):
            p, segs = _crack(rng, (u * W, v * H), ang, 520)
            self.crack_paths.append((remap(p), [(f, remap(q)) for f, q in segs]))
        self._mask = None

    def sweden_mask(self):
        if self._mask is None:
            m = Image.new("L", (W, H), 0)
            d = ImageDraw.Draw(m)
            for ring in self.rings:
                sp = self.cam.to_screen(ring)
                d.polygon(sp.ravel().tolist(), fill=255)
            self._mask = m
        return self._mask

    def render(self, t):
        bg = night_bg(t, top=(3, 6, 12), bottom=(12, 22, 40))
        dim = 1.0
        for a, b, lvl in self.dims:
            dim = lerp(dim, lvl, smooth(progress(t, a, b)))
        frame = Image.fromarray(np.clip(bg, 0, 255).astype(np.uint8), "RGB").convert("RGBA")
        mask = self.sweden_mask()
        # land fill with gentle vertical gradient
        fill = np.zeros((H, W, 4), np.uint8)
        g = np.linspace(0, 1, H, dtype=np.float32)[:, None]
        fill[..., 0] = (44 + 20 * g).astype(np.uint8)
        fill[..., 1] = (52 + 18 * g).astype(np.uint8)
        fill[..., 2] = (70 + 14 * g).astype(np.uint8)
        fill[..., 3] = (np.asarray(mask, np.float32) * 0.85 * dim).astype(np.uint8)
        frame.alpha_composite(Image.fromarray(fill, "RGBA"))
        # cracks
        cl = Image.new("L", (W, H), 0)
        d = ImageDraw.Draw(cl)
        for (p, segs), tc in zip(self.crack_paths, self.cracks):
            pr = ease_out(progress(t, tc, tc + 0.9), 2)
            if pr <= 0:
                continue
            n = max(2, int(len(p) * pr))
            d.line(p[:n].ravel().tolist(), fill=255, width=4, joint="curve")
            for frac, sub in segs:
                if pr > frac:
                    sp = clamp((pr - frac) / max(0.05, 1 - frac))
                    m = max(2, int(len(sub) * sp))
                    d.line(sub[:m].ravel().tolist(), fill=200, width=2, joint="curve")
        cl_np = np.asarray(cl, np.float32) * (np.asarray(mask, np.float32) / 255.0)
        glow = np.asarray(Image.fromarray(cl_np.astype(np.uint8)).filter(ImageFilter.GaussianBlur(7)), np.float32)
        crack_rgba = np.zeros((H, W, 4), np.uint8)
        crack_rgba[..., 0] = 255
        crack_rgba[..., 1] = 170
        crack_rgba[..., 2] = 90
        crack_rgba[..., 3] = np.clip(glow * 2.2 * (0.5 + 0.5 * dim), 0, 255).astype(np.uint8)
        frame.alpha_composite(Image.fromarray(crack_rgba, "RGBA"))
        core = np.zeros((H, W, 4), np.uint8)
        core[..., :3] = (255, 236, 200)
        core[..., 3] = np.clip(cl_np * (0.6 + 0.4 * dim), 0, 255).astype(np.uint8)
        frame.alpha_composite(Image.fromarray(core, "RGBA"))
        # gold outline
        ol = Image.new("RGBA", (W, H), (0, 0, 0, 0))
        od = ImageDraw.Draw(ol)
        for ring in self.rings:
            sp = self.cam.to_screen(ring)
            od.line(np.vstack([sp, sp[:1]]).ravel().tolist(), fill=(246, 214, 140, int(255 * (0.4 + 0.6 * dim))),
                    width=3, joint="curve")
        glow_o = ol.filter(ImageFilter.GaussianBlur(5))
        frame.alpha_composite(glow_o)
        frame.alpha_composite(ol)
        return to_arr(frame)


class IcyEurope(Scene):
    """Europe in cold tones for the closing 'winds of war' line."""
    fog = 0.25
    fog_color = (170, 190, 220)

    def render(self, t):
        u = ease_in_out(progress(t, self.t0, self.t1 or self.t0 + 6))
        cam = lerp_cam(Camera.lonlat(24.0, 54.0, 0.50), Camera.lonlat(17.0, 52.5, 0.68), u)
        im = draw_map(cam, sea=(10, 18, 30), land=(52, 64, 80), coast=(150, 175, 205), border=(80, 96, 118),
                      river=(60, 84, 110), highlights={"SWE": (220, 190, 120, 130)},
                      outline_hl={"SWE": ((250, 226, 160, 230), 1.6)})
        return np.asarray(im, dtype=np.float32)
