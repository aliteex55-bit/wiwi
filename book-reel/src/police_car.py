"""Build the night street image for "Escalating gang crime.": a Swedish police Volvo V90 in the real livery.

A diffusion model cannot draw the Swedish markings (it invents chequerboards), so the car is generated plain
white and the livery is painted on in code, panel by panel, like vinyl on a real car:

    python3 src/police_car.py base MODEL_DIR [--seeds 41,42]   # plain white V90, RealVisXL V5 Lightning (as genimages.py)
    python3 src/police_car.py livery                           # decals, light bar, plate -> WORK/livery.png
    python3 src/police_car.py harmonise MODEL_DIR              # low-strength img2img so the decals sit in the photo
    python3 src/police_car.py final ESRGAN_X2_PTH              # crisp text again, 2x Real-ESRGAN, write the assets

WORK defaults to build/police_car (git-ignored); override with --work DIR on any sub-command.
Outputs: assets/images/modern/police_lights.jpg (1536x2688) and police_lights_glow.png (768x1344, 8-bit grey:
white where the blue emergency lights and their reflections are; the renderer pulses it additively as strobes).

The livery follows photographs of a 2017 police V90 (front three-quarter view): white car, a few LARGE blocks of
blue (#0A3A9E) and fluorescent yellow-green (#CDEB10), POLIS on the front door and bonnet, the police arms on the
rear door, call sign on the front wing, full-width low LED bar. The photographs were reference only; no pixel
of them is used. The number plate and call sign are invented.
"""
import sys
import time
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "assets" / "images" / "modern"
WORK = ROOT / "build" / "police_car"
W, H = 768, 1344                  # SDXL portrait bucket close to 9:16

SEED = 41                         # the seed whose panel coordinates are recorded below
PROMPT = ("car photography, front three-quarter view of a white 2018 Volvo V90 estate car parked on a wet asphalt "
          "street at night, eye level, side of the car and all four doors visible, whole car in frame, plain glossy "
          "white paint, lit by street lamps, Swedish concrete apartment blocks with lit windows behind, puddles, "
          "reflections, empty street, cinematic photograph, 35mm film, cold blue tones, film grain, realistic")
NEG = ("aerial view, top view, view from above, front view, people, person, police markings, stripes, decals, "
       "stickers, text, letters, watermark, taxi sign, sedan, SUV, old car, black car, second car, cropped car, "
       "cartoon, painting, illustration, 3d render, lowres, blurry, deformed, oversaturated")


# ---------------------------------------------------------------- diffusion (two-phase, as src/genimages.py)
def encode(model_dir, prompt, neg):
    """Text embeddings; the text encoders are freed before the UNet is loaded (15 GB machine)."""
    import torch
    from diffusers import StableDiffusionXLPipeline
    from transformers import CLIPTextModel, CLIPTextModelWithProjection, CLIPTokenizer
    tok = CLIPTokenizer.from_pretrained(model_dir, subfolder="tokenizer")
    tok2 = CLIPTokenizer.from_pretrained(model_dir, subfolder="tokenizer_2")
    te = CLIPTextModel.from_pretrained(model_dir, subfolder="text_encoder", variant="fp16", torch_dtype=torch.bfloat16)
    te2 = CLIPTextModelWithProjection.from_pretrained(model_dir, subfolder="text_encoder_2", variant="fp16",
                                                      torch_dtype=torch.bfloat16)
    pipe = StableDiffusionXLPipeline(vae=None, text_encoder=te, text_encoder_2=te2, tokenizer=tok, tokenizer_2=tok2,
                                     unet=None, scheduler=None)
    with torch.no_grad():
        emb = pipe.encode_prompt(prompt, prompt_2=prompt, device="cpu", num_images_per_prompt=1,
                                 do_classifier_free_guidance=True, negative_prompt=neg, negative_prompt_2=neg)
    del pipe, te, te2
    return emb


def load_unet_vae(model_dir):
    import torch
    from diffusers import AutoencoderKL, DPMSolverSDEScheduler, UNet2DConditionModel
    unet = UNet2DConditionModel.from_pretrained(model_dir, subfolder="unet", variant="fp16", torch_dtype=torch.bfloat16)
    vae = AutoencoderKL.from_pretrained(model_dir, subfolder="vae", variant="fp16", torch_dtype=torch.float32)
    sched = DPMSolverSDEScheduler.from_pretrained(model_dir, subfolder="scheduler", use_karras_sigmas=True)
    return unet, vae, sched


def decode(vae, lat):
    import torch
    with torch.no_grad():
        img = vae.decode(lat.float() / vae.config.scaling_factor).sample
    return ((img[0].clamp(-1, 1) + 1) * 127.5).permute(1, 2, 0).round().to(torch.uint8).numpy()


def cmd_base(model_dir, seeds, prompt=PROMPT, tag="base"):
    """Plain white V90 on a wet night street, one PNG per seed in WORK."""
    import torch
    from diffusers import StableDiffusionXLPipeline
    torch.set_num_threads(4)
    pe, npe, ppe, nppe = encode(model_dir, prompt, NEG)
    unet, vae, sched = load_unet_vae(model_dir)
    pipe = StableDiffusionXLPipeline(vae=vae, text_encoder=None, text_encoder_2=None, tokenizer=None,
                                     tokenizer_2=None, unet=unet, scheduler=sched)
    for seed in seeds:
        t = time.time()
        with torch.no_grad():
            lat = pipe(prompt_embeds=pe, negative_prompt_embeds=npe, pooled_prompt_embeds=ppe,
                       negative_pooled_prompt_embeds=nppe, width=W, height=H, num_inference_steps=6,
                       guidance_scale=1.6, generator=torch.Generator("cpu").manual_seed(seed),
                       output_type="latent").images
        Image.fromarray(decode(vae, lat)).save(WORK / f"{tag}_{seed}.png")
        print(f"{tag} seed {seed}: {time.time() - t:.0f}s", flush=True)


# ---------------------------------------------------------------- livery: colours and flat artwork
BLUE, LIME = (10, 58, 158), (205, 235, 16)        # #0A3A9E and #CDEB10 (lime, not golden)
GOLD, LED = (242, 194, 48), (30, 91, 255)
SANS = "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf"   # Arial Bold metrics; stand-in for the police face
LUMA = np.array([0.299, 0.587, 0.114], dtype=np.float32)
SS = 4                                            # oversampling of the decal sheets
CALL_SIGN, PLATE = "34-5120", "RXK 47B"           # both invented
FILM_GAIN, REFLEX = 1.12, 0.22                    # films are retro-reflective: a little brighter than paint in the light


def lettering(text, colour, size=200, track=0.05, squeeze=1.0, font=SANS):
    """Flat RGBA word cropped to its cap height; track = extra letter-spacing in em."""
    f = ImageFont.truetype(font, size)
    _, y0, _, y1 = f.getbbox("H")
    adv = [f.getlength(c) + track * size for c in text]
    im = Image.new("RGBA", (int(sum(adv) - track * size) + 2, y1 - y0), (0, 0, 0, 0))
    d, x = ImageDraw.Draw(im), 0
    for c, a in zip(text, adv):
        d.text((x, -y0), c, font=f, fill=tuple(colour) + (255,))
        x += a
    return im if squeeze == 1.0 else im.resize((int(im.width * squeeze), im.height), Image.LANCZOS)


def emblem_art(h=640):
    """The police arms as they read from a few metres: crowned blue shield with three gold crowns over crossed
    gold fasces and an oak wreath. Kept small and incidental, as on a real car in a street scene."""
    s = h / 320
    im = Image.new("RGBA", (int(260 * s), h), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    P = lambda pts: [(x * s, y * s) for x, y in pts]
    gold, dark = GOLD + (255,), (150, 108, 20, 255)
    for a, b in (((34, 118), (226, 306)), ((226, 118), (34, 306))):                 # fasces
        d.line(P([a, b]), fill=dark, width=int(20 * s))
        d.line(P([a, b]), fill=gold, width=int(13 * s))
    d.ellipse(P([(20, 128), (240, 318)]), outline=dark, width=int(24 * s))            # wreath
    d.ellipse(P([(23, 131), (237, 315)]), outline=gold, width=int(17 * s))
    shield = [(60, 100), (200, 100), (200, 196), (188, 238), (160, 268), (130, 286), (100, 268), (72, 238), (60, 196)]
    d.polygon(P(shield), fill=(11, 61, 145, 255))
    d.line(P(shield + shield[:2]), fill=gold, width=int(7 * s), joint="curve")
    for cx, cy in ((98, 146), (162, 146), (130, 212)):                                # three open crowns
        d.polygon(P([(cx - 20, cy + 14), (cx - 24, cy - 12), (cx - 11, cy + 1), (cx, cy - 18), (cx + 11, cy + 1),
                     (cx + 24, cy - 12), (cx + 20, cy + 14)]), fill=gold)
    d.pieslice(P([(74, 22), (186, 150)]), 180, 360, fill=gold)                         # royal crown
    d.pieslice(P([(92, 44), (168, 138)]), 180, 360, fill=(170, 30, 36, 255))
    d.line(P([(130, 30), (130, 92)]), fill=gold, width=int(12 * s))
    d.rectangle(P([(70, 84), (190, 100)]), fill=gold)
    d.ellipse(P([(119, 4), (141, 26)]), fill=gold)
    return im


def plate_art(text=PLATE, h=220):
    """Swedish number plate (520 x 110 mm): black on reflective white, blue EU band with S."""
    w, b = int(h * 520 / 110), max(2, h // 30)
    im = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    d.rounded_rectangle((0, 0, w - 1, h - 1), radius=h // 8, fill=(238, 240, 238, 255), outline=(24, 24, 26, 255), width=b)
    band = int(h * 0.40)
    d.rounded_rectangle((b, b, band, h - 1 - b), radius=h // 10, fill=(0, 51, 153, 255))
    d.rectangle((band - h // 10, b, band, h - 1 - b), fill=(0, 51, 153, 255))
    cx, cy, r = (b + band) / 2, h * 0.34, h * 0.13
    for k in range(12):
        x, y = cx + r * np.cos(k * np.pi / 6), cy + r * np.sin(k * np.pi / 6)
        d.ellipse((x - h * 0.016, y - h * 0.016, x + h * 0.016, y + h * 0.016), fill=(255, 204, 0, 255))
    s_ = lettering("S", (255, 255, 255), size=int(h * 0.30))
    im.alpha_composite(s_, (int(cx - s_.width / 2), int(h * 0.62)))
    t = lettering(text, (18, 18, 20), size=int(h * 0.86), track=0.03, squeeze=0.80)
    im.alpha_composite(t, (int(band + (w - band - t.width) / 2), int((h - t.height) / 2)))
    return im


class Sheet:
    """Decal sheet over a box of the image (base px), flat colours with alpha, drawn SS times oversampled."""

    def __init__(self, box, scale):
        self.box, self.scale, self.k = box, scale, scale * SS
        self.size = (int((box[2] - box[0]) * self.k), int((box[3] - box[1]) * self.k))
        self.im = Image.new("RGBA", self.size, (0, 0, 0, 0))

    def xy(self, pts):
        return [((x - self.box[0]) * self.k, (y - self.box[1]) * self.k) for x, y in pts]

    def poly(self, pts, colour, cut=(), keep=None):
        """Filled polygon. cut = ellipses (cx, cy, rx, ry) left bare (wheel arches); keep = polygon to clip to."""
        m = Image.new("L", self.size, 0)
        d = ImageDraw.Draw(m)
        d.polygon(self.xy(pts), fill=255)
        for cx, cy, rx, ry in cut:
            d.ellipse(self.xy([(cx - rx, cy - ry), (cx + rx, cy + ry)]), fill=0)
        if keep:
            k = Image.new("L", self.size, 0)
            ImageDraw.Draw(k).polygon(self.xy(keep), fill=255)
            m = Image.composite(m, k, k)
        self.im.paste(tuple(colour) + (255,), (0, 0), m)

    def stamp(self, art, quad):
        """Warp flat RGBA artwork onto the quad (TL, TR, BR, BL): lettering and badges in perspective."""
        import cv2
        q = np.float32(self.xy(quad))
        w = max(2, int(max(np.linalg.norm(q[1] - q[0]), np.linalg.norm(q[2] - q[3]))))
        h = max(2, int(max(np.linalg.norm(q[3] - q[0]), np.linalg.norm(q[2] - q[1]))))
        a = np.asarray(art.resize((w, h), Image.LANCZOS).convert("RGBa"))
        M = cv2.getPerspectiveTransform(np.float32([[0, 0], [w, 0], [w, h], [0, h]]), q)
        warped = cv2.warpPerspective(a, M, self.size, flags=cv2.INTER_LINEAR)
        self.im.alpha_composite(Image.fromarray(warped, "RGBa").convert("RGBA"))

    def result(self, shape, soft=0.45):
        """Premultiplied float RGBA (0..1) on the full image grid, edges softened like cut film seen by a lens."""
        import cv2
        a = np.asarray(self.im.convert("RGBa"), dtype=np.float32) / 255
        h, w = a.shape[0] // SS, a.shape[1] // SS
        a = a[:h * SS, :w * SS].reshape(h, SS, w, SS, 4).mean((1, 3))
        a = cv2.GaussianBlur(a, (0, 0), soft * self.scale)
        out = np.zeros(tuple(shape[:2]) + (4,), np.float32)
        x0, y0 = int(self.box[0] * self.scale), int(self.box[1] * self.scale)
        out[y0:y0 + h, x0:x0 + w] = a
        return out


def lay_film(img, film):
    """Vinyl on paint: the film colour multiplies the shading underneath, so door gaps, reflections and shadows
    survive; where the paint is brightly lit the retro-reflective film returns a little extra."""
    lum = (img @ LUMA / 255)[..., None]
    return img * (1 - film[..., 3:] + film[..., :3] * (FILM_GAIN + REFLEX * lum))


def lay_solid(img, solid):
    """Opaque parts that bring their own shading (light bar, plate)."""
    return img * (1 - solid[..., 3:]) + solid[..., :3] * 255


def main(argv):
    global WORK
    if "--work" in argv:
        i = argv.index("--work")
        WORK = Path(argv[i + 1])
        argv = argv[:i] + argv[i + 2:]
    seeds = [SEED]
    if "--seeds" in argv:
        i = argv.index("--seeds")
        seeds = [int(s) for s in argv[i + 1].split(",")]
        argv = argv[:i] + argv[i + 2:]
    WORK.mkdir(parents=True, exist_ok=True)
    cmd = argv[0]
    if cmd == "base":
        cmd_base(argv[1], seeds)
    else:
        raise SystemExit(__doc__)


if __name__ == "__main__":
    main(sys.argv[1:])
