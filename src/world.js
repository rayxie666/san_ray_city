// 程序化城市：8x8 街区、马路、公园、车库、码头、机场、医院
import * as THREE from 'three';
import { randRange, randPick, clamp } from './utils.js';
import { makeBuilding, makeTree, makeCrate } from './models.js';

export const BLOCK = 70;     // 街区间距
export const ROAD = 14;      // 马路宽度
export const N = 8;          // 街区数 (每个方向)
export const HALF = N * BLOCK / 2; // 280：城市半径

const lambert = (color) => new THREE.MeshLambertMaterial({ color });

export class World {
  constructor(scene) {
    this.scene = scene;
    this.colliders = [];        // {minX,maxX,minZ,maxZ,height}
    this.blockerMeshes = [];    // 参与子弹射线遮挡的静态网格
    this.gridLines = [];        // 马路中心线坐标 (两个轴共用)
    for (let i = 0; i <= N; i++) this.gridLines.push(-HALF + i * BLOCK);
    this.sidewalkRects = [];    // 行人可活动区域 {minX,maxX,minZ,maxZ}
    this.intersections = [];    // {x,z}
    for (const x of this.gridLines)
      for (const z of this.gridLines) this.intersections.push({ x, z });

    // 地标
    this.garagePos = new THREE.Vector3(-175, 0, 60);     // 老陈车库（街区 bi=1,bj=4 中心附近）
    this.docksPos = new THREE.Vector3(0, 0, 330);        // 码头
    this.airportPos = new THREE.Vector3(350, 0, -200);   // 飞机停放点
    this.hospitalPos = new THREE.Vector3(-35, 0, -310);  // 医院（重生点）
    this.plazaPos = new THREE.Vector3(35, 0, 35);        // 中央公园

    this._buildGround();
    this._buildCity();
    this._buildDocks();
    this._buildAirport();
    this._buildHospital();
    this._buildClouds();
  }

  addCollider(minX, maxX, minZ, maxZ, height = 999) {
    this.colliders.push({ minX, maxX, minZ, maxZ, height });
  }

  _buildGround() {
    // 大草地
    const grass = new THREE.Mesh(new THREE.PlaneGeometry(4000, 4000), lambert(0x4a7a3a));
    grass.rotation.x = -Math.PI / 2;
    grass.position.y = -0.06;
    grass.receiveShadow = true;
    this.scene.add(grass);
    // 城区沥青
    const asphalt = new THREE.Mesh(new THREE.PlaneGeometry(HALF * 2 + ROAD + 8, HALF * 2 + ROAD + 8), lambert(0x2b2d31));
    asphalt.rotation.x = -Math.PI / 2;
    asphalt.position.y = -0.02;
    asphalt.receiveShadow = true;
    this.scene.add(asphalt);

    // 马路虚线标线（InstancedMesh）
    const dashGeo = new THREE.BoxGeometry(0.3, 0.04, 2.4);
    const dashMat = new THREE.MeshBasicMaterial({ color: 0xd8d8c8 });
    const perLine = Math.floor(HALF * 2 / 6);
    const total = this.gridLines.length * perLine * 2;
    const inst = new THREE.InstancedMesh(dashGeo, dashMat, total);
    const m4 = new THREE.Matrix4();
    let idx = 0;
    const rot90 = new THREE.Matrix4().makeRotationY(Math.PI / 2);
    for (const g of this.gridLines) {
      for (let k = 0; k < perLine; k++) {
        const along = -HALF + 3 + k * 6;
        m4.makeTranslation(g, 0.01, along);            // 南北向马路
        inst.setMatrixAt(idx++, m4);
        m4.copy(rot90).setPosition(along, 0.01, g);    // 东西向马路
        inst.setMatrixAt(idx++, m4);
      }
    }
    this.scene.add(inst);
  }

  _blockCenter(bi, bj) {
    return [-HALF + (bi + 0.5) * BLOCK, -HALF + (bj + 0.5) * BLOCK];
  }

  _buildCity() {
    const inner = BLOCK - ROAD;          // 街区内部宽度 56
    const parks = new Set(['4,4', '2,5', '6,2']);
    const garageBlock = '1,4';

    for (let bi = 0; bi < N; bi++) {
      for (let bj = 0; bj < N; bj++) {
        const [cx, cz] = this._blockCenter(bi, bj);
        const key = `${bi},${bj}`;

        // 人行道底座
        const pad = new THREE.Mesh(new THREE.BoxGeometry(inner + 5, 0.18, inner + 5), lambert(0x8f9499));
        pad.position.set(cx, 0.09, cz);
        pad.receiveShadow = true;
        this.scene.add(pad);

        // 行人活动区：街区四周一圈
        const ho = inner / 2 + 1.5;
        this.sidewalkRects.push(
          { minX: cx - ho, maxX: cx + ho, minZ: cz - ho, maxZ: cz - ho + 2.5 },
          { minX: cx - ho, maxX: cx + ho, minZ: cz + ho - 2.5, maxZ: cz + ho },
          { minX: cx - ho, maxX: cx - ho + 2.5, minZ: cz - ho, maxZ: cz + ho },
          { minX: cx + ho - 2.5, maxX: cx + ho, minZ: cz - ho, maxZ: cz + ho },
        );

        if (key === garageBlock) { this._buildGarage(cx, cz, inner); continue; }
        if (parks.has(key)) { this._buildPark(cx, cz, inner); continue; }

        // 普通街区：2x2 栋楼
        const cell = inner / 2;
        for (let ui = 0; ui < 2; ui++) {
          for (let uj = 0; uj < 2; uj++) {
            if (Math.random() < 0.12) continue; // 偶尔留空地
            const w = randRange(cell * 0.55, cell * 0.82);
            const d = randRange(cell * 0.55, cell * 0.82);
            const dist = Math.hypot(cx, cz);
            const h = dist < 120 ? randRange(28, 70) : randRange(10, 34); // 市中心更高
            const bx = cx + (ui - 0.5) * cell;
            const bz = cz + (uj - 0.5) * cell;
            const b = makeBuilding(w, h, d);
            b.position.set(bx, h / 2, bz);
            this.scene.add(b);
            this.blockerMeshes.push(b);
            this.addCollider(bx - w / 2, bx + w / 2, bz - d / 2, bz + d / 2, h);
          }
        }
      }
    }
  }

  _buildPark(cx, cz, inner) {
    const lawn = new THREE.Mesh(new THREE.BoxGeometry(inner, 0.22, inner), lambert(0x4f8a3d));
    lawn.position.set(cx, 0.11, cz);
    lawn.receiveShadow = true;
    this.scene.add(lawn);
    for (let i = 0; i < 7; i++) {
      const t = makeTree();
      const tx = cx + randRange(-inner / 2 + 4, inner / 2 - 4);
      const tz = cz + randRange(-inner / 2 + 4, inner / 2 - 4);
      if (Math.hypot(tx - cx, tz - cz) < 8) continue; // 中心留空（任务停车用）
      t.position.set(tx, 0, tz);
      this.scene.add(t);
      this.addCollider(tx - 0.5, tx + 0.5, tz - 0.5, tz + 0.5, 3);
    }
  }

  _buildGarage(cx, cz, inner) {
    // 水泥停车场 + 后方车库房
    const lot = new THREE.Mesh(new THREE.BoxGeometry(inner, 0.2, inner), lambert(0x6f7378));
    lot.position.set(cx, 0.1, cz);
    lot.receiveShadow = true;
    this.scene.add(lot);
    const house = new THREE.Mesh(new THREE.BoxGeometry(inner * 0.8, 9, 14), lambert(0xc8742e));
    house.position.set(cx, 4.5, cz - inner / 2 + 8);
    house.castShadow = true;
    this.scene.add(house);
    this.blockerMeshes.push(house);
    this.addCollider(cx - inner * 0.4, cx + inner * 0.4, cz - inner / 2 + 1, cz - inner / 2 + 15, 9);
    // 招牌
    const sign = new THREE.Mesh(new THREE.BoxGeometry(10, 2.4, 0.4),
      new THREE.MeshLambertMaterial({ color: 0xffd23e, emissive: 0x6e5208 }));
    sign.position.set(cx, 10.5, cz - inner / 2 + 8);
    this.scene.add(sign);
    this.garagePos.set(cx, 0, cz + 4);
  }

  _buildDocks() {
    const deck = new THREE.Mesh(new THREE.BoxGeometry(260, 0.3, 90), lambert(0x7d8287));
    deck.position.set(0, 0.05, HALF + 65);
    deck.receiveShadow = true;
    this.scene.add(deck);
    // 海
    const sea = new THREE.Mesh(new THREE.PlaneGeometry(2000, 800), lambert(0x2563a8));
    sea.rotation.x = -Math.PI / 2;
    sea.position.set(0, -0.04, HALF + 65 + 45 + 400);
    this.scene.add(sea);
    // 板条箱堆
    this.crateSpots = [];
    const spots = [[-60, 320], [-30, 345], [20, 315], [55, 340], [80, 318], [-85, 338], [35, 350], [-15, 322]];
    for (const [x, z] of spots) {
      const c = makeCrate(randRange(2.2, 3.2));
      c.position.x = x; c.position.z = z;
      this.scene.add(c);
      this.blockerMeshes.push(c);
      const s = c.geometry.parameters.width / 2;
      this.addCollider(x - s, x + s, z - s, z + s, s * 2);
      this.crateSpots.push({ x, z });
      if (Math.random() < 0.5) {
        const c2 = makeCrate(2);
        c2.position.set(x + randRange(-1, 1), s * 2 + 1, z + randRange(-1, 1));
        this.scene.add(c2);
      }
    }
    // 吊机(装饰)
    const crane = new THREE.Mesh(new THREE.BoxGeometry(3, 26, 3), lambert(0xc8742e));
    crane.position.set(95, 13, 345);
    this.scene.add(crane);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 30), lambert(0xc8742e));
    arm.position.set(95, 25, 332);
    this.scene.add(arm);
    this.addCollider(93.5, 96.5, 343.5, 346.5, 26);
  }

  _buildAirport() {
    // 跑道：沿 z 轴，x=350
    const runway = new THREE.Mesh(new THREE.BoxGeometry(30, 0.2, 520), lambert(0x3a3d42));
    runway.position.set(350, 0.02, 0);
    runway.receiveShadow = true;
    this.scene.add(runway);
    // 跑道中线
    for (let z = -240; z <= 240; z += 16) {
      const dash = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.04, 7), new THREE.MeshBasicMaterial({ color: 0xe8e8d8 }));
      dash.position.set(350, 0.14, z);
      this.scene.add(dash);
    }
    // 连接城区的引道
    const link = new THREE.Mesh(new THREE.BoxGeometry(70, 0.12, ROAD), lambert(0x2b2d31));
    link.position.set(HALF + 35, 0.01, -HALF);
    link.receiveShadow = true;
    this.scene.add(link);
    // 机库
    const hangar = new THREE.Mesh(new THREE.BoxGeometry(24, 10, 20), lambert(0x9aa3ad));
    hangar.position.set(390, 5, -160);
    hangar.castShadow = true;
    this.scene.add(hangar);
    this.blockerMeshes.push(hangar);
    this.addCollider(378, 402, -170, -150, 10);
  }

  _buildHospital() {
    const b = new THREE.Mesh(new THREE.BoxGeometry(28, 16, 18), lambert(0xe8e9ea));
    b.position.set(-35, 8, -330);
    b.castShadow = true;
    this.scene.add(b);
    this.blockerMeshes.push(b);
    this.addCollider(-49, -21, -339, -321, 16);
    // 红十字
    const crossM = new THREE.MeshLambertMaterial({ color: 0xd64545, emissive: 0x5a1010 });
    const c1 = new THREE.Mesh(new THREE.BoxGeometry(6, 1.6, 0.4), crossM);
    c1.position.set(-35, 13, -320.7);
    const c2 = new THREE.Mesh(new THREE.BoxGeometry(1.6, 6, 0.4), crossM);
    c2.position.set(-35, 13, -320.7);
    this.scene.add(c1, c2);
  }

  _buildClouds() {
    for (let i = 0; i < 14; i++) {
      const g = new THREE.Group();
      for (let j = 0; j < 3; j++) {
        const puff = new THREE.Mesh(new THREE.SphereGeometry(randRange(8, 16), 8, 6),
          new THREE.MeshLambertMaterial({ color: 0xffffff, transparent: true, opacity: 0.85 }));
        puff.position.set(randRange(-12, 12), randRange(-2, 2), randRange(-8, 8));
        puff.scale.y = 0.45;
        g.add(puff);
      }
      g.position.set(randRange(-600, 700), randRange(110, 190), randRange(-600, 600));
      this.scene.add(g);
    }
  }

  // ---------- 查询 ----------
  isOnRoad(x, z) {
    if (Math.abs(x) > HALF + ROAD / 2 || Math.abs(z) > HALF + ROAD / 2) return false;
    for (const g of this.gridLines) {
      if (Math.abs(x - g) < ROAD / 2 || Math.abs(z - g) < ROAD / 2) return true;
    }
    return false;
  }

  randomSidewalkPoint() {
    const r = randPick(this.sidewalkRects);
    return { x: randRange(r.minX, r.maxX), z: randRange(r.minZ, r.maxZ) };
  }

  randomSidewalkPointNear(x, z, radius) {
    const near = this.sidewalkRects.filter(r =>
      Math.abs((r.minX + r.maxX) / 2 - x) < radius && Math.abs((r.minZ + r.maxZ) / 2 - z) < radius);
    if (!near.length) return this.randomSidewalkPoint();
    const r = randPick(near);
    return { x: randRange(r.minX, r.maxX), z: randRange(r.minZ, r.maxZ) };
  }

  randomIntersection(filter) {
    let tries = 30;
    while (tries-- > 0) {
      const p = randPick(this.intersections);
      if (!filter || filter(p)) return p;
    }
    return randPick(this.intersections);
  }

  // 交叉口坐标对齐到网格
  snapToGrid(v) {
    return this.gridLines.reduce((best, g) => Math.abs(g - v) < Math.abs(best - v) ? g : best, this.gridLines[0]);
  }

  clampToMap(pos) {
    pos.x = clamp(pos.x, -1900, 1900);
    pos.z = clamp(pos.z, -1900, 1900);
  }
}
