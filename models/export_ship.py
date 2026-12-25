"""Exports ship_finished.blend to the game. Run it with `npm run ship` after saving a change in Blender.

It only reads ship_finished.blend. The nose points along +Y and up is +Z. The empties engine_left and
engine_right tell the game where the flames start, so keep their names.
"""
import os

import bpy

HERE = os.path.dirname(os.path.abspath(__file__))
bpy.ops.wm.open_mainfile(filepath=os.path.join(HERE, "ship_finished.blend"))
bpy.ops.export_scene.gltf(filepath=os.path.join(HERE, "..", "public", "models", "ship.glb"), export_format="GLB", export_apply=True)
print("MODEL ship exported")
