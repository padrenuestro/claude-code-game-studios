"""Small Blender helpers shared by the art scripts."""
import bpy, math
import numpy as np
from mathutils import Vector

def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)

def mesh(name, v, f, uv=None, smooth=True, mats=None, mat_idx=None):
    """uv: per-corner list of (u,v) lists matching f."""
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(map(float, p)) for p in v], [], [tuple(map(int, q)) for q in f])
    if uv is not None:
        l = me.uv_layers.new(name='UVMap')
        flat = np.array([c for q in uv for c in q], dtype=np.float32).reshape(-1)
        l.data.foreach_set('uv', flat)
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    if smooth: me.shade_smooth()
    for m in mats or []: me.materials.append(m)
    if mat_idx is not None: me.polygons.foreach_set('material_index', np.array(mat_idx, dtype=np.int32))
    me.update()
    return ob

def mat(name, col, rough=.6, metal=0., emit=None, estr=1.):
    m = bpy.data.materials.new(name)
    try: m.use_nodes = True
    except Exception: pass
    b = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    b.inputs['Base Color'].default_value = (*col, 1)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    if emit: b.inputs['Emission Color'].default_value = (*emit, 1); b.inputs['Emission Strength'].default_value = estr
    return m

def activate(ob):
    bpy.ops.object.select_all(action='DESELECT') if bpy.context.object else None
    for o in bpy.context.selected_objects: o.select_set(False)
    ob.select_set(True); bpy.context.view_layer.objects.active = ob

def apply_mods(ob):
    activate(ob)
    for m in list(ob.modifiers): bpy.ops.object.modifier_apply(modifier=m.name)

def verts(ob, ev=False):
    if ev:
        d = bpy.context.evaluated_depsgraph_get(); me = ob.evaluated_get(d).to_mesh()
    else: me = ob.data
    a = np.empty(len(me.vertices) * 3, dtype=np.float32); me.vertices.foreach_get('co', a)
    return a.reshape(-1, 3).astype(float)

def setup_cycles(samples=24):
    s = bpy.context.scene
    s.render.engine = 'CYCLES'; s.cycles.device = 'CPU'; s.cycles.samples = samples
    s.cycles.use_denoising = True; s.render.threads_mode = 'AUTO'
    return s

def studio():
    w = bpy.data.worlds.new('w'); bpy.context.scene.world = w
    try: w.use_nodes = True
    except Exception: pass
    bg = next(n for n in w.node_tree.nodes if n.type == 'BACKGROUND')
    bg.inputs[0].default_value = (.25, .27, .35, 1); bg.inputs[1].default_value = .8
    for loc, e, c, sz in [((-2, -3, 3.2), 160, (1, .93, .85), 1.2), ((3, -1, 2), 60, (.6, .7, 1), 1.5), ((0, 3, 3), 180, (.8, .85, 1), 1)]:
        l = bpy.data.lights.new('a', 'AREA'); l.energy = e; l.color = c; l.size = sz
        o = bpy.data.objects.new('a', l); bpy.context.scene.collection.objects.link(o); o.location = loc
        o.rotation_euler = (Vector((0, 0, 1.1)) - o.location).to_track_quat('-Z', 'Y').to_euler()

def shot(path, target=(0, 0, .95), dist=4, az=0, el=5, lens=70, res=(600, 900), samples=24):
    s = setup_cycles(samples)
    cam = bpy.data.objects.get('cam')
    if not cam:
        cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); s.collection.objects.link(cam)
    s.camera = cam; cam.data.lens = lens
    a, e = math.radians(az), math.radians(el); t = Vector(target)
    cam.location = t + Vector((math.sin(a) * math.cos(e), -math.cos(a) * math.cos(e), math.sin(e))) * dist
    cam.rotation_euler = (t - cam.location).to_track_quat('-Z', 'Y').to_euler()
    s.render.resolution_x, s.render.resolution_y = res; s.render.filepath = path
    bpy.ops.render.render(write_still=True)

def sheet(paths, out):
    from PIL import Image
    im = [Image.open(p).convert('RGB') for p in paths]
    w = sum(i.width for i in im); c = Image.new('RGB', (w, max(i.height for i in im))); x = 0
    for i in im: c.paste(i, (x, 0)); x += i.width
    c.save(out)
