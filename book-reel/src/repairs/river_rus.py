"""Faces and hands of the four Rus rowers (assets/images/vikings/river_rus.jpg, 1536x2688; boxes in its pixels).
The base picture is the committed one, whose near hull was already recoloured (see inpaint.py).

Full cut only, 2.8 s under the 'THE VIKINGS' title (design 48.20-51.13): the whole boat is in frame the whole
time at 0.71-0.89 output px per picture px, so the faces are 55-90 px and the hands 40-80 px on the 1920 frame.
The men, left to right: A in a wool cap at the back, B standing with the long beard, C seated in front with long
light-brown hair, D the big rower on the right in three-quarter view.

All four faces and four hands the review found are repaired: every man now has two open, matching eyes and a
closed mouth, and every hand five fingers. B's hand comes after C's face and its window holds that face's mask,
and the same goes for A's face, so a change to either face repaints B's hand as well.
The last two fixes take out two things that do not belong in the 9th-10th century, both on D: a pale wire hanging
from his earlobe and a knitted rib cuff on his oar arm.
"""

STYLE = "oil painting, painterly realism, cold muted blue-grey palette, soft overcast misty light"
NEG = ("photograph, text, letters, watermark, signature, deformed, disfigured, blurry, bad anatomy, deformed eyes, "
       "eye patch, extra fingers, extra limbs, helmet")
FACE_NEG = NEG + (", closed eyes, squinting, winking, sleepy, half-closed eyes, blind eye, white eye, cross-eyed, "
                  "asymmetric eyes, grimace, open mouth, teeth, smile, waxy skin, doll")
HAND_NEG = NEG + (", fused fingers, missing fingers, mitten, glove, stump, claw, blob, lump, six fingers, "
                  "extra hands, melted")
# FACE_NEG is longer than CLIP's 77 tokens, so its last words are cut. The shorter negatives below are used
# by the fixes that needed a second try (A's and C's faces, D's oar hand, B's hand)
NEG2 = ("photograph, text, letters, watermark, signature, deformed, disfigured, blurry, bad anatomy, extra fingers, "
        "extra limbs")
FACE_NEG2 = NEG2 + (", closed eyes, squinting, half-closed eyes, blind eye, cross-eyed, asymmetric eyes, grimace, "
                    "open mouth, teeth, waxy skin")
HAND_NEG2 = NEG2 + (", fused fingers, missing fingers, mitten, glove, stump, claw, blob, lump, six fingers, "
                    "extra hands, melted")

FIXES = {("river_rus", "faces"): [
    # D, the big rower on the right, three-quarter view looking left: the far eye is a pale slit with no pupil
    # and does not match the near one (a milky, blind-looking eye). The box holds both eyes, brows and the nose.
    # Now both eyes have dark irises and look left along the river.
    dict(box=(782, 1188, 866, 1248), pad=90, strength=0.4, grow=6, feather=8, seed=1, neg=FACE_NEG,
         prompt=STYLE + ", Viking Age Rus rower in three-quarter view, man about 35 with long brown hair swept "
                "back and a full red-brown beard, both eyes open with dark brown irises and pupils looking left "
                "along the river, natural eyelids, focused calm expression"),
    # B, standing, long brown beard: both eyelids hang half shut and the eyes are uneven (winking, sleepy).
    # Now two even eyes looking down past the men in front of him.
    dict(box=(428, 1084, 502, 1150), pad=90, strength=0.4, grow=6, feather=8, seed=1, neg=FACE_NEG,
         prompt=STYLE + ", Viking Age Rus trader, tall man about 40 with long wavy brown hair and a long full "
                "brown beard, standing in a boat, both eyes open looking ahead, calm serious expression, closed "
                "mouth"),
    # A, at the back in a cloth cap: a small soft waxy face with squinting uneven eyes and no mouth. Seed 1 left
    # the eyes uneven and the skin blotchy, seed 2 heavy-lidded, seed 4 soft with shadowed eyes.
    dict(box=(250, 1212, 318, 1288), pad=75, strength=0.45, grow=6, feather=8, seed=3, neg=FACE_NEG2,
         prompt=STYLE + ", Viking Age Rus rower, man about 40 in a simple brown wool cap with long fair hair and "
                "a full fair beard, both eyes open looking ahead, calm weathered face, closed mouth"),
    # C, seated in front: eyes squeezed shut, flattened nose, a pale smear on the upper lip makes a grimace.
    # Now open eyes looking ahead under a moustache. At 0.45 (seed 1) the eyes stayed shut and downcast; at 0.5
    # seed 2 put a dirty smudge on the forehead and seed 3 a bloody wound.
    dict(box=(488, 1322, 562, 1418), pad=85, strength=0.5, grow=6, feather=8, seed=1, neg=FACE_NEG2,
         prompt=STYLE + ", Viking Age Rus rower, man about 35 with long light-brown hair and a short brown beard, "
                "sitting in a boat, calm face, both eyes open looking ahead at the river, closed mouth"),
    # D's hand at the top of the oar: a fingerless stump of a fist, the oar shaft ends inside the knuckles.
    # Now the fingers close round the oar's end with the thumb along the shaft. Seed 1 drew a thin wire loop
    # hanging off the oar's end; seed 3 laid the hand on top of the oar with one finger pointing down.
    dict(box=(812, 1375, 874, 1452), pad=80, strength=0.65, grow=4, feather=5, seed=2,
         neg=HAND_NEG2 + ", rope, cord, wire, loop, string",
         prompt=STYLE + ", a strong man's hand with five fingers wrapped around the end of a wooden oar handle, "
                "clear knuckles, rough wool sleeve"),
    # C's left hand (viewer's right) on his knee by the oar: a pale paw with no fingers melting into the cloth
    dict(box=(500, 1530, 592, 1592), pad=70, strength=0.65, grow=4, feather=5, seed=1, neg=HAND_NEG,
         prompt=STYLE + ", a man's hand with five fingers resting on his knee, back of the hand, relaxed fingers "
                "pointing down, clear knuckles, grey wool tunic sleeve, dim light"),
    # C's right hand (viewer's left) on the edge of the boat: a reddish lump with no fingers
    dict(box=(355, 1535, 412, 1592), pad=80, strength=0.65, grow=4, feather=5, seed=1, neg=HAND_NEG,
         prompt=STYLE + ", a man's hand with five fingers resting on the edge of a wooden boat, back of the hand, "
                "clear knuckles, grey wool tunic sleeve, dim light"),
    # B's right hand at his chest: a clenched mitten of a fist with clumped fingers pinching a dark object.
    # Now it holds the edge of his cloak. Asked for a leather pouch (seed 1), it drew a small dark metal box with
    # a glint, like a lighter; seed 3 gave a soft fist with no knuckles.
    dict(box=(380, 1290, 436, 1346), pad=80, strength=0.6, grow=4, feather=5, seed=2,
         neg=HAND_NEG2 + ", box, phone, lighter, metal, object",
         prompt=STYLE + ", a man's hand with five fingers loosely gripping the front edge of his dark brown wool "
                "cloak at his chest, clear knuckles"),
    # D's ear: a thin pale kinked line hangs from his earlobe down into his beard, like an earphone cable or a
    # modern wire. Now plain dark beard below the ear. At 0.45 (seed 1, asking for "long brown hair") the pale line
    # stayed, read as a light strand of hair; seed 2 at 0.6 also cleared it but reddened the ear.
    dict(box=(765, 1233, 782, 1265), pad=70, strength=0.55, grow=2, feather=3, seed=3,
         neg=NEG2 + ", wire, cable, earphone, earring, jewelry, string, thread, cord",
         prompt=STYLE + ", side of a Viking Age man's head in shadow, his ear half hidden by long dark brown hair, "
                "a full dark red-brown beard below the ear, plain hair and beard strands"),
    # D's sleeve above his oar hand: the hand's repaint (above) gave it a dark grey knitted rib cuff like a modern
    # sweater. Now a plain dark wool sleeve end with a soft fold and no ribbing; the mask stops short of the hand,
    # which keeps its pixels. Asked for light brown, the model kept the dark colour even at 0.75; there seed 2 drew
    # a crisp double hem like neoprene and seed 3 left faint vertical ribs.
    dict(poly=[(838, 1378), (842, 1370), (852, 1365), (866, 1365), (878, 1371), (886, 1381), (890, 1396),
               (888, 1410), (882, 1420), (872, 1426), (869, 1416), (869, 1402), (866, 1392), (860, 1385),
               (850, 1380), (840, 1381)], pad=80, strength=0.65, grow=1, feather=2, seed=1,
         neg=NEG2 + ", knitted, ribbed cuff, ribbing, knitwear, sweater, elastic, stripes, glove",
         prompt=STYLE + ", the loose end of a plain woven light-brown wool tunic sleeve at a man's wrist, soft "
                "folds of coarse homespun cloth, shadow under the sleeve"),
]}
