"""Repaint small regions of a generated still with SDXL inpainting (the same RealVisXL model as genimages.py),
for faults the review found that OpenCV inpainting cannot fix (an object that should not be there).

Usage: python3 src/inpaint.py MODEL_DIR KEY:SEED[:NAME] ...
       reads assets/images/<folder>/<KEY>_<SEED>.jpg, writes assets/images/<folder>/<NAME or KEY>.jpg
       SEED "final" repairs the committed <KEY>.jpg in place (for pictures whose seed file is gone)
       KEY:faces repairs faces, hands and bodies. It always starts from a saved base picture, so it can be run
       again and again while the fixes are tuned: for a generated still the base is <folder>/<KEY>_base.jpg
       (a copy of the committed <KEY>.jpg, made on the first run); for a painting supplied with the narration
       (SUPPLIED below) it is the untouched copy in assets/images/original/. It writes the committed picture;
       for a supplied painting it also deletes the HD copy, so `python3 src/depthfx.py hd ESRGAN.pth` makes it
       again from the repaired picture. These fixes live in src/repairs/<KEY>.py, one file per picture.
Each repaint is cached in build/inpaint/cache (by its settings and the pixels it starts from), so a rerun after
changing one fix only repaints that one and any later fix whose window it touched.
Committed: sword_x:13:sword_x, river_rus:12:river_rus (in vikings/), home_front:final, ski_patrol_b:12,
now_stockholm_b:12 (modern/). baltic_ship_b:12 was repaired too, but the ship is no longer in the film.

For each fix in FIXES a square window around its box is cut out of the 1536x2688 picture, enlarged to
1024x1024, repainted inside a feathered mask of the box and put back through the same feathered mask, so the
rest of the picture keeps its pixels. Fixes run in order, each on the result of the one before.
A fix with kind="recolour" repaints nothing: it moves the colour of a polygon onto that of a reference box
(in Lab), for a part of an object the model drew in the wrong material. kind="clone" copies the pixels dy below
the box into it, to continue a straight object (a blade) over something that should not be there. Neither
needs the model. kind="desat" takes the colour out of one band of hues over the whole picture (a garment the
model tinted the wrong colour).
"""
import hashlib
import shutil
import sys
from pathlib import Path

import cv2
import numpy as np
import torch
from diffusers import AutoencoderKL, DPMSolverSDEScheduler, StableDiffusionXLInpaintPipeline, UNet2DConditionModel
from PIL import Image, ImageDraw, ImageFilter
from transformers import CLIPTextModel, CLIPTextModelWithProjection, CLIPTokenizer

sys.path.insert(0, str(Path(__file__).resolve().parent))
from genimages import ROOT, spec  # noqa: E402

PAINT_NEG = ("photograph, text, letters, watermark, signature, deformed, disfigured, blurry, bad anatomy, "
             "deformed eyes, eye patch, extra fingers, extra limbs")

# the near half of the river boat's hull came out light grey, like painted metal; the far half is tarred oak
HULL = [(166, 1380), (210, 1395), (290, 1450), (345, 1530), (440, 1588), (520, 1605), (660, 1612), (860, 1615),
        (860, 1790), (760, 1775), (620, 1750), (480, 1715), (360, 1675), (270, 1630), (210, 1580), (180, 1520),
        (168, 1450)]

# the rope ladder beside the mast of the sea-going ship, from the yard down to the foot of the sail
LADDER = [(810, 1105), (822, 1200), (848, 1300), (856, 1400), (868, 1500), (888, 1600), (902, 1700), (922, 1790),
          (962, 1790), (950, 1700), (932, 1600), (912, 1500), (898, 1400), (882, 1300), (860, 1200), (834, 1105)]
SHIP_PAINT_NEG = ("rope ladder, ratlines, rungs, net, mast, spar, text, watermark, signature, blurry, deformed")

# the paintings supplied with the narration, by their key in scenes.PAINTINGS (sizes vary; boxes in their pixels)
SUPPLIED = {"charge": "swedish_charge.jpg", "ice": "march_across_ice.jpg", "poltava": "poltava_retreat.jpg",
            "women": "women_home_front.jpg"}

# box (x0, y0, x1, y1) in the 1536x2688 picture, or poly: a polygon in its place; pad: context around the box;
# strength: how much is repainted; grow/feather: mask margin and softness in picture pixels
FIXES = {
    ("baltic_ship_b", 12): [
        # a rope ladder (ratlines) runs down the sail beside the mast: Viking ships had plain rope shrouds
        dict(poly=LADDER, pad=110, strength=0.85, grow=6, feather=6, seed=5, neg=SHIP_PAINT_NEG,
             prompt="oil painting, plain undyed wool square sail with soft vertical folds, one thin rope"),
    ],
    ("sword_x", 13): [
        # a second guard plate and a leather band between it and the crossguard: a Viking sword has one guard,
        # and the blade runs straight up to it. Continue the blade from just below.
        dict(kind="clone", box=(640, 716, 962, 862), dy=124, feather=8),
    ],
    ("home_front", "final"): [
        # a third arm in a grey knitted sleeve reaches across the old woman's coat: paint her dark coat back in
        dict(poly=[(410, 1838), (470, 1832), (560, 1848), (600, 1900), (590, 1990), (540, 1995), (470, 1950),
                   (410, 1945)], pad=130, strength=0.9, grow=10, feather=10, seed=4,
             prompt="photograph, front of a dark brown wool winter coat, grey knitted scarf hanging down, dusk",
             neg="hand, fingers, arm, sleeve, glove, cup, text, watermark, blurry, deformed"),
    ],
    ("ski_patrol_b", 12): [
        # the snow suits came out pale blue; Swedish snow camouflage is off-white to grey
        dict(kind="desat", hues=(170, 250), soft=20, keep=0.25),
        # a third, short ski pole with its own basket hangs beside the middle skier's left boot: paint it out as snow
        dict(poly=[(671, 2110), (684, 2110), (680, 2160), (681, 2186), (637, 2186), (637, 2160), (663, 2158)],
             pad=120, strength=0.9, grow=4, feather=6, seed=3,
             prompt="photograph, trampled grey snow on a ski track in a pine forest, soft shadows",
             neg="ski pole, pole, stick, basket, ski, boot, leg, text, watermark, blurry, deformed"),
    ],
    ("now_stockholm_b", 12): [
        # the long block beside the street came out as a melted roof with fused dormers
        dict(poly=[(1215, 660), (1310, 705), (1305, 800), (1230, 960), (1160, 1100), (1100, 1230), (870, 1220),
                   (900, 1130), (960, 1020), (1030, 880), (1100, 800), (1150, 720)], pad=100, strength=0.6,
             grow=6, feather=8, seed=3,
             prompt="aerial photograph at blue hour, long pitched dark metal roof with a straight ridge and a "
                    "regular row of small dormer windows, even light snow",
             neg="melted, blobs, deformed, text, watermark, blurry, tower, spire"),
        # the street beside it is a glowing smear with blobs along the kerb
        dict(poly=[(1300, 700), (1380, 620), (1340, 820), (1300, 1000), (1240, 1250), (1180, 1450), (1140, 1600),
                   (1060, 1600), (1110, 1300), (1170, 1100), (1240, 940)], pad=100, strength=0.6, grow=6,
             feather=8, seed=3,
             prompt="aerial photograph at blue hour, snowy city street with wet asphalt, tyre tracks, a neat row "
                    "of parked cars along the kerb, warm street lamps",
             neg="blobs, smear, glow, deformed, text, watermark, people"),
    ],
    ("river_rus", 12): [
        # grey sample: the light near hull; ref: the oak of the far hull. The colour fades out between ramp x0..x1
        dict(kind="recolour", poly=HULL, grey=(200, 1450, 450, 1700), ref=(820, 1640, 1050, 1740), ramp=(520, 780),
             light=(0.42, 6), feather=5),
    ],
}


def feathered(size, box, grow, feather, poly=None):
    """Mask of the box (or of the polygon, when given), grown by `grow` pixels and blurred by `feather`."""
    m = Image.new("L", size, 0)
    if poly:
        ImageDraw.Draw(m).polygon(poly, fill=255)
        if grow:
            m = m.filter(ImageFilter.MaxFilter(2 * grow + 1))
    else:
        x0, y0, x1, y1 = box
        m.paste(255, (x0 - grow, y0 - grow, x1 + grow, y1 + grow))
    return m.filter(ImageFilter.GaussianBlur(feather)) if feather else m


def recolour(img, fix):
    W, H = img.size
    m = Image.new("L", (W, H), 0)
    ImageDraw.Draw(m).polygon(fix["poly"], fill=255)
    m = cv2.GaussianBlur(np.asarray(m, np.float32) / 255, (0, 0), fix["feather"])
    r0, r1 = fix["ramp"]
    w = (m * np.clip((r1 - np.arange(W)) / (r1 - r0), 0, 1)[None, :])[..., None]
    lab = cv2.cvtColor(np.asarray(img), cv2.COLOR_RGB2LAB).astype(np.float32)
    gx0, gy0, gx1, gy1 = fix["grey"]
    rx0, ry0, rx1, ry1 = fix["ref"]
    g, r = lab[gy0:gy1, gx0:gx1].reshape(-1, 3), lab[ry0:ry1, rx0:rx1].reshape(-1, 3)
    t = (lab - g.mean(0)) / (g.std(0) + 1e-3) * r.std(0) + r.mean(0)
    t[..., 0] = lab[..., 0] * fix["light"][0] + fix["light"][1]
    out = np.clip(lab * (1 - w) + t * w, 0, 255).astype(np.uint8)
    return Image.fromarray(cv2.cvtColor(out, cv2.COLOR_LAB2RGB))


def clone(img, fix):
    x0, y0, x1, y1 = fix["box"]
    dy, f = fix["dy"], fix["feather"]
    src = img.crop((x0, y0 + dy, x1, y1 + dy))
    m = Image.new("L", (x1 - x0, y1 - y0), 0)
    m.paste(255, (f, f, x1 - x0 - f, y1 - y0 - f))
    img.paste(src, (x0, y0), m.filter(ImageFilter.GaussianBlur(f / 2)))
    return img


def desat(img, fix):
    hsv = cv2.cvtColor(np.asarray(img), cv2.COLOR_RGB2HSV).astype(np.float32)
    h0, h1 = fix["hues"]                                       # degrees
    hue = hsv[..., 0] * 2
    w = np.clip(np.minimum(hue - h0, h1 - hue) / fix["soft"], 0, 1)
    hsv[..., 1] *= 1 - (1 - fix["keep"]) * w
    return Image.fromarray(cv2.cvtColor(np.clip(hsv, 0, 255).astype(np.uint8), cv2.COLOR_HSV2RGB))


def load(model_dir):
    tok = CLIPTokenizer.from_pretrained(model_dir, subfolder="tokenizer")
    tok2 = CLIPTokenizer.from_pretrained(model_dir, subfolder="tokenizer_2")
    te = CLIPTextModel.from_pretrained(model_dir, subfolder="text_encoder", variant="fp16", torch_dtype=torch.bfloat16)
    te2 = CLIPTextModelWithProjection.from_pretrained(model_dir, subfolder="text_encoder_2", variant="fp16",
                                                      torch_dtype=torch.bfloat16)
    unet = UNet2DConditionModel.from_pretrained(model_dir, subfolder="unet", variant="fp16", torch_dtype=torch.bfloat16)
    vae = AutoencoderKL.from_pretrained(model_dir, subfolder="vae", variant="fp16", torch_dtype=torch.float32)
    sched = DPMSolverSDEScheduler.from_pretrained(model_dir, subfolder="scheduler", use_karras_sigmas=True)
    return StableDiffusionXLInpaintPipeline(vae=vae, text_encoder=te, text_encoder_2=te2, tokenizer=tok,
                                            tokenizer_2=tok2, unet=unet, scheduler=sched)


def repaint(pipe, img, fix):
    W, H = img.size
    poly = fix.get("poly")
    if poly:
        xs, ys = [p[0] for p in poly], [p[1] for p in poly]
        fix = dict(fix, box=(min(xs), min(ys), max(xs), max(ys)))
    x0, y0, x1, y1 = fix["box"]
    cx, cy = (x0 + x1) // 2, (y0 + y1) // 2
    half = max(x1 - x0, y1 - y0) // 2 + fix["pad"]
    wx0, wy0 = max(0, min(W - 2 * half, cx - half)), max(0, min(H - 2 * half, cy - half))
    win = (wx0, wy0, wx0 + 2 * half, wy0 + 2 * half)
    crop = img.crop(win)
    local = (x0 - wx0, y0 - wy0, x1 - wx0, y1 - wy0)
    s = 1024 / crop.size[0]
    lpoly = [(x - wx0, y - wy0) for x, y in poly] if poly else None
    m_big = feathered((1024, 1024), [round(v * s) for v in local], round(fix["grow"] * s), round(fix["feather"] * s),
                      [(x * s, y * s) for x, y in lpoly] if poly else None)
    src = crop.resize((1024, 1024), Image.LANCZOS)
    neg, steps = fix.get("neg", PAINT_NEG), fix.get("steps", 10)
    h = hashlib.sha1(repr((fix["prompt"], neg, fix["strength"], fix["seed"], steps)).encode())
    h.update(src.tobytes())
    h.update(m_big.tobytes())
    cached = CACHE / (h.hexdigest() + ".png")
    if cached.exists():
        out = Image.open(cached).convert("RGB")
    else:
        pipe = pipe()
        torch.manual_seed(fix["seed"])
        g = torch.Generator("cpu").manual_seed(fix["seed"])
        with torch.no_grad():
            out = pipe(prompt=fix["prompt"], negative_prompt=neg, image=src, mask_image=m_big,
                       strength=fix["strength"], num_inference_steps=steps, guidance_scale=1.6, width=1024,
                       height=1024, generator=g).images[0]
        out.save(cached)
    out = out.resize(crop.size, Image.LANCZOS)
    m = feathered(crop.size, local, fix["grow"], fix["feather"], lpoly)
    img.paste(Image.composite(out, crop, m), win[:2])
    return img


CACHE = ROOT / "build" / "inpaint" / "cache"


def _load_repairs():
    """Add the fixes of src/repairs/<key>.py (each defines FIXES = {(key, "faces"): [...]})."""
    import importlib.util
    for f in sorted((Path(__file__).resolve().parent / "repairs").glob("*.py")):
        sp = importlib.util.spec_from_file_location("repairs_" + f.stem, f)
        mod = importlib.util.module_from_spec(sp)
        sp.loader.exec_module(mod)
        for k, v in mod.FIXES.items():
            FIXES[k] = FIXES.get(k, []) + list(v)


_load_repairs()


def main(argv):
    model_dir, jobs = argv[0], [a.split(":") for a in argv[1:]]
    torch.set_num_threads(4)
    loaded = []

    def pipe():                                                 # the model is loaded only if a repaint is not cached
        if not loaded:
            loaded.append(load(model_dir))
        return loaded[0]
    stage = ROOT / "build" / "inpaint"
    CACHE.mkdir(parents=True, exist_ok=True)
    for job in jobs:
        key, name = job[0], job[2] if len(job) > 2 else job[0]
        seed = job[1] if job[1] in ("final", "faces") else int(job[1])
        supplied = seed == "faces" and key in SUPPLIED
        if seed == "faces":                                     # always from the same saved base picture
            if supplied:
                folder, file = ROOT / "assets" / "images", SUPPLIED[key]
                base = folder / "original" / file
            else:
                folder, file = spec(key)[2], f"{key}.jpg"
                base = folder / f"{key}_base.jpg"
            if not base.exists():
                base.parent.mkdir(exist_ok=True)
                shutil.copy2(folder / file, base)
            img = Image.open(base).convert("RGB")
            name, out_path = Path(file).stem, folder / file
        else:
            folder = spec(key)[2]
            img = Image.open(folder / (f"{key}.jpg" if seed == "final" else f"{key}_{seed}.jpg")).convert("RGB")
            out_path = folder / f"{name}.jpg"
        for i, fix in enumerate(FIXES[(key, seed)]):
            if fix.get("kind") == "recolour":
                img = recolour(img, fix)
            elif fix.get("kind") == "clone":
                img = clone(img, fix)
            elif fix.get("kind") == "desat":
                img = desat(img, fix)
            else:
                img = repaint(pipe, img, fix)
            img.save(stage / f"{name}_fix{i}.jpg", quality=93)      # each stage, for review
            print(f"{key}_{seed}: fix {i} done", flush=True)
        img.save(out_path, quality=95 if supplied else 93)
        if supplied:
            (folder / "hd" / out_path.name).unlink(missing_ok=True)   # made again from the repaired picture
        print(f"{out_path.name} written", flush=True)


if __name__ == "__main__":
    main(sys.argv[1:])
