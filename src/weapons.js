// 射击：从准星发射射线，命中可射击目标或建筑
import * as THREE from 'three';

const FIRE_INTERVAL = 0.22;
const DAMAGE = 34;
const RANGE = 200;

export class Weapons {
  constructor(G) {
    this.G = G;
    this.cooldown = 0;
    this.raycaster = new THREE.Raycaster();
    this.raycaster.far = RANGE;
  }

  update(dt) {
    this.cooldown = Math.max(0, this.cooldown - dt);
    const { input, player } = this.G;
    if (!input.shootHeld || !input.locked) return;
    if (player.dead || player.vehicle) return;       // 仅步行时可射击
    if (this.cooldown > 0 || player.ammo <= 0) return;
    this.fire();
  }

  fire() {
    const G = this.G;
    this.cooldown = FIRE_INTERVAL;
    G.player.ammo--;
    G.player.shootTimer = 1.2;

    this.raycaster.setFromCamera(new THREE.Vector2(0, 0), G.camera);
    // 目标 + 建筑都参与遮挡
    const hits = this.raycaster.intersectObjects([...G.targetRoots(), ...G.blockers], true);

    let hitPoint = null;
    for (const h of hits) {
      // 忽略玩家自己的模型
      let o = h.object, isSelf = false;
      while (o) { if (o === G.player.human.group) { isSelf = true; break; } o = o.parent; }
      if (isSelf) continue;
      hitPoint = h.point;
      // 沿父链找到注册的目标
      let node = h.object;
      while (node) {
        const entry = G.targetMap.get(node);
        if (entry) { entry.onHit(DAMAGE, h.point, true); break; }
        node = node.parent;
      }
      if (!node) G.fx.hitSpark(h.point); // 打在建筑上
      break;
    }

    const from = G.player.gunTipWorld();
    const to = hitPoint || this.raycaster.ray.at(RANGE, new THREE.Vector3());
    G.fx.muzzle(from);
    G.fx.tracer(from, to);
    G.fx.gunshot();
    G.npcs.alert(G.player.pos, 40);
    // 镜头后坐力
    G.camCtl.pitch += 0.008;
  }
}
