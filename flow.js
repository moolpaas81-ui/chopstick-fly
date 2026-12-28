import { FOCAL } from './hand.js';
// 손끝 따라가기: 손 인식 결과는 0.05초쯤 지난 장면의 것이다. 그 장면부터 지금 장면까지 관절 둘레의 무늬가 얼마나 움직였는지 재서 결과를 지금으로 옮긴다.
export const half = (g, W, H) => { const w = W >> 1, h = H >> 1, o = new Float32Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * 2 * W + x * 2; o[y * w + x] = (g[i] + g[i + 1] + g[i + W] + g[i + W + 1]) / 4; } return { g: o, W: w, H: h }; };
export const pyramid = (g, W, H) => { const a = { g, W, H }, b = half(g, W, H); return [a, b, half(b.g, b.W, b.H)]; };
/** 점 하나의 이동. a, b는 앞뒤 장면, p는 앞 장면의 점, d는 미리 짐작한 이동. 못 믿을 값이면 null */
export function trace(a, b, p, d, R = 6) {
  let dx = d[0], dy = d[1], err = 0;
  for (let l = 2; l >= 0; l--) {
    const A = a[l], B = b[l], k = 1 / (1 << l), W = A.W, H = A.H, cx = p[0] * k, cy = p[1] * k; let u = dx * k, v = dy * k; if (cx < 1 || cy < 1 || cx > W - 2 || cy > H - 2) continue;
    const T = [], X = [], Y = [], O = []; let xx = 0, xy = 0, yy = 0;
    const at = (I, x, y) => { x = Math.max(0, Math.min(W - 1.01, x)); y = Math.max(0, Math.min(H - 1.01, y)); const i = x | 0, j = y | 0, fx = x - i, fy = y - j, q = j * W + i; return (I[q] * (1 - fx) + I[q + 1] * fx) * (1 - fy) + (I[q + W] * (1 - fx) + I[q + W + 1] * fx) * fy; };
    for (let y = -R; y <= R; y++) for (let x = -R; x <= R; x++) { const gx = (at(A.g, cx + x + 1, cy + y) - at(A.g, cx + x - 1, cy + y)) / 2, gy = (at(A.g, cx + x, cy + y + 1) - at(A.g, cx + x, cy + y - 1)) / 2, w = Math.exp(-(x * x + y * y) / (R * R)); T.push(at(A.g, cx + x, cy + y)); X.push(gx * w); Y.push(gy * w); O.push(x, y); xx += gx * gx * w; xy += gx * gy * w; yy += gy * gy * w; }
    const reg = 60; xx += reg; yy += reg; const det = xx * yy - xy * xy, u0 = u, v0 = v;
    for (let n = 0; n < 6; n++) { let bx = 0, by = 0; err = 0; for (let i = 0; i < T.length; i++) { const e = T[i] - at(B.g, cx + O[i * 2] + u, cy + O[i * 2 + 1] + v); bx += X[i] * e; by += Y[i] * e; err += Math.abs(e); } bx -= reg * (u - u0) * .5; by -= reg * (v - v0) * .5; const sx = (yy * bx - xy * by) / det, sy = (xx * by - xy * bx) / det; u += sx; v += sy; if (sx * sx + sy * sy < .0009) break; }
    dx = u / k; dy = v / k; err /= T.length;
  }
  return { d: [dx, dy], err };
}

const LEAD = [0, 2, 3, 4, 5, 6, 7, 8, 9, 17], WITH = [0, 2, 2, 3, 4, 5, 6, 7, 8, 9, 9, 9, 9, 9, 9, 9, 9, 17, 17, 17, 17];
/** 장면마다의 손 자세를 track에 채운다. 인식 결과가 오면 그 장면부터 지금까지 다시 이어 붙인다. */
export class Follow {
  constructor(track) { this.track = track; this.clear(); }
  clear() { this.past = []; this.track.clear(); this.last = 0; this.seen = this.vel = null; }
  /** 새 카메라 장면(흑백 g, W×H) */
  frame(t, g, W, H, w, h) { this.past.push({ t, p: pyramid(g, W, H), k: w / W, w, h }); if (this.past.length > 7) this.past.shift(); if (t - this.last < 260) this.go(this.past.length - 1); }
  /** 장면 t의 인식 결과 */
  result(t, P) {
    let i = this.past.length - 1; while (i > 0 && this.past[i].t > t + 1) i--; this.last = t; this.track.put(t, P); const older = this.seen; this.seen = { t, P }; this.vel = older && t - older.t < 200 ? older : null; const old = this.track.list; while (old.length && old.at(-1).t > t + 1) old.pop();
    if (!this.past.length || Math.abs(this.past[i].t - t) > 2) return; for (let k = i + 1; k < this.past.length; k++) this.go(k);
  }
  go(k) {
    const a = this.past[k - 1], b = this.past[k], q = this.track.list.at(-1); if (!a || !q || Math.abs(q.t - a.t) > 2) return; const f = FOCAL * Math.max(a.w, a.h), P = q.P, A = this.seen, B = this.vel, dt = b.t - a.t, d = [], ok = [], span = Math.hypot(P[27] - P[0], P[28] - P[1]) / P[2] * f / a.k;
    const see = (P, j) => [(P[j * 3] / P[j * 3 + 2] * f + a.w / 2) / a.k, (P[j * 3 + 1] / P[j * 3 + 2] * f + a.h / 2) / a.k], R = Math.max(4, Math.min(8, Math.round(span * .085)));
    for (const j of LEAD) {
      const p = see(P, j), s = A && B ? see(A.P, j) : p, g = A && B ? see(B.P, j).map((v, i) => Math.max(-.25, Math.min(.25, (s[i] - v) / (A.t - B.t) * dt * .6 / span)) * span) : [0, 0], m = trace(a.p, b.p, p, g, R), r = trace(b.p, a.p, [p[0] + m.d[0], p[1] + m.d[1]], [-m.d[0], -m.d[1]], R);
      ok[j] = Math.hypot(m.d[0] + r.d[0], m.d[1] + r.d[1]) < Math.max(1, span * .035) && Math.hypot(m.d[0] - g[0], m.d[1] - g[1]) < span * .4; d[j] = ok[j] ? m.d : g.map(v => v * .7); // 갔다가 되돌아와 제자리면 믿는다
    }
    const N = new Float64Array(P); for (let j = 0; j < 21; j++) { const m = d[j] || d[WITH[j]], z = P[j * 3 + 2] / f * a.k; N[j * 3] += m[0] * z; N[j * 3 + 1] += m[1] * z; } this.track.put(b.t, N);
  }
}
