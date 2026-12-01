"""Build the stand-alone web version (both games + a front page) into site/.  python3 tools2/site.py"""
import pathlib, shutil, json, base64, re
root = pathlib.Path(__file__).resolve().parent.parent
out = root / 'site'
BASE = 'https://aliteex55-bit.github.io/wiwi/docs/'
RESET = ':root{padding:env(safe-area-inset-top,0px) 0 env(safe-area-inset-bottom,0px)}body{margin:0;font:14px system-ui}img{max-width:100%}[hidden]{display:none!important}'
def head(title, desc, path, img):
    return ('<!doctype html><html lang="sv"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">'
            '<meta name="theme-color" content="#03131d"><meta name="description" content="%s">'
            '<meta property="og:title" content="%s"><meta property="og:description" content="%s"><meta property="og:type" content="website"><meta property="og:image" content="%s">'
            '<link rel="icon" href="%sicon.png"><style>%s</style></head><body>\n') % (desc, title, desc, BASE + img, '' if path == '' else '../', RESET)
INVITE_CSS = '<style>.invite{display:flex;gap:8px}.invite .field{text-transform:none;font:800 13px/1 var(--font-ui);letter-spacing:0;height:46px}.invite .btn{flex:none;min-height:46px;font-size:14px}.hub{align-self:flex-start;color:var(--sun);font-size:13px;text-decoration:underline;text-underline-offset:3px}</style>\n'
LANG_JS = ("<script>(function(){var L={sv:['Kopiera l\\u00e4nk','Alla spel'],en:['Copy link','All games']};function f(){var l=L[(document.documentElement.lang||'sv').slice(0,2)]||L.en;"
           "document.querySelectorAll('[data-invite-copy]').forEach(function(b){if(b.textContent!=='\\u2713')b.textContent=l[0];});document.querySelectorAll('[data-hub]').forEach(function(a){a.textContent='\\u2190 '+l[1];a.href='../?rum='+(window.FiskNet?FiskNet.code:'');});}"
           "new MutationObserver(f).observe(document.documentElement,{attributes:true,attributeFilter:['lang']});if(document.readyState==='loading')addEventListener('DOMContentLoaded',f);else f();})();</script>\n")
import hashlib
STAMP = hashlib.sha1((root / 'site_src' / 'net.js').read_bytes()).hexdigest()[:8]
NET = '<script>window.FISK_GAME="%s"</script>\n<script src="../peerjs.min.js"></script>\n<script src="../net.js?v=' + STAMP + '"></script>\n'
def must(s, a, b, n=1):
    assert a in s, a[:70]
    return s.replace(a, b, n)

out.mkdir(exist_ok=True)
shutil.copy(root / 'site_src' / 'net.js', out / 'net.js')
shutil.copy(root / 'vendor' / 'peerjs.min.js', out / 'peerjs.min.js')
shutil.copy(root / 'vendor' / 'three.min.js', out / 'three.min.js')
(out / '.nojekyll').write_text('')

# ---------------------------------------------------------------- the first game, as it is inside Claude, plus open rooms
k = out / 'klassisk'; k.mkdir(exist_ok=True)
page = (root / 'game' / 'index.html').read_text()
page = must(page, '<script src="https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js"></script>\n', '<script src="../three.min.js"></script>\n' + NET % 'k')
page = must(page, "const PAGE_URL = 'https://claude.ai/artifact/5k5KQSw1Beqf2ujxpu8BMb';", "const PAGE_URL = location.origin + location.pathname + location.search;")
page = must(page, "live_hint: 'Live mot kompisar dyker upp här när ni är inloggade på Claude och inbjudna till sidan.',", "live_hint: 'Skicka sidans länk till en kompis. När ni båda har den öppen kan ni spela Live här.',")
page = must(page, "live_hint: 'Live play with friends shows up here once you are all signed in to Claude and invited to this page.',", "live_hint: 'Send this page\\'s link to a friend. Once you both have it open you can play Live here.',")
page = must(page, '      <div class="row">\n        <button id="bLobStart"', '      <div class="invite"><input class="field" data-invite-link readonly aria-label="Invite link"><button class="btn ghost" type="button" data-invite-copy>Kopiera länk</button></div>\n      <div class="row">\n        <button id="bLobStart"')
(k / 'index.html').write_text(head('Fiskarnas Planet', 'Simma, ät och väx i 3D. Spela live mot kompisar via länk.', 'k', 'klassisk/hero.webp') + INVITE_CSS + page + LANG_JS + '</body></html>\n')
for f in (root / 'game').iterdir():
    if f.suffix in ('.webp', '.png'): shutil.copy(f, k / f.name)
print('klassisk', (k / 'index.html').stat().st_size)

# ---------------------------------------------------------------- the new game, with live rounds switched on by the room layer
s = out / 'skatt'; s.mkdir(exist_ok=True)
page = (root / 'brawl' / 'index.html').read_text()
page = must(page, '<script src="https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js"></script>\n', '<script src="../three.min.js"></script>\n' + NET % 's')
page = must(page, "const PAGE_URL = 'https://claude.ai/artifact/2yhhs3VuiLpDoYnp67q5mz';", "const PAGE_URL = location.origin + location.pathname + location.search;")
(s / 'index.html').write_text(head('Fiskarnas Planet: Skattbråket', 'Simma fritt i 3D, släpa skattkistor till jättemusslan och bråka med kompisarna. Spela live via länk.', 's', 'skatt/cover.jpg') + page + '</body></html>\n')
for f in ('models.json', 'logo.webp'): shutil.copy(root / 'brawl' / f, s / f)
print('skatt', (s / 'index.html').stat().st_size)

# ---------------------------------------------------------------- front page, cover, icon
shutil.copy(root / 'site_src' / 'index.html', out / 'index.html')
shutil.copy(root / 'site_src' / 'cover_skatt.jpg', s / 'cover.jpg')
shutil.copy(root / 'site_src' / 'icon.png', out / 'icon.png')
print('site ready:', sum(f.stat().st_size for f in out.rglob('*') if f.is_file()) // 1024, 'KB in', len([f for f in out.rglob('*') if f.is_file()]), 'files')
