import * as THREE from 'three';
import { Capsule } from 'three/addons/math/Capsule.js';
import { GRAVITY } from './config.js';

const RADIUS = 0.35;
const EYE_HEIGHT = 1.0; // top of the capsule, where the camera sits, above the feet

// The player owns its orientation (yaw/pitch); view.js decides how to turn that into a camera.
export const player = {
	collider: new Capsule(new THREE.Vector3(0, RADIUS, 0), new THREE.Vector3(0, EYE_HEIGHT, 0), RADIUS),
	velocity: new THREE.Vector3(),
	onFloor: false,
	yaw: 0, // radians around +Y; 0 faces -Z
	pitch: 0, // radians; positive looks up
	maxPitch: Math.PI / 2, // set by the active camera mode
	horizonLook: false, // set by the active camera mode; see look()

	get eye() {
		return this.collider.end;
	},
};

// Puts the player's feet at `feet`, facing -Z. Velocity is kept.
export function placePlayer(feet) {
	player.collider.start.set(feet.x, feet.y + RADIUS, feet.z);
	player.collider.end.set(feet.x, feet.y + EYE_HEIGHT, feet.z);
	player.collider.radius = RADIUS;
	player.yaw = 0;
	player.pitch = 0;
}

export function look(deltaYaw, deltaPitch) {
	player.yaw -= deltaYaw;

	if (player.horizonLook) {
		// Build moves the horizon a fixed number of screen rows per mouse step, so steps are even in
		// tan(pitch) rather than in angle: the horizon slides at a steady speed on screen, and the
		// angle changes more slowly towards the limits.
		const limit = Math.tan(player.maxPitch);
		const horizon = THREE.MathUtils.clamp(Math.tan(player.pitch) - deltaPitch, -limit, limit);
		player.pitch = Math.atan(horizon);
	} else {
		player.pitch = THREE.MathUtils.clamp(player.pitch - deltaPitch, -player.maxPitch, player.maxPitch);
	}
}

// Unit vector through the centre of the screen.
export function getLookDirection(target) {
	const cosPitch = Math.cos(player.pitch);
	return target.set(-Math.sin(player.yaw) * cosPitch, Math.sin(player.pitch), -Math.cos(player.yaw) * cosPitch);
}

function getForwardVector(target) {
	return target.set(-Math.sin(player.yaw), 0, -Math.cos(player.yaw));
}

function getSideVector(target) {
	return target.set(Math.cos(player.yaw), 0, -Math.sin(player.yaw));
}

const moveDir = new THREE.Vector3();

export function applyControls(deltaTime, keyStates) {
	// gives a bit of air control
	const speedDelta = deltaTime * (player.onFloor ? 25 : 8);

	if (keyStates['KeyW']) player.velocity.add(getForwardVector(moveDir).multiplyScalar(speedDelta));
	if (keyStates['KeyS']) player.velocity.add(getForwardVector(moveDir).multiplyScalar(-speedDelta));
	if (keyStates['KeyA']) player.velocity.add(getSideVector(moveDir).multiplyScalar(-speedDelta));
	if (keyStates['KeyD']) player.velocity.add(getSideVector(moveDir).multiplyScalar(speedDelta));

	if (player.onFloor && keyStates['Space']) player.velocity.y = 15;
}

function collideWithWorld(octree) {
	const result = octree.capsuleIntersect(player.collider);

	player.onFloor = false;

	if (result) {
		player.onFloor = result.normal.y > 0;

		if (!player.onFloor) {
			player.velocity.addScaledVector(result.normal, -result.normal.dot(player.velocity));
		}

		if (result.depth >= 1e-10) {
			player.collider.translate(result.normal.multiplyScalar(result.depth));
		}
	}
}

const deltaPosition = new THREE.Vector3();

export function updatePlayer(deltaTime, octree) {
	let damping = Math.exp(-4 * deltaTime) - 1;

	if (!player.onFloor) {
		player.velocity.y -= GRAVITY * deltaTime;

		// small air resistance
		damping *= 0.1;
	}

	player.velocity.addScaledVector(player.velocity, damping);

	deltaPosition.copy(player.velocity).multiplyScalar(deltaTime);
	player.collider.translate(deltaPosition);

	collideWithWorld(octree);
}
