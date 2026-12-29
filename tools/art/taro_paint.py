"""Paints Taro's atlas and writes the GLB. Usage: python taro_paint.py <out_dir> [atlas_size]"""
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import taro, bl, mh, numpy as np, bpy
from paint import *
from scipy.spatial import cKDTree
DENS = dict(skin=1.05, head=2.0, eyes=2., lids=1.6, feet=1.1, claws=1., shell=1.1, rim=.9, pants=.75, wraps=.9, guards=1.2, tunic=.8, strap=1., belt=1., medal=1.8, skirt=1.0, scarf=1., tails=.85, beard=.8, beads=1.)
GOLD = hexc('d9a84a'); JADE = hexc('3f7a72'); BELLY = hexc('b9ae78'); OCHRE = hexc('d98a1e'); CREAM = hexc('d8cbb0'); RED = hexc('c3161c')

def art_tail():
    k = Ink(256, 1024, 2)
    for o, w in ((.06, .014), (.12, .006)): k.line([(o, 0), (o, 1 - o * .3), (1 - o, 1 - o * .3), (1 - o, 0)], w)
    for y, r, a in ((.90, .24, 0), (.80, .19, 2.4), (.71, .15, 4.6), (.63, .11, 1)): k.spiral(.5 + .1 * np.sin(y * 40), y, r, 1.9, a, 1, .018); k.spiral(.5 - .22 * np.sin(y * 40), y - .045, r * .55, 1.5, a + 3, -1, .013)
    return k.arr()
def art_hem():
    k = Ink(384, 512)
    for o, w in ((.045, .012), (.10, .005)): k.line([(o, 1), (o, o), (1 - o, o), (1 - o, 1)], w)
    for i in range(5): x = .2 + .15 * i; k.spiral(x, .19, .055, 1.5, np.pi * (i % 2), 1 if i % 2 else -1, .009)
    return k.arr()

def scales(P, size, seed=0):
    """Voronoi scales on surface points: 0 at seams .. 1 in the middle, and a random value per scale."""
    rng = np.random.default_rng(seed); q = np.unique(np.round((P + rng.uniform(0, size, 3)) / size).astype(int), axis=0); C = (q + rng.uniform(-.38, .38, q.shape)) * size; t = cKDTree(C); d, i = t.query(P, k=2); return np.clip((d[:, 1] - d[:, 0]) / size * 1.7, 0, 1), rng.random(len(C))[i[:, 0]]

def paint(b, parts, T, mask, pid, keys, ao, S):
    p, n, uv = T[..., :3], T[..., 3:6], T[..., 6:8]; n = n / np.maximum(np.linalg.norm(n, axis=-1, keepdims=True), 1e-9); C = np.zeros((S, S, 3)); R = np.full((S, S), .7); M = np.zeros((S, S)); H = np.zeros((S, S)); J = b.head
    is_ = lambda *k: np.isin(pid, [keys.index(q) for q in k]); o = b.ho; HS = b.HS
    # --- reptile skin ---
    q = is_('skin', 'head', 'feet', 'lids'); P = p[q]; N = n[q]; f = fbm(P * 7); hd = (is_('head', 'lids'))[q]; big, r1 = scales(P, .021, 1); small, r2 = scales(P, .0105, 2); fine = hd | (np.linalg.norm(P - o, axis=1) < .2); e = np.where(fine, small, big); rv = np.where(fine, r2, r1)
    base = mix(hexc('2c5f63'), hexc('5c9a84'), np.clip(f * 1.3 - .15 + .25 * (rv - .5), 0, 1)); base = mix(base, hexc('234a5a'), sm(.1, .8, N[:, 1]) * .6)
    front = sm(-.25, -.75, N[:, 1]) * is_('skin')[q] * sm(.17, .10, abs(P[:, 0])); under = np.maximum(front, hd * sm(-.1, -.6, N[:, 2]) * sm(.02, -.02, P[:, 1] - o[1]) * .9); under = np.maximum(under, hd * sm(o[2] - .055 * HS, o[2] - .09 * HS, P[:, 2]) * sm(-.2, -.7, N[:, 1])); base = mix(base, BELLY, under * .85)
    beak = hd * sm(o[1] - .105 * HS, o[1] - .150 * HS, P[:, 1]) * sm(o[2] - .045 * HS, o[2] - .02 * HS, P[:, 2]); base = mix(base, hexc('8f8a5c'), beak * .7); seam = sm(.0, .30, e); lam = 1 - .8 * under * is_('skin')[q]
    C[q] = base * (.50 + .50 * seam)[:, None] * (.88 + .24 * rv)[:, None]; R[q] = .50 + .22 * (1 - seam) + .1 * f; H[q] = np.where(fine, .0011, .0019) * sm(0, .55, e) * lam * (1 - .8 * beak) + (fbm(P * 220, 2) - .5) * .0005
    pl = np.abs(np.mod((P[:, 2] - J['spine_01'][2]) / .062 + .12 * np.cos(P[:, 0] * 18), 1) - .5); g = sm(.47, .5, pl) * front; C[q] = mix(C[q], C[q] * .45, g); H[q] -= g * .003
    dark = hd * np.maximum(*[np.exp(-((np.linalg.norm(P - c, axis=1) - .026 * HS) / (.010 * HS)) ** 2) for c in b.eye]); C[q] = mix(C[q], C[q] * [.35, .35, .4], np.clip(dark, 0, 1) * .8)
    mz = hd * sm(.45, .15, ao[q]) * (P[:, 1] < o[1] + .02); C[q] = mix(C[q], hexc('2a1a18'), mz * .6)
    q = is_('eyes'); P = p[q]; ec = np.where(P[:, :1] > 0, b.eye[0], b.eye[1]); d = P - ec; rad = np.linalg.norm(d, axis=1).mean(); look = np.where(P[:, :1] > 0, [[.45, -.89, 0]], [[-.45, -.89, 0]]); u = d / rad; ax_ = (u * look).sum(1); rr = np.arccos(np.clip(ax_, -1, 1)); c = mix(hexc('f2b52a'), hexc('a85408'), sm(.25, .85, rr)); c = mix(c, hexc('1b120a'), sm(.85, 1.0, rr)); side = u - look * ax_[:, None]; hor = np.sqrt(side[:, 0] ** 2 + side[:, 1] ** 2); c = mix(c, hexc('050404'), sm(.30, .24, np.sqrt((hor * 1.5) ** 2 + (side[:, 2] * .85) ** 2)) * (ax_ > 0)); gl = np.exp(-((side[:, 2] - .28) / .11) ** 2 - ((hor - .2) / .11) ** 2) * (ax_ > 0); C[q] = mix(c, [1, 1, 1], np.clip(gl * 1.3, 0, 1)); R[q] = .1
    q = is_('claws'); C[q] = mix(hexc('6d5f45'), hexc('e6dcc0'), uv[q][:, 1]); R[q] = .35
    # --- carapace: growth rings of a tortoise scute, wound into a squared spiral ---
    q = is_('shell'); P = p[q]; r = np.arange(0); c = b.sc; tilt = taro.rotx(-9); l = (P - c) @ tilt; l = l / [.325, .270, .375]; rad = np.linalg.norm(l, axis=1); l /= rad[:, None]; e_ = np.arccos(np.clip(l[:, 1], -1, 1)) / (np.pi / 2); an = np.arctan2(l[:, 0], l[:, 2]); d, th, idx = taro.scute(e_ * np.sin(an), e_ * np.cos(an)); sp = .062; sgn = np.where(idx % 2 == 0, 1, -1); ph = (d + sgn * th / (2 * np.pi) * sp) / sp; ring = np.abs(np.mod(ph, 1) - .5) * 2
    line = sm(.62, .74, ring) * sm(.030, .045, d) ; f = fbm(P * 40); g = fbm(P * [16, 16, 120], 3); col = mix(hexc('2b1a10'), hexc('6d4522'), np.clip(.3 * f + sm(0, .2, d) * .5 + .3 * g, 0, 1)); C[q] = mix(col, GOLD * .85, line * (.75 + .25 * f)); M[q] = line * .85; R[q] = lerp(.42 + .2 * f, .34, line); H[q] = line * .0022 + sm(0, .035, d) * .008 + g * .0012; C[q] *= (.25 + .75 * sm(0, .03, d))[:, None]
    def cloth(q, col, rough=.85, k=.0032): P = p[q]; f = fbm(P * [12, 12, 8]); g = fbm(P * [90, 90, 40], 2); C[q] = mix(col * .68, col * 1.25, f) * (.88 + .24 * g[:, None]); R[q] = rough - .1 * g; H[q] = np.sin(P[:, 2] * 4200) * np.sin((P[:, 0] + P[:, 1]) * 4200) * .00016 + (fbm(P * [36, 36, 15], 3) - .5) * k
    def thread(q, m, col=GOLD): m = np.clip(m, 0, 1); C[q] = mix(C[q], col, m); R[q] = lerp(R[q], .36, m); M[q] = lerp(M[q], .75, m); H[q] += m * .0011
    def metal(q, col): P = p[q]; f = fbm(P * 45); C[q] = mix(col, col * .45, f * .7); M[q] = 1; R[q] = .30 + .28 * f; H[q] = (fbm(P * 160, 2) - .5) * .0008
    q = is_('rim'); C[q] = mix(hexc('6d4a22'), hexc('a67c3c'), fbm(p[q] * 25)); R[q] = .5; U = uv[q]; w = abs(np.mod(U[:, 0] * 24, 1) - .5); C[q] *= (.45 + .55 * sm(.5, .45, w))[:, None]; H[q] = sm(.5, .44, w) * .004
    ph_ = art_hem(); pt = art_tail()
    q = is_('pants'); cloth(q, CREAM); q = is_('wraps'); cloth(q, hexc('a8691c')); U = uv[q]; w = np.mod(U[:, 1] * 9 + U[:, 0], 1); H[q] += .004 * w; C[q] *= (.6 + .4 * sm(0, .2, w))[:, None]
    q = is_('guards'); metal(q, hexc('b98236')); P = p[q]; lz = fbm(P * 30); a_ = (np.stack([abs(P[:, 0]), P[:, 1], P[:, 2]], 1) - J['lowerarm_l']) @ (J['hand_l'] - J['lowerarm_l']) / ((J['hand_l'] - J['lowerarm_l']) @ (J['hand_l'] - J['lowerarm_l'])); w = sm(.05, .02, abs(a_ - .64)) + sm(.05, .02, abs(a_ - .92)) + sm(.02, .01, abs(a_ - .78)); H[q] += w * .003; C[q] = mix(C[q] * .55, C[q] * 1.1, np.clip(w, 0, 1))
    q = is_('tunic'); cloth(q, OCHRE); q = is_('strap'); cloth(q, hexc('5a1d16'), .6); U = uv[q]; thread(q, sm(.42, .36, abs(np.mod(U[:, 0] / .05, 1) - .5) + abs(U[:, 1] - .5) * 1.1) - sm(.30, .24, abs(np.mod(U[:, 0] / .05, 1) - .5) + abs(U[:, 1] - .5) * 1.1)); thread(q, sm(.36, .40, abs(U[:, 1] - .5)) * sm(.48, .45, abs(U[:, 1] - .5)))
    q = is_('belt'); cloth(q, hexc('6a221a'), .65); P = p[q]; an = np.arctan2(P[:, 0], -P[:, 1]); tw = np.sin(an * 26 + P[:, 2] * 120); H[q] += .004 * tw; C[q] *= (.75 + .25 * tw)[:, None]
    q = is_('medal'); metal(q, GOLD); q = is_('beads'); f = fbm(p[q] * 60); C[q] = mix(hexc('3a1c10'), hexc('8a4a22'), f); R[q] = .3
    q = is_('skirt'); cloth(q, OCHRE); U = uv[q]; thread(q, sample(ph_, U[:, 0], 1 - U[:, 1]), hexc('7a3a10')); M[q] *= .3
    q = is_('scarf'); cloth(q, RED, .8, .006); P = p[q]; H[q] += .0030 * np.sin(np.arctan2(P[:, 0], P[:, 1]) * 9 + P[:, 2] * 130)
    q = is_('tails'); cloth(q, RED, .75); U = uv[q]; thread(q, sample(pt, U[:, 0], U[:, 1]))
    q = is_('beard'); U = uv[q]; st = fbm(np.stack([U[:, 0] * 90, U[:, 1] * 1.5, p[q][:, 0] * 200], 1), 3); C[q] = mix(hexc('a9adb0'), hexc('fbfaf5'), sm(0, .5, U[:, 1]) * .6 + .5 * st); R[q] = .55; H[q] = (st - .5) * .002
    k = np.clip(ao, 0, 1)[..., None]; C *= np.where(is_('eyes')[..., None], .6 + .4 * k, .28 + .72 * k ** 1.15); C *= 1 + np.clip(ao - gaussian_filter(np.where(mask > 0, ao, .8), 5), 0, .3)[..., None] * 1.1; return C, R, M, H

if __name__ == '__main__':
    out = sys.argv[1]; S = int(sys.argv[2]) if len(sys.argv) > 2 else 2048
    bl.reset(); b, parts = taro.build(); objs, names = assemble(parts, DENS); T, mask, pid, keys = raster(objs, parts, S); ao = bake_ao(objs, S, ('skirt', 'tails', 'scarf', 'shell', 'rim', 'beard', 'eyes', 'lids', 'strap', 'beads')); C, R, M, H = paint(b, parts, T, mask, pid, keys, ao, S)
    N = normal_from_height(H, mask, texel_world(objs, parts, S, pid, keys)); orm = np.stack([ao, np.clip(R, .05, 1), M], -1); ob, rig = finish('taro', b, parts, objs, names, dict(color=dilate(C, mask), normal=N, orm=dilate(orm, mask)), out)
    export(f'{out}/taro.glb', ob, rig); bpy.ops.wm.save_as_mainfile(filepath=f'{out}/taro.blend'); print('coverage', mask.mean())
