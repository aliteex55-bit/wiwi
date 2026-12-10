"""Generate the film's AI stills with RealVisXL V5 Lightning (SDXL, openrail++), then upscale 2x with Real-ESRGAN:
the modern-day images (2022-2026 part of the narration, assets/images/modern) and the Viking Age images
(the eastward river journeys, assets/images/vikings).

Usage: python3 src/genimages.py MODEL_DIR ESRGAN_X2_PTH [key ...] [--seeds 11,12]
       python3 src/genimages.py MODEL_DIR - [key ...] --tokens      (only count CLIP tokens, nothing is generated)
       python3 src/genimages.py - - KEY --pick SEED                 (promote a seed to <key>.jpg, with its retouch)
Writes assets/images/<folder>/<key>_<seed>.jpg (1536x2688); pick one per key and copy it to <key>.jpg.
A prompt (shot text + style) is cut at 77 CLIP tokens, so the decisive words come first.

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
from diffusers import (AutoencoderKL, DPMSolverSDEScheduler, StableDiffusionXLImg2ImgPipeline,
                       StableDiffusionXLPipeline, UNet2DConditionModel)
from PIL import Image
from transformers import CLIPTextModel, CLIPTextModelWithProjection, CLIPTokenizer

ROOT = Path(__file__).resolve().parent.parent
IMAGES = ROOT / "assets" / "images"

STYLE = ("cinematic photograph, shot on 35mm film, natural light, cold winter atmosphere, muted steel blue and teal "
         "tones, subtle film grain, highly detailed, realistic, vertical composition")
NEG = ("text, letters, words, caption, watermark, logo, signature, cartoon, anime, painting, illustration, drawing, "
       "3d render, lowres, blurry, deformed, disfigured, face asymmetry, eyes asymmetry, deformed eyes, bad hands, "
       "extra fingers, extra limbs, oversaturated")

# key: (narration line it illustrates, prompt[, extra negative prompt[, style replacing STYLE]])
#  or: dict(line=, prompt=[, neg= extra negative][, style= replacing STYLE][, base_neg= replacing NEG]
#           [, folder= sub-folder of assets/images, default "modern"]
#           [, init= start picture under assets/images, strength= share of the 6 steps that repaint it (img2img)])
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

# Viking Age shots (the Rus on the eastern rivers, c. 800-1000). They must sit with the supplied history paintings,
# so they get a painted look and their own negative prompt (the default one forbids paintings). "Viking ship"
# pulls SDXL towards dragon-headed longships with shield rows; the prompts describe the boat and the men instead.
VIKING_STYLE = "painterly realism, cold muted blue-grey palette, soft overcast light, cinematic, highly detailed"
VIKING_NEG = ("dragon head, carved figurehead, horned helmet, helmets, shields on the boat side, longship, big ship, "
              "armour, fantasy, text, watermark, signature, frame, cartoon, anime, 3d render, blurry, deformed, "
              "bad hands, extra fingers, extra limbs, oversaturated")


def viking(line, prompt, neg=None, style=VIKING_STYLE, **kw):
    return dict(line=line, prompt=prompt, neg=neg, style=style, base_neg=VIKING_NEG, folder="vikings", **kw)


SHOTS.update({
    "winter_calm": ("For most Swedes today, peace is taken for granted. A quiet background hum that has lasted "
                    "for over two hundred years.",
                    "Swedish red wooden cottages with glowing warm yellow windows at blue hour dusk, snow-covered "
                    "frozen lake, deep snow, snowy spruce branch and old fence in near foreground, dark spruce forest, "
                    "wide empty deep blue twilight sky",
                    "people, cars, sun, daylight, open water, reflection"),
    "river_boat": viking("We start with the Vikings.",
                         "oil painting, side view of a long open clinker-built wooden boat with pointed curved prow "
                         "and stern, ten bearded oarsmen in wool tunics and hoods rowing, short bare mast, wide misty "
                         "river at dawn, spruce and birch forest, Viking Age traders",
                         "sail, flag, flat caps, modern clothes"),
    "river_boat_b": viking("We start with the Vikings.",
                           "oil painting of a long open clinker-built wooden boat, ten oarsmen in wool cloaks and "
                           "hoods rowing away into the mist, seen from behind, curved stern post, helmsman with "
                           "steering oar, wide misty forest river at dawn, spruce and birch banks, Viking Age",
                           "sail, flag, flat caps, modern clothes"),
    "portage": viking("their ships, their voyages eastward.",
                      "oil painting, three bearded men in wool tunics hauling a rope, dragging an empty clinker-built "
                      "wooden boat with curved prow over log rollers along a muddy forest track, boat on dry land, misty "
                      "birch forest, Viking Age portage",
                      "rowing, oars, men sitting in boat, water, river, sail, wheels, cart, horses",
                      init="vikings/portage_init.jpg", strength=0.67),
    "portage_b": viking("their ships, their voyages eastward.",
                        "oil painting, three bearded men in wool tunics hauling a rope, dragging an empty clinker-built "
                        "wooden boat with curved prow over log rollers along a muddy forest track, boat on dry land, misty "
                        "birch forest, Viking Age portage",
                        "rowing, oars, men sitting in boat, water, river, sail, wheels, cart, horses",
                        init="vikings/portage_init.jpg", strength=0.84),
    "sword": viking("Their swords,",
                    "museum photograph of an authentic 10th century Viking sword lying diagonally on dark fur, "
                    "three-lobed iron pommel, short straight iron guard, broad double-edged steel blade with wide central "
                    "fuller, a few small thin silver coins and a small bronze balance scale beside it",
                    "ball pommel, long thin crossguard, engraved blade, dagger, gold, jewels, hands, large coins",
                    "dim side light, painterly chiaroscuro, cold muted tones, highly detailed",
                    init="vikings/sword_init.jpg", strength=0.67),
    "sword_b": viking("Their swords,",
                      "museum photograph of an authentic 10th century Viking sword lying diagonally on dark fur, "
                      "three-lobed iron pommel, short straight iron guard, broad double-edged steel blade with wide central "
                      "fuller, a few small thin silver coins and a small bronze balance scale beside it",
                      "ball pommel, long thin crossguard, engraved blade, dagger, gold, jewels, hands, large coins",
                      "dim side light, painterly chiaroscuro, cold muted tones, highly detailed",
                      init="vikings/sword_init.jpg", strength=0.5),
})

# Boxes (x0, y0, x1, y1 in the 1536x2688 picture) painted out when a seed is promoted with --pick:
# things the generator added that the research rules out.
RETOUCH = {
    "river_boat": {42: [(990, 1170, 1022, 1622), (974, 2262, 1030, 2552),     # a second bare pole and its reflection
                        (1456, 1856, 1536, 1944)]},                            # stray blob at the right edge
}

W, H = 768, 1344      # SDXL portrait bucket close to 9:16


def spec(key):
    """(prompt, negative prompt, output folder) of a shot; accepts the tuple and the dict form of SHOTS."""
    shot = SHOTS[key]
    if not isinstance(shot, dict):
        shot = dict(zip(("line", "prompt", "neg", "style"), shot))
    p = f"{shot['prompt']}, {shot.get('style') or STYLE}"
    base = shot.get("base_neg") or NEG
    n = f"{shot['neg']}, {base}" if shot.get("neg") else base
    return p, n, IMAGES / shot.get("folder", "modern")


def count_tokens(model_dir, keys):
    """Print how many of the 75 usable CLIP tokens each prompt needs, and the words that fall off the end."""
    tok = CLIPTokenizer.from_pretrained(model_dir, subfolder="tokenizer")
    for k in keys:
        for name, text in zip(("prompt", "negative"), spec(k)[:2]):
            ids = tok(text).input_ids[1:-1]
            lost = tok.decode(ids[75:]) if len(ids) > 75 else ""
            print(f"{k:18s} {name:8s} {len(ids):3d} tokens" + (f"  CUT: {lost}" if lost else ""))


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
            p, n, _ = spec(k)
            embs[k] = pipe.encode_prompt(p, prompt_2=p, device="cpu", num_images_per_prompt=1,
                                         do_classifier_free_guidance=True, negative_prompt=n, negative_prompt_2=n)
    del pipe, te, te2
    return embs


def pick(key, seed):
    """Promote <key>_<seed>.jpg to <key>.jpg, painting out that seed's RETOUCH boxes (OpenCV inpainting)."""
    import cv2
    folder = spec(key)[2]
    a = np.asarray(Image.open(folder / f"{key}_{seed}.jpg").convert("RGB"))
    m = np.zeros(a.shape[:2], np.uint8)
    for x0, y0, x1, y1 in RETOUCH.get(key, {}).get(seed, []):
        m[y0:y1, x0:x1] = 255
    if m.any():
        a = cv2.inpaint(a, m, 9, cv2.INPAINT_TELEA)
    Image.fromarray(a).save(folder / f"{key}.jpg", quality=93)
    print(f"{key}.jpg <- seed {seed}, {int(m.any()) and len(RETOUCH[key][seed])} retouch boxes")


def init_latents(vae, path):
    """Latents of a start picture for img2img: a rough collage that fixes a composition the prompt cannot."""
    im = Image.open(path).convert("RGB").resize((W, H), Image.LANCZOS)
    x = torch.from_numpy(np.asarray(im, dtype=np.float32) / 127.5 - 1).permute(2, 0, 1)[None]
    with torch.no_grad():
        return vae.encode(x).latent_dist.mode() * vae.config.scaling_factor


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
    if "--pick" in rest:
        return pick(rest[0], int(rest[rest.index("--pick") + 1]))
    tokens_only = "--tokens" in rest
    keys = [k for k in rest if k != "--tokens"] or list(SHOTS)
    if tokens_only:
        return count_tokens(model_dir, keys)
    torch.set_num_threads(4)
    t0 = time.time()
    embs = encode_all(model_dir, keys)
    print(f"prompts encoded {time.time() - t0:.0f}s", flush=True)
    unet = UNet2DConditionModel.from_pretrained(model_dir, subfolder="unet", variant="fp16", torch_dtype=torch.bfloat16)
    vae = AutoencoderKL.from_pretrained(model_dir, subfolder="vae", variant="fp16", torch_dtype=torch.float32)
    sched = DPMSolverSDEScheduler.from_pretrained(model_dir, subfolder="scheduler", use_karras_sigmas=True)
    parts = dict(vae=vae, text_encoder=None, text_encoder_2=None, tokenizer=None, tokenizer_2=None, unet=unet,
                 scheduler=sched)
    pipe, pipe2 = StableDiffusionXLPipeline(**parts), StableDiffusionXLImg2ImgPipeline(**parts)
    up = upscaler(esr)
    for k in keys:
        pe, npe, ppe, nppe = embs[k]
        kw = dict(prompt_embeds=pe, negative_prompt_embeds=npe, pooled_prompt_embeds=ppe,
                  negative_pooled_prompt_embeds=nppe, num_inference_steps=6, guidance_scale=1.6, output_type="latent")
        shot = SHOTS[k] if isinstance(SHOTS[k], dict) else {}
        start = init_latents(vae, IMAGES / shot["init"]).to(pe.dtype) if shot.get("init") else None
        out = spec(k)[2]
        out.mkdir(parents=True, exist_ok=True)
        for seed in seeds:
            t = time.time()
            torch.manual_seed(seed)     # the SDE sampler seeds its own noise from the global generator
            g = torch.Generator("cpu").manual_seed(seed)
            with torch.no_grad():
                if start is None:
                    lat = pipe(width=W, height=H, generator=g, **kw).images
                else:
                    lat = pipe2(image=start, strength=shot.get("strength", 0.67), generator=g, **kw).images
                img = vae.decode(lat.float() / vae.config.scaling_factor).sample
            img = ((img[0].clamp(-1, 1) + 1) * 127.5).permute(1, 2, 0).round().to(torch.uint8).numpy()
            big = upscale(up, Image.fromarray(img))
            big.save(out / f"{k}_{seed}.jpg", quality=92)
            print(f"{k} seed {seed}: {time.time() - t:.0f}s", flush=True)


if __name__ == "__main__":
    main(sys.argv[1:])
