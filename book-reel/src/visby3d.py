"""A Visby-class corvette of the Swedish Navy in a Baltic winter storm at dusk, ray-traced in Blender (Cycles, CPU).

Replaces assets/images/modern/baltic_corvette.jpg (an AI picture of an invented warship). The film shows it at
208.5 s under "history's dark winds of war are once again blowing icy cold across the entire European continent",
graded darker (sat 0.55, bright 0.7) and with its own snow laid over it; the push-in ends on the lower middle of the
picture, so the ship sits in the lower-middle third, about two thirds of the picture wide (stern at x ~240, stem
head at x ~1260 of 1536), seen from low off the starboard bow (camera 115 m out, 36 deg off the bow, 12.5 m up).

usage:
    PYTHONPATH=BPY_DIR python3 src/visby3d.py OUT.jpg [--size 1536x2688] [--spp 128] [--view storm]
        BPY_DIR: a folder holding the `bpy` module (pip install bpy --target BPY_DIR); --bpy BPY_DIR also works.
        --view storm      the film's picture (default)
        --view side|bow|front|top|stern   the bare ship on a grey ground, for checking the model
        --spp, --threads, --seed, --time (ocean phase, s), --no-spray, --keep-png
        --depth D.png     also write the film's depth map (as depthfx.py makes them: 16-bit, near = bright, long
                          side 1024) from a second, flat render of the camera distance; spray takes the depth behind it
        --border x0,y0,x1,y1   test: render only that region of the picture (pixels), at full resolution
        VISBY_DEBUG=rgb|caps|streaks|old|ship|foam|cap|lee   show the sea's foam components instead of the sea
    test:  nice -n 10 ... --size 384x672 --spp 16
    final: flock /tmp/heavy.lock nice -n 5 ... OUT.jpg --size 1536x2688 --spp 128 --depth DEPTH.png
    Writes OUT (JPEG quality 93 when it ends in .jpg, else PNG); the raw render goes to OUT.png. The script prints
    where the stern, stem head, mast top and cupola land in the picture.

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
            hatches) 2 cm wide and a few per cent darker, so that, like the real ones, they vanish at a distance.
  paint     matte FMV greys ("as matt as possible": roughness 0.6-0.8, specular 0.3): 032M "Gra hav" NCS S
            4005-R80B (#8F959C) base with large straight-edged splinters of 033M "Morkgra hav" S 5005-R80B
            (#7A8087), 8-18 m long, crossing the deck knuckle onto the superstructure walls and mast (about 45 % of
            each side, different splinters to port and starboard, hardly any below 1.5 m); a darker deck grey
            (#5E646B) on all upward faces; near-black antifouling. Faint tone variation, fine water rivulets under
            the deck edge and roof edges, a little salt along them. In the storm the lower hull and the bow flare
            are wet and glossy, the superstructure only damp, green water washes the foredeck round the cupola,
            thin snow lies on the decks, roofs and cupola top. No pennant number, no name, no flag (stealth posture
            at sea; no source shows where she flies it).
  sea       Blender's Ocean modifier (Pierson-Moskowitz storm sea, Hs ~5 m, ~50 m waves, choppiness 2.1, plus a
            short wind-sea layer), frozen into a mesh with whitecaps baked on it (the highest, most compressed and
            most peaked crests, in breaking patches, spilling down their downwind faces) and old foam where
            breakers have passed (a faint lacy net); foam is white or absent, with fibrous edges; long straight
            wind streaks of foam filaments along the wind; spindrift blown off the crests. The ship is placed where
            the sea under her pitches her bow-up onto a crest, heaved, pitched and heeled to fit it, with white
            water along her actual waterline, darker water in her lee, bow-wave arms and the flat waterjet wake.
  spray     only from the bow flare forward of X 63.5, so the cupola and bridge windows stay clear: solid white
            water heaped round the stem, low wide sheets thrown out on our side, higher sheets and the slam plume on
            the far side (they show above the bow, the cupola dark against them), droplets in clumps at the sheets'
            leading edges (stretched along their flight), a little mist close round the bow; ballistic paths,
            dragged aft by the head wind; scattering volumes with only a small glow, so the shaded side goes grey.
  light     the sun just below a heavy procedural overcast at dusk (no shading direction, only a brighter horizon),
            snow-shower curtains, distance haze that brightens toward the sun only far out, cold cast.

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
    """Flush hatches: 2 cm seams just proud of the surface, painted a few per cent darker than the panel around
    them (anchor, mooring and weapon-deck hatches); like the real ones they all but vanish at a distance."""
    import mathutils
    bm = B.bmesh.new()
    w, off = 0.02, 0.006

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
CAMO_U = (-4.0, 80.0)              # camouflage map extent: u = X + 0.6 |Y| (m) ...
CAMO_V = (-3.0, 19.0)              # ... and v = Z (m); the map holds the starboard side over the port side


def camo_image(path):
    """Two-grey splinter camouflage mask (white = 033M "Morkgra hav" over the 032M "Gra hav" base).

    Large straight-edged splinters (8-18 m long, 3-7 m tall, 4-6 edges at mixed angles) march along each side;
    most cross the deck knuckle and run on up the superstructure walls, a few reach the mast. About 45 % dark,
    hardly any below Z 1.5 m. The starboard and port sides get different splinters (upper / lower half)."""
    from PIL import Image, ImageDraw
    import random
    (U0, U1), (V0, V1), PX = CAMO_U, CAMO_V, 24
    W, Hs = int((U1 - U0) * PX), int((V1 - V0) * PX)
    im = Image.new("L", (W, 2 * Hs), 0)
    d = ImageDraw.Draw(im)

    def splinter(rng, cu, cv, L, Ht, nside):
        """A convex polygon with nside straight edges, about L x Ht, its edges at mixed angles."""
        while True:
            th = sorted(rng.uniform(0, 2 * math.pi) for _ in range(nside))
            gaps = [(b - a) for a, b in zip(th, th[1:] + [th[0] + 2 * math.pi])]
            if min(gaps) > 0.6:
                break
        sk = rng.uniform(-0.45, 0.45)                    # shear: slanted, not upright, splinters
        pts = []
        for t in th:
            r = rng.uniform(0.85, 1.1)
            du, dv = 0.5 * L * r * math.cos(t), 0.5 * Ht * r * math.sin(t)
            pts.append((cu + du + sk * dv, cv + dv))
        return pts

    import numpy as np
    uu = U0 + (np.arange(W) + 0.5) / PX
    vv = V1 - (np.arange(Hs) + 0.5) / PX
    UU, VV = np.meshgrid(uu, vv)
    DZ = np.interp(np.clip(UU, 0, LOA), DECK_X, DECK_Z)
    hull = (UU > 1) & (UU < 75) & (VV > 0.3) & (VV < DZ)                      # the topsides ...
    walls = ((UU > 28) & (UU < 53) & (VV >= DZ) & (VV < 9.0)) | ((UU > 41) & (UU < 49) & (VV >= 9.0) & (VV < 14.6))
    for side, seed in ((0, 31), (1, 57)):            # 0 = starboard (Y < 0), 1 = port
        rng = random.Random(seed)

        def P(u, v):
            return ((u - U0) * PX, side * Hs + (V1 - v) * PX)

        ch = cw = 0.0
        while ch < 0.42 or cw < 0.40:
            L, Ht = rng.uniform(8.0, 18.0), rng.uniform(3.0, 7.0)
            kinds = [k for k, ok in (("straddle", ch < 0.45 and cw < 0.5), ("high", cw < 0.45), ("low", ch < 0.45),
                                     ("end", ch < 0.45)) if ok]
            kind = rng.choice(kinds)
            u = rng.uniform(30.0, 50.0) if kind in ("straddle", "high") else rng.uniform(0.0, 74.0)
            if kind == "end":                            # straddling the knuckle fore or aft of the superstructure
                u = rng.choice((rng.uniform(0.0, 24.0), rng.uniform(54.0, 74.0)))
            zd = deck_z(min(max(u, 0.0), LOA))
            cv = {"straddle": zd + rng.uniform(-0.8, 1.2), "end": zd + rng.uniform(-1.0, 0.5),
                  "high": zd + rng.uniform(3.0, 8.0), "low": zd * 0.55 + rng.uniform(0.2, 1.0)}[kind]
            cv = max(cv, 1.5 + 0.45 * Ht)                # hardly any dark below Z 1.5
            pts = splinter(rng, u, cv, L, Ht, rng.choice((4, 5, 5, 6)))
            d.polygon([P(a, b) for a, b in pts], fill=255)
            arr = np.asarray(im)[side * Hs:(side + 1) * Hs] > 127
            ch, cw = arr[hull].mean(), arr[walls].mean()
        print(f"camouflage {('starboard', 'port')[side]}: {100 * ch:.0f} % of the topsides and {100 * cw:.0f} % of "
              "the superstructure walls and mast in 033M", flush=True)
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
        self.put(n.inputs["From Min"], a)
        self.put(n.inputs["From Max"], b)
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
    ap.add_argument("--depth", default=None, help="also write the film's depth map for the picture to this PNG")
    ap.add_argument("--border", default=None, help="test: render only x0,y0,x1,y1 (pixels of the picture)")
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
    sc.render.image_settings.color_depth = "8"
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
    mats = ship_materials(bpy, NB, camo, cu, a.view == "storm" or bool(os.environ.get("VISBY_WET")))
    for m in mats:
        me.materials.append(m)

    if a.view != "storm":
        model_view(bpy, sc, ship, a.view, mathutils)
    else:
        storm_scene(bpy, sc, ship, a, mathutils, work)

    if a.border:                                          # test renders of a region at full resolution
        x0, y0, x1, y1 = (float(v) for v in a.border.split(","))
        sc.render.use_border = sc.render.use_crop_to_border = True
        sc.render.border_min_x, sc.render.border_max_x = x0 / rw, x1 / rw
        sc.render.border_min_y, sc.render.border_max_y = 1 - y1 / rh, 1 - y0 / rh
    out_png = a.out if a.out.endswith(".png") else a.out[:-4] + ".png"
    sc.render.filepath = out_png
    t = time.time()
    bpy.ops.render.render(write_still=True)
    print(f"rendered {rw}x{rh} {a.spp} spp in {time.time() - t:.0f}s -> {out_png}", flush=True)
    if not a.out.endswith(".png"):
        finish(out_png, a.out, a.seed)
        if not a.keep_png:
            os.remove(out_png)
    if a.depth and a.view == "storm":
        depth_pass(bpy, sc, a.depth)


def depth_pass(bpy, sc, out):
    """The film's depth map for this picture, in the form depthfx.py writes (16-bit PNG, near = bright, long side
    1024, relative inverse depth stretched between its 0.3 and 99.7 percentiles), from a second, flat render of
    the camera distance. The spray is left out: it takes the depth of the hull or sea behind it."""
    import numpy as np
    import cv2
    for ob in sc.objects:
        if ob.name in ("drops", "mound", "sheet", "plume", "mist", "spindrift") or ob.type == "LIGHT":
            ob.hide_render = True
    m = bpy.data.materials.new("depth")
    m.use_nodes = True
    nt = m.node_tree
    for n in list(nt.nodes):
        if n.type == "BSDF_PRINCIPLED":
            nt.nodes.remove(n)
    cam = nt.nodes.new("ShaderNodeCameraData")
    em = nt.nodes.new("ShaderNodeEmission")
    nt.links.new(cam.outputs["View Distance"], em.inputs["Strength"])
    nt.links.new(em.outputs[0], nt.nodes["Material Output"].inputs["Surface"])
    for ob in sc.objects:
        if ob.type == "MESH" and not ob.hide_render:
            for slot in ob.material_slots:
                slot.material = m
    bg = sc.world.node_tree.nodes["Background"]
    for ln in list(bg.inputs[0].links) + list(bg.inputs[1].links):
        sc.world.node_tree.links.remove(ln)
    bg.inputs[0].default_value = (1, 1, 1, 1)
    bg.inputs[1].default_value = 20000.0
    sc.view_settings.view_transform = "Standard"
    sc.view_settings.look = "None"
    sc.view_settings.exposure = 0.0
    sc.cycles.samples = 16
    sc.cycles.use_adaptive_sampling = False
    sc.cycles.use_denoising = False
    sc.cycles.max_bounces = 0
    rw, rh = sc.render.resolution_x, sc.render.resolution_y
    k = 1024 / max(rw, rh)
    sc.render.resolution_x, sc.render.resolution_y = int(round(rw * k)), int(round(rh * k))
    sc.render.image_settings.file_format = "OPEN_EXR"
    sc.render.image_settings.color_depth = "32"
    tmp = out[:-4] + "_dist.exr"
    sc.render.filepath = tmp
    bpy.ops.render.render(write_still=True)
    img = bpy.data.images.load(tmp)
    w, h = img.size
    px = np.empty(w * h * 4, dtype=np.float32)
    img.pixels.foreach_get(px)
    dist = px.reshape(h, w, 4)[::-1, :, 0]
    inv = 1.0 / np.maximum(dist, 1.0)
    lo, hi = np.percentile(inv, [0.3, 99.7])
    d = np.clip((inv - lo) / max(hi - lo, 1e-9), 0, 1)
    cv2.imwrite(out, (d * 65535 + 0.5).astype(np.uint16))
    os.remove(tmp)
    print(f"depth map {w}x{h} -> {out} (distance {dist.min():.0f}..{np.percentile(dist, 99):.0f} m)", flush=True)


def finish(src, dst, seed):
    """A little fine film grain (luminance only), then JPEG quality 93."""
    import numpy as np
    from PIL import Image, ImageFilter
    im = np.asarray(Image.open(src).convert("RGB"), dtype=np.float32)
    rng = np.random.default_rng(seed)
    g = rng.normal(0.0, 1.0, im.shape[:2]).astype(np.float32)
    g = np.asarray(Image.fromarray(((g * 40 + 128).clip(0, 255)).astype(np.uint8)).filter(
        ImageFilter.GaussianBlur(0.6)), dtype=np.float32) - 128.0
    g *= 2.2 / max(g.std(), 1e-6)
    lum = im.mean(2, keepdims=True) / 255.0
    im = im + g[..., None] * (0.6 + 0.8 * lum * (1 - lum))       # grain strongest in the mid-tones
    Image.fromarray(im.clip(0, 255).round().astype(np.uint8)).save(dst, quality=93, subsampling=0)


def lut_image(bpy, name, values):
    """A one-pixel-high float image of values along the ship's X (one pixel per metre from X = 0)."""
    img = bpy.data.images.new(name, len(values), 1, float_buffer=True)
    img.colorspace_settings.name = "Non-Color"
    set_lut(img, values)
    return img


def set_lut(img, values):
    import numpy as np
    px = np.ones((len(values), 4), dtype=np.float32)
    px[:, :3] = ((np.asarray(values, dtype=np.float32) + 10.0) / 40.0)[:, None]   # grey: any channel mix reads it
    img.pixels.foreach_set(px.ravel())
    img.update()
    img.pack()


def lut(g, img, x):
    t = g.node("ShaderNodeTexImage", extension="EXTEND", interpolation="Linear")
    t.image = img
    g.put(t.inputs["Vector"], g.comb(g.math("DIVIDE", g.math("ADD", x, 0.5), float(img.size[0])), 0.5, 0.0))
    return g.math("MULTIPLY_ADD", t.outputs["Color"], 40.0, -10.0)


def paint_material(bpy, NB, name, camo_img, cu, storm, deckz_img, wl_img, tint=1.0):
    """Matte FMV grey paint on the composite hull: the splinter camouflage (032M base, 033M splinters) on the
    sides, the deck grey on upward faces, faint tone variation, fine water rivulets under the edges, a little salt
    along the deck knuckle and roof edges; in the storm also a wet, glossy lower hull and bow flare, damp
    superstructure walls (still matte: the paint is "as matt as possible"), snow, and green water on the foredeck."""
    U0, U1, V0, V1 = cu
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    g = NB(nt)
    b = nt.nodes["Principled BSDF"]
    tc = g.node("ShaderNodeTexCoord")
    P = tc.outputs["Object"]
    x, y, z = g.sep(P)
    nz = g.sep(tc.outputs["Normal"])[2]
    deck = g.smooth(nz, 0.80, 0.93)                          # upward faces: decks, roofs, the cupola top
    zd = lut(g, deckz_img, x)                                # deck-knuckle height at this X
    above = g.smooth(g.math("SUBTRACT", z, zd), 0.03, 0.15)  # 1 on the superstructure / cupola, 0 on the hull
    # camouflage: starboard and port take different halves of the map
    port = g.math("GREATER_THAN", y, 0.0)
    u = g.math("DIVIDE", g.math("SUBTRACT", g.math("MULTIPLY_ADD", g.math("ABSOLUTE", y), 0.6, x), U0), U1 - U0)
    v = g.math("ADD", g.math("DIVIDE", g.math("SUBTRACT", z, V0), 2.0 * (V1 - V0)),
               g.math("MULTIPLY", g.math("SUBTRACT", 1.0, port), 0.5))
    img = g.node("ShaderNodeTexImage", extension="EXTEND")
    img.image = camo_img
    g.put(img.inputs["Vector"], g.comb(u, v, 0.0))
    col = g.mix(img.outputs["Color"], GREY_LIGHT, GREY_DARK)
    col = g.mix(deck, col, GREY_DECK)
    # tone: a very faint large-scale variation (+-3.5 %), mottling and an isotropic grain (+-2 % each)
    big = g.noise(P, 0.07, 2.0, 0.5)
    mott = g.noise(P, 1.1, 4.0, 0.55)
    grain = g.noise(P, 7.0, 3.0, 0.5)
    shade = g.math("ADD", g.math("MULTIPLY_ADD", g.math("SUBTRACT", big, 0.5), 0.07, 1.0),
                   g.math("ADD", g.math("MULTIPLY", g.math("SUBTRACT", mott, 0.5), 0.04),
                          g.math("MULTIPLY", g.math("SUBTRACT", grain, 0.5), 0.04)))
    # the edge each wall hangs from: the deck knuckle on the hull, the roofs (6.7 / 9.0 m) and the mast top above
    roof = g.math("ADD", 6.7, g.math("MULTIPLY", g.math("GREATER_THAN", x, 34.3), 2.3))
    roof = g.mixf(g.math("GREATER_THAN", z, 9.05), roof, 14.6)
    top = g.mixf(above, zd, roof)
    dtop = g.math("MAXIMUM", g.math("SUBTRACT", top, z), 0.0)
    fade = g.math("EXPONENT", g.math("MULTIPLY", dtop, -1.0 / 1.6))
    # fine rivulets (2-5 cm wide) running down from those edges, at most ~6 % darker
    riv = g.noise(g.scale_vec(P, (16.0, 16.0, 0.6)), 1.0, 2.0, 0.5)
    rl = g.smooth(g.math("SUBTRACT", 1.0, g.math("ABSOLUTE", g.math("MULTIPLY_ADD", riv, 2.0, -1.0))), 0.86, 0.97)
    rl = g.math("MULTIPLY", g.math("MULTIPLY", rl, g.math("MULTIPLY_ADD", fade, 0.65, 0.35)),
                g.math("SUBTRACT", 1.0, deck))
    shade = g.math("SUBTRACT", shade, g.math("MULTIPLY", rl, 0.06))
    # salt: a faint whitening just under the deck knuckle and the roof edges, more toward the bow
    salt = g.math("MULTIPLY", g.smooth(dtop, 0.35, 0.0), g.smooth(g.noise(P, 3.0, 4.0, 0.55), 0.4, 0.7))
    salt = g.math("MULTIPLY", g.math("MULTIPLY", salt, g.math("SUBTRACT", 1.0, deck)),
                  g.math("MULTIPLY_ADD", g.smooth(x, 40.0, 66.0), 0.05, 0.04))
    col = g.mix(salt, col, (0.55, 0.58, 0.62))
    shade = g.math("MULTIPLY", shade, tint)
    col = g.vmath("MULTIPLY", col, g.comb(shade, shade, shade))
    # matte: roughness 0.6-0.8, broken up so the paint catches the sky unevenly
    rough = g.math("ADD", 0.72 if not storm else 0.66,
                   g.math("MULTIPLY", g.math("SUBTRACT", g.noise(P, 0.5, 3.0, 0.5), 0.5), 0.2))
    if storm:
        zw = lut(g, wl_img, x)                               # the sea's height along the hull
        hull_side = g.math("MULTIPLY", g.math("SUBTRACT", 1.0, above), g.math("SUBTRACT", 1.0, deck))
        low = g.smooth(g.math("SUBTRACT", z, zw), 1.8, 0.2)  # the lower 1.5 m, streaming with water
        hw = g.math("MULTIPLY", g.math("MAXIMUM", low, g.smooth(x, 56.0, 62.0)), hull_side)
        hk = g.math("SUBTRACT", 1.0, g.math("MULTIPLY", hw, 0.25))
        col = g.vmath("MULTIPLY", col, g.comb(hk, hk, hk))
        rough = g.mixf(hw, rough, 0.22)
        # damp superstructure walls: broad soft sheets, a little glossier, barely darker
        sheets = g.smooth(g.noise(g.scale_vec(P, (0.6, 0.6, 0.3)), 0.8, 3.0, 0.5), 0.5, 0.7)
        sheets = g.math("MULTIPLY", sheets, g.math("MULTIPLY", above, g.math("SUBTRACT", 1.0, deck)))
        sk = g.math("SUBTRACT", 1.0, g.math("MULTIPLY", sheets, 0.03))
        col = g.vmath("MULTIPLY", col, g.comb(sk, sk, sk))
        rough = g.mixf(sheets, rough, 0.5)
        # green water washing aft over the foredeck around the cupola
        wash = g.math("MULTIPLY", deck, g.smooth(x, 54.5, 59.0))
        wash = g.math("MULTIPLY", wash, g.smooth(g.math("SUBTRACT", z, zd), 0.35, 0.1))
        wash = g.math("MULTIPLY", wash, g.smooth(g.noise(g.scale_vec(P, (0.5, 1.0, 1.0)), 0.6, 3.0, 0.5), 0.33, 0.48))
        # snow on the decks, roofs and the cupola top, thinner toward the wave-washed bow
        snow = g.math("MULTIPLY", deck, g.smooth(g.noise(P, 0.9, 5.0, 0.6, dist=0.3), 0.52, 0.64))
        snow = g.math("MULTIPLY", snow, g.math("MULTIPLY_ADD", g.smooth(x, 62.0, 52.0), 0.65, 0.35))
        snow = g.math("MULTIPLY", snow, g.math("SUBTRACT", 1.0, wash))
        col = g.mix(snow, col, (0.52, 0.56, 0.62))
        rough = g.mixf(snow, rough, 0.75)
        wk = g.math("SUBTRACT", 1.0, g.math("MULTIPLY", wash, 0.45))
        col = g.vmath("MULTIPLY", col, g.comb(wk, wk, wk))
        rough = g.mixf(wash, rough, 0.08)
        wf = g.smooth(g.noise(g.scale_vec(P, (0.3, 1.4, 1.4)), 2.2, 6.0, 0.65, dist=0.6), 0.56, 0.62)
        wf = g.math("MULTIPLY", wf, wash)
        col = g.mix(wf, col, (0.72, 0.76, 0.80))
        rough = g.mixf(wf, rough, 0.5)
    g.put(b.inputs["Base Color"], col)
    g.put(b.inputs["Roughness"], rough)
    b.inputs["Specular IOR Level"].default_value = 0.30
    bump = g.node("ShaderNodeBump", inputs={"Strength": 0.012, "Distance": 0.02})
    g.put(bump.inputs["Height"], grain)
    g.put(b.inputs["Normal"], bump.outputs["Normal"])
    return m


def ship_materials(bpy, NB, camo, cu, storm):
    def new(name):
        m = bpy.data.materials.new(name)
        m.use_nodes = True
        nt = m.node_tree
        return m, nt, NB(nt), nt.nodes["Principled BSDF"]

    camo_img = bpy.data.images.load(camo)
    camo_img.colorspace_settings.name = "Non-Color"
    deckz_img = lut_image(bpy, "deckz", [deck_z(float(x)) for x in range(73)])
    wl_img = lut_image(bpy, "waterline", [0.0] * 73)        # filled in once the sea is known
    paint = paint_material(bpy, NB, "paint", camo_img, cu, storm, deckz_img, wl_img)
    seam = paint_material(bpy, NB, "seam", camo_img, cu, storm, deckz_img, wl_img, tint=0.93)

    m, nt, g, b = new("antifouling")
    b.inputs["Base Color"].default_value = ANTIFOUL + (1,)
    b.inputs["Roughness"].default_value = 0.35
    bottom = m

    m, nt, g, b = new("glass")
    b.inputs["Base Color"].default_value = (0.010, 0.008, 0.005, 1)      # dark glass, gold/ITO coated
    b.inputs["Roughness"].default_value = 0.07
    b.inputs["Specular Tint"].default_value = (1.0, 0.80, 0.52, 1)
    b.inputs["IOR"].default_value = 1.7
    glass = m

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
SEA = dict(spatial=400.0, res=24, repeat=4, spectrum="PIERSON_MOSKOWITZ", wind=8.0, scale=4.2, chop=2.1,
           align=0.3, direction=math.radians(195), damping=0.5, foam=0.6, seed=11)
# (wave_alignment above ~0.5 makes the modifier's foam data saturate; 0.3 keeps it usable. Choppiness above ~2.2
# folds the crests over on this grid.)
CHOP = dict(spatial=60, res=8, wind=5.5, scale=1.1, chop=1.6, align=0.6, seed=5)   # wind sea on the swell
# (res 8: a 64 x 64 grid over 60 m, no finer than the 0.7 m ocean mesh, which would only alias into noise)
WIND = math.radians(195)           # the wind blows toward this heading (from ahead, a little from port)
MID = 36.0                         # ship X that sits at the world origin (pitch/heel pivot)
# camera: bearing off the bow to starboard (deg), distance (m), height (m), lens (mm, 36 mm tall sensor),
# look-at point (ship X, Z) and lens shift (x, y) to place the ship in the lower-middle third
CAM = dict(bearing=36.0, dist=115.0, height=12.5, lens=32.0, look=(38.0, 6.0), shift=(0.03, 0.08))
# the sun just below the overcast: it gives no shading direction, only a brighter sky toward it
SUN = dict(az=38.0, el=3.5, power=0.25, angle=25.0, col=(0.86, 0.91, 1.0))
FOG_COL = (0.085, 0.093, 0.108)    # horizon / haze colour (linear)
GLOW_COL = (0.55, 0.53, 0.50)      # extra light in the sky toward the hidden sun
FOG_DIST = 750.0                   # haze e-folding distance (m)
SKY_THIN = (0.075, 0.082, 0.095)   # overcast where it is thin ...
SKY_THICK = (0.024, 0.027, 0.034)  # ... and under the thick, dark cloud masses
SKY_FILL = (3.4, 1.6)              # extra overcast brightness behind the camera / high overhead (out of frame)
EXPOSURE = 1.05
SPRAY_GLOW = 0.10                  # stand-in for the light multiply scattered inside dense spray
SPRAY_COL = (0.90, 0.93, 0.96)
# spray volumes: name, voxel size, material (density per m, noise scale and stretch, edge thresholds lo/hi)
SPRAY_VOLUMES = [
    ("mound", 0.10, dict(color=SPRAY_COL, density=6.0, scale=2.2, aniso=0.3, lo=0.44, hi=0.50,
                         glow=SPRAY_GLOW, stretch=(0.8, 1.0, 1.0))),
    ("sheet", 0.10, dict(color=SPRAY_COL, density=1.6, scale=1.6, aniso=0.35, lo=0.50, hi=0.56,
                         glow=SPRAY_GLOW, stretch=(1.0, 1.0, 0.7))),
    ("plume", 0.15, dict(color=SPRAY_COL, density=1.2, scale=1.4, aniso=0.4, lo=0.52, hi=0.57,
                         glow=SPRAY_GLOW, stretch=(1.0, 1.0, 0.7))),
    ("mist", 0.3, dict(color=(0.88, 0.9, 0.94), density=0.01, scale=0.35, aniso=0.45, lo=0.3, hi=0.75,
                       glow=SPRAY_GLOW)),
    ("spindrift", 0.35, dict(color=(0.88, 0.9, 0.94), density=0.03, scale=0.45, aniso=0.45, lo=0.35, hi=0.7,
                             glow=SPRAY_GLOW, stretch=(0.25, 1.0, 1.0), wind=True)),
]


def sun_vectors(mathutils):
    b = math.radians(CAM["bearing"])
    look = mathutils.Vector((-math.cos(b), math.sin(b), 0.0))
    az, el = math.radians(SUN["az"]), math.radians(SUN["el"])
    h = mathutils.Matrix.Rotation(az, 3, "Z") @ look
    return mathutils.Vector((h.x * math.cos(el), h.y * math.cos(el), math.sin(el))).normalized(), h


def fog_color_nodes(g, direction, sun_h, dist=None):
    """Haze colour seen along `direction`: cold grey, brighter toward the hidden sun. With `dist` (the distance
    to the surface) the glow comes in only beyond ~300 m, so the near sea toward the light stays dark."""
    dx, dy, dz = g.sep(direction)
    hor = g.vmath("NORMALIZE", g.comb(dx, dy, 0.0))
    c = g.math("MAXIMUM", g.vmath("DOT_PRODUCT", hor, tuple(sun_h)), 0.0)
    glow = g.math("ADD", g.math("MULTIPLY", g.math("POWER", c, 4.0), 0.55),
                  g.math("MULTIPLY", g.math("POWER", c, 30.0), 0.9))
    up = g.math("EXPONENT", g.math("MULTIPLY", g.math("MAXIMUM", dz, 0.0), -9.0))
    glow = g.math("MULTIPLY", glow, up)
    if dist is not None:
        glow = g.math("MULTIPLY", glow, g.smooth(dist, 150.0, 400.0))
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
    dist = cam.outputs["View Distance"]
    fac = g.math("SUBTRACT", 1.0, g.math("EXPONENT", g.math("DIVIDE", dist, -FOG_DIST)))
    em = g.node("ShaderNodeEmission")
    g.put(em.inputs["Color"], fog_color_nodes(g, view, sun_h, dist))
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
    inv = g.math("DIVIDE", 1.0, g.math("ADD", h, 0.045))
    P = g.comb(g.math("MULTIPLY", dx, inv), g.math("MULTIPLY", dy, inv), 0.0)
    big = g.noise(P, 0.16, 6.0, 0.55, dist=0.15)                 # the large masses of the cloud base
    mid = g.noise(P, 0.8, 7.0, 0.62, dist=0.3, dims="4D", w=3.1)   # their lumpy undersides
    thick = g.math("ADD", g.math("MULTIPLY", g.smooth(big, 0.34, 0.62), 0.6),
                   g.math("MULTIPLY", g.smooth(mid, 0.30, 0.66), 0.45))
    thick = g.math("MINIMUM", thick, 1.0)
    # snow showers: darker curtains hanging under the cloud near the horizon (vary with azimuth only)
    az = g.math("ARCTAN2", dy, dx)
    cur = g.noise(g.comb(g.math("MULTIPLY", az, 3.0), 0.5, 0.0), 1.0, 4.0, 0.55, dims="2D")
    cur = g.math("MULTIPLY", g.smooth(cur, 0.45, 0.68), g.smooth(dz, 0.2, 0.02))
    skyc = g.mix(thick, SKY_THIN + (1,), SKY_THICK + (1,))
    c = g.math("MAXIMUM", g.vmath("DOT_PRODUCT", D, tuple(sun_d)), 0.0)
    glow = g.math("ADD", g.math("MULTIPLY", g.math("POWER", c, 6.0), 0.45),
                  g.math("MULTIPLY", g.math("POWER", c, 40.0), 1.4))
    glow = g.math("MULTIPLY", glow, g.math("SUBTRACT", 1.0, g.math("MULTIPLY", thick, 0.85)))
    skyc = g.vmath("ADD", skyc, g.vmath("MULTIPLY", GLOW_COL, g.comb(glow, glow, glow)))
    # the overcast behind the camera and high overhead (never in the picture) is a little thinner: it fills
    # the ship's starboard side and decks and gives the near sea something to reflect
    bc = math.radians(CAM["bearing"])
    hor = g.vmath("NORMALIZE", g.comb(dx, dy, 0.0))
    behind = g.smooth(g.vmath("DOT_PRODUCT", hor, (math.cos(bc), -math.sin(bc), 0.0)), -0.3, 0.6)
    fill = g.math("ADD", g.math("MULTIPLY", g.math("MULTIPLY", behind, g.smooth(dz, 0.0, 0.12)), SKY_FILL[0]),
                  g.math("MULTIPLY", g.smooth(dz, 0.5, 0.85), SKY_FILL[1]))
    fill = g.math("ADD", fill, 1.0)
    skyc = g.vmath("MULTIPLY", skyc, g.comb(fill, fill, fill))
    dark = g.math("SUBTRACT", 1.0, g.math("MULTIPLY", cur, 0.45))
    skyc = g.vmath("MULTIPLY", skyc, g.comb(dark, dark, dark))
    zen = g.math("SUBTRACT", 1.0, g.math("MULTIPLY", g.smooth(dz, 0.04, 0.6), 0.45))
    skyc = g.vmath("MULTIPLY", skyc, g.comb(zen, zen, zen))
    col = g.mix(g.smooth(dz, 0.0, 0.09), fogc, skyc)
    below = g.vmath("MULTIPLY", fogc, (0.55, 0.6, 0.65))
    col = g.mix(g.smooth(dz, -0.02, 0.0), below, col)
    g.put(bg.inputs["Color"], col)
    bg.inputs["Strength"].default_value = 1.0


def foam_image(path):
    """What the ship does to the sea, in plan view (ship coordinates). Red: her foam (a ragged white line along
    the whole hull, the bow-wave arms, the broad flat waterjet wake with its two streams). Green: how close the
    water is to the hull (the darker water in her lee and under her flare)."""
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
    f_hull = np.exp(-np.maximum(d, 0) / (1.0 + 3.5 * fwd)) * (0.75 + 0.25 * fwd) * (X > -1)
    s = STEM_WL - 2 - X
    arm = 2.5 + s * math.tan(math.radians(21))
    f_arm = np.exp(-((np.abs(Y) - arm) / (1.2 + 0.1 * np.maximum(s, 0))) ** 2) * np.exp(-np.maximum(s, 0) / 55)
    f_arm *= (s > 0)
    t = np.maximum(-X, 0)
    ww = 4.8 + 0.13 * t
    f_wake = (X < 0) * np.exp(-t / 120) * np.clip(1 - (np.abs(Y) / ww) ** 4, 0, 1)
    jets = (X < 0) * np.exp(-((np.abs(Y) - 2.1 - 0.025 * t) / (0.9 + 0.035 * t)) ** 2) * np.exp(-t / 60)
    f = np.maximum.reduce([f_hull, 0.75 * f_arm, 0.8 * f_wake, jets])
    contact = np.exp(-np.maximum(d, 0) / 2.0) * (X > -3) * (X < STEM_WL + 3)
    rgb = np.stack([f, contact, np.zeros_like(f)], -1)
    Image.fromarray((np.clip(rgb, 0, 1) * 255).astype(np.uint8)).save(path)
    return X0, X1, Y0, Y1


def sea_material(bpy, NB, ship, foam_path, fb):
    """Dark, glossy water with wind ripples; foam that is either white or absent: whitecaps on the steepest
    crests (from the 'cap' attribute baked on the sea mesh) with lacy edges, long straight wind streaks along
    the wind, a faint lacy net of old foam where breakers have passed, and the ship's own foam and lee."""
    m = bpy.data.materials.new("sea")
    m.use_nodes = True
    nt = m.node_tree
    g = NB(nt)
    b = nt.nodes["Principled BSDF"]
    out = nt.nodes["Material Output"]
    W = g.node("ShaderNodeNewGeometry").outputs["Position"]
    wx, wy, wz = g.sep(W)
    cw, sw = math.cos(WIND), math.sin(WIND)
    ws = g.math("ADD", g.math("MULTIPLY", wx, cw), g.math("MULTIPLY", wy, sw))      # along the wind
    wt = g.math("SUBTRACT", g.math("MULTIPLY", wy, cw), g.math("MULTIPLY", wx, sw))  # across it
    # the ship's foam image (red) and her lee (green)
    tcs = g.node("ShaderNodeTexCoord", object=ship)
    sx, sy, sz = g.sep(tcs.outputs["Object"])
    X0, X1, Y0, Y1 = fb
    img = g.node("ShaderNodeTexImage", extension="CLIP")
    img.image = bpy.data.images.load(foam_path)
    img.image.colorspace_settings.name = "Non-Color"
    g.put(img.inputs["Vector"], g.comb(g.math("DIVIDE", g.math("SUBTRACT", sx, X0), X1 - X0),
                                       g.math("DIVIDE", g.math("SUBTRACT", sy, Y0), Y1 - Y0), 0.0))
    sc_ = g.node("ShaderNodeSeparateColor")
    g.put(sc_.inputs[0], img.outputs["Color"])
    ship_r, lee = sc_.outputs[0], sc_.outputs[1]
    # water: dark body, glassy surface; light passes through thin crests (green-grey); darker in the ship's lee
    crest = g.smooth(wz, 0.6, 2.8)
    body = g.mix(crest, (0.018, 0.029, 0.033, 1), (0.036, 0.062, 0.062, 1))
    lk = g.math("SUBTRACT", 1.0, g.math("MULTIPLY", lee, 0.45))
    body = g.vmath("MULTIPLY", body, g.comb(lk, lk, lk))
    g.put(b.inputs["Base Color"], body)
    b.inputs["IOR"].default_value = 1.333
    b.inputs["Specular IOR Level"].default_value = 0.5
    r1 = g.noise(W, 0.08, 3.0, 0.5)
    g.put(b.inputs["Roughness"], g.math("ADD", 0.07, g.math("MULTIPLY", r1, 0.12)))
    # wind waves and ripples on the big seas, their crests across the wind
    Wr = g.comb(ws, g.math("MULTIPLY", wt, 0.55), wz)
    rip = g.math("ADD", g.math("MULTIPLY", g.noise(Wr, 0.9, 6.0, 0.6), 1.0),
                 g.math("MULTIPLY", g.noise(g.scale_vec(Wr, (1.3, 1.3, 1.3)), 5.0, 5.0, 0.6), 0.22))
    bump = g.node("ShaderNodeBump", inputs={"Strength": 0.45, "Distance": 0.25})
    g.put(bump.inputs["Height"], rip)
    g.put(b.inputs["Normal"], bump.outputs["Normal"])
    # whitecaps: the baked crest strength, cut hard against a lacy noise (white or nothing)
    cap = g.node("ShaderNodeAttribute", attribute_name="cap").outputs["Fac"]
    oldm = g.node("ShaderNodeAttribute", attribute_name="old").outputs["Fac"]
    far = g.node("ShaderNodeAttribute", attribute_name="far").outputs["Fac"]
    lace = g.noise(W, 1.2, 8.0, 0.7, dist=0.5)
    farcap = g.smooth(g.noise(g.comb(g.math("MULTIPLY", ws, 0.05), g.math("MULTIPLY", wt, 0.1), 0.0), 1.0, 4.0, 0.6),
                      0.6, 0.7)
    capf = g.math("MAXIMUM", cap, g.math("MULTIPLY", far, farcap))
    # fine filaments drawn out along the wind: foam edges are fibrous, not blobby
    fil = g.noise(g.comb(g.math("MULTIPLY", ws, 0.12), g.math("MULTIPLY", wt, 2.5), wz), 2.0, 8.0, 0.7, dist=0.3)
    caps = g.smooth(g.math("ADD", g.math("SUBTRACT", capf, 0.5),
                           g.math("ADD", g.math("MULTIPLY", g.math("SUBTRACT", lace, 0.5), 2.0),
                                  g.math("MULTIPLY", g.math("SUBTRACT", fil, 0.5), 1.6))), -0.03, 0.03)
    # wind streaks: long, straight, narrow bands along the wind (0.3-1 m wide, 20-80 m long), irregularly spaced
    streak = None
    for k, (along, across) in enumerate(((0.025, 0.55), (0.04, 0.9))):
        nn = g.noise(g.comb(g.math("MULTIPLY", ws, along), g.math("MULTIPLY", wt, across), 11.7 * k), 1.0, 1.0, 0.5)
        ln = g.smooth(nn, 0.66, 0.70)
        streak = ln if streak is None else g.math("MAXIMUM", streak, ln)
    band = g.smooth(g.noise(W, 0.008, 2.0, 0.5), 0.35, 0.6)
    lines = g.math("MULTIPLY", streak, g.math("MULTIPLY_ADD", band, 0.6, 0.4))
    # up close a streak is a bundle of foam filaments along the wind, not a painted stripe
    streaks = g.smooth(g.math("MULTIPLY_ADD", g.math("SUBTRACT", fil, 0.5), 7.0, g.math("MULTIPLY_ADD", lines, 0.56, -0.5)),
                       -0.03, 0.03)
    streaks = g.math("MULTIPLY", streaks, g.smooth(lines, 0.1, 0.35))
    # old foam: a faint lacy net (Voronoi cell edges, ~1 m cells, ~5 cm lines) where breakers have passed
    warp = g.node("ShaderNodeTexNoise", noise_dimensions="3D")
    g.put(warp.inputs["Vector"], W)
    warp.inputs["Scale"].default_value = 0.6
    warp.inputs["Detail"].default_value = 3.0
    wv3 = g.vmath("SUBTRACT", warp.outputs["Color"], (0.5, 0.5, 0.5))
    net = None
    for sc_v, wd in ((1.0, 0.022), (2.3, 0.03)):
        vor = g.node("ShaderNodeTexVoronoi", feature="DISTANCE_TO_EDGE")
        g.put(vor.inputs["Vector"], g.vmath("ADD", g.comb(g.math("MULTIPLY", ws, 0.6), wt, 0.0),
                                            g.scale_vec(wv3, (1.6, 1.6, 0.0))))
        vor.inputs["Scale"].default_value = sc_v
        vor.inputs["Randomness"].default_value = 1.0
        ln = g.smooth(vor.outputs["Distance"], wd, wd * 0.3)
        net = ln if net is None else g.math("MAXIMUM", net, g.math("MULTIPLY", ln, 0.7))
    net = g.math("MULTIPLY", net, g.smooth(lace, 0.3, 0.55))
    old = g.math("MULTIPLY", net, g.math("MULTIPLY", g.smooth(oldm, 0.35, 0.75), 0.3))
    # the ship's foam: hard-edged, broken by noise
    brk = g.noise(W, 0.55, 8.0, 0.68, dist=0.6)
    ship_foam = g.smooth(g.math("ADD", g.math("SUBTRACT", ship_r, 0.5), g.math("MULTIPLY", g.math("SUBTRACT", brk, 0.5),
                                                                               2.5)), -0.03, 0.03)
    foam = g.math("MAXIMUM", caps, g.math("MAXIMUM", streaks, ship_foam))
    fac = g.math("MAXIMUM", foam, old)
    # foam: bright, lumpy, a little uneven (thin foam lets the water show through)
    fn = g.noise(W, 3.5, 5.0, 0.6)
    fcol = g.mix(g.smooth(fn, 0.35, 0.65), (0.62, 0.66, 0.70, 1), (0.90, 0.92, 0.94, 1))
    fb_ = g.node("ShaderNodeBsdfPrincipled")
    g.put(fb_.inputs["Base Color"], fcol)
    fb_.inputs["Roughness"].default_value = 0.3                   # wet foam keeps a little sheen
    fbump = g.node("ShaderNodeBump", inputs={"Strength": 0.5, "Distance": 0.08})
    g.put(fbump.inputs["Height"], fn)
    g.put(fbump.inputs["Normal"], bump.outputs["Normal"])
    g.put(fb_.inputs["Normal"], fbump.outputs["Normal"])
    mix = g.node("ShaderNodeMixShader")
    g.put(mix.inputs[0], fac)
    nt.links.new(b.outputs[0], mix.inputs[1])
    nt.links.new(fb_.outputs[0], mix.inputs[2])
    nt.links.new(mix.outputs[0], out.inputs["Surface"])
    dbg = os.environ.get("VISBY_DEBUG")
    if dbg:                                     # show one foam component as a grey level
        em = g.node("ShaderNodeEmission")
        if dbg == "rgb":                        # red: whitecaps, green: wind streaks, blue: old foam + ship's foam
            g.put(em.inputs["Color"], g.comb(caps, streaks, g.math("MAXIMUM", old, ship_foam)))
        else:
            g.put(em.inputs["Color"], g.comb(*([{"caps": caps, "streaks": streaks, "old": old, "ship": ship_foam,
                                                 "foam": fac, "cap": cap, "lee": lee}[dbg]] * 3)))
        nt.links.new(em.outputs[0], out.inputs["Surface"])
    return m


def bake_sea(bpy, ocean):
    """Freeze the ocean modifiers into a plain mesh and bake per-vertex foam data on it:
    'cap'  whitecap strength: the highest, most compressed (choppy) and most peaked crests, spilling 1.5-3 m down
           their downwind faces (about the top 10 % of the surface);
    'old'  where breakers have passed: the caps carried 4-14 m upwind and blurred.
    Returns the crest vertices (world positions, cap value) for the spindrift."""
    import numpy as np
    import cv2
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(ocean.evaluated_get(dg))
    nv = len(me.vertices)
    n = int(round(nv ** 0.5))
    assert n * n == nv, "the ocean mesh is not a square grid"
    co = np.zeros(nv * 3, dtype=np.float32)
    me.vertices.foreach_get("co", co)
    G = co.reshape(n, n, 3)                         # rows: +Y, columns: +X
    h = SEA["spatial"] * SEA["repeat"] / (n - 1)
    X, Y, Z = G[..., 0], G[..., 1], G[..., 2]
    J = (np.gradient(X, axis=1) * np.gradient(Y, axis=0) - np.gradient(X, axis=0) * np.gradient(Y, axis=1)) / h ** 2
    hp = Z - cv2.GaussianBlur(Z, (0, 0), 4.0 / h)

    def rank(a):
        r = np.empty(a.size, dtype=np.float32)
        r[np.argsort(a, axis=None)] = np.linspace(0.0, 1.0, a.size, dtype=np.float32)
        return r.reshape(a.shape)
    score = 0.4 * rank(Z) + 0.35 * rank(-J) + 0.25 * rank(hp)
    lo, hi = np.percentile(score, [79.0, 94.0])
    cap = np.clip((score - lo) / (hi - lo), 0, 1)
    cap = cap * cap * (3 - 2 * cap)
    # only some stretches of each crest are breaking at any moment: patches some 5-20 m long
    rng = np.random.default_rng(SEA["seed"])
    patch = cv2.GaussianBlur(rng.standard_normal((n, n)).astype(np.float32), (0, 0), 3.0 / h)
    patch = np.clip((patch / patch.std() + 0.5) / 0.8, 0, 1)
    cap = cap * patch * patch * (3 - 2 * patch)
    cw, sw = math.cos(WIND), math.sin(WIND)

    def shift(a, dist):                              # move a field dist metres downwind (negative: upwind)
        return np.roll(a, (int(round(dist * sw / h)), int(round(dist * cw / h))), axis=(0, 1))
    cap = np.maximum.reduce([cap, 0.85 * shift(cap, 1.5), 0.6 * shift(cap, 3.0)])
    old = np.maximum.reduce([shift(cap, -4.0 * k) * (1.0 - 0.08 * k) for k in range(1, 4)])
    old = cv2.GaussianBlur(old.astype(np.float32), (0, 0), 3.0 / h)
    old = np.clip(old / max(np.percentile(old, 99.0), 1e-6), 0, 1)
    for name, val in (("cap", cap), ("old", old)):
        at = me.attributes.new(name, "FLOAT", "POINT")
        at.data.foreach_set("value", val.astype(np.float32).ravel())
    print(f"sea: whitecaps (cap > 0.5) on {100 * (cap > 0.5).mean():.1f} % of the surface", flush=True)
    for md in list(ocean.modifiers):
        ocean.modifiers.remove(md)
    ocean.data = me
    me.shade_smooth()
    sel = cap > 0.8
    pts = G[sel] + np.array(ocean.location, dtype=np.float32)
    return pts, cap[sel]


def spindrift_points(seed, crest_pts, cam_xy):
    """Spray torn off the top of the breaking crests 40-400 m from the camera, blown 2-15 m downwind and up."""
    import numpy as np
    rng = np.random.default_rng(seed + 3)
    d = np.hypot(crest_pts[:, 0] - cam_xy[0], crest_pts[:, 1] - cam_xy[1])
    ok = (d > 40) & (d < 400) & (np.hypot(crest_pts[:, 0], crest_pts[:, 1]) > 45)   # not around the ship
    p = crest_pts[ok]
    if len(p) == 0:
        return np.zeros((0, 3)), np.zeros(0)
    k = min(len(p), 2500)
    p = p[rng.choice(len(p), k, replace=False)]
    off = rng.uniform(2.0, 15.0, k)
    p = p + np.stack([off * math.cos(WIND), off * math.sin(WIND), rng.uniform(0.5, 3.0, k)], 1)
    return p, rng.uniform(1.0, 2.2, k) * (1.0 - off / 25.0)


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


def spray(seed, waterline):
    """Spray off the bow, in ship coordinates. The water meets the hull moving aft at her speed and the head wind
    drags it further aft; it leaves the hull only from the flare forward of X 63.5, so the cupola and the bridge
    front stay clear. `waterline` is the sea's height along the hull (ship z at X = 0, 1, 2 .. m). Returns
      mound  (points, radii)   solid white water heaped against the stem and forward flare where the sheets start
      sheet  (points, radii)   the sheets the flare throws out and up: low and wide on our (starboard) side,
                               higher on the far side, where they show above the bow
      plume  (points, radii)   the slam column off the stem, on the far side: it shows above the bow, right
                               of the cupola, and the cupola stands dark against it
      mist   (points, radii)   the finest spray, close round the bow and below the bridge
      drops  (points, velocities, radii)  clumps and ligaments breaking off the sheets' leading edges"""
    import numpy as np
    rng = np.random.default_rng(seed)
    wl = np.asarray(waterline)

    def wl_at(x):
        return np.interp(x, np.arange(len(wl)), wl)

    def launch(n, xa, xb, vh, vz, tmax, star, aft, drag, zl, per=1, jit=0.0, vz_star=None):
        """n particles in n/per parcels; the particles of a parcel share its launch with a little scatter,
        so the spray breaks into clumps and streaks along its paths."""
        k = max(1, n // per)
        x0 = xb - (xb - xa) * rng.random(k) ** 1.4          # weighted toward the stem
        s = np.where(rng.random(k) < star, -1.0, 1.0)       # -1 = starboard (camera side)
        z0 = wl_at(x0) + rng.uniform(*zl, k)                # where the water climbing the flare leaves it
        z0 = np.maximum(z0, np.interp(x0, [STEM_WL, STEM_HEAD[0]], [0.0, STEM_HEAD[1]]) - 0.3)
        hw0, hwd = np.interp(x0, WL_X, WL_HB, right=0.0), np.interp(x0, DECK_X, DECK_HB)
        hb = hw0 + (hwd - hw0) * np.clip(z0 / np.interp(x0, DECK_X, DECK_Z), 0, 1)
        dh = np.interp(x0 + 0.5, WL_X, WL_HB, right=0.0) - np.interp(x0 - 0.5, WL_X, WL_HB, right=0.0)
        nx, ny = -dh, s
        ln = np.hypot(nx, ny)
        nx, ny = nx / ln, ny / ln
        p0 = np.stack([x0, s * (hb + 0.1), z0], 1)
        sp = rng.uniform(*vh, k)
        vzz = rng.uniform(*vz, k)
        if vz_star is not None:
            vzz = np.where(s < 0, rng.uniform(*vz_star, k), vzz)
        v = np.stack([nx * sp - rng.uniform(*aft, k), ny * sp, vzz], 1)
        age = rng.random(k) ** 0.85
        dr = rng.uniform(*drag, k)                            # aft pull of the head wind (m/s^2)
        rep = lambda q: np.repeat(q, per, axis=0)             # noqa: E731
        v, age, dr, p0 = rep(v), rep(age), rep(dr), rep(p0)
        m = len(age)
        if jit:
            v = v * (1 + rng.normal(0, jit, (m, 3))) + rng.normal(0, 0.12, (m, 3))
            age = np.clip(age + rng.normal(0, 0.03, m), 0, 1)
        t = tmax * age
        acc = np.stack([-dr, np.zeros(m), np.full(m, -9.81)], 1)
        p = p0 + v * t[:, None] + 0.5 * acc * (t ** 2)[:, None]
        return p, v + acc * t[:, None], age

    def keep(p, *more):
        """Above the sea; nothing of ours (starboard) high up aft of the flare, in the line of the cupola and
        the bridge windows; and only half of what drifts alongside there at all."""
        ok = p[:, 2] > wl_at(p[:, 0]) - 0.4
        stb_aft = (p[:, 1] < 0) & (p[:, 0] < 62.5)
        ok &= ~(stb_aft & (p[:, 2] > 4.4))
        ok &= ~(stb_aft & (rng.random(len(p)) < 0.5))
        return (p[ok],) + tuple(q[ok] for q in more)

    out = {}
    # the sheets off the flare
    sp_, _, sa = launch(60000, 63.5, 68.5, (3.5, 8.5), (3.0, 7.5), 1.1, 0.5, (1.0, 2.5), (1.5, 4.0), (0.3, 2.2),
                         vz_star=(1.5, 4.5))
    young = sa < rng.uniform(0.25, 0.6, len(sa))              # a ragged leading edge, not a flat top
    sp_, sa = keep(sp_[young], sa[young])
    out["sheet"] = (sp_, 0.13 + 0.35 * sa)
    # the slam plume off the stem
    pp_, _, pa = launch(12000, 66.5, 69.5, (1.0, 3.5), (6.0, 11.0), 1.4, 0.0, (0.3, 1.2), (0.5, 2.0), (0.0, 1.0))
    pp_, pa = keep(pp_, pa)
    out["plume"] = (pp_, 0.22 + 0.5 * pa)
    # solid white water heaped round the stem and the forward flare
    k = 6000
    x0 = 69.0 - 5.5 * rng.random(k) ** 1.3
    s = np.where(rng.random(k) < 0.5, -1.0, 1.0)
    rise = rng.random(k) ** 1.6 * (0.6 + 1.6 * (x0 - 63.5) / 5.5)
    z0 = wl_at(x0) - 0.3 + rise
    hw0, hwd = np.interp(x0, WL_X, WL_HB, right=0.0), np.interp(x0, DECK_X, DECK_HB)
    hb = hw0 + (hwd - hw0) * np.clip(z0 / np.interp(x0, DECK_X, DECK_Z), 0, 1)
    y0 = s * (hb + rng.uniform(0.0, 1.0, k) ** 1.5 * (1.4 - 0.5 * rise))
    out["mound"] = (np.stack([x0, y0, z0], 1), rng.uniform(0.3, 0.55, k))
    # droplets: clumps and ligaments on the same paths, just beyond the sheets' leading edges
    dp, dv, da = launch(26000, 63.5, 68.5, (3.5, 8.5), (3.0, 8.0), 1.1, 0.5, (1.0, 2.5), (1.5, 4.0), (0.3, 2.2),
                        per=13, jit=0.06, vz_star=(1.5, 4.5))
    sel = (da > 0.3) & (da < 0.95)
    dp, dv, da = keep(dp[sel], dv[sel], da[sel])
    out["drops"] = (dp, dv, np.exp(rng.uniform(np.log(0.015), np.log(0.04), len(dp))) * (1.0 - 0.3 * da))
    # mist: the finest spray, close round the bow, below the bridge windows
    P = np.concatenate([sp_, pp_])
    A = np.concatenate([sa, pa])
    sel = rng.choice(len(P), min(3000, len(P)), replace=False)
    m = P[sel] + np.stack([-rng.uniform(0, 4.0, len(sel)), rng.normal(0, 0.8, len(sel)),
                           rng.uniform(0, 1.0, len(sel))], 1)
    ok = (m[:, 2] < 7.0) & (m[:, 0] > 61.0)
    out["mist"] = (m[ok], 0.8 + 0.8 * A[sel][ok])
    return out


def drop_mesh(bpy, name, pos, vel, rad, parent, mat):
    """Droplets as tiny octahedra stretched along their velocity (the streak of 1/250 s): no glitter dots."""
    import numpy as np
    n = len(pos)
    sp = np.linalg.norm(vel, axis=1, keepdims=True)
    a = vel / np.maximum(sp, 1e-6)
    ref = np.where(np.abs(a[:, 2:3]) < 0.9, np.array([[0.0, 0.0, 1.0]]), np.array([[1.0, 0.0, 0.0]]))
    b = np.cross(a, ref)
    b /= np.linalg.norm(b, axis=1, keepdims=True)
    c = np.cross(a, b)
    r = rad[:, None]
    L = r + sp / 250.0 / 2.0
    V = np.stack([pos + a * L, pos - a * L, pos + b * r, pos - b * r, pos + c * r, pos - c * r], 1).reshape(-1, 3)
    tri = np.array([(0, 2, 4), (0, 4, 3), (0, 3, 5), (0, 5, 2), (1, 4, 2), (1, 3, 4), (1, 5, 3), (1, 2, 5)])
    F = (tri[None, :, :] + 6 * np.arange(n)[:, None, None]).reshape(-1, 3)
    me = bpy.data.meshes.new(name)
    me.from_pydata(V.tolist(), [], F.tolist())
    me.shade_smooth()
    me.materials.append(mat)
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    ob.parent = parent
    return ob


def volume_material(bpy, NB, name, color, density, scale, aniso=0.4, lo=0.3, hi=0.7, glow=0.1,
                    stretch=(0.6, 1.0, 1.0), wind=False):
    """Spray as a scattering volume. Dense spray is white because light scatters in it many times; rather than
    paying for many volume bounces, a small emission term stands in for the multiple scattering (kept low, so
    the side of the spray away from the light goes grey, as real spray does, and it never glows like steam).
    With wind=True the noise is stretched along the wind (world coordinates), not along the object's axes."""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    for n in list(nt.nodes):
        if n.type == "BSDF_PRINCIPLED":
            nt.nodes.remove(n)
    g = NB(nt)
    P = g.node("ShaderNodeTexCoord").outputs["Object"]
    if wind:
        px, py, pz = g.sep(P)
        cw, sw = math.cos(WIND), math.sin(WIND)
        P = g.comb(g.math("ADD", g.math("MULTIPLY", px, cw), g.math("MULTIPLY", py, sw)),
                   g.math("SUBTRACT", g.math("MULTIPLY", py, cw), g.math("MULTIPLY", px, sw)), pz)
    dn = g.noise(g.scale_vec(P, stretch), scale, 6.0, 0.62, dist=0.5)
    grid = g.node("ShaderNodeAttribute", attribute_name="density").outputs["Fac"]   # the points' volume grid
    d = g.math("MULTIPLY", g.math("MULTIPLY", g.smooth(dn, lo, hi), density), g.math("MINIMUM", grid, 1.0))
    sc_ = g.node("ShaderNodeVolumeScatter")
    sc_.inputs["Color"].default_value = color + (1,)
    sc_.inputs["Anisotropy"].default_value = aniso
    g.put(sc_.inputs["Density"], d)
    em = g.node("ShaderNodeEmission")
    em.inputs["Color"].default_value = (0.86, 0.9, 1.0, 1)
    g.put(em.inputs["Strength"], g.math("MULTIPLY", d, glow))
    add = g.node("ShaderNodeAddShader")
    nt.links.new(sc_.outputs[0], add.inputs[0])
    nt.links.new(em.outputs[0], add.inputs[1])
    nt.links.new(add.outputs[0], nt.nodes["Material Output"].inputs["Volume"])
    return m


def whitewater(bpy, NB, mat):
    """White water streaming up and along the hull at the sea's line on her (the 'waterline' lookup): a ragged
    band all along her side, climbing higher up the bow flare."""
    nt = mat.node_tree
    g = NB(nt)
    out = [n for n in nt.nodes if n.type == "OUTPUT_MATERIAL"][0]
    src = out.inputs["Surface"].links[0].from_socket
    P = g.node("ShaderNodeTexCoord").outputs["Object"]
    x, y, z = g.sep(P)
    dz = g.math("SUBTRACT", z, lut(g, bpy.data.images["waterline"], x))
    fwd = g.smooth(x, 40.0, 64.0)
    hgt = g.math("MULTIPLY_ADD", fwd, 1.6, 0.45)                    # climbs higher toward the stem
    band = g.math("MULTIPLY", g.smooth(dz, hgt, 0.0), g.smooth(dz, -0.6, -0.15))
    tex = g.noise(g.scale_vec(P, (0.25, 1.0, 1.6)), 1.4, 8.0, 0.66, dist=0.7)
    fac = g.smooth(g.math("MULTIPLY", band, g.math("MULTIPLY_ADD", tex, 1.0, 0.25)), 0.42, 0.5)
    fac = g.math("MULTIPLY", fac, g.math("MULTIPLY_ADD", fwd, 0.3, 0.7))
    fb = g.node("ShaderNodeBsdfPrincipled")
    fb.inputs["Base Color"].default_value = (0.84, 0.87, 0.90, 1)
    fb.inputs["Roughness"].default_value = 0.5
    mix = g.node("ShaderNodeMixShader")
    g.put(mix.inputs[0], fac)
    nt.links.new(src, mix.inputs[1])
    nt.links.new(fb.outputs[0], mix.inputs[2])
    nt.links.new(mix.outputs[0], out.inputs["Surface"])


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
                score = -abs(pitch - 3.2) - max(0, abs(heel) - 4) + 2.0 * min(bowr, 1.2) - 0.3 * res.std()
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

    set_lut(bpy.data.images["waterline"], SEA["waterline"])
    # freeze the sea and bake its whitecaps; far sea beyond the tile, under the haze
    crest_pts, _ = bake_sea(bpy, ocean)
    ext = co[:, :2].min(0), co[:, :2].max(0)
    bm = bmesh_ring(bpy, ext, 6000.0)
    far = bpy.data.objects.new("far", bm)
    sc.collection.objects.link(far)

    fb = foam_image(os.path.join(work, "visby_foam.png"))
    seam = sea_material(bpy, NB, ship, os.path.join(work, "visby_foam.png"), fb)
    ocean.data.materials.append(seam)
    far.data.materials.append(seam)

    for m in (bpy.data.materials["paint"], bpy.data.materials["seam"], bpy.data.materials["antifouling"]):
        whitewater(bpy, NB, m)
    # ---- spray
    if not a.no_spray:
        sp = spray(a.seed, SEA["waterline"])
        dm = bpy.data.materials.new("spray")
        dm.use_nodes = True
        bsdf = dm.node_tree.nodes["Principled BSDF"]
        bsdf.inputs["Base Color"].default_value = (0.85, 0.88, 0.92, 1)
        bsdf.inputs["Roughness"].default_value = 0.6
        bsdf.inputs["Specular IOR Level"].default_value = 0.3
        bsdf.inputs["Emission Color"].default_value = (0.86, 0.9, 1.0, 1)      # light scattered in from the spray
        bsdf.inputs["Emission Strength"].default_value = SPRAY_GLOW
        if not os.environ.get("VISBY_NODROPS"):
            drop_mesh(bpy, "drops", *sp["drops"], ship, dm)
        sp["spindrift"] = spindrift_points(a.seed, crest_pts, camxy)
        print("spray points:", {k: len(v[0]) for k, v in sp.items()}, flush=True)
        for name, voxel, kw in SPRAY_VOLUMES:
            if len(sp[name][0]):
                point_cloud(bpy, name, *sp[name], None if name == "spindrift" else ship,
                            volume_material(bpy, NB, name + "vol", **kw), volume=voxel)
    # ---- haze on every surface material
    for m in bpy.data.materials:
        if not m.name.endswith("vol"):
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
    bpy.context.view_layer.update()
    from bpy_extras.object_utils import world_to_camera_view
    rw, rh = sc.render.resolution_x, sc.render.resolution_y
    for name, p in (("stern (transom top, stbd)", (0, -4.9, 2.9)), ("stem head", (72.7, 0, 5.0)),
                    ("mast top", (43.25, 0, 17.0)), ("cupola top front", (60.75, 0, 6.375)),
                    ("deck edge midships", (36, -5.2, 3.6))):
        v = world_to_camera_view(sc, cam, ship.matrix_world @ mathutils.Vector(p))
        print(f"  {name:26s} at x {v.x * rw:6.0f}, y {(1 - v.y) * rh:6.0f}  ({v.x * 1536:5.0f}, {(1 - v.y) * 2688:5.0f}"
              " in the 1536 x 2688 picture)", flush=True)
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
    at = me.attributes.new("far", "FLOAT", "POINT")        # the sea material's procedural far whitecaps
    at.data.foreach_set("value", [1.0] * len(V))
    return me


if __name__ == "__main__":
    main()
