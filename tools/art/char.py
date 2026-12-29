"""Character building blocks: MakeHuman body with rig weights, garments cut from it, surface bands, cloth folds."""
import bpy, math
import numpy as np
from scipy.spatial import cKDTree
import bl, mh

FING = [f'{f}_0{i}_{s}' for s in 'lr' for f in ('thumb', 'index', 'middle', 'ring', 'pinky') for i in (1, 2, 3)]

class Body:
    def __init__(s, targets, scale=1.):
        v, s.vt, s.faces, s.g = mh.load_base(); n = len(v)
        for k, w in targets.items():
            if k.startswith('LR:'):
                for side in 'lr': v = v + mh.target(k[3:].replace('@', side), n) * w
            else: v = v + mh.target(k, n) * w
        b = mh.to_blender(v) * scale
        s.bodyv = np.array(sorted({c[0] for f in s.g['body'] for c in s.faces[f]}))
        b[:, 2] -= b[s.bodyv, 2].min()
        s.v = b
        r, w = mh.rig(); r = r.get('bones', r); s.rig = r
        s.bones = list(r)
        s.head = {k: mh.joint(q['head'], b, s.faces, s.g) for k, q in r.items()}
        s.tail = {k: mh.joint(q['tail'], b, s.faces, s.g) for k, q in r.items()}
        s.parent = {k: q['parent'] for k, q in r.items()}
        s.W = np.zeros((n, len(s.bones)))
        for k, lst in w.items():
            if k in s.bones:
                for i, x in lst: s.W[i, s.bones.index(k)] = x
        s.W /= np.maximum(s.W.sum(1, keepdims=True), 1e-9)
        s.bf = [s.faces[f] for f in s.g['body']]
        s.N = vnormals(b, [[c[0] for c in f] for f in s.bf])
        s.tree = cKDTree(b[s.bodyv])
        s.extra_bones = []   # (name, parent, head, tail)

    def w(s, *names):
        return sum(s.W[:, s.bones.index(k)] for k in names)

    def part(s, group):
        return Part([s.faces[f] for f in s.g[group]], s)

    def cut(s, vmask):
        """Submesh of body faces whose vertices all satisfy vmask."""
        return Part([f for f in s.bf if all(vmask[c[0]] for c in f)], s)

    def weights_at(s, p, k=6):
        d, i = s.tree.query(p, k=k); w = 1 / (d + 1e-4) ** 2; w /= w.sum(1, keepdims=True)
        return (s.W[s.bodyv[i]] * w[..., None]).sum(1)

class Part:
    """A mesh with per-corner uv and per-vertex weights (dict bone -> array)."""
    def __init__(s, faces=None, body=None):
        s.body = body; s.pat = None
        if faces is not None:
            idx = sorted({c[0] for f in faces for c in f}); m = {a: i for i, a in enumerate(idx)}
            s.src = np.array(idx); s.v = body.v[idx].copy(); s.n = body.N[idx].copy()
            s.f = [[m[c[0]] for c in f] for f in faces]
            s.uv = [[tuple(body.vt[c[1]]) for c in f] for f in faces]
            s.W = body.W[idx].copy(); s.names = body.bones

    @staticmethod
    def raw(v, f, uv, W, names):
        p = Part(); p.v = np.asarray(v, float); p.f = f; p.uv = uv; p.W = W; p.names = names
        return p

    def inflate(s, amt):
        s.v = s.v + s.n * np.broadcast_to(np.asarray(amt).reshape(-1, 1) if np.ndim(amt) else amt, (len(s.v), 1)); return s

    def smooth(s, it=5, lam=.5, keep_border=True):
        nb = neighbors(s.f, len(s.v)); bd = border(s.f)
        for _ in range(it):
            a = np.array([s.v[list(q)].mean(0) for q in nb])
            if keep_border: a[list(bd)] = s.v[list(bd)]
            s.v += (a - s.v) * lam
        return s

    def to_obj(s, name, mat=None):
        ob = bl.mesh(name, s.v, s.f, s.uv, mats=[mat] if mat else None)
        for j, b in enumerate(s.names):
            nz = np.nonzero(s.W[:, j] > .004)[0]
            if len(nz):
                g = ob.vertex_groups.new(name=b)
                for i in nz: g.add([int(i)], float(s.W[i, j]), 'REPLACE')
        return ob

def vnormals(v, f):
    n = np.zeros_like(v)
    for q in f:
        a = v[q]; c = np.cross(a[1] - a[0], a[2] - a[0]) if len(q) == 3 else np.cross(a[2] - a[0], a[3] - a[1])
        for i in q: n[i] += c
    return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)

def neighbors(f, n):
    nb = [set() for _ in range(n)]
    for q in f:
        for a, b in zip(q, q[1:] + q[:1]): nb[a].add(b); nb[b].add(a)
    return nb

def border(f):
    e = {}
    for q in f:
        for a, b in zip(q, q[1:] + q[:1]): k = (min(a, b), max(a, b)); e[k] = e.get(k, 0) + 1
    return {i for k, c in e.items() if c == 1 for i in k}

def cloth(ob, pin, collider=None, frames=40, grow=.08, bend=.5, tension=15, mass=.3, gravity=1., pressure=0., quality=6, dist=.006):
    """Relax ob as cloth so it gathers real folds. pin: per-vertex 0..1. grow: extra fabric fraction."""
    g = ob.vertex_groups.new(name='_pin')
    for i, x in enumerate(pin):
        if x > 0: g.add([i], float(x), 'REPLACE')
    m = ob.modifiers.new('cloth', 'CLOTH'); s = m.settings
    s.quality = quality; s.mass = mass; s.vertex_group_mass = '_pin'; s.pin_stiffness = 2
    s.tension_stiffness = s.compression_stiffness = s.shear_stiffness = tension; s.bending_stiffness = bend
    s.shrink_min = -grow; s.shrink_max = -grow; s.effector_weights.gravity = gravity
    s.tension_damping = s.compression_damping = 10; s.air_damping = 4
    if pressure: s.use_pressure = True; s.uniform_pressure_force = pressure
    c = m.collision_settings; c.use_collision = collider is not None; c.distance_min = dist; c.use_self_collision = False
    if collider and not any(q.type == 'COLLISION' for q in collider.modifiers):
        collider.modifiers.new('col', 'COLLISION'); collider.collision.thickness_outer = dist; collider.collision.damping = .8
        collider.collision.cloth_friction = 20
    m.point_cache.frame_start = 1; m.point_cache.frame_end = frames + 1
    sc = bpy.context.scene
    for i in range(1, frames + 1): sc.frame_set(i)
    v = bl.verts(ob, True).copy()
    ob.modifiers.remove(m); ob.vertex_groups.remove(g); sc.frame_set(1)
    ob.data.vertices.foreach_set('co', v.astype(np.float32).ravel()); ob.data.update()
    return v

def subdiv(part, n=1, simple=False):
    """Catmull-Clark via Blender, returning a Part with interpolated weights."""
    ob = part.to_obj('tmp'); m = ob.modifiers.new('s', 'SUBSURF'); m.levels = n
    m.subdivision_type = 'SIMPLE' if simple else 'CATMULL_CLARK'
    bl.apply_mods(ob); p = from_obj(ob, part.names); p.body = part.body
    bpy.data.objects.remove(ob); return p

def from_obj(ob, names):
    me = ob.data; p = Part(); p.v = bl.verts(ob).copy(); p.names = names
    p.f = [list(q.vertices) for q in me.polygons]
    if me.uv_layers:
        uv = np.empty(len(me.loops) * 2, dtype=np.float32); me.uv_layers[0].data.foreach_get('uv', uv); uv = uv.reshape(-1, 2)
        p.uv = [[tuple(map(float, uv[i])) for i in q.loop_indices] for q in me.polygons]
    else: p.uv = [[(0, 0)] * len(q) for q in p.f]
    gn = {g.index: names.index(g.name) for g in ob.vertex_groups if g.name in names}
    p.W = np.zeros((len(p.v), len(names)))
    for i, vx in enumerate(me.vertices):
        for g in vx.groups:
            if g.group in gn: p.W[i, gn[g.group]] = g.weight
    p.W /= np.maximum(p.W.sum(1, keepdims=True), 1e-9)
    p.n = vnormals(p.v, p.f)
    return p

def grid(P, uv0=(0, 0), uv1=(1, 1), close_u=False):
    """Quads over P[i][j]; returns v, f, uv (u along i, v along j)."""
    P = np.asarray(P, float); a, b = P.shape[:2]; v = P.reshape(-1, 3); f = []; uv = []
    na = a if close_u else a - 1
    U = lambda i, j: (uv0[0] + (uv1[0] - uv0[0]) * i / na, uv0[1] + (uv1[1] - uv0[1]) * j / (b - 1))
    for i in range(na):
        for j in range(b - 1):
            k = (i + 1) % a
            f.append([i * b + j, k * b + j, k * b + j + 1, i * b + j + 1]); uv.append([U(i, j), U(i + 1, j), U(i + 1, j + 1), U(i, j + 1)])
    return v, f, uv

def merge(parts):
    v = []; f = []; uv = []; W = []; o = 0
    for p in parts:
        v.append(p.v); f += [[i + o for i in q] for q in p.f]; uv += p.uv; W.append(p.W); o += len(p.v)
    q = Part.raw(np.concatenate(v), f, uv, np.concatenate(W), parts[0].names); q.n = vnormals(q.v, q.f); return q

def resample(pts, n):
    pts = np.asarray(pts, float); d = np.r_[0, np.cumsum(np.linalg.norm(np.diff(pts, axis=0), axis=1))]
    t = np.linspace(0, d[-1], n); return np.stack([np.interp(t, d, pts[:, k]) for k in range(3)], 1)

def spline(pts, n):
    """Catmull-Rom through pts, n samples, roughly arc-length even."""
    p = np.asarray(pts, float); p = np.concatenate([[2 * p[0] - p[1]], p, [2 * p[-1] - p[-2]]]); o = []
    for i in range(1, len(p) - 2):
        for t in np.linspace(0, 1, 24, endpoint=i == len(p) - 3):
            a, b, c, d = p[i - 1:i + 3]
            o.append(.5 * ((2 * b) + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    return resample(o, n)

class Surf:
    """Closest-point queries on one or more parts, for laying bands and plates on them."""
    def __init__(s, *parts):
        from mathutils.bvhtree import BVHTree
        m = merge(parts); tri = [list(map(int, q)) for q in m.f]
        s.m = m; s.t = BVHTree.FromPolygons([tuple(p) for p in m.v], tri); s.vt = cKDTree(m.v)
        s.n = vnormals(m.v, m.f)
    def near(s, p):
        P = []; N = []
        for q in np.atleast_2d(p):
            c, n, i, d = s.t.find_nearest(tuple(q)); P.append(c); N.append(n)
        P = np.array(P); d, i = s.vt.query(P, k=4); w = 1 / (d + 1e-3); N2 = (s.n[i] * w[..., None]).sum(1)
        return P, N2 / np.linalg.norm(N2, axis=1, keepdims=True)
    def ray(s, o, d):
        """First hit from o along d (rows)."""
        P = []; N = []
        for a, b in zip(np.atleast_2d(o), np.atleast_2d(d)):
            c, n, i, t = s.t.ray_cast(tuple(a), tuple(b))
            if c is None: c, n, i, t = s.t.find_nearest(tuple(a + b * .2))
            P.append(c); N.append(n)
        return np.array(P), np.array(N)
    def weights(s, p, k=5):
        d, i = s.vt.query(p, k=k); w = 1 / (d + 1e-3) ** 2; w /= w.sum(1, keepdims=True)
        return (s.m.W[i] * w[..., None]).sum(1)

def band(surf, pts, width, off=.004, thick=.006, n=40, across=4, closed=False, taper=None, names=None, project=True, up=None):
    """A strip of cloth lying on surf along pts, with a rounded raised profile. uv: u along (0..len), v across."""
    c = spline(list(pts) + ([pts[0]] if closed else []), n)
    P, N = surf.near(c)
    if not project: P = c
    if up is not None: N = np.broadcast_to(np.asarray(up, float), N.shape)
    T = np.gradient(P, axis=0)
    if closed: T[0] = T[-1] = P[1] - P[-2]
    T /= np.linalg.norm(T, axis=1, keepdims=True); S = np.cross(N, T); S /= np.linalg.norm(S, axis=1, keepdims=True)
    G = np.zeros((n, across + 3, 3)); wd = np.full(n, width) if taper is None else width * np.asarray([taper(t) for t in np.linspace(0, 1, n)])
    prof = np.linspace(-1, 1, across + 1)
    for j, a in enumerate(prof):
        q = P + S * (a * wd / 2)[:, None]
        if project: q, nn = surf.near(q)
        else: nn = N
        h = off + thick * (1 - abs(a) ** 4 * .6)
        G[:, j + 1] = q + nn * h
        if j == 0: G[:, 0] = q - nn * .003
        if j == across: G[:, across + 2] = q - nn * .003
    from scipy.ndimage import gaussian_filter1d
    G = gaussian_filter1d(G, 1.1, axis=0, mode='nearest' if not closed else 'wrap')
    L = np.linalg.norm(np.diff(P, axis=0), axis=1).sum()
    v, f, uv = grid(G, (0, 0), (L, 1)); p = Part.raw(v, f, uv, surf.weights(v), surf.m.names); p.n = vnormals(v, f); return p

def loft(rings, uvlen=1., cap=False):
    """rings: list of closed rings (k,3)."""
    R = np.asarray(rings); v, f, uv = grid(np.swapaxes(R, 0, 1), (0, 0), (1, uvlen), close_u=True)
    if cap:
        a, b = R.shape[1], R.shape[0]
        th = np.linspace(0, 2 * np.pi, a + 1)[:-1]; cu = [(.5 + .4 * np.cos(q), .5 + .4 * np.sin(q)) for q in th]; f.append([i * b + b - 1 for i in range(a)]); uv.append(cu); f.append([i * b for i in range(a)][::-1]); uv.append([(q[0] + 2, q[1]) for q in cu[::-1]])
    return v, f, uv

def rigid(v, f, uv, names, **w):
    W = np.zeros((len(v), len(names)))
    for k, x in w.items(): W[:, names.index(k)] = x
    p = Part.raw(v, f, uv, W, names); p.n = vnormals(p.v, p.f); return p

def sm(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
