/* Game simulation (pure logic, no DOM). Runs the same in the browser and in node. */
(function (G) {
  'use strict';
  // A map is a solid island (always first) and soft platforms, plus how far out a knockout is.
  const MAPS = {
    sky: { name: 'Sky Islands', blast: { l: -1100, r: 1100, t: -980, b: 760 }, plats: [
      { x1: -440, x2: 440, y: 0, solid: true, depth: 64 }, { x1: -340, x2: -150, y: -175 }, { x1: 150, x2: 340, y: -175 }, { x1: -95, x2: 95, y: -330 }] },
    // every stage keeps one solid main island first; recovery, items and the bots rely on it. Start spots are [x, platform, facing].
    bridge: { name: 'Long Bridge', blast: { l: -1320, r: 1320, t: -980, b: 760 },
      plats: [{ x1: -640, x2: 640, y: 0, solid: true, depth: 46 }, { x1: -500, x2: -290, y: -180 }, { x1: 290, x2: 500, y: -180 }, { x1: -110, x2: 110, y: -185 }],
      starts: { 2: [[-390, 1, 1], [390, 2, -1]], 3: [[-390, 1, 1], [390, 2, -1], [0, 3, 1]], 4: [[-440, 1, 1], [440, 2, -1], [-340, 1, 1], [340, 2, -1]] } },
    stones: { name: 'Stepping Stones', blast: { l: -1100, r: 1100, t: -980, b: 760 },
      plats: [{ x1: -330, x2: 330, y: 0, solid: true, depth: 90 }, { x1: -440, x2: -260, y: -135 }, { x1: 260, x2: 440, y: -135 }, { x1: -85, x2: 85, y: -255 }],
      starts: { 2: [[-300, 1, 1], [300, 2, -1]], 3: [[-330, 1, 1], [330, 2, -1], [0, 3, 1]], 4: [[-380, 1, 1], [380, 2, -1], [-150, 0, 1], [150, 0, -1]] } },
    ledge: { name: 'Lone Ledge', blast: { l: -1160, r: 1160, t: -980, b: 760 },
      plats: [{ x1: -470, x2: 470, y: 0, solid: true, depth: 70 }, { x1: -185, x2: 185, y: -200 }],
      starts: { 2: [[-240, 0, 1], [240, 0, -1]], 3: [[-300, 0, 1], [300, 0, -1], [0, 1, 1]], 4: [[-340, 0, 1], [340, 0, -1], [-120, 1, 1], [120, 1, -1]] } }
  };
  const MAP_IDS = Object.keys(MAPS);
  for (const id of MAP_IDS) MAPS[id].id = id; // the drawing picks its scenery by this
  const { BLAST, plats: PLATS } = MAPS.sky;
  const world = s => MAPS[s.map] || MAPS.sky;
  const { CHARS, CHAR_IDS, WEAPONS, WEAPON_IDS, MOVES } = G.UDR;
  const MOVE_IDS = Object.keys(MOVES);
  const ACT = ['idle', 'spot', 'roll', 'adodge', 'land', 'hurt', 'throw', 'hover'].concat(MOVE_IDS); // index used on the wire
  const ITEM_ST = ['fall', 'rest', 'thrown'];
  const GROWTH = 42; // lower = damage % turns into knockback faster
  const DMG = 1.35; // how fast damage % climbs, which sets the length of a match
  const KO_PAUSE = 12; // frames of hit pause on the blow that will KO
  const END_SETTLE = 180;
  const KO_WAIT = 105, KO_WAIT_PRACTICE = 36; // frames from a knockout to coming back, so it lands as a moment
  // being hit is short, and it can't be strung together
  const STUN_CAP = 20; // most hitstun from one hit
  const LOCK_CAP = 36; // most frames (pause + stun) anyone can be kept from acting, however many hits land
  const FREE_RESET = 12; // frames of being free before the lock budget refills
  const GUARD = 10; // after stun, the move that just hit you can't land again for this long
  const BREAKOUT = 30; // frames untouchable after the lock budget runs out
  // gravity cancel: a dodge in the air with no direction holds you still, and ground moves work from it
  const HOVER_LEN = 22, HOVER_INV = 20;
  const HOVER_FROM = 2, HOVER_TO = 20; // frames of the hover in which an attack comes out as a ground move
  const AIR_CD = 2.4; // an air dodge takes this many times longer to come back than a ground one
  const COYOTE = 6; // frames after walking off a ledge in which Jump still counts as a ground jump
  const MAX_ITEMS = 3, THROW_AT = 5, THROW_LEN = 18;

  function frames(m, c) {
    const k = c.spd;
    const s = Math.max(2, Math.round(m.s * k)), a = m.a, e = Math.max(4, Math.round(m.e * k));
    return { s, a, e, t: s + a + e };
  }

  // small seeded generator kept in the match state, so the same seed and inputs replay the same match
  function rand(s) {
    s.rng = (s.rng + 0x6D2B79F5) | 0;
    let t = Math.imul(s.rng ^ (s.rng >>> 15), 1 | s.rng);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  // where each fighter starts: [x, platform it stands on, facing]
  const STARTS = { 2: [[-170, 1, 1], [170, 2, -1]], 3: [[-245, 1, 1], [245, 2, -1], [0, 3, 1]], 4: [[-290, 1, 1], [290, 2, -1], [-190, 1, 1], [190, 2, -1]] };
  const REVIVE_X = [-60, 60, -170, 170];
  function makeFighter(i, cid, team, n, map, shift) {
    const m = MAPS[map] || MAPS.sky, [x, ground, face] = (m.starts || STARTS)[n || 2][(i + (shift || 0)) % (n || 2)], pl = m.plats;
    return { i, cid, team: team === undefined ? i : team, x: Math.max(pl[ground].x1 + 20, Math.min(pl[ground].x2 - 20, x)), y: pl[ground].y, vx: 0, vy: 0, face,
      ground, jumps: CHARS[cid].airJumps, dmg: 0, stocks: 3, act: 'idle', af: 0,
      hitstun: 0, locked: 0, freeT: 0, guardT: 0, breakout: false, lastMove: '', lastUse: 0, inv: 0, dodgeCd: 0, recUsed: false, drop: 0, respawn: 0, hitlag: 0,
      hitId: 0, hitBy: [-1, -1, -1, -1], lastBy: -1, lastByF: 0, kos: 0, buf: { j: 0, l: 0, h: 0, d: 0, t: 0 }, wpn: '', nextW: 0, downT: 0, jumpHeld: false, gc: false, glide: false, coyote: 0, airDodge: false, float: 0, flash: 0, ko: 0 };
  }

  // o: { teams: [team of each fighter], teamDamage, stocks, seed, map }
  function newGame(cids, o) {
    o = o || {};
    const n = cids.length, map = MAPS[o.map] ? o.map : 'sky';
    // with three or four, the seed decides who gets which start spot, so no seat is favoured
    const shift = n > 2 ? (Math.imul((o.seed === undefined ? 1 : o.seed) | 0, 0x9E3779B1) >>> 16) % n : 0;
    const s = { f: 0, phase: 'cd', cd: 150, winner: -1, map, teamDamage: !!o.teamDamage, ev: [], evId: 0, shake: 0,
      // whoever is moved first each frame wins very slightly more often, so the seed picks which end goes first
      rev: (Math.imul((o.seed === undefined ? 1 : o.seed) | 0, 0x9E3779B1) >>> 28) & 1,
      rng: (o.seed === undefined ? 1 : o.seed) | 0, items: [], shots: [], uid: 0, spawnT: 40,
      p: cids.map((cid, i) => makeFighter(i, cid, o.teams ? o.teams[i] : i, n, map, shift)) };
    s.p.forEach(p => { p.stocks = o.stocks || 3; });
    return s;
  }
  const newMatch = (c0, c1, stocks, seed) => newGame([c0, c1], { stocks, seed });
  const enemies = (a, b) => a.team !== b.team;
  // team mates pass through each other unless team damage is on; nobody is ever hit by their own
  const canHurt = (s, a, b) => a !== b && (s.teamDamage || enemies(a, b));

  function emptyInput() { return { mx: 0, my: 0, jump: false, jp: false, lp: false, hp: false, dp: false, tp: false }; }

  function event(s, type, x, y, a, b, c, d) {
    s.evId++;
    s.ev.push({ id: s.evId, f: s.f, t: type, x: Math.round(x), y: Math.round(y), a: a || 0, b: b || 0, c: c || 0, d: d || 0 });
    if (s.ev.length > 48) s.ev.shift();
  }

  function onPlat(p, c, pl) { return p.x + c.w * 0.3 > pl.x1 && p.x - c.w * 0.3 < pl.x2; }

  function startAct(s, p, name) {
    p.act = name; p.af = 0; p.hitId++;
    const c = CHARS[p.cid];
    const m = MOVES[name];
    if (!m) return;
    if (m.rec) { p.vy = -c.rise; p.recUsed = true; p.jumps = 0; p.ground = -1; event(s, 'rec', p.x, p.y, p.i); }
    else if (m.sig) event(s, 'sig', p.x, p.y - c.h, MOVE_IDS.indexOf(name), p.i);
    else event(s, 'swing', p.x, p.y, m.heavy ? 1 : 0, p.i);
  }

  function chooseAttack(p, inp, heavy, grounded) {
    const up = inp.my < -0.5, down = inp.my > 0.55, side = Math.abs(inp.mx) > 0.45;
    if (side) p.face = inp.mx > 0 ? 1 : -1;
    const w = p.wpn;
    if (heavy && up) return p.ground < 0 && p.recUsed ? null : 'rec'; // the recovery, wherever you are
    if (grounded || p.ground >= 0) {
      if (heavy) {
        if (w) return p.cid + '.' + w + '.' + (down ? 'd' : side ? 's' : 'n'); // signature: fighter + weapon
        return down ? 'dHv' : 'sHv';
      }
      return (w || 'fists') + '.' + (up ? 'uLt' : down ? 'dLt' : side ? 'sLt' : 'jab');
    }
    if (heavy) return down ? 'dAirHv' : 'sAirHv';
    return (w || 'fists') + '.' + (up ? 'uAir' : down ? 'dAir' : side ? 'sAir' : 'nAir');
  }

  function hurtbox(p) { const c = CHARS[p.cid]; return [p.x - c.w / 2, p.y - c.h, p.x + c.w / 2, p.y]; }
  function boxAt(x, y, face, cid, box) {
    const c = CHARS[cid], sc = Math.sqrt(c.w / 58);
    const cx = x + box[0] * face * sc, cy = y + box[1] * (c.h / 86);
    const w = box[2] * sc, h = box[3] * sc;
    return [cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2];
  }
  // every melee hitbox that is live on this frame: [{ box, h, k }]
  function hitboxes(p) {
    const m = MOVES[p.act]; if (!m || !m.hits.length) return [];
    const fr = frames(m, CHARS[p.cid]), t = p.af - fr.s, out = [];
    for (let k = 0; k < m.hits.length; k++) {
      const h = m.hits[k];
      if (t >= h.from && t < h.to) out.push({ box: boxAt(p.x, p.y, p.face, p.cid, h.box), h, k });
    }
    return out;
  }
  function overlap(a, b) { return a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1]; }
  const armored = (p) => { const m = MOVES[p.act]; if (!m || !m.armor) return false; const t = p.af - frames(m, CHARS[p.cid]).s; return t >= m.armor[0] && t < m.armor[1]; };

  // Will this launch carry them past the edge if nothing else happens? Only used to make the moment bigger.
  function willKO(s, b, hitstun) {
    const { blast: BLAST, plats: PLATS } = world(s);
    const c = CHARS[b.cid];
    let x = b.x, y = b.y, vx = b.vx, vy = b.vy;
    for (let i = 0; i < 90; i++) {
      if (i < hitstun) { vx *= 0.965; vy = Math.min(vy * 0.975 + c.grav, c.ffall * 1.2); }
      else { vx *= 0.985; vy = Math.min(vy + c.grav, c.fall); }
      x += vx; y += vy;
      if (x < BLAST.l || x > BLAST.r || y < BLAST.t) return true;
      if (vy > 0 && x > PLATS[0].x1 && x < PLATS[0].x2 && y >= PLATS[0].y) return false;
    }
    return false;
  }
  // hit pause in frames: part of the simulation, so it is the same on every replay and on both phones
  const hitPause = (d, ko) => ko ? KO_PAUSE : Math.min(5, 2 + Math.floor(d / 8));
  const locked = (p) => p.hitlag > 0 || p.act === 'hurt';
  // a fresh use of the move that just hit you misses until you have had a chance to act
  const guarded = (b, move, use) => b.lastMove === move && b.lastUse !== use && (b.guardT > 0 || locked(b));
  function recover(p) {
    p.act = 'idle'; p.af = 0; p.hitstun = 0; p.guardT = GUARD; p.gc = false;
    if (p.breakout) { p.breakout = false; p.inv = Math.max(p.inv, BREAKOUT); }
  }

  // the one place damage and knockback are applied. o: { d, kb, g, ang, fixed }, dir: +1 / -1
  // src: { i: attacker, sig: 0/1 }, only passed on to the hit event
  function damage(s, b, o, pow, dir, at, src) {
    if (s.phase === 'end') return 0; // the result is in: nothing hurts any more
    const cb = CHARS[b.cid];
    b.lastBy = src.i; b.lastByF = s.f;
    const d = Math.round(o.d * pow * DMG);
    b.dmg = Math.min(999, b.dmg + d);
    // fixed hits (the early part of a multi-hit) ignore damage % so the foe stays inside the combo
    let v = o.fixed ? o.kb * 0.9 + o.g : (o.kb * 0.9 + b.dmg * o.g / GROWTH) * pow / cb.weight;
    b.flash = 10;
    if (armored(b) && v < 22) { b.hitlag = 4; event(s, 'clank', at[0], at[1], d, b.i); return 6; }
    const ang = o.ang * Math.PI / 180;
    b.vx = Math.cos(ang) * v * dir;
    b.vy = -Math.sin(ang) * v;
    if (b.ground >= 0 && b.vy > 0) b.vy = -b.vy * 0.55; // spike on the ground pops up
    if (b.vy < -1) b.ground = -1;
    let stun = Math.min(STUN_CAP, Math.floor(v * 0.5) + 4);
    b.act = 'hurt'; b.af = 0; b.gc = false; b.glide = false; b.coyote = 0;
    const ko = willKO(s, b, stun);
    const left = Math.max(0, LOCK_CAP - b.locked), lag = Math.min(hitPause(d, ko), left);
    if (stun >= left - lag) { stun = Math.max(1, left - lag); b.breakout = true; }
    b.hitstun = stun;
    b.lastMove = src.move; b.lastUse = src.use; b.guardT = 0; b.freeT = 0;
    b.dodgeCd = 0; // a dodge is always ready when the stun ends
    b.hitlag = lag;
    b.recUsed = false; // getting hit restores recovery so you can come back
    b.jumps = Math.max(b.jumps, 1);
    // c: launch direction in degrees, d: flags (attacker, signature, will KO)
    event(s, 'hit', at[0], at[1], Math.round(v), b.i, Math.round(Math.atan2(b.vy, b.vx) * 180 / Math.PI), src.i | (src.sig ? 4 : 0) | (ko ? 8 : 0));
    return lag;
  }
  const middle = (hb, hu) => [(Math.max(hb[0], hu[0]) + Math.min(hb[2], hu[2])) / 2, (Math.max(hb[1], hu[1]) + Math.min(hb[3], hu[3])) / 2];

  function findHit(a, b) {
    if (b.respawn > 0 || b.inv > 0 || a.respawn > 0) return null;
    if (guarded(b, a.act, a.hitId * 4 + a.i)) return null;
    const hu = hurtbox(b);
    let best = null;
    for (const x of hitboxes(a)) {
      if (b.hitBy[a.i] === a.hitId * 256 + x.h.from) continue; // boxes that start together are one hit
      if (!overlap(x.box, hu)) continue;
      if (!best || x.h.sweet) best = x, best.m = MOVES[a.act], best.id = a.act, best.use = a.hitId * 4 + a.i;
    }
    return best;
  }
  function applyHit(s, a, b, x) {
    const m = x.m, ca = CHARS[a.cid], h = x.h; // m was read before either side's hit landed
    b.hitBy[a.i] = a.hitId * 256 + h.from;
    let dir = a.face;
    if (h.away) dir = b.x >= a.x ? 1 : -1;
    if (h.pull) dir = b.x >= a.x ? -1 : 1;
    a.hitlag = damage(s, b, h, ca.pow, dir, middle(x.box, hurtbox(b)), { i: a.i, sig: m.sig, move: x.id, use: x.use });
    if (m.pound && a.act !== 'hurt') { const next = (a.wpn || 'fists') + '.sAir'; a.act = next; a.af = frames(MOVES[next], ca).s + MOVES[next].a; a.vy = -6; }
  }

  // ---------- weapons on the stage ----------
  function addItem(s, x, y, vx, vy, st, owner, wait) {
    const it = { id: ++s.uid, x, y, vx, vy, st, owner, t: 0, wait: wait || 0 };
    s.items.push(it);
    return it;
  }
  function canReach(p, it) {
    const c = CHARS[p.cid];
    return it.st !== 'thrown' && it.wait <= 0 && Math.abs(it.x - p.x) < c.w / 2 + 34 && it.y > p.y - c.h - 24 && it.y < p.y + 30;
  }
  const reachable = (s, p) => p.wpn ? null : s.items.find(it => canReach(p, it)) || null;
  function pickUp(s, p, it) {
    p.wpn = CHARS[p.cid].weapons[p.nextW]; p.nextW = 1 - p.nextW; // pickups alternate between your two weapons
    s.items.splice(s.items.indexOf(it), 1);
    event(s, 'pickup', it.x, it.y, WEAPON_IDS.indexOf(p.wpn), p.i);
  }
  function release(s, p, inp) {
    const c = CHARS[p.cid];
    if (!p.wpn) return;
    p.wpn = '';
    if (p.ground >= 0 && inp.my > 0.55 && Math.abs(inp.mx) < 0.45) { addItem(s, p.x, p.y - 14, 0, -3, 'fall', p.i, 30); event(s, 'drop', p.x, p.y, p.i); return; }
    let dx = Math.abs(inp.mx) > 0.35 || Math.abs(inp.my) > 0.35 ? inp.mx : p.face, dy = Math.abs(inp.my) > 0.35 ? inp.my : 0;
    const L = Math.hypot(dx, dy) || 1; dx /= L; dy /= L;
    addItem(s, p.x + dx * c.w * 0.6, p.y - c.h * 0.6 + dy * 30, dx * 19, dy * 19 - 1.5, 'thrown', p.i, 0);
    event(s, 'throw', p.x, p.y - c.h * 0.6, p.i);
  }
  function stepItems(s) {
    const { blast: BLAST, plats: PLATS } = world(s), n = s.p.length;
    if (s.phase === 'fight' && --s.spawnT <= 0) {
      s.spawnT = Math.round((240 + Math.floor(rand(s) * 180)) * (n > 2 ? 2.4 / (n + 0.2 * (n - 2)) : 1));
      if (s.items.length < Math.max(MAX_ITEMS, n + 1)) { const reach = PLATS[0].x2 - 80, x = Math.round(rand(s) * reach * 2 - reach); addItem(s, x, -520, 0, 0, 'fall', -1, 0); event(s, 'drop', x, -520, -1); }
    }
    for (let i = s.items.length - 1; i >= 0; i--) {
      const it = s.items[i]; it.t++;
      if (it.wait > 0) it.wait--;
      if (it.st === 'thrown') {
        it.vy += 0.34;
        const box = [it.x - 22, it.y - 22, it.x + 22, it.y + 22], by = s.p[it.owner];
        const foe = by && s.p.find(q => canHurt(s, by, q) && q.respawn <= 0 && q.inv <= 0 && overlap(box, hurtbox(q)));
        if (foe) {
          damage(s, foe, { d: 7, kb: 6, g: 8, ang: 40 }, 1, it.vx >= 0 ? 1 : -1, middle(box, hurtbox(foe)), { i: it.owner });
          it.st = 'fall'; it.vx *= -0.25; it.vy = -8; it.wait = 20; it.t = 0;
        }
      } else if (it.st === 'fall') it.vy = Math.min(it.vy + 0.3, 4.5);
      if (it.st !== 'rest') {
        const py = it.y; it.x += it.vx; it.y += it.vy;
        for (let k = 0; k < PLATS.length; k++) {
          const pl = PLATS[k];
          if (it.vy >= 0 && py <= pl.y - 13.5 && it.y >= pl.y - 14 && it.x > pl.x1 && it.x < pl.x2) { it.y = pl.y - 14; it.vx = 0; it.vy = 0; it.st = 'rest'; it.t = 0; break; }
        }
        const isl = PLATS[0];
        if (it.st !== 'rest' && it.x > isl.x1 && it.x < isl.x2 && it.y > isl.y && it.y < isl.y + isl.depth) { it.x = it.x < 0 ? isl.x1 - 2 : isl.x2 + 2; it.vx = -it.vx * 0.3; }
      }
      if (it.y > BLAST.b || it.x < BLAST.l || it.x > BLAST.r || (it.st === 'rest' && it.t > 600)) s.items.splice(i, 1);
    }
  }

  // ---------- projectiles ----------
  const shotDef = (sh) => MOVES[MOVE_IDS[sh.m]].shots[sh.k];
  function shotBox(sh) {
    const d = shotDef(sh);
    let w = d.w, h = d.h;
    if (sh.ph && d.boom) { w = d.boom.w; h = d.boom.h; }
    else if (d.grow) { const g = 1 + d.grow * sh.t / d.life; w *= g; h *= g; }
    const up = d.slide ? h / 2 - 12 : sh.ph && d.boom && d.rest ? h / 2 - d.h / 2 : 0;
    return [sh.x - w / 2, sh.y - up - h / 2, sh.x + w / 2, sh.y - up + h / 2];
  }
  function fire(s, p, mi, k) {
    const d = MOVES[MOVE_IDS[mi]].shots[k], c = CHARS[p.cid], sc = Math.sqrt(c.w / 58);
    if (s.shots.length >= 14) s.shots.shift();
    const y = p.y + d.y * (c.h / 86);
    s.shots.push({ id: ++s.uid, o: p.i, m: mi, k, x: p.x + d.x * p.face * sc, y, vx: d.vx * p.face, vy: d.vy, dir: p.face, t: 0, ph: 0, n: d.bounce || 0 });
    event(s, 'shot', p.x + d.x * p.face, y, mi, p.i);
  }
  const explode = (s, sh) => { sh.ph = 1; sh.t = 0; sh.vx = 0; sh.vy = 0; if (sh.cd) sh.cd.fill(0); /* same array: the loop below is still holding it */ const b = shotBox(sh); event(s, 'boom', sh.x, (b[1] + b[3]) / 2, sh.m, sh.o); };
  function stepShots(s) {
    const { blast: BLAST, plats: PLATS } = world(s);
    for (let i = s.shots.length - 1; i >= 0; i--) {
      const sh = s.shots[i], d = shotDef(sh), owner = s.p[sh.o];
      sh.t++;
      const cool = sh.cd || (sh.cd = [0, 0, 0, 0]); // each target has its own wait before this can hit it again
      for (let k = 0; k < 4; k++) if (cool[k] > 0) cool[k]--;
      if (!sh.ph) {
        if (d.ret) sh.vx -= d.ret * sh.dir;
        let foe = null, near = 1e9;
        if (d.home) for (const q of s.p) { if (!canHurt(s, owner, q) || q.respawn > 0) continue; const dd = Math.hypot(q.x - sh.x, q.y - sh.y); if (dd < near) { near = dd; foe = q; } }
        if (foe) {
          sh.vy += Math.max(-d.home, Math.min(d.home, (foe.y - CHARS[foe.cid].h / 2 - sh.y) * 0.004));
          sh.vx += Math.max(-d.home, Math.min(d.home, (foe.x - sh.x) * 0.004));
          const sp = Math.hypot(sh.vx, sh.vy); if (sp > 6) { sh.vx *= 6 / sp; sh.vy *= 6 / sp; }
        }
        sh.vy += d.g;
        const py = sh.y; sh.x += sh.vx; sh.y += sh.vy;
        const low = d.slide ? 10 : d.h / 2;
        let landed = null;
        if (sh.vy >= 0 && (d.slide || d.rest || d.bounce)) {
          for (let k = 0; k < PLATS.length; k++) { const pl = PLATS[k]; if (py + low <= pl.y + 0.5 && sh.y + low >= pl.y && sh.x > pl.x1 && sh.x < pl.x2) { landed = pl; break; } }
        }
        if (landed) {
          sh.y = landed.y - low;
          if (d.rest) { sh.vx = 0; sh.vy = 0; }
          else if (d.bounce && sh.n > 0) { sh.n--; sh.vy = -sh.vy * (d.bouncy || 0.6); }
          else if (d.bounce) { if (d.boom) explode(s, sh); else { s.shots.splice(i, 1); continue; } }
          else sh.vy = 0;
        } else {
          const isl = PLATS[0];
          const inRock = sh.x > isl.x1 && sh.x < isl.x2 && sh.y > isl.y + 4 && sh.y < isl.y + isl.depth;
          if (inRock && !d.leash && !d.slide && !d.rest) { if (d.boom) explode(s, sh); else { s.shots.splice(i, 1); continue; } }
        }
      }
      if (!sh.ph && sh.t >= d.life) { if (d.boom && d.boomAtEnd) explode(s, sh); else { s.shots.splice(i, 1); continue; } }
      if (sh.ph && sh.t >= d.boom.t) { s.shots.splice(i, 1); continue; }
      if (sh.x < BLAST.l || sh.x > BLAST.r || sh.y > BLAST.b || sh.y < BLAST.t) { s.shots.splice(i, 1); continue; }
      // on anyone it can hurt
      if (d.arm && !sh.ph && sh.t < d.arm) continue;
      for (const foe of s.p) {
        if (!canHurt(s, owner, foe) || cool[foe.i] > 0 || foe.respawn > 0 || foe.inv > 0) continue;
        const box = shotBox(sh), hu = hurtbox(foe);
        if (!overlap(box, hu) || guarded(foe, MOVE_IDS[sh.m], owner.hitId * 4 + owner.i)) continue;
        if (d.boom && !sh.ph) { explode(s, sh); if (!overlap(shotBox(sh), hu)) continue; }
        let dir = sh.vx > 0.5 ? 1 : sh.vx < -0.5 ? -1 : foe.x >= sh.x ? 1 : -1;
        if (sh.ph) dir = foe.x >= sh.x ? 1 : -1;
        if (d.pull) dir = owner.x >= foe.x ? 1 : -1;
        damage(s, foe, { d: d.d, kb: d.kb, g: d.gk, ang: d.ang }, CHARS[owner.cid].pow, dir, middle(shotBox(sh), hu), { i: sh.o, sig: MOVES[MOVE_IDS[sh.m]].sig, move: MOVE_IDS[sh.m], use: owner.hitId * 4 + owner.i });
        if (sh.ph) cool[foe.i] = 99;
        else if (d.rehit) cool[foe.i] = d.rehit;
        else if (d.pierce) cool[foe.i] = 99;
        else { s.shots.splice(i, 1); break; }
      }
    }
  }

  function stepFighter(s, p, inp) {
    const c = CHARS[p.cid], { blast: BLAST, plats: PLATS } = world(s);
    if (p.flash > 0) p.flash--;
    if (p.respawn > 0) {
      if (p.stocks <= 0 && p.respawn <= 1) return; // out of lives: stays gone
      p.respawn--;
      if (p.respawn === 0 && s.practice) { // the practice range: straight back onto the stage
        Object.assign(p, makeFighter(p.i, p.cid, p.team, s.p.length, s.map), { x: p.i === 0 ? -170 : 170, y: 0, ground: 0, inv: 30, stocks: p.stocks, wpn: p.wpn, nextW: p.nextW, ko: p.ko, hitId: p.hitId });
        event(s, 'spawn', p.x, p.y, p.i);
        return;
      }
      if (p.respawn === 0) {
        p.x = REVIVE_X[p.i]; p.y = -440; p.vx = 0; p.vy = 0; p.dmg = 0; p.act = 'idle'; p.af = 0;
        p.inv = 110; p.float = 70; p.wpn = ''; p.jumps = c.airJumps; p.recUsed = false; p.gc = false; p.glide = false; p.ground = -1; p.hitstun = 0; p.locked = 0; p.guardT = 0; p.breakout = false; p.lastMove = '';
        event(s, 'spawn', p.x, p.y, p.i);
      }
      return;
    }
    if (locked(p)) { p.locked++; p.freeT = 0; }
    else { if (p.guardT > 0) p.guardT--; if (p.locked && ++p.freeT >= FREE_RESET) p.locked = 0; }
    if (p.hitlag > 0) { p.hitlag--; return; }
    if (p.inv > 0) p.inv--;
    if (p.dodgeCd > 0) p.dodgeCd--;
    if (p.drop > 0) p.drop--;
    if (p.coyote > 0) p.coyote--;
    // input buffer
    const B = p.buf;
    if (inp.jp) B.j = 8; if (inp.lp) B.l = 8; if (inp.hp) B.h = 8; if (inp.dp) B.d = 8; if (inp.tp) B.t = 8;
    p.jumpHeld = inp.jump;

    if (p.float > 0) {
      p.float--;
      if (Math.abs(inp.mx) > 0.3 || inp.my > 0.5 || B.j || B.l || B.h || B.d || B.t) p.float = 0;
      else { p.vx = 0; p.vy = 0; dec(B); return; }
    }

    const m = MOVES[p.act];
    // drop through a soft platform: hold down for a moment, so down + Heavy still works on platforms
    p.downT = inp.my > 0.75 ? p.downT + 1 : 0;
    if (p.ground > 0 && p.downT === 9 && p.act === 'idle' && !B.h && !B.l && !B.t) { p.ground = -1; p.drop = 12; p.y += 2; }

    let actionable = false;
    if (p.act === 'hurt') {
      p.hitstun--;
      if (p.hitstun <= 0) recover(p);
    } else if (m) {
      p.af++;
      const fr = frames(m, c), t = p.af - fr.s;
      if (m.pound) {
        if (p.af >= fr.s && p.af < fr.s + fr.a) { p.vy = 17; p.vx *= 0.9; if (p.ground >= 0) { p.af = fr.s + fr.a; event(s, 'pound', p.x, p.y, p.i); } }
        else if (p.af < fr.s) { p.vy = Math.min(p.vy, 0) * 0.5; }
      }
      if (m.inv && t === m.inv[0]) p.inv = Math.max(p.inv, m.inv[1]);
      for (let k = 0; k < m.shots.length; k++) if (m.shots[k].at === t) fire(s, p, MOVE_IDS.indexOf(p.act), k);
      if (p.af >= fr.t) { p.act = 'idle'; p.af = 0; }
    } else if (p.act === 'throw') {
      p.af++;
      if (p.af === THROW_AT) release(s, p, inp);
      if (p.af >= THROW_LEN) { p.act = 'idle'; p.af = 0; }
    } else if (p.act === 'hover') {
      p.af++;
      if (p.af >= HOVER_FROM && p.af <= HOVER_TO && (B.h || B.l)) {
        const heavy = !!B.h; B.h = 0; B.l = 0;
        const name = chooseAttack(p, inp, heavy, true);
        if (name) { p.gc = name !== 'rec'; p.airDodge = false; p.inv = 0; startAct(s, p, name); } // attacking ends the dodge's protection
      }
      if (p.act === 'hover' && p.af >= HOVER_LEN) { p.act = 'idle'; p.af = 0; p.gc = false; }
    } else if (p.act === 'spot' || p.act === 'roll' || p.act === 'adodge' || p.act === 'land') {
      p.af++;
      const len = p.act === 'spot' ? 20 : p.act === 'roll' ? 24 : p.act === 'adodge' ? 22 : 3;
      if (p.act === 'roll') p.vx = p.af < 16 ? p.rollDir * 9 : p.vx * 0.6;
      if (p.act === 'adodge') { if (p.af < 12) { p.vx = p.dx * 11; p.vy = p.dy * 11; } else { p.vx *= 0.8; p.vy *= 0.8; } }
      if (p.af >= len) { p.act = 'idle'; p.af = 0; }
    } else {
      p.af++; p.gc = false;
      actionable = true;
    }

    if (actionable) {
      const near = (B.l || B.t) ? reachable(s, p) : null;
      if (B.d && p.dodgeCd === 0) {
        B.d = 0;
        if (p.ground >= 0) {
          if (Math.abs(inp.mx) > 0.4) { p.act = 'roll'; p.rollDir = inp.mx > 0 ? 1 : -1; p.inv = 16; }
          else { p.act = 'spot'; p.inv = 16; p.vx = 0; }
        } else {
          let dx = inp.mx, dy = inp.my; const L = Math.hypot(dx, dy);
          if (L < 0.35) { p.act = 'hover'; p.inv = HOVER_INV; }
          else { p.dx = dx / L; p.dy = dy / L; p.act = 'adodge'; p.inv = 14; }
        }
        p.airDodge = p.ground < 0; p.af = 0; p.dodgeCd = p.airDodge ? Math.round(c.dodgeCd * AIR_CD) : c.dodgeCd; event(s, 'dodge', p.x, p.y, p.i);
      } else if (near) { // Light (or Throw) on top of a weapon picks it up
        B.l = 0; B.t = 0; pickUp(s, p, near);
      } else if (B.t && p.wpn) {
        B.t = 0; if (Math.abs(inp.mx) > 0.45) p.face = inp.mx > 0 ? 1 : -1;
        p.act = 'throw'; p.af = 0;
      } else if (B.h || B.l) {
        const heavy = !!B.h; B.h = 0; B.l = 0;
        const name = chooseAttack(p, inp, heavy);
        if (name) startAct(s, p, name);
      } else if (B.j) {
        if (p.ground >= 0 || p.coyote > 0) { B.j = 0; p.coyote = 0; p.vy = -c.jump; p.ground = -1; event(s, 'jump', p.x, p.y, 0, p.i); }
        else if (p.jumps > 0) { B.j = 0; p.jumps--; p.vy = -c.ajump; p.vx = inp.mx * c.air; event(s, 'jump', p.x, p.y, 1, p.i); }
      }
    }
    dec(B);

    // movement
    const cur = MOVES[p.act];
    // scripted movement from the move being performed
    let drive = null, t = 0;
    if (cur) {
      t = p.af - frames(cur, c).s;
      for (const mo of cur.mo) if (t >= mo.at && t < mo.at + mo.len && (!mo.ground || p.ground >= 0 || p.gc)) drive = mo;
    }
    if (drive) {
      if (drive.tp) { p.x += drive.tp * p.face; if (p.ground >= 0) { const pl = PLATS[p.ground]; p.x = Math.max(pl.x1, Math.min(pl.x2, p.x)); } event(s, 'blink', p.x, p.y - c.h / 2, p.i); }
      if (drive.vx !== undefined) p.vx = drive.vx * p.face * (drive.ground ? c.walk / 6.4 : 1);
      if (drive.vy !== undefined) { p.vy = drive.vy; if (drive.vy < 0) p.ground = -1; }
    }
    if (drive && drive.thru) p.drop = Math.max(p.drop, 2); // dives pass through soft platforms
    if (p.act === 'hurt') {
      p.vx *= 0.965; p.vx += inp.mx * 0.12;
      p.vy = p.vy * 0.975 + c.grav;
      if (p.vy > c.ffall * 1.2) p.vy = c.ffall * 1.2;
    } else if (p.act === 'adodge' && p.af < 12) {
      // velocity set above
    } else if (p.act === 'hover' && p.ground < 0) { // momentum bleeds off and you hang where you are
      p.vx *= 0.6; p.vy *= 0.5;
    } else if (p.ground >= 0) {
      if (p.act === 'idle' || p.act === 'land') {
        if (Math.abs(inp.mx) > 0.25 && p.act === 'idle') {
          const tv = inp.mx * c.walk;
          p.vx += Math.sign(tv - p.vx) * Math.min(Math.abs(tv - p.vx), c.accel * (tv * p.vx < 0 ? 2 : 1)); // turning round is quick
          p.face = inp.mx > 0 ? 1 : -1;
        } else p.vx *= 0.6;
      } else if ((cur && !drive) || p.act === 'throw') p.vx *= 0.8;
      else if (p.act === 'spot') p.vx = 0;
      p.vy = 0;
      // scripted dashes stop at the ledge instead of carrying you off
      if (drive && drive.vx !== undefined) { const pl = PLATS[p.ground]; p.vx = Math.max(pl.x1 - p.x, Math.min(pl.x2 - p.x, p.vx)); }
    } else if (p.gc && cur && !(drive && drive.vy !== undefined) && p.af < frames(cur, c).s + frames(cur, c).a) {
      // gravity cancel: no falling until the strike is over
      if (!drive) p.vx *= 0.8;
      p.vy = 0;
    } else if (!(cur && cur.pound && t >= 0) && !(drive && drive.vy !== undefined)) {
      if (!drive) {
        if (cur && cur.sig) p.vx *= 0.94;
        else {
          const tv = inp.mx * c.air;
          if (Math.abs(inp.mx) > 0.15) p.vx += Math.sign(tv - p.vx) * Math.min(Math.abs(tv - p.vx), c.airAccel * (tv * p.vx < 0 ? 1.6 : 1));
          else p.vx *= 0.95;
        }
      }
      let g = c.grav;
      if (p.vy < 0 && !p.jumpHeld && p.act === 'idle') g *= 1.9; // short hop when jump released early
      if (cur && cur.rec && p.af < 10) g *= 0.4;
      p.vy += g;
      // fast fall bites at once: hold down from the top of a jump onwards
      const fast = inp.my > 0.6 && p.act === 'idle' && p.vy > -3;
      let cap = fast ? c.ffall : c.fall;
      if (fast) p.vy = Math.max(p.vy, c.ffall * 0.75);
      p.glide = !!c.glide && p.jumpHeld && inp.my <= 0.6 && p.act === 'idle' && p.vy > 0;
      if (p.glide) cap = c.glide;
      if (p.vy > cap) p.vy = cap;
    }

    // signatures start on the ground, so their own movement never throws you past the ledge
    if (cur && cur.sig && p.act !== 'hurt') { const isl = PLATS[0]; if (p.x >= isl.x1 && p.x <= isl.x2) p.vx = Math.max(isl.x1 - p.x, Math.min(isl.x2 - p.x, p.vx)); }

    if (p.glide && (p.act !== 'idle' || p.ground >= 0)) p.glide = false;
    // integrate + collide
    const py = p.y, px = p.x;
    p.x += p.vx; p.y += p.vy;
    if (p.ground >= 0) {
      const pl = PLATS[p.ground];
      if (!onPlat(p, c, pl)) { p.ground = -1; if (p.act !== 'hurt') p.coyote = COYOTE; }
      else p.y = pl.y;
    }
    if (p.ground < 0) {
      for (let k = 0; k < PLATS.length; k++) {
        const pl = PLATS[k];
        if (p.vy >= 0 && py <= pl.y + 0.5 && p.y >= pl.y && onPlat(p, c, pl) && (pl.solid || p.drop === 0)) {
          if (p.act === 'hurt' && p.vy > 7) { p.y = pl.y; p.vy = -p.vy * 0.45; event(s, 'bounce', p.x, p.y, p.i); break; }
          p.y = pl.y; p.vy = 0; p.ground = k; p.jumps = c.airJumps; p.recUsed = false; p.glide = false;
          if (p.airDodge) { p.airDodge = false; p.dodgeCd = Math.min(p.dodgeCd, c.dodgeCd); } // touching down brings an air dodge back sooner
          const mm = MOVES[p.act];
          if (mm && mm.landAt !== undefined) { const fr = frames(mm, c); if (p.af > fr.s + 8 && p.af < fr.s + mm.landAt) { p.af = fr.s + mm.landAt - 1; event(s, 'pound', p.x, p.y, p.i); } }
          if (mm && mm.air && !mm.pound) { p.act = 'land'; p.af = 0; }
          else if (p.act === 'adodge' || p.act === 'hover') { p.act = 'land'; p.af = 0; }
          if (p.act === 'hurt') recover(p);
          event(s, 'land', p.x, p.y, p.i);
          break;
        }
      }
      // solid island block: sides and underside
      const pl = PLATS[0];
      const hw = c.w / 2;
      if (p.x + hw > pl.x1 && p.x - hw < pl.x2 && p.y > pl.y + 1 && p.y - c.h < pl.y + pl.depth) {
        if (py - c.h >= pl.y + pl.depth - 1) { p.y = pl.y + pl.depth + c.h; if (p.vy < 0) p.vy = 0; }
        else if (px <= pl.x1 - hw + 1) { p.x = pl.x1 - hw; p.vx = Math.min(p.vx, 0); }
        else if (px >= pl.x2 + hw - 1) { p.x = pl.x2 + hw; p.vx = Math.max(p.vx, 0); }
        else { p.y = pl.y + pl.depth + c.h; if (p.vy < 0) p.vy = 0; }
      }
    }

    // blast zone
    if (p.x < BLAST.l || p.x > BLAST.r || p.y > BLAST.b || p.y < BLAST.t) {
      if (s.phase === 'end') { p.respawn = KO_WAIT; p.vx = 0; p.vy = 0; return; } // a winner who falls after winning loses nothing
      // credit: whoever hit them last, in the past ten seconds. With one opponent it is always theirs.
      const rivals = s.p.filter(q => enemies(p, q));
      let by = p.lastBy >= 0 && s.f - p.lastByF < 600 ? p.lastBy : -1;
      if (by < 0 && rivals.length === 1) by = rivals[0].i;
      if (by >= 0 && enemies(p, s.p[by]) && !s.practice) s.p[by].kos++;
      event(s, 'ko', Math.max(BLAST.l, Math.min(BLAST.r, p.x)), Math.max(BLAST.t, Math.min(BLAST.b, p.y)), p.i, by);
      if (s.practice) p.respawn = KO_WAIT_PRACTICE; else { p.stocks--; p.respawn = KO_WAIT; p.wpn = ''; } p.act = 'idle'; p.vx = 0; p.vy = 0; p.hitstun = 0; p.ko++; p.lastBy = -1;
      s.shake = 18;
    }
  }
  // one side left standing ends the match; if the last two go together it is a draw
  function checkOver(s) {
    if (s.practice || s.phase !== 'fight') return;
    const alive = s.p.filter(p => p.stocks > 0);
    if (alive.length && alive.some(p => p.team !== alive[0].team)) return;
    s.phase = 'end'; s.winner = alive.length ? alive[0].i : -1; s.endT = 0;
  }
  function dec(B) { if (B.j) B.j--; if (B.l) B.l--; if (B.h) B.h--; if (B.d) B.d--; if (B.t) B.t--; }

  // inputs: [in0, in1] with fields mx,my,jump,jp,lp,hp,dp,tp
  function step(s, inputs) {
    s.f++;
    if (s.shake > 0) s.shake = Math.max(0, s.shake - 0.8);
    if (s.phase === 'cd') {
      s.cd--; if (s.cd <= 0) { s.phase = 'fight'; event(s, 'go', 0, 0); }
      if (s.cd % 50 === 0 && s.cd > 0) event(s, 'tick', 0, 0, s.cd / 50);
      return;
    }
    if (s.phase === 'end') {
      s.endT = (s.endT || 0) + 1;
      const e = emptyInput();
      s.shots.length = 0;
      // after three seconds everything holds still, so every screen ends on the same picture. s.f keeps counting
      if (s.endT > END_SETTLE) { if (s.endT === END_SETTLE + 1) { for (const p of s.p) { p.vx = 0; p.vy = 0; } for (const it of s.items) { it.vx = 0; it.vy = 0; } } return; }
      for (const p of s.p) if (!p.respawn) stepFighter(s, p, e); // nobody comes back, which would reset their damage
      stepItems(s);
      return;
    }
    for (const p of s.rev ? s.p.slice().reverse() : s.p) stepFighter(s, p, inputs[p.i] || emptyInput());
    checkOver(s);
    if (s.phase === 'end') return;
    // find every hit first, so trades are fair to all sides
    const hits = [];
    for (const a of s.p) for (const b of s.p) if (canHurt(s, a, b)) { const h = findHit(a, b); if (h) hits.push([a, b, h]); }
    for (const [a, b, h] of hits) applyHit(s, a, b, h);
    stepShots(s);
    stepItems(s);
  }

  // ---------- bot ----------
  // rough area each signature covers, relative to the fighter, facing right: [x1, x2, y1, y2]
  const REACH = {};
  for (const id of MOVE_IDS) {
    const m = MOVES[id]; if (!m.sig) continue;
    let x1 = 1e9, x2 = -1e9, y1 = 1e9, y2 = -1e9;
    const add = (a, b, c, d) => { x1 = Math.min(x1, a); x2 = Math.max(x2, b); y1 = Math.min(y1, c); y2 = Math.max(y2, d); };
    let dx = 0;
    for (const mo of m.mo) dx += (mo.tp || 0) + (mo.vx || 0) * mo.len;
    for (const h of m.hits) add(h.box[0] - h.box[2] / 2 + Math.min(0, dx), h.box[0] + h.box[2] / 2 + Math.max(0, dx), h.box[1] - h.box[3] / 2, h.box[1] + h.box[3] / 2);
    for (const d of m.shots) {
      const T = Math.min(d.life, 45); let x = d.x, y = d.y, vx = d.vx, vy = d.vy;
      for (let t = 0; t <= T; t++) { if (t % 5 === 0) add(x - d.w / 2, x + d.w / 2, y - d.h / 2, Math.min(20, y + d.h / 2)); vx -= d.ret || 0; vy += d.g; x += vx; y += vy; if (y > -10) { y = -10; vy = 0; } }
      if (d.home) add(0, 360, -200, 0);
    }
    REACH[id] = [x1, x2, y1, y2];
  }

  // who a bot goes after: the closest rival, leaning towards the hurt ones, and it sticks with its choice
  function pickFoe(s, me, mem) {
    let best = null, bd = 1e9;
    for (const q of s.p) {
      if (!enemies(me, q) || q.stocks <= 0) continue;
      const d = Math.hypot(q.x - me.x, q.y - me.y) - Math.min(q.dmg, 150) * 0.8 + (q.respawn > 0 ? 2000 : 0) - (mem.foe === q.i ? 140 : 0) + (mem.rng || Math.random)(); // the last term settles exact ties, which used to go to the lower seat every time
      if (d < bd) { bd = d; best = q; }
    }
    if (best) mem.foe = best.i;
    return best;
  }
  function botInput(s, i, mem) {
    const me = s.p[i], c = CHARS[me.cid], { plats: PLATS } = world(s);
    const inp = emptyInput();
    const R = mem.rng || Math.random;
    mem.t = (mem.t || 0) + 1;
    if (me.respawn > 0 || s.phase !== 'fight') return inp;
    const foe = pickFoe(s, me, mem);
    if (!foe) return inp;
    const dx = foe.x - me.x, dy = foe.y - me.y, adx = Math.abs(dx);
    const main = PLATS[0];
    const offstage = me.x < main.x1 - 10 || me.x > main.x2 + 10 || (me.y > main.y + 5);
    if (offstage) {
      mem.down = 0;
      // under the island: get out past the ledge first, then come back over it
      const under = me.y > main.y + 5 && Math.abs(me.x) < main.x2 + c.w;
      inp.mx = (me.x < 0 ? 1 : -1) * (under ? -1 : 1);
      if (me.vy > 1 && mem.t % 9 === 0) { if (me.jumps > 0) inp.jp = true; else if (!me.recUsed && me.y > -60) { inp.my = -1; inp.hp = true; } }
      if (me.y > 80 && !me.recUsed && me.jumps === 0) { inp.my = -1; inp.hp = true; }
      inp.jump = true;
      return inp;
    }
    if (mem.down > 0) { mem.down--; inp.my = 1; return inp; }
    // gravity cancel: hang in the air, then strike with a ground move
    if (mem.gc) {
      if (me.act !== 'hover') { if (--mem.gcWait < 0) mem.gc = 0; return inp; }
      mem.gc = 0; const r = R();
      if (me.wpn) { inp.hp = true; if (r < 0.4) inp.mx = Math.sign(dx) || 1; else if (r > 0.75) inp.my = 1; }
      else { inp.lp = true; if (r < 0.6) inp.mx = Math.sign(dx) || 1; }
      return inp;
    }
    if (me.ground < 0 && me.act === 'idle' && me.dodgeCd === 0 && me.x > main.x1 && me.x < main.x2 && adx < 170 && dy > -70 && dy < 50 && mem.t % 6 === 0 && R() < 0.2) { inp.dp = true; mem.gc = 1; mem.gcWait = 3; return inp; }
    // go and get a weapon when unarmed and one is closer than the foe, or the foe is not an immediate threat
    if (!me.wpn && me.act !== 'hurt') {
      let best = null, bd = 1e9;
      for (const it of s.items) {
        if (it.st === 'thrown' || it.x < main.x1 || it.x > main.x2 || it.id === mem.skip) continue;
        const d = Math.abs(it.x - me.x) + Math.abs(it.y - me.y) * 0.8;
        if (d < bd) { bd = d; best = it; }
      }
      if (best && (bd < Math.hypot(dx, dy) + 160 || adx > 220)) {
        mem.seekT = mem.seek === best.id ? mem.seekT + 1 : 0; mem.seek = best.id;
        if (mem.seekT > 240) mem.skip = best.id; // can't get to it, stop trying
        if (canReach(me, best)) { inp.lp = mem.t % 4 === 0; return inp; }
        inp.mx = Math.abs(best.x - me.x) > 14 ? Math.sign(best.x - me.x) : 0;
        const above = best.y - me.y;
        if (above < -70 && best.st === 'rest' && Math.abs(best.x - me.x) < 120 && mem.t % 14 === 0 && (me.ground >= 0 || me.vy > 0)) inp.jp = true;
        if (above > 60 && me.ground > 0) mem.down = 12;
        inp.jump = me.vy < 0;
        return inp;
      }
    }
    if (foe.respawn > 0) { inp.mx = me.x > 30 ? -0.6 : me.x < -30 ? 0.6 : 0; return inp; }
    const foeAttacking = !!MOVES[foe.act] && adx < 140 && Math.abs(dy) < 120;
    if (foeAttacking && me.dodgeCd === 0 && R() < 0.06) { inp.dp = true; inp.mx = R() < 0.5 ? -(Math.sign(dx) || 1) : 0; /* dx / adx was 0 / 0 when they stood on the same spot */ return inp; }
    // signatures: pick one whose reach covers where the foe is
    if (me.wpn && me.ground >= 0 && me.act === 'idle' && mem.t % 5 === 0 && R() < (foe.dmg > 80 ? 0.85 : 0.5)) {
      const fits = [];
      for (const d of ['n', 's', 'd']) {
        const r = REACH[me.cid + '.' + me.wpn + '.' + d];
        const lead = foe.x + foe.vx * 10 - me.x, ax = d === 's' ? Math.abs(lead) : lead * me.face;
        const fy = dy - CHARS[foe.cid].h / 2;
        if (ax > r[0] - 20 && ax < r[1] + 10 && fy > r[2] - 40 && fy < r[3] + 30) fits.push(d);
      }
      if (fits.length) {
        const d = fits[Math.floor(R() * fits.length)];
        inp.hp = true;
        if (d === 'd') inp.my = 1; else if (d === 's') inp.mx = Math.sign(dx) || 1;
        return inp;
      }
    }
    if (me.wpn && me.act === 'idle' && adx > 200 && adx < 420 && Math.abs(dy) < 60 && mem.t % 40 === 0 && R() < 0.18) { inp.tp = true; inp.mx = Math.sign(dx); return inp; }
    const jab = MOVES[(me.wpn || 'fists') + '.jab'].hits[0].box;
    const wantDist = jab[0] + jab[2] / 2 + CHARS[foe.cid].w * 0.35; // stand where this weapon's jab reaches
    if (adx > wantDist) inp.mx = Math.sign(dx);
    else if (adx < 30) inp.mx = -Math.sign(dx) * 0.5;
    if (dy < -110 && me.ground >= 0 && mem.t % 20 === 0) inp.jp = true;
    if (dy > 120 && me.ground > 0 && mem.t % 30 === 0) mem.down = 12;
    inp.jump = me.vy < 0;
    // don't walk off the ledge after a foe who is out there
    if (me.ground === 0 && (me.x > main.x2 - 40 && inp.mx > 0 || me.x < main.x1 + 40 && inp.mx < 0)) inp.mx = inp.mx * 0.01;
    // with team damage on, hold a swing that would land on a team mate first
    const mate = s.teamDamage && s.p.some(q => q !== me && !enemies(me, q) && !q.respawn && Math.abs(q.y - me.y) < 90 && (q.x - me.x) * dx > 0 && Math.abs(q.x - me.x) < Math.min(adx, 150));
    const near = !mate && adx < wantDist + 40 && Math.abs(dy) < 110;
    if (near && me.act === 'idle' && mem.t % 7 === 0 && R() < (me.wpn && me.ground >= 0 && foe.dmg > 90 ? 0.25 : 0.7)) { // at high damage, wait for a signature
      const r = R();
      const heavy = !me.wpn && (foe.dmg > 70 ? r < 0.5 : r < 0.22) || me.wpn && me.ground < 0 && r < 0.2;
      if (dy < -70) { if (heavy) inp.mx = Math.sign(dx); else inp.my = -1; } else if (dy > 70 && me.ground < 0) inp.my = 1;
      else if (r < 0.4) inp.mx = Math.sign(dx);
      else if (r > 0.85 && me.ground >= 0) inp.my = 1;
      if (heavy) inp.hp = true; else inp.lp = true;
    }
    return inp;
  }

  // ---------- network snapshot ----------
  function r1(v) { return Math.round(v * 10) / 10; }
  function pack(s) {
    return { f: s.f, ph: s.phase, cd: s.cd, w: s.winner, sh: Math.round(s.shake), m: s.map, td: s.teamDamage ? 1 : 0, tm: s.p.map(p => p.team), k: s.p.map(p => p.kos),
      p: s.p.map(p => [Math.round(p.x), Math.round(p.y), r1(p.vx), r1(p.vy), p.face, ACT.indexOf(p.act), p.af, p.dmg, p.stocks,
        p.inv, p.respawn, p.flash, p.ground, p.hitstun, CHAR_IDS.indexOf(p.cid), p.float, p.jumps, p.wpn ? WEAPON_IDS.indexOf(p.wpn) : 0, p.hitlag, (p.gc ? 1 : 0) | (p.glide ? 2 : 0) | (p.dodgeCd > 0 ? 4 : 0)]),
      it: s.items.map(i => [i.id, Math.round(i.x), Math.round(i.y), r1(i.vx), r1(i.vy), ITEM_ST.indexOf(i.st), i.wait]),
      sn: s.shots.map(h => [h.id, h.o, h.m, h.k, Math.round(h.x), Math.round(h.y), r1(h.vx), r1(h.vy), h.dir, h.t, h.ph]),
      ev: s.ev.slice(-20).map(e => [e.id, e.f, e.t, e.x, e.y, e.a, e.b, e.c, e.d]) };
  }
  function unpack(o) {
    return { f: o.f, phase: o.ph, cd: o.cd, winner: o.w, shake: o.sh || 0, map: MAPS[o.m] ? o.m : 'sky', teamDamage: !!o.td,
      p: o.p.map((a, i) => ({ i, team: o.tm ? o.tm[i] : i, kos: o.k ? o.k[i] : 0, x: a[0], y: a[1], vx: a[2], vy: a[3], face: a[4], act: ACT[a[5]] || 'idle', af: a[6], dmg: a[7],
        stocks: a[8], inv: a[9], respawn: a[10], flash: a[11], ground: a[12], hitstun: a[13], cid: CHAR_IDS[a[14]] || 'juno', float: a[15], jumps: a[16], wpn: a[17] ? WEAPON_IDS[a[17]] : '', hitlag: a[18] || 0, gc: !!(a[19] & 1), glide: !!(a[19] & 2), dodgeCd: a[19] & 4 ? 1 : 0 })),
      items: (o.it || []).map(a => ({ id: a[0], x: a[1], y: a[2], vx: a[3], vy: a[4], st: ITEM_ST[a[5]], wait: a[6] })),
      shots: (o.sn || []).filter(a => MOVES[MOVE_IDS[a[2]]] && MOVES[MOVE_IDS[a[2]]].shots[a[3]]).map(a => ({ id: a[0], o: a[1], m: a[2], k: a[3], x: a[4], y: a[5], vx: a[6], vy: a[7], dir: a[8], t: a[9], ph: a[10] })),
      ev: (o.ev || []).map(e => ({ id: e[0], f: e[1], t: e[2], x: e[3], y: e[4], a: e[5], b: e[6], c: e[7] || 0, d: e[8] || 0 })) };
  }

  G.UD = { BLAST, PLATS, MAPS, MAP_IDS, world, newGame, enemies, canHurt, pickFoe, CHARS, CHAR_IDS, WEAPONS, WEAPON_IDS, MOVES, MOVE_IDS, ACT, REACH, frames, newMatch, step, emptyInput, botInput,
    hitboxes, hurtbox, shotBox, shotDef, canReach, reachable, pack, unpack };
})(typeof window !== 'undefined' ? window : globalThis);
