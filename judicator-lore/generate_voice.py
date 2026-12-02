#!/usr/bin/env python3
"""Generate one narration file per scene with Kokoro, a local neural voice.

    pip install kokoro-onnx soundfile
    python3 generate_voice.py --models DIR      # DIR holds kokoro-v1.0.onnx + voices-v1.0.bin
    python3 generate_voice.py --models DIR --only scene03

Model files: github.com/thewh1teagle/kokoro-onnx/releases (model-files-v1.0).
The voice is slowed and pitched down slightly with ffmpeg for a graver read.
"""
import argparse
import json
import subprocess
from pathlib import Path

import soundfile as sf
from kokoro_onnx import Kokoro

ROOT = Path(__file__).resolve().parent
VOICE = "bm_george"    # British, older male
SPEED = 0.82           # Kokoro speaking rate (1.0 = normal)
PITCH = 0.94           # <1 lowers the voice; tempo is compensated so pace is unchanged


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--models", type=Path, required=True)
    ap.add_argument("--only", nargs="*")
    ap.add_argument("--voice", default=VOICE)
    ap.add_argument("--speed", type=float, default=SPEED)
    ap.add_argument("--pitch", type=float, default=PITCH)
    ap.add_argument("--out", type=Path, default=ROOT / "audio")
    args = ap.parse_args()
    cfg = json.loads((ROOT / "scenes.json").read_text(encoding="utf-8"))
    kokoro = Kokoro(str(args.models / "kokoro-v1.0.onnx"), str(args.models / "voices-v1.0.bin"))
    args.out.mkdir(parents=True, exist_ok=True)
    for sc in cfg["scenes"]:
        if args.only and sc["id"] not in args.only:
            continue
        samples, sr = kokoro.create(sc["narration"], voice=args.voice, speed=args.speed,
                                    lang="en-gb")
        raw = args.out / f"{sc['id']}.raw.wav"
        sf.write(raw, samples, sr)
        out = args.out / f"{sc['id']}.mp3"
        af = (f"asetrate={sr}*{args.pitch},aresample=48000,atempo={1 / args.pitch:.5f},"
              "silenceremove=start_periods=1:start_threshold=-50dB,"
              "areverse,silenceremove=start_periods=1:start_threshold=-50dB,areverse,"
              "highpass=f=60,equalizer=f=140:t=q:w=1:g=3,"
              "aecho=0.8:0.5:60|110:0.10|0.06")
        subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", str(raw), "-af", af,
                        "-c:a", "libmp3lame", "-b:a", "192k", str(out)], check=True)
        raw.unlink()
        d = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration",
                            "-of", "csv=p=0", str(out)], capture_output=True, text=True).stdout
        print(f"  {out.name}  {float(d):.2f}s", flush=True)


if __name__ == "__main__":
    main()
