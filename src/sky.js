import * as THREE from 'three';

// Build draws skies "parallaxed": the texture wraps around you by compass direction and slides up
// and down with the horizon, with no perspective, so it reads as infinitely far away. The skybox
// mesh still decides where sky shows; only how it's coloured changes.

const REPEATS = 16; // times the texture repeats around 360°
// The classic skybox is lit by the scene lights; the parallax sky isn't. Light level measured on the
// classic skybox, applied on top of its material colour so both versions come out the same brightness.
const SKY_LIGHT = 1.5;

const vertexShader = /* glsl */ `
varying vec3 vDirection;

void main() {
	vec4 world = modelMatrix * vec4(position, 1.0);
	vDirection = world.xyz - cameraPosition;
	gl_Position = projectionMatrix * viewMatrix * world;
}
`;

const fragmentShader = /* glsl */ `
uniform sampler2D map;
uniform float repeats;
uniform vec3 tint;

varying vec3 vDirection;

const float TAU = 6.283185307;

void main() {
	vec3 d = vDirection;
	float across = atan(d.x, -d.z) / TAU * repeats;
	// Height above the horizon in screen terms (tan of the elevation), which moves in lockstep with
	// the Build camera's sliding horizon. Scaled to keep texels square near the horizon.
	float up = d.y / length(d.xz) * repeats / TAU;

	vec3 color = texture2D(map, fract(vec2(across, 0.5 + up))).rgb * tint;
	gl_FragColor = vec4(color, 0.0); // alpha 0 tells the Build pass this is sky
}
`;

export function setParallaxSky(skybox, enabled) {
	const data = skybox.userData;

	if (!data.classicMaterial) {
		data.classicMaterial = skybox.material;
		data.parallaxMaterial = new THREE.ShaderMaterial({
			uniforms: {
				map: { value: skybox.material.map },
				repeats: { value: REPEATS },
				tint: { value: skybox.material.color.clone().multiplyScalar(SKY_LIGHT) },
			},
			vertexShader,
			fragmentShader,
		});
	}

	skybox.material = enabled ? data.parallaxMaterial : data.classicMaterial;
}
