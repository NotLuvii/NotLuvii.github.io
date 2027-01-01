"""The lap's car, from "2004 Ferrari F2004" by Dave Love SketchFab (CC BY 4.0, see the README's credits).

    blender --background --factory-startup --python art/car.py -- <scene.gltf> <car.glb> <car-light.glb> <shadow.png>

The licence covers the model, not the marks on it, so every texture goes (they carry the sponsors), and so
do the decals' meshes: the site paints the car itself, by material name. The body is cut along its panel
lines into parts that can come apart; each part is a node named after itself, and each wheel turns about
its own hub. How much sky each point sees is baked into the vertex colours; the light that reaches it from each
side of a room, path traced, into two more attributes (src/lap/set/lit.ts); and the car's soft shadow on the ground
into a picture. The light car, for the low quality tier, has fewer faces. Out comes a car 4.55 m long, standing on y = 0 with its nose towards +z.
"""
import math
import os
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector

SRC, OUT, LIGHT, SHADOW = sys.argv[sys.argv.index("--") + 1 :][:4]
SCALE = 4.545 / 22.45
FRONT, REAR = -14.2, 1.1  # the axles, along the source's y (its nose points to -y)

# What the site paints each source material as. None: thrown away (sponsor decals, a track map on a screen).
KIND = {
    "Meshpart16Mtl.001": "paint", "Meshpart15Mtl.001": "paint", "Meshpart21Mtl.001": "paint", "Meshpart29Mtl.001": "paint",
    "Meshpart33Mtl.001": "paint", "Meshpart11Mtl.001": "mirror", "Meshpart36Mtl.001": None, "Meshpart28Mtl.001": None,
    "Meshpart18Mtl.001": None, "Meshpart25Mtl.001": "lamp", "Meshpart20Mtl.001": "belt", "Meshpart19Mtl.001": "mirror",
}
WHEEL = {"Sidelrside01Mtl": "tyre", "Treadlrtread01Mtl": "tread", "Rimlfsub01Mtl": "rim", "Disclf0021Mtl": "disc", "2krrcala1Mtl": "metal"}
# How many of its faces each source mesh keeps.
KEEP = {"rim": 0.55, "belt": 0.4}
KEEP_SOURCE = {"Meshpart70Mtl.001": 0.1, "Meshpart68Mtl.001": 0.15, "Meshpart67Mtl.001": 0.25, "Meshpart62Mtl.001": 0.3, "Meshpart25Mtl.001": 0.1, "Meshpart1Mtl.001": 0.55,
    "Meshpart65Mtl.001": 0.25, "Meshpart66Mtl.001": 0.25, "Meshpart34Mtl.001": 0.6, "Meshpart22Mtl.001": 0.6}

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=SRC)
scene = bpy.context.scene


def select(*objects):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objects:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]


meshes = [o for o in bpy.data.objects if o.type == "MESH"]
for o in meshes:
    world = o.matrix_world.copy()
    o.parent = None
    o.data = o.data.copy()
    o.data.transform(world)
    o.matrix_world = Matrix.Identity(4)
    if world.determinant() < 0:
        o.data.flip_normals()


def decimate(o, ratio):
    """Fewer faces. The source splits its vertices at every seam, so they are joined first: pieces would part."""
    bm = bmesh.new()
    bm.from_mesh(o.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4)
    bm.to_mesh(o.data)
    bm.free()
    select(o)
    m = o.modifiers.new("d", "DECIMATE")
    m.ratio = ratio
    bpy.ops.object.modifier_apply(modifier=m.name)


def tyre(name, hub, width, radius, bore):
    """A grooved tyre round `hub`, turned from its profile: smooth where the source's breaks up when simplified."""
    w = width / 2
    groove, depth = 0.012 / SCALE, 0.007 / SCALE
    half = [(w * 0.86, bore), (w * 0.97, bore + (radius - bore) * 0.12), (w, bore + (radius - bore) * 0.45), (w * 0.97, bore + (radius - bore) * 0.78), (w * 0.9, radius * 0.965), (w * 0.8, radius * 0.993)]
    tread = []
    for x in (0.6, 0.2, -0.2, -0.6):
        c = w * x
        tread += [(c + groove, radius), (c + groove * 0.6, radius - depth), (c - groove * 0.6, radius - depth), (c - groove, radius)]
    profile = half + tread + [(-x, r) for x, r in reversed(half)]
    n = 72
    verts = [(hub.x + x, hub.y + r * math.cos(2 * math.pi * i / n), hub.z + r * math.sin(2 * math.pi * i / n)) for i in range(n) for x, r in profile]
    k = len(profile)
    faces = [(i * k + j, i * k + j + 1, ((i + 1) % n) * k + j + 1, ((i + 1) % n) * k + j) for i in range(n) for j in range(k - 1)]
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    o = bpy.data.objects.new(name, mesh)
    scene.collection.objects.link(o)
    select(o)
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.mesh.normals_make_consistent(inside=False)
    bpy.ops.object.mode_set(mode="OBJECT")
    bpy.ops.object.shade_smooth_by_angle(angle=math.radians(40))
    return o


def cut(o, co, no):
    bm = bmesh.new()
    bm.from_mesh(o.data)
    bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=co, plane_no=no)
    bm.to_mesh(o.data)
    bm.free()


def body_part(c):
    if c.y < -15.1:
        return "nose"
    if c.y > -5.9 and (abs(c.x) < 1.05 or c.z > 3.3):
        return "cover"
    if abs(c.x) > 1.05 and c.y > -8.6:
        return "pod-left" if c.x > 0 else "pod-right"
    return "tub"


def loose_part(c, lo, hi):
    if c.y < -15.9:
        return "front-wing"
    if c.y > 1.5 and c.z > 1.5:
        return "rear-wing"
    if hi.z < 1.5 and hi.y - lo.y > 4:
        return "floor"
    if abs(c.x) > 1 and (c.y < -11 or c.y > -1.5) and c.z < 2.6:
        return "suspension"
    if abs(c.x) > 2 and c.z > 2.4:
        return "tub"
    if abs(c.x) > 1.05 and c.y > -13.9 and c.z < 1.6:
        return "floor"
    if c.y > -5.9:
        return "engine" if c.z < 3.6 else "cover"
    return "tub"


def split(o, name_of):
    """Splits a mesh's faces between parts: name_of gives each face its part."""
    groups = {}
    for f in o.data.polygons:
        groups.setdefault(name_of(f), []).append(f.index)
    out = []
    for name, faces in groups.items():
        d = o.copy()
        d.data = o.data.copy()
        scene.collection.objects.link(d)
        bm = bmesh.new()
        bm.from_mesh(d.data)
        keep = set(faces)
        bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.index not in keep], context="FACES")
        bm.to_mesh(d.data)
        bm.free()
        out.append((name, d))
    bpy.data.objects.remove(o)
    return out


def islands(o):
    """The faces of each connected piece, as a face index → (centre, low, high) of its piece."""
    bm = bmesh.new()
    bm.from_mesh(o.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4)
    # Merging doubles can drop faces, so pieces are found on the merged copy by where each face sits.
    seen, box = set(), {}
    for v0 in bm.verts:
        if v0 in seen:
            continue
        todo, piece = [v0], []
        seen.add(v0)
        while todo:
            v = todo.pop()
            piece.append(v)
            for e in v.link_edges:
                w = e.other_vert(v)
                if w not in seen:
                    seen.add(w)
                    todo.append(w)
        lo = Vector(min(v.co[i] for v in piece) for i in range(3))
        hi = Vector(max(v.co[i] for v in piece) for i in range(3))
        for v in piece:
            box[tuple(round(x, 3) for x in v.co)] = (lo, hi)
    bm.free()
    out = {}
    for f in o.data.polygons:
        lo, hi = box.get(tuple(round(x, 3) for x in o.data.vertices[f.vertices[0]].co)) or (f.center, f.center)
        out[f.index] = ((lo + hi) / 2, lo, hi)
    return out


parts = {}  # (part, kind) → objects
for o in list(meshes):
    source = o.data.materials[0].name
    wheel = next((k for s, k in WHEEL.items() if source.startswith(s)), None)
    centre = sum((Vector(c) for c in o.bound_box), Vector()) / 8
    if wheel is None and source.startswith(("Airlf", "Airrf", "Cylinder")):
        parts.setdefault(("suspension", "carbon"), []).append(o)
        continue
    if wheel in ("tyre", "tread"):
        if wheel == "tread" and centre.x > 0:
            end = "front" if centre.y < -7 else "rear"
            size = o.dimensions
            parts[(f"wheel-{end}", "tyre")] = [tyre(end, centre, size.x * 1.06, max(size.y, size.z) / 2, 0.84)]
        bpy.data.objects.remove(o)
        continue
    if wheel == "rim" and centre.x < 0:
        bpy.data.objects.remove(o)
        continue
    if wheel:
        if wheel in KEEP:
            decimate(o, KEEP[wheel])
        end = "front" if centre.y < -7 else "rear"
        parts.setdefault((f"wheel-{end}" if wheel == "rim" else "suspension", wheel), []).append(o)
        continue
    kind = KIND.get(source, "carbon")
    if kind is None:
        bpy.data.objects.remove(o)
        continue
    keep = KEEP_SOURCE.get(source, KEEP.get(kind))
    if keep:
        decimate(o, keep)
    if source == "Meshpart16Mtl.001":
        for co, no in (((0, -15.1, 0), (0, 1, 0)), ((0, -5.9, 0), (0, 1, 0)), ((0, -8.6, 0), (0, 1, 0)), ((1.05, 0, 0), (1, 0, 0)), ((-1.05, 0, 0), (1, 0, 0)), ((0, 0, 3.3), (0, 0, 1))):
            cut(o, co, no)
        pieces = split(o, lambda f, o=o: body_part(f.center.copy()))
    else:
        where = islands(o)
        pieces = split(o, lambda f, where=where: loose_part(*where[f.index]))
    for name, d in pieces:
        parts.setdefault((name, kind), []).append(d)

# One mesh per part and material, in metres, the wheels about their hubs.
materials = {}
turn = Matrix.Translation(Vector((0, -(FRONT + REAR) / 2 * SCALE, 0))) @ Matrix.Scale(SCALE, 4)
done = []
for (name, kind), objects in parts.items():
    select(*objects)
    if len(objects) > 1:
        bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active
    o.name = o.data.name = f"{name}:{kind}"
    o.data.transform(turn)
    m = materials.setdefault(kind, bpy.data.materials.get(kind) or bpy.data.materials.new(kind))
    o.data.materials.clear()
    o.data.materials.append(m)
    for layer in list(o.data.uv_layers):
        o.data.uv_layers.remove(layer)
    for layer in list(o.data.color_attributes):
        o.data.color_attributes.remove(layer)
    done.append((name, o))

# The ground meets the tyres at z = 0.
low = min((o.matrix_world @ v.co).z for n, o in done if n.startswith("wheel") for v in o.data.vertices)
for _, o in done:
    o.data.transform(Matrix.Translation((0, 0, -low)))

# How much sky each point sees, baked with the ground in place.
bpy.ops.mesh.primitive_plane_add(size=1)
ground = bpy.context.active_object
ground.scale = (3.2, 6.4, 1)
image = bpy.data.images.new("shadow", 256, 512, float_buffer=True)
ground.data.materials.append(bpy.data.materials.new("ground"))
ground.active_material.use_nodes = True
node = ground.active_material.node_tree.nodes.new("ShaderNodeTexImage")
node.image = image
ground.active_material.node_tree.nodes.active = node
scene.render.engine = "CYCLES"
# Beside whatever else the computer is doing.
scene.render.threads_mode = "FIXED"
scene.render.threads = max(1, (os.cpu_count() or 4) // 2)
scene.cycles.samples = 96
scene.world = bpy.data.worlds.new("w")
scene.world.light_settings.distance = 1.2
for name, o in done:
    # A turning wheel sees no ground and no car: its shading must be the same all the way round.
    alone = name.startswith("wheel")
    ground.hide_render = alone
    for other, d in done:
        d.hide_render = alone and other != name
    o.data.color_attributes.new("ao", "BYTE_COLOR", "POINT")
    o.data.color_attributes.active_color = o.data.color_attributes["ao"]
    select(o)
    bpy.ops.object.bake(type="AO", target="VERTEX_COLORS")
ground.hide_render = False
for name, o in done:
    o.hide_render = False
    # The shut car's own shade, as each side of a room lights it. The wheels turn, so none is baked into them.
    if name.startswith("wheel"):
        continue
    for layer in ("_lit_a", "_lit_b"):
        o.data.attributes.new(layer, "FLOAT_VECTOR", "POINT")
# The wheels on the right are the left ones turned about, so for the ground's shadow each gets a stand-in.
twins = []
for name, o in done:
    if name.startswith("wheel"):
        t = o.copy()
        t.matrix_world = Matrix.Scale(-1, 4, (1, 0, 0)) @ o.matrix_world
        scene.collection.objects.link(t)
        twins.append(t)
select(ground)
scene.cycles.samples = 1024
bpy.ops.object.bake(type="AO", target="IMAGE_TEXTURES", margin=0)
image.filepath_raw = os.path.abspath(SHADOW)
image.file_format = "PNG"
image.save()
bpy.data.objects.remove(ground)

# The light itself: a room round the car, one of its six sides lit at a time, followed through three bounces. The
# bodywork passes on about what bone white over black does, and the rest little.
GREY = {"paint": 0.42, "carbon": 0.04, "tyre": 0.03, "rim": 0.4, "metal": 0.3, "mirror": 0.6}
for kind, m in materials.items():
    m.use_nodes = True
    nodes = m.node_tree.nodes
    nodes.clear()
    skin, end = nodes.new("ShaderNodeBsdfDiffuse"), nodes.new("ShaderNodeOutputMaterial")
    skin.inputs["Color"].default_value = (*[GREY.get(kind, 0.05)] * 3, 1)
    m.node_tree.links.new(skin.outputs[0], end.inputs["Surface"])
world = scene.world
world.use_nodes = True
tree = world.node_tree
tree.nodes.clear()
way, split = tree.nodes.new("ShaderNodeTexCoord"), tree.nodes.new("ShaderNodeSeparateXYZ")
sky, end = tree.nodes.new("ShaderNodeBackground"), tree.nodes.new("ShaderNodeOutputWorld")
# White: it starts at eight tenths.
sky.inputs["Color"].default_value = (1, 1, 1, 1)
tree.links.new(way.outputs["Generated"], split.inputs[0])
tree.links.new(sky.outputs[0], end.inputs["Surface"])


def maths(operation, a, b):
    n = tree.nodes.new("ShaderNodeMath")
    n.operation = operation
    for socket, v in zip(n.inputs, (a, b)):
        if isinstance(v, (int, float)):
            socket.default_value = v
        else:
            tree.links.new(v, socket)
    return n.outputs[0]


# In Blender z is up and the nose points to -y; the file has y up and the nose to +z.
size = [maths("ABSOLUTE", split.outputs[k], 0) for k in range(3)]
masks = []
for axis, sign in ((0, 1), (0, -1), (2, 1), (2, -1), (1, -1), (1, 1)):
    others = [size[k] for k in range(3) if k != axis]
    # Its own axis is the longest, and points its way.
    longest = maths("GREATER_THAN", size[axis], maths("MAXIMUM", *others))
    masks.append(maths("MULTIPLY", longest, maths("GREATER_THAN", maths("MULTIPLY", split.outputs[axis], sign), 0)))
scene.cycles.samples = 256
scene.cycles.max_bounces = scene.cycles.diffuse_bounces = 3
scene.cycles.sample_clamp_indirect = 4
body = [(name, o) for name, o in done if not name.startswith("wheel")]
for side, mask in enumerate(masks):
    tree.links.new(mask, sky.inputs["Strength"])
    for name, o in body:
        c = o.data.color_attributes.new("side", "FLOAT_COLOR", "POINT")
        o.data.color_attributes.active_color = c
        select(o)
        bpy.ops.object.bake(type="DIFFUSE", pass_filter={"DIRECT", "INDIRECT"}, target="VERTEX_COLORS")
        into = o.data.attributes["_lit_a" if side < 3 else "_lit_b"]
        for v, lit in zip(into.data, o.data.color_attributes["side"].data):
            v.vector[side % 3] = lit.color[1]
        o.data.color_attributes.remove(o.data.color_attributes["side"])
    print("LIT", side + 1, "of 6", flush=True)
for name, o in body:
    o.data.color_attributes.active_color = o.data.color_attributes["ao"]
for o in twins:
    bpy.data.objects.remove(o)

empties = {}
for name, o in done:
    e = empties.get(name)
    if e is None:
        e = empties[name] = bpy.data.objects.new(name, None)
        scene.collection.objects.link(e)
        if name.startswith("wheel"):
            tyre = next(d for n, d in done if n == name and d.name.endswith(":tyre"))
            e.location = sum((Vector(c) for c in tyre.bound_box), Vector()) / 8
    o.data.transform(Matrix.Translation(-e.location))
    o.parent = e
for end in ("front", "rear"):
    left = empties[f"wheel-{end}"]
    left.name = f"wheel-{end}-left"
    right = left.copy()
    right.name = f"wheel-{end}-right"
    right.location.x *= -1
    right.rotation_euler.z = math.pi
    scene.collection.objects.link(right)
    for o in left.children:
        d = o.copy()
        d.parent = right
        scene.collection.objects.link(d)
faces = {}
for name, o in done:
    faces[name] = faces.get(name, 0) + sum(len(p.vertices) - 2 for p in o.data.polygons)
print("CAR", sum(faces.values()), faces)


def export(path):
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", export_yup=True, export_vertex_color="ACTIVE", export_all_vertex_colors=False, export_texcoords=False, export_attributes=True, export_apply=False)


export(OUT)
for name, o in done:
    # The bodywork keeps every face: simplified, its panels tear. What's behind and under it doesn't show.
    if len(o.data.polygons) > 400 and not o.name.endswith(":paint"):
        select(o)
        m = o.modifiers.new("light", "DECIMATE")
        m.ratio = 0.5 if name.startswith("wheel") else 0.28
        if o.data.users > 1:
            twin = next(d for d in bpy.data.objects if d is not o and d.data is o.data)
            o.data = o.data.copy()
            bpy.ops.object.modifier_apply(modifier=m.name)
            twin.data = o.data
        else:
            bpy.ops.object.modifier_apply(modifier=m.name)
export(LIGHT)
