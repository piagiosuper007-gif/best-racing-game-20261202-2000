// SENJA GP — input: keyboard + klik, poll per frame.
export const ACTION_CONFIRM = 'confirm';
export const ACTION_PAUSE = 'pause';
export const ACTION_MUTE = 'mute';

export function createInput(canvas) {
  const down = new Set();
  const pressed = new Set();
  let click = false;

  function onKey(e) {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
    if (!e.repeat) pressed.add(e.code);
    down.add(e.code);
  }
  function onKeyUp(e) {
    down.delete(e.code);
  }
  function onClick() {
    click = true;
  }
  window.addEventListener('keydown', onKey);
  window.addEventListener('keyup', onKeyUp);
  canvas.addEventListener('pointerdown', onClick);

  return {
    // -1 kiri, 0 lurus, 1 kanan (panah atau A/D).
    steer() {
      const left = down.has('ArrowLeft') || down.has('KeyA');
      const right = down.has('ArrowRight') || down.has('KeyD');
      return (right ? 1 : 0) - (left ? 1 : 0);
    },
    gas() {
      return down.has('ArrowUp') || down.has('KeyW');
    },
    brake() {
      return down.has('ArrowDown') || down.has('KeyS') || down.has('Space');
    },
    nitro() {
      return down.has('ShiftLeft') || down.has('ShiftRight');
    },
    consumePressed(code) {
      if (pressed.has(code)) {
        pressed.delete(code);
        return true;
      }
      return false;
    },
    poll() {
      const c = click;
      click = false;
      return { click: c };
    },
    // Dipanggil sekali di akhir tiap frame: tombol yang ditekan tapi tidak
    // dikonsumsi layar mana pun dibuang, supaya tidak bocor ke frame berikut.
    endFrame() {
      pressed.clear();
    },
  };
}
