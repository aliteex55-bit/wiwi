#!/usr/bin/env python3
"""Assemble the Judicator lore video from scenes.json, images/ and audio/.

    python3 build.py                 # full build -> judicator_lore.mp4
    python3 build.py --project DIR   # build a different project folder

Inputs (per scene id in scenes.json, e.g. scene01):
    images/scene01.png|jpg|webp     painted still, any size (cover-cropped to 16:9)
    audio/scene01.mp3|wav|m4a|ogg   narration
    music.mp3                       optional, looped quietly under the narration

Timeline
    title card | scene 1 | ... | scene 8 | end card, 1 s crossfade at every join.
    Each scene owns (narration + 1 s) of the timeline. Its narration starts the
    moment the fade-in completes, and the 1 s of silence that follows is the
    crossfade into the next scene.
"""
import argparse
import hashlib
import json
import re
import subprocess
import sys
from pathlib import Path

W, H, FPS = 1920, 1080, 30
XFADE = 1.0          # seconds of crossfade between every pair of clips
SILENCE = 1.0        # seconds of silence after each narration
TITLE_LEN = 5.0      # title card length, including its crossfade out
END_LEN = 8.0        # end card length, including crossfade in and fade to black
SUPERSAMPLE = 3      # stills are upscaled this much before zoompan (kills jitter)
MUSIC_VOLUME = 0.14  # music level under the narration (1.0 = unchanged)
PALE = "D9D3C7"      # pale parchment text colour (RRGGBB)

IMAGE_EXT = (".png", ".jpg", ".jpeg", ".webp")
AUDIO_EXT = (".mp3", ".wav", ".m4a", ".ogg", ".flac")


def run(cmd, **kw):
    r = subprocess.run([str(c) for c in cmd], capture_output=True, text=True, **kw)
    if r.returncode != 0:
        sys.exit(f"\nCommand failed: {' '.join(str(c) for c in cmd)}\n{r.stderr[-3000:]}")
    return r


def find(folder, stem, exts):
    for e in exts:
        p = folder / f"{stem}{e}"
        if p.exists():
            return p
    return None


def duration(path):
    out = run(["ffprobe", "-v", "error", "-show_entries", "format=duration",
               "-of", "csv=p=0", path]).stdout.strip()
    return float(out)


def snap(t):
    """Round a time up to a whole frame."""
    return -(-round(t * FPS, 6) // 1) / FPS


# ---------------------------------------------------------------- subtitles --

def split_narration(text, max_len=84):
    """Sentences, with long ones broken at a comma or colon near the middle."""
    out = []
    for s in re.findall(r"[^.!?]+[.!?]+", text):
        s = s.strip()
        while len(s) > max_len:
            cuts = [m.end() for m in re.finditer(r"[,:;] ", s)]
            cuts = [c for c in cuts if 20 < c < len(s) - 20]
            if not cuts:
                break
            c = min(cuts, key=lambda c: abs(c - len(s) / 2))
            out.append(s[:c].strip())
            s = s[c:].strip()
        out.append(s)
    return out


def silences(path):
    """Midpoints of the pauses inside a narration file."""
    r = subprocess.run(["ffmpeg", "-hide_banner", "-i", str(path), "-af",
                        "silencedetect=noise=-34dB:d=0.22", "-f", "null", "-"],
                       capture_output=True, text=True)
    starts = [float(x) for x in re.findall(r"silence_start: ([\d.]+)", r.stderr)]
    ends = [float(x) for x in re.findall(r"silence_end: ([\d.]+)", r.stderr)]
    return [(s + e) / 2 for s, e in zip(starts, ends)]


def voice_gain(path, target_i=-17.0, max_tp=-1.5):
    """dB of plain gain that brings a narration to the target loudness without
    clipping, so every scene's voice sits at the same level."""
    r = subprocess.run(["ffmpeg", "-hide_banner", "-i", str(path), "-af",
                        "loudnorm=print_format=json", "-f", "null", "-"],
                       capture_output=True, text=True)
    try:
        m = json.loads(r.stderr[r.stderr.rindex("{"):r.stderr.rindex("}") + 1])
        i, tp = float(m["input_i"]), float(m["input_tp"])
        gain = min(target_i - i, max_tp - tp)
        return gain if abs(gain) < 30 else 0.0
    except (ValueError, KeyError):
        return 0.0


def cue_times(chunks, audio, dur):
    """Spread chunks over the narration by length, then snap each boundary to
    the nearest real pause in the audio so cues change when the voice does."""
    weights = [len(c) + 12 for c in chunks]       # +12 ~ the pause after a clause
    total = sum(weights)
    bounds, acc = [], 0
    for w in weights[:-1]:
        acc += w
        bounds.append(dur * acc / total)
    pauses = [p for p in silences(audio) if 0.3 < p < dur - 0.3]
    snapped, last = [], 0.0
    for b in bounds:
        near = [p for p in pauses if abs(p - b) < 1.5 and p > last + 0.6]
        if near:
            b = min(near, key=lambda p: abs(p - b))
            pauses.remove(b)
        b = max(b, last + 0.6)
        snapped.append(b)
        last = b
    edges = [0.0] + snapped + [dur]
    return list(zip(edges[:-1], edges[1:]))


def ass_time(t):
    t = max(t, 0)
    cs = int(round(t * 100))
    return f"{cs // 360000}:{cs // 6000 % 60:02d}:{cs // 100 % 60:02d}.{cs % 100:02d}"


def ass_colour(rgb, alpha="00"):
    return f"&H{alpha}{rgb[4:6]}{rgb[2:4]}{rgb[0:2]}"


def write_ass(path, cfg, timeline, total):
    pale = ass_colour(PALE)
    head = f"""[Script Info]
ScriptType: v4.00+
PlayResX: {W}
PlayResY: {H}
WrapStyle: 0
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Sub,EB Garamond,40,{pale},{pale},&H00000000,&H96000000,0,0,0,0,100,100,0.6,0,1,2,1.5,2,330,330,58,1
Style: Title,Cinzel,112,{pale},{pale},&H00000000,&H00000000,0,0,0,0,100,100,26,0,1,0,0,5,60,60,0,1
Style: End,EB Garamond,58,{pale},{pale},&H00000000,&H00000000,0,-1,0,0,100,100,2,0,1,0,0,5,200,200,0,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
"""
    ev = []
    ev.append(f"Dialogue: 0,{ass_time(0.6)},{ass_time(TITLE_LEN - XFADE + 0.2)},Title,,0,0,0,,"
              f"{{\\fad(1400,900)}}{cfg['title']}")
    for sc in timeline:
        for (a, b), text in zip(sc["cues"], sc["chunks"]):
            ev.append(f"Dialogue: 0,{ass_time(sc['voice_at'] + a)},{ass_time(sc['voice_at'] + b)},"
                      f"Sub,,0,0,0,,{{\\fad(180,180)}}{text}")
    end_start = total - END_LEN + XFADE
    ev.append(f"Dialogue: 0,{ass_time(end_start + 0.4)},{ass_time(total - 1.2)},End,,0,0,0,,"
              f"{{\\fad(1500,1500)}}{cfg['end_card']}")
    path.write_text(head + "\n".join(ev) + "\n", encoding="utf-8")


# -------------------------------------------------------------------- clips --

def render_scene_clip(image, out, length, motion):
    """One still -> a slow pan/zoom clip of exactly `length` seconds."""
    n = round(length * FPS)
    key = hashlib.sha1(json.dumps([str(image), image.stat().st_mtime_ns, image.stat().st_size,
                                   n, motion, SUPERSAMPLE]).encode()).hexdigest()
    stamp = out.with_suffix(".key")
    if out.exists() and stamp.exists() and stamp.read_text() == key:
        return
    (z0, x0, y0), (z1, x1, y1) = motion["from"], motion["to"]
    p = f"(on/{max(n - 1, 1)})"
    bw, bh = W * SUPERSAMPLE, H * SUPERSAMPLE
    vf = (f"scale={bw}:{bh}:force_original_aspect_ratio=increase:flags=lanczos,"
          f"crop={bw}:{bh},setsar=1,"
          f"zoompan=z='{z0}+({z1}-{z0})*{p}'"
          f":x='(iw-iw/zoom)*({x0}+({x1}-{x0})*{p})'"
          f":y='(ih-ih/zoom)*({y0}+({y1}-{y0})*{p})'"
          f":d={n}:s={W}x{H}:fps={FPS},format=yuv420p")
    run(["ffmpeg", "-y", "-hide_banner", "-loglevel", "error", "-i", image, "-vf", vf,
         "-frames:v", n, "-c:v", "libx264", "-preset", "veryfast", "-crf", "12",
         "-r", FPS, out])
    stamp.write_text(key)


def render_black_clip(out, length):
    run(["ffmpeg", "-y", "-hide_banner", "-loglevel", "error", "-f", "lavfi",
         "-i", f"color=c=black:s={W}x{H}:r={FPS}:d={length}", "-frames:v", round(length * FPS),
         "-c:v", "libx264", "-preset", "veryfast", "-crf", "12", "-pix_fmt", "yuv420p", out])


# --------------------------------------------------------------------- main --

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--project", default=Path(__file__).resolve().parent, type=Path)
    args = ap.parse_args()
    root = args.project.resolve()
    fonts = Path(__file__).resolve().parent / "fonts"
    cfg = json.loads((root / "scenes.json").read_text(encoding="utf-8"))
    work = root / "build"
    work.mkdir(exist_ok=True)

    missing = []
    for sc in cfg["scenes"]:
        sc["image"] = find(root / "images", sc["id"], IMAGE_EXT)
        sc["audio"] = find(root / "audio", sc["id"], AUDIO_EXT)
        if not sc["image"]:
            missing.append(f"images/{sc['id']}.png")
        if not sc["audio"]:
            missing.append(f"audio/{sc['id']}.mp3")
    if missing:
        sys.exit("Missing inputs:\n  " + "\n  ".join(missing))

    # Timeline: every clip overlaps its neighbour by XFADE.
    clips, t = [], 0.0
    title = work / "title.mp4"
    render_black_clip(title, TITLE_LEN)
    clips.append((title, TITLE_LEN, t))
    t += TITLE_LEN - XFADE
    timeline = []
    for sc in cfg["scenes"]:
        d = duration(sc["audio"])
        length = snap(XFADE + d + SILENCE)            # fade-in + narration + silence
        clip = work / f"{sc['id']}.mp4"
        print(f"  {sc['id']}: narration {d:6.2f}s  clip {length:6.2f}s  starts {t:7.2f}s", flush=True)
        render_scene_clip(sc["image"], clip, length, sc["motion"])
        cue_file = sc["audio"].with_name(sc["id"] + ".cues.json")
        if cue_file.exists():      # exact sentence timings written by the voice generator
            chunks, cues = [], []
            for c in json.loads(cue_file.read_text()):
                sub = split_narration(c["text"])
                edges, acc = [c["start"]], 0
                for part in sub:
                    acc += len(part)
                    edges.append(c["start"] + (c["end"] - c["start"]) * acc / sum(map(len, sub)))
                chunks += sub
                cues += list(zip(edges[:-1], edges[1:]))
            # hold each line through the pause that follows it
            cues = [(a, min(b + 0.5, nxt[0] if nxt else d))
                    for (a, b), nxt in zip(cues, cues[1:] + [None])]
        else:
            chunks = split_narration(sc["narration"])
            cues = cue_times(chunks, sc["audio"], d)
        timeline.append({"id": sc["id"], "audio": sc["audio"], "voice_at": t + XFADE,
                         "duration": d, "chunks": chunks, "cues": cues})
        clips.append((clip, length, t))
        t += length - XFADE
    end = work / "end.mp4"
    render_black_clip(end, END_LEN)
    clips.append((end, END_LEN, t))
    total = t + END_LEN

    write_ass(work / "subs.ass", cfg, timeline, total)
    (work / "timeline.json").write_text(json.dumps(
        {"total": total, "scenes": [{k: (str(v) if isinstance(v, Path) else v)
                                      for k, v in s.items()} for s in timeline]}, indent=2))

    # Final pass: crossfade chain + subtitles, narration placed on the timeline.
    cmd = ["ffmpeg", "-y", "-hide_banner", "-loglevel", "error", "-stats"]
    for clip, _, _ in clips:
        cmd += ["-i", clip]
    for sc in timeline:
        cmd += ["-i", sc["audio"]]
    music = root / "music.mp3"
    has_music = music.exists()
    if has_music:
        cmd += ["-stream_loop", "-1", "-i", music]

    fc, prev = [], "[0:v]"
    for i in range(1, len(clips)):
        out = f"[x{i}]"
        fc.append(f"{prev}[{i}:v]xfade=transition=fade:duration={XFADE}:offset={clips[i][2]:.6f}{out}")
        prev = out
    fc.append(f"{prev}ass=subs.ass:fontsdir='{fonts}',"
              f"fade=t=out:st={total - 1.0:.3f}:d=1.0,format=yuv420p[v]")

    n0 = len(clips)
    for j, sc in enumerate(timeline):
        ms = round(sc["voice_at"] * 1000)
        fc.append(f"[{n0 + j}:a]volume={voice_gain(sc['audio']):.2f}dB,aresample=48000,"
                  f"aformat=channel_layouts=stereo,adelay={ms}:all=1[n{j}]")
    fc.append("".join(f"[n{j}]" for j in range(len(timeline)))
              + f"amix=inputs={len(timeline)}:normalize=0:dropout_transition=0[voice]")
    if has_music:
        fc.append(f"[{n0 + len(timeline)}:a]aresample=48000,aformat=channel_layouts=stereo,"
                  f"volume={MUSIC_VOLUME},afade=t=in:d=2.5,"
                  f"afade=t=out:st={total - 4:.3f}:d=4,atrim=0:{total:.3f}[music]")
        fc.append(f"[voice][music]amix=inputs=2:normalize=0:dropout_transition=0,apad=whole_dur={total:.3f}[a]")
    else:
        fc.append(f"[voice]apad=whole_dur={total:.3f}[a]")

    out = root / cfg.get("output", "judicator_lore.mp4")
    cmd += ["-filter_complex", ";".join(fc), "-map", "[v]", "-map", "[a]",
            "-t", f"{total:.6f}", "-r", FPS,
            "-c:v", "libx264", "-preset", "medium", "-crf", "18", "-pix_fmt", "yuv420p",
            "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-movflags", "+faststart", out]
    print(f"  assembling {total:.1f}s ({'with' if has_music else 'no'} music.mp3) ...", flush=True)
    r = subprocess.run([str(c) for c in cmd], cwd=work)
    if r.returncode != 0:
        sys.exit("final assembly failed")
    print(f"\nDone: {out}  ({duration(out):.2f}s)")


if __name__ == "__main__":
    main()
