"""Hands in the supplied home-front painting (assets/images/women_home_front.jpg, 2048x1152; boxes in its pixels).
The film shows the HD copy: after a run, `flock /tmp/heavy.lock python3 src/depthfx.py hd RealESRGAN_x2.pth`.

The eight faces are all good and are left alone. The shots that show these hands: the full cut's long pan under
'THE INVISIBLE DEFENSE' (it holds on the bandaging scene for about 5 s) and the reel's 1 s black-and-white shot of
it; both cuts' 2.9 s shot of the bowl woman, the wounded man and the right officer (about 2.1x to 2.4x).
Each window lies clear of every other fix's mask, except the last two: the sixth repaints the pot hand again on
top of the fix before it, and the seventh (the pot itself, a modern stainless-steel stockpot made period iron) has
the repaired hand in its window, so these must stay in this order and at the end.
"""

NEG = ("photograph, text, letters, watermark, signature, deformed, disfigured, blurry, bad anatomy, deformed eyes, "
       "eye patch, extra fingers, extra limbs")
HAND_NEG = NEG + ", fused fingers, missing fingers, mitten, glove, claw, blob, lump, six fingers"
TUCK_NEG = HAND_NEG + ", merged hands, one hand with two arms, ring, hook, loop, chain, rope"
POT_NEG = (NEG + ", stainless steel, chrome, aluminium, polished silver metal, shiny steel, modern stockpot, "
           "saucepan, riveted handles, loop handles, side handles, two handles, plastic, enamel, hand, fingers")
STYLE = "18th-century oil painting, realistic, muted winter colours"

FIXES = {("women", "faces"): [
    # the wounded lying man's left hand, coming out of the bloodstained bandage on his forearm across his chest:
    # the fingers fused into a pink mitten-like lump with no knuckles (full cut, the 5 s hold on the bandaging
    # scene). Now a relaxed open hand lying limp on his chest; the bandage starts a little further up the forearm.
    # Tried: strength 0.6 (still a soft fist), 0.7 seeds 2 and 3 (a clenched fist; bloody fingers), a narrower
    # mask that kept the wrist bandage (seed 4: the bandage turned see-through; seed 5: red blots on the hand).
    dict(poly=[(1350, 772), (1395, 768), (1410, 778), (1410, 816), (1388, 822), (1360, 820), (1350, 802)],
         pad=100, strength=0.75, grow=4, feather=5, seed=4, neg=HAND_NEG,
         prompt="oil painting, " + STYLE + ", a wounded soldier's relaxed left hand with five fingers lying limp "
                "on his chest, back of the hand, long fingers pointing left, clear knuckles, pale skin, the wrist "
                "and forearm wrapped in a white linen bandage with blood stains, grey wool coat, soft winter "
                "daylight"),
    # the right sitting officer's left hand on his stomach (from the coat cuff at its right): bundled soft
    # fingers, the back of the hand smears into the linen at the wrist (both cuts' 2.9 s shot, about 2.4x).
    # Seed 1 at 0.55 put a blue ring-like mark on the back of the hand.
    dict(box=(1650, 812, 1735, 858), pad=90, strength=0.6, grow=4, feather=5, seed=2, neg=HAND_NEG,
         prompt="oil painting, " + STYLE + ", a resting officer's left hand with five relaxed fingers lying on "
                "his grey wool uniform coat, back of the hand, fingers pointing left, clear knuckles, wrist in a "
                "grey coat cuff with a bloodstained linen bandage, soft winter light"),
    # the seated soldier's right hand on the blanket behind the bandaging woman: a soft blob with no fingers.
    # Strength 0.55 left it soft.
    dict(box=(1288, 592, 1335, 642), pad=80, strength=0.65, grow=4, feather=5, seed=2, neg=HAND_NEG,
         prompt="oil painting, " + STYLE + ", a seated soldier's right hand with five fingers resting on a "
                "grey-brown wool blanket on his lap, fingers draped over the blanket, grey coat cuff, soft "
                "shadow, winter light"),
    # the blue-cloak woman's hand on the bread basket: the forearm ended in a fingerless stump under the cloth
    # (full cut's pan, about 7 s). Now four fingers hook over the wicker rim. Seed 1 at 0.6 on a smaller box
    # drew one huge thumb; seed 2 at 0.7 was good but showed only two fingers.
    dict(box=(912, 540, 962, 592), pad=90, strength=0.7, grow=4, feather=5, seed=3, neg=HAND_NEG,
         prompt="oil painting, " + STYLE + ", a peasant woman's hand gripping the wicker rim of a bread basket at "
                "her hip, back of the hand with four curled fingers hooked over the rim and the thumb beside them, "
                "bare forearm below a grey rolled sleeve, a linen cloth hanging over the basket, snowy daylight"),
    # the green-shawl woman's left hand on the pot's wire bail: the fingers merged into a fist with no knuckles
    # (full cut's pan, partly veiled by steam). Kept at 0.5 so the steam stays. Seed 1 drew a stray second wire
    # across the fingers, seed 2 a hole where the wire meets the hand.
    dict(box=(636, 598, 702, 662), pad=90, strength=0.5, grow=4, feather=5, seed=3, neg=HAND_NEG,
         prompt="oil painting, " + STYLE + ", a peasant woman's hand with five fingers holding the thin wire bail "
                "handle of a steaming pot, fingers curled around the wire, thumb on top, brown wool sleeve rolled "
                "back, rising steam, winter daylight"),
    # the same hand again: the blue-cloak woman's grey sleeve (her right forearm) came down into the very same fist
    # as the green-shawl woman's brown sleeve, so one hand had two arms. Now it is one clear fist with knuckles from
    # the brown sleeve, and the grey sleeve's wrist passes behind it (her hand is hidden behind the first). Covers
    # the fix above, so it must come after it. Tried: two hands side by side (strength 0.6 seed 1: clasped,
    # interlaced fingers and a stray wire in the steam; 0.62 seeds 3, 4: a rope bracelet or extra fingertips under
    # the fist), a second hand to the right of the fist (0.7, 0.75: one big fist from the grey sleeve, rope, extra
    # wires), other seeds of this prompt (5: the grey sleeve turned to rags; 6: a long straight finger; 7: a brass
    # tube on the wire), and a second repaint to hide the grey wrist under its sleeve or in shadow (the wrist then
    # flowed into the back of the hand, or got a drawn black line).
    dict(box=(628, 580, 712, 668), pad=90, strength=0.6, grow=4, feather=5, seed=2, neg=TUCK_NEG,
         prompt="oil painting, " + STYLE + ", a peasant woman's hand from a rolled-back brown wool sleeve gripping "
                "the thin wire bail of a steaming pot, fingers curled round the wire; behind her hand a second "
                "woman's grey linen sleeve, her hand hidden behind the first, steam"),
    # the soup pot between the two women was a modern stainless-steel stockpot with riveted loop handles (two
    # stacked on its right side): wrong for a Swedish home front of about 1700-1720. Now a sooty, rounded cast-iron
    # pot with a thick rim and small ears, the kind hung over the fire by an iron bail; the bail and the hand on it
    # (the two fixes above) are outside the mask and stay as they were (full cut's pan, about 82-86 s). A small
    # hook still hangs from the rim on the left: three small repaints of it (0.5, 0.8, 0.9) left it, or made it a
    # ring or a shorter tab, so it stays. Tried: a hammered copper kettle (seed 1: the soup turned into a bare empty
    # pot, the ladle a club); a shorter prompt (seed 2: a smaller pot, the bail ending in mid-air; seed 3: a rusty
    # straight-sided stockpot with loop handles again). CLIP drops the prompt's last words (over 77 tokens).
    dict(poly=[(558, 730), (566, 715), (585, 705), (615, 699), (650, 696), (690, 697), (716, 700), (734, 706),
               (752, 710), (755, 744), (737, 750), (734, 790), (720, 807), (690, 816), (650, 819), (612, 815),
               (588, 807), (577, 790), (575, 754), (558, 749)],
         pad=90, strength=0.8, grow=4, feather=5, seed=1, neg=POT_NEG,
         prompt="oil painting, " + STYLE + ", a heavy old blackened cast-iron cooking pot with a rounded belly and "
                "a thick rim, sooty dull black iron, a small cast ear at each side of the rim holding a thin iron "
                "wire bail, full of brown soup, a wooden ladle in the soup, steam rising, soft warm highlights on "
                "the iron, winter daylight"),
]}
