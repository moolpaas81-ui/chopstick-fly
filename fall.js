// 떨어지는 진달래 꽃잎과 은행잎. 집으면 시간이 늘어난다. 나오는 때, 자리, 흔들림, 도는 방향이 저마다 다르고, 바람에 밀리거나 잠깐 떠 있기도 한다.
import { move, unmove } from './drift.js';
export const LEAVES = [
  { name: '꽃잎', sec: 3, size: 25, down: [78, 122], sway: [18, 62], beat: [1.5, 3.1], spin: [.3, 1.6], top: 190 },
  { name: '은행잎', sec: 5, size: 28, down: [108, 155], sway: [10, 40], beat: [2.2, 4.4], spin: [3, 6.5], top: 230 },
];
export const MOST = 15; // 한 판에 늘어날 수 있는 시간(초)
const rnd = (a, b) => a + Math.random() * (b - a), coin = () => Math.random() < .5 ? -1 : 1;
/** 부드럽게 오르내리는 값. 주기와 높이가 계속 바뀌어 되풀이되지 않는다. */
class Wander { constructor(slow) { this.slow = slow; this.a = rnd(-1, 1); this.b = rnd(-1, 1); this.u = 0; this.n = rnd(.6, 1.4) * slow; } step(dt) { this.u += dt / this.n; if (this.u >= 1) { this.u = 0; this.a = this.b; this.b = rnd(-1, 1); this.n = rnd(.6, 1.4) * this.slow; } const e = this.u * this.u * (3 - 2 * this.u); return this.a + (this.b - this.a) * e; } }
export class Fall {
  constructor() { this.clear(); }
  clear() { this.state = 'away'; this.at = 1e15; this.bag = []; this.more = 0; this.seen = [0, 0]; this.got = [0, 0]; this.pos = null; this.lastX = .5; }
  /** 한 판에 꽃잎 세 장, 은행잎 한두 장을 섞는다. */
  begin(now) { this.clear(); this.bag = [0, 0, 0, 1, ...(Math.random() < .5 ? [1] : [])]; for (let i = this.bag.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [this.bag[i], this.bag[j]] = [this.bag[j], this.bag[i]]; } this.at = now + rnd(5000, 11000); }
  rest(now) { this.state = 'away'; this.at = now + rnd(5000, 12500); }
  enter(v, M, now, zoom, fly) {
    this.kind = this.bag.pop(); this.seen[this.kind]++; const L = this.L = LEAVES[this.kind]; let x; for (let i = 0; i < 12; i++) { x = rnd(.16, .84); if (Math.abs(x - this.lastX) > .16 && !(fly && Math.abs(x - fly[0] / v.w) < .2)) break; } this.lastX = x;
    this.state = 'fall'; this.alpha = 1; this.size = L.size * zoom; this.p = unmove(M, [v.crop[0] + x * v.w * v.k, v.crop[1] - 30 * v.k]); this.vel = [0, 0]; this.pos = [x * v.w, -30];
    this.down = rnd(...L.down); this.sway = rnd(...L.sway); this.beat = rnd(...L.beat); this.ph = rnd(0, 6.28); this.spin = rnd(...L.spin) * coin(); this.turn = rnd(0, 6.28); this.tip = [rnd(0, 6.28), rnd(0, 6.28)]; this.w = [new Wander(.9), new Wander(1.3), new Wander(.7), new Wander(1.1)]; this.wind = [0, 0]; this.push = [0, 0]; this.gust = now + rnd(500, 1600); this.calm = 0;
  }
  /** 바람 한 번: 옆으로 훅 밀리기, 위로 떠오르기, 잠깐 머물기 가운데 하나 */
  blow(now) { const r = Math.random(); this.push = [0, 0]; if (r < .55) this.push = [coin() * rnd(55, 150), rnd(-45, 15)]; else if (r < .75) this.push = [rnd(-50, 50), -rnd(70, 125)]; else this.calm = now + rnd(300, 650); this.lull = now + rnd(220, 560); this.gust = now + rnd(850, 2500); if (Math.random() < .35) this.spin *= -rnd(.7, 1.2); }
  /** 젓가락이 헛집으면 그 바람에 살짝 밀린다 */
  puff(dir) { if (this.state === 'fall') { this.push = [Math.cos(dir) * 110 + rnd(-40, 40), -rnd(20, 70)]; this.lull = performance.now() + 260; } }
  catch_(now) { this.state = 'held'; this.since = now; this.got[this.kind]++; const add = Math.min(this.L.sec, MOST - this.more); this.more += add; return add; }
  drop(now) { this.state = 'drop'; this.since = now; this.vel = [rnd(-40, 40), -20]; }
  step(v, M, now, dt, zoom, grip) {
    if (this.state === 'away') return; const L = this.L, g = this.w.map(q => q.step(dt)), S = Math.max(.55, zoom); this.size += (L.size * zoom - this.size) * Math.min(1, dt * 6); const q = move(M, this.p); let x = (q[0] - v.crop[0]) / v.k, y = (q[1] - v.crop[1]) / v.k;
    if (this.state === 'fall') {
      if (now > this.gust) this.blow(now); const on = now < this.lull ? 1 : 0; for (let i = 0; i < 2; i++) this.wind[i] += (this.push[i] * on - this.wind[i]) * Math.min(1, dt * (on ? 7 : 2.2));
      const beat = this.beat * (1 + .45 * g[0]), sway = this.sway * (1 + .7 * g[1]); this.ph += beat * dt; const side = Math.cos(this.ph), hang = now < this.calm ? .12 : 1;
      const want = [side * sway * beat * hang + this.wind[0] + 22 * g[2], this.down * (.5 + .85 * side * side) * (1 + .3 * g[3]) * hang + this.wind[1]]; if (x < v.w * .1) want[0] += 90; if (x > v.w * .9) want[0] -= 90;
      const top = L.top, sp = Math.hypot(...want), cut = sp > top ? top / sp : 1; for (let i = 0; i < 2; i++) this.vel[i] += (want[i] * cut * S - this.vel[i]) * Math.min(1, dt * 7);
      x += this.vel[0] * dt; y += this.vel[1] * dt; this.turn += (this.spin * (1 + .6 * g[1]) + side * .8) * dt * hang; this.tip[0] += (1.1 + g[2]) * beat * .55 * dt; this.tip[1] += (.9 + g[3]) * beat * .4 * dt; if (y > v.h + 40) return this.rest(now);
    } else if (this.state === 'held') { if (grip) { const m = [(grip.mid[0] - v.crop[0]) / v.k, (grip.mid[1] - v.crop[1]) / v.k], e = Math.min(1, dt * 28); x += (m[0] - x) * e; y += (m[1] - y) * e; } this.turn += Math.sin(now / 130) * .25 * dt; if (now - this.since > 2400) this.drop(now); }
    else { this.vel[1] += 260 * dt; x += this.vel[0] * dt; y += this.vel[1] * dt; this.turn += dt * 2; this.alpha = Math.max(0, 1 - (now - this.since) / 700); if (!this.alpha) return this.rest(now); }
    this.pos = [x, y]; this.p = unmove(M, [v.crop[0] + x * v.k, v.crop[1] + y * v.k]);
  }
  get width() { return Math.max(27, this.size * .7 + 11); }
  /** 그릴 값. axes: 잎의 가로축과 세로축이 화면에서 놓이는 방향(기울면 짧아진다) */
  look(v) {
    if (this.state === 'away') return null; const c = Math.cos(this.turn), s = Math.sin(this.turn), a = .7 + .3 * Math.sin(this.tip[0]), b = .8 + .2 * Math.sin(this.tip[1]), k = .16 * Math.sin(this.tip[0] + 1);
    return { x: v.crop[0] + this.pos[0] * v.k, y: v.crop[1] + this.pos[1] * v.k, r: this.size * v.k, alpha: this.alpha, kind: this.kind, held: this.state === 'held', axes: [c * a + s * k, s * a - c * k, -s * b, c * b], lit: .94 + .2 * Math.sin(this.tip[0] + this.tip[1]) };
  }
}
