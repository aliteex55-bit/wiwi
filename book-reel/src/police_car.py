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
from PIL import Image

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
