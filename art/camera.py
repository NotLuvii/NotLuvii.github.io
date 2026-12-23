"""The vehicle counter's camera: "Security Camera 01" from Poly Haven (CC0), trimmed for the lap.

    blender --background --factory-startup --python art/camera.py -- <security_camera_01.gltf> <camera.glb>
"""
import sys

import bpy

SRC, OUT = sys.argv[sys.argv.index("--") + 1 :][:2]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=SRC)
for o in [o for o in bpy.data.objects if o.type == "MESH"]:
    print("PART", o.name, [round(v, 3) for v in o.dimensions], [round(v, 3) for v in o.location], [m.name for m in o.data.materials])
    bpy.context.view_layer.objects.active = o
    m = o.modifiers.new("d", "DECIMATE")
    m.ratio = 0.6
    bpy.ops.object.modifier_apply(modifier=m.name)
bpy.ops.export_scene.gltf(filepath=OUT, export_format="GLB", export_image_format="WEBP", export_image_quality=80)
