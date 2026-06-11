// 剧情任务系统：标记点、对话、5 章剧情
import * as THREE from 'three';
import { dist2D, randRange } from './utils.js';
import { Vehicle } from './vehicle.js';

function makeMarker(G, color) {
  const g = new THREE.Group();
  const ring = new THREE.Mesh(
    new THREE.CylinderGeometry(3, 3, 0.6, 24, 1, true),
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.55, side: THREE.DoubleSide }));
  ring.position.y = 0.5;
  const beam = new THREE.Mesh(
    new THREE.CylinderGeometry(0.7, 0.7, 70, 10, 1, true),
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.15, side: THREE.DoubleSide, depthWrite: false }));
  beam.position.y = 35;
  g.add(ring, beam);
  g.visible = false;
  G.scene.add(g);
  return g;
}

export class MissionManager {
  constructor(G) {
    this.G = G;
    this.index = 0;
    this.active = null;
    this.dialogue = [];
    this.objectiveText = '';
    this.objectiveGet = null;   // () => Vector3 | null
    this.startMarker = makeMarker(G, 0xffd23e);
    this.objMarker = makeMarker(G, 0x47c2ff);
    this.startMarker.position.copy(G.world.garagePos);
    this.introTimer = 4;
    this.allDone = false;
    this.missions = this._defineMissions();
  }

  say(lines) { this.dialogue.push(...lines.map(([speaker, text]) => ({ speaker, text }))); }

  setObjective(text, get) {
    this.objectiveText = text;
    this.objectiveGet = get;
  }

  objectivePos() { return this.objectiveGet ? this.objectiveGet() : null; }

  _defineMissions() {
    const G = this.G;
    const world = G.world;
    return [
      {
        name: '第一章 · 接风洗尘',
        intro: [
          ['老陈(电话)', '雷仔！可算到圣雷城了。我在南边码头等你，过来一趟，咱们聊聊以后的安排。'],
          ['雷', '行，老陈。这就过来。'],
        ],
        start: (m) => {
          this.setObjective('前往码头与老陈碰面', () => world.docksPos);
        },
        update: (m) => {
          const p = G.player.pos;
          if (dist2D(p.x, p.z, world.docksPos.x, world.docksPos.z) < 8) return 'complete';
        },
        outro: [
          ['老陈', '路上还顺利吧？圣雷城遍地是机会，也遍地是麻烦。'],
          ['老陈', '想混出名堂，先回我车库报到。有活儿干了我叫你。'],
        ],
        reward: 300,
      },
      {
        name: '第二章 · 夺车行动',
        intro: [
          ['老陈', '中央公园停着一辆粉色的幻影GT，车主是个放高利贷的，他"不会介意"借我们开开。'],
          ['老陈', '把它完好无损地开回车库。别撞烂了，那车比你值钱。'],
        ],
        start: (m) => {
          m.car = new Vehicle(G, 'sports', world.plazaPos.x, world.plazaPos.z, randRange(0, Math.PI * 2), 0xe85fa8);
          G.vehicles.push(m.car);
          m.phase = 0;
          this.setObjective('去中央公园"借"那辆幻影GT', () => m.car.pos);
        },
        update: (m) => {
          if (!m.car.alive) return 'fail';
          if (m.phase === 0 && G.player.vehicle === m.car) {
            m.phase = 1;
            this.setObjective('把幻影GT开回老陈的车库', () => world.garagePos);
          } else if (m.phase === 1) {
            if (G.player.vehicle !== m.car) {
              m.phase = 0;
              this.setObjective('回到幻影GT上', () => m.car.pos);
            } else if (dist2D(m.car.pos.x, m.car.pos.z, world.garagePos.x, world.garagePos.z) < 10) {
              return 'complete';
            }
          }
        },
        outro: [
          ['老陈', '漂亮！车况不错……基本上。'],
          ['老陈', '不过刚收到风声，黑帮"毒蝰"的人盯上我们了。'],
        ],
        reward: 600,
      },
      {
        name: '第三章 · 黑帮追击',
        intro: [
          ['老陈', '毒蝰的探子开着一辆黑色跑车在城里转，他拍了我们车库的照片。'],
          ['老陈', '别让那些照片送出去——追上去，把车连人带照片一起送上天。'],
        ],
        start: (m) => {
          const spot = world.randomIntersection(p =>
            dist2D(p.x, p.z, G.player.pos.x, G.player.pos.z) > 140);
          m.car = G.npcs.spawnGangCar(spot.x, spot.z);
          this.setObjective('追上并摧毁毒蝰的黑色跑车', () => m.car.alive ? m.car.pos : null);
        },
        update: (m) => {
          if (!m.car.alive) return 'complete';
        },
        outro: [
          ['老陈', '干得利落！毒蝰一时半会儿缓不过来。'],
          ['老陈', '接下来有票大的——一批"货"要空运，你会开飞机吗？不会？现学。'],
        ],
        reward: 800,
      },
      {
        name: '第四章 · 空中快递',
        intro: [
          ['老陈', '城东机场有架小飞机，钥匙就插在上面。'],
          ['老陈', '照着天上的金色光环飞一圈，把货撒到指定地点。注意别坠机，货比你值钱……开玩笑的。'],
        ],
        start: (m) => {
          m.phase = 0;
          m.rings = [];
          m.ringIdx = 0;
          this.setObjective('前往机场，登上飞机', () => G.planeVehicle?.alive ? G.planeVehicle.pos : world.airportPos);
        },
        update: (m) => {
          const plane = G.planeVehicle;
          if (m.phase === 0) {
            if (plane && G.player.vehicle === plane) {
              m.phase = 1;
              const path = [
                [330, 45, -60], [250, 75, 60], [120, 100, 140],
                [-20, 120, 60], [-140, 100, -60],
              ];
              for (let i = 0; i < path.length; i++) {
                const ring = new THREE.Mesh(
                  new THREE.TorusGeometry(10, 0.9, 8, 28),
                  new THREE.MeshBasicMaterial({ color: 0xffd23e, transparent: true, opacity: 0.9 }));
                ring.position.set(...path[i]);
                const next = path[Math.min(i + 1, path.length - 1)];
                ring.lookAt(new THREE.Vector3(...(i + 1 < path.length ? next : [ring.position.x * 2 - path[i - 1][0], next[1], ring.position.z * 2 - path[i - 1][2]])));
                G.scene.add(ring);
                m.rings.push(ring);
              }
              this.setObjective(`穿过金色光环 (0/${m.rings.length})`, () => m.rings[m.ringIdx]?.position ?? null);
            }
          } else {
            if (!plane || !plane.alive) return 'fail';
            const ring = m.rings[m.ringIdx];
            if (ring && plane.pos.distanceTo(ring.position) < 13) {
              G.scene.remove(ring);
              m.ringIdx++;
              G.fx.gunshot(0.08); // 叮一声提示
              if (m.ringIdx >= m.rings.length) return 'complete';
              this.setObjective(`穿过金色光环 (${m.ringIdx}/${m.rings.length})`, () => m.rings[m.ringIdx]?.position ?? null);
            }
          }
        },
        cleanup: (m) => { for (const r of m.rings ?? []) this.G.scene.remove(r); },
        outro: [
          ['老陈', '稳！没想到你还真有飞行天赋。'],
          ['老陈', '坏消息：毒蝰知道是我们干的了，他们的人在码头集结，要给我们点颜色看看。'],
          ['老陈', '雷仔，是时候做个了断了。带够子弹。'],
        ],
        reward: 1200,
      },
      {
        name: '第五章 · 最终对决',
        intro: [
          ['雷', '毒蝰想玩火？那就让他们见识见识。'],
          ['老陈', '他们有五个人埋伏在码头的货箱之间。小心点，从掩体后面打。'],
        ],
        start: (m) => {
          const spots = [[-52, 314], [-22, 352], [28, 322], [62, 332], [-2, 358]];
          m.total = spots.length;
          for (const [x, z] of spots) G.npcs.spawnEnemy(x, z);
          this.setObjective(`消灭码头的毒蝰成员 (0/${m.total})`, () => {
            const alive = G.npcs.enemies.find(e => !e.dead);
            return alive ? alive.pos : null;
          });
        },
        update: (m) => {
          const killed = G.npcs.enemies.filter(e => e.dead).length;
          this.setObjective(`消灭码头的毒蝰成员 (${killed}/${m.total})`, this.objectiveGet);
          if (killed >= m.total) return 'complete';
        },
        cleanup: (m, failed) => { if (failed) G.npcs.clearEnemies(); },
        outro: [
          ['老陈', '毒蝰完了……整个圣雷城的南区现在归我们罩着。'],
          ['老陈', '雷仔，从今天起，你就是圣雷城的传奇。城市是你的了，去兜风吧！'],
        ],
        reward: 2500,
      },
    ];
  }

  startNext() {
    if (this.active || this.index >= this.missions.length) return;
    const m = this.missions[this.index];
    this.active = m;
    this.say(m.intro);
    m.start(m);
    this.G.hud.message(m.name, 3);
  }

  _complete() {
    const m = this.active;
    m.cleanup?.(m, false);
    this.G.player.money += m.reward;
    this.G.player.ammo += 30;
    this.G.hud.message(`任务完成 · 奖励 $${m.reward}`, 4);
    this.say(m.outro);
    this.active = null;
    this.index++;
    this.setObjective('', null);
    if (this.index >= this.missions.length) {
      this.allDone = true;
      setTimeout(() => {
        this.G.hud.message('🏆 全部剧情完成！圣雷城任你驰骋', 6);
        this.setObjective('自由模式 — 这座城市是你的了', null);
      }, 4000);
    }
  }

  _fail() {
    const m = this.active;
    m.cleanup?.(m, true);
    this.G.hud.message('任务失败 — 回车库可重新接取', 4);
    this.active = null;
    this.setObjective('', null);
  }

  playerDied() {
    if (this.active) this._fail();
  }

  getHint() {
    const G = this.G;
    if (this.dialogue.length) return null;
    if (!this.active && this.index < this.missions.length && this.index > 0) {
      const d = dist2D(G.player.pos.x, G.player.pos.z, this.startMarker.position.x, this.startMarker.position.z);
      if (d < 7) return `按 E 接取任务：${this.missions[this.index].name}`;
    }
    return null;
  }

  update(dt) {
    const G = this.G;

    // 开场自动接第一章
    if (this.index === 0 && !this.active) {
      this.introTimer -= dt;
      if (this.introTimer <= 0) this.startNext();
    }

    // E 键：推进对话 / 接任务
    if (G.input.wasPressed('KeyE')) {
      if (this.dialogue.length) this.dialogue.shift();
      else if (this.getHint()) this.startNext();
    }

    // 任务进度
    if (this.active) {
      const r = this.active.update(this.active, dt);
      if (r === 'complete') this._complete();
      else if (r === 'fail') this._fail();
    }

    // 标记可见性与动画
    const t = performance.now() / 1000;
    this.startMarker.visible = !this.active && !this.allDone && this.index > 0 && this.index < this.missions.length;
    this.startMarker.rotation.y = t;
    this.startMarker.children[0].position.y = 0.5 + Math.sin(t * 2) * 0.2;

    const objPos = this.objectivePos();
    if (objPos && this.active) {
      this.objMarker.visible = true;
      this.objMarker.position.set(objPos.x, 0, objPos.z);
      this.objMarker.rotation.y = -t;
    } else {
      this.objMarker.visible = false;
    }
  }
}
