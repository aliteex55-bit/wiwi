"""Word-level transcript of the narration with faster-whisper (Whisper small, int8).

Usage: python3 src/transcribe.py MODEL_DIR   -> build/transcript.json
The result is only used for timings; align.py keeps the script's own spelling.
"""
import json
import subprocess
import sys
import time
from pathlib import Path

import numpy as np
from faster_whisper import WhisperModel

ROOT = Path(__file__).resolve().parent.parent
AUDIO = ROOT / "assets" / "narration.mp3"
PROMPT = ("The Military History of the Kingdom of Sweden. Aqeel Loabi. Gustav Vasa, Gustavus Adolphus, "
          "Charles the Tenth Gustav, Poltava, Folkhemmet, NATO.")


def main(model_dir):
    t = time.time()
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", str(AUDIO), "-ac", "1", "-ar", "16000", "-f", "f32le", "-"],
                         capture_output=True, check=True).stdout
    audio = np.frombuffer(raw, dtype=np.float32)
    model = WhisperModel(model_dir, device="cpu", compute_type="int8", cpu_threads=4)
    segs, _ = model.transcribe(audio, language="en", word_timestamps=True, initial_prompt=PROMPT, vad_filter=False,
                               beam_size=5, condition_on_previous_text=False)
    out = []
    for s in segs:
        out.append({"start": s.start, "end": s.end, "text": s.text,
                    "words": [{"w": w.word, "s": w.start, "e": w.end, "p": w.probability} for w in s.words]})
        print(f"[{s.start:7.2f}-{s.end:7.2f}] {s.text}", flush=True)
    (ROOT / "build").mkdir(exist_ok=True)
    json.dump(out, open(ROOT / "build" / "transcript.json", "w"), indent=1)
    print("done", round(time.time() - t, 1), "s")


if __name__ == "__main__":
    main(sys.argv[1])
