// 손 인식은 화면을 멈추게 하므로 별도 작업자에서 돌린다.
// MediaPipe는 성능과 사용 통계를 구글에 보낸다. 이 게임은 그것을 보내지 않는다.
const get = self.fetch.bind(self);
self.fetch = (what, how) => new URL(what?.url ?? what, self.location.href).host === 'odml.pa.googleapis.com' ? Promise.resolve(new Response('')) : get(what, how);
importScripts('lib/vision_bundle.js');
let rec, delegate, got = 0;
const TOTAL = 9627425; // 받을 양(바이트)
/** 미리 압축해 둔 파일을 받아 푼다. 받은 만큼 알려 준다. */
async function grab(url) {
  const res = await fetch(url); if (!res.ok) throw new Error('파일을 받지 못했습니다 (' + res.status + ')');
  const parts = [], from = res.body.getReader(); for (;;) { const { done, value } = await from.read(); if (done) break; parts.push(value); got += value.length; postMessage({ type: 'load', part: Math.min(1, got / TOTAL) }); }
  const blob = new Blob(parts), head = new Uint8Array(await blob.slice(0, 2).arrayBuffer());
  return head[0] === 0x1f && head[1] === 0x8b ? new Response(blob.stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer() : blob.arrayBuffer(); // 서버가 이미 풀어서 준 경우도 있다
}
async function init() {
  const base = new URL('lib/', self.location.href).href;
  const [wasm, task] = await Promise.all([grab(base + 'vision_wasm_internal.wasm.gz'), grab(base + 'hand_landmarker.task.gz')]), model = new Uint8Array(task);
  const files = { wasmLoaderPath: base + 'vision_wasm_internal.js', wasmBinaryPath: URL.createObjectURL(new Blob([wasm], { type: 'application/wasm' })) };
  for (delegate of ['GPU', 'CPU']) {
    try {
      rec = await Vision.HandLandmarker.createFromOptions(files, {
        baseOptions: { modelAssetBuffer: model.slice(), delegate }, canvas: new OffscreenCanvas(1, 1), runningMode: 'VIDEO', numHands: 1,
      });
      // 첫 실행이 느리므로 빈 화면으로 한 번 돌려 둔다.
      const c = new OffscreenCanvas(320, 240); c.getContext('2d').fillRect(0, 0, 320, 240);
      rec.detectForVideo(c, 1);
      return;
    } catch (e) { if (delegate === 'CPU') throw e; }
  }
}
const ready = init().then(() => postMessage({ type: 'ready', delegate }), e => postMessage({ type: 'error', message: String(e?.message || e) }));
onmessage = async ({ data }) => {
  await ready;
  const t0 = performance.now();
  try {
    const o = rec.detectForVideo(data.frame, data.t);
    postMessage({ type: 'result', t: data.t, ms: performance.now() - t0, points: o.landmarks[0] || null, world: o.worldLandmarks[0] || null });
  } catch (e) { postMessage({ type: 'result', t: data.t, ms: performance.now() - t0, points: null, world: null, failed: String(e) }); }
};
