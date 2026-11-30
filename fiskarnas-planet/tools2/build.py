"""Assemble the brawl page. `python3 tools2/build.py [--demo]` -> brawl/index.html (published) and brawl/test.html (local)."""
import pathlib, sys, json
root = pathlib.Path(__file__).resolve().parent.parent
src = root / 'src2'
out = root / 'brawl'
THREE = '<script src="https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js"></script>\n'
SKEL = ('<!doctype html><html><head><meta charset=utf8><meta name=viewport content="width=device-width,initial-scale=1,viewport-fit=cover">'
        '<style>:root{color-scheme:light;padding:env(safe-area-inset-top,0px) 0 env(safe-area-inset-bottom,0px)}body{margin:0;font:14px system-ui}img{max-width:100%}[hidden]{display:none!important}</style></head><body>')
demo = '--demo' in sys.argv
models = json.loads((root / 'build2' / 'models.json').read_text())
# the page only needs offsets, sizes and the credits
idx = {k: {'o': v['o'], 'n': v['n'], 'min': v['min'], 'max': v['max']} for k, v in models['index'].items()}
mjs = 'const MODELS = ' + json.dumps({'index': idx, 'credits': models['credits']}, separators=(',', ':'), ensure_ascii=False) + ';\n'
def js(names):
    return ''.join((src / n).read_text() for n in names)
parts = ['b_world.js', 'c_game.js', 'd_view.js'] + (['demo_main.js'] if demo else ['e_net.js', 'f_ui.js', 'g_main.js'])
vendor = (root / 'vendor' / 'GLTFLoader.js').read_text() if False else None
gl = (root / 'vendor' / 'GLTFLoader.min.js')
glt = gl.read_text() if gl.exists() else (root / 'vendor' / 'GLTFLoader.js').read_text()
cannon = (root / 'vendor' / 'cannon.min.js').read_text()
code = (src / 'a_core.js').read_text() + mjs + js(parts)
head = (src / ('demo_head.html' if demo else 'head.html')).read_text()
body = (src / ('demo_body.html' if demo else 'body.html')).read_text()
import base64 as _b64
(out / 'models.json').write_text('{"v":1,"b64":"' + _b64.b64encode((out / 'models.bin').read_bytes()).decode() + '"}')
embed = ''
if '--inline' in sys.argv:     # carry the models inside the page itself: nothing else to fetch, nothing the host can refuse
    import base64
    embed = '<script>\nwindow.MODELS_B64="' + base64.b64encode((out / 'models.bin').read_bytes()).decode() + '";\n</script>\n'
page = head + body + THREE + '<script>\n' + glt + '\n</script>\n<script>\n' + cannon + '\n</script>\n' + embed + '<script>\n' + code + '</script>\n'
name = 'demo' if demo else 'index'
(out / (name + '.html')).write_text(page)
(out / ('test_demo.html' if demo else 'test.html')).write_text(SKEL + page + '</body></html>')
(root / 'test2' / (name + '.js')).write_text(code)
print(name + '.html', len(page))
