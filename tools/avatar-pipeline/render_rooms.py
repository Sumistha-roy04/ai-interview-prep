"""Render the interview-room backdrops with Cycles. 
The cameras must match ROOMS in apps/web/src/components/room/studio.ts.

pip install bpy
python render_rooms.py ../../apps/web/public/rooms <office|call> [samples] [scale%]
"""
import bpy, sys, math, random
from mathutils import Vector
OUT, WHICH = sys.argv[1:3]
SPP = int(sys.argv[3]) if len(sys.argv) > 3 else 96
SCALE = int(sys.argv[4]) if len(sys.argv) > 4 else 100
CAM = {"office": ((0, 1.25, 1.95), (0, 1.0, 0), 25), "call": ((0, 1.2, 1.3), (0, 1.13, 0), 25)}[WHICH]
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene; random.seed(7)
V = lambda x, y, z: Vector((x, -z, y))  # web (y up, +z to camera) -> Blender

def hexc(h):
    c = [int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return [((v + .055) / 1.055) ** 2.4 if v > .04045 else v / 12.92 for v in c] + [1]
def mat(h, rough=.6, metal=0, emit=0, noise=0, scale=20, stretch=(1, 1, 1)):
    m = bpy.data.materials.new("m"); m.use_nodes = True; nt = m.node_tree; b = nt.nodes.get("Principled BSDF")
    if b is None:
        nt.nodes.clear(); b = nt.nodes.new("ShaderNodeBsdfPrincipled"); o = nt.nodes.new("ShaderNodeOutputMaterial"); nt.links.new(b.outputs[0], o.inputs[0])
    b.inputs["Base Color"].default_value = hexc(h); b.inputs["Roughness"].default_value = rough; b.inputs["Metallic"].default_value = metal
    if emit: b.inputs["Emission Color"].default_value = hexc(h); b.inputs["Emission Strength"].default_value = emit
    if noise:
        tc = nt.nodes.new("ShaderNodeTexCoord"); mp = nt.nodes.new("ShaderNodeMapping"); n = nt.nodes.new("ShaderNodeTexNoise"); mx = nt.nodes.new("ShaderNodeMix")
        mp.inputs["Scale"].default_value = stretch; n.inputs["Scale"].default_value = scale; n.inputs["Detail"].default_value = 6
        mx.data_type = "RGBA"; c = hexc(h); mx.inputs[6].default_value = [v * (1 - noise) for v in c[:3]] + [1]; mx.inputs[7].default_value = [min(1, v * (1 + noise)) for v in c[:3]] + [1]
        nt.links.new(tc.outputs["Object"], mp.inputs[0]); nt.links.new(mp.outputs[0], n.inputs["Vector"]); nt.links.new(n.outputs[0], mx.inputs[0]); nt.links.new(mx.outputs[2], b.inputs["Base Color"])
    return m
def box(x, y, z, w, h, d, m, bevel=.004, ry=0):
    bpy.ops.mesh.primitive_cube_add(size=1, location=V(x, y, z), rotation=(0, 0, ry)); o = bpy.context.object; o.scale = (w, d, h)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if bevel: k = o.modifiers.new("b", "BEVEL"); k.width = bevel; k.segments = 2
    o.data.materials.append(m); return o
def cyl(x, y, z, r, h, m, r2=None):
    bpy.ops.mesh.primitive_cone_add(vertices=48, radius1=r, radius2=r if r2 is None else r2, depth=h, location=V(x, y, z)); o = bpy.context.object
    bpy.ops.object.shade_smooth_by_angle(); o.data.materials.append(m); return o
def sphere(x, y, z, r, m):
    bpy.ops.mesh.primitive_uv_sphere_add(radius=r, location=V(x, y, z)); bpy.ops.object.shade_smooth(); bpy.context.object.data.materials.append(m)
def area(x, y, z, tx, ty, tz, w, h, power, col="#ffffff"):
    l = bpy.data.lights.new("a", "AREA"); l.shape = "RECTANGLE"; l.size = w; l.size_y = h; l.energy = power; l.color = hexc(col)[:3]
    o = bpy.data.objects.new("a", l); o.location = V(x, y, z); o.rotation_euler = (V(tx, ty, tz) - V(x, y, z)).to_track_quat("-Z", "Y").to_euler(); sc.collection.objects.link(o)
def leafy(x, y, z, n, size, greens, spread=.35, height=.8):
    import bmesh
    me = [bpy.data.meshes.new("l") for _ in greens]; bms = [bmesh.new() for _ in greens]
    for i in range(n):
        a = random.random() * 6.28; t = random.random(); r = spread * (.25 + .75 * t) * (.6 + .4 * random.random()); hh = height * (1.05 - .75 * t * t) * (.55 + .45 * random.random())
        base = V(x, y, z); tip = V(x + math.cos(a) * r, y + hh, z + math.sin(a) * r); d = (tip - base).normalized()
        side = d.cross(Vector((0, 0, 1))).normalized(); s = size * (.7 + .6 * random.random()); droop = Vector((math.cos(a), -math.sin(a), -.35)).normalized()
        bm = bms[i % len(bms)]; prev = None
        for k in range(7):
            u = k / 6; w = math.sin(math.pi * min(1, u * .94 + .04)) * s * .28; c = tip + droop * s * u + Vector((0, 0, -.35 * s * u * u))
            row = [bm.verts.new(c - side * w), bm.verts.new(c + Vector((0, 0, -.12 * w))), bm.verts.new(c + side * w)]
            if prev: bm.faces.new((prev[0], prev[1], row[1], row[0])); bm.faces.new((prev[1], prev[2], row[2], row[1]))
            prev = row
        st = [bm.verts.new(base + side * .004), bm.verts.new(base - side * .004), bm.verts.new(tip - side * .003), bm.verts.new(tip + side * .003)]; bm.faces.new(st)
    for bm, m_, g in zip(bms, me, greens):
        bm.to_mesh(m_); o = bpy.data.objects.new("l", m_); o.data.materials.append(mat(g, .45)); sc.collection.objects.link(o)
        for p in m_.polygons: p.use_smooth = True
def books(x0, x1, y, z, cols, hmax=.27, d=.2):
    x = x0
    while x < x1 - .05:
        if random.random() < .07: x += .05 + random.random() * .08; continue
        w = .018 + random.random() * .028; h = hmax * (.72 + .28 * random.random())
        box(x + w / 2, y + h / 2, z, w * .96, h, d * (.85 + .15 * random.random()), mat(random.choice(cols), .7), .002); x += w

wood = mat("#7a5638", .5, noise=.35, scale=6, stretch=(1, 1, .12)); white = mat("#e8e4dc", .8)
if WHICH == "office":
    WZ = -2.7
    box(0, -.02, -1, 9, .04, 9, mat("#8d8478", .9, noise=.2, scale=120), 0)
    box(1.6, 1.5, WZ - .05, 5.2, 3.2, .1, mat("#dcd6cb", .85, noise=.03, scale=60), 0)
    # window wall on the left with a hazy skyline
    for x in (-3.4, -2.25, -1.03): box(x, 1.5, WZ, .06, 3.2, .1, mat("#33363a", .4, .5))
    box(-2.2, .04, WZ, 2.5, .08, .1, mat("#33363a", .4, .5))
    box(-3, 2, -14, 30, 16, .1, mat("#cfe0ee", 1, emit=2.6), 0)
    for i in range(26):
        x = -13 + i * .75 + random.random() * .4; h = .6 + random.random() * 2.6; dz = random.random() * 3
        box(x, h / 2 - .8, -12.5 + dz, .5 + random.random() * .45, h, .4, mat(random.choice(["#9fb0c0", "#8c9fb2", "#b3bfca", "#7f93a8"]), .8, emit=.55 + .3 * random.random()), 0)
    # slatted oak panel on the right
    for i in range(34): box(.98 + i * .062, 1.5, WZ + .03, .036, 3.2, .05, wood, .003)
    # credenza with things on it
    box(.75, .36, WZ + .32, 2.2, .58, .42, mat("#4a3626", .45, noise=.25, scale=5, stretch=(.15, 1, 1)), .008)
    for x in (.02, .75, 1.48): box(x, .36, WZ + .535, .71, .54, .012, wood, .003)
    books(-.2, .32, .65, WZ + .3, ["#28465e", "#d8cfbf", "#7b3b32", "#3c5c4a", "#c2a25a", "#24282e", "#e9e4da"], .26)
    cyl(1.35, .68, WZ + .32, .075, .05, mat("#b08d57", .3, .9)); cyl(1.35, .84, WZ + .32, .009, .3, mat("#b08d57", .3, .9))
    cyl(1.35, 1.07, WZ + .32, .15, .2, mat("#ffd9a0", .9, emit=5), .11)
    sphere(.55, .73, WZ + .34, .075, mat("#5d7480", .3)); cyl(.8, .72, WZ + .33, .05, .13, mat("#ded6c8", .5), .035)
    leafy(.8, .77, WZ + .33, 16, .12, ["#6d8a5a", "#87a06d"], .13, .2)
    # framed print
    box(.42, 1.52, WZ + .02, .62, .8, .03, mat("#1e2022", .4)); box(.42, 1.52, WZ + .037, .57, .75, .004, mat("#efeae0", .9), 0)
    box(.36, 1.46, WZ + .041, .26, .38, .002, mat("#b8694a", .9), 0); box(.5, 1.6, WZ + .043, .22, .28, .002, mat("#2f5164", .9), 0)
    # tall plant by the window
    cyl(-.86, .2, WZ + .62, .15, .4, mat("#c9c2b6", .8), .19); leafy(-.86, .4, WZ + .62, 60, .34, ["#3f6b3c", "#2f5631", "#55803f"], .42, 1.15)
    area(-2.3, 1.7, WZ + .2, .4, 1, 0, 2.2, 2.6, 85, "#eaf3ff"); area(.6, 2.95, -.8, .6, 0, -1.4, 2.4, 1.6, 42, "#fff1dc")
    FOC, F = 1.95, 1.1
else:
    WZ = -1.75
    box(0, -.02, -1, 9, .04, 9, mat("#6f5a48", .7), 0)
    box(0, 1.5, WZ - .05, 8, 3.2, .1, mat("#5c6f6c", .85, noise=.04, scale=50), 0)
    # bookcase on the right
    cols = ["#28465e", "#d8cfbf", "#7b3b32", "#3c5c4a", "#c2a25a", "#24282e", "#e9e4da", "#8a5a3c"]
    for x in (.28, 1.32): box(x, 1.2, WZ + .17, .035, 2.4, .3, wood)
    for i, y in enumerate((.42, .8, 1.18, 1.56, 1.94)):
        box(.8, y, WZ + .17, 1.02, .03, .3, wood)
        books(.32, [1.28, .95, .74, 1.28, 1.1][i], y + .015, WZ + .17, cols, .28)
    cyl(1.0, 1.27, WZ + .18, .05, .15, mat("#d9d0c0", .5), .035); leafy(1.0, 1.34, WZ + .18, 26, .13, ["#4d7a45", "#6b9557"], .14, .17)
    # lamp and a print on the left
    box(-.95, .4, WZ + .25, .8, .8, .4, mat("#4a3626", .5, noise=.2, scale=5)); cyl(-.78, .83, WZ + .25, .07, .05, mat("#b08d57", .3, .9)); cyl(-.78, .95, WZ + .25, .008, .24, mat("#b08d57", .3, .9))
    cyl(-.78, 1.13, WZ + .25, .14, .2, mat("#ffd9a0", .9, emit=4.5), .1)
    box(-.35, 1.4, WZ + .02, .4, .52, .03, mat("#d9c7a4", .4)); box(-.35, 1.4, WZ + .037, .35, .47, .004, mat("#f1ece2", .9), 0); box(-.35, 1.36, WZ + .041, .2, .24, .002, mat("#c08457", .9), 0)
    area(-2.2, 2.0, .4, .2, 1.1, -1.4, 1.4, 1.6, 34, "#eaf3ff"); area(.5, 2.7, -.4, .4, .6, -1.6, 1.6, 1, 13, "#ffe9cf")
    FOC, F = 1.3, 1.4

w = bpy.data.worlds.new("w"); sc.world = w; w.use_nodes = True
bg = w.node_tree.nodes.get("Background") or w.node_tree.nodes.new("ShaderNodeBackground"); bg.inputs[0].default_value = hexc("#dfe6ee"); bg.inputs[1].default_value = .22
c = bpy.data.cameras.new("c"); co = bpy.data.objects.new("c", c); sc.collection.objects.link(co); sc.camera = co
co.location = V(*CAM[0]); co.rotation_euler = (V(*CAM[1]) - V(*CAM[0])).to_track_quat("-Z", "Y").to_euler()
c.sensor_fit = "VERTICAL"; c.angle = math.radians(CAM[2]); c.dof.use_dof = True; c.dof.focus_distance = FOC; c.dof.aperture_fstop = F
sc.render.engine = "CYCLES"; sc.cycles.samples = SPP; sc.cycles.use_denoising = True; sc.cycles.max_bounces = 6
sc.render.resolution_x, sc.render.resolution_y, sc.render.resolution_percentage = 1920, 1080, SCALE
sc.view_settings.view_transform = "AgX"; sc.view_settings.look = "AgX - Medium High Contrast"; sc.view_settings.exposure = .35
sc.render.image_settings.file_format = "WEBP"; sc.render.image_settings.quality = 88
sc.render.filepath = f"{OUT}/{WHICH}.webp"; bpy.ops.render.render(write_still=True)
