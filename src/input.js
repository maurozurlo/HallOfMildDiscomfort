// Keyboard and mouse. Holds which keys are down; reports looks, throws and key presses through callbacks.

export const keyStates = {};

let mouseDownTime = 0;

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

	document.addEventListener('mouseup', () => {
		if (document.pointerLockElement !== null) onThrow((performance.now() - mouseDownTime) / 1000);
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
