"""A Visby-class corvette of the Swedish Navy in a Baltic winter storm at dusk, ray-traced in Blender (Cycles, CPU).

Replaces assets/images/modern/baltic_corvette.jpg (an AI picture of an invented warship). The film shows it at
208.5 s under "history's dark winds of war are once again blowing icy cold across the entire European continent",
graded darker (sat 0.55, bright 0.7) and with its own snow laid over it; the push-in ends on the lower middle of the
picture, so the ship sits in the lower-middle third, about 60 % of the picture wide, seen from low off the
starboard bow.

usage:
    PYTHONPATH=BPY_DIR python3 src/visby3d.py OUT.jpg [--size 1536x2688] [--spp 128] [--view storm]
        BPY_DIR: a folder holding the `bpy` module (pip install bpy --target BPY_DIR); --bpy BPY_DIR also works.
        --view storm      the film's picture (default)
        --view side|bow|front|top|stern   the bare ship on a grey ground, for checking the model
        --spp, --threads, --seed, --time (ocean phase, s), --no-spray, --keep-png
    test:  nice -n 10 ... --size 384x672 --spp 24
    final: flock /tmp/heavy.lock nice -n 5 ... OUT.jpg --size 1536x2688 --spp 160
    Writes OUT (JPEG quality 93 when it ends in .jpg, else PNG); the raw render goes to OUT.png.

What is modelled (metres; X forward from the transom top, Y to port, Z up from the design waterline):
  hull      LOA 72.7, beam 10.4 at the deck knuckle, draught 2.4; stations from the brief's table: a deep-V bottom
            of flat facets (deadrise ~12 deg at the transom, ~25 amidships, sharper forward), a hard chine at the
            waterline, flat topsides flaring out ~10 deg to a crisp knuckle at main-deck level, one flush deck with
            a gentle sheer (2.9 m at the stern, 3.6 amidships, 5.0 at the stem head), a straight stem raked ~46 deg
            meeting the water 5.2 m aft of the stem head (LPP 61.5), a raked flat transom with the two KaMeWa
            waterjet nozzles and reversing-bucket housings low on it. No funnel, bulwarks, railings, bollards,
            boats, exposed anchors or bridge wings (all hidden or absent on the real ship).
  superstructure  the "pyramid": walls rising straight from the deck knuckle and leaning inward (12 deg, 18 deg
            higher up), a low block from X 26 (aft wall leaning forward 15 deg over the helicopter deck) and the
            bridge block X 34.5-51 whose single sloping front (37 deg) carries the band of bridge windows (dark
            glass with a gold/bronze ITO sheen), forward corners chamfered 45 deg in plan.
  mast      the enclosed faceted "peace mast" on the bridge roof (octagonal frustum, 5.5 x 4.6 m tapering to
            2.6 x 2.4 m at 14.6 m), the faceted Sea Giraffe AMB radome head to 16.4 m, the small ESM radome on top
            and one thin whip; no yards, no open antennas.
  gun       the Bofors 57 mm Mk3 in its low faceted stealth cupola on the foredeck centreline (centre X 59.5,
            0.18 L from the stem), barrel retracted (stealth/transit mode).
  helideck  the flat aft third of the deck, unmarked; flush hatch seams (anchor and mooring hatches, weapon-deck
            hatches) as faint lines.
  paint     matte FMV greys: 032M "Gra hav" NCS S 4005-R80B (#8F959C) base with straight-edged patches of 033M
            "Morkgra hav" S 5005-R80B (#7A8087) on the upper hull and superstructure, a darker deck grey
            (#5E646B), near-black antifouling; wet and lightly worn, snow and rime on the decks and forward faces.
            No pennant number, no name, no flag (stealth posture at sea; no source shows where she flies it).
  sea       Blender's Ocean modifier (JONSWAP storm sea, steep 3-5 m waves, choppiness, foam from its foam
            data), the ship heaved, pitched and heeled to the sea under her, bow wave, wake and foam around the
            hull, spray from the bow flare as ballistic droplets plus a mist volume, low cold light under a heavy
            procedural overcast at dusk, distance haze.

Sources (the brief's research, text only): Saab product page and brochure (72.7 x 10.4 x 2.4 m, LPP 61.5, 650 t,
CODOG, 2 KaMeWa 125 SII waterjets); naval-technology (flat angled surfaces, helideck without hangar, 57 mm Mk3);
Wikipedia class and K31 pages ("angular tumblehome", ITO/gold window coating); Military Factory (pyramidal
superstructure, enclosed mast, radar warner in radome); Task Force 72 (no bridge wings, flush mooring and anchor
hatches, retractable fittings); TopWar (monoblock hull/superstructure about 1/3 of the length); TWZ; Navy Matters;
IPMS Stockholm forum (FMV 032M/033M greys); Britmodeller (medium grey, two-tone camouflage). Heights, stations and
the superstructure/mast geometry are not published: they are estimates from the proportions, as in the brief.
"""
import argparse
import math
import os
import sys
import time

# ----------------------------------------------------------------------------------------------- the ship's lines
# x, keel z, waterline (chine) half-breadth, deck-knuckle half-breadth, deck z  (estimated, see the docstring)
STATIONS = [
    (0.0, -0.9, 4.50, 4.90, 2.90),
    (8.0, -1.4, 4.60, 5.10, 3.00),
    (20.0, -2.0, 4.60, 5.20, 3.20),
    (36.0, -2.4, 4.55, 5.20, 3.60),
    (48.0, -2.2, 4.20, 5.05, 3.90),
    (56.0, -1.8, 3.40, 4.60, 4.20),
    (62.0, -1.1, 2.20, 3.70, 4.50),
    (66.0, -0.3, 0.90, 2.60, 4.70),
]
LOA = 72.7
STEM_WL = 67.5                      # the stem meets the design waterline here ...
STEM_HEAD = (72.7, 5.0)             # ... and rises straight to the stem head (46 deg from vertical)
DECK_X = [0, 8, 20, 36, 48, 56, 62, 66, 67.5, 70, 72.7]
DECK_HB = [4.9, 5.1, 5.2, 5.2, 5.05, 4.6, 3.7, 2.6, 2.04, 1.1, 0.0]
DECK_Z = [2.9, 3.0, 3.2, 3.6, 3.9, 4.2, 4.5, 4.7, 4.775, 4.9, 5.0]
WL_X = [0, 8, 20, 36, 48, 56, 62, 66, 67.5]
WL_HB = [4.5, 4.6, 4.6, 4.55, 4.2, 3.4, 2.2, 0.9, 0.0]

# paint (linear RGB): FMV 032M, 033M, deck grey, antifouling
GREY_LIGHT = (0.275, 0.300, 0.332)
GREY_DARK = (0.195, 0.216, 0.242)
GREY_DECK = (0.112, 0.128, 0.147)
ANTIFOUL = (0.018, 0.017, 0.018)

M_PAINT, M_BOTTOM, M_GLASS, M_SEAM, M_JET = range(5)

HERE = os.path.dirname(os.path.abspath(__file__))


def interp(x, xs, ys):
    if x <= xs[0]:
        return ys[0]
    for (x0, y0), (x1, y1) in zip(zip(xs, ys), zip(xs[1:], ys[1:])):
        if x <= x1:
            return y0 + (y1 - y0) * (x - x0) / (x1 - x0)
    return ys[-1]


def deck_hb(x):
    return interp(x, DECK_X, DECK_HB)


def deck_z(x):
    return interp(x, DECK_X, DECK_Z)


def wl_hb(x):
    return interp(x, WL_X, WL_HB) if x < STEM_WL else 0.0


# ----------------------------------------------------------------------------------------------- mesh building
class Builder:
    """Collects closed parts (bmesh) with material indices into one mesh."""

    def __init__(self, bpy, bmesh):
        self.bpy, self.bmesh = bpy, bmesh
        self.bm = bmesh.new()

    def add(self, part, mat=None):
        """Append a bmesh part (its own material indices kept unless mat is given)."""
        bm = self.bm
        vmap = {}
        for v in part.verts:
            vmap[v] = bm.verts.new(v.co)
        for f in part.faces:
            try:
                nf = bm.faces.new([vmap[v] for v in f.verts])
            except ValueError:
                continue
            nf.material_index = f.material_index if mat is None else mat
            nf.smooth = f.smooth
        part.free()

    def convex(self, pts, mat=M_PAINT, smooth=False):
        bmesh = self.bmesh
        bm = bmesh.new()
        for p in pts:
            bm.verts.new(p)
        res = bmesh.ops.convex_hull(bm, input=list(bm.verts))
        extra = list({g for g in res["geom_interior"] + res["geom_unused"] if isinstance(g, bmesh.types.BMVert)})
        if extra:
            bmesh.ops.delete(bm, geom=extra, context="VERTS")
        bmesh.ops.dissolve_limit(bm, angle_limit=math.radians(0.5), verts=list(bm.verts), edges=list(bm.edges))
        bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
        for f in bm.faces:
            f.material_index = mat
            f.smooth = smooth
        self.add(bm)

    def mesh(self, name):
        me = self.bpy.data.meshes.new(name)
        self.bm.to_mesh(me)
        self.bm.free()
        return me


def hull_part(bmesh):
    """The hull: rings of [keel, chine, knuckle, deck centre] per station, lofted with flat quads and mirrored."""
    secs = []
    for x, zk, hw, hd, zd in STATIONS:
        if x == 0.0:                                     # raked transom: its bottom edge 0.4 m forward of the top
            xs = lambda z: 0.4 * (2.9 - z) / 3.8         # noqa: E731
            secs.append([(xs(zk), 0.0, zk), (xs(0.0), hw, 0.0), (0.0, hd, zd), (0.0, 0.0, zd)])
        else:
            secs.append([(x, 0.0, zk), (x, hw, 0.0), (x, hd, zd), (x, 0.0, zd)])
    sz = lambda x: STEM_HEAD[1] * (x - STEM_WL) / (STEM_HEAD[0] - STEM_WL)   # noqa: E731  stem height at x
    for x in (STEM_WL, 70.0):
        secs.append([(x, 0.0, sz(x)), (x, 0.0, sz(x)), (x, deck_hb(x), deck_z(x)), (x, 0.0, deck_z(x))])
    secs.append([(STEM_HEAD[0], 0.0, STEM_HEAD[1])] * 4)

    bm = bmesh.new()
    rings = []
    for keel, chine, knuck, deck in secs:
        pts = [keel, (chine[0], -chine[1], chine[2]), (knuck[0], -knuck[1], knuck[2]), deck,
               knuck, chine]
        rings.append([bm.verts.new(p) for p in pts])
    mats = [M_BOTTOM, M_PAINT, M_PAINT, M_PAINT, M_PAINT, M_BOTTOM]
    for a, b in zip(rings, rings[1:]):
        for k in range(6):
            k2 = (k + 1) % 6
            f = bm.faces.new([a[k], a[k2], b[k2], b[k]])
            f.material_index = mats[k]
    # transom: paint above the waterline, antifouling below
    r = rings[0]
    f = bm.faces.new([r[1], r[2], r[3], r[4], r[5]])
    f.material_index = M_PAINT
    f = bm.faces.new([r[0], r[1], r[5]])
    f.material_index = M_BOTTOM
    bmesh.ops.remove_doubles(bm, verts=list(bm.verts), dist=1e-4)
    bmesh.ops.dissolve_degenerate(bm, dist=1e-4, edges=list(bm.edges))
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    return bm


def superstructure(B):
    """Lower aft block, bridge block with the sloping front, mast, radome head, ESM radome."""
    t12, t15 = math.tan(math.radians(12)), math.tan(math.radians(15))
    zr, zb = 6.7, 9.0                                 # lower roof, bridge roof
    sink = 0.08                                       # the base sits just below the deck

    def hb_low(x):                                    # half-width at the lower roof level (walls lean in 12 deg)
        return deck_hb(x) - (zr - deck_z(x)) * t12

    def side(x, z):
        return [(x, s * deck_hb(x), deck_z(x) - sink) if z is None else (x, s * z[0], z[1]) for s in (1, -1)]

    # front plane: from the deck at X 51 up to the bridge roof edge at X 47, Z 9
    xf0, zf0 = 51.0, deck_z(51.0)

    def xfront(z):
        return xf0 + (z - zf0) * (47.0 - xf0) / (zb - zf0)

    ch = 1.5 / math.sqrt(2)                           # 45-deg chamfer 1.5 m wide on the forward corners

    # bridge block X 34.5 .. 51
    pts = []
    for x in (34.5, 36.0, 40.0, 44.0, 48.0, xf0 - ch):
        pts += side(x, None)
    pts += [(xf0, s * (deck_hb(xf0) - ch), zf0 - sink) for s in (1, -1)]
    xl = xfront(zr)
    for x in (34.5, 40.0, xl - ch):
        pts += side(x, (hb_low(x), zr))
    pts += [(xl, s * (hb_low(xl) - ch), zr) for s in (1, -1)]
    hbb = 3.75
    for x in (36.0, 47.0 - ch):
        pts += side(x, (hbb, zb))
    pts += [(47.0, s * (hbb - ch), zb) for s in (1, -1)]
    B.convex(pts)

    # lower aft block X 26 .. 34.5, its aft wall leaning forward 15 deg over the helicopter deck
    pts = []
    for x in (26.0, 30.0, 34.5):
        pts += side(x, None)
    xa = 26.0 + (zr - deck_z(26.0)) * t15
    for x in (xa, 34.5):
        pts += side(x, (hb_low(x), zr))
    B.convex(pts)

    # the mast: an octagonal frustum on the bridge roof
    def octa(cx, lx, ly, c, z):                       # rectangle lx x ly (half sizes) with corners cut by c
        return [(cx + lx, ly - c, z), (cx + lx - c, ly, z), (cx - lx + c, ly, z), (cx - lx, ly - c, z),
                (cx - lx, -ly + c, z), (cx - lx + c, -ly, z), (cx + lx - c, -ly, z), (cx + lx, -ly + c, z)]
    mx = 43.25
    B.convex(octa(mx, 2.75, 2.3, 0.85, zb - 0.05) + octa(mx, 1.3, 1.2, 0.42, 14.6))
    # radome head: octagonal prism 3.0 m across, the top 0.5 m chamfered inward
    def ring(cx, r, z, n=8, rot=math.pi / 8):
        return [(cx + r * math.cos(rot + 2 * math.pi * i / n), r * math.sin(rot + 2 * math.pi * i / n), z)
                for i in range(n)]
    R = 1.5 / math.cos(math.pi / 8)
    B.convex(ring(mx, R, 14.5) + ring(mx, R, 15.9) + ring(mx, R - 0.55, 16.4))
    # ESM radome on top: a short cylinder, and one thin whip
    B.convex(ring(mx, 0.35, 16.35, 40, 0) + ring(mx, 0.35, 16.85, 40, 0) + ring(mx, 0.30, 17.0, 40, 0), smooth=True)
    B.convex(ring(mx - 0.9, 0.03, 16.3, 8, 0) + ring(mx - 0.9, 0.02, 18.0, 8, 0), smooth=True)
    return dict(xfront=xfront, zb=zb, hbb=hbb, ch=ch, zr=zr, hb_low=hb_low, xf0=xf0, zf0=zf0)


def cupola(B):
    """Bofors 57 mm Mk3 stealth cupola, barrel retracted: low faceted shell with a wedge-shaped front."""
    z0, h = 4.1, 4.375 + 2.0
    base = [(56.9, 1.5), (57.4, 1.8), (60.3, 1.8), (62.1, 0.0), (60.3, -1.8), (57.4, -1.8), (56.9, -1.5)]
    top = [(57.75, 0.72), (58.1, 0.9), (59.75, 0.9), (60.75, 0.0), (59.75, -0.9), (58.1, -0.9), (57.75, -0.72)]
    B.convex([(x, y, z0) for x, y in base] + [(x, y, h) for x, y in top])


def waterjets(B):
    for s in (1, -1):
        y = 2.1 * s
        # reversing-bucket housing 1.3 wide x 1.2 high behind the transom, nozzle inside
        pts = [(x, y + dy, z) for x in (0.32, -0.75) for dy in (-0.65, 0.65) for z in (-0.7, 0.5)]
        B.convex(pts, mat=M_JET)
        pts = [(x, y + 0.45 * math.cos(a), -0.1 + 0.45 * math.sin(a)) for x in (-0.6, -0.9)
               for a in [2 * math.pi * i / 16 for i in range(16)]]
        B.convex(pts, mat=M_JET, smooth=True)


def windows(B, ss):
    """Bridge windows: a band of panes in the upper part of the sloping front, Z 7.6 .. 8.4."""
    xfront, zb, hbb, ch = ss["xfront"], ss["zb"], ss["hbb"], ss["ch"]
    xf0, zf0 = ss["xf0"], ss["zf0"]
    # the front plane: points (xfront(z), y, z); unit normal
    dx, dz = 47.0 - xf0, zb - zf0
    n = (dz, 0.0, -dx)
    ln = math.hypot(dz, dx)
    n = (n[0] / ln, 0.0, n[2] / ln)
    off = 0.015
    za, zc = 7.55, 8.35
    hw_a = 3.75 + (zb - za) * 0.0                      # half-width of the central front face at the window band
    # the central face ends where the chamfers start: at height z its half-width is hb(z) - ch
    def half_central(z):
        if z >= 6.7:
            hb = hbb + (6.7 - z) * 0 + (zb - z) * (ss["hb_low"](xfront(6.7)) - hbb) / (zb - 6.7)
        else:
            hb = ss["hb_low"](xfront(6.7))
        return hb - ch
    hc = min(half_central(za), half_central(zc)) - 0.25
    npane, gap = 6, 0.22
    wpane = (2 * hc - (npane - 1) * gap) / npane
    bm = B.bmesh.new()
    for i in range(npane):
        y0 = -hc + i * (wpane + gap)
        y1 = y0 + wpane
        q = [(xfront(za) + n[0] * off, y0, za + n[2] * off), (xfront(za) + n[0] * off, y1, za + n[2] * off),
             (xfront(zc) + n[0] * off, y1, zc + n[2] * off), (xfront(zc) + n[0] * off, y0, zc + n[2] * off)]
        f = bm.faces.new([bm.verts.new(p) for p in q])
        f.material_index = M_GLASS
    # one pane on each chamfer facet (computed from the facet's corner points)
    for s in (1, -1):
        def corner(z, inner):
            if z >= 6.7:
                t = (z - 6.7) / (zb - 6.7)
                hb = ss["hb_low"](xfront(6.7)) * (1 - t) + hbb * t
            else:
                hb = ss["hb_low"](xfront(6.7))
            if inner:
                return (xfront(z), s * (hb - ch), z)
            return (xfront(z) - ch, s * hb, z)
        pa, pb = corner(za, True), corner(za, False)
        pc, pd = corner(zc, False), corner(zc, True)
        # inset the pane 22 % from each end of the facet and push it out along the facet normal
        import mathutils
        A, Bv, C, D = (mathutils.Vector(p) for p in (pa, pb, pc, pd))
        nrm = (Bv - A).cross(D - A).normalized()
        if nrm.y * s < 0:
            nrm = -nrm
        q = [A.lerp(Bv, 0.2), A.lerp(Bv, 0.8), D.lerp(C, 0.8), D.lerp(C, 0.2)]
        q = [p + nrm * off for p in q]
        f = bm.faces.new([bm.verts.new(p) for p in q])
        f.material_index = M_GLASS
    B.add(bm)


def seams(B, obj_bvh):
    """Flush hatches as faint outlines just proud of the surface (anchor, mooring and weapon-deck hatches)."""
    import mathutils
    bm = B.bmesh.new()
    w, off = 0.045, 0.012

    def outline(c, u, v, a, b):
        """Rectangle 2a x 2b centred at c in the plane spanned by unit vectors u, v."""
        for (p0, p1) in (((-a, -b), (a, -b)), ((a, -b), (a, b)), ((a, b), (-a, b)), ((-a, b), (-a, -b))):
            P0 = c + u * p0[0] + v * p0[1]
            P1 = c + u * p1[0] + v * p1[1]
            d = (P1 - P0).normalized()
            side = d.cross(u.cross(v)).normalized() * (w / 2)
            q = [P0 - side - d * w / 2, P1 - side + d * w / 2, P1 + side + d * w / 2, P0 + side - d * w / 2]
            f = bm.faces.new([bm.verts.new(p) for p in q])
            f.material_index = M_SEAM

    for s in (1, -1):
        for x, z, a, b in ((66.0, 3.8, 0.6, 0.45), (63.0, 3.95, 0.45, 0.3), (6.0, 2.45, 0.45, 0.3),
                           (40.0, 2.7, 0.5, 0.3)):
            hit = obj_bvh.ray_cast(mathutils.Vector((x, s * 30.0, z)), mathutils.Vector((0, -s, 0)))
            if hit[0] is None:
                continue
            p, nrm = hit[0], hit[1]
            if nrm.y * s < 0:
                nrm = -nrm
            u = (mathutils.Vector((1, 0, 0)) - nrm * nrm.x).normalized()
            v = nrm.cross(u).normalized()
            outline(p + nrm * off, u, v, a, b)
    # weapon-deck hatches just aft of the superstructure and on the foredeck
    for x, y, a, b in ((23.0, 1.6, 1.4, 0.9), (23.0, -1.6, 1.4, 0.9), (20.0, 0.0, 0.8, 0.8),
                       (53.6, 0.0, 0.9, 1.4)):
        c = mathutils.Vector((x, y, deck_z(x) + off))
        outline(c, mathutils.Vector((1, 0, 0)), mathutils.Vector((0, 1, 0)), a, b)
    B.add(bm)


def build_ship(bpy, bmesh):
    import mathutils
    from mathutils.bvhtree import BVHTree
    B = Builder(bpy, bmesh)
    hull = hull_part(bmesh)
    bvh = BVHTree.FromBMesh(hull)
    B.add(hull)
    ss = superstructure(B)
    cupola(B)
    waterjets(B)
    windows(B, ss)
    seams(B, bvh)
    me = B.mesh("visby")
    me.set_sharp_from_angle(angle=math.radians(12))
    return me


# ----------------------------------------------------------------------------------------------- textures
def camo_image(path):
    """Splinter camouflage mask (white = 033M dark grey) over u = X + 0.6 |Y| (m), v = Z (m)."""
    from PIL import Image, ImageDraw
    import random
    rng = random.Random(31)
    U0, U1, V0, V1, PX = -2.0, 82.0, -3.0, 18.0, 24
    W, H = int((U1 - U0) * PX), int((V1 - V0) * PX)
    im = Image.new("L", (W, H), 0)
    d = ImageDraw.Draw(im)

    def P(u, v):
        return ((u - U0) * PX, (V1 - v) * PX)

    # jagged boundary about a third of the way down the hull side: dark above, light below
    u, pts = U0, []
    while u < U1 + 4:
        zd = deck_z(min(max(u - 2.5, 0), 72.7))
        pts.append((u, zd * 0.62 + rng.uniform(-0.45, 0.45)))
        u += rng.uniform(3.0, 7.5)
    d.polygon([P(U0, V1)] + [P(a, b) for a, b in pts] + [P(U1 + 4, V1)], fill=255)
    # dark wedges reaching down into the light lower hull
    for _ in range(7):
        u = rng.uniform(4, 76)
        zb = deck_z(min(max(u - 2.5, 0), 72.7)) * 0.62
        a = rng.uniform(2.5, 5.5)
        tip = (u + rng.choice((-1, 1)) * rng.uniform(1.0, 4.0), zb - rng.uniform(1.0, 1.9))
        d.polygon([P(u - a, zb + 0.3), P(u + a, zb + 0.3), P(*tip)], fill=255)
    # light splinters across the dark upper hull and superstructure
    for _ in range(9):
        u = rng.uniform(22, 60)
        v = rng.uniform(5.0, 13.0)
        a, b = rng.uniform(2.0, 4.5), rng.uniform(0.9, 2.2)
        sk = rng.uniform(-2.5, 2.5)
        d.polygon([P(u - a, v - b), P(u + a * 0.3, v - b * 0.6), P(u + a, v + b), P(u - a * 0.2 + sk, v + b * 0.5)],
                  fill=0)
    for _ in range(4):                                  # and a few on the bow and stern topsides
        u = rng.choice((rng.uniform(52, 70), rng.uniform(2, 20)))
        v = rng.uniform(3.0, 4.6)
        d.polygon([P(u - 2.5, v - 0.5), P(u + 2.8, v + 0.2), P(u + 0.5, v + 1.4)], fill=0)
    im.save(path)
    return (U0, U1, V0, V1)


# ----------------------------------------------------------------------------------------------- shader helpers
class NB:
    """Tiny node-graph helper: values or sockets can be passed wherever an input is expected."""

    def __init__(self, nt):
        self.nt = nt

    def put(self, sock, val):
        if val is None:
            return
        if hasattr(val, "is_output") or hasattr(val, "links"):
            self.nt.links.new(val, sock)
        else:
            sock.default_value = val

    def node(self, kind, inputs=None, **props):
        n = self.nt.nodes.new(kind)
        for k, v in props.items():
            setattr(n, k, v)
        for k, v in (inputs or {}).items():
            self.put(n.inputs[k], v)
        return n

    def math(self, op, a, b=None, c=None, clamp=False):
        n = self.node("ShaderNodeMath", operation=op, use_clamp=clamp)
        self.put(n.inputs[0], a)
        if b is not None:
            self.put(n.inputs[1], b)
        if c is not None:
            self.put(n.inputs[2], c)
        return n.outputs[0]

    def vmath(self, op, a, b=None, scale=None):
        n = self.node("ShaderNodeVectorMath", operation=op)
        self.put(n.inputs[0], a)
        if b is not None:
            self.put(n.inputs[1], b)
        if scale is not None:
            self.put(n.inputs["Scale"], scale)
        return n.outputs["Value"] if op in ("DOT_PRODUCT", "LENGTH", "DISTANCE") else n.outputs["Vector"]

    def sep(self, v):
        n = self.node("ShaderNodeSeparateXYZ")
        self.put(n.inputs[0], v)
        return n.outputs

    def comb(self, x, y, z):
        n = self.node("ShaderNodeCombineXYZ")
        for i, v in enumerate((x, y, z)):
            self.put(n.inputs[i], v)
        return n.outputs[0]

    def mix(self, fac, a, b):
        n = self.node("ShaderNodeMix", data_type="RGBA")
        self.put(n.inputs[0], fac)
        self.put(n.inputs[6], a if not isinstance(a, tuple) or len(a) == 4 else tuple(a) + (1,))
        self.put(n.inputs[7], b if not isinstance(b, tuple) or len(b) == 4 else tuple(b) + (1,))
        return n.outputs[2]

    def mixf(self, fac, a, b):
        n = self.node("ShaderNodeMix", data_type="FLOAT")
        self.put(n.inputs[0], fac)
        self.put(n.inputs[2], a)
        self.put(n.inputs[3], b)
        return n.outputs[0]

    def smooth(self, v, a, b):
        n = self.node("ShaderNodeMapRange", interpolation_type="SMOOTHSTEP")
        self.put(n.inputs["Value"], v)
        n.inputs["From Min"].default_value = a
        n.inputs["From Max"].default_value = b
        return n.outputs[0]

    def noise(self, vec, scale, detail=4.0, rough=0.5, dist=0.0, dims="3D", w=None):
        n = self.node("ShaderNodeTexNoise", noise_dimensions=dims)
        self.put(n.inputs["Vector"], vec)
        n.inputs["Scale"].default_value = scale
        n.inputs["Detail"].default_value = detail
        n.inputs["Roughness"].default_value = rough
        n.inputs["Distortion"].default_value = dist
        if w is not None:
            n.inputs["W"].default_value = w
        return n.outputs["Fac"]

    def scale_vec(self, v, s):
        return self.vmath("MULTIPLY", v, s)


# ----------------------------------------------------------------------------------------------- the scene
def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("out")
    ap.add_argument("--size", default="384x672")
    ap.add_argument("--spp", type=int, default=24)
    ap.add_argument("--view", default="storm")
    ap.add_argument("--threads", type=int, default=4)
    ap.add_argument("--bpy", default=None)
    ap.add_argument("--seed", type=int, default=7)
    ap.add_argument("--time", type=float, default=None)
    ap.add_argument("--no-spray", action="store_true")
    ap.add_argument("--keep-png", action="store_true")
    a = ap.parse_args()
    if a.bpy:
        sys.path.insert(0, a.bpy)
    import bpy
    import bmesh
    import mathutils

    rw, rh = (int(v) for v in a.size.split("x"))
    work = os.path.dirname(os.path.abspath(a.out))
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.engine = "CYCLES"
    sc.cycles.device = "CPU"
    sc.cycles.samples = a.spp
    sc.cycles.use_adaptive_sampling = True
    sc.cycles.adaptive_threshold = 0.02
    sc.cycles.use_denoising = True
    sc.cycles.denoiser = "OPENIMAGEDENOISE"
    try:
        sc.cycles.denoising_input_passes = "RGB_ALBEDO_NORMAL"
        sc.cycles.denoising_prefilter = "ACCURATE"
    except (AttributeError, TypeError):
        pass
    sc.cycles.seed = a.seed
    sc.render.threads_mode = "FIXED"
    sc.render.threads = a.threads
    sc.cycles.max_bounces = 8
    sc.cycles.diffuse_bounces, sc.cycles.glossy_bounces = 3, 4
    sc.cycles.transmission_bounces, sc.cycles.volume_bounces, sc.cycles.transparent_max_bounces = 4, 1, 8
    sc.cycles.caustics_reflective = sc.cycles.caustics_refractive = False
    sc.cycles.blur_glossy = 0.6
    sc.cycles.sample_clamp_indirect = 4.0
    sc.render.resolution_x, sc.render.resolution_y = rw, rh
    sc.render.resolution_percentage = 100
    sc.render.image_settings.file_format = "PNG"
    sc.render.image_settings.color_mode = "RGB"
    sc.render.image_settings.color_depth = "16"
    sc.render.dither_intensity = 1.0
    sc.view_settings.view_transform = "AgX"
    for look in ("AgX - Medium High Contrast", "Medium High Contrast"):
        try:
            sc.view_settings.look = look
            break
        except TypeError:
            pass

    # ---- the ship
    me = build_ship(bpy, bmesh)
    ship = bpy.data.objects.new("visby", me)
    sc.collection.objects.link(ship)
    bev = ship.modifiers.new("bevel", "BEVEL")
    bev.width, bev.segments, bev.limit_method = 0.035, 1, "ANGLE"
    bev.angle_limit = math.radians(25)
    bev.harden_normals = False
    camo = os.path.join(work, "visby_camo.png")
    cu = camo_image(camo)
    mats = ship_materials(bpy, NB, camo, cu, a.view == "storm")
    for m in mats:
        me.materials.append(m)

    if a.view != "storm":
        model_view(bpy, sc, ship, a.view, mathutils)
    else:
        storm_scene(bpy, sc, ship, a, mathutils, work)

    out_png = a.out if a.out.endswith(".png") else a.out[:-4] + ".png"
    sc.render.filepath = out_png
    t = time.time()
    bpy.ops.render.render(write_still=True)
    print(f"rendered {rw}x{rh} {a.spp} spp in {time.time() - t:.0f}s -> {out_png}", flush=True)
    if not a.out.endswith(".png"):
        from PIL import Image
        Image.open(out_png).convert("RGB").save(a.out, quality=93, subsampling=0)
        if not a.keep_png:
            os.remove(out_png)


def ship_materials(bpy, NB, camo, cu, wet):
    U0, U1, V0, V1 = cu

    def new(name):
        m = bpy.data.materials.new(name)
        m.use_nodes = True
        nt = m.node_tree
        return m, nt, NB(nt), nt.nodes["Principled BSDF"]

    # paint: camouflage greys by object position, the deck grey on upward faces, wear, wet sheen, snow
    m, nt, g, b = new("paint")
    tc = g.node("ShaderNodeTexCoord")
    P = tc.outputs["Object"]
    N = tc.outputs["Normal"]
    x, y, z = g.sep(P)
    u = g.math("DIVIDE", g.math("SUBTRACT", g.math("MULTIPLY_ADD", g.math("ABSOLUTE", y), 0.6, x), U0), U1 - U0)
    v = g.math("DIVIDE", g.math("SUBTRACT", z, V0), V1 - V0)
    img = g.node("ShaderNodeTexImage", extension="EXTEND")
    img.image = bpy.data.images.load(camo)
    img.image.colorspace_settings.name = "Non-Color"
    g.put(img.inputs["Vector"], g.comb(u, v, 0.0))
    col = g.mix(img.outputs["Color"], GREY_LIGHT, GREY_DARK)
    nz = g.sep(N)[2]
    deck = g.smooth(nz, 0.80, 0.93)
    col = g.mix(deck, col, GREY_DECK)
    # mottling and vertical salt/grime streaks (slight)
    streak = g.noise(g.scale_vec(P, (1.3, 1.3, 0.12)), 6.0, 3.0, 0.5)
    mott = g.noise(P, 1.2, 6.0, 0.55)
    shade = g.math("ADD", g.math("MULTIPLY", g.math("SUBTRACT", streak, 0.5), 0.22),
                   g.math("MULTIPLY", g.math("SUBTRACT", mott, 0.5), 0.16))
    shade = g.math("ADD", shade, 1.0)
    col = g.vmath("MULTIPLY", col, g.comb(shade, shade, shade))
    rough = g.math("ADD", 0.66 if not wet else 0.5, g.math("MULTIPLY", g.math("SUBTRACT", mott, 0.5), 0.3))
    if wet:
        # snow and rime on the decks, roofs and the cupola top, thinned where the sea washes the foredeck
        sn = g.noise(P, 0.9, 5.0, 0.6, dist=0.3)
        snow = g.math("MULTIPLY", deck, g.smooth(sn, 0.47, 0.62))
        fore = g.smooth(x, 62.0, 52.0)                # less on the wave-washed bow
        snow = g.math("MULTIPLY", snow, g.math("ADD", 0.35, g.math("MULTIPLY", fore, 0.65)))
        # rime on forward-facing surfaces of the bow and the bridge front
        nx = g.sep(N)[0]
        rime = g.math("MULTIPLY", g.smooth(nx, 0.15, 0.6), g.smooth(g.noise(P, 2.2, 6.0, 0.65), 0.5, 0.72))
        snow = g.math("MAXIMUM", snow, g.math("MULTIPLY", rime, 0.6))
        col = g.mix(snow, col, (0.62, 0.66, 0.72))
        rough = g.mixf(snow, rough, 0.75)
        rough = g.mixf(g.smooth(x, 50.0, 66.0), rough, 0.32)   # the bow streams with water
    g.put(b.inputs["Base Color"], col)
    g.put(b.inputs["Roughness"], rough)
    b.inputs["Specular IOR Level"].default_value = 0.45
    bump = g.node("ShaderNodeBump", inputs={"Strength": 0.04, "Distance": 0.02})
    g.put(bump.inputs["Height"], g.noise(P, 14.0, 4.0, 0.6))
    g.put(b.inputs["Normal"], bump.outputs["Normal"])
    paint = m

    m, nt, g, b = new("antifouling")
    b.inputs["Base Color"].default_value = ANTIFOUL + (1,)
    b.inputs["Roughness"].default_value = 0.45
    bottom = m

    m, nt, g, b = new("glass")
    b.inputs["Base Color"].default_value = (0.006, 0.006, 0.007, 1)
    b.inputs["Roughness"].default_value = 0.06
    b.inputs["Specular Tint"].default_value = (1.0, 0.82, 0.55, 1)
    b.inputs["IOR"].default_value = 1.6
    b.inputs["Thin Film Thickness"].default_value = 330.0
    b.inputs["Thin Film IOR"].default_value = 1.9
    glass = m

    m, nt, g, b = new("seam")
    b.inputs["Base Color"].default_value = (0.07, 0.078, 0.088, 1)
    b.inputs["Roughness"].default_value = 0.6
    seam = m

    m, nt, g, b = new("jet")
    b.inputs["Base Color"].default_value = (0.05, 0.05, 0.055, 1)
    b.inputs["Metallic"].default_value = 0.6
    b.inputs["Roughness"].default_value = 0.4
    jet = m
    return [paint, bottom, glass, seam, jet]


def model_view(bpy, sc, ship, view, mathutils):
    """The bare ship on a grey ground plane (the waterline) under a plain sky, for checking the model."""
    world = bpy.data.worlds.new("w")
    sc.world = world
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs[0].default_value = (0.5, 0.55, 0.62, 1)
    world.node_tree.nodes["Background"].inputs[1].default_value = 1.0
    bpy.ops.mesh.primitive_plane_add(size=600, location=(36, 0, 0))
    gm = bpy.data.materials.new("ground")
    gm.use_nodes = True
    gm.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.08, 0.1, 0.12, 1)
    bpy.context.object.data.materials.append(gm)
    sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN"))
    sun.data.energy, sun.data.angle = 3.0, math.radians(3)
    sun.rotation_euler = (math.radians(50), 0, math.radians(-120))
    sc.collection.objects.link(sun)
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    sc.collection.objects.link(cam)
    sc.camera = cam
    tgt = mathutils.Vector((38, 0, 6))
    d = {"side": (38, -140, 7), "bow": (38 + 110 * math.cos(math.radians(35)), -110 * math.sin(math.radians(35)), 14),
         "front": (200, 0, 6), "top": (38, -0.01, 160), "stern": (-90, -60, 18)}[view]
    cam.location = d
    cam.data.lens = 50 if view != "front" else 120
    cam.data.sensor_fit = "HORIZONTAL"
    cam.rotation_euler = (tgt - cam.location).to_track_quat("-Z", "Y").to_euler()


# ----------------------------------------------------------------------------------------------- the storm
# Baltic winter storm: steep, short seas (3-5 m, 40-60 m long). Ship heads +X, midships at the world origin.
SEA = dict(spatial=400.0, res=24, repeat=4, spectrum="PIERSON_MOSKOWITZ", wind=8.0, scale=4.2, chop=1.8,
           align=0.3, direction=math.radians(195), damping=0.5, foam=0.6, seed=11)
# (wave_alignment above ~0.5 makes the modifier's foam data saturate; 0.3 keeps it usable)
CHOP = dict(spatial=60, res=16, wind=4.5, scale=0.9, chop=1.6, align=0.6, seed=5)   # wind sea on the swell
MID = 36.0                         # ship X that sits at the world origin (pitch/heel pivot)
# camera: bearing off the bow to starboard (deg), distance (m), height (m), lens (mm, 36 mm tall sensor),
# look-at point (ship X, Z) and lens shift (x, y) to place the ship in the lower-middle third
CAM = dict(bearing=36.0, dist=105.0, height=10.0, lens=32.0, look=(38.0, 6.0), shift=(0.0, 0.08))
# low sun behind the overcast: azimuth from the view direction (deg, + = left), elevation (deg)
SUN = dict(az=38.0, el=3.5, power=0.8, angle=6.0, col=(0.86, 0.91, 1.0))
FOG_COL = (0.060, 0.068, 0.082)    # horizon / haze colour (linear)
GLOW_COL = (0.55, 0.53, 0.50)      # extra light in the sky toward the hidden sun
FOG_DIST = 750.0                   # haze e-folding distance (m)
SKY_THIN = (0.050, 0.055, 0.066)   # overcast where it is thin ...
SKY_THICK = (0.013, 0.015, 0.020)  # ... and under the thick, dark cloud masses
EXPOSURE = 0.9


def sun_vectors(mathutils):
    b = math.radians(CAM["bearing"])
    look = mathutils.Vector((-math.cos(b), math.sin(b), 0.0))
    az, el = math.radians(SUN["az"]), math.radians(SUN["el"])
    h = mathutils.Matrix.Rotation(az, 3, "Z") @ look
    return mathutils.Vector((h.x * math.cos(el), h.y * math.cos(el), math.sin(el))).normalized(), h


def fog_color_nodes(g, direction, sun_h):
    """Haze colour seen along `direction`: cold grey, brighter toward the hidden sun."""
    dx, dy, dz = g.sep(direction)
    hor = g.vmath("NORMALIZE", g.comb(dx, dy, 0.0))
    c = g.math("MAXIMUM", g.vmath("DOT_PRODUCT", hor, tuple(sun_h)), 0.0)
    glow = g.math("ADD", g.math("MULTIPLY", g.math("POWER", c, 4.0), 0.55),
                  g.math("MULTIPLY", g.math("POWER", c, 30.0), 0.9))
    up = g.math("EXPONENT", g.math("MULTIPLY", g.math("MAXIMUM", dz, 0.0), -9.0))
    glow = g.math("MULTIPLY", glow, up)
    return g.vmath("ADD", FOG_COL, g.vmath("MULTIPLY", GLOW_COL, g.comb(glow, glow, glow)))


def fogify(bpy, mat, sun_h, NB, volume=False):
    """Mix a material's surface toward the haze colour with the camera distance."""
    nt = mat.node_tree
    g = NB(nt)
    out = [n for n in nt.nodes if n.type == "OUTPUT_MATERIAL"][0]
    if not out.inputs["Surface"].links:
        return
    src = out.inputs["Surface"].links[0].from_socket
    geo = g.node("ShaderNodeNewGeometry")
    view = g.vmath("SCALE", geo.outputs["Incoming"], scale=-1.0)
    cam = g.node("ShaderNodeCameraData")
    fac = g.math("SUBTRACT", 1.0, g.math("EXPONENT", g.math("DIVIDE", cam.outputs["View Distance"], -FOG_DIST)))
    em = g.node("ShaderNodeEmission")
    g.put(em.inputs["Color"], fog_color_nodes(g, view, sun_h))
    mix = g.node("ShaderNodeMixShader")
    g.put(mix.inputs[0], fac)
    nt.links.new(src, mix.inputs[1])
    nt.links.new(em.outputs[0], mix.inputs[2])
    nt.links.new(mix.outputs[0], out.inputs["Surface"])


def sky_world(bpy, sc, NB, sun_d, sun_h):
    world = bpy.data.worlds.new("sky")
    sc.world = world
    world.use_nodes = True
    nt = world.node_tree
    g = NB(nt)
    bg = nt.nodes["Background"]
    D = g.node("ShaderNodeTexCoord").outputs["Generated"]
    dx, dy, dz = g.sep(D)
    h = g.math("MAXIMUM", dz, 0.0)
    fogc = fog_color_nodes(g, D, sun_h)
    # cloud deck: noise on a plane above the sea, so the cloud masses crowd together toward the horizon
    inv = g.math("DIVIDE", 1.0, g.math("ADD", h, 0.04))
    P = g.comb(g.math("MULTIPLY", dx, inv), g.math("MULTIPLY", dy, inv), 0.0)
    big = g.noise(P, 0.30, 3.0, 0.5, dist=0.35)
    mid = g.noise(g.scale_vec(P, (1.0, 1.7, 1.0)), 1.3, 5.0, 0.58, dist=0.7, dims="4D", w=1.7)
    thick = g.math("ADD", g.math("MULTIPLY", g.smooth(big, 0.30, 0.72), 0.62),
                   g.math("MULTIPLY", g.smooth(mid, 0.32, 0.72), 0.38))
    skyc = g.mix(thick, SKY_THIN + (1,), SKY_THICK + (1,))
    c = g.math("MAXIMUM", g.vmath("DOT_PRODUCT", D, tuple(sun_d)), 0.0)
    glow = g.math("ADD", g.math("MULTIPLY", g.math("POWER", c, 6.0), 0.45),
                  g.math("MULTIPLY", g.math("POWER", c, 40.0), 1.4))
    glow = g.math("MULTIPLY", glow, g.math("SUBTRACT", 1.0, g.math("MULTIPLY", thick, 0.85)))
    skyc = g.vmath("ADD", skyc, g.vmath("MULTIPLY", GLOW_COL, g.comb(glow, glow, glow)))
    zen = g.math("SUBTRACT", 1.0, g.math("MULTIPLY", g.smooth(dz, 0.04, 0.6), 0.45))
    skyc = g.vmath("MULTIPLY", skyc, g.comb(zen, zen, zen))
    col = g.mix(g.smooth(dz, 0.0, 0.09), fogc, skyc)
    below = g.vmath("MULTIPLY", fogc, (0.55, 0.6, 0.65))
    col = g.mix(g.smooth(dz, -0.02, 0.0), below, col)
    g.put(bg.inputs["Color"], col)
    bg.inputs["Strength"].default_value = 1.0


def foam_image(path):
    """Foam the ship makes, in plan view (ship coordinates): along the hull, bow-wave arms, waterjet wake."""
    import numpy as np
    from PIL import Image
    X0, X1, Y0, Y1, PX = -180.0, 110.0, -70.0, 70.0, 4
    W, H = int((X1 - X0) * PX), int((Y1 - Y0) * PX)
    X, Y = np.meshgrid(X0 + (np.arange(W) + 0.5) / PX, Y1 - (np.arange(H) + 0.5) / PX)
    hw = np.interp(X, WL_X, WL_HB)
    d = np.abs(Y) - hw
    d = np.where(X > STEM_WL, np.hypot(X - STEM_WL, Y), d)
    d = np.where(X < 0, np.hypot(X, np.maximum(np.abs(Y) - 4.5, 0)), d)
    fwd = np.clip((X - 15) / 52, 0, 1)
    f_hull = np.exp(-np.maximum(d, 0) / (1.0 + 3.5 * fwd)) * (0.35 + 0.65 * fwd) * (X > -1)
    s = STEM_WL - 2 - X
    arm = 2.5 + s * math.tan(math.radians(21))
    f_arm = np.exp(-((np.abs(Y) - arm) / (1.2 + 0.1 * np.maximum(s, 0))) ** 2) * np.exp(-np.maximum(s, 0) / 55)
    f_arm *= (s > 0)
    t = np.maximum(-X, 0)
    ww = 4.8 + 0.13 * t
    f_wake = (X < 0) * np.exp(-t / 120) * np.clip(1 - (np.abs(Y) / ww) ** 4, 0, 1)
    jets = (X < 0) * np.exp(-((np.abs(Y) - 2.1 - 0.025 * t) / (0.9 + 0.035 * t)) ** 2) * np.exp(-t / 60)
    f = np.maximum.reduce([f_hull, 0.75 * f_arm, 0.8 * f_wake, jets])
    Image.fromarray((np.clip(f, 0, 1) * 255).astype(np.uint8)).save(path)
    return X0, X1, Y0, Y1


def sea_material(bpy, NB, ship, foam_path, fb):
    m = bpy.data.materials.new("sea")
    m.use_nodes = True
    nt = m.node_tree
    g = NB(nt)
    b = nt.nodes["Principled BSDF"]
    out = nt.nodes["Material Output"]
    P = g.node("ShaderNodeTexCoord").outputs["Object"]
    W = g.node("ShaderNodeNewGeometry").outputs["Position"]
    wx, wy, wz = g.sep(W)
    # water: dark body, glassy surface; light passes through thin crests (green-grey)
    crest = g.smooth(wz, 0.6, 2.8)
    body = g.mix(crest, (0.004, 0.009, 0.011, 1), (0.018, 0.040, 0.040, 1))
    g.put(b.inputs["Base Color"], body)
    b.inputs["IOR"].default_value = 1.333
    b.inputs["Specular IOR Level"].default_value = 0.5
    r1 = g.noise(W, 0.08, 3.0, 0.5)
    g.put(b.inputs["Roughness"], g.math("ADD", 0.05, g.math("MULTIPLY", r1, 0.12)))
    # small wind waves and ripples on the big swell
    rip = g.math("ADD", g.math("MULTIPLY", g.noise(g.scale_vec(W, (0.55, 1.0, 1.0)), 0.9, 6.0, 0.6), 1.0),
                 g.math("MULTIPLY", g.noise(W, 4.0, 4.0, 0.55), 0.25))
    bump = g.node("ShaderNodeBump", inputs={"Strength": 0.35, "Distance": 0.25})
    g.put(bump.inputs["Height"], rip)
    g.put(b.inputs["Normal"], bump.outputs["Normal"])
    # foam: the ocean's own (breaking crests), wind streaks, and the ship's foam (bow wave, hull, wake)
    at = g.node("ShaderNodeAttribute", attribute_name="foam")
    lace = g.noise(W, 1.2, 8.0, 0.7, dist=0.5)
    caps = g.math("MULTIPLY", g.smooth(at.outputs["Fac"], 0.352, 0.392), g.smooth(lace, 0.26, 0.5))  # top ~12 %
    # wind streaks (Beaufort 8-9): thin ridged lines of foam along the wind, denser in bands
    Ws = g.scale_vec(W, (0.022, 0.30, 0.30))
    n1 = g.noise(Ws, 1.0, 6.0, 0.62, dist=0.25)
    ridge = g.math("SUBTRACT", 1.0, g.math("ABSOLUTE", g.math("MULTIPLY_ADD", n1, 2.0, -1.0)))
    band = g.smooth(g.noise(W, 0.02, 2.0, 0.5), 0.38, 0.66)
    streaks = g.math("MULTIPLY", g.smooth(ridge, 0.982, 0.998), g.math("MULTIPLY_ADD", band, 0.45, 0.1))
    # old foam: patches left behind by earlier breakers, drawn out along the wind
    old = g.smooth(g.noise(g.scale_vec(W, (0.12, 0.35, 0.35)), 0.5, 6.0, 0.65, dist=0.5), 0.60, 0.80)
    old = g.math("MULTIPLY", old, g.math("MULTIPLY", g.smooth(lace, 0.35, 0.62), 0.55))
    sea_foam = g.math("MAXIMUM", caps, g.math("MAXIMUM", streaks, old))
    tcs = g.node("ShaderNodeTexCoord", object=ship)
    sx, sy, sz = g.sep(tcs.outputs["Object"])
    X0, X1, Y0, Y1 = fb
    img = g.node("ShaderNodeTexImage", extension="CLIP")
    img.image = bpy.data.images.load(foam_path)
    img.image.colorspace_settings.name = "Non-Color"
    g.put(img.inputs["Vector"], g.comb(g.math("DIVIDE", g.math("SUBTRACT", sx, X0), X1 - X0),
                                       g.math("DIVIDE", g.math("SUBTRACT", sy, Y0), Y1 - Y0), 0.0))
    brk = g.noise(W, 0.55, 8.0, 0.68, dist=0.6)
    ship_foam = g.math("MULTIPLY", img.outputs["Color"], g.smooth(brk, 0.32, 0.62))
    ship_foam = g.math("MINIMUM", g.math("MULTIPLY", ship_foam, 1.6), 1.0)
    foam = g.math("MINIMUM", g.math("ADD", sea_foam, ship_foam), 1.0)
    fb_ = g.node("ShaderNodeBsdfPrincipled")
    fb_.inputs["Base Color"].default_value = (0.62, 0.66, 0.70, 1)
    fb_.inputs["Roughness"].default_value = 0.85
    fb_.inputs["Subsurface Weight"].default_value = 0.0
    mix = g.node("ShaderNodeMixShader")
    g.put(mix.inputs[0], foam)
    nt.links.new(b.outputs[0], mix.inputs[1])
    nt.links.new(fb_.outputs[0], mix.inputs[2])
    nt.links.new(mix.outputs[0], out.inputs["Surface"])
    dbg = os.environ.get("VISBY_DEBUG")
    if dbg:                                     # show one foam component as a grey level
        em = g.node("ShaderNodeEmission")
        g.put(em.inputs["Color"], g.comb(*([{"caps": caps, "streaks": streaks, "old": old, "ship": ship_foam,
                                             "foam": foam}[dbg]] * 3)))
        nt.links.new(em.outputs[0], out.inputs["Surface"])
    return m


def point_cloud(bpy, name, pts, rad, parent, mat, volume=None):
    """Points as rendered spheres (or, with volume=voxel size, as a fog volume) via geometry nodes."""
    import numpy as np
    me = bpy.data.meshes.new(name)
    me.vertices.add(len(pts))
    me.vertices.foreach_set("co", np.asarray(pts, dtype=np.float32).ravel())
    at = me.attributes.new("radius", "FLOAT", "POINT")
    at.data.foreach_set("value", np.asarray(rad, dtype=np.float32))
    me.update()
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    ob.parent = parent
    ng = bpy.data.node_groups.new(name + "_gn", "GeometryNodeTree")
    ng.interface.new_socket("Geometry", in_out="INPUT", socket_type="NodeSocketGeometry")
    ng.interface.new_socket("Geometry", in_out="OUTPUT", socket_type="NodeSocketGeometry")
    gi, go = ng.nodes.new("NodeGroupInput"), ng.nodes.new("NodeGroupOutput")
    ra = ng.nodes.new("GeometryNodeInputNamedAttribute")
    ra.data_type = "FLOAT"
    ra.inputs["Name"].default_value = "radius"
    mp = ng.nodes.new("GeometryNodeMeshToPoints")
    ng.links.new(gi.outputs[0], mp.inputs["Mesh"])
    ng.links.new(ra.outputs["Attribute"], mp.inputs["Radius"])
    geo = mp.outputs[0]
    if volume:
        pv = ng.nodes.new("GeometryNodePointsToVolume")
        ng.links.new(geo, pv.inputs["Points"])
        ng.links.new(ra.outputs["Attribute"], pv.inputs["Radius"])
        pv.inputs["Density"].default_value = 1.0
        if "Resolution Mode" in pv.inputs:
            pv.inputs["Resolution Mode"].default_value = "Size"
        else:
            pv.resolution_mode = "VOXEL_SIZE"
        pv.inputs["Voxel Size"].default_value = volume
        geo = pv.outputs[0]
    sm = ng.nodes.new("GeometryNodeSetMaterial")
    ng.links.new(geo, sm.inputs["Geometry"])
    sm.inputs["Material"].default_value = mat
    ng.links.new(sm.outputs[0], go.inputs[0])
    mod = ob.modifiers.new("gn", "NODES")
    mod.node_group = ng
    return ob


def spray(seed):
    """Spray thrown off the bow flare and a slam plume at the stem, as droplets at random ages along ballistic
    paths (relative to the ship: water leaves the hull moving aft, the head wind drags it further aft).
    Returns (drop points, drop radii, mist points, mist radii) in ship coordinates."""
    import numpy as np
    rng = np.random.default_rng(seed)

    def launch(n, xa, xb, vh, vz, tmax, star=0.65):
        x0 = np.clip(STEM_WL + 0.5 - rng.gamma(1.6, (STEM_WL - xa) / 3.2, n), xa, xb)
        s = np.where(rng.random(n) < star, -1.0, 1.0)                    # -1 = starboard (camera side)
        hw = np.interp(x0, WL_X, WL_HB)
        dh = (np.interp(x0 + 0.5, WL_X, WL_HB) - np.interp(x0 - 0.5, WL_X, WL_HB))
        nx, ny = -dh, s * 1.0
        ln = np.hypot(nx, ny)
        nx, ny = nx / ln, ny / ln
        p0 = np.stack([x0, s * (hw + 0.15), rng.uniform(-0.2, 0.9, n)], 1)
        sp = rng.uniform(*vh, n)
        v = np.stack([nx * sp - rng.uniform(2.0, 5.0, n), ny * sp, rng.uniform(*vz, n)], 1)
        t = tmax * rng.random(n) ** 0.8
        drag = rng.uniform(4.0, 11.0, n)                                 # aft pull of the head wind (m/s^2)
        p = p0 + v * t[:, None] + 0.5 * np.stack([-drag, 0 * drag, np.full(n, -9.81)], 1) * (t ** 2)[:, None]
        return p, t
    sheet, ts = launch(260000, 50.0, 67.8, (5.0, 12.0), (2.5, 8.5), 1.5)
    plume, tp = launch(160000, 60.0, 68.5, (2.0, 7.0), (8.0, 16.0), 1.9, star=0.6)
    pts = np.concatenate([sheet, plume])
    age = np.concatenate([ts / 1.5, tp / 1.9])
    keep = pts[:, 2] > -0.3
    pts, age = pts[keep], age[keep]
    rad = np.exp(rng.uniform(np.log(0.008), np.log(0.035), len(pts))) * (1.0 - 0.5 * age)
    # mist: the finer spray, as soft volume blobs along the older parts of the same paths
    sel = rng.choice(len(pts), 9000, replace=False)
    mist = pts[sel] + rng.normal(0, 0.6, (len(sel), 3))
    mr = 0.9 + 1.6 * age[sel]
    return pts, rad, mist, mr


def storm_scene(bpy, sc, ship, a, mathutils, work):
    import numpy as np
    sun_d, sun_h = sun_vectors(mathutils)
    # ---- sea
    ocean = bpy.data.objects.new("ocean", bpy.data.meshes.new("ocean"))
    sc.collection.objects.link(ocean)
    om = ocean.modifiers.new("ocean", "OCEAN")
    om.geometry_mode = "GENERATE"
    om.resolution = om.viewport_resolution = SEA["res"]
    om.spatial_size = int(SEA["spatial"])
    om.repeat_x = om.repeat_y = SEA["repeat"]
    om.spectrum = SEA["spectrum"]
    om.wind_velocity = SEA["wind"]
    om.wave_scale = SEA["scale"]
    om.choppiness = SEA["chop"]
    om.wave_alignment = SEA["align"]
    om.wave_direction = SEA["direction"]
    om.damping = SEA["damping"]
    om.random_seed = SEA["seed"]
    om.use_normals = True
    om.use_foam = True
    om.foam_layer_name = "foam"
    om.foam_coverage = SEA["foam"]
    om2 = ocean.modifiers.new("chop", "OCEAN")       # short, steep wind waves riding on the big seas
    om2.geometry_mode = "DISPLACE"
    om2.resolution = om2.viewport_resolution = CHOP["res"]
    om2.spatial_size = CHOP["spatial"]
    om2.spectrum = "PHILLIPS"
    om2.wind_velocity = CHOP["wind"]
    om2.wave_scale = CHOP["scale"]
    om2.choppiness = CHOP["chop"]
    om2.wave_alignment = CHOP["align"]
    om2.wave_direction = SEA["direction"] + 0.35
    om2.damping = 0.6
    om2.random_seed = CHOP["seed"]
    om2.use_normals = True
    # the tiles around the camera's view: the camera well inside the near edge, most of it beyond the ship
    b = math.radians(CAM["bearing"])
    camxy = mathutils.Vector((CAM["dist"] * math.cos(b), -CAM["dist"] * math.sin(b)))
    look = mathutils.Vector((-math.cos(b), math.sin(b)))
    S = SEA["spatial"]
    half = S * SEA["repeat"] / 2
    centre = camxy + look * (half - 360.0)
    base = mathutils.Vector((centre.x - half + S / 2, centre.y - half + S / 2))
    ocean.location = (base.x, base.y, 0.0)
    if a.time is not None:
        om.time = om2.time = a.time

    def heights():
        ev = ocean.evaluated_get(bpy.context.evaluated_depsgraph_get())
        mm = ev.to_mesh()
        co = np.zeros(len(mm.vertices) * 3)
        mm.vertices.foreach_get("co", co)
        ev.to_mesh_clear()
        return co.reshape(-1, 3) + np.array(ocean.location)
    co = heights()
    # where to put the ship in this sea: the periodic sea is the same under every tile, so search one tile
    # for the spot where she rides bow-up on a crest that is just reaching her bow (the moment of the slam)
    if SEA.get("place") is None:
        x0, y0 = co[:, 0].min(), co[:, 1].min()
        ix = ((co[:, 0] - x0) // 1.0).astype(int)
        iy = ((co[:, 1] - y0) // 1.0).astype(int)
        nx, ny = ix.max() + 1, iy.max() + 1
        hsum = np.bincount(ix * ny + iy, co[:, 2], nx * ny)
        hcnt = np.bincount(ix * ny + iy, None, nx * ny)
        hmap = (hsum / np.maximum(hcnt, 1)).reshape(nx, ny)
        fx, fy = np.meshgrid(np.arange(0, 67), np.arange(-5, 6), indexing="ij")
        keep = np.abs(fy) <= np.interp(fx, WL_X, WL_HB)
        fx, fy = fx[keep], fy[keep]
        A = np.stack([np.ones(len(fx)), fx - MID, fy], 1)
        pinv = np.linalg.pinv(A)
        bowsel = fx > 56
        cx0 = int(round(-x0)) + 200
        cy0 = int(round(-y0)) + 200
        best = None
        for px in range(cx0 - 200, cx0 + 200, 3):
            if px + 70 >= nx or px - 40 < 0:
                continue
            for py in range(cy0 - 200, cy0 + 200, 3):
                if py + 8 >= ny or py - 8 < 0:
                    continue
                hh = hmap[px + fx - int(MID), py + fy]
                c = pinv @ hh
                res = hh - A @ c
                pitch = math.degrees(math.atan(c[1]))
                heel = math.degrees(math.atan(c[2]))
                bowr = res[bowsel].mean()
                score = -abs(pitch - 3.2) * 1.0 - max(0, abs(heel) - 4) + 2.0 * min(bowr, 1.2) - 0.3 * res.std()
                if best is None or score > best[0]:
                    best = (score, px, py, pitch, heel, bowr)
        _, px, py, pitch, heel, bowr = best
        wx, wy = px + x0 - 0.5 + 1.0, py + y0 - 0.5 + 1.0
        print(f"placement: ship at sea point ({wx:.0f}, {wy:.0f}): pitch {pitch:.1f}, heel {heel:.1f}, "
              f"bow crest {bowr:.2f} m", flush=True)
        SEA["place"] = (wx, wy)
    wx, wy = SEA["place"]
    shift = mathutils.Vector((-wx, -wy))                 # move the sea so that point comes under the ship ...
    shift.x -= S * round(shift.x / S)                    # ... by less than one tile (the sea repeats)
    shift.y -= S * round(shift.y / S)
    ocean.location = (base.x + shift.x, base.y + shift.y, 0.0)
    co = heights()
    print("ocean bounds", co.min(0).round(1), co.max(0).round(1), len(co), "verts", flush=True)
    # fit the ship to the sea under her: heave, pitch, heel from a plane through the waterline footprint
    sx = co[:, 0] + MID
    near = (sx > 0) & (sx < STEM_WL) & (np.abs(co[:, 1]) < np.interp(sx, WL_X, WL_HB))
    A = np.stack([np.ones(near.sum()), co[near, 0], co[near, 1]], 1)
    c0, cx, cy = np.linalg.lstsq(A, co[near, 2], rcond=None)[0]
    pitch, heel = math.degrees(math.atan(cx)), math.degrees(math.atan(cy))
    print(f"sea under the ship: heave {c0:.2f} m, pitch {pitch:.1f} deg (bow up +), heel {heel:.1f} deg, "
          f"time {om.time:.2f}", flush=True)
    pose = bpy.data.objects.new("pose", None)
    sc.collection.objects.link(pose)
    pose.location = (0, 0, c0 + 0.1)
    pose.rotation_euler = (math.radians(max(-5, min(5, heel))), -math.radians(max(-1, min(5, pitch))), 0)
    ship.parent = pose
    ship.location = (-MID, 0, 0)
    bpy.context.view_layer.update()
    # the water line along the hull in ship coordinates (for the white water on the bow and the spray)
    inv = ship.matrix_world.inverted()
    band = (np.abs(co[:, 0]) < 60) & (np.abs(co[:, 1]) < 14)
    loc = np.array([inv @ mathutils.Vector(p) for p in co[band]])
    side = np.abs(loc[:, 1]) - np.interp(loc[:, 0], WL_X, WL_HB)
    wl = []
    for xs in np.arange(0.0, 73.0, 1.0):
        sel = (np.abs(loc[:, 0] - xs) < 1.0) & (side > 0.0) & (side < 2.5)
        wl.append(np.median(loc[sel, 2]) if sel.sum() > 3 else 0.0)
    SEA["waterline"] = np.array(wl)
    print("waterline along the hull (ship z, every 8 m):", np.round(SEA["waterline"][::8], 2), flush=True)

    # far sea beyond the tile, under the haze
    ext = co[:, :2].min(0), co[:, :2].max(0)
    bm = bmesh_ring(bpy, ext, 6000.0)
    far = bpy.data.objects.new("far", bm)
    sc.collection.objects.link(far)

    fb = foam_image(os.path.join(work, "visby_foam.png"))
    seam = sea_material(bpy, NB, ship, os.path.join(work, "visby_foam.png"), fb)
    ocean.data.materials.append(seam)
    far.data.materials.append(seam)
    for ob in (ocean, far):
        for p in ob.data.polygons:
            p.use_smooth = True

    # ---- spray
    if not a.no_spray:
        pts, rad, mist, mr = spray(a.seed)
        dm = bpy.data.materials.new("spray")
        dm.use_nodes = True
        bsdf = dm.node_tree.nodes["Principled BSDF"]
        bsdf.inputs["Base Color"].default_value = (0.78, 0.82, 0.86, 1)
        bsdf.inputs["Roughness"].default_value = 0.35
        point_cloud(bpy, "drops", pts, rad, ship, dm)
        vm = bpy.data.materials.new("mist")
        vm.use_nodes = True
        nt = vm.node_tree
        for n in list(nt.nodes):
            if n.type == "BSDF_PRINCIPLED":
                nt.nodes.remove(n)
        g = NB(nt)
        pv = g.node("ShaderNodeVolumePrincipled")
        pv.inputs["Color"].default_value = (0.85, 0.88, 0.92, 1)
        pv.inputs["Anisotropy"].default_value = 0.45
        dn = g.noise(g.node("ShaderNodeTexCoord").outputs["Object"], 0.35, 6.0, 0.6, dist=0.5)
        g.put(pv.inputs["Density"], g.math("MULTIPLY", g.smooth(dn, 0.35, 0.75), 0.035))
        nt.links.new(pv.outputs[0], nt.nodes["Material Output"].inputs["Volume"])
        point_cloud(bpy, "mist", mist, mr, ship, vm, volume=0.3)
    # ---- haze on every surface material
    for m in bpy.data.materials:
        if m.name not in ("mist",):
            fogify(bpy, m, sun_h, NB)

    # ---- sky and light
    sky_world(bpy, sc, NB, sun_d, sun_h)
    sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN"))
    sun.data.energy, sun.data.angle = SUN["power"], math.radians(SUN["angle"])
    sun.data.color = SUN["col"]
    sun.rotation_euler = (-sun_d).to_track_quat("-Z", "Y").to_euler()
    sc.collection.objects.link(sun)
    sc.view_settings.exposure = EXPOSURE

    # ---- camera
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    sc.collection.objects.link(cam)
    sc.camera = cam
    cam.location = (camxy.x, camxy.y, CAM["height"])
    cam.data.sensor_fit = "VERTICAL"
    cam.data.sensor_height = 36.0
    cam.data.lens = CAM["lens"]
    cam.data.clip_end = 20000
    bpy.context.view_layer.update()
    tgt = pose.matrix_world @ mathutils.Vector((CAM["look"][0] - MID, 0, CAM["look"][1]))
    cam.rotation_euler = (tgt - cam.location).to_track_quat("-Z", "Y").to_euler()
    cam.data.shift_x, cam.data.shift_y = CAM["shift"]
    if os.environ.get("VISBY_TOP"):                       # debug: straight down over the ship
        cam.location = (0, 0, 160)
        cam.rotation_euler = (0, 0, 0)
        cam.data.shift_x = cam.data.shift_y = 0


def bmesh_ring(bpy, ext, size):
    """A big flat square with a hole: the sea beyond the ocean tile."""
    (x0, y0), (x1, y1) = ext
    m = 6.0                                   # tuck the hole's edge under the tile's border
    x0, y0, x1, y1 = x0 + m, y0 + m, x1 - m, y1 - m
    V = [(-size, -size, 0), (size, -size, 0), (size, size, 0), (-size, size, 0),
         (x0, y0, 0), (x1, y0, 0), (x1, y1, 0), (x0, y1, 0)]
    F = [(0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
    me = bpy.data.meshes.new("far")
    me.from_pydata(V, [], F)
    me.update()
    return me


if __name__ == "__main__":
    main()
