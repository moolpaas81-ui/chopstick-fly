import { FOCAL } from './hand.js';
// 손끝 따라가기: 손 인식 결과는 0.05초쯤 지난 장면의 것이다. 그 장면부터 지금 장면까지 관절 둘레의 무늬가 얼마나 움직였는지 재서 결과를 지금으로 옮긴다.
export const half = (g, W, H) => { const w = W >> 1, h = H >> 1, o = new Float32Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * 2 * W + x * 2; o[y * w + x] = (g[i] + g[i + 1] + g[i + W] + g[i + W + 1]) / 4; } return { g: o, W: w, H: h }; };
export const pyramid = (g, W, H) => { const a = { g, W, H }, b = half(g, W, H); return [a, b, half(b.g, b.W, b.H)]; };
const at = (I, W, H, x, y) => { if (x < 0) x = 0; else if (x > W - 1.01) x = W - 1.01; if (y < 0) y = 0; else if (y > H - 1.01) y = H - 1.01; const i = x | 0, j = y | 0, fx = x - i, fy = y - j, q = j * W + i; return (I[q] * (1 - fx) + I[q + 1] * fx) * (1 - fy) + (I[q + W] * (1 - fx) + I[q + W + 1] * fx) * fy; };
/** 네모(가운데 cx, cy, 한 변 n)의 밝기를 out에 담는다. 화면 안쪽이면 소수 자리가 모두 같으므로 한 번에 읽는다. */
function patch(I, W, H, cx, cy, r, out) {
  const n = 2 * r + 1, x0 = cx - r, y0 = cy - r; let o = 0;
  if (x0 >= 0 && y0 >= 0 && cx + r < W - 1.01 && cy + r < H - 1.01) { const i = x0 | 0, j = y0 | 0, fx = x0 - i, fy = y0 - j, a = (1 - fx) * (1 - fy), b = fx * (1 - fy), c = (1 - fx) * fy, d = fx * fy; for (let y = 0; y < n; y++) { let q = (j + y) * W + i; for (let x = 0; x < n; x++, q++) out[o++] = I[q] * a + I[q + 1] * b + I[q + W] * c + I[q + W + 1] * d; } }
  else for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) out[o++] = at(I, W, H, x0 + x, y0 + y);
}
const MAX = 21 * 21, S = new Float64Array(MAX), T = new Float64Array(MAX), X = new Float64Array(MAX), Y = new Float64Array(MAX), Q = new Float64Array(MAX), BELL = {};
const bell = R => BELL[R] ||= Float64Array.from({ length: (2 * R + 1) ** 2 }, (_, i) => { const n = 2 * R + 1, x = i % n - R, y = (i / n | 0) - R; return Math.exp(-(x * x + y * y) / (R * R)); });
/** 점 하나의 이동. a, b는 앞뒤 장면, p는 앞 장면의 점, d는 미리 짐작한 이동. 못 믿을 값이면 null */
export function trace(a, b, p, d, R = 6) {
  let dx = d[0], dy = d[1], err = 0; const n = 2 * R + 1, N = n * n, m = n + 2, G = bell(R);
  for (let l = 2; l >= 0; l--) {
    const A = a[l], B = b[l], k = 1 / (1 << l), W = A.W, H = A.H, cx = p[0] * k, cy = p[1] * k; let u = dx * k, v = dy * k; if (cx < 1 || cy < 1 || cx > W - 2 || cy > H - 2) continue;
    patch(A.g, W, H, cx, cy, R + 1, S); let xx = 0, xy = 0, yy = 0;
    for (let y = 0, i = 0; y < n; y++) for (let x = 0, q = (y + 1) * m + 1; x < n; x++, q++, i++) { const gx = (S[q + 1] - S[q - 1]) / 2, gy = (S[q + m] - S[q - m]) / 2, w = G[i]; T[i] = S[q]; X[i] = gx * w; Y[i] = gy * w; xx += gx * gx * w; xy += gx * gy * w; yy += gy * gy * w; }
    const reg = 60; xx += reg; yy += reg; const det = xx * yy - xy * xy, u0 = u, v0 = v;
    for (let z = 0; z < 6; z++) { let bx = 0, by = 0; err = 0; patch(B.g, W, H, cx + u, cy + v, R, Q); for (let i = 0; i < N; i++) { const e = T[i] - Q[i]; bx += X[i] * e; by += Y[i] * e; err += e < 0 ? -e : e; } bx -= reg * (u - u0) * .5; by -= reg * (v - v0) * .5; const sx = (yy * bx - xy * by) / det, sy = (xx * by - xy * bx) / det; u += sx; v += sy; if (sx * sx + sy * sy < .0009) break; }
    dx = u / k; dy = v / k; err /= N;
  }
  return { d: [dx, dy], err };
}

const LEAD = [0, 2, 3, 4, 5, 6, 7, 8, 9, 17], WITH = [0, 2, 2, 3, 4, 5, 6, 7, 8, 9, 9, 9, 9, 9, 9, 9, 9, 17, 17, 17, 17];
/** 손바닥 가운데 c, 화면 속 손 크기 L, 손바닥에서 본 엄지와 검지 끝 */
function shape(P, a) { const f = FOCAL * Math.max(a.w, a.h), at = j => [P[j * 3] / P[j * 3 + 2] * f, P[j * 3 + 1] / P[j * 3 + 2] * f], u = [0, 5, 9, 17].map(at), c = [0, 1].map(i => (u[0][i] + u[1][i] + u[2][i] + u[3][i]) / 4), L = Math.hypot(u[0][0] - u[2][0], u[0][1] - u[2][1]) || 1; return { c, L, tip: [4, 8].map(j => at(j).map((v, i) => (v - c[i]) / L)) }; }
/** 두 자세가 ms 동안 사람 손이 움직일 수 있는 만큼만 다른지. 녹화한 손 4천여 장면에서 0.1%만 넘는 값보다 넉넉하게 잡았다. */
const close = (p, q, ms) => { const n = ms / 33; return Math.hypot(p.c[0] - q.c[0], p.c[1] - q.c[1]) / q.L < .5 + n * .12 && Math.abs(Math.log(p.L / q.L)) < .4 + n * .05 && p.tip.every((v, i) => Math.hypot(v[0] - q.tip[i][0], v[1] - q.tip[i][1]) < .8 + n * .1); };
const NEED = 9, TURN = .5, HOLD = 600; // 손을 놓쳐도 손끝 무늬가 믿을 만하면 이만큼(ms)까지 젓가락을 이어 간다
/** 장면마다의 손 자세를 track에 채운다. 인식 결과가 오면 그 장면부터 지금까지 다시 이어 붙인다. */
export class Follow {
  constructor(track) { this.track = track; this.lag = 60; this.clear(); } // lag: 손 인식 한 번에 걸리는 시간(ms). 느린 폰에서는 더 오래된 결과까지 이어 준다
  clear() { this.past = []; this.track.clear(); this.last = 0; this.good = this.odd = null; this.blur = 0; this.jumps ??= 0; this.seen = this.vel = null; }
  /** 새 카메라 장면(흑백 g, W×H) */
  frame(t, g, W, H, w, h) { this.past.push({ t, p: pyramid(g, W, H), k: w / W, w, h }); const keep = Math.max(7, Math.min(24, Math.ceil(this.lag / 30) + 4)); while (this.past.length > keep) this.past.shift(); const since = t - this.last, usual = Math.max(260, this.lag * 2.4); if (since < usual || (since < HOLD && this.blur < 3)) this.go(this.past.length - 1); }
  /** 혼자 튄 결과인지. 손끝을 따라간 자리와도, 바로 앞 결과와도 동떨어지면 한 번 미루고, 다음 결과도 같은 곳이면 받아들인다. */
  strange(t, P) {
    const a = this.past.at(-1), g = this.good; if (!a || !g || t - g.t > 500) { this.good = a ? { t, s: shape(P, a) } : null; this.odd = null; return false; }
    const s = shape(P, a), on = this.track.list.find(q => Math.abs(q.t - t) < 2), o = this.odd; this.odd = null;
    if ((on && close(s, shape(on.P, a), 0)) || close(s, g.s, t - g.t) || (o && close(s, o.s, t - o.t))) { this.good = { t, s }; return false; }
    this.odd = { t, s }; this.jumps++; return true;
  }
  /** 장면 t의 인식 결과 */
  result(t, P) {
    if (this.strange(t, P)) return; this.blur = 0;
    let i = this.past.length - 1; while (i > 0 && this.past[i].t > t + 1) i--; this.last = t; this.track.put(t, P); const older = this.seen; this.seen = { t, P }; this.vel = older && t - older.t < Math.max(200, this.lag * 1.7) ? older : null; const old = this.track.list; while (old.length && old.at(-1).t > t + 1) old.pop();
    if (!this.past.length || Math.abs(this.past[i].t - t) > 2) return; for (let k = i + 1; k < this.past.length; k++) this.go(k);
  }
  go(k) {
    const a = this.past[k - 1], b = this.past[k], q = this.track.list.at(-1); if (!a || !q || Math.abs(q.t - a.t) > 2) return; const f = FOCAL * Math.max(a.w, a.h), P = q.P, A = this.seen, B = this.vel, dt = b.t - a.t, d = [], ok = [], span = Math.hypot(P[27] - P[0], P[28] - P[1]) / P[2] * f / a.k;
    const see = (P, j) => [(P[j * 3] / P[j * 3 + 2] * f + a.w / 2) / a.k, (P[j * 3 + 1] / P[j * 3 + 2] * f + a.h / 2) / a.k], R = Math.max(4, Math.min(8, Math.round(span * .085)));
    for (const j of LEAD) {
      const p = see(P, j), s = A && B ? see(A.P, j) : p, g = A && B ? see(B.P, j).map((v, i) => Math.max(-.25, Math.min(.25, (s[i] - v) / (A.t - B.t) * dt * .6 / span)) * span) : [0, 0], m = trace(a.p, b.p, p, g, R), r = trace(b.p, a.p, [p[0] + m.d[0], p[1] + m.d[1]], [-m.d[0], -m.d[1]], R);
      ok[j] = Math.hypot(m.d[0] + r.d[0], m.d[1] + r.d[1]) < Math.max(1, span * .035) && Math.hypot(m.d[0] - g[0], m.d[1] - g[1]) < span * .4; d[j] = ok[j] ? m.d : g.map(v => v * .7); // 갔다가 되돌아와 제자리면 믿는다
    }
    // 손이 화면 밖으로 나가거나 가려지면 손끝 무늬가 이어지지 않는다. 그런 장면이 쌓이면 손을 놓은 것으로 본다.
    const off = j => { const p = see(P, j); return p[0] < 2 || p[1] < 2 || p[0] > a.w / a.k - 3 || p[1] > a.h / a.k - 3; }, held = LEAD.filter(j => ok[j] && !off(j)).length;
    if (b.t - this.last > 150) { const s = shape(P, a), g = this.good?.s, bent = g && s.tip.some((v, i) => Math.hypot(v[0] - g.tip[i][0], v[1] - g.tip[i][1]) > TURN); this.blur = off(4) || off(8) || bent ? 9 : held < NEED ? this.blur + 1 : Math.max(0, this.blur - .5); }
    const N = new Float64Array(P); for (let j = 0; j < 21; j++) { const m = d[j] || d[WITH[j]], z = P[j * 3 + 2] / f * a.k; N[j * 3] += m[0] * z; N[j * 3 + 1] += m[1] * z; } this.track.put(b.t, N);
  }
}
