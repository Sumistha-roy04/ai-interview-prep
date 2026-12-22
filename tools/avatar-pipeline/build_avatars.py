"""Convert Microsoft Rocketbox (MIT) business avatars to web GLBs with a Mixamo-style rig.

Rocketbox: https://github.com/microsoft/Microsoft-Rocketbox
Reference rig: any GLB with Mixamo bone names and axes, e.g. mpfb.glb (CC0) from the TalkingHead repo.

pip install bpy pillow numpy
python build_avatars.py <rocketbox-checkout> <reference.glb> ../../apps/web/public/avatars [name ...]
"""
import bpy, sys, os, tempfile
import numpy as np
from mathutils import Matrix, Vector
from PIL import Image, ImageEnhance

SRC, REF, OUT = sys.argv[1:4]
AVATARS = {"maya": ("Business_Female_01", "f014"), "sarah": ("Business_Female_02", "f015"),
           "nicole": ("Business_Female_03", "f016"), "jess": ("Business_Female_04", "f020")}

# Some source photos were lit warm; pull them back so skin sits under the same light.
SATURATION = {"f014": 0.8, "f015": 0.92, "f016": 0.95}

BONES = {"Hips": "Pelvis", "Spine": "Spine", "Spine1": "Spine1", "Spine2": "Spine2", "Neck": "Neck", "Head": "Head",
         "LeftEye": "LEye", "RightEye": "REye"}
FINGERS = {"Thumb": "0", "Index": "1", "Middle": "2", "Ring": "3", "Pinky": "4"}
for side, s in (("Left", "L"), ("Right", "R")):
    BONES |= {side + a: f"{s} {b}" for a, b in dict(Shoulder="Clavicle", Arm="UpperArm", ForeArm="Forearm", Hand="Hand",
              UpLeg="Thigh", Leg="Calf", Foot="Foot", ToeBase="Toe0").items()}
    for f, n in FINGERS.items():
        BONES |= {f"{side}Hand{f}{i}": f"{s} Finger{n}{'' if i == 1 else i - 1}" for i in (1, 2, 3)}
# Where each limb bone points, so the rig matches the character's own proportions.
AIM = {"Arm": "ForeArm", "ForeArm": "Hand", "Hand": "HandMiddle1", "UpLeg": "Leg", "Leg": "Foot", "Foot": "ToeBase"}
KEEP_REF = ("Hips", "Spine", "Spine1", "Spine2", "Neck", "Head", "LeftEye", "RightEye", "LeftToeBase", "RightToeBase")


VISEMES = "sil PP FF TH DD kk CH SS nn RR aa E I O U".split()


def shape_key_name(k):
    """AA_VI_05_KK -> viseme_kk, AK_25_JawOpen -> jawOpen; the other sets (AU, HB, SR) are dropped."""
    p = k.split("_")
    if p[0] == "AA": return "viseme_" + VISEMES[int(p[2])]
    if p[0] == "AK": return p[2][0].lower() + p[2][1:]


def raise_neckline(im, code, part):
    """f020's top is cut low for an interview; extend the white top up the chest."""
    if code != "f020": return im
    a = np.asarray(im).astype("f4"); h, w = a.shape[:2]
    y, x = np.mgrid[0:h, 0:w] / np.array([h, w]).reshape(2, 1, 1)
    if part == "head": m = np.clip((y - (.728 + .9 * (x - .5) ** 2)) * 160, 0, 1) * (np.abs(x - .5) < .2)
    else: m = ((y > .43) & (y < .56) & (np.abs(x - .5) < .06) & (a[..., 0] > a[..., 2] * 1.25) & (a[..., 0] > 90)).astype("f4")
    lum = a.mean(-1, keepdims=True); cloth = np.clip(150 + lum * .5, 0, 232) * np.array([.98, .985, 1])
    return Image.fromarray((a * (1 - m[..., None]) + cloth * m[..., None]).clip(0, 255).astype("u1"))


EYE = (.2625, .93, .068)  # centre and radius of the eyeball in every head texture


def eye_mask(size):
    y, x = np.mgrid[0:size, 0:size] / size
    return np.clip((EYE[2] - np.hypot(x - EYE[0], y - EYE[1])) * 90, 0, 1)


def settle_eyes(im):
    """The eyeballs have no baked shading from the lids, so tone them down and deepen the iris."""
    a = np.asarray(im).astype("f4") / 255; m = eye_mask(im.width)[..., None]
    return Image.fromarray(((a * (1 - m) + np.power(a, 1.35) * .74 * m) * 255).clip(0, 255).astype("u1"))


def textures(folder, code, tmp):
    """Rocketbox ships colour/specular/normal TGAs; glTF wants colour/normal/roughness."""
    d = {}
    for part, size in (("head", 2048), ("body", 1536)):
        tone = lambda im: ImageEnhance.Color(im).enhance(SATURATION.get(code, 1))
        load = lambda t: Image.open(f"{folder}/{code}_{part}_{t}.tga").convert("RGB").resize((size, size), Image.LANCZOS)
        color = tone(raise_neckline(load("color"), code, part))
        if part == "head": color = settle_eyes(color)
        spec = load("specular").convert("L")
        base, gain = (0.8, 0.95) if part == "head" else (0.92, 0.7)
        rough = spec.point([int(255 * max(0.28, base - gain * v / 255)) for v in range(256)]).resize((1024, 1024))
        if part == "head":  # wet eyes catch a highlight
            m = eye_mask(1024); rough = Image.fromarray((np.asarray(rough) * (1 - m) + 40 * m).astype("u1"))
        zero = Image.new("L", rough.size)
        for t, im, q in (("color", color, 88), ("normal", load("normal"), 88),
                         ("rough", Image.merge("RGB", (Image.new("L", rough.size, 255), rough, zero)), 80)):
            d[part, t] = f"{tmp}/{code}_{part}_{t}.png"; im.save(d[part, t], compress_level=1)
    for part in ("opacity", "glasses"):
        f = f"{folder}/{code}_{part}{'_opacity' if part == 'glasses' else ''}_color.tga"
        if os.path.exists(f):
            im = Image.open(f).convert("RGBA")
            if im.width > 1024: im = im.resize((1024, 1024), Image.LANCZOS)
            d[part, "color"] = f"{tmp}/{code}_{part}_color.png"; im.save(d[part, "color"], compress_level=1)
    return d


def material(m, part, tex):
    m.name = part
    m.use_nodes = True
    nt = m.node_tree; nt.nodes.clear()
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled"); out = nt.nodes.new("ShaderNodeOutputMaterial")
    nt.links.new(bsdf.outputs[0], out.inputs[0])
    bsdf.inputs["Metallic"].default_value = 0
    def img(t, data=False):
        n = nt.nodes.new("ShaderNodeTexImage"); n.image = bpy.data.images.load(tex[part, t])
        if data: n.image.colorspace_settings.name = "Non-Color"
        return n
    c = img("color"); nt.links.new(c.outputs[0], bsdf.inputs["Base Color"])
    if (part, "normal") in tex:
        nm = nt.nodes.new("ShaderNodeNormalMap"); nt.links.new(img("normal", True).outputs[0], nm.inputs["Color"])
        nt.links.new(nm.outputs[0], bsdf.inputs["Normal"])
        sep = nt.nodes.new("ShaderNodeSeparateColor"); nt.links.new(img("rough", True).outputs[0], sep.inputs[0])
        nt.links.new(sep.outputs[1], bsdf.inputs["Roughness"])
    else:
        nt.links.new(c.outputs[1], bsdf.inputs["Alpha"])
        bsdf.inputs["Roughness"].default_value = 0.95 if part == "opacity" else 0.15


GAIN = {"viseme_aa": .8, "viseme_O": .72}  # these two were sculpted for shouting


def subdivide(o):
    """One Catmull-Clark level, applied to every shape key, so silhouettes stay round up close."""
    me = o.data; me.shade_smooth()
    if me.has_custom_normals:
        bpy.context.view_layer.objects.active = o; bpy.ops.mesh.customdata_custom_splitnormals_clear()
    keys = me.shape_keys.key_blocks if me.shape_keys else []
    names = [k.name for k in keys]; shapes = []
    n = len(me.vertices)
    for k in keys:
        a = np.empty(n * 3, "f4"); k.data.foreach_get("co", a); shapes.append(a)
    if names: o.shape_key_clear()
    arm = o.modifiers["Armature"].object; o.modifiers.remove(o.modifiers["Armature"])
    m = o.modifiers.new("s", "SUBSURF"); m.levels = 1; m.boundary_smooth = "PRESERVE_CORNERS"
    def evaluate():
        e = o.evaluated_get(bpy.context.evaluated_depsgraph_get()); q = e.to_mesh()
        a = np.empty(len(q.vertices) * 3, "f4"); q.vertices.foreach_get("co", a); e.to_mesh_clear(); return a
    done = []
    for a in shapes:
        me.vertices.foreach_set("co", a); me.update(); done.append(evaluate())
    if shapes: me.vertices.foreach_set("co", shapes[0]); me.update()
    bpy.context.view_layer.objects.active = o; bpy.ops.object.modifier_apply(modifier="s")
    base = done[0] if done else None
    for name_, a in zip(names, done):
        d = (a - base).reshape(-1, 3) * GAIN.get(name_, 1); d[np.abs(d).max(1) < 4e-5] = 0  # drop sub-0.04 mm noise so it stores sparsely
        o.shape_key_add(name=name_, from_mix=False).data.foreach_set("co", (base + d.ravel()))
    o.modifiers.new("Armature", "ARMATURE").object = arm


def build(name):
    folder, code = AVATARS[name]
    bpy.ops.wm.read_factory_settings(use_empty=True)
    base = f"{SRC}/Assets/Avatars/Professions/{folder}"
    # Reference rig: only its rest orientations are used.
    bpy.ops.import_scene.gltf(filepath=REF)
    ref = next(o for o in bpy.context.scene.objects if o.type == "ARMATURE")
    ref_rot = {b.name: (ref.matrix_world @ b.matrix_local).to_3x3().normalized() for b in ref.data.bones}
    ref_parent = {b.name: b.parent.name if b.parent else None for b in ref.data.bones}
    bpy.ops.object.select_all(action="SELECT"); bpy.ops.object.delete()

    bpy.ops.import_scene.fbx(filepath=f"{base}/Export/{folder}_facial.fbx")
    old = next(o for o in bpy.context.scene.objects if o.type == "ARMATURE")
    mesh = next(o for o in bpy.context.scene.objects if o.type == "MESH")
    pos = {n: old.matrix_world @ old.data.bones["Bip01 " + b].head_local for n, b in BONES.items()}
    tail = {n: old.matrix_world @ old.data.bones["Bip01 " + b].tail_local for n, b in BONES.items()}

    # Weights: rename mapped groups, fold every helper (jaw, lids, twist) into its nearest mapped ancestor.
    inv = {"Bip01 " + b: n for n, b in BONES.items()}
    def target(b):
        while b and b.name not in inv: b = b.parent
        return inv[b.name] if b else "Hips"
    gname = {g.index: target(old.data.bones.get(g.name)) for g in mesh.vertex_groups}
    W = [{} for _ in mesh.data.vertices]
    for v in mesh.data.vertices:
        for g in v.groups:
            n = gname[g.group]; W[v.index][n] = W[v.index].get(n, 0) + g.weight
    mesh.vertex_groups.clear()
    groups = {n: mesh.vertex_groups.new(name=n) for n in BONES}
    for i, w in enumerate(W):
        top = sorted(w.items(), key=lambda x: -x[1])[:4]; s = sum(x for _, x in top) or 1
        for n, x in top:
            if x > 1e-4: groups[n].add([i], x / s, "REPLACE")

    # Bake the object transform into mesh and shape keys (Biped files are centimetres, rotated).
    M = mesh.matrix_world.copy()
    mesh.parent = None
    for m in list(mesh.modifiers): mesh.modifiers.remove(m)
    mesh.data.transform(M, shape_keys=True); mesh.matrix_world = Matrix.Identity(4)
    bpy.data.objects.remove(old)

    for c in list(mesh.data.color_attributes): mesh.data.color_attributes.remove(c)

    # New rig: Mixamo names and axes at this character's joints.
    arm = bpy.data.objects.new("Armature", bpy.data.armatures.new("Armature"))
    bpy.context.scene.collection.objects.link(arm)
    bpy.context.view_layer.objects.active = arm; bpy.ops.object.mode_set(mode="EDIT")
    for n in BONES:
        side = "Left" if n.startswith("Left") else "Right" if n.startswith("Right") else ""
        R = ref_rot[n]
        if n not in KEEP_REF:
            short = n[len(side):]
            if short in AIM: aim = pos[side + AIM[short]] - pos[n]
            elif short == "Shoulder": aim = pos[side + "Arm"] - pos[n]
            elif n[-1] in "12": aim = pos[n[:-1] + str(int(n[-1]) + 1)] - pos[n]
            else: aim = pos[n] - pos[n[:-1] + "2"]
            R = (R @ Vector((0, 1, 0))).rotation_difference(aim).to_matrix() @ R
        b = arm.data.edit_bones.new(n)
        b.head = (0, 0, 0); b.tail = (0, 0.05, 0)
        b.matrix = Matrix.Translation(pos[n]) @ R.to_4x4()
    for n in BONES:
        p = ref_parent[n]
        while p and p not in BONES: p = ref_parent[p]
        if p: arm.data.edit_bones[n].parent = arm.data.edit_bones[p]
    bpy.ops.object.mode_set(mode="OBJECT")

    mesh.parent = arm; mesh.name = "Interviewer"
    mesh.modifiers.new("Armature", "ARMATURE").object = arm

    # Shape keys: ARKit + Oculus visemes only.
    for k in list(mesh.data.shape_keys.key_blocks)[1:]:
        new = shape_key_name(k.name)
        if new and new != "viseme_sil": k.name = new
        else: mesh.shape_key_remove(k)
    with tempfile.TemporaryDirectory() as tmp:
        tex = textures(f"{base}/Textures", code, tmp)
        for m in mesh.data.materials: material(m, m.name.split(".")[0].split("_")[1], tex)
        # One mesh per material keeps morph data off the body, which never deforms with the face.
        bpy.ops.object.select_all(action="DESELECT"); mesh.select_set(True); bpy.context.view_layer.objects.active = mesh
        bpy.ops.object.mode_set(mode="EDIT"); bpy.ops.mesh.select_all(action="SELECT")
        bpy.ops.mesh.separate(type="MATERIAL"); bpy.ops.object.mode_set(mode="OBJECT")
        for o in [o for o in bpy.context.scene.objects if o.type == "MESH"]:
            if not o.data.polygons or not o.material_slots:
                bpy.data.objects.remove(o); continue
            part = o.material_slots[o.data.polygons[0].material_index].material.name
            o.name = part
            if part == "body": o.shape_key_clear()
            if part in ("body", "head"): subdivide(o)
            print(name, part, len(o.data.vertices), len(o.data.shape_keys.key_blocks) if o.data.shape_keys else 0)
        bpy.ops.export_scene.gltf(filepath=f"{OUT}/{name}.glb", export_format="GLB", export_image_format="WEBP",
            export_image_quality=86, export_animations=False, export_morph_normal=False, export_morph_tangent=False,
            export_tangents=False, export_skins=True, export_def_bones=False, export_yup=True)
    print(name, os.path.getsize(f"{OUT}/{name}.glb") // 1024, "KB")


for n in sys.argv[4:] or AVATARS: build(n)
