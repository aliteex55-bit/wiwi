import sys, json, struct, os
def info(p):
    b = open(p,'rb').read()
    magic, ver, length = struct.unpack('<4sII', b[:12])
    if magic != b'glTF': return None
    clen, ctype = struct.unpack('<II', b[12:20])
    j = json.loads(b[20:20+clen])
    return j, len(b)
for p in sys.argv[1:]:
    r = info(p)
    if not r: print(p, 'not glb'); continue
    j, n = r
    mats = j.get('materials', [])
    tris = 0; verts = 0
    for m in j.get('meshes', []):
        for pr in m['primitives']:
            acc = j['accessors']
            if 'indices' in pr: tris += acc[pr['indices']]['count']//3
            verts += acc[pr['attributes']['POSITION']]['count']
    attrs = sorted({a for m in j.get('meshes', []) for pr in m['primitives'] for a in pr['attributes']})
    print(os.path.basename(p), n, 'B | ext', j.get('extensionsUsed'), '| meshes', len(j.get('meshes',[])), 'prims', sum(len(m['primitives']) for m in j.get('meshes',[])),
          '| tris', tris, 'verts', verts, '| mats', len(mats), '| imgs', [(i.get('mimeType')) for i in j.get('images',[])], '| skins', len(j.get('skins',[])), '| anims', [a.get('name') for a in j.get('animations',[])][:8], '| nodes', len(j.get('nodes',[])), '| attrs', attrs)
    for m in mats[:6]:
        pbr = m.get('pbrMetallicRoughness', {})
        print('    mat', m.get('name'), 'col', [round(x,2) for x in pbr.get('baseColorFactor',[1,1,1,1])], 'tex', 'baseColorTexture' in pbr, 'metal', pbr.get('metallicFactor'), 'rough', pbr.get('roughnessFactor'), 'ext', list((m.get('extensions') or {}).keys()))
