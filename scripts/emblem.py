"""Bake the homepage layers with Blender 4.3 (Cycles) and ImageMagick.

    blender -b --factory-startup --python-exit-code 1 -P scripts/emblem.py

Only needed to change the sculpture. The site serves the finished WebPs directly.
"""

import subprocess
import sys
from math import asin, cos, pi, radians, sin
from pathlib import Path
from tempfile import TemporaryDirectory

import bpy
from mathutils import Vector

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).parent))
from mark import geom

OUTPUT = Path(__file__).resolve().parents[1] / "assets" / "studio"
if "--" in sys.argv:
    OUTPUT = Path(sys.argv[sys.argv.index("--") + 1]).resolve()

DEPTH = 4.7
# Left, top, width and height in percent of the 68-unit camera frame.
# Match these crops to the insets of each part in assets/emblem.css.
CROP = {"foot": (13, 34, 56, 48), "bowl": (21, 19, 66, 48), "core": (29, 29, 46, 40)}


def outlines():
    g = geom()
    s, h, cx = g["s"], g["H"], g["cx"]
    t = s + g["g"]

    def arc(radius, start=0, end=pi):
        angles = (start + (end - start) * i / 160 for i in range(161))
        return [(cx + radius * sin(a), g["cy"] - radius * cos(a)) for a in angles]

    cut = pi - asin((g["mx"] - cx) / g["Ro"])
    return {
        "foot": [[(0, 0), (s, s), (s, h - s), (h - s + g["lc"], h - s), (h + g["lc"], h), (0, h)]],
        "bowl": [[(g["dg"], 0), *arc(g["Ro"], 0, cut), *arc(g["Rb"], pi, 0), (g["dg"] + s, s)]],
        "core": [
            [(t, t), *arc(g["Ri"]), (t, h - t)],
            [(t + s, h - t - s), *arc(g["ri"], pi, 0), (t + s, t + s)],
        ],
    }


def solid(name, loops, materials):
    points = [(x - 21, 20 - y) for loop in loops for x, y in loop]
    n = len(points)
    edges = []
    offset = 0
    for loop in loops:
        edges.extend((offset + i, offset + (i + 1) % len(loop)) for i in range(len(loop)))
        offset += len(loop)

    # Bevel broad planar caps. Triangulating first would pinch the inner curves.
    caps = [tuple(range(n))]
    if len(loops) == 2:
        outer = len(loops[0])
        caps.append((0, n - 1, outer, outer - 1))

    vertices = [(x, y, z) for z in (0, 0.49, 0.60, DEPTH) for x, y in points]
    faces = list(caps)
    slots = [1] * len(caps)
    for layer, material in enumerate((1, 3, 1)):  # Fine brass inlay just above the base
        j = layer * n
        faces.extend((j + b, j + a, j + a + n, j + b + n) for a, b in edges)
        slots.extend([material] * len(edges))
    faces.extend(tuple(i + 3 * n for i in reversed(cap)) for cap in caps)
    slots.extend([0] * len(caps))

    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(vertices, [], faces)
    for material in materials:
        mesh.materials.append(material)
    for face, slot in zip(mesh.polygons, slots):
        face.material_index = slot
        face.use_smooth = True
    mesh.update()

    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    bevel = obj.modifiers.new("Polished bevel", "BEVEL")
    bevel.width = 0.136
    bevel.segments = 5
    bevel.material = 2
    bevel.limit_method = "ANGLE"
    bevel.angle_limit = radians(15)
    bevel.use_clamp_overlap = False
    bevel.harden_normals = True
    obj.modifiers.new("Normals", "WEIGHTED_NORMAL").keep_sharp = True
    return obj


def material(name, color, metallic, roughness, grain=None, strength=0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nodes = mat.node_tree.nodes
    link = mat.node_tree.links.new
    surface = nodes["Principled BSDF"].inputs
    surface["Base Color"].default_value = (*color, 1)
    surface["Metallic"].default_value = metallic
    surface["Roughness"].default_value = roughness
    if grain:
        scale = nodes.new("ShaderNodeVectorMath")
        scale.operation = "MULTIPLY"
        scale.inputs[1].default_value = grain
        link(nodes.new("ShaderNodeTexCoord").outputs["Object"], scale.inputs[0])
        noise = nodes.new("ShaderNodeTexNoise")
        noise.inputs["Scale"].default_value = 1
        noise.inputs["Detail"].default_value = 2
        link(scale.outputs[0], noise.inputs[0])
        bump = nodes.new("ShaderNodeBump")
        bump.inputs["Strength"].default_value = strength
        bump.inputs["Distance"].default_value = 0.06
        link(noise.outputs[0], bump.inputs["Height"])
        link(bump.outputs[0], surface["Normal"])
        finish = nodes.new("ShaderNodeMapRange")
        finish.inputs["To Min"].default_value = roughness - 0.115
        finish.inputs["To Max"].default_value = roughness + 0.115
        link(noise.outputs[0], finish.inputs[0])
        link(finish.outputs[0], surface["Roughness"])
    return mat


def studio(dark):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.render.film_transparent = True
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"
    scene.render.resolution_percentage = 100
    scene.cycles.use_denoising = False
    scene.cycles.max_bounces = 5
    scene.cycles.adaptive_threshold = 0.014
    scene.view_settings.look = "AgX - Medium High Contrast"
    scene.world = bpy.data.worlds.new("Studio")
    scene.world.use_nodes = True
    background = scene.world.node_tree.nodes["Background"].inputs
    background[0].default_value = (0.46, 0.52, 0.65, 1)
    background[1].default_value = 0.19 if dark else 0.34

    top = (0.83, 0.80, 0.70) if dark else (0.034, 0.053, 0.089)
    edge = (0.34, 0.36, 0.39) if dark else (0.016, 0.03, 0.061)
    bevel = (0.88, 0.88, 0.78) if dark else (0.59, 0.65, 0.76)
    floor = (0.012, 0.023, 0.051) if dark else (0.56, 0.546, 0.515)
    materials = [
        material("Face", top, 0.86, 0.28, (0.42, 13, 5), 0.05),
        material("Edge", edge, 0.79, 0.3, (0.3, 0.3, 13), 0.09),
        material("Chamfer", bevel, 0.96, 0.19),
        material("Rim", (0.92, 0.54, 0.24), 0.65, 0.29),
    ]
    parts = [solid(name, loops, materials) for name, loops in outlines().items()]
    bpy.ops.mesh.primitive_plane_add(size=600, location=(0, 0, -0.2))
    ground = bpy.context.object
    ground.data.materials.append(material("Ground", floor, 0.04, 0.71))

    for pos, watts, width, height, color in [
        ((-41, 30, 46), 65000, 28, 33, (1, 0.96, 0.91)),
        ((-4, 29, 48), 11800, 14, 55, (0.89, 0.938, 1)),
        ((39, 39, 40), 14500, 8, 42, (0.85, 0.93, 1)),
        ((2, -39, 5), 9600, 7, 32, (0.9, 0.94, 1)),
        ((42, -13, 8), 17000, 10, 22, (1, 0.8, 0.6)),
        ((-30, -30, 10), 2600, 14, 19, (0.76, 0.86, 1)),
    ]:
        bpy.ops.object.light_add(type="AREA", location=pos)
        panel = bpy.context.object
        panel.rotation_euler = (-panel.location).to_track_quat("-Z", "Y").to_euler()
        panel.data.shape = "RECTANGLE"
        panel.data.size, panel.data.size_y = width, height
        panel.data.energy, panel.data.color = watts, color

    # The SVG construction lines and the reflection mask use this same projection.
    a, e = radians(28), radians(53)
    eye = Vector((-sin(a) * cos(e), -cos(a) * cos(e), sin(e)))
    right = Vector((cos(a), -sin(a), 0))
    center = Vector((0, 0, DEPTH / 2)) - 3.8 * right - 2.55 * eye.cross(right)
    bpy.ops.object.camera_add(location=center + eye * 100)
    scene.camera = bpy.context.object
    scene.camera.rotation_euler = (-eye).to_track_quat("-Z", "Y").to_euler()
    scene.camera.data.type = "ORTHO"
    scene.camera.data.ortho_scale = 68
    scene.camera.data.clip_end = 500
    return scene, parts, ground


def render(prefix, directory):
    png = directory / "layer.png"
    shadow = prefix == "shadow"
    scene, parts, ground = studio(prefix == "marble")
    scene.cycles.samples = 64 if shadow else 384
    scene.render.resolution_x = scene.render.resolution_y = 512 if shadow else 2000
    scene.render.filepath = str(png)
    ground.visible_camera = ground.is_shadow_catcher = shadow
    for part in parts:
        for other in parts:
            # Preserve bounced light from the rest of the assembly in the metal.
            other.visible_camera = not shadow and other == part
            other.hide_render = shadow and other != part
        bpy.ops.render.render(write_still=True)
        if shadow:
            opts = ["-channel", "A", "-blur", "0x2.4", "-level", "6%,98%", "+channel",
                    "-fill", "#020816", "-colorize", "100"]
        else:
            x, y, w, h = CROP[part.name]
            opts = ["-crop", f"{20*w}x{20*h}+{20*x}+{20*y}", "+repage"]
        subprocess.run(["convert", png, *opts, directory / f"{prefix}-{part.name}.png"], check=True)


def pack(directory):
    # One request per pixel density. The two finishes share their shadows and
    # can switch mid-flight without waiting for another image. See assets/emblem.css.
    sheet = directory / "sheet.png"
    args = ["convert", "-size", "3872x1920", "xc:none"]
    x = 0
    for i, name in enumerate(("bowl", "foot", "core")):
        for theme, y in (("ink", 0), ("marble", 960)):
            args.extend([directory / f"{theme}-{name}.png", "-geometry", f"+{x}+{y}", "-composite"])
        args.extend([directory / f"shadow-{name}.png", "-geometry", f"+3360+{512*i}", "-composite"])
        x += CROP[name][2] * 20
    subprocess.run([*args, sheet], check=True)
    for filename, size, quality in (("assembly.webp", "50%", "88"), ("assembly-2x.webp", "100%", "84")):
        subprocess.run([
            "convert", sheet, "-resize", size, "-strip", "-quality", quality,
            "-define", "webp:method=6", "-define", "webp:alpha-quality=98",
            "-define", "webp:use-sharp-yuv=true", OUTPUT / filename,
        ], check=True)


if __name__ == "__main__":
    OUTPUT.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=OUTPUT) as temp:
        directory = Path(temp)
        for prefix in ("ink", "marble", "shadow"):
            render(prefix, directory)
        pack(directory)
