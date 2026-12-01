import * as THREE from 'three';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';

export const fbxLoader = new FBXLoader().setPath('./models/fbx/');

// Nearest-neighbour sampling and no mipmaps, so textures stay chunky up close and far away.
export function pixelizeMap(mat) {
	mat.map.colorSpace = THREE.SRGBColorSpace;
	mat.map.anisotropy = 1;
	mat.map.magFilter = THREE.NearestFilter;
	mat.map.minFilter = THREE.NearestFilter;
	mat.map.generateMipmaps = false;
	mat.map.needsUpdate = true;
}

// pixelizeMap() for every textured material under `object`.
export function pixelizeObject(object) {
	object.traverse((child) => {
		if (!child.isMesh) return;
		const mats = Array.isArray(child.material) ? child.material : [child.material];
		for (const mat of mats) if (mat.map) pixelizeMap(mat);
	});
}

export function enableShadows(object) {
	object.traverse((child) => {
		if (child.isMesh) {
			child.castShadow = true;
			child.receiveShadow = true;
		}
	});
}
