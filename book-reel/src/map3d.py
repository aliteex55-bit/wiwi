"""Tilted relief map: a hillshaded base texture in the film's map projection (maps.project), seen through a
pitched perspective camera, plus helpers that project lon/lat to the screen so that route lines, labels and
tokens are drawn crisp in screen space AFTER the warp (nothing important is baked into the blurred texture).

    relief = Relief("period")                       # or "modern" (faint state borders, today's reservoirs)
    cam = Cam(31.0, 52.0, dist=0.9, pitch=58)        # look-at camera; CamPath([(T, cam), ...]).at(T) for a flight
    rgb = relief.render(cam)                        # float32 (H, W, 3): texture + rivers + haze + sky
    sx, sy, depth = cam.ll(lon, lat)                # screen position of map points (arrays allowed)

Elevation: assets/geo/gmted2010_2arcmin.png, a 16-bit PNG (value = metres + 500) at 2 arc-minutes covering
lon -30..90, lat 24..84, block-averaged from USGS/NGA GMTED2010 30 arc-second "be" tiles (public domain).
Vectors: Natural Earth 1:50m land, lakes and rivers (public domain) and, for the period variant, a few 1:10m
rivers stored in assets/geo/viking_routes.json. The texture is built once (about 15 s) and cached in build/.

    python3 src/map3d.py dem DIR_WITH_GMTED_TILES     # rebuild the elevation PNG from N24E000_GMTED2010_be30.tif ...
    python3 src/map3d.py preview OUT.jpg [period|modern]
"""
from functools import lru_cache
import json
import math
import sys

import cv2
import numpy as np
from PIL import Image

from common import ASSETS, BUILD, H, W
import maps
from maps import LAT0, LON0, project

DEM_FILE = ASSETS / "geo" / "gmted2010_2arcmin.png"
DEM_LON0, DEM_LAT1, DEM_STEP, DEM_OFFSET = -30.0, 84.0, 1 / 30.0, 500
TX0, TX1, TY0, TY1 = -0.56, 0.82, -0.68, 0.70      # texture extent in projected units (x east, y north)
PPU = 4000                                          # texture pixels per projected unit (1 unit = 6371 km)
TEX_VERSION = 6                                     # bump to rebuild the cached textures
LEVELS = 5                                          # mip levels (the far field is minified up to 16x)

# Modern water bodies that did not exist in the Viking age (period variant hides them).
MODERN_WATER = ("Reservoir", "Tharthar", "Habbaniyah", "Razzaza", "Sarygamysh", "IJsselmeer")
HAZE = np.array([34, 50, 80], np.float32)
EDGE = (6, 11, 21)                                   # colour beyond the texture
SKY_TOP = np.array([3, 6, 13], np.float32)
RIVER = np.array([112, 160, 214], np.float32)


def unproject(x, y):
    """Inverse of maps.project (arrays of projected x, y -> lon, lat in degrees)."""
    l0, p0 = math.radians(LON0), math.radians(LAT0)
    rho = np.sqrt(x * x + y * y) + 1e-12
    c = 2 * np.arcsin(np.clip(rho / 2, -1, 1))
    lat = np.arcsin(np.clip(np.cos(c) * math.sin(p0) + y * np.sin(c) * math.cos(p0) / rho, -1, 1))
    lon = l0 + np.arctan2(x * np.sin(c), rho * math.cos(p0) * np.cos(c) - y * math.sin(p0) * np.sin(c))
    return np.degrees(lon), np.degrees(lat)


def xy(lon, lat):
    """Projected map coordinates as an (N, 2) float array."""
    x, y = project(np.atleast_1d(lon), np.atleast_1d(lat))
    return np.stack([x, y], 1)


# ---------------------------------------------------------------- camera
class Cam:
    """Look-at camera above the flat map (z = 0, projected units).
    lon, lat: map point seen at screen position (cx, cy). dist: distance from the eye to that point.
    pitch: degrees below the horizon (90 = straight down). heading: compass bearing of the view direction
    (0 = north up, 90 = east up). fov: vertical field of view of the full frame height, in degrees."""

    def __init__(self, lon, lat, dist, pitch=60.0, heading=0.0, fov=40.0, cx=W / 2, cy=H / 2):
        x, y = project(lon, lat)
        self._set(np.array([float(x), float(y), math.log(dist), pitch, heading, fov, cx, cy], np.float64))

    @classmethod
    def from_vec(cls, v):
        c = cls.__new__(cls)
        c._set(np.asarray(v, np.float64))
        return c

    @classmethod
    def at(cls, lon, lat, height, pitch=60.0, heading=0.0, focal=None, **kw):
        """Camera given by the map position under the eye and its height, with focal length in pixels."""
        fov = 40.0 if focal is None else 2 * math.degrees(math.atan(H / 2 / focal))
        p, h = math.radians(pitch), math.radians(heading)
        dist = height / max(1e-6, math.sin(p))
        x, y = project(lon, lat)
        gx, gy = float(x) + math.sin(h) * math.cos(p) * dist, float(y) + math.cos(h) * math.cos(p) * dist
        c = cls(0, 0, dist, pitch, heading, fov, **kw)
        c._set(np.array([gx, gy, math.log(dist), pitch, heading, fov, c.vec[6], c.vec[7]]))
        return c

    def _set(self, v):
        self.vec = v
        self.tx, self.ty, self.dist = v[0], v[1], math.exp(v[2])
        self.pitch, self.heading, self.fov, self.cx, self.cy = v[3], v[4], v[5], v[6], v[7]
        p, h = math.radians(self.pitch), math.radians(self.heading)
        self.fwd = np.array([math.sin(h) * math.cos(p), math.cos(h) * math.cos(p), -math.sin(p)])
        self.right = np.array([math.cos(h), -math.sin(h), 0.0])
        self.up = np.cross(self.right, self.fwd)
        self.pos = np.array([self.tx, self.ty, 0.0]) - self.fwd * self.dist
        self.height = self.pos[2]
        self.f = (H / 2) / math.tan(math.radians(self.fov) / 2)          # focal length in pixels

    def screen(self, pts, z=0.0):
        """Projected map points (N, 2) -> screen x, y and depth along the view axis (<= 0: behind the eye)."""
        pts = np.asarray(pts, np.float64)
        rel = np.concatenate([pts - self.pos[:2], np.full((len(pts), 1), z - self.pos[2])], 1)
        zc = rel @ self.fwd
        zs = np.where(zc > 1e-6, zc, 1e-6)
        return self.cx + self.f * (rel @ self.right) / zs, self.cy - self.f * (rel @ self.up) / zs, zc

    def ll(self, lon, lat):
        """lon/lat (scalars or arrays) -> screen x, y, depth."""
        sx, sy, zc = self.screen(xy(lon, lat))
        return (float(sx[0]), float(sy[0]), float(zc[0])) if np.ndim(lon) == 0 else (sx, sy, zc)

    def scale(self, lon, lat):
        """Screen pixels per projected unit at a map point (across the view direction)."""
        return self.f / max(1e-6, self.ll(lon, lat)[2])

    def ground(self, sx, sy):
        """Screen point -> projected map coordinates under it (None above the horizon)."""
        d = self.right * (sx - self.cx) + self.up * (self.cy - sy) + self.fwd * self.f
        if d[2] >= -1e-9:
            return None
        s = -self.pos[2] / d[2]
        return self.pos[:2] + s * d[:2]

    def lines(self, pts, near=1e-3):
        """Polyline (N, 2) of projected points -> list of screen polylines (M, 2), cut at the near plane."""
        sx, sy, zc = self.screen(pts)
        ok = zc > near
        sp = np.stack([sx, sy], 1)
        if ok.all():
            return [sp]
        out, i, n = [], 0, len(sp)
        while i < n:
            if ok[i]:
                j = i
                while j < n and ok[j]:
                    j += 1
                if j - i >= 2:
                    out.append(sp[i:j])
                i = j
            else:
                i += 1
        return out

    def homography(self):
        """3x3 matrix taking homogeneous screen pixels to projected ground coordinates."""
        a = np.stack([self.right, -self.up, -self.right * self.cx + self.up * self.cy + self.fwd * self.f], 1)
        c = self.pos
        return np.stack([c[0] * a[2] - c[2] * a[0], c[1] * a[2] - c[2] * a[1], a[2]])

    def horizon(self):
        """Screen row of the horizon (may lie far above the frame)."""
        return self.cy + self.fwd[2] * self.f / max(1e-9, self.up[2])


class CamPath:
    """Smooth key-frame interpolation: keys = [(time, Cam), ...]. Monotone cubic (no overshoot) on map
    position, log distance, pitch, heading, field of view and principal point; clamped outside the keys."""

    def __init__(self, keys):
        from scipy.interpolate import PchipInterpolator
        self.t0, self.t1 = keys[0][0], keys[-1][0]
        self.f = PchipInterpolator([k[0] for k in keys], np.stack([k[1].vec for k in keys]), axis=0)

    def at(self, t):
        return Cam.from_vec(self.f(min(max(t, self.t0), self.t1)))


def fit(lons, lats, box=(70, 240, 940, 1290), pitch=60.0, heading=0.0, fov=40.0, iters=30):
    """Camera that frames the given places inside the screen box (x0, y0, x1, y1)."""
    pts = xy(lons, lats)
    bx, by = (box[0] + box[2]) / 2, (box[1] + box[3]) / 2
    lon0, lat0 = unproject(*pts.mean(0))
    cam = Cam(float(lon0), float(lat0), 1.0, pitch, heading, fov, cx=bx, cy=by)
    for _ in range(iters):
        sx, sy, _z = cam.screen(pts)
        s = min((box[2] - box[0]) / max(1.0, sx.max() - sx.min()), (box[3] - box[1]) / max(1.0, sy.max() - sy.min()))
        g0, g1 = cam.ground((sx.max() + sx.min()) / 2, (sy.max() + sy.min()) / 2), cam.ground(bx, by)
        v = cam.vec.copy()
        v[2] -= 0.7 * math.log(s)
        if g0 is not None and g1 is not None:
            v[:2] += 0.7 * (g0 - g1)
        cam = Cam.from_vec(v)
    return cam


# ---------------------------------------------------------------- base texture
@lru_cache(maxsize=1)
def dem():
    """Elevation in metres, float32 (1800, 3600): row 0 = 84N, column 0 = 30W, 2 arc-minute cells."""
    return np.asarray(Image.open(DEM_FILE), np.float32) - DEM_OFFSET


def build_dem(tile_dir):
    """Mosaic the GMTED2010 30 arc-second tiles and block-average them 4x to the 2 arc-minute PNG."""
    Image.MAX_IMAGE_PIXELS = None
    out = np.zeros((1800, 3600), np.float32)
    for la in (24, 44, 64):
        for lo in (-30, 0, 30, 60):
            name = f"N{la:02d}{'E' if lo >= 0 else 'W'}{abs(lo):03d}_GMTED2010_be30.tif"
            a = np.asarray(Image.open(f"{tile_dir}/{name}"), np.float32)
            a[a < -DEM_OFFSET] = 0
            r0, c0 = int(round((DEM_LAT1 - (la + 20)) / DEM_STEP)), int(round((lo - DEM_LON0) / DEM_STEP))
            out[r0:r0 + 600, c0:c0 + 900] = a.reshape(600, 4, 900, 4).mean((1, 3))
    Image.fromarray(np.clip(np.round(out) + DEM_OFFSET, 0, 65535).astype(np.uint16)).save(DEM_FILE, optimize=True)
    return out


def _tex(p, shift=4):
    """Projected points (N, 2) -> fixed-point texture pixel coordinates for cv2 drawing."""
    q = np.stack([(p[:, 0] - TX0) * PPU - 0.5, (TY1 - p[:, 1]) * PPU - 0.5], 1)
    return np.round(np.clip(q, -30000, 30000) * (1 << shift)).astype(np.int32)


def _in_tex(p, m=0.05):
    return not (p[:, 0].max() < TX0 - m or p[:, 0].min() > TX1 + m or p[:, 1].max() < TY0 - m or p[:, 1].min() > TY1 + m)


def _polys(geom):
    gs = [geom] if geom.geom_type == "Polygon" else list(getattr(geom, "geoms", []))
    return [g for g in gs if g.geom_type == "Polygon" and not g.is_empty]


def _ring(coords):
    c = np.asarray(coords)
    return xy(c[:, 0], c[:, 1])


@lru_cache(maxsize=2)
def lake_shapes(variant):
    """Lake polygons (lon/lat shapely) of a variant: 'period' drops modern reservoirs and restores the Aral Sea."""
    from shapely.geometry import shape
    from shapely.ops import unary_union
    out, aral = [], []
    for f in json.load(open(ASSETS / "geo" / "ne_50m_lakes.geojson"))["features"]:
        name = (f["properties"].get("name") or "") + " " + (f["properties"].get("featurecla") or "")
        g = shape(f["geometry"])
        if variant == "period":
            if any(k in name for k in MODERN_WATER):
                continue
            if "Aral" in name or "Barsakelmes" in name:
                aral.append(g)
                continue
        out.append(g)
    if aral:
        out.append(unary_union(aral).convex_hull)       # roughly the sea before it was drained after 1960
    return out


def build_texture(variant="period"):
    """Hillshaded land in navy and steel, dark sea with a soft coastal glow, lakes, light coastline.
    Returns uint8 (TH, TW, 3). Rivers are not baked in: Relief draws them crisp in screen space."""
    from shapely.geometry import box, shape
    tw, th = int(round((TX1 - TX0) * PPU)), int(round((TY1 - TY0) * PPU))
    d = dem()
    hgt = np.empty((th, tw), np.float32)
    xs = (TX0 + (np.arange(tw) + 0.5) / PPU)[None, :]
    for r0 in range(0, th, 512):                       # elevation resampled into the map projection
        ys = (TY1 - (np.arange(r0, min(th, r0 + 512)) + 0.5) / PPU)[:, None]
        lon, lat = unproject(xs + 0 * ys, ys + 0 * xs)
        part = cv2.remap(d, ((lon - DEM_LON0) / DEM_STEP - 0.5).astype(np.float32),
                         ((DEM_LAT1 - lat) / DEM_STEP - 0.5).astype(np.float32), cv2.INTER_CUBIC,
                         borderMode=cv2.BORDER_CONSTANT, borderValue=0)
        # the relief flattens out towards the edge of the elevation data instead of stopping at a line
        hgt[r0:r0 + 512] = part * (np.clip((lat - 24.0) / 3.0, 0, 1) * np.clip((90.0 - lon) / 4.0, 0, 1)
                                   * np.clip((lon + 30.0) / 4.0, 0, 1))
    hgt = cv2.GaussianBlur(hgt, (0, 0), 1.6)

    land = np.zeros((th, tw), np.uint8)
    clip = box(-60, 8, 115, 86)
    for f in json.load(open(ASSETS / "geo" / "ne_50m_land.geojson"))["features"]:
        for p in _polys(shape(f["geometry"]).intersection(clip)):
            ex = _ring(p.exterior.coords)
            if not _in_tex(ex):
                continue
            cv2.fillPoly(land, [_tex(ex)], 255, cv2.LINE_AA, 4)
            for hole in p.interiors:                   # the Caspian Sea is a hole in the Eurasia polygon
                cv2.fillPoly(land, [_tex(_ring(hole.coords))], 0, cv2.LINE_AA, 4)
    lakes = np.zeros((th, tw), np.uint8)
    for g in lake_shapes(variant):
        for p in _polys(g):
            ex = _ring(p.exterior.coords)
            if _in_tex(ex) and p.area > 0.01:
                cv2.fillPoly(lakes, [_tex(ex)], 255, cv2.LINE_AA, 4)
    if variant == "period":                            # Malaren was a Baltic inlet: open it at the later Stockholm
        cv2.polylines(lakes, [_tex(xy([17.75, 18.07, 18.45, 18.9], [59.33, 59.33, 59.40, 59.45]))], False, 255,
                      int(PPU * 0.0012), cv2.LINE_AA, 4)
    water = np.maximum(255 - land, lakes).astype(np.float32) / 255.0
    landm = 1.0 - water

    # hillshade: light from the north-west, heights exaggerated; flat ground = 1
    hu = np.maximum(hgt, 0) / 6371000.0 * 26.0 * landm
    gy, gx = np.gradient(hu * PPU)
    lx, ly, lz = -0.52, 0.52, 0.68
    shade = np.clip((-gx * lx + gy * ly + lz) / np.sqrt(gx * gx + gy * gy + 1.0), 0, None) / lz
    del gx, gy, hu
    soft = cv2.GaussianBlur(hgt, (0, 0), 14)            # broad forms: lift uplands a little above the plains
    alt = np.clip(soft / 2200.0, 0, 1) ** 0.6
    low, high = np.array([38, 53, 77], np.float32), np.array([104, 110, 118], np.float32)
    lit = np.clip(0.42 + 0.62 * shade ** 1.4, 0.25, 1.9)
    tex = np.empty((th, tw, 3), np.float32)
    for c in range(3):
        tex[..., c] = (low[c] + (high[c] - low[c]) * alt) * lit
    del shade, lit, alt, soft
    wb = (water > 0.5).astype(np.uint8)
    d_sea = cv2.distanceTransform(wb, cv2.DIST_L2, 5)            # distance from land, in the sea
    d_land = cv2.distanceTransform(1 - wb, cv2.DIST_L2, 5)       # distance from water, on land
    glow = np.exp(-d_sea / (PPU * 0.011)) * 0.75 + np.exp(-d_sea / (PPU * 0.0022)) * 0.45
    rim = np.exp(-d_land / (PPU * 0.004))
    for c, (deep, gl, edge) in enumerate(((5, 15, 20), (10, 29, 26), (19, 50, 34))):
        sea = deep + gl * glow
        tex[..., c] = (tex[..., c] + edge * rim) * landm + sea * water
    del glow, rim, d_sea, d_land
    # a thin light coastline keeps land and sea apart even where both are dark
    edge = cv2.GaussianBlur(cv2.Canny((water * 255).astype(np.uint8), 60, 160).astype(np.float32), (0, 0), 0.9)
    edge = np.clip(edge / 90.0, 0, 1)[..., None]
    tex = tex * (1 - 0.45 * edge) + np.array([128, 158, 196], np.float32) * 0.45 * edge
    # the map dissolves into darkness towards the texture's edge
    fx_ = np.minimum(np.arange(tw), tw - 1 - np.arange(tw)) / (0.07 * PPU)
    fy_ = np.minimum(np.arange(th), th - 1 - np.arange(th)) / (0.07 * PPU)
    fade = np.clip(np.minimum(fx_[None, :], fy_[:, None]), 0, 1).astype(np.float32)
    fade = (fade * fade * (3 - 2 * fade))[..., None]
    tex = tex * fade + np.array(EDGE, np.float32) * (1 - fade)
    out = np.clip(tex, 0, 255).astype(np.uint8)
    if variant == "modern":                            # faint state borders (shared lines drawn once per side)
        lay = np.zeros((th, tw), np.uint8)
        for rings in maps.geodata()["countries"].values():
            for r in rings:
                if _in_tex(r):
                    cv2.polylines(lay, [_tex(r)], True, 255, 2, cv2.LINE_AA, 4)
        a = (lay.astype(np.float32) / 255.0 * landm * 0.34)[..., None]
        out = np.clip(out * (1 - a) + np.array([150, 170, 200], np.float32) * a, 0, 255).astype(np.uint8)
    return out


@lru_cache(maxsize=2)
def texture(variant="period"):
    """Mip pyramid of the base texture (BGR-free: plain RGB uint8 arrays), cached on disk in build/."""
    path = BUILD / f"map3d_{variant}_v{TEX_VERSION}_{PPU}.png"
    if path.exists():
        base = cv2.cvtColor(cv2.imread(str(path), cv2.IMREAD_COLOR), cv2.COLOR_BGR2RGB)
    else:
        base = build_texture(variant)
        BUILD.mkdir(exist_ok=True)
        cv2.imwrite(str(path), cv2.cvtColor(base, cv2.COLOR_RGB2BGR), [cv2.IMWRITE_PNG_COMPRESSION, 2])
    mips = [base]
    for _ in range(LEVELS - 1):
        mips.append(cv2.resize(mips[-1], (mips[-1].shape[1] // 2, mips[-1].shape[0] // 2), interpolation=cv2.INTER_AREA))
    return mips


@lru_cache(maxsize=2)
def rivers(variant="period"):
    """River centre lines as (projected points, rank) with the parts inside lakes removed. Rank 0 = great
    river, 1 = lesser. The period variant adds a few 1:10m rivers and the small rivers of the Viking routes."""
    from shapely.geometry import LineString, box, shape
    from shapely.ops import unary_union
    region = box(-12, 26, 72, 74)
    lakes = unary_union([g for g in lake_shapes(variant) if g.intersects(region)]).buffer(0.01)
    out = []

    def add(geom, rank):
        g = geom.intersection(region).difference(lakes)
        for ln in ([g] if g.geom_type == "LineString" else list(getattr(g, "geoms", []))):
            if ln.geom_type == "LineString" and len(ln.coords) >= 2:
                out.append((_ring(ln.coords), rank))

    for f in json.load(open(ASSETS / "geo" / "ne_50m_rivers_lake_centerlines.geojson"))["features"]:
        name = f["properties"].get("name") or ""
        if f["geometry"] and not (variant == "period" and ("Canal" in name or "Csatorna" in name)):
            add(shape(f["geometry"]), 0 if (f["properties"].get("scalerank") or 9) <= 6 else 1)
    if variant == "period":
        data = json.load(open(ASSETS / "geo" / "viking_routes.json"))
        for r in data.get("extra_rivers", []):
            add(LineString(r["pts"]), 1)
        for pts in data.get("small_rivers", {}).values():
            add(LineString(pts), 1)
    return out


class Relief:
    """The textured map plane. render(cam) -> float32 RGB (H, W, 3)."""

    def __init__(self, variant="period"):
        self.variant = variant
        self.mips = texture(variant)
        rv = rivers(variant)
        self.rv_pts = np.concatenate([p for p, _ in rv])
        self.rv_cut = np.cumsum([len(p) for p, _ in rv])[:-1]
        self.rv_rank = [r for _, r in rv]

    def _warp(self, cam, level, y0, y1):
        """Rows y0..y1 of the frame sampled from one mip level."""
        s = 1.0 / (1 << level)
        g = np.array([[PPU * s, 0, -TX0 * PPU * s - 0.5], [0, -PPU * s, TY1 * PPU * s - 0.5], [0, 0, 1]])
        m = g @ cam.homography() @ np.array([[1, 0, 0], [0, 1, y0], [0, 0, 1.0]])
        return cv2.warpPerspective(self.mips[level], m, (W, y1 - y0), flags=cv2.INTER_LINEAR | cv2.WARP_INVERSE_MAP,
                                   borderMode=cv2.BORDER_CONSTANT, borderValue=EDGE)

    def render(self, cam, haze=1.0, blur=0.6, river_alpha=0.62):
        """haze: strength of the distance haze. blur: extra softness of the far field (mip levels)."""
        out = np.empty((H, W, 3), np.float32)
        rows = np.arange(H, dtype=np.float64) + 0.5
        dz = cam.up[2] * (cam.cy - rows) + cam.fwd[2] * cam.f      # ray z per row (no roll: constant along a row)
        hz = int(np.clip(math.ceil(cam.horizon() + 2), 0, H))       # first row that sees the ground
        s = np.where(dz < -1e-9, -cam.pos[2] / np.minimum(dz, -1e-9), 1e9)   # ground units per pixel along a row
        depth = s * cam.f                                           # distance along the view axis
        d0 = float(depth[H - 1])
        lod = np.log2(np.maximum(s * PPU, 1e-6)) - 0.35 + blur * np.log2(np.maximum(depth / d0, 1.0))
        lod = np.clip(lod, 0, LEVELS - 1)
        if hz < H:
            first = True
            for lv in range(LEVELS):
                wgt = np.clip(1 - np.abs(lod - lv), 0, 1)
                idx = np.nonzero(wgt[hz:] > 0)[0]
                if not len(idx):
                    continue
                y0, y1 = hz + idx[0], hz + idx[-1] + 1
                band = self._warp(cam, lv, y0, y1)
                if first:
                    out[hz:] = 0
                    first = False
                if wgt[y0:y1].min() >= 0.999:
                    out[y0:y1] = band
                else:
                    out[y0:y1] += band * wgt[y0:y1, None, None].astype(np.float32)
        fog = 1 - np.exp(-np.clip(depth / d0 - 1.0, 0, None) * 0.34 * haze)
        fog = np.clip(fog + np.clip((depth * 6 - 9.0) / 4.0, 0, 1), 0, 1)       # the map's far edge dissolves
        if river_alpha > 0 and hz < H:
            self._rivers(cam, out, (1 - fog) * river_alpha)
        f32 = fog.astype(np.float32)[hz:, None, None]
        out[hz:] *= 1 - f32
        out[hz:] += HAZE * f32
        if hz > 0:                                                  # sky: haze glow at the horizon, dark above
            k = np.exp(-(hz - rows[:hz]) / max(60.0, 0.09 * H))[:, None].astype(np.float32)
            out[:hz] = (SKY_TOP + (HAZE * 1.12 - SKY_TOP) * k)[:, None, :]
        self.row_fog = fog                                          # per-row haze (0 near .. 1 far), for callers
        return out

    def _rivers(self, cam, out, row_alpha):
        sx, sy, zc = cam.screen(self.rv_pts)
        sp = np.round(np.clip(np.stack([sx, sy], 1), -20000, 20000) * 16).astype(np.int32)
        mask = np.zeros((H, W), np.uint8)
        groups = ([], [])
        for p, z, rank in zip(np.split(sp, self.rv_cut), np.split(zc, self.rv_cut), self.rv_rank):
            if z.min() <= 2e-3 or p[:, 0].max() < 0 or p[:, 0].min() > W * 16 or p[:, 1].max() < 0 or p[:, 1].min() > H * 16:
                continue
            groups[rank].append(p)
        if groups[1]:
            cv2.polylines(mask, groups[1], False, 150, 1, cv2.LINE_AA, 4)
        if groups[0]:
            cv2.polylines(mask, groups[0], False, 255, 2, cv2.LINE_AA, 4)
        ys = np.nonzero(mask.any(1))[0]
        if len(ys):
            y0, y1 = ys[0], ys[-1] + 1
            a = (mask[y0:y1].astype(np.float32) * (1 / 255.0) * row_alpha[y0:y1, None].astype(np.float32))[..., None]
            out[y0:y1] += (RIVER - out[y0:y1]) * a


if __name__ == "__main__":
    if sys.argv[1] == "dem":
        a = build_dem(sys.argv[2])
        print("wrote", DEM_FILE, a.shape, f"{DEM_FILE.stat().st_size / 1e6:.1f} MB, max {a.max():.0f} m")
    elif sys.argv[1] == "preview":
        variant = sys.argv[3] if len(sys.argv) > 3 else "period"
        cam = fit([17.5, 29.0, 44.4, 55.2, 32.3], [59.3, 41.0, 33.3, 37.3, 60.0], pitch=58, heading=-6, fov=42)
        Image.fromarray(np.clip(Relief(variant).render(cam), 0, 255).astype(np.uint8)).save(sys.argv[2], quality=92)
