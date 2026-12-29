"""MakeHuman (CC0) base-mesh access through the data that ships in the `anny` wheel.

ANNY_DATA must point at anny/data/mpfb2 of an unpacked `anny` wheel (PyPI).
Coordinates are returned in metres, Blender axes (x left, -y forward, z up).
"""
import gzip, json, os
import numpy as np
D = os.environ.get('ANNY_DATA', '/tmp/dl/ax/anny/data/mpfb2')

def load_base():
    v, vt, faces, groups = [], [], [], {}
    cur = None
    for l in open(f'{D}/3dobjs/base.obj'):
        p = l.split()
        if not p: continue
        if p[0] == 'v': v.append([float(x) for x in p[1:4]])
        elif p[0] == 'vt': vt.append([float(x) for x in p[1:3]])
        elif p[0] == 'g': cur = groups.setdefault(p[1], [])
        elif p[0] == 'f':
            cur.append(len(faces))
            faces.append([tuple(int(a) - 1 for a in c.split('/')[:2]) for c in p[1:]])
    return np.array(v), np.array(vt), faces, groups

def target(name, n):
    d = np.zeros((n, 3))
    with gzip.open(f'{D}/targets/{name}.target.gz', 'rt') as f:
        for l in f:
            if l.startswith('#'): continue
            p = l.split()
            if len(p) == 4: d[int(p[0])] = [float(x) for x in p[1:]]
    return d

def to_blender(v):
    return np.stack([v[:, 0], -v[:, 2], v[:, 1]], 1) * 0.1

def rig(name='game_engine'):
    r = json.load(open(f'{D}/rigs/standard/rig.{name}.json'))
    w = json.load(open(f'{D}/rigs/standard/weights.{name}.json'))
    return r, w['weights']

def joint(spec, v, faces, groups):
    if spec['strategy'] == 'CUBE':
        idx = {c[0] for f in groups[spec['cube_name']] for c in faces[f]}
    elif spec['strategy'] == 'VERTEX': idx = [spec['vertex_index']]
    else: idx = spec['vertex_indices']
    return v[list(idx)].mean(0)
