"""Assemble the page from its parts. `python3 tools/build.py` -> game/index.html (published) and test/*.html (local)."""
import pathlib, sys
root = pathlib.Path(__file__).resolve().parent.parent
src = root / 'src'
THREE = '<script src="https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js"></script>\n'
SKEL = ('<!doctype html><html><head><meta charset=utf8><meta name=viewport content="width=device-width,initial-scale=1,viewport-fit=cover">'
        '<style>:root{color-scheme:light;padding:env(safe-area-inset-top,0px) 0 env(safe-area-inset-bottom,0px)}body{margin:0;font:14px system-ui}img{max-width:100%}[hidden]{display:none!important}</style></head><body>')
def js(names):
    return ''.join((src / n).read_text() for n in names)
parts = ['a_core.js', 'b_world.js', 'c_rules.js', 'd1_core.js', 'd2_models.js', 'd3_view.js', 'e_live.js', 'f_ui.js', 'g_main.js']
if all((src / p).exists() for p in parts) and '--viewer' not in sys.argv:
    page = (src / 'head.html').read_text() + (src / 'body.html').read_text() + THREE + '<script>\n' + js(parts) + '</script>\n'
    (root / 'game' / 'index.html').write_text(page)
    (root / 'game' / 'test.html').write_text(SKEL + page + '</body></html>')
    (root / 'test' / 'game.js').write_text(js(parts))
    print('index.html', len(page))
# model viewer for looking at the 3D work in isolation
viewer = (root / 'tools' / 'viewer_tail.js')
if viewer.exists():
    body = '<style>html,body{height:100%;margin:0;background:#000}#sea{position:fixed;inset:0;width:100%;height:100%}</style><canvas id="sea"></canvas>'
    code = js(['a_core.js', 'd1_core.js', 'd2_models.js', 'd3_view.js']) + viewer.read_text()
    (root / 'game' / 'viewer.html').write_text(SKEL + body + THREE + '<script>\n' + code + '</script></body></html>')
    (root / 'test' / 'viewer.js').write_text(code)
    print('viewer.html')
