import { View, flatten } from './view.js';
import { HandTrack, Grip, lift, STICK, project } from './hand.js';
import { Drift } from './drift.js';
import { half } from './flow.js';
import { Follow } from './flow.js';
import { Fly, Reach, Mix, LEVELS } from './fly.js';
import { Sound } from './sound.js';
import { Perch } from './perch.js';
import { Fall, MOST } from './fall.js';
import { obstacle, cameraHelp, copyAddress, openOutside } from './guide.js';
const $ = id => document.getElementById(id), video = $('cam'), stage = $('stage');
const snd = new Sound(), track = new HandTrack(), grip = new Grip(), follow = new Follow(track), drift = new Drift(), fly = new Fly(), reach = new Reach(), perch = fly.perch = new Perch(), fall = new Fall(), reachLeaf = new Reach();
let view, stream, worker, loading, running = false, mode = 'play', lock;
const say = (t, kind = '') => { if ($('say').textContent !== t) $('say').textContent = t; if ($('say').className !== kind) $('say').className = kind; };

// ── 느린 폰 ── 손 인식이나 그리기가 느리면 카메라와 화면을 작게 하고, 파리도 조금 느긋해진다. 빠른 폰에서는 아무것도 바꾸지 않는다.
const pace = { lite: false, draw: 33, slow: 0, hands: 0, last: '' };
function lighten() { if (pace.lite) return; pace.lite = true; follow.past.length = 0; if (view) view.most = 720; }
/** 하는 동안의 빠르기를 보고, 느린 채로 이어지면 한 단계씩 가볍게 한다. */
function feel(gap) {
  pace.draw += (Math.min(200, gap) - pace.draw) * .04; follow.lag = lagMs; track.gap = Math.max(350, lagMs * 2.4); const more = Math.max(0, Math.min(200, lagMs - 90)); reach.extra = reachLeaf.extra = pace.lite ? more : 0; fly.ease = pace.lite ? 1.2 : 1;
  pace.slow = (lagMs > 130 && pace.hands > 12) || pace.draw > 50 ? pace.slow + gap : Math.max(0, pace.slow - gap * 2); if (pace.slow < 2500) return; pace.slow = 0; if (!pace.lite) lighten(); else if (pace.draw > 50 && view.most > 480) view.most = Math.round(view.most * .8);
}
/** 느린 폰에서는 카메라도 작은 화면으로 받는다. */
async function shrink() {
  if (Math.max(video.videoWidth, video.videoHeight) > 640) await openCamera(640, 480);
}

// ── 인식기와 카메라 ──
/** 이 폰에서 GPU 방식이 안 됐으면 두 주 동안 기억해, 다음에는 바로 CPU 방식으로 시작한다. */
const WAY = 'chopstick-fly-way', slowWay = () => { try { return Date.now() - (+localStorage.getItem(WAY) || 0) < 12096e5; } catch { return false; } };
let way = null; function learn(info) { way = info; try { if (info.way === 'CPU' && /^GPU/.test(info.why) && !slowWay()) localStorage.setItem(WAY, Date.now()); } catch {} }
const loadHands = () => loading ||= new Promise((ok, no) => {
  worker = new Worker(new URL('recognizer.worker.js' + (slowWay() ? '?way=CPU' : ''), import.meta.url)); worker.onerror = e => no(new Error('손 인식기를 시작하지 못했습니다 ' + (e.message || '')));
  worker.onmessage = ({ data: d }) => { if (d.info) learn(d.info); if (d.type === 'ready') ok(); else if (d.type === 'info') return; else if (d.type === 'load') progress(d.part); else if (d.type === 'error') no(new Error(d.message)); else onHand(d); };
}).catch(e => { loading = null; worker?.terminate(); throw e; });
const progress = part => { $('bar').style.width = 20 + part * 65 + '%'; };
async function openCamera(w = 960, h = 720) {
  stream?.getTracks().forEach(t => t.stop()); if (!navigator.mediaDevices?.getUserMedia) throw Object.assign(new Error(), { name: 'NoCameraApi' });
  stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: w }, height: { ideal: h }, frameRate: { ideal: 30 } } }); video.srcObject = stream; await video.play();
}
let busy = false, sent = 0, asked = 0, seen = 0, box = null, wait = 70, gapMs = 50, lagMs = 60, lastHand = 0, queued = null, sentT = 0, stamps = new Map();
const small = document.createElement('canvas'), pen = small.getContext('2d', { willReadFrequently: true });
/** 카메라 장면이 들어올 때마다 한 번만 작게 읽어, 손 인식·손끝 따라가기·배경 움직임 재기에 함께 쓴다. 손 인식기에 가장 먼저 넘긴다. */
function onFrame() {
  if (!running) return; framed = performance.now(); next(); const w = video.videoWidth, h = video.videoHeight; if (!w || document.hidden) return; const t = performance.now();
  const big = pace.lite ? 288 : 384, W = Math.round(big * Math.min(1, w / h) / 4) * 4, H = Math.round(big * Math.min(1, h / w) / 4) * 4; if (small.width !== W || small.height !== H) { small.width = W; small.height = H; }
  pen.drawImage(video, 0, 0, W, H); const px = pen.getImageData(0, 0, W, H), g = gray(px.data, W, H), sm = half(g, W >> 1, H >> 1); drift.see(px.data, W, H); offer({ t, px });
  const M = drift.step(sm.g, sm.W, sm.H, w, h, box, fly.spotNow(drift.M)); view.store(video, t, w, h, M); perch.see(g, W >> 1, H >> 1, w, h, M); if (t - seen > 1500) perch.avoid(null); if (t - seen < Math.max(800, lagMs * 2.4)) follow.frame(t, g, W >> 1, H >> 1, w, h); else follow.past.length = 0;
}
const gray = (d, W, H) => { const w = W >> 1, h = H >> 1, o = new Float32Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = (y * 2 * W + x * 2) * 4, j = i + W * 4; o[y * w + x] = (d[i] + d[i + 4] + d[j] + d[j + 4]) * .075 + (d[i + 1] + d[i + 5] + d[j + 1] + d[j + 5]) * .1475 + (d[i + 2] + d[i + 6] + d[j + 2] + d[j + 6]) * .0275; } return o; };
let framed = 0, poll = !video.requestVideoFrameCallback;
const next = () => { if (poll) setTimeout(onFrame, 33); else video.requestVideoFrameCallback(onFrame); };
/** 장면이 들어왔다는 알림이 오지 않는 브라우저에서는 시계로 읽는다. */
const watch = now => { if (!poll && now - framed > 2000 && !document.hidden) { poll = true; if (video.paused) video.play().catch(() => {}); onFrame(); } };
/** 인식기가 바쁘면 가장 새 장면 하나만 들고 있다가 끝나자마자 넘긴다. 손이 없을 때는 띄엄띄엄 봐서 열을 줄인다. */
function offer(q) { const t = q.t; if (t - seen > 1500 && t - asked < 110) return; if (busy && t - sent < 3000) { queued = q; return; } busy = true; asked = sent = t; sentT = Math.max(sentT + 1, Math.round(t)); stamps.set(sentT, t); worker.postMessage({ frame: q.px, t: sentT }, [q.px.data.buffer]); }
function onHand(d) {
  busy = false; const at = stamps.get(d.t) ?? d.t; stamps.delete(d.t); if (!running) return; if (queued) { const q = queued; queued = null; offer(q); } const now = performance.now(), w = video.videoWidth, h = video.videoHeight;
  if (now - lastHand < 400) gapMs += (now - lastHand - gapMs) * .1; lastHand = now; pace.hands++; lagMs += (Math.min(600, now - at) - lagMs) * .1;
  tally.asked++; tally.ms += (d.ms - tally.ms) * .15; if (d.points) tally.found++; else if (tally.was) tally.lost++; tally.was = !!d.points; const p = d.points; if (!p || !d.world || Math.hypot((p[0].x - p[9].x) * w, (p[0].y - p[9].y) * h) < .1 * Math.max(w, h)) { if (p) tally.small++; else tally.last = null; box = null; return; } // 멀리 있는 다른 사람의 작은 손은 보지 않는다
  const P = lift(p, d.world, w, h); if (!P) return; tally.last = p; seen = now; follow.result(at, P);
  const xs = p.map(q => q.x), ys = p.map(q => q.y); perch.avoid(p); box = [Math.min(...xs) - .06, Math.min(...ys) - .06, Math.max(...xs) + .06, 1.1];
}

// ── 손 인식 점검 ── 결과는 이 화면에만 보여 주고 어디에도 보내지 않는다.
const tally = { asked: 0, found: 0, small: 0, lost: 0, gone: 0, jumps: 0, was: false, ms: 0, last: null, from: 0, drawn: 0 };
function check(now) {
  if (tally.drawn > now - 200) return; tally.drawn = now; const c = $('probe'), g = c.getContext('2d'); if (small.width) { c.width = small.width; c.height = small.height; g.drawImage(small, 0, 0); if (tally.last && now - seen < 500) { g.fillStyle = '#ffc828'; for (const q of tally.last) { g.beginPath(); g.arc(q.x * c.width, q.y * c.height, 5, 0, 7); g.fill(); } } }
  const sec = Math.max(1, (now - tally.from) / 1000), ok = now - seen < 700, cam = stream?.getVideoTracks()[0], trial = Object.entries(way?.test || {}).map(([k, n]) => `${k} ${n}/3`).join(', ') || '안 함';
  $('found').textContent = ok ? '손을 찾았습니다' : now - framed > 1500 ? '카메라 장면이 들어오지 않습니다' : '손을 찾는 중입니다'; $('found').className = ok ? 'ok' : '';
  const rows = { '방식': `${way?.way || '?'} (${way?.why || ''})`, '시작 시험': trial, '빠르기': Object.entries(way?.speed || {}).map(([k, n]) => `${k} ${n}ms`).join(', ') || '안 잼', '가벼운 모드': pace.lite ? '켜짐' : '꺼짐', '지난 판': pace.last || '아직 없음', '손 찾음': `${tally.found}/${tally.asked}번${tally.small ? `, 너무 작음 ${tally.small}번` : ''}`, '놓침과 튐': `손 놓침 ${tally.lost}번, 튀어서 걸러 냄 ${follow.jumps - tally.jumps}번`, '걸린 시간': `${Math.round(tally.ms)}ms, 초당 ${(tally.asked / sec).toFixed(1)}번`, '카메라': `${video.videoWidth}x${video.videoHeight} ${cam?.label || ''}`, '그래픽 칩': way?.chip || '알 수 없음', '브라우저': (navigator.userAgentData?.brands || []).filter(b => !/Not/.test(b.brand)).map(b => `${b.brand} ${b.version}`).join(', ') || navigator.userAgent.slice(-60), '오류': way?.error || '없음' };
  $('facts').replaceChildren(...Object.entries(rows).flatMap(([k, v]) => [Object.assign(document.createElement('dt'), { textContent: k }), Object.assign(document.createElement('dd'), { textContent: v })]));
  $('swap').textContent = `${way?.way === 'GPU' ? 'CPU' : 'GPU'} 방식으로 바꾸기`;
}
$('swap').onclick = () => { Object.assign(tally, { asked: 0, found: 0, small: 0, lost: 0, gone: 0, jumps: follow.jumps, was: false, from: performance.now() }); try { localStorage.removeItem(WAY); } catch {} worker.postMessage({ type: 'way', way: way?.way === 'GPU' ? 'CPU' : 'GPU' }); };

// ── 한 장면 그리기 ──
let had = false, drawn = 0, shown = null, last = 0, alpha = 0, pull = [0, 0], prevShut = false, wasOpen = 0, tipsFor = null;
const vw = s => { const crop = view.crop(s); return { crop, k: crop[2] / stage.clientWidth, w: stage.clientWidth, h: stage.clientHeight }; };
function frame(now) {
  if (!running) return; requestAnimationFrame(frame); if (document.hidden) return; watch(now); if (mode === 'check') return check(now);
  // 방금 인식이 끝난 장면 근처를 보여 준다. 다음 결과를 기다리지 않고, 그사이 장면은 손끝을 따라가 맞춘다.
  wait += (Math.min(110, Math.max(20, lagMs - 8)) - wait) * .05; const s = view.pick(now - (now - seen < 1500 ? wait : 0)); if (!s) return; if (s === shown && now - last < 31) return; const dt = Math.min(.06, (now - last) / 1000 || .03); if (last) feel(now - last); last = now; shown = s; drawn++;
  view.resize(); const v = vw(s), g = grip.solve(track, s.t); if (!g && had) tally.gone++; had = !!g; alpha += ((g ? 1 : 0) - alpha) * Math.min(1, dt * 14); let flat = null, mid = null;
  if (g) {
    flat = flatten(g, STICK, s.w, s.h); const scr = q => fly.toScreen(v, q), a = scr(flat.px[0].tip), b = scr(flat.px[1].tip); mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    const root = scr([(flat.px[0].contact[0] + flat.px[1].contact[0]) / 2, (flat.px[0].contact[1] + flat.px[1].contact[1]) / 2]), dir = Math.atan2(mid[1] - root[1], mid[0] - root[0]);
    rules(now, g, flat, v, mid, root, dir, s);
    // 파리 근처에서는 젓가락 끝이 살짝 끌려간다
    const R = 78 * Math.max(.6, Math.min(1.3, fly.zoom)), near = [fly.state === 'sit' || fly.state === 'fly' ? fly.pos : null, fall.state === 'fall' ? fall.pos : null].filter(Boolean).map(q => [q[0] - mid[0], q[1] - mid[1]]).sort((a, b) => Math.hypot(...a) - Math.hypot(...b)), f = near[0] || [0, 0], far = Math.hypot(...f), k = far < R ? .38 * (1 - far / R) : 0; pull = pull.map((q, i) => q + (f[i] * k - q) * Math.min(1, dt * 12));
    for (const q of flat.px) for (let i = 0; i < 2; i++) { q.tip[i] += pull[i] * v.k; q.tail[i] -= pull[i] * v.k * .9; } mid = [mid[0] + pull[0], mid[1] + pull[1]];
    fly.grip = { mid: s2v(v, flat, mid, root), angle: dir, z: g.z, perM: .8 * Math.max(s.w, s.h) / g.z / v.k }; fly.avoid = { tip: mid, from: root }; flat.alpha = alpha; tipsFor = { flat, t: now };
  } else if (tipsFor && alpha > .03) { flat = tipsFor.flat; flat.alpha = alpha; } else { prevShut = false; wasOpen = 0; }
  if (fly.state !== 'away') N.far = [Math.min(N.far[0], +fly.zoom.toFixed(2)), Math.max(N.far[1], +fly.zoom.toFixed(2))];
  fly.step(v, s.M, now, dt, g ? fly.grip : null); grip.held = fly.state === 'held' ? fly.size * .36 * v.k * (g ? g.z / (.8 * Math.max(s.w, s.h)) : 0) : 0;
  fall.step(v, s.M, now, dt, fly.zoom, g ? fly.grip : null);
  if (mode === 'play' && !over && startAt) {
    if (fall.state === 'away' && now > fall.at && fall.bag.length && fall.more < MOST && endAt - now > 4500 && fly.state !== 'held') { fall.enter(v, s.M, now, fly.zoom, fly.state === 'away' ? null : fly.pos); reachLeaf.clear(); if (fall.seen[fall.kind] === 1) note(`${fall.L.name}을 집으면 ${fall.L.sec}초 늘어납니다.`, 1900); }
    if (fly.state === 'away' && now > bornAt) { kind = mix.next(); fly.level = LEVELS[kind]; N.seen[kind]++; fly.enter(v, s.M, now); if (now > noteUntil) note(`${LEVELS[kind].name}!`, 900); }
    else if (fly.bored(now)) bornAt = now + 700;
  }
  view.draw(s, flat, fly.look(v), drift.light, now, fall.look(v)); snd.fly({ state: fly.state, wing: fly.wing, speed: Math.hypot(...(fly.vel || [0, 0])), side: ((fly.pos?.[0] ?? v.w / 2) / v.w - .5) * 2, zoom: fly.zoom, kind }); hud(now, g);
}
const s2v = (v, flat, mid, root) => { const d = [root[0] - mid[0], root[1] - mid[1]], l = Math.hypot(...d) || 1; return fly.toVideo(v, [mid[0] + d[0] / l * 5, mid[1] + d[1] / l * 5]); };

// ── 등급과 보상 젓가락 ── from: 60초에 이 마릿수부터. 젓가락은 겉모습만 다르고 판정은 모두 같다. 등급 이름은 여기만 고치면 모든 화면에 반영된다.
const RANKS = [
  { name: '손으로 먹어', from: 0, line: '아직은 파리가 더 빠릅니다.', stick: '꺾은 나뭇가지' },
  { name: '콩알줍기 도사', from: 5, line: '콩알은 집을 솜씨입니다.', stick: '옻칠 젓가락' },
  { name: '쌀알줍기 도사', from: 10, line: '쌀알도 집을 솜씨입니다.', stick: '은 젓가락' },
  { name: '젓가락 도사', from: 15, line: '난 젓가락 도사!', stick: '황금 젓가락' },
];
const ga = w => w + ((w.charCodeAt(w.length - 1) - 44032) % 28 ? '이' : '가');
const rankOf = got => RANKS.findLastIndex(r => got >= r.from);
const KEY = 'chopstick-fly', keep = { rank: 0, stick: 0, best: 0 };
const art = i => `img/stick${i}.webp`, num = v => Number.isInteger(v) ? Math.max(0, Math.min(3, v)) : 0;
/** 얻은 젓가락과 최고 기록은 이 폰의 브라우저에만 둔다. 저장을 막아 둔 브라우저에서는 이번 방문 동안만 남는다. */
function recall() { try { const d = JSON.parse(localStorage.getItem(KEY)) || {}; keep.rank = num(d.rank); keep.stick = Math.min(num(d.stick), keep.rank); keep.best = Number.isInteger(d.best) ? Math.max(0, Math.min(999, d.best)) : 0; } catch {} shelf(); }
function store() { try { localStorage.setItem(KEY, JSON.stringify(keep)); } catch {} }
function shelf() {
  $('best').textContent = keep.best ? `최고 기록 ${keep.best}마리` : '';
  $('mine').src = art(keep.stick);
  if (!$('sticks').children.length) $('sticks').replaceChildren(...[...RANKS.keys()].reverse().map(i => { const make = (tag, text) => Object.assign(document.createElement(tag), { textContent: text }), b = document.createElement('button'), m = Object.assign(document.createElement('img'), { src: art(i), alt: '', width: 1000, height: 186 }); b.id = 'stick' + i; b.setAttribute('role', 'radio'); b.append(m, make('b', RANKS[i].name), make('em', ''), make('span', i ? `${RANKS[i].from}마리부터 ${RANKS[i].stick}` : `처음부터 ${RANKS[i].stick}`)); b.onclick = () => { if (i > keep.rank) return; keep.stick = i; shelf(); store(); }; return b; }));
  RANKS.forEach((_, i) => { const b = $('stick' + i), mine = i <= keep.rank; b.setAttribute('aria-checked', i === keep.stick); b.setAttribute('aria-disabled', !mine); b.children[2].textContent = i === keep.stick ? '쓰는 중' : mine ? '바꾸기' : ''; });
}
const page = id => { for (const k of ['home', 'rack', 'play', 'check']) $(k).hidden = k !== id; scrollTo(0, 0); };

// ── 집기 판정 ──
let mix = new Mix(), kind = 0, N, bornAt = 0, startAt = 0, endAt = 0, over = false, test = null;
function rules(now, g, flat, v, mid, root, dir, s) {
  reach.see(now, fly, mid, root); reachLeaf.see(now, { pos: fall.pos, state: fall.state === 'fall' ? 'fly' : '' }, mid, root);
  if (!g.shut) wasOpen = now; const snap = g.shut && !prevShut && now - wasOpen < 400, letGo = !g.shut && prevShut; prevShut = g.shut;
  if (over) return;
  if (snap) {
    N.snaps++; const best = reach.best; if (mode === 'test') { test?.snap(now); snd.click(true); return; }
    const leaf = reachLeaf.best / fall.width; if (fall.state === 'fall' && leaf < 1 && leaf < best / reach.width(fly)) return pluck(now);
    if (best < reach.width(fly)) { N.got++; N.kinds[kind]++; N.when.push(Math.round((now - startAt) / 100) / 10); if (fly.air = fly.state === 'fly') N.air++; fly.catch_(now, g.z); N.zoom.push(Math.round(fly.zoom * 100) / 100); snd.click(true); snd.got(); navigator.vibrate?.(25); $('n').textContent = N.got; $('score').classList.remove('hit'); void $('score').offsetWidth; $('score').classList.add('hit'); const up = rankOf(N.got); note(up > rankOf(N.got - 1) ? `${ga(RANKS[up].name)} 되었습니다!` : fly.air ? '날아가는 파리를 잡았습니다!' : '잡았습니다. 손가락을 벌리면 놓습니다.', 1500); }
    else { snd.click(false); if (reachLeaf.best < 90) fall.puff(dir); if (best < 110) { N.near++; fly.startle(v, s.M, now); note('아깝습니다. 파리가 도망갔습니다.', 1100); } }
  }
  if (fall.state === 'held' && now - fall.since > 450 && (letGo || !g.shut || now - fall.since > 1500)) fall.drop(now);
  if (fly.state === 'held' && now - fly.since > 450 && (letGo || !g.shut || now - fly.since > 2600)) { fly.drop(now); bornAt = now + 900; }
}
/** 꽃잎이나 은행잎을 집었다: 시간이 늘어난다. */
function pluck(now) {
  const add = fall.catch_(now); endAt += add * 1000; N.more = fall.more; snd.click(true); snd.bell(fall.kind); navigator.vibrate?.([18, 40, 18]); note(`${fall.L.name}을 집었습니다!`, 1200);
  const b = $('bonus'); b.textContent = `+${add}초`; b.classList.remove('pop'); void b.offsetWidth; b.classList.add('pop');
}
/** 집기 인식 재기: 벌리기와 집기를 번갈아 안내하고, 집기 안내 때 알아봤는지, 벌리기 안내 때 잘못 알아봤는지 센다. */
class Test {
  constructor(now) { this.i = -1; this.ok = 0; this.wrong = 0; this.ms = []; this.phase = 'ready'; this.at = now + 1200; }
  snap(now) { if (this.phase === 'pinch' && !this.hit) { this.hit = true; this.ok++; this.ms.push(Math.round(now - this.t0)); $('n').textContent = this.ok; } else if (this.phase === 'open' && now - this.t0 > 500) this.wrong++; }
  step(now, handy) {
    if (this.phase === 'ready' && !handy) { this.at = now + 900; return say('엄지와 검지가 보이게 손을 비춰 주세요'); }
    if (now >= this.at) { if (this.phase === 'pinch' && this.i === 9) return finish(); if (this.phase !== 'open') { this.phase = 'open'; this.at = now + 1300 + Math.random() * 500; } else { this.phase = 'pinch'; this.i++; this.hit = false; this.at = now + 1500; } this.t0 = now; }
    if (this.phase === 'open') say('벌리세요', 'big open'); else if (this.phase === 'pinch') say(this.hit ? '알아봤습니다' : '집으세요!', 'big'); $('clock').textContent = `${Math.max(0, this.i + 1)}/10`;
  }
}
let noteUntil = 0; const note = (t, ms) => { say(t); noteUntil = performance.now() + ms; };
function hud(now, g) {
  const handy = now - seen < 500; if (over) return; if (mode === 'test') { test.step(now, handy); return; }
  if (!startAt) { if (handy) { startAt = now; fly.rebase(drift.M); endAt = now + 60000; fall.begin(now); note('파리에 젓가락 끝을 대고 집으세요.', 2200); bornAt = now + 500; } else { bornAt = now + 1e5; say(now - tally.from > 12000 ? '손을 찾지 못하고 있습니다. 밝은 곳에서 손을 크게 비춰 주세요. 계속 안 되면 내 젓가락 화면의 손 인식 점검을 열어 주세요.' : '엄지와 검지가 보이게 손을 비춰 주세요'); return; } }
  const left = Math.max(0, Math.ceil((endAt - now) / 1000)); if ($('clock').textContent !== String(left)) { $('clock').textContent = left; $('clock').className = left <= 10 ? 'last' : ''; } if (!left) return finish();
  if (now > noteUntil) say(handy ? fly.lost && fly.state === 'fly' && now - fly.born > 3000 && now - fly.born < 6500 ? '앉을 곳이 없습니다. 물건을 비춰 보세요.' : fly.zoom < .5 && fly.state === 'sit' ? '멀어서 작게 보입니다. 다가가면 잡기 쉽습니다.' : '' : now - seen > 1200 ? '손이 보이지 않습니다. 손을 화면 안에 비춰 주세요.' : '');
}
const median = a => a.length ? [...a].sort((x, y) => x - y)[a.length >> 1] : null;
function finish() {
  over = true; say(''); let best = ''; { const sec = (performance.now() - tally.from) / 1000; pace.last = `그리기 초당 ${(drawn / sec).toFixed(0)}장, 손 인식 초당 ${(tally.asked / sec).toFixed(1)}번, 지연 ${Math.round(lagMs)}ms, 화면 ${stage.width}x${stage.height}, 손 놓침 ${tally.lost}번, 튐 ${follow.jumps - tally.jumps}번, 젓가락 사라짐 ${tally.gone}번`; }
  if (mode === 'test') { $('verdict').textContent = `10번 중 ${test.ok}번 알아봤습니다`; $('detail').textContent = `집지 않았는데 집기로 본 횟수: ${test.wrong}번${test.ms.length ? `\n안내 후 알아보기까지: ${(median(test.ms) / 1000).toFixed(1)}초(가운데 값)` : ''}`; }
  else {
    const k = rankOf(N.got), top = k === RANKS.length - 1, won = k > keep.rank, next = RANKS[k + 1]; $('verdict').textContent = top ? RANKS[k].line : RANKS[k].name; $('result').classList.toggle('top', top);
    $('detail').textContent = `${N.got}마리를 잡았습니다. ${top ? '최고 등급입니다.' : `${RANKS[k].line}\n${next.from - N.got}마리 더 잡으면 ${next.name}입니다.`}`;
    $('tally').textContent = `집은 횟수 ${N.snaps}번, 아깝게 놓친 횟수 ${N.near}번${N.air ? `, 공중에서 잡은 파리 ${N.air}마리` : ''}${N.more ? `\n꽃잎과 은행잎 ${fall.got[0] + fall.got[1]}장으로 ${N.more}초 늘어남` : ''}`;
    $('ranks').replaceChildren(...RANKS.map(({ from, name }, i) => { const li = document.createElement('li'), b = document.createElement('b'); b.textContent = name; li.append(b, i ? `${from}마리부터` : `${RANKS[1].from - 1}마리까지`); if (i === k) li.setAttribute('aria-current', 'true'); return li; }));
    $('prize').hidden = !won; if (won) { $('prizeart').src = art(k); $('prizetext').textContent = `${RANKS[k].stick}을 얻었습니다. 다음 판부터 이걸 씁니다.`; keep.rank = keep.stick = k; }
    if (N.got > keep.best) { best = keep.best ? '최고 기록을 새로 세웠습니다.' : ''; keep.best = N.got; } else if (keep.best) best = `최고 기록 ${keep.best}마리`; shelf(); store(); if (best) $('tally').textContent = `${best}\n${$('tally').textContent}`;
    snd.rank(k);
  }
  $('ranks').hidden = $('tally').hidden = mode === 'test'; if (mode === 'test') $('prize').hidden = true, $('result').classList.remove('top');
  $('result').hidden = false; $('bottom').hidden = true; fly.state = 'away'; fall.state = 'away';
}

// ── 화면 전환 ──
recall();
const doors = () => [$('go'), $('test10'), $('tocheck')];
function reset(m) { mode = m; drawn = 0; Object.assign(tally, { asked: 0, found: 0, small: 0, lost: 0, gone: 0, jumps: follow.jumps, was: false, from: performance.now() }); view.kind = keep.stick; over = false; N = { got: 0, snaps: 0, near: 0, air: 0, when: [], zoom: [], far: [1, 1], kinds: [0, 0, 0], seen: [0, 0, 0], more: 0 }; fall.clear(); $('bonus').className = ''; mix = new Mix(); startAt = 0; bornAt = 1e15; noteUntil = 0; wasOpen = 0; prevShut = false; reach.clear(); fly.state = 'away'; test = m === 'test' ? new Test(performance.now()) : null; $('n').textContent = 0; $('unit').textContent = m === 'test' ? '번 인식' : '마리'; $('clock').textContent = m === 'test' ? '0/10' : 60; $('clock').className = ''; $('result').hidden = true; $('bottom').hidden = false;  }
async function start(m) {
  $('status').textContent = ''; snd.open(); doors().forEach(b => b.disabled = true);
  try {
    $('what').textContent = '카메라를 켜는 중'; $('load').hidden = false; $('bar').style.width = '15%'; await openCamera();
    $('what').textContent = '손 인식기를 받는 중'; $('bar').style.width = '20%'; await loadHands();
    page(m === 'check' ? 'check' : 'play'); framed = performance.now(); Object.assign(tally, { asked: 0, found: 0, small: 0, lost: 0, gone: 0, jumps: follow.jumps, was: false, last: null, from: framed }); if (way?.speed?.[way.way] > 60) { pace.lite = true; lagMs = Math.max(lagMs, way.speed[way.way] * 1.5 + 30); } if (pace.lite) await shrink(); view ||= new View(stage, pace.lite); if (pace.lite) view.most = Math.min(view.most, 720); last = drawn = pace.slow = pace.hands = 0; pace.draw = 33; view.clear(); follow.clear(); view.kind = keep.stick; queued = null; stamps.clear(); grip.reset(); drift.reset(); perch.clear(); shown = null; seen = 0; alpha = 0; busy = false; reset(m); running = true; next(); requestAnimationFrame(frame); navigator.wakeLock?.request('screen').then(l => lock = l, () => {});
  } catch (e) { stream?.getTracks().forEach(t => t.stop()); page('home'); $('status').textContent = cameraHelp(e) || '시작하지 못했습니다. 인터넷 연결을 확인하고 다시 눌러 주세요. (' + (e.message || e) + ')'; }
  $('load').hidden = true; doors().forEach(b => b.disabled = false);
}
function home() { running = false; stream?.getTracks().forEach(t => t.stop()); lock?.release?.(); snd.fly(); page('home'); }
/** 앱 안 브라우저, 지원하지 않는 브라우저, 컴퓨터에서 열었으면 먼저 알려 준다. */
function enter(m) {
  const o = obstacle(); if (!o || o.seen) return start(m); $('waytitle').textContent = o.title; $('waytext').textContent = o.text; $('outside').hidden = !o.outside; $('anyway').hidden = !o.anyway; $('copy').textContent = '주소 복사'; $('way').hidden = false; $('waytitle').focus();
  $('outside').onclick = () => openOutside(); $('anyway').onclick = () => { $('way').hidden = true; o.seen = true; start(m); };
}
$('copy').onclick = async () => { $('copy').textContent = await copyAddress() ? '복사했습니다' : '주소창의 주소를 복사해 주세요'; }; $('wayback').onclick = () => { $('way').hidden = true; };
$('go').onclick = () => enter('play'); $('mysticks').onclick = $('mine').onclick = () => page('rack'); $('cover').onclick = () => page('home'); $('test10').onclick = () => enter('test'); $('tocheck').onclick = () => enter('check'); $('checkend').onclick = home; $('stop').onclick = $('back').onclick = home; $('again').onclick = () => reset(mode);
$('mute').onclick = () => { snd.mute(!snd.on); $('mute').textContent = snd.on ? '소리 끄기' : '소리 켜기'; $('mute').setAttribute('aria-pressed', !snd.on); };
// 다른 앱에 다녀온 동안에는 시간이 흐르지 않는다
let left_ = 0;
document.addEventListener('visibilitychange', () => { snd.rest(document.hidden); const now = performance.now(); if (document.hidden) left_ = now; else if (left_ && running) { const d = now - left_; if (startAt && !over) { startAt += d; endAt += d; if (fly.state !== 'away') fly.state = 'away'; bornAt = now + 900; if (fall.state === 'away') fall.at += d; else fall.rest(now); } if (test) { test.at += d; if (test.t0) test.t0 += d; } left_ = 0; } });
stage.addEventListener('webglcontextlost', e => { e.preventDefault(); view = null; home(); $('status').textContent = '화면 그리기가 끊겼습니다. 다시 시작해 주세요.'; });
