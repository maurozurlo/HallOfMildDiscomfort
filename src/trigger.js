import * as THREE from 'three';
import { enableShadows, pixelizeObject } from './assets.js';
import { play } from './audio.js';

// The cube that opens the way once it has been hit by enough different heads.

const POSITION = new THREE.Vector3(0, 2.5, 2.5);
const HEADS_TO_ACTIVATE = 3;
const HIT_COOLDOWN_STEPS = 120; // physics substeps before the same head can count again
const SHOW_DEBUG_SPHERE = false; // red wireframe of the hit radius

export const trigger = {
	ready: false,
	center: POSITION,
	radius: 0,
	hitHeads: new Set(), // indices of the distinct heads that have hit it
	isActive: false,
	onActivate: null,
};

export function loadTrigger(loader, scene, onActivate) {
	trigger.onActivate = onActivate;

	loader.load('trigger.FBX', (object) => {
		object.position.copy(POSITION);
		pixelizeObject(object);
		enableShadows(object);
		scene.add(object);

		// Sphere that encloses the cube.
		const size = new THREE.Box3().setFromObject(object).getSize(new THREE.Vector3());
		trigger.radius = size.length() / 2;

		if (SHOW_DEBUG_SPHERE) {
			const debugSphere = new THREE.Mesh(
				new THREE.SphereGeometry(trigger.radius, 16, 16),
				new THREE.MeshBasicMaterial({ color: 0xff0000, wireframe: true }),
			);
			debugSphere.position.copy(POSITION);
			scene.add(debugSphere);
		}

		trigger.ready = true;
	});
}

const pushBack = new THREE.Vector3();

export function checkTrigger(head, headIndex) {
	if (!trigger.ready) return;

	if (head.hitCooldown > 0) {
		head.hitCooldown--;
		return;
	}

	const distance = head.collider.center.distanceTo(trigger.center);
	if (distance >= head.collider.radius + trigger.radius) return;

	trigger.hitHeads.add(headIndex);
	head.hitCooldown = HIT_COOLDOWN_STEPS;

	console.log(`Trigger hit by head ${headIndex}. Total unique hits: ${trigger.hitHeads.size}`);
	play('bump');

	// push the head slightly away to prevent an immediate re-hit
	pushBack.subVectors(head.collider.center, trigger.center).normalize().multiplyScalar(0.1);
	head.collider.center.add(pushBack);

	if (trigger.hitHeads.size === HEADS_TO_ACTIVATE && !trigger.isActive) {
		console.log(`Trigger activated by ${HEADS_TO_ACTIVATE} different heads!`);
		trigger.isActive = true;
		trigger.onActivate?.();
	}
}
