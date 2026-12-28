// 파리의 행동: 날아다니다가 앉고, 앞다리를 비비거나 몇 걸음 걷고, 다시 난다.
import { move, unmove } from './drift.js';
/** 난이도. kind: 0 집파리, 1 금파리, 2 쉬파리. rest: 앉아 있는 시간(ms), hops: 앉기 전에 날아가는 토막 수, leg: 한 토막에 걸리는 시간, pause: 방향을 틀기 전에 멈칫하는 시간, far: 한 토막의 거리(화면 폭 대비), dodge: 젓가락이 다가오면 피할 확률, reach: 판정 폭 */
export const LEVELS = [
  { name: '졸린 파리', kind: 0, rest: [3200, 5600], dodge: 0, reach: 1 },
  { name: '날쌘 파리', kind: 1, rest: [800, 1500], hops: [3, 5], leg: [620, 900], pause: [260, 480], far: .36, dodge: .1, reach: 1 },
  { name: '약 오른 파리', kind: 2, rest: [250, 500], hops: [9, 14], leg: [500, 720], pause: [200, 390], far: .42, dodge: .35, reach: .92 },
];
/** 한 판에 세 가지 파리가 고르게 나오게, 세 마리마다 한 종류씩 순서만 섞는다. 첫 마리는 약 오른 파리가 아니다. */
export class Mix {
  constructor() { this.bag = []; this.first = true; }
  next() { if (!this.bag.length) { this.bag = [0, 1, 2]; for (let i = 2; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [this.bag[i], this.bag[j]] = [this.bag[j], this.bag[i]]; } if (this.first && this.bag[2] === 2) this.bag.unshift(this.bag.pop()); this.first = false; } return this.bag.pop(); }
}
/** 앉을 곳이 없을 때 졸린 파리가 허공에서 느릿느릿 맴도는 모양 */
const ROAM = { leg: [1000, 1500], pause: [900, 1500], far: .26, dodge: 0 };
const STAY = 11000, SIZE = 29; // SIZE: 1배일 때 파리의 크기(화면 CSS px)
const rnd = (a, b) => a + Math.random() * (b - a), wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
export class Fly {
  constructor() { this.level = LEVELS[0]; this.size = SIZE; this.zoom = 1; this.unit = 1; // zoom: 시작할 때를 1로 본 가깝고 먼 정도
    this.alpha = 0; this.state = 'away'; this.until = 0; this.g = [0, 0]; this.h = 0; this.yaw = 0; this.wing = 1; this.legs = 1; this.rub = this.kick = this.walk = this.roll = 0; this.pitch = .95; this.gait = this.groom = this.dab = this.flick = 0; this.nod = [0, 0]; this.aim = [0, 0]; this.peek = 0; this.flights = 0; this.ease = 1; this.perch = null; this.darts = this.land = this.lost = false; } // perch: 앉을 만한 곳을 알려 주는 것(없으면 아무 데나 앉는다)
  // 화면 좌표(CSS px)와 영상 화소 사이: view = {crop, k, w, h}, M = 카메라가 움직인 만큼
  toVideo(v, p) { return [v.crop[0] + p[0] * v.k, v.crop[1] + p[1] * v.k]; }
  toScreen(v, p) { return [(p[0] - v.crop[0]) / v.k, (p[1] - v.crop[1]) / v.k]; }
  enter(v, M, now) { const side = Math.random() < .5 ? -40 : v.w + 40; this.rebase(M, .12); this.pos = [side, rnd(.1, .4) * v.h]; this.h = 60; this.alpha = 1; this.vel = [0, 0]; this.born = now; this.leave(v, M, now); }
  /** 오래 못 잡으면 화면 밖으로 날아가고 다음 파리에게 자리를 내준다. 잡기 직전이면 조금 더 기다린다. */
  bored(now) { if (this.state !== 'sit' && this.state !== 'fly') return false; const A = this.avoid, near = A && Math.hypot(this.pos[0] - A.tip[0], this.pos[1] - A.tip[1]) < 70, age = now - this.born; if (age < STAY || (near && age < STAY + 3000)) return false; this.state = 'flee'; this.since = now; this.vel = [this.pos[0] < 200 ? -260 : 260, -420]; return true; }
  /** 다음에 갈 곳. 손에 가리는 곳은 피하고, 젓가락 끝이 닿을 만한 곳을 고른다 */
  choose(v, hopFar, M, land) {
    const from = this.pos, spots = land && this.perch ? this.perch.list().map(p => [...this.toScreen(v, move(M, p.at)), p.good]).filter(q => q[0] > v.w * .1 && q[0] < v.w * .9 && q[1] > v.h * .15 && q[1] < v.h * .78) : null; let to = null, best = -1e9;
    for (let i = 0; i < (spots ? Math.min(40, spots.length) : 24); i++) {
      const q = spots ? spots[spots.length > 40 ? Math.floor(Math.random() * spots.length) : i] : [rnd(.14, .84) * v.w, rnd(.2, .7) * v.h], hop = Math.hypot(q[0] - from[0], q[1] - from[1]) / v.w; let good = Math.min(hop, hopFar) * 2 + Math.random() * .8 - (this.darts ? Math.max(0, hop - hopFar * 1.3) * 4 : 0) + (spots ? q[2] * .6 : 0); const A = this.avoid;
      if (A) { const d = [A.tip[0] - A.from[0], A.tip[1] - A.from[1]], l = Math.hypot(...d) || 1, along = ((q[0] - A.from[0]) * d[0] + (q[1] - A.from[1]) * d[1]) / l, gap = Math.hypot(q[0] - A.tip[0], q[1] - A.tip[1]) / v.w; if (along < 40) good -= 3; if (gap > .55) good -= (gap - .55) * 4; }
      if (good > best) { best = good; to = q; }
    }
    return to;
  }
  leave(v, M, now, far) { // 다음에 앉을 곳을 정하고 난다
    this.state = 'fly'; this.flights++; this.darts = !!this.level.hops; if (this.darts) { this.hops = Math.round(rnd(...this.level.hops)); return this.hop(v, M, now); }
    const to = this.choose(v, far ? .5 : .3, M, true); if (!to) { this.darts = true; this.hops = 1; return this.hop(v, M, now); }
    this.lost = false; this.land = true; this.goal = unmove(M, this.toVideo(v, to)); this.t0 = now; this.until = now + rnd(1100, 2000) + (far ? 300 : 0); this.turn = 0; this.jog = [0, 0];
  }
  /** 날쌘 파리와 약 오른 파리는 토막토막 난다. 토막 끝에서 멈칫하므로 그때를 노릴 수 있다. 앉을 곳이 없으면 앉지 않고 계속 난다. */
  hop(v, M, now) {
    const L = this.level.hops ? this.level : ROAM, down = --this.hops <= 0 ? this.choose(v, L.far, M, true) : null, to = down || this.choose(v, L.far), d = Math.hypot(to[0] - this.pos[0], to[1] - this.pos[1]) / v.w; if (this.hops <= 0) this.lost = !down; this.land = !!down; this.t0 = now; this.from = unmove(M, this.toVideo(v, this.pos)); this.goal = unmove(M, this.toVideo(v, to));
    this.span = rnd(...L.leg) * this.ease * Math.max(.6, Math.min(1.5, d / L.far)); this.rest = down ? 0 : rnd(...L.pause) * this.ease * (this.lost && L !== ROAM ? 1.35 : 1); this.bend = rnd(-.3, .3); this.shy = Math.random() < L.dodge;
  }
  /** 카메라가 물러나 배경이 작아진 만큼 파리도 작아지고, 다가가면 커진다. 단위는 화면 CSS px */
  scale(M) { this.zoom = Math.max(.36, Math.min(2.1, Math.hypot(M[0], M[1]) * this.unit)); if (this.state !== 'held' && this.state !== 'drop') this.size = SIZE * this.zoom; }
  /** 지금 거리를 기준(1배)으로 삼는다. soft를 주면 그만큼만 기준 쪽으로 당긴다(오래 하는 동안 쌓인 오차를 덜어 냄). */
  rebase(M, soft = 1) { const s = Math.hypot(M[0], M[1]); this.unit = Math.pow(this.unit * s, 1 - soft) / s; }
  spotNow(M) { return this.state === 'sit' ? move(M, this.spot) : this.state === 'fly' ? move(M, this.goal) : null; }
  startle(v, M, now) { if (this.state === 'sit') this.leave(v, M, now, true); else if (this.state === 'fly' && this.darts && now - this.t0 > this.span) this.hop(v, M, now); }
  catch_(now, depth) { this.state = 'held'; this.depth = depth; this.got = this.size; this.since = now; this.shut = true; }
  drop(now) { this.state = 'drop'; this.since = now; this.vel = [rnd(-30, 30), -60]; }
  step(v, M, now, dt, grip) {
    this.scale(M); const Z = this.zoom, s = Math.min(1, dt * 9); let wing = 0, legs = 0, rub = 0, kick = 0, walk = 0, roll = 0, pitch = .95;
    if (this.state === 'fly' && this.darts) {
      wing = 1; legs = 1; pitch = .8; const a = this.toScreen(v, move(M, this.from)), b = this.toScreen(v, move(M, this.goal)), u = Math.min(1, (now - this.t0) / this.span), e = u * u * (3 - 2 * u), arc = Math.sin(Math.PI * u) * this.bend, t = now / 1000, bob = .4 + Math.min(1, Math.max(0, now - this.t0 - this.span) / 250) * (this.level.hops ? 1.4 : 2.6), was = this.pos, land = this.land;
      this.pos = [a[0] + (b[0] - a[0]) * e - (b[1] - a[1]) * arc + Math.sin(t * 9.1) * 2.6 * bob * Z * (land ? 1 - e : 1), a[1] + (b[1] - a[1]) * e + (b[0] - a[0]) * arc + Math.sin(t * 12.7 + 1) * 2.2 * bob * Z * (land ? 1 - e : 1)];
      if (dt > 0) this.vel = [(this.pos[0] - was[0]) / dt, (this.pos[1] - was[1]) / dt]; this.h += ((land ? 40 * (1 - e) : 40) - this.h) * Math.min(1, dt * 8);
      if (Math.hypot(...this.vel) > 60 * Z) this.yaw += wrap(Math.atan2(-this.vel[1], this.vel[0]) - this.yaw) * Math.min(1, dt * 12); roll = Math.max(-.5, Math.min(.5, -this.vel[0] / 900));
      const A = this.avoid, close = A && Math.hypot(this.pos[0] - A.tip[0], this.pos[1] - A.tip[1]) < 58; if (!close) this.nearAt = now; // 젓가락이 다가온 채로 조금 있으면 피한다
      if (u >= 1 && land && this.perch?.free(this.goal) === false) { this.hops = 1; this.hop(v, M, now); }
      else if (u >= 1 && land) { this.state = 'sit'; this.check = now + 500; this.gone = 0; this.spot = this.goal; this.h = 0; this.until = now + rnd(...this.level.rest); this.act = now + rnd(200, 500); this.doing = 'idle'; }
      else if (u >= 1 && (now > this.t0 + this.span + this.rest || (this.shy && now - this.nearAt > 220))) this.hop(v, M, now);
    } else if (this.state === 'fly') {
      wing = 1; legs = 1; const goal = this.toScreen(v, move(M, this.goal)), left = Math.max(.05, (this.until - now) / 1000), d = [goal[0] - this.pos[0], goal[1] - this.pos[1]], near = Math.min(1, left / .5);
      if (now > this.turn) { this.turn = now + rnd(90, 260); const a = rnd(0, 6.28), k = rnd(120, 330) * near * (.35 + .65 * Z); this.jog = [Math.cos(a) * k, Math.sin(a) * k * .7]; }
      const want = [d[0] / left * 1.15 + this.jog[0], d[1] / left * 1.15 + this.jog[1]], k = Math.min(1, dt * 11); this.vel = [this.vel[0] + (want[0] - this.vel[0]) * k, this.vel[1] + (want[1] - this.vel[1]) * k];
      this.pos = [this.pos[0] + this.vel[0] * dt, this.pos[1] + this.vel[1] * dt]; const high = Math.min(1, left / .7); this.h += (12 + 46 * high - this.h - (left < .25 ? 30 : 0)) * Math.min(1, dt * 6); this.h = Math.max(0, this.h);
      const sp = Math.hypot(...this.vel); if (sp > 30 * Z) this.yaw += wrap(Math.atan2(-this.vel[1], this.vel[0]) - this.yaw) * Math.min(1, dt * 12); roll = Math.max(-.5, Math.min(.5, -this.vel[0] / 900)); pitch = .8;
      if (now > this.until && Math.hypot(...d) < 8 && this.perch?.free(this.goal) === false) this.leave(v, M, now);
      else if (now > this.until && Math.hypot(...d) < 8) { this.state = 'sit'; this.check = now + 500; this.gone = 0; this.spot = unmove(M, this.toVideo(v, this.pos)); this.h = 0; this.until = now + rnd(...this.level.rest); this.act = now + rnd(300, 700); this.doing = 'idle'; }
    } else if (this.state === 'sit') {
      this.pos = this.toScreen(v, move(M, this.spot)); this.h += (0 - this.h) * s;
      if (now > this.act) { const r = Math.random(); this.doing = this.doing !== 'idle' ? 'idle' : r < .55 ? 'rub' : 'walk'; this.act = now + (this.doing === 'rub' ? rnd(700, 1500) : this.doing === 'walk' ? rnd(160, 420) : rnd(250, 700)); if (this.doing === 'walk') this.head = this.yaw + rnd(-1.1, 1.1); if (this.doing === 'rub') { const g = Math.random(); this.groom = g < .6 ? 0 : g < .8 ? 1 : 2; } }
      if (this.doing === 'rub') rub = 1; if (this.doing === 'walk') { walk = 1; this.gait += dt * 7.6; this.yaw += wrap(this.head - this.yaw) * Math.min(1, dt * 14); const q = 62 * dt * Z, to = [this.pos[0] + Math.cos(this.yaw) * q, this.pos[1] - Math.sin(this.yaw) * q * .75], spot = unmove(M, this.toVideo(v, to)); if (this.perch?.holds(spot) === false) this.doing = 'idle'; else { this.pos = to; this.spot = spot; } }
      if (this.perch && now > this.check) { this.check = now + 300; this.gone = this.perch.holds(this.spot) === false ? this.gone + 1 : 0; } // 카메라가 옮겨 가 앉은 자리에 물건이 없으면 날아오른다
      if (this.pos[0] < 20 || this.pos[1] < 50 || this.pos[0] > v.w - 20 || this.pos[1] > v.h - 60 || now > this.until || this.gone > 1) this.leave(v, M, now);
    } else if (this.state === 'held') {
      const age = (now - this.since) / 1000; if (grip) {
        // 집힌 뒤에는 손과 함께 움직이므로 손까지의 거리로 크기를 정하고, 손에 견주어 실제 1.4~2.7cm가 되게 천천히 맞춘다
        const want = Math.max(.0136 * grip.perM, Math.min(.0272 * grip.perM, this.got * this.depth / grip.z)), e = Math.min(1, dt * 7); this.got += (want * grip.z / this.depth - this.got) * e; this.size = this.got * this.depth / grip.z;
        const q = this.toScreen(v, grip.mid), k = Math.min(1, dt * 40); this.pos = age < .05 ? [this.pos[0] + (q[0] - this.pos[0]) * .7, this.pos[1] + (q[1] - this.pos[1]) * .7] : [this.pos[0] + (q[0] - this.pos[0]) * k, this.pos[1] + (q[1] - this.pos[1]) * k]; this.pos = age > .15 ? q : this.pos; this.yaw += wrap(-grip.angle + Math.PI / 2 * (this.flip ||= Math.random() < .5 ? 1 : -1) - this.yaw) * Math.min(1, dt * 18); }
      kick = Math.max(.25, 1 - age * .5); wing = Math.sin(now / 90) > -.2 ? .8 : .2; legs = .7; this.h = 0; pitch = .75;
    } else if (this.state === 'flee') { wing = 1; legs = 1; pitch = .8; this.vel = this.vel.map(q => q * (1 + dt * 1.6)); this.pos = [this.pos[0] + this.vel[0] * dt, this.pos[1] + this.vel[1] * dt]; this.yaw += wrap(Math.atan2(-this.vel[1], this.vel[0]) - this.yaw) * Math.min(1, dt * 12); this.h += (50 - this.h) * s; if (this.pos[0] < -50 || this.pos[0] > v.w + 50 || this.pos[1] < -50) this.state = 'away';
    } else if (this.state === 'drop') { const age = (now - this.since) / 1000; this.vel[1] += 1300 * dt; this.pos = [this.pos[0] + this.vel[0] * dt, this.pos[1] + this.vel[1] * dt]; this.yaw += dt * 5; roll = age * 5; this.alpha = Math.max(0, 1 - age / .55); legs = 1; if (this.alpha <= 0) { this.state = 'away'; this.flip = 0; } }
    this.wing += (wing - this.wing) * Math.min(1, dt * 20); for (const [k, x] of Object.entries({ legs, rub, walk, pitch })) this[k] += (x - this[k]) * s; this.kick = kick; this.fidget(now, dt, rub); this.roll += (roll - this.roll) * s;
  }
  /** 앉아 있을 때의 잔동작: 고개를 갸웃하고, 주둥이로 바닥을 찍고, 날개를 움찔한다 */
  fidget(now, dt, rub) {
    const sit = this.state === 'sit'; if (now > this.peek) { this.peek = now + rnd(260, 900); this.aim = sit ? [rnd(-.32, .32), rnd(-.05, .16)] : [0, 0]; this.jerk = sit && Math.random() < .25 ? now : 0; }
    const want = rub && this.groom === 1 ? [.10 * Math.sin(now / 130), .22] : this.aim, k = Math.min(1, dt * 16); this.nod = this.nod.map((q, i) => q + ((sit ? want[i] : 0) - q) * k);
    this.dab += ((sit && this.doing === 'idle' && now % 2600 < 1100 ? .5 + .5 * Math.sin(now / 90) : 0) - this.dab) * k; const j = now - (this.jerk || -1e9); this.flick = j < 160 ? Math.sin(Math.PI * j / 160) : 0;
  }
  /** 합성 단계에 넘길 값 */
  look(v) {
    if (this.state === 'away') return null; const p = this.toVideo(v, [this.pos[0], this.pos[1] - this.h * .0]), g = this.toVideo(v, [this.pos[0] + this.size * .06 + this.h * .25 * this.zoom, this.pos[1] + this.size * .16 + this.h * this.zoom]), near = 1 + this.h / 260;
    return { ...this, kind: this.level.kind, x: p[0], y: p[1], size: this.size * near, sx: g[0], sy: g[1], sr: this.size * (.62 + this.h / 90), shade: this.state === 'held' || this.state === 'drop' ? 0 : .62 / (1 + this.h / 16), held: this.state === 'held', behind: this.state === 'sit' ? 1 : 0, kick: this.kick };
  }
}

/** 집기 판정. 집은 순간이 화면에 전해지기까지 시간이 걸리므로, 조금 전까지 파리가 지나온 자리 가운데 젓가락 끝에 가장 가까웠던 때로 본다. */
export class Reach {
  constructor() { this.extra = 0; this.clear(); } // extra: 손 인식이 느린 폰에서 더 거슬러 올라가 볼 시간(ms)
  clear() { this.list = []; this.was = null; }
  see(now, fly, mid, root) {
    const d = [root[0] - mid[0], root[1] - mid[1]], l = Math.hypot(...d) || 1, far = Math.min(l * .34, 60), p = fly.pos, live = p && (fly.state === 'sit' || fly.state === 'fly'), rel = live ? [p[0] - mid[0], p[1] - mid[1]] : null; let off = 1e9;
    if (rel) for (let i = 1; i <= 4; i++) { const k = i / 4, q = this.was ? [this.was[0] + (rel[0] - this.was[0]) * k, this.was[1] + (rel[1] - this.was[1]) * k] : rel, t = Math.max(-10, Math.min(far, (q[0] * d[0] + q[1] * d[1]) / l)); off = Math.min(off, Math.hypot(q[0] - d[0] / l * t, q[1] - d[1] / l * t)); }
    this.was = rel; this.list.push([now, off]); const keep = (fly.state === 'fly' ? 170 : 130) + this.extra; while (this.list[0][0] < now - keep) this.list.shift();
  }
  get best() { return Math.min(...this.list.map(q => q[1])); }
  /** 파리를 작게 그려도 잡기 쉬움은 그대로 두려고, 폭은 예전 크기(34)일 때와 같게 잡는다. */
  width(fly) { return Math.max(21, fly.size * .586 + 9 * Math.min(1.3, fly.zoom)) * fly.level.reach; }
}
