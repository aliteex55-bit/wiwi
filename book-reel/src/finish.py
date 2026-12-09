"""Finishing pass: the last thing done to every frame, so paintings, photos, maps and type sit in one grade.

  dither8(acc, T)  sharpens the float picture a little and quantises it to 8 bits with triangular dither.
                   The dark navy skies span only about two dozen code values; without dither they band
                   after H.264 and Instagram's recompression.
  grade(img, T)    on the finished frame (titles and captions included): a gentle filmic curve that lifts the
                   mid-tones (the film measured a median luma of 39/255, muddy on a phone outdoors) while
                   keeping deep navy blacks; halation, a soft warm bloom around the brightest areas; fine film
                   grain, strongest in the mid-tones; then dithered quantisation.

Both are deterministic per frame (noise is chosen from the frame number), so parallel workers agree.
Cost: about 0.15 s per 1080x1920 frame on one core.
"""
from functools import lru_cache

import cv2
import numpy as np
from PIL import Image

from common import FPS, H, W

cv2.setNumThreads(1)        # the renderer runs one process per core

LIFT = 0.10                 # mid-tone lift (0 = none)
BLOOM = 0.16                # halation strength
GRAIN = 2.3                 # grain amplitude in 8-bit code values at mid-grey
TILES = 12
SHARP = 0.45                # unsharp mask on the picture under the titles


@lru_cache(maxsize=1)
def _tone_lut():
    """Per-channel 8-bit -> float LUT: lifted mids, soft shoulder, slightly cool shadows and warm highlights."""
    x = np.linspace(0, 1, 256, dtype=np.float64)
    g = x ** (1.0 - LIFT * 1.35)                          # lift the mids
    s = g - 0.10 * np.sin(2 * np.pi * g) / (2 * np.pi)    # a touch more contrast around mid-grey
    k = 0.80                                              # soft shoulder above 80 %
    s = np.where(s > k, k + (1 - k) * (1 - np.exp(-(s - k) / (1 - k) * 1.7)) / (1 - np.exp(-1.7)), s)
    lut = np.empty((256, 3), np.float32)
    shadow = (1 - x) ** 3
    high = x ** 3
    lut[:, 0] = (s + 0.010 * high - 0.004 * shadow) * 255
    lut[:, 1] = (s + 0.002 * high) * 255
    lut[:, 2] = (s - 0.012 * high + 0.008 * shadow) * 255
    return np.clip(lut, 0, 255)


@lru_cache(maxsize=1)
def _grain_tiles():
    """Soft luminance noise fields (int8), a little larger than the frame so they can be offset per frame."""
    rng = np.random.default_rng(1814)
    tiles = []
    for _ in range(TILES):
        n = rng.standard_normal((H + 64, W + 64)).astype(np.float32)
        n = cv2.GaussianBlur(n, (0, 0), 0.75)             # grain is a little larger than one pixel
        n += cv2.GaussianBlur(rng.standard_normal(n.shape).astype(np.float32), (0, 0), 2.2) * 0.35
        n /= n.std()
        tiles.append(np.clip(n * 40, -127, 127).astype(np.int8))
    return tiles


@lru_cache(maxsize=1)
def _tpdf():
    rng = np.random.default_rng(7)
    return (rng.random((H + 64, W + 64, 1), dtype=np.float32) - rng.random((H + 64, W + 64, 1), dtype=np.float32))


def _offsets(T, salt=0):
    f = int(round(T * FPS))
    r = np.random.default_rng(f * 7919 + salt)
    return f, int(r.integers(0, 64)), int(r.integers(0, 64))


def preload():
    _tone_lut(), _grain_tiles(), _tpdf()


def dither8(acc, T, sharp=None):
    """Float picture (H, W, 3) 0..255, before titles -> uint8.  A light unsharp mask gives the stills some
    bite (titles are laid on afterwards and stay untouched), then triangular dither of one code value."""
    sharp = SHARP if sharp is None else sharp
    if sharp > 0:
        acc = acc + (acc - cv2.GaussianBlur(acc, (0, 0), 1.3)) * sharp
    _, oy, ox = _offsets(T, 1)
    d = _tpdf()[oy:oy + H, ox:ox + W]
    return np.clip(acc + d + 0.5, 0, 255).astype(np.uint8)


def grade(img, T, grain=1.0, bloom=1.0):
    """Finished RGB frame (PIL) -> graded RGB frame (PIL)."""
    a8 = np.asarray(img)
    lut = _tone_lut()
    a = np.empty(a8.shape, np.float32)
    for c in range(3):
        a[..., c] = lut[a8[..., c], c]
    if bloom > 0:
        # halation: what is brighter than ~70 % spreads softly, a little warm
        small = cv2.resize(a, (W // 4, H // 4), interpolation=cv2.INTER_AREA)
        lum = small @ np.array([0.299, 0.587, 0.114], np.float32)
        hi = small * np.clip((lum - 165) / 70, 0, 1)[..., None]
        glow = cv2.GaussianBlur(hi, (0, 0), 7) + 0.6 * cv2.GaussianBlur(hi, (0, 0), 22)
        glow = cv2.resize(glow, (W, H), interpolation=cv2.INTER_LINEAR)
        a += glow * (np.array([1.0, 0.86, 0.70], np.float32) * (BLOOM * bloom))
    f, oy, ox = _offsets(T)
    if grain > 0:
        n = _grain_tiles()[f % TILES][oy:oy + H, ox:ox + W].astype(np.float32) * (GRAIN * grain / 40.0)
        lum = (a @ np.array([0.299, 0.587, 0.114], np.float32)) / 255.0
        amp = 0.45 + 0.55 * np.clip(4 * lum * (1 - lum), 0, 1)     # strongest in the mid-tones, never zero
        a += (n * amp)[..., None]
    _, oy2, ox2 = _offsets(T, 2)
    a += _tpdf()[oy2:oy2 + H, ox2:ox2 + W] * 0.5 + 0.5
    return Image.fromarray(np.clip(a, 0, 255).astype(np.uint8), "RGB")
