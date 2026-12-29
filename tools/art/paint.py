"""Atlas packing, texel rasterising, AO baking and GLB export shared by both fighters."""
import bpy, os, math
import numpy as np
from numba import njit
from PIL import Image, ImageDraw, ImageFilter
from scipy.ndimage import distance_transform_edt, gaussian_filter
import bl
from char import *

def tile_uv(part, density):
    """uv0 rescaled so one uv unit = one metre / density on both axes."""
    v = part.v; du = []; dv = []; w = []
    for q, u in zip(part.f, part.uv):
        a = np.array(u[:3]); P = v[q[:3]]; E = np.array([P[1] - P[0], P[2] - P[0]]); D = np.array([a[1] - a[0], a[2] - a[0]]); det = np.linalg.det(D)
        if abs(det) < 1e-12: continue
        J = np.linalg.solve(D, E); du.append(np.linalg.norm(J[0])); dv.append(np.linalg.norm(J[1])); w.append(np.linalg.norm(np.cross(*E)))
    su, sv = np.average(du, weights=w) * density, np.average(dv, weights=w) * density
    return su, sv

def assemble(parts, density, order=None):
    names = max((p.names for p in parts.values()), key=len); obs = []
    pad(list(parts.values()), names)
    for k, p in parts.items():
        ob = p.to_obj(k); me = ob.data; l = me.uv_layers.new(name='atlas'); su, sv = tile_uv(p, density.get(k, 1.)); uv = np.array([c for q in p.uv for c in q]) * [su, sv]
        l.data.foreach_set('uv', uv.astype(np.float32).ravel()); me.uv_layers.active = l; obs.append(ob)
    for o in bpy.context.selected_objects: o.select_set(False)
    for o in obs: o.select_set(True)
    bpy.context.view_layer.objects.active = obs[0]
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.select_all(action='SELECT')
    bpy.ops.uv.pack_islands(rotate=True, scale=True, margin=.0025, shape_method='AABB' if 0 else 'CONCAVE'); bpy.ops.object.mode_set(mode='OBJECT')
    return {o.name: o for o in obs}, names

def pad(ps, names):
    for p in ps:
        if p.names is names or p.names == names: continue
        W = np.zeros((len(p.v), len(names)))
        for j, k in enumerate(p.names): W[:, names.index(k)] = p.W[:, j]
        p.W = W; p.names = names

@njit
def _raster(uv, attr, S, out, mask, pid, ids):
    for t in range(uv.shape[0]):
        x0, y0, x1, y1, x2, y2 = uv[t, 0, 0] * S - .5, uv[t, 0, 1] * S - .5, uv[t, 1, 0] * S - .5, uv[t, 1, 1] * S - .5, uv[t, 2, 0] * S - .5, uv[t, 2, 1] * S - .5
        d = (y1 - y2) * (x0 - x2) + (x2 - x1) * (y0 - y2)
        if abs(d) < 1e-12: continue
        for y in range(max(0, int(min(y0, y1, y2)) - 1), min(S, int(max(y0, y1, y2)) + 3)):
            for x in range(max(0, int(min(x0, x1, x2)) - 1), min(S, int(max(x0, x1, x2)) + 3)):
                a = ((y1 - y2) * (x - x2) + (x2 - x1) * (y - y2)) / d; b = ((y2 - y0) * (x - x2) + (x0 - x2) * (y - y2)) / d; c = 1 - a - b
                e = min(a, b, c); inside = e >= -1e-4
                if inside or (mask[y, x] == 0 and e > -.6 and abs(d) > .5 and (min(abs(x - x0), abs(x - x1), abs(x - x2)) < 60)):
                    if not inside:
                        a = max(a, 0.); b = max(b, 0.); c = max(c, 0.); s = a + b + c; a /= s; b /= s; c /= s
                        px = a * x0 + b * x1 + c * x2; py = a * y0 + b * y1 + c * y2
                        if (px - x) ** 2 + (py - y) ** 2 > 2.3: continue
                    for k in range(attr.shape[2]): out[y, x, k] = a * attr[t, 0, k] + b * attr[t, 1, k] + c * attr[t, 2, k]
                    mask[y, x] = 1; pid[y, x] = ids[t]

def raster(objs, parts, S):
    """Per texel: position 3, normal 3, uv0 2, and the part index (-1 empty)."""
    U = []; A = []; I = []; keys = list(parts)
    for i, k in enumerate(keys):
        me = objs[k].data; p = parts[k]; me.calc_loop_triangles(); n = len(me.loop_triangles); L = np.empty(n * 3, np.int32); me.loop_triangles.foreach_get('loops', L)
        VI = np.empty(len(me.loops), np.int32); me.loops.foreach_get('vertex_index', VI)
        at = np.empty(len(me.loops) * 2, np.float32); me.uv_layers['atlas'].data.foreach_get('uv', at); u0 = np.empty(len(me.loops) * 2, np.float32); me.uv_layers[0].data.foreach_get('uv', u0)
        U.append(at.reshape(-1, 2)[L].reshape(-1, 3, 2)); A.append(np.concatenate([p.v[VI[L]], p.n[VI[L]], u0.reshape(-1, 2)[L]], 1).reshape(-1, 3, 8)); I.append(np.full(n, i))
    out = np.zeros((S, S, 8)); mask = np.zeros((S, S), np.uint8); pid = np.full((S, S), -1, np.int64)
    _raster(np.concatenate(U).astype(np.float64), np.concatenate(A).astype(np.float64), S, out, mask, pid, np.concatenate(I)); return out, mask, pid, keys

def bake_ao(objs, S, loose, dist=.25, samples=24):
    """AO of the tight-fitting parts without the loose ones, then the loose ones with everything."""
    s = bl.setup_cycles(samples); w = bpy.data.worlds.new('w'); s.world = w; w.light_settings.distance = dist
    img = bpy.data.images.new('ao', S, S, float_buffer=True); m = bpy.data.materials.new('b')
    try: m.use_nodes = True
    except Exception: pass
    n = m.node_tree.nodes.new('ShaderNodeTexImage'); n.image = img; m.node_tree.nodes.active = n
    for o in objs.values(): o.data.materials.clear(); o.data.materials.append(m)
    s.render.bake.margin = 6; s.cycles.use_denoising = False; first = True
    tight = [o for k, o in objs.items() if k not in loose]
    for grp, hide in ((tight, [objs[k] for k in objs if k in loose]), ([objs[k] for k in objs if k in loose], [])):
        for o in objs.values(): o.hide_render = o in hide; o.select_set(o in grp); o.data.uv_layers.active = o.data.uv_layers['atlas']
        bpy.context.view_layer.objects.active = grp[0]; bpy.ops.object.bake(type='AO', use_clear=first, margin=6, uv_layer='atlas'); first = False
    for o in objs.values(): o.hide_render = False
    a = np.empty(S * S * 4, np.float32); img.pixels.foreach_get(a); return a.reshape(S, S, 4)[..., 0].astype(float)

# ---------- pattern helpers (all vectorised) ----------
def _h(ix, iy, iz):
    n = np.sin(ix * 127.1 + iy * 311.7 + iz * 74.7) * 43758.5453; return n - np.floor(n)
def noise(p):
    i = np.floor(p); f = p - i; f = f * f * (3 - 2 * f); r = 0
    for a in (0, 1):
        for b in (0, 1):
            for c in (0, 1): r = r + _h(i[..., 0] + a, i[..., 1] + b, i[..., 2] + c) * (f[..., 0] if a else 1 - f[..., 0]) * (f[..., 1] if b else 1 - f[..., 1]) * (f[..., 2] if c else 1 - f[..., 2])
    return r
def fbm(p, o=4):
    r = 0; a = .5
    for _ in range(o): r = r + a * noise(p); p = p * 2.03 + 11.7; a *= .5
    return r / (1 - .5 ** o)
def mix(a, b, t): return a + (np.asarray(b) - a) * np.asarray(t)[..., None]
def lerp(a, b, t): return a + (b - a) * t
def sample(img, u, v):
    """Bilinear, v up."""
    H, W = img.shape[:2]; x = np.clip(u, 0, 1) * (W - 1); y = (1 - np.clip(v, 0, 1)) * (H - 1); x0 = np.floor(x).astype(int); y0 = np.floor(y).astype(int); x1 = np.minimum(x0 + 1, W - 1); y1 = np.minimum(y0 + 1, H - 1); fx = x - x0; fy = y - y0
    return img[y0, x0] * (1 - fx) * (1 - fy) + img[y0, x1] * fx * (1 - fy) + img[y1, x0] * (1 - fx) * fy + img[y1, x1] * fx * fy

class Ink:
    """Anti-aliased line art in 0..1 coordinates (v up)."""
    def __init__(s, w, h, ss=3): s.w, s.h, s.k = w * ss, h * ss, ss; s.im = Image.new('L', (s.w, s.h)); s.d = ImageDraw.Draw(s.im)
    def line(s, pts, wd):
        q = [(p[0] * s.w, (1 - p[1]) * s.h) for p in pts]; r = wd * s.w; s.d.line(q, fill=255, width=max(1, int(r)), joint='curve')
        for p in (q[0], q[-1]): s.d.ellipse([p[0] - r / 2, p[1] - r / 2, p[0] + r / 2, p[1] + r / 2], fill=255)
    def spiral(s, cx, cy, r, turns, a0, dirn, wd, asp=None):
        asp = asp or s.w / s.h; t = np.linspace(0, 1, 60); a = a0 + dirn * t * turns * 2 * np.pi; rr = r * (1 - t) ** .8 + r * .06; s.line(list(zip(cx + np.cos(a) * rr, cy + np.sin(a) * rr * asp)), wd)
    def arr(s): return np.asarray(s.im.resize((s.w // s.k, s.h // s.k), Image.LANCZOS), float) / 255

def normal_from_height(h, mask, texel):
    """h in metres over the atlas; texel = metres per texel (array or scalar)."""
    d, (iy, ix) = distance_transform_edt(mask == 0, return_indices=True); h = h[iy, ix]
    gx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) / (2 * texel); gy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) / (2 * texel); lim = 1.2; gx = np.clip(gx, -lim, lim); gy = np.clip(gy, -lim, lim)
    n = np.stack([-gx, -gy, np.ones_like(h)], -1); n /= np.linalg.norm(n, axis=-1, keepdims=True); return n * .5 + .5

def dilate(img, mask, r=8):
    d, (iy, ix) = distance_transform_edt(mask == 0, return_indices=True); return img[iy, ix]
def srgb(x): x = np.clip(x, 0, 1); return np.where(x < .0031308, 12.92 * x, 1.055 * x ** (1 / 2.4) - .055)
def lin(x): x = np.asarray(x, float); return np.where(x < .04045, x / 12.92, ((x + .055) / 1.055) ** 2.4)
def hexc(s): return lin(np.array([int(s[i:i + 2], 16) for i in (0, 2, 4)]) / 255)
def save(a, path): Image.fromarray((np.clip(a, 0, 1)[::-1] * 255 + .5).astype(np.uint8)).save(path); return path

def finish(name, b, parts, objs, names, maps, outdir):
    """maps: dict color(linear) / normal / orm -> writes textures, one skinned mesh and the GLB."""
    os.makedirs(outdir, exist_ok=True); P = {}
    P['color'] = save(srgb(maps['color']), f'{outdir}/{name}_color.png'); P['normal'] = save(maps['normal'], f'{outdir}/{name}_normal.png'); P['orm'] = save(maps['orm'], f'{outdir}/{name}_orm.png')
    m = bpy.data.materials.new(name)
    try: m.use_nodes = True
    except Exception: pass
    nt = m.node_tree; bs = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    def tex(k, cs):
        n = nt.nodes.new('ShaderNodeTexImage'); n.image = bpy.data.images.load(P[k]); n.image.colorspace_settings.name = cs; return n
    nt.links.new(tex('color', 'sRGB').outputs[0], bs.inputs['Base Color']); nm = nt.nodes.new('ShaderNodeNormalMap'); nt.links.new(tex('normal', 'Non-Color').outputs[0], nm.inputs['Color']); nt.links.new(nm.outputs[0], bs.inputs['Normal'])
    sep = nt.nodes.new('ShaderNodeSeparateColor'); nt.links.new(tex('orm', 'Non-Color').outputs[0], sep.inputs[0]); nt.links.new(sep.outputs[1], bs.inputs['Roughness']); nt.links.new(sep.outputs[2], bs.inputs['Metallic'])
    for o in objs.values():
        o.data.materials.clear(); o.data.materials.append(m); o.data.uv_layers.remove(o.data.uv_layers[0])
    bl.activate(list(objs.values())[0])
    for o in objs.values(): o.select_set(True)
    bpy.ops.object.join(); ob = bpy.context.object; ob.name = name
    ar = bpy.data.armatures.new(name + '_rig'); ao = bpy.data.objects.new(name + '_rig', ar); bpy.context.scene.collection.objects.link(ao); bl.activate(ao); bpy.ops.object.mode_set(mode='EDIT')
    for k in b.bones:
        e = ar.edit_bones.new(k); e.head = b.head[k]; e.tail = b.tail[k]
        if (e.tail - e.head).length < .01: e.tail = e.head + (e.tail - e.head).normalized() * .03
    for k, p, h, t in b.extra_bones: e = ar.edit_bones.new(k); e.head = h; e.tail = t
    for k in b.bones:
        if b.parent[k]: ar.edit_bones[k].parent = ar.edit_bones[b.parent[k]]
    for k, p, h, t in b.extra_bones: ar.edit_bones[k].parent = ar.edit_bones[p]
    bpy.ops.object.mode_set(mode='OBJECT'); ob.parent = ao; md = ob.modifiers.new('a', 'ARMATURE'); md.object = ao
    return ob, ao

def export(path, *obs):
    for o in bpy.context.selected_objects: o.select_set(False)
    for o in obs: o.select_set(True)
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', use_selection=True, export_animations=False, export_tangents=False, export_influence_nb=4, export_yup=True, export_image_format='AUTO')

def texel_world(objs, parts, S, pid, keys):
    """Metres per texel for every part, spread over the atlas."""
    out = np.full(pid.shape, .001)
    for i, k in enumerate(keys):
        o = objs[k]; me = o.data; uv = np.empty(len(me.loops) * 2, np.float32); me.uv_layers['atlas'].data.foreach_get('uv', uv); uv = uv.reshape(-1, 2); aw = au = 0
        for q in list(me.polygons)[::7]:
            u = uv[list(q.loop_indices)]; au += abs(sum(u[a][0] * u[(a + 1) % len(u)][1] - u[(a + 1) % len(u)][0] * u[a][1] for a in range(len(u)))) / 2; aw += q.area
        out[pid == i] = np.sqrt(aw / max(au, 1e-12)) / S
    return out
