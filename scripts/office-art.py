"""The pictures the office is made of: furniture, windows and the parts of a bot, modelled here and
rendered to one sheet for the day and one for the night (`office/day.webp`, `office/night.webp`).

    blender -b --factory-startup -P scripts/office-art.py -- render day   DIR   # needs Blender 5
    blender -b --factory-startup -P scripts/office-art.py -- render night DIR   # may run beside the first
    blender -b --factory-startup -P scripts/office-art.py -- pack DIR           # sheets + the table in client.js

`render` takes `--only name,name` and `--samples N` for a quick look at single pieces.

Coordinates are those of the office in client.js: `u` down to the right, `v` down to the left, `z` up (in px as
drawn). What takes a colour of its own (a team's, a bot's) is rendered white into a second picture, `<name>~`,
which the style sheet multiplies with that colour; `<name>_` is the shadow it casts on the floor.
"""
import bpy, bmesh, fnmatch, hashlib, json, math, os, re, sys
import numpy as np
from mathutils import Matrix, Vector

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ARGS = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
opt = lambda name, other: ARGS[ARGS.index(name) + 1] if name in ARGS else other
SCALE = 2  # pixels of the sheet for one px of the page
PX = 0.9 * math.sqrt(2)  # px a unit across the view takes
K = 1 / (PX * math.cos(math.radians(30)))  # a px of height, in units
NIGHT = 'night' in ARGS[:2]

# --- materials --------------------------------------------------------------------------------------


def linear(c):
    c = c.lstrip('#')
    rgb = [int(c[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return [x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in rgb]


MATS = {}


def mat(color, rough=0.72, glow=0.0, cloth=0.0, grain=0.0, metal=0.0):
    """A matte, clay-like material; `glow` shines by itself, `cloth` has a soft rim, `grain` is wood."""
    key = (color, rough, glow, cloth, grain, metal)
    if key in MATS:
        return MATS[key]
    m = bpy.data.materials.new(str(key))
    m.use_nodes = True
    nodes, links = m.node_tree.nodes, m.node_tree.links
    b = nodes['Principled BSDF']
    rgb = linear(color)
    b.inputs['Base Color'].default_value = (*rgb, 1)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Specular IOR Level'].default_value = 0.3
    b.inputs['Metallic'].default_value = metal
    if cloth:
        b.inputs['Sheen Weight'].default_value = cloth
        b.inputs['Sheen Roughness'].default_value = 0.6
    if glow:
        b.inputs['Emission Color'].default_value = (*rgb, 1)
        b.inputs['Emission Strength'].default_value = glow
    if grain:
        at, wide, noise, ramp = (nodes.new(n) for n in ('ShaderNodeTexCoord', 'ShaderNodeMapping', 'ShaderNodeTexNoise', 'ShaderNodeMix'))
        wide.inputs['Scale'].default_value = (0.02, 0.5, 0.5)
        noise.inputs['Scale'].default_value = 1.0
        noise.inputs['Detail'].default_value = 4
        ramp.data_type = 'RGBA'
        ramp.inputs[6].default_value = (*[x * (1 - grain) for x in rgb], 1)
        ramp.inputs[7].default_value = (*[min(1, x * (1 + grain)) for x in rgb], 1)
        links.new(at.outputs['Object'], wide.inputs['Vector'])
        links.new(wide.outputs['Vector'], noise.inputs['Vector'])
        links.new(noise.outputs['Fac'], ramp.inputs[0])
        links.new(ramp.outputs[2], b.inputs['Base Color'])
    MATS[key] = m
    return m


OAK, WALNUT, CREAM, INK, STEEL = '#d9ab74', '#96643f', '#efe6d8', '#343a4c', '#c9ced8'
SAGE, TERRA, MUSTARD, BRASS, LEAF, CLAY = '#6f8f80', '#cf7a56', '#e0ad4e', '#cfa04c', '#5f9160', '#b9694a'
oak = lambda: mat(OAK, 0.6, grain=0.13)
walnut = lambda: mat(WALNUT, 0.62, grain=0.16)
cream = lambda: mat(CREAM, 0.7)
ink = lambda: mat(INK, 0.5)

# --- shapes -----------------------------------------------------------------------------------------

BUILT = []  # what the piece being made consists of


def keep(ob, material, tint=False, name=None):
    ob.data.materials.clear()
    ob.data.materials.append(material)
    for p in ob.data.polygons:
        p.use_smooth = True
    ob['tint'] = tint
    if name:
        ob['part'] = name
    BUILT.append(ob)
    return ob


def new(mesh_of):
    me = bpy.data.meshes.new('m')
    bm = bmesh.new()
    mesh_of(bm)
    bm.normal_update()
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new('o', me)
    bpy.context.collection.objects.link(ob)
    return ob


def at(u, v, z):
    return Vector((u, -v, z * K))


def block(place, size, material, r=1.5, seg=5, **more):
    """A box with rounded edges: `place` is its far lower corner in (u, v, z), `size` its (w, d, t)."""
    (u, v, z), (w, d, t) = place, size
    ob = new(lambda bm: bmesh.ops.create_cube(bm, size=1))
    ob.data.transform(Matrix.Diagonal((w, d, t * K, 1)))
    ob.location = at(u + w / 2, v + d / 2, z + t / 2)
    mod = ob.modifiers.new('b', 'BEVEL')
    mod.width = min(r, w * 0.49, d * 0.49, t * K * 0.49)
    mod.segments = seg
    mod.limit_method = 'NONE'
    return keep(ob, material, **more)


def slab(place, size, round_, material, r=1.0, **more):
    """A flat board whose corners, seen from above, are rounded by `round_`."""
    (u, v, z), (w, d, t) = place, size
    pts = []
    for cx, cy, a0 in ((w / 2 - round_, d / 2 - round_, 0), (-w / 2 + round_, d / 2 - round_, 90), (-w / 2 + round_, -d / 2 + round_, 180), (w / 2 - round_, -d / 2 + round_, 270)):
        for i in range(9):
            a = math.radians(a0 + i * 90 / 8)
            pts.append((cx + round_ * math.cos(a), cy + round_ * math.sin(a)))

    def build(bm):
        low = [bm.verts.new((x, y, -t * K / 2)) for x, y in pts]
        high = [bm.verts.new((x, y, t * K / 2)) for x, y in pts]
        bm.faces.new(high)
        bm.faces.new(low[::-1])
        for i in range(len(pts)):
            j = (i + 1) % len(pts)
            bm.faces.new((low[i], low[j], high[j], high[i]))

    ob = new(build)
    ob.location = at(u + w / 2, v + d / 2, z + t / 2)
    mod = ob.modifiers.new('b', 'BEVEL')
    mod.width = min(r, t * K * 0.48)
    mod.segments = 4
    mod.angle_limit = math.radians(40)
    return keep(ob, material, **more)


def egg(center, size, material, n=2.0, turn=None, **more):
    """A superellipsoid: round at n = 2, boxier above. `center` in units (x, y, z), `size` its half axes."""
    pw = lambda x, e: math.copysign(abs(x) ** e, x)

    def build(bm):
        rows = []
        for i in range(33):
            a = math.pi * (i / 32 - 0.5)
            row = []
            for j in range(64):
                b = 2 * math.pi * j / 64
                row.append(bm.verts.new((pw(math.cos(a), 2 / n) * pw(math.cos(b), 2 / n), pw(math.cos(a), 2 / n) * pw(math.sin(b), 2 / n), pw(math.sin(a), 2 / n))))
            rows.append(row)
        for i in range(32):
            for j in range(64):
                k = (j + 1) % 64
                bm.faces.new((rows[i][j], rows[i][k], rows[i + 1][k], rows[i + 1][j]))
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4)

    ob = new(build)
    ob.data.transform(Matrix.Diagonal((*size, 1)))
    ob.matrix_world = Matrix.Translation(center) @ (turn or Matrix())
    return keep(ob, material, **more)


def rod(points, radius, material, **more):
    """A round rod with round ends through `points` (in units); one `radius`, or one for each."""
    cu = bpy.data.curves.new('c', 'CURVE')
    cu.dimensions = '3D'
    radii = radius if isinstance(radius, (list, tuple)) else [radius] * len(points)
    cu.bevel_depth = 1
    cu.bevel_resolution = 7
    cu.resolution_u = 12
    if len(points) > 2:
        s = cu.splines.new('NURBS')
        s.points.add(len(points) - 1)
        s.use_endpoint_u = True
        s.order_u = 3
    else:
        s = cu.splines.new('POLY')
        s.points.add(len(points) - 1)
    for p, xyz, r in zip(s.points, points, radii):
        p.co = (*xyz, 1)
        p.radius = r
    tmp = bpy.data.objects.new('c', cu)
    bpy.context.collection.objects.link(tmp)
    me = bpy.data.meshes.new_from_object(tmp.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    bpy.data.objects.remove(tmp)
    ob = bpy.data.objects.new('o', me)
    bpy.context.collection.objects.link(ob)
    keep(ob, material, **more)
    for xyz, r in ((points[0], radii[0]), (points[-1], radii[-1])):
        egg(xyz, (r, r, r), material, **more)
    return ob


def disc(u, v, z, radius, thick, material, r=0.8, top=None, **more):
    """An upright round thing standing at height `z`; `top` its upper radius when it widens or narrows."""
    ob = new(lambda bm: bmesh.ops.create_cone(bm, cap_ends=True, segments=48, radius1=radius, radius2=radius if top is None else top, depth=thick * K))
    ob.location = at(u, v, z + thick / 2)
    mod = ob.modifiers.new('b', 'BEVEL')
    mod.width = min(r, thick * K * 0.45)
    mod.segments = 4
    mod.angle_limit = math.radians(40)
    return keep(ob, material, **more)


def lamp_light(u, v, z, power, color=(1.0, 0.66, 0.32), size=3):
    """A warm light: strong at night, a hint by day."""
    li = bpy.data.lights.new('l', 'POINT')
    li.energy = power * (1.0 if NIGHT else 0.16)
    li.color = color
    li.shadow_soft_size = size
    ob = bpy.data.objects.new('l', li)
    ob.location = at(u, v, z)
    bpy.context.collection.objects.link(ob)
    ob['light'] = True
    BUILT.append(ob)


def leaf_at(base, turn, lean, long, wide, material):
    """A pointed leaf from `base`, bending outwards."""
    def build(bm):
        rows = []
        for i in range(9):
            s = i / 8
            half = wide * math.sin(math.pi * min(1, s * 0.93 + 0.07)) ** 0.8 * (1 - s * 0.25)
            bend = lean * (0.35 + 0.75 * s)
            y, z = math.sin(bend) * long * s, math.cos(bend) * long * s
            rows.append([bm.verts.new((x * half, y, z + abs(x) * half * 0.35)) for x in (-1, -0.5, 0, 0.5, 1)])
        for a, b in zip(rows, rows[1:]):
            for j in range(4):
                bm.faces.new((a[j], a[j + 1], b[j + 1], b[j]))

    ob = new(build)
    mod = ob.modifiers.new('s', 'SOLIDIFY')
    mod.thickness = 0.7
    ob.matrix_world = Matrix.Translation(base) @ Matrix.Rotation(turn, 4, 'Z')
    return keep(ob, material)


def bush(base, size, seed=0, count=11, wide=0.24):
    greens = [mat(c, 0.62) for c in ('#6b9f69', '#88b578', '#578a62')]
    for i in range(count):
        ring = i / count
        leaf_at(base, i * 2.399 + seed, 0.95 - 0.75 * ring, size * (0.78 + 0.25 * ((i * 7 + seed) % 5) / 5), size * wide, greens[(i + seed) % 3])


def mug(u, v, z, color, big=1.0):
    disc(u, v, z, 3.1 * big, 7 * big, mat(color, 0.45), top=3.4 * big)
    disc(u, v, z + 6.4 * big, 2.7 * big, 0.8 * big, mat('#5b3524', 0.4), r=0.1)
    c = at(u, v, z + 3.6 * big)
    rod([c + Vector((3.0 * big, 0, 1.6 * big)), c + Vector((6.0 * big, 0, 1.4 * big)), c + Vector((6.0 * big, 0, -1.4 * big)), c + Vector((3.0 * big, 0, -1.6 * big))], 0.75 * big, mat(color, 0.45))


def table_lamp(u, v, z, on, shade='#e9a878', stem=BRASS):
    disc(u, v, z, 4.6, 1.8, mat(stem, 0.4, metal=0.3))
    rod([at(u, v, z + 1), at(u, v, z + 16)], 0.8, mat(stem, 0.4, metal=0.3))
    dome = egg(at(u, v, z + 14), (9, 9, 9.5), mat('#ffd9a0', 0.6, glow=(2.4 if NIGHT else 1.1)) if on else mat(shade, 0.6))
    cut(dome, at(u, v, z + 14 - 20), (40, 40, 20 * K * 2))
    if on:
        lamp_light(u, v, z + 12, 1500)


def cut(ob, center, size, keep_inside=False):
    """Take a box out of `ob`, or keep only what is inside it."""
    knife = new(lambda bm: bmesh.ops.create_cube(bm, size=1))
    knife.data.transform(Matrix.Diagonal((*size, 1)))
    knife.location = center
    carve(ob, knife, 'INTERSECT' if keep_inside else 'DIFFERENCE')


def carve(ob, knife, how):
    bpy.context.view_layer.update()
    mod = ob.modifiers.new('x', 'BOOLEAN')
    mod.operation = how
    mod.object = knife
    mod.solver = 'EXACT'
    me = bpy.data.meshes.new_from_object(ob.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    ob.modifiers.clear()
    ob.data = me
    for p in me.polygons:
        p.use_smooth = True
    me.set_sharp_from_angle(angle=math.radians(38))
    bpy.data.objects.remove(knife)
    return ob


# --- the pieces -------------------------------------------------------------------------------------

PIECES = {}
piece = lambda *names, **how: (lambda make: PIECES.update({n: (make, n, how) for n in names}) or make)


@piece('desk0', 'desk1', 'desk2', 'desk0+', 'desk1+', 'desk2+', shadow='desk')
def desk(name):
    on, kind = name.endswith('+'), int(name[4])
    r = 49
    # Its colour is in the panel to the front and the sides it stands on.
    block((-r + 5, 11, 3), (2 * r - 32, 5, 24), mat('#9a9a9a', 0.85, cloth=0.3), r=1.8, tint=True)
    block((-r + 4, -17, 0), (6, 32, 28), cream(), r=1.8)
    block((r - 28, -17, 0), (23, 33, 28), cream(), r=2.4)
    for i in range(3):
        block((r - 26, 15.2, 3.5 + i * 8), (19, 1.6, 6.8), cream(), r=0.7)
        block((r - 19, 16.4, 6 + i * 8), (5, 1.3, 1.6), mat(BRASS, 0.4, metal=0.4), r=0.5)
    slab((-r, -20, 27), (2 * r, 41, 5), 7, oak(), r=1.6)
    computer(-r, on)
    table_lamp(r - 10, 5, 32, on)
    if kind == 0:
        mug(19, 10, 32, '#c95f4a')
    elif kind == 1:
        disc(20, 10, 32, 3.6, 7, cream(), top=4.6)
        bush(at(20, 10, 38), 11, seed=2, count=9, wide=0.26)
    else:
        block((13, 1, 32), (17, 13, 4), mat('#56789c', 0.7), r=0.9)
        block((14.5, 2, 36), (14, 11, 3.6), mat(MUSTARD, 0.7), r=0.9)
        block((13.5, 3, 39.6), (13, 10, 3), mat('#c95f4a', 0.7), r=0.9)


def computer(left, on, z=32):
    """A screen at the left end, its face to the bot and to you, and the laptop the bot types on."""
    slab((left + 4, -8, z), (9, 17, 1.6), 3, ink(), r=0.6)
    rod([at(left + 6, 0, z + 1), at(left + 5, 0, z + 9)], 1.5, ink())
    block((left + 3, -18, z + 5), (3.6, 36, 27), ink(), r=1.7)
    block((left + 5.6, -16.2, z + 6.8), (1.4, 32.4, 23.4), mat('#24356b', 0.4, glow=0.55 if NIGHT else 0.35) if on else mat('#232838', 0.35), r=0.6)
    grey = mat('#d3d6dc', 0.42, metal=0.25)
    slab((-15, -16, z), (30, 18, 1.8), 2.4, grey, r=0.6)
    block((-13, -14, z + 1.5), (26, 9, 0.8), mat('#8d93a3', 0.6), r=0.3)
    lid = block((-15, 0, 0), (30, 1.7, 21), grey, r=0.8)
    lid.matrix_world = Matrix.Translation(at(0, 1.5, z + 1.2)) @ Matrix.Rotation(math.radians(17), 4, 'X') @ Matrix.Translation((0, 0, 21 * K / 2))
    mark = egg((0, 0, 0), (2.1, 0.5, 2.1), mat('#ffffff', 0.5, glow=1.4) if on else mat('#aeb4c2', 0.5))
    mark.matrix_world = Matrix.Translation(at(0, 1.5, z + 1.2)) @ Matrix.Rotation(math.radians(17), 4, 'X') @ Matrix.Translation((0, -0.9, 21 * K / 2))


@piece('chair')
def chair(name):
    cloth = mat('#7f8da3', 0.9, cloth=0.4)
    for i in range(5):
        a = i * math.tau / 5 + 0.4
        tip = at(0, 0, 3.5) + Vector((math.cos(a) * 12, math.sin(a) * 12, -1))
        rod([at(0, 0, 5), tip], 1.3, ink())
        egg(tip - Vector((0, 0, 0.7)), (1.8, 1.8, 1.8), ink())
    rod([at(0, 0, 4), at(0, 0, 14)], 1.9, mat(STEEL, 0.4, metal=0.4))
    block((-14, -13, 13), (28, 27, 7), cloth, r=3.1)
    rod([at(0, -13, 15), at(0, -17, 26)], 1.8, ink())
    block((-14, -19, 23), (28, 6, 31), cloth, r=2.9, seg=8)


@piece('beanbag')
def beanbag(name):
    white = mat('#9a9a9a', 0.9, cloth=0.35)
    ob = egg((0, 0, 9), (21.5, 21.5, 11.5), white, n=2.3, tint=True)
    me = ob.data
    for p in me.vertices:
        x, y, z = p.co
        far = math.hypot(x, y) / 21.5
        if z > 0:  # Somebody sat in the middle of it; the back stands a little higher.
            p.co.z = z * (0.72 + 0.5 * far ** 2) + max(0, y) * 0.16 * (1 - far * 0.4)
        a = math.atan2(y, x)
        fold = 0.55 * math.cos(a * 6) * min(1, far * 1.4)
        p.co.x, p.co.y = x * (1 + fold * 0.03), y * (1 + fold * 0.03)
    rod([(0, 13, 18.2), (0, 15.5, 20.5), (0, 18, 18.4)], 0.8, white, tint=True)


def beam(axis, half, across, z, t, material, r=1.0, **more):
    """A bar along `axis` ('u' or 'v') from -half to half, rounded along its length only, so that two of them join."""
    a, b = across

    def build(bm):
        bmesh.ops.create_cube(bm, size=1)
        bm.transform(Matrix.Diagonal((2 * half, b - a, t * K, 1)))
        edges = [e for e in bm.edges if abs(e.verts[0].co.x - e.verts[1].co.x) > half]
        bmesh.ops.bevel(bm, geom=edges, offset=min(r, (b - a) * 0.49, t * K * 0.49), segments=5, profile=0.5, affect='EDGES')

    ob = new(build)
    ob.data.set_sharp_from_angle(angle=math.radians(50))
    ob.location = at(0, (a + b) / 2, z + t / 2)
    if axis == 'v':
        ob.matrix_world = Matrix(((0, -1, 0, 0), (-1, 0, 0, 0), (0, 0, 1, 0), (0, 0, 0, 1))) @ Matrix.Translation(ob.location)
        ob.data.flip_normals()
    keep(ob, material, **more)
    ob.data.set_sharp_from_angle(angle=math.radians(50))
    return ob


@piece('front', 'front+')
def front(name):
    on, r = name.endswith('+'), 66
    slab((-r + 5, -15, 0), (2 * r - 10, 33, 27), 9, walnut(), r=1)
    slab((-r + 7, -13, 0), (2 * r - 14, 33, 3), 9, ink(), r=0.5)
    for i in range(23):
        u = -r + 14 + i * 4.75
        rod([at(u, 18, 4), at(u, 18, 27)], 1.75, walnut())
    slab((-r, -20, 27), (2 * r, 42, 4.6), 10, oak(), r=1.6)
    slab((-r + 3, 9, 31.5), (2 * r - 6, 13, 7), 6, cream(), r=1.6)
    computer(-r, on)
    table_lamp(r - 12, -4, 32, on, shade=MUSTARD)
    disc(34, 15, 38, 3.6, 6.6, mat(TERRA, 0.7), top=4.6)
    bush(at(34, 15, 44), 12, seed=1, count=10, wide=0.26)
    disc(-30, 15.5, 38.4, 4.4, 1.2, mat(BRASS, 0.35, metal=0.5))
    egg(at(-30, 15.5, 39.6), (3.2, 3.2, 3), mat(BRASS, 0.35, metal=0.5))


def sofa(name):
    white = mat('#9a9a9a', 0.92, cloth=0.4)
    first, last = name in ('sofa-l', 'sofa-1'), name in ('sofa-r', 'sofa-1')
    for u, v in ((-29, 12), (29, 12), (-29, -15), (29, -15)):
        disc(u, v, 0, 2.0, 5, walnut(), top=2.4, r=0.3)
    left, right = -36 + (7 if first else 0), 36 - (7 if last else 0)
    block((left, -20, 4.5), (right - left, 36, 6), white, r=2.2, tint=True)
    block((left + 0.4, -21, 8), (right - left - 0.8, 11, 33), white, r=4.6, seg=8, tint=True)
    block((left + 0.4, -11, 9.5), (right - left - 0.8, 28.5, 9.5), white, r=3.8, seg=8, tint=True)
    for side, there in ((-37, first), (27, last)):
        if there:
            block((side, -21, 4.5), (10, 38, 24), white, r=4.4, seg=8, tint=True)
    if first:
        ob = block((-6, -2, 0), (13, 4.6, 13), mat(CREAM, 0.95, cloth=0.5), r=2.2, seg=6)
        ob.matrix_world = Matrix.Translation(at(-20.5, -5.5, 26)) @ TURN(24) @ Matrix.Rotation(math.radians(-20), 4, 'X') @ Matrix.Rotation(math.radians(8), 4, 'Y')
    if last:
        knit = mat('#b9c2a4', 0.95, cloth=0.6)
        slab((26.2, -7, 28), (11.8, 14, 1.4), 1.5, knit, r=0.6)
        block((36.3, -7, 12), (1.4, 14, 17), knit, r=0.6)
        for i in range(7):
            rod([at(37, -6 + i * 2, 12.4), at(37.2, -6 + i * 2, 9.6)], 0.5, knit)


for _n in ('sofa-m', 'sofa-l', 'sofa-r', 'sofa-1'):
    PIECES[_n] = (sofa, _n, {})


@piece('bar')
def bar(name):
    green = mat('#64877a', 0.75)
    block((-40, -14, 2), (80, 28, 30), green, r=1.8)
    block((-38, -12, 0), (76, 24, 4), ink(), r=0.6)
    for i in range(4):
        block((-38.4 + i * 19.3, 13.3, 4.5), (18.4, 1.6, 25), green, r=0.75)
        egg(at(-23.6 + i * 19.3 if i % 2 == 0 else -35 + i * 19.3, 15.8, 20), (0.9, 0.9, 0.9), mat(BRASS, 0.35, metal=0.4))
    slab((-43, -17, 31.5), (86, 34, 4.5), 5, cream(), r=1.5)
    red = mat('#c65a48', 0.5)
    block((-34, -11, 36), (27, 21, 4), ink(), r=1.2)
    block((-34, -12, 38), (27, 10, 24), red, r=2.6)
    block((-34, -12, 53), (27, 21, 10), red, r=2.6)
    disc(-20.5, 4, 48.5, 3.4, 5, mat(STEEL, 0.3, metal=0.5))
    block((-30.5, 8.6, 56), (12, 1, 4), mat('#ffe2ad', 0.5, glow=0.9 if NIGHT else 0.4), r=0.4)
    for i in range(2):
        disc(-14 + i * 4, 9, 57.6, 1.2, 1.2, mat(CREAM, 0.4))
    mug(-20.5, 5, 40, '#f4ead9', 0.95)
    mug(3, 4, 36, '#56789c')
    mug(13, -3, 36, '#e0ad4e')
    mug(14.5, 8, 36, '#c95f4a')
    disc(30, -1, 36, 5, 11, mat('#cfe3e6', 0.25), top=5)
    for i, c in enumerate(('#b98a58', '#8a5a38', '#c99a66')):
        egg(at(29 + i * 1.4, -2 + i * 1.3, 39 + i * 3), (3.2, 3.2, 1.3), mat(c, 0.8))
    disc(30, -1, 47, 5.4, 2, oak())
    lamp_light(-8, 6, 58, 700)


@piece('shelf')
def shelf(name):
    block((-32, -8, 0), (64, 16, 3), walnut(), r=1)
    for u in (-32, 29):
        block((u, -8, 0), (3, 16, 74), walnut(), r=1)
    block((-32, -8, 0), (64, 2, 74), walnut(), r=0.6)
    for z in (24.5, 48.5, 71.5):
        block((-32, -8, z), (64, 16, 3), walnut(), r=1)
    books = ['#c95f4a', '#e0ad4e', '#6f8f80', '#56789c', '#efe6d8', '#8a7bab', '#cf8a5f', '#3f5566']
    for row, z in enumerate((3, 27.5, 51.5)):
        u, k = -28, row * 5
        while u < 27:
            k += 1
            if (row, k) in ((0, 7), (1, 9), (2, 12)) or (k * 5 + row * 3) % 11 == 0:
                u += 7
                continue
            w, t = 3.4 + (k * 7 + row) % 4 * 0.75, 12.5 + (k * 5 + row * 3) % 6
            if u + w > 28.5:
                break
            block((u, -4.5, z), (w, 10, t), mat(books[(k * 3 + row * 2) % 8], 0.75), r=0.7)
            u += w + 0.35
    disc(-19, 0, 74.5, 4, 7.5, cream(), top=5)
    bush(at(-19, 0, 81), 15, seed=3, count=12, wide=0.25)
    disc(6, 0, 74.5, 5.5, 1.6, mat(BRASS, 0.4, metal=0.3))
    egg(at(6, 0, 83), (5.6, 5.6, 5.6), mat('#6d93ad', 0.55))
    block((17, -4, 74.5), (10, 9, 6), mat(TERRA, 0.8), r=1)


@piece('cooler')
def cooler(name):
    block((-10, -10, 0), (20, 20, 38), cream(), r=2.4)
    block((-7, 9, 20), (14, 1.6, 11), ink(), r=0.8)
    for u, c in ((-3, '#6aa9cc'), (3, '#cf6a55')):
        egg(at(u, 11.2, 27.5), (1.3, 1.3, 1.6), mat(c, 0.4))
    block((-6, 10, 20.5), (12, 2.6, 1.4), mat(STEEL, 0.4), r=0.5)
    blue = mat('#a9d3e8', 0.18)
    disc(0, 0, 38, 4.2, 4, blue)
    disc(0, 0, 41, 8.6, 21, blue, r=2.6)
    for z in (46, 51, 56):
        disc(0, 0, z, 8.95, 1.2, mat('#c4e3f1', 0.2), r=0.5)


@piece('plant')
def plant(name):
    disc(0, 0, 0, 6.6, 17, mat(CLAY, 0.8), top=9)
    disc(0, 0, 14.5, 9.8, 4, mat(CLAY, 0.8), r=1.4)
    disc(0, 0, 17.6, 8.2, 1, mat('#4c372c', 0.95), r=0.2)


@piece('leaves', no_shadow=True)
def leaves(name):
    greens = [mat(c, 0.6) for c in ('#6b9f69', '#88b578', '#54875f')]
    for i in range(15):
        ring = i / 15
        leaf_at((0, 0, -1), i * 2.399, 1.05 - 0.95 * ring, 30 + 9 * ring + (i * 7 % 5), 7.6, greens[i % 3])


@piece('table')
def table(name):
    disc(0, 0, 0, 14, 2.4, ink(), r=1)
    disc(0, 0, 1, 2.6, 29, ink(), r=0.4)
    disc(0, 0, 29, 31, 4.6, oak(), r=1.8)
    for du, dv, c in ((-47, 0, '#6f8f80'), (0, -47, MUSTARD), (47, 0, TERRA), (0, 47, '#8a7bab')):
        for i in range(3):
            a = i * math.tau / 3 + du
            rod([at(du, dv, 14), at(du, dv, 0.8) + Vector((math.cos(a) * 7, math.sin(a) * 7, 0))], 1.1, walnut())
        disc(du, dv, 13.5, 10.5, 5, mat(c, 0.9, cloth=0.4), r=2.2)
    slab((-17, -8, 33.6), (20, 14, 1.2), 1.4, mat('#d3d6dc', 0.4), r=0.4)
    block((-12, 9, 33.6), (14, 9.5, 2.4), mat('#8a7bab', 0.8), r=0.8)
    mug(14, -9, 33.6, '#c95f4a')
    mug(12, 9, 33.6, '#f4ead9')


@piece('divider', no_shadow=True)
def divider(name):
    beam('u', 30, (-2.6, 2.6), 3, 31, mat('#9a9a9a', 0.95, cloth=0.5), r=0.8, tint=True)
    beam('u', 30, (-3.8, 3.8), 33, 3.4, oak(), r=1.5)
    beam('u', 30, (-3, 3), 0, 3.4, oak(), r=0.6)


@piece('planter', no_shadow=True)
def planter(name):
    beam('u', 30, (-6, 6), 0, 18, walnut(), r=1.2)
    beam('u', 30, (-4.6, 4.6), 17.6, 1, mat('#4c372c', 0.95), r=0.2)
    for i in range(5):
        bush(at(-24 + i * 12, (i % 2) * 2 - 1, 17), 19 + (i * 3 % 4), seed=i * 3 + 1, count=13, wide=0.27)


@piece('curbu', 'curbv', no_shadow=True)
def curb(name):
    beam(name[-1], 28, (-3, 3), 0, 20, mat('#7f9c8d', 0.85), r=0.4)
    beam(name[-1], 28, (-4.2, 4.2), 19.5, 3.8, cream(), r=1.5)


@piece('post')
def post(name):
    gold = mat(BRASS, 0.32, metal=0.55)
    disc(0, 0, 0, 7, 2.6, gold, top=6.2, r=1.2)
    rod([at(0, 0, 2), at(0, 0, 31)], 1.5, gold)
    disc(0, 0, 25, 2.5, 2, gold)
    egg(at(0, 0, 34), (3.4, 3.4, 3.4), gold)


@piece('winu', 'winu2', 'winv', plain=True)
def window_(name):
    """A window in the back wall ('u') or the left one ('v'), with the world outside as a relief behind it."""
    turned, other = name == 'winv', name == 'winu2'
    half = 36 if turned else 42

    def b(s, z, w, t, near, deep, material, r=0.8):
        place, size = ((near, s, z), (deep, w, t)) if turned else ((s, near, z), (w, deep, t))
        return block(place, size, material, r=r)

    def e(s, z, near, a, c, material, n=2.0):
        ob = egg(at(near, s, z) if turned else at(s, near, z), (1.6, a, c) if turned else (a, 1.6, c), material, n=n)
        cut(ob, at(near, 0, 66) if turned else at(0, near, 66), (30, 2 * half, 56 * K) if turned else (2 * half, 30, 56 * K), keep_inside=True)
        return ob

    shine = 0.75 if NIGHT else 0.62
    b(-half - 1, 37, 2 * half + 2, 58, -9, 1, mat('#1c2856' if NIGHT else '#a9d4ec', 0.9, glow=shine), r=0.1)
    if NIGHT:
        if other:
            e(24, 84, -7.6, 5.4, 5, mat('#ffeec2', 0.9, glow=1.1))
        for i, (s, w, t) in enumerate(((-0.86, 0.32, 20), (-0.5, 0.36, 32), (-0.1, 0.3, 17), (0.22, 0.4, 27), (0.66, 0.3, 21))):
            tower = mat(('#2d3a74', '#35447f', '#283468')[i % 3], 0.9, glow=0.35)
            b(s * half, 37, w * half, t, -7.6, 1.6, tower, r=0.4)
            for k in range(int(t // 7)):
                for j in range(2):
                    if (i * 3 + k * 5 + j * 2) % 4:
                        b(s * half + 2.6 + j * (w * half - 7.4), 40.5 + k * 6.6, 2.4, 3, -6.6, 1, mat('#ffcf7d', 0.9, glow=1.0), r=0.2)
        for s, z in ((-0.7, 87), (-0.3, 80), (0.1, 89), (-0.88, 74), (0.9, 76)):
            e(s * half, z, -7.8, 0.45, 0.45, mat('#dfe8ff', 0.9, glow=0.5))
    else:
        cloud = mat('#ffffff', 0.9, glow=0.25)
        for s, z, a in ((-0.1, 83, 10), (0.12, 85, 7)) if other else ((-0.5, 80, 9), (-0.32, 82, 7), (0.45, 74, 8), (0.62, 75.5, 6)):
            e(s * half, z, -7.4, a, a * 0.5, cloud, n=2.2)
        for s, z, a, c in ((-0.75, 34, 24, 15), (0.05, 32, 27, 17), (0.8, 33, 25, 20)):
            e(s * half, z, -7.4, a, c, mat('#a7c9a1', 0.9, glow=0.3))
        for s, z, a, c in ((-0.55, 38, 9, 11), (-0.28, 36, 8, 8.5), (0.4, 37, 10, 12), (0.72, 36, 8, 8), (-0.92, 36, 7, 10)):
            e(s * half, z, -5.6, a, c, mat('#7fae78', 0.9, glow=0.22))
    # The wall itself hides what is set into it.
    for s, z, w, t in ((-half - 60, -20, 58.5, 160), (half + 1.5, -20, 58.5, 160), (-half - 2, 95.5, 2 * half + 4, 50), (-half - 2, -20, 2 * half + 4, 55.5)):
        b(s, z, w, t, -14, 14, cream(), r=0.01)['hold'] = True
    # The opening, its frame and the board under it.
    for s, z, w, t, out in ((-half - 4.2, 33.8, 4.7, 64.6, 0.3), (half - 0.5, 33.8, 4.7, 64.6, 0.3), (-half - 3.8, 93.5, 2 * half + 7.6, 4.5, 0), (-half - 3.8, 34, 2 * half + 7.6, 4.5, 0)):
        b(s, z, w, t, -9, 11 + out, cream(), r=1)
    b(-1.4, 38, 2.8, 56, -4, 4.8, cream(), r=0.8)
    b(-half, 71.6, 2 * half, 2.8, -4, 4.4, cream(), r=0.8)
    b(-half - 7, 30.6, 2 * half + 14, 4, -4, 11, cream(), r=1.4)


# --- a bot ------------------------------------------------------------------------------------------

TURN = lambda deg: Matrix.Rotation(math.radians(deg), 4, 'Z')
HEAD_YAW = 27


def bot_head(base, picture=False, yaw=HEAD_YAW, tilt=-7):
    """The helmet: `base` is where its neck is. It looks past you a little, towards what it does."""
    shell = mat('#ffffff', 0.62)
    frame = Matrix.Translation(base) @ TURN(yaw) @ Matrix.Rotation(math.radians(tilt), 4, 'X') @ Matrix.Translation((0, 0, 13.2))
    own = []

    def put(ob, local=Matrix()):
        ob.matrix_world = frame @ local
        own.append(ob)
        return ob

    a, b, c = 18.2, 15.4, 14.6
    head = put(egg((0, 0, 0), (a, b, c), shell, n=2.45, tint=True, name='head'))

    def window(grow, scale):
        """The front of the head within a rounded frame, `scale` times its size."""
        w, t, n = (12.4 + grow, 12.4 + grow, 2.0) if picture else (13.6 + grow, 9.0 + grow, 3.4)
        ring = new(lambda bm: bmesh.ops.create_cone(bm, cap_ends=True, segments=72, radius1=1, radius2=1, depth=40))
        for p in ring.data.vertices:
            x, y, z = p.co
            ang = math.atan2(y, x)
            k = (abs(math.cos(ang)) ** n + abs(math.sin(ang)) ** n) ** (-1 / n)
            p.co = (math.cos(ang) * k * w, z - 20, math.sin(ang) * k * t)
        ob = egg((0, 0, 0), (a * scale, b * scale, c * scale), shell, n=2.45)
        ob.matrix_world = Matrix()
        ring.matrix_world = Matrix.Translation((0, 0, -0.4 if not picture else 0))
        return carve(ob, ring, 'INTERSECT')

    rim = window(2.3, 1.045)
    rim['tint'] = True
    rim['part'] = 'head'
    put(rim)
    inner = window(0, 1.075)
    inner.data.materials[0] = mat('#20263a', 0.25) if picture else mat('#191d2c', 0.16)
    inner['part'] = 'head'
    put(inner)
    if not picture:
        glare = window(0, 1.082)
        spot = egg((0, 0, 0), (3.6, 30, 1.7), shell)
        BUILT.remove(spot)
        spot.matrix_world = Matrix.Translation((-8.2, 0, 4.6)) @ Matrix.Rotation(math.radians(-24), 4, 'Y')
        carve(glare, spot, 'INTERSECT')
        glare.data.materials[0] = mat('#8f9cc4', 0.3, glow=0.3)
        glare['part'] = 'head'
        put(glare)
    for s in (-1, 1):
        put(egg((0, 0, 0), (2.6, 5.0, 5.4), shell, n=2.6, tint=True, name='head'), Matrix.Translation((s * (a - 0.2), 0.5, -1)))
    rod([(0, 0, 0), (0, 0, 8.5)], 0.85, shell, tint=True, name='head')
    for ob in BUILT[-3:]:
        ob.matrix_world = frame @ Matrix.Translation((8.5, 3, c - 2.6)) @ Matrix.Rotation(math.radians(8), 4, 'Y') @ ob.matrix_world
    return frame


def limb(points, r, part, shell):
    rod(points, r, shell, tint=True, name=part)


def bot(pose):
    shell = mat('#ffffff', 0.66)
    V = Vector
    if pose in ('wave', 'walk'):
        turn = TURN(30 if pose == 'wave' else 12)
        for s, part in ((-1, 'legL'), (1, 'legR')):
            limb([turn @ V((s * 5.4, 0, 12)), turn @ V((s * 5.6, 0, 7)), turn @ V((s * 5.6, -0.6, 4.6))], [4.6, 4.7, 4.9], part, shell)
        egg((0, 0, 20), (11.6, 9.8, 11.6), shell, n=2.35, tint=True, name='torso', turn=turn)
        limb([turn @ V((-10.5, 0, 26)), turn @ V((-14.5, -1, 20.5)), turn @ V((-15.8, -2.2, 14.5))], [3.7, 3.9, 4.2], 'armL', shell)
        if pose == 'wave':
            limb([turn @ V((10.5, 0, 24.5)), turn @ V((22, -3, 24)), turn @ V((26, -4, 34)), turn @ V((27.5, -4.5, 42))], [3.7, 3.9, 4.0, 4.6], 'armR', shell)
        else:
            limb([turn @ V((10.5, 0, 26)), turn @ V((14.5, -1, 20.5)), turn @ V((15.8, -2.2, 14.5))], [3.7, 3.9, 4.2], 'armR', shell)
        neck = V((0, 0, 29.5))
    elif pose == 'type':
        turn = TURN(4)
        lift = 13.5
        egg((0, 0, lift + 12), (11.4, 9.8, 12), shell, n=2.35, tint=True, name='torso', turn=turn)
        for s, part in ((-1, 'armL'), (1, 'armR')):
            limb([V((s * 10.2, -1, lift + 17.5)), V((s * 14.5, -9, lift + 13)), V((s * 8, -20, lift + 14.5))], [3.6, 3.8, 4.0], part, shell)
        neck = V((0, -1.5, lift + 21.5))
    elif pose == 'sit':
        turn = TURN(10)
        lift = 14.5
        egg((0, 0, lift + 11), (11.6, 10, 11.8), shell, n=2.35, tint=True, name='torso', turn=turn)
        for s in (-1, 1):
            limb([turn @ V((s * 5.8, -5, lift + 4.6)), turn @ V((s * 6.4, -15, lift + 5)), turn @ V((s * 6.6, -18.5, lift - 3)), turn @ V((s * 6.6, -20.5, lift - 7))], [4.7, 4.8, 4.7, 5.0], 'torso', shell)
        limb([turn @ V((10.4, 0, lift + 16.5)), turn @ V((14.6, -4, lift + 11)), turn @ V((11.5, -10.5, lift + 8.6))], [3.6, 3.8, 4.1], 'torso', shell)
        limb([turn @ V((-10.4, 0, lift + 14.5)), turn @ V((-15.5, -7, lift + 7.5)), turn @ V((-9.5, -15, lift + 9))], [3.6, 3.8, 4.1], 'armL', shell)
        m = turn @ V((-8.4, -19.4, 0))
        before = len(BUILT)
        mug(m.x, -m.y, (lift + 6) / K, '#f4ead9', 1.1)
        for ob in BUILT[before:]:
            ob['part'] = 'armL'
        neck = V((0, -0.8, lift + 20.5))
    else:  # doze: sunk back into its seat, legs out
        turn = TURN(12)
        lift = 9
        back = turn @ Matrix.Rotation(math.radians(-24), 4, 'X')
        egg((0, 1.5, lift + 9.5), (11.8, 10, 11.4), shell, n=2.35, tint=True, name='torso', turn=back)
        for s in (-1, 1):
            limb([turn @ V((s * 5.6, -6, lift + 3.6)), turn @ V((s * 7.6, -15, lift + 3.4)), turn @ V((s * 8.4, -22, lift + 0.5))], [4.7, 4.8, 5.1], 'torso', shell)
            limb([turn @ V((s * 10.4, 1, lift + 14.5)), turn @ V((s * 15, -4, lift + 8)), turn @ V((s * 13.6, -10, lift + 4.4))], [3.6, 3.8, 4.1], 'torso', shell)
        neck = V((0, 3.5, lift + 19))
    bot_head(neck)
    return neck


for _pose, _parts in {'walk': ['legL', 'legR', 'torso', 'armL', 'armR'], 'wave': ['legL', 'legR', 'torso', 'armL', 'armR'], 'type': ['torso', 'armL', 'armR', 'head'], 'sit': ['torso', 'armL'], 'doze': ['torso']}.items():
    for _part in _parts:
        PIECES[f'bot-{_pose}-{_part}'] = (lambda name, pose=_pose: bot(pose), f'bot-{_pose}-{_part}', {'part': _part, 'bot': True})


def faces(name):
    """What is on the glass: eyes open or shut, seen as the head of `bot-type-head` holds them."""
    frame = bot_head(Vector((0, -1.5, 13.5 + 21.5)))
    for ob in list(BUILT):
        ob['part'] = 'no'
    light = mat('#8fe9ff', 0.5, glow=1.25)
    for s in (-1, 1):
        x = s * 5.4
        y = -15.4 * 1.08 * (1 - abs(x / 19) ** 2.45) ** (1 / 2.45) - 0.4
        if name == 'bot-eyes':
            ob = egg((0, 0, 0), (2.1, 0.7, 4.0), light, n=2.5, name='eyes')
        else:
            arc = [Vector((3.1 * math.sin(a), 0, 3.1 * (1 - math.cos(a)))) for a in (-1.0, -0.6, -0.2, 0.2, 0.6, 1.0)]
            ob = rod(arc, 0.62, mat('#b4d3e2', 0.5, glow=0.8), name='eyes')
            for q in BUILT[-2:]:
                q.matrix_world = frame @ Matrix.Translation((x, y, -1.8)) @ q.matrix_world
        ob.matrix_world = frame @ Matrix.Translation((x, y, -0.4 if name == 'bot-eyes' else -1.8))


PIECES['bot-eyes'] = (faces, 'bot-eyes', {'part': 'eyes', 'plain': True, 'halo': True})
PIECES['bot-shut'] = (faces, 'bot-shut', {'part': 'eyes', 'plain': True})


def framed(name):
    """The head of a bot with a picture of its own: a round window, open for the picture behind it."""
    bot_head(Vector((0, -1.5, 13.5 + 21.5)), picture=True)


PIECES['bot-pic-head'] = (framed, 'bot-pic-head', {'part': 'head', 'bot': True, 'open': True})

# --- rendering --------------------------------------------------------------------------------------

VIEW = Matrix.Rotation(math.radians(45), 4, 'Z') @ Matrix.Rotation(math.radians(60), 4, 'X')
RIGHT, UP, BACK = (VIEW.to_3x3() @ Vector(a) for a in ((1, 0, 0), (0, 1, 0), (0, 0, 1)))


def studio(samples):
    s = bpy.context.scene
    for ob in list(bpy.data.objects):
        bpy.data.objects.remove(ob)
    s.render.engine = 'CYCLES'
    s.cycles.samples = samples
    s.cycles.use_denoising = True
    s.cycles.use_adaptive_sampling = True
    s.cycles.max_bounces = 5
    s.render.use_persistent_data = False
    prefs = bpy.context.preferences.addons['cycles'].preferences
    try:
        prefs.compute_device_type = 'METAL'
        prefs.get_devices()
        for d in prefs.devices:
            d.use = d.type == 'METAL'
        s.cycles.device = 'GPU'
    except TypeError:
        pass
    s.render.film_transparent = True
    s.view_settings.view_transform = 'Raw'
    s.render.image_settings.file_format = 'OPEN_EXR'
    s.render.image_settings.color_mode = 'RGBA'
    s.render.image_settings.color_depth = '16'
    s.render.filter_size = 1.2
    w = bpy.data.worlds.new('w')
    s.world = w
    w.use_nodes = True
    bg = w.node_tree.nodes['Background']
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    cam.data.type = 'ORTHO'
    cam.data.clip_end = 4000
    cam.matrix_world = VIEW.copy()
    bpy.context.collection.objects.link(cam)
    s.camera = cam

    def sun(way, energy, color, angle):
        li = bpy.data.lights.new('sun', 'SUN')
        li.energy, li.color, li.angle = energy, color, math.radians(angle)
        ob = bpy.data.objects.new('sun', li)
        ob.rotation_euler = Vector(way).to_track_quat('-Z', 'Y').to_euler()
        bpy.context.collection.objects.link(ob)

    # From the left and above, as through the windows; and a weak one from where you are.
    if NIGHT:
        bg.inputs[0].default_value = (0.34, 0.40, 0.78, 1)
        bg.inputs[1].default_value = 0.36
        sun((0.62, 0.36, -0.8), 1.15, (0.62, 0.72, 1.0), 34)
    else:
        bg.inputs[0].default_value = (0.93, 0.95, 1.0, 1)
        bg.inputs[1].default_value = 0.78
        sun((0.62, 0.36, -0.8), 2.7, (1.0, 0.92, 0.8), 26)
    floor = new(lambda bm: bmesh.ops.create_grid(bm, x_segments=1, y_segments=1, size=600))
    floor.data.materials.append(mat('#c9a37a', 0.9))
    floor.visible_camera = False
    floor['studio'] = True
    return cam, floor


def shot(cam, box, path):
    s = bpy.context.scene
    x0, y0, x1, y1 = box
    w, h = (x1 - x0) * SCALE, (y1 - y0) * SCALE
    s.render.resolution_x, s.render.resolution_y, s.render.resolution_percentage = w, h, 100
    cam.data.ortho_scale = max(w, h) / SCALE / PX
    cam.location = RIGHT * ((x0 + x1) / 2 / PX) - UP * ((y0 + y1) / 2 / PX) + BACK * 1000
    s.render.filepath = path
    bpy.ops.render.render(write_still=True)
    im = bpy.data.images.load(path)
    a = np.array(im.pixels[:], dtype=np.float32).reshape(h, w, 4)[::-1].copy()
    bpy.data.images.remove(im)
    os.remove(path)
    return a  # linear, premultiplied


def seen(p):
    return p.dot(RIGHT) * PX, -p.dot(UP) * PX


def bounds(obs, pad=4):
    bpy.context.view_layer.update()
    dg = bpy.context.evaluated_depsgraph_get()
    pts = []
    for ob in obs:
        ev = ob.evaluated_get(dg)
        pts += [seen(ob.matrix_world @ Vector(c)) for c in ev.bound_box]
    xs, ys = zip(*pts)
    return [math.floor(min(xs)) - pad, math.floor(min(ys)) - pad, math.ceil(max(xs)) + pad, math.ceil(max(ys)) + pad]


def encode(x):
    x = np.clip(x, 0, None)
    return np.where(x <= 0.0031308, x * 12.92, 1.055 * np.power(np.maximum(x, 1e-9), 1 / 2.4) - 0.055)


def straight(a):
    """Linear and premultiplied, to display values with plain alpha."""
    alpha = np.clip(a[..., 3:4], 0, 1)
    return np.concatenate([encode(np.where(alpha > 1e-4, a[..., :3] / np.maximum(alpha, 1e-4), 0)), alpha], -1)


def over(top, under):
    ta, ua = top[..., 3:4], under[..., 3:4]
    al = ta + ua * (1 - ta)
    rgb = np.where(al > 1e-4, (top[..., :3] * ta + under[..., :3] * ua * (1 - ta)) / np.maximum(al, 1e-4), 0)
    return np.concatenate([rgb, al], -1)


def halo(a, reach=5):
    """What shines, as a soft light round itself."""
    soft = a[..., 3:4]
    k = np.exp(-np.linspace(-1.8, 1.8, 2 * reach + 1) ** 2)
    k /= k.sum()
    for axis in (0, 1):
        soft = np.apply_along_axis(lambda x: np.convolve(x, k, 'same'), axis, soft)
    return np.concatenate([np.broadcast_to(np.array([0.5, 0.9, 1.0]), a[..., :3].shape), soft * 0.55], -1)


def shaded(a, gain):
    """A white thing, as light: what multiplies its colour, and the highlights that go on top of it."""
    s = straight(a * np.array([gain, gain, gain, 1], np.float32))
    more = np.clip(s[..., :3].mean(-1, keepdims=True) - 0.93, 0, 1)
    shine = np.concatenate([np.ones_like(s[..., :3]), np.clip(more * 1.7, 0, 0.6) * s[..., 3:4]], -1)
    s[..., :3] = np.clip(s[..., :3], 0, 1)
    return s, shine


def render(when, out, only, samples):
    cam, floor = studio(samples)
    os.makedirs(out, exist_ok=True)
    tmp = os.path.join(out, f'{when}-{os.getpid()}.exr')
    done_shadow = set()
    for name, (make, _, how) in PIECES.items():
        if only and not any(fnmatch.fnmatchcase(name, o) for o in only):
            continue
        BUILT.clear()
        make(name)
        obs = [ob for ob in BUILT if not ob.get('light')]
        for ob in obs:
            ob.is_holdout = bool(ob.get('hold'))
        mine = [ob for ob in obs if ('part' not in how or ob.get('part') == how['part']) and not ob.get('hold')]
        tint = [ob for ob in mine if ob.get('tint')]
        rest = [ob for ob in mine if not ob.get('tint')]
        box = bounds(mine)
        save = lambda key, a, b=None: np.savez_compressed(os.path.join(out, f'{when}-{key}.npz'), a=a.astype(np.float32), box=np.array(b or box))
        for ob in obs:
            ob.visible_camera = ob in mine or bool(ob.get('hold'))
            # A limb reaches into the trunk; it is lit as if that were not there, and so is the trunk.
            if how.get('bot') and ob not in mine and (ob.get('part') == 'torso' if how['part'][:3] in ('arm', 'leg') else str(ob.get('part'))[:3] in ('arm', 'leg')):
                ob.hide_render = True
        if how.get('bot'):
            for ob in rest:
                ob.visible_camera = False
            s, shine = shaded(shot(cam, box, tmp), 1.35 if NIGHT else 0.92)
            save(name + '~', s)
            if rest:
                for ob in rest:
                    ob.visible_camera = True
                for ob in tint:
                    ob.is_holdout = True
                d = straight(shot(cam, box, tmp))
                d[..., :3] = np.clip(d[..., :3], 0, 1)
                if how.get('open'):  # The window is glass: only its glare stays.
                    lum = d[..., :3].mean(-1, keepdims=True)
                    d = np.concatenate([np.ones_like(d[..., :3]), d[..., 3:4] * np.clip((lum - 0.32) * 0.9, 0, 0.5)], -1)
                shine = over(d, shine)
            save(name, shine)
        else:
            a = np.clip(straight(shot(cam, box, tmp)), 0, 1)
            save(name, over(a, halo(a)) if how.get('halo') else a)
            if tint and not name.endswith('+'):
                for ob in rest:
                    ob.is_holdout = True
                white = mat('#ffffff', 0.9)
                for ob in tint:
                    ob.data.materials[0] = white
                s, _ = shaded(shot(cam, box, tmp), 1.0 if NIGHT else 0.76)
                save(name + '~', s)
                for ob in rest:
                    ob.is_holdout = False
            key = how.get('shadow', name)
            if not how.get('plain') and not how.get('no_shadow') and key not in done_shadow and not name.endswith('+'):
                done_shadow.add(key)
                for ob in obs:
                    ob.visible_camera = False
                floor.visible_camera, floor.is_shadow_catcher = True, True
                x0, y0, x1, y1 = bounds([ob for ob in obs])
                b = [x0 - 40, y0 - 30, x1 + 90, y1 + 40]
                a = shot(cam, b, tmp)
                a[..., :3] = 0
                edge = np.clip((a[..., 3:4] - 0.05) * 1.05, 0, 1)
                save(key + '_', np.concatenate([np.zeros_like(a[..., :3]), edge], -1), b)
                floor.visible_camera, floor.is_shadow_catcher = False, False
        for ob in BUILT:
            data = ob.data
            bpy.data.objects.remove(ob)
            if data.users == 0:
                (bpy.data.lights if isinstance(data, bpy.types.Light) else bpy.data.meshes).remove(data)
        print('drawn', when, name, flush=True)


# --- the sheets -------------------------------------------------------------------------------------


def write(path, a, fmt='WEBP', quality=88):
    h, w = a.shape[:2]
    im = bpy.data.images.new('sheet', w, h, alpha=True)
    im.alpha_mode = 'STRAIGHT'
    im.pixels.foreach_set(np.clip(a, 0, 1)[::-1].astype(np.float32).ravel())
    s = bpy.context.scene
    s.render.image_settings.file_format = fmt
    s.render.image_settings.color_mode = 'RGBA'
    if fmt == 'WEBP':
        s.render.image_settings.quality = quality
    s.view_settings.view_transform = 'Standard'
    im.filepath_raw = path
    im.file_format = fmt
    im.save(filepath=path, quality=quality)
    bpy.data.images.remove(im)


def half_size(a):
    """At half the pixels, the edges weighed by how much of them there is."""
    a = np.pad(a, ((0, a.shape[0] % 2), (0, a.shape[1] % 2), (0, 0)))
    pre = np.concatenate([a[..., :3] * a[..., 3:4], a[..., 3:4]], -1)
    pre = (pre[::2, ::2] + pre[1::2, ::2] + pre[::2, 1::2] + pre[1::2, 1::2]) / 4
    return np.concatenate([np.where(pre[..., 3:4] > 1e-4, pre[..., :3] / np.maximum(pre[..., 3:4], 1e-4), 0), pre[..., 3:4]], -1)


def pack(src):
    """All pictures, trimmed, on one sheet for the day and one for the night, each at the same place on both."""
    names = sorted({re.fullmatch(r'day-(.+)\.npz', f)[1] for f in os.listdir(src) if f.startswith('day-')})
    pics = {}
    for name in names:
        two = [np.load(os.path.join(src, f'{when}-{name}.npz')) for when in ('day', 'night')]
        assert (two[0]['box'] == two[1]['box']).all(), name
        pics[name] = ([d['a'] for d in two], [int(x) for x in two[0]['box'][:2]])
    # A picture and what takes the colour in it are cut alike. What lies in whole px of the page stays so.
    cuts = {}
    for name, (two, _) in pics.items():
        key = name.rstrip('~+')
        ys, xs = np.nonzero(np.maximum(*[a[..., 3] for a in two]) > 0.012)
        if len(ys):
            box = [xs.min(), ys.min(), xs.max() + 1, ys.max() + 1]
            was = cuts.get(key, box)
            cuts[key] = [min(was[0], box[0]), min(was[1], box[1]), max(was[2], box[2]), max(was[3], box[3])]
    parts = []
    for name, (two, (ox, oy)) in pics.items():
        if name.rstrip('~+') not in cuts:
            continue
        x0, y0, x1, y1 = cuts[name.rstrip('~+')]
        x0, y0 = max(0, x0 - 1) // 4 * 4, max(0, y0 - 1) // 4 * 4
        x1, y1 = -(-(x1 + 1) // 4) * 4, -(-(y1 + 1) // 4) * 4
        two = [np.pad(a, ((0, 4), (0, 4), (0, 0)))[y0:y1, x0:x1] for a in two]
        place = [ox + x0 // SCALE, oy + y0 // SCALE, two[0].shape[1] // SCALE, two[0].shape[0] // SCALE]
        if name.endswith('_'):  # A shadow is soft: half the pixels do.
            two = [half_size(a) for a in two]
        parts.append((name, two, place))
    parts.sort(key=lambda p: (-p[1][0].shape[0], -p[1][0].shape[1]))
    wide, x, y, row, spots = 1600, 0, 0, 0, {}
    for name, two, place in parts:
        h, w = two[0].shape[:2]
        if x + w > wide:
            x, y, row = 0, y + row + 4, 0
        spots[name] = (x, y)
        x, row = x + w + 4, max(row, h)
    tall = -(-(y + row) // 4) * 4
    files = []
    for i, when in enumerate(('day', 'night')):
        sheet = np.zeros((tall, wide, 4), np.float32)
        for name, two, _ in parts:
            x, y = spots[name]
            h, w = two[i].shape[:2]
            sheet[y:y + h, x:x + w] = two[i]
        files.append(os.path.join(ROOT, 'office', f'{when}.webp'))
        os.makedirs(os.path.dirname(files[-1]), exist_ok=True)
        write(files[-1], sheet)
        print(when, sheet.shape, os.path.getsize(files[-1]))
    stamp = hashlib.sha256(b''.join(open(f, 'rb').read() for f in files)).hexdigest()[:10]
    rows = []
    for name, _, (ox, oy, w, h) in sorted(parts):
        if name.endswith('~'):
            continue
        tint = spots.get(name.rstrip('+') + '~', ())
        # The style sheet draws shadows from the sheet at twice its size.
        at = [v // (1 if name.endswith('_') else SCALE) for v in spots[name]] + [w, h, ox, oy] + [v // SCALE for v in tint]
        rows.append(f"'{name}': {json.dumps([int(n) for n in at])}")
    lines = [f"      v: '{stamp}',", f'      size: [{wide // SCALE}, {tall // SCALE}],', '      at: {'] + [f'        {r},' for r in rows] + ['      },']
    path = os.path.join(ROOT, 'client.js')
    text = open(path, encoding='utf8').read()
    text, n = re.subn(r'(const OFFICE_ART = \{\n).*?(\n    \};)', lambda m: m[1] + '\n'.join(lines) + m[2], text, count=1, flags=re.S)
    assert n == 1, 'client.js has no OFFICE_ART'
    open(path, 'w', encoding='utf8').write(text)
    print('client.js', stamp, len(rows), 'pictures')


if __name__ == '__main__' and ARGS:
    if ARGS[0] == 'pack':
        pack(ARGS[1])
    if ARGS[0] == 'render':
        render(ARGS[1], ARGS[2], [o for o in opt('--only', '').split(',') if o], int(opt('--samples', '96')))
