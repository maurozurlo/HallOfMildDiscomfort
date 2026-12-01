import { TOUCH_LOOK_SENSITIVITY } from './config.js';
import { touchMove } from './input.js';
import { chargeFraction } from './heads.js';

// On-screen controls for phones and tablets (styled in main.css):
//  - left half: a floating joystick; put a thumb down anywhere there and slide to walk
//  - right half: drag to look around
//  - THROW: hold to charge, release to throw a head; dragging on it also aims
//  - JUMP, plus small CAM (camera mode) and ♪ (music) buttons
// Only shown on touch screens. Mouse and keyboard work as before.

const JOYSTICK_RADIUS = 56; // px the knob can travel from the centre
const DEAD_ZONE = 0.12; // fraction of the radius that counts as standing still

export function initTouchControls({ onLook, onThrow, onToggleCamera, onToggleMusic }) {
	const layer = document.createElement('div');
	layer.id = 'touch';
	layer.innerHTML = `
		<div class="stick"><div class="knob"></div></div>
		<div class="button throw" data-action="throw" role="button" aria-label="Throw">THROW</div>
		<div class="button jump" data-action="jump" role="button" aria-label="Jump">JUMP</div>
		<div class="corner">
			<div class="button" data-action="camera" role="button" aria-label="Switch camera">CAM</div>
			<div class="button" data-action="music" role="button" aria-label="Music on/off">♪</div>
		</div>`;
	document.body.appendChild(layer);

	const stick = layer.querySelector('.stick');
	const knob = layer.querySelector('.knob');
	const throwButton = layer.querySelector('.throw');

	// --- showing the controls -------------------------------------------------------------------

	function enable() {
		document.body.classList.add('touch');
		restStick();
	}

	// Phones lose a lot of screen to the browser bar, so go fullscreen (and landscape where the
	// browser allows it) on the first tap. Browsers only allow this in response to a tap.
	let triedFullscreen = false;
	function goFullscreen() {
		if (triedFullscreen) return;
		triedFullscreen = true;
		document.documentElement
			.requestFullscreen?.({ navigationUI: 'hide' })
			.then(() => screen.orientation?.lock?.('landscape'))
			.catch(() => {});
	}

	// --- joystick -------------------------------------------------------------------------------

	let stickPointer = null;
	const stickCenter = { x: 0, y: 0 };

	function placeStick(x, y) {
		stickCenter.x = x;
		stickCenter.y = y;
		stick.style.left = `${x}px`;
		stick.style.top = `${y}px`;
	}

	function restStick() {
		placeStick(110, window.innerHeight - 110);
		knob.style.transform = '';
		stick.classList.remove('active');
		touchMove.forward = 0;
		touchMove.right = 0;
	}

	function moveStick(x, y) {
		let dx = x - stickCenter.x;
		let dy = y - stickCenter.y;
		const length = Math.hypot(dx, dy);
		if (length > JOYSTICK_RADIUS) {
			dx *= JOYSTICK_RADIUS / length;
			dy *= JOYSTICK_RADIUS / length;
		}
		knob.style.transform = `translate(${dx}px, ${dy}px)`;

		const strength = Math.min(length, JOYSTICK_RADIUS) / JOYSTICK_RADIUS;
		const live = strength > DEAD_ZONE;
		touchMove.right = live ? dx / JOYSTICK_RADIUS : 0;
		touchMove.forward = live ? -dy / JOYSTICK_RADIUS : 0;
	}

	// --- throw charge display -------------------------------------------------------------------

	let chargeStart = 0;
	let chargeFrame = 0;

	function showCharge() {
		const seconds = (performance.now() - chargeStart) / 1000;
		throwButton.style.setProperty('--charge', chargeFraction(seconds).toFixed(3));
		chargeFrame = requestAnimationFrame(showCharge);
	}

	function stopCharge() {
		cancelAnimationFrame(chargeFrame);
		throwButton.style.setProperty('--charge', '0');
	}

	// --- pointers -------------------------------------------------------------------------------

	// Each finger gets one job when it touches down: a button, the joystick, or looking.
	const fingers = new Map(); // pointerId -> { role, x, y, element }

	layer.addEventListener('pointerdown', (event) => {
		event.preventDefault(); // also stops the browser faking mouse events from the touch

		const element = event.target.closest('[data-action]');
		let role = element ? element.dataset.action : event.clientX < window.innerWidth / 2 ? 'move' : 'look';
		if (role === 'move' && stickPointer !== null) role = 'look';

		layer.setPointerCapture(event.pointerId);
		fingers.set(event.pointerId, { role, x: event.clientX, y: event.clientY, element });
		element?.classList.add('held');

		switch (role) {
			case 'move':
				stickPointer = event.pointerId;
				stick.classList.add('active');
				placeStick(event.clientX, event.clientY);
				break;
			case 'throw':
				chargeStart = performance.now();
				showCharge();
				break;
			case 'jump':
				touchMove.jump = true;
				break;
			case 'camera':
				onToggleCamera();
				break;
			case 'music':
				onToggleMusic();
				break;
		}
	});

	layer.addEventListener('pointermove', (event) => {
		const finger = fingers.get(event.pointerId);
		if (!finger) return;

		if (finger.role === 'move') {
			moveStick(event.clientX, event.clientY);
		} else if (finger.role === 'look' || finger.role === 'throw') {
			onLook((event.clientX - finger.x) * TOUCH_LOOK_SENSITIVITY, (event.clientY - finger.y) * TOUCH_LOOK_SENSITIVITY);
		}

		finger.x = event.clientX;
		finger.y = event.clientY;
	});

	function release(event, cancelled) {
		const finger = fingers.get(event.pointerId);
		if (!finger) return;
		fingers.delete(event.pointerId);
		finger.element?.classList.remove('held');

		if (finger.role === 'move') {
			stickPointer = null;
			restStick();
		} else if (finger.role === 'throw') {
			stopCharge();
			if (!cancelled) onThrow((performance.now() - chargeStart) / 1000);
		} else if (finger.role === 'jump') {
			touchMove.jump = false;
		}

		if (!cancelled) goFullscreen();
	}

	layer.addEventListener('pointerup', (event) => release(event, false));
	layer.addEventListener('pointercancel', (event) => release(event, true));
	layer.addEventListener('contextmenu', (event) => event.preventDefault()); // long-press menu

	// --- start ----------------------------------------------------------------------------------

	if (matchMedia('(hover: none) and (pointer: coarse)').matches) enable();
	// Touch laptops report a mouse as their main pointer: show the controls on the first touch.
	window.addEventListener('pointerdown', (event) => {
		if (event.pointerType === 'touch' && !document.body.classList.contains('touch')) enable();
	});
	window.addEventListener('resize', () => {
		if (stickPointer === null) restStick();
	});
}
