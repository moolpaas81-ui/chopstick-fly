// 손 관절 → 3차원 손 → 젓가락 두 짝의 자세.
// 길이 단위는 m. 카메라 좌표: x 오른쪽, y 아래, z 멀어지는 쪽.
export const FOCAL = .8; // 렌즈 초점거리 / 화면 긴 변 (폰 뒤쪽 카메라의 어림값)
export const R_FINGER = { 1: .015, 2: .0125, 3: .0105, 4: .0085, 5: .0115, 6: .0092, 7: .0082, 8: .0068 };
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const mix = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const len = a => Math.hypot(...a), unit = a => { const l = len(a) || 1; return a.map(v => v / l); };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** 화면 속 관절 21개와 MediaPipe의 실제 크기 손 모양을 맞춰, 화면 위치가 정확히 일치하는 3차원 관절을 만든다. */
export function lift(lm, world, w, h) {
  const f = FOCAL * Math.max(w, h), A = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], b = [0, 0, 0];
  const put = (r, y) => { for (let i = 0; i < 3; i++) { b[i] += r[i] * y; for (let j = 0; j < 3; j++) A[i][j] += r[i] * r[j]; } };
  for (let i = 0; i < 21; i++) { const u = (lm[i].x - .5) * w / f, v = (lm[i].y - .5) * h / f, q = world[i]; put([1, 0, -u], u * q.z - q.x); put([0, 1, -v], v * q.z - q.y); }
  const [r0, r1, r2] = A, det = dot(r0, cross(r1, r2)); if (Math.abs(det) < 1e-12) return null;
  const tz = dot(b, cross(r0, r1)) / det; if (!(tz > .06 && tz < 3)) return null; // 대칭 행렬이라 행과 열이 같다
  const P = new Float64Array(63);
  for (let i = 0; i < 21; i++) { const z = Math.max(.04, tz + world[i].z); P[i * 3] = (lm[i].x - .5) * w / f * z; P[i * 3 + 1] = (lm[i].y - .5) * h / f * z; P[i * 3 + 2] = z; }
  return P;
}

/** 시간 순서로 모아 둔 손을, 화면에 보여 줄 장면의 시각에 맞춰 읽는다. 앞뒤 기록을 함께 써서 떨림을 줄이면서도 뒤처지지 않는다. */
export class HandTrack {
  constructor() { this.list = []; }
  push(t, P) { const l = this.list; if (l.length && t - l.at(-1).t > 350) l.length = 0; l.push({ t, P }); if (l.length > 24) l.shift(); }
  put(t, P) { const l = this.list; if (l.length && t - l.at(-1).t > (this.gap || 350)) l.length = 0; while (l.length && l.at(-1).t > t - 1) l.pop(); l.push({ t, P }); if (l.length > 24) l.shift(); }
  /** 시각 t의 자세. 장면마다 하나씩 들어 있으므로 가장 가까운 것을 쓰고, 뒤의 기록이 있으면 앞뒤를 함께 써서 다듬는다. */
  now(t) {
    const l = this.list; let i = l.length - 1; while (i > 0 && l[i].t > t + 2) i--; const q = l[i]; if (!q || Math.abs(t - q.t) > 160) return null; const a = l[i - 1], b = l[i + 1]; if (!a || !b || b.t - a.t > 140) return q.P;
    const k = (q.t - a.t) / (b.t - a.t), o = new Float64Array(63); for (let j = 0; j < 63; j++) o[j] = q.P[j] * .6 + (a.P[j] + (b.P[j] - a.P[j]) * k) * .4; return o;
  }
  clear() { this.list.length = 0; }
  at(t, sigma) {
    const l = this.list, last = l.at(-1); if (!last || t - last.t > 200 || t < l[0].t - 60) return null;
    let s0 = 0, s1 = 0, s2 = 0; const w = l.map(q => { const d = Math.max(-1, Math.min(1, (q.t - t) / 1000)), g = Math.exp(-.5 * (d * 1000 / sigma) ** 2) + 1e-9; s0 += g; s1 += g * d; s2 += g * d * d; return [g, d]; });
    s2 += s0 * .00006; const det = s0 * s2 - s1 * s1, P = new Float64Array(63);
    l.forEach((q, i) => { const k = w[i][0] * (s2 - s1 * w[i][1]) / det; if (Math.abs(k) > 1e-6) for (let j = 0; j < 63; j++) P[j] += k * q.P[j]; });
    return P;
  }
}

/** 가만히 있을 때는 떨림을 세게 누르고, 빨리 움직일 때는 거의 그대로 통과시킨다. */
export class Steady {
  constructor(still, quick) { this.still = still; this.quick = quick; this.v = null; }
  step(P, dt) {
    if (!this.v || !(dt > 0) || dt > .25) { if (!this.v || dt > .25) { this.v = new Float64Array(P); this.s = new Float64Array(21); } return this.v; }
    const size = Math.hypot(P[27] - P[0], P[28] - P[1], P[29] - P[2]) || .09;
    for (let j = 0; j < 21; j++) { const i = j * 3, d = Math.hypot(P[i] - this.v[i], P[i + 1] - this.v[i + 1]) / size, k = 1 - Math.exp(-dt * 6.28 * (this.still + this.quick * Math.max(0, d - .008))), kz = 1 - Math.exp(-dt * 9); this.v[i] += (P[i] - this.v[i]) * k; this.v[i + 1] += (P[i + 1] - this.v[i + 1]) * k; this.v[i + 2] += (P[i + 2] - this.v[i + 2]) * Math.max(kz, k * .7); }
    return this.v;
  }
}

export const STICK = { front: .102, back: .114, tail: .0042, tip: .0017 };
const ease = (was, now, k) => was == null ? now : was + (now - was) * k;

/** 젓가락 자세. 엄지와 검지의 살이 맞닿는 안쪽 면에 한 짝씩 대고, 엄지와 검지 사이의 골에 뒤쪽을 걸친다. */
export const TUNE = { ratio: .56, lead: true, apart: 160 };
export class Grip {
  constructor() { this.reset(); }
  reset() { this.near = new Steady(2.4, 190); this.slow = new Steady(1.1, 60); this.dir = this.pads = null; this.palm = null; this.lo = .026; this.hi = .05; this.past = []; this.low = .03; this.close = 0; this.shut = false; this.touch = .026; this.pull = [0, 0]; this.t = 0; }
  solve(track, t) {
    const raw = track.now(t); if (!raw) { this.dir = null; this.near.v = this.slow.v = null; return null; }
    const gone = (t - this.t) / 1000, dt = Math.min(.1, Math.max(0, gone)) || .033; this.t = t; const P = this.near.step(raw, gone), Q = this.slow.step(raw, gone);
    const p = i => [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]], q = i => [Q[i * 3], Q[i * 3 + 1], Q[i * 3 + 2]];
    // 살이 닿는 점
    const pads = P_ => { const a = mix(P_(8), P_(7), .42), b = mix(P_(4), P_(3), .34), e = sub(b, a); e[2] *= .6; const gap = len(e), n = unit(e); return { a, b, n, gap }; };
    const c = pads(p), s = pads(q), gap = c.gap, L = track.list.at(-1), far_ = L.t - t, lead = far_ > 2 && far_ < 130 ? pads(i => [L.P[i * 3], L.P[i * 3 + 1], L.P[i * 3 + 2]]).gap : gap; // lead: 화면에 보여 줄 장면보다 새로운 장면의 간격. 집기는 이것으로 먼저 알아챈다
    // 붙은 간격은 사람마다, 각도마다 다르게 잡힌다(실측 20~45mm). 그래서 절대값이 아니라 직전에 벌린 폭과 비교한다.
    this.past.push([t, gap]); while (this.past[0][0] < t - 900 || this.past[0][0] > t) this.past.shift(); const peak = Math.max(...this.past.map(q => q[1]));
    if (this.shut) { this.low = Math.min(this.low, gap); if (Math.min(gap, lead) > Math.max(this.low * 1.38, this.low + .011) && t - this.shutT > 90) { this.shut = false; this.past = [[t, gap]]; }
      // 반쯤 오므린 것을 집기로 잘못 보면 손가락이 떨어져 있는데도 끝이 붙어 있게 된다. 이 손이 평소 맞닿을 때보다 확실히 넓은 채로 머물면 연다.
      else if (gap < Math.max(.036, this.touch * 1.5)) this.apart = t; else if (t - this.shutT > 220 && t - this.apart > TUNE.apart) { this.shut = false; this.past = [[t, gap]]; } }
    else { const small = q => q < .026 || (peak > .046 && q < peak * TUNE.ratio && q < .045); if (small(gap) || (TUNE.lead && gap < peak * .85 && small(lead))) { this.shut = true; this.shutT = this.apart = t; this.low = gap; } }
    if (this.shut) this.touch += (Math.min(.034, Math.max(.014, this.low)) - this.touch) * (1 - Math.exp(-dt / 1.5)); if (this.shut) this.lo += (Math.min(.04, this.low) - this.lo) * .3; else if (gap < this.lo) this.lo = gap; this.hi = Math.max(this.hi * (1 - dt * .1), gap);
    this.close = (this.close || 0) + ((this.shut ? 1 : 0) - (this.close || 0)) * (1 - Math.exp(-dt / .022));
    // 방향: 엄지와 검지 사이의 골 → 두 손가락 끝의 가운데
    const web = mix(q(5), q(2), .55), mid = mix(add(s.a, s.n, R_FINGER[8]), add(s.b, s.n, -R_FINGER[4]), .5), d = sub(mid, web); d[2] *= .35; const far = unit(d);
    this.dir = this.dir ? unit(mix(this.dir, far, 1 - Math.exp(-dt / .045))) : far;
    // 손바닥이 카메라를 보는가 (집을 때 손끝은 늘 손바닥 쪽에 있다)
    let n = unit(cross(sub(q(5), q(0)), sub(q(17), q(0)))); if (dot(n, sub(mid, q(0))) < 0) n = n.map(v => -v);
    this.palm = ease(this.palm, -n[2], 1 - Math.exp(-dt / .15));
    
    const u = this.dir, across = unit(add(c.n, u, -dot(c.n, u))), m = mix(add(c.a, c.n, R_FINGER[8]), add(c.b, c.n, -R_FINGER[4]), .5);
    const at = this.held || 0, sepC = Math.max(.0062, gap - R_FINGER[8] - R_FINGER[4] - .0035), reach = Math.max(STICK.back, len(sub(mid, web))),
      // 두 짝은 엄지와 검지 사이의 골에서 1cm 간격으로 모인다. 그래서 손가락을 벌린 만큼 끝은 더 크게 벌어진다.
      wide = Math.min(.09, sepC + (sepC - .01) * STICK.front / reach), sepT = Math.max(.0034 + at, wide * (1 - this.close)), sep = [sepC, sepT];
    const make = sign => {
      const contact = add(m, across, sign * sep[0] / 2), tip = add(add(m, u, STICK.front), across, sign * sep[1] / 2), back = unit(sub(contact, tip));
      const tail = add(contact, back, STICK.back); tail[2] = Math.max(.05, tail[2]); return { tail, tip, contact };
    };
    return { P, a: make(-1), b: make(1), dir: u, gap, shut: this.shut, palm: this.palm, peak, z: m[2] };
  }
}
export const project = (p, w, h) => { const f = FOCAL * Math.max(w, h); return [p[0] / p[2] * f + w / 2, p[1] / p[2] * f + h / 2, p[2], f / p[2]]; };
