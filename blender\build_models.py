"""Blender (bpy) models for OC糖果袋 · 布丁甜心工坊.

Run:  python3 build_models.py <outdir> [--preview]
Writes <outdir>/bag.glb   — open candy bag (shape key "Tied" = gathered & sealed neck) + satin bow
       <outdir>/candy.glb — every candy / decoration as its own named mesh, centred at the origin
Blender axes: X right, Z up, -Y = front  (glTF export turns this into +Y up, +Z front).
Units: the bag is ~2.8 tall; the OC standee inside is ~1.8 tall.
"""
import bpy, bmesh, math, random, sys, os
from mathutils import Vector, Matrix, noise

args = [a for a in sys.argv[1:] if not a.startswith('--')]
OUT = args[-1] if args else '/tmp/candy-out'
PREVIEW = '--preview' in sys.argv
os.makedirs(OUT, exist_ok=True)
random.seed(7)

bpy.ops.wm.read_factory_settings(use_empty=True)
scn = bpy.context.scene


def link(o, coll=None):
    (coll or scn.collection).objects.link(o)
    return o


def mat(name, rgba, rough=0.35, metal=0.0, alpha=1.0, trans=0.0, sheen=0.0):
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = rgba
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    b.inputs['Alpha'].default_value = alpha
    if trans:
        b.inputs['Transmission Weight'].default_value = trans
    if sheen:
        b.inputs['Sheen Weight'].default_value = sheen
    return m


def mesh_obj(name, bm):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    for p in me.polygons:
        p.use_smooth = True
    return link(bpy.data.objects.new(name, me))


def apply_mods(o):
    bpy.ops.object.select_all(action='DESELECT')
    o.select_set(True)
    bpy.context.view_layer.objects.active = o
    for m in list(o.modifiers):
        bpy.ops.object.modifier_apply(modifier=m.name)


def smooth01(t):
    t = max(0.0, min(1.0, t))
    return t * t * (3 - 2 * t)


def superellipse(theta, a, b, p=4.0):
    c, s = math.cos(theta), math.sin(theta)
    x = a * math.copysign(abs(c) ** (2 / p), c)
    y = b * math.copysign(abs(s) ** (2 / p), s)
    return x, y


# =============================================================== CANDY BAG
BAG_H = 2.78        # open mouth height
SEG = 112           # around
RINGS = 84          # bottom → top
BASE_A, BASE_B = 1.08, 0.58


def body_half(t):
    """open-bag half widths (shared formula with the browser physics)."""
    a = 1.0 + 0.1 * math.sin(math.pi * min(t / 0.8, 1)) - 0.1 * smooth01((t - 0.45) / 0.55)
    b = 0.56 + 0.07 * math.sin(math.pi * min(t / 0.8, 1)) - 0.06 * smooth01((t - 0.5) / 0.4)
    rb = smooth01(t / 0.075) ** 0.5          # rounded bottom corners
    return a * (0.8 + 0.2 * rb), b * (0.78 + 0.22 * rb)


def bag_profile(t, tied):
    """t: 0..1 up the bag. returns (z, a, b, pleat_amp, p)."""
    z = t * BAG_H
    body_a, body_b = body_half(t)
    p = 2.7
    if not tied:
        k = smooth01((t - 0.75) / 0.25)
        a = body_a + 0.07 * k
        b = body_b + 0.06 * k
        amp = 0.012 + 0.05 * k
        return z, a, b, amp, p
    neck_t = 0.835
    if t <= neck_t:
        k = smooth01((t - 0.62) / (neck_t - 0.62))
        k = k ** 1.25
        a = body_a * (1 - k) + 0.07 * k
        b = body_b * (1 - k) + 0.05 * k
        z = t * BAG_H * (1 - 0.06 * k)
        amp = 0.012 + 0.09 * k
        p = p * (1 - k) + 2.0 * k
        return z, a, b, amp, p
    u = (t - neck_t) / (1 - neck_t)
    zn = neck_t * BAG_H * 0.94
    z = zn + 0.5 * u ** 0.85
    fan = math.sin(min(u * 1.2, 1) * math.pi * 0.5)
    a = 0.07 + 0.42 * fan - 0.04 * u ** 3
    b = 0.05 + 0.17 * fan
    amp = 0.05 + 0.05 * u
    return z, a, b, amp, 2.0


def build_bag():
    bm = bmesh.new()
    uvl = bm.loops.layers.uv.new('UVMap')
    rings_open, rings_tied = [], []
    # bottom cap: concentric rings shrinking to the centre (flat-ish gusset)
    cap = 7
    all_t = [(-(cap - i) / cap) for i in range(cap)] + [i / (RINGS - 1) for i in range(RINGS)]
    verts = []
    for ri, t in enumerate(all_t):
        row_o, row_t = [], []
        for si in range(SEG):
            th = 2 * math.pi * si / SEG
            if t < 0:      # cap ring, scale toward centre
                s = 1 + t   # 0..1
                z0, a0, b0, _, p0 = bag_profile(0, False)
                x, y = superellipse(th, a0 * (0.04 + 0.96 * s), b0 * (0.04 + 0.96 * s), p0)
                zc = 0.035 * (1 - s) ** 2 * 0 + 0.0
                zc = -0.025 * math.sin(math.pi * s) * 0  # flat base
                po = pt = Vector((x, y, zc + 0.0))
                # tiny round-over into the wall
                po = Vector((x, y, -0.035 * (1 - s ** 2) + 0.0))
                row_o.append(po)
                row_t.append(po.copy())
                continue
            for tied, row in ((False, row_o), (True, row_t)):
                z, a, b, amp, p = bag_profile(t, tied)
                x, y = superellipse(th, a, b, p)
                # vertical crinkle folds (cellophane) — stronger near the top
                n1 = noise.noise(Vector((math.cos(th) * 1.7, math.sin(th) * 1.7, t * 3.1)))
                pleats = 18 if not tied else (24 if t <= 0.835 else 11)
                f = amp * (0.55 * math.sin(pleats * th + 3.0 * n1) + 0.45 * n1)
                if tied and t > 0.835:
                    f += 0.025 * math.sin(7 * th + 1.3) * ((t - 0.835) / 0.165)
                rr = Vector((x, y, 0))
                if rr.length > 1e-5:
                    rr.normalize()
                # base bulge: the bottom corners round off like a sitting pouch
                zz = z + (0.03 if t < 0.02 else 0)
                # open rim waves up and down a bit
                if not tied and t > 0.95:
                    zz += 0.05 * math.sin(5 * th + 0.4) + 0.025 * n1
                if tied and t > 0.97:
                    zz += 0.06 * math.sin(7 * th + 0.9) + 0.04 * n1
                row.append(Vector((x, y, zz)) + rr * f)
        rings_open.append(row_o)
        rings_tied.append(row_t)
    # basis = open shape
    vrows = []
    for row in rings_open:
        vrows.append([bm.verts.new(v) for v in row])
    ctr = bm.verts.new((0, 0, 0))
    bm.verts.ensure_lookup_table()
    for si in range(SEG):
        f = bm.faces.new((ctr, vrows[0][(si + 1) % SEG], vrows[0][si]))
    for ri in range(len(vrows) - 1):
        for si in range(SEG):
            s2 = (si + 1) % SEG
            f = bm.faces.new((vrows[ri][si], vrows[ri][s2], vrows[ri + 1][s2], vrows[ri + 1][si]))
            for lp in f.loops:
                pass
    me = bpy.data.meshes.new('Bag')
    bm.to_mesh(me)
    bm.free()
    o = link(bpy.data.objects.new('Bag', me))
    for p in me.polygons:
        p.use_smooth = True
    # shape key: Tied
    o.shape_key_add(name='Basis')
    sk = o.shape_key_add(name='Tied')
    idx = 0
    for row in rings_tied:
        for v in row:
            sk.data[idx].co = v
            idx += 1
    sk.data[idx].co = Vector((0, 0, 0))
    o.data.materials.append(mat('BagCellophane', (1.0, 0.95, 0.7, 1), rough=0.06, alpha=0.3, trans=1.0))
    return o


bag = build_bag()


# =============================================================== SATIN BOW
def ribbon(name, path, widths, normals, thick=0.012):
    """strip along path points with a width vector per point, then solidify."""
    bm = bmesh.new()
    uvl = bm.loops.layers.uv.new('UVMap')
    L, R = [], []
    n = len(path)
    for i in range(n):
        w = normals[i] * (widths[i] * 0.5)
        L.append(bm.verts.new(path[i] - w))
        R.append(bm.verts.new(path[i] + w))
    for i in range(n - 1):
        f = bm.faces.new((L[i], R[i], R[i + 1], L[i + 1]))
        for lp, uv in zip(f.loops, ((0, i / (n - 1)), (1, i / (n - 1)), (1, (i + 1) / (n - 1)), (0, (i + 1) / (n - 1)))):
            lp[uvl].uv = uv
    o = mesh_obj(name, bm)
    so = o.modifiers.new('solid', 'SOLIDIFY')
    so.thickness = thick
    so.offset = 0
    sub = o.modifiers.new('sub', 'SUBSURF')
    sub.levels = 1
    apply_mods(o)
    return o


def bow_loop(side):
    pts, ws, ns = [], [], []
    N = 56
    L, D = 0.36, 0.085
    for i in range(N + 1):
        phi = 2 * math.pi * i / N
        x = side * (L * 0.5 * (1 - math.cos(phi)))
        y = D * math.sin(phi) * (1 + 0.3 * (1 - math.cos(phi)) / 2)
        z = 0.07 * (1 - math.cos(phi)) / 2 + 0.018 * math.sin(phi)
        pts.append(Vector((x, -abs(0) + y, z)))
        flare = 0.5 * (1 - math.cos(phi))
        ws.append(0.15 + 0.13 * flare)
        tilt = 0.25 * side * flare
        ns.append(Vector((math.sin(tilt) * 0.3, 0, math.cos(tilt))).normalized())
    return ribbon('BowLoop' + ('R' if side > 0 else 'L'), pts, ws, ns)


def bow_tail(side):
    pts, ws, ns = [], [], []
    N = 28
    for i in range(N + 1):
        t = i / N
        x = side * (0.03 + 0.2 * t + 0.03 * math.sin(t * 3))
        z = -0.03 - 0.42 * t
        y = -0.03 - 0.03 * math.sin(t * math.pi * 1.5)
        pts.append(Vector((x, y, z)))
        tang = Vector((side * (0.2 + 0.09 * math.cos(t * 3)), 0, -0.42)).normalized()
        nrm = tang.cross(Vector((0, -1, 0))).normalized()
        # ripple the satin
        nrm = (nrm + Vector((0, 0.35 * math.sin(t * 6.0), 0))).normalized()
        pts[-1].y += 0.012 * math.sin(t * 9)
        ws.append(0.13 + 0.03 * t)
        ns.append(nrm)
    o = ribbon('BowTail' + ('R' if side > 0 else 'L'), pts, ws, ns)
    # V-notch: pull the outer bottom corner up
    return o


def bow_knot():
    pts, ws, ns = [], [], []
    N = 40
    for i in range(N + 1):
        a = 2 * math.pi * i / N
        pts.append(Vector((0.058 * math.cos(a), -0.012 + 0.05 * math.sin(a), 0.005)))
        ws.append(0.14)
        ns.append(Vector((0, 0, 1)))
    return ribbon('BowKnot', pts, ws, ns, thick=0.02)


def build_bow():
    parts = [bow_loop(1), bow_loop(-1), bow_tail(1), bow_tail(-1), bow_knot()]
    bpy.ops.object.select_all(action='DESELECT')
    for p in parts:
        p.select_set(True)
    bpy.context.view_layer.objects.active = parts[-1]
    bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active
    o.name = 'Bow'
    o.data.name = 'Bow'
    o.data.materials.clear()
    o.data.materials.append(mat('Satin', (1.0, 0.85, 0.35, 1), rough=0.32, sheen=0.6))
    return o


bow = build_bow()

# neck wrap band (the tie under the bow) — part of the tied state
def build_tie_band():
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=False, segments=40, radius1=0.085, radius2=0.075, depth=0.07)
    o = mesh_obj('TieBand', bm)
    o.scale = (1.0, 0.75, 1.0)
    o.data.materials.append(mat('Satin', (1, 0.85, 0.35, 1)))
    return o


tie = build_tie_band()


# =============================================================== CANDIES
CANDY = []


def finish(o, name, material, subsurf=0):
    o.name = name
    o.data.name = name
    if subsurf:
        m = o.modifiers.new('sub', 'SUBSURF')
        m.levels = subsurf
    apply_mods(o)
    for p in o.data.polygons:
        p.use_smooth = True
    o.data.materials.clear()
    o.data.materials.append(material)
    o.location = (0, 0, 0)
    CANDY.append(o)
    return o


def vcolor(o, fn, name='Col'):
    me = o.data
    if name in me.color_attributes:
        me.color_attributes.remove(me.color_attributes[name])
    ca = me.color_attributes.new(name, 'FLOAT_COLOR', 'POINT')
    for v in me.vertices:
        ca.data[v.index].color = fn(v.co)


# ---- freeze-dried strawberry dipped in chocolate (3 coatings)
def build_strawberry(name, coat):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=40, v_segments=28, radius=1)
    for v in bm.verts:
        z = v.co.z                      # -1 tip … 1 shoulder
        t = (z + 1) / 2
        r = (math.sin(min(t, 0.999) * math.pi * 0.62) ** 0.9) * (1.02 - 0.18 * t ** 3)
        if t > 0.9:                      # flat-ish crown
            r *= 1 - 0.6 * ((t - 0.9) / 0.1) ** 2
        xy = Vector((v.co.x, v.co.y, 0))
        if xy.length > 1e-6:
            xy.normalize()
        ang = math.atan2(v.co.y, v.co.x)
        lump = 1 + 0.035 * math.sin(5 * ang + z * 2) + 0.03 * noise.noise(v.co * 3.0)
        v.co = Vector((xy.x * r * lump * 0.62, xy.y * r * lump * 0.62, z * 0.78 + 0.08 * t ** 2))
    o = mesh_obj(name, bm)
    o.scale = (0.11, 0.11, 0.11)
    o.rotation_euler = (math.radians(180), 0, 0)   # tip down → we flip so tip points down-front later
    apply_xform(o)
    rnd = random.Random(hash(name) & 0xffff)
    seeds = [Vector((rnd.uniform(-1, 1), rnd.uniform(-1, 1), rnd.uniform(-1, 1))).normalized() for _ in range(70)]

    def col(co):
        # after flip: tip is +Z.  dip line is wavy across the tip half
        h = co.z / 0.1
        ang = math.atan2(co.y, co.x)
        line = 0.05 + 0.12 * math.sin(3 * ang + 0.5) + 0.06 * math.sin(7 * ang)
        if h > line:
            # drizzle sparkle: slightly lighter streaks
            k = 0.06 * max(0, math.sin(ang * 9 + h * 6))
            return (coat[0] + k, coat[1] + k, coat[2] + k, 1)
        d = co.normalized()
        s = max(d.dot(sd) for sd in seeds)
        if s > 0.985:
            return (0.98, 0.86, 0.6, 1)       # freeze-dried seed
        # freeze-dried flesh: matte pink-red, paler near the crown
        crown = smooth01((-h - 0.2) / 0.8)
        return (0.86 - 0.05 * crown, 0.2 + 0.25 * crown, 0.25 + 0.2 * crown, 1)
    vcolor(o, col)
    return finish(o, name, mat('VC_' + name, (1, 1, 1, 1), rough=0.55))


def apply_xform(o):
    bpy.ops.object.select_all(action='DESELECT')
    o.select_set(True)
    bpy.context.view_layer.objects.active = o
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)


build_strawberry('StrawDark', (0.23, 0.11, 0.06))
build_strawberry('StrawMatcha', (0.55, 0.7, 0.36))
build_strawberry('StrawWhite', (0.98, 0.93, 0.82))


# ---- gummy bear (metaballs → mesh)
def build_bear():
    bm = bmesh.new()

    def ball(x, z, r, y=0.0, sy=1.0):
        m = Matrix.Translation((x, y, z)) @ Matrix.Diagonal((r, r * sy, r, 1))
        bmesh.ops.create_uvsphere(bm, u_segments=20, v_segments=14, radius=1, matrix=m)
    ball(0, 0.0, 0.07, sy=0.72)            # belly
    ball(0, 0.095, 0.062, sy=0.78)         # head
    ball(-0.045, 0.145, 0.026, sy=0.6)     # ears
    ball(0.045, 0.145, 0.026, sy=0.6)
    ball(0, 0.078, 0.026, y=-0.035, sy=0.7) # snout
    ball(-0.062, 0.025, 0.03, sy=0.65)     # arms
    ball(0.062, 0.025, 0.03, sy=0.65)
    ball(-0.04, -0.06, 0.036, sy=0.68)     # legs
    ball(0.04, -0.06, 0.036, sy=0.68)
    o = mesh_obj('GummyBear', bm)
    rm = o.modifiers.new('rm', 'REMESH')
    rm.mode = 'VOXEL'
    rm.voxel_size = 0.0055
    sm = o.modifiers.new('sm', 'SMOOTH')
    sm.factor = 0.8
    sm.iterations = 6
    dec = o.modifiers.new('dec', 'DECIMATE')
    dec.ratio = 0.3
    apply_mods(o)
    # gummy is upright in X/Z, rotate so it stands in XZ (front = -Y)
    o.rotation_euler = (0, 0, 0)
    bpy.ops.object.origin_set(type='ORIGIN_GEOMETRY', center='BOUNDS')
    o.location = (0, 0, 0)
    apply_xform(o)
    return finish(o, 'GummyBear', mat('Gummy', (1, 0.3, 0.3, 1), rough=0.15, trans=0.8))


build_bear()


# ---- wrapped fruit candy (core + twisted cellophane wrapper)
def build_wrapped():
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=28, v_segments=18, radius=1)
    for v in bm.verts:
        v.co = Vector((v.co.x * 0.075, v.co.y * 0.05, v.co.z * 0.058))
    core = mesh_obj('WrapCore', bm)
    finish(core, 'WrapCore', mat('CandyCore', (1, 0.4, 0.4, 1), rough=0.12, trans=0.5))
    # wrapper: tube hugging the core, twisted at both ends into pleated fans
    bm = bmesh.new()
    S, R = 36, 40
    rows = []
    for j in range(R + 1):
        u = j / R * 2 - 1        # -1 … 1 along X
        ax = abs(u)
        x = u * 0.17
        if ax < 0.42:
            k = math.cos(ax / 0.42 * math.pi / 2)
            ry, rz = 0.054 * (0.25 + 0.75 * k ** 0.6) + 0.004, 0.062 * (0.25 + 0.75 * k ** 0.6) + 0.004
        elif ax < 0.55:
            ry, rz = 0.012, 0.012       # the twist
        else:
            fan = (ax - 0.55) / 0.45
            ry, rz = 0.012 + 0.05 * fan ** 0.7, 0.012 + 0.065 * fan ** 0.7
        row = []
        for i in range(S):
            a = 2 * math.pi * i / S
            pleat = 1 + (0.22 * math.sin(10 * a) if ax > 0.55 else 0.03 * math.sin(10 * a))
            tw = (ax - 0.42) * 6 if ax > 0.42 else 0
            aa = a + math.copysign(tw, u)
            row.append(bm.verts.new((x, ry * pleat * math.cos(aa), rz * pleat * math.sin(aa))))
        rows.append(row)
    for j in range(R):
        for i in range(S):
            bm.faces.new((rows[j][i], rows[j][(i + 1) % S], rows[j + 1][(i + 1) % S], rows[j + 1][i]))
    w = mesh_obj('WrapFoil', bm)
    finish(w, 'WrapFoil', mat('Foil', (1, 1, 1, 1), rough=0.05, alpha=0.4))


build_wrapped()


# ---- crystal hard candy drop (faceted gem-ish round)
def build_drop():
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=32, v_segments=20, radius=1)
    for v in bm.verts:
        z = v.co.z
        flat = 0.55 + 0.45 * (1 - abs(z) ** 2.5)
        v.co = Vector((v.co.x * 0.07 * flat, v.co.y * 0.07 * flat, z * 0.045))
    o = mesh_obj('HardDrop', bm)
    finish(o, 'HardDrop', mat('Drop', (1, 0.5, 0.5, 1), rough=0.05, trans=0.9))


build_drop()


# ---- marshmallow (soft rounded cylinder, twist stripes added in the browser)
def build_marsh():
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=40, radius1=0.085, radius2=0.085, depth=0.13)
    o = mesh_obj('Marshmallow', bm)
    bv = o.modifiers.new('bv', 'BEVEL')
    bv.width = 0.03
    bv.segments = 5
    apply_mods(o)
    rm = o.modifiers.new('tri', 'TRIANGULATE')
    apply_mods(o)
    m = o.modifiers.new('sub', 'SUBSURF')
    m.levels = 1
    apply_mods(o)
    for v in o.data.vertices:
        v.co.x *= 1 + 0.03 * noise.noise(v.co * 20)
        v.co.y *= 1 + 0.03 * noise.noise(v.co * 20 + Vector((3, 1, 2)))
    return finish(o, 'Marshmallow', mat('Marsh', (1, 0.95, 0.97, 1), rough=0.7, sheen=1.0))


build_marsh()


# ---- lollipop (swirl disc + stick); swirl colour is painted in the browser
def build_lolli():
    bm = bmesh.new()
    bmesh.ops.create_circle(bm, cap_ends=True, segments=64, radius=0.14)
    o = mesh_obj('LolliHead', bm)
    so = o.modifiers.new('so', 'SOLIDIFY')
    so.thickness = 0.05
    so.offset = 0
    bv = o.modifiers.new('bv', 'BEVEL')
    bv.width = 0.022
    bv.segments = 6
    bv.limit_method = 'ANGLE'
    apply_mods(o)
    o.rotation_euler = (math.radians(90), 0, 0)    # disc faces -Y (front)
    apply_xform(o)
    for v in o.data.vertices:
        v.co.z += 0.2
    finish(o, 'LolliHead', mat('Lolli', (1, 0.6, 0.7, 1), rough=0.1))
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=16, radius1=0.011, radius2=0.011, depth=0.3)
    s = mesh_obj('LolliStick', bm)
    for v in s.data.vertices:
        v.co.z += 0.2 - 0.15 - 0.12
    finish(s, 'LolliStick', mat('Stick', (1, 1, 0.98, 1), rough=0.6))


build_lolli()


# ---- chocolates: heart bonbon, square piece, cocoa truffle
def build_heart():
    bm = bmesh.new()
    pts = []
    N = 64
    for i in range(N):
        t = 2 * math.pi * i / N
        x = 16 * math.sin(t) ** 3
        z = 13 * math.cos(t) - 5 * math.cos(2 * t) - 2 * math.cos(3 * t) - math.cos(4 * t)
        pts.append(bm.verts.new((x * 0.0062, 0, z * 0.0062)))
    f = bm.faces.new(pts)
    o = mesh_obj('ChocHeart', bm)
    so = o.modifiers.new('so', 'SOLIDIFY')
    so.thickness = 0.06
    so.offset = 0
    bv = o.modifiers.new('bv', 'BEVEL')
    bv.width = 0.024
    bv.segments = 6
    apply_mods(o)
    tr = o.modifiers.new('tri', 'TRIANGULATE')
    apply_mods(o)
    return finish(o, 'ChocHeart', mat('Choc', (0.3, 0.15, 0.08, 1), rough=0.3))


def build_square():
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    for v in bm.verts:
        v.co = Vector((v.co.x * 0.15, v.co.y * 0.045, v.co.z * 0.15))
    o = mesh_obj('ChocBar', bm)
    bv = o.modifiers.new('bv', 'BEVEL')
    bv.width = 0.014
    bv.segments = 4
    apply_mods(o)
    sub = o.modifiers.new('sub', 'SUBSURF')
    sub.levels = 2
    sub.subdivision_type = 'SIMPLE'
    apply_mods(o)
    # emboss a 2×2 grid groove on the front face
    for v in o.data.vertices:
        if v.co.y < -0.02:
            gx = abs(v.co.x)
            gz = abs(v.co.z)
            if gx < 0.008 or gz < 0.008:
                v.co.y += 0.012
    return finish(o, 'ChocBar', mat('Choc', (0.3, 0.15, 0.08, 1)))


def build_truffle():
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=3, radius=0.065)
    for v in bm.verts:
        v.co *= 1 + 0.08 * noise.noise(v.co * 40)
    o = mesh_obj('ChocTruffle', bm)
    return finish(o, 'ChocTruffle', mat('Choc', (0.3, 0.15, 0.08, 1)))


build_heart()
build_square()
build_truffle()


# ---- puffy 5-point star
def build_star():
    bm = bmesh.new()
    ring = []
    for i in range(10):
        a = math.pi / 2 + i * math.pi / 5
        r = 0.075 if i % 2 == 0 else 0.034
        ring.append(bm.verts.new((r * math.cos(a), 0, r * math.sin(a))))
    front = bm.verts.new((0, -0.03, 0))
    back = bm.verts.new((0, 0.03, 0))
    for i in range(10):
        a, b = ring[i], ring[(i + 1) % 10]
        bm.faces.new((front, b, a))
        bm.faces.new((back, a, b))
    o = mesh_obj('Star', bm)
    sub = o.modifiers.new('sub', 'SUBSURF')
    sub.levels = 2
    apply_mods(o)
    # re-puff: subsurf shrinks the tips, push points outward again
    for v in o.data.vertices:
        d = Vector((v.co.x, 0, v.co.z))
        v.co.x *= 1.35
        v.co.z *= 1.35
    return finish(o, 'Star', mat('StarGold', (1, 0.8, 0.3, 1), metal=0.6, rough=0.25))


build_star()


# ---- popping boba
def build_boba():
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=24, v_segments=16, radius=0.048)
    o = mesh_obj('Boba', bm)
    return finish(o, 'Boba', mat('Boba', (1, 0.4, 0.5, 1), rough=0.05, trans=0.7))


build_boba()


# ---- hand-written card (rounded, scalloped top edge, ribbon hole); face texture drawn in the browser
def build_card():
    W, H, r = 0.62, 0.44, 0.045
    bm = bmesh.new()
    pts = []
    # rounded-rect outline, scalloped along the top
    def corner(cx, cz, a0):
        for k in range(7):
            a = a0 + k * (math.pi / 2) / 6
            pts.append((cx + r * math.cos(a), cz + r * math.sin(a)))
    corner(W / 2 - r, -H / 2 + r, -math.pi / 2)
    corner(W / 2 - r, H / 2 - r, 0)
    n = 40
    for k in range(1, n):
        x = W / 2 - r - (W - 2 * r) * k / n
        pts.append((x, H / 2 + 0.008 * abs(math.sin(k / n * math.pi * 9))))
    corner(-W / 2 + r, H / 2 - r, math.pi / 2)
    corner(-W / 2 + r, -H / 2 + r, math.pi)
    vs = [bm.verts.new((x, 0, z)) for x, z in pts]
    face = bm.faces.new(vs)
    bmesh.ops.triangulate(bm, faces=[face])
    # extrude for card stock thickness
    geom = bmesh.ops.extrude_face_region(bm, geom=bm.faces[:])
    for v in [g for g in geom['geom'] if isinstance(g, bmesh.types.BMVert)]:
        v.co.y += 0.008
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    uvl = bm.loops.layers.uv.new('UVMap')
    for f in bm.faces:
        for lp in f.loops:
            co = lp.vert.co
            u = co.x / W + 0.5
            if co.y > 0.004:
                u = 1 - u          # back face mirrors so text reads correctly from behind
            lp[uvl].uv = (u, co.z / H + 0.5)
    o = mesh_obj('Card', bm)
    for p in o.data.polygons:
        p.use_smooth = False
    return finish(o, 'Card', mat('Card', (1, 0.98, 0.95, 1), rough=0.8))


build_card()


# =============================================================== EXPORT
def export(path, objs):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
    bpy.ops.export_scene.gltf(filepath=path, use_selection=True, export_format='GLB',
                              export_apply=False, export_morph=True, export_morph_normal=True,
                              export_yup=True, export_texcoords=True, export_normals=True,
                              export_attributes=True, export_vertex_color='ACTIVE')
    print('wrote', path, os.path.getsize(path))


export(os.path.join(OUT, 'bag.glb'), [bag, bow, tie])
export(os.path.join(OUT, 'candy.glb'), CANDY)

# =============================================================== PREVIEW RENDER (sanity check)
if PREVIEW:
    # lay candies out in a row in front of the bag and render with Cycles
    for i, o in enumerate(CANDY):
        o.location = (-1.5 + (i % 9) * 0.37, -1.2, 0.25 + (i // 9) * 0.45)
    bow.location = (0, -0.08, 2.4)
    tie.location = (0, 0, 2.4)
    bag.data.shape_keys.key_blocks['Tied'].value = float(os.environ.get('TIED', '0'))
    cam = link(bpy.data.objects.new('cam', bpy.data.cameras.new('cam')))
    cam.location = (0.6, -6.5, 2.0)
    cam.rotation_euler = (math.radians(86), 0, math.radians(5))
    scn.camera = cam
    sun = link(bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN')))
    sun.rotation_euler = (math.radians(40), math.radians(20), math.radians(-30))
    sun.data.energy = 3
    w = bpy.data.worlds.new('w')
    w.use_nodes = True
    w.node_tree.nodes['Background'].inputs[0].default_value = (0.75, 0.7, 0.8, 1)
    scn.world = w
    scn.render.engine = 'CYCLES'
    scn.cycles.samples = 24
    scn.render.resolution_x, scn.render.resolution_y = 900, 900
    scn.render.filepath = os.path.join(OUT, 'preview.png')
    bpy.ops.render.render(write_still=True)
