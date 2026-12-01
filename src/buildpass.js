import * as THREE from 'three';
import { createHistogram, addPixels, medianCut, createPaletteLut } from './palette.js';

// The Build engine's colour handling, as a pass over the finished frame:
//
//  - Distance fog in whole steps. Build has no smooth fading: makepalookup() (ENGINE.C) bakes 32
//    shade tables that move every palette colour a step closer to one colour, so distance falls off
//    in visible bands. With the Build camera never tilting, those bands run along wall columns and
//    floor rows, as they did in Build.
//  - Every pixel snapped to a 256-colour palette, like 8-bit VGA.
//
// The scene is drawn without three's fog into an HDR target. This pass then does the tone mapping,
// sRGB conversion, fog and palette itself, in the same order three uses in classic mode.

const SHADE_STEPS = 32; // Duke's palette has 32 shade levels
const PALETTE_SIZE = 16;
const SAMPLE_WIDTH = 160;
const SAMPLE_HEIGHT = 100;

const vertexShader = /* glsl */ `
varying vec2 vUv;

void main() {
	vUv = uv;
	gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

const fragmentShader = /* glsl */ `
#include <packing>

uniform sampler2D tColor;
uniform sampler2D tDepth;
uniform sampler3D palette;
uniform bool usePalette;
uniform float cameraNear;
uniform float cameraFar;
uniform float exposure;
uniform vec3 fogColor; // sRGB
uniform float fogNear;
uniform float fogFar;
uniform float shadeSteps;

varying vec2 vUv;

// three.js's ACESFilmicToneMapping (tonemapping_pars_fragment), with our own exposure uniform.
vec3 RRTAndODTFit(vec3 v) {
	vec3 a = v * (v + 0.0245786) - 0.000090537;
	vec3 b = v * (0.983729 * v + 0.4329510) + 0.238081;
	return a / b;
}

vec3 acesFilmic(vec3 color) {
	const mat3 ACESInputMat = mat3(
		vec3(0.59719, 0.07600, 0.02840),
		vec3(0.35458, 0.90834, 0.13383),
		vec3(0.04823, 0.01566, 0.83777)
	);
	const mat3 ACESOutputMat = mat3(
		vec3( 1.60475, -0.10208, -0.00327),
		vec3(-0.53108,  1.10813, -0.07276),
		vec3(-0.07367, -0.00605,  1.07602)
	);
	color *= exposure / 0.6;
	color = ACESInputMat * color;
	color = RRTAndODTFit(color);
	color = ACESOutputMat * color;
	return clamp(color, 0.0, 1.0);
}

void main() {
	vec4 source = texture2D(tColor, vUv);
	float depth = texture2D(tDepth, vUv).x;
	vec3 color;

	if (depth >= 1.0) {
		// Nothing drawn here: the background colour, which three doesn't tone map either.
		color = sRGBTransferOETF(vec4(source.rgb, 1.0)).rgb;
	} else {
		color = sRGBTransferOETF(vec4(acesFilmic(source.rgb), 1.0)).rgb;

		// The parallax sky writes alpha 0. Build doesn't shade its sky by distance.
		if (source.a > 0.5) {
			float distance = -perspectiveDepthToViewZ(depth, cameraNear, cameraFar);
			float fog = smoothstep(fogNear, fogFar, distance); // same curve as THREE.Fog
			fog = floor(fog * shadeSteps) / shadeSteps;
			color = mix(color, fogColor, fog);
		}
	}

	if (usePalette) color = texture(palette, color).rgb;

	gl_FragColor = vec4(color, 1.0);
}
`;

export function createBuildPass(renderer) {
	const target = new THREE.WebGLRenderTarget(1, 1, {
		type: THREE.HalfFloatType,
		minFilter: THREE.NearestFilter,
		magFilter: THREE.NearestFilter,
		depthTexture: new THREE.DepthTexture(1, 1),
	});

	const uniforms = {
		tColor: { value: target.texture },
		tDepth: { value: target.depthTexture },
		palette: { value: null },
		usePalette: { value: false },
		cameraNear: { value: 0.1 },
		cameraFar: { value: 1000 },
		exposure: { value: 1 },
		fogColor: { value: new THREE.Color() },
		fogNear: { value: 0 },
		fogFar: { value: 0 },
		shadeSteps: { value: SHADE_STEPS },
	};

	const quad = new THREE.Mesh(
		new THREE.PlaneGeometry(2, 2),
		new THREE.ShaderMaterial({
			uniforms,
			vertexShader,
			fragmentShader,
			depthTest: false,
			depthWrite: false,
			toneMapped: false, // done in the shader
		}),
	);
	quad.frustumCulled = false;
	const quadScene = new THREE.Scene();
	quadScene.add(quad);
	const quadCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

	function setSize(width, height) {
		target.setSize(width, height);
	}

	// Draws `scene` through the pass into `output` (null = the canvas).
	function render(scene, camera, output = null) {
		const fog = scene.fog;
		scene.fog = null; // applied in steps by the shader instead
		renderer.setRenderTarget(target);
		renderer.render(scene, camera);
		scene.fog = fog;

		uniforms.cameraNear.value = camera.near;
		uniforms.cameraFar.value = camera.far;
		uniforms.exposure.value = renderer.toneMappingExposure;
		if (fog) {
			uniforms.fogColor.value.copy(fog.color).convertLinearToSRGB();
			uniforms.fogNear.value = fog.near;
			uniforms.fogFar.value = fog.far;
		} else {
			uniforms.fogNear.value = uniforms.fogFar.value = Infinity;
		}

		renderer.setRenderTarget(output);
		renderer.render(quadScene, quadCamera);
		renderer.setRenderTarget(null);
	}

	// Makes the palette from what these views look like through the pass (fog steps included).
	// `views` is [{ scene, camera, weight }]; cameras should have a 1.6 aspect ratio.
	function buildPalette(views) {
		const histogram = createHistogram();
		const sample = new THREE.WebGLRenderTarget(SAMPLE_WIDTH, SAMPLE_HEIGHT);
		const pixels = new Uint8Array(SAMPLE_WIDTH * SAMPLE_HEIGHT * 4);
		const { width, height } = target;

		target.setSize(SAMPLE_WIDTH, SAMPLE_HEIGHT);
		uniforms.usePalette.value = false;

		for (const { scene, camera, weight = 1 } of views) {
			render(scene, camera, sample);
			renderer.readRenderTargetPixels(sample, 0, 0, SAMPLE_WIDTH, SAMPLE_HEIGHT, pixels);
			addPixels(histogram, pixels, weight);
		}

		target.setSize(width, height);
		sample.dispose();

		uniforms.palette.value?.dispose();
		uniforms.palette.value = createPaletteLut(medianCut(histogram, PALETTE_SIZE));
		uniforms.usePalette.value = true;
	}

	return { setSize, render, buildPalette };
}
