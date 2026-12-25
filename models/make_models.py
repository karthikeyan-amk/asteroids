"""Builds the game's models in Blender and exports them to public/models.

Run it with `npm run models`. The ship is not made here: it is drawn in ship_finished.blend, and
`npm run ship` exports it.

Each model is also saved as a .blend file in models/generated, to open and look around in.

The nose points along +Y and up is +Z. Three.js turns that into -Z and +Y.
"""
import math
import os

import bmesh
import bpy
from mathutils import Matrix, Vector, noise

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "..", "public", "models")
BLENDS = os.path.join(HERE, "generated")
os.makedirs(OUT, exist_ok=True)
os.makedirs(BLENDS, exist_ok=True)


def fresh():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def material(name, color, metal=0.0, rough=0.5, glow=0.0):
    """A Principled BSDF material, the only kind that exports."""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    b.inputs["Base Color"].default_value = (*color, 1)
    b.inputs["Metallic"].default_value = metal
    b.inputs["Roughness"].default_value = rough
    if glow:
        b.inputs["Emission Color"].default_value = (*color, 1)
        b.inputs["Emission Strength"].default_value = glow
    return m


def add(name, bm, mat, bevel=0.0, smooth=False):
    """Turns a bmesh into an object in the scene."""
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(ob)
    me.materials.append(mat)
    for p in me.polygons:
        p.use_smooth = smooth
    if bevel:
        mod = ob.modifiers.new("Bevel", "BEVEL")
        mod.width = bevel
        mod.segments = 2
        mod.limit_method = "ANGLE"
    return ob


def loft(sections, sides=8, turn=0.0, power=1.0):
    """Skins a tube along Y. Each section is (y, half width, half height, z)."""
    bm = bmesh.new()
    rings = []
    for y, w, h, z in sections:
        ring = []
        for i in range(sides):
            a = 2 * math.pi * i / sides + turn
            c, s = math.cos(a), math.sin(a)
            # A power below 1 makes the section boxier.
            x = math.copysign(abs(c) ** power, c) * w
            v = math.copysign(abs(s) ** power, s) * h
            ring.append(bm.verts.new((x, y, z + v)))
        rings.append(ring)
    for a, b in zip(rings, rings[1:]):
        for i in range(sides):
            j = (i + 1) % sides
            bm.faces.new((a[i], a[j], b[j], b[i]))
    bm.faces.new(rings[0])
    bm.faces.new(rings[-1])
    return bm


def plate(points, thick, tip=0.35, lean=0.0):
    """A wing: root front, tip front, tip back, root back as (x, y), thinner at the tip."""
    bm = bmesh.new()
    root = min(abs(p[0]) for p in points)
    far = max(abs(p[0]) for p in points)
    top, bottom = [], []
    for x, y in points:
        k = (abs(x) - root) / (far - root)
        half = thick * (1 - k * (1 - tip)) / 2
        z = lean * k
        top.append(bm.verts.new((x, y, z + half)))
        bottom.append(bm.verts.new((x, y, z - half)))
    n = len(points)
    bm.faces.new(top)
    bm.faces.new(bottom)
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((top[i], top[j], bottom[j], bottom[i]))
    return bm


def lathe(profile, sides=32):
    """Spins (radius, z) points round Z."""
    bm = bmesh.new()
    rings = []
    for r, z in profile:
        if r == 0:
            rings.append([bm.verts.new((0, 0, z))])
        else:
            rings.append([bm.verts.new((r * math.cos(2 * math.pi * i / sides), r * math.sin(2 * math.pi * i / sides), z)) for i in range(sides)])
    for a, b in zip(rings, rings[1:]):
        for i in range(sides):
            j = (i + 1) % sides
            face = [a[i % len(a)], a[j % len(a)], b[j % len(b)], b[i % len(b)]]
            bm.faces.new(list(dict.fromkeys(face)))
    return bm


def marker(name, at):
    """An empty that tells the game where flames and shots start."""
    e = bpy.data.objects.new(name, None)
    e.location = at
    e.empty_display_size = 0.15
    bpy.context.collection.objects.link(e)


def join_still():
    """Joins the parts that never move, one object for each material, so they are quick to draw.
    The overhead display stays apart, because phones have no room for it."""
    groups = {}
    for ob in list(bpy.context.scene.objects):
        if ob.type == "MESH" and ob.parent is None:
            groups.setdefault((ob.data.materials[0].name, ob.name.startswith("over_")), []).append(ob)
    for obs in groups.values():
        bpy.ops.object.select_all(action="DESELECT")
        for ob in obs:
            ob.select_set(True)
        bpy.context.view_layer.objects.active = obs[0]
        # Bevels have to be real before joining.
        bpy.ops.object.convert(target="MESH")
        if len(obs) > 1:
            bpy.ops.object.join()


def export(name):
    tris = 0
    graph = bpy.context.evaluated_depsgraph_get()
    for ob in bpy.context.scene.objects:
        if ob.type == "MESH":
            me = ob.evaluated_get(graph).to_mesh()
            tris += sum(len(p.vertices) - 2 for p in me.polygons)
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(BLENDS, name + ".blend"), compress=True)
    bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, name + ".glb"), export_format="GLB", export_apply=True)
    print("MODEL", name, tris, "triangles")


def asteroid(index):
    fresh()
    seed = Vector((index * 17.3 + 4.1, index * 5.7, index * 9.1))
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=6, radius=1)
    stretch = [(1.0, 0.86, 0.92), (1.05, 0.78, 0.84), (0.92, 1.0, 0.8), (1.08, 0.9, 0.72)][index]
    craters = []
    for i in range(16):
        d = Vector((noise.cell(seed + Vector((i, 0, 0.5))) - 0.5, noise.cell(seed + Vector((0.5, i, 7))) - 0.5, noise.cell(seed + Vector((3, 0.5, i))) - 0.5))
        if d.length < 0.05:
            d = Vector((1, i, 0.3))
        craters.append((d.normalized(), (0.4 if i < 3 else 0.12) + 0.26 * abs(noise.noise(seed + Vector((i * 3.1, 0.4, 0.2))))))
    for v in bm.verts:
        d = v.co.normalized()
        r = 1 + 0.34 * noise.noise(d * 1.25 + seed) + 0.17 * noise.noise(d * 2.9 + seed) + 0.07 * noise.noise(d * 7 + seed) + 0.03 * noise.noise(d * 16 + seed)
        for at, size in craters:
            k = (d - at).length / size
            # A bowl with a raised rim.
            if k < 1:
                r -= 0.17 * size / 0.35 * (1 - k * k)
            elif k < 1.35:
                r += 0.045 * (1 - abs(k - 1.12) / 0.24)
        v.co = Vector((d.x * stretch[0], d.y * stretch[1], d.z * stretch[2])) * r
    # The size the rules use is the average radius.
    mean = sum(v.co.length for v in bm.verts) / len(bm.verts)
    bmesh.ops.scale(bm, vec=(1 / mean,) * 3, verts=bm.verts)
    color = [(0.2, 0.17, 0.16), (0.15, 0.165, 0.2), (0.24, 0.17, 0.12), (0.17, 0.16, 0.15)][index]
    ob = add("asteroid", bm, material("rock", color, 0.05, 0.95), 0, True)
    mod = ob.modifiers.new("Decimate", "DECIMATE")
    mod.ratio = 0.3
    export("asteroid_%d" % index)


def pod():
    fresh()
    white = material("shell", (0.85, 0.87, 0.9), 0.3, 0.4)
    orange = material("stripe", (0.95, 0.3, 0.05), 0.1, 0.45)
    dark = material("dark", (0.06, 0.07, 0.1), 0.7, 0.4)
    window = material("window", (0.45, 0.9, 1.0), 0, 0.2, 2.0)
    glow = material("engine_glow", (1.0, 0.55, 0.15), 0, 0.5, 5)
    add("shell", loft([(-0.42, 0.2, 0.2, 0), (-0.3, 0.3, 0.3, 0), (0.18, 0.3, 0.3, 0), (0.36, 0.24, 0.24, 0), (0.48, 0.12, 0.12, 0), (0.52, 0.03, 0.03, 0)], 16), white, 0, True)
    add("stripe", loft([(-0.12, 0.308, 0.308, 0), (0.0, 0.308, 0.308, 0)], 16), orange)
    for a in (0, 1, 2, 3):
        rot = Matrix.Rotation(a * math.pi / 2 + math.pi / 4, 4, "Y")
        fin = add("fin", plate([(0.25, -0.05), (0.52, -0.38), (0.52, -0.5), (0.25, -0.36)], 0.05, 0.6), orange, 0.006)
        fin.matrix_world = rot
    ring = lathe([(0.0, 0.0), (0.13, 0.0), (0.13, 0.03), (0.0, 0.05)], 20)
    add("window", ring, window).location = (0, 0.14, 0.275)
    add("nozzle", loft([(-0.55, 0.17, 0.17, 0), (-0.4, 0.1, 0.1, 0)], 12), dark)
    add("engine_core", loft([(-0.556, 0.13, 0.13, 0), (-0.54, 0.13, 0.13, 0)], 12), glow)
    marker("engine", (0, -0.56, 0))
    export("pod")


def saucer():
    fresh()
    metal = material("metal", (0.5, 0.42, 0.5), 0.85, 0.28)
    dark = material("dark", (0.07, 0.05, 0.09), 0.8, 0.4)
    glass = material("dome", (0.9, 0.12, 0.4), 0.1, 0.1, 0.7)
    light = material("light", (1.0, 0.25, 0.5), 0, 0.5, 6)
    add("disc", lathe([(0, -0.2), (0.35, -0.2), (0.62, -0.13), (1.0, -0.01), (1.0, 0.03), (0.62, 0.13), (0.4, 0.19), (0, 0.19)], 40), metal, 0.008)
    add("band", lathe([(0.96, -0.045), (1.03, -0.02), (1.03, 0.04), (0.96, 0.065)], 40), dark)
    add("belly", lathe([(0, -0.27), (0.18, -0.26), (0.26, -0.19), (0, -0.19)], 24), light)
    add("dome", lathe([(0.4, 0.18), (0.38, 0.28), (0.3, 0.39), (0.17, 0.46), (0, 0.48)], 28), glass, 0, True)
    for i in range(10):
        a = 2 * math.pi * i / 10
        bm = bmesh.new()
        bmesh.ops.create_icosphere(bm, subdivisions=1, radius=0.05)
        add("lamp", bm, light).location = (0.8 * math.cos(a), 0.8 * math.sin(a), 0.085)
    export("saucer")


def torus(radius, tube, sides=40, around=8):
    """A ring that faces along Y, towards the player."""
    bm = bmesh.new()
    rings = []
    for i in range(sides):
        a = 2 * math.pi * i / sides
        rings.append([bm.verts.new(((radius + tube * math.cos(b)) * math.cos(a), tube * math.sin(b), (radius + tube * math.cos(b)) * math.sin(a)))
                      for b in (2 * math.pi * k / around for k in range(around))])
    for i in range(sides):
        for k in range(around):
            m = (k + 1) % around
            n = (i + 1) % sides
            bm.faces.new((rings[i][k], rings[i][m], rings[n][m], rings[n][k]))
    return bm


def bar(a, b, width=0.09):
    """A thin box between two (x, z) points."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    d = Vector((b[0] - a[0], 0, b[1] - a[1]))
    place = Matrix.Translation(((a[0] + b[0]) / 2, 0, (a[1] + b[1]) / 2)) @ d.to_track_quat("X", "Z").to_matrix().to_4x4()
    bmesh.ops.transform(bm, matrix=place @ Matrix.Diagonal((d.length + width * 0.6, width, width, 1)), verts=bm.verts)
    return bm


def rings():
    """The four power-ups, each a ring with the mark it had in the first game."""
    fresh()
    looks = {
        "shield": ((0.2, 0.92, 0.85), []),
        "triple": ((1.0, 0.85, 0.3), [((0, -0.4), (x, 0.4)) for x in (-0.38, 0, 0.38)]),
        "rapid": ((1.0, 0.42, 0.1), [((x, z), (0, z + 0.32)) for z in (-0.38, 0.02) for x in (-0.36, 0.36)]),
        "nova": ((0.9, 0.93, 1.0), [((-0.45 * math.cos(a), -0.45 * math.sin(a)), (0.45 * math.cos(a), 0.45 * math.sin(a))) for a in (0, math.pi / 4, math.pi / 2, math.pi * 3 / 4)]),
    }
    for name, (color, bars) in looks.items():
        glow = material(name, color, 0.4, 0.3, 0.75)
        root = bpy.data.objects.new("power_" + name, None)
        bpy.context.collection.objects.link(root)
        parts = [add(name + "_ring", torus(1, 0.09), glow, 0, True)]
        if name == "shield":
            parts.append(add("shield_mark", torus(0.42, 0.07, 28), glow, 0, True))
        parts += [add(name + "_mark", bar(a, b), glow) for a, b in bars]
        for p in parts:
            p.parent = root
    export("powers")


def crystal():
    """Fuel: a cluster of six-sided crystals."""
    fresh()
    gem = material("gem", (0.1, 0.95, 0.35), 0.1, 0.12, 0.9)
    for turn, lean, size in ((0, 0, 1.0), (0.4, 0.55, 0.62), (2.5, 0.6, 0.55), (4.4, 0.5, 0.68)):
        ob = add("gem", lathe([(0, -0.55), (0.2, -0.3), (0.25, 0.3), (0, 0.75)], 6), gem)
        ob.matrix_world = Matrix.Rotation(turn, 4, "Z") @ Matrix.Rotation(lean, 4, "X") @ Matrix.Scale(size, 4)
    export("crystal")


def tube(points, radius, sides=8):
    """A pipe through the points."""
    bm = bmesh.new()
    pts = [Vector(p) for p in points]
    rings = []
    for i, p in enumerate(pts):
        d = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized()
        side = d.cross(Vector((0, 1, 0.01))).normalized()
        up = side.cross(d)
        rings.append([bm.verts.new(p + radius * (math.cos(a) * side + math.sin(a) * up)) for a in (2 * math.pi * k / sides for k in range(sides))])
    for a, b in zip(rings, rings[1:]):
        for i in range(sides):
            j = (i + 1) % sides
            bm.faces.new((a[i], a[j], b[j], b[i]))
    bm.faces.new(rings[0])
    bm.faces.new(rings[-1])
    return bm


def box(size, at=(0, 0, 0)):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    bmesh.ops.transform(bm, matrix=Matrix.Translation(at) @ Matrix.Diagonal((*size, 1)), verts=bm.verts)
    return bm


def cockpit():
    """The inside of the ship. The pilot's eyes are at the origin, looking along +Y."""
    fresh()
    panel = material("panel", (0.045, 0.052, 0.065), 0.2, 0.7)
    frame = material("frame", (0.16, 0.18, 0.21), 0.6, 0.45)
    pad = material("pad", (0.018, 0.02, 0.026), 0.0, 0.9)
    trim = material("trim", (0.85, 0.16, 0.03), 0.25, 0.4)
    lamps = [material("lamp_" + n, c, 0, 0.5, 1.4) for n, c in (("teal", (0.1, 0.8, 0.7)), ("amber", (1.0, 0.5, 0.08)), ("red", (0.9, 0.08, 0.04)))]
    status = material("status", (0.1, 0.8, 0.7), 0, 0.5, 1.6)

    # The dashboard, with a hood that shades three screens.
    tilt = math.radians(55)
    dash = Matrix.Translation((0, 0.86, -0.47)) @ Matrix.Rotation(tilt, 4, "X")
    add("dash", box((1.7, 0.42, 0.06), (0, -0.07, -0.05)), panel, 0.012).matrix_world = dash
    add("hood", box((1.72, 0.2, 0.05), (0, 1.02, -0.375)), pad, 0.02)
    add("hood_edge", box((1.72, 0.03, 0.035), (0, 0.925, -0.372)), frame, 0.008)
    add("status_strip", box((0.5, 0.008, 0.008), (0, 0.908, -0.366)), status)
    for name, x, wide, turn in (("left", -0.41, 0.32, 14), ("middle", 0, 0.42, 0), ("right", 0.41, 0.32, -14)):
        # Leans back to face the pilot, and the side ones turn inwards.
        place = Matrix.Translation((x, 0.86 - abs(x) * 0.09, -0.468)) @ Matrix.Rotation(math.radians(turn), 4, "Z") @ Matrix.Rotation(tilt, 4, "X")
        add("bezel", box((wide + 0.035, 0.225, 0.03), (0, 0, -0.012)), frame, 0.008).matrix_world = place
        e = bpy.data.objects.new("screen_" + name, None)
        e.empty_display_size = 0.1
        bpy.context.collection.objects.link(e)
        e.matrix_world = place @ Matrix.Translation((0, 0, 0.006))
        for i in range(5):
            key = add("key", box((0.026, 0.014, 0.012), ((i - 2) * wide / 5.4, -0.135, -0.012)), lamps[(i * 2 + len(name)) % 3] if i % 2 else frame, 0.003)
            key.matrix_world = place

    for s in (-1, 1):
        # Consoles beside the seat, walls under the sill, and the sill itself.
        add("console", box((0.3, 1.3, 0.2), (s * 0.72, 0.3, -0.72)), panel, 0.015)
        add("wall", box((0.05, 1.9, 0.5), (s * 0.9, 0.3, -0.56)), panel, 0.01)
        add("sill", tube([(s * 0.86, 1.1, -0.36), (s * 0.88, 0.6, -0.33), (s * 0.88, -0.6, -0.3)], 0.045), frame, 0, True)
        add("sill_trim", tube([(s * 0.835, 1.0, -0.31), (s * 0.85, 0.6, -0.285), (s * 0.85, -0.6, -0.255)], 0.009), trim, 0, True)
        # The windscreen's side posts lean back into the arch.
        add("post", tube([(s * 0.6, 1.08, -0.37), (s * 0.57, 0.9, 0.0), (s * 0.5, 0.665, 0.39)], 0.017), frame, 0, True)
        for i in range(8):
            add("switch", box((0.03, 0.03, 0.02), (s * (0.66 + 0.07 * (i % 2)), 0.42 + 0.06 * (i // 2), -0.612)), lamps[i % 3] if i % 3 != 1 else frame, 0.004)
    # The arch of the canopy, thick at its feet.
    arch = [(0.86 * math.cos(a), 0.86 - 0.24 * math.sin(a), -0.36 + 0.92 * math.sin(a)) for a in (math.pi * i / 24 for i in range(25))]
    add("arch", tube(arch, 0.036, 10), frame, 0, True)
    add("arch_seal", tube([(x * 0.955, y - 0.02, -0.36 + (z + 0.36) * 0.955) for x, y, z in arch], 0.01, 6), pad, 0, True)
    add("roof_bar", tube([(0, 0.62, 0.56), (0, 0.1, 0.62), (0, -0.6, 0.6)], 0.03), frame, 0, True)
    for x in (-0.13, 0.13):
        add("bolt", box((0.03, 0.02, 0.02), (x, 0.59, 0.53)), trim, 0.004)

    # Two round dials at each end of the dashboard.
    steel = material("steel", (0.42, 0.44, 0.47), 0.85, 0.35)
    label = material("label", (0.62, 0.6, 0.52), 0.0, 0.8)
    for name, s in (("left", -1), ("right", 1)):
        place = Matrix.Translation((s * 0.685, 0.8, -0.462)) @ Matrix.Rotation(math.radians(-s * 20), 4, "Z") @ Matrix.Rotation(tilt, 4, "X")
        add("dial_plate", box((0.15, 0.27, 0.02), (0, 0, -0.016)), frame, 0.008).matrix_world = place
        e = bpy.data.objects.new("dials_" + name, None)
        e.empty_display_size = 0.1
        bpy.context.collection.objects.link(e)
        e.matrix_world = place @ Matrix.Translation((0, 0, -0.004))
        for y in (-0.062, 0.062):
            ring = add("dial_ring", torus(0.056, 0.0065, 32, 8), steel, 0, True)
            ring.matrix_world = place @ Matrix.Translation((0, y, 0)) @ Matrix.Rotation(math.pi / 2, 4, "X")
        for x, y in ((-0.065, -0.125), (0.065, -0.125), (-0.065, 0.125), (0.065, 0.125)):
            add("screw", box((0.01, 0.01, 0.006), (x, y, -0.004)), steel, 0.002).matrix_world = place

    # Below the screens: toggles with guards, and knobs.
    for i in range(14):
        x = (i - 6.5) * 0.088
        row = dash @ Matrix.Translation((x, -0.205, -0.018))
        if i % 4 == 3:
            add("knob", loft([(0, 0.017, 0.017, 0), (0.016, 0.014, 0.014, 0), (0.02, 0.011, 0.011, 0)], 16), steel, 0, True).matrix_world = row @ Matrix.Rotation(math.pi / 2, 4, "X")
        else:
            add("toggle_base", box((0.024, 0.024, 0.006)), steel, 0.002).matrix_world = row
            up = Matrix.Rotation(math.radians(24 if i % 3 else -24), 4, "X")
            add("toggle", box((0.007, 0.007, 0.03), (0, 0, 0.014)), steel, 0.002).matrix_world = row @ up
            if i % 5 == 0:
                for g in (-1, 1):
                    add("guard", box((0.004, 0.03, 0.024), (g * 0.018, 0, 0.01)), trim, 0.001).matrix_world = row
        add("label", box((0.03, 0.006, 0.002), (0, 0.024, 0)), label).matrix_world = row

    # Air vents and stitching on the hood, and the glass that the target is shown on.
    for s in (-1, 1):
        for i in range(6):
            add("vent", box((0.2, 0.006, 0.008), (s * 0.56, 0.955 + i * 0.022, -0.348)), frame, 0.002)
    for i in range(44):
        add("stitch", box((0.018, 0.003, 0.003), ((i - 21.5) * 0.038, 0.944, -0.35)), label)
    glass = Matrix.Translation((0, 1.0, -0.235)) @ Matrix.Rotation(math.radians(72), 4, "X")
    e = bpy.data.objects.new("glass", None)
    bpy.context.collection.objects.link(e)
    e.matrix_world = glass
    for s in (-1, 1):
        add("glass_post", box((0.008, 0.2, 0.012), (s * 0.2, -0.01, 0)), frame, 0.002).matrix_world = glass
    add("glass_foot", box((0.42, 0.012, 0.03), (0, -0.108, 0)), frame, 0.004).matrix_world = glass

    for s in (-1, 1):
        # Rivets along the posts and the sill, a grab handle, and hoses into the console.
        for i in range(9):
            t = i / 8
            add("rivet", box((0.011, 0.011, 0.011), (s * (0.845 + 0.005 * t), 1.0 - 0.75 * t, -0.345 + 0.03 * t)), steel, 0.004)
        for i in range(6):
            t = i / 5
            add("rivet", box((0.009, 0.009, 0.009), (s * (0.578 - 0.075 * t), 0.95 - 0.27 * t, -0.13 + 0.5 * t)), steel, 0.003)
        add("handle", tube([(s * 0.79, 0.73, 0.03), (s * 0.73, 0.69, 0.05), (s * 0.68, 0.66, 0.2), (s * 0.7, 0.68, 0.3)], 0.013), pad, 0, True)
        for i, m in enumerate((pad, trim, pad)):
            z = -0.4 - i * 0.032
            add("hose", tube([(s * 0.865, 1.05, z), (s * 0.855, 0.8, z - 0.02), (s * 0.86, 0.5, z), (s * 0.84, 0.2, z - 0.12)], 0.012), m, 0, True)
        for y in (0.9, 0.62):
            add("clip", box((0.02, 0.022, 0.12), (s * 0.862, y, -0.445)), steel, 0.003)
    # Strips of light run round the canopy, under the hood and along the sills. The game turns them red in danger.
    add("arch_light", tube([(x * 0.93, y - 0.045, -0.36 + (z + 0.36) * 0.93) for x, y, z in arch], 0.0045, 6), status, 0, True)
    for s in (-1, 1):
        add("hood_light", box((0.5, 0.005, 0.005), (s * 0.56, 0.908, -0.366)), status)
        add("sill_light", tube([(s * 0.822, 1.0, -0.335), (s * 0.835, 0.6, -0.31), (s * 0.835, -0.6, -0.28)], 0.004, 6), status, 0, True)
        # A projector for each hologram, on the hood.
        for r, h, m in ((0.055, 0.012, frame), (0.043, 0.016, status), (0.036, 0.019, pad)):
            add("projector", loft([(0, r, r, 0), (h, r * 0.94, r * 0.94, 0)], 24), m, 0, True).matrix_world = Matrix.Translation((s * 0.36, 1.0, -0.352)) @ Matrix.Rotation(math.pi / 2, 4, "X")
    # Lights along the top of the arch.
    for i in range(7):
        a = math.pi * (0.5 + (i - 3) * 0.045)
        add("arch_lamp", box((0.014, 0.008, 0.007), (0.815 * math.cos(a), 0.83 - 0.24 * math.sin(a), -0.36 + 0.872 * math.sin(a))), lamps[(0, 1, 0, 2, 0, 1, 0)[i]], 0.003)

    # A small display hung from the arch, for the guns and the shield.
    place = Matrix.Translation((-0.3, 0.67, 0.335)) @ Matrix.Rotation(math.radians(12), 4, "Z") @ Matrix.Rotation(math.radians(106), 4, "X")
    add("over_case", box((0.25, 0.115, 0.022), (0, 0, -0.013)), frame, 0.008).matrix_world = place
    add("over_light", box((0.2, 0.004, 0.004), (0, -0.062, -0.004)), status).matrix_world = place
    for x in (-0.07, 0.07):
        add("over_arm", tube([(-0.3 + x, 0.675, 0.38), (-0.3 + x, 0.66, 0.44), (-0.3 + x * 1.05, 0.64, 0.5)], 0.007), steel, 0, True)
    e = bpy.data.objects.new("screen_over", None)
    bpy.context.collection.objects.link(e)
    e.matrix_world = place

    # The stick and the throttle pivot at their feet, so the game can move them.
    for name, x in (("stick", 0.62), ("throttle", -0.62)):
        root = bpy.data.objects.new(name, None)
        bpy.context.collection.objects.link(root)
        parts = [add(name + "_boot", loft([(0, 0.055, 0.055, 0), (0.03, 0.04, 0.04, 0), (0.06, 0.02, 0.02, 0)], 14), pad, 0, True)]
        if name == "stick":
            parts += [add("stick_shaft", loft([(0.04, 0.014, 0.014, 0), (0.1, 0.014, 0.014, 0)], 10), frame, 0, True),
                      add("stick_grip", loft([(0.08, 0.022, 0.026, 0), (0.12, 0.027, 0.033, 0), (0.17, 0.023, 0.028, 0), (0.22, 0.028, 0.034, 0.004), (0.245, 0.02, 0.026, 0.008)], 14), pad, 0, True),
                      add("stick_button", loft([(0.24, 0.01, 0.01, 0.006), (0.254, 0.009, 0.009, 0.006)], 10), lamps[2], 0, True)]
        else:
            parts += [add("throttle_arm", loft([(0.04, 0.012, 0.02, 0), (0.15, 0.012, 0.02, 0)], 8), frame, 0.003),
                      add("throttle_grip", box((0.09, 0.045, 0.055), (0, 0.16, 0)), pad, 0.012),
                      add("throttle_mark", box((0.092, 0.01, 0.02), (0, 0.17, 0)), trim, 0.002)]
        # They were made lying along Y, so stand them up.
        for part in parts:
            part.parent = root
            part.rotation_euler = (math.pi / 2, 0, 0)
        root.location = (x, 0.68, -0.62)
    join_still()
    export("cockpit")


if __name__ == "__main__":
    cockpit()
    for i in range(4):
        asteroid(i)
    crystal()
    pod()
    saucer()
    rings()
