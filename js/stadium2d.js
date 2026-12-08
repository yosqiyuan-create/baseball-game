// Night stadium drawn with Canvas 2D from world geometry (flat colors, game-illustration look).
import { FIELD, fenceR, BASES } from './config.js?v=0.2.5';
import { fillPoly, groundLine, circlePts, projectPoly } from './view2d.js?v=0.2.5';

const C = {
  skyTop: '#060b1f', skyMid: '#14204a', skyLow: '#33386e',
  grass: '#3d9a3f', grassLight: '#48a84a', infieldGrass: '#45a347',
  dirt: '#c08a57', dirtDark: '#a8744a', track: '#b37f52',
  wall: '#1c4b36', wallTop: '#f2c200', line: '#f6f6f2',
  standBack: '#20243a', rim: '#0d1020', pole: '#f2c200',
};

let crowdTile = null;
function crowdPattern(ctx) {
  if (!crowdTile) {
    crowdTile = document.createElement('canvas');
    crowdTile.width = 256; crowdTile.height = 128;
    const g = crowdTile.getContext('2d');
    g.fillStyle = '#262b45';
    g.fillRect(0, 0, 256, 128);
    const cols = ['#f4f1e8', '#e8c547', '#202020', '#e86f1c', '#d33b3b', '#3a6bd6', '#f0d0b0', '#8a5a3c', '#ffffff', '#111111'];
    for (let row = 0; row < 16; row++) {
      for (let i = 0; i < 40; i++) {
        const x = i * 6.4 + (row % 2) * 3.2 + Math.random() * 1.5;
        const y = row * 8 + 2 + Math.random() * 1.5;
        g.fillStyle = cols[(Math.random() * cols.length) | 0];
        g.beginPath();
        g.ellipse(x, y + 2, 2.4, 3, 0, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = '#e9b994';
        g.beginPath();
        g.arc(x, y - 1.5, 1.4, 0, Math.PI * 2);
        g.fill();
      }
    }
  }
  return ctx.createPattern(crowdTile, 'repeat');
}

// Outline of the playing area wall (fair arc + foul walls + backstop), as [x, z, height].
function perimeter() {
  const pts = [];
  const pole = FIELD.fenceLine * Math.SQRT1_2, off = 14 * Math.SQRT1_2;
  pts.push([-28, 6, 2.4]);
  pts.push([-pole - off, -pole + off, 2.4]);
  for (let a = -45; a <= 45; a += 3) {
    const th = a * Math.PI / 180, r = fenceR(th);
    pts.push([r * Math.sin(th), -r * Math.cos(th), FIELD.fenceHeight]);
  }
  pts.push([pole + off, -pole + off, 2.4]);
  pts.push([28, 6, 2.4]);
  return pts;
}
const PERIM = perimeter();

function drawSky(ctx, cam) {
  const w = cam.w, h = cam.h;
  const hz = cam.project(0, 0, -3000);
  const horizon = hz ? hz.y : h * 0.4;
  const g = ctx.createLinearGradient(0, 0, 0, Math.max(10, horizon));
  g.addColorStop(0, C.skyTop);
  g.addColorStop(0.6, C.skyMid);
  g.addColorStop(1, C.skyLow);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
}

function drawLightTower(ctx, cam, x, z) {
  const base = cam.project(x, 0, z), top = cam.project(x, 46, z);
  if (!base || !top) return;
  ctx.strokeStyle = '#3a3f55';
  ctx.lineWidth = Math.max(1, 0.8 * top.s);
  ctx.beginPath(); ctx.moveTo(base.x, base.y); ctx.lineTo(top.x, top.y); ctx.stroke();
  const pw = 9 * top.s, ph = 5 * top.s;
  const glow = ctx.createRadialGradient(top.x, top.y, 0, top.x, top.y, pw * 2.2);
  glow.addColorStop(0, 'rgba(255,250,220,0.55)');
  glow.addColorStop(1, 'rgba(255,250,220,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(top.x - pw * 2.2, top.y - pw * 2.2, pw * 4.4, pw * 4.4);
  ctx.fillStyle = '#fffbe6';
  ctx.fillRect(top.x - pw / 2, top.y - ph / 2, pw, ph);
  ctx.strokeStyle = '#2a2d40';
  ctx.lineWidth = Math.max(1, 0.3 * top.s);
  ctx.strokeRect(top.x - pw / 2, top.y - ph / 2, pw, ph);
}

function drawStands(ctx, cam) {
  const pat = crowdPattern(ctx);
  const center = { x: 0, z: -45 };
  const segs = [];
  for (let i = 0; i < PERIM.length - 1; i++) {
    const a = PERIM[i], b = PERIM[i + 1];
    if (a[1] > -20 || b[1] > -20) continue; // no stands near home plate (the camera can be there)
    const out = (p) => { const dx = p[0] - center.x, dz = p[1] - center.z, l = Math.hypot(dx, dz); return [dx / l, dz / l]; };
    const na = out(a), nb = out(b);
    const D = 48, H = 30;
    const quad = [
      [a[0], a[2], a[1]], [b[0], b[2], b[1]],
      [b[0] + nb[0] * D, H, b[1] + nb[1] * D], [a[0] + na[0] * D, H, a[1] + na[1] * D],
    ];
    const mz = (a[1] + b[1]) / 2, mx = (a[0] + b[0]) / 2;
    const d = Math.hypot(mx - cam.pos.x, mz - cam.pos.z);
    segs.push({ quad, d, a, b, na, nb, D, H });
  }
  segs.sort((p, q) => q.d - p.d);
  for (const s of segs) {
    fillPoly(ctx, cam, s.quad, C.standBack);
    fillPoly(ctx, cam, s.quad, pat);
    // Roof rim.
    const { a, b, na, nb, D, H } = s;
    fillPoly(ctx, cam, [
      [a[0] + na[0] * D, H, a[1] + na[1] * D], [b[0] + nb[0] * D, H, b[1] + nb[1] * D],
      [b[0] + nb[0] * (D + 2), H + 3, b[1] + nb[1] * (D + 2)], [a[0] + na[0] * (D + 2), H + 3, a[1] + na[1] * (D + 2)],
    ], C.rim);
  }
}

function drawWall(ctx, cam) {
  for (let i = 0; i < PERIM.length - 1; i++) {
    const a = PERIM[i], b = PERIM[i + 1];
    fillPoly(ctx, cam, [[a[0], 0, a[1]], [b[0], 0, b[1]], [b[0], b[2], b[1]], [a[0], a[2], a[1]]], C.wall);
    if (a[2] === FIELD.fenceHeight && b[2] === FIELD.fenceHeight) {
      fillPoly(ctx, cam, [[a[0], a[2] - 0.25, a[1]], [b[0], b[2] - 0.25, b[1]], [b[0], b[2], b[1]], [a[0], a[2], a[1]]], C.wallTop);
    }
  }
  // Foul poles.
  for (const s of [-1, 1]) {
    const r = FIELD.fenceLine + 0.3;
    const x = s * r * Math.SQRT1_2, z = -r * Math.SQRT1_2;
    const b = cam.project(x, 0, z), t = cam.project(x, 24, z);
    if (!b || !t) continue;
    ctx.strokeStyle = C.pole;
    ctx.lineWidth = Math.max(1.5, 0.5 * t.s);
    ctx.beginPath(); ctx.moveTo(b.x, b.y); ctx.lineTo(t.x, t.y); ctx.stroke();
  }
}

function drawGround(ctx, cam) {
  fillPoly(ctx, cam, [[-400, 0, -400], [400, 0, -400], [400, 0, 60], [-400, 0, 60]], C.grass);
  // Mowing stripes (bands across the field).
  for (let z = 6; z > -140; z -= 12) {
    fillPoly(ctx, cam, [[-160, 0, z], [160, 0, z], [160, 0, z - 6], [-160, 0, z - 6]], C.grassLight);
  }
  // Warning track.
  const outer = [], inner = [];
  for (let a = -45; a <= 45; a += 3) {
    const th = a * Math.PI / 180;
    outer.push([fenceR(th) * Math.sin(th), 0, -fenceR(th) * Math.cos(th)]);
    inner.unshift([(fenceR(th) - 4.5) * Math.sin(th), 0, -(fenceR(th) - 4.5) * Math.cos(th)]);
  }
  fillPoly(ctx, cam, outer.concat(inner), C.track);

  // Infield dirt.
  const dirt = [[0, 0, 3], [24, 0, -21]];
  const mz = FIELD.moundZ;
  for (let th = -Math.PI / 4 + 0.08; th >= -3 * Math.PI / 4 - 0.08; th -= 0.06) dirt.push([Math.cos(th) * 29, 0, mz + Math.sin(th) * 29]);
  dirt.push([-24, 0, -21]);
  fillPoly(ctx, cam, dirt, C.dirt);
  // Infield grass.
  const ins = 1.6;
  fillPoly(ctx, cam, [[0, 0, -ins * 1.4], [BASES.first.x - ins, 0, BASES.first.z], [0, 0, BASES.second.z + ins * 1.4],
    [BASES.third.x + ins, 0, BASES.third.z]], C.infieldGrass);
  // Cutouts.
  fillPoly(ctx, cam, circlePts(0, 0, 4.2), C.dirt);
  for (const k of ['first', 'second', 'third']) fillPoly(ctx, cam, circlePts(BASES[k].x, BASES[k].z, 2.6, 20), C.dirt);
  fillPoly(ctx, cam, circlePts(0, mz, 2.8), C.dirtDark);
  fillPoly(ctx, cam, circlePts(0, mz, 2.0, 24, 0.12), '#c9935f');
  // Pitcher's rubber.
  fillPoly(ctx, cam, [[-0.3, 0.26, mz - 0.08], [0.3, 0.26, mz - 0.08], [0.3, 0.26, mz + 0.08], [-0.3, 0.26, mz + 0.08]], C.line);

  // Foul lines and batter's boxes.
  for (const s of [-1, 1]) {
    const r = FIELD.fenceLine;
    groundLine(ctx, cam, s * 0.6, -0.6, s * r * Math.SQRT1_2, -r * Math.SQRT1_2, 0.1, C.line);
    const cx = s * 0.95;
    groundLine(ctx, cam, cx - 0.6, -0.9, cx + 0.6, -0.9, 0.06, C.line);
    groundLine(ctx, cam, cx - 0.6, 0.9, cx + 0.6, 0.9, 0.06, C.line);
    groundLine(ctx, cam, cx - 0.6, -0.9, cx - 0.6, 0.9, 0.06, C.line);
    groundLine(ctx, cam, cx + 0.6, -0.9, cx + 0.6, 0.9, 0.06, C.line);
  }
  // Bases and home plate.
  for (const k of ['first', 'second', 'third']) {
    const b = BASES[k], h = 0.27;
    fillPoly(ctx, cam, [[b.x, 0.05, b.z - h], [b.x + h, 0.05, b.z], [b.x, 0.05, b.z + h], [b.x - h, 0.05, b.z]], C.line);
  }
  fillPoly(ctx, cam, [[-0.216, 0.02, 0], [0.216, 0.02, 0], [0.216, 0.02, 0.216], [0, 0.02, 0.432], [-0.216, 0.02, 0.216]], C.line, '#9c9c96', 1);
}

/**
 * Draws the whole stadium for the camera. Static views can be cached by the caller.
 */
export function drawStadium(ctx, cam) {
  drawSky(ctx, cam);
  // Light towers behind the stands.
  for (const [x, z] of [[-95, -60], [95, -60], [-55, -150], [55, -150], [-120, 10], [120, 10]]) drawLightTower(ctx, cam, x, z);
  drawGround(ctx, cam);
  drawStands(ctx, cam);
  drawWall(ctx, cam);
}

// Shadow ellipse on the ground.
export function groundShadow(ctx, cam, x, z, r, alpha = 0.3) {
  const pts = projectPoly(cam, circlePts(x, z, r, 14, 0.02));
  if (pts.length < 3) return;
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (const p of pts) ctx.lineTo(p.x, p.y);
  ctx.closePath();
  ctx.fillStyle = `rgba(0,0,0,${alpha})`;
  ctx.fill();
}
