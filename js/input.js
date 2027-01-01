// Keyboard + optional Gamepad input handler with charge timers

const KEY_TO_ACTION = {
  ArrowUp: 'up',
  ArrowDown: 'down',
  ArrowLeft: 'left',
  ArrowRight: 'right',
  KeyX: 'pass',
  KeyJ: 'pass',
  KeyA: 'shoot',
  KeyK: 'shoot',
  KeyD: 'long',
  KeyL: 'long',
  KeyW: 'through',
  KeyI: 'through',
  KeyE: 'sprint',
  ShiftLeft: 'sprint',
  ShiftRight: 'sprint',
  KeyQ: 'switch',
  Tab: 'switch',
  KeyC: 'finesse',
  KeyZ: 'mentality',
  Space: 'pause',
  Escape: 'pause',
  KeyV: 'zoom',
  KeyM: 'mute',
  KeyF: 'fullscreen',
};

const PREVENT_KEYS = new Set([
  'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'Tab',
]);

export class InputManager {
  constructor() {
    this.down = new Set();
    this.justPressed = new Set();
    this.justReleased = new Set();
    this.releasedPower = {};
    this.touchMove = { x: 0, y: 0 };
    this.charge = {
      shoot: 0,
      long: 0,
      pass: 0,
    };
    this.maxChargeTime = 0.72; // seconds to reach 100% power

    this.onKeyDown = (e) => {
      if (PREVENT_KEYS.has(e.code)) {
        e.preventDefault();
      }
      if (e.repeat) return;
      const action = KEY_TO_ACTION[e.code];
      if (!action) return;
      if (!this.down.has(action)) {
        this.down.add(action);
        this.justPressed.add(action);
      }
    };

    this.onKeyUp = (e) => {
      const action = KEY_TO_ACTION[e.code];
      if (!action) return;
      if (this.down.has(action)) {
        this.down.delete(action);
        this.justReleased.add(action);
        if (action in this.charge) {
          this.releasedPower[action] = Math.max(0.12, this.charge[action]);
          this.charge[action] = 0;
        }
      }
    };

    this.onBlur = () => {
      this.down.clear();
      this.touchMove.x = 0;
      this.touchMove.y = 0;
      this.charge.shoot = 0;
      this.charge.long = 0;
      this.charge.pass = 0;
    };

    window.addEventListener('keydown', this.onKeyDown, { passive: false });
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
  }

  pollGamepad() {
    if (!navigator.getGamepads) return null;
    const pads = navigator.getGamepads();
    for (let i = 0; i < pads.length; i++) {
      if (pads[i]) return pads[i];
    }
    return null;
  }

  update(dt) {
    // Update keyboard charge timers
    ['shoot', 'long', 'pass'].forEach((act) => {
      if (this.down.has(act)) {
        const rate = act === 'pass' ? 1.05 : 1.0;
        this.charge[act] = Math.min(1, this.charge[act] + (dt / this.maxChargeTime) * rate);
      }
    });
  }

  setTouchMove(x, y) {
    this.touchMove.x = Math.max(-1, Math.min(1, x));
    this.touchMove.y = Math.max(-1, Math.min(1, y));
  }

  setVirtualAction(action, isDown) {
    if (isDown) {
      if (!this.down.has(action)) {
        this.down.add(action);
        this.justPressed.add(action);
      }
    } else if (this.down.has(action)) {
      this.down.delete(action);
      this.justReleased.add(action);
      if (action in this.charge) {
        this.releasedPower[action] = Math.max(0.12, this.charge[action]);
        this.charge[action] = 0;
      }
    }
  }

  getMoveVector() {
    let x = 0;
    let y = 0;
    if (this.down.has('left')) x -= 1;
    if (this.down.has('right')) x += 1;
    if (this.down.has('up')) y -= 1;
    if (this.down.has('down')) y += 1;

    // Virtual touch joystick
    if (Math.hypot(this.touchMove.x, this.touchMove.y) > 0.08) {
      x = this.touchMove.x;
      y = this.touchMove.y;
    }

    // Optional gamepad left stick support
    const gp = this.pollGamepad();
    if (gp && Math.hypot(gp.axes[0] || 0, gp.axes[1] || 0) > 0.22) {
      x = gp.axes[0];
      y = gp.axes[1];
    }

    const len = Math.hypot(x, y);
    if (len > 1) {
      x /= len;
      y /= len;
    }
    return { x, y, mag: Math.min(1, len) };
  }

  isDown(action) {
    return this.down.has(action);
  }

  consumePress(action) {
    if (this.justPressed.has(action)) {
      this.justPressed.delete(action);
      return true;
    }
    return false;
  }

  consumeRelease(action) {
    if (this.justReleased.has(action)) {
      this.justReleased.delete(action);
      const p = this.releasedPower[action] ?? 0.35;
      delete this.releasedPower[action];
      return p;
    }
    return null;
  }

  endFrame() {
    this.justPressed.clear();
    this.justReleased.clear();
    this.releasedPower = {};
  }

  getActiveCharge() {
    if (this.down.has('shoot') && this.charge.shoot > 0.04) {
      return { type: 'shoot', value: this.charge.shoot };
    }
    if (this.down.has('long') && this.charge.long > 0.04) {
      return { type: 'long', value: this.charge.long };
    }
    if (this.down.has('pass') && this.charge.pass > 0.08) {
      return { type: 'pass', value: this.charge.pass };
    }
    return null;
  }

  destroy() {
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
  }
}
