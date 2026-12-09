# Peace Is Never a Free Gift: book Reel

Vertical video (1080×1920, 30 fps) advertising Aqeel Loabi's book *The Military History of the Kingdom of Sweden*,
built from the narration (`assets/narration.mp3`), four paintings and the book cover.

Two cuts are defined in `src/timeline.py`:

| version | length | use |
|---------|--------|-----|
| `full`  | 3:26   | the whole narration, uncut: the main video |
| `reel`  | 1:27   | optional short cut, under the 3-minute limit for recommendations to non-followers |

Everything is generated in code: the Ken Burns moves, maps, snow, captions and the music score.
No video editor is involved.

## Pipeline

```sh
python3 src/genimages.py MODEL_DIR RealESRGAN_x2.pth   # modern-day images (already committed in assets/images/modern)
python3 src/transcribe.py /path/to/whisper-small   # build/transcript.json (needs faster-whisper; already committed)
python3 src/align.py                                # build/words.json: script words with word timings (committed)
python3 src/audio.py reel                           # build/audio_reel.wav: voice, score, master at -14 LUFS
python3 src/check_mix.py reel                       # voice-over-music balance per 6 s
python3 src/render.py reel --workers 4              # build/video_reel.mp4 (silent)
python3 src/render.py reel --stills 12.5,48.6       # single frames to build/stills/ for review
python3 src/thumbnail.py output/reel_cover.jpg      # Reel cover image

ffmpeg -i build/video_reel.mp4 -i build/audio_reel.wav -map 0:v -map 1:a -c:v copy \
       -c:a aac -b:a 256k -ar 48000 -movflags +faststart -shortest output/reel.mp4
```

Requirements: Python 3 with numpy, scipy, Pillow, shapely; ffmpeg with libx264.

## Narration takes and design time

The edit was authored against the first narration take (`assets/narration_v1.mp3`, word timings in
`build/words_v1.json`). Every time written in `src/timeline.py` is in that take's "design time".
The current take (`assets/narration.mp3`, `build/words.json`) reads the same 400 words, so word *i*
of one take is word *i* of the other. `timeline.Warp` maps design time to output time through
every word's start and end, smoothed over about 0.25 s so motion changes speed gently.

- Scenes, titles and flashes are evaluated at design time (`warp.inv(T)`); captions, snow, fog and
  embers run in output time, so their motion stays even. Music cues are moved to output time.
- The reel's cut points are found again in the current take (`timeline.cut_points`): the same words,
  with the old lead-in and tail where the new pauses allow, snapped to silence.
- A new take only needs `transcribe.py` and `align.py`; nothing in the timeline is rewritten.

The voice chain (`audio.voice_track`) cuts the take to the version's edit, removes rumble below
60 Hz and applies parallel ("New York") compression. A copy, high-passed and squeezed by an 8:1
compressor (3 ms attack, 90 ms release, about 11 dB of gain reduction), is blended 4 dB under the
dry voice. This lifts word tails and soft syllables while the dry path keeps the attacks. On the
current take it cuts the loudness range from 8.1 to 6.3 LU.

## Files

- `src/timeline.py`: both cuts: voice segments, scenes, titles, weather, flashes and music cues
- `src/scenes.py`, `src/maps.py`, `src/fx.py`, `src/overlays.py`, `src/captions.py`: the visual layers
- `src/render.py`: frame compositor; it pipes raw frames into ffmpeg from parallel workers
- `src/genimages.py`: one image per modern-day narration line (SDXL on CPU in bfloat16, then 2× upscale)
- `src/audio.py`: voice edit and parallel compression, synthesized score (pads, drums, hits, wind, reverb),
  ducking, loudness and limiter

## Asset credits

- Fonts: Cinzel, Cormorant and EB Garamond, all under the SIL Open Font License (`assets/fonts/OFL.txt`)
- Map data: [Natural Earth](https://www.naturalearthdata.com/), public domain. Crimea is drawn as part of Ukraine.
- Paintings, book cover and narration: supplied by the author
- Modern-day images (`assets/images/modern/`): generated for this video by `src/genimages.py` with
  [RealVisXL V5.0 Lightning](https://huggingface.co/SG161222/RealVisXL_V5.0_Lightning) (CreativeML Open RAIL++-M)
  and upscaled with [Real-ESRGAN](https://github.com/xinntao/Real-ESRGAN) (BSD-3-Clause).
  Each prompt in the script illustrates one line of the narration.
