"""The lap's hero props, built from primitives and exported one GLB each.

Run through `npm run art`, which starts Blender in the background with factory settings:
    blender --background --factory-startup --python art/props.py -- --out <dir> [--thumbs <dir>] [--only <name>]

The frame every prop is modelled in (the glTF exporter turns it into the lap's own):
  - the lap runs toward -Y, +X is the left of the track, +Z is up, in metres;
  - the origin sits on the ground under the prop's base centre;
  - a prop's front (the face a reader sees) faces +Y, back toward the approaching camera.

Everything is a box, a bar, a cylinder or a flat picture panel. Ambient occlusion is baked with Cycles
into a `Col` colour attribute, which the exporter writes as COLOR_0. The parts the site names stay
separate meshes; everything else is joined into one mesh per material.
"""
import math
import os
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector


# ── Materials ────────────────────────────────────────────────────────────────────────────────────────

def linear(hex_colour):
    """An sRGB hex colour as Blender's linear RGB."""
    h = hex_colour.lstrip("#")
    out = []
    for i in (0, 2, 4):
        c = int(h[i:i + 2], 16) / 255
        out.append(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4)
    return out


def material(name, colour, metallic=0.0, roughness=0.6, emission=None, strength=1.0):
    m = bpy.data.materials.new(name)
    try:
        m.use_nodes = True
    except AttributeError:
        pass
    bsdf = m.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = (*linear(colour), 1)
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Roughness"].default_value = roughness
    if emission:
        bsdf.inputs["Emission Color"].default_value = (*linear(emission), 1)
        bsdf.inputs["Emission Strength"].default_value = strength
    return m


def palette():
    return {
        "steel": material("steel", "#6c7075", metallic=0.6, roughness=0.45),
        "concrete": material("concrete", "#8d8f91", roughness=0.9),
        "panel": material("panel", "#1a1c20", roughness=0.5),
        "signal-light": material("signal-light", "#1a1c20", roughness=0.4, emission="#d4ff3a", strength=4.0),
        "screen": material("screen", "#0d0e10", roughness=0.3),
        "tower-row": material("tower-row", "#16181c", roughness=0.4),
        "garage-wall": material("garage-wall", "#2a2c30", roughness=0.7),
        "photo-wall": material("photo-wall", "#2a2c30", roughness=0.7),
        "glass": material("paddock-glass", "#0b0d12", roughness=0.08),
        "cover": material("cover", "#3a3d43", roughness=0.95),
        "ground": material("ground", "#2a2a2a", roughness=1.0),
    }


# ── Geometry ─────────────────────────────────────────────────────────────────────────────────────────

class Part:
    """One mesh in the making: a bmesh and its material."""

    def __init__(self, name, mat, smooth=False):
        self.name = name
        self.mat = mat
        self.smooth = smooth
        self.bm = bmesh.new()

    def grid(self, origin, du, dv, nu, nv):
        """A flat grid of nu x nv quads from origin along du and dv; it faces du x dv."""
        o = Vector(origin)
        du = Vector(du)
        dv = Vector(dv)
        verts = [[self.bm.verts.new(o + du * (i / nu) + dv * (j / nv)) for j in range(nv + 1)] for i in range(nu + 1)]
        faces = []
        for i in range(nu):
            for j in range(nv):
                faces.append(self.bm.faces.new((verts[i][j], verts[i + 1][j], verts[i + 1][j + 1], verts[i][j + 1])))
        return verts, faces

    def box(self, x0, x1, y0, y1, z0, z1, cell=2.0, bottom=False):
        """An axis-aligned box, its faces cut into cells about `cell` metres across (for the baked AO). The
        bottom is left off unless asked for: nothing here is seen from below."""
        sx, sy, sz = x1 - x0, y1 - y0, z1 - z0
        n = lambda s: max(1, math.ceil(s / cell - 1e-6))
        self.grid((x1, y0, z0), (0, sy, 0), (0, 0, sz), n(sy), n(sz))  # +X
        self.grid((x0, y1, z0), (0, -sy, 0), (0, 0, sz), n(sy), n(sz))  # -X
        self.grid((x1, y1, z0), (-sx, 0, 0), (0, 0, sz), n(sx), n(sz))  # +Y
        self.grid((x0, y0, z0), (sx, 0, 0), (0, 0, sz), n(sx), n(sz))  # -Y
        self.grid((x0, y0, z1), (sx, 0, 0), (0, sy, 0), n(sx), n(sy))  # +Z
        if bottom:
            self.grid((x0, y1, z0), (sx, 0, 0), (0, -sy, 0), n(sx), n(sy))  # -Z

    def bar(self, p0, p1, w, h=None):
        """A square-section bar from p0 to p1, w wide and h deep."""
        p0, p1 = Vector(p0), Vector(p1)
        d = p1 - p0
        rot = d.normalized().to_track_quat("X", "Z").to_matrix().to_4x4()
        m = Matrix.Translation((p0 + p1) / 2) @ rot @ Matrix.Diagonal((d.length, w, h or w, 1))
        bmesh.ops.create_cube(self.bm, size=1.0, matrix=m)

    def cylinder(self, centre, radius, depth, axis="Z", segments=12):
        rot = {"Z": Matrix.Identity(4), "Y": Matrix.Rotation(math.pi / 2, 4, "X"), "X": Matrix.Rotation(math.pi / 2, 4, "Y")}[axis]
        m = Matrix.Translation(centre) @ rot
        bmesh.ops.create_cone(self.bm, cap_ends=True, cap_tris=False, segments=segments, radius1=radius, radius2=radius, depth=depth, matrix=m)

    def picture(self, x0, x1, z0, z1, y):
        """A flat picture facing +Y, with its image the right way up for a reader in front: u runs from the
        reader's left (+X) to their right (-X), v from the bottom up."""
        uv = self.bm.loops.layers.uv.verify()
        corners = [((x1, y, z0), (0, 0)), ((x0, y, z0), (1, 0)), ((x0, y, z1), (1, 1)), ((x1, y, z1), (0, 1))]
        face = self.bm.faces.new([self.bm.verts.new(p) for p, _ in corners])
        for loop, (_, t) in zip(face.loops, corners):
            loop[uv].uv = t

    def to_object(self):
        if self.smooth:
            for f in self.bm.faces:
                f.smooth = True
        me = bpy.data.meshes.new(self.name)
        self.bm.to_mesh(me)
        self.bm.free()
        me.materials.append(self.mat)
        ob = bpy.data.objects.new(self.name, me)
        bpy.context.scene.collection.objects.link(ob)
        return ob


class Prop:
    """A prop's parts: named ones of their own, and one body mesh per material."""

    def __init__(self, name, mats):
        self.name = name
        self.mats = mats
        self.parts = {}

    def body(self, mat):
        key = f"{self.name}-{mat}"
        if key not in self.parts:
            self.parts[key] = Part(key, self.mats[mat])
        return self.parts[key]

    def named(self, name, mat, smooth=False):
        self.parts[name] = Part(name, self.mats[mat], smooth)
        return self.parts[name]

    def build(self):
        return [p.to_object() for p in self.parts.values()]


def lattice_leg(steel, cx, cy, w, d, z0, z1, post=0.16, step=1.2):
    """A four-post lattice column: corner posts, rungs and zig-zag braces on its two broad faces."""
    xs = (cx - w / 2 + post / 2, cx + w / 2 - post / 2)
    ys = (cy - d / 2 + post / 2, cy + d / 2 - post / 2)
    for x in xs:
        for y in ys:
            steel.box(x - post / 2, x + post / 2, y - post / 2, y + post / 2, z0, z1, cell=1.5)
    levels = max(1, round((z1 - z0) / step))
    for k in range(levels + 1):
        z = z0 + (z1 - z0) * k / levels
        z = min(max(z, z0 + 0.1), z1 - 0.1)
        for y in ys:
            steel.bar((xs[0], y, z), (xs[1], y, z), 0.08)
        for x in xs:
            steel.bar((x, ys[0], z), (x, ys[1], z), 0.08)
        if k < levels:
            zn = z0 + (z1 - z0) * (k + 1) / levels
            zn = min(max(zn, z0 + 0.1), z1 - 0.1)
            a, b = (xs[0], xs[1]) if k % 2 == 0 else (xs[1], xs[0])
            for y in ys:
                steel.bar((a, y, z), (b, y, zn), 0.07)


# ── The props ────────────────────────────────────────────────────────────────────────────────────────

def gantry(p):
    """The start (and finish) gantry: two lattice legs, a box-truss beam across the track, five lights."""
    steel = p.body("steel")
    for side in (-1, 1):
        lattice_leg(steel, side * 9.5, 0, 0.9, 1.2, 0, 8.6)
        p.body("concrete").box(side * 9.5 - 0.7, side * 9.5 + 0.7, -0.8, 0.8, 0, 0.3)
    # The beam: four chords, verticals and braces on its front and back faces, ties top and bottom.
    ys, zs, c = (-0.55, 0.55), (7.07, 8.53), 0.14
    for y in ys:
        for z in zs:
            steel.box(-9.95, 9.95, y - c / 2, y + c / 2, z - c / 2, z + c / 2, cell=2.0)
    for k in range(21):
        x = -9.5 + k * 0.95
        for y in ys:
            steel.bar((x, y, zs[0]), (x, y, zs[1]), 0.08)
            if k < 20:
                a, b = (zs[0], zs[1]) if k % 2 == 0 else (zs[1], zs[0])
                steel.bar((x, y, a), (x + 0.95, y, b), 0.07)
        for z in zs:
            steel.bar((x, ys[0], z), (x, ys[1], z), 0.07)
    # The light board and its five pods, numbered from the reader's left (+X).
    p.body("panel").box(-7.6, 7.6, 0.62, 0.72, 7.2, 8.4, cell=1.5, bottom=True)
    for i in range(5):
        p.named(f"gantry-light-{i}", "signal-light").cylinder((6 - 3 * i, 0.86, 7.8), 0.42, 0.28, axis="Y", segments=20)


def screen(p):
    """A 16:9 screen, 14 m wide and 2.5 m up, on a two-leg truss behind it."""
    p.body("panel").box(-7.3, 7.3, -0.25, 0.25, 2.25, 10.6, cell=1.5, bottom=True)
    p.named("screen", "screen").picture(-7.0, 7.0, 2.5, 2.5 + 14 * 9 / 16, 0.262)
    for x in (-4.5, 4.5):
        lattice_leg(p.body("steel"), x, -0.8, 1.0, 0.75, 0, 9.6)
        p.body("concrete").box(x - 0.8, x + 0.8, -1.2, -0.4, 0, 0.3)


def tower(p):
    """The timing tower: a 5 m square shaft, 22 m tall with its cap, ten rows on its front from 4 m up."""
    p.body("concrete").box(-2.7, 2.7, -2.7, 2.7, 0, 0.6, cell=1.5)
    p.body("panel").box(-2.5, 2.5, -2.5, 2.5, 0.6, 21.4, cell=1.6)
    p.body("steel").box(-2.8, 2.8, -2.8, 2.8, 21.4, 22.4, cell=1.6, bottom=True)
    # A frame around the rows.
    steel = p.body("steel")
    steel.box(-2.3, -2.1, 2.5, 2.62, 3.7, 20.1, cell=1.6)
    steel.box(2.1, 2.3, 2.5, 2.62, 3.7, 20.1, cell=1.6)
    for i in range(10):
        z0 = 4 + (9 - i) * 1.6
        p.named(f"tower-row-{i}", "tower-row").picture(-2.0, 2.0, z0, z0 + 1.3, 2.505)


def bridge(p):
    """A camera bridge over the track: a 22 m deck at 6.5-8.3 m on two pairs of pillars, a screen on its
    front face, railings on top."""
    p.body("concrete").box(-11.4, 11.4, -2.5, 2.5, 6.5, 8.3, cell=1.6, bottom=True)
    for x in (-11, 11):
        for y in (-1.8, 1.8):
            p.body("concrete").box(x - 0.3, x + 0.3, y - 0.3, y + 0.3, 0, 6.5, cell=1.6)
    steel = p.body("steel")
    for y in (-2.35, 2.35):
        steel.box(-11.3, 11.3, y - 0.04, y + 0.04, 8.95, 9.05, cell=2.0)
        for k in range(12):
            x = -11 + k * 2
            steel.box(x - 0.04, x + 0.04, y - 0.04, y + 0.04, 8.3, 8.95, cell=2.0)
    p.body("panel").box(-6.2, 6.2, 2.5, 2.55, 6.2, 8.6, cell=1.6, bottom=True)
    p.named("screen", "screen").picture(-6.0, 6.0, 6.3, 8.5, 2.562)


def garage(p):
    """A pit garage: an open-front shell 20 m wide and 14 m deep, a door frame, a back wall panel."""
    p.body("concrete").box(-10, 10, -7, 7, 0, 0.15, cell=2.5)
    walls = p.body("panel")
    walls.box(-10, 10, -7, -6.7, 0.15, 6.0, cell=2.0)
    walls.box(-10, -9.7, -6.7, 7, 0.15, 6.0, cell=2.0)
    walls.box(9.7, 10, -6.7, 7, 0.15, 6.0, cell=2.0)
    walls.box(-10, 10, -6.7, 7, 5.6, 6.0, cell=2.5, bottom=True)
    frame = p.body("steel")
    frame.box(-9.7, 9.7, 6.6, 7.0, 4.8, 5.6, cell=2.0, bottom=True)
    for x in (-9.7, 9.3):
        frame.box(x, x + 0.4, 6.6, 7.0, 0.15, 4.8, cell=2.0)
    p.named("garage-wall", "garage-wall").picture(-8.0, 8.0, 0.8, 4.6, -6.69)


def paddock(p):
    """The paddock building: two storeys, 60 m long and 30 m deep, a glazed band upstairs, three picture
    panels on its front."""
    p.body("concrete").box(-30, 30, -15, 15, 0, 4.6, cell=2.5)
    p.body("panel").box(-30.4, 30.4, -15, 15.4, 4.6, 9.4, cell=2.5, bottom=True)
    p.body("steel").box(-30.4, 30.4, -15, 15.4, 9.4, 10.0, cell=2.5)
    p.named("paddock-glass", "glass").picture(-29.0, 29.0, 5.4, 8.8, 15.41)
    for i, x in enumerate((15, 0, -15)):
        p.named(f"paddock-wall-{i}", "photo-wall").picture(x - 3, x + 3, 0.4, 4.4, 15.01)


def smoothstep(a, b, x):
    t = min(1.0, max(0.0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


def car_cover(p):
    """A generic low car under a fitted cover: a gridded box shaped by a side profile, rounded at the ends,
    with soft folds at the hem. 4.4 m long, 1.2 m tall, 1.9 m wide; its side faces the front."""
    cover = p.named("car-cover", "cover", smooth=True)
    cover.box(-1, 1, -1, 1, 0, 1, cell=1 / 12)

    def roof(x):  # the top's height at x (-1 tail ... +1 nose), as a share of 1.2 m
        deck = 0.62 - 0.12 * smoothstep(0.2, 1.0, x)  # the boot deck, falling along the bonnet to the nose
        cabin = smoothstep(-0.9, -0.42, x) * (1 - smoothstep(0.02, 0.5, x))  # rear screen, roof, windscreen
        return max(deck, cabin)

    for v in cover.bm.verts:
        x, y, z = v.co
        z = max(0.0, z)
        end = smoothstep(0.7, 1.0, abs(x))
        width = 0.95 * (1 - 0.22 * z * z) * (1 - 0.3 * end * end)
        hem = 0.025 * math.sin(x * 15) * max(0.0, 1 - z / 0.35)
        length = 2.2 * (1 - 0.1 * z * z * smoothstep(0.5, 1.0, abs(x)))
        v.co = Vector((x * length, y * width + hem * (1 if y > 0 else -1), z * 1.2 * roof(x)))
    bmesh.ops.remove_doubles(cover.bm, verts=cover.bm.verts, dist=1e-5)


PROPS = {
    "gantry": gantry,
    "screen": screen,
    "tower": tower,
    "bridge": bridge,
    "garage": garage,
    "paddock": paddock,
    "car-cover": car_cover,
}


# ── Bake, export, thumbnail ──────────────────────────────────────────────────────────────────────────

def bake_ao(objects, ground):
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 64
    if scene.world is None:
        scene.world = bpy.data.worlds.new("world")
    scene.world.light_settings.distance = 3.0
    for ob in objects:
        attr = ob.data.color_attributes.new("Col", "FLOAT_COLOR", "CORNER")
        ob.data.color_attributes.active_color = attr
    select(objects)
    scene.render.bake.target = "VERTEX_COLORS"
    bpy.ops.object.bake(type="AO", target="VERTEX_COLORS")
    ground.select_set(False)


def select(objects):
    """Select exactly these objects (the view layer is synced first: new objects join it lazily)."""
    bpy.context.view_layer.update()
    for ob in bpy.data.objects:
        ob.select_set(False)
    for ob in objects:
        ob.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]


def export(path, objects):
    select(objects)
    bpy.ops.export_scene.gltf(
        filepath=path,
        export_format="GLB",
        use_selection=True,
        export_apply=True,
        export_yup=True,
        export_normals=True,
        export_texcoords=True,
        export_vertex_color="ACTIVE",
        export_all_vertex_colors=False,
        export_materials="EXPORT",
        export_cameras=False,
        export_lights=False,
        export_extras=False,
    )


def thumbnail(path, objects):
    scene = bpy.context.scene
    lo = Vector((math.inf,) * 3)
    hi = Vector((-math.inf,) * 3)
    for ob in objects:
        for c in ob.bound_box:
            w = ob.matrix_world @ Vector(c)
            lo = Vector(map(min, lo, w))
            hi = Vector(map(max, hi, w))
    centre = (lo + hi) / 2
    radius = (hi - lo).length / 2
    cam_data = bpy.data.cameras.new("thumb")
    cam_data.lens = 50
    # Far enough that the bounding sphere fits the frame's height (the narrower angle at 640 x 400).
    half_v = math.atan(math.tan(math.atan(18 / 50)) * 400 / 640)
    cam = bpy.data.objects.new("thumb", cam_data)
    scene.collection.objects.link(cam)
    direction = Vector((-0.55, 1.0, 0.42)).normalized()
    cam.location = centre + direction * radius / math.sin(half_v) * 1.02
    cam.rotation_euler = (-direction).to_track_quat("-Z", "Y").to_euler()
    scene.camera = cam
    sun_data = bpy.data.lights.new("sun", "SUN")
    sun_data.energy = 5.0
    sun = bpy.data.objects.new("sun", sun_data)
    sun.rotation_euler = (math.radians(50), math.radians(10), math.radians(-35))
    scene.collection.objects.link(sun)
    try:
        scene.world.use_nodes = True
    except AttributeError:
        pass
    bg = scene.world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs["Color"].default_value = (0.16, 0.17, 0.19, 1)
        bg.inputs["Strength"].default_value = 1.0
    scene.cycles.samples = 24
    scene.render.resolution_x = 640
    scene.render.resolution_y = 400
    scene.render.film_transparent = False
    scene.render.image_settings.file_format = "PNG"
    scene.render.filepath = path
    bpy.ops.render.render(write_still=True)


def args():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    get = lambda flag: argv[argv.index(flag) + 1] if flag in argv else None
    return get("--out"), get("--thumbs"), get("--only")


def main():
    out, thumbs, only = args()
    os.makedirs(out, exist_ok=True)
    if thumbs:
        os.makedirs(thumbs, exist_ok=True)
    for name, make in PROPS.items():
        if only and name != only:
            continue
        bpy.ops.wm.read_factory_settings(use_empty=True)
        prop = Prop(name, palette())
        make(prop)
        objects = prop.build()
        ground = Part("bake-ground", prop.mats["ground"])
        ground.grid((-120, -120, -0.002), (240, 0, 0), (0, 240, 0), 1, 1)
        ground = ground.to_object()
        bake_ao(objects, ground)
        export(os.path.join(out, f"{name}.glb"), objects)
        if thumbs:
            thumbnail(os.path.join(thumbs, f"{name}.png"), objects)
        print(f"prop {name}: {sum(len(o.data.polygons) for o in objects)} faces")


main()
