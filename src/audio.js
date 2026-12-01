// Music and sound effects. Howler is loaded as a classic <script> in index.html, which runs
// before this module. If it failed to load, sounds are null and playing them does nothing.

const Howl = window.Howl;

function sound(src, options = {}) {
	return Howl ? new Howl({ src, ...options }) : null;
}

export const sounds = {
	bgm: sound(['audio/bgm.ogg', 'audio/bgm.mp3'], { loop: true, volume: 0.5, autoplay: true }),
	bgm2: sound(['audio/bgm2.ogg', 'audio/bgm2.mp3'], { loop: true, volume: 0.0 }),
	hit: sound(['audio/ouch.mp3']),
	bump: sound(['audio/bump.mp3']),
	teleport: sound(['audio/teleport.mp3']),
	dead: sound(['audio/dead.mp3']),
};

export function play(name) {
	sounds[name]?.play();
}

export function crossfade(toFadeIn, toFadeOut, duration = 2000) {
	if (!toFadeIn || !toFadeOut) return;

	const stepTime = 50; // ms
	const steps = duration / stepTime;
	let step = 0;

	// make sure the track to fade in is playing
	if (!toFadeIn.playing()) toFadeIn.play();

	const fadeInterval = setInterval(() => {
		step++;
		const t = step / steps;

		toFadeIn.volume(t); // ramp up
		toFadeOut.volume(1 - t); // ramp down

		if (step >= steps) {
			clearInterval(fadeInterval);
			toFadeOut.pause();
		}
	}, stepTime);
}

export function toggleMusic() {
	const { bgm } = sounds;
	if (!bgm) return;
	if (bgm.playing()) bgm.pause();
	else bgm.play();
}
