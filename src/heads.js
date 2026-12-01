import * as THREE from 'three';
import { GRAVITY, NUM_HEADS } from './config.js';
import { pixelizeMap, enableShadows } from './assets.js';
import { player, getLookDirection } from './player.js';
import { play } from './audio.js';

// A fixed pool of physics heads. Unthrown heads wait far below the level.
export const heads = [];
let nextHead = 0;

const PARKED = new THREE.Vector3(0, -100, 0);

// Each head is drawn either as its 3D model or, for the Build look, as a flat sprite that always
// faces the camera. The sprite frames are pre-rendered in Blender (tools/render_head_sprites.py)
// from 8 directions, and the frame shown depends on which side you see the head from, like
// Duke Nukem 3D's actors.
const SPRITE_SHEET = './models/sprites/head.png';
const SPRITE_FRAMES = 8;
const SPRITE_MARGIN = 1.25; // frame width / head size; matches FRAME_MARGIN in the Blender script
// The frames have their own lighting baked in; this scales them to the same average brightness as the
// lit 3D model (measured side by side in the hall).
const SPRITE_BRIGHTNESS = 1.5;

export const headSpriteMaterials = [];
let useSprites = false;

function loadSpriteMaterials() {
	const frames = [];
	const sheet = new THREE.TextureLoader().load(SPRITE_SHEET, () => {
		for (const frame of frames) frame.needsUpdate = true;
	});

	for (let k = 0; k < SPRITE_FRAMES; k++) {
		// Clones share the image; each shows one frame of the sheet.
		const frame = sheet.clone();
		frame.colorSpace = THREE.SRGBColorSpace;
		frame.magFilter = THREE.NearestFilter;
		frame.minFilter = THREE.NearestFilter;
		frame.generateMipmaps = false;
		frame.repeat.set(1 / SPRITE_FRAMES, 1);
		frame.offset.set(k / SPRITE_FRAMES, 0);
		frames.push(frame);

		headSpriteMaterials.push(
			new THREE.SpriteMaterial({
				map: frame,
				alphaTest: 0.5, // sprites are either solid or see-through
				color: new THREE.Color().setScalar(SPRITE_BRIGHTNESS),
			}),
		);
	}
}

export function loadHeads(loader, scene) {
	loadSpriteMaterials();

	// Load the model once and clone it; clones share geometry and material.
	loader.load('head.FBX', (template) => {
		pixelizeMap(template.children[0].material);
		enableShadows(template);

		const size = new THREE.Box3().setFromObject(template).getSize(new THREE.Vector3());
		const radius = Math.max(size.x, size.y, size.z) / 2;

		for (let i = 0; i < NUM_HEADS; i++) {
			const mesh = i === 0 ? template : template.clone();
			mesh.visible = !useSprites;
			scene.add(mesh);

			const sprite = new THREE.Sprite(headSpriteMaterials[0]);
			sprite.scale.setScalar(2 * radius * SPRITE_MARGIN);
			sprite.visible = useSprites;
			scene.add(sprite);

			heads.push({
				mesh,
				sprite,
				collider: new THREE.Sphere(PARKED.clone(), radius),
				velocity: new THREE.Vector3(),
				hitCooldown: 0, // physics substeps until it can hit the trigger again
			});
		}
	});
}

export function setHeadSprites(enabled) {
	useSprites = enabled;
	for (const head of heads) {
		head.mesh.visible = !enabled;
		head.sprite.visible = enabled;
	}
}

// Picks each sprite's frame from the side the camera sees it from.
export function updateHeadSprites(camera) {
	if (!useSprites) return;

	const step = (2 * Math.PI) / SPRITE_FRAMES;

	for (const head of heads) {
		const { center } = head.collider;
		head.sprite.position.copy(center);

		const angle = Math.atan2(camera.position.x - center.x, camera.position.z - center.z);
		const frame = (((Math.round(angle / step) % SPRITE_FRAMES) + SPRITE_FRAMES) % SPRITE_FRAMES);
		head.sprite.material = headSpriteMaterials[frame];
	}
}

const throwDir = new THREE.Vector3();

// How charged a throw is (0..1) after holding the button this long.
export function chargeFraction(chargeSeconds) {
	return 1 - Math.exp(-chargeSeconds);
}

// `chargeSeconds` is how long the throw button was held: longer throws go further.
export function throwHead(chargeSeconds) {
	if (heads.length === 0) return; // still loading

	const head = heads[nextHead];
	play('hit');

	getLookDirection(throwDir);
	head.collider.center.copy(player.collider.end).addScaledVector(throwDir, player.collider.radius * 1.5);

	const impulse = 15 + 30 * chargeFraction(chargeSeconds);

	head.velocity.copy(throwDir).multiplyScalar(impulse);
	head.velocity.addScaledVector(player.velocity, 2);

	nextHead = (nextHead + 1) % heads.length;
}

const capsuleMid = new THREE.Vector3();
const normal = new THREE.Vector3();
const v1 = new THREE.Vector3();
const v2 = new THREE.Vector3();

// Approximates the player's capsule as three spheres (bottom, middle, top).
function collideWithPlayer(head) {
	const { collider, velocity } = player;
	capsuleMid.addVectors(collider.start, collider.end).multiplyScalar(0.5);

	const center = head.collider.center;
	const r = collider.radius + head.collider.radius;
	const r2 = r * r;

	for (const point of [collider.start, collider.end, capsuleMid]) {
		const d2 = point.distanceToSquared(center);
		if (d2 >= r2) continue;

		normal.subVectors(point, center).normalize();
		v1.copy(normal).multiplyScalar(normal.dot(velocity));
		v2.copy(normal).multiplyScalar(normal.dot(head.velocity));

		velocity.add(v2).sub(v1);
		head.velocity.add(v1).sub(v2);

		const d = (r - Math.sqrt(d2)) / 2;
		center.addScaledVector(normal, -d);
	}
}

function collideHeads() {
	for (let i = 0, length = heads.length; i < length; i++) {
		const s1 = heads[i];

		for (let j = i + 1; j < length; j++) {
			const s2 = heads[j];

			const d2 = s1.collider.center.distanceToSquared(s2.collider.center);
			const r = s1.collider.radius + s2.collider.radius;
			const r2 = r * r;

			if (d2 < r2) {
				normal.subVectors(s1.collider.center, s2.collider.center).normalize();
				v1.copy(normal).multiplyScalar(normal.dot(s1.velocity));
				v2.copy(normal).multiplyScalar(normal.dot(s2.velocity));

				s1.velocity.add(v2).sub(v1);
				s2.velocity.add(v1).sub(v2);

				const d = (r - Math.sqrt(d2)) / 2;

				s1.collider.center.addScaledVector(normal, d);
				s2.collider.center.addScaledVector(normal, -d);
			}
		}
	}
}

// `onHeadMoved(head, index)` runs after each head moves, before heads collide with each other.
export function updateHeads(deltaTime, octree, onHeadMoved) {
	heads.forEach((head, index) => {
		head.collider.center.addScaledVector(head.velocity, deltaTime);

		const result = octree.sphereIntersect(head.collider);

		if (result) {
			head.velocity.addScaledVector(result.normal, -result.normal.dot(head.velocity) * 1.5);
			head.collider.center.add(result.normal.multiplyScalar(result.depth));
		} else {
			head.velocity.y -= GRAVITY * deltaTime;
		}

		const damping = Math.exp(-1.5 * deltaTime) - 1;
		head.velocity.addScaledVector(head.velocity, damping);

		collideWithPlayer(head);
		onHeadMoved(head, index);
	});

	collideHeads();

	for (const head of heads) head.mesh.position.copy(head.collider.center);
}
