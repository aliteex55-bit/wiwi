"""Narration edit + synthesized cinematic score + mix/master.

usage: python3 src/audio.py VERSION   -> build/audio_VERSION.wav (48 kHz stereo, -14 LUFS)
"""
import json
import os
import subprocess
import sys

import numpy as np
from scipy.signal import butter, fftconvolve, sosfilt, sosfiltfilt

sys.path.insert(0, os.path.dirname(__file__))
from common import ASSETS, BUILD  # noqa: E402

SR = 48000
RNG = np.random.default_rng(1658)

CHORDS = {
    "Dm": [38, 50, 57, 62, 65, 69],
    "Bb": [34, 46, 53, 58, 62, 65],
    "Bbm7": [34, 46, 53, 56, 61, 65],
    "F": [41, 48, 53, 57, 60, 65],
    "C": [36, 48, 55, 60, 64, 67],
    "Gm": [43, 50, 55, 58, 62, 67],
    "A": [45, 52, 57, 61, 64, 69],
    "Dsus2": [38, 50, 57, 62, 64, 69],
}


def mtof(m):
    return 440.0 * 2 ** ((m - 69) / 12)


def load_voice():
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", str(ASSETS / "narration.mp3"), "-map", "0:a",
                          "-ac", "2", "-ar", str(SR), "-f", "f32le", "-"], capture_output=True, check=True).stdout
    return np.frombuffer(raw, dtype=np.float32).reshape(-1, 2).astype(np.float64)


def edit_voice(src, segments, dur):
    out = np.zeros((int(dur * SR), 2))
    for seg in segments:
        a, b, o = seg[:3]
        fin = seg[3] if len(seg) > 3 else 0.03
        fout = seg[4] if len(seg) > 4 else 0.03
        ia, ib, io = int(a * SR), int(b * SR), int(o * SR)
        piece = src[ia:ib].copy()
        n = len(piece)
        if a > 0:
            f = int(fin * SR)
            piece[:f] *= (0.5 - 0.5 * np.cos(np.linspace(0, np.pi, f)))[:, None]
        if ib < len(src):
            f = int(fout * SR)
            piece[-f:] *= (0.5 + 0.5 * np.cos(np.linspace(0, np.pi, f)))[:, None]
        end = min(len(out), io + n)
        out[io:end] += piece[:end - io]
    return out


# ---------------------------------------------------------------- oscillators
_TABLES = {}


def saw_table(freq, fc, n=4096):
    key = (round(freq, 2), round(fc, -1))
    if key in _TABLES:
        return _TABLES[key]
    spec = np.zeros(n // 2 + 1, complex)
    kmax = int(min(n // 2 - 1, 16000 / freq))
    for k in range(1, kmax + 1):
        hf = k * freq
        amp = (1.0 / k) / np.sqrt(1 + (hf / fc) ** 4)
        spec[k] = amp * (-1j)
    tab = np.fft.irfft(spec, n)
    tab /= np.abs(tab).max() + 1e-12
    _TABLES[key] = tab
    return tab


def osc(tab, freq, n, phase=0.0, vib=0.0, vib_rate=5.0, t0=0.0):
    N = len(tab)
    t = np.arange(n) / SR + t0
    f = freq * (1 + vib * np.sin(2 * np.pi * vib_rate * t))
    ph = phase * N + np.cumsum(f) * N / SR
    i0 = np.floor(ph).astype(np.int64) % N
    frac = ph - np.floor(ph)
    return tab[i0] * (1 - frac) + tab[(i0 + 1) % N] * frac


def env_ar(n, att, rel):
    e = np.ones(n)
    a = min(n, int(att * SR))
    r = min(n, int(rel * SR))
    if a > 0:
        e[:a] = 0.5 - 0.5 * np.cos(np.linspace(0, np.pi, a))
    if r > 0:
        e[-r:] *= 0.5 + 0.5 * np.cos(np.linspace(0, np.pi, r))
    return e


# ---------------------------------------------------------------- layers
def pad_layer(chords, dur):
    out = np.zeros((int(dur * SR), 2))
    xf = 1.4
    for i, (t, name, level) in enumerate(chords):
        if level <= 0:
            continue
        t_end = chords[i + 1][0] if i + 1 < len(chords) else dur
        a = max(0, t - xf * 0.5)
        b = min(dur, t_end + xf * 0.5)
        n = int((b - a) * SR)
        if n <= 0:
            continue
        fc = 500 + 2000 * level
        seg = np.zeros((n, 2))
        for j, m in enumerate(CHORDS[name]):
            f = mtof(m)
            low = j == 0
            g = (0.55 if low else 0.32) * (0.8 if m > 64 else 1.0)
            for v, (det, pan) in enumerate(((-7, 0.25), (0, 0.5), (7, 0.75))):
                fr = f * 2 ** (det / 1200)
                tab = saw_table(fr, fc if not low else 220)
                s = osc(tab, fr, n, phase=RNG.random(), vib=0.0018, vib_rate=4.5 + RNG.random(), t0=a)
                seg[:, 0] += s * g * (1 - pan) / 3
                seg[:, 1] += s * g * pan / 3
            if low:  # sub reinforcement
                s = np.sin(2 * np.pi * f / 2 * (np.arange(n) / SR + a))
                seg += (s * 0.25)[:, None]
        e = env_ar(n, xf, xf) * (0.25 + 0.75 * level)
        # slow breathing swell
        tt = np.arange(n) / SR + a
        e *= 0.88 + 0.12 * np.sin(2 * np.pi * 0.08 * tt + i)
        out[int(a * SR):int(a * SR) + n] += seg * e[:, None]
    return out


def chord_at(chords, t):
    name = chords[0][1]
    for ct, nm, lv in chords:
        if ct <= t:
            name = nm
    return name


def drum(n_len=1.2, f0=120, f1=52, tau=0.42, click=0.25):
    n = int(n_len * SR)
    t = np.arange(n) / SR
    f = f1 + (f0 - f1) * np.exp(-t / 0.05)
    ph = 2 * np.pi * np.cumsum(f) / SR
    body = np.sin(ph) * np.exp(-t / tau)
    nz = RNG.standard_normal(n) * np.exp(-t / 0.015) * click
    sos = butter(2, 2500, "low", fs=SR, output="sos")
    return body + sosfilt(sos, nz)


def pulse_layer(pulses, chords, dur, bpm=76):
    out = np.zeros((int(dur * SR), 2))
    beat = 60 / bpm
    k1 = drum(1.4, 110, 48, 0.5, 0.3)
    k2 = drum(0.8, 160, 70, 0.22, 0.4) * 0.45
    for a, b, gain in pulses:
        t = a
        i = 0
        while t < b:
            fade = min(1, (t - a) / 2.0, (b - t) / 1.5)
            pat = i % 8  # eighth-note grid over one bar
            hit = None
            if pat in (0, 4):
                hit = k1
            elif pat in (3, 7):
                hit = k2
            if hit is not None:
                s = int(t * SR)
                e = min(len(out), s + len(hit))
                out[s:e] += (hit[:e - s] * gain * fade * 0.8)[:, None]
            # low string ostinato on chord root
            root = mtof(CHORDS[chord_at(chords, t)][0] + 12)
            n = int(beat / 2 * SR * 0.95)
            tab = saw_table(root, 520)
            pl = osc(tab, root, n, phase=0.0) * np.exp(-np.arange(n) / SR / 0.16)
            acc = 1.0 if pat % 2 == 0 else 0.6
            s = int(t * SR)
            e = min(len(out), s + n)
            out[s:e, 0] += pl[:e - s] * 0.16 * gain * fade * acc
            out[s:e, 1] += pl[:e - s] * 0.16 * gain * fade * acc
            t += beat / 2
            i += 1
    return out


def boom():
    n = int(4.0 * SR)
    t = np.arange(n) / SR
    f = 36 + 60 * np.exp(-t / 0.12)
    sub = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t / 1.3)
    nz = RNG.standard_normal(n) * np.exp(-t / 0.18)
    nz = sosfilt(butter(2, 260, "low", fs=SR, output="sos"), nz) * 2.5
    hi = sosfilt(butter(2, [1500, 7000], "band", fs=SR, output="sos"), RNG.standard_normal(n)) * np.exp(-t / 0.5) * 0.12
    return sub * 1.0 + nz + hi


def taiko():
    return drum(1.6, 150, 58, 0.55, 0.5) * 0.9


def crack():
    n = int(1.6 * SR)
    t = np.arange(n) / SR
    imp = np.zeros(n)
    for k in range(40):
        p = int(abs(RNG.normal(0, 0.06)) * SR)
        if p < n:
            imp[p] += RNG.standard_normal() * np.exp(-p / SR / 0.05)
    crk = sosfilt(butter(2, [900, 6000], "band", fs=SR, output="sos"), imp + RNG.standard_normal(n) * np.exp(-t / 0.02) * 0.4)
    thump = np.sin(2 * np.pi * np.cumsum(70 + 50 * np.exp(-t / 0.03)) / SR) * np.exp(-t / 0.3)
    return crk * 1.6 + thump * 0.8


def swell(rise=1.3, fall=1.0):
    n = int((rise + fall) * SR)
    t = np.arange(n) / SR
    e = np.where(t < rise, (t / rise) ** 2.5, np.exp(-(t - rise) / (fall / 3)))
    nz = sosfilt(butter(2, [700, 5000], "band", fs=SR, output="sos"), RNG.standard_normal(n))
    return nz * e * 0.5, int(rise * SR)


def riser(dur):
    n = int(dur * SR)
    t = np.arange(n) / SR
    u = t / dur
    nz = RNG.standard_normal(n)
    # sweep a band upwards by filtering in blocks
    out = np.zeros(n)
    blk = int(0.05 * SR)
    for s in range(0, n, blk):
        fc = 400 + 5000 * (s / n) ** 2
        sos = butter(2, [fc * 0.7, fc * 1.4], "band", fs=SR, output="sos")
        out[s:s + blk] = sosfilt(sos, nz[s:s + blk])
    tone = np.sin(2 * np.pi * np.cumsum(180 + 700 * u ** 2) / SR) * 0.25
    return (out * 0.8 + tone) * u ** 3


def hits_layer(hits, risers, dur):
    out = np.zeros((int(dur * SR), 2))

    def add(sig, t, gain, start_offset=0):
        s = int(t * SR) - start_offset
        if s < 0:
            sig = sig[-s:]
            s = 0
        e = min(len(out), s + len(sig))
        out[s:e] += (sig[:e - s] * gain)[:, None]

    for t, kind, gain in hits:
        if kind == "boom":
            add(boom(), t, gain * 0.9)
        elif kind == "taiko":
            add(taiko(), t, gain * 0.7)
        elif kind == "crack":
            add(crack(), t, gain * 0.55)
        elif kind == "swell":
            sig, off = swell()
            add(sig, t, gain * 0.6, off)
    for t, d in risers:
        r = riser(d)
        add(r, t, 0.22, len(r))
    return out


def wind_layer(keys, dur):
    n = int(dur * SR)
    out = np.zeros((n, 2))
    ts = np.arange(n) / SR
    level = np.interp(ts, [k[0] for k in keys], [k[1] for k in keys])
    for ch in range(2):
        nz = np.cumsum(RNG.standard_normal(n)) * 0.02  # brown-ish
        nz -= sosfiltfilt(butter(1, 5, "low", fs=SR, output="sos"), nz)
        # two moving band-passes approximated by mixing fixed bands with slow LFOs
        b1 = sosfilt(butter(2, [250, 600], "band", fs=SR, output="sos"), nz)
        b2 = sosfilt(butter(2, [600, 1400], "band", fs=SR, output="sos"), nz)
        lfo = 0.5 + 0.5 * np.sin(2 * np.pi * (0.07 + 0.02 * ch) * ts + ch * 1.7)
        gust = 0.6 + 0.4 * np.sin(2 * np.pi * 0.13 * ts + ch) * np.sin(2 * np.pi * 0.031 * ts)
        out[:, ch] = (b1 * (1 - lfo) + b2 * lfo) * gust
    out /= np.abs(out).max() + 1e-9
    return out * level[:, None] * 0.5


def reverb_ir(seconds=3.4, decay=0.9):
    n = int(seconds * SR)
    t = np.arange(n) / SR
    ir = np.zeros((n, 2))
    for ch in range(2):
        nz = RNG.standard_normal(n) * np.exp(-t / decay)
        # darker tail
        ir[:, ch] = sosfilt(butter(1, 3500, "low", fs=SR, output="sos"), nz)
    ir[:int(0.02 * SR)] *= np.linspace(0, 1, int(0.02 * SR))[:, None]
    return ir / np.sqrt((ir ** 2).sum(0, keepdims=True))


def reverb(x, wet=0.35):
    ir = reverb_ir()
    y = np.stack([fftconvolve(x[:, c], ir[:, c])[:len(x)] for c in range(2)], 1)
    return x * (1 - wet) + y * wet * 1.4


def lufs(x):
    """Integrated loudness via ffmpeg ebur128 on a temp file."""
    p = BUILD / "_meter.wav"
    write_wav(p, x)
    r = subprocess.run(["ffmpeg", "-hide_banner", "-nostats", "-i", str(p), "-af", "ebur128", "-f", "null", "-"],
                       capture_output=True, text=True).stderr
    os.remove(p)
    for line in r.splitlines()[::-1]:
        if line.strip().startswith("I:"):
            return float(line.split()[1])
    return -70.0


def write_wav(path, x):
    import wave
    y = np.clip(x, -1, 1)
    pcm = (y * 32767).astype("<i2")
    with wave.open(str(path), "wb") as w:
        w.setnchannels(2)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(pcm.tobytes())


def voice_envelope(v):
    mono = np.abs(v).mean(1)
    win = int(0.03 * SR)
    rms = np.sqrt(np.convolve(mono ** 2, np.ones(win) / win, mode="same"))
    db = 20 * np.log10(rms + 1e-9)
    act = np.clip((db + 42) / 12, 0, 1)  # 0 at -42 dB, 1 at -30 dB
    # attack 60 ms, release 500 ms
    out = np.zeros_like(act)
    a_c = np.exp(-1 / (0.06 * SR / 64))
    r_c = np.exp(-1 / (0.5 * SR / 64))
    ds = act[::64]
    sm = np.zeros_like(ds)
    cur = 0.0
    for i, x in enumerate(ds):
        c = a_c if x > cur else r_c
        cur = c * cur + (1 - c) * x
        sm[i] = cur
    out = np.interp(np.arange(len(act)), np.arange(len(sm)) * 64, sm)
    return out


def compress(x, thr_db, ratio, attack, release, knee=6.0, block=32):
    """Feed-forward stereo-linked compressor. Returns the gain-reduced signal and the reduction (dB)."""
    n = len(x) // block * block
    pk = np.abs(x[:n]).max(1).reshape(-1, block).max(1)
    lvl = 20 * np.log10(pk + 1e-9)
    over = lvl - thr_db
    gr = np.where(over <= -knee / 2, 0.0,
                  np.where(over >= knee / 2, over * (1 - 1 / ratio),
                           (1 - 1 / ratio) * (over + knee / 2) ** 2 / (2 * knee)))
    a_c = np.exp(-block / (attack * SR))
    r_c = np.exp(-block / (release * SR))
    sm = np.empty_like(gr)
    cur = 0.0
    for i, g in enumerate(gr):          # one-pole, faster when reduction grows
        c = a_c if g > cur else r_c
        cur = c * cur + (1 - c) * g
        sm[i] = cur
    g_s = np.interp(np.arange(len(x)), np.arange(len(sm)) * block + block / 2, sm)
    return x * 10 ** (-g_s / 20)[:, None], g_s


def parallel_compress(v, blend_db=-4.0):
    """New York compression: the dry voice plus a hard-squeezed copy underneath it. The copy lifts word
    tails and soft syllables so the read sits evenly over the score on phone speakers, while the dry
    path keeps the transients and the natural attack of the delivery."""
    active = np.abs(v).max(1) > 10 ** (-50 / 20)
    ref = 20 * np.log10(np.sqrt(np.mean(v[active] ** 2)) + 1e-9)        # average speaking level
    wet = sosfilt(butter(2, 110, "high", fs=SR, output="sos"), v, axis=0)  # keep chest boom out of the squeeze
    wet, gr = compress(wet, ref - 10, ratio=8.0, attack=0.003, release=0.09)
    wet = sosfilt(butter(1, 3200, "high", fs=SR, output="sos"), wet, axis=0) * 0.18 + wet  # a touch of air
    wet *= 10 ** ((lufs(v) - lufs(wet)) / 20)                           # match loudness, then tuck under
    print(f"parallel comp: speech ref {ref:.1f} dBFS, wet GR median {np.median(gr[gr > 0.5]):.1f} dB, "
          f"p95 {np.percentile(gr, 95):.1f} dB", flush=True)
    out = v + wet * 10 ** (blend_db / 20)
    return out * 10 ** ((lufs(v) - lufs(out)) / 20)


def limit(x, ceiling, look=0.004, smooth=0.012):
    """Gain only where peaks exceed the ceiling; smooth, look-ahead, never above required gain."""
    from scipy.ndimage import minimum_filter1d
    peak = np.abs(x).max(1)
    g = np.minimum(1.0, ceiling / np.maximum(peak, 1e-9))
    w = int(smooth * SR) | 1
    g = minimum_filter1d(g, size=int(look * SR) + w, mode="nearest")
    win = np.hanning(w)
    win /= win.sum()
    g = np.convolve(g, win, mode="same")
    y = x * g[:, None]
    return np.clip(y, -ceiling, ceiling)


def voice_track(V):
    """The narration as it sits in the mix: cut to the version's edit, rumble removed, parallel-compressed."""
    voice = edit_voice(load_voice(), V.segments, V.duration)
    voice = sosfilt(butter(2, 60, "high", fs=SR, output="sos"), voice, axis=0)
    return parallel_compress(voice)


def build(version):
    import timeline
    V = timeline.VERSIONS[version]()
    M = V.music
    dur = V.duration
    voice = voice_track(V)
    print("synth pad...", flush=True)
    pad = pad_layer(M["chords"], dur)
    print("synth pulse/hits/wind...", flush=True)
    pulse = pulse_layer(M["pulse"], M["chords"], dur)
    hits = hits_layer(M["hits"], M["risers"], dur)
    wind = wind_layer(M["wind"], dur)
    music = pad * 0.5 + pulse * 0.55 + hits * 0.9
    music = reverb(music, 0.38)
    music = music + wind * 0.22
    # dips (score drops away under key lines)
    ts = np.arange(len(music)) / SR
    g = np.ones(len(music))
    for a, b, lvl in M.get("dips", []):
        u = np.clip((ts - a) / 0.6, 0, 1) * np.clip((b - ts) / 0.8, 0, 1)
        g *= 1 - (1 - lvl) * u
    # ending: let the last chord ring, then fade
    end = M.get("end", dur)
    g *= np.clip((end - ts) / 3.0, 0, 1)
    music *= g[:, None]
    # loudness: score sits ~12.5 LU under the voice, ducks further while voice speaks
    lv = lufs(voice)
    lm = lufs(music)
    music *= 10 ** (((lv - 12.5) - lm) / 20)
    duck = voice_envelope(voice)
    music *= (1 - 0.42 * duck)[:, None]  # about -4.7 dB under speech
    mix = voice + music
    # master to -14 LUFS with a look-ahead peak limiter (ceiling -1.5 dBFS)
    for _ in range(3):
        lmix = lufs(mix)
        mix *= 10 ** ((-14.0 - lmix) / 20)
        mix = limit(mix, 10 ** (-1.6 / 20))
    out = BUILD / f"audio_{version}.wav"
    write_wav(out, mix)
    write_wav(BUILD / f"music_{version}.wav", music / max(1e-9, np.abs(music).max()) * 0.9)
    print(f"voice {lv:.1f} LUFS, music raw {lm:.1f}, mix -> {lufs(mix):.1f} LUFS, peak {20*np.log10(np.abs(mix).max()):.1f} dBFS")
    print("->", out)


if __name__ == "__main__":
    build(sys.argv[1])
