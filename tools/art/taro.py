"""Builds Taro: a shell-backed river guardian with a jade blade."""
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy, bl, mh, numpy as np
from char import *
from kael import chain, pad, shell, along2
from skimage.measure import marching_cubes
from scipy.ndimage import gaussian_filter, gaussian_filter1d

T = {'macrodetails/caucasian-male-young': 1, 'macrodetails/universal-male-young-maxmuscle-averageweight': .55, 'macrodetails/universal-male-young-maxmuscle-maxweight': .45,
 'macrodetails/height/male-young-maxmuscle-averageweight-minheight': .55, 'torso/torso-scale-horiz-incr': .8, 'torso/torso-scale-depth-incr': .6, 'hands/l-hand-scale-incr': 1.1, 'hands/r-hand-scale-incr': 1.1}

def sdf_mesh(fn, lo, hi, h=.006, sm_=0.):
    ax = [np.arange(a, b_, h) for a, b_ in zip(lo, hi)]; X = np.stack(np.meshgrid(*ax, indexing='ij'), -1); d = fn(X)
    if sm_: d = gaussian_filter(d, sm_)
    v, f, n, _ = marching_cubes(d, 0, spacing=(h,) * 3); return v + lo, [list(q) for q in f]
def ell(X, c, r, R=None):
    q = X - np.asarray(c, float)
    if R is not None: q = q @ R
    r = np.asarray(r, float); k = np.linalg.norm(q / r, axis=-1); return (k - 1) * r.min() * np.clip(k, .6, 1.6) ** 0
def cap(X, a, b, ra, rb):
    a, b = np.asarray(a, float), np.asarray(b, float); d = b - a; t = np.clip(((X - a) @ d) / (d @ d), 0, 1); return np.linalg.norm(X - a - t[..., None] * d, axis=-1) - (ra + (rb - ra) * t)
def su(a, b, k): h = np.clip(.5 + .5 * (b - a) / k, 0, 1); return b * (1 - h) + a * h - k * h * (1 - h)
def ss(a, b, k): return -su(-a, b, k)
def rotx(d): a = np.radians(d); return np.array([[1, 0, 0], [0, np.cos(a), -np.sin(a)], [0, np.sin(a), np.cos(a)]])

SHELL = (.375, .375, .425)   # half width, depth, half height
SC = [(0, 0), (0, .46), (0, -.46), (0, .88), (0, -.88)] + [(s * .48, q) for s in (1, -1) for q in (.24, -.24)] + [(s * .40, q) for s in (1, -1) for q in (.68, -.68)] + [(s * .90, q) for s in (1, -1) for q in (0, .44, -.44)]
def scute(px, pz):
    """Distance to the nearest scute seam and the angle around the scute centre (tortoise carapace layout)."""
    P = np.stack([px, pz], -1); C = np.array(SC, float); d = np.linalg.norm(P[..., None, :] - C, axis=-1); o = np.argsort(d, -1); a = C[o[..., 0]]; b_ = C[o[..., 1:4]]
    m = (a[..., None, :] + b_) / 2; n = b_ - a[..., None, :]; n = n / np.linalg.norm(n, axis=-1, keepdims=True); e = ((m - P[..., None, :]) * n).sum(-1).min(-1)
    q = P - a; return np.maximum(e, 0), np.arctan2(q[..., 0], q[..., 1]), o[..., 0]

def project_uv(v, f, reduce=None, angle=60):
    """Decimate then unwrap with Blender; returns v, f, uv."""
    ob = bl.mesh('t', v, f)
    if reduce: m = ob.modifiers.new('d', 'DECIMATE'); m.ratio = reduce; bl.apply_mods(ob)
    bl.activate(ob); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.smart_project(angle_limit=np.radians(angle), island_margin=.01); bpy.ops.object.mode_set(mode='OBJECT')
    p = from_obj(ob, ['_']); bpy.data.objects.remove(ob); return p.v, p.f, p.uv

def build():
    b = Body(T); nm = list(b.bones); parts = {}; v = b.v; x, y, z = v.T; ax = abs(x); J = b.head
    fing = b.w(*[k for k in nm if k.startswith(('thumb', 'index', 'middle', 'ring', 'pinky'))]); hand = fing + b.w('hand_l', 'hand_r'); la = b.w('lowerarm_l', 'lowerarm_r'); ua = b.w('upperarm_l', 'upperarm_r'); arm = hand + la + ua
    m3 = np.stack([ax, y, z], 1); al = lambda a, c: ((m3 - J[a]) @ (J[c] - J[a])) / ((J[c] - J[a]) @ (J[c] - J[a])); fa = al('lowerarm_l', 'hand_l'); nz = J['neck_01'][2]; sh = J['upperarm_l'][2]; hip = J['thigh_l'][2]; kn = J['calf_l'][2]; print('neck', nz, 'shoulder', J['upperarm_l'], 'hip', hip, 'knee', kn, 'sp3', J['spine_03'])
    body_ob = b.cut(z > 0).to_obj('collider')
    # --- scaled skin: chest and arms, thickened fingers ---
    sk = b.cut(((z > hip) | (hand > .1)) & (b.w('head') < .3) & (z < nz + .05)); sk.smooth(2, .4); sk.inflate(.004 + .006 * fing[sk.src] + .004 * hand[sk.src] + .010 * (la + ua)[sk.src]); parts['skin'] = sk
    # --- head and neck: an implicit sculpt, turtle anatomy (beak, no ears, heavy lids) ---
    o = np.array([0, J['head'][1] - .055, nz + .150]); R = rotx(0)
    HS = 1.24; hb = np.array([0, J['neck_01'][1] + .0, nz - .015])
    def head(X):
        q = (X - hb) / HS + hb; q[..., 0] = abs(q[..., 0]); c = o
        d = ell(q, c + [0, .018, .020], (.086, .118, .064)); d = su(d, ell(q, c + [0, -.085, .002], (.062, .082, .052)), .045)
        d = su(d, ell(q, c + [0, -.135, -.012], (.034, .050, .038)), .030); d = su(d, cap(q, c + [0, -.172, .000], c + [0, -.184, -.034], .018, .007), .018); d = su(d, ell(q, c + [0, -.070, -.045], (.058, .095, .034)), .022)   # jaw
        d = su(d, ell(q, c + [.052, .000, -.022], (.046, .064, .050)), .03)                     # cheek muscle
        d = su(d, cap(q, c + [.014, -.112, .040], c + [.084, -.030, .068], .021, .025), .016)   # brow ridge
        d = su(d, cap(q, c + [0, .045, .000], [0, .035, nz - .06], .078, .115), .06)            # neck
        d = ss(d, ell(q, c + [.058, -.070, .024], (.022, .024, .014)), .010)                    # eye socket
        g = abs(q[..., 2] - (c[2] - .026 - .008 * np.cos((q[..., 1] - c[1] + .13) * 24) - .30 * np.clip(q[..., 1] - c[1] + .085, 0, 1))) - .0028; g = np.maximum(g, q[..., 1] - (c[1] - .004)); g = np.maximum(g, -(d + .012)); d = ss(d, g, .004)   # mouth
        d = ss(d, ell(q, c + [.013, -.172, .010], (.006, .008, .005)), .004)                    # nostril
        for i in range(4): d = d + .0022 * np.exp(-((q[..., 2] - (nz + .02 + .030 * i) + .35 * (q[..., 1])) / .006) ** 2) * (q[..., 2] < c[2] - .01) * 1.0
        return d
    hv, hf = sdf_mesh(head, np.array([-.21, o[1] - .30, nz - .12]), np.array([.21, o[1] + .30, o[2] + .26]), .0060, .7); hv, hf, huv = project_uv(hv, hf, .28)
    W = np.zeros((len(hv), len(nm))); t = sm(nz + .04, nz + .15, hv[:, 2] - .25 * (hv[:, 1] - J['neck_01'][1])); t2 = sm(nz - .06, nz + .02, hv[:, 2]); W[:, nm.index('head')] = t; W[:, nm.index('neck_01')] = (1 - t) * t2; W[:, nm.index('spine_03')] = (1 - t) * (1 - t2)
    h = Part.raw(hv, hf, huv, W, nm); h.n = vnormals(hv, hf); parts['head'] = h; b.ho = o0 = hb + (o - hb) * HS; b.HS = HS
    def ball(c, r, k=14):
        th = np.linspace(0, 2 * np.pi, k + 1)[:-1]; return loft([np.stack([c[0] + np.cos(th) * r * np.sin(a), c[1] - r * np.cos(a) + 0 * th, c[2] + np.sin(th) * r * np.sin(a)], 1) for a in np.linspace(np.pi - .02, .02, 9)], 1)
    b.eye = [o0 + np.array([s * .055, -.066, .025]) * HS for s in (1, -1)]; parts['eyes'] = merge([rigid(*ball(c, .0180 * HS), nm, head=1) for c in b.eye])
    lids = []
    for c, s in zip(b.eye, (1, -1)):
        U, V = 13, 6; G = np.zeros((U, V, 3)); 
        for up, a0, a1 in ((1, .10, 1.7), (-1, .42, 1.6)):
            for i, u in enumerate(np.linspace(-1.5, 1.5, U)):
                for j, t in enumerate(np.linspace(a0, a1, V)): e_ = t * up + (.34 * u * -s if up > 0 else 0); G[i, j] = c + np.array([np.sin(u) * np.cos(e_), -np.cos(u) * np.cos(e_), np.sin(e_)]) * .0203 * HS
            lids.append(rigid(*shell(G if up > 0 else G[::-1], .004), nm, head=1))
    parts['lids'] = merge(lids)
    # --- feet: broad, three clawed toes ---
    ft = []; cl = []
    for s in (1, -1):
        A = J['foot_l'] * [s, 1, 1]; K = J['calf_l'] * [s, 1, 1]
        def foot(X):
            d = cap(X, A + [0, .0, .02], A * .55 + K * .45, .062, .070); d = su(d, ell(X, [A[0] + s * .008, A[1] - .055, .050], (.075, .115, .052)), .05); d = su(d, ell(X, [A[0], A[1] + .040, .040], (.052, .055, .042)), .04)
            for i in (-1, 0, 1): d = su(d, cap(X, [A[0] + s * .008 + i * .040, A[1] - .11, .042], [A[0] + s * .008 + i * .060, A[1] - .185 + .018 * abs(i), .030], .032, .027), .018)
            return np.maximum(d, .002 - X[..., 2])
        fv, ff = sdf_mesh(foot, np.array([A[0] - .14, A[1] - .25, -.01]), np.array([A[0] + .14, A[1] + .14, kn * .62]), .008, .7); fv, ff, fuv = project_uv(fv, ff, .30); W = np.zeros((len(fv), len(nm))); sf = 'l' if s > 0 else 'r'
        t = sm(A[2] + .10, A[2] + .02, fv[:, 2]); t3 = sm(A[1] - .09, A[1] - .14, fv[:, 1]) * t; W[:, nm.index('calf_' + sf)] = 1 - t; W[:, nm.index('foot_' + sf)] = t - t3; W[:, nm.index('ball_' + sf)] = t3; q = Part.raw(fv, ff, fuv, W, nm); q.n = vnormals(fv, ff); ft.append(q)
        for i in (-1, 0, 1): c0 = np.array([A[0] + s * .008 + i * .061, A[1] - .192 + .018 * abs(i), .034]); cl.append(claw(c0, np.array([i * .10, -1, -.28]), .044, .0145, nm, {'ball_' + sf: 1}))
        for f_ in ('thumb', 'index', 'middle', 'ring', 'pinky'):
            k = f'{f_}_03_{sf}'; d = b.tail[k] - b.head[k]; d /= np.linalg.norm(d); tip = sk.v[sk.W[:, nm.index(k)] > .5]; far = tip[np.argsort(-(tip @ d))[:6]].mean(0); cl.append(claw(far - d * .003, d + [0, 0, -.15], .026, .0085, nm, {k: 1}))
    parts['feet'] = merge(ft); parts['claws'] = merge(cl)
    # --- shell ---
    c = np.array([0, J['spine_03'][1] + .070, J['spine_03'][2] + .050]); b.sc = c; rx, ry, rz = SHELL; tilt = rotx(-9); U, V = 73, 25; G = np.zeros((U, V, 3)); th = np.linspace(0, 2 * np.pi, U)
    for i, a in enumerate(th):
        for j, r in enumerate(np.linspace(0, 1, V)): e_ = r * np.pi / 2; bump = 1 + .070 * (sm(.0, .11, scute(np.array([r * np.sin(a)]), np.array([r * np.cos(a)]))[0][0]) - .5) * sm(1., .85, r); q = bump * np.array([np.sin(a) * np.sin(e_) * rx, np.cos(e_) * ry, np.cos(a) * np.sin(e_) * rz * (1.04 if np.cos(a) < 0 else .96)]); G[i, j] = c + tilt @ q
    vv, ff, uu = grid(G[:-1][::-1], close_u=True); q = rigid(vv, ff, uu, nm, spine_03=.75, spine_02=.25); parts['shell'] = q
    rim = [[G[i % (U - 1), -1] + (G[i % (U - 1), -1] - c) * k + tilt @ np.array([0, h_, 0]) for i in range(U - 1)] for k, h_ in ((-.10, .030), (.01, .034), (.050, .012), (.045, -.016), (-.02, -.030), (-.30, -.050), (-.60, -.035), (-.98, -.030))]; parts['rim'] = rigid(*loft([np.array(r) for r in rim][::-1], 1), nm, spine_03=.75, spine_02=.25)
    # --- trousers: cream, gathered below the knee ---
    pz = kn - .15; pt = b.cut((z > pz) & (z < hip + .20) & (arm < .1)); pt.smooth(4); pt.n = vnormals(pt.v, pt.f); Z = pt.v[:, 2]; blo = .018 + .075 * sm(hip + .05, hip - .20, Z) * sm(pz, pz + .13, Z); nn = pt.n.copy(); inn = np.sign(pt.v[:, 0]) * nn[:, 0] < 0; nn[:, 0] *= np.where(inn, .35, 1.1); nn[:, 2] *= .2
    pt.v = pt.v + nn * blo[:, None]; pt.smooth(6); pt = subdiv(pt, 1); po = pt.to_obj('pt'); Z = pt.v[:, 2]; pin = np.zeros(len(pt.v)); pin[list(border(pt.f))] = 1; pin = np.maximum(pin, sm(hip + .06, hip + .13, Z)); pin = np.maximum(pin, sm(pz + .03, pz + .01, Z))
    pt.v = cloth(po, pin, body_ob, 42, grow=.27, bend=.05, tension=8, gravity=1.5); pt.n = vnormals(pt.v, pt.f); pt.smooth(1); parts['pants'] = pt; bpy.data.objects.remove(po)
    side = np.where(pt.W[:, nm.index('thigh_l')] + pt.W[:, nm.index('calf_l')] >= pt.W[:, nm.index('thigh_r')] + pt.W[:, nm.index('calf_r')], 1, -1); low = pt.v[:, 2] < hip - .10        # wide legs meet in the middle: a vertex belongs to the leg that moves it, not to the half it lies in
    pt.v[low, 0] = side[low] * np.maximum(pt.v[low, 0] * side[low], .006)
    far = {1: [nm.index('thigh_r'), nm.index('calf_r')], -1: [nm.index('thigh_l'), nm.index('calf_l')]}; own = {1: nm.index('thigh_l'), -1: nm.index('thigh_r')}
    for s in (1, -1): q = low & (side == s); pt.W[q, own[s]] += pt.W[q][:, far[s]].sum(1); pt.W[np.ix_(q, far[s])] = 0
    zk = J['calf_l'][2]; fr_ = sm(.05, -.05, pt.v[:, 1] - J['calf_l'][1]); m = sm(zk + .035 + .050 * fr_, zk - .050 - .010 * fr_, pt.v[:, 2])
    for s in (1, -1):        # less cloth in the hollow of the knee, so bending it does not push a flap out in front
        q = side == s; c_ = J['calf_l'] * [s, 1, 1]; d_ = (pt.v[q] - c_) * [1, 1, 0]; r_ = np.linalg.norm(d_, axis=1); k = sm(zk + .20, zk + .03, pt.v[q][:, 2]); lim = .092 + .012 * fr_[q]; pt.v[q] += d_ * ((np.minimum(lim / r_, 1) - 1) * k)[:, None]       # the gathered hem rides on the shin, so a lifted knee stays closed
    for sd in ('l', 'r'): a_, c_ = nm.index('thigh_' + sd), nm.index('calf_' + sd); tot = pt.W[:, a_] + pt.W[:, c_]; c_w = tot * m; pt.W[:, c_] = c_w; pt.W[:, a_] = tot - c_w
    for s in (1, -1):        # the hem closes on the shin: no open cup when the knee comes up
        q = side == s; A = J['foot_l'] * [s, 1, 1]; K = J['calf_l'] * [s, 1, 1]; P_ = pt.v[q]; t = np.clip(((P_ - A) @ (K - A)) / ((K - A) @ (K - A)), 0, 1.2); cc = A + (K - A) * t[:, None]; d_ = P_ - cc; r_ = np.linalg.norm(d_, axis=1); k = sm(pz + .065, pz + .012, P_[:, 2]); goal = .066 + .030 * sm(pz + .012, pz + .05, P_[:, 2]); pt.v[q] = cc + d_ * (1 + (np.minimum(goal / r_, 1) - 1) * k)[:, None]
    pt.n = vnormals(pt.v, pt.f)
    # shin wraps
    wr = []
    for s in (1, -1):
        A = J['foot_l'] * [s, 1, 1]; K = J['calf_l'] * [s, 1, 1]; rings = []
        for i, t in enumerate(np.linspace(.20, .90, 16)): cc = A + (K - A) * t; r = .073 + .006 * (i % 2) + .006 * t; th2 = np.linspace(0, 2 * np.pi, 21)[:-1]; rings.append(np.stack([cc[0] + np.cos(th2) * r, cc[1] + np.sin(th2) * r, cc[2] + .010 * np.sin(th2 + i * .4)], 1))
        wr.append(rigid(*loft(rings, 1), nm, **{('calf_l' if s > 0 else 'calf_r'): 1}))
    parts['wraps'] = merge(wr)
    # forearm guards
    gd = []; ss_ = Surf(sk)
    for s in (1, -1):
        E = J['lowerarm_l'] * [s, 1, 1]; Hn = J['hand_l'] * [s, 1, 1]; dr = (Hn - E) / np.linalg.norm(Hn - E); e1 = np.cross(dr, [0, 1, 0]); e1 /= np.linalg.norm(e1); e2 = np.cross(dr, e1); th4 = np.linspace(0, 2 * np.pi, 25)[:-1] * s
        for t0, t1 in ((.50, .57), (.66, .90)):
            R_ = []
            for t, o_ in ((t0, .000), (t0, .009), (t0 + .02, .014), (t0 + .035, .009), (t1 - .035, .009), (t1 - .02, .014), (t1, .009), (t1, .000)):
                cc = E + (Hn - E) * t; ds = np.cos(th4)[:, None] * e1 + np.sin(th4)[:, None] * e2; P_, N_ = ss_.ray(cc + ds * .16, -ds); r_ = np.linalg.norm(P_ - cc, axis=1); r_ = np.minimum(r_, np.median(r_) * 1.25); r_ = (np.roll(r_, 1) + np.roll(r_, -1) + r_ * 2) / 4; R_.append(cc + ds * (r_ + o_)[:, None])
            gd.append(rigid(*loft(R_, 1), nm, **{('lowerarm_l' if s > 0 else 'lowerarm_r'): 1}))
    parts['guards'] = merge(gd)
    # --- ochre tunic, open on the left shoulder ---
    dg = (x * .9 + (z - (J['spine_03'][2] + .02)) * .55)           # diagonal: covers his right shoulder
    tm = b.cut((z > hip - .02) & (z < nz + .01) & (arm < .35) & (b.w('head', 'neck_01') < .5) & ((dg < .055) | (z < J['spine_02'][2] + .015))); tm.smooth(3); tm.n = vnormals(tm.v, tm.f); tm.inflate(.026); tm.smooth(4); tm = subdiv(tm, 1); to = tm.to_obj('tm'); pin = np.zeros(len(tm.v)); pin[list(border(tm.f))] = 1; pin = np.maximum(pin, sm(hip + .08, hip + .02, tm.v[:, 2]))
    tm.v = cloth(to, pin, body_ob, 34, grow=.11, bend=.2, tension=10); tm.n = vnormals(tm.v, tm.f); tm.smooth(1); parts['tunic'] = tm; bpy.data.objects.remove(to)
    s0 = Surf(parts['tunic'], parts['skin']); yy = lambda *p: p
    fz = J['spine_03'][2]; path = [(-.10, .13, sh + .055), (-.125, .02, sh + .095), (-.10, -.12, sh + .02), (-.03, -.22, fz + .06), (.06, -.24, fz - .04), (.16, -.20, fz - .13), (.23, -.06, hip + .13)]; parts['strap'] = band(s0, path, .062, .006, .008, 46, 4)
    # belt: twisted rope, medallion, beads
    w2 = Surf(parts['tunic'], parts['pants']); th = np.linspace(0, 2 * np.pi, 41)[:-1]
    def ring(z0, off):
        q = np.stack([np.cos(th) * .7, np.sin(th) * .7, np.full(40, z0)], 1); d = np.array([0, 0, z0]) - q; d /= np.linalg.norm(d, axis=1, keepdims=True); P, N = w2.ray(q, d); r = P - d * off
        for _ in range(5): r = (np.roll(r, 1, 0) + np.roll(r, -1, 0) + 2 * r) / 4
        return r
    bz = hip + .085; zz = np.linspace(-.045, .045, 9); rg = [ring(bz + q, .010 + .016 * np.sqrt(max(0, 1 - (q / .052) ** 2)) + .004 * np.sin(i * 2.4)) for i, q in enumerate(zz)]; vv = loft(rg, .12); bs = Surf(b.cut(z > 0)); q = Part.raw(*vv, bs.weights(vv[0]), nm); q.n = vnormals(q.v, q.f); parts['belt'] = q
    fr = ring(bz, .034)[30]; fr[0] = .055
    from kael import moon_clasp
    th3 = np.linspace(0, 2 * np.pi, 25)[:-1]; med = loft([np.stack([fr[0] + np.cos(th3) * r, np.full(24, fr[1] - h_), fr[2] - .075 + np.sin(th3) * r], 1) for r, h_ in ((.062, 0), (.062, .012), (.052, .018), (.045, .010), (.025, .010), (.017, .018), (.001, .020))], 1); md = rigid(*med, nm, pelvis=1); parts['medal'] = md
    skirts(b, parts, ring, nm, hip, kn); scarf(b, parts, nm, s0, nz, sh); beard(b, parts, nm, o0, HS)
    bead = []; names = nm
    for i, t in enumerate(np.linspace(0, 1, 17)): a = -1.0 + 1.9 * t; rb = ring(bz - .055, .060); ix_ = np.mod((a + np.pi * 1.5) / (2 * np.pi) * 40, 40); i0 = int(ix_); e_ = rb[i0 % 40] + (rb[(i0 + 1) % 40] - rb[i0 % 40]) * (ix_ - i0); cc = e_ + [0, -.030 * np.sin(np.pi * t), -.125 * np.sin(np.pi * t)]; bead.append(rigid(*ball(cc, .0175 if i % 4 else .024, 8), nm, pelvis=1))
    parts['beads'] = merge(bead); bpy.data.objects.remove(body_ob); return b, parts

def claw(c, d, L, r, nm, w):
    d = d / np.linalg.norm(d); a = np.cross(d, [0, 0, 1.]); a /= np.linalg.norm(a); u = np.cross(a, d); R = []; th = np.linspace(0, 2 * np.pi, 9)[:-1]
    for t in np.linspace(0, 1, 5): cc = c + d * L * (t - .25) - u * .30 * L * t * t; k = r * (1 - t) ** .7 + .0006; R.append(np.array([cc + (a * np.cos(q) + u * np.sin(q) * .8) * k for q in th]))
    return rigid(*loft(R, 1), nm, **w)

SK_N, SK_SEG = 8, 5
def skirts(b, parts, ring, nm, hip, kn):
    top = ring(hip + .050, .012); th = np.linspace(0, 2 * np.pi, 41)[:-1]
    def tp(a): t = np.mod(a - np.pi / 2, 2 * np.pi); return np.array([np.interp(t, np.r_[th, 2 * np.pi], np.r_[top[:, k], top[0, k]]) for k in range(3)])
    L = hip - kn + .12
    def pos(a, t, off=0): d = np.array([np.sin(a), -np.cos(a), 0]); return tp(a) + d * (.02 * t + .10 * t ** 1.3 + off) + [0, 0, -L * t]
    for i in range(SK_N): a = (i + .5) * 2 * np.pi / SK_N; chain(b, f'sk{i}', [pos(a, t) for t in np.linspace(0, 1, SK_SEG + 1)], 'pelvis')
    names = nm + [q[0] for q in b.extra_bones]; out = []
    for a0, a1, ex in ((-.42, .62, .12), (2.35, 3.93, .10), (.95, 2.0, -.22), (-2.0, -.80, -.22)):
        U, V = 15, 15; G = np.zeros((U, V, 3)); W = np.zeros((U * V, len(names)))
        for i, u in enumerate(np.linspace(0, 1, U)):
            a = a0 + (a1 - a0) * u
            for j, t in enumerate(np.linspace(0, 1, V)):
                tt = t * (1 + ex + .05 * np.sin(u * 9 + a0) - .06 * abs(2 * u - 1)); G[i, j] = pos(a, tt, .012 * np.sin(u * 11 + a0 * 5) * t); q = np.mod(a / (2 * np.pi) * SK_N - .5, SK_N); i0 = int(q) % SK_N; fr = q - int(q)
                for c, w in ((i0, 1 - fr), ((i0 + 1) % SK_N, fr)):
                    s = np.clip(tt, 0, .999) * SK_SEG; k = int(s); e = s - k; k0, k1 = (k, k + 1) if e > .5 else (k - 1, k); f = e - .5 if e > .5 else e + .5
                    W[i * V + j, names.index('pelvis' if k0 < 0 else f'sk{c}_{k0}')] += w * (1 - f); W[i * V + j, names.index(f'sk{c}_{min(k1, SK_SEG - 1)}')] += w * f
        v, f, uv = shell(G, .006); p = Part.raw(v, f, uv, np.concatenate([W, W]), names); p.n = vnormals(v, f); out.append(p)
    parts['skirt'] = merge(out)

def scarf(b, parts, nm, surf, nz, sh):
    """Wrapped neck roll plus two long wind-borne tails."""
    th = np.linspace(0, 2 * np.pi, 57)[:-1]; R = []
    for i, a in enumerate(np.linspace(0, 2 * np.pi, 25)):
        rr = .058 + .010 * np.sin(a * 5) ; q = np.stack([np.sin(th) * (.150 + .010 * np.sin(th * 3)), .012 - np.cos(th) * .150, nz + .015 - .070 * np.cos(th) + .012 * np.sin(th * 2)], 1); o_ = np.stack([np.sin(th), -np.cos(th), 0 * th], 1); tw = a + th * 1.0 * 0
        R.append(q + o_ * (np.cos(tw) * rr * (1 + .13 * np.sin(th * 3 + a * 5) + .08 * np.sin(th * 8 - a * 3)))[:, None] + np.array([0, 0, 1.]) * (np.sin(tw) * rr * .95 * (1 + .12 * np.sin(th * 2 + a * 6)))[:, None])
    vv = loft(R, 1); p = Part.raw(*vv, np.zeros((len(vv[0]), len(nm))), nm); p.W[:, nm.index('spine_03')] = .75; p.W[:, nm.index('neck_01')] = .25; p.n = vnormals(p.v, p.f); parts['scarf'] = p
    tl = []
    for i, (o_, d, L, wd) in enumerate((((.12, .13, nz + .03), (.40, .92, -.05), 1.05, .075), ((.06, .16, nz + .0), (.18, .95, -.35), .92, .070))):
        d = np.array(d) / np.linalg.norm(d); o_ = np.array(o_); N = 9; pts = [o_ + d * L * t + [0, .10 * np.sin(np.pi * min(t * 2, 1)), .05 * np.sin(t * 5)] for t in np.linspace(0, 1, N + 1)]; chain(b, f'scarf{i}', pts, 'spine_03'); names = nm + [q[0] for q in b.extra_bones]
        U, V = 8, 34; G = np.zeros((U, V, 3)); W = np.zeros((U * V, len(names))); sd = np.array([0, .15, 1.])
        for r, u in enumerate(np.linspace(-1, 1, U)):
            for j, t in enumerate(np.linspace(0, 1, V)):
                s = min(t, .9999) * N; k = int(s); e = s - k; w_ = wd * (.45 + .55 * sm(0, .35, t)) * (1 + .0 * t); G[r, j] = pts[k] + (pts[k + 1] - pts[k]) * e + sd * u * w_ + np.array([.014 * np.sin(u * 4 + t * 7) * sm(0, .2, t), 0, 0]) + d * (.07 * abs(u) * t)
                k0, k1 = (k, min(k + 1, N - 1)) if e > .5 else (max(k - 1, 0), k); f = e - .5 if e > .5 else e + .5; W[r * V + j, names.index(f'scarf{i}_{k0}')] += 1 - f; W[r * V + j, names.index(f'scarf{i}_{k1}')] += f
        v, f, uv = shell(G, .004); p = Part.raw(v, f, uv, np.concatenate([W, W]), names); p.n = vnormals(v, f); tl.append(p)
    pad(tl, names); parts['tails'] = merge(tl)

def beard(b, parts, nm, o, HS):
    rng = np.random.default_rng(3); ch = [o + [0, -.120, -.070], o + [0, -.128, -.130], o + [0, -.118, -.200], o + [0, -.098, -.280]]; ch = [o + (np.array(q) - o) * HS for q in ch]; chain(b, 'beard', ch, 'head'); names = nm + [q[0] for q in b.extra_bones]; out = []
    def strand(pts, w, th, wf):
        c = spline(pts, 9); T_ = np.gradient(c, axis=0); T_ /= np.linalg.norm(T_, axis=1, keepdims=True); S = np.cross(T_, [0, -1, .2]); S /= np.linalg.norm(S, axis=1, keepdims=True); N = np.cross(S, T_); t = np.linspace(0, 1, 9); pr = (.5 + .5 * np.sin(np.pi * np.minimum(t * 1.4, 1))) * (1 - t ** 2.2) + .003; R = [np.array([c[i] + S[i] * a * w * pr[i] + N[i] * h * th * pr[i] for a, h in ((-1, 0), (-.4, .7), (.4, .7), (1, 0), (.4, -.6), (-.4, -.6))]) for i in range(9)]
        v, f, uv = loft(R, 1); tt = np.tile(t, 6); W = np.zeros((len(v), len(names))); wf(W, tt); p = Part.raw(v, f, uv, W, names); p.n = vnormals(v, f); out.append(p)
    def wb(W, t):
        s = np.clip(t * 3, 0, 2.999); W[:, names.index('head')] = np.clip(1 - s * 2, 0, 1)
        for k in range(3): W[:, names.index(f'beard_{k}')] = np.clip(1 - abs(s - k - .5), 0, 1)
        W /= W.sum(1, keepdims=True)
    wh = lambda W, t: W.__setitem__((slice(None), names.index('head')), 1)
    for i in range(30): u = rng.uniform(-1, 1); L = 1.25 - .5 * abs(u) + rng.normal(0, .12); strand([o + [u * .040, -.112 + .045 * abs(u), -.052], o + [u * .056, -.134 + rng.normal(0, .008), -.115 * L], o + [u * .030, -.118 + rng.normal(0, .008), -.200 * L], o + [u * .010 + rng.normal(0, .006), -.096 + rng.normal(0, .01), -.300 * L]], .0125, .010, wb)
    for s in (1, -1):
        for i in range(17): t = i / 16; h_ = rng.normal(0, .0055); p0 = o + [s * (.020 + .038 * t), -.122 + .045 * t, .054 + .020 * t + h_]; L = 1.45 - .30 * t + rng.normal(0, .06); strand([p0, p0 + np.array([s * .020, -.004, .018]) * L, p0 + np.array([s * .040, .018, .030 + h_]) * L, p0 + np.array([s * .058, .056, .030 + h_ * 4]) * L], .0100, .010, wh)
    p = merge(out); p.v = o + (p.v - o) * HS; parts['beard'] = p

