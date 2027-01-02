// The view goes to its framing once and stays calm. node tests/camera.test.js
const path = '../public/sable/';
require(path + 'roster.js'); require(path + 'keys.js'); require(path + 'sim.js'); require(path + 'cam.js'); require(path + 'juice.js');
const { UD: U, UDC: C, UDJ: J } = globalThis, assert = require('assert');

// 1. a screen opening (Play online, Fight a bot) grows to its size once: no bounce past it and back
{
  const el = { style: { transform: '' }, isConnected: true };
  const size = () => el.style.transform ? parseFloat(el.style.transform.slice(6)) : 1;
  J.enter(el);
  const seen = [size()];
  for (let i = 0; i < 180; i++) { J.stepUI ? J.stepUI() : J.tick(null); seen.push(size()); }
  assert(seen[0] < 1, 'shows at full size before shrinking');
  for (let i = 1; i < seen.length; i++) assert(seen[i] >= seen[i - 1] - 1e-4 || seen[i] === 1, `screen size turned back: ${seen[i - 1]} to ${seen[i]}`);
  assert(Math.max(...seen) <= 1.0005, 'screen overshot to ' + Math.max(...seen));
  assert.strictEqual(seen[seen.length - 1], 1);
  console.log('ok  a screen settles once, no overshoot');
}

// 2. the match camera starts on its framing and doesn't pump during play
for (const [W, H] of [[1456, 829], [844, 390]]) for (const count of [2, 4]) {
  let turns = 0, secs = 0, out = 0, frames = 0;
  for (let m = 0; m < 8; m++) {
    const ids = Array.from({ length: count }, (_, i) => U.CHAR_IDS[(m * 3 + i * 3) % U.CHAR_IDS.length]);
    const s = U.newGame(ids, { seed: 100 + m, map: U.MAP_IDS[m % U.MAP_IDS.length], stocks: 3 }), mem = ids.map(() => ({}));
    const cam = C.make(); C.step(cam, null, W, H, 0); C.step(cam, s, W, H, 1 / 60);
    assert.strictEqual(cam.z, C.frameFor(s, W, H).z, 'a match must open on its framing');
    let dir = 0, mark = cam.z, last = -999;
    for (let t = 0; t < 60 * 90 && s.phase !== 'end'; t++) {
      U.step(s, s.p.map((p, i) => U.botInput(s, i, mem[i]))); C.step(cam, s, W, H, 1 / 60);
      const d = cam.z - mark;
      if (Math.abs(d) > 0.03 * mark) { const sg = Math.sign(d); if (dir && sg !== dir) { if (t - last < 60) turns++; last = t; } dir = sg; mark = cam.z; } else if (dir && d * dir > 0) mark = cam.z;
      for (const p of s.p) if (!p.respawn && p.stocks > 0) { frames++; const x = (p.x - cam.x) * cam.z + W / 2, y = (p.y - cam.y) * cam.z + H / 2; if (x < 0 || x > W || y < 0 || y > H + 20) out++; }
      secs += 1 / 60;
    }
  }
  const rate = turns / secs * 60, off = out / frames * 100;
  console.log(`ok  ${W}x${H} ${count} fighters: ${rate.toFixed(1)} quick zoom turns a minute, fighters off screen ${off.toFixed(2)}%`);
  assert(rate < 3, 'camera pumps');
  assert(off < 3, 'fighters leave the screen');
}

// 3. the same motion at 60 and 120 frames a second
{
  const s = U.newGame(['juno', 'rook'], { seed: 1 }), zs = [];
  for (const hz of [60, 120]) {
    const cam = C.make(); C.step(cam, s, 1456, 829, 0);
    cam.z = cam.z1 = 1.2; cam.want = 0.8;
    const v = { ...s, p: s.p.map((p, i) => ({ ...p, x: i ? 700 : -700 })) };
    for (let i = 0; i < hz / 2; i++) C.step(cam, v, 1456, 829, 1 / hz);
    zs.push(cam.z);
  }
  assert(Math.abs(zs[0] - zs[1]) < 0.02, 'camera speed depends on the frame rate: ' + zs);
  console.log('ok  same camera speed at 60 and 120 Hz');
}
