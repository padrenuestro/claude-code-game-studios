"""Paints Kael's atlas and writes the GLB. Usage: python kael_paint.py <out_dir> [atlas_size]"""
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import kael, bl, mh, numpy as np, bpy
from paint import *

DENS = dict(head=2.6, hands=1.5, eyes=2.6, lashes=1., inner=.5, jacket=.95, pants=.75, boots=.8, shoes=.9, soles=.4, collar=1.3, mantle=1.25, bracers=1.6, sash=1.0, belt=1.3, clasp=2.4, skirt=1.15, tails=1.2, hair=.85, cap=.5, shins=1.5)
SIL = hexc('c3cbe0'); ROBE = hexc('30333f'); BLUE = hexc('2747d8'); SKIN = hexc('b97c55')

def art_panel():
    """Embroidery of one coat tail: double border with cloud scrolls gathering at the hem."""
    k = Ink(384, 640); e = .035
    for o, w in ((.035, .012), (.105, .005)): k.line([(o, 1), (o, .045 + o * .6), (.5, .012 + o * .6), (1 - o, .045 + o * .6), (1 - o, 1)], w)
    for y in np.arange(.30, 1, .075):
        for s in (0, 1): x = .070 if s == 0 else .930; k.spiral(x, y, .024, 1.1, 0 if s else np.pi, 1 if s else -1, .006)
    for s in (0, 1):
        f = lambda x: 1 - x if s else x; d = -1 if s else 1
        for cx, cy, r, a in ((.27, .125, .105, 0), (.43, .085, .070, 2), (.24, .235, .070, 1), (.20, .315, .045, 2.4), (.42, .165, .045, 4)): k.spiral(f(cx), cy, r, 1.6, a if not s else np.pi - a, d, .011)
        t = np.linspace(0, 1, 30); k.line([(f(.17 + .10 * np.sin(q * 3)), .27 + .20 * q) for q in t], .009); k.line([(f(.33 - .08 * np.sin(q * 2.6)), .20 + .16 * q) for q in t], .007); k.line([(f(.48 - .20 * q), .14 + .05 * np.sin(q * 6) + .06 * q) for q in t], .007)
    k.line([(.5, .10), (.5, .20)], .008); 
    return k.arr()
def art_band():
    k = Ink(512, 64)
    for i in range(8):
        x = (i + .5) / 8; k.spiral(x, .5, .030, 1.2, (i % 2) * np.pi, 1 if i % 2 else -1, .006)
    k.line([(0, .93), (1, .93)], .008); k.line([(0, .07), (1, .07)], .008); return k.arr()
def art_mantle():
    k = Ink(512, 256)
    for o, w in ((.05, .010), (.13, .004)): k.line([(o * .5, 0), (o * .5, 1 - o), (1 - o * .5, 1 - o), (1 - o * .5, 0)], w)
    for i in range(9): x = .1 + .1 * i; k.spiral(x, .74, .036, 1.3, np.pi * (i % 2), 1 if i % 2 else -1, .006)
    return k.arr()
def art_metal():
    k = Ink(512, 256)
    for i in range(6):
        x = (i + .5) / 6; k.spiral(x, .60, .060, 1.7, i % 2 * np.pi, 1 if i % 2 else -1, .010); k.spiral(x + .06, .30, .038, 1.4, np.pi * (1 - i % 2), -1 if i % 2 else 1, .008)
    for y in (.1, .15, .85, .9): k.line([(0, y), (1, y)], .008)
    return k.arr()

def paint(b, parts, T, mask, pid, keys, ao, S):
    p, n, uv = T[..., :3], T[..., 3:6], T[..., 6:8]; n = n / np.maximum(np.linalg.norm(n, axis=-1, keepdims=True), 1e-9); C = np.zeros((S, S, 3)); R = np.full((S, S), .7); M = np.zeros((S, S)); H = np.zeros((S, S)); x, y, z = p[..., 0], p[..., 1], p[..., 2]
    is_ = lambda *k: np.isin(pid, [keys.index(q) for q in k if q in keys])
    pan, ban, man, met = art_panel(), art_band(), art_mantle(), art_metal(); im = lambda f: np.asarray(Image.open(f'{mh.D}/textures/mpfb_{f}.jpg').convert('L'), float) / 255
    # skin
    q = is_('head', 'hands'); P = p[q]; N = n[q]; U = uv[q]; f1 = fbm(P * 60); c = mix(SKIN, SKIN * [.80, .62, .56], f1 * .35); hd = P[:, 2] > 1.44
    J = b.head; ez = parts['eyes'].v; el = ez[ez[:, 0] > 0]; er = ez[ez[:, 0] < 0]; EC = [(el.max(0) + el.min(0)) / 2, (er.max(0) + er.min(0)) / 2]
    face = sample(im('face'), U[:, 0], U[:, 1]) * hd; lips = sample(im('lips'), U[:, 0], U[:, 1]); c = mix(c, c * [1.02, .80, .74], face * sm(.0, .055, abs(P[:, 0])) * sm(.08, .03, abs(P[:, 0])) * sm(.045, .015, abs(P[:, 2] - EC[0][2] + .042)) * .7)
    c = mix(c, hexc('a8604f'), lips * .75); rr = .52 + .1 * f1 - .12 * lips
    for s, ec in ((1, EC[0]), (-1, EC[1])):
        dx = (P[:, 0] - ec[0]) * s; dz = P[:, 2] - ec[2]; front = (P[:, 1] < ec[1] + .02) & hd
        sh = np.exp(-(dx / .021) ** 2 - ((dz - .006) / .012) ** 2) * front; c = mix(c, c * [.52, .38, .38], np.clip(sh * .95, 0, 1))
        # brow: tapered stroke rising outward then falling
        t = (dx + .016) / .046; cz = .0135 + .0115 * np.clip(t, 0, 1) ** .9 - .012 * np.clip(t - .7, 0, 1); wd = .0062 * (1 - np.clip(t, 0, 1) ** 3) * sm(-.08, .12, t) ; hairs = .88 + .12 * np.sin((dx * 1.0 - dz * .8) * 2600)
        br = sm(1.25, .6, abs(dz - cz) / np.maximum(wd, 1e-5)) * (t > -.08) * (t < 1) * front; c = mix(c, hexc('33343f') * hairs[:, None], np.clip(br * .95, 0, 1)); rr = lerp(rr, .8, br)
    nails = sample(im('fingernails'), U[:, 0], U[:, 1]); c = mix(c, hexc('e2b59c'), nails * .7); H[q] = (fbm(P * 420, 2) - .5) * .0004; C[q] = c; R[q] = rr
    # eyes
    q = is_('eyes'); P = p[q]; ec = np.where(P[:, :1] > 0, EC[0], EC[1]); d = P - ec; rad = np.linalg.norm(d, axis=1).mean(); r = np.sqrt(d[:, 0] ** 2 + d[:, 2] ** 2) / rad; fr = d[:, 1] < 0; a = np.arctan2(d[:, 2], d[:, 0]); c = np.tile(hexc('b9b4b2'), (len(P), 1)); c = mix(c, hexc('c79a94'), sm(.6, 1.05, r) * .5)
    ir = mix(hexc('1f4f9c'), hexc('5f9fdc'), (.5 + .5 * np.sin(a * 23)) * .4 + .3 * sm(.1, -.3, d[:, 2] / rad)); c = mix(c, ir, sm(.55, .50, r) * fr); c = mix(c, hexc('0a1430'), sm(.42, .52, r) * sm(.60, .53, r) * fr); c = mix(c, hexc('04050a'), sm(.25, .21, r) * fr); gl = np.exp(-(((d[:, 0] / rad + .17) / .10) ** 2 + ((d[:, 2] / rad - .20) / .10) ** 2)); c = mix(c, [1, 1, 1], np.clip(gl * .8, 0, 1) * fr); C[q] = c; R[q] = .3
    q = is_('lashes'); C[q] = hexc('15141b'); R[q] = .8
    # cloth base with weave and a slow dye variation
    def cloth(q, col, rough=.82, weave=.00012, dye=.35):
        P = p[q]; U = uv[q]; f = fbm(P * [14, 14, 9]); g = fbm(P * [90, 90, 40], 2); C[q] = mix(col * .72, col * 1.35, f) * (.9 + .2 * g[:, None]); R[q] = rough - .1 * g; w = np.sin(P[:, 2] * 5200) * np.sin((P[:, 0] + P[:, 1]) * 5200); H[q] = w * weave + (fbm(P * [38, 38, 16], 3) - .5) * .0036 + (1 - abs(2 * fbm(P * [22, 22, 7] + 3.1, 2) - 1)) ** 4 * .0040
    def thread(q, m, col=SIL, k=1.):
        """Raised metallic embroidery."""
        m = np.clip(m, 0, 1) * k; C[q] = mix(C[q], col, m); R[q] = lerp(R[q], .34, m); M[q] = lerp(M[q], .75, m); H[q] += m * .0011
    q = is_('jacket'); cloth(q, ROBE); P = p[q]; nz = J['neck_01'][2]; vlim = np.interp(P[:, 2], [1.10, nz - .125, nz - .062, nz], [0, .040, .066, .070]); bl_ = (P[:, 1] < -.01) & (P[:, 2] > 1.16) & (abs(P[:, 0]) < vlim); C[q] = mix(C[q], BLUE * .55, bl_)
    # sleeve cuffs
    a_ = along2t(P, J); thread(q, sm(.012, .0, abs(a_ - .40)) + sm(.006, .0, abs(a_ - .34)))
    q = is_('inner'); cloth(q, BLUE * .6)
    q = is_('pants'); cloth(q, ROBE * .85, .85); P = p[q]; C[q] *= (.7 + .3 * sm(.3, .6, P[:, 2]))[:, None]; thread(q, sm(.004, .0015, abs(P[:, 2] - .345)) * .0)
    q = is_('collar'); cloth(q, ROBE * 1.1); U = uv[q]; thread(q, sample(ban, np.mod(U[:, 0] / .32, 1), U[:, 1]) * .95)
    q = is_('mantle'); cloth(q, ROBE * 1.15, .7); U = uv[q]; thread(q, sample(man, U[:, 0], 1 - (1 - U[:, 1])) )
    q = is_('skirt'); U = uv[q]; P = p[q]; cloth(q, ROBE); out = (n[q][:, 0] * P[:, 0] + n[q][:, 1] * (P[:, 1] - .02)) > 0; C[q] = np.where(out[:, None], C[q], mix(BLUE * .35, BLUE * .85, fbm(P * 12))); thread(q, sample(pan, U[:, 0], 1 - U[:, 1]) * out)
    q = is_('tails'); cloth(q, BLUE * .8, .6); U = uv[q]; thread(q, sm(.84, .90, U[:, 1]) * sm(.5, .3, abs(np.mod((U[:, 1]) * 26, 1) - .5) * 1.0) + sm(.06, .03, abs(abs(U[:, 0] - .5) - .42)) * 1.)
    q = is_('sash'); cloth(q, ROBE * 1.5, .7); P = p[q]; H[q] += .0025 * np.sin(P[:, 2] * 420 + 2 * np.sin(P[:, 0] * 14)); q = is_('belt'); cloth(q, hexc('3a3d4c'), .5); P = p[q]; an = np.arctan2(P[:, 0], -P[:, 1]); thread(q, sm(.35, .15, abs(np.mod(an * 9 / np.pi, 1) - .5) + abs(P[:, 2] - .978) * 38) )
    # metal
    def metal(q, col=hexc('aeb6c8')):
        P = p[q]; f = fbm(P * 45); C[q] = mix(col, col * .55, f * .6); M[q] = 1; R[q] = .28 + .25 * f; H[q] = (fbm(P * 160, 2) - .5) * .0006
    def engrave(q, m): m = np.clip(m, 0, 1); C[q] = mix(C[q], hexc('1c2233'), m * .85); R[q] = lerp(R[q], .6, m); H[q] -= m * .0012
    q = is_('bracers'); metal(q); P = p[q]; t = along2t(P, J); ax_ = np.stack([np.abs(P[:, 0]), P[:, 1], P[:, 2]], 1); a0, a1 = J['lowerarm_l'], J['hand_l']; dd = (a1 - a0) / np.linalg.norm(a1 - a0); e1 = np.cross(dd, [0, 0, 1]); e1 /= np.linalg.norm(e1); e2 = np.cross(dd, e1); an = np.arctan2((ax_ - a0) @ e1, (ax_ - a0) @ e2); engrave(q, sample(met, np.mod(an / (2 * np.pi) + .5, 1), sm(.3, .95, t)) )
    q = is_('shins'); metal(q); U = uv[q]; engrave(q, sample(met, np.mod(U[:, 0] * .5 + .02, 1), U[:, 1]) * (U[:, 1] < .74)); engrave(q, sm(.02, .008, abs(U[:, 1] - .76)))
    q = is_('clasp'); metal(q, hexc('dfe4f0')); q = is_('boots', 'shoes'); cloth(q, hexc('232430'), .5, .00006); P = p[q]; q = is_('soles'); C[q] = hexc('14151b'); R[q] = .7; P = p[q]; thread(q, sm(.004, .002, abs(P[:, 2] - .024)) * .5)
    # hair: root-to-tip gradient with strand streaks
    q = is_('hair'); U = uv[q]; P = p[q]; st = fbm(np.stack([U[:, 0] * 260, U[:, 1] * 1.5, U[:, 0] * 0], 1), 3); t = U[:, 1]; fine = .5 + .5 * np.sin(U[:, 0] * 620 + st * 9); c = mix(hexc('5b6076'), hexc('d9dce6'), np.clip(sm(.0, .7, t) * .60 + st * .80 + (fine - .5) * .30 - .18, 0, 1)); C[q] = c; R[q] = .42 + .2 * st; H[q] = (st - .5) * .0022
    q = is_('cap'); C[q] = hexc('6a7086'); R[q] = .8
    # occlusion both darkens and saturates crevices, as in the painted target
    k = np.clip(ao, 0, 1)[..., None]; shade = .28 + .72 * k ** 1.15; C *= np.where(is_('eyes')[..., None], .55 + .45 * k, shade); edge = np.clip(ao - gaussian_filter(np.where(mask > 0, ao, .8), 5), 0, .3)[..., None]; C *= 1 + edge * 1.2
    return C, R, M, H

def along2t(P, J): a, c = J['lowerarm_l'], J['hand_l']; d = c - a; return ((np.stack([abs(P[:, 0]), P[:, 1], P[:, 2]], 1) - a) @ d) / (d @ d)

if __name__ == '__main__':
    out = sys.argv[1]; S = int(sys.argv[2]) if len(sys.argv) > 2 else 2048
    bl.reset(); b, parts = kael.build(); objs, names = assemble(parts, DENS); T, mask, pid, keys = raster(objs, parts, S)
    ao = bake_ao(objs, S, ('skirt', 'tails', 'mantle', 'hair', 'eyes', 'lashes')); C, R, M, H = paint(b, parts, T, mask, pid, keys, ao, S)
    me = objs['jacket'].data; tw = texel_world(objs, parts, S, pid, keys); N = normal_from_height(H, mask, tw)
    orm = np.stack([ao, np.clip(R, .05, 1), M], -1); ob, rig = finish('kael', b, parts, objs, names, dict(color=dilate(C, mask), normal=N, orm=dilate(orm, mask)), out)
    export(f'{out}/kael.glb', ob, rig); bpy.ops.wm.save_as_mainfile(filepath=f'{out}/kael.blend'); print('coverage', mask.mean())
