// Online play with simulated clients: one host and 1 to 3 guests over a pretend network with delay, jitter and loss.
// node tests/net.test.js [2|3|4|leave|host] [seed]        (no argument: all, seed 0)
// node tests/net.test.js sweep [from] [to]                  many seeded matches over every client count and link
// The same seed always gives the same run.
require('../public/sable/roster.js'); require('../public/sable/sim.js'); require('../public/sable/net.js');
const U = globalThis.UD, N = globalThis.UDN, assert = require('assert');
const STEP = 1000 / 60;
const rng = seed => () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };

function world(link, seed) {
  const R = rng(seed), queue = [], nodes = new Map(); let now = 1000, order = 0;
  function node(id, isHost) {
    const n = { id, isHost, mine: {}, seen: new Map(), up: true, bytes: 0 };
    n.ch = {
      set(o) {
        Object.assign(n.mine, o); if (!n.up) return;
        const wire = JSON.stringify(n.mine);
        for (const m of nodes.values()) {
          if (m === n || !m.up || m.isHost === n.isHost) continue; // a star: guests only talk to the host
          n.bytes += wire.length;
          if (R() < link.loss) continue;
          queue.push({ at: now + link.delay + R() * link.jitter, order: order++, from: n, to: m, wire });
        }
      },
      others() { return [...n.seen.values()].filter(x => now - x.at < 3000).map(x => ({ presence: x.p })); }
    };
    nodes.set(id, n); return n;
  }
  return { node, R, nodes, now: () => now,
    drop(n) { n.up = false; nodes.delete(n.id); for (const m of nodes.values()) m.seen.delete(n.id); },
    advance() {
      now += STEP;
      queue.sort((a, b) => a.at - b.at || a.order - b.order);
      while (queue.length && queue[0].at <= now) { const q = queue.shift(); if (q.to.up && q.from.up) q.to.seen.set(q.from.id, { p: JSON.parse(q.wire), at: now }); }
    } };
}

function client(w, id, pick, seed) {
  const n = w.node(id), g = N.makeGuest({ ch: n.ch, me: id, pick });
  return { id, n, g, mem: { rng: rng(seed) }, cnt: [0, 0, 0, 0, 0], view: null, kos: [], checked: 0, wrong: [] };
}
// one frame of a guest: read, draw, and press whatever a bot would press looking at that picture
function guestFrame(w, c, history) {
  c.g.poll(w.now());
  if (c.g.started) { c.kos = []; c.view = null; }
  const got = c.g.view(w.now(), 1 / 60); if (!got) return;
  c.view = got.view;
  for (const e of got.events) if (e.t === 'ko') c.kos.push({ who: e.a, by: e.b, shown: got.view.p[e.a] !== undefined });
  // every state the guest holds must be one the host really had
  const last = c.g.snaps[c.g.snaps.length - 1], truth = history.get(c.g.mid + ':' + last.f);
  if (truth) { c.checked++; const mine = JSON.stringify(last.s.p.map(p => [p.x, p.y, p.dmg, p.stocks, p.kos])); if (mine !== truth) c.wrong.push(last.f); }
  const s = Object.assign({}, c.view, { items: c.view.items });
  const inp = U.botInput(s, c.g.index, c.mem);
  ['jp', 'lp', 'hp', 'dp', 'tp'].forEach((k, i) => { if (inp[k]) c.cnt[i]++; });
  c.g.send([Math.round(inp.mx * 100), Math.round(inp.my * 100), inp.jump ? 1 : 0, ...c.cnt]);
}

let BASE = 0;
function session(clients, cfg, link, seed) {
  seed += BASE * 1000;
  const w = world(link, seed), history = new Map(), hn = w.node('host', true);
  const host = N.makeHost({ ch: hn.ch, me: 'host', pick: 'juno', config: cfg, rand: w.R });
  const guests = Array.from({ length: clients - 1 }, (_, i) => client(w, 'g' + (i + 1), U.CHAR_IDS[(i + 3) % 10], seed + i + 1));
  const hmem = { rng: rng(seed + 99) }, stats = { hostKos: [], frames: 0 };
  let lastEv = 0;
  function frame() {
    w.advance();
    const inp = host.s ? U.botInput(host.s, 0, hmem) : U.emptyInput();
    host.tick(w.now(), inp);
    const s = host.s;
    if (s) {
      for (const e of s.ev) if (e.id > lastEv) { lastEv = e.id; if (e.t === 'ko') stats.hostKos.push({ who: e.a, by: e.b }); }
      const t = U.unpack(JSON.parse(JSON.stringify(U.pack(s))));
      history.set(host.mid + ':' + s.f, JSON.stringify(t.p.map(p => [p.x, p.y, p.dmg, p.stocks, p.kos])));
      stats.frames++;
      for (const p of s.p) assert(Number.isFinite(p.x + p.y + p.vx + p.vy), 'a fighter at no position');
    }
    host.publish();
    for (const c of guests) if (c.n.up) guestFrame(w, c, history);
  }
  const run = (sec, until) => { for (let i = 0; i < sec * 60; i++) { frame(); if (until && until()) return true; } return false; };
  function begin() { run(3); assert.strictEqual(host.lobby().slots.filter(x => x.id).length, Math.min(clients, host.cfg.count), 'everyone is in the lobby'); stats.hostKos = []; lastEv = 0; host.start(); }
  return { w, host, guests, hn, run, frame, begin, stats, history };
}

function agree(S, label) {
  const s = S.host.s;
  S.run(6); // past the three seconds in which things settle, then let the last packets land
  for (const c of S.guests.filter(c => c.n.up)) {
    assert(c.view, label + ': ' + c.id + ' never saw the match');
    assert.strictEqual(c.view.phase, 'end', label + ': ' + c.id + ' did not see the end');
    assert.strictEqual(c.view.winner, s.winner, label + ': winner');
    const truth = U.unpack(JSON.parse(JSON.stringify(U.pack(s))));
    const final = v => v.p.map(p => [p.x, p.y, p.dmg, p.stocks, p.kos]);
    assert.deepStrictEqual(final(c.view), final(truth), label + ': ' + c.id + ' final positions, damage, lives, knockouts');
    assert.deepStrictEqual(c.wrong, [], label + ': a guest held a state the host never had');
  }
}

function match(clients, cfg, link, seed) {
  const S = session(clients, cfg, link, seed); S.begin();
  assert(S.run(600, () => S.host.s.phase === 'end'), 'match never ended');
  const secs = Math.round(S.stats.frames / 60);
  const atEnd = JSON.stringify(S.host.s.p.map(p => [p.dmg, p.stocks, p.kos]));
  agree(S, clients + ' clients');
  assert.strictEqual(JSON.stringify(S.host.s.p.map(p => [p.dmg, p.stocks, p.kos])), atEnd, 'the score changed after the match ended');
  for (const c of S.guests) assert.deepStrictEqual(c.kos.map(k => [k.who, k.by]), S.stats.hostKos.map(k => [k.who, k.by]), c.id + ' saw each knockout once, with the right credit');
  const up = Math.round(S.hn.bytes / S.w.now() * 1000 / 1024);
  console.log(`  ${clients} clients ${cfg.mode}${cfg.count ? ' ' + cfg.count : ''} td=${!!cfg.teamDamage} delay ${link.delay}+${link.jitter}ms loss ${link.loss * 100}%: ${secs}s match, ${S.stats.hostKos.length} knockouts seen by all, host uploads ${up} KB/s`);
  return S;
}

const links = { fair: { delay: 40, jitter: 30, loss: 0.02 }, bad: { delay: 120, jitter: 80, loss: 0.12 } };
const tests = {
  2() { match(2, { mode: 'ffa', count: 2 }, links.fair, 11); match(2, { mode: 'ffa', count: 4 }, links.bad, 12); match(2, { mode: 'teams' }, links.bad, 13); },
  3() { match(3, { mode: 'ffa', count: 3 }, links.fair, 21); match(3, { mode: 'teams', teamDamage: true }, links.bad, 22); },
  4() { match(4, { mode: 'ffa', count: 4 }, links.bad, 31); match(4, { mode: 'teams' }, links.fair, 32); match(4, { mode: 'teams', teamDamage: true, pairing: 1 }, links.bad, 33); },
  leave() {
    for (const [n, cfg] of [[2, { mode: 'ffa', count: 2 }], [4, { mode: 'teams' }]]) {
      const S = session(n, cfg, links.bad, 41 + n); S.begin(); S.run(8);
      const gone = S.guests[0], at = S.host.lobby().slots.findIndex(x => x.id === gone.id), others = S.guests.slice(1);
      S.w.drop(gone.n); S.run(6);
      assert(S.host.s && S.host.lobby().slots[at].away, 'the leaver is covered');
      const before = S.host.s.p[at].x; let moved = 0; S.run(4, () => (moved = Math.max(moved, Math.abs(S.host.s.p[at].x - before)), false));
      assert(S.host.s.phase === 'end' || moved > 30, 'a bot plays the fighter');
      for (const c of others) assert(c.view && c.g.snaps.length, 'others carry on');
      if (S.host.s.phase === 'end') continue;
      // the same player comes back with a fresh page and takes the same fighter
      const back = client(S.w, gone.id, gone.g.lob.slots[at].pick, 77); S.guests[0] = back;
      S.run(4);
      assert.strictEqual(S.host.lobby().slots[at].id, gone.id); assert(!S.host.lobby().slots[at].away, 'back in');
      assert.strictEqual(back.g.index, at, 'same fighter'); assert(back.view, 'sees the match');
      const cnt = back.cnt.reduce((a, b) => a + b, 0); assert(cnt > 0 || S.host.s.phase === 'end', 'is playing');
      assert(S.run(600, () => S.host.s.phase === 'end'), 'ends'); agree(S, 'after rejoin');
      console.log(`  ${n} clients: guest left, bot covered, same guest rejoined into fighter ${at}, all agree at the end`);
      // rematch: waits for everyone, then starts for all
      const mid = S.host.mid; S.host.rematch(); S.run(1); assert.strictEqual(S.host.mid, mid, 'waits for the guests');
      S.guests.forEach(c => c.g.rematch()); S.run(3); assert.strictEqual(S.host.mid, mid + 1, 'rematch starts');
      for (const c of S.guests) assert.strictEqual(c.g.mid, mid + 1, 'guest is in the rematch');
      console.log('  rematch started for everyone');
    }
    { // someone joining mid-match with no vacated place waits, and gets in at the rematch
      const S = session(2, { mode: 'ffa', count: 3 }, links.fair, 51); S.begin(); S.run(3);
      const late = client(S.w, 'late', 'moth', 5); S.guests.push(late); S.run(3);
      assert(S.host.lobby().wait.includes('late') && late.g.index < 0 && !late.view, 'waits');
      assert(S.run(600, () => S.host.s.phase === 'end')); S.guests[0].g.rematch(); S.run(1); S.host.rematch(); S.run(3);
      assert(late.g.index > 0 && late.view, 'in at the rematch'); console.log('  late joiner waited, then played the rematch');
    }
  },
  host() {
    for (const n of [2, 3, 4]) {
      const S = session(n, { mode: 'ffa', count: n }, links.fair, 60 + n); S.begin(); S.run(5);
      S.w.drop(S.hn); let t = 0;
      for (; t < 600; t++) { S.w.advance(); for (const c of S.guests) c.g.poll(S.w.now()); if (S.guests.every(c => c.g.lost(S.w.now()))) break; }
      assert(t < 600, 'guests never noticed'); console.log(`  host left a ${n}-client match: every guest noticed after ${(t / 60).toFixed(1)}s`);
    }
  }
};
// one match per number: client count, link and setup all follow from it
const CFGS = { 2: [{ mode: 'ffa', count: 2 }, { mode: 'ffa', count: 4 }, { mode: 'teams' }], 3: [{ mode: 'ffa', count: 3 }, { mode: 'teams', teamDamage: true }, { mode: 'ffa', count: 4 }], 4: [{ mode: 'ffa', count: 4 }, { mode: 'teams' }, { mode: 'teams', teamDamage: true, pairing: 1 }] };
const LINKS = Object.entries(Object.assign(links, { awful: { delay: 200, jitter: 150, loss: 0.3 } }));
function sweep(from, to) {
  const failures = []; const log = console.log; let ran = 0;
  for (let n = from; n < to; n++) {
    const clients = 2 + n % 3, [name, link] = LINKS[Math.floor(n / 3) % 3], map = U.MAP_IDS.concat('random')[Math.floor(n / 27) % (U.MAP_IDS.length + 1)];
    const cfg = Object.assign({ map }, CFGS[clients][Math.floor(n / 9) % 3]);
    console.log = () => {};
    try { match(clients, cfg, link, 1000 + n); ran++; }
    catch (e) { ran++; failures.push(`match ${n} (${clients} clients, ${name}, ${cfg.mode} ${cfg.count || ''}, ${cfg.map}): ${e.message.split('\n')[0]} ${JSON.stringify(e.actual)} want ${JSON.stringify(e.expected)}`); }
    console.log = log;
  }
  console.log(`matches ${from} to ${to - 1}: ran ${ran}, failures ${failures.length}`); failures.forEach(f => console.log('  ' + f));
  if (failures.length) process.exitCode = 1;
}

if (process.argv[2] === 'sweep') sweep(+process.argv[3] || 0, +process.argv[4] || 30);
else {
  BASE = +process.argv[3] || 0;
  const which = process.argv[2] && process.argv[2] !== 'all' ? [process.argv[2]] : Object.keys(tests);
  console.log('seed', BASE, '(repeat with: node tests/net.test.js <part> ' + BASE + ')');
  for (const k of which) { console.log('net', k); tests[k](); }
  console.log('net ok', which.join(' '));
}
