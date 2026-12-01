# Fiskarnas Planet

Two 3D sea games and the small web site that hosts them. The built site lives in `/docs` and is served by
GitHub Pages at https://aliteex55-bit.github.io/wiwi/docs/.

| Folder | What it is |
|---|---|
| `src/`, `tools/`, `game/` | The first game ("Ät och väx"): sources, asset tools, built page and images |
| `src2/`, `tools2/`, `brawl/`, `build2/` | The second game ("Skattbråket"): sources, build and test tools, packed models |
| `site_src/` | The web version's front page and `net.js`, the browser-to-browser room layer |
| `vendor/` | three.js r128, its GLTFLoader, cannon-es and PeerJS, as shipped with the site |

## Building

```
python3 tools2/build.py     # second game -> brawl/index.html (+ models.json)
python3 tools2/site.py      # both games + front page -> site/
cp -r site/. ../docs/       # what GitHub Pages serves
```

The first game's page (`game/index.html`) is built by `python3 tools/build.py` from `src/`.

`tools2/pack.mjs` is the script that turned the downloaded models into `brawl/models.bin`; it needs the original
model packages (the `pengcut-models-*` packages on npm, unpacked into `dl/`) and the npm packages
`@gltf-transform/core`, `@gltf-transform/extensions`, `@gltf-transform/functions` and `meshoptimizer` in `nm/`.

## Playing together

Everyone who opens the same link (same `?rum=` code) is in one room. `site_src/net.js` connects the browsers
directly (WebRTC through PeerJS and its free public meeting-point server); one browser holds the room and
passes messages along, and another takes over if it leaves. No server of our own and no accounts.

- First game: every player runs their own fish and tells the others where it is.
- Second game: the browser that holds the room (★ in the lobby) runs the whole sea; the others send their
  controls and draw what comes back. That tab has to stay open and visible for the round.

A live round starts from the lobby (the Live button). Everyone in the lobby presses Ready; when all of them
(at least two) are ready the round starts by itself after a short beat. People who have the page open but are
not in the lobby are listed apart and are never pulled into a round. In the second game the start is a
handshake: every screen builds the sea, reports in, and only then does the countdown begin on all of them.
A hidden tab loses its ready mark; a player who goes silent mid-round is replaced by a computer fish until
they are back.

## Tests

The live tests put each player in a browser of their own and need the built site on a local server:

```
(cd site && python3 -m http.server 8767 --bind 127.0.0.1) &
node tools2/sync_new.js             # second game: lobby, handshake, sync at three network qualities, 3 players, leavers
node tools2/sync_old.js             # first game: the same, plus device clocks that disagree by seconds
node tools2/real_sync.js skatt      # the real PeerJS library and server instead of the stand-in (also: klassisk)
BASE=https://aliteex55-bit.github.io/wiwi/docs/ node tools2/real_sync.js skatt     # against the hosted site
node tools2/solo_check.js           # solo play and the front page still work
node tools2/old_version.js          # a friend with an outdated copy of the page open
```

`tools2/bridge.js` is the stand-in network: it carries the room messages through the test process, so delay,
uneven delay (messages overtaking each other) and short freezes can be dialled in.

## Credits

All 3D models in the second game are free models by Polyfork (https://polyfork.dev), licence CC BY 4.0, reduced
for the web and in a few cases recoloured; the full list with links is in `build2/models.json` and in the game
under "Modeller & tack". Libraries: three.js, cannon-es and PeerJS (all MIT).
