// Headless check of the simulation: node tests/sable.test.js
require('../public/sable/roster.js'); require('../public/sable/sim.js');
const U = globalThis.UD, assert = require('assert');
const { CHARS, CHAR_IDS, MOVES, MOVE_IDS } = U;
const inp = (o) => Object.assign(U.emptyInput(), o);
function setup(cid, wpn, foe, gap, seed) {
  const s = U.newMatch(cid, foe || 'juno', 3, seed || 5); s.phase = 'fight'; s.spawnT = 1e9;
  const [a, b] = s.p; Object.assign(a, { x: -gap / 2, y: 0, ground: 0, face: 1, wpn }); Object.assign(b, { x: gap / 2, y: 0, ground: 0, face: -1 });
  return s;
}
const press = { n: { hp: true }, s: { hp: true, mx: 1 }, d: { hp: true, my: 1 } };
let fired = 0, connected = 0; const prints = new Map(), traces = new Map(), dead = [];
for (const cid of CHAR_IDS) for (const w of CHARS[cid].weapons) for (const d of 'nsd') {
  const id = [cid, w, d].join('.'), m = MOVES[id];
  const s = setup(cid, w, 'juno', 900);
  s.p[0].x = -200;
  U.step(s, [inp(press[d]), inp()]);
  assert.strictEqual(s.p[0].act, id, 'did not start ' + id);
  const trace = []; let n = 0;
  while ((s.p[0].act === id || s.shots.length) && n < 400) {
    U.step(s, [inp(), inp()]); n++;
    const p = s.p[0];
    trace.push([Math.round(p.x + 200), Math.round(p.y), U.hitboxes(p).map(h => h.box.map((v, i) => Math.round(i % 2 ? v : v + 200))), s.shots.map(h => U.shotBox(h).map((v, i) => Math.round(i % 2 ? v : v + 200)))]);
    for (const v of [p.x, p.y, p.vx, p.vy]) assert(isFinite(v), 'NaN in ' + id);
  }
  assert(n < 400, 'never ends ' + id); assert.strictEqual(s.p[0].stocks, 3, 'self KO ' + id);
  fired++;
  const t = JSON.stringify(trace); assert(!traces.has(t), id + ' behaves exactly like ' + traces.get(t)); traces.set(t, id);
  // shape of the move ignoring its numbers for damage
  const fp = JSON.stringify([m.hits.map(h => [h.from, h.to, h.box]), m.mo, m.shots.map(x => [x.at, x.vx, x.vy, x.g, x.w, x.h, x.ret, x.home, x.rest, x.boom, x.bounce, x.slide, x.pull])]);
  assert(!prints.has(fp), 'same shape ' + id + ' / ' + prints.get(fp)); prints.set(fp, id);
  // can it actually hit somebody standing somewhere sensible?
  let best = 0;
  for (let gap = 50; gap <= 500; gap += 25) {
    const s2 = setup(cid, w, 'juno', gap); s2.p[0].x = -250; s2.p[1].x = -250 + gap;
    U.step(s2, [inp(press[d]), inp()]);
    for (let f = 0; f < 200; f++) U.step(s2, [inp(), inp()]);
    best = Math.max(best, s2.p[1].dmg);
  }
  if (best) connected++; else dead.push(id);
}
console.log(`signatures fired ${fired}, distinct traces ${traces.size}, can hit a standing foe ${connected}; never hit: ${dead.join(' ') || 'none'}`);

// every other move, from every fighter, ground and air
let others = 0;
for (const cid of CHAR_IDS) for (const id of MOVE_IDS) {
  const m = MOVES[id]; if (m.sig) continue;
  const s = setup(cid, '', 'gravel', 90); if (m.air) Object.assign(s.p[0], { y: -250, ground: -1 });
  s.p[0].act = id; s.p[0].af = 0;
  for (let f = 0; f < 120; f++) U.step(s, [inp(), inp()]);
  assert(isFinite(s.p[0].x + s.p[1].x)); others++;
}
console.log('other move runs ok', others);

// pickup, throw, drop, spawn, KO loses weapon
{
  const s = setup('juno', '', 'gravel', 600);
  s.items.push({ id: 99, x: s.p[0].x, y: -14, vx: 0, vy: 0, st: 'rest', owner: -1, t: 0, wait: 0 });
  U.step(s, [inp({ lp: true }), inp()]); assert.strictEqual(s.p[0].wpn, 'spear'); assert.strictEqual(s.items.length, 0);
  U.step(s, [inp({ tp: true }), inp()]); for (let f = 0; f < 80; f++) U.step(s, [inp(), inp()]);
  assert.strictEqual(s.p[0].wpn, ''); assert.strictEqual(s.items.length, 1); assert.strictEqual(s.items[0].st, 'rest');
  s.items[0].x = s.p[0].x; s.items[0].y = -14;
  U.step(s, [inp({ lp: true }), inp()]); assert.strictEqual(s.p[0].wpn, 'sword', 'alternates');
  for (let f = 0; f < 30; f++) U.step(s, [inp(), inp()]);
  U.step(s, [inp({ tp: true, my: 1 }), inp()]); for (let f = 0; f < 60; f++) U.step(s, [inp({ my: 0 }), inp()]);
  const t = setup('juno', 'spear', 'gravel', 250); U.step(t, [inp({ tp: true }), inp()]); for (let f = 0; f < 60; f++) U.step(t, [inp(), inp()]);
  assert(t.p[1].dmg > 0, 'throw hits');
  const k = setup('juno', 'spear', 'gravel', 300); k.p[0].x = 1300; k.p[0].ground = -1; U.step(k, [inp(), inp()]); assert.strictEqual(k.p[0].wpn, '');
  const sp = U.newMatch('pip', 'moth', 3, 7); let max = 0; for (let f = 0; f < 3000; f++) { U.step(sp, [inp(), inp()]); max = Math.max(max, sp.items.length); }
  assert.strictEqual(max, 3, 'items cap'); console.log('pickup / throw / drop / spawn / KO ok');
}

// hit pause: a fixed frame count, longer for stronger hits, longest on the KO blow, and it really freezes both
{
  const hit = (dmg) => { const s = setup('gravel', 'maul', 'juno', 100); s.p[1].dmg = dmg; U.step(s, [inp(press.s), inp()]);
    for (let f = 0; f < 80 && !s.p[1].hitlag; f++) U.step(s, [inp(), inp()]);
    const e = s.ev.filter(e => e.t === 'hit').pop(), lag = s.p[1].hitlag, at = [s.p[1].x, s.p[1].y];
    for (let f = 0; f < lag; f++) { U.step(s, [inp(), inp()]); assert.deepStrictEqual([s.p[1].x, s.p[1].y], at, 'moved during hit pause'); }
    U.step(s, [inp(), inp()]); assert(s.p[1].x !== at[0], 'still frozen'); return { lag, ko: !!(e.d & 8), v: e.a }; };
  const low = hit(0), high = hit(250);
  assert(!low.ko && high.ko, 'KO flag'); assert(low.lag >= 3 && high.lag > low.lag && high.lag === 12 && low.lag <= 5, JSON.stringify([low, high]));
  const s = setup('gravel', 'maul', 'juno', 100); s.p[1].dmg = 250; U.step(s, [inp(press.s), inp()]); for (let f = 0; f < 200; f++) U.step(s, [inp(), inp()]); assert.strictEqual(s.p[1].stocks, 2, 'flagged KO happens');
  console.log('hit pause ok, frames', low.lag, 'to', high.lag);
}

// determinism, and snapshot round trip
function mulberry(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function run(c0, c1, seed) {
  const s = U.newMatch(c0, c1, 3, seed), mem = [{ rng: mulberry(seed + 1) }, { rng: mulberry(seed + 2) }], log = []; let big = 0;
  for (let f = 0; f < 5000 && s.phase !== 'end'; f++) {
    U.step(s, [U.botInput(s, 0, mem[0]), U.botInput(s, 1, mem[1])]);
    if (f % 10 === 0) { const snap = JSON.stringify(U.pack(s)); big = Math.max(big, snap.length); log.push(snap); const v = U.unpack(JSON.parse(snap)); v.p.forEach(p => U.hitboxes(p)); v.shots.forEach(U.shotBox); }
  }
  return { log: log.join(), big, state: JSON.stringify(s) };
}
let biggest = 0;
for (let i = 0; i < 10; i++) { const a = run(CHAR_IDS[i], CHAR_IDS[(i + 3) % 10], 100 + i), b = run(CHAR_IDS[i], CHAR_IDS[(i + 3) % 10], 100 + i); assert.strictEqual(a.state, b.state); assert.strictEqual(a.log, b.log); biggest = Math.max(biggest, a.big); }
console.log('deterministic over 10 matchups; largest snapshot', biggest, 'bytes');

{ // practice range: a knockout costs no life, the match never ends, and the dummy is back quickly
  const s = U.newMatch('rook', 'gravel', 3, 5); Object.assign(s, { practice: true, phase: 'fight', spawnT: 1e9 });
  for (let n = 0; n < 6; n++) {
    s.p[1].x = 2000; let f = 0;
    U.step(s, [U.emptyInput(), U.emptyInput()]);
    assert.ok(s.p[1].respawn > 0, 'dummy knocked out');
    while (s.p[1].respawn && f++ < 60) U.step(s, [U.emptyInput(), U.emptyInput()]);
    assert.ok(f <= 36, 'dummy back quickly');
    assert.strictEqual(s.p[1].stocks, 3); assert.strictEqual(s.phase, 'fight'); assert.strictEqual(s.p[1].dmg, 0);
  }
  console.log('practice range ok');
}

{ // being hit is short and cannot be strung together
  const r = require('./lockout.js')(U);
  for (const l in r.levels) {
    const L = r.levels[l];
    assert(L.single <= 40 && L.repeat <= 40, 'locked too long at ' + l + '%: ' + JSON.stringify(L));
    if (+l <= 80) assert.deepStrictEqual(L.traps, [], 'a dodging defender is trapped at ' + l + '%');
    console.log('lockout at ' + l + '%: one use ' + L.single + ' frames, repeated ' + L.repeat + ' frames, traps ' + L.traps.length);
  }
}

const air = (cid, wpn) => { const s = setup(cid, wpn, 'juno', 1600); const p = s.p[0]; Object.assign(p, { x: 0, y: -420, ground: -1, vx: 4, vy: 3 }); return s; };
{ // gravity cancel: a dodge with no direction, then any ground light or signature, for every fighter and weapon
  let n = 0;
  for (const cid of CHAR_IDS) for (const wpn of [''].concat(CHARS[cid].weapons)) {
    const w = wpn || 'fists';
    const list = [[{ lp: true }, w + '.jab'], [{ lp: true, mx: 1 }, w + '.sLt'], [{ lp: true, my: -1 }, w + '.uLt'], [{ lp: true, my: 1 }, w + '.dLt']];
    if (wpn) for (const d of 'nsd') list.push([press[d], [cid, wpn, d].join('.')]); else list.push([press.n, 'sHv'], [press.d, 'dHv']);
    for (const [keys, id] of list) {
      const s = air(cid, wpn), p = s.p[0];
      U.step(s, [inp({ dp: true }), inp()]); assert.strictEqual(p.act, 'hover'); assert(p.inv > 0);
      U.step(s, [inp(), inp()]); U.step(s, [inp(), inp()]);
      const y = p.y; assert(Math.abs(p.vy) < 1, 'hover does not hang');
      U.step(s, [inp(keys), inp()]);
      assert.strictEqual(p.act, id, `gravity cancel ${cid} ${w}: wanted ${id}, got ${p.act}`);
      assert.strictEqual(p.inv, 0, 'attacking ends the protection');
      const m = MOVES[id], fr = U.frames(m, CHARS[cid]);
      if (!m.mo.some(o => o.vy !== undefined)) { for (let f = 0; f < fr.s; f++) U.step(s, [inp(), inp()]); assert(Math.abs(p.y - y) < 4, id + ' fell during a gravity cancel: ' + (p.y - y)); }
      let f = 0; while (p.act === id && f++ < 300) U.step(s, [inp(), inp()]); assert(f < 300, id + ' never ends');
      assert(p.dodgeCd > CHARS[cid].dodgeCd - 60 || p.ground >= 0, 'dodge came back too fast');
      n++;
    }
  }
  console.log('gravity cancel moves ok', n);
}
{ // a directional air dodge is still a movement dodge, and no ground move comes out of it
  const s = air('rook', 'sword'), p = s.p[0];
  U.step(s, [inp({ dp: true, mx: 1 }), inp()]); U.step(s, [inp(), inp()]); U.step(s, [inp({ lp: true }), inp()]);
  assert.strictEqual(p.act, 'adodge');
}
{ // up + Heavy is always the recovery, and it climbs: on the ground, in the air, and out of a gravity cancel
  for (const cid of CHAR_IDS) for (const wpn of [''].concat(CHARS[cid].weapons)) for (const where of ['ground', 'air', 'cancel']) for (const mx of [0, 1]) {
    const s = where === 'ground' ? setup(cid, wpn, 'juno', 1600) : air(cid, wpn), p = s.p[0];
    if (where === 'ground') p.x = 0;
    if (where === 'cancel') { U.step(s, [inp({ dp: true }), inp()]); U.step(s, [inp(), inp()]); U.step(s, [inp(), inp()]); }
    const y = p.y;
    U.step(s, [inp({ hp: true, my: -1, mx }), inp()]);
    assert.strictEqual(p.act, 'rec', `${cid} ${wpn} ${where}`);
    let top = y; for (let f = 0; f < 60; f++) { U.step(s, [inp({ my: -1 }), inp()]); top = Math.min(top, p.y); }
    assert(y - top > 120, `${cid} ${where} recovery only rose ${y - top}`);
  }
  console.log('up + Heavy recovers from the ground, the air and a gravity cancel');
}
{ // the gravity cancel makes no endless combo: nobody is ever held past the cap in real bot matches that use it
  let worst = 0, cancels = 0;
  for (let g = 0; g < 30; g++) {
    let k = g * 7 + 1; const rng = () => (k = (k * 16807) % 2147483647) / 2147483647;
    const s = U.newMatch(CHAR_IDS[g % 10], CHAR_IDS[(g * 3 + 1) % 10], 3, g + 1), mem = [{ rng }, { rng }], run = [0, 0], was = ['', ''];
    for (let f = 0; f < 60 * 200 && s.phase !== 'end'; f++) {
      U.step(s, [U.botInput(s, 0, mem[0]), U.botInput(s, 1, mem[1])]);
      s.p.forEach((p, i) => { run[i] = (p.hitlag > 0 && p.act === 'hurt') || p.act === 'hurt' ? run[i] + 1 : 0; worst = Math.max(worst, run[i]); if (p.gc && !was[i]) cancels++; was[i] = p.gc; });
    }
  }
  assert(cancels > 20, 'bot never used the gravity cancel: ' + cancels); assert(worst <= 40, 'held for ' + worst);
  console.log('bot matches:', cancels, 'gravity cancels, longest time held', worst, 'frames');
}

{ // a knockout takes 1.5 to 2 seconds, and the winner keeps control through it
  const s = setup('rook', 'sword', 'juno', 200); s.p[1].x = 3000; U.step(s, [inp(), inp()]);
  const wait = s.p[1].respawn; assert(wait >= 90 && wait <= 120, 'respawn wait ' + wait);
  const x = s.p[0].x; for (let f = 0; f < 30; f++) U.step(s, [inp({ mx: 1 }), inp()]); assert(s.p[0].x > x + 40, 'winner could not move');
  console.log('knockout wait', wait, 'frames');
}
