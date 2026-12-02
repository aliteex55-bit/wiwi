#!/usr/bin/env python3
"""Generate one still per scene from scenes.json with Pollinations (keyless).

    python3 generate_images.py                      # every scene -> images/sceneNN.png
    python3 generate_images.py --only scene06       # one scene
    python3 generate_images.py --seeds 1 2 3 --out candidates/   # explore seeds

The prompt sent is the scene's image_prompt followed by the style line.
Each scene's chosen seed lives in scenes.json ("seed"). The anonymous tier
serves the Sana model at 1024x576 and stamps its logo in the corner.
"""
import argparse
import json
import subprocess
import sys
import time
import urllib.parse
from pathlib import Path

ROOT = Path(__file__).resolve().parent
API = "https://image.pollinations.ai/prompt/"


def fetch(prompt, seed, dest):
    url = (API + urllib.parse.quote(prompt, safe="")
           + f"?width=1920&height=1080&seed={seed}&nologo=true")
    tmp = dest.with_suffix(".tmp.jpg")
    for attempt in range(6):
        r = subprocess.run(["curl", "-sS", "-m", "180", "-o", str(tmp),
                            "-w", "%{http_code} %{content_type}", url],
                           capture_output=True, text=True)
        if r.stdout.startswith("200 image/"):
            subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", str(tmp), str(dest)],
                           check=True)
            tmp.unlink()
            return True
        print(f"    retry {attempt + 1}: {r.stdout or r.stderr.strip()[:120]}", flush=True)
        time.sleep(10 * (attempt + 1))
    tmp.unlink(missing_ok=True)
    return False


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--only", nargs="*", help="scene ids to generate")
    ap.add_argument("--seeds", nargs="*", type=int, help="override seeds (writes id_seedN.png)")
    ap.add_argument("--out", type=Path, default=ROOT / "images")
    args = ap.parse_args()
    cfg = json.loads((ROOT / "scenes.json").read_text(encoding="utf-8"))
    args.out.mkdir(parents=True, exist_ok=True)
    failed = []
    for sc in cfg["scenes"]:
        if args.only and sc["id"] not in args.only:
            continue
        prompt = f"{sc['image_prompt'].rstrip('. ')}, {cfg['style_line']}"
        for seed in (args.seeds or [sc.get("seed", 1)]):
            name = f"{sc['id']}_seed{seed}.png" if args.seeds else f"{sc['id']}.png"
            print(f"  {name}", flush=True)
            if not fetch(prompt, seed, args.out / name):
                failed.append(name)
            time.sleep(3)
    if failed:
        sys.exit("Failed: " + ", ".join(failed))


if __name__ == "__main__":
    main()
