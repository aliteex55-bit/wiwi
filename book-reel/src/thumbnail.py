"""Reel cover image (1080x1920). Everything important sits inside the centred 3:4
area (y 240-1680) that Instagram shows on the profile grid."""
import os
import sys

import numpy as np
from PIL import Image

sys.path.insert(0, os.path.dirname(__file__))
import fx  # noqa: E402
from common import ICE, H, W, ROOT, ornament_rule, paste, text_layer  # noqa: E402
from overlays import GOLD_GRAD, sheen  # noqa: E402
from book3d import BOOK  # noqa: E402
from scenes import PaintingScene, fx_halo, preload, shadow_for  # noqa: E402


def main(out):
    preload()
    bg = PaintingScene(0.0, "charge", (1000, 600, 1152), (1000, 600, 1152), sat=0.42, bright=0.42,
                       tint=(0.88, 1.0, 1.16))
    bg.t1 = 10.0
    a = bg.render(0.0)
    a += fx_halo(W / 2, 1060)[..., None] * np.array([200, 150, 70], np.float32) * 0.9
    a *= fx.vignette_map()
    # darken the title area so the type reads at thumbnail size
    yy = np.arange(H, dtype=np.float32)[:, None]
    top = 1 - 0.55 * np.exp(-((yy - 470) / 260) ** 2)
    bot = 1 - 0.5 * np.exp(-((yy - 1560) / 180) ** 2)
    a *= (top * bot)[..., None]
    frame = Image.fromarray(np.clip(a, 0, 255).astype(np.uint8), "RGB").convert("RGBA")

    w = fx.Weather([(0, 0.55, 30, 0.0), (10, 0.55, 30, 0.0)], 10)
    fx.draw_snow(frame, 3.0, w)

    peace = text_layer("PEACE", "cinzel900", 230, tracking=10, gradient=GOLD_GRAD, glow=30,
                       glow_color=(220, 170, 80), glow_alpha=0.5, shadow=14)
    peace = sheen(peace, 0.55)
    paste(frame, peace, W / 2, 385)
    paste(frame, text_layer("IS NEVER", "cinzel", 84, ICE, 10, shadow=12), W / 2, 545)
    paste(frame, text_layer("A FREE GIFT", "cinzel900", 128, tracking=6, gradient=GOLD_GRAD, glow=24,
                            glow_color=(220, 170, 80), glow_alpha=0.45, shadow=14), W / 2, 660)

    # the ray-traced book, cut out (src/book3d.py, shot "cutout")
    bl = Image.open(BOOK / "cutout.png").convert("RGBA")
    bl = bl.crop(bl.getchannel("A").getbbox())
    bl = bl.resize((480, round(bl.height * 480 / bl.width)), Image.LANCZOS)
    paste(frame, shadow_for(bl.width, bl.height), W / 2 + 14, 1150, alpha=0.9)
    paste(frame, bl, W / 2, 1140)

    paste(frame, ornament_rule(360, alpha=0.9), W / 2, 1515)
    paste(frame, text_layer("A BOOK BY AQEEL LOABI", "cinzel600", 46, (240, 214, 150), 9, shadow=10), W / 2, 1580)
    frame.convert("RGB").save(out, quality=95)
    # preview of the 3:4 grid crop
    prev = frame.convert("RGB").crop((0, 240, 1080, 1680)).resize((540, 720), Image.LANCZOS)
    prev.save(out.replace(".jpg", "_grid_preview.jpg"), quality=90)


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else str(ROOT / "build" / "reel_cover.jpg"))
