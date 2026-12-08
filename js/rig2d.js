// 2D cut-out players: parts on a skeleton, drawn with outlines, flat colors and cel shading.
// Rig space: meters, x to the screen right, y up, origin on the ground under the hips.

const DIM = {
  headR: 0.145, neck: 0.05, torso: 0.53,
  shoulderW: 0.2, hipW: 0.1,
  uarm: 0.29, farm: 0.26, thigh: 0.43, shin: 0.43, foot: 0.15,
};
const SKIN = '#f1c39d', OUTLINE = '#17151a', GLOVE = '#8a5223', BAT = '#d7a05a';

const rad = (d) => d * Math.PI / 180;
const lerp = (a, b, t) => a + (b - a) * t;
const dirDown = (deg) => [Math.sin(rad(deg)), -Math.cos(rad(deg))];
const dirUp = (deg) => [Math.sin(rad(deg)), Math.cos(rad(deg))];
const add = (p, d, l) => [p[0] + d[0] * l, p[1] + d[1] * l];

function shadeColor(hex, k) {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.min(255, Math.round(((n >> 16) & 255) * k));
  const g = Math.min(255, Math.round(((n >> 8) & 255) * k));
  const b = Math.min(255, Math.round((n & 255) * k));
  return `rgb(${r},${g},${b})`;
}

// ---------------------------------------------------------------- pose helpers
const NUM_KEYS = ['torso', 'tl', 'head', 'thL', 'shL', 'thR', 'shR', 'ltL', 'lsL', 'ltR', 'lsR', 'uaL', 'faL', 'uaR', 'faR', 'fL', 'fR'];
export function lerpPose(a, b, t) {
  const o = {};
  for (const k of NUM_KEYS) o[k] = lerp(a[k] ?? DEF[k], b[k] ?? DEF[k], t);
  o.hip = [lerp((a.hip || DEF.hip)[0], (b.hip || DEF.hip)[0], t), lerp((a.hip || DEF.hip)[1], (b.hip || DEF.hip)[1], t)];
  for (const k of ['hL', 'hR', 'hLrel', 'hRrel']) {
    if (a[k] && b[k]) o[k] = [lerp(a[k][0], b[k][0], t), lerp(a[k][1], b[k][1], t)];
    else if (a[k] || b[k]) o[k] = (t < 0.5 ? a[k] : b[k]) || null;
  }
  if (a.bat && b.bat) {
    o.bat = { grip: [lerp(a.bat.grip[0], b.bat.grip[0], t), lerp(a.bat.grip[1], b.bat.grip[1], t)],
      ang: lerp(a.bat.ang, b.bat.ang, t), len: lerp(a.bat.len ?? 1, b.bat.len ?? 1, t) };
  }
  o.prefL = (t < 0.5 ? a.prefL : b.prefL) || a.prefL || b.prefL;
  o.batBehind = t < 0.5 ? a.batBehind : b.batBehind;
  o.prefR = (t < 0.5 ? a.prefR : b.prefR) || a.prefR || b.prefR;
  return o;
}
const DEF = { hip: [0, 0.9], torso: 0, tl: 1, head: 0, thL: 4, shL: -2, thR: 4, shR: -2, ltL: 1, lsL: 1, ltR: 1, lsR: 1,
  uaL: 10, faL: 10, uaR: 10, faR: 10, fL: 0, fR: 0 };

// Smooth curve through keyframes (Catmull-Rom): motion keeps flowing through each key instead of stopping there.
const cr = (p0, p1, p2, p3, t) => 0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (-p0 + 3 * p1 - 3 * p2 + p3) * t * t * t);
const ARR_KEYS = ['hip', 'hL', 'hR', 'hLrel', 'hRrel'];
function crPose(a, b, c, d, t) {
  const o = lerpPose(b, c, t);
  const num = (x, k) => (x[k] ?? DEF[k]);
  for (const k of NUM_KEYS) o[k] = cr(num(a, k), num(b, k), num(c, k), num(d, k), t);
  for (const k of ARR_KEYS) {
    const A = a[k] || (k === 'hip' ? DEF.hip : null), B = b[k] || (k === 'hip' ? DEF.hip : null);
    const C = c[k] || (k === 'hip' ? DEF.hip : null), D = d[k] || (k === 'hip' ? DEF.hip : null);
    if (A && B && C && D) o[k] = [cr(A[0], B[0], C[0], D[0], t), cr(A[1], B[1], C[1], D[1], t)];
  }
  if (a.bat && b.bat && c.bat && d.bat) {
    const g = (x) => x.bat.grip;
    o.bat = {
      grip: [cr(g(a)[0], g(b)[0], g(c)[0], g(d)[0], t), cr(g(a)[1], g(b)[1], g(c)[1], g(d)[1], t)],
      ang: cr(a.bat.ang, b.bat.ang, c.bat.ang, d.bat.ang, t),
      len: Math.max(0.15, cr(a.bat.len ?? 1, b.bat.len ?? 1, c.bat.len ?? 1, d.bat.len ?? 1, t)),
    };
  }
  return o;
}
function keyed(keys, u) {
  const n = keys.length;
  u = Math.max(keys[0][0], Math.min(keys[n - 1][0], u));
  let i = 0;
  while (i < n - 2 && u > keys[i + 1][0]) i++;
  const t = (u - keys[i][0]) / (keys[i + 1][0] - keys[i][0]);
  const P = (j) => keys[Math.max(0, Math.min(n - 1, j))][1];
  return crPose(P(i - 1), P(i), P(i + 1), P(i + 2), t);
}
// Ease in and out: slow start, slow stop.
export const ease = (t) => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };

// ---------------------------------------------------------------- poses
export const POSE = {
  stand: { hip: [0, 0.9], thL: 5, shL: -3, thR: 5, shR: -3, hL: [0.3, 0.6], hR: [-0.3, 0.6] },
  ready: { hip: [0, 0.74], tl: 0.86, thL: 26, shL: -34, thR: 26, shR: -34, hL: [0.17, 0.62], hR: [-0.17, 0.62] },
  catcher: { hip: [0, 0.42], tl: 0.9, thL: 80, ltL: 0.78, shL: -80, lsL: 0.95, thR: 80, ltR: 0.78, shR: -80, lsR: 0.95,
    hLrel: [-0.04, 0.27], hRrel: [0.3, 0.06] },  // mitt in front of the chest, bare hand by the knee
};

// Right-handed pitcher seen from the front (his right arm is on the screen left).
const PITCH_KEYS = [
  [0.0, { hip: [0, 0.9], thL: 5, shL: -3, thR: 5, shR: -3, hL: [0.03, 1.2], hR: [-0.03, 1.2] }],
  [0.2, { hip: [0.01, 0.91], torso: -2, thL: 40, ltL: 0.9, shL: -45, thR: 4, shR: -2, hL: [0.04, 1.28], hR: [-0.03, 1.28] }],
  [0.45, { hip: [0.02, 0.92], torso: -6, thL: 150, ltL: 0.5, shL: -150, thR: 2, shR: 0, hL: [0.04, 1.32], hR: [-0.02, 1.32] }],
  [0.6, { hip: [0.01, 0.87], torso: -2, thL: 70, ltL: 0.75, shL: -50, thR: 6, ltR: 0.97, shR: 14, hL: [0.26, 1.3], hR: [-0.32, 1.22] }],
  [0.72, { hip: [0, 0.82], torso: 4, thL: 16, shL: 4, lsL: 1.04, thR: 10, ltR: 0.92, shR: 30, hL: [0.48, 1.34], hR: [-0.62, 1.4], prefR: 'out' }],
  [0.86, { hip: [0, 0.8], torso: 0, tl: 0.98, thL: 12, shL: 2, thR: 20, ltR: 0.88, shR: 46, hL: [0.38, 1.22], hR: [-0.42, 1.72], prefR: 'out' }],
  [1.0, { hip: [0, 0.78], torso: -4, tl: 0.95, thL: 10, shL: 0, thR: 28, ltR: 0.86, shR: 60, hL: [0.24, 1.1], hR: [-0.1, 1.74], prefR: 'out' }],
  [1.15, { hip: [0.03, 0.76], torso: 6, tl: 0.92, thL: 9, shL: 0, thR: 26, ltR: 0.83, shR: 56, hL: [0.28, 1.04], hR: [0.12, 1.25] }],
  [1.4, { hip: [0.05, 0.74], torso: 12, tl: 0.88, thL: 8, shL: 0, thR: 22, ltR: 0.8, shR: 50, hL: [0.3, 1.0], hR: [0.32, 0.84] }],
];
export function posePitcher(u) { return keyed(PITCH_KEYS, u); }

// Right-handed batter seen from the side, facing the plate (screen right). Near side = right.
const STANCE = { hip: [0, 0.84], torso: 8, head: -6, thL: 24, shL: -12, thR: -20, shR: 14, fL: 0, fR: 0,
  batBehind: true, bat: { grip: [-0.18, 1.24], ang: -28, len: 1 } };
const SWING_KEYS = [
  [0.0, STANCE],
  [0.15, { ...STANCE, bat: { grip: [-0.24, 1.26], ang: -40, len: 1 } }],
  [0.25, { ...STANCE, hip: [0.02, 0.83], thL: 30, shL: -16, bat: { grip: [-0.2, 1.2], ang: -60, len: 0.98 } }],
  [0.35, { ...STANCE, batBehind: false, hip: [0.04, 0.82], thL: 34, shL: -20, bat: { grip: [-0.08, 1.15], ang: -85, len: 0.95 } }],
  [0.43, { hip: [0.06, 0.81], torso: 6, head: -5, thL: 32, shL: -12, thR: -24, shR: 28, fR: 15, bat: { grip: [0.06, 1.06], ang: -60, len: 0.35 } }],
  [0.5, { hip: [0.08, 0.8], torso: 4, head: -4, thL: 30, shL: -6, thR: -28, shR: 40, fR: 30, bat: { grip: [0.2, 1.0], ang: 92, len: 0.78 } }],
  [0.6, { hip: [0.08, 0.8], torso: 2, head: -2, thL: 29, shL: -5, thR: -27, shR: 44, fR: 35, bat: { grip: [0.27, 1.07], ang: 72, len: 0.74 } }],
  [0.7, { hip: [0.08, 0.8], torso: 0, head: 0, thL: 28, shL: -4, thR: -26, shR: 48, fR: 40, bat: { grip: [0.3, 1.18], ang: 50, len: 0.7 } }],
  [0.85, { hip: [0.07, 0.81], torso: -1, head: 2, thL: 27, shL: -4, thR: -19, shR: 52, fR: 45, bat: { grip: [0.24, 1.36], ang: -20, len: 0.78 } }],
  [1.0, { hip: [0.06, 0.82], torso: -2, head: 4, thL: 26, shL: -4, thR: -12, shR: 55, fR: 50, bat: { grip: [0.12, 1.46], ang: -120, len: 0.9 } }],
];
export function poseBatter(mode, p = 0, buntY = 1.0) {
  if (mode === 'swing') return keyed(SWING_KEYS, p);
  if (mode === 'bunt') return { ...STANCE, batBehind: false, torso: 12, bat: { grip: [0.22, buntY - 0.05], ang: 95, len: 0.6 } };
  return STANCE;
}
export function poseBatterIdle(t) {
  const w = Math.sin(t * 2.2);
  return { ...STANCE, bat: { grip: [-0.18 - w * 0.012, 1.24 + w * 0.008], ang: -28 + w * 5, len: 1 } };
}

// Running, side view facing right.
export function poseRun(t) {
  const s = Math.sin(t * 12), c = Math.cos(t * 12);
  return {
    hip: [0, 0.86 + Math.abs(c) * 0.04], torso: 14, head: -8,
    thL: 40 * s, shL: -20 - 50 * Math.max(0, -s), thR: -40 * s, shR: -20 - 50 * Math.max(0, s),
    uaL: -40 * s, faL: 85, uaR: 40 * s, faR: 85, fL: 0, fR: 0,
  };
}

// ---------------------------------------------------------------- drawing primitives
function capsulePath(ctx, a, b, ra, rb) {
  const ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
  ctx.beginPath();
  ctx.arc(b[0], b[1], rb, ang - Math.PI / 2, ang + Math.PI / 2);
  ctx.arc(a[0], a[1], ra, ang + Math.PI / 2, ang + Math.PI * 1.5);
  ctx.closePath();
}

class Painter {
  constructor(ctx, ox, oy, ppm, flip) {
    this.ctx = ctx; this.ox = ox; this.oy = oy; this.ppm = ppm; this.flip = flip ? -1 : 1;
    this.lw = Math.max(1, Math.min(4, ppm * 0.022));
    this.detail = ppm >= 28;
  }
  S(p) { return [this.ox + p[0] * this.ppm * this.flip, this.oy - p[1] * this.ppm]; }
  r(m) { return m * this.ppm; }

  // Fill + optional pinstripes + cel shade + outline for the current path.
  finish(fill, stripe, axis, shade = true) {
    const ctx = this.ctx;
    ctx.fillStyle = fill;
    ctx.fill();
    if ((stripe && this.detail) || shade) {
      ctx.save();
      ctx.clip();
      if (stripe && this.detail) this.stripes(stripe, axis);
      if (shade) {
        ctx.fillStyle = 'rgba(30,25,45,0.17)';
        ctx.fillRect(this.ox - 2000, this.oy - 2000, 4000, 4000);
      }
      ctx.restore();
    }
  }
  stripes(color, axis) {
    const ctx = this.ctx;
    const [a, b] = axis;
    const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1;
    const ux = dx / l, uy = dy / l, nx = -uy, ny = ux;
    const gap = this.r(0.055), w = Math.max(0.7, this.r(0.008));
    ctx.strokeStyle = color;
    ctx.lineWidth = w;
    ctx.beginPath();
    for (let k = -14; k <= 14; k++) {
      const cx = (a[0] + b[0]) / 2 + nx * gap * k, cy = (a[1] + b[1]) / 2 + ny * gap * k;
      ctx.moveTo(cx - ux * 3 * l, cy - uy * 3 * l);
      ctx.lineTo(cx + ux * 3 * l, cy + uy * 3 * l);
    }
    ctx.stroke();
  }
  // Cel shade: darken the part of the shape not covered by the shape shifted toward the light (top-left).
  limb(a, b, ra, rb, fill, opts = {}) {
    const ctx = this.ctx;
    const A = this.S(a), B = this.S(b), RA = this.r(ra), RB = this.r(rb);
    capsulePath(ctx, A, B, RA, RB);
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.save();
    capsulePath(ctx, A, B, RA, RB);
    ctx.clip();
    if (opts.stripe && this.detail) this.stripes(opts.stripe, [A, B]);
    const o = (RA + RB) * 0.32;
    ctx.beginPath();
    ctx.rect(A[0] - 2000, A[1] - 2000, 4000, 4000);
    capsulePath(ctx, [A[0] - o, A[1] - o], [B[0] - o, B[1] - o], RA, RB);
    ctx.fillStyle = 'rgba(30,25,45,0.2)';
    ctx.fill('evenodd');
    ctx.restore();
    capsulePath(ctx, A, B, RA, RB);
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = this.lw;
    ctx.stroke();
  }
  circle(c, r, fill, outline = true) {
    const ctx = this.ctx, C = this.S(c);
    ctx.beginPath();
    ctx.arc(C[0], C[1], this.r(r), 0, Math.PI * 2);
    ctx.fillStyle = fill; ctx.fill();
    if (outline) { ctx.strokeStyle = OUTLINE; ctx.lineWidth = this.lw; ctx.stroke(); }
  }
  poly(pts, fill, opts = {}) {
    const ctx = this.ctx;
    const sp = pts.map((p) => this.S(p));
    ctx.beginPath();
    ctx.moveTo(sp[0][0], sp[0][1]);
    for (let i = 1; i < sp.length; i++) ctx.lineTo(sp[i][0], sp[i][1]);
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
    if (opts.stripe && this.detail && opts.axis) {
      ctx.save(); ctx.clip(); this.stripes(opts.stripe, opts.axis.map((p) => this.S(p))); ctx.restore();
      ctx.beginPath(); ctx.moveTo(sp[0][0], sp[0][1]);
      for (let i = 1; i < sp.length; i++) ctx.lineTo(sp[i][0], sp[i][1]);
      ctx.closePath();
    }
    if (opts.shadeSide) {
      ctx.save(); ctx.clip();
      const s = opts.shadeSide.map((p) => this.S(p));
      ctx.beginPath(); ctx.moveTo(s[0][0], s[0][1]);
      for (let i = 1; i < s.length; i++) ctx.lineTo(s[i][0], s[i][1]);
      ctx.closePath();
      ctx.fillStyle = 'rgba(30,25,45,0.18)'; ctx.fill();
      ctx.restore();
      ctx.beginPath(); ctx.moveTo(sp[0][0], sp[0][1]);
      for (let i = 1; i < sp.length; i++) ctx.lineTo(sp[i][0], sp[i][1]);
      ctx.closePath();
    }
    if (opts.outline !== false) { ctx.strokeStyle = OUTLINE; ctx.lineWidth = this.lw; ctx.stroke(); }
  }
  line(a, b, color, wM, minPx = 0.8) {
    const ctx = this.ctx, A = this.S(a), B = this.S(b);
    ctx.strokeStyle = color; ctx.lineWidth = Math.max(minPx, this.r(wM)); ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(A[0], A[1]); ctx.lineTo(B[0], B[1]); ctx.stroke();
  }
  text(str, c, sizeM, fill, edge, angDeg = 0) {
    if (!this.detail) return;
    const ctx = this.ctx, C = this.S(c);
    ctx.save();
    ctx.translate(C[0], C[1]);
    ctx.rotate(rad(angDeg) * this.flip);
    if (this.flip < 0) ctx.scale(-1, 1);
    ctx.font = `900 ${this.r(sizeM)}px "Arial Black", "Helvetica Neue", Arial, sans-serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.lineWidth = Math.max(1.5, this.r(sizeM) * 0.16);
    ctx.strokeStyle = edge; ctx.strokeText(str, 0, 0);
    ctx.fillStyle = fill; ctx.fillText(str, 0, 0);
    ctx.restore();
  }
}

function ik(s, t, L1, L2, pref, hipX) {
  const dx = t[0] - s[0], dy = t[1] - s[1];
  const d = Math.max(Math.abs(L1 - L2) + 0.03, Math.min(Math.hypot(dx, dy), L1 + L2 - 0.001));
  const base = Math.atan2(dy, dx);
  const a = Math.acos(Math.max(-1, Math.min(1, (L1 * L1 + d * d - L2 * L2) / (2 * L1 * d))));
  const e1 = [s[0] + Math.cos(base + a) * L1, s[1] + Math.sin(base + a) * L1];
  const e2 = [s[0] + Math.cos(base - a) * L1, s[1] + Math.sin(base - a) * L1];
  const end = [s[0] + Math.cos(base) * d, s[1] + Math.sin(base) * d];
  let e;
  if (pref === 'up') e = e1[1] > e2[1] ? e1 : e2;
  else if (pref === 'out') e = Math.abs(e1[0] - hipX) > Math.abs(e2[0] - hipX) ? e1 : e2;
  else e = e1[1] < e2[1] ? e1 : e2;
  return [e, end];
}

// ---------------------------------------------------------------- the player
/**
 * opt: { x, y: screen point on the ground, ppm: pixels per meter, team, view: 'front'|'back'|'side',
 *        flip, pose, number, glove (bool), helmet (bool), catcherGear (bool), mitt: [x,y] rig-space target }
 */
export function drawPlayer(ctx, opt) {
  if (opt.art && opt.view !== 'side' && opt.art.view === opt.view) { drawArtFB(ctx, opt, opt.art); return; }
  if (opt.art && opt.view === 'side' && opt.art.view !== 'side') opt = { ...opt, art: opt.sideArt };
  if (opt.art && opt.view === 'side') {
    if (opt.flip) {
      ctx.save();
      ctx.translate(opt.x * 2, 0);
      ctx.scale(-1, 1);
      drawArtSide(ctx, opt, opt.art);
      ctx.restore();
    } else drawArtSide(ctx, opt, opt.art);
    return;
  }
  const P = new Painter(ctx, opt.x, opt.y, opt.ppm, opt.flip);
  const team = opt.team, view = opt.view;
  const pose = { ...DEF, ...opt.pose };
  const hip = pose.hip;
  for (const sd of ['L', 'R']) if (pose['h' + sd + 'rel']) pose['h' + sd] = add(hip, pose['h' + sd + 'rel'], 1);
  const up = dirUp(pose.torso);
  const neck = add(hip, up, DIM.torso * pose.tl);
  const headC = add(neck, dirUp(pose.torso + pose.head), DIM.neck + DIM.headR);
  const perp = [up[1], -up[0]];

  // Which screen side each limb is on (+1 right, -1 left), and its outward sign for FK angles.
  const sideX = view === 'front' ? { L: 1, R: -1 } : view === 'back' ? { L: -1, R: 1 } : { L: 0, R: 0 };
  const sgn = view === 'side' ? { L: 1, R: 1 } : sideX;

  const shoulder = {}, hipJ = {};
  for (const k of ['L', 'R']) {
    if (view === 'side') {
      shoulder[k] = add(add(neck, up, -0.07), perp, k === 'R' ? 0.01 : -0.03);
      hipJ[k] = add(hip, perp, k === 'R' ? 0.01 : -0.02);
    } else {
      shoulder[k] = add(add(neck, up, -0.08), perp, sideX[k] * DIM.shoulderW * 0.86);
      hipJ[k] = add(hip, perp, sideX[k] * DIM.hipW);
    }
  }

  // Legs (FK).
  const leg = {};
  for (const k of ['L', 'R']) {
    const tAng = sgn[k] * pose['th' + k];
    const knee = add(hipJ[k], dirDown(tAng), DIM.thigh * pose['lt' + k]);
    const sAng = tAng + sgn[k] * pose['sh' + k];
    const ankle = add(knee, dirDown(sAng), DIM.shin * pose['ls' + k]);
    let toe;
    if (view === 'side') toe = add(ankle, [Math.cos(rad(pose['f' + k])), Math.sin(rad(pose['f' + k]))], DIM.foot);
    else toe = add(ankle, [sideX[k] * 0.04, -0.02], 0.5);
    leg[k] = { hip: hipJ[k], knee, ankle, toe };
  }

  // Arms: IK to hand targets, bat grip, or FK.
  const arm = {};
  let bat = null;
  if (pose.bat) {
    const d = dirUp(pose.bat.ang);
    bat = { grip: pose.bat.grip, d, len: pose.bat.len ?? 1 };
    pose.hL = pose.bat.grip;
    pose.hR = add(pose.bat.grip, d, 0.09);
  }
  for (const k of ['L', 'R']) {
    const s = shoulder[k];
    if (pose['h' + k]) {
      const [e, w] = ik(s, pose['h' + k], DIM.uarm, DIM.farm, pose['pref' + k] || 'down', hip[0]);
      arm[k] = { s, e, w };
    } else {
      const ua = -pose.torso + sgn[k] * pose['ua' + k];
      const e = add(s, dirDown(ua), DIM.uarm);
      const w = add(e, dirDown(ua + sgn[k] * pose['fa' + k]), DIM.farm);
      arm[k] = { s, e, w };
    }
  }

  const jersey = team.jersey, pin = team.pinstripe;
  const pants = team.jersey;

  const drawLeg = (k, far) => {
    const g = leg[k], c = far ? 0.86 : 1;
    const col = (hex) => (far ? shadeColor(hex, c) : hex);
    const kneeLow = [lerp(g.knee[0], g.ankle[0], 0.3), lerp(g.knee[1], g.ankle[1], 0.3)];
    P.limb(g.hip, g.knee, 0.095, 0.072, col(pants), { stripe: pin });
    P.limb(kneeLow, g.ankle, 0.056, 0.046, col(team.socks));
    P.limb(g.knee, kneeLow, 0.072, 0.064, col(pants), { stripe: pin });
    if (P.detail) {
      const band = [lerp(kneeLow[0], g.ankle[0], 0.35), lerp(kneeLow[1], g.ankle[1], 0.35)];
      const band2 = [lerp(kneeLow[0], g.ankle[0], 0.5), lerp(kneeLow[1], g.ankle[1], 0.5)];
      P.line(band, band2, team.sockBand, 0.08);
    }
    // Shoe.
    P.limb(g.ankle, g.toe, 0.05, 0.045, '#1c1c20');
    if (opt.catcherGear) P.limb(g.knee, kneeLow, 0.085, 0.08, team.dark);
  };

  const drawArm = (k, far) => {
    const a = arm[k], c = far ? 0.86 : 1;
    const col = (hex) => (far ? shadeColor(hex, c) : hex);
    const sleeveEnd = [lerp(a.s[0], a.e[0], 0.5), lerp(a.s[1], a.e[1], 0.5)];
    P.limb(a.s, a.e, 0.058, 0.05, col(team.sleeve));
    P.limb(a.s, sleeveEnd, 0.075, 0.066, col(jersey), { stripe: pin });
    if (team.piping && P.detail) P.line(add(sleeveEnd, perp, -0.06), add(sleeveEnd, perp, 0.06), team.piping, 0.018);
    P.limb(a.e, a.w, 0.049, 0.042, col(team.sleeve));
    const isGlove = (opt.glove && k === 'L') || (opt.catcherGear && k === 'L');
    if (isGlove) {
      P.circle(a.w, opt.catcherGear ? 0.13 : 0.1, GLOVE);
      if (P.detail) P.circle(a.w, opt.catcherGear ? 0.07 : 0.05, shadeColor(GLOVE, 0.75), false);
    } else {
      P.circle(a.w, 0.052, opt.helmet ? '#f4f4f4' : col(SKIN));
    }
  };

  const drawTorso = () => {
    const u = up, p = perp, N = neck, H = hip;
    if (view === 'side') {
      const pts = [
        add(add(N, p, 0.06), u, -0.02), add(add(N, p, 0.15), u, -0.16), add(add(H, p, 0.12), u, 0.2),
        add(add(H, p, 0.13), u, -0.02), add(add(H, p, -0.14), u, -0.02), add(add(H, p, -0.12), u, 0.25),
        add(add(N, p, -0.13), u, -0.14), add(add(N, p, -0.05), u, -0.01),
      ];
      P.poly(pts, jersey, { stripe: pin, axis: [H, N], shadeSide: [add(H, p, -0.2), add(N, p, -0.2), add(N, p, -0.03), add(H, p, -0.03)] });
      if (team.piping && P.detail) P.line(add(N, p, -0.02), add(N, p, 0.06), team.piping, 0.02);
      // Belt.
      P.line(add(add(H, p, 0.13), u, 0.03), add(add(H, p, -0.14), u, 0.03), team.belt, 0.04);
      if (opt.number != null) P.text(String(opt.number), add(add(N, p, -0.06), u, -0.2), 0.13, team.numFill, team.numEdge, pose.torso);
    } else {
      const SW = DIM.shoulderW, WW = 0.15, HW = 0.17;
      const pts = [
        add(add(H, p, -HW), u, -0.03), add(add(H, p, -WW), u, 0.12), add(add(N, p, -SW), u, -0.16),
        add(add(N, p, -SW * 0.82), u, -0.02), add(add(N, p, -0.07), u, 0.01), add(add(N, p, 0.07), u, 0.01),
        add(add(N, p, SW * 0.82), u, -0.02), add(add(N, p, SW), u, -0.16), add(add(H, p, WW), u, 0.12),
        add(add(H, p, HW), u, -0.03),
      ];
      P.poly(pts, jersey, { stripe: pin, axis: [H, N], shadeSide: [add(H, p, 0.03), add(N, p, 0.03), add(N, p, 0.4), add(H, p, 0.4)] });
      // Belt.
      P.line(add(add(H, p, -WW * 1.05), u, 0.04), add(add(H, p, WW * 1.05), u, 0.04), team.belt, 0.045);
      if (view === 'back') {
        if (opt.number != null) P.text(String(opt.number), add(N, u, -0.22), 0.2, team.numFill, team.numEdge, pose.torso);
      } else {
        if (team.piping && P.detail) P.line(add(N, p, -0.07), add(add(N, p, 0), u, -0.08), team.piping, 0.018),
          P.line(add(N, p, 0.07), add(add(N, p, 0), u, -0.08), team.piping, 0.018);
        P.text(team.word, add(N, u, -0.17), 0.075, team.wordFill, team.wordEdge, pose.torso);
        if (opt.number != null) P.text(String(opt.number), add(add(N, u, -0.32), p, -0.08), 0.085, team.numFill, team.numEdge, pose.torso);
      }
    }
    if (opt.catcherGear && view === 'back' && P.detail) {
      // Chest-protector straps (kept clear of the number).
      P.line(add(add(N, p, -0.13), u, -0.04), add(add(N, p, -0.17), u, -0.2), team.dark, 0.028);
      P.line(add(add(N, p, 0.13), u, -0.04), add(add(N, p, 0.17), u, -0.2), team.dark, 0.028);
      P.line(add(add(H, p, -0.15), u, 0.2), add(add(H, p, 0.15), u, 0.2), team.dark, 0.026);
      if (opt.number != null) P.text(String(opt.number), add(N, u, -0.22), 0.2, team.numFill, team.numEdge, pose.torso);
    }
  };

  const drawHead = () => {
    const c = headC, R = DIM.headR, a = pose.torso + pose.head;
    const hu = dirUp(a), hp = [hu[1], -hu[0]];
    const capCol = opt.helmet ? team.helmet : team.cap;
    // Neck.
    P.limb(neck, add(neck, hu, 0.08), 0.055, 0.055, SKIN);
    if (view === 'side') {
      P.circle(c, R, SKIN);
      if (P.detail) {
        // Ear, eye, brow, nose, mouth (facing screen right).
        P.circle(add(add(c, hp, -0.015), hu, -0.01), 0.032, SKIN);
        const eye = add(add(c, hp, 0.088), hu, -0.012);
        P.poly(ellipsePts(eye, 0.012, 0.019, hu, hp), '#1d2440', { outline: false });
        P.circle(add(add(eye, hp, 0.004), hu, 0.007), 0.0045, '#ffffff', false);
        P.line(add(add(eye, hp, -0.022), hu, 0.03), add(add(eye, hp, 0.024), hu, 0.022), '#2a2018', 0.013);
        P.poly([add(add(c, hp, R * 0.93), hu, 0.0), add(add(c, hp, R * 1.12), hu, -0.045), add(add(c, hp, R * 0.92), hu, -0.055)], SKIN, { outline: true });
        P.line(add(add(c, hp, 0.07), hu, -0.085), add(add(c, hp, 0.12), hu, -0.08), '#6b3a2e', 0.01);
      }
      if (opt.helmet) {
        P.poly(semi(c, R * 1.14, a, -170, 18, hu, hp, 0.035), capCol);
        P.poly([add(add(c, hp, R * 0.55), hu, 0.075), add(add(c, hp, R * 1.42), hu, 0.05), add(add(c, hp, R * 1.38), hu, 0.032), add(add(c, hp, R * 0.55), hu, 0.05)], capCol);
        if (P.detail) P.line(add(add(c, hp, -0.05), hu, 0.13), add(add(c, hp, 0.05), hu, 0.15), 'rgba(255,255,255,0.45)', 0.02);
        if (P.detail) star(P, add(add(c, hp, 0.04), hu, 0.08), 0.035, team.emblem);
      } else {
        P.poly(semi(c, R * 1.05, a, -110, 70, hu, hp, 0.025), capCol);
        P.poly([add(add(c, hp, R * 0.55), hu, 0.035), add(add(c, hp, R * 1.55), hu, 0.0), add(add(c, hp, R * 1.5), hu, -0.02), add(add(c, hp, R * 0.55), hu, 0.005)], team.brim);
      }
    } else if (view === 'front') {
      // Ears, face, eyes, brows, mouth.
      P.circle(add(c, hp, -R * 0.98), 0.033, SKIN);
      P.circle(add(c, hp, R * 0.98), 0.033, SKIN);
      P.circle(c, R, SKIN);
      if (P.detail) {
        for (const s of [-1, 1]) {
          const e = add(add(c, hp, s * 0.052), hu, -0.005);
          P.poly(ellipsePts(e, 0.019, 0.027, hu, hp), '#1d2440', { outline: false });
          P.circle(add(add(e, hp, 0.006), hu, 0.01), 0.006, '#ffffff', false);
          P.line(add(add(c, hp, s * 0.085), hu, 0.04), add(add(c, hp, s * 0.025), hu, 0.028), '#2a2018', 0.02);
        }
        P.line(add(add(c, hp, -0.025), hu, -0.075), add(add(c, hp, 0.025), hu, -0.075), '#6b3a2e', 0.011);
        P.line(add(add(c, hp, 0.0), hu, -0.02), add(add(c, hp, 0.012), hu, -0.045), 'rgba(150,80,50,0.6)', 0.01);
      }
      if (opt.catcherGear) {
        // Mask bars.
        P.line(add(add(c, hp, -0.1), hu, -0.02), add(add(c, hp, 0.1), hu, -0.02), '#333', 0.015);
        P.line(add(add(c, hp, -0.09), hu, -0.08), add(add(c, hp, 0.09), hu, -0.08), '#333', 0.015);
      }
      P.poly(semi(c, R * 1.06, a, -92, 92, hu, hp, 0.035), capCol);
      P.poly([add(add(c, hp, -R * 1.02), hu, 0.04), add(add(c, hp, R * 1.02), hu, 0.04), add(add(c, hp, R * 0.9), hu, 0.005), add(add(c, hp, -R * 0.9), hu, 0.005)], team.brim);
      if (P.detail) star(P, add(c, hu, 0.1), 0.035, team.emblem);
    } else {
      // Back of the head.
      P.circle(add(c, hp, -R * 0.98), 0.033, SKIN);
      P.circle(add(c, hp, R * 0.98), 0.033, SKIN);
      P.circle(c, R, '#2a221c');
      P.poly(semi(c, R * 1.08, a, -95, 95, hu, hp, 0.02), capCol);
      if (opt.catcherGear) P.line(add(c, hp, -R), add(c, hp, R), '#333', 0.02);
    }
  };

  const drawBat = () => {
    if (!bat || opt.noBat) return;
    const knob = add(bat.grip, bat.d, -0.05);
    const tip = add(bat.grip, bat.d, 0.84 * bat.len);
    const mid = add(bat.grip, bat.d, 0.3 * bat.len);
    P.limb(knob, mid, 0.017, 0.02, BAT);
    P.limb(mid, tip, 0.02, 0.034, BAT);
  };

  // Draw order.
  if (view === 'side') {
    drawArm('L', true);
    drawLeg('L', true);
    drawTorso();
    drawLeg('R', false);
    drawHead();
    drawBat();
    drawArm('R', false);
  } else if (view === 'front') {
    drawLeg('L'); drawLeg('R');
    drawTorso();
    drawHead();
    drawArm('L'); drawArm('R');
  } else {
    drawLeg('L'); drawLeg('R');
    drawArm('R');
    drawTorso();
    drawHead();
    drawArm('L');
  }
}

function semi(c, r, a, fromDeg, toDeg, hu, hp, lift) {
  // Arc from fromDeg to toDeg (0 = straight up on the head), lifted slightly.
  const pts = [];
  for (let d = fromDeg; d <= toDeg; d += 10) {
    const t = rad(d);
    pts.push([c[0] + hu[0] * (Math.cos(t) * r + lift) + hp[0] * Math.sin(t) * r, c[1] + hu[1] * (Math.cos(t) * r + lift) + hp[1] * Math.sin(t) * r]);
  }
  return pts;
}
function ellipsePts(c, rx, ry, hu, hp) {
  const pts = [];
  for (let i = 0; i < 12; i++) {
    const t = i / 12 * Math.PI * 2;
    pts.push([c[0] + hp[0] * Math.cos(t) * rx + hu[0] * Math.sin(t) * ry, c[1] + hp[1] * Math.cos(t) * rx + hu[1] * Math.sin(t) * ry]);
  }
  return pts;
}
function star(P, c, r, color) {
  const pts = [];
  for (let i = 0; i < 10; i++) {
    const t = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? r * 0.45 : r;
    pts.push([c[0] + Math.cos(t) * rr, c[1] - Math.sin(t) * rr]);
  }
  P.poly(pts, color, { outline: false });
}


// ---------------------------------------------------------------- illustrated parts (image cut-outs)
// Loads part images and joint data exported from an illustration sheet.
export async function loadArt(base, ver) {
  const meta = await (await fetch(`${base}/meta.json?v=${ver}`)).json();
  const img = {}, dark = {};
  await Promise.all(Object.keys(meta.parts).map((k) => new Promise((res, rej) => {
    const im = new Image();
    im.onload = () => {
      img[k] = im;
      const c = document.createElement('canvas');
      c.width = im.naturalWidth; c.height = im.naturalHeight;
      const g = c.getContext('2d');
      g.drawImage(im, 0, 0);
      g.globalCompositeOperation = 'source-atop';
      g.fillStyle = 'rgba(25,22,45,0.3)';
      g.fillRect(0, 0, c.width, c.height);
      dark[k] = c;
      res();
    };
    im.onerror = () => rej(new Error('画像を読み込めません: ' + im.src));
    im.src = `${base}/${k}.webp?v=${ver}`;
  })));
  return { meta: meta.parts, k: meta.k, view: meta.view, img, dark };
}

// Bone lengths (meters) for the illustrated side view, and meters per image pixel for widths.
const ART = { k: 0.00215, torso: 0.56, uarm: 0.3, farm: 0.31, thigh: 0.42, shin: 0.38, foot: 0.19, head: 0.41, bat: 0.86 };

function partXf(part, A, B, perp) {
  const ip = part.pivot, ie = part.end;
  const ti = Math.atan2(ie[1] - ip[1], ie[0] - ip[0]);
  const ts = Math.atan2(B[1] - A[1], B[0] - A[0]);
  const along = Math.hypot(B[0] - A[0], B[1] - A[1]) / Math.hypot(ie[0] - ip[0], ie[1] - ip[1]);
  return { ti, ts, along, perp, ip };
}
function mapPt(x, pt, A) {
  let dx = pt[0] - x.ip[0], dy = pt[1] - x.ip[1];
  let c = Math.cos(-x.ti), s = Math.sin(-x.ti);
  let rx = dx * c - dy * s, ry = dx * s + dy * c;
  rx *= x.along; ry *= x.perp;
  c = Math.cos(x.ts); s = Math.sin(x.ts);
  return [A[0] + rx * c - ry * s, A[1] + rx * s + ry * c];
}
function drawPart(ctx, src, x, A) {
  ctx.save();
  ctx.translate(A[0], A[1]);
  ctx.rotate(x.ts);
  ctx.scale(x.along, x.perp);
  ctx.rotate(-x.ti);
  ctx.translate(-x.ip[0], -x.ip[1]);
  ctx.drawImage(src, 0, 0);
  ctx.restore();
}

// Side view (facing screen right) built from illustrated parts.
function drawArtSide(ctx, opt, art) {
  const pose = { ...DEF, ...opt.pose };
  const ppm = opt.ppm * 0.9, ox = opt.x, oy = opt.y;
  const S = (p) => [ox + p[0] * ppm, oy - p[1] * ppm];
  const R = (q) => [(q[0] - ox) / ppm, (oy - q[1]) / ppm];
  const M = art.meta;
  const perp = ART.k * ppm;

  const hip = pose.hip;
  const up = dirUp(pose.torso);
  const neck = add(hip, up, ART.torso * pose.tl);
  const tX = partXf(M.torso, S(hip), S(neck), perp);
  const shoulderN = R(mapPt(tX, M.torso.shoulder, S(hip)));
  const hipJ = R(mapPt(tX, M.torso.hipJ, S(hip)));
  const perpR = [up[1], -up[0]];
  const shoulderF = add(shoulderN, perpR, -0.03);
  const hipF = add(hipJ, perpR, -0.02);

  // Legs (FK).
  const shoeNat = Math.atan2(-(M.shoe.end[1] - M.shoe.pivot[1]), M.shoe.end[0] - M.shoe.pivot[0]);
  const leg = (k, h0) => {
    const tA = pose['th' + k];
    const knee = add(h0, dirDown(tA), ART.thigh * pose['lt' + k]);
    const ankle = add(knee, dirDown(tA + pose['sh' + k]), ART.shin * pose['ls' + k]);
    const fa = shoeNat + rad(pose['f' + k] || 0);
    const toe = add(ankle, [Math.cos(fa), Math.sin(fa)], ART.foot);
    return { hip: h0, knee, ankle, toe };
  };
  const legN = leg('R', hipJ), legF = leg('L', hipF);

  // Arms: IK to the bat grip or hand targets, else FK.
  let bat = null;
  if (pose.bat && !opt.noBat) {
    const d = dirUp(pose.bat.ang);
    bat = { grip: pose.bat.grip, d, len: pose.bat.len ?? 1 };
    pose.hL = pose.bat.grip;
    pose.hR = add(pose.bat.grip, d, 0.1);
  } else if (pose.bat) { pose.hL = null; pose.hR = null; }
  const armOf = (k, s0) => {
    if (pose['h' + k]) { const [e, w] = ik(s0, pose['h' + k], ART.uarm, ART.farm, pose['pref' + k] || 'down', hip[0]); return { s: s0, e, w }; }
    const ua = -pose.torso + pose['ua' + k];
    const e = add(s0, dirDown(ua), ART.uarm);
    return { s: s0, e, w: add(e, dirDown(ua + pose['fa' + k]), ART.farm) };
  };
  const armN = armOf('R', shoulderN), armF = armOf('L', shoulderF);

  const limb = (srcSet, k, a, b) => {
    const A = S(a), B = S(b);
    drawPart(ctx, srcSet[k], partXf(M[k], A, B, perp), A);
  };
  const drawLeg = (g, set) => { limb(set, 'shoe', g.ankle, g.toe); limb(set, 'shin', g.knee, g.ankle); limb(set, 'thigh', g.hip, g.knee); };
  const drawArm = (a, set) => { limb(set, 'uarm', a.s, a.e); limb(set, 'farm', a.e, a.w); };

  // Draw order. With a bat, both fists close over the handle and the knob shows below the lower hand.
  const hn = opt.cap && M.headCap ? 'headCap' : 'head';  // fielders wear caps, batters helmets
  const hNat = Math.atan2(M[hn].end[0] - M[hn].pivot[0], M[hn].pivot[1] - M[hn].end[1]) * 180 / Math.PI;
  const headTop = add(neck, dirUp(pose.torso + pose.head + hNat), ART.head);
  const drawHead = () => limb(art.img, hn, add(neck, up, -0.03), headTop);
  limb(art.dark, 'uarm', armF.s, armF.e);
  drawLeg(legF, art.dark);
  drawPart(ctx, art.img.torso, tX, S(hip));
  drawLeg(legN, art.img);
  if (!bat) {
    limb(art.dark, 'farm', armF.e, armF.w);
    drawHead();
    drawArm(armN, art.img);
    return;
  }
  const behind = !!pose.batBehind;      // stance: bat passes behind the head
  if (!behind) drawHead();
  limb(art.img, 'uarm', armN.s, armN.e);
  const nearFarm = partXf(M.farm, S(armN.e), S(armN.w), perp);
  drawPart(ctx, art.img.farm, nearFarm, S(armN.e));
  const farFarm = partXf(M.farm, S(armF.e), S(armF.w), perp);
  drawPart(ctx, art.dark.farm, farFarm, S(armF.e));
  limb(art.img, 'bat', add(bat.grip, bat.d, -0.13), add(bat.grip, bat.d, ART.bat * bat.len - 0.13));
  if (behind) drawHead();
  // Fists again on top, clipped to the hands, so they close over the handle (lower hand first).
  const fist = (src, xf, arm) => {
    const W = S(arm.w);
    ctx.save();
    ctx.beginPath();
    ctx.arc(W[0], W[1], 0.062 * ppm, 0, Math.PI * 2);
    ctx.clip();
    drawPart(ctx, src, xf, S(arm.e));
    ctx.restore();
  };
  fist(art.dark.farm, farFarm, armF);
  fist(art.img.farm, nearFarm, armN);
}

// Front (pitcher, fielders) and back (catcher) views from illustrated parts.
// Bone lengths come from the art itself, so parts are only rotated, never squashed.
const plen = (j) => Math.hypot(j.end[0] - j.pivot[0], j.end[1] - j.pivot[1]);
function drawArtFB(ctx, opt, art) {
  const M = art.meta, k = art.k, view = opt.view;
  const pose = { ...DEF, ...opt.pose };
  const ppm = opt.ppm, ox = opt.x, oy = opt.y, s = k * ppm;
  const Sc = (p) => [ox + p[0] * ppm, oy - p[1] * ppm];
  const R = (q) => [(q[0] - ox) / ppm, (oy - q[1]) / ppm];
  const len = (n) => plen(M[n]) * k;
  const shoeDrop = (M.shoeL.size[1] - M.shoeL.pivot[1]) * k * 0.75;
  const standHip = len('thighL') + len('shinL') + shoeDrop;
  const hip = [pose.hip[0], pose.hip[1] * standHip / 0.9];
  for (const sd of ['L', 'R']) if (pose['h' + sd + 'rel']) pose['h' + sd] = add(hip, pose['h' + sd + 'rel'], 1);
  const up = dirUp(pose.torso);
  const neck = add(hip, up, plen(M.torso) * k);
  const tX = partXf(M.torso, Sc(hip), Sc(neck), s);
  const J = (name) => R(mapPt(tX, M.torso[name], Sc(hip)));
  const sideX = view === 'front' ? { L: 1, R: -1 } : { L: -1, R: 1 };

  const legs = {}, arms = {};
  for (const side of ['L', 'R']) {
    const h0 = J('hip' + side);
    const tA = sideX[side] * pose['th' + side];
    const knee = add(h0, dirDown(tA), len('thigh' + side) * pose['lt' + side]);
    const ankle = add(knee, dirDown(tA + sideX[side] * pose['sh' + side]), len('shin' + side) * pose['ls' + side]);
    legs[side] = { h0, knee, ankle };
    const s0 = J('shoulder' + side);
    const L1 = len('uarm' + side), L2 = len('farm' + side);
    if (pose['h' + side]) {
      const [e, w] = ik(s0, pose['h' + side], L1, L2, pose['pref' + side] || 'down', hip[0]);
      arms[side] = { s0, e, w };
    } else {
      const ua = -pose.torso + sideX[side] * pose['ua' + side];
      const e = add(s0, dirDown(ua), L1);
      arms[side] = { s0, e, w: add(e, dirDown(ua + sideX[side] * pose['fa' + side]), L2) };
    }
  }
  const limb = (n, a, b) => { const A = Sc(a), B = Sc(b); drawPart(ctx, art.img[n], partXf(M[n], A, B, s), A); };
  const upright = (n, at, angDeg) => {
    const A = Sc(at), m = M[n];
    ctx.save(); ctx.translate(A[0], A[1]); ctx.rotate(rad(angDeg)); ctx.scale(s, s);
    ctx.translate(-m.pivot[0], -m.pivot[1]); ctx.drawImage(art.img[n], 0, 0); ctx.restore();
  };
  const leg = (side) => { const g = legs[side]; upright('shoe' + side, g.ankle, 0); limb('shin' + side, g.knee, g.ankle); limb('thigh' + side, g.h0, g.knee); };
  const arm = (side) => { const a = arms[side]; limb('uarm' + side, a.s0, a.e); limb('farm' + side, a.e, a.w); };

  leg('L'); leg('R');
  if (view === 'back') arm('R');
  drawPart(ctx, art.img.torso, tX, Sc(hip));
  upright('head', add(neck, up, -0.03), pose.torso + pose.head);
  if (view === 'back') arm('L');
  else { arm('R'); arm('L'); }
}
