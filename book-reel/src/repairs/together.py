"""Faces of the group on the Stockholm street (assets/images/modern/together.jpg, 1536x2688; boxes in its pixels).

Full cut only, about 3.8 s under "for both new Swedes and native-born Swedes alike", graded bright: the five faces
fill the middle of the frame at 250-350 px each, the largest faces in the film's modern part. The faces themselves
were well formed; two spots between them were not. The other seed of each fix was tried as well (mouth: seed 2 gave
pale lilac lips and a mole on the cheek; eye corner: seed 1 at 0.65 left wisps fanning out of the eyelashes).
"""

STYLE = ("cinematic photograph, shot on 35mm film, cold winter atmosphere at dusk, warm street light, muted steel "
         "blue and teal tones, subtle film grain, highly detailed, realistic")
NEG = ("painting, illustration, drawing, cartoon, anime, 3d render, text, watermark, blurry, deformed, disfigured, "
       "bad anatomy, melted, smeared, fused, extra lips, double mouth, open mouth, teeth, tongue")
STYLE2 = ("cinematic 35mm film photograph, winter dusk, warm street light, muted steel blue and teal tones, "
          "film grain, realistic")
COAT_NEG = ("glasses, sunglasses, eyeglasses, spectacles, lens, wire, earring, jewelry, chain, metal, hair, hair "
            "strands, wisps, eyelashes, hand, fingers, eye, face, painting, illustration, text, watermark, blurry, "
            "deformed")

# the left woman's face edge (outer eye corner to cheek) runs down x 330-345; the polygon stays just right of it
GLASSES = [(350, 1512), (372, 1530), (395, 1555), (412, 1590), (425, 1605), (450, 1608), (478, 1628), (478, 1652),
           (440, 1654), (405, 1648), (352, 1648), (346, 1620), (350, 1595), (346, 1570), (342, 1548), (347, 1532)]

FIXES = {("together", "faces"): [
    # the beanie man's lower lip is a flat sausage stretched sideways into the top of the centre woman's head,
    # so his mouth and chin smear into her hair. Now a closed mouth with a light moustache, the lower lip passing
    # behind her hair.
    dict(box=(520, 1350, 680, 1430), pad=120, strength=0.5, grow=6, feather=8, seed=1, neg=NEG,
         prompt=STYLE + ", young mixed-race man in a black knit beanie, closed relaxed mouth with natural full "
                "lips and light stubble, his chin partly hidden behind the brown hair of the young woman standing "
                "in front of him"),
    # beside the left woman's outer eye corner: a broken pair of sunglasses (dark lens, bent wire arm, a white
    # drip) lying on the beanie man's dark coat. Now a lock of her brown hair falls past her cheek onto his coat.
    dict(poly=GLASSES, pad=100, strength=0.7, grow=3, feather=4, seed=2, neg=COAT_NEG,
         prompt=STYLE2 + ", plain dark navy wool coat of a young man in deep shadow, soft fabric folds, beside "
                "the smooth cheek of a young woman in the foreground"),
]}
