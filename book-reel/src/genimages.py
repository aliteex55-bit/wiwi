"""Generate the modern-day images (2022-2026 part of the narration) with RealVisXL V5 Lightning
(SDXL, openrail++), then upscale 2x with Real-ESRGAN.

Usage: python3 src/genimages.py MODEL_DIR ESRGAN_X2_PTH [key ...] [--seeds 11,12]
Writes assets/images/modern/<key>_<seed>.jpg (1536x2688); pick one per key and copy it to <key>.jpg.
Seeds used for the committed images: police_lights 23 (its fake number plates blurred afterwards),
fighter_jet 23, home_front 13, iraq_ruins 33, all others 11.
The Iraq street shows a family walking away from the camera through rubble: no casualties.
The scenes for crime and suburbs show places and objects only, never people.
"""
import sys
import time
from pathlib import Path

import numpy as np
import torch
from diffusers import AutoencoderKL, DPMSolverSDEScheduler, StableDiffusionXLPipeline, UNet2DConditionModel
from PIL import Image
from transformers import CLIPTextModel, CLIPTextModelWithProjection, CLIPTokenizer

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "assets" / "images" / "modern"

STYLE = ("cinematic photograph, shot on 35mm film, natural light, cold winter atmosphere, muted steel blue and teal "
         "tones, subtle film grain, highly detailed, realistic, vertical composition")
NEG = ("text, letters, words, caption, watermark, logo, signature, cartoon, anime, painting, illustration, drawing, "
       "3d render, lowres, blurry, deformed, disfigured, face asymmetry, eyes asymmetry, deformed eyes, bad hands, "
       "extra fingers, extra limbs, oversaturated")

# key: (narration line it illustrates, prompt[, extra negative prompt[, style replacing STYLE]])
WAR_STYLE = ("documentary war photograph, 2000s photojournalism, harsh hazy sunlight, dusty warm tones, "
             "film grain, highly detailed, realistic, vertical composition")
WAR_NEG = "snow, winter, soldiers, weapons, guns, blood, wounded, corpses"

SHOTS = {
    "iraq_ruins": ("from the ruins of war in the Middle East,",
                   "war-torn Baghdad street in the mid 2000s, bombed concrete buildings in ruins, rubble, burned-out "
                   "car, black smoke rising, dust in the air, palm trees, a family carrying bags walking away seen "
                   "from behind",
                   WAR_NEG, WAR_STYLE),
    "iraq_ruins_empty": ("from the ruins of war in the Middle East,",
                         "war-torn Baghdad street in the mid 2000s, bombed concrete buildings in ruins, rubble, "
                         "burned-out car, black smoke rising, dust in the air, palm trees, empty street",
                         WAR_NEG + ", people", WAR_STYLE),
    "now_stockholm": ("This is a book about right now.",
                      "aerial view of Stockholm at blue hour in winter, old town church spires next to modern glass "
                      "office towers, city lights reflecting on dark icy water, light snowfall"),
    "parliament_storm": ("Sweden faces a profound internal trial.",
                         "a grand neoclassical stone parliament building on a small island in Stockholm at dusk, dark "
                         "storm clouds gathering above, cold wind, empty stone bridge in the foreground, dramatic sky"),
    "metro_crowd": ("Rapid demographic shifts.",
                    "crowded Stockholm subway platform at rush hour, many commuters of different backgrounds in "
                    "winter coats seen from behind, motion blur of people walking, train arriving, cold fluorescent light"),
    "suburb_blocks": ("Segregated suburbs.",
                      "1970s concrete high-rise apartment blocks in a Swedish suburb at dusk in winter, rows of lit "
                      "windows, empty snowy playground, lonely street lamps, overcast sky, no people"),
    "police_lights": ("Escalating gang crime.",
                      "Swedish police crime scene at night, two white Volvo V90 estate police cars with blue and yellow "
                      "checkered side markings and flashing blue roof lights, wet street between apartment blocks, "
                      "cordon tape, no people",
                      "american police car, sedan, black and white police car, red lights"),
    "divided_square": ("Deep clashes of values.",
                       "high angle view of a snowy city square at night, two separate groups of people in dark coats "
                       "standing far apart and facing each other across an empty space of snow, anonymous silhouettes, "
                       "long shadows, tension"),
    "cracked_street": ("And growing political polarization.",
                       "a deep crack splitting a frozen city street at night, snow and ice, the two sides pulling apart, "
                       "dramatic low angle, blurred city lights in the background, no people"),
    "arctic_soldiers": ("should a major crisis or war once again reach the borders of the North?",
                        "modern soldiers in white winter camouflage uniforms and helmets advancing through a heavy "
                        "snowstorm in a northern pine forest, arctic military exercise, harsh wind, blowing snow"),
    "together": ("for both new Swedes and native-born Swedes alike.",
                 "group of young Swedish people of different ethnic backgrounds standing together side by side on a "
                 "snowy street in Stockholm at dusk, winter coats and scarves, calm determined faces, warm street light"),
    "fighter_jet": ("Armies do not triumph through advanced weapons and foreign alliances alone,",
                    "grey Saab Gripen fighter jet with delta wings and canards taking off from a snowy military "
                    "airbase runway at dusk, hangars and control tower, afterburner glow, open flat airfield",
                    "trees, forest, woods, road, twin tail"),
    "home_front": ("but through civic trust, social justice, and a united home front.",
                   "volunteers handing out hot drinks and wool blankets to neighbours in a snowy park at dusk, "
                   "people of different ages and backgrounds helping each other, warm lantern light, bare winter trees"),
    "baltic_storm": ("history's dark winds of war are once again blowing icy cold across the entire European continent.",
                     "a grey navy warship battling a violent winter storm on the Baltic Sea, huge dark waves, sea spray, "
                     "heavy snow, black clouds, dramatic"),
}

W, H = 768, 1344      # SDXL portrait bucket close to 9:16


def encode_all(model_dir, keys):
    tok = CLIPTokenizer.from_pretrained(model_dir, subfolder="tokenizer")
    tok2 = CLIPTokenizer.from_pretrained(model_dir, subfolder="tokenizer_2")
    te = CLIPTextModel.from_pretrained(model_dir, subfolder="text_encoder", variant="fp16", torch_dtype=torch.bfloat16)
    te2 = CLIPTextModelWithProjection.from_pretrained(model_dir, subfolder="text_encoder_2", variant="fp16",
                                                      torch_dtype=torch.bfloat16)
    pipe = StableDiffusionXLPipeline(vae=None, text_encoder=te, text_encoder_2=te2, tokenizer=tok, tokenizer_2=tok2,
                                     unet=None, scheduler=None)
    embs = {}
    with torch.no_grad():
        for k in keys:
            shot = SHOTS[k]
            p = f"{shot[1]}, {shot[3] if len(shot) > 3 else STYLE}"
            n = f"{shot[2]}, {NEG}" if len(shot) > 2 and shot[2] else NEG
            embs[k] = pipe.encode_prompt(p, prompt_2=p, device="cpu", num_images_per_prompt=1,
                                         do_classifier_free_guidance=True, negative_prompt=n, negative_prompt_2=n)
    del pipe, te, te2
    return embs


def upscaler(path):
    from spandrel import ModelLoader
    m = ModelLoader().load_from_file(path)
    m.model.eval()
    return m


def upscale(model, img, tile=384, pad=16):
    x = torch.from_numpy(np.asarray(img, dtype=np.float32) / 255.0).permute(2, 0, 1)[None]
    _, _, h, w = x.shape
    out = torch.zeros(1, 3, h * 2, w * 2)
    with torch.no_grad():
        for y0 in range(0, h, tile):
            for x0 in range(0, w, tile):
                ya, xa = max(0, y0 - pad), max(0, x0 - pad)
                yb, xb = min(h, y0 + tile + pad), min(w, x0 + tile + pad)
                o = model(x[:, :, ya:yb, xa:xb])
                th, tw = min(tile, h - y0), min(tile, w - x0)
                oy, ox = (y0 - ya) * 2, (x0 - xa) * 2
                out[:, :, y0 * 2:(y0 + th) * 2, x0 * 2:(x0 + tw) * 2] = o[:, :, oy:oy + th * 2, ox:ox + tw * 2]
    a = (out[0].clamp(0, 1).permute(1, 2, 0).numpy() * 255 + 0.5).astype(np.uint8)
    return Image.fromarray(a)


def main(argv):
    model_dir, esr = argv[0], argv[1]
    rest = argv[2:]
    seeds = [11]
    if "--seeds" in rest:
        i = rest.index("--seeds")
        seeds = [int(s) for s in rest[i + 1].split(",")]
        rest = rest[:i] + rest[i + 2:]
    keys = rest or list(SHOTS)
    torch.set_num_threads(4)
    OUT.mkdir(parents=True, exist_ok=True)
    t0 = time.time()
    embs = encode_all(model_dir, keys)
    print(f"prompts encoded {time.time() - t0:.0f}s", flush=True)
    unet = UNet2DConditionModel.from_pretrained(model_dir, subfolder="unet", variant="fp16", torch_dtype=torch.bfloat16)
    vae = AutoencoderKL.from_pretrained(model_dir, subfolder="vae", variant="fp16", torch_dtype=torch.float32)
    sched = DPMSolverSDEScheduler.from_pretrained(model_dir, subfolder="scheduler", use_karras_sigmas=True)
    pipe = StableDiffusionXLPipeline(vae=vae, text_encoder=None, text_encoder_2=None, tokenizer=None,
                                     tokenizer_2=None, unet=unet, scheduler=sched)
    up = upscaler(esr)
    for k in keys:
        pe, npe, ppe, nppe = embs[k]
        for seed in seeds:
            t = time.time()
            g = torch.Generator("cpu").manual_seed(seed)
            with torch.no_grad():
                lat = pipe(prompt_embeds=pe, negative_prompt_embeds=npe, pooled_prompt_embeds=ppe,
                           negative_pooled_prompt_embeds=nppe, width=W, height=H, num_inference_steps=6,
                           guidance_scale=1.6, generator=g, output_type="latent").images
                img = vae.decode(lat.float() / vae.config.scaling_factor).sample
            img = ((img[0].clamp(-1, 1) + 1) * 127.5).permute(1, 2, 0).round().to(torch.uint8).numpy()
            big = upscale(up, Image.fromarray(img))
            big.save(OUT / f"{k}_{seed}.jpg", quality=92)
            print(f"{k} seed {seed}: {time.time() - t:.0f}s", flush=True)


if __name__ == "__main__":
    main(sys.argv[1:])
