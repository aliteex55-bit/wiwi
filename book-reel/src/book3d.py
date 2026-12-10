"""The book as a real 3D object: ray-traced in Blender (Cycles, CPU) once, played back in the film.

The cover photo is wrapped on a book-shaped box (2:3 cover, 22 mm thick) with a spine in the same navy and
gold, cream page edges and gold foil where the cover has its title, crossed swords and laurels (the foil
catches the lamps as the book turns). It stands on a dark glossy floor under a warm key, a cool fill and a
gold rim light. Each SHOT is a short camera / turntable move that ends in a pose; the film plays the move and
then rests on its last frame while a slow push-in continues.

build:  flock /tmp/heavy.lock python3 src/book3d.py build BPY_DIR [SHOT ...] [--spp 10] [--test]
        BPY_DIR: a folder holding the `bpy` module (pip install bpy --target BPY_DIR). Renders
        build/book3d/<shot>/f000.png ... (the move, at SEQ of the film's size: about 8 s a frame on 4 cores)
        and build/book3d/<shot>/hold.png (the resting pose, full size, 3x the samples), then packs them into
        assets/book3d/<shot>.mp4 + <shot>.jpg and writes assets/book3d/<shot>.json (screen corners of the
        front cover per frame, for the light sweep).
        --test renders three frames of each shot and its hold into build/book3d/test/.
pack:   python3 src/book3d.py pack [SHOT ...]      (re-encode the PNG frames without rendering)
The film needs only assets/book3d/*; the frames are unpacked to build/book3d_cache/ on first use.
"""
from functools import lru_cache
import json
import math
import os
import subprocess
import sys

import cv2
import numpy as np

sys.path.insert(0, os.path.dirname(__file__))
from common import ASSETS, FPS, H, ROOT, W, clamp, smooth  # noqa: E402
from scenes import Scene  # noqa: E402

BOOK = ASSETS / "book3d"
WORK = ROOT / "build" / "book3d"
CACHE = ROOT / "build" / "book3d_cache"
OVER = 1.05                        # frames are rendered this much larger than the film, for the push-in
RW, RH = int(round(W * OVER / 2)) * 2, int(round(H * OVER / 2)) * 2
SEQ = 0.70                         # the moving frames are rendered smaller: (RW, RH) * SEQ
SW, SH = int(round(RW * SEQ / 2)) * 2, int(round(RH * SEQ / 2)) * 2
SETTLE = 8                         # frames over which the move blends into the full-size resting frame
BW, BH, BT = 0.152, 0.228, 0.022   # book: width, height, thickness (m)

# name: frames, yaw (deg, start -> end; + shows the spine), camera distance, camera height, look-at height
# (all start -> end, metres from the book's centre), easing of the move
SHOTS = {
    # first sight of the book: it swings round from its spine to face us
    "reveal": dict(frames=66, yaw=(97, 15), dist=(1.80, 1.75), height=(0.10, 0.09), look=(-0.039, -0.039),
                   ease="out"),
    # "a pressing wake-up call": low and close, the book towers
    "hero": dict(frames=1, yaw=(-22, -22), dist=(1.65, 1.65), height=(-0.075, -0.075), look=(-0.027, -0.027),
                 ease="out"),
    # "Read Aqeel Loabi's book": the camera rises from the floor and moves in as the book turns to us
    "rise": dict(frames=60, yaw=(-27, 13), dist=(1.98, 1.72), height=(-0.085, 0.075), look=(-0.030, -0.041),
                 ease="inout"),
    # end card: the book settles in the upper part of the frame, the text stands below it
    "end": dict(frames=45, yaw=(44, 9), dist=(1.80, 1.72), height=(0.06, 0.08), look=(-0.070, -0.068),
                ease="out"),
    # the book alone on a transparent background (assets/book3d/cutout.png), for the cover image
    "cutout": dict(frames=1, yaw=(14, 14), dist=(1.3, 1.3), height=(0.03, 0.03), look=(0.0, 0.0), ease="out",
                   cutout=(760, 1350)),
}


def _ease(kind, u):
    if kind == "out":
        return 1 - (1 - u) ** 3
    return 1 - (1 - u ** 1.5) ** 3          # soft start, and the same long settling tail as "out"


def pose(shot, i):
    """(yaw, distance, height, look) of frame i."""
    s = SHOTS[shot]
    u = _ease(s["ease"], i / max(1, s["frames"] - 1)) if s["frames"] > 1 else 1.0
    return tuple(a + (b - a) * u for a, b in (s["yaw"], s["dist"], s["height"], s["look"]))


# ---------------------------------------------------------------- playback (the film)
def _unpack(shot):
    """Frames of a shot as JPEGs under build/book3d_cache (made once, before the render workers fork)."""
    n = SHOTS[shot]["frames"]
    src, out = BOOK / (f"{shot}.mp4" if n > 1 else f"{shot}.jpg"), CACHE / shot
    stamp = out / "stamp"
    if stamp.exists() and stamp.read_text() == str(src.stat().st_mtime_ns) and \
            len(list(out.glob("f*.jpg"))) == (n if n > 1 else 0):
        return out
    out.mkdir(parents=True, exist_ok=True)
    for f in out.glob("f*.jpg"):
        f.unlink()
    if n > 1:
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(src), "-start_number", "0", "-q:v", "1", "-qmin", "1",
                        str(out / "f%03d.jpg")], check=True)
        assert len(list(out.glob("f*.jpg"))) == n, f"{shot}: expected {n} frames"
    stamp.write_text(str(src.stat().st_mtime_ns))
    return out


@lru_cache(maxsize=6)
def _frame(path):
    return cv2.cvtColor(cv2.imread(path, cv2.IMREAD_COLOR), cv2.COLOR_BGR2RGB)


@lru_cache(maxsize=8)
def _hold(shot):
    return _frame(str(BOOK / f"{shot}.jpg"))


@lru_cache(maxsize=1)
def _band():
    """Light sweep in cover space: a soft diagonal bar, moved by rolling the image."""
    h, w = 405, 270
    yy, xx = np.mgrid[0:h, 0:3 * w].astype(np.float32)
    d = (xx - 1.5 * w + (yy - h / 2) * 0.55) / (w * 0.16)
    return np.exp(-d * d).astype(np.float32)


class Book3DScene(Scene):
    """Plays a ray-traced shot of the book (see SHOTS), then rests on its last frame.
      shot      name in SHOTS
      start     seconds after t0 before the move begins (output time)
      speed     playback speed of the move
      push      (from, to) slow zoom over the whole scene, 1.0 .. 1.05
      sheen_at  design time of a light sweep across the cover (None = none)
      gain      brightness"""
    fog = 0.05
    fin = 0.8
    shot = "reveal"
    start = 0.0
    speed = 1.0
    push = (1.0, 1.045)
    sheen_at = None
    gain = 1.0

    def __init__(self, t0, shot="reveal", t1=None, **kw):
        super().__init__(t0, t1, shot=shot, **kw)
        self.dir = str(_unpack(shot))
        self.quads = np.array(json.loads((BOOK / f"{shot}.json").read_text())["cover"], np.float32)
        self.n = SHOTS[shot]["frames"]

    def render(self, t):
        T, T0 = self.out_time(t), self.out_time(self.t0)
        T1 = self.out_time(self.t1) if self.t1 else T0 + 10
        i = int(np.clip(round((T - T0 - self.start) * FPS * self.speed), 0, self.n - 1))
        u = clamp((T - T0) / max(1e-3, T1 - T0))
        k = (self.push[0] + (self.push[1] - self.push[0]) * u) / OVER
        M = np.array([[k, 0, (W - k * RW) / 2], [0, k, (H - k * RH) / 2]], np.float32)

        def warp(img, sx, sy):
            m = M.copy()
            m[:, 0] *= sx
            m[:, 1] *= sy
            return cv2.warpAffine(img, m, (W, H), flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE).astype(np.float32)

        w = smooth((i - (self.n - 1 - SETTLE)) / SETTLE) if self.n > 1 else 1.0   # into the full-size resting frame
        out = warp(_hold(self.shot), 1.0, 1.0) if w > 0 else 0.0
        if w < 1:
            out = out * w + warp(_frame(f"{self.dir}/f{i:03d}.jpg"), RW / SW, RH / SH) * (1 - w)
        if self.gain != 1.0:
            out *= self.gain
        if self.sheen_at is not None:
            p = (t - self.sheen_at) / 1.5
            if 0 < p < 1:
                band = _band()
                w = band.shape[1] // 3
                x0 = int((1 - p) * 2 * w)                  # the bar travels left to right across the cover
                src = np.float32([[0, 0], [w, 0], [w, band.shape[0]], [0, band.shape[0]]])
                dst = self.quads[i] * k + M[:, 2]
                Hm = cv2.getPerspectiveTransform(src, dst.astype(np.float32))
                lay = cv2.warpPerspective(np.ascontiguousarray(band[:, x0:x0 + w]), Hm, (W, H), flags=cv2.INTER_LINEAR)
                out += lay[..., None] * (np.array([255, 236, 190], np.float32) * 0.22 * math.sin(math.pi * p))
        return np.clip(out, 0, 255)


# ---------------------------------------------------------------- build (Blender)
def _textures():
    """Spine, foil masks and page edges as PNG files for the materials."""
    from PIL import Image, ImageDraw, ImageFont
    WORK.mkdir(parents=True, exist_ok=True)
    cover = Image.open(ASSETS / "images" / "book_cover.jpg").convert("RGB")
    a = np.asarray(cover)
    hsv = np.asarray(cover.convert("HSV")).astype(np.float32) / 255
    h, s, v = hsv[..., 0], hsv[..., 1], hsv[..., 2]
    ch, cw = h.shape
    yy, xx = np.mgrid[0:ch, 0:cw]
    painting = (xx > 0.15 * cw) & (xx < 0.85 * cw) & (yy > 0.29 * ch) & (yy < 0.745 * ch)
    foil = ((h > 0.07) & (h < 0.17) & (s > 0.30) & (v > 0.45) & ~painting).astype(np.uint8) * 255
    Image.fromarray(foil).filter(__import__("PIL.ImageFilter", fromlist=["x"]).GaussianBlur(0.8)).save(WORK / "cover_foil.png")
    navy = tuple(int(x) for x in np.median(a[:, :12].reshape(-1, 3), axis=0))
    gold = (226, 190, 110)
    # spine: drawn lying down, then turned so that it reads from the top down (letters' heads toward the front)
    L, T = 2280, 220
    sp, mk = Image.new("RGB", (L, T), navy), Image.new("L", (L, T), 0)
    for im, col in ((sp, gold), (mk, 255)):
        d = ImageDraw.Draw(im)
        title, size = "THE MILITARY HISTORY OF THE KINGDOM OF SWEDEN", 80
        while d.textlength(title, font=ImageFont.truetype(str(ASSETS / "fonts" / "Cinzel-600.ttf"), size)) > L * 0.66:
            size -= 2
        f1 = ImageFont.truetype(str(ASSETS / "fonts" / "Cinzel-600.ttf"), size)
        f2 = ImageFont.truetype(str(ASSETS / "fonts" / "Cinzel-600.ttf"), int(size * 0.8))
        d.text((L * 0.06, T / 2), title, font=f1, fill=col, anchor="lm")
        d.text((L * 0.945, T / 2), "AQEEL LOABI", font=f2, fill=col, anchor="rm")
        for x in (L * 0.03, L * 0.755, L * 0.972):
            d.line([(x, T * 0.22), (x, T * 0.78)], fill=col, width=5)
    sp.rotate(-90, expand=True).save(WORK / "spine.png")
    mk.rotate(-90, expand=True).save(WORK / "spine_foil.png")
    # page edges: fine lines across the thickness
    rng = np.random.default_rng(5)
    lines = 0.80 + 0.16 * rng.random(240)
    lines = np.convolve(lines, [0.25, 0.5, 0.25], "same")
    col = np.array([236, 226, 204], np.float32)
    pg = (lines[None, :, None] * col).clip(0, 255).astype(np.uint8)
    Image.fromarray(np.repeat(pg, 64, 0)).save(WORK / "pages_u.png")                    # varies along u
    Image.fromarray(np.repeat(pg, 64, 0).transpose(1, 0, 2)).save(WORK / "pages_v.png")  # varies along v
    return tuple(c / 255 for c in navy)


def _blender(bpy_dir, shots, spp, test):
    sys.path.insert(0, bpy_dir)
    import bpy
    import mathutils
    from bpy_extras.object_utils import world_to_camera_view
    navy = _textures()
    lin = tuple(((c + 0.055) / 1.055) ** 2.4 if c > 0.04045 else c / 12.92 for c in navy)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.engine = "CYCLES"
    sc.cycles.device = "CPU"
    sc.cycles.samples = spp
    sc.cycles.use_denoising = True
    sc.cycles.use_adaptive_sampling = False
    sc.cycles.seed = 7
    sc.cycles.use_animated_seed = False            # the same noise pattern every frame: no flicker in the dark
    sc.render.use_persistent_data = True
    sc.render.threads_mode = "FIXED"
    sc.render.threads = 4
    sc.cycles.max_bounces, sc.cycles.glossy_bounces, sc.cycles.diffuse_bounces = 4, 3, 2
    sc.cycles.transmission_bounces = sc.cycles.volume_bounces = 0
    sc.cycles.caustics_reflective = sc.cycles.caustics_refractive = False
    sc.render.image_settings.file_format = "PNG"
    sc.render.image_settings.color_mode = "RGB"
    sc.render.dither_intensity = 1.0
    views = [i.identifier for i in type(sc.view_settings).bl_rna.properties["view_transform"].enum_items]
    sc.view_settings.view_transform = "Filmic" if "Filmic" in views else "Standard"
    world = bpy.data.worlds.new("w")
    sc.world = world
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs[0].default_value = (0.003, 0.006, 0.014, 1)

    x0, x1, z0, z1, y0, y1 = -BW / 2, BW / 2, -BH / 2, BH / 2, -BT / 2, BT / 2
    V = [(x0, y0, z0), (x1, y0, z0), (x1, y0, z1), (x0, y0, z1), (x0, y1, z0), (x1, y1, z0), (x1, y1, z1), (x0, y1, z1)]
    F = [(0, 1, 2, 3),      # front cover (faces -y)
         (4, 0, 3, 7),      # spine (x = x0): u from the back to the front, v up
         (5, 4, 7, 6),      # back cover
         (1, 5, 6, 2),      # fore-edge: u across the thickness
         (3, 2, 6, 7),      # top: v across the thickness
         (4, 5, 1, 0)]      # bottom
    me = bpy.data.meshes.new("book")
    me.from_pydata(V, [], F)
    me.update()
    uv = me.uv_layers.new(name="uv")
    quad = [(0, 0), (1, 0), (1, 1), (0, 1)]
    for poly in me.polygons:
        for k, li in enumerate(poly.loop_indices):
            uv.data[li].uv = quad[k]
    book = bpy.data.objects.new("book", me)
    sc.collection.objects.link(book)

    def mat(name, color=None, image=None, foil=None, rough=0.4, coat=0.0, bevel=0.0007):
        m = bpy.data.materials.new(name)
        m.use_nodes = True
        nt = m.node_tree
        b = nt.nodes["Principled BSDF"]
        if image:
            t = nt.nodes.new("ShaderNodeTexImage")
            t.image = bpy.data.images.load(str(image))
            t.extension = "EXTEND"
            nt.links.new(t.outputs["Color"], b.inputs["Base Color"])
        else:
            b.inputs["Base Color"].default_value = tuple(color) + (1,)
        b.inputs["Roughness"].default_value = rough
        if foil:                                    # gold foil: metal, smoother than the laminate around it
            f = nt.nodes.new("ShaderNodeTexImage")
            f.image = bpy.data.images.load(str(foil))
            f.image.colorspace_settings.name = "Non-Color"
            f.extension = "EXTEND"
            mul = nt.nodes.new("ShaderNodeMath")
            mul.operation = "MULTIPLY"
            mul.inputs[1].default_value = 0.8
            nt.links.new(f.outputs["Color"], mul.inputs[0])
            nt.links.new(mul.outputs[0], b.inputs["Metallic"])
            mr = nt.nodes.new("ShaderNodeMapRange")
            mr.inputs["To Min"].default_value = rough
            mr.inputs["To Max"].default_value = 0.26
            nt.links.new(f.outputs["Color"], mr.inputs["Value"])
            nt.links.new(mr.outputs[0], b.inputs["Roughness"])
        if "Coat Weight" in b.inputs:
            b.inputs["Coat Weight"].default_value = coat
            b.inputs["Coat Roughness"].default_value = 0.12
        if bevel and not os.environ.get("BOOK3D_NOBEVEL"):   # rounded-looking edges without changing the box
            bv = nt.nodes.new("ShaderNodeBevel")
            bv.samples = 4
            bv.inputs["Radius"].default_value = bevel
            nt.links.new(bv.outputs["Normal"], b.inputs["Normal"])
        return m

    me.materials.append(mat("cover", image=ASSETS / "images" / "book_cover.jpg", foil=WORK / "cover_foil.png",
                            rough=0.36, coat=0.2))
    me.materials.append(mat("spine", image=WORK / "spine.png", foil=WORK / "spine_foil.png", rough=0.40, coat=0.28))
    me.materials.append(mat("back", color=lin, rough=0.40, coat=0.28))
    me.materials.append(mat("pages_u", image=WORK / "pages_u.png", rough=0.85))
    me.materials.append(mat("pages_v", image=WORK / "pages_v.png", rough=0.85))
    for poly, mi in zip(me.polygons, (0, 1, 2, 3, 4, 4)):
        poly.material_index = mi

    bpy.ops.mesh.primitive_plane_add(size=10, location=(0, 0, z0 - 0.0004))
    floor = bpy.context.object
    fm = mat("floor", color=(0.008, 0.012, 0.022), rough=0.17, bevel=0)
    nz = fm.node_tree.nodes.new("ShaderNodeTexNoise")       # the polish is not perfectly even
    nz.inputs["Scale"].default_value = 9.0
    mr = fm.node_tree.nodes.new("ShaderNodeMapRange")
    mr.inputs["To Min"].default_value = 0.13
    mr.inputs["To Max"].default_value = 0.23
    fm.node_tree.links.new(nz.outputs["Fac"], mr.inputs["Value"])
    fm.node_tree.links.new(mr.outputs[0], fm.node_tree.nodes["Principled BSDF"].inputs["Roughness"])
    floor.data.materials.append(fm)

    # The lamps light the book only: the polished floor mirrors the book, not four glaring lamps.
    only_book = bpy.data.collections.new("only_book")
    only_book.objects.link(book)
    only_floor = bpy.data.collections.new("only_floor")
    only_floor.objects.link(floor)

    def area(loc, size, power, col, target=(0, 0, 0), receivers=only_book):
        bpy.ops.object.light_add(type="AREA", location=loc)
        L = bpy.context.object
        L.data.size = size
        L.data.energy = power
        L.data.color = col
        L.rotation_euler = (mathutils.Vector(target) - mathutils.Vector(loc)).to_track_quat("-Z", "Y").to_euler()
        L.light_linking.receiver_collection = receivers

    # warm key, high on the right: its sheen crosses the cover while the book turns and is gone when it rests
    area((0.9, -0.7, 0.75), 0.7, 27, (1.0, 0.88, 0.70))
    area((-0.7, -0.4, 0.25), 0.9, 5.5, (0.55, 0.70, 1.0))     # cool fill
    area((-0.25, 0.6, 0.35), 0.3, 12, (1.0, 0.78, 0.45))      # gold rim from behind
    area((0.0, -0.5, 0.9), 1.2, 3.0, (0.85, 0.9, 1.0))        # soft top light, keeps the painting readable

    bpy.ops.object.camera_add()
    cam = bpy.context.object
    cam.data.lens = 85
    cam.data.sensor_fit = "VERTICAL"
    cam.data.dof.use_dof = not os.environ.get("BOOK3D_NODOF")
    cam.data.dof.focus_object = book
    cam.data.dof.aperture_fstop = 5.6
    sc.camera = cam
    sc.render.resolution_x, sc.render.resolution_y = RW, RH      # the corner projection below needs the film's shape
    corners = [mathutils.Vector(p) for p in ((x0, y0, z1), (x1, y0, z1), (x1, y0, z0), (x0, y0, z0))]  # TL TR BR BL

    import time
    for shot in shots:
        n = SHOTS[shot]["frames"]
        out = WORK / ("test" if test else shot)
        out.mkdir(parents=True, exist_ok=True)
        quads = []
        todo = [n - 1] if test == 1 else sorted({0, n // 3, n - 1}) if test else range(n)
        for i in range(n):
            yaw, dist, height, look = pose(shot, i)
            book.rotation_euler = (0, 0, math.radians(yaw))
            loc = mathutils.Vector((0.0, -dist, height))
            cam.location = loc
            cam.rotation_euler = (mathutils.Vector((0, 0, look)) - loc).to_track_quat("-Z", "Y").to_euler()
            bpy.context.view_layer.update()
            q = []
            for c in corners:
                p = world_to_camera_view(sc, cam, book.matrix_world @ c)
                q.append([round(p.x * RW, 2), round((1 - p.y) * RH, 2)])
            quads.append(q)
            if i not in todo:
                continue
            jobs = [(f"f{i:03d}.png", SW, SH, spp)] if n > 1 else []
            cut = SHOTS[shot].get("cutout")
            floor.hide_render = sc.render.film_transparent = bool(cut)
            sc.render.image_settings.color_mode = "RGBA" if cut else "RGB"
            if cut:
                jobs.append(("hold.png", cut[0], cut[1], spp * 3))
            elif i == n - 1:
                jobs.append(("hold.png", SW, SH, spp) if test else ("hold.png", RW, RH, spp * 3))
            for fname, rw, rh, samples in jobs:
                path = out / (f"{shot}_{fname}" if test else fname)
                if path.exists() and not test:
                    continue
                sc.render.resolution_x, sc.render.resolution_y, sc.cycles.samples = rw, rh, samples
                sc.render.filepath = str(path)
                t = time.time()
                bpy.ops.render.render(write_still=True)
                print(f"{shot} {fname} ({i + 1}/{n}): {time.time() - t:.1f}s", flush=True)
        if not test:
            BOOK.mkdir(parents=True, exist_ok=True)
            if not SHOTS[shot].get("cutout"):
                (BOOK / f"{shot}.json").write_text(json.dumps(dict(size=[RW, RH], cover=quads)))
            pack(shot)


def pack(shot):
    from PIL import Image
    BOOK.mkdir(parents=True, exist_ok=True)
    if SHOTS[shot].get("cutout"):
        Image.open(WORK / shot / "hold.png").save(BOOK / f"{shot}.png")
        return print("packed", shot, "(cut-out)")
    Image.open(WORK / shot / "hold.png").convert("RGB").save(BOOK / f"{shot}.jpg", quality=96, subsampling=0)
    if SHOTS[shot]["frames"] == 1:
        return print("packed", shot, "(still)")
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-framerate", str(FPS), "-start_number", "0", "-i",
                    str(WORK / shot / "f%03d.png"), "-c:v", "libx264", "-preset", "slow", "-crf", "13", "-g", "1",
                    "-pix_fmt", "yuv420p", "-color_range", "tv", str(BOOK / f"{shot}.mp4")], check=True)
    print("packed", shot, round((BOOK / f"{shot}.mp4").stat().st_size / 1e6, 1), "MB")


if __name__ == "__main__":
    a = sys.argv[1:]
    if a and a[0] == "build":
        spp = int(a[a.index("--spp") + 1]) if "--spp" in a else 10
        names = [x for x in a[2:] if x in SHOTS] or list(SHOTS)
        _blender(a[1], names, spp, 1 if "--test1" in a else 2 if "--test" in a else 0)
    elif a and a[0] == "pack":
        for name in (a[1:] or list(SHOTS)):
            pack(name)
    else:
        print(__doc__)
