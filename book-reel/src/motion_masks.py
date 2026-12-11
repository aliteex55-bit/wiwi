"""Masks for the motion layers (src/motion.py), rebuilt from recipes kept here.

usage:  python3 src/motion_masks.py [KEY_NAME ...]          build (all, or e.g. v_river_rus_water)
        python3 src/motion_masks.py --sheet OUT.jpg [...]    picture | each mask over the picture, for checking
        python3 src/motion_masks.py --sam DIR                 path of the SAM weights (default: SAM_DIR below)

Output: assets/motion/<key>_<name>.png, greyscale, the size of the stored picture (assets/images/<name>),
white = 1. All coordinates in a recipe are KEY-FRAME px, the units of PaintingScene k0/k1 (half the render size:
the stored pixels of a supplied painting, half the stored pixels of a generated 1536x2688 still).

A recipe is a list of steps applied in order to a mask that starts empty:
    ("add" | "sub" | "mul", SOURCE[, feather])     union (max) / cut out / intersect with a source, softened by
                                                   a Gaussian of `feather` key px
    ("grow" | "shrink", r)                         dilate / erode by r key px
    ("open" | "close", r)                          remove specks / fill gaps up to r key px
    ("feather", r)                                 Gaussian blur of r key px
    ("despeckle", area)                            drop islands and holes smaller than area key px^2
    ("level", lo, hi)                              remap lo..hi to 0..1 (sharpen a soft mask)
SOURCE:
    ("poly", [(x, y), ...])                        polygon
    ("ellipse", cx, cy, rx, ry)
    ("lum", lo, hi[, soft])                        picture luminance 0..255 between lo and hi (soft ramp)
    ("sat", lo, hi[, soft])                        saturation 0..255 (HSV)
    ("hue", lo, hi[, soft])                        OpenCV hue 0..180
    ("depth", lo, hi[, soft])                      depth map (0 far .. 1 near) between lo and hi
    ("sam", [(x, y, 1 | 0), ...][, box])           Segment Anything (facebook/sam-vit-base, Apache-2.0) from points
                                                   (1 = on the object, 0 = not) and an optional box (x0, y0, x1, y1);
                                                   results are cached in build/motion_sam/, so a rebuild without the
                                                   model gives the same masks
    ("mask", name)                                 another mask of the same still (built earlier in the recipe dict)
Flow PNGs (water_flow field=): ("flow", [((x0, y0), (x1, y1)), ...], vmax, sigma) in place of a step list draws a
direction field from strokes (each stroke = a direction at its points, spread with a Gaussian of sigma key px).
"""
import hashlib
import json
import os
import sys

import cv2
import numpy as np
from PIL import Image

sys.path.insert(0, os.path.dirname(__file__))
from common import ASSETS, BUILD  # noqa: E402
import motion  # noqa: E402

SAM_DIR = "/tmp/claude-0/s/187354265210/scratchpad/models/sam-vit-base"
SAM_CACHE = BUILD / "motion_sam"

# ---------------------------------------------------------------- recipes
_BOAT_SAM = [
    # hull: bow, middle, stern, waterline
    (330, 840, 1), (560, 820, 1), (520, 760, 1), (150, 760, 1), (450, 880, 1),
    # the four men
    (230, 600, 1), (390, 600, 1), (262, 690, 1), (420, 660, 1), (410, 560, 1),
    # oars (blades on the left, the long one to the bottom left)
    (35, 760, 1), (25, 786, 1), (70, 850, 1), (130, 820, 1), (330, 803, 1), (100, 741, 1),
    # not: water, reflection, bank
    (300, 1000, 0), (120, 900, 0), (450, 980, 0), (650, 700, 0), (60, 650, 0), (700, 950, 0),
]

# the storm harbour's waterline along the quay wall and the hulls (key px); the crack in the frozen street (stored px)
_STORM_WATERLINE = [(0, 874), (150, 864), (175, 866), (290, 851), (320, 849), (345, 850), (555, 851), (575, 838),
                    (680, 836), (690, 829), (768, 826)]
_CRACK = [(840, 900), (1010, 900), (1020, 1300), (1010, 1700), (1110, 2100), (1110, 2688), (600, 2688), (600, 2300),
          (650, 1900), (760, 1600), (820, 1300)]

RECIPES = {
    # ---- the Rus rowing boat on a misty river (full cut 48.2): the river flows past the moored boat
    "v_river_rus": {
        "hold": [
            ("add", ("sam", _BOAT_SAM)), ("level", 0.45, 0.55),
            ("close", 3), ("despeckle", 60),
            ("grow", 1.5), ("feather", 0.8),
        ],
        "water": [
            ("add", ("poly", [(0, 556), (200, 558), (340, 566), (430, 590), (480, 640), (560, 740), (598, 820),
                              (612, 866), (660, 884), (768, 892), (768, 1344), (0, 1344)]), 5),
        ],
        # the far misty forest behind the boat, gated to the far depths so the mist passes behind the near trunks
        "mist": [
            ("add", ("poly", [(0, 60), (768, 60), (768, 600), (0, 600)]), 30),
            ("mul", ("depth", -1.0, 0.07, 0.04)),
            ("feather", 3),
        ],
    },
    # ---- the street in Iraq (full 11.6, reel 11.15): the smoke over the far end of the street
    "m_iraq_ruins": {
        "hold": [
            # palm fronds and trunks, the lamp post and the buildings in front of / next to the plume: everything
            # that is darker than the smoke and the haze, inside the plume's surroundings
            ("add", ("lum", 0, 118, 18)),
            ("mul", ("poly", [(150, 150), (720, 150), (768, 300), (768, 760), (150, 760)])),
            # the three palms right of the plume, whole (their hazy fronds too, which the smoke veils)
            ("add", ("sam", [(680, 380, 1), (690, 560, 1), (600, 330, 1), (740, 290, 1), (560, 450, 1),
                             (450, 450, 0), (600, 520, 0), (520, 300, 0)])),
            ("add", ("sam", [(620, 620, 1), (640, 700, 1), (560, 650, 1), (680, 640, 1),
                             (470, 640, 0), (600, 560, 0)])),
            ("add", ("sam", [(550, 720, 1), (545, 800, 1), (480, 720, 1), (600, 730, 1), (450, 650, 0),
                             (520, 640, 0)])),
            ("level", 0.4, 0.6),
            ("close", 2), ("despeckle", 30), ("grow", 2), ("feather", 0.8),
        ],
        "smoke": [
            ("add", ("poly", [(392, 300), (435, 262), (520, 262), (595, 330), (630, 450), (630, 600), (600, 680),
                              (540, 715), (455, 720), (405, 670), (388, 560), (382, 420)]), 15),
        ],
        "dust": [   # the air over the far end of the street, far depth only (the walkers and the cars stay clear)
            ("add", ("depth", 0, 0.12, 0.06)),
            ("mul", ("poly", [(200, 660), (720, 660), (720, 930), (200, 930)]), 30),
            ("feather", 2),
        ],
    },
    # ---- Stockholm in a storm (full 127.9): the harbour chop, the clouds rolling in; the quay, the boats, the
    # houses, their chimneys and antennas and the gull stay still
    "m_stockholm_storm_b": {
        "skysam": [
            ("add", ("sam", [(100, 60, 1), (400, 60, 1), (700, 120, 1), (300, 230, 1), (600, 300, 1), (740, 400, 1),
                             (150, 170, 1), (500, 220, 1), (690, 380, 1), (330, 260, 1), (720, 300, 1),
                             (300, 400, 0), (450, 460, 0), (100, 350, 0), (700, 500, 0), (360, 330, 0),
                             (560, 400, 0)])),
            ("level", 0.45, 0.55),
            ("add", ("poly", [(0, 0), (768, 0), (768, 150), (0, 150)])),
        ],
        "thin": [   # antennas and the gull, kept still inside the moving sky
            ("add", ("poly", [(237, 238), (243, 238), (243, 302), (237, 302)])),
            ("add", ("poly", [(120, 276), (127, 276), (127, 306), (120, 306)])),
            ("add", ("poly", [(592, 368), (599, 368), (599, 402), (592, 402)])),
            ("add", ("ellipse", 330, 258, 26, 12)),
            ("grow", 1), ("feather", 0.8),
        ],
        "roofdark": [   # the chimney tops by their own dark outline (SAM leaves a margin of sky round them)
            ("add", ("lum", 0, 115, 6)), ("level", 0.3, 0.7), ("close", 1.5), ("despeckle", 20), ("grow", 1),
            ("mul", ("poly", [(150, 240), (440, 240), (440, 330), (150, 330)])),
        ],
        "hold": [   # everything between the sky and the water
            ("add", ("poly", [(0, 150), (768, 150)] + _STORM_WATERLINE[::-1])),
            ("sub", ("mask", "skysam")),
            ("sub", ("poly", [(150, 240), (440, 240), (440, 330), (150, 330)])),
            ("add", ("mask", "roofdark")),
            ("add", ("mask", "thin")),
            ("close", 2), ("despeckle", 40), ("grow", 1), ("feather", 0.8),
        ],
        "sky": [    # the motion fades out before the roofline
            ("add", ("mask", "skysam")),
            ("sub", ("mask", "thin")),
            ("shrink", 6), ("feather", 12),
            ("mul", ("poly", [(0, 0), (768, 0), (768, 560), (0, 560)]), 10),
        ],
        "water": [
            ("add", ("poly", [(x, y + 2) for x, y in _STORM_WATERLINE] + [(768, 1344), (0, 1344)]), 2),
        ],
        # the clouds race faster overhead than near the horizon
        "skyflow": ("flow", [((768, 0), (0, 0), 14), ((768, 150), (0, 150), 11), ((768, 300), (0, 300), 8),
                             ((768, 450), (0, 450), 6)], 20, 60),
    },
    # ---- Stockholm at night from above (full 110.72, reel 53.0): the city lights' reflections shimmer in the channel
    "m_now_stockholm_b": {
        "water": [  # the channel below the moored boats (coordinates in stored px / 2)
            ("add", ("poly", [(x / 2, y / 2) for x, y in [
                (0, 542), (120, 534), (250, 534), (400, 550), (600, 564), (820, 568), (930, 568), (1000, 600),
                (1100, 620), (1200, 646), (1286, 642), (1296, 660), (1250, 688), (1180, 680), (1100, 700),
                (1060, 758), (1000, 778), (440, 778), (300, 738), (240, 728), (160, 728), (0, 758)]])),
            ("shrink", 2.5), ("feather", 1.5),
        ],
    },
    # ---- the police car in the wet street (full 144.96): the puddles ripple (the blue strobe is the scene's glow)
    "m_police_lights": {
        "water": [  # the mirror-wet street between the car and the rough gravel in front (stored px / 2)
            ("add", ("poly", [(x / 2, y / 2) for x, y in [
                (0, 1330), (1395, 1330), (1395, 2120), (1200, 2160), (900, 2180), (600, 2170), (300, 2150),
                (0, 2120)]]), 8),
            ("sub", ("poly", [(x / 2, y / 2) for x, y in [(0, 1700), (120, 1720), (260, 1770), (330, 1800),
                                                          (0, 1810)]]), 10),
            ("sub", ("poly", [(x / 2, y / 2) for x, y in [(0, 1880), (60, 1900), (110, 2000), (90, 2150),
                                                          (0, 2150)]]), 10),
        ],
    },
    # ---- the cracked frozen street (full 149.36): meltwater ripples down the crack, the distant lights twinkle
    "m_cracked_street": {
        "wcore": [  # the dark meltwater, hard-edged (stored px / 2)
            ("add", ("lum", 0, 34, 10)),
            ("mul", ("poly", [(x / 2, y / 2) for x, y in _CRACK]), 6),
            ("close", 4), ("open", 1.5), ("despeckle", 60), ("level", 0.4, 0.6),
            # the far, narrow end of the channel with the reflections of the street lamps
            ("add", ("poly", [(x / 2, y / 2) for x, y in [(806, 960), (896, 960), (904, 1150), (902, 1340),
                                                          (944, 1470), (900, 1500), (840, 1360), (814, 1150)]]), 3),
        ],
        "hold": [   # the ice slabs and the snow banks along it stay exactly still
            ("add", ("poly", [(x / 2, y / 2) for x, y in [(700, 850), (1150, 850), (1250, 2688), (450, 2688)]])),
            ("sub", ("mask", "wcore")), ("level", 0.5, 0.6), ("feather", 0.6),
        ],
        "water": [
            ("add", ("mask", "wcore")), ("shrink", 1), ("feather", 2),
        ],
        "bokeh": [  # the out-of-focus street and car lights in the distance
            ("add", ("lum", 150, 255, 30)),
            ("mul", ("poly", [(0, 0), (768, 0), (768, 345), (0, 345)]), 4),
            ("open", 1.5), ("grow", 3), ("feather", 4),
        ],
    },
    # ---- the ski patrol (full 165.2): mist drifts among the far pines
    "m_ski_patrol_b": {
        "mist": [   # far depth only, so the near trunks and the skiers stay clear
            ("add", ("depth", 0, 0.22, 0.1)),
            ("mul", ("poly", [(0, 110), (768, 110), (768, 500), (0, 500)]), 30),
            ("feather", 2),
        ],
    },
    # ---- the home front (full 190.6): steam over the two open cups, below the faces (stored px / 2)
    "m_home_front": {
        "steam": [
            ("add", ("poly", [(x / 2, y / 2) for x, y in [(530, 1610), (680, 1610), (690, 1692), (520, 1692)]]), 8),
            ("add", ("poly", [(x / 2, y / 2) for x, y in [(860, 1430), (990, 1430), (980, 1548), (870, 1548)]]), 8),
        ],
    },
    # ---- HSwMS Karlstad under way (full 208.5, reel 82.55): the sea moves, the waterjets' foam streams off the
    # transom and the spray churns; the ship, her masts and antennas are held exactly (hand-drawn outline)
    "corvette": {
        "hold": [   # outline traced on the 2x picture (assets/images/hd), halved to the key px of the original
            ("add", ("poly", [((1600 + x) / 2, (1240 + y) / 2) for x, y in [
                (444, 332), (466, 256), (482, 228), (884, 236), (905, 214), (982, 196), (996, 128), (1000, 92),
                (1014, 92), (1034, 128), (1062, 200), (1104, 226), (1162, 240), (1204, 262), (1214, 272),
                (1240, 292), (1284, 272), (1336, 272), (1400, 304), (1520, 318), (1648, 346), (1606, 374),
                (1524, 412), (1000, 420), (536, 390), (446, 350)]])),
            # the antennas and the ensign staff
            ("add", ("poly", [((1600 + x) / 2, (1240 + y) / 2) for x, y in [(500, 115), (545, 115), (548, 240),
                                                                            (498, 240)]])),
            ("add", ("poly", [((1600 + x) / 2, (1240 + y) / 2) for x, y in [(1096, 112), (1134, 112), (1140, 260),
                                                                            (1092, 260)]])),
            ("add", ("poly", [((1600 + x) / 2, (1240 + y) / 2) for x, y in [(884, 180), (900, 180), (902, 236),
                                                                            (882, 236)]])),
            ("grow", 1), ("feather", 0.6),
        ],
        "sea": [
            ("add", ("poly", [(0, 0), (2000, 0), (2000, 1560), (0, 1560)])),
        ],
        "wake": [   # the foam of the waterjets behind the transom
            ("add", ("poly", [(700, 770), (900, 764), (990, 770), (1032, 782), (1036, 802), (990, 812), (900, 810),
                              (700, 806)]), 4),
        ],
        "spray": [  # the spray plume over the jets
            ("add", ("poly", [(830, 648), (960, 636), (1012, 690), (1030, 780), (990, 786), (900, 784),
                              (830, 762)]), 10),
        ],
        # the foam leaves the transom slowly and speeds up as it streams away
        "wakeflow": ("flow", [((1034, 792), (1010, 792), 6), ((1010, 790), (975, 789), 18),
                              ((975, 789), (700, 788), 34)], 40, 10),
    },
    # ---- the winter evening under the counter (full 0.0, reel 0.0): the lake ripples, the cabin's firelight flickers
    "m_winter_calm": {
        "water": [
            ("add", ("sam", [(100, 760, 1), (300, 900, 1), (150, 950, 1), (30, 850, 1), (250, 715, 1), (470, 780, 1),
                             (440, 870, 1), (520, 770, 1),
                             (450, 960, 0), (420, 712, 0), (520, 725, 0), (60, 1010, 0), (300, 660, 0), (540, 820, 0)],
                     (0, 690, 560, 1010))),
            ("level", 0.4, 0.6),
            # the reflected cabin (white roof, lit door): SAM leaves it out with the snow bank beside it
            ("add", ("poly", [(418, 728), (508, 728), (508, 757), (470, 764), (418, 766)]), 1.5),
            ("shrink", 2), ("feather", 2),
        ],
        "light": [
            # the lit doorway and the window above it, and their reflection: warm, saturated, bright pixels
            ("add", ("poly", [(432, 655), (470, 655), (470, 700), (432, 700)])),
            ("add", ("poly", [(420, 735), (470, 735), (470, 782), (420, 782)])),
            ("mul", ("hue", 8, 34, 4)), ("mul", ("sat", 70, 255, 30)), ("mul", ("lum", 100, 255, 30)),
            ("feather", 1.0),
        ],
    },
    # ---- the village seen by the immigrant (full 33.6, reel 33.0): smoke from the chimneys
    "m_immigrant_view": {
        # where the chimney smoke may be drawn (the plumes lean left with the wind)
        "smoke": [
            ("add", ("poly", [(100, 560), (205, 545), (222, 690), (165, 700), (100, 650)]), 8),
            ("add", ("poly", [(235, 490), (318, 495), (318, 618), (290, 622), (235, 560)]), 8),
        ],
    },
    # ---- the march across the Belts (full 73.9): mist blowing over the far ice, spindrift over the near floes
    "ice": {
        # blowing mist over the far ice and the columns, behind the near riders, soldiers and cannons
        "haze": [
            ("add", ("poly", [(0, 330), (1344, 330), (1344, 1000), (0, 1000)]), 40),
            ("mul", ("depth", -1.0, 0.3, 0.08)),
            ("feather", 2),
        ],
        # spindrift over the open floes in front: bright, bluish or white ice only, so the streaks pass behind the
        # men, horses, cannons, logs and straw (all darker or warmer)
        "drift": [
            ("add", ("lum", 118, 256, 25)),
            ("mul", ("hue", 70, 140, 12)),
            ("mul", ("poly", [(0, 880), (1344, 880), (1344, 1792), (0, 1792)]), 30),
            ("shrink", 3), ("despeckle", 400), ("feather", 3),
        ],
    },
    # ---- the charge (full 86.2): the regimental flag waves in the storm, the clouds race
    "charge": {
        # the pike of the main flag (spearhead to the soldiers), the staff of the flag behind it on the left and the
        # rider's sword: they never move
        "hold": [
            ("add", ("poly", [(1029, 76), (1039, 76), (1027, 150), (1004, 250), (982, 332), (968, 404), (958, 402),
                              (972, 330), (994, 248), (1015, 148)])),
            ("add", ("poly", [(717, 212), (724, 212), (703, 372), (695, 370)])),
            ("add", ("sam", [(1150, 230, 1), (1250, 175, 1), (1330, 130, 1), (1110, 260, 1), (1200, 200, 1),
                             (1200, 150, 0), (1300, 200, 0), (1120, 330, 0), (1250, 300, 0)],
                     (1080, 95, 1390, 310))),
            # the rider: hat, face, arm and shoulders under the sky
            ("add", ("sam", [(1290, 300, 1), (1340, 260, 1), (1180, 300, 1), (1230, 320, 1), (1320, 360, 1),
                             (1380, 420, 1), (1200, 200, 0), (1450, 200, 0), (1100, 380, 0), (1500, 300, 0)],
                     (1080, 200, 1560, 560))),
            ("level", 0.4, 0.6), ("grow", 1.5), ("feather", 0.8),
        ],
        "flag": [
            ("add", ("sam", [(900, 230, 1), (950, 280, 1), (870, 265, 1), (1000, 300, 1), (920, 320, 1),
                             (760, 215, 1), (800, 225, 1), (750, 325, 1), (790, 318, 1), (840, 250, 1),
                             (900, 150, 0), (800, 280, 0), (850, 360, 0), (975, 350, 0), (700, 260, 0)],
                     (700, 140, 1030, 345))),
            ("level", 0.4, 0.6),
            ("grow", 12), ("feather", 6),
            # not the bayonets under the flag
            ("sub", ("poly", [(690, 352), (1000, 344), (1000, 430), (690, 430)]), 4),
        ],
        # the storm sky over the charge, right of the flag and above the sword
        "sky": [
            ("add", ("poly", [(640, 0), (1700, 0), (1700, 190), (1400, 190), (1250, 130), (1100, 180), (1060, 230),
                              (1040, 130), (640, 130)]), 15),
            ("sub", ("mask", "flag")), ("shrink", 15), ("feather", 8),
        ],
    },
    # ---- Poltava (full 90.5): the burning camp's smoke rises, its fires flicker
    "poltava": {
        # the two smoke columns over the burning camp (they fade out above the fires, so the camp stays still)
        "smoke": [
            ("add", ("poly", [(862, 110), (1010, 110), (985, 200), (930, 232), (878, 238)]), 9),
            ("add", ("poly", [(1528, 110), (1615, 110), (1612, 232), (1540, 232)]), 9),
        ],
        # the small fires in the camp: only their bright pixels
        "fire": [
            ("add", ("ellipse", 1578, 243, 9, 7)), ("add", ("ellipse", 1655, 268, 9, 7)),
            ("add", ("ellipse", 1752, 265, 7, 6)), ("add", ("ellipse", 980, 257, 8, 7)),
            ("add", ("ellipse", 1060, 254, 6, 6)), ("add", ("ellipse", 813, 258, 6, 6)),
            ("mul", ("lum", 150, 300, 30)), ("feather", 1),
        ],
    },
    # ---- the women at home (full 93.8): steam over the pot, the camp's smoke column and fires behind
    "women": {
        # the hands and arms over the pot, the ladle, the pot and its wire handle: the steam passes behind them
        "hold": [
            ("add", ("sam", [(660, 630, 1), (690, 640, 1), (640, 605, 1), (700, 600, 1), (600, 640, 0), (660, 690, 0),
                             (760, 640, 0)], (600, 570, 720, 665))),
            ("add", ("sam", [(500, 630, 1), (520, 655, 1), (470, 600, 1), (560, 610, 0), (480, 700, 0)],
                     (450, 580, 550, 690))),
            ("add", ("sam", [(650, 770, 1), (600, 760, 1), (700, 760, 1), (580, 730, 1), (720, 725, 1), (650, 690, 0),
                             (540, 800, 0)], (550, 695, 760, 815))),
            ("add", ("sam", [(560, 700, 1), (600, 727, 1), (540, 683, 1), (640, 700, 0), (560, 740, 0)],
                     (515, 650, 650, 745))),
            ("level", 0.4, 0.6),
            ("add", ("poly", [(681, 648), (686, 648), (705, 680), (716, 710), (721, 742), (716, 742), (710, 711),
                              (699, 682)])),
            ("close", 2), ("grow", 1.5), ("feather", 0.8),
        ],
        # where the steam over the pot may be drawn
        "steam": [
            ("add", ("poly", [(570, 715), (735, 715), (790, 600), (790, 480), (560, 480), (550, 600)]), 12),
        ],
        # the smoke column of the burning camp behind (clear of the bare branches above and the pikes at its foot)
        "smoke": [
            ("add", ("poly", [(958, 372), (985, 372), (1025, 335), (1058, 290), (1062, 212), (1000, 205), (945, 240),
                              (945, 320)]), 8),
        ],
        "fire": [
            ("add", ("ellipse", 1060, 366, 8, 8)), ("add", ("ellipse", 1145, 375, 8, 9)),
            ("add", ("ellipse", 1160, 375, 7, 9)),
            ("mul", ("lum", 175, 300, 25)), ("feather", 1),
        ],
    },
}


# ---------------------------------------------------------------- interpreter
def _picture(key):
    import scenes
    v = scenes.PAINTINGS[key]
    name, scale = v if isinstance(v, tuple) else (v, 2.0)
    im = np.asarray(Image.open(ASSETS / "images" / name).convert("RGB"))
    return name, im, 2.0 / scale          # stored px per key px


def _sam(img, points, box, k):
    pts = [[float(x * k), float(y * k)] for x, y, _ in points]
    labels = [int(lb) for _, _, lb in points]
    tag = hashlib.sha1(json.dumps([img.shape, int(img[::97, ::89].sum()), pts, labels, box]).encode()).hexdigest()[:16]
    SAM_CACHE.mkdir(parents=True, exist_ok=True)
    cp = SAM_CACHE / f"{tag}.png"
    if cp.exists():
        return np.asarray(Image.open(cp), np.float32) / 255.0
    import torch
    from transformers import SamModel, SamProcessor
    torch.set_num_threads(4)
    proc = SamProcessor.from_pretrained(SAM_DIR)
    net = SamModel.from_pretrained(SAM_DIR, use_safetensors=True).eval()
    kw = dict(input_points=[[pts]], input_labels=[[labels]])
    if box is not None:
        kw["input_boxes"] = [[[b * k for b in box]]]
    inp = proc(images=Image.fromarray(img), return_tensors="pt", **kw)
    with torch.no_grad():
        out = net(**inp, multimask_output=True)
    masks = proc.image_processor.post_process_masks(out.pred_masks, inp["original_sizes"], inp["reshaped_input_sizes"],
                                                    binarize=False)[0][0]
    best = int(out.iou_scores[0, 0].argmax())
    m = torch.sigmoid(masks[best]).numpy().astype(np.float32)
    Image.fromarray((m * 255 + 0.5).astype(np.uint8)).save(cp)
    print(f"  sam: {len(pts)} points, iou {[round(float(v), 3) for v in out.iou_scores[0, 0]]} -> {best}", flush=True)
    return m


def _ramp(v, lo, hi, soft):
    if soft <= 0:
        return ((v >= lo) & (v <= hi)).astype(np.float32)
    return np.clip(np.minimum((v - lo) / soft + 0.5, (hi - v) / soft + 0.5), 0, 1).astype(np.float32)


def _source(src, key, img, k, built):
    h, w = img.shape[:2]
    kind = src[0]
    if kind == "poly":
        m = np.zeros((h, w), np.uint8)
        cv2.fillPoly(m, [np.round(np.array(src[1], np.float64) * k * 8).astype(np.int32)], 255, cv2.LINE_AA, 3)
        return m.astype(np.float32) / 255
    if kind == "ellipse":
        m = np.zeros((h, w), np.uint8)
        _, cx, cy, rx, ry = src
        cv2.ellipse(m, (int(cx * k * 8), int(cy * k * 8)), (int(rx * k * 8), int(ry * k * 8)), 0, 0, 360, 255, -1,
                    cv2.LINE_AA, 3)
        return m.astype(np.float32) / 255
    if kind == "lum":
        v = cv2.cvtColor(img, cv2.COLOR_RGB2GRAY).astype(np.float32)
        return _ramp(v, src[1], src[2], src[3] if len(src) > 3 else 0)
    if kind in ("sat", "hue"):
        hsv = cv2.cvtColor(img, cv2.COLOR_RGB2HSV).astype(np.float32)
        v = hsv[..., 1] if kind == "sat" else hsv[..., 0]
        return _ramp(v, src[1], src[2], src[3] if len(src) > 3 else 0)
    if kind == "depth":
        import depthfx
        name = _picture(key)[0]
        d = cv2.imread(str(depthfx.depth_file(name)), cv2.IMREAD_UNCHANGED).astype(np.float32) / 65535.0
        d = cv2.resize(d, (w, h), interpolation=cv2.INTER_CUBIC)
        return _ramp(d, src[1], src[2], src[3] if len(src) > 3 else 0)
    if kind == "sam":
        return _sam(img, src[1], src[2] if len(src) > 2 else None, k)
    if kind == "mask":
        return built[src[1]]
    raise ValueError(f"unknown mask source {src!r}")


def _disk(r):
    n = max(1, int(round(r))) * 2 + 1
    return cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (n, n))


def run(key, steps, img, k, built):
    h, w = img.shape[:2]
    m = np.zeros((h, w), np.float32)
    for st in steps:
        op = st[0]
        if op in ("add", "sub", "mul"):
            s = _source(st[1], key, img, k, built)
            if len(st) > 2 and st[2]:
                s = cv2.GaussianBlur(s, (0, 0), st[2] * k)
            m = np.maximum(m, s) if op == "add" else m * (1 - s) if op == "sub" else m * s
        elif op == "grow":
            m = cv2.dilate(m, _disk(st[1] * k))
        elif op == "shrink":
            m = cv2.erode(m, _disk(st[1] * k))
        elif op == "open":
            m = cv2.morphologyEx(m, cv2.MORPH_OPEN, _disk(st[1] * k))
        elif op == "close":
            m = cv2.morphologyEx(m, cv2.MORPH_CLOSE, _disk(st[1] * k))
        elif op == "feather":
            m = cv2.GaussianBlur(m, (0, 0), st[1] * k)
        elif op == "level":
            m = np.clip((m - st[1]) / (st[2] - st[1]), 0, 1)
        elif op == "despeckle":
            b = (m > 0.5).astype(np.uint8)
            area = st[1] * k * k
            for inv in (0, 1):
                n, lab, stats, _ = cv2.connectedComponentsWithStats(b ^ inv, connectivity=8)
                small = np.nonzero(stats[:, cv2.CC_STAT_AREA] < area)[0]
                small = small[small > 0]
                if len(small):
                    sel = np.isin(lab, small)
                    m = np.where(sel, float(inv), m).astype(np.float32)
                    b = (m > 0.5).astype(np.uint8)
        else:
            raise ValueError(f"unknown mask step {st!r}")
    return np.clip(m, 0, 1)


def flow_png(strokes, vmax, sigma, shape, k):
    """Direction field from strokes -> RGB uint8 (R, G = 128 + 127 v / vmax; B = coverage)."""
    h, w = shape
    acc = np.zeros((h, w, 3), np.float32)
    for (x0, y0), (x1, y1), *rest in strokes:
        speed = rest[0] if rest else vmax
        d = np.array([x1 - x0, y1 - y0], np.float32)
        d = d / max(np.linalg.norm(d), 1e-6) * speed
        line = np.zeros((h, w), np.float32)
        cv2.line(line, (int(x0 * k), int(y0 * k)), (int(x1 * k), int(y1 * k)), 1.0, max(1, int(sigma * k * 0.5)))
        line = cv2.GaussianBlur(line, (0, 0), sigma * k)
        acc[..., 0] += line * d[0]
        acc[..., 1] += line * d[1]
        acc[..., 2] += line
    v = acc[..., :2] / np.maximum(acc[..., 2:], 1e-6)
    cov = np.clip(acc[..., 2] / max(acc[..., 2].max() * 0.3, 1e-6), 0, 1)
    rgb = np.dstack([128 + 127 * np.clip(v[..., 0] / vmax, -1, 1), 128 + 127 * np.clip(v[..., 1] / vmax, -1, 1),
                     cov * 255])
    return (rgb + 0.5).astype(np.uint8)


def build(only=()):
    motion.MOTION.mkdir(parents=True, exist_ok=True)
    for key, rec in RECIPES.items():
        todo = [n for n in rec if not only or f"{key}_{n}" in only or key in only]
        if not todo:
            continue
        name, img, k = _picture(key)
        built = {}
        for n, steps in rec.items():
            if isinstance(steps, tuple) and steps[0] == "flow":
                rgb = flow_png(steps[1], steps[2], steps[3], img.shape[:2], k)
                Image.fromarray(rgb).save(motion.mask_path(key, n))
                continue
            m = run(key, steps, img, k, built)
            built[n] = m
            if n in todo:
                Image.fromarray((m * 255 + 0.5).astype(np.uint8)).save(motion.mask_path(key, n))
                print(f"{key}_{n}.png  {m.shape[1]}x{m.shape[0]}  cover {m.mean():.3f}", flush=True)


def sheet(out, only=()):
    rows = []
    for key, rec in RECIPES.items():
        if only and key not in only:
            continue
        _, img, _ = _picture(key)
        hh = 900
        ww = int(img.shape[1] * hh / img.shape[0])
        base = cv2.resize(img, (ww, hh), interpolation=cv2.INTER_AREA).astype(np.float32)
        cells = [base]
        for n in rec:
            p = motion.mask_path(key, n)
            if not p.exists():
                continue
            m = np.asarray(Image.open(p).convert("L").resize((ww, hh), Image.BILINEAR), np.float32)[..., None] / 255
            col = np.array([255, 40, 40] if "hold" in n else [40, 160, 255], np.float32)
            cells.append(base * (1 - 0.55 * m) + col * 0.55 * m)
        rows.append(np.concatenate(cells, 1))
    wmax = max(r.shape[1] for r in rows)
    rows = [np.pad(r, ((0, 0), (0, wmax - r.shape[1]), (0, 0))) for r in rows]
    Image.fromarray(np.clip(np.concatenate(rows, 0), 0, 255).astype(np.uint8)).save(out, quality=88)


if __name__ == "__main__":
    import argparse
    ap = argparse.ArgumentParser()
    ap.add_argument("only", nargs="*")
    ap.add_argument("--sheet", default=None)
    ap.add_argument("--sam", default=None)
    a = ap.parse_args()
    if a.sam:
        SAM_DIR = a.sam
    if a.sheet:
        sheet(a.sheet, a.only)
    else:
        build(a.only)
