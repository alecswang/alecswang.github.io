// Bot against bot in every mode: length and win rates. node tests/botmatches.js <duel|ffa3|ffa4|teams|teamsTD> [matches] [stage]
require('../public/sable/roster.js'); require('../public/sable/sim.js');
const U = globalThis.UD, mode = process.argv[2] || 'duel', N = +process.argv[3] || 200, map = process.argv[4] || 'sky';
const cfg = { duel: { n: 2 }, ffa3: { n: 3 }, ffa4: { n: 4 }, teams: { n: 4, teams: true }, teamsTD: { n: 4, teams: true, td: true } }[mode];
const rng = seed => () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const R = rng(mode.length * 977 + 1), PAIRS = [[0, 1, 0, 1], [0, 0, 1, 1], [0, 1, 1, 0]];
const played = {}, won = {}, seat = [0, 0, 0, 0], teamWin = [0, 0]; let secs = [], timeouts = 0, draws = 0, self = 0, kos = 0, friendly = 0;
for (let g = 0; g < N; g++) {
  const pool = U.CHAR_IDS.slice(), cids = []; while (cids.length < cfg.n) cids.push(pool.splice(Math.floor(R() * pool.length), 1)[0]);
  const teams = cfg.teams ? PAIRS[g % 3] : undefined;
  const s = U.newGame(cids, { teams, teamDamage: cfg.td, map, seed: g + 1 }), mem = cids.map((_, i) => ({ rng: rng(g * 7 + i + 3) }));
  let f = 0, seen = 0;
  for (; f < 60 * 420 && s.phase !== 'end'; f++) {
    U.step(s, s.p.map((p, i) => U.botInput(s, i, mem[i])));
    for (const e of s.ev) if (e.id > seen) { seen = e.id; if (e.t === 'ko') { kos++; if (e.b < 0) self++; } if (e.t === 'hit' && cfg.teams && s.p[e.b].team === s.p[e.d & 3].team) friendly++; }
  }
  secs.push(f / 60); if (s.phase !== 'end') { timeouts++; continue; }
  if (s.winner < 0) { draws++; continue; }
  const t = s.p[s.winner].team;
  s.p.forEach(p => { played[p.cid] = (played[p.cid] || 0) + 1; if (p.team === t) won[p.cid] = (won[p.cid] || 0) + 1; });
  if (cfg.teams) teamWin[t]++; else seat[s.winner]++;
}
secs.sort((a, b) => a - b);
const fair = cfg.teams ? 50 : 100 / cfg.n, rates = U.CHAR_IDS.map(c => [c, Math.round((won[c] || 0) / (played[c] || 1) * 100)]).sort((a, b) => b[1] - a[1]);
console.log(`${mode} on ${map}: ${N} matches, length average ${Math.round(secs.reduce((a, b) => a + b) / N)}s, median ${Math.round(secs[N >> 1])}s, longest tenth over ${Math.round(secs[Math.floor(N * .9)])}s, timeouts ${timeouts}, draws ${draws}, unaided knockouts ${Math.round(self / kos * 100)}%${cfg.teams ? `, friendly hits ${friendly}` : ''}`);
console.log(`  wins by ${cfg.teams ? 'team' : 'seat'}: ${(cfg.teams ? teamWin : seat.slice(0, cfg.n)).join(' / ')}   by fighter (even is ${Math.round(fair)}%): ${rates.map(r => r.join(' ')).join(', ')}`);
