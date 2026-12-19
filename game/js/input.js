// input.js — keyboard and mouse-drag steering, translated into the
// pitch / roll / throttle axes the flight model consumes.

export function makeInput(canvas, hooks) {
  const keys = new Set();
  const drag = { active: false, startX: 0, startY: 0, dx: 0, dy: 0 };

  const steerKeys = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'];
  addEventListener('keydown', (event) => {
    if (steerKeys.includes(event.code)) event.preventDefault();
    if (event.repeat) return;
    keys.add(event.code);
    if (event.code === 'KeyC') hooks.onToggleView();
    if (event.code === 'KeyR') hooks.onRestart();
    if (event.code === 'KeyP') hooks.onPause();
    if (event.code === 'KeyM') hooks.onMute();
    if (event.code === 'Enter') hooks.onStart();
    hooks.onAnyInput();
  });
  addEventListener('keyup', (event) => keys.delete(event.code));
  addEventListener('blur', () => keys.clear());

  canvas.addEventListener('pointerdown', (event) => {
    drag.active = true;
    drag.startX = event.clientX;
    drag.startY = event.clientY;
    drag.dx = 0;
    drag.dy = 0;
    canvas.setPointerCapture(event.pointerId);
    hooks.onAnyInput();
  });
  canvas.addEventListener('pointermove', (event) => {
    if (!drag.active) return;
    drag.dx = event.clientX - drag.startX;
    drag.dy = event.clientY - drag.startY;
  });
  const endDrag = () => { drag.active = false; drag.dx = 0; drag.dy = 0; };
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);

  const axis = (negative, positive) =>
    (positive.some((k) => keys.has(k)) ? 1 : 0) - (negative.some((k) => keys.has(k)) ? 1 : 0);

  return {
    read() {
      let pitch = axis(['KeyS', 'ArrowDown'], ['KeyW', 'ArrowUp']);
      let roll = axis(['KeyA', 'ArrowLeft'], ['KeyD', 'ArrowRight']);
      if (drag.active) {
        roll = Math.max(-1, Math.min(1, drag.dx / 130));
        pitch = Math.max(-1, Math.min(1, -drag.dy / 130));
      }
      return {
        pitch,
        roll,
        throttle: axis(['ControlLeft', 'ControlRight', 'Minus'], ['ShiftLeft', 'ShiftRight', 'Equal']),
        brake: keys.has('Space'),
      };
    },
  };
}
