// Minimal perspective camera for Canvas 2D drawing (world units: meters, y up).
export class Camera2D {
  constructor() {
    this.pos = { x: 0, y: 2, z: 5 };
    this.target = { x: 0, y: 1, z: -18 };
    this.fov = 40;
    this.w = 1; this.h = 1;
    this.near = 0.15;
    this.update();
  }
  setSize(w, h) { this.w = w; this.h = h; this.update(); }
  set(pos, target, fov) {
    Object.assign(this.pos, pos);
    Object.assign(this.target, target);
    if (fov) this.fov = fov;
    this.update();
  }
  update() {
    let fx = this.target.x - this.pos.x, fy = this.target.y - this.pos.y, fz = this.target.z - this.pos.z;
    const fl = Math.hypot(fx, fy, fz) || 1;
    fx /= fl; fy /= fl; fz /= fl;
    // right = f x up(0,1,0)
    let rx = -fz, ry = 0, rz = fx;
    const rl = Math.hypot(rx, rz) || 1;
    rx /= rl; rz /= rl;
    // up = r x f
    const ux = ry * fz - rz * fy, uy = rz * fx - rx * fz, uz = rx * fy - ry * fx;
    this.f = [fx, fy, fz]; this.r = [rx, ry, rz]; this.u = [ux, uy, uz];
    this.focal = (this.h / 2) / Math.tan((this.fov * Math.PI / 180) / 2);
  }
  // World point -> camera space {x, y, z} (z = depth in front of the camera).
  toCam(x, y, z) {
    const dx = x - this.pos.x, dy = y - this.pos.y, dz = z - this.pos.z;
    const f = this.f, r = this.r, u = this.u;
    return {
      x: dx * r[0] + dy * r[1] + dz * r[2],
      y: dx * u[0] + dy * u[1] + dz * u[2],
      z: dx * f[0] + dy * f[1] + dz * f[2],
    };
  }
  camToScreen(c) {
    const s = this.focal / c.z;
    return { x: this.w / 2 + c.x * s, y: this.h / 2 - c.y * s, s, z: c.z };
  }
  // Returns {x, y, s (pixels per meter at that depth), z} or null when behind the camera.
  project(x, y, z) {
    const c = this.toCam(x, y, z);
    if (c.z < this.near) return null;
    return this.camToScreen(c);
  }
}

// Projects a world polygon, clipping it against the near plane.
export function projectPoly(cam, pts) {
  const cs = pts.map((p) => cam.toCam(p[0], p[1], p[2]));
  const out = [];
  const n = cam.near;
  for (let i = 0; i < cs.length; i++) {
    const a = cs[i], b = cs[(i + 1) % cs.length];
    const ain = a.z >= n, bin = b.z >= n;
    if (ain) out.push(a);
    if (ain !== bin) {
      const t = (n - a.z) / (b.z - a.z);
      out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: n });
    }
  }
  return out.map((c) => cam.camToScreen(c));
}

export function fillPoly(ctx, cam, pts, fill, stroke, lw) {
  const s = projectPoly(cam, pts);
  if (s.length < 3) return;
  ctx.beginPath();
  ctx.moveTo(s[0].x, s[0].y);
  for (let i = 1; i < s.length; i++) ctx.lineTo(s[i].x, s[i].y);
  ctx.closePath();
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw || 1; ctx.stroke(); }
}

// A line on the ground with a width in meters (drawn as a thin quad).
export function groundLine(ctx, cam, x1, z1, x2, z2, width, color, y = 0.01) {
  const dx = x2 - x1, dz = z2 - z1, l = Math.hypot(dx, dz) || 1;
  const nx = -dz / l * width / 2, nz = dx / l * width / 2;
  fillPoly(ctx, cam, [[x1 + nx, y, z1 + nz], [x2 + nx, y, z2 + nz], [x2 - nx, y, z2 - nz], [x1 - nx, y, z1 - nz]], color);
}

export function circlePts(cx, cz, r, n = 28, y = 0, a0 = 0, a1 = Math.PI * 2) {
  const pts = [];
  for (let i = 0; i <= n; i++) {
    const a = a0 + (a1 - a0) * i / n;
    pts.push([cx + Math.cos(a) * r, y, cz + Math.sin(a) * r]);
  }
  return pts;
}
