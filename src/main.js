import * as THREE from 'three';
import { STEPS_PER_FRAME, MAX_FRAME_TIME, MOUSE_SENSITIVITY, OUT_OF_BOUNDS_Y } from './config.js';
import { createScene, createRenderer } from './renderer.js';
import { createView, createBuildCamera } from './view.js';
import { createBuildPass } from './buildpass.js';
import { setParallaxSky } from './sky.js';
import { createHud } from './hud.js';
import { fbxLoader } from './assets.js';
import { sounds, play, crossfade, toggleMusic } from './audio.js';
import { initInput, readMovement, createCheats } from './input.js';
import { initTouchControls } from './touch.js';
import { player, placePlayer, look, applyControls, updatePlayer } from './player.js';
import { heads, headSpriteMaterials, loadHeads, throwHead, updateHeads, setHeadSprites, updateHeadSprites } from './heads.js';
import { loadTrigger, checkTrigger } from './trigger.js';
import { level, loadLevel, updateLevel } from './level.js';

const container = document.getElementById('container');
const scene = createScene();
const renderer = createRenderer(container);
const buildPass = createBuildPass(renderer);
const view = createView(renderer, player, buildPass);
const hud = createHud();
const clock = new THREE.Clock();

loadHeads(fbxLoader, scene);
loadTrigger(fbxLoader, scene, onTriggerActivated);
loadLevel(fbxLoader, scene);

// Everything (models and textures) has finished loading.
THREE.DefaultLoadingManager.onLoad = () => {
	applyBuildLook(view.modeName === 'build');
	buildPalette();
};

const checkCheats = createCheats({
	idkfa: () => alert("You're out of your element Space Marine!"),
});

const toggleCameraMode = () => setCameraMode(view.modeName === 'classic' ? 'build' : 'classic');

initInput(container, {
	onLook: (dx, dy) => look(dx * MOUSE_SENSITIVITY, dy * MOUSE_SENSITIVITY),
	onThrow: throwHead,
	onKeyPress(event) {
		if (event.key.toLowerCase() === 'm') toggleMusic();
		if (event.code === 'KeyC') toggleCameraMode();
		checkCheats(event);
	},
});

initTouchControls({
	onLook: look,
	onThrow: throwHead,
	onToggleCamera: toggleCameraMode,
	onToggleMusic: toggleMusic,
});

const move = { forward: 0, right: 0, jump: false };

// --- camera modes -------------------------------------------------------------------------------

function setCameraMode(name) {
	view.setMode(name);
	applyBuildLook(name === 'build');
}

// The parts of the Build look that live in the scene rather than the camera.
function applyBuildLook(enabled) {
	setHeadSprites(enabled);
	if (level.skybox) setParallaxSky(level.skybox, enabled);
}

// Samples what the level looks like through the Build pass from both starting points, all the way
// round, plus a close look at every head sprite frame, and makes the 256-colour palette from that.
function buildPalette() {
	const eyes = [new THREE.Vector3(0, 1, 0)];
	if (level.spawnPoint) eyes.push(level.spawnPoint.clone().add(new THREE.Vector3(0, 1, 0)));

	const views = [];
	for (const eye of eyes) {
		for (let k = 0; k < 8; k++) {
			const camera = createBuildCamera(1.6);
			camera.position.copy(eye);
			camera.rotation.set(0, (k * Math.PI) / 4, 0);
			views.push({ scene, camera });
		}
	}

	// The heads are small on screen but full of colours the level doesn't have, so weight them up.
	if (heads.length > 0) {
		const lineup = new THREE.Scene();
		lineup.background = scene.background;
		const camera = createBuildCamera(1.6);
		const size = heads[0].sprite.scale.x;
		headSpriteMaterials.forEach((material, k) => {
			const sprite = new THREE.Sprite(material);
			sprite.scale.setScalar(size);
			sprite.position.set((k - 3.5) * size * 0.75, 0, -2.5);
			lineup.add(sprite);
		});
		views.push({ scene: lineup, camera, weight: 8 });
	}

	const wasBuild = view.modeName === 'build';
	applyBuildLook(true);
	buildPass.buildPalette(views);
	applyBuildLook(wasBuild);
}

// --- game rules ---------------------------------------------------------------------------------

const WORLD_ORIGIN = new THREE.Vector3(0, 0, 0);

function onTriggerActivated() {
	crossfade(sounds.bgm2, sounds.bgm, 500);
	play('teleport');
	if (level.spawnPoint) placePlayer(level.spawnPoint);
}

function teleportPlayerIfOutOfBounds() {
	if (player.eye.y <= OUT_OF_BOUNDS_Y) placePlayer(WORLD_ORIGIN);
}

function checkKillZone() {
	if (!level.killZone || !level.spawnPoint) return;

	if (level.killZone.containsPoint(player.eye)) {
		play('dead');
		placePlayer(level.spawnPoint);
	}
}

function animate() {
	const deltaTime = Math.min(MAX_FRAME_TIME, clock.getDelta()) / STEPS_PER_FRAME;

	for (let i = 0; i < STEPS_PER_FRAME; i++) {
		applyControls(deltaTime, readMovement(move));
		updatePlayer(deltaTime, level.octree);
		updateHeads(deltaTime, level.octree, checkTrigger);
		teleportPlayerIfOutOfBounds();
		updateLevel(deltaTime);
		checkKillZone();
	}

	view.update();
	updateHeadSprites(view.camera);
	hud.update(player.eye, view.modeName);
	view.render(scene);
}

renderer.setAnimationLoop(animate);
