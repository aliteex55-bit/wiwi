"""Repaint small regions of a generated still with SDXL inpainting (the same RealVisXL model as genimages.py),
for faults the review found that OpenCV inpainting cannot fix: a face, or an object that should not be there.

Usage: python3 src/inpaint.py MODEL_DIR KEY:SEED[:NAME] ...
       reads assets/images/<folder>/<KEY>_<SEED>.jpg, writes assets/images/<folder>/<NAME or KEY>.jpg
Committed: vasa_c:12:vasa (history/vasa.jpg), sword_v:12:sword_v (vikings/sword_v.jpg).

For each fix in FIXES a square window around its box is cut out of the 1536x2688 picture, enlarged to
1024x1024, repainted inside a feathered mask of the box and put back through the same feathered mask, so the
rest of the picture keeps its pixels. Fixes run in order, each on the result of the one before.
"""
import sys
from pathlib import Path

import numpy as np
import torch
from diffusers import AutoencoderKL, DPMSolverSDEScheduler, StableDiffusionXLInpaintPipeline, UNet2DConditionModel
from PIL import Image, ImageFilter
from transformers import CLIPTextModel, CLIPTextModelWithProjection, CLIPTokenizer

sys.path.insert(0, str(Path(__file__).resolve().parent))
from genimages import HIST_STYLE, ROOT, SHOTS, spec  # noqa: E402

PAINT_NEG = ("photograph, text, letters, watermark, signature, deformed, disfigured, blurry, bad anatomy, "
             "deformed eyes, eye patch, extra fingers, extra limbs")
SWORD_NEG = "jewel, gemstone, gold, letters, inscription, text, watermark, blurry, deformed"

# box (x0, y0, x1, y1) in the 1536x2688 picture; pad: context around the box; strength: how much is repainted;
# grow/feather: mask margin and softness in picture pixels
FIXES = {
    ("vasa_c", 12): [
        # an empty red cloak lies on the rock under Vasa's feet: snow and rock instead
        dict(box=(575, 1514, 880, 1810), pad=170, strength=0.9, grow=18, feather=14, seed=3,
             prompt="snow-covered grey granite boulder, deep white snow, 19th century oil painting, " + HIST_STYLE),
        # a dark band runs from the cap down over his left eye: both eyes, a plain red cap brim
        dict(box=(806, 818, 884, 878), pad=150, strength=0.55, grow=8, feather=10, seed=5,
             prompt="face of a bearded Swedish nobleman with both eyes open looking ahead, red cap, "
                    "19th century oil painting, " + HIST_STYLE),
        # melted face of the peasant right of Vasa
        dict(box=(985, 1150, 1062, 1262), pad=140, strength=0.6, grow=8, feather=10, seed=7,
             prompt="face of a bearded Swedish peasant in a fur cap, 19th century oil painting, " + HIST_STYLE),
    ],
    ("sword_v", 12): [
        # a black stone set in the middle of the guard: plain forged iron
        dict(box=(716, 530, 776, 592), pad=120, strength=0.6, grow=6, feather=8, seed=3, neg=SWORD_NEG,
             prompt="plain forged iron sword crossguard, dark wool background, museum photograph"),
    ],
}


def feathered(size, box, grow, feather):
    m = Image.new("L", size, 0)
    x0, y0, x1, y1 = box
    m.paste(255, (x0 - grow, y0 - grow, x1 + grow, y1 + grow))
    return m.filter(ImageFilter.GaussianBlur(feather)) if feather else m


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
    x0, y0, x1, y1 = fix["box"]
    cx, cy = (x0 + x1) // 2, (y0 + y1) // 2
    half = max(x1 - x0, y1 - y0) // 2 + fix["pad"]
    wx0, wy0 = max(0, min(W - 2 * half, cx - half)), max(0, min(H - 2 * half, cy - half))
    win = (wx0, wy0, wx0 + 2 * half, wy0 + 2 * half)
    crop = img.crop(win)
    local = (x0 - wx0, y0 - wy0, x1 - wx0, y1 - wy0)
    s = 1024 / crop.size[0]
    m_big = feathered((1024, 1024), [round(v * s) for v in local], round(fix["grow"] * s), round(fix["feather"] * s))
    torch.manual_seed(fix["seed"])
    g = torch.Generator("cpu").manual_seed(fix["seed"])
    with torch.no_grad():
        out = pipe(prompt=fix["prompt"], negative_prompt=fix.get("neg", PAINT_NEG), image=crop.resize((1024, 1024),
                   Image.LANCZOS), mask_image=m_big, strength=fix["strength"], num_inference_steps=10,
                   guidance_scale=1.6, width=1024, height=1024, generator=g).images[0]
    out = out.resize(crop.size, Image.LANCZOS)
    m = feathered(crop.size, local, fix["grow"], fix["feather"])
    img.paste(Image.composite(out, crop, m), win[:2])
    return img


def main(argv):
    model_dir, jobs = argv[0], [a.split(":") for a in argv[1:]]
    torch.set_num_threads(4)
    pipe = load(model_dir)
    stage = ROOT / "build" / "inpaint"
    stage.mkdir(parents=True, exist_ok=True)
    for job in jobs:
        key, seed, name = job[0], int(job[1]), job[2] if len(job) > 2 else job[0]
        folder = spec(key)[2]
        img = Image.open(folder / f"{key}_{seed}.jpg").convert("RGB")
        for i, fix in enumerate(FIXES[(key, seed)]):
            img = repaint(pipe, img, fix)
            img.save(stage / f"{name}_fix{i}.jpg", quality=93)      # each stage, for review
            print(f"{key}_{seed}: fix {i} done", flush=True)
        img.save(folder / f"{name}.jpg", quality=93)
        print(f"{name}.jpg written", flush=True)


if __name__ == "__main__":
    main(sys.argv[1:])
