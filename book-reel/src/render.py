"""Frame compositor and parallel H.264 encoder.

usage: python3 src/render.py VERSION [--stills t1,t2,...] [--range a b] [--redo a-b,c-d] [--workers 4]
"""
import argparse
import math
import multiprocessing as mp
import os
import subprocess
import sys
import time

import cv2
import numpy as np
from PIL import Image

sys.path.insert(0, os.path.dirname(__file__))
if __name__ == "__main__":
    sys.modules["render"] = sys.modules["__main__"]    # scenes / overlays read render.V: one module, not two
from common import BUILD, FPS, H, OUT, W, clamp, smooth  # noqa: E402
import finish  # noqa: E402
import fx  # noqa: E402
import scenes  # noqa: E402
import timeline  # noqa: E402

V = None
SEG = 8 * FPS       # frames per segment file: a multiple of the 2-second GOP, so segments join cleanly


@np.errstate(all="ignore")
def top_band():
    y = np.arange(H, dtype=np.float32)
    g = np.clip(1 - (y - 160) / 640, 0, 1) ** 1.3 * 0.7
    g[y < 160] = 0.7
    return (1 - g)[:, None, None]


@np.errstate(all="ignore")
def mid_band():
    y = np.arange(H, dtype=np.float32)
    g = np.exp(-((y - 900) / 420) ** 2) * 0.75
    return (1 - g)[:, None, None]


TOP = None
MID = None


def scene_alpha(s, t):
    if s.fin <= 0:
        return 1.0
    return smooth((t - s.t0) / s.fin)


def scene_mix(s, t):
    """(keep, add): how much of the picture so far stays and how much of scene s is laid on.
    trans="mix" is a cross-dissolve; "dip" fades the old picture to black before the new one comes up."""
    if s.fin <= 0:
        return 0.0, 1.0
    p = (t - s.t0) / s.fin
    if getattr(s, "trans", "mix") == "dip":
        return 1 - smooth(p / 0.45), smooth((p - 0.55) / 0.45)
    a = smooth(p)
    return 1 - a, a


def render_frame(T):
    """T: output time. Scenes, titles and flashes run in design time t; captions, snow, fog and embers
    run in output time so their motion stays even. Stills rendered by the depth camera (PaintingScene) hand
    over a foreground matte and a depth map: fog thickens with distance and far snow falls behind the matte."""
    global TOP, MID
    t = V.warp.inv(T)
    if TOP is None:
        TOP, MID = top_band(), mid_band()
    active = [s for s in V.scenes if s.t0 <= t < s.t1]
    if not active:
        active = [V.scenes[-1]]
    acc = None
    fog_n = None
    emb = 0.0
    bok = 1.0           # opacity of the near snow's out-of-focus discs, cross-faded with the scenes
    band_ok = 0.0
    matte = None        # foreground of the still(s) on screen: far snow falls behind it
    for s in active:
        keep, a = scene_mix(s, t) if acc is not None else (0.0, 1.0)
        img = s.render(t)
        m = s.last_matte
        if s.fog > 0:
            if fog_n is None:
                fog_n = fx.fog_layer(T)
            f = np.clip((fog_n - 0.35) * 1.8, 0, 1)
            if s.last_depth is not None:                # fog thickens with distance, thins in front
                f = f * cv2.resize(1.55 - 1.1 * s.last_depth, (W, H), interpolation=cv2.INTER_LINEAR)
            img = img + f[..., None] * np.array(s.fog_color, np.float32) * s.fog
        if acc is None:
            acc, matte = img, m
        else:
            acc = acc * keep + img * a
            if matte is not None or m is not None:      # cross-fade the mattes with the pictures
                matte = (0 if matte is None else matte * keep) + (0 if m is None else m * a)
        emb = emb * keep + s.embers * a if acc is not img else s.embers
        bok = s.bokeh if acc is img or bok == s.bokeh else bok * keep + s.bokeh * a
        band_ok = band_ok * keep + (1.0 if s.band else 0.0) * a
    acc *= fx.vignette_map()
    # legibility bands
    cap = V.captions.visibility(T) * band_ok
    if cap > 0:
        acc *= 1 - (1 - fx.caption_band()) * cap
    btop = max([o.band_top * o.env(t) for o in V.overlays if o.band_top and o.active(t)] + [0])
    if btop > 0:
        acc *= 1 - (1 - TOP) * btop
    bmid = max([o.band_mid * o.env(t) for o in V.overlays if o.band_mid and o.active(t)] + [0])
    if bmid > 0:
        acc *= 1 - (1 - MID) * bmid
    for ft, strength, col in V.flashes:
        if 0 <= t - ft < 0.6:
            # a two-frame ramp, then a fast decay; the flash lifts the bright parts more than the shadows, so a
            # dark frame glows instead of washing out to a flat grey-brown
            k = strength * math.exp(-(t - ft) / 0.16) * smooth((t - ft) / 0.067 + 0.25)
            lum = acc.mean(axis=2, keepdims=True) * (1 / 255)
            acc = acc + (np.array(col, np.float32) - acc) * (k * (0.35 + 0.65 * np.clip(lum * 1.6, 0, 1)))
    frame = Image.fromarray(finish.dither8(acc, T), "RGB").convert("RGBA")
    fx.draw_snow(frame, T, V.weather, layer="far", matte=matte)
    if emb > 0.01:
        fx.draw_embers(frame, T, emb)
    fx.draw_snow(frame, T, V.weather, layer="near", bokeh=bok)
    for o in V.overlays:
        if o.active(t):
            o.draw(frame, t)
    V.captions.draw(frame, T)
    return finish.grade(frame.convert("RGB"), T)


def encode_range(args):
    k, f0, f1, path = args
    cmd = ["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}",
           "-r", str(FPS), "-i", "-", "-c:v", "libx264", "-preset", "slow", "-crf", "17",
           "-tune", "film", "-profile:v", "high", "-level", "4.2", "-g", str(FPS * 2), "-bf", "2",
           "-vf", "scale=out_color_matrix=bt709:out_range=tv,format=yuv420p",
           "-color_primaries", "bt709", "-color_trc", "bt709", "-colorspace", "bt709",
           "-threads", "2", path]
    p = subprocess.Popen(cmd, stdin=subprocess.PIPE)
    t0 = time.time()
    for f in range(f0, f1):
        im = render_frame(f / FPS)
        p.stdin.write(im.tobytes())
        if (f - f0) % 120 == 119:
            el = time.time() - t0
            print(f"[{k:02d}] frame {f - f0 + 1}/{f1 - f0}  {el / (f - f0 + 1):.3f}s/f", flush=True)
    p.stdin.close()
    p.wait()
    return path


def main():
    global V
    ap = argparse.ArgumentParser()
    ap.add_argument("version")
    ap.add_argument("--stills", default=None)
    ap.add_argument("--range", nargs=2, type=float, default=None, help="render only a clip from A to B seconds")
    ap.add_argument("--redo", default=None,
                    help="re-render only the segments touching these output-time spans, e.g. 41.5-52,130-133")
    ap.add_argument("--workers", type=int, default=4)
    ap.add_argument("--out", default=None)
    args = ap.parse_args()
    V = timeline.VERSIONS[args.version]()
    scenes.preload()
    finish.preload()
    if args.stills:
        d = BUILD / "stills"
        d.mkdir(exist_ok=True, parents=True)
        for ts in args.stills.split(","):
            t = float(ts)
            t1 = time.time()
            im = render_frame(t)
            im.save(d / f"{args.version}_{t:07.2f}.jpg", quality=90)
            print(f"still {t:.2f}  {time.time() - t1:.2f}s")
        return
    n = args.workers
    seg = BUILD / f"seg_{args.version}"
    seg.mkdir(exist_ok=True, parents=True)
    t0 = time.time()
    ctx = mp.get_context("fork")
    if args.range:                                   # a clip: one part per worker, nothing is kept
        f0, f1 = int(round(args.range[0] * FPS)), int(round(args.range[1] * FPS))
        bounds = np.linspace(f0, f1, n + 1).astype(int)
        jobs = [(k, int(bounds[k]), int(bounds[k + 1]), str(seg / f"part{k:02d}.mp4")) for k in range(n)]
        with ctx.Pool(n) as pool:
            parts = pool.map(encode_range, jobs)
        out = args.out or str(BUILD / f"clip_{args.version}.mp4")
    else:
        # the film is kept as 8-second segment files, so a fix only re-renders the seconds it touches
        total = int(round(V.duration * FPS))
        nseg = math.ceil(total / SEG)
        parts = [str(seg / f"s{i:04d}.mp4") for i in range(nseg)]
        todo = list(range(nseg))
        if args.redo:
            spans = [tuple(float(x) for x in r.split("-")) for r in args.redo.split(",")]
            todo = [i for i in todo if not os.path.exists(parts[i])
                    or any(a * FPS < (i + 1) * SEG and b * FPS > i * SEG for a, b in spans)]
            stale = seg / f"s{nseg:04d}.mp4"
            if stale.exists():
                sys.exit(f"{stale} exists: the length changed since the last full render; render without --redo")
        else:
            for old in seg.glob("s[0-9][0-9][0-9][0-9].mp4"):
                old.unlink()
        jobs = [(i, i * SEG, min(total, (i + 1) * SEG), parts[i]) for i in todo]
        print(f"{len(jobs)} of {nseg} segments to render", flush=True)
        with ctx.Pool(n) as pool:
            for k, done in enumerate(pool.imap_unordered(encode_range, jobs, chunksize=1)):
                print(f"segment {os.path.basename(done)} done  ({k + 1}/{len(jobs)}, {time.time() - t0:.0f}s)", flush=True)
        out = args.out or str(BUILD / f"video_{args.version}.mp4")
    lst = seg / "list.txt"
    lst.write_text("".join(f"file '{p}'" + chr(10) for p in parts))
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "concat", "-safe", "0", "-i", str(lst), "-c", "copy",
                    out], check=True)
    print(f"video done in {time.time() - t0:.0f}s -> {out}")


if __name__ == "__main__":
    main()
