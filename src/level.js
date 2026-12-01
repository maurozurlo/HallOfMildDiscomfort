import * as THREE from 'three';
import { Octree } from 'three/addons/math/Octree.js';
import { pixelizeMap } from './assets.js';

// The hall model, its collision octree, and the markers authored into it:
//  - meshes whose materials are all named 'inv' are invisible collision helpers
//  - meshes named '...dummy...' are markers removed from the scene:
//      '...sp...'   spawn point
//      '...kill...' kill zone (its bounding box)
//  - 'scrolling' has its texture scrolled (the credits), 'egg' spins
//  - 'skybox' is the sky (drawn parallaxed in the Build look, see sky.js)

const CREDITS_SCROLL_SPEED = 0.2; // texture lengths per second
const EGG_SPIN_SPEED = 0.5; // radians per second

export const level = {
	octree: new Octree(),
	spawnPoint: null, // THREE.Vector3 (feet position)
	killZone: null, // THREE.Box3
	scrollingCredits: null,
	egg: null,
	skybox: null,
};

export function loadLevel(loader, scene) {
	loader.load('hall.FBX', (object) => {
		scene.add(object);
		object.position.set(0, 0, 0);

		const markers = [];

		object.traverse((child) => {
			if (!child.isMesh) return;

			const mats = Array.isArray(child.material) ? child.material : [child.material];
			const allInv = mats.every((mat) => mat.name === 'inv');
			const isDummy = child.name.includes('dummy');

			if (isDummy) {
				if (child.name.includes('sp')) {
					level.spawnPoint = new THREE.Vector3();
					child.getWorldPosition(level.spawnPoint);
				}
				if (child.name.includes('kill')) {
					level.killZone = new THREE.Box3().setFromObject(child);
				}
				markers.push(child);
			}

			if (allInv || isDummy) {
				child.visible = false;
				child.castShadow = false;
				child.receiveShadow = false;
				return;
			}

			child.castShadow = true;
			child.receiveShadow = true;

			if (child.name === 'scrolling') level.scrollingCredits = child;
			if (child.name === 'egg') level.egg = child;
			if (child.name === 'skybox') level.skybox = child;

			mats.forEach((mat) => {
				if (mat.map) pixelizeMap(mat);
			});
		});

		// Markers don't collide. Invisible 'inv' helpers stay in the scene and do.
		markers.forEach((marker) => marker.removeFromParent());

		level.octree.fromGraphNode(object);
	});
}

function scrollCredits(deltaTime) {
	if (!level.scrollingCredits) return;

	level.scrollingCredits.traverse((child) => {
		if (!child.isMesh) return;

		const mats = Array.isArray(child.material) ? child.material : [child.material];

		mats.forEach((mat) => {
			if (mat.map) {
				mat.map.offset.y += CREDITS_SCROLL_SPEED * deltaTime;
				mat.map.offset.y %= 1;
			}
		});
	});
}

function spinEgg(deltaTime) {
	if (!level.egg) return;
	level.egg.rotation.z += EGG_SPIN_SPEED * deltaTime;
	level.egg.rotation.z %= Math.PI * 2;
}

export function updateLevel(deltaTime) {
	scrollCredits(deltaTime);
	spinEgg(deltaTime);
}
