"""Faces and hands of the group in the snowy park (assets/images/modern/home_front.jpg, 1536x2688; boxes in its
pixels). The base picture is the committed one, in which the third arm was already painted out (see inpaint.py).

Full cut only, about 5.5 s under "but through civic trust, social justice, and a united home front", graded dark
and warm: the people fill the bottom 40% of the frame, faces 100-160 px and hands 100-200 px on the 1920 frame.

The order keeps the windows apart, so that a fix can be tuned without repainting the others: a window holds the
mask of an earlier fix only where noted (the fix then comes after the one it borders).

Left as it is: the teal-coat woman's eyes (the near eye glances sideways). Three tries at the whole face at strength
0.35-0.45 either changed nothing or made her skin dirty and the eyes and mouth worse; only her mouth is retouched.

Prompts are kept under CLIP's 77 tokens (SHORT instead of STYLE): longer ones are cut off at the end.
"""

STYLE = ("cinematic photograph, shot on 35mm film, snowy park at dusk, warm lantern light, muted teal and steel "
         "blue tones, subtle film grain, highly detailed, realistic")
# without "snowy" and "lantern": on faces those made snowflake specks and a small glowing orb
FACE_STYLE = ("cinematic photograph, shot on 35mm film, winter evening in a park, soft warm light on the faces, "
              "muted teal and steel blue tones, subtle film grain, highly detailed, realistic skin texture")
NEG = ("painting, illustration, drawing, cartoon, anime, 3d render, text, watermark, blurry, deformed, disfigured, "
       "bad anatomy, melted, smeared, waxy skin, plastic skin, deformed eyes, asymmetric eyes, cross-eyed, "
       "closed eyes, sore, wound, scar, wart, piercing, nose ring")
FACE_NEG = NEG + ", snowflakes, specks, droplets, tears, spots, glare, lens flare, glowing orb, double lips"
HAND_NEG = ("painting, illustration, drawing, cartoon, anime, 3d render, text, watermark, blurry, deformed, "
            "disfigured, bad anatomy, bad hands, extra fingers, missing fingers, fused fingers, six fingers, "
            "extra hands, extra arms, mutated hands, claws, melted, transparent, see-through, phone, box")

SHORT = "cinematic photograph, 35mm film, winter evening, soft warm light, muted teal tones, film grain, realistic"
CLEAN_HAND_NEG = ("dark nails, dirty nails, nail polish, grime, dirt, tanned skin, man's hands, extra fingers, "
                  "fused fingers, missing fingers, bad hands, deformed, melted, see-through, painting, cartoon, text, "
                  "watermark, blurry")

FIXES = {("home_front", "faces"): [
    # left: the elderly person in the grey beanie, in profile. The eye is a pale horizontal smear with no iris,
    # the skin waxy orange
    dict(box=(300, 1335, 420, 1490), pad=90, strength=0.45, grow=6, feather=8, seed=1, neg=NEG,
         prompt=STYLE + ", side profile of an elderly woman about 70 in a grey knit beanie, looking right at "
                "her friend, natural eye with an iris and eyelids, lined weathered skin, grey fleece collar of a "
                "teal parka"),
    # a dark blue-grey oval like an earbud or a hole where the beanie elder's ear should be
    dict(box=(295, 1390, 330, 1425), pad=80, strength=0.75, grow=4, feather=6, seed=2,
         neg="earbud, headphones, earphone, hole, dark spot, black, earring, hearing aid, text, watermark, blurry",
         prompt=SHORT + ", grey hair and the lobe of an elderly woman's ear under the edge of a grey knit beanie, "
                "lined skin, grey fleece collar"),
    # the white-haired woman's hands and cup: sausage fingers fused into a two-rimmed orange vessel with a dark
    # hole, the other grey glove wrapped round it with no shape. Seed 1 (with STYLE) gave right anatomy but
    # grey-brown fingers with dark taupe nails, like grime; seed 2 two cups and a ring; full gloves leathery fingers
    dict(box=(488, 1672, 712, 1808), pad=90, strength=0.7, grow=6, feather=8, seed=3, neg=CLEAN_HAND_NEG,
         prompt=SHORT + ", an old woman's two hands in grey knitted fingerless gloves holding one paper cup of "
                "coffee, five fingers each, pale rosy aged skin, clean pink fingernails, dark wool coat"),
    # the white-haired old woman, the focal smiling face: a dark hole like a sore on the side of the nose,
    # lumpy waxy skin, uneven eyes (pad 75: the window stops short of the hands below; it holds the beanie face's
    # mask). Seed 1 left water-drop specks on her cheek and a doubled upper lip
    dict(box=(470, 1410, 615, 1565), pad=75, strength=0.45, grow=6, feather=8, seed=2, neg=FACE_NEG,
         prompt=FACE_STYLE + ", warmly smiling old woman about 75 with untidy white hair, natural nose, soft "
                "wrinkled skin, gentle smile, both eyes looking right at her friend, grey knitted scarf, dark coat"),
    # that repaint left a dark crease from the near eye's inner corner over the bridge of the nose and a dark arc
    # under the eye, like half a spectacle rim; this softens it (a faint line stays). A whole-face retry (0.40,
    # seed 4) gave heavy lips and staring eyes; this box at 0.45 seed 2 added freckles and kept the line
    dict(box=(535, 1450, 610, 1505), pad=70, strength=0.35, grow=4, feather=6, seed=1,
         neg=("glasses, spectacles, scar, dark line, crease, age spots, moustache, specks, deformed eyes, painting, "
              "cartoon, blurry, text, watermark"),
         prompt=SHORT + ", close-up of a smiling old woman's eyes and the bridge of her nose, smooth soft skin "
                "with fine wrinkles, natural eyes looking right"),
    # right: the maroon-coat woman in the black beanie, in profile facing left. A slit eye, doughy merged nose and
    # lips, a chin dissolving into the collar. Seed 1 left a pale blob on the tip of the nose
    dict(box=(1180, 1390, 1285, 1535), pad=90, strength=0.5, grow=6, feather=8, seed=3, neg=FACE_NEG,
         prompt=FACE_STYLE + ", side profile of a woman about 40 facing left in a black knit beanie, looking "
                "down at the cup in her hand, natural eye, nose, lips and chin, dark scarf, maroon wool coat"),
    # the teal-coat woman's hands on a small brown box: overlong fused fingers, an extra dark finger between the
    # hands, fingertips melting into the box. Make it the cup of hot tea the volunteers hand out
    dict(box=(835, 1530, 1030, 1640), pad=90, strength=0.65, grow=6, feather=8, seed=1, neg=HAND_NEG,
         prompt=STYLE + ", a woman's two hands with five natural fingers each, holding a small dark brown cup "
                "of hot tea in front of her teal wool coat and grey scarf"),
    # the maroon-coat woman's hand on the white paper cup: the cup shows through the fingers, a second set of
    # fingers behind them, no thumb (the window holds the teal hands' mask)
    dict(box=(1045, 1690, 1160, 1840), pad=90, strength=0.65, grow=6, feather=8, seed=1, neg=HAND_NEG,
         prompt=STYLE + ", a woman's hand with five fingers wrapped around a white paper cup of hot drink, "
                "fingers on the front of the cup, maroon wool coat sleeve, teal coat behind"),
    # a grey lump like a bow at the base of the maroon woman's pom-pom (the window holds the maroon face's mask)
    dict(box=(1265, 1300, 1330, 1365), pad=80, strength=0.5, grow=4, feather=6, seed=1,
         neg="bow, ribbon, flower, brooch, badge, face, eye, text, watermark, blurry, deformed",
         prompt=STYLE + ", black knit beanie with a fluffy grey pom-pom on top, dark park behind"),
    # a reddish-brown shape like a fox fur with a tail hangs between the white-haired woman's scarf and the edge of
    # her coat. It stays brown but becomes a plain suede flap with folds (the window holds the white hands' mask)
    dict(box=(645, 1830, 715, 1995), pad=70, strength=0.6, grow=4, feather=6, seed=1,
         neg="fur, fox, animal, tail, bag, red, orange, brown, hand, fingers, text, watermark, blurry, deformed",
         prompt=STYLE + ", side of a dark charcoal wool winter coat hanging down, plain fabric folds, grey knitted "
                "scarf end beside it, snow behind"),
    # the teal-coat woman's mouth: red lips drawn only on the left half, a pale speck under the nose tip
    dict(box=(960, 1340, 1015, 1385), pad=90, strength=0.38, grow=4, feather=6, seed=1,
         neg=("specks, spots, white dots, lipstick smear, crooked mouth, double lips, teeth, deformed, painting, "
              "cartoon, blurry, text, watermark"),
         prompt=SHORT + ", face of a woman about 35 looking down, closed gentle half smile, both lips complete, "
                "natural lips and philtrum, smooth skin"),
    # the maroon woman's chin: an orange sliver under the lip and dark streaks over the teal shoulder in front
    dict(box=(1203, 1488, 1240, 1532), pad=80, strength=0.45, grow=4, feather=6, seed=1,
         neg="orange, drip, streaks, hair strands, lines, deformed, painting, cartoon, blurry, text, watermark",
         prompt=SHORT + ", side profile of a woman's chin and jaw line above a dark scarf, teal wool coat "
                "shoulder in front, smooth skin"),
    # a fifth fingertip curls round the top-left edge of her cup above the four fingers across the front (a box
    # at strength 0.6 only paled it)
    dict(poly=[(1045, 1716), (1061, 1714), (1063, 1743), (1045, 1745)], pad=80, strength=0.9, grow=3, feather=4,
         seed=2, neg="finger, fingertip, nail, hand, skin, deformed, text, watermark, blurry",
         prompt=SHORT + ", the straight left edge of a white paper coffee cup against a dark teal wool coat"),
]}
