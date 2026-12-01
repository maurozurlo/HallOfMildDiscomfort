import * as THREE from 'three';

// An 8-bit palette made from the game's own pixels, and a lookup texture that snaps any colour to
// its nearest palette entry.
//
// Build games shipped a hand-made 256-colour palette. Here it is built with median cut from sample
// renders of the level. Nearest colours are matched like Build's getclosestcol() (ENGINE.C), which
// weights red/green/blue differences 30/59/11.

const BITS = 5; // histogram precision per channel
const BINS = 1 << (3 * BITS);
const LUT_SIZE = 32; // lookup texture cells per channel
const WEIGHTS = [30, 59, 11];

export function createHistogram() {
	return { count: new Float64Array(BINS), sum: new Float64Array(BINS * 3) };
}

// `rgba` is 8-bit RGBA pixel data; `weight` counts each pixel that many times.
export function addPixels(histogram, rgba, weight = 1) {
	const shift = 8 - BITS;
	const { count, sum } = histogram;

	for (let i = 0; i < rgba.length; i += 4) {
		const r = rgba[i];
		const g = rgba[i + 1];
		const b = rgba[i + 2];
		const bin = ((r >> shift) << (2 * BITS)) | ((g >> shift) << BITS) | (b >> shift);

		count[bin] += weight;
		sum[bin * 3] += r * weight;
		sum[bin * 3 + 1] += g * weight;
		sum[bin * 3 + 2] += b * weight;
	}
}

function makeBox(colors) {
	let total = 0;
	const mean = [0, 0, 0];
	for (const c of colors) {
		total += c[3];
		for (let ch = 0; ch < 3; ch++) mean[ch] += c[ch] * c[3];
	}
	for (let ch = 0; ch < 3; ch++) mean[ch] /= total;

	// Squared spread per channel, weighted by pixel count.
	const spread = [0, 0, 0];
	for (const c of colors) {
		for (let ch = 0; ch < 3; ch++) spread[ch] += (c[ch] - mean[ch]) ** 2 * c[3];
	}

	return { colors, total, mean, spread, error: spread[0] + spread[1] + spread[2] };
}

function splitBox(box) {
	const channel = box.spread.indexOf(Math.max(...box.spread));
	const sorted = box.colors.slice().sort((p, q) => p[channel] - q[channel]);

	// Cut where half the pixels are on each side.
	let cut = sorted.length - 1;
	let seen = 0;
	for (let i = 0; i < sorted.length - 1; i++) {
		seen += sorted[i][3];
		if (seen >= box.total / 2) {
			cut = i + 1;
			break;
		}
	}

	return [makeBox(sorted.slice(0, cut)), makeBox(sorted.slice(cut))];
}

// Returns up to `size` colours as a flat Float32Array [r, g, b, r, g, b, ...] in 0..255.
export function medianCut(histogram, size = 256) {
	const colors = [];
	for (let bin = 0; bin < BINS; bin++) {
		const n = histogram.count[bin];
		if (n > 0) {
			const s = histogram.sum;
			colors.push([s[bin * 3] / n, s[bin * 3 + 1] / n, s[bin * 3 + 2] / n, n]);
		}
	}
	if (colors.length === 0) return new Float32Array(3);

	// Keep splitting whichever box is worst represented by its average.
	const boxes = [makeBox(colors)];
	while (boxes.length < size) {
		let worst = -1;
		for (let i = 0; i < boxes.length; i++) {
			if (boxes[i].colors.length > 1 && (worst < 0 || boxes[i].error > boxes[worst].error)) worst = i;
		}
		if (worst < 0) break; // fewer distinct colours than palette entries

		boxes.splice(worst, 1, ...splitBox(boxes[worst]));
	}

	return Float32Array.from(boxes.flatMap((box) => box.mean));
}

// 3D texture: sampling it at an sRGB colour returns the nearest palette colour.
export function createPaletteLut(palette) {
	const data = new Uint8Array(LUT_SIZE ** 3 * 4);
	const entries = palette.length / 3;
	let i = 0;

	for (let b = 0; b < LUT_SIZE; b++) {
		for (let g = 0; g < LUT_SIZE; g++) {
			for (let r = 0; r < LUT_SIZE; r++) {
				const cr = ((r + 0.5) * 256) / LUT_SIZE;
				const cg = ((g + 0.5) * 256) / LUT_SIZE;
				const cb = ((b + 0.5) * 256) / LUT_SIZE;

				let best = 0;
				let bestDist = Infinity;
				for (let p = 0; p < entries; p++) {
					const dist =
						WEIGHTS[0] * (palette[p * 3] - cr) ** 2 +
						WEIGHTS[1] * (palette[p * 3 + 1] - cg) ** 2 +
						WEIGHTS[2] * (palette[p * 3 + 2] - cb) ** 2;
					if (dist < bestDist) {
						bestDist = dist;
						best = p;
					}
				}

				data[i++] = Math.round(palette[best * 3]);
				data[i++] = Math.round(palette[best * 3 + 1]);
				data[i++] = Math.round(palette[best * 3 + 2]);
				data[i++] = 255;
			}
		}
	}

	const texture = new THREE.Data3DTexture(data, LUT_SIZE, LUT_SIZE, LUT_SIZE);
	texture.needsUpdate = true;
	return texture;
}
