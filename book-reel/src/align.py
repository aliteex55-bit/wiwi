"""Align the canonical script (from the MP3 lyrics tag) to Whisper word timings.

Whisper hears names like "Akil Lobi" / "Fokamet"; the captions must show the
script's spelling, so we keep script words and borrow timings from matched
Whisper words, interpolating anything Whisper got wrong.
Output: build/words.json  -> [{"t": display text, "s": start, "e": end, "brk": "." | "," | ""}]
"""
import difflib
import json
import re
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
BUILD = ROOT / "build"

NUM = {"200": ["two", "hundred"], "10th": ["tenth"]}


def norm(tok):
    t = tok.lower().replace("’", "'")
    t = re.sub(r"[^a-z0-9'\-]", "", t)
    t = t.replace("-", "")
    if t.endswith("'s"):
        t = t[:-2]
    return t


def script_text():
    out = subprocess.run(
        ["ffprobe", "-v", "error", "-show_entries", "format_tags=lyrics-eng", "-of", "json",
         str(ROOT / "assets" / "narration.mp3")],
        capture_output=True, text=True, check=True).stdout
    return list(json.loads(out)["format"]["tags"].values())[0]


def speech_band_db(hop=0.01):
    """Per-10ms level (dB) of the 300-4000 Hz band of the narration.
    Band-limited so low rumble in pauses is not mistaken for speech."""
    import numpy as np
    raw = subprocess.run(
        ["ffmpeg", "-v", "error", "-i", str(ROOT / "assets" / "narration.mp3"), "-map", "0:a",
         "-ac", "1", "-ar", "16000", "-f", "f32le", "-"], capture_output=True, check=True).stdout
    x = np.frombuffer(raw, dtype=np.float32)
    h = int(16000 * hop)
    win = 400
    n = (len(x) - win) // h
    idx = np.arange(win)[None, :] + h * np.arange(n)[:, None]
    fr = x[idx] * np.hanning(win)[None, :]
    S = np.abs(np.fft.rfft(fr, axis=1)) ** 2
    f = np.fft.rfftfreq(win, 1 / 16000)
    hi = S[:, (f >= 300) & (f <= 4000)].sum(axis=1)
    ratio = 10 * np.log10(hi / (S.sum(axis=1) + 1e-12) + 1e-12)
    return 10 * np.log10(hi / win + 1e-12), ratio


def find_pauses(min_len=0.2, hop=0.01):
    """Pauses = >=0.2 s where the speech band is near-silent, or only a low
    rumble is present (quiet-ish and dominated by energy under 300 Hz)."""
    db, ratio = speech_band_db(hop)
    quiet = (db < -26) | ((db < -15) & (ratio < -9))
    pauses, i, n = [], 0, len(quiet)
    while i < n:
        if quiet[i]:
            j = i
            while j < n and quiet[j]:
                j += 1
            if (j - i) * hop >= min_len:
                pauses.append((i * hop, j * hop))
            i = j
        else:
            i += 1
    return pauses


def refine_with_energy(words):
    """Whisper attaches pauses to neighbouring words. Move every real pause
    (speech-band silence >= 0.2 s) onto a word boundary, choosing the side by
    punctuation, so caption highlights land exactly on the spoken word."""
    pauses = find_pauses()
    for a, b in pauses:
        mid = (a + b) / 2
        for k, w in enumerate(words):
            if w["s"] < mid < w["e"]:
                prev = words[k - 1] if k > 0 else None
                nxt = words[k + 1] if k + 1 < len(words) else None
                pre, post = a - w["s"], w["e"] - b
                if prev is not None and prev["brk"]:
                    before = True
                elif w["brk"]:
                    before = False
                else:
                    before = post >= pre
                if before:  # pause sits before this word
                    w["s"] = round(b - 0.03, 3)
                    if prev is not None:
                        prev["e"] = round(min(prev["e"], a + 0.05), 3)
                        if prev["e"] <= prev["s"]:
                            prev["e"] = prev["s"] + 0.1
                    if w["e"] < w["s"] + 0.12:
                        w["e"] = round(w["s"] + 0.12, 3)
                else:  # pause sits after this word
                    w["e"] = round(a + 0.05, 3)
                    if nxt is not None and nxt["s"] < b - 0.03:
                        nxt["s"] = round(b - 0.03, 3)
                break
    # keep order and a minimum readable duration
    for k in range(1, len(words)):
        if words[k]["s"] < words[k - 1]["e"] - 0.02 and words[k - 1]["e"] - words[k - 1]["s"] > 0.12:
            words[k - 1]["e"] = max(words[k - 1]["s"] + 0.08, words[k]["s"])
        if words[k]["s"] < words[k - 1]["s"] + 0.08:
            words[k]["s"] = round(words[k - 1]["s"] + 0.08, 3)
        if words[k]["e"] < words[k]["s"] + 0.08:
            words[k]["e"] = round(words[k]["s"] + 0.08, 3)
    json.dump(pauses, open(BUILD / "pauses.json", "w"))


def main():
    text = script_text()
    script = []
    for line in text.split("\n"):
        for tok in line.split():
            script.append(tok)
        if script:
            script[-1] = script[-1]  # line ends handled by punctuation
    segs = json.load(open(BUILD / "transcript.json"))
    ww = []
    for s in segs:
        for w in s["words"]:
            raw = w["w"].strip()
            n = norm(raw)
            parts = NUM.get(n, [n])
            # split a numeric token's duration over its spoken parts
            dur = (w["e"] - w["s"]) / len(parts)
            for i, p in enumerate(parts):
                ww.append({"n": p, "s": w["s"] + i * dur, "e": w["s"] + (i + 1) * dur})
    a = [norm(t) for t in script]
    b = [w["n"] for w in ww]
    sm = difflib.SequenceMatcher(a=a, b=b, autojunk=False)
    times = [None] * len(script)
    for blk in sm.get_matching_blocks():
        for k in range(blk.size):
            w = ww[blk.b + k]
            times[blk.a + k] = [w["s"], w["e"]]
    matched = sum(t is not None for t in times)
    # interpolate unmatched runs between anchors, proportional to char length
    i = 0
    n = len(script)
    while i < n:
        if times[i] is not None:
            i += 1
            continue
        j = i
        while j < n and times[j] is None:
            j += 1
        t0 = times[i - 1][1] if i > 0 else 0.0
        t1 = times[j][0] if j < n else t0 + 0.4 * (j - i)
        # use whisper words that fall inside the gap when available
        gap_words = [w for w in ww if w["s"] >= t0 - 0.01 and w["e"] <= t1 + 0.01]
        if gap_words:
            t0 = max(t0, gap_words[0]["s"])
            t1 = min(t1, gap_words[-1]["e"]) if j < n else gap_words[-1]["e"]
        lens = [max(2, len(norm(script[k]))) for k in range(i, j)]
        tot = sum(lens)
        acc = t0
        for k, L in zip(range(i, j), lens):
            d = (t1 - t0) * L / tot
            times[k] = [acc, acc + d]
            acc += d
        i = j
    words = []
    for tok, (s, e) in zip(script, times):
        brk = ""
        if re.search(r"[.?!]$", tok):
            brk = "."
        elif re.search(r"[,:;]$", tok):
            brk = ","
        words.append({"t": tok, "s": round(s, 3), "e": round(e, 3), "brk": brk})
    # enforce monotonic, non-overlapping timing
    for k in range(1, len(words)):
        if words[k]["s"] < words[k - 1]["s"]:
            words[k]["s"] = words[k - 1]["s"]
        if words[k]["e"] < words[k]["s"]:
            words[k]["e"] = words[k]["s"] + 0.05
    refine_with_energy(words)
    json.dump(words, open(BUILD / "words.json", "w"), indent=0)
    print(f"script words {len(script)}  matched {matched}  ({100*matched/len(script):.1f}%)")
    for op in sm.get_opcodes():
        if op[0] != "equal":
            print(op[0], script[op[1]:op[2]], b[op[3]:op[4]])


if __name__ == "__main__":
    main()
