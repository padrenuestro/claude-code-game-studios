"""Foreground set: carved balustrade with lanterns, floor edge and the cherry tree. Baked to one vertex-lit/textured GLB."""
import bpy, bl, math, numpy as np
from char import *
import stage as st
from stage import box, join, roof
rng = np.random.default_rng(3)
LANT = [-5.2, -1.55, 1.55, 5.2]; ZB = 2.45      # lantern post x positions, balustrade depth behind the fighters (Blender +y)

def bevbox(x0, x1, y0, y1, z0, z1, b=.012):
    ob = bl.mesh('t', *box(x0, x1, y0, y1, z0, z1), smooth=False); m = ob.modifiers.new('b', 'BEVEL'); m.width = b; m.segments = 2; bl.apply_mods(ob); v = bl.verts(ob).copy(); f = [list(q.vertices) for q in ob.data.polygons]; bpy.data.objects.remove(ob); return v, f
def bar(x0, x1, y0, y1, z0, z1, b=.012):
    """Long bevelled rail split along x, so per-vertex light has somewhere to live."""
    pr = [(y0 + b, z0), (y0, z0 + b), (y0, z1 - b), (y0 + b, z1), (y1 - b, z1), (y1, z1 - b), (y1, z0 + b), (y1 - b, z0)]; xs = np.linspace(x0, x1, max(2, int((x1 - x0) / .22))); v, f, _ = loft([np.array([(x, p[0], p[1]) for p in pr]) for x in xs][::-1], 1); return v, f
def lathe(prof, cx, cy, k=6, rot=0.):
    th = np.linspace(0, 2 * np.pi, k + 1)[:-1] + rot; return loft([np.stack([cx + np.cos(th) * r, cy + np.sin(th) * r, np.full(k, z)], 1) for r, z in prof], 1)[:2]

def build(out):
    bl.reset(); P = {k: [] for k in ('stone', 'panel', 'iron', 'glow', 'bark', 'bloom')}; y = ZB
    xs = [-12.5, -8.85] + LANT + [8.85, 12.5]
    for a, b in zip(xs, xs[1:]):
        L = b - a; n = max(2, round(L / 1.25)); P['stone'] += [bar(a + .152, b - .152, y - .13, y + .13, .002, .10), bar(a + .152, b - .152, y - .10, y + .10, .56, .66), bar(a + .152, b - .152, y - .085, y + .085, .82, .93, .03)]
        for i in range(n):
            u0, u1 = a + L * i / n, a + L * (i + 1) / n; c = (u0 + u1) / 2; h = (u1 - u0) / 2 - .05; P['stone'].append(bar(max(c - h, a + .152), min(c + h, b - .152), y - .045, y + .045, .102, .558)); G = np.zeros((2, 2, 3)); P['panel'].append(([(c - h + .05, y - .0465, .14), (c + h - .05, y - .0465, .14), (c + h - .05, y - .0465, .52), (c - h + .05, y - .0465, .52)], [[0, 1, 2, 3]]))
            if i: P['stone'].append(bevbox(u0 - .06, u0 + .06, y - .10, y + .10, .10, .82))
            for q in (-.33, .33): P['stone'].append(lathe([(.050, .66), (.050, .672), (.034, .680), (.050, .700), (.058, .722), (.050, .745), (.032, .768), (.030, .785), (.046, .800), (.050, .82)], c + q * h * 2 * .8, y, 12))
    for x in xs[1:-1]:
        P['stone'] += [bevbox(x - .20, x + .20, y - .20, y + .20, 0, .12, .02), bevbox(x - .15, x + .15, y - .15, y + .15, .12, 1.02), bevbox(x - .19, x + .19, y - .19, y + .19, 1.02, 1.09, .015), bevbox(x - .16, x + .16, y - .16, y + .16, 1.09, 1.14)]; P['panel'].append(([(x - .115, y - .152, .18), (x + .115, y - .152, .18), (x + .115, y - .152, .96), (x - .115, y - .152, .96)], [[0, 1, 2, 3]]))
        z = 1.14; R = 3.14159 / 6; P['iron'] += [lathe([(.13, z), (.145, z + .02), (.10, z + .05)], x, y, 6, R), lathe([(.12, z + .29), (.21, z + .30), (.22, z + .315), (.13, z + .37), (.055, z + .43), (.03, z + .45), (.05, z + .48), (.028, z + .51), (.012, z + .56), (.001, z + .58)], x, y, 6, R)]; P['glow'].append(lathe([(.082, z + .05), (.105, z + .15), (.105, z + .22), (.090, z + .29)], x, y, 6, R))
        for i in range(6):
            a = R + i * np.pi / 3; c = np.array([x + np.cos(a) * .113, y + np.sin(a) * .113]); P['iron'].append(box(c[0] - .010, c[0] + .010, c[1] - .010, c[1] + .010, z + .04, z + .30)); a2 = a + np.pi / 6; c2 = np.array([x + np.cos(a2) * .102, y + np.sin(a2) * .102]); P['iron'].append(box(c2[0] - .005, c2[0] + .005, c2[1] - .005, c2[1] + .005, z + .05, z + .29)); tip = np.array([x + np.cos(a) * .235, y + np.sin(a) * .235]); P['iron'].append(lathe([(.012, z + .305), (.016, z + .335), (.002, z + .365)], *tip, 5))
    # --- cherry tree: old leaning trunk, horizontal spreading limbs (Prunus serrulata habit) ---
    tips = []; bark = []
    def limb(p, d, L, r, depth, seed):
        n = 10 if depth < 2 else 7; pts = [np.array(p, float)]; d = np.array(d, float); d /= np.linalg.norm(d)
        for i in range(n): d = d + rng.normal(0, .16 if depth else .10, 3) + np.array([0, 0, .05 if depth < 2 else -.03]); d /= np.linalg.norm(d); pts.append(pts[-1] + d * L / n)
        c = spline(pts, n * 2); k = 12 if depth == 0 else 8 if depth == 1 else 5; T = np.gradient(c, axis=0); T /= np.linalg.norm(T, axis=1, keepdims=True); ref = np.array([.3, 1, .2]); R = []
        for i, q in enumerate(c):
            t = i / (len(c) - 1); s = np.cross(T[i], ref); s /= np.linalg.norm(s); u = np.cross(s, T[i]); rr = r * (1 - (.55 if depth == 0 else .90 if depth < 3 else .97) * t) * (1 + (.55 * math.exp(-t * 9) if depth == 0 else .25 * math.exp(-t * 8))); th = np.linspace(0, 2 * np.pi, k + 1)[:-1]; b_ = 1 + (.13 * np.sin(th * 3 + t * 5 + seed) + .07 * np.sin(th * 5 - t * 11)) * (depth < 2); R.append(q + (np.outer(np.cos(th), s) + np.outer(np.sin(th), u)) * (rr * b_)[:, None])
        bark.append(loft(R[::-1], 1)[:2])
        if depth >= 2: tips.extend(c[len(c) // 3:])
        elif depth == 1: tips.extend(c[int(len(c) * .6):])
        if depth < 3:
            for j in range((5, 5, 4)[depth]): t = (.42 if depth == 0 else .25) + .58 * (j + .5) / (5, 5, 4)[depth]; i = int(t * (len(c) - 1)); a = rng.uniform(0, 6.28); s = np.cross(T[i], ref); s /= np.linalg.norm(s); u = np.cross(s, T[i]); w = np.cos(a) * s + np.sin(a) * u; nd = T[i] * .55 + w * .9; nd[2] = nd[2] * .5 + (.12 if depth < 2 else 0); nd[1] *= .7; limb(c[i], nd, L * rng.uniform(.50, .72), r * (1 - .55 * t) * .56, depth + 1, seed + j)
    def tree(base, d, L, r, seed): limb(base, d, L, r, 0, seed)
    tree((-5.6, 3.6, -.3), (.16, -.12, 1), 2.7, .30, 1)
    i0 = len(tips); lead = [(( -5.3, 3.5, 1.9), (.95, -.10, .42), 2.9, .15), ((-5.35, 3.5, 2.2), (.75, -.45, .75), 2.4, .12), ((-5.4, 3.5, 1.7), (-.5, -.3, .8), 2.2, .12)]
    for q in lead: limb(*q, 1, 5)
    P['bark'] = bark; tips = np.array(tips); tips = tips[rng.permutation(len(tips))][:820]; print('tips', len(tips))
    for p in tips:
        for _ in range(1): c = p + rng.normal(0, .10, 3); s = rng.uniform(.11, .20) if rng.random() < .55 else rng.uniform(.20, .30); n = rng.normal(0, .30, 3) + [0, -1, .15]; n /= np.linalg.norm(n); a = np.cross(n, [0, 0, 1.]); a /= np.linalg.norm(a); u = np.cross(a, n); q = rng.uniform(0, 6.28); a, u = a * np.cos(q) + u * np.sin(q), u * np.cos(q) - a * np.sin(q); P['bloom'].append(([c - a * s - u * s, c + a * s - u * s, c + a * s + u * s, c - a * s + u * s], [[0, 1, 2, 3]]))
    export(P, tips, out)

def export(P, tips, out):
    """Vertex colours carry baked light (AO x lantern/moon tint); uv is planar per material, texture detail comes from the shader."""
    s = bl.setup_cycles(64); w = bpy.data.worlds.new('w'); s.world = w; w.use_nodes = True; bg = next(n for n in w.node_tree.nodes if n.type == 'BACKGROUND'); bg.inputs[0].default_value = (.34, .30, .62, 1); bg.inputs[1].default_value = .75
    def light(kind, loc, e, c, rot=None, size=.1):
        l = bpy.data.lights.new('l', kind); l.energy = e; l.color = c; o = bpy.data.objects.new('l', l); o.location = loc; s.collection.objects.link(o)
        if kind == 'POINT': l.shadow_soft_size = size
        else: l.angle = .1; o.rotation_euler = rot
    light('SUN', (0, 0, 0), 1.6, (1, .82, .74), (math.radians(-55), 0, math.radians(8))); light('SUN', (0, 0, 0), .55, (.60, .58, 1), (math.radians(50), 0, math.radians(-25)))
    for x in LANT + [-8.85, 8.85]: light('POINT', (x, ZB, 1.34), 11, (1, .52, .17), size=.10); light('POINT', (x, ZB - .45, 1.30), 5, (1, .52, .17), size=.1)
    M = dict(stone=bl.mat('stone', (.42, .40, .47), .8), panel=bl.mat('panel', (.36, .34, .40), .8), iron=bl.mat('iron', (.10, .085, .085), .5), bark=bl.mat('bark', (.17, .10, .095), .9), glow=bl.mat('glow', (.1, .1, .1)), bloom=bl.mat('bloom', (.95, .45, .66), 1)); obs = {}
    for k, ps in P.items():
        v, f = join(ps); ob = bl.mesh(k, v, f, smooth=k in ('bark', 'iron')); ob.data.materials.append(M[k]); obs[k] = ob; print(k, sum(len(q) - 2 for q in f))
    for k in ('glow',): obs[k].hide_render = True
    fl = bl.mesh('floor', *box(-14, 14, -8, ZB + .1, -.1, 0)); fl.data.materials.append(bl.mat('f', (.2, .18, .25), .6))
    obs['bloom'].hide_render = False; s.render.bake.target = 'VERTEX_COLORS'; s.cycles.use_denoising = False; s.render.bake.use_pass_direct = True; s.render.bake.use_pass_indirect = True; s.render.bake.use_pass_color = True
    for k in ('stone', 'panel', 'iron', 'bark', 'bloom'):
        me = obs[k].data; a = me.color_attributes.new('Col', 'FLOAT_COLOR', 'CORNER'); me.color_attributes.active_color = a; bl.activate(obs[k]); bpy.ops.object.bake(type='DIFFUSE', target='VERTEX_COLORS')
        c = np.empty(len(me.loops) * 4, np.float32); a.data.foreach_get('color', c); c = c.reshape(-1, 4); print(k, 'light', c[:, :3].mean(0).round(3), c[:, :3].max().round(2))
        vi = np.empty(len(me.loops), np.int32); me.loops.foreach_get('vertex_index', vi)
        if k in ('bark', 'bloom'):      # average around each vertex (or card) for smooth shading
            key = vi if k == 'bark' else vi // 4; acc = np.zeros((key.max() + 1, 3)); cnt = np.zeros(key.max() + 1); np.add.at(acc, key, c[:, :3]); np.add.at(cnt, key, 1); c[:, :3] = (acc / np.maximum(cnt, 1)[:, None])[key]
        a.data.foreach_set('color', c.ravel())
    # planar uvs in metres; carved panels and blossom cards get 0..1 uvs
    for k, ob in obs.items():
        me = ob.data; l = me.uv_layers.new(name='UVMap'); co = bl.verts(ob); N = np.empty(len(me.polygons) * 3, np.float32); me.polygons.foreach_get('normal', N); N = abs(N.reshape(-1, 3)); q = 0; uv = np.zeros((len(me.loops), 2))
        for i, p in enumerate(me.polygons):
            for j, li in enumerate(p.loop_indices):
                c = co[p.vertices[j]]
                if k in ('panel', 'bloom'):
                    u = ((0, 0), (1, 0), (1, 1), (0, 1))[j]
                    if k == 'bloom': cell = i % 4; u = ((u[0] + cell % 2) / 2, (u[1] + cell // 2) / 2)
                else: a = N[i].argmax(); u = (c[1], c[2]) if a == 0 else (c[0], c[2]) if a == 1 else (c[0], c[1])
                uv[li] = u
        l.data.foreach_set('uv', uv.astype(np.float32).ravel())
    import json
    bpy.data.objects.remove(fl)
    for o in list(bpy.data.objects):
        if o.type != 'MESH': bpy.data.objects.remove(o)
    for ob in obs.values(): ob.hide_render = False
    bpy.ops.object.select_all(action='SELECT'); bpy.ops.export_scene.gltf(filepath=f'{out}/stage.glb', export_format='GLB', use_selection=True, export_yup=True, export_animations=False, export_vertex_color='ACTIVE', export_all_vertex_colors=False, export_image_format='NONE'); bpy.ops.wm.save_as_mainfile(filepath=f'{out}/stage.blend')
