// 所有程序化生成的 3D 模型：人物、车辆、飞机、树木、板条箱、建筑窗户贴图
import * as THREE from 'three';
import { randRange, randPick } from './utils.js';

const mat = (color, opts = {}) => new THREE.MeshLambertMaterial({ color, ...opts });

function box(w, h, d, material, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  m.position.set(x, y, z);
  m.castShadow = true;
  return m;
}

// ---------- 人物（原点在脚底，面朝 +z） ----------
export function makeHuman({ shirt = 0x3f6fb5, pants = 0x2e3440, skin = 0xd9a679, hair = 0x222222 } = {}) {
  const g = new THREE.Group();
  const shirtM = mat(shirt), pantsM = mat(pants), skinM = mat(skin);

  const body = box(0.46, 0.62, 0.26, shirtM, 0, 1.12, 0);
  const head = box(0.3, 0.3, 0.28, skinM, 0, 1.62, 0);
  const hairM = box(0.32, 0.1, 0.3, mat(hair), 0, 1.8, 0);

  function limb(w, len, material, x, y) {
    const geo = new THREE.BoxGeometry(w, len, w);
    geo.translate(0, -len / 2, 0); // 顶端为旋转轴
    const m = new THREE.Mesh(geo, material);
    m.position.set(x, y, 0);
    m.castShadow = true;
    return m;
  }
  const lArm = limb(0.14, 0.6, shirtM, -0.32, 1.4);
  const rArm = limb(0.14, 0.6, shirtM, 0.32, 1.4);
  const lLeg = limb(0.18, 0.82, pantsM, -0.13, 0.82);
  const rLeg = limb(0.18, 0.82, pantsM, 0.13, 0.82);

  // 手枪挂在右手末端
  const gun = box(0.06, 0.12, 0.26, mat(0x111111), 0, -0.62, 0.1);
  rArm.add(gun);

  g.add(body, head, hairM, lArm, rArm, lLeg, rLeg);

  let t = Math.random() * 10;
  return {
    group: g,
    gun,
    // speedRatio 0~1 控制摆臂摆腿幅度；aiming 时右臂平举
    animate(dt, speedRatio, aiming = false) {
      t += dt * (4 + speedRatio * 6);
      const swing = Math.sin(t) * 0.7 * speedRatio;
      lLeg.rotation.x = swing;
      rLeg.rotation.x = -swing;
      lArm.rotation.x = -swing * 0.8;
      rArm.rotation.x = aiming ? -Math.PI / 2 : swing * 0.8;
    },
    die() {
      g.rotation.x = -Math.PI / 2;
      g.position.y = 0.3;
    },
  };
}

// ---------- 车轮 ----------
function wheel(r, w, x, y, z) {
  const geo = new THREE.CylinderGeometry(r, r, w, 12);
  geo.rotateZ(Math.PI / 2); // 轴向 = x
  const m = new THREE.Mesh(geo, mat(0x1a1a1a));
  m.position.set(x, y, z);
  m.castShadow = true;
  return m;
}

// ---------- 轿车（面朝 +z） ----------
export function makeCar(color = 0xc0392b) {
  const g = new THREE.Group();
  const bodyM = mat(color);
  g.add(box(1.9, 0.55, 4.4, bodyM, 0, 0.62, 0));
  const cabin = box(1.7, 0.5, 2.1, mat(0x222a33), 0, 1.12, -0.25);
  g.add(cabin);
  g.add(box(0.3, 0.12, 0.06, mat(0xfff2b0, { emissive: 0xffe57a }), -0.6, 0.62, 2.21));
  g.add(box(0.3, 0.12, 0.06, mat(0xfff2b0, { emissive: 0xffe57a }), 0.6, 0.62, 2.21));
  const wheels = [
    wheel(0.38, 0.3, -0.95, 0.38, 1.45), wheel(0.38, 0.3, 0.95, 0.38, 1.45),
    wheel(0.38, 0.3, -0.95, 0.38, -1.45), wheel(0.38, 0.3, 0.95, 0.38, -1.45),
  ];
  wheels.forEach(w => g.add(w));
  return { group: g, wheels, radius: 2.3 };
}

// ---------- 跑车 ----------
export function makeSportsCar(color = 0xf1c40f) {
  const g = new THREE.Group();
  g.add(box(1.95, 0.42, 4.5, mat(color), 0, 0.5, 0));
  g.add(box(1.6, 0.38, 1.9, mat(0x10151c), 0, 0.9, -0.35));
  g.add(box(1.7, 0.08, 0.5, mat(color), 0, 0.95, -2.0)); // 尾翼
  g.add(box(0.06, 0.3, 0.06, mat(0x222222), -0.6, 0.78, -2.0));
  g.add(box(0.06, 0.3, 0.06, mat(0x222222), 0.6, 0.78, -2.0));
  const wheels = [
    wheel(0.36, 0.34, -0.95, 0.36, 1.5), wheel(0.36, 0.34, 0.95, 0.36, 1.5),
    wheel(0.36, 0.34, -0.95, 0.36, -1.5), wheel(0.36, 0.34, 0.95, 0.36, -1.5),
  ];
  wheels.forEach(w => g.add(w));
  return { group: g, wheels, radius: 2.3 };
}

// ---------- 卡车 ----------
export function makeTruck(color = 0x3a6ea5) {
  const g = new THREE.Group();
  g.add(box(2.2, 1.5, 2.0, mat(color), 0, 1.15, 2.0));          // 车头
  g.add(box(2.3, 2.2, 4.6, mat(0xd8d8d2), 0, 1.5, -1.2));       // 货箱
  const wheels = [
    wheel(0.5, 0.4, -1.1, 0.5, 2.2), wheel(0.5, 0.4, 1.1, 0.5, 2.2),
    wheel(0.5, 0.4, -1.1, 0.5, -0.6), wheel(0.5, 0.4, 1.1, 0.5, -0.6),
    wheel(0.5, 0.4, -1.1, 0.5, -2.2), wheel(0.5, 0.4, 1.1, 0.5, -2.2),
  ];
  wheels.forEach(w => g.add(w));
  return { group: g, wheels, radius: 3.0 };
}

// ---------- 警车 ----------
export function makePoliceCar() {
  const base = makeCar(0xf5f5f5);
  const g = base.group;
  g.add(box(1.92, 0.2, 1.6, mat(0x111111), 0, 0.95, 0.9)); // 黑色引擎盖条
  const red = box(0.3, 0.14, 0.3, mat(0xff2222, { emissive: 0xff0000 }), -0.35, 1.45, -0.25);
  const blue = box(0.3, 0.14, 0.3, mat(0x2244ff, { emissive: 0x0022ff }), 0.35, 1.45, -0.25);
  g.add(red, blue);
  let t = 0;
  return {
    ...base,
    flash(dt) {
      t += dt;
      const on = (t % 0.5) < 0.25;
      red.material.emissive.setHex(on ? 0xff0000 : 0x220000);
      blue.material.emissive.setHex(on ? 0x000822 : 0x0022ff);
    },
  };
}

// ---------- 摩托车 ----------
export function makeMotorcycle(color = 0x27ae60) {
  const g = new THREE.Group();
  g.add(box(0.4, 0.4, 1.7, mat(color), 0, 0.7, 0));
  g.add(box(0.42, 0.16, 0.7, mat(0x111111), 0, 0.95, -0.3)); // 座椅
  g.add(box(0.7, 0.06, 0.08, mat(0x333333), 0, 1.15, 0.75)); // 车把
  g.add(box(0.08, 0.5, 0.08, mat(0x555555), 0, 0.9, 0.75));
  const wheels = [wheel(0.34, 0.12, 0, 0.34, 0.95), wheel(0.34, 0.12, 0, 0.34, -0.85)];
  wheels.forEach(w => g.add(w));
  return { group: g, wheels, radius: 1.2 };
}

// ---------- 小型飞机（面朝 +z） ----------
export function makePlane(color = 0xe8e4d8) {
  const g = new THREE.Group();
  const bodyM = mat(color);
  g.add(box(1.2, 1.2, 7.5, bodyM, 0, 1.4, 0));                  // 机身
  g.add(box(10.5, 0.16, 1.7, mat(0xc8463a), 0, 1.9, 0.6));      // 主翼
  g.add(box(3.6, 0.14, 1.0, mat(0xc8463a), 0, 1.9, -3.4));      // 平尾
  g.add(box(0.14, 1.5, 1.1, bodyM, 0, 2.4, -3.5));              // 垂尾
  g.add(box(0.9, 0.7, 1.4, mat(0x1c2733), 0, 2.15, 1.6));       // 座舱
  // 螺旋桨
  const prop = new THREE.Group();
  prop.add(box(0.18, 2.6, 0.08, mat(0x222222)));
  prop.add(box(2.6, 0.18, 0.08, mat(0x222222)));
  prop.position.set(0, 1.4, 3.8);
  g.add(prop);
  // 起落架
  g.add(wheel(0.3, 0.2, -1.0, 0.3, 1.2), wheel(0.3, 0.2, 1.0, 0.3, 1.2), wheel(0.3, 0.2, 0, 0.3, -3.2));
  return { group: g, wheels: [], prop, radius: 4.5 };
}

export function makeVehicleMesh(type, color) {
  switch (type) {
    case 'sports': return makeSportsCar(color);
    case 'truck': return makeTruck(color);
    case 'police': return makePoliceCar();
    case 'moto': return makeMotorcycle(color);
    case 'plane': return makePlane(color);
    default: return makeCar(color);
  }
}

// ---------- 树 ----------
export function makeTree() {
  const g = new THREE.Group();
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.35, 2.4, 7), mat(0x6b4a2b));
  trunk.position.y = 1.2;
  trunk.castShadow = true;
  const crown = new THREE.Mesh(new THREE.ConeGeometry(randRange(1.6, 2.4), randRange(3.5, 5), 8),
    mat(randPick([0x2f7a33, 0x3c8a3f, 0x2a6e3e])));
  crown.position.y = 2.4 + crown.geometry.parameters.height / 2 - 0.6;
  crown.castShadow = true;
  g.add(trunk, crown);
  return g;
}

// ---------- 板条箱 ----------
export function makeCrate(size = 2.6) {
  const m = box(size, size, size, mat(randPick([0x9a6b3f, 0x8a5f38, 0xa87a4a])));
  m.position.y = size / 2;
  return m;
}

// ---------- 建筑窗户贴图 ----------
const windowTextureCache = [];
export function getWindowTexture(idx) {
  if (windowTextureCache[idx]) return windowTextureCache[idx];
  const palettes = [
    { wall: '#8e9aa6', lit: '#ffd97a', dark: '#2a3a4d' },
    { wall: '#b08968', lit: '#ffe9a8', dark: '#3a3128' },
    { wall: '#6d7b8d', lit: '#cfe8ff', dark: '#1d2733' },
    { wall: '#a3504a', lit: '#ffdf8a', dark: '#33201e' },
  ];
  const p = palettes[idx % palettes.length];
  const c = document.createElement('canvas');
  c.width = 64; c.height = 64;
  const ctx = c.getContext('2d');
  ctx.fillStyle = p.wall;
  ctx.fillRect(0, 0, 64, 64);
  for (let y = 6; y < 60; y += 14) {
    for (let x = 6; x < 60; x += 14) {
      ctx.fillStyle = Math.random() < 0.35 ? p.lit : p.dark;
      ctx.fillRect(x, y, 8, 9);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  windowTextureCache[idx] = tex;
  return tex;
}

// 带窗户的建筑盒子（原点在底面中心）
export function makeBuilding(w, h, d) {
  const texIdx = (Math.random() * 4) | 0;
  const base = getWindowTexture(texIdx);
  const side = (faceW) => {
    const t = base.clone();
    t.needsUpdate = true;
    t.repeat.set(Math.max(1, Math.round(faceW / 6)), Math.max(1, Math.round(h / 6)));
    return new THREE.MeshLambertMaterial({ map: t });
  };
  const roof = mat(0x4d5258);
  const matX = side(d), matZ = side(w);
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d),
    [matX, matX, roof, roof, matZ, matZ]);
  mesh.position.y = h / 2;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}
