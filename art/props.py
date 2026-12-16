"""The lap's hero props, built from primitives and exported one GLB each.

Run through `npm run art`, which starts Blender in the background with factory settings:
    blender --background --factory-startup --python art/props.py -- --out <dir> [--thumbs <dir>]

For now this builds a single probe cube, to check the pipeline end to end.
"""
import os
import sys

import bpy


def args():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    out = argv[argv.index("--out") + 1]
    thumbs = argv[argv.index("--thumbs") + 1] if "--thumbs" in argv else None
    return out, thumbs


def main():
    out, _ = args()
    os.makedirs(out, exist_ok=True)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.mesh.primitive_cube_add(size=1)
    bpy.context.active_object.name = "probe"
    bpy.ops.export_scene.gltf(filepath=os.path.join(out, "probe.glb"), export_format="GLB")


main()
