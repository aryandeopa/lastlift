"""Rebuilds the characters and the hotel from the Blender file in higher quality, ready for rig.mjs.
Work on a copy of the .blend. This script never saves it.
Run: Blender -b copy.blend -P scripts/build-models.py -- <output folder>"""
import bpy, bmesh, math, os, random, re, sys
from mathutils import Matrix, Vector

OUT = sys.argv[sys.argv.index('--') + 1]
os.makedirs(OUT, exist_ok=True)
W = bpy.data.scenes.new('_build')
MOODS = ('happy', 'sad', 'angry', 'sleepy', 'scared')
SPREAD = math.radians(45)          # arms are modelled held out, so sleeves and body join cleanly
SHOULDER = Vector((0.2, 0, 1.07))  # mirrored for the other side

# ---------- materials ----------
def srgb(v): return round(255 * (12.92 * v if v <= .0031308 else 1.055 * v ** (1 / 2.4) - .055))
def hexof(c): return ''.join(f'{max(0, min(255, srgb(v))):02X}' for v in c[:3])
def linear(h): return [((int(h[i:i + 2], 16) / 255 + .055) / 1.055) ** 2.4 for i in (0, 2, 4)] + [1]
def paint(name, colour, rough, metal=0, glow=0):
    m = bpy.data.materials.get(name)
    if not m:
        m = bpy.data.materials.new(name); m.use_nodes = True
        q = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED').inputs
        q['Base Color'].default_value = colour; q['Roughness'].default_value = rough; q['Metallic'].default_value = metal
        if glow: q['Emission Color'].default_value = colour; q['Emission Strength'].default_value = glow
    return m
def tidy(m):
    """One material per look, named the way the game expects."""
    b = next((n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'), None) if m else None
    if not b: return m
    i = b.inputs; c = i['Base Color'].default_value[:]; h = hexof(c)
    r, me, e = (round(i[k].default_value, 2) for k in ('Roughness', 'Metallic', 'Emission Strength'))
    n = f'{h}_r{int(r * 100)}_m{int(me * 100)}' + (f'_e{int(e * 100)}' if e else '')
    if h in ('6A45B5', 'D9791E') and r >= .7: n = ('Hoodie_' if r < .8 else 'HoodieTrim_') + '6A45B5'
    return paint('G_' + n, c, r, me, e)

# ---------- pieces ----------
def put(me, mat, part):
    if mat: me.materials.clear(); me.materials.append(mat)
    for p in me.polygons: p.material_index = 0; p.use_smooth = True
    me.set_sharp_from_angle(angle=math.radians(42))
    o = bpy.data.objects.new(part, me); o['part'] = part; W.collection.objects.link(o)
    return o
def finish(o, *mods):
    """Applies modifiers given as (type, settings)."""
    for kind, opts in mods:
        m = o.modifiers.new('m', kind)
        for k, v in opts.items(): setattr(m, k, v)
    W.view_layers[0].update()
    with bpy.context.temp_override(scene=W, view_layer=W.view_layers[0]): g = W.view_layers[0].depsgraph; g.update()
    me = bpy.data.meshes.new_from_object(o.evaluated_get(g)); o.modifiers.clear(); o.data = me
    return o
def ball(at, size, seg=24):
    bm = bmesh.new(); bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=seg // 2, radius=1)
    me = bpy.data.meshes.new('b'); bm.transform(Matrix.Translation(at) @ Matrix.Diagonal((*size, 1))); bm.to_mesh(me); bm.free(); return me
def tube(points, radii, sides=20, rings=14, caps=True):
    """A smooth limb through some points, with rounded ends."""
    pts = [Vector(p) for p in points]; n = len(pts) - 1
    def at(t):
        t = max(0, min(n - 1e-6, t * n)); i = int(t); f = t - i
        a, b, c, d = pts[max(0, i - 1)], pts[i], pts[i + 1], pts[min(n, i + 2)]
        p = .5 * ((2 * b) + (c - a) * f + (2 * a - 5 * b + 4 * c - d) * f * f + (3 * b - a - 3 * c + d) * f ** 3)
        return p, radii[i] * (1 - f) + radii[i + 1] * f
    line = [at(k / rings) for k in range(rings + 1)]
    if caps:
        for end, other, r in ((0, 1, line[0][1]), (-1, -2, line[-1][1])):
            p = line[end][0]; d = (p - line[other][0]).normalized()
            extra = [(p + d * r * math.sin(a), r * math.cos(a)) for a in (math.radians(q) for q in (22, 45, 66, 86))]
            line = extra[::-1] + line if end == 0 else line + extra
    bm = bmesh.new(); loops = []; side = None
    for k, (p, r) in enumerate(line):
        d = (line[min(k + 1, len(line) - 1)][0] - line[max(k - 1, 0)][0]).normalized()
        side = (side - d * side.dot(d)).normalized() if side else d.orthogonal().normalized()
        up = d.cross(side)
        loops.append([bm.verts.new(p + (side * math.cos(2 * math.pi * s / sides) + up * math.sin(2 * math.pi * s / sides)) * r) for s in range(sides)])
    for a, b in zip(loops, loops[1:]):
        for s in range(sides): bm.faces.new((a[s], a[(s + 1) % sides], b[(s + 1) % sides], b[s]))
    bm.faces.new(loops[0][::-1]); bm.faces.new(loops[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new('t'); bm.to_mesh(me); bm.free(); return me
def joined(meshes):
    bm = bmesh.new()
    for m in meshes: bm.from_mesh(m)
    me = bpy.data.meshes.new('j'); bm.to_mesh(me); bm.free(); return me
def melt(meshes, voxel, smooth, tris, mat, part):
    """Fuses overlapping shapes into one soft skin."""
    o = put(joined(meshes), mat, part)
    finish(o, ('REMESH', dict(mode='VOXEL', voxel_size=voxel)), ('SMOOTH', dict(factor=.5, iterations=smooth)))
    n = sum(len(p.vertices) - 2 for p in o.data.polygons)
    if n > tris: finish(o, ('DECIMATE', dict(ratio=tris / n)))
    for p in o.data.polygons: p.use_smooth = True
    return o
def out(me, side):
    """From an arm hanging straight down to one held out to the side."""
    s = SHOULDER.copy(); s.x *= side
    me.transform(Matrix.Translation(s) @ Matrix.Rotation(-SPREAD * side, 4, 'Y') @ Matrix.Translation(-s)); return me

def original(o, root, rounded=True):
    """An object from the file, in its character's own space, with curve ends rounded off."""
    if o.type == 'CURVE':
        o.data.resolution_u = min(o.data.resolution_u, 8); o.data.bevel_resolution = 4 if o.data.bevel_depth > .015 else 2
    bpy.context.view_layer.update(); g = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(o.evaluated_get(g), depsgraph=g); here = root.matrix_world.inverted() @ o.matrix_world
    if not me.polygons: return None
    if rounded and o.type == 'CURVE' and o.data.bevel_depth > .004:
        tips = [ball(s.points[i].co.to_3d(), [o.data.bevel_depth * s.points[i].radius] * 3, 14) for s in o.data.splines if len(s.points) and not s.use_cyclic_u for i in (0, -1) if s.points[i].radius * o.data.bevel_depth > .004]
        me = joined([me] + tips)
    me.transform(here)
    if here.determinant() < 0: me.flip_normals()
    while me.uv_layers: me.uv_layers.remove(me.uv_layers[0])
    return me
def bounds(me):
    c = [v.co for v in me.vertices]; return [min(v[i] for v in c) for i in range(3)], [max(v[i] for v in c) for i in range(3)]

# ---------- one character, with every face ----------
def is_eye(h, r): return h in ('F7F4EE', 'FFFFFF', '120C0E') or r == 10
def horn_or_fin(mat, lo, hi):
    """The mutants in the file have horns and spiky fins, which look angry whatever the face says."""
    return mat.name.startswith(('G_E6CF9C', 'G_A9844A')) or mat.name.startswith('G_2A8A5B') and max(-lo[0], hi[0]) > .5
def elf_ear(s, inside):
    """A long soft ear, out and a little up. `inside` is the darker hollow in the front of it."""
    path = [(.27, .0, 1.4), (.36, .005, 1.435), (.46, .02, 1.5), (.585, .045, 1.6)]
    me = tube(path, (.062, .088, .062, .012), 20, 16) if not inside else tube([(.335, 0, 1.427), (.385, .003, 1.45), (.45, .015, 1.494), (.53, .03, 1.556)], (.03, .05, .036, .007), 16, 12)
    # Flat like an ear, and turned a little to the front.
    me.transform(Matrix.Diagonal((1, .42, 1, 1))); me.transform(Matrix.Translation((0, -.02 if inside else 0, 0)))
    if s < 0: me.transform(Matrix.Diagonal((-1, 1, 1, 1))); me.flip_normals()
    return me
def build(kind, moods):
    S = bpy.data.scenes['Models']
    for w in bpy.context.window_manager.windows: w.scene = S
    S.view_layers[0].update()
    found, seen = [], {}
    for mood in moods:
        c = S.collection.children[f'{kind}_{mood}']; root = next(o for o in c.objects if o.type == 'EMPTY' and not o.parent)
        for o in c.objects:
            if o.type not in ('MESH', 'CURVE'): continue
            me = original(o, root)
            if not me: continue
            mat = tidy(o.material_slots[0].material); lo, hi = bounds(me)
            key = (mat.name, *(round(v, 2) for v in lo + hi)); seen.setdefault(key, set()).add(mood)
            found.append((mood, key, me, mat, lo, hi))
    coat = skin = legs = None; faces = {m: [] for m in moods}; made = []
    def name(face, part, side=''): return f'{face}|{part}|{side}'
    for mood, key, me, mat, lo, hi in found:
        x = (lo[0] + hi[0]) / 2; side = 'L' if x > 0 else 'R'; h = mat.name.split('_')[1]; common = len(seen[key]) == len(moods)
        first = mood == moods[0]
        if hi[2] <= .12:                                            # shoes
            if first: made.append(put(me, mat, name('all', 'foot', side)))
        elif hi[2] <= .84 and (lo[2] < .1 or hi[2] < .7):                                         # trousers and hands are made again below
            if abs(x) < .15: legs = mat
        elif lo[2] < .65 and hi[2] < 1.2 and abs(x) > .2: pass      # sleeves too
        elif lo[2] < .65 and hi[2] > 1.1:
            if first: coat, body = mat, me
        elif lo[2] > 1.0 and hi[2] < 1.26 and lo[2] < 1.1 and hi[0] - lo[0] < .2 and hi[1] - lo[1] < .2 and abs(x) < .01 and hi[1] > 0: skin = mat  # neck
        elif hi[2] < 1.25 and lo[2] < 1.15:
            if first: made.append(put(me, mat, name('all', 'body')))
        else:
            r = int(re.search(r'_r(\d+)', mat.name + '_r0').group(1)); eye = is_eye(h, r) and hi[0] - lo[0] < .17 and abs(x) > .05 and lo[2] > 1.36
            if common and not first: continue
            if kind == 'Mutant' and horn_or_fin(mat, lo, hi): continue
            o = put(me, mat, name('all' if common else mood, 'eye' if eye else 'head', side))
            made.append(o)
            if not common: faces[mood].append((o, h, lo, hi, side, eye))
    # body and sleeves in one piece
    arms = []
    for s in (1, -1):
        a = SHOULDER.copy(); a.x *= s
        arm = [a + Vector((-.03 * s, 0, .012)), a + Vector((0, 0, -.06)), a + Vector((0, 0, -.23)), a + Vector((0, 0, -.44))]
        arms.append(out(tube(arm, (.074, .078, .07, .062), 24, 16), s))
        ring = tube([a + Vector((0, 0, -.425)), a + Vector((0, 0, -.45))], (.067, .067), 24, 2); arms.append(out(ring, s))
        w = a + Vector((0, 0, -.5)); hand = [ball(w, (.05, .043, .056)), tube([w + Vector((0, 0, .075)), w], (.034, .04), 16, 4)]
        for k, dx in enumerate((-.03, 0, .03)):
            hand.append(tube([w + Vector((dx, -.004, -.03)), w + Vector((dx * 1.12, -.018, -.072 - (.006 if k == 1 else 0))), w + Vector((dx * 1.1, -.036, -.1 - (.006 if k == 1 else 0)))], (.02, .0185, .016), 14, 6))
        hand.append(tube([w + Vector((.03 * s, -.012, .012)), w + Vector((.06 * s, -.03, -.015)), w + Vector((.06 * s, -.046, -.045))], (.02, .0195, .017), 14, 6))
        # Palms face the body, thumbs forward.
        for m in hand: m.transform(Matrix.Translation(w) @ Matrix.Rotation(math.radians(-72 * s), 4, 'Z') @ Matrix.Translation(-w))
        made.append(melt([out(m, s) for m in hand], .0055, 3, 1500, skin, name('all', 'hand', 'L' if s > 0 else 'R')))
    made.append(melt([body] + arms, .0095, 5, 7000, coat, name('all', 'coat')))
    made.append(put(tube([(0, .005, 1.06), (0, .005, 1.2)], (.085, .078), 28, 6), skin, name('all', 'neck')))
    # trousers with a real seat, and enough rings to bend at the knee
    for s in (1, -1):
        leg = [(.088 * s, 0, .72), (.098 * s, 0, .55), (.1 * s, -.004, .38), (.101 * s, 0, .22), (.101 * s, .004, .075)]
        made.append(put(tube(leg, (.108, .102, .092, .084, .087), 26, 26, False), legs, name('all', 'leg', 'L' if s > 0 else 'R')))
    made.append(put(ball((0, 0, .68), (.2, .125, .085), 28), legs, name('all', 'body')))
    if kind == 'Mutant':
        for s, side in ((1, 'L'), (-1, 'R')):
            made.append(put(elf_ear(s, False), skin, name('all', 'head', side)))
            made.append(put(elf_ear(s, True), paint('G_2A8A5B_r50_m0', linear('2A8A5B'), .5), name('all', 'head', side)))
    if len(moods) > 1: more_faces(kind, faces, made, name, skin)
    return made

def more_faces(kind, faces, made, name, skin):
    """Sleepy and scared, from the same kit of parts."""
    wide = .125 if kind == 'Mutant' else .1; front = -.022 if kind == 'Mutant' else 0; top = 1.42
    brow = next(o for o, h, lo, hi, s, e in faces['happy'] if lo[2] > 1.5 and hi[2] - lo[2] < .07 and o.data.materials[0].name.endswith('_r70_m0'))
    dark, tooth, tear = (paint('G_' + n, linear(n[:6]), r) for n, r in (('4A0F1C_r40_m0', .4), ('FFFDF6_r20_m0', .2), ('BFE8FF_r3_m0_e25', .03)))
    lidmat = next(o.data.materials[0] for o, h, lo, hi, s, e in faces['sad'] if not e and lo[2] > 1.4 and lo[2] < 1.45 and hi[1] - lo[1] > .1)
    def add(mood, me, mat, part='head', side=''): made.append(put(me, mat, name(mood, part, side)))
    for s, side in ((1, 'L'), (-1, 'R')):
        for o, h, lo, hi, sd, eye in faces['happy']:
            if sd != side or not eye: continue
            for mood, size, drop in (('scared', .62, 0), ('sleepy', .95, -.012)):
                me = o.data.copy(); c = Vector(((lo[0] + hi[0]) / 2 if h == 'FFFFFF' else wide * s, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2 if h != 'FFFFFF' else 1.45))
                c = Vector((wide * s, c.y, 1.45))
                me.transform(Matrix.Translation(c + Vector((0, -.002, drop))) @ Matrix.Diagonal((size, 1, size, 1)) @ Matrix.Translation(-c)); add(mood, me, o.data.materials[0], 'eye', side)
        white = Vector((wide * s, -.215 + front, 1.45)); r = .0765 if kind == 'Mutant' else .0745
        # heavy lids: the upper part of a ball just bigger than the eye
        lid = bmesh.new(); bmesh.ops.create_uvsphere(lid, u_segments=32, v_segments=20, radius=r)
        tilt = Vector((.1 * s, .3, 1)).normalized()
        bmesh.ops.bisect_plane(lid, geom=lid.verts[:] + lid.edges[:] + lid.faces[:], plane_co=(0, 0, -.022), plane_no=tilt, clear_inner=True)
        me = bpy.data.meshes.new('lid'); lid.transform(Matrix.Translation(white)); lid.to_mesh(me); lid.free()
        o = put(me, lidmat, name('sleepy', 'head', side)); finish(o, ('SOLIDIFY', dict(thickness=.007, offset=1))); made.append(o)
        y = front - .205
        add('sleepy', tube([(s * (wide + .068), y + .012, top + .104), (s * wide, y - .012, top + .124), (s * (wide - .062), y - .03, top + .122)], (.009, .02, .015), 14, 12), brow.data.materials[0])
        add('scared', tube([(s * (wide + .07), y + .02, top + .128), (s * wide, y + .006, top + .185), (s * (wide - .06), y - .008, top + .215)], (.009, .019, .016), 14, 12), brow.data.materials[0])
    # sleepy: mouth hanging a little open and a drop at the corner
    add('sleepy', ball((-.004, front - .218, 1.252), (.034, .022, .019), 24), dark)
    add('sleepy', joined([ball((.034, front - .231, 1.226), (.012, .009, .017), 16), tube([(.034, front - .23, 1.23), (.03, front - .23, 1.252)], (.009, .003), 12, 4)]), tear)
    # scared: mouth wide open, and a drop of sweat on the brow
    add('scared', ball((0, front - .212, 1.245), (.058, .03, .05), 28), dark)
    add('scared', ball((0, front - .226, 1.276), (.04, .018, .011), 20), tooth)
    x = -.205 if kind == 'Mutant' else -.2
    add('scared', joined([ball((x, front - .165, 1.53), (.018, .013, .024), 18), tube([(x, front - .163, 1.545), (x + .004, front - .152, 1.583)], (.012, .003), 14, 5)]), tear)

def save(file, objs):
    for w in bpy.context.window_manager.windows: w.scene = W
    for o in W.objects: o.select_set(o in objs, view_layer=W.view_layers[0])
    with bpy.context.temp_override(scene=W, view_layer=W.view_layers[0], selected_objects=objs, active_object=objs[0]):
        bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, file), export_format='GLB', use_selection=True, use_active_scene=True, export_apply=True, export_yup=True,
                                  export_animations=False, export_cameras=False, export_lights=False, export_texcoords=False, export_extras=True)
    print('BUILT', file, len(objs), 'parts', sum(len(p.vertices) - 2 for o in objs for p in o.data.polygons), 'triangles', flush=True)
    for o in list(objs): bpy.data.objects.remove(o)

# With more names after the folder, only those are built, and not the hotel.
ONLY = sys.argv[sys.argv.index('--') + 2:]
for kind, moods in (('Human_man', MOODS[:3]), ('Human_woman', MOODS[:3]), ('Mutant', MOODS[:3]), ('Operator', MOODS[:1])):
    if not ONLY or kind in ONLY: save(kind + '.glb', build(kind, moods))

if ONLY: sys.exit()

# ---------- the hotel: its old tube sign, a few knocks, and windows in the skyline ----------
S = bpy.data.scenes['BG_Hotel']
for w in bpy.context.window_manager.windows: w.scene = S
S.view_layers[0].update(); parts = []; towers = []
for o in S.objects:
    if o.type not in ('MESH', 'CURVE') or not o.material_slots: continue
    m = o.material_slots[0].material; kinds = {n.type for n in m.node_tree.nodes}
    if 'VALTORGB' in kinds: continue
    corners = [o.matrix_world @ Vector(v) for v in o.bound_box]; lo, hi = ([f(v[i] for v in corners) for i in range(3)] for f in (min, max))
    if lo[2] > 11.7 and (o.type == 'CURVE' or lo[1] < -.6 and hi[1] < -.5): continue  # the old sign and its loose posts
    if 'TEX_CHECKER' in kinds:
        t = next(n for n in m.node_tree.nodes if n.type == 'TEX_CHECKER'); st = 1 / t.inputs['Scale'].default_value; z = hi[2] + .001
        for tone in (0, 1):
            V, F = [], []
            for a in range(math.floor(lo[0] / st), math.ceil(hi[0] / st)):
                for b in range(math.floor(lo[1] / st), math.ceil(hi[1] / st)):
                    p, q, u, v = max(lo[0], a * st), min(hi[0], (a + 1) * st), max(lo[1], b * st), min(hi[1], (b + 1) * st)
                    if (a + b) % 2 != tone or q - p < 1e-4 or v - u < 1e-4: continue
                    n = len(V); V += [(p, u, z), (q, u, z), (q, v, z), (p, v, z)]; F.append((n, n + 1, n + 2, n + 3))
            me = bpy.data.meshes.new('tiles'); me.from_pydata(V, [], F); c = t.inputs[f'Color{tone + 1}'].default_value[:]
            parts.append(put(me, paint('G_Tile_' + hexof(c), c, .25), 'hotel'))
        continue
    g = bpy.context.evaluated_depsgraph_get(); me = bpy.data.meshes.new_from_object(o.evaluated_get(g), depsgraph=g)
    if not me.polygons: continue
    me.transform(o.matrix_world)
    if o.matrix_world.determinant() < 0: me.flip_normals()
    while me.uv_layers: me.uv_layers.remove(me.uv_layers[0])
    # Nothing here is quite straight any more.
    mid = Vector(((lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, lo[2])); lean = 0
    if lo[1] < -2 and hi[1] < -1.9 and lo[0] < 0 and hi[0] - lo[0] < .4: lean, mid = .1, Vector((-2.4, -2.1, 0))      # a street lamp
    elif lo[2] > 11.5 and lo[0] > 3: lean, mid = .07, Vector((3.9, .4, 11.5))                                        # the water tank
    elif lo[0] > 5.2 and hi[2] - lo[2] < .15 and hi[0] < 5.4:                                                         # ledges up the side
        if 7 < lo[2] < 7.4: continue
        if 5.5 < lo[2] < 6: me.transform(Matrix.Translation(mid) @ Matrix.Rotation(.22, 4, 'X') @ Matrix.Translation(-mid))
    if lean: me.transform(Matrix.Translation(mid) @ Matrix.Rotation(lean, 4, 'Y') @ Matrix.Translation(-mid))
    if lo[1] > 5 and hi[2] - lo[2] > 3 and hi[0] - lo[0] < 6 or abs((lo[0] + hi[0]) / 2) > 8 and 3 < hi[2] - lo[2]: towers.append((lo, hi, me.copy()))
    parts.append(put(me, tidy(m), 'hotel'))
random.seed(4); panes = {'dark': ([], []), 'lit': ([], [])}
for lo, hi, me in towers:
    for p in me.polygons:
        if abs(p.normal.z) > .2 or p.normal.y > .3 or len(p.vertices) != 4 or p.area < 3: continue
        across = Vector((0, 0, 1)).cross(p.normal).normalized(); c = p.center; vs = [me.vertices[i].co - c for i in p.vertices]
        wide = max(abs(v.dot(across)) for v in vs) - .22; tall = max(abs(v.z) for v in vs) - .4; cols = max(2, round(wide * 2 / .52)); rows = int(tall * 2 / .72)
        for i in range(cols):
            for j in range(rows):
                at = c + across * (-wide + (i + .5) * 2 * wide / cols) + Vector((0, 0, tall - .3 - j * .72)) + p.normal * .012
                V, F = panes['lit' if random.random() < .16 else 'dark']; n = len(V)
                V += [tuple(at + across * x + Vector((0, 0, z))) for x, z in ((-.13, -.2), (.13, -.2), (.13, .2), (-.13, .2))]; F.append((n, n + 1, n + 2, n + 3))
for tone, (V, F) in panes.items():
    if V:
        me = bpy.data.meshes.new(tone); me.from_pydata(V, [], F)
        parts.append(put(me, paint('G_A84E1E_r35_m0', linear('A84E1E'), .35) if tone == 'dark' else paint('G_FFD58A_r50_m0_e160', linear('FFD58A'), .5, 0, 1.6), 'hotel'))
# LAST LIFT, in fat red tubes, each letter knocked a little out of line
red, post, wood, gap, nail = paint('G_9A1622_r30_m0', linear('9A1622'), .3), paint('G_B07A32_r45_m40', linear('B07A32'), .45, .4), paint('G_9A6236_r75_m0', linear('9A6236'), .75), paint('G_2A120B_r95_m0', linear('2A120B'), .95), paint('G_4B4440_r50_m60', linear('4B4440'), .5, .6)
box = bmesh.new(); bmesh.ops.create_cube(box, size=1); cube = bpy.data.meshes.new('cube'); box.to_mesh(cube)
def slab(at, size, mat, turn=0, bevel=.02):
    me = cube.copy(); me.transform(Matrix.Diagonal((*size, 1))); o = put(me, mat, 'hotel'); finish(o, ('BEVEL', dict(width=bevel, segments=2)))
    o.data.transform(Matrix.Translation(at) @ Matrix.Rotation(turn, 4, 'Y')); parts.append(o)
R, Y, FOOT, TOP = .175, -.7, 12.6, 14.2
def pipe(a, b):
    """One straight tube with softly rounded rims."""
    a, b = Vector((a[0], 0, a[1])), Vector((b[0], 0, b[1])); d = (b - a).normalized(); e = .035
    return tube([a, a + d * e, a.lerp(b, .5), b - d * e, b], (R - e, R, R, R, R - e), 28, 24, False)
LETTERS = [  # strokes, tilt in degrees, drop
    ([((-4.23, TOP), (-4.23, FOOT)), ((-4.23, FOOT), (-3.62, FOOT))], 2.5, .02),
    ([((-3.3, FOOT), (-2.91, TOP)), ((-2.91, TOP), (-2.5, FOOT))], -1.5, 0),
    ([((-1.5, TOP), (-2.18, TOP)), ((-2.18, TOP), (-2.18, 13.43)), ((-2.18, 13.43), (-1.59, 13.43)), ((-1.59, 13.43), (-1.59, FOOT)), ((-1.59, FOOT), (-2.26, FOOT))], 4, .05),
    ([((-1.27, TOP), (-.33, TOP)), ((-.8, TOP), (-.8, FOOT))], -2, -.03),
    ([((.67, TOP), (.67, FOOT)), ((.67, FOOT), (1.28, FOOT))], -3.5, .03),
    ([((1.68, TOP), (1.68, FOOT)), ((1.93, TOP - .34), (1.93, FOOT))], 1.5, -.02),   # its second tube has snapped short
    ([((3.07, TOP), (2.4, TOP)), ((2.4, TOP), (2.4, FOOT)), ((2.4, 13.43), (2.92, 13.43))], -1, 0),
    ([((3.1, TOP), (4.0, TOP)), ((3.55, TOP), (3.55, FOOT))], 11, .16),               # hanging by one bolt
]
for strokes, tilt, drop in LETTERS:
    ends = [p for st in strokes for p in st]; joints = [p for p in set(ends) if ends.count(p) > 1]
    foot = Vector((sum(p[0] for p in ends if p[1] < 12.7) / max(1, sum(p[1] < 12.7 for p in ends)), 0, FOOT))
    me = joined([pipe(*st) for st in strokes] + [ball((x, 0, z), (R, R, R), 28) for x, z in joints])
    me.transform(Matrix.Translation(Vector((0, Y, -drop)) + foot) @ Matrix.Rotation(math.radians(tilt), 4, 'Y') @ Matrix.Translation(-foot)); parts.append(put(me, red, 'hotel'))
    slab((foot.x, Y + .12, (11.5 + FOOT) / 2 - .02), (.09, .09, FOOT - 11.5), post, math.radians(tilt * .6))
slab((3.05, Y + .2, 12.05), (1.5, .07, .07), post, math.radians(-19)); slab((-3.3, Y + .2, 12.02), (2.1, .07, .07), post, math.radians(3))
# Planks over two windows, and cracks along the front
def planks(x, z, y=1.05):
    for dz, turn, long in ((.17, .24, 1.02), (-.16, -.13, .96)):
        slab((x, y, z + dz), (long, .05, .15), wood, turn, .012)
        for s in (-1, 1): parts.append(put(ball((x + s * (long / 2 - .08) * math.cos(turn), y - .03, z + dz - s * (long / 2 - .08) * math.sin(turn)), (.022, .015, .022), 10), nail, 'hotel'))
planks(4.09, 10.67); planks(-4.09, 3.77)
def crack(x, y, z, steps, flip=1):
    left, right = [], []
    for k, (a, b, w) in enumerate(steps):
        p, q = steps[max(0, k - 1)], steps[min(len(steps) - 1, k + 1)]; d = Vector((q[0] - p[0], q[1] - p[1])).normalized()
        left.append((x + flip * (a - d.y * w), y, z + b + d.x * w)); right.append((x + flip * (a + d.y * w), y, z + b - d.x * w))
    n = len(steps); me = bpy.data.meshes.new('crack'); me.from_pydata(left + right, [], [(k, k + 1, n + k + 1, n + k) for k in range(n - 1)])
    me.update()
    if me.polygons[0].normal.y > 0: me.flip_normals()
    parts.append(put(me, gap, 'hotel'))
ZIG = [(0, 0, .05), (.09, -.2, .045), (-.06, -.36, .04), (.08, -.56, .028), (.01, -.76, .002)]
for x, z, flip in ((-4.75, 9.05, 1), (4.7, 4.45, -1), (2.1, 6.75, 1)): crack(x, 1.165, z, ZIG, flip)
o = parts[0]
with bpy.context.temp_override(scene=W, view_layer=W.view_layers[0], active_object=o, object=o, selected_objects=parts, selected_editable_objects=parts): bpy.ops.object.join()
o.name = 'Hotel'; del o['part']; save('Hotel.glb', [o])
