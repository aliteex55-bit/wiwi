"""Build the night street image for "Escalating gang crime.": a Swedish police Volvo V90 in the real livery.

A diffusion model cannot draw the Swedish markings (it invents chequerboards), so the car is generated plain
white and the livery is painted on in code, panel by panel, like vinyl on a real car:

    python3 src/police_car.py base MODEL_DIR [--seeds 41,42,43,44]   # plain white V90 (RealVisXL V5 Lightning)
    python3 src/police_car.py extend MODEL_DIR         # move the frame by SHIFT, outpaint the top and right strips
    python3 src/police_car.py upscale ESRGAN_X2_PTH    # 2x Real-ESRGAN -> assets/images/modern/police_lights_43.jpg
    python3 src/police_car.py final                    # decals, plate, light bar and its light at 2x -> the assets
    python3 src/police_car.py livery                   # optional quick look at base resolution

MODEL_DIR and ESRGAN_X2_PTH are those of src/genimages.py; run the first three under `flock /tmp/heavy.lock`.
Intermediate files go to WORK = build/police_car (git-ignored); override with --work DIR on any sub-command.
Outputs: assets/images/modern/police_lights.jpg (1536x2688) and police_lights_glow.png (768x1344, 8-bit grey:
white on the lit blue lenses, grey on their reflection in the wet road; scenes.PaintingScene(glow=...) pulses
it as strobes, so the picture itself carries the lamps only at a steady medium level).

The livery follows photographs of a 2017 police V90 (front three-quarter view): white car, a few LARGE blocks of
blue (#0A3A9E) and fluorescent yellow-green (#CDEB10), POLIS on the front door and bonnet, the police arms on the
rear door, call sign on the front wing, full-width low LED bar. The photographs were reference only; no pixel
of them is used. The number plate and the call sign are invented. Lettering: Liberation Sans Bold (SIL OFL).
The panel coordinates below belong to seed 43 and its SHIFT; another seed needs them read off again.
After a rebuild refresh the depth map:  python3 src/depthfx.py build --force m_police_lights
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

SEED = 43                         # the seed whose panel coordinates are recorded below
SHIFT = (-40, 128)                # the generated frame is moved left and down (top and right edge outpainted) so
#                                   that the car sits inside the Reel's safe band, clear of the right-hand icons
EXT_PROMPT = ("pale plastered apartment block facade at night, rows of windows, balconies, drainpipe, red brick "
              "wall on the right, street lamp light, cinematic photograph, 35mm film, cold tones, film grain, realistic")
EXT_NEG = "car, people, person, text, letters, watermark, cartoon, painting, illustration, lowres, blurry"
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
FILM_GAIN, REFLEX = 1.0, 0.15
LIT = 0.7                                         # steady level of the lamps in the picture; the strobe adds the rest                    # films are retro-reflective: a little brighter than paint in the light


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
    """Decal sheet over a box of the generated image (its own px; SHIFT is applied when the sheet is laid on the
    moved frame), flat colours with alpha, drawn SS times oversampled."""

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
        x0, y0 = int((self.box[0] + SHIFT[0]) * self.scale), int((self.box[1] + SHIFT[1]) * self.scale)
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


# ---------------------------------------------------------------- panel geometry of base seed 43 (768x1344 px)
# Read off the generated image with an enlarged pixel grid. The car is seen from its front right at about 42 degrees,
# camera at grille height: horizon y 402, about 135 px per metre at the B-pillar.
def belt(x): return 366.5 + 0.0296 * (x - 230)        # bottom edge of the side windows
def sill(x): return 468.5 + 0.0526 * (x - 228)        # bottom edge of the doors
def clad(x): return 452.5 + 0.045 * (x - 218)         # top of the lower door cladding = bottom of the block row
def row(x): return clad(x) - 0.29 * (sill(x) - belt(x))   # top of the block row


ARCH_F, ARCH_R = (453, 463, 47, 63), (187, 464, 34, 52)        # wheel-arch flares (cx, cy, rx, ry), left bare
BOX = (120, 270, 704, 480)                                     # part of the image the decal sheets cover
FILMS = [  # (colour, polygon, arches to cut): the few LARGE blocks, front of the car on the right
    # front wing: yellow-green from the door edge to above the wheel, full height
    (LIME, [(385, 373), (403, 370), (411, 378.8), (445, 381.8), (453, 382.3), (446, 402), (447, 462),
            (386.3, 460.5), (383.9, 463), (382, 438), (380.6, 413), (381, 388)], [ARCH_F]),
    # the bonnet stripe comes down over the wing in front of the wheel: blue, to under the headlamp
    (BLUE, [(453, 382.3), (480, 388.3), (491, 391.3), (487, 400.5), (500.5, 418), (523, 420.3), (526, 446),
            (499, 449), (447, 449), (446, 402)], [ARCH_F]),
    # one lower row on the doors: blue, yellow-green across the B-pillar gap, blue
    (BLUE, [(325, row(325)), (381.3, row(381.3)), (383.6, clad(383.6) - .5), (325, clad(325) - .5)], []),
    (LIME, [(262, row(262)), (325, row(325)), (325, clad(325) - .5), (262, clad(262) - .5)], []),
    (BLUE, [(203, row(203)), (262, row(262)), (262, clad(262) - .5), (217, clad(217) - .5), (212.8, 446.5),
            (205.5, 430)], []),
    # rear quarter: yellow-green behind the rear door, then blue next to the tail lamp, yellow-green corner below
    (LIME, [(164, 364.6), (199.2, 369.2), (198.3, 381), (195.3, 393.5), (197.3, 413), (204.3, 429), (211.8, 446),
            (216, 453), (155, 453), (158, 424)], [ARCH_R]),
    (BLUE, [(164, 364.6), (152.5, 365.8), (146.5, 375), (139.5, 389), (133.5, 399), (133, 403), (152, 424),
            (158, 424)], [ARCH_R]),
    (LIME, [(131.5, 405), (150.5, 426), (158, 440), (158, 458), (137, 456.5), (131.5, 446)], [ARCH_R]),
    # fluorescent film around the glasshouse: roof edge, A- and D-pillar, mirror housing
    (LIME, [(186, 325.5), (200, 322.5), (240, 315.8), (287, 310.2), (327, 307.2), (348, 310.5), (350.5, 316.5),
            (327, 312.8), (287, 315.8), (240, 321.5), (200, 328.3), (186, 331.5)], []),
    (LIME, [(349, 317.5), (356, 314.5), (398.5, 363.5), (382.5, 367.5)], []),
    (LIME, [(184, 328), (187.5, 330.5), (171, 362), (161, 359)], []),
    (LIME, [(326.5, 353), (359, 352.5), (360, 362.5), (346, 366), (329, 365)], []),
    # bonnet: a wide and a narrow blue stripe along the near edge, one along the far edge
    (BLUE, [(416, 373.5), (436, 373.2), (508, 388.5), (541, 395.5), (512, 395.5), (480, 387.6), (445, 381),
            (412, 378)], []),
    (BLUE, [(446, 371.3), (458, 371.3), (549, 392.5), (541, 393.3)], []),
    (BLUE, [(556, 366.5), (572, 367.3), (664, 387.5), (684, 399.5), (672, 398), (652, 387.8)], []),
    # front bumper: yellow-green corner under the headlamp, small blue block beside the plate
    (LIME, [(523, 420.3), (565, 423), (584, 420.5), (586, 437.5), (571, 442.5), (526, 445)], []),
    (BLUE, [(590, 441), (612.5, 442), (613, 458.5), (592, 457)], []),
    (BLUE, [(671.5, 441.5), (683, 441), (682, 455), (671, 456.8)], []),
]
TRIM = [   # film on black pillars (no white paint to shade it): two strips on the B-pillar, one on the C-pillar
    [(294.6, 316.3), (298.4, 316), (298.9, 366.3), (295.1, 366.5)],
    [(301.2, 315.8), (305, 315.5), (305.5, 366.8), (301.7, 367)],
    [(239.3, 322.5), (242.8, 322), (231.3, 366), (227.8, 366)],
]
# lettering and badges: quads TL, TR, BR, BL
Q_POLIS = [(299, 393.4), (369, 395.4), (369, 425.6), (299, 423)]            # front door, between handle line and row
Q_BONNET = [(544, 386.5), (626, 383.5), (648, 389.5), (566, 392.5)]       # base of the letters towards the grille
Q_ARMS = [(240.5, 385.5), (260, 386), (260, 423), (240.5, 422.2)]         # rear door
Q_CALL = [(388, 384), (418, 385.5), (418, 393), (388, 391.3)]             # top of the wing block near the A-pillar
Q_PLATE = [(615, 442), (669.2, 441.3), (668.2, 457), (615.3, 459.2)]
# light bar above the B-pillar, on the roof rails: face towards the front of the car, and the near end
BAR_FRONT = [(323, 290), (429, 298.4), (429, 308.4), (323, 301.5)]
BAR_END = [(297, 292.6), (323, 290), (323, 301.5), (297, 303.8)]
FEET = [[(303, 302.8), (315, 302), (315, 309.2), (303, 309.6)], [(331, 301.8), (342, 302.6), (342, 309.6), (331, 309.2)],
        [(411, 306.5), (421, 307.3), (421, 311.5), (411, 311)]]
GROUND_Y = 510                                                             # where the tyres meet the road


def quad_pt(q, u, v):
    """Point at (u, v) in 0..1 of a quad TL, TR, BR, BL (bilinear: fine for these small, nearly affine faces)."""
    q = np.float32(q)
    top, bot = q[0] + (q[1] - q[0]) * u, q[3] + (q[2] - q[3]) * u
    return tuple(top + (bot - top) * v)


def decals(shape, scale):
    """The film sheet (multiplied onto the paint), the solid sheet (own shading) and the emission of the lit lenses."""
    film, solid, emit = Sheet(BOX, scale), Sheet(BOX, scale), Sheet(BOX, scale)
    for colour, pts, cut in FILMS:
        film.poly(pts, colour, cut)
    for pts in TRIM:
        solid.poly(pts, tuple(int(c * 0.62) for c in LIME))
    film.stamp(lettering("POLIS", BLUE, track=0.06), Q_POLIS)
    film.stamp(lettering("POLIS", BLUE, track=0.16), Q_BONNET)
    film.stamp(lettering(CALL_SIGN, BLUE, track=0.03), Q_CALL)
    film.stamp(emblem_art(), Q_ARMS)
    plate = np.asarray(plate_art(), dtype=np.float32) * np.array([0.80, 0.83, 0.86, 1.0], dtype=np.float32)
    solid.stamp(Image.fromarray(plate.astype(np.uint8), "RGBA"), Q_PLATE)
    light_bar(solid, emit)
    return film.result(shape), solid.result(shape, soft=0.35), emit.result(shape, soft=0.3)[..., 0]


def light_bar(solid, emit):
    """Low full-width LED bar: black base, blue lenses lit at the outer thirds and round the near end, clear
    centre. Only the face towards the front and the near end are seen from this low camera."""
    black, clear = (12, 13, 17), (46, 52, 66)
    for f in FEET:
        solid.poly(f, black)
    for q in (BAR_FRONT, BAR_END):
        solid.poly(q, black)
    P = lambda q, a, b, c, d: [quad_pt(q, a, c), quad_pt(q, b, c), quad_pt(q, b, d), quad_pt(q, a, d)]
    solid.poly(P(BAR_FRONT, 0.345, 0.655, 0.10, 0.70), clear)
    solid.poly(P(BAR_FRONT, 0.345, 0.655, 0.10, 0.22), (96, 106, 128))                  # sheen on the clear lens
    lit = [(BAR_END, 0.06, 0.97), (BAR_FRONT, 0.015, 0.335), (BAR_FRONT, 0.665, 0.985)]
    for q, a, b in lit:
        solid.poly(P(q, a, b, 0.08, 0.72), (22, 70, 235))
        emit.poly(P(q, a, b, 0.08, 0.72), (150, 150, 150))
        n = max(2, round((b - a) * (8 if q is BAR_FRONT else 3) / 0.32))
        for k in range(n):                                                              # the LED modules themselves
            u0 = a + (b - a) * (k + 0.16) / n
            u1 = a + (b - a) * (k + 0.84) / n
            solid.poly(P(q, u0, u1, 0.22, 0.58), (188, 214, 255))
            emit.poly(P(q, u0, u1, 0.22, 0.58), (255, 255, 255))


def lights(img, emit, scale):
    """Bloom round the lit lenses, blue spill on whatever is bright enough to catch it (roof, facade), and the
    long reflection on the wet road. Returns the lit image and the strobe mask (0..1): lamps and road reflection."""
    import cv2
    h, w = emit.shape
    small = cv2.resize(emit, (w // (4 * scale), h // (4 * scale)), interpolation=cv2.INTER_AREA)   # 192 x 336

    def blur(sig, sig_y=None, src=small):
        b = cv2.GaussianBlur(src, (0, 0), sig / 4, sigmaY=(sig_y or sig) / 4)
        return cv2.resize(b / max(b.max(), 1e-6), (w, h), interpolation=cv2.INTER_CUBIC)

    core = cv2.GaussianBlur(emit, (0, 0), 1.1 * scale)
    core /= max(core.max(), 1e-6)
    tight = cv2.GaussianBlur(emit, (0, 0), 3.2 * scale)
    bloom = 0.55 * tight / max(tight.max(), 1e-6) + 0.42 * blur(9) + 0.30 * blur(26) + 0.17 * blur(70)
    lum = np.clip(img @ LUMA / 255, 0, 1)
    spill = blur(170) * (0.06 + 0.8 * lum ** 0.9)
    drop = int(round((2 * GROUND_Y - (BAR_FRONT[0][1] + BAR_FRONT[2][1])) / 4))        # mirror image in the road
    road = np.roll(small, drop, axis=0)
    road[:drop] = 0
    yy = np.arange(h, dtype=np.float32)[:, None] / scale
    wet = np.clip((yy - GROUND_Y - SHIFT[1] + 8) / 40, 0, 1)
    streak = blur(13, 120, road) * wet * (0.10 + 1.25 * lum ** 0.75)
    blue = np.array(LED, dtype=np.float32) * LIT
    out = img + (bloom + spill + streak)[..., None] * blue + core[..., None] * np.array([150, 170, 190], np.float32) * LIT
    # strobe mask: the lamps at full level, the road reflection kept low (the renderer burns high values to white)
    glow = np.clip(core + 0.5 * tight / max(tight.max(), 1e-6) + np.minimum(0.45 * streak, 0.38), 0, 1)
    return out, glow


def paint(img, scale=1):
    """Plain frame (float RGB, scale x 768x1344) -> police car. Returns (image, strobe mask)."""
    film, solid, emit = decals(img.shape, scale)
    out, glow = lights(lay_solid(lay_film(img, film), solid), emit, scale)
    return np.clip(out, 0, 255), glow


def cmd_livery(src=None, scale=1, name="livery"):
    """Quick look at base resolution (the final image is painted at 2x by `final`)."""
    src = src or WORK / "ext.png"
    img = np.asarray(Image.open(src).convert("RGB"), dtype=np.float32)
    out, glow = paint(img, scale)
    Image.fromarray(out.round().astype(np.uint8)).save(WORK / f"{name}.png")
    Image.fromarray((glow * 255).round().astype(np.uint8)).save(WORK / f"{name}_glow.png")
    print("wrote", WORK / f"{name}.png", flush=True)


# The diffusion model drew the grille badge as a melted "8" on a crooked strip. The 2017 V90 has vertical chrome
# slats, the Volvo iron mark (a ring with an arrow to the upper right) in the middle, and a diagonal strip aligned
# with the arrow (the 2014 redesign put strip and arrow in one direction). Fault and mark in 2x pixels of seed 43.
GRILLE = (1100, 1066, 1285, 1127)          # inside of the grille opening (2x px)
FAULT = [(1176, 1065), (1234, 1064), (1258, 1066), (1246, 1076), (1228, 1100), (1222, 1124), (1172, 1128), (1136, 1128),
         (1176, 1094)]
MARK = (1199, 1094)


def grille(img):
    """img float32 HxWx3 at 2x. Paint the melted badge out by continuing the vertical slats sideways, then draw
    the V90 grille's iron mark: a chrome ring, its arrow to the upper right and the diagonal strip in line."""
    import cv2
    x0, y0, x1, y1 = GRILLE
    band = img[y0 + 12:y1 - 15, x0:x0 + 72].mean(axis=(0, 2))      # a clean stretch left of the badge
    row = band - band.mean()
    ac = np.correlate(row, row, "full")[len(row) - 1:]
    lag = 6 + int(np.argmax(ac[6:15]))
    m = Image.new("L", (img.shape[1], img.shape[0]), 0)
    ImageDraw.Draw(m).polygon(FAULT, fill=255)
    m = cv2.dilate(np.asarray(m), np.ones((5, 5), np.uint8)) > 0
    edge = np.zeros_like(m)                                     # the chrome surround of the opening: smooth,
    edge[:y0 + 4] = True                                        # so its share of the fault is inpainted, not
    edge[y1 - 6:] = True                                        # filled with slats
    m_edge, m = m & edge, m & ~edge
    out = img.copy()
    ys, xs = np.nonzero(m)
    for y, x in zip(ys, xs):
        for n in range(1, 30):
            for sx in (x - n * lag, x + n * lag):
                if x0 <= sx < x1 and not m[y, sx]:
                    out[y, x] = img[y, sx]
                    break
            else:
                continue
            break
    u8 = np.clip(out, 0, 255).astype(np.uint8)
    out = cv2.inpaint(u8, m_edge.astype(np.uint8) * 255, 4, cv2.INPAINT_TELEA).astype(np.float32)
    return out, lag


def mark(img):
    """Draw the iron mark of the 2017 V90 grille at MARK (2x px): ring, arrow to the upper right and the diagonal
    strip in line with the arrow, from the lower edge of the opening to its upper edge."""
    S = 4
    cx, cy = MARK
    box = (cx - 60, cy - 50, cx + 60, cy + 50)
    w, h = (box[2] - box[0]) * S, (box[3] - box[1]) * S
    lay = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(lay)
    c = ((cx - box[0]) * S, (cy - box[1]) * S)
    r, t = 14.5 * S, 3.2 * S
    ang = np.radians(-42)
    u = np.array([np.cos(ang), np.sin(ang)])                  # toward the upper right
    chrome, dark = (222, 225, 230, 255), (40, 42, 46, 255)
    # diagonal strip: from the bottom edge of the grille to its top edge, in line with the arrow
    def strip(p0, p1, wid):
        d.line([tuple(p0), tuple(p1)], fill=dark, width=int(wid + 2 * S))
        d.line([tuple(p0), tuple(p1)], fill=chrome, width=int(wid))
    lo = np.array(c) - u * (r + 18 * S)
    hi = np.array(c) + u * (r + 26 * S)
    strip(lo, np.array(c) - u * r, 3.4 * S)
    strip(np.array(c) + u * (r + 8 * S), hi, 3.4 * S)
    # ring
    d.ellipse([c[0] - r - S, c[1] - r - S, c[0] + r + S, c[1] + r + S], outline=dark, width=int(t + 2 * S))
    d.ellipse([c[0] - r, c[1] - r, c[0] + r, c[1] + r], outline=chrome, width=int(t))
    # arrow: shaft from the ring and a head
    a0 = np.array(c) + u * (r - t / 2)
    tip = np.array(c) + u * (r + 9 * S)
    nrm = np.array([-u[1], u[0]])
    head = [tuple(tip), tuple(tip - u * 6 * S + nrm * 4.2 * S), tuple(tip - u * 6 * S - nrm * 4.2 * S)]
    d.line([tuple(a0), tuple(tip - u * 4 * S)], fill=chrome, width=int(t))
    d.polygon(head, fill=chrome, outline=dark)
    lay = lay.resize((w // S, h // S), Image.LANCZOS)
    a = np.asarray(lay, np.float32)
    sub = img[box[1]:box[3], box[0]:box[2]]
    al = a[..., 3:] / 255
    # clip to the grille opening so the strip ends at its edges
    yy = np.arange(box[1], box[3])[:, None, None]
    al = al * ((yy >= GRILLE[1] - 1) & (yy <= GRILLE[3] + 1))
    img[box[1]:box[3], box[0]:box[2]] = sub * (1 - al) + a[..., :3] * 0.82 * al
    return img


def cmd_final():
    """Livery at 2x on the upscaled plain frame -> assets/images/modern/police_lights.jpg and police_lights_glow.png.
    Painting after the upscale keeps every edge and letter crisp; a little grain and soft film edges are all the
    blending the decals need (a low-strength img2img pass would only smear the lettering)."""
    import cv2
    img = np.asarray(Image.open(OUT / f"police_lights_{SEED}.jpg").convert("RGB"), dtype=np.float32)
    yy = np.arange(img.shape[0], dtype=np.float32)[:, None, None] / 2
    img *= 0.42 + 0.58 * np.clip(yy / 250, 0, 1) ** 0.8          # the outpainted top of the facade falls into the night
    img = mark(grille(img)[0])
    out, glow = paint(img, 2)
    out += np.random.default_rng(SEED).normal(0, 1.5, out.shape[:2]).astype(np.float32)[..., None]   # grain binds film to photo
    Image.fromarray(np.clip(out, 0, 255).round().astype(np.uint8)).save(OUT / "police_lights.jpg", quality=92)
    g = cv2.resize(glow, (W, H), interpolation=cv2.INTER_AREA)
    Image.fromarray((np.clip(g, 0, 1) * 255).round().astype(np.uint8)).save(OUT / "police_lights_glow.png")
    print("wrote", OUT / "police_lights.jpg", "and police_lights_glow.png", flush=True)


def cmd_upscale(esr):
    """2x Real-ESRGAN of the plain frame WORK/ext.png -> assets/images/modern/police_lights_<SEED>.jpg (git-ignored
    variant, the input of `final`; loader shared with src/genimages.py)."""
    from genimages import upscale, upscaler
    out = OUT / f"police_lights_{SEED}.jpg"
    upscale(upscaler(esr), Image.open(WORK / "ext.png").convert("RGB")).save(out, quality=96, subsampling=0)
    print("wrote", out, flush=True)


def cmd_extend(model_dir, seed=SEED):
    """Move the frame by SHIFT and outpaint the uncovered top and right strips (SDXL inpainting by latent
    blending: the known part is re-imposed at every step, so the new facade continues the old one)."""
    import cv2
    import torch
    from diffusers import StableDiffusionXLInpaintPipeline
    torch.set_num_threads(4)
    base = np.asarray(Image.open(WORK / f"base_{seed}.png").convert("RGB"))
    dx, dy = -SHIFT[0], SHIFT[1]
    moved = cv2.copyMakeBorder(base[:H - dy, dx:], dy, 0, 0, dx, cv2.BORDER_REFLECT)
    mask = np.zeros((H, W), np.float32)
    mask[:dy + 8] = 1
    mask[:, W - dx - 8:] = 1
    pe, npe, ppe, nppe = encode(model_dir, EXT_PROMPT, EXT_NEG)
    unet, vae, sched = load_unet_vae(model_dir)
    g = torch.Generator("cpu").manual_seed(seed)
    x = torch.from_numpy(moved.astype(np.float32) / 127.5 - 1).permute(2, 0, 1)[None]
    with torch.no_grad():
        lat0 = vae.encode(x).latent_dist.sample(g) * vae.config.scaling_factor
    pipe = StableDiffusionXLInpaintPipeline(vae=vae, text_encoder=None, text_encoder_2=None, tokenizer=None,
                                            tokenizer_2=None, unet=unet, scheduler=sched)
    with torch.no_grad():
        lat = pipe(prompt_embeds=pe, negative_prompt_embeds=npe, pooled_prompt_embeds=ppe,
                   negative_pooled_prompt_embeds=nppe, image=lat0.to(torch.bfloat16),
                   mask_image=Image.fromarray((mask * 255).astype(np.uint8)), width=W, height=H, strength=1.0,
                   num_inference_steps=8, guidance_scale=1.6, generator=g, output_type="latent").images
    new = decode(vae, lat).astype(np.float32)
    a = cv2.GaussianBlur(mask, (0, 0), 3)[..., None]                    # keep every known pixel, feather the seam
    Image.fromarray((new * a + moved * (1 - a)).round().astype(np.uint8)).save(WORK / "ext.png")
    print("wrote", WORK / "ext.png", flush=True)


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
    elif cmd == "extend":
        cmd_extend(argv[1])
    elif cmd == "livery":
        cmd_livery()
    elif cmd == "final":
        cmd_final()
    elif cmd == "upscale":
        cmd_upscale(argv[1])
    else:
        raise SystemExit(__doc__)


if __name__ == "__main__":
    main(sys.argv[1:])
