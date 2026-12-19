// Keyboard and mouse controls. Arrows or WASD-ish stick, mouse steers by
// offset from screen centre, wheel works the throttle.

export function createInput(canvas) {
  const keys = new Set();
  const state = {
    pitch: 0, // -1 nose down .. 1 climb
    roll: 0, // -1 bank left .. 1 bank right
    throttleDelta: 0,
    brake: false,
    mouseSteer: false,
    mouseX: 0,
    mouseY: 0,
    pressed: new Set(), // one-shot keys, drained by the shell
  };

  window.addEventListener('keydown', (e) => {
    const k = e.key.toLowerCase();
    if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
    if (!keys.has(k)) state.pressed.add(k);
    keys.add(k);
  });
  window.addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
  window.addEventListener('blur', () => keys.clear());

  canvas.addEventListener('pointermove', (e) => {
    const r = canvas.getBoundingClientRect();
    state.mouseX = ((e.clientX - r.left) / r.width) * 2 - 1;
    state.mouseY = ((e.clientY - r.top) / r.height) * 2 - 1;
    if (e.pointerType === 'mouse') state.mouseSteer = true;
  });
  canvas.addEventListener('pointerdown', (e) => {
    state.pressed.add('pointer');
    if (e.pointerType !== 'mouse') {
      const r = canvas.getBoundingClientRect();
      state.mouseX = ((e.clientX - r.left) / r.width) * 2 - 1;
      state.mouseY = ((e.clientY - r.top) / r.height) * 2 - 1;
      state.mouseSteer = true;
    }
  });
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    state.throttleDelta += e.deltaY < 0 ? 2.2 : -2.2;
  }, { passive: false });

  const dead = (v, zone = 0.09) => (Math.abs(v) < zone ? 0 : v);

  /** Fold held keys and mouse position into one control sample. */
  state.sample = () => {
    let pitch = 0;
    let roll = 0;
    if (keys.has('arrowup')) pitch += 1;
    if (keys.has('arrowdown')) pitch -= 1;
    if (keys.has('arrowleft') || keys.has('a')) roll -= 1;
    if (keys.has('arrowright') || keys.has('d')) roll += 1;
    if (pitch === 0 && roll === 0 && state.mouseSteer) {
      roll = dead(state.mouseX * 1.5);
      pitch = dead(-state.mouseY * 1.5);
    }
    let throttleDelta = state.throttleDelta;
    state.throttleDelta = 0;
    if (keys.has('w') || keys.has('shift')) throttleDelta += 1;
    if (keys.has('s') || keys.has('control')) throttleDelta -= 1;
    if (keys.has('x')) throttleDelta -= 3; // chop the throttle
    state.pitch = pitch;
    state.roll = Math.max(-1, Math.min(1, roll));
    state.brake = keys.has('b') || keys.has(' ');
    return { pitch: state.pitch, roll: state.roll, throttleDelta, brake: state.brake };
  };

  state.takePressed = () => {
    const out = new Set(state.pressed);
    state.pressed.clear();
    return out;
  };

  return state;
}
