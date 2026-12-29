"""Builds Kael: silver-haired moon-blade duelist. Geometry stage; textures are painted in paint.py."""
import sys, os; sys.path.insert(0, os.path.dirname(__file__))
import bpy, bl, mh, char, numpy as np
from char import *

FACE = {
 'macrodetails/asian-male-young': .5, 'macrodetails/caucasian-male-young': .5,
 'macrodetails/universal-male-young-maxmuscle-averageweight': .5, 'macrodetails/universal-male-young-averagemuscle-averageweight': .5,
 'macrodetails/proportions/male-young-maxmuscle-averageweight-idealproportions': .5,
 'chin/chin-triangle': .35, 'chin/chin-width-decr': .35, 'chin/chin-prominent-incr': .35, 'chin/chin-bones-incr': .5, 'head/head-fat-decr': .55,
 'LR:eyes/@-eye-scale-incr': .45, 'LR:eyes/@-eye-corner2-up': .45,
 'LR:cheek/@-cheek-bones-incr': .65, 'LR:cheek/@-cheek-inner-decr': .55,
 'eyebrows/eyebrows-angle-down': .8, 'eyebrows/eyebrows-trans-down': .3, 'nose/nose-scale-horiz-decr': .5, 'nose/nose-point-width-decr': .3, 'nose/nose-width2-decr': .3, 'nose/nose-hump-incr': .15,
 'mouth/mouth-scale-horiz-decr': .15, 'neck/neck-scale-horiz-incr': .35, 'torso/torso-vshape-incr': .25,
}

def build():
    b = Body(FACE); nm = list(b.bones); parts = {}
    v = b.v; x, y, z = v.T; ax = abs(x)
    J = b.head
    arm = b.w('upperarm_l', 'upperarm_r', 'lowerarm_l', 'lowerarm_r', *[k for k in nm if k.startswith(('hand', *('thumb', 'index', 'middle', 'ring', 'pinky')))])
    hand = b.w(*[k for k in nm if k.startswith(('hand', 'thumb', 'index', 'middle', 'ring', 'pinky'))])
    side = np.where(x > 0, 1, -1)
    # distance along the forearm from the elbow, 0..1 at the wrist
    def along(a, c): d = c - a; m = np.stack([ax, y, z], 1); return ((m - a) @ d) / (d @ d)
    fa = along(J['lowerarm_l'], J['hand_l']); la = b.w('lowerarm_l', 'lowerarm_r'); ua = b.w('upperarm_l', 'upperarm_r')
    neckz = J['neck_01'][2]
    headm = b.w('head', 'neck_01') > .02
    # --- skin ---
    parts['head'] = b.cut((headm | (z > neckz - .03)) & (arm < .3) & (z > 1.36))
    parts['hands'] = b.cut((hand > .3) & (fa > .93))
    eyes = merge([b.part('helper-l-eye'), b.part('helper-r-eye')])
    eyes.W[:] = 0; eyes.W[:, nm.index('head')] = 1; parts['eyes'] = eyes
    lash = merge([b.part(f'helper-{s}-eyelashes-{i}') for s in 'lr' for i in (2,)]); lash.W[:] = 0; lash.W[:, nm.index('head')] = 1; parts['lashes'] = lash
    # --- inner shirt ---
    inner = b.cut((z > 1.12) & (z < neckz - .012 + .02 * (y > 0)) & (arm < .03) & (abs(b.v[:, 0]) < .135)); inner.inflate(.006); level_rim(inner, lambda v: neckz - .014 + .022 * sm(-.02, .06, v[:, 1]), neckz - .06); parts['inner'] = inner
    body_ob = b.cut(z > 0).to_obj('collider')
    # --- jacket with sleeves to mid forearm, cloth-relaxed ---
    V = (y < -.02) & (z > 1.2) & (ax < .012 + (z - 1.2) * .42)
    jm = (z > .93) & (z < neckz - .0) & (hand < .1) & (fa * (la + hand > .5) < .55) & (b.w('head', 'neck_01') < .45)
    jk = b.cut(jm); n = len(jk.v); X, Y, Z = jk.v.T
    a_ = along2(jk, J, 'upperarm_l', 'lowerarm_l'); f_ = along2(jk, J, 'lowerarm_l', 'hand_l'); isarm = arm[jk.src]; isla = (la + hand)[jk.src]
    puff = .014 + .034 * isarm * sm(.05, .8, a_) + .026 * isla * sm(.0, .25, f_) * sm(.62, .40, f_)
    jk.smooth(3); jk.n = vnormals(jk.v, jk.f); jk.inflate(puff); jk.smooth(4)
    jk = subdiv(jk, 1); jo = jk.to_obj('jk'); X, Y, Z = jk.v.T
    bd = border(jk.f); pin = np.zeros(len(jk.v)); pin[list(bd)] = 1
    pin = np.maximum(pin, .15 * (abs(X) < .2)); pin = np.maximum(pin, sm(.99, .95, Z) * (abs(X) < .22))
    jk.v = cloth(jo, pin, body_ob, 36, grow=.17, bend=.10, tension=10); jk.n = vnormals(jk.v, jk.f); jk.smooth(1); parts['jacket'] = jk
    bpy.data.objects.remove(jo)
    # --- hakama-like trousers, wide to below the knee ---
    pz = .27; leg = b.w('thigh_l', 'thigh_r', 'calf_l', 'calf_r', 'pelvis')
    pt = b.cut((z > pz) & (z < 1.0) & (arm < .1) & (hand < .1) & (z < 1.0)); pt.smooth(4); pt.n = vnormals(pt.v, pt.f)
    Z = pt.v[:, 2]; X = pt.v[:, 0]
    blo = .020 + .118 * sm(.97, .60, Z) * sm(pz + .0, pz + .16, Z); nn = pt.n.copy(); inner_leg = (np.sign(X) * nn[:, 0] < 0); nn[:, 0] *= np.where(inner_leg, .45, 1.15); nn[:, 2] *= .2
    pt.v = pt.v + nn * blo[:, None]; pt.smooth(6); pt = subdiv(pt, 1); po = pt.to_obj('pt'); Z = pt.v[:, 2]
    pin = np.zeros(len(pt.v)); pin[list(border(pt.f))] = 1; pin = np.maximum(pin, sm(.88, .93, Z)); pin = np.maximum(pin, sm(pz + .035, pz + .01, Z))
    pt.v = cloth(po, pin, body_ob, 45, grow=.17, bend=.12, tension=9, gravity=1.4); pt.n = vnormals(pt.v, pt.f); pt.smooth(1); parts['pants'] = pt
    bpy.data.objects.remove(po)
    # --- boots ---
    bt = b.cut((z < .40) & (z > .055) & (arm < .1) & (b.w('ball_l', 'ball_r') < .2) & (y > J['foot_l'][1] - .075)); X, Y, Z = bt.v.T
    bt.smooth(10, .6); bt.n = vnormals(bt.v, bt.f); bt.inflate(.012 + .012 * sm(.30, .40, Z) + .006 * sm(.14, .07, Z)); bt.smooth(3); dm = []
    for s in (1, -1):
        U, V_ = 20, 13; G = np.zeros((U, V_, 3))
        for i, t in enumerate(np.linspace(0, 1, U)):
            yy = .066 - .298 * t; e_ = np.clip(1 - abs(2 * t - 1) ** 9, 0, 1) ** .5; hw = np.interp(t, [0, .25, .5, .75, .92, 1], [.034, .037, .040, .046, .042, .036]) * e_; cx_ = np.interp(t, [0, .3, .7, 1], [.189, .195, .200, .197]); h = np.interp(t, [0, .12, .3, .5, .75, 1], [.085, .118, .122, .088, .060, .046]) * (e_ if t > .5 else max(e_, .3))
            for j, a in enumerate(np.linspace(0, np.pi, V_)): G[i, j] = (s * (cx_ + np.cos(a) * hw * (1 + .10 * np.sin(a * 2) ** 2)), yy, .018 + np.sin(a) ** .8 * h)
        if s > 0: G = G[::-1]
        v_, f_q, uv_ = grid(G); sf = 'l' if s > 0 else 'r'; q = rigid(v_, f_q, uv_, nm, **{f'foot_{sf}': 1}); t = sm(-.11, -.16, v_[:, 1]); q.W[:, nm.index(f'foot_{sf}')] = 1 - t; q.W[:, nm.index(f'ball_{sf}')] = t; dm.append(q)
    parts['boots'] = bt; parts['shoes'] = merge(dm)
    # soles
    sol = []
    for s in (1, -1):
        c = [(.155, .03), (.165, -.05), (.155, -.11), (.15, -.17), (.168, -.225), (.195, -.232), (.222, -.205), (.24, -.15), (.236, -.09), (.222, -.03), (.222, .03), (.21, .062), (.185, .07), (.163, .06)]
        c = np.array(c); r = spline(np.c_[c, np.zeros(len(c))].tolist() + [[*c[0], 0]], 29)[:-1]
        cen = r.mean(0); rings = [cen + (r - cen) * k + [0, 0, h] for h, k in ((0, .96), (.004, 1.03), (.02, 1.05), (.028, 1.0))]
        R = np.array(rings); R[..., 0] *= s
        if s < 0: R = R[:, ::-1]
        q = rigid(*loft(R, .1, True), nm, **{f"foot_{'l' if s > 0 else 'r'}": 1}); fy = q.v[:, 1]; t = sm(-.11, -.16, fy)
        q.W[:, nm.index(f"foot_{'l' if s > 0 else 'r'}")] = 1 - t; q.W[:, nm.index(f"ball_{'l' if s > 0 else 'r'}")] = t; sol.append(q)
    parts['soles'] = merge(sol)
    surf = Surf(parts['jacket'], parts['inner']); bsurf = Surf(b.cut(z > 0)); bosurf = Surf(parts['boots']); psurf = Surf(parts['pants'], parts['boots'])
    # --- crossing collar: outer dark band + blue liner, left over right ---
    col = []; lin = []
    for s, lift in ((-1, 0), (1, .004)):
        path = [(0, .075, neckz + .012), (s * .045, .058, neckz + .006), (s * .072, .012, neckz - .02), (s * .07, -.04, neckz - .062), (s * .046, -.09, neckz - .125), (s * .0, -.12, neckz - .21), (-s * .06, -.125, 1.13), (-s * .115, -.105, 1.03), (-s * .13, -.09, .985)]
        col.append(band(surf, path, .066, .008 + lift, .008, 46, 4))
        if 0: ins = [(p[0] * (.80 if i > 0 and i < 5 else 1) - s * (.014 if i > 4 else 0), p[1], p[2] + (.016 if i < 5 else .010)) for i, p in enumerate(path)][:8]
        if 0: lin.append(band(surf, ins, .034, .003 + lift * .5, .005, 40, 3))
    parts['collar'] = merge(col)
    # --- layered shoulder mantle ---
    man = []; trim = []
    for s in (1, -1):
        for lay, (r1, dz, w0) in enumerate(((.215, .0, 1.12), (.165, .014, 1.0))):
            U, V_ = 19, 9; G = np.zeros((U, V_, 3)); 
            for i, u in enumerate(np.linspace(-1, 1, U)):
                an = u * 1.02 * w0; 
                for j, t in enumerate(np.linspace(0, 1, V_)):
                    pt_ = 1 + .24 * max(0, 1 - abs(u) * 2.1) - .20 * abs(u) ** 3    # pointed tip over the deltoid
                    r = .052 + (r1 * pt_ - .052) * t
                    px = s * (.012 + r * np.cos(an)); py = .020 + r * np.sin(an) * (.74 if u < 0 else .60)
                    G[i, j] = (px, py, 0)
            flat = G.reshape(-1, 3).copy(); o = flat.copy(); o[:, 2] = 1.9; o[:, 1] = np.clip(o[:, 1], -.075, .085); o[:, 0] = np.clip(abs(o[:, 0]), 0, .235) * s
            P, N = surf.ray(o, np.tile([0, 0, -1.], (len(o), 1))); T = np.tile(np.linspace(0, 1, V_), U)
            hz = P[:, 2] + .012 + dz + .006 * T; top = J['upperarm_l'][2] + .075 + dz
            lim = top - .10 * T ** 2.2 - .02 * abs(np.repeat(np.linspace(-1, 1, U), V_)) ** 2
            flat[:, 2] = np.maximum(hz, lim * (T > .35) + hz * (T <= .35)); G = flat.reshape(U, V_, 3)
            from scipy.ndimage import maximum_filter, gaussian_filter
            G[..., 2] = gaussian_filter(maximum_filter(G[..., 2], (3, 1)), (1.6, .7), mode='nearest')
            for _ in range(5): G[1:-1, 1:-1, 2] = (G[1:-1, 1:-1, 2] * 2 + G[2:, 1:-1, 2] + G[:-2, 1:-1, 2] + G[1:-1, 2:, 2] + G[1:-1, :-2, 2]) / 6
            if s < 0: G = G[::-1]
            sh = shell(G, .007); ww = surf.weights(sh[0]); q = Part.raw(*sh, ww, nm); cl, up_ = nm.index(f"clavicle_{'l' if s > 0 else 'r'}"), nm.index(f"upperarm_{'l' if s > 0 else 'r'}")
            tt = np.tile(np.tile(np.linspace(0, 1, V_), U), 2); q.W *= (1 - tt * .8)[:, None]; q.W[:, cl] += tt * .8 * (1 - tt * .55); q.W[:, up_] += tt * .8 * tt * .55; q.n = vnormals(q.v, q.f); man.append(q)
    parts['mantle'] = merge(man)
    # --- bracers ---
    br = []
    fm = b.cut((la + hand > .5) & (fa > .28) & (fa < 1.0) & (b.w(*[k for k in nm if k[:-5] in ('thumb', 'index', 'middle', 'ring', 'pinky') or k.startswith('thumb')]) < .05)); fm.smooth(14, .6); fm.n = vnormals(fm.v, fm.f)
    t = along2(fm, J, 'lowerarm_l', 'hand_l'); fm.inflate(.015 + .009 * sm(.55, .3, t) + .006 * sm(.88, .98, t)); fm.smooth(4); fm = subdiv(fm, 1); parts['bracers'] = fm
    # --- sash and belt ---
    def ring(z0, off, rz=0): 
        th = np.linspace(0, 2 * np.pi, 41)[:-1]; o = np.stack([np.cos(th) * .4, np.sin(th) * .4 + .02, np.full(40, z0)], 1); d = np.array([0, .02, z0]) - o; d /= np.linalg.norm(d, axis=1, keepdims=True)
        P, N = wsurf.ray(o, d); N[:, 2] = 0; N /= np.linalg.norm(N, axis=1, keepdims=True); r = P + N * off
        for _ in range(4): r = (np.roll(r, 1, 0) + np.roll(r, -1, 0) + 2 * r) / 4
        return r
    wsurf = Surf(parts['jacket'], parts['pants'])
    zs = np.linspace(.93, 1.045, 13); sash = [ring(q, .012 + .005 * np.sin(i * 1.9) + .006 * np.sin(np.pi * i / 12)) for i, q in enumerate(zs)]
    for i, r in enumerate(sash): r[:, 2] += .008 * np.sin(np.linspace(0, 2 * np.pi, 41)[:-1] * 2 + i)
    vv = loft(sash, .15); q = Part.raw(*vv, bsurf.weights(vv[0]), nm); q.n = vnormals(q.v, q.f); parts['sash'] = q
    zs = (.962, .966, .990, .994); belt = [ring(q, o) for q, o in zip(zs, (.022, .031, .031, .022))]; vv = loft(belt, .04); q = Part.raw(*vv, bsurf.weights(vv[0]), nm); q.n = vnormals(q.v, q.f); parts['belt'] = q
    fr = ring(.978, .036)[30]; fr[0] = 0
    parts['clasp'] = moon_clasp(fr, .036, nm)
    skirts(b, parts, ring, nm); hair(b, parts, nm)
    # --- shin guard + knee plate, laid on the boot ---
    pl = []
    for s in (1, -1):
        U, V_ = 9, 14; G = np.zeros((U, V_, 3)); sf = 'l' if s > 0 else 'r'
        for i, u in enumerate(np.linspace(-1, 1, U)):
            for j, t in enumerate(np.linspace(0, 1, V_)):
                zz = .115 + .29 * t; wd = .85 + .25 * np.sin(np.pi * t) - .55 * max(0, t - .78) / .22; a = u * wd
                cx = np.interp(zz, [.07, .485], [J['foot_l'][0], J['calf_l'][0]]); cy = np.interp(zz, [.07, .485], [J['foot_l'][1] + .01, J['calf_l'][1] + .01])
                G[i, j] = (s * cx + np.sin(a) * .2, cy - np.cos(a) * .2, zz)
        o = G.reshape(-1, 3); c = np.stack([np.full(len(o), 0.), np.zeros(len(o)), o[:, 2]], 1); c[:, 0] = s * np.interp(o[:, 2], [.07, .485], [J['foot_l'][0], J['calf_l'][0]]); c[:, 1] = np.interp(o[:, 2], [.07, .485], [J['foot_l'][1] + .01, J['calf_l'][1] + .01])
        d = c - o; d /= np.linalg.norm(d, axis=1, keepdims=True); P, N = psurf.ray(o, d); ridge = np.tile(np.zeros(V_), U) + .008 * (1 - abs(np.repeat(np.linspace(-1, 1, U), V_))) ; P = P - d * (.010 + ridge)[:, None]
        G = P.reshape(U, V_, 3)
        for _ in range(3): G[1:-1, 1:-1] = (G[1:-1, 1:-1] * 2 + G[2:, 1:-1] + G[:-2, 1:-1] + G[1:-1, 2:] + G[1:-1, :-2]) / 6
        vv = shell(G[::-1], .006); pl.append(rigid(*vv, nm, **{f'calf_{sf}': 1}))
    parts['shins'] = merge(pl)
    bpy.data.objects.remove(body_ob)
    return b, parts

def chain(b, name, pts, parent):
    """Adds a bone chain along pts (len k+1 -> k bones)."""
    for i in range(len(pts) - 1): b.extra_bones.append((f'{name}_{i}', parent if i == 0 else f'{name}_{i-1}', np.array(pts[i]), np.array(pts[i + 1])))

SK_N, SK_SEG = 10, 5
def skirts(b, parts, ring, nm):
    """Coat tails: a ring of SK_N bone chains; panels are skinned to neighbouring chains."""
    top = ring(.957, .020); th = np.linspace(0, 2 * np.pi, 41)[:-1]
    # angle a: 0 = front (-y), positive to the character's left (+x)
    def top_at(a):
        t = np.mod(a - np.pi / 2, 2 * np.pi); return np.array([np.interp(t, np.r_[th, 2 * np.pi], np.r_[top[:, k], top[0, k]]) for k in range(3)])
    L = lambda a: .53 + .12 * (1 - np.cos(a)) / 2
    def pos(a, t, off=0):
        p = top_at(a); d = np.array([np.sin(a), -np.cos(a), 0]); return p + d * (.015 * t + .19 * t ** 1.35 * (1 + .25 * abs(np.sin(a))) + off) + [0, 0, -L(a) * t]
    ang = [(i + .5) * 2 * np.pi / SK_N for i in range(SK_N)]
    for i, a in enumerate(ang): chain(b, f'sk{i}', [pos(a, t) for t in np.linspace(0, 1, SK_SEG + 1)], 'pelvis')
    names = nm + [q[0] for q in b.extra_bones]; out = []
    # panels as (start, end, extra length, layer)
    pan = [(.10, .95, .06, 1), (-.95, -.10, .06, 1), (.80, 1.95, -.05, 0), (-1.95, -.80, -.05, 0), (1.85, 3.20, .05, 1), (3.10, 4.43, .05, 1)]
    for a0, a1, ex, lay in pan:
        U, V = 15, 17; G = np.zeros((U, V, 3)); W = np.zeros((U * V, len(names)))
        for i, u in enumerate(np.linspace(0, 1, U)):
            a = a0 + (a1 - a0) * u
            for j, t in enumerate(np.linspace(0, 1, V)):
                pt = 1 + ex + .10 * (1 - abs(2 * u - 1) ** 1.6) * 1 - .05
                tt = t * pt; rip = .010 * np.sin(u * 13 + a0 * 3) * t ** 1.2 + .004 * lay
                G[i, j] = pos(a + .04 * t * (2 * u - 1), tt, rip)
                q = np.mod(a / (2 * np.pi) * SK_N - .5, SK_N); i0 = int(q) % SK_N; fr = q - int(q)
                # never blend across the front slit
                for c, w in ((i0, 1 - fr), ((i0 + 1) % SK_N, fr)):
                    if {i0, (i0 + 1) % SK_N} == {0, SK_N - 1} and a1 < 1 : w = float(c == (0 if a0 > -.1 else SK_N - 1))
                    s = np.clip(tt, 0, .999) * SK_SEG; k = int(s); e = s - k
                    k0, k1 = (k, k + 1) if e > .5 else (k - 1, k); f = e - .5 if e > .5 else e + .5
                    if k0 < 0: W[i * V + j, names.index('pelvis')] += w * (1 - f)
                    else: W[i * V + j, names.index(f'sk{c}_{k0}')] += w * (1 - f)
                    W[i * V + j, names.index(f'sk{c}_{min(k1, SK_SEG - 1)}')] += w * f
        v, f, uv = shell(G, .005); p = Part.raw(v, f, uv, np.concatenate([W, W]), names); p.n = vnormals(v, f); p.aspect = (a1 - a0) * .3 / .5; out.append(p)
    parts['skirt'] = merge(out)
    # sash tails, off the left hip
    tl = []
    for i, (a, ln, wd) in enumerate(((-.16, .56, 1.), (-.46, .44, .9), (.30, .40, .8), (-2.55, .80, 1.5), (2.75, .72, 1.4))):
        o = top_at(a) + np.array([np.sin(a), -np.cos(a), 0]) * (.050 if i < 3 else .022) + [0, 0, .03]; pts = [o + np.array([.05 * t * np.sin(a) * (i + .4), (-.13 if i < 3 else .30) * t, -ln * t]) for t in np.linspace(0, 1, 6)]
        chain(b, f'tail{i}', pts, 'pelvis'); names = nm + [q[0] for q in b.extra_bones]
        U, V = 5, 16; G = np.zeros((U, V, 3)); W = np.zeros((U * V, len(names))); sd = np.array([np.cos(a), np.sin(a), 0])
        for r, u in enumerate(np.linspace(-1, 1, U)):
            for j, t in enumerate(np.linspace(0, 1, V)):
                s = min(t, .999) * 5; k = int(s); G[r, j] = pts[k] + (pts[k + 1] - pts[k]) * (s - k) + sd * u * (.020 + .030 * t) * wd + [0, 0, -.03 * u * t] + np.array([np.sin(a), -np.cos(a), 0]) * .006 * np.sin(u * 3 + 1) * t
                W[r * V + j, names.index(f'tail{i}_{k}')] = 1
        v, f, uv = shell(G, .004); p = Part.raw(v, f, uv, np.concatenate([W, W]), names); p.n = vnormals(v, f); tl.append(p)
    pad(tl, names); parts['tails'] = merge(tl)

def pad(ps, names):
    for p in ps:
        W = np.zeros((len(p.v), len(names)))
        for j, k in enumerate(p.names): W[:, names.index(k)] = p.W[:, j]
        p.W = W; p.names = names

def level_rim(p, h, above):
    """Pulls the ragged upper edge left by a vertex cut onto one clean line."""
    cnt = {}
    for f in p.f:
        for a, c in zip(f, list(f[1:]) + [f[0]]): k = (min(a, c), max(a, c)); cnt[k] = cnt.get(k, 0) + 1
    e = np.array(sorted({i for k, n in cnt.items() if n == 1 for i in k})); e = e[p.v[e, 2] > above]; p.v[e, 2] = h(p.v[e])

def hair(b, parts, nm):
    """Silver hair as ~150 tapered clumps following a swept-back flow, over a scalp cap."""
    rng = np.random.default_rng(7); hv = parts['head']; top = hv.v[:, 2].max(); H = hv.v[hv.v[:, 2] > top - .24]; cx = np.array([0, (H[:, 1].min() + H[:, 1].max()) / 2 + .012, top - .105])
    surf = Surf(hv); S = np.array([0, 0, 0.])
    def scalp(az, el, off=0):
        """az 0 = face, el 90 = crown (degrees)"""
        a, e = np.radians(az), np.radians(el); d = np.array([np.sin(a) * np.cos(e), -np.cos(a) * np.cos(e), np.sin(e)]); P, N = surf.ray(cx + d * .4, -d); return P[0] + d * off, d
    chain(b, 'hairB', [scalp(180, 35)[0], scalp(180, 5, .05)[0], scalp(180, -25, .09)[0]], 'head'); chain(b, 'hairT', [scalp(180, 80)[0], scalp(180, 62, .07)[0], scalp(180, 50, .13)[0]], 'head')
    chain(b, 'hairL', [scalp(60, 40)[0], scalp(70, 5, .03)[0], scalp(75, -20, .04)[0]], 'head'); chain(b, 'hairR', [scalp(-60, 40)[0], scalp(-70, 5, .03)[0], scalp(-75, -20, .04)[0]], 'head')
    names = nm + [q[0] for q in b.extra_bones]; out = []
    def clump(pts, w, th, grp, flat=None):
        """One lock: a broad flat ribbon and three finer ones that leave it towards the tip."""
        pts = [np.asarray(q, float) for q in pts]; lock(pts, w * 1.95, th * 1.15, grp, 8)
        for _ in range(1): j = rng.normal(0, 1, 3); k = np.linspace(0, 1, len(pts)); lk = 1 + .16 * rng.random(); lock([pts[0] + (q - pts[0]) * (1 + (lk - 1) * t_) + j * w * (.42 + .75 * t_ * t_) for q, t_ in zip(pts, k)], w * (.75 + .3 * rng.random()), th * .7, grp, 6)
    def lock(pts, w, th, grp, seg):
        c = spline(pts, seg); n = len(c); T = np.gradient(c, axis=0); T /= np.linalg.norm(T, axis=1, keepdims=True); O = c - cx; O /= np.linalg.norm(O, axis=1, keepdims=True)
        S_ = np.cross(T, O); S_ /= np.linalg.norm(S_, axis=1, keepdims=True); N = np.cross(S_, T); t = np.linspace(0, 1, n); prof = (.62 + .38 * np.sin(np.pi * np.minimum(t * 1.2, 1) ** .8)) * (1 - t ** 3.2) ** .75 + .002
        R = []
        for i in range(n):
            k = [(-1, -.35), (-.45, .75), (.40, .85), (1, -.35), (0, -.5)]; R.append([c[i] + S_[i] * a * w * prof[i] + N[i] * h * th * prof[i] for a, h in k])
        v, f, uv = loft(R, 1); W = np.zeros((len(v), len(names))); tt = np.tile(t, 5)
        if grp:
            m = sm(.15, 1, tt); W[:, names.index('head')] = 1 - m; W[:, names.index(grp + '_0')] = m * (1 - m); W[:, names.index(grp + '_1')] = m * m
        else: W[:, names.index('head')] = 1
        W /= W.sum(1, keepdims=True); p = Part.raw(v, f, [[(u_ * .12 + (len(out) % 8) / 8, v_) for u_, v_ in q] for q in uv], W, names); p.n = vnormals(v, f); out.append(p)
    J = lambda s: rng.normal(0, s)
    # crown and top, combed back along the skull into loose spikes
    for row, (el, L, lift) in enumerate(((50, .17, .030), (60, .17, .034), (70, .165, .036), (80, .15, .034), (90, .135, .028))):
        for az in np.linspace(-66, 66, 9 - row):
            a = az + J(3.5); r, d = scalp(a, el + J(2)); back = np.array([np.sin(np.radians(a)) * .55, 1, 0]); back /= np.linalg.norm(back); l = L * (1 + J(.13)); up = lift * (1 + J(.3)); pts = [r - d * .006]
            for t, o in ((.18, .55), (.42, .95), (.68, 1.0)):
                P, N = surf.near(r + back * l * t + [0, 0, .03]); pts.append(P[0] + N[0] * (.006 + up * o))
            pts.append(pts[-1] + (pts[-1] - pts[-2]) * .9 + [J(.008), 0, .012 + J(.010)]); clump(pts, .0135 + rng.random() * .006, .008, 'hairT')
    # back of the head, falling to the nape
    for el, L, n in ((75, .15, 7), (55, .155, 9), (32, .145, 9), (10, .125, 9), (-8, .095, 7)):
        for az in np.linspace(100, 260, n):
            a = az + J(5); r, d = scalp(a, el + J(3)); l = L * (1 + J(.15)); o = np.array([np.sin(np.radians(a)), -np.cos(np.radians(a)), 0]); m1 = r + d * .020 + o * l * .30 + [0, 0, -l * .28]; e_ = m1 + o * l * (.38 + J(.07)) + [0, 0, -l * (.42 + J(.06))]
            clump([r - d * .005, r + d * .012 + o * .006, m1, e_], .018 + rng.random() * .006, .009, 'hairB')
    # sides over the ears
    for s in (1, -1):
        for el, az, L in ((50, 50, .15), (48, 62, .16), (40, 78, .16), (34, 60, .13), (30, 70, .14), (26, 88, .15), (15, 84, .115), (12, 100, .12), (38, 98, .16), (22, 74, .12)):
            r, d = scalp(s * (az + J(3)), el + J(2)); l = L * (1 + J(.1)); m1 = r + d * .014 + np.array([0, .30, -.45]) * l; e_ = m1 + np.array([s * .16, .52, -.36]) * l; clump([r - d * .005, r + d * .012 + np.array([0, .1, -.15]) * l, m1, e_], .015, .007, 'hairL' if s > 0 else 'hairR')
    # bangs: parted off-centre, swept to the sides, tips over the brow
    for az, tip, el1, L in ((-6, -30, 17, 0), (-16, -44, 12, 0), (-28, -56, 6, 0), (4, 20, 22, 0), (13, 38, 15, 0), (24, 52, 8, 0), (36, 62, 2, 0), (-40, -66, 0, 0), (-2, -14, 24, 0), (9, 27, 30, 0)):
        r, d = scalp(az, 54 + J(2)); m0, d0 = scalp(az * .7 + tip * .3, 50, .030); m1, d1 = scalp(az * .35 + tip * .65, 36, .026); e_, _ = scalp(tip, el1, .016); clump([r - d * .005, m0, m1, e_], .013 + rng.random() * .004, .006, 'hairL' if tip > 0 else 'hairR')
    pad(out, names); parts['hair'] = merge(out)
    # scalp cap
    h = b.v; rel = h - cx; el = np.degrees(np.arctan2(rel[:, 2], np.linalg.norm(rel[:, :2], axis=1))); az = np.degrees(np.arctan2(abs(rel[:, 0]), -rel[:, 1])); cap = b.cut((b.w('head') > .3) & (el > np.interp(az, [0, 45, 62, 80, 105, 180], [44, 38, 17, 12, -18, -34])) & (np.linalg.norm(rel, axis=1) < .16)); cap.inflate(.006); parts['cap'] = cap

def along2(p, J, a, c):
    a, c = J[a], J[c]; d = c - a; m = np.stack([abs(p.v[:, 0]), p.v[:, 1], p.v[:, 2]], 1); return ((m - a) @ d) / (d @ d)

def shell(G, th):
    """Closed thin plate from a grid; first half of the verts is the top."""
    U, V = G.shape[:2]; v, f, uv = grid(G); n = vnormals(v, f); v2 = v - n * th; o = len(v)
    f2 = [[i + o for i in q[::-1]] for q in f]; uv2 = [q[::-1] for q in uv]
    rim = [i * V for i in range(U)] + [(U - 1) * V + j for j in range(1, V)] + [i * V + V - 1 for i in range(U - 2, -1, -1)] + [j for j in range(V - 2, 0, -1)]
    fr = []; ur = []
    for a, c in zip(rim, rim[1:] + rim[:1]): fr.append([c, a, a + o, c + o]); ur.append([(c // V / (U - 1), c % V / (V - 1)), (a // V / (U - 1), a % V / (V - 1))] + [(a // V / (U - 1), a % V / (V - 1)), (c // V / (U - 1), c % V / (V - 1))])
    fc = f + f2 + fr
    # make the top face outward (+n)
    return np.concatenate([v, v2]), fc, uv + uv2 + ur

def moon_clasp(c, r, nm):
    """Round clasp with a raised crescent."""
    V = []; F = []; UV = []
    def disc(prof, k=28, cx=0, cz=0):
        th = np.linspace(0, 2 * np.pi, k + 1)[:-1]; R = [np.stack([cx + np.cos(th) * a, np.full(k, -h), cz + np.sin(th) * a], 1) for a, h in prof]; return loft(R, 1, True)
    a = disc([(r, 0), (r, .008), (r * .9, .012), (r * .82, .007), (.001, .009)])
    th = np.linspace(.7, 2 * np.pi - .7, 26); ro = r * .66; out = np.stack([np.cos(th) * ro, 0 * th, np.sin(th) * ro], 1); inn = np.stack([np.cos(th) * ro * .72 + r * .2, 0 * th, np.sin(th) * ro * .78], 1); mid = (out + inn) / 2
    G = np.stack([out + [0, -.006, 0], mid + [0, -.017, 0], inn + [0, -.006, 0]], 1); g = grid(G)
    p = merge([rigid(v + c, f, uv, nm, pelvis=.35, spine_01=.65) for v, f, uv in (a, g)]); return p

COL = dict(skirt=(.035, .035, .045), tails=(.03, .1, .6), hair=(.62, .64, .7), cap=(.25, .26, .3), head=(.6, .38, .28), hands=(.6, .38, .28), eyes=(.8, .8, .8), lashes=(.02, .02, .02), inner=(.03, .08, .5), jacket=(.035, .035, .045), pants=(.03, .03, .04), boots=(.03, .028, .03),
    soles=(.02, .02, .02), collar=(.05, .05, .06), liner=(.03, .1, .6), mantle=(.06, .06, .075), bracers=(.6, .62, .68), sash=(.08, .08, .1), belt=(.2, .2, .24), clasp=(.7, .7, .75), shins=(.55, .57, .62))
