# Peace Is Never a Free Gift: book Reel

Vertical video (1080×1920, 30 fps) advertising Aqeel Loabi's book *The Military History of the Kingdom of Sweden*,
built from the narration (`assets/narration.mp3`), four paintings and the book cover.

Two cuts are defined in `src/timeline.py`:

| version | length | use |
|---------|--------|-----|
| `full`  | 3:26   | the whole narration, uncut: the main video |
| `reel`  | 1:27   | optional short cut, under the 3-minute limit for recommendations to non-followers |

Everything is generated in code: the camera moves, maps, snow, captions and the music score.
No video editor is involved.

What gives the picture its depth:

- **Depth camera on every still** (`src/depthfx.py`): a depth map per image splits it into a foreground and a
  background plate; the camera drifts and pushes in, so near things slide against far ones. Snow falls behind
  the foreground and fog thickens with distance.
- **The book as a 3D object** (`src/book3d.py`): ray-traced in Blender with gold foil, a spine and page edges
  on a mirror floor. Four shots: it swings round to face us, towers from the floor, rises, and settles for
  the end card.
- **Cloth flag** (`src/flag3d.py`): a mass-spring cloth simulation with a fabric shader.
- **Relief map flight** (`src/map3d.py`, `src/vikings.py`, `src/gustavus.py`): the Viking journeys east and
  Gustavus Adolphus's German campaign, drawn over real terrain.
- **Motion layers on the stills** (`src/motion.py`): cinemagraph movement inside masks, drawn in the picture's own
  coordinates so it rides the depth camera. The river runs past the moored Rus boat (ripples travel over the mirror,
  the reflections stay and wobble) and the smoke over the street in Iraq rises and churns behind the palms. People,
  boats and trees in front are held still by "hold" masks. Effects: water ripples, flowing water, drifting clouds,
  smoke and steam (with an optional procedural plume), lamp and fire flicker with bloom, flags and cloth waving.
- **Finishing** (`src/finish.py`): tone curve, halation, film grain and dithering, the same on every frame.

## Pipeline

```sh
python3 src/genimages.py MODEL_DIR RealESRGAN_x2.pth   # AI stills (already committed in assets/images/modern, vikings)
python3 src/police_car.py ...                          # the Swedish police car (see its docstring; committed)
python3 src/depthfx.py build                           # depth maps for new stills (committed in assets/depth)
python3 src/motion_masks.py                            # masks of the motion layers (committed in assets/motion)
python3 src/book3d.py build BPY_DIR                    # 3D book shots, ~35 min on 4 cores (committed in assets/book3d)
python3 src/transcribe.py /path/to/whisper-small   # build/transcript.json (needs faster-whisper; already committed)
python3 src/align.py                                # build/words.json: script words with word timings (committed)
python3 src/audio.py reel                           # build/audio_reel.wav: voice, score, master at -14 LUFS
python3 src/check_mix.py reel                       # voice-over-music balance per 6 s
python3 src/render.py reel --workers 4              # build/video_reel.mp4 (silent), rendered in 8 s segments
python3 src/render.py reel --redo 40-52,80-84       # re-render only the segments that touch these seconds
python3 src/render.py reel --range 40 52            # a clip for review: build/clip_reel.mp4
python3 src/render.py reel --stills 12.5,48.6       # single frames to build/stills/ for review
python3 src/thumbnail.py output/reel_cover.jpg      # Reel cover image

# sound + delivery encode: the segments are near-lossless (the film grain makes them about 24 Mbit/s),
# the file for the phone is about 10 Mbit/s
ffmpeg -i build/video_reel.mp4 -i build/audio_reel.wav -map 0:v -map 1:a -c:v libx264 -preset slow -crf 21 \
       -tune film -profile:v high -level 4.2 -g 60 -bf 2 -pix_fmt yuv420p -colorspace bt709 -color_primaries bt709 \
       -color_trc bt709 -c:a aac -b:a 256k -ar 48000 -movflags +faststart -shortest output/reel.mp4
```

Requirements: Python 3 with numpy, scipy, Pillow, shapely, opencv-python-headless, numba; ffmpeg with libx264.
Only for rebuilding assets: torch + diffusers + transformers (stills, depth maps) and the `bpy` module (3D book).

## The Viking section

The narration says "their voyages eastward. From Sweden, toward Baghdad, and Constantinople." The picture
follows what the sources and the archaeology say about how that journey was made (Primary Chronicle;
Constantine VII, *De Administrando Imperio* ch. 9; Ibn Khordadbeh):

- No longships on the rivers: small clinker-built rowing boats, rowed by bareheaded men in wool tunics (the
  opening still). The sea crossing of the Baltic: the voyage map's ship, with one mast and one square sail (no
  generated picture of a sea-going Viking ship came out right). The sword: a one-handed Viking Age sword with
  one guard, a rounded pommel and a plain fullered blade.
- One trunk route: Birka, the Baltic, the Gulf of Finland, the Neva, Lake Ladoga (Aldeigjuborg), the Volkhov,
  Novgorod (Holmgarðr).
- Toward Baghdad: the Msta, a portage, then the Volga to the Caspian Sea by boat, and from its south-east shore
  by camel caravan. No boat reached Baghdad, so that leg is a dotted line with a camel.
- To Constantinople (Miklagarðr): the Lovat, two portages where the boats were hauled overland, the Dnieper
  past Kyiv (Kœnugarðr) and the rapids, then along the west coast of the Black Sea.
- The map has no modern borders or cities. Towns carry their Old Norse names with today's name underneath.

## Gustavus Adolphus and the real things shown

Under "the Lion of the North, Gustavus Adolphus, and his revolutionary campaigns across Europe" the film
draws his real German campaign on a relief map of 1630 (`src/gustavus.py`; the supplied painting of a
charge shows the Carolean army of about 1700, so it now carries Poltava instead). The fleet sails from
Älvsnabben in the Stockholm archipelago and lands on Usedom at Peenemünde (6 July 1630 N.S., 26 June O.S.,
about 13,000 men). The army crosses Usedom and the Stettin lagoon to Stettin, storms Frankfurt an der Oder
(April 1631), wins at Breitenfeld (17 September 1631), marches to Mainz on the Rhine (December 1631), crosses
the Lech at Rain (15 April 1632) and enters Munich (May 1632), then turns north to Lützen, where he fell in
victory on 16 November 1632 (6 November O.S.). Dates are New Style with the Swedish Old Style beside them.
The map has no modern borders; Mälaren is a lake and the Zuiderzee open sea, as in 1630. Only the larger
moves are drawn, and the roads between the named places are simplified.

Where the narration names modern hardware, the film shows the real thing, from public-domain photographs:
a Swedish JAS 39 Gripen with its Czech wingman, and the Visby-class stealth corvette HSwMS Karlstad (see the
credits). A 3D model of the Visby class (`src/visby3d.py`, Blender) was built first and replaced by the
photograph, which looks more real; the script is kept.

## Motion in the stills

Many stills carry cinemagraph motion (`src/motion.py`; per-scene `animate=[...]` in `src/timeline.py`; masks in
`assets/motion/`, rebuilt from recipes by `src/motion_masks.py`). Water flows and ripples, smoke and mist drift,
steam rises, fires and lamps flicker, clouds roll and the charge painting's flag waves. Only the masked region
moves: people, faces, boats, ships and buildings are held exactly still. Motion is drawn in picture space
through the depth camera's sampling maps, so it stays locked to the parallax.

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
- `src/motion.py`, `src/motion_masks.py`: motion layers on the stills (water, smoke, clouds, flames, cloth) and the
  recipes their masks are rebuilt from
- `src/depthfx.py`, `src/book3d.py`, `src/flag3d.py`, `src/map3d.py`, `src/vikings.py`, `src/lower3.py`,
  `src/finish.py`: depth camera, 3D book, cloth flag, relief map, Viking voyage, lower-third labels, finishing
- `src/render.py`: frame compositor; it pipes raw frames into ffmpeg from parallel workers
- `src/genimages.py`: one image per narration line it illustrates (SDXL on CPU in bfloat16, then 2× upscale)
- `src/inpaint.py`: repairs of single faults in those images (inpainting, colour transfer, cloning)
- `src/gustavus.py`: Gustavus Adolphus's campaign of 1630-32 on the 1630 relief map
- `src/visby3d.py`: a Blender model of the Visby-class corvette (not used in the film; see above)
- `src/police_car.py`: the police car with the real Swedish livery (Battenburg blocks, POLIS, blue light bar)
- `src/devtools.py`: stills and clips at given times, for review
- `src/audio.py`: voice edit and parallel compression, synthesized score (pads, drums, hits, wind, reverb),
  ducking, loudness and limiter

## Asset credits

- Fonts: Cinzel, Cormorant and EB Garamond, all under the SIL Open Font License (`assets/fonts/OFL.txt`)
- Map data: [Natural Earth](https://www.naturalearthdata.com/), public domain. Crimea is drawn as part of Ukraine.
- Paintings, book cover and narration: supplied by the author. In three of the paintings (charge, Poltava, the
  women at home) faces and hands that the image generator had melted or fused were repainted with SDXL
  inpainting (`src/inpaint.py`, every fix listed in `src/repairs/<name>.py`), and the modern steel stockpot in
  the women's painting became a cast-iron pot of the period. The untouched originals are kept in
  `assets/images/original/`.
- Gustav Vasa (`assets/images/vasa_mora_sandberg.jpg`): Johan Gustaf Sandberg, *Gustav Vasa addressing the men of
  Dalarna in Mora* (1836), Nationalmuseum, Stockholm, from its public-domain reproduction on Wikimedia Commons
  (the painter died in 1854). Trimmed at the edges, otherwise unchanged.
- Gripen (`assets/images/gripen_ramstein_flag_2026.jpg`): a Swedish JAS 39 Gripen and a Czech JAS 39C over Finland
  during exercise Ramstein Flag, 16 June 2026. U.S. Air National Guard photo by Senior Airman Annaliese Billings,
  123rd Airlift Wing, via DVIDS (image 9762015), public domain. The appearance of U.S. Department of Defense (DoD)
  visual information does not imply or constitute DoD endorsement.
- Visby-class corvette (`assets/images/visby_karlstad_baltops_2020.jpg`): the Swedish stealth corvette HSwMS
  Karlstad (K35) and the Danish HDMS Esbern Snare (L17) in the Baltic Sea during exercise BALTOPS 2020,
  15 June 2020. U.S. Navy photo by Mass Communication Specialist 2nd Class Damon Grosvenor, via DVIDS
  (image 6242250), public domain; re-saved, otherwise unchanged. The same DoD non-endorsement notice applies.
- Modern-day and Viking Age images (`assets/images/modern/`, `assets/images/vikings/`): generated for this video
  by `src/genimages.py` with
  [RealVisXL V5.0 Lightning](https://huggingface.co/SG161222/RealVisXL_V5.0_Lightning) (CreativeML Open RAIL++-M)
  and upscaled with [Real-ESRGAN](https://github.com/xinntao/Real-ESRGAN) (BSD-3-Clause).
  Each prompt in the script illustrates one line of the narration. Every real object shown in them (ships,
  swords, buildings, vehicles) was checked against what it really looks like; pictures that failed were made
  again or repaired with `src/inpaint.py` (SDXL inpainting, colour transfer and cloning, each fix listed there
  or in `src/repairs/`). Faces, hands and bodies were audited in every picture and repaired where they did not
  look like real people's; each repaired still keeps its unrepaired base as `<name>_base.jpg`.
- Depth maps (`assets/depth/`): [Depth Anything V2 Small](https://huggingface.co/depth-anything/Depth-Anything-V2-Small-hf)
  (Apache-2.0).
- Motion masks (`assets/motion/`): drawn from recipes in `src/motion_masks.py` (polygons, colour and depth thresholds)
  and, for the boat, its rowers and oars and for the palms, [Segment Anything](https://huggingface.co/facebook/sam-vit-base)
  (`facebook/sam-vit-base`, Apache-2.0) from point prompts.
- Terrain of the relief map (`assets/geo/gmted2010_2arcmin.png`): GMTED2010, U.S. Geological Survey, public domain.
- 3D book (`assets/book3d/`): rendered for this video with [Blender](https://www.blender.org/) Cycles from the
  supplied cover. The spine is a mock-up in the cover's colours; the printed book's spine may differ.
