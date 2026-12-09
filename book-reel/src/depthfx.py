"""Depth camera for the stills: monocular depth maps, a two-layer parallax warp, depth softness and an
emissive pulse (police strobes). Used by scenes.PaintingScene; snow/fog in depth live in fx.py / render.py.

build:  flock /tmp/heavy.lock python3 src/depthfx.py build [--model DIR_OR_HUB_ID] [--force KEY ...]
        -> assets/depth/<image path>.png (16-bit, near = bright, long side 1024) for every image registered
        in scenes.PAINTINGS that has none yet. Model: Depth Anything V2 Small (Apache-2.0), CPU, ~5 s per image.
hd:     flock /tmp/heavy.lock python3 src/depthfx.py hd RealESRGAN_x2.pth [--cache DIR]
        -> assets/images/hd/<name>: the supplied ~1 MP paintings enlarged 2x, 75 % Real-ESRGAN (BSD-3-Clause;
        removes the JPEG blocks, crisp edges) + 25 % Lanczos (keeps some paint texture). scenes.painting() uses
        them when present. ~2.5 min per image on 4 cores; --cache keeps / reuses the raw ESRGAN output.
check:  python3 src/depthfx.py sheet OUT.jpg [KEY ...]      picture | depth | foreground matte | background plate
"""
from functools import lru_cache
import math
import os
import sys

import cv2
import numpy as np
from PIL import Image

sys.path.insert(0, os.path.dirname(__file__))
from common import ASSETS, FPS, H, W, clamp  # noqa: E402

cv2.setNumThreads(1)            # the film renders in 4 worker processes: one thread each
DEPTH = ASSETS / "depth"
HUB_ID = "depth-anything/Depth-Anything-V2-Small-hf"
LOCAL_MODEL = "/tmp/claude-0/s/187354265210/scratchpad/models/depth-anything-v2-small"
Q = 4                           # the warp field is solved on a W/Q x H/Q grid (depth is smooth)
TAU = {}                        # optional per-key foreground threshold (0..1) instead of Otsu's
SLOPE = 0.03                    # steepest depth change per px left inside a layer (layers are 1/4 picture size)


def depth_file(name):
    """assets/images/<name> -> assets/depth/<name>.png (sub-folders kept, so stems cannot collide)."""
    return DEPTH / (os.path.splitext(name)[0] + ".png")


# ---------------------------------------------------------------- build (depth maps)
def build(model=None, force=()):
    import torch
    from transformers import AutoImageProcessor, AutoModelForDepthEstimation
    import scenes
    todo = []
    for key, v in scenes.PAINTINGS.items():
        name = v[0] if isinstance(v, tuple) else v
        out = depth_file(name)
        if key in force or not out.exists():
            todo.append((key, name, out))
    if not todo:
        print("depth maps up to date")
        return
    model = model or (LOCAL_MODEL if os.path.isdir(LOCAL_MODEL) else HUB_ID)
    torch.set_num_threads(4)
    proc = AutoImageProcessor.from_pretrained(model)
    net = AutoModelForDepthEstimation.from_pretrained(model, use_safetensors=True).eval()
    for key, name, out in todo:
        im = Image.open(ASSETS / "images" / name).convert("RGB")
        s = min(1036 / min(im.size), 1848 / max(im.size))
        nw, nh = int(round(im.width * s / 14)) * 14, int(round(im.height * s / 14)) * 14
        small = im.resize((nw, nh), Image.BICUBIC)
        with torch.no_grad():       # average with the mirrored picture: steadier edges
            a = net(**proc(images=small, return_tensors="pt", do_resize=False)).predicted_depth[0].numpy()
            b = net(**proc(images=small.transpose(Image.FLIP_LEFT_RIGHT), return_tensors="pt",
                           do_resize=False)).predicted_depth[0].numpy()[:, ::-1]
        d = (a + b) / 2             # relative inverse depth: large = near
        lo, hi = np.percentile(d, 0.3), np.percentile(d, 99.7)
        d = np.clip((d - lo) / max(hi - lo, 1e-6), 0, 1).astype(np.float32)
        k = 1024 / max(im.size)
        d = cv2.resize(d, (int(round(im.width * k)), int(round(im.height * k))), interpolation=cv2.INTER_AREA)
        out.parent.mkdir(parents=True, exist_ok=True)
        cv2.imwrite(str(out), (d * 65535 + 0.5).astype(np.uint16))
        print(f"{key:22s} {name:34s} net {nw}x{nh} -> {out.name} {d.shape[1]}x{d.shape[0]}", flush=True)


# ---------------------------------------------------------------- build (sharper sources)
def build_hd(weights, cache=None, mix=0.75):
    import scenes
    todo = [v for v in scenes.PAINTINGS.values() if not isinstance(v, tuple)
            and not (ASSETS / "images" / "hd" / v).exists()]
    net = None
    for name in todo:
        im = Image.open(ASSETS / "images" / name).convert("RGB")
        raw = os.path.join(cache, os.path.splitext(name)[0] + ".png") if cache else None
        if raw and os.path.exists(raw):
            big = Image.open(raw).convert("RGB")
        else:
            import torch
            import genimages
            torch.set_num_threads(4)
            net = net or genimages.upscaler(weights)
            big = genimages.upscale(net, im)
            if raw:
                big.save(raw)
        out = Image.blend(im.resize(big.size, Image.LANCZOS), big, mix)
        (ASSETS / "images" / "hd").mkdir(exist_ok=True)
        out.save(ASSETS / "images" / "hd" / name, quality=93, subsampling=0)
        print("hd", name, out.size, flush=True)


# ---------------------------------------------------------------- layers (once per image)
def _ell(n):
    return cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (n, n))


def _fill(val, mask, sigmas):
    """Spread val (valid where mask = 1) into the invalid area: normalised convolution, coarse to fine."""
    out = np.full(val.shape, float((val * mask).sum() / max(mask.sum(), 1.0)), np.float32)
    for s in sorted(sigmas, reverse=True):
        den = cv2.GaussianBlur(mask, (0, 0), s)
        est = cv2.GaussianBlur(val * mask, (0, 0), s) / np.maximum(den, 1e-6)
        w = np.clip(den / 0.04, 0, 1)
        out = out * (1 - w) + est * w
    return out


def _despeckle(M, area):
    """Drop foreground islands and fill holes smaller than area px."""
    for inv in (0, 1):
        n, lab, stats, _ = cv2.connectedComponentsWithStats((M ^ inv).astype(np.uint8), connectivity=8)
        small = np.nonzero(stats[:, cv2.CC_STAT_AREA] < area)[0]
        small = small[small > 0]
        if len(small):
            M = np.where(np.isin(lab, small), inv ^ 1, M).astype(np.uint8)
    return M


def _fatten(d, c):
    """Upper cone envelope of a depth layer: max over y of d(y) - c * |x - y|. Near things keep their depth and
    their surroundings ramp up to them, so the slope never exceeds c per px: the warp's fixed point stays
    contractive (no tearing, no flicker) and the stretching lands on the far side of every inner edge."""
    e = d.copy()
    for _ in range(2):
        for a in (e, e.T):
            for i in range(1, a.shape[0]):
                np.maximum(a[i], a[i - 1] - c, out=a[i])
            for i in range(a.shape[0] - 2, -1, -1):
                np.maximum(a[i], a[i + 1] - c, out=a[i])
    return e


def _guided(I, p, r, eps):
    """Guided filter (He et al.): p smoothed over radius r, but snapped to the edges of the guide I."""
    k = (2 * r + 1, 2 * r + 1)
    mI, mp = cv2.boxFilter(I, -1, k), cv2.boxFilter(p, -1, k)
    a = (cv2.boxFilter(I * p, -1, k) - mI * mp) / (cv2.boxFilter(I * I, -1, k) - mI * mI + eps)
    return cv2.boxFilter(a, -1, k) * I + cv2.boxFilter(mp - a * mI, -1, k)


class Layers:
    """A still cut into a foreground (picture + matte + smooth depth) and a background plate with the
    foreground painted out, so the two can slide against each other without smearing or tearing."""

    def __init__(self, img, depth, tau=None):
        Hi, Wi = img.shape[:2]
        w, h = Wi // 2, Hi // 2                 # work size for the matte
        wd, hd = Wi // 4, Hi // 4               # size of the depth layers
        d = np.clip(cv2.resize(depth, (w, h), interpolation=cv2.INTER_CUBIC), 0, 1)
        if tau is None:
            tau = cv2.threshold((d * 255).astype(np.uint8), 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)[0] / 255.0
        M = (d > tau).astype(np.uint8)
        M = cv2.morphologyEx(cv2.morphologyEx(M, cv2.MORPH_OPEN, _ell(5)), cv2.MORPH_CLOSE, _ell(5))
        M = _despeckle(M, 0.0004 * w * h)
        # how hard the depth steps along the matte's outline: 1 at a silhouette, 0 where the cut merely runs
        # across continuous ground (there the plate keeps the original picture and no seam can show)
        step = cv2.dilate(d, _ell(11)) - cv2.erode(d, _ell(11))
        band = (cv2.dilate(M, _ell(5)) - cv2.erode(M, _ell(5))).astype(np.float32)
        occ = cv2.GaussianBlur(cv2.dilate(np.clip((step - 0.05) / 0.07, 0, 1) * band, _ell(61)), (0, 0), 6)
        # matte: the depth cut snapped to the picture's own edges (depth is only ~1/4 of the picture's size);
        # no erosion, or thin things (blades, pikes, rifles) would fade
        grey = cv2.cvtColor(cv2.resize(img, (w, h), interpolation=cv2.INTER_AREA), cv2.COLOR_RGB2GRAY)
        alpha = np.clip(_guided(grey.astype(np.float32) / 255, M.astype(np.float32), 5, 2e-3) * 2 - 0.5, 0, 1)
        alpha = np.clip(cv2.GaussianBlur(alpha, (0, 0), 0.7), 0, 1)
        # the plate loses the foreground only around solid matte (+ its soft fringe); faint, uncertain matte
        # further out (the far end of a blade) is dropped, so such things stay whole on the plate
        grow = cv2.dilate((alpha > 0.5).astype(np.uint8), _ell(9))
        alpha = np.minimum(alpha, cv2.GaussianBlur(grow.astype(np.float32), (0, 0), 1.0))
        small = cv2.resize(img, (wd, hd), interpolation=cv2.INTER_AREA)
        gd = cv2.dilate(cv2.resize(grow, (wd, hd), interpolation=cv2.INTER_NEAREST), _ell(3))
        inp = cv2.inpaint(small, gd, 4, cv2.INPAINT_TELEA) if 0 < gd.mean() < 0.97 else small
        a = cv2.resize(cv2.GaussianBlur(grow.astype(np.float32), (0, 0), 1.2) * occ, (Wi, Hi),
                       interpolation=cv2.INTER_LINEAR)
        self.plate = cv2.blendLinear(cv2.resize(inp, (Wi, Hi), interpolation=cv2.INTER_CUBIC), img, a, 1 - a)
        self.img = img
        self.alpha = (cv2.resize(alpha, (Wi, Hi), interpolation=cv2.INTER_LINEAR) * 255 + 0.5).astype(np.uint8)
        # depth of each layer, continued smoothly under / beyond the matte so each moves as one sheet
        dd = cv2.resize(d, (wd, hd), interpolation=cv2.INTER_AREA)
        core = cv2.erode((cv2.resize(M.astype(np.float32), (wd, hd), interpolation=cv2.INTER_AREA) > 0.99)
                         .astype(np.float32), _ell(5))
        back = (cv2.resize(grow.astype(np.float32), (wd, hd), interpolation=cv2.INTER_AREA) < 0.01).astype(np.float32)
        dfg = np.where(core > 0, dd, _fill(dd, core, (3, 12, 48))) if core.any() else dd
        dbg = np.where(back > 0, dd, _fill(dd, back, (3, 12, 48))) if back.any() else dd
        self.dfg = cv2.GaussianBlur(_fatten(dfg.astype(np.float32), SLOPE / 1.41), (0, 0), 1.0)
        self.dbg = cv2.GaussianBlur(_fatten(dbg.astype(np.float32), SLOPE / 1.41), (0, 0), 1.5)
        self.size, self.tau, self.cover = (Wi, Hi), float(tau), float(M.mean())


_L = {}


def layers(key, name, img):
    """Layers of a registered still (img: its graded PIL picture at render size), or None without a depth map."""
    if key not in _L:
        p = depth_file(name)
        if not p.exists():
            _L[key] = None
        else:
            d = cv2.imread(str(p), cv2.IMREAD_UNCHANGED).astype(np.float32) / 65535.0
            _L[key] = Layers(np.asarray(img), d, TAU.get(key))
    return _L[key]


# ---------------------------------------------------------------- camera
def fit_view(cx, cy, vh, Wi, Hi, mx=0.0, my=0.0):
    """Clamp a 9:16 view (centre and height in image px) into the image inset by (mx, my) -> (cx, cy, vw, vh).
    With no inset this is exactly fx.ken_burns' framing."""
    vh = min(vh, Hi - 2 * my)
    vw = vh * W / H
    if vw > Wi - 2 * mx:
        vw = Wi - 2 * mx
        vh = vw * H / W
    return (clamp(cx, vw / 2 + mx, Wi - vw / 2 - mx), clamp(cy, vh / 2 + my, Hi - vh / 2 - my), vw, vh)


@lru_cache(maxsize=1)
def _grid():
    u = ((np.arange(W, dtype=np.float32) + 0.5) / W - 0.5)[None, :]
    v = ((np.arange(H, dtype=np.float32) + 0.5) / H - 0.5)[:, None]
    uq = ((np.arange(W // Q, dtype=np.float32) + 0.5) / (W // Q) - 0.5)[None, :].repeat(H // Q, 0)
    vq = ((np.arange(H // Q, dtype=np.float32) + 0.5) / (H // Q) - 0.5)[:, None].repeat(W // Q, 1)
    return u, v, uq, vq


def travel(view, cam):
    """Largest shift per unit of depth (picture px) of a camera pose; times SLOPE / 4 it is the contraction
    factor of the warp's fixed point: keep that below ~0.8 (PaintingScene scales its travel down to fit)."""
    return max(abs(cam[0]), abs(cam[1])) + 0.5 * math.hypot(view[2], view[3]) * abs(cam[2])


def _solve(dl, view, cam, d0):
    """Backward warp of one layer: for every output pixel the source position p with
    p + shift(depth(p)) = pixel (fixed point on the coarse grid, as many rounds as the travel needs)
    -> full-size remap maps + depth."""
    cx, cy, vw, vh = view
    tx, ty, tz = cam
    u, v, uq, vq = _grid()
    X, Y = cx + uq * vw, cy + vq * vh
    sx, sy = X, Y
    f = min(0.9, max(0.2, travel(view, cam) * SLOPE / 4))
    for _ in range(int(min(24, max(3, math.ceil(math.log(0.004) / math.log(f)))))):
        dd = cv2.remap(dl, sx * 0.25 - 0.5, sy * 0.25 - 0.5, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE) - d0
        k = 1.0 / (1.0 + tz * dd)
        sx = cx + (X - cx + tx * dd) * k
        sy = cy + (Y - cy + ty * dd) * k
    mx = cv2.resize(sx - X, (W, H), interpolation=cv2.INTER_LINEAR)
    my = cv2.resize(sy - Y, (W, H), interpolation=cv2.INTER_LINEAR)
    mx += cx - 0.5 + u * vw
    my += cy - 0.5 + v * vh
    return mx, my, dd + d0


class Shot:
    """One rendered view: rgb uint8 (H,W,3), matte float32 (H,W) of the foreground, depth float32 (H/Q,W/Q)."""
    __slots__ = ("rgb", "matte", "depth", "maps")


def shoot(L, view, cam, d0=0.5):
    """view = (cx, cy, vw, vh) in image px; cam = (tx, ty, tz): sideways / vertical travel in image px per unit
    of depth and push (near things grow by 1 + tz * depth); d0 = the depth that stays put."""
    bx, by, db = _solve(L.dbg, view, cam, d0)
    fx_, fy, df = _solve(L.dfg, view, cam, d0)
    B = cv2.remap(L.plate, bx, by, cv2.INTER_CUBIC, borderMode=cv2.BORDER_REFLECT_101)
    F = cv2.remap(L.img, fx_, fy, cv2.INTER_CUBIC, borderMode=cv2.BORDER_REFLECT_101)
    A = cv2.remap(L.alpha, fx_, fy, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE).astype(np.float32)
    A *= 1 / 255.0
    s = Shot()
    s.rgb = cv2.blendLinear(F, B, A, 1 - A)
    s.matte = A
    aq = cv2.resize(A, (W // Q, H // Q), interpolation=cv2.INTER_AREA)
    s.depth = df * aq + db * (1 - aq)
    s.maps = (fx_, fy, bx, by)
    return s


# ---------------------------------------------------------------- softness from depth
def soften(rgb, coc, sigma):
    """Blur that varies over the frame: rgb uint8 (H,W,3), coc float32 (H/Q,W/Q) in 0..1 = share of sigma (px)
    wanted at each pixel. Two blur levels made at reduced size and mixed per pixel -> float32."""
    h2 = cv2.resize(rgb, (W // 2, H // 2), interpolation=cv2.INTER_AREA).astype(np.float32)
    q4 = cv2.resize(h2, (W // 4, H // 4), interpolation=cv2.INTER_AREA)
    l2 = cv2.resize(cv2.GaussianBlur(q4, (0, 0), max(0.4, sigma / 4)), (W, H), interpolation=cv2.INTER_CUBIC)
    c = cv2.resize(coc, (W, H), interpolation=cv2.INTER_LINEAR)[..., None]
    l1 = cv2.resize(cv2.GaussianBlur(h2, (0, 0), max(0.4, sigma * 0.2)), (W, H), interpolation=cv2.INTER_LINEAR)
    if float(coc.min()) < 0.4:
        out = rgb.astype(np.float32)
        out += (l1 - out) * np.clip(c * 2.5, 0, 1)
    else:
        out = l1
    out += (l2 - out) * np.clip((c - 0.4) / 0.6, 0, 1)
    return out


def haze(a, depth, amount, color):
    """Aerial perspective, in place on the float frame: far things drift towards the fog colour."""
    k = cv2.resize(np.clip(1 - depth, 0, 1) ** 1.5 * amount, (W, H), interpolation=cv2.INTER_LINEAR)[..., None]
    a += (np.array(color, np.float32) - a) * k
    return a


def focus_depth(depth, focus):
    """"near" / "far" -> a robust depth of the nearest / farthest things in view; numbers pass through."""
    if focus == "near":
        return float(np.percentile(depth, 88))
    if focus == "far":
        return float(np.percentile(depth, 12))
    return float(focus)


# ---------------------------------------------------------------- emissive pulse (police strobes)
_G = {}


def glow_mask(key, mask, L):
    """Greyscale mask aligned with the still -> (H,W,2) uint8 at picture size: every lamp cluster (light bar)
    split at its own centre into a left and a right group, plus whether the lamps ride the foreground.
    None if the file is missing or empty."""
    if (key, mask) not in _G:
        p = ASSETS / "images" / mask
        g = None
        if p.exists():
            m = np.asarray(Image.open(p).convert("L").resize(L.size, Image.BICUBIC), np.float32)
            if m.max() > 8:
                r = max(3, int(0.02 * m.shape[1])) | 1
                n, lab, stats, cen = cv2.connectedComponentsWithStats(cv2.dilate((m > 8).astype(np.uint8), _ell(r)))
                xs = np.arange(m.shape[1], dtype=np.float32)[None, :]
                side = np.zeros_like(m)
                for i in range(1, n):
                    sel = lab == i
                    xc = float((m * sel).sum(0) @ xs[0] / max((m * sel).sum(), 1e-6))
                    side = np.where(sel, np.clip((xs - xc) / max(3.0, 0.003 * m.shape[1]) + 0.5, 0, 1), side)
                lr = np.stack([m * (1 - side), m * side], -1)
                on_fg = float((m * L.alpha).sum() / (m.sum() * 255)) > 0.5
                g = (np.ascontiguousarray(lr.astype(np.uint8)), on_fg)
        _G[(key, mask)] = g
    return _G[(key, mask)]


def strobe(T, rate, phase=0.0, n=6):
    """Double flash once per cycle (rate Hz), averaged over the frame's exposure so 30 fps cannot alias it."""
    x = ((T + np.arange(n) / (n * FPS)) * rate + phase) % 1.0
    return float(((x < 0.10) | ((x > 0.17) & (x < 0.27))).mean())


def add_glow(out, g, shot, T, color=(70, 120, 255), rate=2.2, gain=1.0, bloom=1.0):
    """Add the pulsing lamps and their bloom to the graded float frame (in place). The two lamp groups fire
    alternating double flashes; the mask is warped with the same view and parallax as the picture."""
    lr, on_fg = g
    pl, pr = strobe(T, rate), strobe(T, rate, 0.5)
    if pl + pr < 0.01:
        return out
    mx, my = shot.maps[:2] if on_fg else shot.maps[2:]
    e = cv2.remap(lr, mx, my, cv2.INTER_LINEAR, borderMode=cv2.BORDER_CONSTANT).astype(np.float32)
    e = (e[..., 0] * pl + e[..., 1] * pr) * (gain / 255.0)
    s = cv2.resize(e, (W // 8, H // 8), interpolation=cv2.INTER_AREA)
    halo = cv2.GaussianBlur(s, (0, 0), 1.6) * 1.1 + cv2.GaussianBlur(s, (0, 0), 6.0) * 1.6 + \
        cv2.GaussianBlur(s, (0, 0), 20.0) * 1.2
    e += cv2.resize(halo, (W, H), interpolation=cv2.INTER_CUBIC) * bloom
    out += e[..., None] * np.array(color, np.float32)
    out += (np.clip(e - 0.9, 0, 1.2) * 150)[..., None]          # hot cores burn towards white
    return out


# ---------------------------------------------------------------- check sheet
def sheet(out, keys):
    import scenes
    rows = []
    for key in keys or list(scenes.PAINTINGS):
        v = scenes.PAINTINGS[key]
        L = layers(key, v[0] if isinstance(v, tuple) else v, scenes.painting(key))
        if L is None:
            print(key, "has no depth map")
            continue
        hh = 640
        ww = int(L.size[0] * hh / L.size[1])
        fg = cv2.resize(L.alpha, L.dfg.shape[::-1], interpolation=cv2.INTER_AREA) > 127
        d = cv2.resize(np.where(fg, L.dfg, L.dbg), (ww, hh))
        cells = [cv2.resize(L.img, (ww, hh), interpolation=cv2.INTER_AREA),
                 np.repeat((d * 255).astype(np.uint8)[..., None], 3, 2),
                 np.repeat(cv2.resize(L.alpha, (ww, hh), interpolation=cv2.INTER_AREA)[..., None], 3, 2),
                 cv2.resize(L.plate, (ww, hh), interpolation=cv2.INTER_AREA)]
        rows.append(np.concatenate(cells, 1))
        print(f"{key:22s} tau {L.tau:.2f}  foreground {L.cover:.2f}")
    wmax = max(r.shape[1] for r in rows)
    rows = [np.pad(r, ((0, 0), (0, wmax - r.shape[1]), (0, 0))) for r in rows]
    Image.fromarray(np.concatenate(rows, 0)).save(out, quality=88)


if __name__ == "__main__":
    import argparse
    ap = argparse.ArgumentParser()
    ap.add_argument("cmd", choices=["build", "hd", "sheet"])
    ap.add_argument("args", nargs="*")
    ap.add_argument("--model", default=None)
    ap.add_argument("--force", nargs="*", default=[])
    ap.add_argument("--cache", default=None)
    a = ap.parse_args()
    if a.cmd == "build":
        build(a.model, a.force)
    elif a.cmd == "hd":
        build_hd(a.args[0], a.cache)
    else:
        sheet(a.args[0], a.args[1:])
