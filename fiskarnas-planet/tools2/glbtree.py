import sys, json, struct, os
def load(p):
    b = open(p,'rb').read()
    clen, ctype = struct.unpack('<II', b[12:20])
    j = json.loads(b[20:20+clen]); return j, b[20+clen+8:]
for p in sys.argv[1:]:
    j, binb = load(p)
    print('=====', os.path.basename(p), 'scene nodes', j['scenes'][0]['nodes'], 'asset', j.get('asset'))
    nodes = j['nodes']
    def show(i, d=0):
        n = nodes[i]
        extra = []
        for k in ('translation','rotation','scale'):
            if k in n: extra.append(k[0]+'='+str([round(x,3) for x in n[k]]))
        if 'mesh' in n: extra.append('MESH%d'%n['mesh'])
        if 'skin' in n: extra.append('SKIN%d'%n['skin'])
        print('  '*d + f"[{i}] {n.get('name')} " + ' '.join(extra))
        for c in n.get('children', []): show(c, d+1)
    for r in j['scenes'][0]['nodes']: show(r)
    for s in j.get('skins', []): print('  skin joints', [nodes[x].get('name') for x in s['joints']])
    acc = j['accessors']; bv = j['bufferViews']
    tot = {}
    def sz(a):
        return bv[acc[a]['bufferView']]['byteLength'] if 'bufferView' in acc[a] else 0
    for m in j['meshes']:
        for pr in m['primitives']:
            for k, a in pr['attributes'].items(): print('   attr', k, acc[a]['type'], acc[a]['componentType'], acc[a]['count'], acc[a].get('normalized'))
            if 'indices' in pr: print('   indices', acc[pr['indices']]['count'])
    for a in j.get('animations', []):
        n = sum(acc[s['input']]['count'] for s in a['samplers'])
        print('  anim', a.get('name'), 'channels', len(a['channels']), 'keys total', n, 'paths', sorted({c['target']['path'] for c in a['channels']}), 'interp', sorted({s.get('interpolation','LINEAR') for s in a['samplers']}))
    print('  bin bytes', len(binb))
