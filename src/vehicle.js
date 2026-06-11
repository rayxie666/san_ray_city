// 载具：街车物理 + 飞机飞行模型 + 损伤/爆炸
import * as THREE from 'three';
import { clamp, collideCircle, damp } from './utils.js';
import { makeVehicleMesh } from './models.js';

export const VEHICLE_PARAMS = {
  car:    { maxSpeed: 26, accel: 13, turn: 1.7, health: 100, camDist: 11, name: '轿车' },
  sports: { maxSpeed: 40, accel: 22, turn: 2.1, health: 100, camDist: 11, name: '跑车' },
  truck:  { maxSpeed: 19, accel: 8,  turn: 1.1, health: 180, camDist: 14, name: '卡车' },
  police: { maxSpeed: 33, accel: 18, turn: 2.0, health: 130, camDist: 11, name: '警车' },
  moto:   { maxSpeed: 36, accel: 20, turn: 2.5, health: 60,  camDist: 9,  name: '摩托车' },
  plane:  { maxSpeed: 75, accel: 12, turn: 0.9, health: 130, camDist: 26, name: '飞机' },
};

export class Vehicle {
  constructor(G, type, x, z, yaw = 0, color) {
    this.G = G;
    this.type = type;
    this.params = VEHICLE_PARAMS[type];
    this.model = makeVehicleMesh(type, color);
    this.group = this.model.group;
    this.group.rotation.order = 'YXZ';
    this.group.position.set(x, 0, z);
    this.yaw = yaw;
    this.speed = 0;
    this.health = this.params.health;
    this.alive = true;
    this.driver = null;
    this.ai = null;            // 'traffic' | 'police' | 'flee' | null
    this.throttle = 0;         // 飞机油门 0~1
    this.vy = 0;
    this.airborne = false;
    this.visRoll = 0;
    this.visPitch = 0;
    this.smokeTimer = 0;
    this.crashCooldown = 0;
    G.scene.add(this.group);
    G.registerTarget(this.group, (dmg, point, byPlayer) => {
      if (!this.alive) return;
      this.damage(dmg * 0.35, byPlayer);
      if (byPlayer && this.ai === 'police') G.crime(0.25, this.pos);
    });
  }

  get pos() { return this.group.position; }

  forwardX() { return Math.sin(this.yaw); }
  forwardZ() { return Math.cos(this.yaw); }

  /** controls: {throttle: -1~1, steer: -1~1, brake: bool, pitch: -1~1(飞机)} */
  update(dt, controls = {}) {
    if (!this.alive) return;
    this.crashCooldown = Math.max(0, this.crashCooldown - dt);

    if (this.type === 'plane') this._updatePlane(dt, controls);
    else this._updateGround(dt, controls);

    // 受损冒烟
    if (this.health < this.params.health * 0.45) {
      this.smokeTimer -= dt;
      if (this.smokeTimer <= 0) {
        this.smokeTimer = 0.15;
        this.G.fx.smoke(this.pos.clone().add(new THREE.Vector3(0, 1.2, this.forwardZ() * 1.5)));
      }
    }
    if (this.model.flash) this.model.flash(dt);
    this.G.world.clampToMap(this.pos);
  }

  _updateGround(dt, c) {
    const p = this.params;
    const throttle = c.throttle || 0;
    this.speed += throttle * p.accel * dt;
    // 自然阻力；松油门减速更快
    this.speed *= 1 - (throttle ? 0.35 : 1.1) * dt;
    if (c.brake) {
      this.speed = damp(this.speed, 0, 0.05, dt);
    }
    this.speed = clamp(this.speed, -p.maxSpeed * 0.4, p.maxSpeed);

    const steerEff = (c.steer || 0) * p.turn * (c.brake ? 1.5 : 1);
    this.yaw += steerEff * dt * clamp(this.speed / 10, -1, 1);

    this.pos.x += this.forwardX() * this.speed * dt;
    this.pos.z += this.forwardZ() * this.speed * dt;

    const impact = Math.abs(this.speed);
    if (collideCircle(this.pos, this.model.radius, this.G.world.colliders, 1)) {
      if (impact > 10 && this.crashCooldown <= 0) {
        this.crashCooldown = 0.5;
        this.damage(impact * 1.2, this.driver === this.G.player);
        this.G.fx.crashSound(impact / 30);
      }
      this.speed *= -0.25;
    }

    this.group.position.y = 0;
    this.group.rotation.set(0, this.yaw, damp(this.group.rotation.z, 0, 0.01, dt));
    for (const w of this.model.wheels) w.rotation.x += this.speed * dt / 0.38;
  }

  _updatePlane(dt, c) {
    const p = this.params;
    // 油门是状态量：W 加 S 减
    if ((c.throttle || 0) > 0) this.throttle = clamp(this.throttle + dt * 0.45, 0, 1);
    else if ((c.throttle || 0) < 0) this.throttle = clamp(this.throttle - dt * 0.7, 0, 1);

    const target = this.throttle * p.maxSpeed;
    this.speed = damp(this.speed, target, Math.pow(0.5, 1 / 2.2), dt);
    if (!this.airborne) this.speed *= 1 - 0.15 * dt;

    const pitchIn = c.pitch || 0;
    const canFly = this.speed > 26;
    if (canFly) {
      this.vy = damp(this.vy, pitchIn * this.speed * 0.4, 0.1, dt);
    } else if (this.airborne) {
      this.vy -= 9.8 * dt; // 失速下坠
    } else {
      this.vy = 0;
    }

    const turnEff = this.airborne ? 1 : clamp(this.speed / 18, 0, 1);
    this.yaw += (c.steer || 0) * p.turn * turnEff * dt;

    this.pos.x += this.forwardX() * this.speed * dt;
    this.pos.z += this.forwardZ() * this.speed * dt;
    this.pos.y += this.vy * dt;

    if (this.pos.y <= 0) {
      const hardLanding = this.vy < -14;
      this.pos.y = 0;
      if (hardLanding) { this.explode(); return; }
      this.vy = 0;
      this.airborne = false;
    } else {
      this.airborne = this.pos.y > 0.5;
    }
    this.pos.y = Math.min(this.pos.y, 400);

    // 楼宇碰撞（考虑高度，可以飞越）
    if (collideCircle(this.pos, this.model.radius, this.G.world.colliders, this.pos.y)) {
      if (Math.abs(this.speed) > 12) { this.explode(); return; }
      this.speed = 0;
    }

    this.visRoll = damp(this.visRoll, this.airborne ? -(c.steer || 0) * 0.5 : 0, 0.02, dt);
    this.visPitch = damp(this.visPitch, this.airborne ? -pitchIn * 0.3 : 0, 0.02, dt);
    this.group.rotation.set(this.visPitch, this.yaw, this.visRoll);
    this.model.prop.rotation.z += (4 + this.throttle * 50) * dt;
  }

  damage(n, byPlayer = false) {
    if (!this.alive) return;
    this.health -= n;
    if (this.health <= 0) this.explode(byPlayer);
  }

  explode(byPlayer = false) {
    if (!this.alive) return;
    this.alive = false;
    this.G.fx.explosion(this.pos);
    this.G.areaDamage(this.pos, 8, 70, this);
    if (this.ai === 'police' && byPlayer) this.G.crime(1.5, this.pos);
    // 弹出驾驶员
    if (this.driver === this.G.player) {
      this.G.player.exitVehicle(true);
      this.G.player.damage(45);
    }
    // 烧黑的残骸
    this.group.traverse(o => {
      if (o.isMesh) {
        o.material = Array.isArray(o.material)
          ? o.material.map(() => new THREE.MeshLambertMaterial({ color: 0x141414 }))
          : new THREE.MeshLambertMaterial({ color: 0x141414 });
      }
    });
    this.group.position.y = this.type === 'plane' ? Math.min(this.pos.y, 0) : 0;
    this.G.onVehicleDestroyed?.(this);
    // 25 秒后移除残骸
    setTimeout(() => this.dispose(), 25000);
  }

  dispose() {
    this.G.scene.remove(this.group);
    this.G.unregisterTarget(this.group);
    const i = this.G.vehicles.indexOf(this);
    if (i >= 0) this.G.vehicles.splice(i, 1);
  }
}

/** 载具间简易碰撞（球-球推开 + 撞击伤害） */
export function resolveVehicleCollisions(vehicles, fx) {
  for (let i = 0; i < vehicles.length; i++) {
    const a = vehicles[i];
    if (!a.alive || (a.type === 'plane' && a.pos.y > 3)) continue;
    for (let j = i + 1; j < vehicles.length; j++) {
      const b = vehicles[j];
      if (!b.alive || (b.type === 'plane' && b.pos.y > 3)) continue;
      const dx = b.pos.x - a.pos.x, dz = b.pos.z - a.pos.z;
      const minD = a.model.radius + b.model.radius - 0.5;
      const d2 = dx * dx + dz * dz;
      if (d2 >= minD * minD || d2 < 1e-6) continue;
      const d = Math.sqrt(d2);
      const push = (minD - d) / 2;
      const nx = dx / d, nz = dz / d;
      a.pos.x -= nx * push; a.pos.z -= nz * push;
      b.pos.x += nx * push; b.pos.z += nz * push;
      const rel = Math.abs(a.speed - b.speed);
      if (rel > 8 && a.crashCooldown <= 0 && b.crashCooldown <= 0) {
        a.crashCooldown = b.crashCooldown = 0.5;
        a.damage(rel * 0.8); b.damage(rel * 0.8);
        fx.crashSound(rel / 30);
      }
      a.speed *= 0.7; b.speed *= 0.7;
    }
  }
}
