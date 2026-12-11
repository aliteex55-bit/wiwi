"""Masks for the motion layers (src/motion.py), rebuilt from recipes kept here.

usage:  python3 src/motion_masks.py [KEY_NAME ...]          build (all, or e.g. v_river_rus_water)
        python3 src/motion_masks.py --sheet OUT.jpg [...]    picture | each mask over the picture, for checking
        python3 src/motion_masks.py --sam DIR                 path of the SAM weights (default: SAM_DIR below)

Output: assets/motion/<key>_<name>.png, greyscale, the size of the stored picture (assets/images/<name>),
white = 1. All coordinates in a recipe are KEY-FRAME px, the units of PaintingScene k0/k1 (half the render size:
the stored pixels of a supplied painting, half the stored pixels of a generated 1536x2688 still).

A recipe is a list of steps applied in order to a mask that starts empty:
    ("add" | "sub" | "mul", SOURCE[, feather])     union (max) / cut out / intersect with a source, softened by
                                                   a Gaussian of `feather` key px
    ("grow" | "shrink", r)                         dilate / erode by r key px
    ("open" | "close", r)                          remove specks / fill gaps up to r key px
    ("feather", r)                                 Gaussian blur of r key px
    ("despeckle", area)                            drop islands and holes smaller than area key px^2
    ("level", lo, hi)                              remap lo..hi to 0..1 (sharpen a soft mask)
SOURCE:
    ("poly", [(x, y), ...])                        polygon
    ("ellipse", cx, cy, rx, ry)
    ("lum", lo, hi[, soft])                        picture luminance 0..255 between lo and hi (soft ramp)
    ("sat", lo, hi[, soft])                        saturation 0..255 (HSV)
    ("hue", lo, hi[, soft])                        OpenCV hue 0..180
    ("depth", lo, hi[, soft])                      depth map (0 far .. 1 near) between lo and hi
    ("sam", [(x, y, 1 | 0), ...][, box])           Segment Anything (facebook/sam-vit-base, Apache-2.0) from points
                                                   (1 = on the object, 0 = not) and an optional box (x0, y0, x1, y1);
                                                   results are cached in build/motion_sam/, so a rebuild without the
                                                   model gives the same masks
    ("mask", name)                                 another mask of the same still (built earlier in the recipe dict)
Flow PNGs (water_flow field=): ("flow", [((x0, y0), (x1, y1)), ...], vmax, sigma) in place of a step list draws a
direction field from strokes (each stroke = a direction at its points, spread with a Gaussian of sigma key px).
"""
import hashlib
import json
import os
import sys

import cv2
import numpy as np
from PIL import Image

sys.path.insert(0, os.path.dirname(__file__))
from common import ASSETS, BUILD  # noqa: E402
import motion  # noqa: E402

SAM_DIR = "/tmp/claude-0/s/187354265210/scratchpad/models/sam-vit-base"
SAM_CACHE = BUILD / "motion_sam"

# ---------------------------------------------------------------- recipes
_BOAT_SAM = [
    # hull: bow, middle, stern, waterline
    (330, 840, 1), (560, 820, 1), (520, 760, 1), (150, 760, 1), (450, 880, 1),
    # the four men
    (230, 600, 1), (390, 600, 1), (262, 690, 1), (420, 660, 1), (410, 560, 1),
    # oars (blades on the left, the long one to the bottom left)
    (35, 760, 1), (25, 786, 1), (70, 850, 1), (130, 820, 1), (330, 803, 1), (100, 741, 1),
    # not: water, reflection, bank
    (300, 1000, 0), (120, 900, 0), (450, 980, 0), (650, 700, 0), (60, 650, 0), (700, 950, 0),
]

RECIPES = {
    # ---- the Rus rowing boat on a misty river (full cut 48.2): the river flows past the moored boat
    "v_river_rus": {
        "hold": [
            ("add", ("sam", _BOAT_SAM)), ("level", 0.45, 0.55),
            ("close", 3), ("despeckle", 60),
            ("grow", 1.5), ("feather", 0.8),
        ],
        "water": [
            ("add", ("poly", [(0, 556), (200, 558), (340, 566), (430, 590), (480, 640), (560, 740), (598, 820),
                              (612, 866), (660, 884), (768, 892), (768, 1344), (0, 1344)]), 5),
        ],
    },
    # ---- the street in Iraq (full 11.6, reel 11.15): the smoke over the far end of the street
    "m_iraq_ruins": {
        "hold": [
            # palm fronds and trunks, the lamp post and the buildings in front of / next to the plume: everything
            # that is darker than the smoke and the haze, inside the plume's surroundings
            ("add", ("lum", 0, 118, 18)),
            ("mul", ("poly", [(150, 150), (720, 150), (768, 300), (768, 760), (150, 760)])),
            # the three palms right of the plume, whole (their hazy fronds too, which the smoke veils)
            ("add", ("sam", [(680, 380, 1), (690, 560, 1), (600, 330, 1), (740, 290, 1), (560, 450, 1),
                             (450, 450, 0), (600, 520, 0), (520, 300, 0)])),
            ("add", ("sam", [(620, 620, 1), (640, 700, 1), (560, 650, 1), (680, 640, 1),
                             (470, 640, 0), (600, 560, 0)])),
            ("add", ("sam", [(550, 720, 1), (545, 800, 1), (480, 720, 1), (600, 730, 1), (450, 650, 0),
                             (520, 640, 0)])),
            ("level", 0.4, 0.6),
            ("close", 2), ("despeckle", 30), ("grow", 2), ("feather", 0.8),
        ],
        "smoke": [
            ("add", ("poly", [(392, 300), (435, 262), (520, 262), (595, 330), (630, 450), (630, 600), (600, 680),
                              (540, 715), (455, 720), (405, 670), (388, 560), (382, 420)]), 15),
        ],
    },
}


# ---------------------------------------------------------------- interpreter
def _picture(key):
    import scenes
    v = scenes.PAINTINGS[key]
    name, scale = v if isinstance(v, tuple) else (v, 2.0)
    im = np.asarray(Image.open(ASSETS / "images" / name).convert("RGB"))
    return name, im, 2.0 / scale          # stored px per key px


def _sam(img, points, box, k):
    pts = [[float(x * k), float(y * k)] for x, y, _ in points]
    labels = [int(lb) for _, _, lb in points]
    tag = hashlib.sha1(json.dumps([img.shape, int(img[::97, ::89].sum()), pts, labels, box]).encode()).hexdigest()[:16]
    SAM_CACHE.mkdir(parents=True, exist_ok=True)
    cp = SAM_CACHE / f"{tag}.png"
    if cp.exists():
        return np.asarray(Image.open(cp), np.float32) / 255.0
    import torch
    from transformers import SamModel, SamProcessor
    torch.set_num_threads(4)
    proc = SamProcessor.from_pretrained(SAM_DIR)
    net = SamModel.from_pretrained(SAM_DIR, use_safetensors=True).eval()
    kw = dict(input_points=[[pts]], input_labels=[[labels]])
    if box is not None:
        kw["input_boxes"] = [[[b * k for b in box]]]
    inp = proc(images=Image.fromarray(img), return_tensors="pt", **kw)
    with torch.no_grad():
        out = net(**inp, multimask_output=True)
    masks = proc.image_processor.post_process_masks(out.pred_masks, inp["original_sizes"], inp["reshaped_input_sizes"],
                                                    binarize=False)[0][0]
    best = int(out.iou_scores[0, 0].argmax())
    m = torch.sigmoid(masks[best]).numpy().astype(np.float32)
    Image.fromarray((m * 255 + 0.5).astype(np.uint8)).save(cp)
    print(f"  sam: {len(pts)} points, iou {[round(float(v), 3) for v in out.iou_scores[0, 0]]} -> {best}", flush=True)
    return m


def _ramp(v, lo, hi, soft):
    if soft <= 0:
        return ((v >= lo) & (v <= hi)).astype(np.float32)
    return np.clip(np.minimum((v - lo) / soft + 0.5, (hi - v) / soft + 0.5), 0, 1).astype(np.float32)


def _source(src, key, img, k, built):
    h, w = img.shape[:2]
    kind = src[0]
    if kind == "poly":
        m = np.zeros((h, w), np.uint8)
        cv2.fillPoly(m, [np.round(np.array(src[1], np.float64) * k * 8).astype(np.int32)], 255, cv2.LINE_AA, 3)
        return m.astype(np.float32) / 255
    if kind == "ellipse":
        m = np.zeros((h, w), np.uint8)
        _, cx, cy, rx, ry = src
        cv2.ellipse(m, (int(cx * k * 8), int(cy * k * 8)), (int(rx * k * 8), int(ry * k * 8)), 0, 0, 360, 255, -1,
                    cv2.LINE_AA, 3)
        return m.astype(np.float32) / 255
    if kind == "lum":
        v = cv2.cvtColor(img, cv2.COLOR_RGB2GRAY).astype(np.float32)
        return _ramp(v, src[1], src[2], src[3] if len(src) > 3 else 0)
    if kind in ("sat", "hue"):
        hsv = cv2.cvtColor(img, cv2.COLOR_RGB2HSV).astype(np.float32)
        v = hsv[..., 1] if kind == "sat" else hsv[..., 0]
        return _ramp(v, src[1], src[2], src[3] if len(src) > 3 else 0)
    if kind == "depth":
        import depthfx
        name = _picture(key)[0]
        d = cv2.imread(str(depthfx.depth_file(name)), cv2.IMREAD_UNCHANGED).astype(np.float32) / 65535.0
        d = cv2.resize(d, (w, h), interpolation=cv2.INTER_CUBIC)
        return _ramp(d, src[1], src[2], src[3] if len(src) > 3 else 0)
    if kind == "sam":
        return _sam(img, src[1], src[2] if len(src) > 2 else None, k)
    if kind == "mask":
        return built[src[1]]
    raise ValueError(f"unknown mask source {src!r}")


def _disk(r):
    n = max(1, int(round(r))) * 2 + 1
    return cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (n, n))


def run(key, steps, img, k, built):
    h, w = img.shape[:2]
    m = np.zeros((h, w), np.float32)
    for st in steps:
        op = st[0]
        if op in ("add", "sub", "mul"):
            s = _source(st[1], key, img, k, built)
            if len(st) > 2 and st[2]:
                s = cv2.GaussianBlur(s, (0, 0), st[2] * k)
            m = np.maximum(m, s) if op == "add" else m * (1 - s) if op == "sub" else m * s
        elif op == "grow":
            m = cv2.dilate(m, _disk(st[1] * k))
        elif op == "shrink":
            m = cv2.erode(m, _disk(st[1] * k))
        elif op == "open":
            m = cv2.morphologyEx(m, cv2.MORPH_OPEN, _disk(st[1] * k))
        elif op == "close":
            m = cv2.morphologyEx(m, cv2.MORPH_CLOSE, _disk(st[1] * k))
        elif op == "feather":
            m = cv2.GaussianBlur(m, (0, 0), st[1] * k)
        elif op == "level":
            m = np.clip((m - st[1]) / (st[2] - st[1]), 0, 1)
        elif op == "despeckle":
            b = (m > 0.5).astype(np.uint8)
            area = st[1] * k * k
            for inv in (0, 1):
                n, lab, stats, _ = cv2.connectedComponentsWithStats(b ^ inv, connectivity=8)
                small = np.nonzero(stats[:, cv2.CC_STAT_AREA] < area)[0]
                small = small[small > 0]
                if len(small):
                    sel = np.isin(lab, small)
                    m = np.where(sel, float(inv), m).astype(np.float32)
                    b = (m > 0.5).astype(np.uint8)
        else:
            raise ValueError(f"unknown mask step {st!r}")
    return np.clip(m, 0, 1)


def flow_png(strokes, vmax, sigma, shape, k):
    """Direction field from strokes -> RGB uint8 (R, G = 128 + 127 v / vmax; B = coverage)."""
    h, w = shape
    acc = np.zeros((h, w, 3), np.float32)
    for (x0, y0), (x1, y1), *rest in strokes:
        speed = rest[0] if rest else vmax
        d = np.array([x1 - x0, y1 - y0], np.float32)
        d = d / max(np.linalg.norm(d), 1e-6) * speed
        line = np.zeros((h, w), np.float32)
        cv2.line(line, (int(x0 * k), int(y0 * k)), (int(x1 * k), int(y1 * k)), 1.0, max(1, int(sigma * k * 0.5)))
        line = cv2.GaussianBlur(line, (0, 0), sigma * k)
        acc[..., 0] += line * d[0]
        acc[..., 1] += line * d[1]
        acc[..., 2] += line
    v = acc[..., :2] / np.maximum(acc[..., 2:], 1e-6)
    cov = np.clip(acc[..., 2] / max(acc[..., 2].max() * 0.3, 1e-6), 0, 1)
    rgb = np.dstack([128 + 127 * np.clip(v[..., 0] / vmax, -1, 1), 128 + 127 * np.clip(v[..., 1] / vmax, -1, 1),
                     cov * 255])
    return (rgb + 0.5).astype(np.uint8)


def build(only=()):
    motion.MOTION.mkdir(parents=True, exist_ok=True)
    for key, rec in RECIPES.items():
        todo = [n for n in rec if not only or f"{key}_{n}" in only or key in only]
        if not todo:
            continue
        name, img, k = _picture(key)
        built = {}
        for n, steps in rec.items():
            if isinstance(steps, tuple) and steps[0] == "flow":
                rgb = flow_png(steps[1], steps[2], steps[3], img.shape[:2], k)
                Image.fromarray(rgb).save(motion.mask_path(key, n))
                continue
            m = run(key, steps, img, k, built)
            built[n] = m
            if n in todo:
                Image.fromarray((m * 255 + 0.5).astype(np.uint8)).save(motion.mask_path(key, n))
                print(f"{key}_{n}.png  {m.shape[1]}x{m.shape[0]}  cover {m.mean():.3f}", flush=True)


def sheet(out, only=()):
    rows = []
    for key, rec in RECIPES.items():
        if only and key not in only:
            continue
        _, img, _ = _picture(key)
        hh = 900
        ww = int(img.shape[1] * hh / img.shape[0])
        base = cv2.resize(img, (ww, hh), interpolation=cv2.INTER_AREA).astype(np.float32)
        cells = [base]
        for n in rec:
            p = motion.mask_path(key, n)
            if not p.exists():
                continue
            m = np.asarray(Image.open(p).convert("L").resize((ww, hh), Image.BILINEAR), np.float32)[..., None] / 255
            col = np.array([255, 40, 40] if "hold" in n else [40, 160, 255], np.float32)
            cells.append(base * (1 - 0.55 * m) + col * 0.55 * m)
        rows.append(np.concatenate(cells, 1))
    wmax = max(r.shape[1] for r in rows)
    rows = [np.pad(r, ((0, 0), (0, wmax - r.shape[1]), (0, 0))) for r in rows]
    Image.fromarray(np.clip(np.concatenate(rows, 0), 0, 255).astype(np.uint8)).save(out, quality=88)


if __name__ == "__main__":
    import argparse
    ap = argparse.ArgumentParser()
    ap.add_argument("only", nargs="*")
    ap.add_argument("--sheet", default=None)
    ap.add_argument("--sam", default=None)
    a = ap.parse_args()
    if a.sam:
        SAM_DIR = a.sam
    if a.sheet:
        sheet(a.sheet, a.only)
    else:
        build(a.only)
