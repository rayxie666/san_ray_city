// 圣雷城 — 主程序：渲染、相机、游戏循环、系统装配
import * as THREE from 'three';
import { Input } from './input.js';
import { Fx } from './fx.js';
import { World } from './world.js';
import { Player } from './player.js';
import { Vehicle, resolveVehicleCollisions } from './vehicle.js';
import { Weapons } from './weapons.js';
import { NpcSystem } from './npc.js';
import { MissionManager } from './missions.js';
import { Hud } from './hud.js';
import { clamp, dist2D } from './utils.js';

// ---------- 渲染器 / 场景 / 相机 ----------
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(innerWidth, innerHeight);
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.domElement.id = 'game';
document.body.prepend(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x9ec8e8);
scene.fog = new THREE.Fog(0x9ec8e8, 250, 1100);

const camera = new THREE.PerspectiveCamera(70, innerWidth / innerHeight, 0.1, 2400);

const hemi = new THREE.HemisphereLight(0xcfe8ff, 0x55663f, 0.9);
const sun = new THREE.DirectionalLight(0xfff2dd, 1.6);
sun.position.set(120, 180, 80);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = -130;
sun.shadow.camera.right = 130;
sun.shadow.camera.top = 130;
sun.shadow.camera.bottom = -130;
sun.shadow.camera.near = 20;
sun.shadow.camera.far = 600;
scene.add(hemi, sun, sun.target);

// ---------- 全局上下文 ----------
const G = {
  scene, camera, renderer,
  input: new Input(),
  state: { wanted: 0, wantedTimer: 0 },
  vehicles: [],
  planeVehicle: null,
  camCtl: { yaw: 0.3, pitch: 0.3 },
  targetMap: new Map(),
  _targetRoots: [],
  registerTarget(root, onHit) {
    this.targetMap.set(root, { onHit });
    this._targetRoots.push(root);
  },
  unregisterTarget(root) {
    this.targetMap.delete(root);
    const i = this._targetRoots.indexOf(root);
    if (i >= 0) this._targetRoots.splice(i, 1);
  },
  targetRoots() { return this._targetRoots; },
  allVehicles() { return [...this.vehicles, ...this.npcs.traffic, ...this.npcs.police, ...this.npcs.fleeing]; },
  crime(sev, pos) {
    this.state.wanted = Math.min(5, this.state.wanted + sev);
    this.state.wantedTimer = 25;
    this.npcs.alert(pos, 35);
  },
  areaDamage(pos, radius, dmg, source) {
    const p = this.player;
    const pd = p.pos.distanceTo(pos);
    if (pd < radius && p.vehicle !== source) p.damage(dmg * (1 - pd / radius));
    for (const ped of this.npcs.peds) {
      if (!ped.dead && dist2D(ped.pos.x, ped.pos.z, pos.x, pos.z) < radius) ped.die(false);
    }
    for (const e of this.npcs.enemies) {
      if (!e.dead && dist2D(e.pos.x, e.pos.z, pos.x, pos.z) < radius) e.hit(dmg);
    }
    for (const v of this.allVehicles()) {
      if (v !== source && v.alive && dist2D(v.pos.x, v.pos.z, pos.x, pos.z) < radius + v.model.radius) {
        v.damage(dmg * 0.8);
      }
    }
  },
  onPlayerDied() {
    G.missions.playerDied();
    wastedOverlay.style.display = 'flex';
    setTimeout(() => {
      G.player.respawn();
      wastedOverlay.style.display = 'none';
    }, 3200);
  },
};

G.fx = new Fx(scene);
G.world = new World(scene);
G.blockers = G.world.blockerMeshes;
G.player = new Player(G);
G.weapons = new Weapons(G);
G.npcs = new NpcSystem(G);
G.hud = new Hud(G);
G.missions = new MissionManager(G);
G.npcs.populate();

const player = G.player;
const input = G.input;

// ---------- 自由载具（含可重生） ----------
const gp = G.world.garagePos;
const spawnDefs = [
  { type: 'sports', x: gp.x + 10, z: gp.z + 6, yaw: Math.PI, color: 0xf1c40f },
  { type: 'moto', x: gp.x - 10, z: gp.z + 6, yaw: Math.PI, color: 0x27ae60 },
  { type: 'car', x: -64, z: 100, yaw: 0, color: 0xc0392b },
  { type: 'car', x: 76, z: -134, yaw: Math.PI, color: 0x5d6d7e },
  { type: 'truck', x: 146, z: 40, yaw: Math.PI / 2, color: 0x3a6ea5 },
  { type: 'moto', x: -204, z: -64, yaw: 0, color: 0x9b59b6 },
  { type: 'plane', x: 350, z: -200, yaw: 0, isPlane: true },
];
function spawnFreeVehicle(d) {
  const v = new Vehicle(G, d.type, d.x, d.z, d.yaw, d.color);
  G.vehicles.push(v);
  d.vehicle = v;
  if (d.isPlane) G.planeVehicle = v;
}
for (const d of spawnDefs) spawnFreeVehicle(d);
setInterval(() => {
  for (const d of spawnDefs) {
    if (d.vehicle && !d.vehicle.alive && !d.respawning) {
      d.respawning = true;
      setTimeout(() => { spawnFreeVehicle(d); d.respawning = false; }, 20000);
    }
  }
}, 5000);

// ---------- 上下车 ----------
function handleVehicleToggle() {
  if (!input.wasPressed('KeyF') || player.dead) return;
  if (player.vehicle) { player.exitVehicle(); return; }
  let best = null, bestD = 4.5;
  for (const v of G.allVehicles()) {
    if (!v.alive || v.driver || v.ai === 'police' || v.ai === 'flee') continue;
    const d = dist2D(player.pos.x, player.pos.z, v.pos.x, v.pos.z) - v.model.radius;
    if (d < bestD) { best = v; bestD = d; }
  }
  if (!best) return;
  if (best.ai === 'traffic') G.npcs.hijack(best);
  player.enterVehicle(best);
}

// ---------- 相机 ----------
camera.position.set(player.pos.x + 3, 5, player.pos.z + 8);
const camTarget = new THREE.Vector3();
const camOffset = new THREE.Vector3();
function updateCamera(dt) {
  const [dx, dy] = input.consumeMouse();
  if (input.locked) {
    G.camCtl.yaw -= dx * 0.0025;
    G.camCtl.pitch = clamp(G.camCtl.pitch + dy * 0.0025, -0.25, 1.2);
  }
  const v = player.vehicle;
  const dist = v ? v.params.camDist : 5.5;
  const baseY = v ? v.pos.y + (v.type === 'plane' ? 3.5 : 2.4) : player.pos.y + 1.7;
  camTarget.set(player.pos.x, baseY, player.pos.z);
  camOffset.set(
    Math.sin(G.camCtl.yaw) * Math.cos(G.camCtl.pitch),
    Math.sin(G.camCtl.pitch),
    Math.cos(G.camCtl.yaw) * Math.cos(G.camCtl.pitch),
  ).multiplyScalar(dist);
  const desired = camTarget.clone().add(camOffset);
  desired.y = Math.max(desired.y, 0.6);
  camera.position.lerp(desired, 1 - Math.pow(0.0001, dt));
  camera.lookAt(camTarget);
  // 阴影相机跟随玩家
  sun.position.set(player.pos.x + 120, 180, player.pos.z + 80);
  sun.target.position.set(player.pos.x, 0, player.pos.z);
}

// ---------- 通缉度衰减 ----------
function updateWanted(dt) {
  const s = G.state;
  if (s.wanted <= 0) return;
  s.wantedTimer -= dt;
  if (s.wantedTimer <= 0) {
    const nearest = G.npcs.nearestPoliceDist();
    if (nearest == null || nearest > 70) s.wanted = Math.max(0, s.wanted - dt * 0.15);
  }
}

// ---------- 提示文字 ----------
function updateHint() {
  let hint = G.missions.getHint();
  if (!hint && !player.vehicle && !player.dead) {
    for (const v of G.allVehicles()) {
      if (!v.alive || v.driver || v.ai === 'police' || v.ai === 'flee') continue;
      if (dist2D(player.pos.x, player.pos.z, v.pos.x, v.pos.z) - v.model.radius < 4.5) {
        hint = v.ai === 'traffic' ? `按 F 抢这辆${v.params.name}` : `按 F 进入${v.params.name}`;
        break;
      }
    }
  }
  if (!hint && player.vehicle?.type === 'plane' && !player.vehicle.airborne) {
    hint = '按住 W 加油门，速度够快后按 ↑ 拉起机头';
  }
  G.hud.hint = hint || '';
}

// ---------- 开始 / 暂停 / 死亡覆盖层 ----------
const startOverlay = document.getElementById('start-overlay');
const pauseOverlay = document.getElementById('pause-overlay');
const wastedOverlay = document.getElementById('wasted-overlay');
let started = false;

function lockPointer() {
  // 指针锁定不可用时（如内嵌面板），降级为普通鼠标视角
  try {
    const p = document.body.requestPointerLock();
    if (p && p.catch) p.catch(() => { input.locked = true; });
    setTimeout(() => { if (started && !document.pointerLockElement) input.locked = true; }, 600);
  } catch {
    input.locked = true;
  }
}
renderer.domElement.addEventListener('click', () => {
  if (started && !document.pointerLockElement) lockPointer();
});
document.getElementById('start-btn').addEventListener('click', () => {
  G.fx.initAudio();
  started = true;
  startOverlay.style.display = 'none';
  lockPointer();
});
pauseOverlay.addEventListener('click', lockPointer);

// ---------- 主循环 ----------
const clock = new THREE.Clock();

function update(dt) {
  handleVehicleToggle();
  player.update(dt);

  if (player.vehicle && !player.dead) {
    const v = player.vehicle;
    v.update(dt, {
      throttle: (input.down('KeyW') ? 1 : 0) + (input.down('KeyS') ? -1 : 0),
      steer: (input.down('KeyA') ? 1 : 0) - (input.down('KeyD') ? 1 : 0),
      brake: input.down('Space'),
      pitch: (input.down('ArrowUp') ? 1 : 0) - (input.down('ArrowDown') ? 1 : 0),
    });
    G.fx.engine(v.type === 'plane' ? v.throttle : Math.abs(v.speed) / v.params.maxSpeed);
  } else {
    G.fx.engine(null);
  }

  G.weapons.update(dt);
  G.npcs.update(dt);
  resolveVehicleCollisions(G.allVehicles(), G.fx);
  G.missions.update(dt);
  updateWanted(dt);
  updateHint();
  G.fx.update(dt);
  G.fx.siren(Math.floor(G.state.wanted) >= 1 ? G.npcs.nearestPoliceDist() : null, dt);
  G.hud.update(dt);
}

function tick() {
  requestAnimationFrame(tick);
  const dt = Math.min(clock.getDelta(), 0.05);
  const paused = started && !input.locked && !player.dead;
  pauseOverlay.style.display = paused ? 'flex' : 'none';
  if (started && !paused) {
    update(dt);
  } else {
    G.fx.engine(null);
    G.fx.siren(null, dt);
  }
  updateCamera(dt);
  renderer.render(scene, camera);
  input.endFrame();
}
tick();

window.addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

// 调试入口
window.G = G;
