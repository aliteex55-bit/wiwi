# cv-media

Images and audio for the CV page, served over GitHub Pages from this repo so a
session without access to the owner's computer can load them directly.

**Base URL:** `https://aliteex55-bit.github.io/wiwi/cv-media/`

```
artwork/covers/        10  release covers, 640x640
artwork/loversdale/     5  concept art
artwork/vehicle/        6  technical drawings
screens/vision/         7  Vision interface, concepts and mocap renders
screens/loversdale/    10  3D tool and Unreal captures
music/                  4  MP3, 192 kbps
```

Images: longest side at most 1600 px, JPG, under 400 KB each. Covers are
640x640, the largest Spotify's web player serves. Audio plays straight from
these URLs with an `<audio>` element.

`index.json` lists every file with its title, project, year and — for each
entry — what is verified and what was inferred. Read it before writing captions:
several titles are collection names, not the owner's own, and the vehicle
drawings' project is a guess.

Three things to keep straight when using these:

- `vision-concept-01` and `vision-concept-02` are AI-generated mockups, not
  screenshots. The other three Vision files are the real interface.
- The ten covers come from Spotify's image server. They are the owner's own
  releases, but who designed the artwork is not stated anywhere, and BELLA and
  PA TY are credited "VINI R, ARDIAN".
- One Loversdale poster is deliberately absent: it carries the text
  "nxtgn Vice City", and Vice City is a Rockstar Games trademark. It is kept in
  the private `cv-material` repo instead.

The long-form record, including everything left out and why, is `MANIFEST.md`
in the private repo `aliteex55-bit/cv-material`.

Nothing else in this repo was touched. This folder only adds files.
