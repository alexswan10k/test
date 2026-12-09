'use strict';

class Camera {
  constructor() {
    this.x = 0;
    this.look = 0;
  }

  snap(target, level) {
    this.look = 0;
    this.x = clamp(target.cx - VIEW_W * 0.42, 0, Math.max(0, level.pixelW - VIEW_W));
  }

  update(target, level) {
    const lookTarget = clamp(target.vx * 13, -44, 44);
    this.look = lerp(this.look, lookTarget, 0.05);
    const desired = target.cx - VIEW_W * 0.44 + this.look;
    this.x = lerp(this.x, desired, 0.14);
    this.x = clamp(this.x, 0, Math.max(0, level.pixelW - VIEW_W));
  }
}
