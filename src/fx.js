// 粒子特效 + WebAudio 合成音效（无需任何素材文件）
import * as THREE from 'three';
import { clamp, randRange } from './utils.js';

function makeCircleTexture() {
  const c = document.createElement('canvas');
  c.width = 32; c.height = 32;
  const ctx = c.getContext('2d');
  const grad = ctx.createRadialGradient(16, 16, 2, 16, 16, 16);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 32, 32);
  return new THREE.CanvasTexture(c);
}

export class Fx {
  constructor(scene) {
    this.scene = scene;
    this.particles = [];   // {sprite, vel, life, maxLife, grow, gravity}
    this.tracers = [];     // {line, life}
    this.circleTex = makeCircleTexture();
    this.audio = null;
    this.engineNodes = null;
    this.sirenNodes = null;
  }

  // ---------- 音频（首次用户点击后调用） ----------
  initAudio() {
    if (this.audio) return;
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    this.audio = ctx;
    // 共享白噪声 buffer
    const len = ctx.sampleRate;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    this.noiseBuf = buf;

    // 引擎：持续锯齿波，平时音量为 0
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.value = 50;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = 400;
    osc.connect(lp).connect(gain).connect(ctx.destination);
    osc.start();
    this.engineNodes = { osc, gain };

    // 警笛：双音交替
    const sOsc = ctx.createOscillator();
    sOsc.type = 'triangle';
    const sGain = ctx.createGain();
    sGain.gain.value = 0;
    sOsc.connect(sGain).connect(ctx.destination);
    sOsc.start();
    this.sirenNodes = { osc: sOsc, gain: sGain, t: 0 };
  }

  _noiseBurst({ dur = 0.15, vol = 0.3, filterType = 'bandpass', freq = 1500, q = 0.8 }) {
    if (!this.audio) return;
    const ctx = this.audio;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const f = ctx.createBiquadFilter();
    f.type = filterType; f.frequency.value = freq; f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
    src.connect(f).connect(g).connect(ctx.destination);
    src.start();
    src.stop(ctx.currentTime + dur + 0.05);
  }

  gunshot(vol = 0.25) { this._noiseBurst({ dur: 0.12, vol, freq: 1800 }); }

  explosionSound() {
    this._noiseBurst({ dur: 0.9, vol: 0.6, filterType: 'lowpass', freq: 250 });
    if (!this.audio) return;
    const ctx = this.audio;
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(120, ctx.currentTime);
    o.frequency.exponentialRampToValueAtTime(30, ctx.currentTime + 0.8);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.5, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.8);
    o.connect(g).connect(ctx.destination);
    o.start();
    o.stop(ctx.currentTime + 0.9);
  }

  crashSound(intensity = 0.3) { this._noiseBurst({ dur: 0.25, vol: clamp(intensity, 0.1, 0.5), filterType: 'lowpass', freq: 600 }); }

  // ratio: 0~1 油门转速；null 表示没在开车
  engine(ratio) {
    if (!this.engineNodes) return;
    const { osc, gain } = this.engineNodes;
    if (ratio == null) { gain.gain.value *= 0.9; return; }
    osc.frequency.value = 45 + ratio * 140;
    gain.gain.value = 0.05 + ratio * 0.06;
  }

  // dist: 最近警车距离；null 表示无警车
  siren(dist, dt) {
    if (!this.sirenNodes) return;
    const s = this.sirenNodes;
    if (dist == null) { s.gain.gain.value = 0; return; }
    s.t += dt;
    s.osc.frequency.value = (s.t % 1.0) < 0.5 ? 660 : 480;
    s.gain.gain.value = clamp(1 - dist / 120, 0, 1) * 0.08;
  }

  // ---------- 粒子 ----------
  _spawnSprite(pos, color, size, opts = {}) {
    const m = new THREE.SpriteMaterial({
      map: this.circleTex, color, transparent: true, opacity: opts.opacity ?? 1,
      depthWrite: false,
    });
    const s = new THREE.Sprite(m);
    s.position.copy(pos);
    s.scale.setScalar(size);
    this.scene.add(s);
    this.particles.push({
      sprite: s,
      vel: opts.vel || new THREE.Vector3(),
      life: 0,
      maxLife: opts.maxLife ?? 1,
      grow: opts.grow ?? 0,
      gravity: opts.gravity ?? 0,
    });
  }

  hitSpark(pos) {
    for (let i = 0; i < 4; i++) {
      this._spawnSprite(pos, 0xffe08a, 0.25, {
        vel: new THREE.Vector3(randRange(-3, 3), randRange(1, 4), randRange(-3, 3)),
        maxLife: 0.3, gravity: -9,
      });
    }
  }

  explosion(pos) {
    this.explosionSound();
    this._spawnSprite(pos.clone().setY(pos.y + 1.5), 0xffa531, 7, { maxLife: 0.45, grow: 18 });
    for (let i = 0; i < 18; i++) {
      this._spawnSprite(pos.clone().setY(pos.y + 1), Math.random() < 0.5 ? 0xff7722 : 0xffc04d, randRange(1, 2.5), {
        vel: new THREE.Vector3(randRange(-9, 9), randRange(3, 13), randRange(-9, 9)),
        maxLife: randRange(0.5, 1.0), gravity: -6,
      });
    }
    for (let i = 0; i < 10; i++) {
      this._spawnSprite(pos.clone().setY(pos.y + 2), 0x444444, randRange(2, 4), {
        vel: new THREE.Vector3(randRange(-2, 2), randRange(2, 5), randRange(-2, 2)),
        maxLife: randRange(1.2, 2.2), grow: 2, opacity: 0.6,
      });
    }
  }

  smoke(pos) {
    this._spawnSprite(pos, 0x555555, randRange(0.8, 1.4), {
      vel: new THREE.Vector3(randRange(-0.5, 0.5), randRange(1.5, 3), randRange(-0.5, 0.5)),
      maxLife: 1.4, grow: 1.5, opacity: 0.5,
    });
  }

  muzzle(pos) {
    this._spawnSprite(pos, 0xffe9a0, 0.5, { maxLife: 0.07, grow: 3 });
  }

  tracer(from, to, color = 0xfff2b0) {
    const geo = new THREE.BufferGeometry().setFromPoints([from, to]);
    const line = new THREE.Line(geo, new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.9 }));
    this.scene.add(line);
    this.tracers.push({ line, life: 0.08 });
  }

  update(dt) {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        this.scene.remove(p.sprite);
        p.sprite.material.dispose();
        this.particles.splice(i, 1);
        continue;
      }
      p.vel.y += p.gravity * dt;
      p.sprite.position.addScaledVector(p.vel, dt);
      if (p.grow) p.sprite.scale.addScalar(p.grow * dt);
      p.sprite.material.opacity = (1 - p.life / p.maxLife);
    }
    for (let i = this.tracers.length - 1; i >= 0; i--) {
      const t = this.tracers[i];
      t.life -= dt;
      if (t.life <= 0) {
        this.scene.remove(t.line);
        t.line.geometry.dispose();
        t.line.material.dispose();
        this.tracers.splice(i, 1);
      }
    }
  }
}
