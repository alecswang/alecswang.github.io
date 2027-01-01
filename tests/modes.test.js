// Two, three and four fighters. node tests/modes.test.js [det|team|lock|credit]   (no argument: all)
require('../public/sable/roster.js'); require('../public/sable/sim.js');
const U = globalThis.UD, assert = require('assert');
const { CHARS, CHAR_IDS, MOVES, PLATS } = U;
const inp = o => Object.assign(U.emptyInput(), o || {});
const none = s => s.p.map(() => inp());
const rng = seed => () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const fight = (cids, o) => { const s = U.newGame(cids, Object.assign({ seed: 5 }, o)); s.phase = 'fight'; s.spawnT = 1e9; return s; };
const park = p => { p.respawn = 1e9; }; // out of the way without losing

const tests = {
  det() {
    for (const [name, cids, teams] of [['2', ['juno', 'rook']], ['3', ['juno', 'rook', 'moth']], ['4 ffa', ['pip', 'brine', 'volt', 'thorn']], ['4 teams', ['gravel', 'wisp', 'cinder', 'moth'], [0, 1, 0, 1]]]) {
      let big = 0;
      for (let g = 0; g < 6; g++) {
        const run = () => {
          const s = U.newGame(cids, { teams, teamDamage: g % 2 === 1, map: U.MAP_IDS[g % U.MAP_IDS.length], seed: 100 + g }), mem = cids.map((_, i) => ({ rng: rng(g * 9 + i) })), log = [];
          for (let f = 0; f < 9000 && s.phase !== 'end'; f++) {
            U.step(s, s.p.map((p, i) => U.botInput(s, i, mem[i])));
            if (f % 10 === 0) { const snap = JSON.stringify(U.pack(s)); big = Math.max(big, snap.length); log.push(snap);
              const v = U.unpack(JSON.parse(snap)); assert.strictEqual(v.p.length, cids.length); assert.deepStrictEqual(v.p.map(p => [p.team, p.dmg, p.stocks, p.kos]), s.p.map(p => [p.team, p.dmg, p.stocks, p.kos])); v.p.forEach(U.hitboxes); v.shots.forEach(U.shotBox); }
            for (const p of s.p) assert(isFinite(p.x + p.y + p.vx + p.vy), 'NaN');
          }
          return log.join() + JSON.stringify(s);
        };
        assert.strictEqual(run(), run(), name + ' not deterministic');
      }
      console.log(`  ${name}: deterministic over 6 matches, largest snapshot ${big} bytes`);
    }
  },

  stages() {
    // every stage: a solid main island first, and every fighter starts standing on something, inside the edges
    for (const id of U.MAP_IDS) for (const n of [2, 3, 4]) for (let seed = 0; seed < 8; seed++) {
      const m = U.MAPS[id], s = U.newGame(U.CHAR_IDS.slice(0, n), { map: id, seed });
      assert(m.plats[0].solid && s.map === id && m.id === id);
      for (const p of s.p) { const pl = m.plats[p.ground]; assert(pl && p.x > pl.x1 && p.x < pl.x2 && p.y === pl.y, id + ' start spot'); }
      assert.strictEqual(new Set(s.p.map(p => p.x + ',' + p.y)).size, n, id + ' two on one spot');
      assert.strictEqual(U.unpack(U.pack(s)).map, id);
    }
    console.log(`  ${U.MAP_IDS.length} stages: start spots and snapshots ok`);
  },

  team() {
    // every move of every fighter, then thrown weapons: does it touch a team mate?
    const ids = [];
    for (const cid of CHAR_IDS) for (const wpn of [''].concat(CHARS[cid].weapons)) {
      const w = wpn || 'fists';
      for (const k of ['jab', 'sLt', 'uLt', 'dLt', 'nAir', 'sAir', 'uAir', 'dAir']) ids.push([cid, wpn, w + '.' + k]);
      if (wpn) for (const d of 'nsd') ids.push([cid, wpn, [cid, wpn, d].join('.')]);
      for (const id of Object.keys(MOVES)) if (MOVES[id].heavy && !MOVES[id].sig && (id.startsWith(w + '.') || (!wpn && !id.includes('.')))) ids.push([cid, wpn, id]);
    }
    function attack([cid, wpn, id], gap, dy, mate, teamDamage) {
      const s = fight([cid, 'juno', 'gravel', 'juno'], { teams: mate ? [0, 1, 0, 1] : [0, 1, 1, 0], teamDamage });
      const [a, , b] = s.p, air = MOVES[id].air || /Air/.test(id) || MOVES[id].rec, y = air ? -240 : 0;
      park(s.p[1]); park(s.p[3]);
      Object.assign(a, { x: -gap / 2, y, ground: air ? -1 : 0, face: 1, wpn }); Object.assign(b, { x: gap / 2, y: y + dy, ground: air ? -1 : 0, face: -1 });
      a.act = id; a.af = 0; a.hitId++; if (MOVES[id].rec) { a.vy = -CHARS[cid].rise; a.ground = -1; }
      let stun = 0, hitEv = 0;
      for (let f = 0; f < 200; f++) { U.step(s, none(s)); stun = Math.max(stun, b.hitstun, b.hitlag); if (s.ev.some(e => e.t === 'hit' && e.b === 2)) hitEv = 1; }
      return { dmg: b.dmg, stun, hitEv, x: b.x, vx: b.vx };
    }
    let n = 0, shots = 0; const never = [];
    for (const m of ids) {
      let at = null;
      for (let gap = 0; gap <= 480 && !at; gap += 30) for (const dy of [0, -60, 60]) if (attack(m, gap, dy, false, false).dmg) { at = [gap, dy]; break; }
      if (!at) { never.push(m[2]); continue; }
      const off = attack(m, at[0], at[1], true, false), on = attack(m, at[0], at[1], true, true);
      assert.deepStrictEqual([off.dmg, off.stun, off.hitEv], [0, 0, 0], 'team damage off, yet ' + m.join(' ') + ' touched a team mate');
      assert(on.dmg > 0 && on.stun > 0 && on.hitEv, 'team damage on, yet ' + m.join(' ') + ' passed through');
      n++; if (MOVES[m[2]].shots && MOVES[m[2]].shots.length) shots++;
    }
    for (const wpn of Object.keys(U.WEAPONS).filter(w => CHAR_IDS.some(c => CHARS[c].weapons.includes(w)))) for (const td of [false, true]) {
      const cid = CHAR_IDS.find(c => CHARS[c].weapons.includes(wpn));
      const s = fight([cid, 'juno', 'gravel', 'juno'], { teams: [0, 1, 0, 1], teamDamage: td }); park(s.p[1]); park(s.p[3]);
      Object.assign(s.p[0], { x: -120, y: 0, ground: 0, face: 1, wpn }); Object.assign(s.p[2], { x: 80, y: 0, ground: 0 });
      U.step(s, [inp({ tp: true }), inp(), inp(), inp()]); for (let f = 0; f < 90; f++) U.step(s, none(s));
      assert.strictEqual(s.p[2].dmg > 0, td, `thrown ${wpn}, team damage ${td}`);
    }
    console.log(`  team damage off passes through and on hits: ${n} fighter moves (${shots} with projectiles) and a throw of every weapon; no standing target in range: ${never.length}`);
    assert(never.length < ids.length * 0.05, 'too many moves untested: ' + never.join(' '));
  },

  lock() {
    // two and three attackers all pressing on one defender, put back in range as soon as they can act again
    const R = rng(7);
    for (const k of [2, 3]) {
      let worst = 0, worstDodge = 0, hits = 0;
      for (let t = 0; t < 700; t++) {
        const cids = Array.from({ length: k + 1 }, () => CHAR_IDS[Math.floor(R() * 10)]), s = fight(cids);
        const b = s.p[0], dmg = [0, 40, 80, 150][t % 4], dodge = t % 2;
        const use = s.p.slice(1).map((a, i) => { const wpn = CHARS[a.cid].weapons[Math.floor(R() * 2)]; const list = ['jab', 'sLt', 'uLt', 'dLt'].map(x => wpn + '.' + x).concat([...'nsd'].map(d => [a.cid, wpn, d].join('.')));
          return { a, wpn, id: list[Math.floor(R() * list.length)], gap: 40 + R() * 90, side: i % 2 ? 1 : -1, at: Math.floor(R() * 30) }; });
        Object.assign(b, { x: 0, y: 0, ground: 0, stocks: 99 });
        let cur = 0, max = 0, seen = 0;
        for (let f = 0; f < 420; f++) {
          for (const u of use) if (f >= u.at && u.a.act !== u.id && u.a.act !== 'hurt' && !u.a.hitlag && !u.a.respawn && !b.respawn) {
            Object.assign(u.a, { x: Math.max(-430, Math.min(430, b.x + u.gap * u.side)), y: 0, ground: 0, vy: 0, wpn: u.wpn, face: -u.side, act: u.id, af: 0 }); u.a.hitId++; }
          b.dmg = dmg;
          U.step(s, s.p.map((p, i) => i === 0 && dodge ? inp({ dp: true }) : inp()));
          for (const e of s.ev) if (e.id > seen) { seen = e.id; if (e.t === 'hit' && e.b === 0) hits++; }
          if (!b.respawn && (b.hitlag > 0 || b.act === 'hurt')) { cur++; max = Math.max(max, cur); } else cur = 0;
        }
        if (dodge) worstDodge = Math.max(worstDodge, max); else worst = Math.max(worst, max);
      }
      assert(worst <= 40 && worstDodge <= 40, `${k} attackers locked someone for ${worst}/${worstDodge}`);
      console.log(`  ${k} attackers on one: longest time unable to act ${worst} frames standing still, ${worstDodge} while dodging (700 setups, ${hits} hits landed)`);
    }
  },

  credit() {
    const out = (s, i) => { Object.assign(s.p[i], { x: 3000, ground: -1 }); U.step(s, none(s)); return s.ev.filter(e => e.t === 'ko').pop(); };
    // puts fighter a's jab on fighter b, with everyone else far away
    const jab = (s, a, b) => { s.p.forEach((p, i) => Object.assign(p, { x: -400 + i * 260, y: 0, ground: 0, act: 'idle', inv: 0, hitlag: 0, hitstun: 0 }));
      Object.assign(s.p[a], { x: 0, face: 1, wpn: '', act: 'fists.jab', af: 0 }); s.p[a].hitId++; Object.assign(s.p[b], { x: 50 }); const was = s.p[b].dmg; for (let f = 0; f < 30; f++) U.step(s, none(s)); assert(s.p[b].dmg > was, 'jab missed'); };
    let s = fight(['juno', 'rook', 'moth']);
    jab(s, 1, 0); jab(s, 2, 0); assert.strictEqual(out(s, 0).b, 2, 'last hitter gets it'); assert.deepStrictEqual(s.p.map(p => p.kos), [0, 0, 1]);
    s = fight(['juno', 'rook', 'moth']); assert.strictEqual(out(s, 0).b, -1, 'nobody: they fell on their own');
    s = fight(['juno', 'rook', 'moth']); jab(s, 1, 0); s.f += 700; assert.strictEqual(out(s, 0).b, -1, 'too long ago');
    s = fight(['juno', 'rook']); assert.strictEqual(out(s, 0).b, 1, 'with one opponent it is theirs');
    s = fight(['juno', 'rook', 'moth', 'pip'], { teams: [0, 1, 0, 1], teamDamage: true }); jab(s, 2, 0); out(s, 0); assert.deepStrictEqual(s.p.map(p => p.kos), [0, 0, 0, 0], 'no point for a team mate');
    // out of lives: stays out, match goes on until one side is left
    s = fight(['juno', 'rook', 'moth'], { stocks: 1 }); out(s, 0); for (let f = 0; f < 300; f++) U.step(s, none(s));
    assert(s.p[0].respawn > 0 && s.phase === 'fight', 'out, and the match goes on'); out(s, 1); assert.strictEqual(s.phase, 'end'); assert.strictEqual(s.winner, 2);
    s = fight(['juno', 'rook', 'moth', 'pip'], { teams: [0, 1, 0, 1], stocks: 1 }); out(s, 1); assert.strictEqual(s.phase, 'fight'); out(s, 3); assert.strictEqual(s.phase, 'end'); assert.strictEqual(s.p[s.winner].team, 0);
    s = fight(['juno', 'rook'], { stocks: 1 }); s.p[0].x = 3000; s.p[1].x = -3000; U.step(s, none(s)); assert.strictEqual(s.winner, -1, 'both at once is a draw');
    { // after the result nothing changes the score, and then nothing moves
      s = fight(['juno', 'rook', 'moth', 'pip'], { teams: [0, 1, 0, 1], teamDamage: true, stocks: 1 });
      out(s, 3); s.p[2].dmg = 50; out(s, 1); assert.strictEqual(s.phase, 'end');
      const score = () => JSON.stringify(s.p.map(p => [p.dmg, p.stocks, p.kos])), was = score();
      s.p[0].x = 3000; s.p[0].ground = -1; s.items.push({ id: 9, x: s.p[2].x - 30, y: s.p[2].y - 30, vx: 12, vy: 0, st: 'thrown', owner: 0, t: 0, wait: 0 });
      for (let f = 0; f < 400; f++) U.step(s, none(s));
      assert.strictEqual(score(), was, 'score moved after the end');
      const at = () => JSON.stringify([s.p, s.items].map(l => l.map(q => [q.x, q.y, q.vx, q.vy]))), still = at(), f0 = s.f;
      for (let f = 0; f < 100; f++) U.step(s, none(s)); assert.strictEqual(at(), still); assert.strictEqual(s.f, f0 + 100);
    }
    console.log('  knockout credit, team mates, elimination, team win and draw, a frozen result: ok');
  }
};
for (const k of process.argv[2] ? [process.argv[2]] : Object.keys(tests)) { console.log('modes', k); tests[k](); }
console.log('modes ok');
