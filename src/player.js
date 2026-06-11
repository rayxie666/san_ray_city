// 玩家：第三人称移动、跳跃、上下车、生命与重生
import * as THREE from 'three';
import { clamp, collideCircle, damp, angleLerp } from './utils.js';
import { makeHuman } from './models.js';

export class Player {
  constructor(G) {
    this.G = G;
    this.human = makeHuman({ shirt: 0x2e86ab, pants: 0x23272e });
    this.pos = this.human.group.position;
    this.pos.set(G.world.garagePos.x, 0, G.world.garagePos.z + 14);
    this.yaw = 0;
    this.vy = 0;
    this.onGround = true;
    this.health = 100;
    this.money = 0;
    this.ammo = 120;
    this.vehicle = null;
    this.dead = false;
    this.shootTimer = 0;   // 最近开过枪 → 面朝镜头方向
    this.regenDelay = 0;
    G.scene.add(this.human.group);
  }

  update(dt) {
    if (this.dead) return;
    const { input, world } = this.G;

    // 缓慢回血到 50
    this.regenDelay = Math.max(0, this.regenDelay - dt);
    if (this.regenDelay <= 0 && this.health < 50) this.health = Math.min(50, this.health + 3 * dt);
    this.shootTimer = Math.max(0, this.shootTimer - dt);

    if (this.vehicle) {
      this.pos.copy(this.vehicle.pos);
      return;
    }

    // 相对镜头方向移动
    const camYaw = this.G.camCtl.yaw;
    let mx = 0, mz = 0;
    if (input.down('KeyW')) { mx -= Math.sin(camYaw); mz -= Math.cos(camYaw); }
    if (input.down('KeyS')) { mx += Math.sin(camYaw); mz += Math.cos(camYaw); }
    if (input.down('KeyA')) { mx -= Math.cos(camYaw); mz += Math.sin(camYaw); }
    if (input.down('KeyD')) { mx += Math.cos(camYaw); mz -= Math.sin(camYaw); }

    const len = Math.hypot(mx, mz);
    const running = input.down('ShiftLeft') || input.down('ShiftRight');
    const speed = len > 0 ? (running ? 8 : 4.2) : 0;
    if (len > 0) {
      mx /= len; mz /= len;
      this.pos.x += mx * speed * dt;
      this.pos.z += mz * speed * dt;
      this.yaw = angleLerp(this.yaw, Math.atan2(mx, mz), 1 - Math.pow(0.0001, dt));
    }
    // 刚开枪时面朝准星方向
    if (this.shootTimer > 0) this.yaw = camYaw + Math.PI;

    // 跳跃 / 重力
    if (input.wasPressed('Space') && this.onGround) { this.vy = 6.5; this.onGround = false; }
    this.vy -= 18 * dt;
    this.pos.y += this.vy * dt;
    if (this.pos.y <= 0) { this.pos.y = 0; this.vy = 0; this.onGround = true; }

    collideCircle(this.pos, 0.5, world.colliders, this.pos.y);
    world.clampToMap(this.pos);

    this.human.group.rotation.y = this.yaw;
    this.human.animate(dt, clamp(speed / 8, 0, 1), this.shootTimer > 0);
  }

  // 世界坐标的枪口位置
  gunTipWorld() {
    const v = new THREE.Vector3();
    this.human.gun.getWorldPosition(v);
    return v;
  }

  damage(n) {
    if (this.dead) return;
    this.health -= n;
    this.regenDelay = 5;
    this.G.hud.flashDamage();
    if (this.health <= 0) this.die();
  }

  die() {
    if (this.dead) return;
    this.dead = true;
    this.health = 0;
    this.human.die();
    this.G.onPlayerDied();
  }

  respawn() {
    const h = this.G.world.hospitalPos;
    if (this.vehicle) this.exitVehicle(true);
    this.dead = false;
    this.health = 100;
    this.money = Math.max(0, this.money - 300);
    this.human.group.rotation.set(0, 0, 0);
    this.pos.set(h.x, 0, h.z + 18);
    this.vy = 0;
    this.G.state.wanted = 0;
  }

  enterVehicle(v) {
    if (v.driver || !v.alive) return;
    this.vehicle = v;
    v.driver = this;
    this.human.group.visible = false;
  }

  exitVehicle(force = false) {
    const v = this.vehicle;
    if (!v) return;
    if (!force && v.type === 'plane' && v.pos.y > 2) return; // 飞行中不能跳机
    v.driver = null;
    this.vehicle = null;
    this.human.group.visible = true;
    // 在车左侧下车
    this.pos.set(
      v.pos.x - Math.cos(v.yaw) * (v.model.radius + 0.8),
      0,
      v.pos.z + Math.sin(v.yaw) * (v.model.radius + 0.8),
    );
    collideCircle(this.pos, 0.5, this.G.world.colliders, 0);
    this.vy = 0;
  }
}
