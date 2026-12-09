"""Development helpers: render stills or a short clip of a version with scenes/overlays swapped in,
without editing src/timeline.py.

    import devtools
    def patch(V):                       # V is a timeline.Version; change V.scenes / V.overlays in place
        V.scenes[3] = MyScene(V.scenes[3].t0, fin=0.9)
        V.scenes[3].t1 = V.scenes[4].t0
    devtools.stills("full", [21.5, 23.0], "/tmp/out", patch)        # OUTPUT seconds -> /tmp/out/full_0021.50.jpg
    devtools.clip("full", 21.0, 24.0, "/tmp/out/clip.mp4", patch)   # short silent clip, one process

Times given to stills()/clip() are OUTPUT seconds (the finished video). Scenes are authored in DESIGN time;
convert with devtools.design_to_output("full", t) and devtools.output_to_design("full", T).
"""
import os
import subprocess
import sys

sys.path.insert(0, os.path.dirname(__file__))
from common import FPS, H, W  # noqa: E402

_V = {}


def version(name, patch=None):
    import timeline
    V = timeline.VERSIONS[name]()
    if patch:
        patch(V)
    return V


def _warp(name):
    if name not in _V:
        _V[name] = version(name)
    return _V[name].warp


def design_to_output(name, t):
    return float(_warp(name).fwd(t))


def output_to_design(name, T):
    return float(_warp(name).inv(T))


def _setup(name, patch):
    import render
    import scenes
    render.V = version(name, patch)
    scenes.preload()
    return render


def stills(name, times, out_dir, patch=None, quality=92):
    os.makedirs(out_dir, exist_ok=True)
    render = _setup(name, patch)
    paths = []
    for T in times:
        p = os.path.join(out_dir, f"{name}_{T:07.2f}.jpg")
        render.render_frame(float(T)).save(p, quality=quality)
        paths.append(p)
    return paths


def clip(name, a, b, out_path, patch=None, crf=20):
    render = _setup(name, patch)
    cmd = ["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-r", str(FPS),
           "-i", "-", "-c:v", "libx264", "-preset", "veryfast", "-crf", str(crf), "-pix_fmt", "yuv420p", out_path]
    p = subprocess.Popen(cmd, stdin=subprocess.PIPE)
    for f in range(int(round(a * FPS)), int(round(b * FPS))):
        p.stdin.write(render.render_frame(f / FPS).tobytes())
    p.stdin.close()
    p.wait()
    return out_path
