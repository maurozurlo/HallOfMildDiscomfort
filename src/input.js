// Keyboard and mouse. Holds which keys are down; reports looks, throws and key presses through callbacks.
// Touch controls (touch.js) write the joystick and jump button into `touchMove`.

export const keyStates = {};
export const touchMove = { forward: 0, right: 0, jump: false };

let mouseDownTime = 0;

// Keyboard and joystick combined, as { forward, right, jump } (see applyControls()).
export function readMovement(out) {
	const key = (code) => (keyStates[code] ? 1 : 0);
	out.forward = key('KeyW') - key('KeyS') + touchMove.forward;
	out.right = key('KeyD') - key('KeyA') + touchMove.right;
	out.jump = Boolean(keyStates['Space']) || touchMove.jump;
	return out;
}

export function initInput(container, { onLook, onThrow, onKeyPress }) {
	document.addEventListener('keydown', (event) => {
		keyStates[event.code] = true;
		onKeyPress(event);
	});

	document.addEventListener('keyup', (event) => {
		keyStates[event.code] = false;
	});

	container.addEventListener('mousedown', () => {
		document.body.requestPointerLock();
		mouseDownTime = performance.now();
	});

	// Only while the mouse is captured. Phones fake a mouseup after every tap, and iOS has no pointer
	// lock at all (pointerLockElement is undefined there), so a looser check throws on every tap.
	document.addEventListener('mouseup', () => {
		if (document.pointerLockElement === document.body) onThrow((performance.now() - mouseDownTime) / 1000);
	});

	document.body.addEventListener('mousemove', (event) => {
		if (document.pointerLockElement === document.body) onLook(event.movementX, event.movementY);
	});
}

// Typed-letter cheat codes, e.g. createCheats({ idkfa: () => ... }).
export function createCheats(cheats, bufferLength = 10) {
	let buffer = '';

	return (event) => {
		const key = event.key.toLowerCase();
		if (key.length !== 1 || key < 'a' || key > 'z') return;

		buffer = (buffer + key).slice(-bufferLength);

		for (const [code, effect] of Object.entries(cheats)) {
			if (buffer.includes(code)) {
				effect();
				buffer = '';
				return;
			}
		}
	};
}
