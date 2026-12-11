"""Melted people of the divided square (assets/images/modern/divided_square.jpg, 1536x2688; boxes in its pixels).

Full cut only, about 2.2 s, graded dark and seen from high above: the people are silhouettes 15-60 px tall on the
1920 frame. Several of them had melted into the dark centre strip, into bollards or into one another (headless
cloaks, a figure on a plinth, legs running into the asphalt, a smeared walker with a double shadow). Each is
repainted as ordinary people in dark winter coats with one shadow each; each window is enlarged about 3.5x.
"""

STYLE = ("cinematic photograph, shot on 35mm film, high angle view looking down from a tall building onto a snowy "
         "city square at night, muted steel blue and grey tones, subtle film grain, realistic")
NEG = ("painting, illustration, drawing, cartoon, 3d render, text, watermark, blurry, deformed, disfigured, "
       "bad anatomy, headless, extra limbs, extra arms, fused bodies, melted, blob, statue, mannequin, ghost, "
       "double exposure, red")
S2 = "photograph at night from a tall building, high angle view of a snowy city square, muted blue-grey, film grain"
EMPTY_NEG = "person, people, figure, man, woman, cloak, coat, body, text, watermark, blurry, deformed"

FIXES = {("divided_square", "faces"): [
    # under the subtitle: four or five figures melted into one blob on the strip, one of them a red-orange smear
    dict(box=(685, 710, 790, 850), pad=90, strength=0.62, grow=4, feather=5, seed=1, neg=NEG,
         prompt=STYLE + ", a small group of four people in dark winter coats standing close together on "
                "a dark asphalt strip in the snow, seen from high above, separate heads, shoulders and legs"),
    # middle of the frame: headless cloaks folded over the strip's right edge, with smeared double shadows
    dict(box=(752, 1172, 862, 1322), pad=90, strength=0.65, grow=4, feather=5, seed=1, neg=NEG,
         prompt=STYLE + ", two people in dark winter coats standing on the snow beside a dark asphalt "
                "strip, full-length figures seen from high above, each with a head, shoulders and two legs, "
                "one long soft shadow each on the snow"),
    # left of the strip: a figure bent double beside a figure fused onto a bollard, like a bust on a plinth
    dict(box=(648, 1495, 722, 1602), pad=90, strength=0.72, grow=4, feather=5, seed=2, neg=NEG,
         prompt=STYLE + ", two people in dark winter coats standing on the snow facing each other and "
                "talking, full-length figures seen from high above, heads, shoulders and legs, long soft "
                "shadows on the snow"),
    # beside it, on the strip: a dark cloak-like shape lying along the asphalt. Paint the strip back.
    dict(box=(730, 1452, 775, 1545), pad=90, strength=0.9, grow=4, feather=5, seed=3, neg=EMPTY_NEG,
         prompt=S2 + ", empty dark wet asphalt strip, plain grey tarmac"),
    # across the strip from them, at the kerb: a white body with a black hood and a black tail, like a penguin,
    # with a broad smeared shadow
    dict(box=(778, 1428, 842, 1560), pad=90, strength=0.72, grow=4, feather=5, seed=2, neg=NEG,
         prompt=S2 + ", one person in a light grey hooded winter coat walking beside a dark asphalt strip, seen "
                "from high above, head, arms and legs, one long soft shadow"),
    # just above the label: a person beside a grey headless column that reads as a second, headless person
    dict(box=(645, 1645, 715, 1742), pad=90, strength=0.62, grow=4, feather=5, seed=1, neg=NEG,
         prompt=STYLE + ", two people in dark winter coats standing side by side on the snow, "
                "full-length figures seen from high above, heads, shoulders and legs, soft shadows"),
    # under the label: a headless crouched blob, and two overlong figures (one with a red smeared face) whose
    # legs run down into the strip
    dict(box=(650, 1940, 812, 2078), pad=80, strength=0.62, grow=4, feather=5, seed=1, neg=NEG,
         prompt=STYLE + ", four people in dark winter coats standing on the snow on both sides of a dark "
                "asphalt strip, full-length figures seen from high above, heads, shoulders and legs, "
                "long soft shadows"),
    # bottom left: a stretched walker with a hooked, flailing arm and a doubled ghost shadow
    dict(box=(508, 2400, 584, 2602), pad=80, strength=0.62, grow=4, feather=5, seed=1, neg=NEG,
         prompt=STYLE + ", one person in a dark winter coat walking across the snow, full-length figure "
                "seen from high above, head, arms and legs, one long soft shadow"),
    # (second pass) left of the strip, beside the first group: a hooded figure with no arms whose lower body is
    # a white post outlined in black, like a bust on a plinth. Seed 2 left the post as a stick beside a raised leg.
    dict(box=(648, 780, 676, 866), pad=90, strength=0.65, grow=4, feather=5, seed=1, neg=NEG,
         prompt=STYLE + ", one person in a dark hooded winter coat and dark trousers standing on the snow, "
                "full-length figure seen from high above, head, shoulders, arms and two legs, one soft shadow"),
    # (second pass) the walker at the bottom right of the first group had pale, half-transparent bare legs
    dict(box=(758, 800, 792, 856), pad=90, strength=0.5, grow=4, feather=5, seed=1, neg=NEG,
         prompt=STYLE + ", one person in a short dark winter coat, dark trousers and boots walking away on "
                "the snow, seen from high above"),
    # (second pass) right of the strip under the subtitle: a pointed hood on a cone with no head, arms or legs
    dict(box=(940, 786, 968, 848), pad=90, strength=0.6, grow=4, feather=5, seed=1, neg=NEG,
         prompt=STYLE + ", one person in a dark hooded winter coat standing on the snow, full-length figure "
                "seen from high above, head, shoulders and legs, one long soft shadow"),
]}
