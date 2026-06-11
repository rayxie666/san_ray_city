// HUD：状态栏、任务目标、提示、对话框、小地图
import { dist2D, clamp } from './utils.js';
import { HALF, ROAD } from './world.js';

const $ = (id) => document.getElementById(id);

export class Hud {
  constructor(G) {
    this.G = G;
    this.el = {
      healthFill: $('health-fill'), money: $('money'), stars: $('stars'),
      missionName: $('mission-name'), objective: $('objective'), objDist: $('obj-dist'),
      ammo: $('ammo'), speed: $('speed'), hint: $('hint'), msg: $('msg'),
      dialogue: $('dialogue'), dlgSpeaker: $('dlg-speaker'), dlgText: $('dlg-text'),
      crosshair: $('crosshair'),
    };
    this.ctx = $('minimap').getContext('2d');
    this.msgTimer = 0;
    this.hint = '';
    this._buildStaticMap();
  }

  message(text, dur = 3) {
    this.el.msg.textContent = text;
    this.el.msg.style.opacity = 1;
    this.msgTimer = dur;
  }

  flashDamage() {
    this.el.healthFill.style.background = '#e74c3c';
    clearTimeout(this._dmgT);
    this._dmgT = setTimeout(() => {
      this.el.healthFill.style.background = 'linear-gradient(90deg,#39c46a,#7ee08f)';
    }, 180);
  }

  // 静态底图：路网、机场、码头
  _buildStaticMap() {
    const c = document.createElement('canvas');
    c.width = 200; c.height = 200;
    const x = c.getContext('2d');
    const S = 0.25;
    const W = (wx) => 100 + wx * S;
    x.fillStyle = '#1d3318';
    x.fillRect(0, 0, 200, 200);
    // 海
    x.fillStyle = '#1a3a5c';
    x.fillRect(0, W(HALF + 110), 200, 200);
    // 城区
    x.fillStyle = '#23262b';
    x.fillRect(W(-HALF - 7), W(-HALF - 7), (HALF * 2 + 14) * S, (HALF * 2 + 14) * S);
    // 街区
    x.fillStyle = '#3a4046';
    const world = this.G.world;
    for (let i = 0; i < world.gridLines.length - 1; i++) {
      for (let j = 0; j < world.gridLines.length - 1; j++) {
        x.fillRect(W(world.gridLines[i] + ROAD / 2), W(world.gridLines[j] + ROAD / 2),
          (70 - ROAD) * S, (70 - ROAD) * S);
      }
    }
    // 码头
    x.fillStyle = '#5a6066';
    x.fillRect(W(-130), W(HALF + 20), 260 * S, 90 * S);
    // 跑道
    x.fillStyle = '#46494e';
    x.fillRect(W(335), W(-260), 30 * S, 520 * S);
    // 医院
    x.fillStyle = '#d64545';
    x.fillRect(W(-40), W(-336), 4, 4);
    // 车库
    x.fillStyle = '#ffd23e';
    x.fillRect(W(world.garagePos.x) - 2, W(world.garagePos.z) - 2, 4, 4);
    this.staticMap = c;
  }

  _drawMinimap() {
    const G = this.G;
    const ctx = this.ctx;
    const S = 0.25;
    const W = (wx) => 100 + wx * S;
    ctx.drawImage(this.staticMap, 0, 0);

    // 车流（淡点）
    ctx.fillStyle = 'rgba(255,255,255,.45)';
    for (const v of G.npcs.traffic) ctx.fillRect(W(v.pos.x) - 1, W(v.pos.z) - 1, 2, 2);

    // 警车
    ctx.fillStyle = '#5588ff';
    for (const v of G.npcs.police) {
      ctx.beginPath();
      ctx.arc(W(v.pos.x), W(v.pos.z), 2.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // 任务目标（闪烁）
    const blink = (performance.now() / 400 | 0) % 2 === 0;
    const objPos = G.missions.active ? G.missions.objectivePos() : null;
    const markerPos = objPos || (G.missions.startMarker.visible ? G.missions.startMarker.position : null);
    if (markerPos && blink) {
      ctx.fillStyle = objPos ? '#47c2ff' : '#ffd23e';
      ctx.beginPath();
      ctx.arc(clamp(W(markerPos.x), 4, 196), clamp(W(markerPos.z), 4, 196), 3.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // 玩家箭头
    const p = G.player;
    const yaw = p.vehicle ? p.vehicle.yaw : p.yaw;
    ctx.save();
    ctx.translate(W(p.pos.x), W(p.pos.z));
    ctx.rotate(Math.PI - yaw);
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.moveTo(0, -5);
    ctx.lineTo(3.5, 4);
    ctx.lineTo(-3.5, 4);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  update(dt) {
    const G = this.G;
    const p = G.player;
    const el = this.el;

    el.healthFill.style.width = `${clamp(p.health, 0, 100)}%`;
    el.money.textContent = `$ ${p.money}`;

    const lv = Math.floor(G.state.wanted);
    el.stars.innerHTML = '★'.repeat(lv) + `<span class="off">${'★'.repeat(5 - lv)}</span>`;

    el.ammo.textContent = p.vehicle ? '' : `弹药 ${p.ammo}`;
    el.crosshair.style.display = p.vehicle ? 'none' : 'block';
    if (p.vehicle) {
      const v = p.vehicle;
      const extra = v.type === 'plane' ? ` · 高度 ${Math.max(0, v.pos.y) | 0}m · 油门 ${(v.throttle * 100) | 0}%` : '';
      el.speed.textContent = `${Math.abs(v.speed * 3.6) | 0} km/h${extra}`;
    } else {
      el.speed.textContent = '';
    }

    // 任务目标
    const m = G.missions;
    el.missionName.textContent = m.active ? m.active.name : '';
    el.objective.textContent = m.objectiveText;
    const objPos = m.active ? m.objectivePos() : null;
    el.objDist.textContent = objPos
      ? `${dist2D(p.pos.x, p.pos.z, objPos.x, objPos.z) | 0} m`
      : '';

    // 提示
    if (this.hint) {
      el.hint.textContent = this.hint;
      el.hint.style.display = 'block';
    } else {
      el.hint.style.display = 'none';
    }

    // 对话
    const line = m.dialogue[0];
    if (line) {
      el.dialogue.style.display = 'block';
      el.dlgSpeaker.textContent = line.speaker;
      el.dlgText.textContent = line.text;
    } else {
      el.dialogue.style.display = 'none';
    }

    // 浮动消息
    if (this.msgTimer > 0) {
      this.msgTimer -= dt;
      if (this.msgTimer <= 0) el.msg.style.opacity = 0;
    }

    this._drawMinimap();
  }
}
