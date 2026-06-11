// NPC：行人、车流、警察追捕、任务敌人
import * as THREE from 'three';
import { clamp, randRange, randPick, dist2D, normalizeAngle, angleLerp } from './utils.js';
import { makeHuman } from './models.js';
import { Vehicle } from './vehicle.js';

const SHIRTS = [0xb5651d, 0x7d5ba6, 0x4d8b8b, 0xa83f4e, 0x5b8c5a, 0x8c8c5b, 0x4a6fa5, 0xc97b9c];
const PANTS = [0x2e3440, 0x4a4036, 0x33424f, 0x55504a];

// ---------- 行人 ----------
class Ped {
  constructor(G, x, z) {
    this.G = G;
    this.human = makeHuman({ shirt: randPick(SHIRTS), pants: randPick(PANTS), skin: randPick([0xd9a679, 0xc68863, 0x8d5524, 0xefcfae]) });
    this.pos = this.human.group.position;
    this.pos.set(x, 0, z);
    this.state = 'walk';
    this.target = null;
    this.idle = randRange(0, 2);
    this.fleeFrom = null;
    this.fleeTime = 0;
    this.health = 50;
    this.dead = false;
    this.deadTime = 0;
    G.scene.add(this.human.group);
    G.registerTarget(this.human.group, (dmg, pt, byPlayer) => this.onHit(dmg, byPlayer));
  }

  onHit(dmg, byPlayer) {
    if (this.dead) return;
    this.health -= dmg;
    if (this.health <= 0) this.die(byPlayer);
    else this.flee(this.G.player.pos);
  }

  flee(from) {
    if (this.dead) return;
    this.state = 'flee';
    this.fleeFrom = { x: from.x, z: from.z };
    this.fleeTime = randRange(4, 7);
  }

  die(byPlayer) {
    if (this.dead) return;
    this.dead = true;
    this.human.die();
    this.G.unregisterTarget(this.human.group);
    if (byPlayer) {
      this.G.crime(1, this.pos);
      this.G.player.money += 10 + ((Math.random() * 30) | 0);
      this.G.player.ammo += 8;
    }
  }

  update(dt) {
    if (this.dead) { this.deadTime += dt; return; }
    const G = this.G;

    // 被玩家的车撞
    const pv = G.player.vehicle;
    if (pv && pv.alive && Math.abs(pv.speed) > 6 &&
        dist2D(pv.pos.x, pv.pos.z, this.pos.x, this.pos.z) < pv.model.radius + 0.4) {
      this.die(true);
      return;
    }

    let speed = 0;
    if (this.state === 'flee') {
      this.fleeTime -= dt;
      if (this.fleeTime <= 0) { this.state = 'walk'; this.target = null; }
      else {
        const dx = this.pos.x - this.fleeFrom.x, dz = this.pos.z - this.fleeFrom.z;
        const d = Math.hypot(dx, dz) || 1;
        speed = 4.5;
        this.pos.x += (dx / d) * speed * dt;
        this.pos.z += (dz / d) * speed * dt;
        this.human.group.rotation.y = Math.atan2(dx, dz);
      }
    } else {
      if (this.idle > 0) { this.idle -= dt; }
      else {
        if (!this.target || dist2D(this.pos.x, this.pos.z, this.target.x, this.target.z) < 1) {
          this.target = G.world.randomSidewalkPointNear(this.pos.x, this.pos.z, 80);
          if (Math.random() < 0.3) this.idle = randRange(1, 3);
        }
        const dx = this.target.x - this.pos.x, dz = this.target.z - this.pos.z;
        const d = Math.hypot(dx, dz) || 1;
        speed = 1.5;
        this.pos.x += (dx / d) * speed * dt;
        this.pos.z += (dz / d) * speed * dt;
        this.human.group.rotation.y = angleLerp(this.human.group.rotation.y, Math.atan2(dx, dz), 0.15);
      }
    }
    this.human.animate(dt, clamp(speed / 4.5, 0, 1));
  }

  dispose() {
    this.G.scene.remove(this.human.group);
    this.G.unregisterTarget(this.human.group);
  }
}

// ---------- 任务敌人 ----------
class Enemy {
  constructor(G, x, z) {
    this.G = G;
    this.human = makeHuman({ shirt: 0xb03030, pants: 0x1c1c1c });
    this.pos = this.human.group.position;
    this.pos.set(x, 0, z);
    this.home = { x, z };
    this.health = 100;
    this.dead = false;
    this.shootCd = randRange(1, 2.5);
    this.strafeDir = Math.random() < 0.5 ? 1 : -1;
    this.strafeT = randRange(1, 2);
    G.scene.add(this.human.group);
    G.registerTarget(this.human.group, (dmg) => this.hit(dmg));
  }

  hit(dmg) {
    if (this.dead) return;
    this.health -= dmg;
    if (this.health <= 0) {
      this.dead = true;
      this.human.die();
      this.G.unregisterTarget(this.human.group);
      this.G.player.money += 50;
      this.G.player.ammo += 15;
    }
  }

  update(dt) {
    if (this.dead) return;
    const G = this.G;
    const p = G.player;
    const dx = p.pos.x - this.pos.x, dz = p.pos.z - this.pos.z;
    const dist = Math.hypot(dx, dz);
    const faceYaw = Math.atan2(dx, dz);
    this.human.group.rotation.y = faceYaw;

    // 左右走位，不离巢太远
    this.strafeT -= dt;
    if (this.strafeT <= 0) { this.strafeT = randRange(1, 2.5); this.strafeDir *= -1; }
    let moving = 0;
    if (dist < 70) {
      const sx = Math.cos(faceYaw) * this.strafeDir, sz = -Math.sin(faceYaw) * this.strafeDir;
      this.pos.x += sx * 2 * dt;
      this.pos.z += sz * 2 * dt;
      if (dist2D(this.pos.x, this.pos.z, this.home.x, this.home.z) > 14) {
        this.pos.x += (this.home.x - this.pos.x) * dt * 0.8;
        this.pos.z += (this.home.z - this.pos.z) * dt * 0.8;
      }
      moving = 0.5;
    }

    // 开火
    this.shootCd -= dt;
    if (dist < 55 && this.shootCd <= 0 && !p.dead) {
      this.shootCd = randRange(1.2, 2.2);
      const from = this.pos.clone().setY(1.4);
      const to = p.vehicle ? p.vehicle.pos.clone().setY(1) : p.pos.clone().setY(1.3);
      to.x += randRange(-1.5, 1.5); to.z += randRange(-1.5, 1.5);
      G.fx.tracer(from, to, 0xff8866);
      G.fx.gunshot(0.12);
      if (Math.random() < clamp(1 - dist / 70, 0.15, 0.8)) {
        if (p.vehicle) p.vehicle.damage(6);
        else p.damage(8);
      }
    }
    this.human.animate(dt, moving, true);
  }

  dispose() {
    this.G.scene.remove(this.human.group);
    this.G.unregisterTarget(this.human.group);
  }
}

// ---------- NPC 总管 ----------
export class NpcSystem {
  constructor(G) {
    this.G = G;
    this.peds = [];
    this.traffic = [];
    this.police = [];
    this.enemies = [];
    this.fleeing = [];      // 任务逃逸车辆
    this.policeSpawnCd = 0;
    this.maxPeds = 32;
    this.maxTraffic = 12;
  }

  populate() {
    for (let i = 0; i < this.maxPeds; i++) {
      const p = this.G.world.randomSidewalkPoint();
      this.peds.push(new Ped(this.G, p.x, p.z));
    }
    for (let i = 0; i < this.maxTraffic; i++) this._spawnTrafficCar();
  }

  _spawnTrafficCar() {
    const G = this.G;
    const lines = G.world.gridLines;
    const I = (Math.random() * lines.length) | 0;
    const J = (Math.random() * lines.length) | 0;
    const type = randPick(['car', 'car', 'car', 'sports', 'truck']);
    const color = randPick([0x9aa5b0, 0x7a5230, 0x3c6e91, 0x8c3838, 0x4f6f52, 0xd0d0c8, 0x444a52]);
    const v = new Vehicle(G, type, lines[I], lines[J], 0, color);
    v.ai = 'traffic';
    v.gridI = I; v.gridJ = J;
    v.dirI = 0; v.dirJ = 0;
    v.targetPt = null;
    this.traffic.push(v);
    return v;
  }

  _pickNextWaypoint(v) {
    const lines = this.G.world.gridLines;
    const n = lines.length;
    const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]]
      .filter(([di, dj]) => !(di === -v.dirI && dj === -v.dirJ && (v.dirI || v.dirJ)))
      .filter(([di, dj]) => v.gridI + di >= 0 && v.gridI + di < n && v.gridJ + dj >= 0 && v.gridJ + dj < n);
    const [di, dj] = dirs.length ? randPick(dirs) : [-v.dirI, -v.dirJ];
    v.dirI = di; v.dirJ = dj;
    v.gridI += di; v.gridJ += dj;
    // 右侧车道偏移
    v.targetPt = { x: lines[v.gridI] - dj * 3.2, z: lines[v.gridJ] + di * 3.2 };
  }

  _aiTraffic(v, dt) {
    const G = this.G;
    if (!v.targetPt) this._pickNextWaypoint(v);
    const dx = v.targetPt.x - v.pos.x, dz = v.targetPt.z - v.pos.z;
    if (Math.hypot(dx, dz) < 6) this._pickNextWaypoint(v);
    const desired = Math.atan2(dx, dz);
    const steer = clamp(normalizeAngle(desired - v.yaw) * 2.5, -1, 1);

    // 前方有障碍就刹车
    let throttle = 0.55;
    const fx = v.forwardX(), fz = v.forwardZ();
    const obstacles = [...this.traffic, ...G.vehicles, ...this.police];
    for (const o of obstacles) {
      if (o === v || !o.alive) continue;
      const ox = o.pos.x - v.pos.x, oz = o.pos.z - v.pos.z;
      const ahead = ox * fx + oz * fz;
      const side = Math.abs(ox * fz - oz * fx);
      if (ahead > 0 && ahead < 10 && side < 3) { throttle = -0.6; break; }
    }
    const p = G.player;
    if (!p.vehicle) {
      const ox = p.pos.x - v.pos.x, oz = p.pos.z - v.pos.z;
      const ahead = ox * fx + oz * fz;
      if (ahead > 0 && ahead < 9 && Math.abs(ox * fz - oz * fx) < 2.5) throttle = -0.8;
    }
    v.update(dt, { throttle, steer });
  }

  _aiPolice(v, dt) {
    const G = this.G;
    const target = G.player.vehicle ? G.player.vehicle.pos : G.player.pos;
    const dx = target.x - v.pos.x, dz = target.z - v.pos.z;
    const dist = Math.hypot(dx, dz);
    const desired = Math.atan2(dx, dz);
    const steer = clamp(normalizeAngle(desired - v.yaw) * 2.5, -1, 1);
    const throttle = dist > 12 ? 1 : (Math.abs(v.speed) > 5 ? -0.5 : 0.2);
    v.update(dt, { throttle, steer });

    v.shootCd = (v.shootCd ?? 1) - dt;
    if (dist < 30 && v.shootCd <= 0 && !G.player.dead && Math.floor(G.state.wanted) >= 1) {
      v.shootCd = randRange(1.2, 2);
      const from = v.pos.clone().setY(1.3);
      const to = target.clone().setY(1.2);
      to.x += randRange(-1.5, 1.5); to.z += randRange(-1.5, 1.5);
      G.fx.tracer(from, to, 0x9db8ff);
      G.fx.gunshot(0.1);
      if (Math.random() < clamp(1 - dist / 40, 0.15, 0.65)) {
        if (G.player.vehicle) G.player.vehicle.damage(5);
        else G.player.damage(7);
      }
    }
  }

  _aiFlee(v, dt) {
    const G = this.G;
    if (!v.fleeTarget || dist2D(v.pos.x, v.pos.z, v.fleeTarget.x, v.fleeTarget.z) < 12) {
      v.fleeTarget = G.world.randomIntersection(p =>
        dist2D(p.x, p.z, G.player.pos.x, G.player.pos.z) > 100);
    }
    const dx = v.fleeTarget.x - v.pos.x, dz = v.fleeTarget.z - v.pos.z;
    const desired = Math.atan2(dx, dz);
    const steer = clamp(normalizeAngle(desired - v.yaw) * 2.5, -1, 1);
    v.update(dt, { throttle: 0.9, steer });
  }

  spawnEnemy(x, z) {
    const e = new Enemy(this.G, x, z);
    this.enemies.push(e);
    return e;
  }

  clearEnemies() {
    for (const e of this.enemies) e.dispose();
    this.enemies = [];
  }

  spawnGangCar(x, z) {
    const v = new Vehicle(this.G, 'sports', x, z, Math.PI / 2, 0x141420);
    v.ai = 'flee';
    v.health = 90;
    this.fleeing.push(v);
    return v;
  }

  // 抢车：移除 AI，放出一个逃跑的司机
  hijack(v) {
    const i = this.traffic.indexOf(v);
    if (i >= 0) this.traffic.splice(i, 1);
    v.ai = null;
    v.speed = 0;
    const G = this.G;
    const ped = new Ped(G, v.pos.x - Math.cos(v.yaw) * 2.5, v.pos.z + Math.sin(v.yaw) * 2.5);
    ped.flee(G.player.pos);
    this.peds.push(ped);
    G.crime(0.5, v.pos);
    G.vehicles.push(v);
    return v;
  }

  alert(pos, radius) {
    for (const p of this.peds) {
      if (!p.dead && dist2D(p.pos.x, p.pos.z, pos.x, pos.z) < radius) p.flee(pos);
    }
  }

  nearestPoliceDist() {
    const p = this.G.player.pos;
    let best = null;
    for (const v of this.police) {
      if (!v.alive) continue;
      const d = dist2D(v.pos.x, v.pos.z, p.x, p.z);
      if (best == null || d < best) best = d;
    }
    return best;
  }

  update(dt) {
    const G = this.G;

    // 行人
    for (let i = this.peds.length - 1; i >= 0; i--) {
      const p = this.peds[i];
      p.update(dt);
      if (p.dead && p.deadTime > 12) {
        p.dispose();
        this.peds.splice(i, 1);
      }
    }
    while (this.peds.length < this.maxPeds) {
      const pt = G.world.randomSidewalkPoint();
      if (dist2D(pt.x, pt.z, G.player.pos.x, G.player.pos.z) < 40) break; // 不在眼前刷新
      this.peds.push(new Ped(G, pt.x, pt.z));
    }

    // 车流
    for (let i = this.traffic.length - 1; i >= 0; i--) {
      const v = this.traffic[i];
      if (!v.alive) { this.traffic.splice(i, 1); continue; }
      this._aiTraffic(v, dt);
    }
    while (this.traffic.length < this.maxTraffic) {
      const v = this._spawnTrafficCar();
      if (dist2D(v.pos.x, v.pos.z, G.player.pos.x, G.player.pos.z) < 60) { v.dispose(); this.traffic.pop?.(); break; }
    }

    // 警察
    const wantedLv = Math.floor(G.state.wanted);
    for (let i = this.police.length - 1; i >= 0; i--) {
      const v = this.police[i];
      if (!v.alive) { this.police.splice(i, 1); continue; }
      if (wantedLv <= 0) { v.dispose(); this.police.splice(i, 1); continue; }
      this._aiPolice(v, dt);
    }
    this.policeSpawnCd -= dt;
    const desired = Math.min(wantedLv + (wantedLv >= 4 ? 1 : 0), 5);
    if (wantedLv >= 1 && this.police.length < desired && this.policeSpawnCd <= 0) {
      this.policeSpawnCd = 3;
      const spot = G.world.randomIntersection(p => {
        const d = dist2D(p.x, p.z, G.player.pos.x, G.player.pos.z);
        return d > 90 && d < 240;
      });
      const v = new Vehicle(G, 'police', spot.x, spot.z, randRange(0, Math.PI * 2));
      v.ai = 'police';
      this.police.push(v);
    }

    // 任务逃逸车
    for (let i = this.fleeing.length - 1; i >= 0; i--) {
      const v = this.fleeing[i];
      if (!v.alive) { this.fleeing.splice(i, 1); continue; }
      this._aiFlee(v, dt);
    }

    // 敌人
    for (const e of this.enemies) e.update(dt);
  }
}
