"""Terrace, cherry tree and the distant temple islands.
Usage: python stage.py <out_dir> terrace|far  — terrace writes stage.glb (baked light), far renders the parallax layers."""
import sys, os, math; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy, bl, numpy as np
from mathutils import noise as mn, Vector
from char import grid, vnormals, loft, spline, resample
rng = np.random.default_rng(12)
# world: x right, y up, z to the camera in the game -> Blender (x, -z, y)

def box(x0, x1, y0, y1, z0, z1, bev=.0):
    v = [(x, y, z) for x in (x0, x1) for y in (y0, y1) for z in (z0, z1)]; f = [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]; return np.array(v, float), [list(q) for q in f]
def join(ps):
    v = []; f = []; o = 0
    for a, b in ps: v.append(np.asarray(a, float)); f += [[i + o for i in q] for q in b]; o += len(a)
    return np.concatenate(v), f
def roof(w, d, h, ov, z, curl=.35, n=9, m=7):
    """Hip-and-gable roof surface with lifted corners. w,d wall half sizes, ov overhang."""
    ps = []; W, D = w + ov, d + ov; rl = w * .72
    for sx, sy, A, B in ((1, 0, W, D), (0, 1, W, D)):
        for s in (1, -1):
            G = np.zeros((n, m, 3))
            for i, u in enumerate(np.linspace(-1, 1, n)):
                for j, t in enumerate(np.linspace(0, 1, m)):
                    lift = curl * h * abs(u) ** 3 * (1 - t) ** 2; zz = z + h * (t ** 1.55) + lift
                    if sy: x = u * (W * (1 - t) + rl * t); y = s * D * (1 - t)
                    else: x = s * (W * (1 - t) + rl * t); y = u * D * (1 - t)
                    G[i, j] = (x, y, zz)
            if (sy and s > 0) or (sx and s < 0): G = G[::-1]
            v, f, _ = grid(G); ps.append((v, f))
    th = h * .07; ps.append(box(-rl * 1.04, rl * 1.04, -th, th, z + h * .97, z + h * 1.10))
    for s in (1, -1): ps.append(box(s * rl * 1.04 - th, s * rl * 1.04 + th, -th, th, z + h * .97, z + h * 1.28))
    return ps
def pagoda(tiers, w, d, th, base=.25):
    """Returns dict of (v,f) for wall, roof, lit, stone."""
    R = []; W = []; L = []; z = base * th; S = [box(-w * 1.35, w * 1.35, -d * 1.4, d * 1.4, -th * .55, z), box(-w * 1.5, w * 1.5, -d * 1.6, d * 1.6, -th * 1.1, -th * .5)]
    for i in range(tiers):
        k = .80 ** i; a, b_ = w * k, d * k; W.append(box(-a, a, -b_, b_, z, z + th * .62)); nw = max(4, int(8 * k)); 
        for s in (-1, 1):
            for q in range(nw): x = (q + .5) / nw * 2 - 1; hw = a / nw * .60; L.append(box(x * a - hw, x * a + hw, s * b_ - .01 * th, s * b_ + .015 * th, z + th * .10, z + th * .42)); W += [box(x * a - hw, x * a + hw, s * b_ - .02 * th, s * b_ + .03 * th, z + th * q2, z + th * (q2 + .018)) for q2 in (.20, .31)]; W.append(box(x * a - .012 * th, x * a + .012 * th, s * b_ - .02 * th, s * b_ + .03 * th, z + th * .10, z + th * .42))
            for q in range(max(2, nw - 2)): y = (q + .5) / max(2, nw - 2) * 2 - 1; hw = b_ / max(2, nw - 2) * .62; L.append(box(s * a - .01 * th, s * a + .015 * th, y * b_ - hw, y * b_ + hw, z + th * .10, z + th * .48))
            for q in range(nw + 1): x = q / nw * 2 - 1; W.append(box(x * a - .03 * th, x * a + .03 * th, s * b_ * 1.12 - .03 * th, s * b_ * 1.12 + .03 * th, z, z + th * .62))
        W.append(box(-a * 1.18, a * 1.18, -b_ * 1.18, b_ * 1.18, z - .03 * th, z + .03 * th)); R += roof(a, b_, th * .74, th * .78, z + th * .58); z += th * .98
    return dict(roof=join(R), wall=join(W), lit=join(L), stone=join(S))

def emis(name, col, st): m = bl.mat(name, (0, 0, 0), 1, 0, col, st); return m

def far(out):
    bl.reset(); s = bl.setup_cycles(32); s.render.film_transparent = True; s.view_settings.view_transform = 'Standard'
    w = bpy.data.worlds.new('w'); s.world = w; w.use_nodes = True; bg = next(n for n in w.node_tree.nodes if n.type == 'BACKGROUND'); bg.inputs[0].default_value = (.16, .12, .34, 1); bg.inputs[1].default_value = .55
    def sun(rot, e, c, ang=.05): l = bpy.data.lights.new('s', 'SUN'); l.energy = e; l.color = c; l.angle = ang; o = bpy.data.objects.new('s', l); o.rotation_euler = rot; s.collection.objects.link(o)
    sun((math.radians(-62), 0, 0), 2.6, (1, .80, .74)); sun((math.radians(58), 0, math.radians(35)), 1.7, (.62, .56, 1), .4); sun((math.radians(70), 0, math.radians(-50)), .7, (1, .62, .62), .4)
    def foggy(m, near, farr, col, zf=None):
        """Aerial perspective: blend to fog colour with distance and towards the valley floor."""
        nt = m.node_tree; o = next(n for n in nt.nodes if n.type == 'OUTPUT_MATERIAL'); src = o.inputs[0].links[0].from_socket; e = nt.nodes.new('ShaderNodeEmission'); e.inputs[0].default_value = (*col, 1); mx = nt.nodes.new('ShaderNodeMixShader'); cd = nt.nodes.new('ShaderNodeCameraData'); mr = nt.nodes.new('ShaderNodeMapRange'); mr.inputs[1].default_value = near; mr.inputs[2].default_value = farr; mr.inputs[3].default_value = 0; mr.inputs[4].default_value = .60; nt.links.new(cd.outputs['View Distance'], mr.inputs[0]); f = mr.outputs[0]
        if zf: g = nt.nodes.new('ShaderNodeNewGeometry'); sp = nt.nodes.new('ShaderNodeSeparateXYZ'); nt.links.new(g.outputs['Position'], sp.inputs[0]); m2 = nt.nodes.new('ShaderNodeMapRange'); m2.inputs[1].default_value = zf[1]; m2.inputs[2].default_value = zf[0]; m2.inputs[3].default_value = 0; m2.inputs[4].default_value = 1; nt.links.new(sp.outputs[2], m2.inputs[0]); mm = nt.nodes.new('ShaderNodeMath'); mm.operation = 'MAXIMUM'; nt.links.new(f, mm.inputs[0]); nt.links.new(m2.outputs[0], mm.inputs[1]); f = mm.outputs[0]
        nt.links.new(f, mx.inputs[0]); nt.links.new(src, mx.inputs[1]); nt.links.new(e.outputs[0], mx.inputs[2]); nt.links.new(mx.outputs[0], o.inputs[0]); return m
    fog = (.27, .19, .46); F = lambda m: foggy(m, 48, 250, fog, (-7.5, 1.5))
    M = dict(rock=F(bl.mat('rock', (.15, .145, .21), .9)), tree=F(bl.mat('tree', (.035, .075, .075), .9)), pink=F(bl.mat('pink', (.70, .28, .42), .9)), roof=F(bl.mat('roof', (.085, .07, .13), 1.0)), wall=F(bl.mat('wall', (.20, .075, .05), .8)), stone=F(bl.mat('stone', (.22, .2, .25), .9)), lit=emis('lit', (1., .42, .10), 1.9))
    layers = {'far': [], 'mid': [], 'near': []}; cur = [None]
    def add(name, vf, mat, sm_=True): ob = bl.mesh(name, *vf, mats=[M[mat]], smooth=sm_); layers[cur[0]].append(ob); return ob
    def island(cx, cy, r, h, seed, z0=-9, trees=300, flat=.42):
        """Karst tower: steep fluted cliffs under a wooded crown."""
        n, m = 150, 60; G = np.zeros((n, m, 3)); th = np.linspace(0, 2 * np.pi, n + 1)[:-1]
        for i, a in enumerate(th):
            c, s_ = math.cos(a), math.sin(a)
            for j, t in enumerate(np.linspace(0, 1, m)):
                if t < .7: q = t / .7; rad = 1.25 - .55 * q ** .7; z = z0 + (h - z0) * q
                else: q = (t - .7) / .3; rad = .70 * (1 - q) ; z = h + .16 * r * math.sin(q * math.pi / 2) * (1 - flat)
                p = Vector((c * 2.2 + seed * 7, s_ * 2.2, z / r * .8)); f1 = mn.fractal(p, 1, 2, 5); f2 = abs(mn.noise(Vector((c * 7 + seed, s_ * 7, z / r * .6)))); k = 1 + .34 * f1 - .20 * f2 * (t < .75); G[i, j] = (cx + c * rad * r * k, cy + s_ * rad * r * k * .8, z + .10 * r * mn.fractal(p * 2.1, 1, 2, 4) * min(1, t * 2))
        v, f, _ = grid(G[::1], close_u=True); add('isl', (v, f), 'rock', False); N = vnormals(v, f); T = []; Pk = []
        idx = rng.permutation(len(v))
        for i in idx:
            if len(T) + len(Pk) > trees: break
            if v[i, 2] < z0 * .35 or (N[i, 2] < .25 and rng.random() < .72): continue
            sz = r * rng.uniform(.020, .046); b = blob(v[i] + [0, 0, sz * .5], sz); (Pk if rng.random() < .13 else T).append(b)
        add('trees', join(T), 'tree', True)
        if Pk: add('pink', join(Pk), 'pink', False)
        return h + .16 * r * (1 - flat)
    ico = None
    def blob(c, s_):
        nonlocal ico
        if ico is None:
            import bmesh; bm = bmesh.new(); bmesh.ops.create_icosphere(bm, subdivisions=2, radius=1); ico = (np.array([p.co for p in bm.verts]), [[q.index for q in f.verts] for f in bm.faces]); bm.free()
        k = 1 + .30 * np.array([mn.noise(Vector(p * 2.3 + c)) for p in ico[0]]); return ico[0] * k[:, None] * [s_, s_, s_ * rng.uniform(1.0, 1.7)] + c, ico[1]
    def temple(x, y, z, sc, tiers, w=1.25, rot=0.):
        c, s_ = math.cos(rot), math.sin(rot)
        for k, (v, f) in pagoda(tiers, w, .85, 1.0).items(): v = v * sc; v = np.stack([v[:, 0] * c - v[:, 1] * s_ + x, v[:, 0] * s_ + v[:, 1] * c + y, v[:, 2] + z], 1); add(k, (v, f), k, False)
    # far: small islands under the moon, with an arched bridge
    cur[0] = 'far'
    for x, y, r, h, sd, tr in ((-34, 150, 17, 5, 1, 150), (2, 138, 15, 7.5, 2, 220), (42, 158, 20, 4, 3, 150), (74, 170, 24, 9, 4, 130), (-78, 175, 26, 11, 5, 130), (17, 128, 6, -1, 6, 60)): z = island(x, y, r, h, sd, trees=tr)
    temple(1, 134, 9.0, 3.4, 2, 1.6, .15); temple(-9, 129, 4.0, 1.7, 1, 1.3, -.3); temple(10, 128, 3.2, 1.5, 1, 1.3, .3); temple(41, 148, 5.4, 2.6, 1, 1.9, -.2); temple(17, 126, .0, 1.5, 2, 1.1)
    br = []
    for i in range(7):
        x0 = 21 + i * 2.6; G = [(x0 + 1.3 + math.cos(a) * 1.02, math.sin(a) * 3.0 - 3.6) for a in np.linspace(0, math.pi, 12)]; br.append(box(x0 - .28, x0 + .28, 128, 129, -9, .8))
        for (xa, za), (xb, zb) in zip(G, G[1:]): v = [(x, y, z) for x, z in ((xa, za), (xb, zb), (xb, .8), (xa, .8)) for y in (128, 129)]; br.append((np.array(v), [[0, 2, 4, 6], [1, 7, 5, 3], [0, 1, 3, 2]]))
    br.append(box(20, 40, 127.8, 129.2, .8, 1.15)); add('bridge', join(br), 'stone', False)
    cur[0] = 'mid'
    island(-31, 74, 12, 5.5, 11, trees=900); temple(-30, 68, 6.6, 2.6, 2, 1.6, .25); temple(-37, 68, 3.6, 1.35, 1, 1.3, .1); temple(-22.6, 68, 2.6, 1.2, 1, 1.2, -.2)
    island(37, 66, 11.5, 11.0, 14, trees=900); temple(35.4, 60, 12.0, 2.5, 2, 1.5, -.3); temple(28.5, 61, 8.6, 1.2, 1, 1.3, -.2)
    cur[0] = 'near'
    island(-22, 40, 6.5, -.6, 21, trees=900); island(27, 43, 6.0, -2.2, 23, trees=800); island(-38, 46, 9, 3.2, 24, trees=700)
    cam = bpy.data.objects.new('c', bpy.data.cameras.new('c')); s.collection.objects.link(cam); s.camera = cam; cam.location = (0, -6.4, 1.5); cam.rotation_euler = (math.pi / 2, 0, 0); cam.data.angle = 2 * math.atan(FARW); s.render.resolution_x = 2560; s.render.resolution_y = 960; cam.data.clip_end = 1000; cam.data.shift_y = FARS
    s.render.image_settings.color_mode = 'RGBA'
    for k in layers:
        for q, obs in layers.items():
            for o in obs: o.hide_render = q != k
        s.render.filepath = f'{out}/layer_{k}.png'; bpy.ops.render.render(write_still=True)
FARW, FARS = .92, .09     # tan(half horizontal fov) and vertical lens shift of the layer camera; mirrored in assets/data

if __name__ == '__main__':
    out, what = sys.argv[1:3]; os.makedirs(out, exist_ok=True); far(out) if what == 'far' else __import__('terrace').build(out)
