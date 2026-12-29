"""Procedural 2D textures: floor slabs, moon, sky, clouds, blossoms, petals, noise. Usage: python tex.py <out_dir>"""
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy.ndimage import gaussian_filter, zoom, map_coordinates, distance_transform_edt
def srgb(x): x = np.clip(x, 0, 1); return np.where(x < .0031308, 12.92 * x, 1.055 * x ** (1 / 2.4) - .055)
def lin(x): x = np.asarray(x, float); return np.where(x < .04045, x / 12.92, ((x + .055) / 1.055) ** 2.4)
def hexc(s): return lin(np.array([int(s[i:i + 2], 16) for i in (0, 2, 4)]) / 255)
def mix(a, b, t): return a + (np.asarray(b) - a) * np.asarray(t)[..., None]
def sm(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def tnoise(h, w, fy, fx, seed, o=5, wrap=True):
    """Tileable fractal value noise, 0..1."""
    rng = np.random.default_rng(seed); r = np.zeros((h, w)); a = 1; s = 0
    for i in range(o):
        gy, gx = fy * 2 ** i, fx * 2 ** i
        if gy > h or gx > w: break
        g = rng.random((gy, gx)); y = np.arange(h) / h * gy; x = np.arange(w) / w * gx; Y, X = np.meshgrid(y, x, indexing='ij'); r += a * map_coordinates(g, [Y, X], order=3, mode='grid-wrap'); s += a; a *= .5
    return r / s
def save(a, p, q=90):
    im = Image.fromarray((np.clip(a, 0, 1) * 255 + .5).astype(np.uint8)); im.save(p, quality=q, method=6) if p.endswith('webp') else im.save(p)

def floor(out, S=2048, M=4.):
    rng = np.random.default_rng(5); H = np.zeros((S, S)); ID = np.zeros((S, S)); E = np.full((S, S), 9.); y0 = 0; rows = [.62, .54, .70, .48, .60, .56, .50]; rows = np.array(rows) / sum(rows) * M; yy = (np.arange(S) + .5) / S * M; xx = yy; nz = tnoise(S, S, 6, 6, 1); nz2 = tnoise(S, S, 24, 24, 2)
    for r, h in enumerate(rows):
        n = 4; w = np.array([.9, 1.15, 1.05, .9]) * rng.uniform(.88, 1.12, 4); w = w / w.sum() * M; o = rng.uniform(0, M); m = (yy >= y0) & (yy < y0 + h); xs = (xx - o) % M; c = np.r_[0, np.cumsum(w)]
        for k in range(n):
            mx = (xs >= c[k]) & (xs < c[k + 1]); sel = np.ix_(m, mx); dy = np.minimum(yy[m] - y0, y0 + h - yy[m])[:, None]; dx = np.minimum(xs[mx] - c[k], c[k + 1] - xs[mx])[None]; E[sel] = np.minimum(dy, dx) - .018 * (nz[sel] - .5) - .010 * (nz2[sel] - .45); ID[sel] = rng.random(); H[sel] = rng.uniform(-.004, .004) + (yy[m][:, None] - y0) * rng.uniform(-.008, .008) + (xs[mx][None] - c[k]) * rng.uniform(-.005, .005)
        y0 += h
    big = tnoise(S, S, 3, 3, 8, 4); fine = tnoise(S, S, 64, 64, 9, 4); gr = 1 - sm(.004, .016, E); bev = sm(.0, .035, E); cr = abs(tnoise(S, S, 5, 5, 21, 4) - .5); crack = sm(.0045, .001, cr) * sm(.55, .62, tnoise(S, S, 4, 4, 30, 2))
    H = H + .010 * bev - .012 * gr + .0030 * (fine - .5) + .007 * (nz2 - .5) * .6 - .006 * crack; tx = M / S; gx = (np.roll(H, -1, 1) - np.roll(H, 1, 1)) / (2 * tx); gy = -(np.roll(H, -1, 0) - np.roll(H, 1, 0)) / (2 * tx)
    col = mix(hexc('3d3b52'), hexc('6a6480'), np.clip(ID * .55 + nz * .6 - .1, 0, 1)); col = mix(col, hexc('57505f'), nz2 * .5); col *= (.70 + .6 * fine)[..., None] ** .8; col = mix(col, hexc('14131f'), np.clip(gr * .9 + crack * .8, 0, 1)); col = mix(col, hexc('39463c'), sm(.55, .75, big) * (1 - sm(.0, .08, E)) * .6); col *= (.75 + .25 * bev)[..., None]
    wet = np.clip(sm(.40, .62, big * .75 + .25 * (1 - bev) + (0.5 - ID) * .10 + .12 * nz), 0, 1); rough = np.clip(.16 + .34 * (1 - wet) + .18 * (fine - .5) + .35 * gr, .04, 1)
    save(srgb(col), f'{out}/floor_color.webp', 88); g = lambda q: np.clip(q * .5 / .35 + .5, 0, 1); save(np.stack([g(-gx * (1 - .75 * wet)), g(-gy * (1 - .75 * wet)), rough], -1), f'{out}/floor_nr.webp', 92)

def moon(out, S=768):
    y, x = np.mgrid[0:S, 0:S] / S * 2 - 1; x, y = x * 1.02, -y * 1.02; r = np.sqrt(x * x + y * y); z = np.sqrt(np.clip(1 - r * r, 0, 1)); n1 = tnoise(S, S, 7, 7, 3, 6); n2 = tnoise(S, S, 20, 20, 4, 5); wx = x + (n1 - .5) * .34 + (n2 - .5) * .10; wy = y + (tnoise(S, S, 7, 7, 13, 6) - .5) * .34; mare = np.zeros((S, S))
    # maria at their real near-side positions (Imbrium, Serenitatis, Tranquillitatis, Crisium, Fecunditatis, Nectaris, Procellarum, Humorum, Nubium, Frigoris)
    for cx, cy, a, b, k in ((-.26, .52, .27, .24, 1), (.28, .44, .17, .16, 1), (.45, .14, .23, .18, 1.05), (.80, .28, .08, .11, 1.1), (.72, -.10, .12, .19, .8), (.52, -.26, .10, .10, .8), (-.68, .22, .24, .42, .9), (-.56, -.40, .11, .11, .9), (-.22, -.32, .24, .17, .8), (.02, .82, .40, .06, .6), (-.20, .08, .18, .14, .6)): mare = np.maximum(mare, k * sm(1.25, .72, np.sqrt(((wx - cx) / a) ** 2 + ((wy - cy) / b) ** 2)))
    alb = .90 - .30 * mare * (.75 + .5 * n1) + .10 * (n2 - .5); rng = np.random.default_rng(11)
    for cx, cy, R, L in ((-.12, -.68, .035, .75), (-.33, .16, .035, .28), (-.60, .13, .022, .18)):
        dx, dy = x - cx, y - cy; d = np.hypot(dx, dy); a = np.arctan2(dy, dx); ray = np.clip(sum(np.cos(a * k + p) for k, p in ((5, 1), (9, 2.1), (14, .4), (23, 1.7))) / 2.2, 0, 1); alb += .16 * ray * np.exp(-d / (L * .5)) * (d > R) + .14 * np.exp(-((d - R) / .012) ** 2)
    for _ in range(420):
        q = rng.normal(0, .55, 2); R = .006 + .026 * rng.random() ** 4
        if np.hypot(*q) > .97: continue
        i0, i1 = [int((v / 1.02 + 1) / 2 * S) for v in (q[0] - R * 2.5, q[0] + R * 2.5)]; j0, j1 = [int((1 - v / 1.02) / 2 * S) for v in (q[1] + R * 2.5, q[1] - R * 2.5)]; s = np.s_[max(j0, 0):j1 + 1, max(i0, 0):i1 + 1]; d = np.hypot(x[s] - q[0], y[s] - q[1]) / R; side = (x[s] - q[0] + y[s] - q[1]) / R; alb[s] += (.07 * np.exp(-((d - 1) / .3) ** 2) - .05 * np.exp(-(d / .8) ** 2)) + .035 * np.clip(side, -1, 1) * np.exp(-((d - .9) / .4) ** 2)
    col = mix(hexc('c9954f'), hexc('fff0c4'), np.clip((alb - .45) * 2.0, 0, 1)); col *= (.62 + .38 * z ** .45)[..., None]; a = sm(1.0, .985, r); save(np.concatenate([srgb(col), a[..., None]], -1), f'{out}/moon.webp', 90)

def sky(out, W=2048, Hh=1024):
    v = np.linspace(1, 0, Hh)[:, None] * np.ones((1, W)); u = np.ones((Hh, 1)) * np.linspace(-1, 1, W); c = mix(hexc('7a5a9e') * np.ones((Hh, W, 3)), hexc('3a2f78'), sm(.05, .42, v)); c = mix(c, hexc('17163f'), sm(.38, .85, v)); d = np.hypot(u * 1.0, (v - .55) * .9); c += np.array([.30, .17, .20]) * np.exp(-(d / .30) ** 2)[..., None] * .8
    n = tnoise(Hh, W, 3, 4, 40, 7); yy, xx = np.mgrid[0:Hh, 0:W]; w = tnoise(Hh, W, 4, 5, 41, 5) - .5; n2 = map_coordinates(tnoise(Hh, W, 5, 4, 42, 7), [(yy * 1.6 + w * 260) % Hh, (xx + w * 340) % W], order=1, mode='wrap'); cl = sm(.47, .72, n2 * .62 + n * .38 + .10 * sm(.75, .25, v) - .05 * sm(.6, 1, v)); lit = np.roll(cl, (-14, 0), (0, 1)); edge = np.clip(cl - np.roll(gaussian_filter(cl, 10), 16, 0), 0, 1); shade = mix(hexc('2b2357') * np.ones((Hh, W, 3)), hexc('a86fae'), np.clip(edge * 1.6 + .25 * n, 0, 1)); shade = mix(shade, hexc('ffc6b8'), np.clip(edge * 2.2 * np.exp(-(d / .42) ** 2), 0, .9)); c = mix(c, shade, cl * .88)
    rng = np.random.default_rng(1); st = np.zeros((Hh, W))
    for _ in range(420): st[rng.integers(0, int(Hh * .62)), rng.integers(0, W)] = rng.random() ** 3
    st = gaussian_filter(st, .7) * 3.2; c += (st * (1 - cl) * np.clip(d * 2 - .5, 0, 1))[..., None] * np.array([.9, .9, 1.]); c += (np.random.default_rng(2).random((Hh, W, 1)) - .5) * .004; save(srgb(c), f'{out}/sky.webp', 90)
    # drifting cloud veil with alpha
    k = tnoise(256, 1024, 3, 4, 77, 6); k = sm(.48, .8, k) * np.sin(np.linspace(0, np.pi, 256))[:, None] ** 1.2; save(np.concatenate([np.ones((256, 1024, 3)), k[..., None]], -1), f'{out}/mist.webp', 88)

def flower(d, cx, cy, R, rot, sq, base, k):
    """One five-petal cherry blossom with notched petals, squashed by sq to suggest tilt."""
    ca, sa = np.cos(rot * 1.7), np.sin(rot * 1.7)
    def P(a, r): X, Y = np.cos(a) * r, np.sin(a) * r * sq; return (cx + X * ca - Y * sa, cy + X * sa + Y * ca)
    for i in range(5):
        a = rot + i * 2 * np.pi / 5; f = .86 + .14 * np.sin(a * 2 + rot * 5); pts = [P(a + s * w, R * r) for s, w, r in ((0, 0, .06), (-1, .30, .34), (-1, .52, .68), (-1, .40, .94), (-1, .13, 1.0), (0, 0, .87), (1, .13, 1.0), (1, .40, .94), (1, .52, .68), (1, .30, .34))]; c = tuple(int(min(255, b_ * f)) for b_ in base); d.polygon(pts, fill=c + (255,), outline=tuple(int(q * .82) for q in c) + (255,)); inn = [P(a + s * w, R * r) for s, w, r in ((0, 0, .05), (-1, .20, .30), (0, 0, .62), (1, .20, .30))]; d.polygon(inn, fill=tuple(int(q * k) for q in (232, 84, 140)) + (255,))
    for i in range(9): a = rot + i * .7; q = P(a, R * .30); d.line([P(0, 0), q], fill=(250, 190, 205, 255), width=max(1, int(R * .03))); d.ellipse([q[0] - R * .035, q[1] - R * .035, q[0] + R * .035, q[1] + R * .035], fill=(255, 226, 150, 255))

def blossoms(out, S=1024):
    """2x2 atlas of blossom clusters for the tree cards."""
    rng = np.random.default_rng(4); K = 2; im = Image.new('RGBA', (S * K, S * K)); C = S * K // 2
    for q in range(4):
        cell = Image.new('RGBA', (C, C)); d = ImageDraw.Draw(cell)
        for _ in range(9): a = rng.uniform(0, 6.28); r = C * rng.uniform(.25, .42); d.line([(C / 2, C / 2), (C / 2 + np.cos(a) * r, C / 2 + np.sin(a) * r)], fill=(66, 36, 44, 255), width=C // 90)
        for _ in range(5): a = rng.uniform(0, 6.28); r = C * rng.uniform(.28, .38); x, y = C / 2 + np.cos(a) * r, C / 2 + np.sin(a) * r; L = C * .028; d.ellipse([x - L * .5, y - L, x + L * .5, y + L], fill=(150, 62, 74, 255))
        N = 58
        for i in range(N): t = i / N; a = rng.uniform(0, 6.28); r = C * .40 * np.sqrt(rng.random()) * (1 - .35 * t); s = .52 + .48 * t; flower(d, C / 2 + np.cos(a) * r, C / 2 + np.sin(a) * r * .9, C * rng.uniform(.065, .092), rng.uniform(0, 6.28), rng.uniform(.6, 1), (int(255 * s), int((140 + 60 * rng.random()) * s), int((190 + 35 * rng.random()) * s)), s)
        im.paste(cell, (q % 2 * C, q // 2 * C))
    im = im.resize((S, S), Image.LANCZOS); a = np.asarray(im, float) / 255; m = a[..., 3] > .4; _, (iy, ix) = distance_transform_edt(~m, return_indices=True); a[..., :3] = a[iy, ix, :3]; save(a, f'{out}/blossom.webp', 90)
    # four loose petals
    P = Image.new('RGBA', (1024, 256)); d = ImageDraw.Draw(P)
    for i in range(4):
        cx = 128 + 256 * i; sq = (1, .8, .55, .9)[i]; pts = [(cx + x * 105 * sq, 128 - y * 115) for x, y in ((0, -1), (-.45, -.7), (-.85, -.05), (-.78, .55), (-.35, .98), (0, .74), (.35, .98), (.78, .55), (.85, -.05), (.45, -.7))]; d.polygon(pts, fill=(255, 176, 208, 255))
        for k in range(-3, 4): d.line([(cx, 128 + 108), (cx + k * 26 * sq, 128 - 70 + abs(k) * 12)], fill=(246, 146, 188, 255), width=3)
    a = np.asarray(P.filter(ImageFilter.GaussianBlur(2)).resize((512, 128), Image.LANCZOS), float) / 255; g = np.linspace(.84, 1.06, 128)[::-1][:, None, None]; a[..., :3] = np.where(a[..., 3:] > .05, a[..., :3] / np.maximum(a[..., 3:], .3) * g, [1, .7, .82]); save(a, f'{out}/petal.webp', 92)

def misc(out):
    save(np.stack([tnoise(256, 256, 4, 4, 50, 5), tnoise(256, 256, 8, 8, 51, 5), tnoise(256, 256, 2, 16, 52, 5)], -1), f'{out}/noise.webp', 92)
if __name__ == '__main__':
    o = sys.argv[1]; os.makedirs(o, exist_ok=True)
    for f in (floor, moon, sky, blossoms, misc): f(o); print(f.__name__)
