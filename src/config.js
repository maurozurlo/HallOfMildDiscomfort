// Tunables shared across modules.

export const GRAVITY = 30;

// Physics runs in several substeps per frame so fast heads don't pass through walls.
export const STEPS_PER_FRAME = 5;
export const MAX_FRAME_TIME = 0.05; // seconds; longer frames (tab switch, hitch) are clamped

export const MOUSE_SENSITIVITY = 1 / 500; // radians per pixel of mouse movement
export const TOUCH_LOOK_SENSITIVITY = 1 / 200; // radians per pixel of finger drag

export const NUM_HEADS = 100;

// Falling below this height sends the player back to the world origin.
export const OUT_OF_BOUNDS_Y = -25;
