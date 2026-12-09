"""Lower-third labels for picture montages: one label at a time, so the pictures stay clear.

Each item shows a small gold index ("03 / 05"), a rule that draws out from the centre and the label in
capitals.  A label is gone just before the next picture cuts in.
"""
import numpy as np
from PIL import Image

from common import GOLD, GOLD_LIGHT, H, ICE, W, ease_out, paste, progress, smooth, text_layer
from overlays import Overlay, fit_size

_SHADE = {}


def shade(height=820, strength=0.78):
    """Soft black gradient that fades to nothing at both ends, as an RGBA layer W x height."""
    key = (height, strength)
    if key not in _SHADE:
        y = np.linspace(0, 1, height, dtype=np.float32)
        a = np.exp(-((y - 0.5) / 0.22) ** 2) * strength
        rgba = np.zeros((height, W, 4), np.uint8)
        rgba[..., 3] = (a[:, None] * 255).astype(np.uint8)
        _SHADE[key] = Image.fromarray(rgba, "RGBA")
    return _SHADE[key]


class Labels(Overlay):
    """items: [(t, text)] in design time; the last one stays until t1."""

    def __init__(self, t0, t1, items, y=1378, size=62, font="cinzel", **kw):
        super().__init__(t0, t1, **kw)
        self.items, self.y, self.font = list(items), y, font
        self.size = min(fit_size(tx, font, size, 5, 940) for _, tx in self.items)

    def draw(self, frame, t):
        n = len(self.items)
        env = smooth(progress(t, self.items[0][0] - 0.05, self.items[0][0] + 0.25)) * \
            (1 - smooth(progress(t, self.t1 - 0.35, self.t1)))
        if env > 0.01:
            paste(frame, shade(), W / 2, self.y - 10, env)
        for i, (ti, text) in enumerate(self.items):
            te = self.items[i + 1][0] if i + 1 < n else self.t1
            if not ti <= t < te:
                continue
            ap = ease_out(progress(t, ti + 0.03, ti + 0.40), 3)
            out = 1 - smooth(progress(t, te - 0.16, te - 0.02)) if i + 1 < n else 1 - smooth(progress(t, te - 0.4, te))
            a = ap * out
            if a <= 0.01:
                continue
            idx = text_layer(f"{i + 1:02d}  /  {n:02d}", "cinzel600", 27, GOLD, 7, shadow=8)
            paste(frame, idx, W / 2, self.y - 92, a)
            rw = int(520 * ease_out(progress(t, ti + 0.03, ti + 0.55), 3))
            if rw > 4:
                bar = np.zeros((3, rw, 4), np.uint8)
                bar[..., :3] = GOLD_LIGHT
                edge = np.minimum(np.arange(rw), np.arange(rw)[::-1]) / max(rw * 0.25, 1)
                bar[..., 3] = (np.clip(edge, 0, 1) * 235).astype(np.uint8)[None, :]
                paste(frame, Image.fromarray(bar, "RGBA"), W / 2, self.y - 54, a)
            lab = text_layer(text, self.font, self.size, ICE, 5, shadow=12, shadow_alpha=0.95)
            paste(frame, lab, W / 2, self.y + (1 - ap) * 16, a)
