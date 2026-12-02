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
import re
import subprocess
from pathlib import Path

import numpy as np
import soundfile as sf
from kokoro_onnx import Kokoro

ROOT = Path(__file__).resolve().parent
VOICE = "bm_lewis"     # British male, the deepest British voice in the model (~98 Hz)
SPEED = 0.70           # Kokoro speaking rate (1.0 = normal)
PAUSE = 1.0            # seconds of silence between sentences
PITCH = 0.89           # <1 lowers the voice; tempo is compensated so pace is unchanged


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--models", type=Path, required=True)
    ap.add_argument("--only", nargs="*")
    ap.add_argument("--voice", default=VOICE)
    ap.add_argument("--speed", type=float, default=SPEED)
    ap.add_argument("--pause", type=float, default=PAUSE)
    ap.add_argument("--pitch", type=float, default=PITCH)
    ap.add_argument("--out", type=Path, default=ROOT / "audio")
    args = ap.parse_args()
    cfg = json.loads((ROOT / "scenes.json").read_text(encoding="utf-8"))
    kokoro = Kokoro(str(args.models / "kokoro-v1.0.onnx"), str(args.models / "voices-v1.0.bin"))
    args.out.mkdir(parents=True, exist_ok=True)
    for sc in cfg["scenes"]:
        if args.only and sc["id"] not in args.only:
            continue
        # One sentence at a time, so the pauses between them can be long and
        # deliberate and the subtitle timing is exact.
        parts, cues, t, sr = [], [], 0.0, 24000
        sentences = [x.strip() for x in re.findall(r"[^.!?]+[.!?]+", sc["narration"])]
        for i, sentence in enumerate(sentences):
            samples, sr = kokoro.create(sentence, voice=args.voice, speed=args.speed,
                                        lang="en-gb")
            loud = np.flatnonzero(np.abs(samples) > 0.004)
            samples = samples[max(loud[0] - 400, 0):loud[-1] + 2400]
            cues.append({"start": round(t, 3), "end": round(t + len(samples) / sr, 3),
                         "text": sentence})
            parts.append(samples)
            t += len(samples) / sr
            if i < len(sentences) - 1:
                parts.append(np.zeros(int(args.pause * sr), dtype=samples.dtype))
                t += args.pause
        (args.out / f"{sc['id']}.cues.json").write_text(json.dumps(cues, indent=1))
        raw = args.out / f"{sc['id']}.raw.wav"
        sf.write(raw, np.concatenate(parts), sr)
        out = args.out / f"{sc['id']}.mp3"
        af = (f"asetrate={sr}*{args.pitch},aresample=48000,atempo={1 / args.pitch:.5f},"
              # weight in the chest, bite in the consonants, then heavy compression
              # and a touch of drive so quiet words hit as hard as loud ones
              "highpass=f=45,bass=g=5:f=110:w=0.7,equalizer=f=320:t=q:w=1.2:g=-2,"
              "equalizer=f=3200:t=q:w=1:g=3,"
              "acompressor=threshold=-24dB:ratio=5:attack=6:release=180:makeup=5,"
              "asoftclip=type=tanh:threshold=0.85,"
              "aecho=0.8:0.6:70|130|210:0.16|0.10|0.06,alimiter=limit=0.9")
        subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", str(raw), "-af", af,
                        "-c:a", "libmp3lame", "-b:a", "192k", str(out)], check=True)
        raw.unlink()
        d = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration",
                            "-of", "csv=p=0", str(out)], capture_output=True, text=True).stdout
        print(f"  {out.name}  {float(d):.2f}s", flush=True)


if __name__ == "__main__":
    main()
