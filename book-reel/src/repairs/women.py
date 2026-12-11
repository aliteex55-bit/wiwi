"""Hands in the supplied home-front painting (assets/images/women_home_front.jpg, 2048x1152; boxes in its pixels).
The film shows the HD copy: after a run, `flock /tmp/heavy.lock python3 src/depthfx.py hd RealESRGAN_x2.pth`.

The eight faces are all good and are left alone. The shots that show these hands: the full cut's long pan under
'THE INVISIBLE DEFENSE' (it holds on the bandaging scene for about 5 s) and the reel's 1 s black-and-white shot of
it; both cuts' 2.9 s shot of the bowl woman, the wounded man and the right officer (about 2.1x to 2.4x).
None of the windows below reaches into another's mask, so their order does not matter.
"""

NEG = ("photograph, text, letters, watermark, signature, deformed, disfigured, blurry, bad anatomy, deformed eyes, "
       "eye patch, extra fingers, extra limbs")
HAND_NEG = NEG + ", fused fingers, missing fingers, mitten, glove, claw, blob, lump, six fingers"
STYLE = "18th-century oil painting, realistic, muted winter colours"

FIXES = {("women", "faces"): [
    # the wounded lying man's left hand, coming out of the bloodstained bandage on his forearm: the fingers fuse
    # into a pink mitten-like lump with no knuckles (full cut, the 5 s hold on the bandaging scene)
    dict(poly=[(1350, 772), (1395, 768), (1410, 778), (1410, 816), (1388, 822), (1360, 820), (1350, 802)],
         pad=100, strength=0.6, grow=4, feather=5, seed=1, neg=HAND_NEG,
         prompt="oil painting, " + STYLE + ", a wounded soldier's left hand with five fingers lying limp on his "
                "chest, relaxed curled fingers with clear knuckles, pale skin, forearm wrapped in a bloodstained "
                "linen bandage, grey wool coat, soft winter daylight"),
    # the right sitting officer's left hand on his stomach (from the buttoned cuff at its right): bundled soft
    # fingers, the back of the hand smears into the bandage at the wrist (both cuts' 2.9 s shot)
    dict(box=(1650, 812, 1735, 858), pad=100, strength=0.55, grow=4, feather=5, seed=1, neg=HAND_NEG,
         prompt="oil painting, " + STYLE + ", a resting officer's left hand with five relaxed fingers lying on "
                "his grey wool uniform coat, clear knuckles, wrist wrapped in a bloodstained linen bandage, "
                "soft winter light"),
    # the seated soldier's hand on the blanket behind the bandaging woman: a soft blob with no fingers
    dict(box=(1288, 592, 1335, 642), pad=100, strength=0.55, grow=4, feather=5, seed=1, neg=HAND_NEG,
         prompt="oil painting, " + STYLE + ", a seated soldier's right hand with five fingers resting on a "
                "grey-brown wool blanket on his lap, grey coat cuff, soft shadow, winter light"),
]}
