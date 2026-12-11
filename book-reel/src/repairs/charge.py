"""Faces and hands of the supplied charge painting (assets/images/swedish_charge.jpg, 2048x1152; boxes in its pixels).

Shot A (both cuts, the Russians in fur hats at bottom left, about 3x) and the full cut's shot B (the officer, the
front Caroleans and the lying Russian, about 1.8x) show these. The painting is soft, so every window is enlarged
about 5x before it is repainted.
"""

NEG = ("photograph, text, letters, watermark, signature, deformed, disfigured, blurry, bad anatomy, deformed eyes, "
       "eye patch, extra fingers, extra limbs")
FACE_NEG = NEG + ", spectacles, glasses, eyeglasses, goggles, crossed eyes, uneven eyes"
HAND_NEG = NEG + ", fused fingers, missing fingers, mitten, claw, blob, six fingers"
STYLE = "18th-century battle painting in a snowstorm, painterly brushwork"

FIXES = {("charge", "faces"): [
    # --- shot A: the Russians at bottom left ---
    # the young Russian in the black cocked hat looks as if he wore round spectacles: smeared rings for eyes
    dict(box=(472, 618, 548, 690), pad=70, strength=0.45, grow=4, feather=6, seed=1, neg=FACE_NEG,
         prompt="oil painting, " + STYLE + ", a young Russian soldier with long brown hair under a black cocked "
                "hat, frightened face looking ahead, two clear eyes under dark brows, no spectacles, mouth open "
                "in alarm, dark fur collar, dim cold winter light"),
    # the big fur-hat Russian's hand on the musket is a pink lump with no fingers
    dict(box=(462, 900, 525, 958), pad=70, strength=0.65, grow=4, feather=6, seed=1, neg=HAND_NEG,
         prompt="oil painting, " + STYLE + ", a soldier's right hand with five fingers gripping a flintlock "
                "musket, clear knuckles, thumb wrapped around the wooden stock, fur cuff of a dark green wool "
                "coat sleeve, cold dim winter light"),
    # the shouting Russian in the fur cap: two dark smudges at different heights for eyes
    dict(box=(318, 550, 380, 615), pad=60, strength=0.5, grow=4, feather=6, seed=2, neg=FACE_NEG,
         prompt="oil painting, " + STYLE + ", a Russian soldier in a dark brown fur cap shouting, stubbled face, "
                "two clear eyes under dark brows, open mouth, dark coat, veiled by blowing snow, dim cold light"),
    # the Russian in the black fur hat at the left edge: soft, uneven eyes
    dict(box=(205, 615, 275, 680), pad=60, strength=0.4, grow=4, feather=6, seed=1, neg=FACE_NEG,
         prompt="oil painting, " + STYLE + ", a young Russian soldier in a black fur hat, frightened face looking "
                "right, two matching eyes, open mouth, long brown hair, dark coat, dim cold light"),

    # --- shot B (full cut): the front Caroleans, the officer and the lying Russian ---
    # the wounded Russian lying in the snow: a muddy smear for an eye and a twisted mouth
    dict(box=(852, 930, 922, 995), pad=60, strength=0.45, grow=4, feather=6, seed=1, neg=FACE_NEG,
         prompt="oil painting, " + STYLE + ", a young Russian soldier lying wounded in the snow, brown hair "
                "under a black fur hat, pained face, eyes squeezed shut, mouth open in a cry, grey wool coat, "
                "stormy winter light"),
    # ... and the hand he presses to his temple is a fingerless mitten
    dict(box=(918, 932, 968, 1000), pad=60, strength=0.65, grow=4, feather=6, seed=1, neg=HAND_NEG,
         prompt="oil painting, " + STYLE + ", a wounded soldier's left hand with five fingers pressed against "
                "his temple, fingers spread over his brown hair, thumb visible, grey wool coat sleeve, stormy "
                "winter light"),
    # ... and his other hand on the snow beside the dropped bayonet is a pink smear, with a brown smudge under the
    # bayonet socket. The box covers both: a smaller one (885,1062-968,1108 at 0.6) left a second set of finger
    # ridges over the knuckles and the smudge beside them, so it read as two hands. At 0.75 he makes a fist.
    dict(box=(880, 1056, 998, 1110), pad=60, strength=0.75, grow=4, feather=6, seed=1,
         neg=HAND_NEG + ", bracelet, wristband, studs, rivets, armour, gauntlet, two hands, overlapping hands, "
                        "second hand",
         prompt="oil painting, " + STYLE + ", a single bare hand with five fingers lying palm down on the snow, "
                "fingers together, fingertips just touching the dark iron socket of a fallen bayonet, plain grey "
                "wool coat sleeve, only one hand, dim winter light"),
    # the left front Carolean's hand on the musket is a pink lump
    dict(box=(700, 644, 748, 692), pad=60, strength=0.6, grow=4, feather=6, seed=1, neg=HAND_NEG,
         prompt="oil painting, " + STYLE + ", a Swedish Carolean soldier's hand with five fingers firmly gripping "
                "the brown wooden stock of a flintlock musket, knuckles and thumb wrapped around the stock, yellow "
                "cuff, blue wool coat, winter light"),
    # ... and his other, open hand is a claw with three fused fingers
    dict(box=(848, 630, 908, 682), pad=60, strength=0.6, grow=4, feather=6, seed=1, neg=HAND_NEG,
         prompt="oil painting, " + STYLE + ", a running Swedish Carolean soldier's hand with five fingers hanging "
                "half open at his side, thumb and fingers clearly separate, yellow coat cuff, blue wool coat, "
                "winter light"),
    # the middle front Carolean (moustache, shouting): one eye a slit, the other lost in shadow
    dict(box=(985, 465, 1048, 528), pad=60, strength=0.4, grow=4, feather=6, seed=1, neg=FACE_NEG,
         prompt="oil painting, " + STYLE + ", a Swedish Carolean soldier with a thick brown moustache shouting as "
                "he charges, two clear open eyes under heavy brows, black tricorne with yellow trim, long brown "
                "hair, yellow neckcloth, blue coat, winter light"),
    # the officer's gloved sword hand: mushy fingers, the hilt's rings loop through the fist
    dict(box=(1092, 215, 1170, 305), pad=60, strength=0.55, grow=4, feather=6, seed=1, neg=NEG + ", fused fingers",
         prompt="oil painting, " + STYLE + ", an 18th-century cavalry officer's raised right fist in a buff "
                "leather gauntlet with five fingers firmly gripping the hilt of a sabre, brass knuckle guard "
                "curving over the back of the fist, round pommel, stormy grey winter sky"),
    # a black boot in a stirrup sticks out at the horse's chest, far ahead of the rider
    dict(box=(1540, 725, 1612, 780), pad=60, strength=0.75, grow=4, feather=6, seed=1,
         neg=NEG + ", boot, stirrup, shoe, leg, foot, rider, person",
         prompt="oil painting, " + STYLE + ", the dark brown chest and shoulder of a galloping horse against "
                "blowing snow and fog, leather breast strap, winter light"),
]}
