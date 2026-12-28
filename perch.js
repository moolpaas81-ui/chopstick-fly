// 파리가 앉을 만한 곳: 물건의 윤곽이나 무늬가 뚜렷한 자리. 무슨 물건인지는 모른다. 자리를 고를 때와 앉아 있는지 살필 때만 계산한다.
import { move, unmove } from './drift.js';
const R = 4, MIN = 10; // 살피는 네모의 반지름(작은 화면 칸)과 그 안에 있어야 하는 또렷한 칸 수
const BONES = [[0, 1], [1, 2], [2, 3], [3, 4], [0, 5], [5, 6], [6, 7], [7, 8], [0, 9], [9, 10], [10, 11], [11, 12], [0, 13], [13, 14], [14, 15], [15, 16], [0, 17], [17, 18], [18, 19], [19, 20], [5, 9], [9, 13], [13, 17]];
export class Perch {
  constructor() { this.clear(); }
  clear() { this.shot = this.hand = null; this.found = null; }
  /** 새 장면(작은 흑백 화면 W×H, 원래 영상 w×h, 그때의 카메라 움직임 M)을 받아만 둔다. */
  see(g, W, H, w, h, M) { this.shot = { g, W, H, k: w / W, w, h, M }; }
  /** 손 관절(0~1). 없으면 null */
  avoid(p) { this.hand = p; }
  /** 점(영상 화소)이 손이나 팔 위인지 */
  onHand(x, y) {
    const P = this.hand, s = this.shot; if (!P) return false; const q = P.map(a => [a.x * s.w, a.y * s.h]), palm = Math.hypot(q[0][0] - q[9][0], q[0][1] - q[9][1]) || 1, arm = [q[0][0] + (q[0][0] - q[9][0]) * 6, q[0][1] + (q[0][1] - q[9][1]) * 6];
    const near = (a, b, r) => { const d = [b[0] - a[0], b[1] - a[1]], t = Math.max(0, Math.min(1, ((x - a[0]) * d[0] + (y - a[1]) * d[1]) / (d[0] ** 2 + d[1] ** 2 || 1))); return Math.hypot(x - a[0] - d[0] * t, y - a[1] - d[1] * t) < r; };
    return near(q[0], arm, palm * .62) || BONES.some(([a, b]) => near(q[a], q[b], palm * (a === 0 || b - a === 4 ? .38 : .27)));
  }
  /** 칸마다 밝기가 얼마나 급하게 바뀌는지. 어두워서 거친 장면에서는 기준을 높인다. */
  steep() {
    const s = this.shot; if (s.e) return s; const { g, W, H } = s, e = s.e = new Float32Array(W * H), some = [];
    for (let y = 1; y < H - 1; y++) for (let x = 1, i = y * W + 1; x < W - 1; x++, i++) { e[i] = Math.abs(g[i + 1] - g[i - 1]) + Math.abs(g[i + W] - g[i - W]); if (i % 7 === 0) some.push(e[i]); }
    some.sort((a, b) => a - b); s.T = Math.max(12, Math.min(18, some[some.length >> 1] * 2.5)); return s;
  }
  /** 네모 안의 또렷한 칸 수와 그 가운데 */
  look(cx, cy) { const { e, W, H, T } = this.steep(); let n = 0, x = 0, y = 0; for (let j = Math.max(1, cy - R); j <= Math.min(H - 2, cy + R); j++) for (let i = Math.max(1, cx - R); i <= Math.min(W - 2, cx + R); i++) if (e[j * W + i] > T) { n++; x += i; y += j; } return n ? [n, x / n, y / n] : [0, cx, cy]; }
  /** 앉을 만한 자리들. at: 움직임을 뺀 자리(fly.spot과 같은 단위), good: 0~1 */
  list() {
    const s = this.shot; if (!s) return []; if (s.all) return s.all; const out = s.all = [];
    for (let y = R + 1; y < s.H - R; y += 5) for (let x = R + 1; x < s.W - R; x += 5) { const [n, a, b] = this.look(x, y); if (n < MIN) continue; const p = [(a + .5) * s.k, (b + .5) * s.k]; if (!this.onHand(...p)) out.push({ at: unmove(s.M, p), good: Math.min(1, n / 34) }); }
    return out;
  }
  /** 그 자리에 아직 물건이 있는지. 손에 가렸거나 화면 밖이라 모르면 null */
  holds(at) { const s = this.shot; if (!s) return null; const p = move(s.M, at), x = Math.round(p[0] / s.k - .5), y = Math.round(p[1] / s.k - .5); if (x < R || y < R || x >= s.W - R || y >= s.H - R || this.onHand(...p)) return null; return this.look(x, y)[0] >= MIN * .6; }
  /** 막 앉으려는 자리가 비어 있는지. 그사이 손이 덮었거나 물건이 사라졌으면 false */
  free(at) { return this.holds(at) !== false && !(this.shot && this.onHand(...move(this.shot.M, at))); }
}
