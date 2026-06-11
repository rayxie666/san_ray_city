// 键盘 + 鼠标(指针锁定)输入

export class Input {
  constructor() {
    this.keys = new Set();      // 按住中
    this.pressed = new Set();   // 本帧刚按下
    this.mouseDX = 0;
    this.mouseDY = 0;
    this.shootHeld = false;
    this.locked = false;

    window.addEventListener('keydown', (e) => {
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
      if (!e.repeat) {
        this.keys.add(e.code);
        this.pressed.add(e.code);
      }
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => { this.keys.clear(); this.shootHeld = false; });

    window.addEventListener('mousemove', (e) => {
      if (!this.locked) return;
      this.mouseDX += e.movementX;
      this.mouseDY += e.movementY;
    });
    window.addEventListener('mousedown', (e) => {
      if (e.button === 0 && this.locked) this.shootHeld = true;
    });
    window.addEventListener('mouseup', (e) => {
      if (e.button === 0) this.shootHeld = false;
    });
    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement != null;
      if (!this.locked) { this.keys.clear(); this.shootHeld = false; }
    });
  }

  down(code) { return this.keys.has(code); }
  wasPressed(code) { return this.pressed.has(code); }

  consumeMouse() {
    const d = [this.mouseDX, this.mouseDY];
    this.mouseDX = 0; this.mouseDY = 0;
    return d;
  }

  endFrame() { this.pressed.clear(); }
}
