"""Word-synced captions: phrase chunking, balanced 2-line layout, karaoke highlight."""
from functools import lru_cache

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

from common import GOLD_LIGHT, ICE, W, clamp, ease_out, font, paste, progress, smooth

FKEY = "garamond700"
SIZE = 64
MAX_W = 900
LINE_H = 78
CY = 1392          # caption block centre (above Instagram's bottom UI)
MAX_CHARS = 44

# phrases that are never split over two caption pages, and each start a page of their own
PHRASES = [["The", "Military", "History", "of", "the", "Kingdom", "of", "Sweden,"], ["author", "Aqeel", "Loabi"]]


def mark_phrases(words):
    """Copies of the words with glue (no page break after this word) and cut (page break after it) set for
    PHRASES, and typographic apostrophes."""
    words = [dict(w, t=w["t"].replace("'", "\u2019")) for w in words]
    texts = [w["t"] for w in words]
    for ph in PHRASES:
        n = len(ph)
        for i in range(len(words) - n + 1):
            if texts[i:i + n] == ph:
                if i > 0:
                    words[i - 1]["cut"] = True
                for w in words[i:i + n - 1]:
                    w["glue"] = True
                words[i + n - 1]["cut"] = True
    return words


def chunk_words(words):
    """words: [{t, s, e, brk}] in output time -> list of chunks (lists of word dicts)."""
    chunks, cur = [], []

    def chars(ws):
        return sum(len(w["t"]) + 1 for w in ws)

    for i, w in enumerate(words):
        cur.append(w)
        nxt = words[i + 1] if i + 1 < len(words) else None
        gap = (nxt["s"] - w["e"]) if nxt else 99
        n = chars(cur)
        brk = False
        if w.get("glue"):
            pass
        elif w.get("cut"):
            brk = True
        elif w["brk"] == ".":
            brk = True
        elif w["brk"] == "," and n >= 16:
            brk = True
        elif gap > 0.42 and n >= 10:
            brk = True
        elif nxt and n + len(nxt["t"]) + 1 > MAX_CHARS:
            brk = True
        elif cur[-1]["e"] - cur[0]["s"] > 3.6 and w["brk"]:
            brk = True
        if brk or nxt is None:
            chunks.append(cur)
            cur = []
    # avoid dangling one-word chunks by merging into the previous when it fits
    merged = []
    for c in chunks:
        if merged and len(c) == 1 and chars(merged[-1]) + chars(c) <= MAX_CHARS + 4 \
                and c[0]["s"] - merged[-1][-1]["e"] < 0.5 and merged[-1][-1]["brk"] != "." \
                and not merged[-1][-1].get("cut"):
            merged[-1] = merged[-1] + c
        else:
            merged.append(c)
    return merged


def layout(chunk):
    """Split chunk into 1-2 lines with balanced widths. Returns [[(word, x, width)], ...]."""
    f = font(FKEY, SIZE)
    sp = f.getlength(" ")
    widths = [f.getlength(w["t"]) for w in chunk]
    total = sum(widths) + sp * (len(chunk) - 1)
    if total <= MAX_W * 0.82 or len(chunk) < 3:
        lines = [list(range(len(chunk)))]
    else:
        best, bi = 1e9, 1
        for k in range(1, len(chunk)):
            a = sum(widths[:k]) + sp * (k - 1)
            b = sum(widths[k:]) + sp * (len(chunk) - k - 1)
            if max(a, b) > MAX_W:
                continue
            score = abs(a - b) + (0 if chunk[k - 1]["brk"] else 40)
            if score < best:
                best, bi = score, k
        lines = [list(range(bi)), list(range(bi, len(chunk)))]
    out = []
    for ln in lines:
        lw = sum(widths[i] for i in ln) + sp * (len(ln) - 1)
        x = (W - lw) / 2
        row = []
        for i in ln:
            row.append((i, x, widths[i]))
            x += widths[i] + sp
        out.append(row)
    return out


class Captions:
    def __init__(self, words, suppress=(), lift=()):
        self.words = words = mark_phrases(words)
        self.chunks = chunk_words(words)
        self.layouts = [layout(c) for c in self.chunks]
        self.suppress = list(suppress)
        # display windows
        self.win = []
        for k, c in enumerate(self.chunks):
            a = c[0]["s"] - 0.12
            if self.win:                 # never two captions on screen at once: come in as the last one has gone
                a = max(a, self.win[-1][1] - 0.03)
            b = c[-1]["e"] + 0.7
            if k + 1 < len(self.chunks):
                b = min(b, self.chunks[k + 1][0]["s"] - 0.12)
            b = max(b, c[-1]["e"] + 0.05)
            # a caption that only grazes a title moment stays, but does not linger into it
            s, e = c[0]["s"], c[-1]["e"]
            for sa, sb in self.suppress:
                if sa < b and sb > a:
                    b = min(b, max(sa, e + 0.05))
                    a = max(a, min(sb, s - 0.12))
            self.win.append((a, b))
        # lift: (t_a, t_b, y) in output time; a caption that comes in inside the range sits at that height for
        # its whole life (used where the subject of a shot stands right where the captions go)
        self.cy = [next((y for a0, b0, y in lift if a0 <= a < b0), CY) for a, b in self.win]

    def suppressed(self, t, chunk):
        """Hidden when most of the chunk is spoken inside a suppress range (a title owns the screen)."""
        s, e = chunk[0]["s"], chunk[-1]["e"]
        for a, b in self.suppress:
            if min(e, b) - max(s, a) > 0.5 * (e - s):
                return True
        return False

    def band_spans(self):
        """Stretches where the caption band is up: the shown captions' windows, with gaps of under 1.2 s
        bridged, so that the band does not blink off for a frame or two between two captions."""
        key = tuple(self.suppress)
        if getattr(self, "_spans_key", None) != key:
            spans = []
            for k, (a, b) in enumerate(self.win):
                if self.suppressed(None, self.chunks[k]):
                    continue
                if spans and a - spans[-1][1] < 1.2:  # a shorter gap would read as a blink
                    spans[-1][1] = max(spans[-1][1], b)
                else:
                    spans.append([a, b])
            self._spans, self._spans_key = spans, key
        return self._spans

    def visibility(self, t):
        """Strength of the caption band, 0..1: it fades in with the first caption and out after the last."""
        v = 0.0
        for a, b in self.band_spans():
            if a - 0.25 <= t <= b + 0.35:
                v = max(v, smooth(progress(t, a - 0.25, a)) * (1 - smooth(progress(t, b, b + 0.35))))
        return v

    @lru_cache(maxsize=4096)
    def chunk_layer(self, k, active, spoken):
        rows = self.layouts[k]
        chunk = self.chunks[k]
        f = font(FKEY, SIZE)
        hgt = LINE_H * len(rows) + 60
        lay = Image.new("RGBA", (W, hgt), (0, 0, 0, 0))
        sh = Image.new("L", (W, hgt), 0)
        dsh = ImageDraw.Draw(sh)
        d = ImageDraw.Draw(lay)
        for r, row in enumerate(rows):
            y = 30 + r * LINE_H
            for i, x, wdt in row:
                dsh.text((x, y + 3), chunk[i]["t"], font=f, fill=255)
        shb = sh.filter(ImageFilter.GaussianBlur(9)).point(lambda v: int(min(255, v * 1.7)))
        shadow = Image.new("RGBA", (W, hgt), (0, 0, 0, 255))
        shadow.putalpha(shb)
        lay = Image.alpha_composite(lay, shadow)
        tight = sh.filter(ImageFilter.GaussianBlur(2.2)).point(lambda v: int(min(255, v * 1.2)))
        sh2 = Image.new("RGBA", (W, hgt), (0, 0, 0, 255))
        sh2.putalpha(tight)
        lay = Image.alpha_composite(lay, sh2)
        d = ImageDraw.Draw(lay)
        for r, row in enumerate(rows):
            y = 30 + r * LINE_H
            for i, x, wdt in row:
                if i == active:
                    col = GOLD_LIGHT + (255,)
                elif i < spoken:
                    col = ICE + (255,)
                else:
                    col = ICE + (205,)
                d.text((x, y), chunk[i]["t"], font=f, fill=col)
        return lay

    def draw(self, frame, t):
        for k, (a, b) in enumerate(self.win):
            if not (a <= t <= b):
                continue
            chunk = self.chunks[k]
            if self.suppressed(t, chunk):
                continue
            active, spoken = -1, 0
            for i, w in enumerate(chunk):
                if t >= w["s"]:
                    spoken = i + 1
                if w["s"] <= t < max(w["e"], w["s"] + 0.12):
                    active = i
            if active == -1 and spoken > 0 and t < chunk[-1]["e"] + 0.05:
                active = spoken - 1  # keep last word lit through short gaps
            ap = ease_out(progress(t, a, a + 0.18), 2)
            out = smooth(progress(t, b - 0.14, b))
            lay = self.chunk_layer(k, active, spoken)
            paste(frame, lay, W / 2, self.cy[k] + (1 - ap) * 14, ap * (1 - out))
