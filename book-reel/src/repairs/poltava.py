"""Faces and bodies in the Poltava retreat painting (assets/images/poltava_retreat.jpg, 2048x1152, its own pixels).
The film shows the HD copy: after a run, `flock /tmp/heavy.lock python3 src/depthfx.py hd RealESRGAN_x2.pth`.
Only the left rank's mask reaches into the foot's window, so the foot runs after it.
Tried and left out: the column marching behind at upper right (x 1295-1590, y 425-600, full cut only), whose
mid-distance faces are soft, with dot eyes. Three tries (one window at 0.38 and 0.45, two smaller windows at 0.38,
several seeds) gave red smears on lips and noses, a toothbrush moustache or mushier faces, and none read better
than the original in the HD copy, so the column keeps its original faces."""

FIXES = {("poltava", "faces"): [
    # the wounded man on the cart, at the centre of both shots: a smooth doll-like face, almost a young woman's,
    # in a shapeless black hood that melts into a tricorne brim, with a white rosette at the temple and a black
    # outline running from the hood round his shoulder like a cable. Now a young man with his eyes closed and
    # his black tricorne still on, his head against the side of the cart (0.5 kept the hood and the rosette;
    # 0.7 and other seeds gave a gaping mouth, a stray hand at his head or kept the rosette)
    dict(box=(1125, 548, 1220, 628), pad=100, strength=0.6, grow=6, feather=8, seed=2,
         prompt="oil painting, 18th-century battle painting, the pale face of an unconscious wounded young Swedish "
                "soldier, a man with stubble, lying on his back on a cart, eyes closed, head turned to the side, "
                "dark brown hair, black tricorne hat fallen behind his head, white neckcloth, blue coat, overcast "
                "grey light, muted colours",
         neg="photograph, woman, girl, feminine, makeup, lipstick, bonnet, hood, bow, ribbon, rosette, text, "
             "watermark, signature, deformed, disfigured, blurry, bad anatomy, deformed eyes"),
    # the rank walking beside the cart at the left: a mushy face with no eyes (870-910) and a smeared one half
    # behind a musket (1000-1040)
    dict(box=(855, 500, 1045, 585), pad=40, strength=0.4, grow=4, feather=7, seed=1,
         prompt="oil painting, 18th-century battle painting, weary Swedish Carolean infantrymen walking beside a "
                "cart, black tricorne hats, blue coats, muskets on their shoulders, tired realistic male faces, "
                "unshaven, distinct eyes, misty grey overcast light, soft painterly detail",
         neg="photograph, woman, smeared faces, text, watermark, signature, deformed, disfigured, blurry, "
             "bad anatomy, deformed eyes, extra limbs"),
    # the wounded man's near foot ended in a flat dark slab, like a post: now a worn black shoe, toe up, like his
    # other foot (a wider box at 0.7 gave a jester's shoe and a gold garter)
    dict(box=(940, 635, 985, 700), pad=70, strength=0.6, grow=3, feather=5, seed=3,
         prompt="oil painting, 18th-century, a wounded soldier lying on a wooden cart, his foot in a plain worn "
                "black leather shoe, sole and heel towards us, toe pointing up, dirty white stocking, mud, dim grey "
                "light",
         neg="photograph, gold, jewel, ring, garter, band, ornament, text, watermark, signature, deformed, blurry, "
             "bad anatomy, extra feet, post, stake, slab"),
]}
