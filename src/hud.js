// Debug readout in the top-left corner (styled in main.css).
export function createHud() {
	const el = document.createElement('div');
	el.id = 'hud';
	document.body.appendChild(el);

	return {
		update(position, cameraMode) {
			el.textContent = `${position.x.toFixed(2)}, ${position.y.toFixed(2)}, ${position.z.toFixed(2)} · ${cameraMode}`;
		},
	};
}
