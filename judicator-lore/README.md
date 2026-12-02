# The Judicator: lore video

Builds `judicator_lore.mp4` (1920x1080, 30 fps) from painted stills and narration.

    python3 build.py

| Path | What goes there |
| --- | --- |
| `scenes.json` | Title, end card, style line, and per-scene narration, image prompt and camera move |
| `images/scene01.png` … `scene08.png` | One painted still per scene (png/jpg/webp, any size; cover-cropped to 16:9) |
| `audio/scene01.mp3` … `scene08.mp3` | One narration file per scene (mp3/wav/m4a/ogg/flac) |
| `music.mp3` | Optional. Looped under the narration at low volume; skipped if missing |
| `fonts/` | EB Garamond (subtitles, end card) and Cinzel (title), both SIL OFL |

Timeline: title card, eight scenes, end card, with a one-second crossfade at
every join. Each scene owns its narration length plus one second; the narration
starts when the fade-in completes and the second of silence after it is the
crossfade into the next scene.

Camera moves are `motion.from` / `motion.to` in `scenes.json`, each
`[zoom, x, y]` with x and y from 0 (left/top) to 1 (right/bottom).
Tunables (card lengths, music volume, subtitle colour) are at the top of `build.py`.
Needs `ffmpeg` with libass and Python 3.

## Regenerating assets

    python3 generate_images.py                  # stills via Pollinations (keyless, Sana model)
    python3 generate_voice.py --models DIR      # narration via Kokoro (local voice, bm_george)

Both read `scenes.json`. The voice script also writes `audio/sceneNN.cues.json`
(exact sentence timings), which `build.py` uses for subtitles when present.
To use your own art or voice instead, replace the files in `images/` or
`audio/` (delete the matching `.cues.json` if you replace audio) and rebuild.
