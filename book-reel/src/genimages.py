"""Generate the film's AI stills with RealVisXL V5 Lightning (SDXL, openrail++), then upscale 2x with Real-ESRGAN:
the modern-day images (2022-2026 part of the narration, assets/images/modern) and the Viking Age images
(the eastward river journeys, assets/images/vikings).

Usage: python3 src/genimages.py MODEL_DIR ESRGAN_X2_PTH [key ...] [--seeds 11,12]
       python3 src/genimages.py MODEL_DIR - [key ...] --tokens      (only count CLIP tokens, nothing is generated)
       python3 src/genimages.py - - KEY --pick SEED                 (promote a seed to <key>.jpg, with its retouch)
Writes assets/images/<folder>/<key>_<seed>.jpg (1536x2688); pick one per key and copy it to <key>.jpg.
A prompt (shot text + style) is cut at 77 CLIP tokens, so the decisive words come first.

Seeds used for the committed images: home_front 13, iraq_ruins 33, immigrant_view 13, winter_calm 44,
river_rus 12, sword_x 13 (both repaired with src/inpaint.py), ski_patrol_b 12 (snow suits made grey, an extra
pole painted out), now_stockholm_b 12 (a roof and a street repainted), stockholm_storm_b 13, all others 11
(suburb_blocks_b included). river_boat, river_boat_b, sword, sword_v, baltic_ship, baltic_ship_b, baltic_ship_c,
portage, suburb_blocks, ski_patrol, now_stockholm and stockholm_storm are kept as prompts but no longer used: a check
against the real objects found hooded monks, tall ships, fantasy sword hilts, fused cars, civilian hikers and
invented church spires in them. fighter_jet and baltic_corvette (an invented jet and an invented warship) are
replaced by real public-domain photos of a JAS 39 Gripen and the Visby-class corvette HSwMS Karlstad (see README).
The police car is not generated here any more: src/police_car.py builds it with the real Swedish livery
(the "police_lights" entry below is only its starting picture). iraq_ruins_empty is not used in the film.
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
    "immigrant_view": ("The immigrant's perspective, which knows the true cost of peace.",
                       "a lone man in a dark winter coat seen from behind standing on a snowy hill, looking down at a "
                       "peaceful small Swedish town at blue hour, red wooden houses with warm lit windows, a white "
                       "church spire, calm frozen lake, soft snowfall, quiet",
                       "face, crowd, cars"),
    "stockholm_storm": ("At the same time, Sweden faces a profound internal trial.",
                        "Stockholm old town waterfront seen across dark choppy water at dusk in winter, ochre and "
                        "rust-red historic facades, the black cast-iron openwork spire of Riddarholmen Church, heavy "
                        "storm clouds gathering, cold wind",
                        "people, skyscrapers"),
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
    "ski_patrol": ("should a major crisis or war once again reach the borders of the North?",
                   "soldiers in white snow camouflage uniforms cross-country skiing in single file through a snowy "
                   "pine forest in arctic twilight, ski poles, white backpacks, rifles slung across their backs, "
                   "heavy snowfall, seen from behind",
                   "sled, snowmobile, vehicle, visor, goggles close-up, desert camouflage, flag, face close-up"),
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
    "baltic_corvette": ("history's dark winds of war are once again blowing icy cold across the entire European "
                        "continent.",
                        "a low angular stealth corvette with smooth faceted dark grey hull and enclosed mast battling "
                        "a violent winter storm on the Baltic Sea, huge dark waves, sea spray, heavy snow, black "
                        "clouds, dramatic",
                        "destroyer, aircraft carrier, radar dishes, antennas, flag"),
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
    "sword": viking("Their swords,",
                    "museum photograph of an authentic 10th century Viking sword lying diagonally on dark fur, broad "
                    "double-edged blade with wide central fuller, short thick straight iron guard, large three-lobed "
                    "iron pommel, a few small thin silver coins and a tiny bronze balance scale beside it",
                    "ball pommel, long thin crossguard, engraved blade, dagger, gold, jewels, hands, large coins",
                    "dim side light, painterly chiaroscuro, cold muted tones, highly detailed"),
})

# The two kings of the history part. The film's other history pictures are the owner's digital paintings, so these
# are painted too. Both were checked against the period: Gustav Vasa (born 1496) was in his mid-twenties in the War
# of Liberation and led Dalecarlian peasant levies (spears, crossbows, axes), in winter at its start (1521).
# Gustavus Adolphus at Breitenfeld (1631) and Lützen (1632): pointed beard and upturned moustache, broad-brimmed
# plumed hat, buff coat, breastplate; his horse at Lützen, Streiff, was brown; his infantry were pikemen and
# matchlock musketeers. Tricorne hats and socket bayonets belong to the Carolean army of c. 1700 (Charles XII),
# which is why the owner's charge painting now stands at Poltava.
HIST_STYLE = "historical oil painting, dramatic light, muted blue-grey palette, detailed"
HIST_NEG = ("tricorne hat, bayonet, cowboy hat, epaulettes, modern uniform, chain mail, horned helmet, fantasy, "
            "gold armour, text, watermark, signature, frame, cartoon, anime, 3d render, blurry, deformed, bad hands, "
            "extra fingers, extra limbs")


def history(line, prompt, neg=None, style=HIST_STYLE, **kw):
    return dict(line=line, prompt=prompt, neg=neg, style=style, base_neg=HIST_NEG, folder="history", **kw)


SHOTS.update({
    "vasa": history("then Gustav Vasa and his War of Liberation,",
                    "Sweden 1521, young Gustav Vasa, short brown beard, dark red fur-trimmed cloak, black flat cap, "
                    "raising his arm, addressing Dalarna peasants in grey wool coats and fur hats with spears, "
                    "crossbows and axes, log cabins, snowy spruce forest, winter dusk",
                    "armour, helmet, crown, laurel wreath, horse"),
    "vasa_b": history("then Gustav Vasa and his War of Liberation,",
                      "Sweden 1521, Dalarna peasant army marching through deep snow in spruce forest, men in grey wool "
                      "coats and fur hats with long spears, crossbows and axes, led by young bearded nobleman Gustav "
                      "Vasa in red fur-trimmed cloak on a brown horse, winter",
                      "armour, helmet, crown, laurel wreath, white horse"),
    "gustavus": history("then the Lion of the North, Gustavus Adolphus, and his revolutionary campaigns",
                        "Thirty Years War 1631, King Gustavus Adolphus of Sweden on a brown horse, pointed beard, "
                        "upturned moustache, broad-brimmed hat with white plume, buff coat, steel breastplate, lace "
                        "collar, sword raised, pikemen with long pikes and musketeers behind, battle smoke",
                        "white horse, crown, plate armour on legs"),
    "gustavus_b": history("then the Lion of the North, Gustavus Adolphus, and his revolutionary campaigns",
                          "battle of Lutzen 1632 in fog, Swedish pikemen with long pikes and matchlock musketeers "
                          "advancing, broad-brimmed hats, buff coats, blue and yellow banners, King Gustavus Adolphus, "
                          "pointed beard, plumed hat, on a brown horse in front",
                          "white horse, crown, snow"),
})

# Second round for the Viking opener, after review: the first river pictures read as 1900s boatmen in flat caps
# (river_wide) and as hooded monks (river_boat). Viking Age men are bareheaded or in simple caps, long-haired and
# bearded, in wool tunics and cloaks; the Rus carried furs and chests downriver. "Their ships" is the sea leg:
# a clinker-built ship under one square wool sail on the Baltic, before the change to river boats.
SHIP_NEG = ("dragon head, figurehead, horned helmet, shields on the side, cap, hat, hood, monk, modern clothes, "
            "fantasy, text, watermark, signature, frame, cartoon, anime, 3d render, blurry, deformed, bad hands, "
            "extra fingers")
SHOTS.update({
    "river_rus": viking("We start with the Vikings.",
                        "oil painting, Viking Age Rus traders rowing a long open clinker-built wooden boat on a wide "
                        "misty forest river, bareheaded men with long hair and beards in wool tunics and cloaks, "
                        "bundles of furs and chests amidships, curved prow, steering oar",
                        "cap, hat, hood, monk, coat, jacket, modern clothes, sail"),
    "baltic_ship": dict(line="their ships,",
                        prompt="oil painting, Viking Age clinker-built wooden sailing ship with one square striped wool "
                               "sail crossing the grey Baltic Sea, curved prow and stern, crew of bearded men with long "
                               "hair in wool tunics and cloaks, waves, sea spray, low clouds",
                        style=VIKING_STYLE, base_neg=SHIP_NEG, folder="vikings"),
    # the first jet came out as a twin-intake fighter, not a Gripen: this one is parked, seen from the side
    "gripen": ("Armies do not triumph through advanced weapons and foreign alliances alone,",
               "side view of parked grey Saab JAS 39 Gripen fighter jet, delta wing, canard foreplanes behind "
               "cockpit, single tail fin, snowy air base apron at dusk, hangar lights",
               "trees, forest, twin tail, twin engine, large side intakes"),
})

# the head-on Gripen came out with two people side by side under the canopy and a lamp on the fin tip
SHOTS["gripen_b"] = ("Armies do not triumph through advanced weapons and foreign alliances alone,",
                     "Saab JAS 39 Gripen fighter jet parked on snowy air base apron at dusk, three-quarter front "
                     "view, single seat, pilot in helmet, small canards beside cockpit, delta wing, one tail fin",
                     "two seats, two people, glasses, mountains, trees, forest, lamp post, floodlight, twin tail, "
                     "two jets")

# "sailing ship" alone gave a three-masted 18th-century ship: the hull, the one mast and the oars lead now
SHOTS["baltic_ship_b"] = dict(line="their ships,",
                              prompt="oil painting, Viking ship at sea, long low open wooden hull without deck, single "
                                     "mast with one large square striped wool sail, row of oars, Gokstad ship, bearded "
                                     "crew, grey Baltic waves, low clouds",
                              neg="tall ship, galleon, frigate, three masts, two masts, many sails, rigging, cannons, "
                                  "flag, cabin",
                              style=VIKING_STYLE, base_neg=SHIP_NEG, folder="vikings")

# the first sword came out with a long two-hand grip and a ball pommel (13th-15th c.): a Viking-Age hilt has a grip
# of one hand's width, a short thick guard and a lobed pommel (Petersen types); dirhams tie it to the east
SHOTS["sword_v"] = viking("Their swords,",
                          "museum photograph of a 10th century Viking sword on dark wool, short one-handed grip one "
                          "hand wide, five-lobed pommel, short thick straight guard, broad pattern-welded blade with "
                          "wide fuller, a few Arabic silver dirham coins beside it",
                          "long grip, two-handed, ball pommel, round pommel, long crossguard, letters, inscription, "
                          "dagger, gold, jewels, hands",
                          "dim side light, cold muted tones, highly detailed")

# second try: the first Vasa prompts gave photographs of one man in costume with wolves; the painting style and the
# well-known scene (Vasa speaking to the men of Dalarna at Mora, winter 1520-21) now lead the prompt
SHOTS["vasa_c"] = history("then Gustav Vasa and his War of Liberation,",
                          "19th century Swedish history painting, oil on canvas, Gustav Vasa speaking to the men of "
                          "Dalarna at Mora in winter 1521, young bearded nobleman in red cloak on a snowy mound, crowd "
                          "of peasants with axes, spears and crossbows, wooden church",
                          "photograph, dog, wolf, animal, armour, helmet, crown")

SHOTS["gustavus_c"] = history("then the Lion of the North, Gustavus Adolphus, and his revolutionary campaigns",
                              "17th century battle painting, oil on canvas, King Gustavus Adolphus of Sweden at "
                              "Breitenfeld 1631 on a brown horse, pointed beard, broad-brimmed plumed hat, buff coat, "
                              "breastplate, sword raised, pikemen and musketeers behind, battle smoke",
                              "photograph, white horse, crown")

# "plumed hat" gave cocked hats of c. 1700 (and grey horses): the cavalier hat of the 1630s is named instead
SHOTS["gustavus_d"] = history("then the Lion of the North, Gustavus Adolphus, and his revolutionary campaigns",
                              "17th century oil painting, Thirty Years War, King Gustavus Adolphus of Sweden on a brown "
                              "horse, wide-brimmed cavalier hat with ostrich plume, buff leather coat, steel "
                              "breastplate, falling lace collar, pointed beard, sword raised, pikemen behind, smoke",
                              "bicorne, cocked hat, grey horse, photograph")

# Third round, from the research check of every real object shown (Skuldelev 3 / Roar Ege, Petersen type X,
# the Million Programme's slab and lamella blocks): the ship had a boom, a topmast with a pennant, ratlines and a
# painted hull; the sword a jewelled guard and an etched fantasy fuller; the suburb generic towers, fused cars
# and an American pickup.
SHOTS["baltic_ship_c"] = dict(line="their ships,",
                              prompt="oil painting, Viking trading ship like Skuldelev 3 on grey Baltic waves, "
                                     "clinker hull of tarred oak planks, stem curving up from the keel, single mast, "
                                     "one square wool sail on a yard, loose sail foot, steering oar, crew in cloaks",
                              neg="flag, pennant, rope ladder, ratlines, boom, second sail, topmast, cabin, "
                                  "bowsprit, gold stripe, three masts",
                              style=VIKING_STYLE, base_neg=SHIP_NEG, folder="vikings")
SHOTS["sword_x"] = viking("Their swords,",
                          "top-down museum photograph of a 10th century Viking sword on dark wool, plain iron "
                          "half-round pommel, straight plain iron crossguard, short leather grip, broad double-edged "
                          "blade with a wide shallow fuller, faint pattern-welded twist, light corrosion",
                          "gemstone, jewel, engraving, etched pattern, floral ornament, filigree, medallion, coins, "
                          "long grip, ball pommel, gold",
                          "dim side light, cold muted tones, highly detailed")
SHOTS["suburb_blocks_b"] = ("Segregated suburbs.",
                            "Swedish 1970s Million Programme estate, eight-storey prefabricated concrete slab block "
                            "beside three-storey lamella blocks, identical windows in a strict grid, balcony rows, "
                            "grey concrete panels, snowy courtyard, bare birches, dusk, lit windows",
                            "cars, people, pickup truck, skyscraper, graffiti, signs")

# Fourth round, from the same check. ski_patrol read as civilian hikers (teal anoraks, no rifles, some on foot):
# Swedish winter soldiers wear off-white or greyish snow smocks over the uniform, white helmet covers, rifles
# carried in front, and every man is on skis with two poles; a pulka sledge carries the group's load. The
# two Stockholm views had invented church towers standing in for Riddarholmen (whose spire is a black openwork
# cast-iron lattice): the new prompts keep the real character of the city (stone and stucco blocks, copper
# roofs, bridges, water) and leave out every spire, so no landmark is misdrawn.
SHOTS["ski_patrol_b"] = ("should a major crisis or war once again reach the borders of the North?",
                         "Swedish soldiers seen from behind skiing in single file through snowy pine forest, off-white "
                         "snow camouflage smocks and trousers, white helmet covers, rifles slung in front, every man on "
                         "skis with two poles, the last pulling a pulka sledge, twilight, snowfall",
                         "blue jacket, teal, turquoise, hikers, walking, civilian, backpackers, snowmobile, vehicle, "
                         "flag, face close-up, desert camouflage, green camouflage")
SHOTS["now_stockholm_b"] = ("This is a book about right now.",
                            "aerial view of central Stockholm at blue hour in winter, six-storey stone and stucco "
                            "blocks with green copper roofs, bridges over dark icy water, city lights reflecting, "
                            "light snowfall",
                            "church, spire, steeple, tower, cathedral, dome, skyscraper, minaret, text")
SHOTS["stockholm_storm_b"] = ("At the same time, Sweden faces a profound internal trial.",
                              "Stockholm waterfront seen across dark choppy water at dusk in winter, ochre and "
                              "rust-red historic stucco facades with copper roofs along a stone quay, heavy storm "
                              "clouds gathering, cold wind",
                              "church, spire, steeple, tower, cathedral, dome, people, skyscrapers, text")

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
