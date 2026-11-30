"""Sculpt each face by hand: a height map per face, in head-radius units, aligned with the face texture.
Brows, sockets, noses, lips, the beak, the teeth and the glasses become real geometry."""
import numpy as np
from PIL import Image, ImageDraw

N = 256
LO, HI = -0.25, 0.55          # heights are stored as 8 bits over this range

def grids():
    u = (np.arange(N) + .5) / N
    return np.meshgrid(u, u)   # U to the right, V downward

class Sculpt:
    def __init__(self, aw, ah, img):
        self.U, self.V = grids()
        self.ax, self.ay = 2 * aw, 2 * ah        # uv -> head units
        self.h = np.zeros((N, N), np.float32)
        im = img.convert('RGB').resize((N, N), Image.LANCZOS)
        a = np.asarray(im).astype(np.float32) / 255
        self.rgb = a
        self.lum = a @ np.array([0.299, 0.587, 0.114], np.float32)
        mx, mn = a.max(2), a.min(2)
        self.sat = (mx - mn) / (mx + 1e-4)
    def blob(self, cx, cy, sx, sy, h, rot=0.0):
        x, y = self.U - cx, self.V - cy
        if rot:
            c, s = np.cos(rot), np.sin(rot); x, y = c * x + s * y, -s * x + c * y
        self.h += h * np.exp(-0.5 * ((x / sx) ** 2 + (y / sy) ** 2))
        return self
    def dist(self, pts):
        """distance (head units) from every pixel to a polyline, and how far along it the nearest point is (0..1)"""
        best = np.full((N, N), 1e9, np.float32); along = np.zeros((N, N), np.float32)
        P = [(p[0] * self.ax, p[1] * self.ay) for p in spline(pts)]
        X, Y = self.U * self.ax, self.V * self.ay
        lens = [np.hypot(P[i + 1][0] - P[i][0], P[i + 1][1] - P[i][1]) for i in range(len(P) - 1)]
        tot, acc = sum(lens) or 1.0, 0.0
        for i in range(len(P) - 1):
            (x0, y0), (x1, y1) = P[i], P[i + 1]
            dx, dy = x1 - x0, y1 - y0
            t = np.clip(((X - x0) * dx + (Y - y0) * dy) / (dx * dx + dy * dy + 1e-9), 0, 1)
            d = np.hypot(X - (x0 + t * dx), Y - (y0 + t * dy))
            m = d < best
            best = np.where(m, d, best); along = np.where(m, (acc + t * lens[i]) / tot, along)
            acc += lens[i]
        return best, along
    def ridge(self, pts, w, h, h1=None):
        """a rounded ridge (or groove, if h < 0) along a polyline; w in head units; height runs from h to h1"""
        d, t = self.dist(pts)
        hh = h if h1 is None else h + (h1 - h) * t
        self.h += hh * np.exp(-0.5 * (d / w) ** 2)
        return self
    def poly(self, pts, feather=2.0):
        im = Image.new('L', (N * 2, N * 2), 0)
        ImageDraw.Draw(im).polygon([(p[0] * N * 2, p[1] * N * 2) for p in pts], fill=255)
        m = np.asarray(im.resize((N, N), Image.LANCZOS)).astype(np.float32) / 255
        return blur(m, feather)

def spline(pts, k=6):
    """Catmull-Rom through the given points, so strokes bend instead of kinking"""
    if len(pts) < 3: return pts
    P = [pts[0]] + list(pts) + [pts[-1]]; out = []
    for i in range(1, len(P) - 2):
        p0, p1, p2, p3 = (np.array(P[j], np.float32) for j in (i - 1, i, i + 1, i + 2))
        for j in range(k):
            t = j / k
            out.append(tuple(0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (-p0 + 3 * p1 - 3 * p2 + p3) * t ** 3)))
    out.append(tuple(pts[-1]))
    return out

def blur(a, s):
    if s <= 0: return a
    r = int(s * 3 + 1); k = np.exp(-0.5 * (np.arange(-r, r + 1) / s) ** 2); k /= k.sum()
    a = np.apply_along_axis(lambda v: np.convolve(np.pad(v, r, mode='edge'), k, mode='valid'), 0, a)
    a = np.apply_along_axis(lambda v: np.convolve(np.pad(v, r, mode='edge'), k, mode='valid'), 1, a)
    return a.astype(np.float32)

def shark(S):
    S.ridge([(0.05, 0.20), (0.19, 0.145), (0.31, 0.15)], 0.055, 0.08)          # brows that overhang
    S.ridge([(0.51, 0.075), (0.66, 0.105), (0.83, 0.17)], 0.06, 0.10)
    S.blob(0.165, 0.228, 0.05, 0.035, -0.06).blob(0.165, 0.228, 0.022, 0.018, 0.035)   # sockets and eyeballs
    S.blob(0.71, 0.215, 0.075, 0.042, -0.07).blob(0.712, 0.215, 0.03, 0.022, 0.04)
    S.blob(0.36, 0.24, 0.21, 0.17, 0.17)                                       # the snout
    S.ridge([(0.36, 0.00), (0.36, 0.20), (0.36, 0.34)], 0.085, 0.07)
    S.blob(0.185, 0.36, 0.016, 0.03, -0.06).blob(0.545, 0.325, 0.018, 0.028, -0.06)    # nostrils
    S.ridge([(0.06, 0.465), (0.30, 0.455), (0.52, 0.45), (0.72, 0.41), (0.87, 0.355)], 0.045, 0.075)   # upper lip under the moustache
    up = [(0.085, 0.495), (0.20, 0.525), (0.30, 0.54), (0.40, 0.545), (0.50, 0.54), (0.60, 0.52), (0.70, 0.49), (0.78, 0.45), (0.85, 0.40), (0.905, 0.35)]
    lo = [(0.89, 0.50), (0.81, 0.63), (0.70, 0.71), (0.60, 0.755), (0.50, 0.775), (0.40, 0.77), (0.30, 0.745), (0.22, 0.70), (0.15, 0.64), (0.105, 0.57)]
    mouth = S.poly(up + lo, 1.6)
    teeth = blur(np.clip((S.lum - 0.50) / 0.16, 0, 1) * np.clip((0.42 - S.sat) / 0.14, 0, 1), 0.8) * mouth
    S.h += mouth * -0.17 + teeth * 0.15                                        # a real mouth: dark cavity, teeth standing in it
    S.ridge(up, 0.022, 0.035).ridge(lo[::-1], 0.03, 0.06)                      # gums
    S.ridge([(0.12, 0.67), (0.25, 0.775), (0.42, 0.835), (0.62, 0.825), (0.80, 0.725), (0.905, 0.56)], 0.05, 0.07)   # lower lip and jaw
    S.blob(0.42, 0.91, 0.13, 0.06, 0.05).blob(0.90, 0.28, 0.07, 0.10, 0.04)

def turtle(S):
    S.ridge([(0.21, 0.305), (0.38, 0.275), (0.54, 0.335)], 0.045, 0.075)
    S.ridge([(0.655, 0.345), (0.78, 0.36), (0.91, 0.40)], 0.04, 0.055)
    S.blob(0.36, 0.475, 0.09, 0.06, -0.05).blob(0.365, 0.478, 0.036, 0.03, 0.035)
    S.blob(0.745, 0.515, 0.06, 0.055, -0.04).blob(0.745, 0.515, 0.028, 0.028, 0.03)
    S.blob(0.585, 0.665, 0.15, 0.175, 0.30)                                    # the beak, the biggest thing on this face
    S.ridge([(0.60, 0.40), (0.605, 0.55), (0.612, 0.72), (0.62, 0.86)], 0.055, 0.04, 0.15)
    S.blob(0.62, 0.845, 0.05, 0.04, 0.09)
    S.blob(0.608, 0.505, 0.011, 0.02, -0.045).blob(0.657, 0.52, 0.011, 0.02, -0.045)
    S.ridge([(0.30, 0.735), (0.45, 0.78), (0.56, 0.83), (0.62, 0.875)], 0.02, -0.06)   # where the beak closes
    S.blob(0.42, 0.90, 0.22, 0.06, -0.04).blob(0.19, 0.63, 0.10, 0.13, 0.045)
    lensL = [(0.215, 0.43), (0.235, 0.56), (0.30, 0.625), (0.40, 0.64), (0.49, 0.60), (0.535, 0.50), (0.545, 0.43)]
    lensR = [(0.665, 0.45), (0.685, 0.60), (0.75, 0.655), (0.82, 0.655), (0.88, 0.62), (0.90, 0.50), (0.905, 0.46)]
    S.h += (S.poly(lensL, 1.2) + S.poly(lensR, 1.2)) * 0.05                    # glass panes sit proud of the eyes
    S.ridge([(0.195, 0.39), (0.38, 0.39), (0.55, 0.415)], 0.026, 0.075)        # the heavy top bars
    S.ridge([(0.655, 0.42), (0.80, 0.425), (0.93, 0.445)], 0.024, 0.075)
    S.ridge(lensL, 0.009, 0.04).ridge(lensR, 0.009, 0.04)                      # wire rims
    S.ridge([(0.545, 0.41), (0.60, 0.40), (0.655, 0.415)], 0.014, 0.06)        # bridge
    S.ridge([(0.20, 0.375), (0.04, 0.405)], 0.016, 0.055)                      # temple

def cod(S):
    S.ridge([(0.085, 0.27), (0.20, 0.235), (0.275, 0.25)], 0.045, 0.065)
    S.ridge([(0.415, 0.228), (0.55, 0.205), (0.72, 0.24), (0.79, 0.285)], 0.05, 0.075)
    S.blob(0.19, 0.345, 0.065, 0.04, -0.065).blob(0.19, 0.345, 0.028, 0.022, 0.04)
    S.blob(0.60, 0.325, 0.08, 0.045, -0.07).blob(0.60, 0.325, 0.032, 0.024, 0.04)
    S.ridge([(0.345, 0.285), (0.285, 0.375), (0.225, 0.45)], 0.06, 0.05, 0.22)  # nose, turned a little the way he looks
    S.blob(0.215, 0.455, 0.06, 0.05, 0.11).blob(0.325, 0.462, 0.035, 0.03, 0.06)
    S.blob(0.70, 0.48, 0.14, 0.12, 0.065).blob(0.09, 0.47, 0.05, 0.07, 0.03)
    S.ridge([(0.06, 0.525), (0.25, 0.505), (0.45, 0.515), (0.63, 0.55)], 0.04, 0.075)
    S.ridge([(0.11, 0.565), (0.30, 0.56), (0.50, 0.565), (0.60, 0.55)], 0.02, 0.05)
    S.ridge([(0.13, 0.617), (0.30, 0.622), (0.48, 0.612)], 0.03, 0.075)
    S.ridge([(0.12, 0.591), (0.30, 0.589), (0.50, 0.589), (0.615, 0.555)], 0.012, -0.05)
    S.blob(0.635, 0.555, 0.02, 0.035, -0.03)
    S.blob(0.36, 0.76, 0.17, 0.09, 0.085)
    S.ridge([(0.20, 0.742), (0.192, 0.80), (0.186, 0.848)], 0.013, 0.085)       # the barbel

def gold(S):
    S.ridge([(0.255, 0.295), (0.40, 0.235), (0.55, 0.25), (0.645, 0.305)], 0.05, 0.075)
    S.ridge([(0.775, 0.33), (0.88, 0.36), (0.935, 0.405)], 0.04, 0.055)
    S.blob(0.43, 0.395, 0.10, 0.04, -0.06).blob(0.43, 0.395, 0.04, 0.02, 0.035)
    S.blob(0.855, 0.47, 0.055, 0.04, -0.05).blob(0.855, 0.47, 0.025, 0.02, 0.03)
    S.ridge([(0.665, 0.355), (0.70, 0.42), (0.722, 0.47)], 0.05, 0.04, 0.15)
    S.blob(0.705, 0.522, 0.15, 0.045, 0.19)                                    # the pout
    S.ridge([(0.45, 0.568), (0.60, 0.535), (0.72, 0.495), (0.80, 0.52), (0.835, 0.595)], 0.03, 0.09)
    S.ridge([(0.50, 0.602), (0.65, 0.607), (0.78, 0.628), (0.825, 0.602)], 0.032, 0.17)
    S.ridge([(0.455, 0.586), (0.60, 0.586), (0.74, 0.566), (0.815, 0.572)], 0.012, -0.07)
    S.blob(0.24, 0.58, 0.16, 0.16, 0.075).blob(0.55, 0.47, 0.08, 0.05, 0.03)
    S.blob(0.62, 0.80, 0.14, 0.08, 0.075).blob(0.45, 0.14, 0.25, 0.08, 0.03)

FACES = [(shark, 1.18, 0.87), (turtle, 1.12, 0.86), (cod, 0.92, 1.0), (gold, 1.02, 0.97)]

def build(i, face_img):
    fn, aw, ah = FACES[i]
    S = Sculpt(aw, ah, face_img); fn(S)
    U, V = S.U, S.V
    rho = np.hypot((U - .5) * 2, (V - .5) * 2)
    fade = np.clip((1.0 - rho) / 0.16, 0, 1); fade = fade * fade * (3 - 2 * fade)   # nothing sticks out at the rim
    return blur(S.h, 1.0) * fade, S

def encode(h):
    return Image.fromarray(np.clip((h - LO) / (HI - LO) * 255 + .5, 0, 255).astype(np.uint8), 'L')

def preview(h, S, light=(-0.55, -0.6, 0.6)):
    """the face texture relit by the sculpt, to check that features and geometry line up"""
    gy, gx = np.gradient(h * 2.6)
    nx, ny, nz = -gx * N / S.ax, -gy * N / S.ay, np.ones_like(h)
    n = np.sqrt(nx * nx + ny * ny + nz * nz)
    l = np.array(light, np.float32); l /= np.linalg.norm(l)
    sh = np.clip((nx * l[0] + ny * l[1] + nz * l[2]) / n, 0, 1)
    flat = l[2]
    k = (0.35 + 0.9 * sh / flat)[..., None]
    grey = np.clip(np.repeat((0.2 + 0.8 * sh / flat * 0.62)[..., None], 3, 2), 0, 1)
    return np.concatenate([np.clip(S.rgb * k, 0, 1), grey], 1)
