"""A real cloth flag: mass-spring simulation in wind, drawn with a small z-buffer rasteriser and fabric shading.

The cloth (128 x 80 nodes, pinned along the hoist) is simulated once and cached in build/flag_cloth.npy.
ClothFlagScene plays it back in slow motion on the output clock, so the motion stays even where the
narration is stretched.  The camera sits close on the cross and pushes in slowly.

usage: python3 src/flag3d.py OUT_DIR      # writes a few test stills
"""
import math
import os
import sys

import cv2
import numpy as np
from numba import njit

sys.path.insert(0, os.path.dirname(__file__))
from common import BUILD, H, W, smooth  # noqa: E402
import scenes  # noqa: E402

cv2.setNumThreads(1)

NX, NY = 128, 80                 # cloth nodes
FW, FH = 1.6, 1.0                # 16:10, the Swedish flag
SIM_FPS = 30
WARM = 5.0                       # seconds simulated and thrown away while the cloth settles into the wind
LENGTH = 8.0                     # seconds kept
SUB, ITERS = 8, 12
CACHE = os.path.join(BUILD, "flag_cloth.npy")
SS = 2                           # the G-buffer is drawn at twice the frame size
BLUE = (0, 106, 167)
YELLOW = (254, 204, 0)


@njit(cache=True)
def _step(P, Q, pinned, rest, t, dt, iters):
    ny, nx = P.shape[0], P.shape[1]
    g = -0.55
    for j in range(ny):
        for i in range(nx):
            if pinned[j, i]:
                continue
            i0 = max(i - 1, 0); i1 = min(i + 1, nx - 1); j0 = max(j - 1, 0); j1 = min(j + 1, ny - 1)
            ax = P[j, i1, 0] - P[j, i0, 0]; ay = P[j, i1, 1] - P[j, i0, 1]; az = P[j, i1, 2] - P[j, i0, 2]
            bx = P[j1, i, 0] - P[j0, i, 0]; by = P[j1, i, 1] - P[j0, i, 1]; bz = P[j1, i, 2] - P[j0, i, 2]
            nx_ = ay * bz - az * by; ny_ = az * bx - ax * bz; nz_ = ax * by - ay * bx
            nl = math.sqrt(nx_ * nx_ + ny_ * ny_ + nz_ * nz_) + 1e-9
            nx_ /= nl; ny_ /= nl; nz_ /= nl
            x = P[j, i, 0]; y = P[j, i, 1]
            # wind: steady along the fly, with travelling gusts and a cross-flow
            wx = 5.2 + 1.6 * math.sin(1.7 * t - 2.1 * x) + 0.8 * math.sin(3.9 * t + 3.0 * y)
            wz = 1.5 * math.sin(2.3 * t - 3.4 * x + 1.3 * y) + 0.9 * math.sin(5.1 * t + 2.0 * x)
            wy = 0.5 * math.sin(1.1 * t + 2.5 * x)
            vx = (P[j, i, 0] - Q[j, i, 0]) / dt; vy = (P[j, i, 1] - Q[j, i, 1]) / dt; vz = (P[j, i, 2] - Q[j, i, 2]) / dt
            rn = (wx - vx) * nx_ + (wy - vy) * ny_ + (wz - vz) * nz_
            fx = 0.9 * rn * nx_; fy = 0.9 * rn * ny_ + g; fz = 0.9 * rn * nz_
            for k in range(3):
                f = fx if k == 0 else (fy if k == 1 else fz)
                cur = P[j, i, k]
                P[j, i, k] = cur + (cur - Q[j, i, k]) * 0.992 + f * dt * dt
                Q[j, i, k] = cur
    offs = ((0, 1, 1.0), (1, 0, 1.0), (1, 1, 1.41421356), (1, -1, 1.41421356), (0, 2, 2.0), (2, 0, 2.0))
    for _ in range(iters):
        for dj, di, m in offs:
            L = rest * m
            for j in range(ny):
                for i in range(nx):
                    j2 = j + dj; i2 = i + di
                    if j2 >= ny or i2 >= nx or i2 < 0:
                        continue
                    dx = P[j2, i2, 0] - P[j, i, 0]; dy = P[j2, i2, 1] - P[j, i, 1]; dz = P[j2, i2, 2] - P[j, i, 2]
                    d = math.sqrt(dx * dx + dy * dy + dz * dz) + 1e-12
                    c = (d - L) / d
                    if m > 1.9:
                        c *= 0.25                      # bending springs are soft
                    a = pinned[j, i]; b = pinned[j2, i2]
                    if a and b:
                        continue
                    wa = 0.0 if a else (1.0 if b else 0.5); wb = 0.0 if b else (1.0 if a else 0.5)
                    P[j, i, 0] += dx * c * wa; P[j, i, 1] += dy * c * wa; P[j, i, 2] += dz * c * wa
                    P[j2, i2, 0] -= dx * c * wb; P[j2, i2, 1] -= dy * c * wb; P[j2, i2, 2] -= dz * c * wb


def simulate():
    u = np.linspace(0, 1, NX); v = np.linspace(0, 1, NY)
    U, V = np.meshgrid(u, v)
    P = np.stack([U * FW, (1 - V) * FH, 0.02 * np.sin(U * 9) * U], -1).astype(np.float64)
    Q = P.copy()
    pinned = np.zeros((NY, NX), np.bool_); pinned[:, 0] = True
    rest = FW / (NX - 1)
    dt = 1 / SIM_FPS / SUB
    n0, n1 = int(WARM * SIM_FPS), int(LENGTH * SIM_FPS)
    out = np.empty((n1, NY, NX, 3), np.float32)
    ts = 0.0
    for f in range(n0 + n1):
        for _ in range(SUB):
            _step(P, Q, pinned, rest, ts, dt, ITERS); ts += dt
        if f >= n0:
            out[f - n0] = P
    return out


_CLOTH = None


def cloth():
    """(frames, NY, NX, 3) node positions at SIM_FPS; simulated once and cached on disk."""
    global _CLOTH
    if _CLOTH is None:
        if os.path.exists(CACHE):
            _CLOTH = np.load(CACHE)
        else:
            _CLOTH = simulate()
            os.makedirs(BUILD, exist_ok=True)
            tmp = f"{CACHE}.{os.getpid()}.npy"
            np.save(tmp, _CLOTH)
            os.replace(tmp, CACHE)
    return _CLOTH


def positions(s):
    """Node positions s seconds into the cached simulation (linear between stored frames)."""
    C = cloth()
    x = min(max(s * SIM_FPS, 0.0), len(C) - 1.001)
    i = int(x); f = x - i
    return C[i].astype(np.float64) * (1 - f) + C[i + 1].astype(np.float64) * f


_TEX = None


def texture():
    """Flag artwork (5:2:9 by 4:2:4) with a faint weave, 2000 px per flag height."""
    global _TEX
    if _TEX is None:
        tw, th = 3200, 2000
        tex = np.zeros((th, tw, 3), np.float32); tex[:] = BLUE
        tex[:, 1000:1400] = YELLOW; tex[800:1200, :] = YELLOW
        tex = cv2.GaussianBlur(tex, (0, 0), 1.2)
        rng = np.random.default_rng(7)
        warp_t = cv2.GaussianBlur(rng.standard_normal((th, tw)).astype(np.float32), (0, 0), sigmaX=0.6, sigmaY=5.0)
        weft_t = cv2.GaussianBlur(rng.standard_normal((th, tw)).astype(np.float32), (0, 0), sigmaX=5.0, sigmaY=0.6)
        weave = (warp_t / warp_t.std() + weft_t / weft_t.std()) * 0.5
        tex *= (1 + 0.035 * weave)[..., None]
        _TEX = np.clip(tex, 0, 255).astype(np.float32)
    return _TEX


@njit(cache=True)
def _raster(S, A, tris, zbuf, G):
    """S: screen x, y and 1/w per vertex.  A: per-vertex attributes, written perspective-correct into G."""
    h, w = zbuf.shape
    na = A.shape[1]
    for t in range(tris.shape[0]):
        a = tris[t, 0]; b = tris[t, 1]; c = tris[t, 2]
        x0 = S[a, 0]; y0 = S[a, 1]; x1 = S[b, 0]; y1 = S[b, 1]; x2 = S[c, 0]; y2 = S[c, 1]
        area = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0)
        if abs(area) < 1e-9:
            continue
        xa = max(int(math.floor(min(x0, x1, x2))), 0); xb = min(int(math.ceil(max(x0, x1, x2))), w - 1)
        ya = max(int(math.floor(min(y0, y1, y2))), 0); yb = min(int(math.ceil(max(y0, y1, y2))), h - 1)
        ia = 1.0 / area
        for y in range(ya, yb + 1):
            py = y + 0.5
            for x in range(xa, xb + 1):
                px = x + 0.5
                w0 = ((x1 - px) * (y2 - py) - (x2 - px) * (y1 - py)) * ia
                w1 = ((x2 - px) * (y0 - py) - (x0 - px) * (y2 - py)) * ia
                w2 = 1.0 - w0 - w1
                if w0 < 0 or w1 < 0 or w2 < 0:
                    continue
                iw = w0 * S[a, 2] + w1 * S[b, 2] + w2 * S[c, 2]       # 1/w: larger is nearer
                if iw <= zbuf[y, x]:
                    continue
                zbuf[y, x] = iw
                q0 = w0 * S[a, 2] / iw; q1 = w1 * S[b, 2] / iw; q2 = w2 * S[c, 2] / iw
                for k in range(na):
                    G[y, x, k] = q0 * A[a, k] + q1 * A[b, k] + q2 * A[c, k]


@njit(cache=True)
def _shade(zbuf, G, tex, out, alpha, gain):
    """Fabric shading.  G holds u, v, normal (3) and curvature.  Warm key from upper left, cool fill from
    the right, light through the cloth where it faces away, soft highlight and a sheen at grazing angles."""
    h, w = zbuf.shape
    th, tw = tex.shape[0], tex.shape[1]
    kx, ky, kz = -0.47, 0.50, 0.73            # key
    fxx, fy, fz = 0.80, -0.10, 0.59           # fill
    hx, hy, hz = kx, ky, kz + 1.0             # half vector with the view along +z
    hl = math.sqrt(hx * hx + hy * hy + hz * hz); hx /= hl; hy /= hl; hz /= hl
    for y in range(h):
        for x in range(w):
            if zbuf[y, x] <= 0.0:
                alpha[y, x] = 0.0
                out[y, x, 0] = 0.0; out[y, x, 1] = 0.0; out[y, x, 2] = 0.0
                continue
            alpha[y, x] = 1.0
            nx = G[y, x, 2]; ny = G[y, x, 3]; nz = G[y, x, 4]
            nl = math.sqrt(nx * nx + ny * ny + nz * nz) + 1e-9
            nx /= nl; ny /= nl; nz /= nl
            cv = G[y, x, 5]
            if nz < 0.0:
                nx = -nx; ny = -ny; nz = -nz; cv = -cv
            ndl = nx * kx + ny * ky + nz * kz
            d = ndl * 0.72 + 0.28
            if d < 0.0:
                d = 0.0
            d = d ** 1.35
            tr = -ndl * 0.30 if ndl < 0.0 else 0.0
            nf = nx * fxx + ny * fy + nz * fz
            fl = (nf * 0.5 + 0.5) * 0.16
            ndh = nx * hx + ny * hy + nz * hz
            sp = (ndh ** 26) * 0.17 if ndh > 0.0 else 0.0
            sh = ((1.0 - nz) ** 3) * 0.16
            ao = 1.0 - cv * 0.016                 # folds seen from inside are darker, ridges a little lighter
            if ao < 0.62:
                ao = 0.62
            elif ao > 1.10:
                ao = 1.10
            # bilinear texture lookup
            u = G[y, x, 0] * (tw - 1); v = G[y, x, 1] * (th - 1)
            if u < 0.0:
                u = 0.0
            elif u > tw - 1.001:
                u = tw - 1.001
            if v < 0.0:
                v = 0.0
            elif v > th - 1.001:
                v = th - 1.001
            iu = int(u); iv = int(v); fu = u - iu; fv = v - iv
            lit = (0.07 + 0.98 * d + tr) * ao
            for k in range(3):
                c = (tex[iv, iu, k] * (1 - fu) + tex[iv, iu + 1, k] * fu) * (1 - fv) + \
                    (tex[iv + 1, iu, k] * (1 - fu) + tex[iv + 1, iu + 1, k] * fu) * fv
                warm = 1.0 if k == 0 else (0.97 if k == 1 else 0.90)
                cool = 0.55 if k == 0 else (0.75 if k == 1 else 1.0)
                out[y, x, k] = (c * (lit * warm + fl * cool) + 255.0 * (sp + sh) * warm * ao) * gain


_GRID = None


def _grid():
    global _GRID
    if _GRID is None:
        u = np.linspace(0, 1, NX); v = np.linspace(0, 1, NY)
        U, V = np.meshgrid(u, v)
        idx = np.arange(NX * NY).reshape(NY, NX)
        q = np.stack([idx[:-1, :-1], idx[:-1, 1:], idx[1:, 1:], idx[1:, :-1]], -1).reshape(-1, 4)
        tris = np.concatenate([q[:, [0, 1, 2]], q[:, [0, 2, 3]]]).astype(np.int64)
        _GRID = (np.stack([U.ravel(), V.ravel()], 1), tris)
    return _GRID


def draw(P, cam, tgt, fov=27.0, gain=1.0, dof=1.0):
    """Render node positions P from a camera.  Returns (rgb float32 (H, W, 3), alpha (H, W))."""
    uv, tris = _grid()
    gy_, gx_ = np.gradient(P, axis=(0, 1))
    n = np.cross(gx_, gy_); n /= np.linalg.norm(n, axis=-1, keepdims=True) + 1e-12
    lap = np.zeros_like(P)
    lap[1:-1, 1:-1] = P[1:-1, :-2] + P[1:-1, 2:] + P[:-2, 1:-1] + P[2:, 1:-1] - 4 * P[1:-1, 1:-1]
    curv = cv2.GaussianBlur(((lap * n).sum(-1) / (FW / (NX - 1)) ** 2).astype(np.float32), (0, 0), 1.0)
    cam = np.asarray(cam, np.float64); tgt = np.asarray(tgt, np.float64)
    fw = tgt - cam; fw /= np.linalg.norm(fw)
    rt = np.cross(fw, [0, 1, 0]); rt /= np.linalg.norm(rt)
    up = np.cross(rt, fw)
    hh, ww = H * SS, W * SS
    f = (hh / 2) / math.tan(math.radians(fov))
    d = P.reshape(-1, 3) - cam
    zc = d @ fw
    S = np.stack([ww / 2 + f * (d @ rt) / zc, hh / 2 - f * (d @ up) / zc, 1 / zc], 1)
    A = np.concatenate([uv, n.reshape(-1, 3), curv.reshape(-1, 1)], 1)
    zb = np.zeros((hh, ww), np.float32)
    G = np.zeros((hh, ww, 6), np.float32)
    _raster(S, A, tris, zb, G)
    out = np.empty((hh, ww, 3), np.float32); al = np.empty((hh, ww), np.float32)
    _shade(zb, G, texture(), out, al, gain)
    rgb = cv2.resize(out, (W, H), interpolation=cv2.INTER_AREA)
    alpha = cv2.resize(al, (W, H), interpolation=cv2.INTER_AREA)
    if dof > 0:
        # shallow focus: cloth nearer or farther than the focal plane softens
        z = cv2.resize(zb, (W, H), interpolation=cv2.INTER_AREA)
        zf = 1.0 / np.linalg.norm(tgt - cam)
        k = np.clip((np.abs(z - zf) / zf - 0.035) / 0.16, 0, 1) * dof
        k = cv2.GaussianBlur(k * (alpha > 0.5), (0, 0), 6)
        soft = cv2.GaussianBlur(rgb, (0, 0), 3.2)
        rgb = rgb + (soft - rgb) * k[..., None]
    return rgb, alpha


class ClothFlagScene(scenes.Scene):
    """A real cloth flag in slow motion, seen along the cloth from the hoist side so the folds recede
    into depth; the camera drifts slowly towards the cross."""
    fog = 0.06
    gain = 0.86
    speed = 0.5          # slow motion factor
    start = 0.6          # where in the cached simulation the shot begins (seconds)
    hold = 8.0           # seconds of output time the camera move is spread over
    clock = None         # set by timeline.Version: design time -> output time
    _fall = None

    def render(self, t):
        T = self.clock(t) if self.clock else t
        T0 = self.clock(self.t0) if self.clock else self.t0
        el = max(T - T0, 0.0)
        P = positions(self.start + el * self.speed)
        k = min(el / self.hold, 1.0)
        cam = (0.290 + 0.050 * k, 0.505 - 0.010 * k, 0.650 - 0.060 * k)
        tgt = (0.780 - 0.010 * k, 0.480, 0.0)
        rgb, alpha = draw(P, cam, tgt, fov=21.0, gain=self.gain)
        if ClothFlagScene._fall is None:
            # the light falls off towards the bottom of the frame, where the captions sit
            y = np.linspace(0, 1, H, dtype=np.float32)[:, None, None]
            ClothFlagScene._fall = 1.0 - 0.42 * np.clip((y - 0.38) / 0.5, 0, 1) ** 1.3
        rgb *= ClothFlagScene._fall
        if alpha.min() < 0.999:
            bg = scenes.night_bg(t, top=(3, 5, 10), bottom=(10, 16, 28))
            rgb = rgb + bg * (1 - alpha[..., None])
        return rgb


if __name__ == "__main__":
    import time
    from PIL import Image
    out = sys.argv[1]
    os.makedirs(out, exist_ok=True)
    t0 = time.time(); cloth(); print(f"cloth ready in {time.time() - t0:.1f}s")
    s = ClothFlagScene(0.0)
    for T in (0.0, 0.0, 1.5, 3.0, 4.5, 5.9):
        t0 = time.time()
        im = s.render(T)
        print(f"T={T}: {time.time() - t0:.2f}s  mean {im.mean():.1f}")
        Image.fromarray(np.clip(im, 0, 255).astype(np.uint8)).save(os.path.join(out, f"flag3d_{T:.1f}.jpg"), quality=92)
