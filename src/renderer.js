import * as THREE from 'three';

export function createScene() {
	const scene = new THREE.Scene();
	scene.background = new THREE.Color(0x88ccee);
	scene.fog = new THREE.Fog(0xff0000, 0, 100);

	const fillLight = new THREE.HemisphereLight(0x8dc1de, 0x00668d, 1.5);
	fillLight.position.set(2, 1, 1);
	scene.add(fillLight);

	const sun = new THREE.DirectionalLight(0xffffff, 2.5);
	sun.position.set(-5, 25, -1);
	sun.castShadow = true;
	sun.shadow.camera.near = 0.01;
	sun.shadow.camera.far = 500;
	sun.shadow.camera.right = 30;
	sun.shadow.camera.left = -30;
	sun.shadow.camera.top = 30;
	sun.shadow.camera.bottom = -30;
	sun.shadow.mapSize.width = 1024;
	sun.shadow.mapSize.height = 1024;
	sun.shadow.radius = 4;
	sun.shadow.bias = -0.00006;
	scene.add(sun);

	scene.add(new THREE.AmbientLight(0xffffff, 5.2));

	return scene;
}

// Canvas size is managed by view.js, since it depends on the camera mode.
export function createRenderer(container) {
	const renderer = new THREE.WebGLRenderer({ antialias: false });
	renderer.shadowMap.enabled = true;
	renderer.shadowMap.type = THREE.VSMShadowMap;
	renderer.toneMapping = THREE.ACESFilmicToneMapping;
	renderer.toneMappingExposure = 2.0;
	container.appendChild(renderer.domElement);
	return renderer;
}
