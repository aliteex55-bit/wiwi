"""Vector map rendering (Natural Earth 1:50m, public domain) in a Lambert
azimuthal equal-area projection centred on the Baltic, drawn per frame with
2x supersampling so coastlines stay crisp while the camera moves."""
from functools import lru_cache
import json
import math

import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from shapely.geometry import MultiPolygon, box, shape
from shapely.ops import unary_union

from common import ASSETS, H, W, clamp

LON0, LAT0 = 22.0, 52.0
BBOX = (-80.0, 5.0, 100.0, 84.0)  # lon/lat clip (kept well outside any camera view)
SS = 2  # supersampling


def project(lon, lat):
    lon = np.radians(np.asarray(lon, dtype=np.float64))
    lat = np.radians(np.asarray(lat, dtype=np.float64))
    l0, p0 = math.radians(LON0), math.radians(LAT0)
    k = np.sqrt(2 / (1 + math.sin(p0) * np.sin(lat) + math.cos(p0) * np.cos(lat) * np.cos(lon - l0)))
    x = k * np.cos(lat) * np.sin(lon - l0)
    y = k * (math.cos(p0) * np.sin(lat) - math.sin(p0) * np.cos(lat) * np.cos(lon - l0))
    return x, y


def _rings(geom):
    out = []
    polys = [geom] if geom.geom_type == "Polygon" else list(getattr(geom, "geoms", []))
    for p in polys:
        if p.geom_type != "Polygon" or p.is_empty:
            continue
        xs, ys = p.exterior.coords.xy
        x, y = project(xs, ys)
        out.append(np.stack([x, y], 1))
    return out


def _lines(geom):
    out = []
    gs = [geom] if geom.geom_type == "LineString" else list(getattr(geom, "geoms", []))
    for g in gs:
        if g.geom_type != "LineString" or g.is_empty:
            continue
        xs, ys = g.coords.xy
        x, y = project(xs, ys)
        out.append(np.stack([x, y], 1))
    return out


@lru_cache(maxsize=1)
def geodata():
    clip = box(*BBOX)
    land = []
    for f in json.load(open(ASSETS / "geo" / "ne_50m_land.geojson"))["features"]:
        g = shape(f["geometry"]).intersection(clip)
        if not g.is_empty:
            land += _rings(g)
    countries = {}
    geoms = {}
    for f in json.load(open(ASSETS / "geo" / "ne_50m_admin_0_countries.geojson"))["features"]:
        geoms[f["properties"]["ADM0_A3"]] = shape(f["geometry"])
    # Natural Earth's default (de facto) layer puts Crimea inside Russia; show the
    # internationally recognised border instead: move that polygon to Ukraine.
    crimea_box = box(32.3, 44.2, 36.8, 46.3)
    rus_parts = list(geoms["RUS"].geoms)
    crimea = [q for q in rus_parts if crimea_box.contains(q)]
    geoms["RUS"] = MultiPolygon([q for q in rus_parts if not crimea_box.contains(q)])
    geoms["UKR"] = unary_union([geoms["UKR"]] + crimea).buffer(0)
    for code, g in geoms.items():
        g = g.intersection(clip)
        if not g.is_empty:
            countries[code] = _rings(g)
    coast = []
    for f in json.load(open(ASSETS / "geo" / "ne_50m_coastline.geojson"))["features"]:
        g = shape(f["geometry"]).intersection(clip)
        if not g.is_empty:
            coast += _lines(g)
    rivers = []
    for f in json.load(open(ASSETS / "geo" / "ne_50m_rivers_lake_centerlines.geojson"))["features"]:
        g = shape(f["geometry"]).intersection(clip)
        if not g.is_empty:
            rivers += _lines(g)
    lakes = []
    for f in json.load(open(ASSETS / "geo" / "ne_50m_lakes.geojson"))["features"]:
        g = shape(f["geometry"]).intersection(clip)
        if not g.is_empty and g.area > 0.15:
            lakes += _rings(g)
    return {"land": land, "countries": countries, "rivers": rivers, "lakes": lakes, "coast": coast}


class Camera:
    """cx, cy: projected centre. span: projected units visible across frame width."""

    def __init__(self, cx, cy, span):
        self.cx, self.cy, self.span = cx, cy, span
        self.s = W / span

    @staticmethod
    def lonlat(lon, lat, span):
        x, y = project(lon, lat)
        return Camera(float(x), float(y), span)

    def to_screen(self, pts, ss=1):
        sx = (pts[:, 0] - self.cx) * self.s * ss + W * ss / 2
        sy = -(pts[:, 1] - self.cy) * self.s * ss + H * ss / 2
        return np.stack([sx, sy], 1)

    def ll(self, lon, lat):
        x, y = project(lon, lat)
        p = self.to_screen(np.array([[float(x), float(y)]]))[0]
        return float(p[0]), float(p[1])


def lerp_cam(a, b, t):
    # zoom interpolated in log space for a natural dolly
    span = math.exp(math.log(a.span) * (1 - t) + math.log(b.span) * t)
    return Camera(a.cx + (b.cx - a.cx) * t, a.cy + (b.cy - a.cy) * t, span)


@lru_cache(maxsize=4)
def sea_canvas(sea):
    ssW, ssH = W * SS, H * SS
    g = np.linspace(0, 1, ssH, dtype=np.float32)[:, None, None]
    top = np.array(sea, np.float32) * 0.7
    bot = np.array(sea, np.float32) * 1.3
    arr = (top * (1 - g) + bot * g)
    return Image.fromarray(np.broadcast_to(arr, (ssH, ssW, 3)).astype(np.uint8), "RGB")


def _visible(sp, ssW, ssH):
    return not (sp[:, 0].max() < 0 or sp[:, 0].min() > ssW or sp[:, 1].max() < 0 or sp[:, 1].min() > ssH)


def draw_map(cam, highlights=None, outline_hl=None, sea=(7, 15, 29), land=(22, 32, 48),
             coast=(78, 100, 130), border=(46, 60, 80), river=(34, 62, 96), graticule=True,
             rivers=True, dim=1.0, extra=None, borders=True):
    """Return RGB PIL image of the map for camera cam.
    highlights: {ADM0_A3: (r,g,b,a)} fills drawn over land.
    outline_hl: {ADM0_A3: ((r,g,b,a), width)} strong outlines.
    extra(draw, cam, ss): callback for additional vector drawing at SS scale."""
    gd = geodata()
    ssW, ssH = W * SS, H * SS
    im = sea_canvas(sea).copy()
    d = ImageDraw.Draw(im, "RGBA")
    if graticule:
        for lon in range(-30, 75, 10):
            lats = np.linspace(24, 74, 80)
            pts = np.stack(project(np.full_like(lats, lon), lats), 1)
            sp = cam.to_screen(pts, SS)
            d.line(sp.ravel().tolist(), fill=(40, 58, 86, 70), width=SS)
        for lat in range(30, 75, 10):
            lons = np.linspace(-32, 72, 120)
            pts = np.stack(project(lons, np.full_like(lons, lat)), 1)
            sp = cam.to_screen(pts, SS)
            d.line(sp.ravel().tolist(), fill=(40, 58, 86, 70), width=SS)
    for ring in gd["land"]:
        sp = cam.to_screen(ring, SS)
        if len(sp) < 3 or not _visible(sp, ssW, ssH):
            continue
        d.polygon(sp.ravel().tolist(), fill=land)
    if highlights:
        for code, col in highlights.items():
            for ring in gd["countries"].get(code, []):
                sp = cam.to_screen(ring, SS)
                if len(sp) >= 3 and _visible(sp, ssW, ssH):
                    d.polygon(sp.ravel().tolist(), fill=col)
    for ring in gd["lakes"]:
        sp = cam.to_screen(ring, SS)
        if len(sp) >= 3 and _visible(sp, ssW, ssH):
            d.polygon(sp.ravel().tolist(), fill=sea)
    if rivers:
        for ln in gd["rivers"]:
            sp = cam.to_screen(ln, SS)
            if len(sp) >= 2 and _visible(sp, ssW, ssH):
                d.line(sp.ravel().tolist(), fill=river + (200,), width=SS)
    # borders: today's states (historical maps pass borders=False)
    for code, rings in (gd["countries"].items() if borders else ()):
        for ring in rings:
            sp = cam.to_screen(ring, SS)
            if len(sp) >= 3 and _visible(sp, ssW, ssH):
                d.line(np.vstack([sp, sp[:1]]).ravel().tolist(), fill=border + (170,), width=SS)
    # coastline stroke (true coastlines only, so clip edges never show)
    for ln in gd["coast"]:
        sp = cam.to_screen(ln, SS)
        if len(sp) >= 2 and _visible(sp, ssW, ssH):
            d.line(sp.ravel().tolist(), fill=coast + (210,), width=int(1.5 * SS))
    if outline_hl:
        for code, (col, wdt) in outline_hl.items():
            for ring in gd["countries"].get(code, []):
                sp = cam.to_screen(ring, SS)
                if len(sp) >= 3 and _visible(sp, ssW, ssH):
                    d.line(np.vstack([sp, sp[:1]]).ravel().tolist(), fill=col, width=int(wdt * SS), joint="curve")
    if extra:
        extra(d, cam, SS)
    out = im.reduce(SS)
    if dim != 1.0:
        out = Image.fromarray((np.asarray(out).astype(np.float32) * dim).clip(0, 255).astype(np.uint8))
    return out


# ---------------------------------------------------------------- routes
def catmull(points, n=24):
    p = np.asarray(points, dtype=np.float64)
    p = np.vstack([p[0], p, p[-1]])
    out = []
    for i in range(1, len(p) - 2):
        p0, p1, p2, p3 = p[i - 1], p[i], p[i + 1], p[i + 2]
        for t in np.linspace(0, 1, n, endpoint=False):
            t2, t3 = t * t, t * t * t
            out.append(0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2
                              + (-p0 + 3 * p1 - 3 * p2 + p3) * t3))
    out.append(p[-2])
    return np.array(out)


class Route:
    def __init__(self, lonlats):
        x, y = project([a for a, b in lonlats], [b for a, b in lonlats])
        self.pts = catmull(np.stack([x, y], 1), 30)
        seg = np.sqrt(((self.pts[1:] - self.pts[:-1]) ** 2).sum(1))
        self.cum = np.concatenate([[0], np.cumsum(seg)])
        self.length = self.cum[-1]

    def partial(self, p):
        """Points of the route up to fraction p, plus the head point."""
        if p <= 0:
            return self.pts[:1], self.pts[0]
        L = self.length * clamp(p)
        i = int(np.searchsorted(self.cum, L))
        i = max(1, min(i, len(self.pts) - 1))
        a, b = self.pts[i - 1], self.pts[i]
        f = (L - self.cum[i - 1]) / max(1e-9, self.cum[i] - self.cum[i - 1])
        head = a + (b - a) * clamp(f)
        return np.vstack([self.pts[:i], head]), head


def route_layer(cam, routes, color=(242, 206, 120), width=5, glow=16, dash=False):
    """routes: list of (Route, progress). Returns RGBA layer with glowing lines + heads."""
    core = Image.new("L", (W, H), 0)
    d = ImageDraw.Draw(core)
    heads = []
    for r, p in routes:
        if p <= 0:
            continue
        pts, head = r.partial(p)
        sp = cam.to_screen(pts)
        if len(sp) >= 2:
            d.line([tuple(q) for q in sp], fill=255, width=width, joint="curve")
        if p < 1:
            heads.append(cam.to_screen(head[None, :])[0])
    gl = core.filter(ImageFilter.GaussianBlur(glow))
    lay = Image.new("RGBA", (W, H), color + (0,))
    a = np.maximum(np.asarray(core, np.float32), np.asarray(gl, np.float32) * 2.2)
    lay.putalpha(Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)))
    # bright core
    corel = Image.new("RGBA", (W, H), (255, 246, 220, 0))
    corel.putalpha(core.filter(ImageFilter.GaussianBlur(0.8)))
    lay = Image.alpha_composite(lay, corel)
    return lay, heads
