"""Pre-renders the head model into Build-style sprite frames.

Duke Nukem 3D's actors are flat sprites drawn from 8 directions; the game shows whichever frame
matches the angle you're looking from. This renders models/fbx/head.FBX the same way, into one
sprite sheet: models/sprites/head.png, FRAMES frames side by side.

Frame k is seen from angle k * 360/FRAMES around the head, where angle 0 looks from three.js +Z
towards the head and angles increase towards +X (atan2(dx, dz) in src/heads.js).

Run from anywhere (it finds the repo from its own path):
  "C:/Program Files/Blender Foundation/Blender 5.1/blender.exe" --background --factory-startup --python tools/render_head_sprites.py
"""

import math
import os
import tempfile

import bpy
import numpy as np
from mathutils import Vector

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SOURCE = os.path.join(ROOT, 'models', 'fbx', 'head.FBX')
OUTPUT = os.path.join(ROOT, 'models', 'sprites', 'head.png')

FRAMES = 8
FRAME_SIZE = 64  # pixels; Build-era sprites were about this size
FRAME_MARGIN = 1.25  # frame width / head's largest dimension. Keep in sync with SPRITE_MARGIN in src/heads.js

AMBIENT = 0.55  # flat light from all around
KEY_LIGHT = 1.5  # sun from above-left of the camera, turning with it so every frame is lit alike


def setup_scene():
	bpy.ops.wm.read_factory_settings(use_empty=True)
	scene = bpy.context.scene

	# three.js's FBXLoader ignores the file's axis settings and reads it as Y-up, so do the same.
	bpy.ops.import_scene.fbx(filepath=SOURCE, use_manual_orientation=True, axis_forward='-Z', axis_up='Y')

	for mat in bpy.data.materials:
		if mat.node_tree is None:
			continue
		for node in mat.node_tree.nodes:
			if node.type == 'TEX_IMAGE':
				node.interpolation = 'Closest'  # keep texels chunky, like pixelizeMap()
			if node.type == 'BSDF_PRINCIPLED':
				if 'Roughness' in node.inputs:
					node.inputs['Roughness'].default_value = 1.0
				if 'Specular IOR Level' in node.inputs:
					node.inputs['Specular IOR Level'].default_value = 0.0

	missing = [img.name for img in bpy.data.images if img.source == 'FILE' and not img.has_data]
	if missing:
		raise RuntimeError(f'textures not found: {missing}')

	world = bpy.data.worlds.new('ambient')
	if world.node_tree is None:  # before Blender 5, new worlds have no nodes
		world.use_nodes = True
	background = next(n for n in world.node_tree.nodes if n.type == 'BACKGROUND')
	background.inputs['Color'].default_value = (1, 1, 1, 1)
	background.inputs['Strength'].default_value = AMBIENT
	scene.world = world

	scene.render.engine = 'CYCLES'
	scene.cycles.samples = 64
	scene.cycles.use_denoising = False
	scene.cycles.filter_width = 0.01  # point-sample each pixel: hard, unsmoothed edges
	scene.render.film_transparent = True
	scene.render.resolution_x = FRAME_SIZE
	scene.render.resolution_y = FRAME_SIZE
	scene.render.resolution_percentage = 100
	scene.render.image_settings.file_format = 'PNG'
	scene.render.image_settings.color_mode = 'RGBA'
	scene.view_settings.view_transform = 'Standard'  # texture colours as they are, no filmic curve

	return scene


def mesh_bounds():
	corners = [
		obj.matrix_world @ Vector(corner)
		for obj in bpy.context.scene.objects
		if obj.type == 'MESH'
		for corner in obj.bound_box
	]
	lo = Vector((min(c.x for c in corners), min(c.y for c in corners), min(c.z for c in corners)))
	hi = Vector((max(c.x for c in corners), max(c.y for c in corners), max(c.z for c in corners)))
	return (lo + hi) / 2, max(hi - lo)


def look_rotation(direction):
	return direction.to_track_quat('-Z', 'Y').to_euler()


def render_frames(scene):
	center, size = mesh_bounds()

	cam_data = bpy.data.cameras.new('sprite_cam')
	cam_data.type = 'ORTHO'
	cam_data.ortho_scale = size * FRAME_MARGIN
	cam_data.clip_start = size * 0.01
	cam_data.clip_end = size * 10
	camera = bpy.data.objects.new('sprite_cam', cam_data)
	scene.collection.objects.link(camera)
	scene.camera = camera

	sun = bpy.data.objects.new('key', bpy.data.lights.new('key', 'SUN'))
	sun.data.energy = KEY_LIGHT
	scene.collection.objects.link(sun)

	tmp = tempfile.mkdtemp()
	frames = []

	for k in range(FRAMES):
		angle = 2 * math.pi * k / FRAMES
		# three.js (x, y, z) is Blender (x, -z, y), so three's +Z is Blender's -Y.
		to_camera = Vector((math.sin(angle), -math.cos(angle), 0))
		camera.location = center + to_camera * size * 3
		camera.rotation_euler = look_rotation(-to_camera)

		left = Vector((0, 0, 1)).cross(to_camera).normalized()
		to_light = (to_camera + Vector((0, 0, 1)) * 1.0 + left * 0.5).normalized()
		sun.rotation_euler = look_rotation(-to_light)

		path = os.path.join(tmp, f'frame{k}.png')
		scene.render.filepath = path
		bpy.ops.render.render(write_still=True)

		image = bpy.data.images.load(path)
		pixels = np.array(image.pixels[:], dtype=np.float32).reshape(FRAME_SIZE, FRAME_SIZE, 4)
		bpy.data.images.remove(image)
		frames.append(pixels)

	return frames


def save_sheet(frames):
	sheet = np.concatenate(frames, axis=1)  # rows are bottom-up in Blender, frames left to right

	# Build sprites are either fully opaque or fully see-through.
	opaque = sheet[..., 3] >= 0.5
	sheet[..., 3] = opaque
	sheet[~opaque, :3] = 0

	height, width = sheet.shape[:2]
	image = bpy.data.images.new('head_sprites', width, height, alpha=True)
	image.pixels[:] = sheet.ravel()
	os.makedirs(os.path.dirname(OUTPUT), exist_ok=True)
	image.filepath_raw = OUTPUT
	image.file_format = 'PNG'
	image.save()
	print(f'wrote {OUTPUT} ({width}x{height}, {FRAMES} frames)')


save_sheet(render_frames(setup_scene()))
