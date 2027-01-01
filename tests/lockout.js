// How long can a fighter be kept from acting? For every fighter, weapon and move:
//   single: the longest stretch of frames the defender cannot act after one use of the move
//   repeat: the same, with the attacker spamming that move and being put back in range each time
//   trap:   the defender dodges as early as possible, yet the NEXT use still lands before they could act once
// "Cannot act" means in hit pause or hitstun.
function measure(U, opts) {
  const { CHARS, CHAR_IDS, MOVES, PLATS } = U;
  const levels = (opts && opts.levels) || [0, 40, 80, 150];
  const moves = [];
  for (const cid of CHAR_IDS) {
    for (const wpn of [''].concat(CHARS[cid].weapons)) {
      const w = wpn || 'fists';
      for (const k of ['jab', 'sLt', 'uLt', 'dLt', 'nAir', 'sAir', 'uAir', 'dAir']) moves.push({ cid, wpn, id: w + '.' + k });
      if (wpn) for (const d of 'nsd') moves.push({ cid, wpn, id: [cid, wpn, d].join('.') });
      for (const id of Object.keys(MOVES)) if (MOVES[id].heavy && !MOVES[id].sig && (id.startsWith(w + '.') || (!wpn && !id.includes('.')))) moves.push({ cid, wpn, id });
    }
  }
  const isAir = m => MOVES[m.id].air || MOVES[m.id].rec || /Air/.test(m.id);
  function run(mv, dmg, off, mode) {
    const s = U.newMatch(mv.cid, mv.cid === 'juno' ? 'rook' : 'juno', 3, 5); s.phase = 'fight'; s.spawnT = 1e9;
    const [a, b] = s.p, air = isAir(mv), y = air ? -220 : 0;
    Object.assign(a, { x: -off.dx / 2, y, ground: air ? -1 : 0, face: 1, wpn: mv.wpn });
    Object.assign(b, { x: off.dx / 2, y: y + off.dy, ground: air ? -1 : 0, face: -1 });
    const start = () => { a.act = mv.id; a.af = 0; a.hitId++; if (MOVES[mv.id].rec) { a.vy = -CHARS[mv.cid].rise; a.ground = -1; } };
    start();
    let use = 0, cur = 0, max = 0, first = -1, trapped = false, seen = s.evId;
    const passive = U.emptyInput();
    for (let f = 0; f < (mode === 'single' ? 240 : 420); f++) {
      if (mode !== 'single' && f && a.act === 'idle' && a.hitlag === 0 && !s.shots.length) {
        const isl = PLATS[0];
        a.face = b.x >= a.x ? 1 : -1;
        a.x = Math.max(isl.x1 + 8, Math.min(isl.x2 - 8, b.x - off.dx * a.face));
        if (air) { a.y = b.y - off.dy; a.ground = -1; a.vy = 0; } else { a.y = 0; a.ground = 0; a.vy = 0; }
        start(); use++;
      }
      b.dmg = dmg; // hold the damage level, so this stays a low or medium damage test
      const inp = U.emptyInput(); if (mode === 'dodge') inp.dp = true;
      U.step(s, [passive, inp]);
      let hit = false; for (const e of s.ev) if (e.id > seen) { seen = e.id; if (e.t === 'hit' && e.b === 1) hit = true; }
      if (b.respawn || a.respawn) break;
      if (b.hitlag > 0 || b.act === 'hurt') {
        cur++; max = Math.max(max, cur);
        if (hit) { if (first < 0) first = use; else if (use > first) trapped = true; }
      } else { cur = 0; first = -1; if (hit) first = use; }
    }
    return { max, trapped };
  }
  const out = { moves: moves.length, levels: {}, connected: 0 };
  for (const l of levels) out.levels[l] = { single: 0, singleMove: '', repeat: 0, repeatMove: '', traps: [] };
  for (const mv of moves) {
    // find the ranges at which the move connects best
    const found = [];
    for (let dx = 20; dx <= 500; dx += 40) for (const dy of isAir(mv) ? [-60, 0, 60] : [0]) {
      const r = run(mv, 40, { dx, dy }, 'single'); if (r.max) found.push({ dx, dy, max: r.max });
    }
    if (!found.length) continue;
    out.connected++;
    found.sort((p, q) => q.max - p.max || p.dx - q.dx);
    const offs = [found[0], found.reduce((p, q) => q.dx < p.dx ? q : p)];
    for (const l of levels) {
      const L = out.levels[l], name = mv.cid + ' ' + mv.id;
      let trap = false;
      for (const off of offs) {
        const one = run(mv, l, off, 'single').max, many = run(mv, l, off, 'repeat').max;
        if (one > L.single) { L.single = one; L.singleMove = name; }
        if (many > L.repeat) { L.repeat = many; L.repeatMove = name; }
        trap = run(mv, l, off, 'dodge').trapped || trap;
      }
      if (trap) L.traps.push(name);
    }
  }
  return out;
}
module.exports = measure;
if (require.main === module) {
  const path = process.argv[2] || __dirname + '/../public/sable';
  require(path + '/roster.js'); require(path + '/sim.js');
  const r = measure(globalThis.UD);
  console.log('moves', r.moves, 'that connect', r.connected);
  for (const l in r.levels) { const L = r.levels[l]; console.log(`at ${l}%: one use ${L.single} frames (${L.singleMove}); repeated ${L.repeat} frames (${L.repeatMove}); traps a dodging defender: ${L.traps.length} ${L.traps.slice(0, 6).join(', ')}`); }
}
