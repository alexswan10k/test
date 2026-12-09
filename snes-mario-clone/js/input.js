'use strict';

/* Keyboard + gamepad input with per-step edge detection. */

class Input {
  constructor() {
    this.state = Object.create(null);
    this.pressed = Object.create(null);
    this.padPrev = Object.create(null);
    this.enabled = true;
    this.onFirstInput = null;
    this.firstInputFired = false;

    this.keyMap = {
      ArrowLeft: 'left', KeyA: 'left',
      ArrowRight: 'right', KeyD: 'right',
      ArrowDown: 'down', KeyS: 'down',
      ArrowUp: 'up', KeyW: 'up',
      Space: 'jump', KeyZ: 'jump', KeyK: 'jump',
      KeyX: 'run', KeyJ: 'run', ShiftLeft: 'run', ShiftRight: 'run',
      KeyC: 'spin', KeyL: 'spin',
      Enter: 'start', NumpadEnter: 'start',
      KeyP: 'pause', Escape: 'pause',
      KeyM: 'mute',
      KeyR: 'reset',
    };

    this._onKeyDown = this._onKeyDown.bind(this);
    this._onKeyUp = this._onKeyUp.bind(this);
    window.addEventListener('keydown', this._onKeyDown);
    window.addEventListener('keyup', this._onKeyUp);
    window.addEventListener('blur', () => this.releaseAll());
    window.addEventListener('pointerdown', () => this._firstInput());
  }

  _firstInput() {
    if (this.firstInputFired) return;
    this.firstInputFired = true;
    if (this.onFirstInput) this.onFirstInput();
  }

  _onKeyDown(event) {
    const action = this.keyMap[event.code];
    if (!action) return;
    if (event.code === 'Space' || event.code.startsWith('Arrow')) event.preventDefault();
    if (event.repeat) return;
    this._firstInput();
    if (!this.state[action]) this.pressed[action] = true;
    this.state[action] = true;
  }

  _onKeyUp(event) {
    const action = this.keyMap[event.code];
    if (!action) return;
    this.state[action] = false;
  }

  releaseAll() {
    this.state = Object.create(null);
    this.pressed = Object.create(null);
  }

  /* Poll gamepad on every rendered frame; edges are queued until a step consumes them. */
  poll() {
    if (!navigator.getGamepads) return;
    const pads = navigator.getGamepads();
    let pad = null;
    for (const candidate of pads) if (candidate && candidate.connected) { pad = candidate; break; }
    this.padState = Object.create(null);
    if (!pad) {
      this.padPrev = Object.create(null);
      return;
    }

    const axisX = pad.axes[0] || 0;
    const axisY = pad.axes[1] || 0;
    const held = {
      left: axisX < -0.35 || pad.buttons[14] && pad.buttons[14].pressed,
      right: axisX > 0.35 || pad.buttons[15] && pad.buttons[15].pressed,
      up: axisY < -0.5 || pad.buttons[12] && pad.buttons[12].pressed,
      down: axisY > 0.5 || pad.buttons[13] && pad.buttons[13].pressed,
      jump: !!(pad.buttons[0] && pad.buttons[0].pressed),
      spin: !!(pad.buttons[1] && pad.buttons[1].pressed),
      run: !!(pad.buttons[2] && pad.buttons[2].pressed) || !!(pad.buttons[3] && pad.buttons[3].pressed),
      start: !!(pad.buttons[9] && pad.buttons[9].pressed),
      pause: !!(pad.buttons[8] && pad.buttons[8].pressed),
      mute: false,
      reset: false,
    };

    for (const action in held) {
      if (held[action] && !this.padPrev[action]) {
        this._firstInput();
        this.pressed[action] = true;
      }
      this.padState[action] = held[action];
      this.padPrev[action] = held[action];
    }
  }

  down(action) {
    return !!this.state[action] || !!this.padState[action];
  }

  wasPressed(action) {
    return !!this.pressed[action];
  }

  endStep() {
    this.pressed = Object.create(null);
  }
}
