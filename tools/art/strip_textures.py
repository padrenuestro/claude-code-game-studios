"""Removes images and textures from a GLB (the game loads them itself, sized per quality level). python strip_textures.py in.glb out.glb"""
import json, struct, sys
b = open(sys.argv[1], 'rb').read(); n = struct.unpack('<I', b[12:16])[0]; j = json.loads(b[20:20 + n]); rest = b[20 + n:]
views = {i['bufferView'] for i in j.get('images', []) if 'bufferView' in i}; bin_ = rest[8:]; out = b''; remap = {}
for i, v in enumerate(j['bufferViews']):
    if i in views: continue
    remap[i] = len(remap); e = v.get('extensions', {}).get('EXT_meshopt_compression') or v.get('extensions', {}).get('KHR_meshopt_compression'); s = e or v
    if s.get('buffer', 0) == 0: d = bin_[s.get('byteOffset', 0):s.get('byteOffset', 0) + s['byteLength']]; out += b'\0' * (-len(out) % 4); s['byteOffset'] = len(out); out += d
j['bufferViews'] = [v for i, v in enumerate(j['bufferViews']) if i in remap]
for a in j['accessors']:
    if 'bufferView' in a: a['bufferView'] = remap[a['bufferView']]
for k in ('images', 'textures', 'samplers'): j.pop(k, None)
for m in j.get('materials', []): m.pop('normalTexture', None); p = m.get('pbrMetallicRoughness', {}); p.pop('baseColorTexture', None); p.pop('metallicRoughnessTexture', None)
if 'KHR_texture_transform' in json.dumps(j.get('meshes')): print('note: texture transform in use')
out += b'\0' * (-len(out) % 4); j['buffers'][0]['byteLength'] = len(out); s = json.dumps(j, separators=(',', ':')).encode(); s += b' ' * (-len(s) % 4)
open(sys.argv[2], 'wb').write(struct.pack('<III', 0x46546C67, 2, 28 + len(s) + len(out)) + struct.pack('<II', len(s), 0x4E4F534A) + s + struct.pack('<II', len(out), 0x004E4942) + out)
