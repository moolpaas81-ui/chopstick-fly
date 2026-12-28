// 폰이 움직인 만큼 파리의 자리도 따라 움직이게, 배경 화면의 이동·회전·확대를 잰다. (작은 흑백 화면만 쓴다)
export class Drift {
  constructor() { this.prev = this.key = null; this.M = [1, 0, 0, 0]; this.light = { mean: [.5, .5, .5], high: .8, dir: [-.4, -.7] }; }
  reset() { this.prev = this.key = null; this.M = [1, 0, 0, 0]; }
  /** M=[a,b,x,y]: 처음 장면의 점 (X,Y) → 지금 장면 (aX-bY+x, bX+aY+y). 단위는 영상 화소. skip은 손이 있는 네모(0~1). */
  step(g, W, H, w, h, skip, spot) {
    const p = this.prev?.length === g.length ? this.prev : null, old = this.skip; this.prev = g; this.skip = skip; if (!p) { this.key = { g, M: this.M, skip }; return this.M; }
    const k = w / W, c = spot ? [spot[0] / k, spot[1] / k] : null, v = fit(p, g, W, H, [1, 0, 0, 0], old, skip, c, [3, 2, 1, 1]); if (!v) { this.key = { g, M: this.M, skip }; return this.M; }
    let M = join(v, this.M, k);
    // 장면마다의 작은 오차가 쌓이지 않도록, 잠시 전의 기준 장면과 한 번 더 맞춘다
    if (this.key) {
      const K = this.key, m = under(M, K.M, k), z = Math.hypot(m[0], m[1]), r = z > .72 && z < 1.38 && Math.hypot(m[0] * W / 2 - m[1] * H / 2 + m[2] - W / 2, m[1] * W / 2 + m[0] * H / 2 + m[3] - H / 2) < W * .3 ? fit(K.g, g, W, H, m, K.skip, skip, c, [2, 1]) : null;
      if (r && Math.abs(Math.hypot(r[0], r[1]) / z - 1) < .06 && Math.hypot(r[2] - m[2], r[3] - m[3]) < 5) M = join(r, K.M, k); else this.key = { g, M, skip };
    }
    return this.M = M;
  }
  /** 방의 평균 색, 밝은 정도, 빛이 오는 쪽 */
  see(d, W, H) {
    let r = 0, g = 0, b = 0, gx = 0, gy = 0, n = 0; const hist = new Uint32Array(256);
    for (let y = 0; y < H; y += 3) for (let x = 0; x < W; x += 3) { const i = (y * W + x) * 4, l = d[i] * .3 + d[i + 1] * .59 + d[i + 2] * .11; r += d[i]; g += d[i + 1]; b += d[i + 2]; gx += (x / W - .5) * l; gy += (y / H - .5) * l; hist[l | 0]++; n++; }
    let hi = 255, c = 0; while (hi > 0 && c < n * .08) c += hist[hi--];
    const L = this.light, k = .08, m = [r, g, b].map(v => v / n / 255), lum = (m[0] * .3 + m[1] * .59 + m[2] * .11) * n * 255 || 1, to = [gx / lum * 9, gy / lum * 9 - .75];
    L.mean = L.mean.map((v, i) => v + (m[i] - v) * k); L.high += (hi / 255 - L.high) * k; L.dir = L.dir.map((v, i) => v + (Math.max(-1, Math.min(1, to[i])) - v) * k);
  }
}
/** 장면 p의 점 → 장면 g의 점으로 가는 닮음 변환 [a, b, x, y] (작은 화면 화소). m에서 시작해 맞춘다. c 둘레(파리 자리)의 무늬를 더 믿는다. */
function fit(p, g, W, H, m, s0, s1, c, steps) {
  const N = W / 2, cx = W / 2, cy = H / 2; let [a, b] = m, x0 = a * cx - b * cy + m[2], y0 = b * cx + a * cy + m[3]; const inside = (s, x, y) => s && x > s[0] * W && x < s[2] * W && y > s[1] * H && y < s[3] * H; let used = 0, all = 0, bad = 0;
  for (const step of steps) {
    const A = new Float64Array(16), B = new Float64Array(4), jump = step > 1 ? 2 : 1; used = all = bad = 0;
    for (let y = 4; y < H - 4; y += jump) for (let x = 4; x < W - 4; x += jump) {
      if (inside(s0, x, y)) continue; const i = y * W + x, gx = (p[i + step] - p[i - step]) / (2 * step), gy = (p[i + W * step] - p[i - W * step]) / (2 * step); if (gx * gx + gy * gy < 4) continue;
      const X = x - cx, Y = y - cy, u = a * X - b * Y + x0, q = b * X + a * Y + y0; if (u < 3 || q < 3 || u > W - 5 || q > H - 5 || inside(s1, u, q)) continue;
      const u0 = u | 0, q0 = q | 0, fx = u - u0, fy = q - q0, j = q0 * W + u0, val = (g[j] * (1 - fx) + g[j + 1] * fx) * (1 - fy) + (g[j + W] * (1 - fx) + g[j + W + 1] * fx) * fy, e = p[i] - val; all++; if (Math.abs(e) > 30) bad++;
      const near = c ? .12 + Math.exp(-((u - c[0]) ** 2 + (q - c[1]) ** 2) / (W * W * .09)) : 1, k = near / (1 + (e / 14) ** 2), hx = a * gx - b * gy, hy = b * gx + a * gy; // p의 기울기를 지금 방향으로 돌린 것
      const xn = X / N, yn = Y / N, r = [(hx * xn + hy * yn) * N, (hy * xn - hx * yn) * N, hx, hy]; used++;
      for (let d = 0; d < 4; d++) { B[d] += k * r[d] * e; for (let f = 0; f < 4; f++) A[d * 4 + f] += k * r[d] * r[f]; }
    }
    if (used < 40) return null; A[0] += 2500; A[5] += 2500; A[10] += 60; A[15] += 60; const z = solve(A, B); if (!z || !z.every(Number.isFinite)) return null; a += z[0]; b += z[1]; x0 += z[2]; y0 += z[3];
  }
  if (Math.hypot(x0 - m[0] * cx + m[1] * cy - m[2], y0 - m[1] * cx - m[0] * cy - m[3]) > W * .25 || Math.abs(a - m[0]) > .15 || Math.abs(b - m[1]) > .2 || bad > all * .45) return null;
  return [a, b, x0 - a * cx + b * cy, y0 - b * cx - a * cy];
}
// v(작은 화면 화소)를 M(영상 화소) 뒤에 잇기, 그리고 M = v·K 가 되는 v 구하기
const join = (v, m, k) => [v[0] * m[0] - v[1] * m[1], v[1] * m[0] + v[0] * m[1], v[0] * m[2] - v[1] * m[3] + v[2] * k, v[1] * m[2] + v[0] * m[3] + v[3] * k];
const under = (M, K, k) => { const d = K[0] ** 2 + K[1] ** 2, a = (M[0] * K[0] + M[1] * K[1]) / d, b = (M[1] * K[0] - M[0] * K[1]) / d; return [a, b, (M[2] - a * K[2] + b * K[3]) / k, (M[3] - b * K[2] - a * K[3]) / k]; };
function solve(A, b) {
  const n = 4, M = Array.from({ length: n }, (_, i) => [...A.slice(i * n, i * n + n), b[i]]);
  for (let i = 0; i < n; i++) { let p = i; for (let r = i; r < n; r++) if (Math.abs(M[r][i]) > Math.abs(M[p][i])) p = r; [M[i], M[p]] = [M[p], M[i]]; if (Math.abs(M[i][i]) < 1e-9) return null; for (let r = 0; r < n; r++) if (r !== i) { const k = M[r][i] / M[i][i]; for (let c = i; c <= n; c++) M[r][c] -= k * M[i][c]; } }
  return M.map((r, i) => r[n] / r[i]);
}
export const move = (M, p) => [M[0] * p[0] - M[1] * p[1] + M[2], M[1] * p[0] + M[0] * p[1] + M[3]];
export const unmove = (M, p) => { const x = p[0] - M[2], y = p[1] - M[3], d = M[0] ** 2 + M[1] ** 2; return [(M[0] * x + M[1] * y) / d, (-M[1] * x + M[0] * y) / d]; };
