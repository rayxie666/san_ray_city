// 通用数学与碰撞工具

export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const randRange = (a, b) => a + Math.random() * (b - a);
export const randPick = (arr) => arr[(Math.random() * arr.length) | 0];
export const dist2D = (ax, az, bx, bz) => Math.hypot(ax - bx, az - bz);

export function normalizeAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export function angleLerp(a, b, t) {
  return a + normalizeAngle(b - a) * clamp(t, 0, 1);
}

// 平滑系数：帧率无关的指数趋近
export const damp = (current, target, smoothing, dt) =>
  lerp(current, target, 1 - Math.pow(smoothing, dt));

/**
 * 圆形(俯视) vs AABB 列表的碰撞解算，直接修改 pos.x / pos.z。
 * colliders: [{minX, maxX, minZ, maxZ, height}]
 * 返回 true 表示发生了碰撞。忽略高于 collider.height 的位置(可飞越)。
 */
export function collideCircle(pos, r, colliders, y = 0) {
  let hit = false;
  for (const c of colliders) {
    if (c.height !== undefined && y > c.height) continue;
    const nx = clamp(pos.x, c.minX, c.maxX);
    const nz = clamp(pos.z, c.minZ, c.maxZ);
    let dx = pos.x - nx, dz = pos.z - nz;
    const d2 = dx * dx + dz * dz;
    if (d2 >= r * r) continue;
    hit = true;
    if (d2 > 1e-8) {
      const d = Math.sqrt(d2);
      pos.x = nx + (dx / d) * r;
      pos.z = nz + (dz / d) * r;
    } else {
      // 圆心在盒子内部：沿最浅的轴推出
      const pushLeft = pos.x - c.minX, pushRight = c.maxX - pos.x;
      const pushDown = pos.z - c.minZ, pushUp = c.maxZ - pos.z;
      const m = Math.min(pushLeft, pushRight, pushDown, pushUp);
      if (m === pushLeft) pos.x = c.minX - r;
      else if (m === pushRight) pos.x = c.maxX + r;
      else if (m === pushDown) pos.z = c.minZ - r;
      else pos.z = c.maxZ + r;
    }
  }
  return hit;
}
