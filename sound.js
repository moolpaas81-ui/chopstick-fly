// 파리 소리는 실제 파리 녹음이고(출처는 credits.txt), 젓가락 소리와 결과 소리는 그 자리에서 만들어 낸다.
const LOOP = [.1, 2.58696]; // 녹음에서 이음매 없이 도는 구간(초)
const rnd = (a, b) => a + Math.random() * (b - a);
export class Sound {
  constructor() { this.on = true; this.file = fetch('snd/fly.mp3').then(r => r.ok ? r.arrayBuffer() : null).catch(() => null); }
  open() {
    if (this.a) { this.a.resume(); return; } const A = window.AudioContext || window.webkitAudioContext; if (!A) return; const a = this.a = new A(); this.out = a.createGain(); this.out.gain.value = this.on ? .8 : 0; this.out.connect(a.destination);
    this.buzz = a.createGain(); this.buzz.gain.value = 0; this.air = a.createBiquadFilter(); this.air.type = 'lowpass'; this.air.frequency.value = 6000; this.air.Q.value = .3; this.pan = a.createStereoPanner?.() || a.createGain(); this.air.connect(this.buzz); this.buzz.connect(this.pan); this.pan.connect(this.out);
    this.file.then(d => d && a.decodeAudioData(d)).then(b => { this.rec = b; }).catch(() => {});
    const n = a.createBuffer(1, a.sampleRate * .3, a.sampleRate), d = n.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; this.noise = n;
  }
  mute(on) { this.on = on; if (this.a) this.out.gain.setTargetAtTime(on ? .8 : 0, this.a.currentTime, .02); }
  rest(hide) { if (this.a) hide ? this.a.suspend() : this.a.resume(); }
  /** 날아오를 때마다 녹음의 다른 곳에서 시작해 같은 소리가 되풀이되지 않게 한다. */
  wake() { const o = this.wings = this.a.createBufferSource(); o.buffer = this.rec; o.loop = true; [o.loopStart, o.loopEnd] = LOOP; o.playbackRate.value = .82; o.connect(this.air); o.start(0, rnd(...LOOP)); }
  sleep(t) { this.wings?.stop(t + .4); this.wings = null; }
  /** 파리의 날갯소리. kind: 파리 종류, side: 왼쪽 -1 ~ 오른쪽 1, zoom: 가까운 정도. 앉으면 멎고, 집히면 끊어졌다 이어지며 발버둥 친다. */
  fly({ state, wing = 0, speed = 0, side = 0, zoom = 1, kind = 0 } = {}) {
    const a = this.a, t = a?.currentTime; if (!a || !this.rec || Math.abs(t - (this.last ?? -1)) < .03) return; this.last = t;
    const held = state === 'held', air = state === 'fly' || state === 'flee'; if (!held) this.fight = 0;
    if (!(air && wing > .3) && !held) { if (this.wings) { this.buzz.gain.setTargetAtTime(0, t, .04); this.wings.playbackRate.setTargetAtTime(.7, t, .06); this.sleep(t); } return; }
    if (!this.wings) this.wake(); const near = Math.max(.4, Math.min(1.7, zoom)), out = Math.max(0, Math.abs(side) - 1); let v = (.3 + Math.min(.2, speed / 2600)) * near ** 1.2 * Math.exp(-out * 5), rate = [.92, 1.02, 1.12][kind] + Math.min(.14, speed / 5000);
    if (held) { // 처음에는 세차게, 갈수록 뜸하게
      if (!this.fight) { this.fight = t; this.beat = t + .3; this.loud = 1; } const tired = Math.min(1, (t - this.fight) / 3);
      if (t > this.beat) { this.loud = this.loud ? 0 : rnd(.65, 1); this.beat = t + (this.loud ? rnd(.07, .3 - .12 * tired) : rnd(.04, .12 + .4 * tired)); this.strain = rnd(1.18, 1.42); }
      v = .5 * this.loud; rate = this.strain || 1.35; }
    this.buzz.gain.setTargetAtTime(v, t, held ? .012 : .04); this.wings.playbackRate.setTargetAtTime(rate, t, held ? .025 : .07); this.air.frequency.setTargetAtTime(held ? 9000 : 3200 + 3600 * near, t, .08); this.pan.pan?.setTargetAtTime(Math.max(-.8, Math.min(.8, side * .8)), t, .05);
  }
  click(strong) { const a = this.a; if (!a) return; const t = a.currentTime; for (const [hz, v, s] of strong ? [[1850, .5, .035], [920, .4, .06], [2900, .2, .02]] : [[2100, .26, .025], [1150, .16, .035]]) { const o = a.createOscillator(), g = a.createGain(); o.frequency.setValueAtTime(hz, t); o.frequency.exponentialRampToValueAtTime(hz * .82, t + s * 2); g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(.001, t + s * 3); o.connect(g); g.connect(this.out); o.start(t); o.stop(t + s * 3.2); }
    const b = a.createBufferSource(), f = a.createBiquadFilter(), g = a.createGain(); b.buffer = this.noise; f.type = 'bandpass'; f.frequency.value = 2600; f.Q.value = 1.2; g.gain.setValueAtTime(strong ? .4 : .18, t); g.gain.exponentialRampToValueAtTime(.001, t + .04); b.connect(f); f.connect(g); g.connect(this.out); b.start(t); b.stop(t + .05); }
  got() { const a = this.a; if (!a) return; const t = a.currentTime + .05; [587, 880].forEach((hz, i) => { const o = a.createOscillator(), g = a.createGain(); o.type = 'triangle'; o.frequency.value = hz; g.gain.setValueAtTime(0, t + i * .08); g.gain.linearRampToValueAtTime(.22, t + i * .08 + .01); g.gain.exponentialRampToValueAtTime(.001, t + i * .08 + .4); o.connect(g); g.connect(this.out); o.start(t + i * .08); o.stop(t + i * .08 + .42); }); }
  /** 꽃잎(0)이나 은행잎(1)을 집었을 때: 맑은 방울 소리 */
  bell(k) { const a = this.a; if (!a) return; const t = a.currentTime + .04; (k ? [784, 1047, 1319, 1568] : [1047, 1319, 1568]).forEach((hz, i) => { for (const [m, v, len] of [[1, .16, .9], [2.76, .05, .35]]) { const o = a.createOscillator(), g = a.createGain(), at = t + i * .075; o.frequency.value = hz * m; g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(v, at + .006); g.gain.exponentialRampToValueAtTime(.0008, at + len); o.connect(g); g.connect(this.out); o.start(at); o.stop(at + len + .02); } }); }
  /** 결과 소리. 등급이 높을수록 음이 많고, 최고 등급은 징을 울린다. */
  rank(k) { const a = this.a; if (!a) return; const t = a.currentTime + .1, ring = (hz, at, v, len, type) => { const o = a.createOscillator(), g = a.createGain(); o.type = type; o.frequency.setValueAtTime(hz * 1.02, at); o.frequency.exponentialRampToValueAtTime(hz, at + .12); g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(v, at + .012); g.gain.exponentialRampToValueAtTime(.001, at + len); o.connect(g); g.connect(this.out); o.start(at); o.stop(at + len + .05); };
    [392, 440, 587, 784].slice(0, k + 1).forEach((hz, i) => ring(hz, t + i * .13, .2, .5, 'triangle')); if (k === 3) for (const [m, v, len] of [[1, .4, 2.8], [1.52, .22, 2.2], [2.41, .16, 1.6], [3.17, .1, 1.1], [4.6, .06, .7]]) ring(98 * m, t + .55, v, len, 'sine'); }
}
