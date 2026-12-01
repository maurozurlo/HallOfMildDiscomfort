import * as THREE from 'three';

// Turns the player's position and yaw/pitch into a picture, in one of two styles:
//
//  classic  A normal 3D camera: looking up and down rotates the view.
//
//  build    Like Ken Silverman's Build engine (Duke Nukem 3D, Shadow Warrior, Blood). The camera
//           never actually tilts. Looking up and down slides the picture vertically instead
//           ("y-shearing"), so walls stay perfectly vertical and the perspective stretches as you
//           approach the limits. It draws at about 200 lines, like the old 320x200 mode, scales
//           that up with hard pixels, and runs the frame through buildpass.js (stepped distance
//           fog, 256-colour palette).

// Build shows 90° across a 4:3 screen, so the vertical angle is 2·atan(3/4) ≈ 73.7°.
// Wider screens keep that vertical angle and see more to the sides, as modern Build ports do.
const BUILD_TAN_HALF_FOV = 0.75;
const BUILD_FOV = THREE.MathUtils.radToDeg(2 * Math.atan(BUILD_TAN_HALF_FOV));

// Duke keeps its horizon line within 199 rows of the centre of a 200-row screen
// (p->horiz is clamped to -99..299 around 100 in PLAYER.C), so the horizon can travel
// 1.99 half-screens. That caps how far the player can look up or down.
const BUILD_MAX_SHEAR = 1.99;

const MODES = {
	classic: {
		fov: 70,
		maxPitch: Math.PI / 2,
		renderHeight: 0, // 0 = native resolution
		shear: false,
		buildPass: false,
	},
	build: {
		fov: BUILD_FOV,
		maxPitch: Math.atan(BUILD_MAX_SHEAR * BUILD_TAN_HALF_FOV), // ≈ 56°
		renderHeight: 200,
		shear: true,
		buildPass: true,
	},
};

// A level-looking camera with the Build field of view (used to sample the palette).
export function createBuildCamera(aspect) {
	const camera = new THREE.PerspectiveCamera(BUILD_FOV, aspect, 0.1, 1000);
	camera.rotation.order = 'YXZ';
	return camera;
}

export function createView(renderer, player, buildPass) {
	const camera = new THREE.PerspectiveCamera(70, window.innerWidth / window.innerHeight, 0.1, 1000);
	camera.rotation.order = 'YXZ';

	const canvas = renderer.domElement;
	const bufferSize = new THREE.Vector2();
	let modeName = 'classic';
	let mode = MODES[modeName];

	function resize() {
		const width = window.innerWidth;
		const height = window.innerHeight;

		camera.aspect = width / height;
		camera.updateProjectionMatrix();

		if (mode.renderHeight) {
			// Draw into a small buffer and let the browser stretch it without smoothing.
			renderer.setPixelRatio(1);
			renderer.setSize(Math.round((width * mode.renderHeight) / height), mode.renderHeight, false);
			canvas.style.width = `${width}px`;
			canvas.style.height = `${height}px`;
			canvas.style.imageRendering = 'pixelated';
		} else {
			// Phones report 3x or more; 2x looks the same at their size and draws far fewer pixels.
			renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
			renderer.setSize(width, height);
			canvas.style.imageRendering = '';
		}

		if (mode.buildPass) {
			renderer.getDrawingBufferSize(bufferSize);
			buildPass.setSize(bufferSize.x, bufferSize.y);
		}
	}

	function setMode(name) {
		modeName = name;
		mode = MODES[name];
		camera.fov = mode.fov;
		player.maxPitch = mode.maxPitch;
		player.horizonLook = mode.shear;
		player.pitch = THREE.MathUtils.clamp(player.pitch, -mode.maxPitch, mode.maxPitch);
		resize();
	}

	function update() {
		camera.position.copy(player.eye);

		if (!mode.shear) {
			camera.rotation.set(player.pitch, player.yaw, 0);
			return;
		}

		// Look straight ahead and move the centre of projection instead of pitching.
		// In the projection matrix, NDC y = e5·(y/-z) - e9. Setting e9 = e5·tan(pitch) puts the point
		// `pitch` above the horizon at the centre of the screen, so the crosshair still aims along
		// getLookDirection(). The horizon itself lands at -e9.
		camera.rotation.set(0, player.yaw, 0);
		camera.updateProjectionMatrix();
		const e = camera.projectionMatrix.elements;
		e[9] = Math.tan(player.pitch) * e[5];
		camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
	}

	function render(scene) {
		if (mode.buildPass) buildPass.render(scene, camera);
		else renderer.render(scene, camera);
	}

	window.addEventListener('resize', resize);
	setMode(modeName);

	return {
		camera,
		update,
		render,
		setMode,
		get modeName() {
			return modeName;
		},
	};
}
