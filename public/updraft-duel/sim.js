/* Updraft Duel - game simulation (pure logic, no DOM). Runs the same in the browser and in node. */
(function (G) {
  'use strict';
  const BLAST = { l: -1180, r: 1180, t: -1050, b: 780 };
  const PLATS = [
    { x1: -440, x2: 440, y: 0, solid: true, depth: 64 },
    { x1: -340, x2: -150, y: -175 },
    { x1: 150, x2: 340, y: -175 },
    { x1: -95, x2: 95, y: -330 }
  ];

  const CHARS = {
    gravel: { name: 'Gravel', blurb: 'Stone brawler. Slow, heavy, hits like a rockslide.', color: '#e9803f', dark: '#7a3d1c',
      w: 72, h: 90, walk: 5.4, air: 4.7, accel: 0.95, airAccel: 0.42, grav: 0.74, fall: 13, ffall: 18,
      jump: 15.6, ajump: 13.6, airJumps: 2, weight: 1.25, pow: 1.12, spd: 1.12, rise: 16.5,
      stats: { power: 5, speed: 2, jumps: 2 } },
    juno: { name: 'Juno', blurb: 'Staff fighter. Good at everything, great reach.', color: '#e0457b', dark: '#6d1838',
      w: 58, h: 86, walk: 6.4, air: 5.5, accel: 1.1, airAccel: 0.55, grav: 0.66, fall: 12, ffall: 17,
      jump: 15.2, ajump: 13.2, airJumps: 2, weight: 1.0, pow: 1.0, spd: 1.0, rise: 17,
      stats: { power: 3, speed: 3, jumps: 3 } },
    wisp: { name: 'Wisp', blurb: 'Wind sprite. Very fast, three air jumps, light as a leaf.', color: '#2fc6b4', dark: '#0d5a52',
      w: 52, h: 76, walk: 7.6, air: 6.3, accel: 1.35, airAccel: 0.72, grav: 0.56, fall: 10.5, ffall: 15.5,
      jump: 14.4, ajump: 12.4, airJumps: 3, weight: 0.88, pow: 0.9, spd: 0.84, rise: 15.5,
      stats: { power: 2, speed: 5, jumps: 5 } }
  };
  const CHAR_IDS = ['gravel', 'juno', 'wisp'];

  // hb: [x offset (times facing), y center offset from feet, w, h]; frames: s startup, a active, e endlag
  const MOVES = {
    jab:    { s: 4, a: 3, e: 8, hb: [26, -50, 46, 30], d: 4, kb: 4, g: 4, ang: 35 },
    sLt:    { s: 6, a: 4, e: 12, hb: [36, -46, 56, 28], d: 6, kb: 5, g: 7, ang: 25, lunge: 7 },
    uLt:    { s: 5, a: 5, e: 12, hb: [6, -102, 60, 46], d: 6, kb: 6, g: 7, ang: 86 },
    dLt:    { s: 5, a: 4, e: 12, hb: [38, -14, 62, 22], d: 5, kb: 5, g: 5, ang: 18 },
    nAir:   { s: 4, a: 8, e: 10, hb: [0, -46, 100, 76], d: 6, kb: 5, g: 6, ang: 45, air: 1 },
    sAir:   { s: 6, a: 5, e: 12, hb: [42, -48, 60, 36], d: 8, kb: 6, g: 9, ang: 35, air: 1 },
    uAir:   { s: 5, a: 6, e: 12, hb: [0, -106, 72, 42], d: 7, kb: 6, g: 8, ang: 82, air: 1 },
    dAir:   { s: 7, a: 6, e: 14, hb: [0, 8, 54, 40], d: 8, kb: 5, g: 8, ang: -72, air: 1 },
    sHv:    { s: 14, a: 5, e: 22, hb: [50, -50, 74, 42], d: 15, kb: 8, g: 18, ang: 38, lunge: 5, heavy: 1 },
    uHv:    { s: 12, a: 6, e: 22, hb: [0, -112, 84, 62], d: 14, kb: 8, g: 16, ang: 87, heavy: 1 },
    dHv:    { s: 12, a: 6, e: 22, hb: [0, -18, 160, 30], d: 12, kb: 7, g: 14, ang: 22, both: 1, heavy: 1 },
    sAirHv: { s: 11, a: 5, e: 20, hb: [48, -48, 72, 46], d: 13, kb: 8, g: 16, ang: 42, air: 1, heavy: 1 },
    dAirHv: { s: 8, a: 40, e: 16, hb: [0, 0, 66, 52], d: 12, kb: 7, g: 14, ang: -80, air: 1, pound: 1, heavy: 1 },
    rec:    { s: 3, a: 14, e: 12, hb: [0, -92, 74, 74], d: 9, kb: 7, g: 8, ang: 80, air: 1, rec: 1, heavy: 1 }
  };
  const MOVE_IDS = Object.keys(MOVES);
  const ACT = ['idle', 'spot', 'roll', 'adodge', 'land', 'hurt'].concat(MOVE_IDS); // index used on the wire

  function frames(m, c) {
    const k = c.spd;
    const s = Math.max(2, Math.round(m.s * k)), a = m.a, e = Math.max(4, Math.round(m.e * k));
    return { s, a, e, t: s + a + e };
  }

  function makeFighter(i, cid) {
    return { i, cid, x: i === 0 ? -170 : 170, y: -175, vx: 0, vy: 0, face: i === 0 ? 1 : -1,
      ground: i === 0 ? 1 : 2, jumps: CHARS[cid].airJumps, dmg: 0, stocks: 3, act: 'idle', af: 0,
      hitstun: 0, inv: 0, dodgeCd: 0, recUsed: false, adodged: false, drop: 0, respawn: 0, hitlag: 0,
      hitId: 0, hitBy: -1, buf: { j: 0, l: 0, h: 0, d: 0 }, jumpHeld: false, float: 0, flash: 0, ko: 0 };
  }

  function newMatch(c0, c1, stocks) {
    const s = { f: 0, phase: 'cd', cd: 150, winner: -1, p: [makeFighter(0, c0), makeFighter(1, c1)], ev: [], evId: 0, shake: 0 };
    s.p.forEach(p => { p.stocks = stocks || 3; });
    return s;
  }

  function emptyInput() { return { mx: 0, my: 0, jump: false, jp: false, lp: false, hp: false, dp: false }; }

  function event(s, type, x, y, a, b) {
    s.evId++;
    s.ev.push({ id: s.evId, f: s.f, t: type, x: Math.round(x), y: Math.round(y), a: a || 0, b: b || 0 });
    if (s.ev.length > 12) s.ev.shift();
  }

  function onPlat(p, c, pl) { return p.x + c.w * 0.3 > pl.x1 && p.x - c.w * 0.3 < pl.x2; }

  function startAct(s, p, name) {
    p.act = name; p.af = 0; p.hitId++;
    const c = CHARS[p.cid];
    const m = MOVES[name];
    if (m) {
      if (m.lunge && p.ground >= 0) p.vx = p.face * m.lunge * (c.walk / 6.4);
      if (m.rec) { p.vy = -c.rise; p.recUsed = true; p.jumps = 0; p.ground = -1; event(s, 'rec', p.x, p.y, p.i); }
      else event(s, 'swing', p.x, p.y, m.heavy ? 1 : 0, p.i);
    }
  }

  function chooseAttack(p, inp, heavy) {
    const up = inp.my < -0.5, down = inp.my > 0.55, side = Math.abs(inp.mx) > 0.45;
    if (side) p.face = inp.mx > 0 ? 1 : -1;
    if (p.ground >= 0) {
      if (heavy) return up ? 'uHv' : down ? 'dHv' : 'sHv';
      return up ? 'uLt' : down ? 'dLt' : side ? 'sLt' : 'jab';
    }
    if (heavy) {
      if (up) return p.recUsed ? null : 'rec';
      return down ? 'dAirHv' : 'sAirHv';
    }
    return up ? 'uAir' : down ? 'dAir' : side ? 'sAir' : 'nAir';
  }

  function hurtbox(p) { const c = CHARS[p.cid]; return [p.x - c.w / 2, p.y - c.h, p.x + c.w / 2, p.y]; }
  function hitbox(p) {
    const m = MOVES[p.act]; if (!m) return null;
    const c = CHARS[p.cid], fr = frames(m, c);
    if (p.af < fr.s || p.af >= fr.s + fr.a) return null;
    if (m.pound && p.af >= fr.s + fr.a) return null;
    const sc = Math.sqrt(c.w / 58);
    const cx = p.x + m.hb[0] * p.face * sc, cy = p.y + m.hb[1] * (c.h / 86);
    const w = m.hb[2] * sc, h = m.hb[3] * sc;
    return [cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2];
  }
  function overlap(a, b) { return a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1]; }

  function tryHit(s, a, b) {
    if (b.respawn > 0 || b.inv > 0) return;
    const hb = hitbox(a); if (!hb) return;
    if (b.hitBy === a.i * 100000 + a.hitId) return;
    if (!overlap(hb, hurtbox(b))) return;
    const m = MOVES[a.act], ca = CHARS[a.cid], cb = CHARS[b.cid];
    b.hitBy = a.i * 100000 + a.hitId;
    const d = Math.round(m.d * ca.pow);
    b.dmg = Math.min(999, b.dmg + d);
    let v = (m.kb * 0.9 + b.dmg * m.g / 135) * ca.pow / cb.weight;
    let dir = a.face;
    if (m.both || m.ang === 82 || m.ang === 86 || m.ang === 87 || m.rec || m === MOVES.nAir) dir = b.x >= a.x ? 1 : -1;
    let ang = m.ang * Math.PI / 180;
    b.vx = Math.cos(ang) * v * dir;
    b.vy = -Math.sin(ang) * v;
    if (b.ground >= 0 && b.vy > 0) b.vy = -b.vy * 0.55; // spike on the ground pops up
    if (b.vy < -1) b.ground = -1;
    b.hitstun = Math.min(70, Math.floor(v * 1.7) + 6);
    b.act = 'hurt'; b.af = 0;
    const lag = Math.min(12, 3 + Math.floor(d / 3));
    a.hitlag = lag; b.hitlag = lag;
    b.flash = 10;
    b.recUsed = false; // getting hit restores recovery so you can come back
    b.jumps = Math.max(b.jumps, 1);
    b.adodged = false;
    const hx = (Math.max(hb[0], hurtbox(b)[0]) + Math.min(hb[2], hurtbox(b)[2])) / 2;
    const hy = (Math.max(hb[1], hurtbox(b)[1]) + Math.min(hb[3], hurtbox(b)[3])) / 2;
    event(s, 'hit', hx, hy, Math.round(v), b.i);
    s.shake = Math.max(s.shake, Math.min(14, v * 0.5));
    if (m.pound) { a.act = 'sAir'; a.af = frames(MOVES.sAir, ca).s + 5; a.vy = -6; }
  }

  function stepFighter(s, p, inp, foe) {
    const c = CHARS[p.cid];
    if (p.flash > 0) p.flash--;
    if (p.respawn > 0) {
      p.respawn--;
      if (p.respawn === 0) {
        p.x = p.i === 0 ? -60 : 60; p.y = -440; p.vx = 0; p.vy = 0; p.dmg = 0; p.act = 'idle'; p.af = 0;
        p.inv = 110; p.float = 70; p.jumps = c.airJumps; p.recUsed = false; p.adodged = false; p.ground = -1; p.hitstun = 0;
        event(s, 'spawn', p.x, p.y, p.i);
      }
      return;
    }
    if (p.hitlag > 0) { p.hitlag--; return; }
    if (p.inv > 0) p.inv--;
    if (p.dodgeCd > 0) p.dodgeCd--;
    if (p.drop > 0) p.drop--;
    // input buffer
    const B = p.buf;
    if (inp.jp) B.j = 7; if (inp.lp) B.l = 7; if (inp.hp) B.h = 7; if (inp.dp) B.d = 7;
    p.jumpHeld = inp.jump;

    if (p.float > 0) {
      p.float--;
      if (Math.abs(inp.mx) > 0.3 || inp.my > 0.5 || B.j || B.l || B.h || B.d) p.float = 0;
      else { p.vx = 0; p.vy = 0; dec(B); return; }
    }

    const m = MOVES[p.act];
    // drop through soft platform
    if (p.ground > 0 && inp.my > 0.75 && inp.dpress && p.act === 'idle') { p.ground = -1; p.drop = 12; p.y += 2; }

    let actionable = false;
    if (p.act === 'hurt') {
      p.hitstun--;
      if (p.hitstun <= 0) { p.act = 'idle'; p.af = 0; }
    } else if (m) {
      p.af++;
      const fr = frames(m, c);
      if (m.pound) {
        if (p.af >= fr.s && p.af < fr.s + fr.a) { p.vy = 17; p.vx *= 0.9; if (p.ground >= 0) { p.af = fr.s + fr.a; event(s, 'pound', p.x, p.y, p.i); s.shake = Math.max(s.shake, 5); } }
        else if (p.af < fr.s) { p.vy = Math.min(p.vy, 0) * 0.5; }
      }
      if (p.af >= fr.t) { p.act = 'idle'; p.af = 0; }
    } else if (p.act === 'spot' || p.act === 'roll' || p.act === 'adodge' || p.act === 'land') {
      p.af++;
      const len = p.act === 'spot' ? 20 : p.act === 'roll' ? 24 : p.act === 'adodge' ? 22 : 5;
      if (p.act === 'roll') p.vx = p.af < 16 ? p.rollDir * 9 : p.vx * 0.6;
      if (p.act === 'adodge') { if (p.af < 12) { p.vx = p.dx * 11; p.vy = p.dy * 11; } else { p.vx *= 0.8; p.vy *= 0.8; } }
      if (p.af >= len) { p.act = 'idle'; p.af = 0; }
    } else {
      p.af++;
      actionable = true;
    }

    if (actionable) {
      if (B.d && p.dodgeCd === 0 && !(p.ground < 0 && p.adodged)) {
        B.d = 0;
        if (p.ground >= 0) {
          if (Math.abs(inp.mx) > 0.4) { p.act = 'roll'; p.rollDir = inp.mx > 0 ? 1 : -1; p.inv = 16; }
          else { p.act = 'spot'; p.inv = 16; p.vx = 0; }
        } else {
          let dx = inp.mx, dy = inp.my; const L = Math.hypot(dx, dy);
          if (L < 0.3) { dx = 0; dy = 0; } else { dx /= L; dy /= L; }
          p.dx = dx; p.dy = dy; p.act = 'adodge'; p.inv = 14; p.adodged = true;
        }
        p.af = 0; p.dodgeCd = 62; event(s, 'dodge', p.x, p.y, p.i);
      } else if (B.h || B.l) {
        const heavy = !!B.h; B.h = 0; B.l = 0;
        const name = chooseAttack(p, inp, heavy);
        if (name) startAct(s, p, name);
      } else if (B.j) {
        if (p.ground >= 0) { B.j = 0; p.vy = -c.jump; p.ground = -1; event(s, 'jump', p.x, p.y, 0, p.i); }
        else if (p.jumps > 0) { B.j = 0; p.jumps--; p.vy = -c.ajump; p.vx = inp.mx * c.air; event(s, 'jump', p.x, p.y, 1, p.i); }
      }
    }
    dec(B);

    // movement
    const busyGround = p.ground >= 0 && MOVES[p.act];
    if (p.act === 'hurt') {
      p.vx *= 0.965; p.vx += inp.mx * 0.12;
      p.vy = p.vy * 0.975 + c.grav;
      if (p.vy > c.ffall * 1.2) p.vy = c.ffall * 1.2;
    } else if (p.act === 'adodge' && p.af < 12) {
      // velocity set above
    } else if (p.ground >= 0) {
      if (p.act === 'idle' || p.act === 'land') {
        if (Math.abs(inp.mx) > 0.25 && p.act === 'idle') {
          const t = inp.mx * c.walk;
          p.vx += Math.sign(t - p.vx) * Math.min(Math.abs(t - p.vx), c.accel);
          p.face = inp.mx > 0 ? 1 : -1;
        } else p.vx *= 0.72;
      } else if (busyGround && !(MOVES[p.act].lunge && p.af < 8)) p.vx *= 0.8;
      else if (p.act === 'spot') p.vx = 0;
      p.vy = 0;
    } else {
      const m2 = MOVES[p.act];
      if (!(m2 && m2.pound && p.af >= frames(m2, c).s)) {
        const t = inp.mx * c.air;
        if (Math.abs(inp.mx) > 0.15) p.vx += Math.sign(t - p.vx) * Math.min(Math.abs(t - p.vx), c.airAccel);
        else p.vx *= 0.985;
        let g = c.grav;
        if (p.vy < 0 && !p.jumpHeld && p.act === 'idle') g *= 1.9; // short hop when jump released early
        if (m2 && m2.rec && p.af < 10) g *= 0.4;
        p.vy += g;
        const cap = inp.my > 0.6 && p.vy > 0 && p.act === 'idle' ? c.ffall : c.fall;
        if (p.vy > cap) p.vy = inp.my > 0.6 && p.vy > 0 ? Math.min(p.vy + 2, cap) : cap;
      }
    }

    // integrate + collide
    const py = p.y, px = p.x;
    p.x += p.vx; p.y += p.vy;
    if (p.ground >= 0) {
      const pl = PLATS[p.ground];
      if (!onPlat(p, c, pl)) { p.ground = -1; }
      else p.y = pl.y;
    }
    if (p.ground < 0) {
      for (let k = 0; k < PLATS.length; k++) {
        const pl = PLATS[k];
        if (p.vy >= 0 && py <= pl.y + 0.5 && p.y >= pl.y && onPlat(p, c, pl) && (pl.solid || p.drop === 0)) {
          if (p.act === 'hurt' && p.vy > 7) { p.y = pl.y; p.vy = -p.vy * 0.45; event(s, 'bounce', p.x, p.y, p.i); break; }
          p.y = pl.y; p.vy = 0; p.ground = k; p.jumps = c.airJumps; p.recUsed = false; p.adodged = false;
          const mm = MOVES[p.act];
          if (mm && mm.air && !mm.pound) { p.act = 'land'; p.af = 0; }
          else if (p.act === 'adodge') { p.act = 'land'; p.af = 0; }
          if (p.act === 'hurt') { p.act = 'idle'; p.hitstun = 0; }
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
      event(s, 'ko', Math.max(BLAST.l, Math.min(BLAST.r, p.x)), Math.max(BLAST.t, Math.min(BLAST.b, p.y)), p.i, foe.i);
      p.stocks--; p.respawn = 75; p.act = 'idle'; p.vx = 0; p.vy = 0; p.hitstun = 0; p.ko++;
      s.shake = 18;
      if (p.stocks <= 0) { s.phase = 'end'; s.winner = foe.i; s.endT = 0; }
    }
  }
  function dec(B) { if (B.j) B.j--; if (B.l) B.l--; if (B.h) B.h--; if (B.d) B.d--; }

  // inputs: [in0, in1] with fields mx,my,jump,jp,lp,hp,dp,dpress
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
      stepFighter(s, s.p[0], e, s.p[1]); stepFighter(s, s.p[1], e, s.p[0]);
      return;
    }
    const [a, b] = s.p;
    stepFighter(s, a, inputs[0], b);
    stepFighter(s, b, inputs[1], a);
    tryHit(s, a, b);
    tryHit(s, b, a);
  }

  // ---------- bot ----------
  function botInput(s, i, mem) {
    const me = s.p[i], foe = s.p[1 - i], c = CHARS[me.cid];
    const inp = emptyInput();
    mem.t = (mem.t || 0) + 1;
    if (me.respawn > 0 || s.phase !== 'fight') return inp;
    const dx = foe.x - me.x, dy = foe.y - me.y, adx = Math.abs(dx);
    const main = PLATS[0];
    const offstage = me.x < main.x1 - 10 || me.x > main.x2 + 10 || (me.y > main.y + 5);
    if (offstage) {
      inp.mx = me.x < 0 ? 1 : -1;
      if (me.vy > 1 && mem.t % 9 === 0) { if (me.jumps > 0) inp.jp = true; else if (!me.recUsed && me.y > -60) { inp.my = -1; inp.hp = true; } }
      if (me.y > 80 && !me.recUsed && me.jumps === 0) { inp.my = -1; inp.hp = true; }
      inp.jump = true;
      return inp;
    }
    if (foe.respawn > 0) { inp.mx = me.x > 30 ? -0.6 : me.x < -30 ? 0.6 : 0; return inp; }
    const foeAttacking = !!MOVES[foe.act] && adx < 140 && Math.abs(dy) < 120;
    if (foeAttacking && me.dodgeCd === 0 && Math.random() < 0.06) { inp.dp = true; inp.mx = Math.random() < 0.5 ? -dx / adx : 0; return inp; }
    const wantDist = 60 + c.w * 0.4;
    if (adx > wantDist) inp.mx = Math.sign(dx);
    else if (adx < 30) inp.mx = -Math.sign(dx) * 0.5;
    if (dy < -110 && me.ground >= 0 && mem.t % 20 === 0) inp.jp = true;
    if (dy > 120 && me.ground > 0 && mem.t % 30 === 0) { inp.my = 1; inp.dpress = true; }
    inp.jump = me.vy < 0;
    const near = adx < wantDist + 40 && Math.abs(dy) < 110;
    if (near && me.act === 'idle' && mem.t % 7 === 0 && Math.random() < 0.7) {
      const r = Math.random();
      const heavy = foe.dmg > 70 ? r < 0.5 : r < 0.22;
      if (dy < -70) inp.my = -1; else if (dy > 70 && me.ground < 0) inp.my = 1;
      else if (r < 0.4) inp.mx = Math.sign(dx);
      if (heavy) inp.hp = true; else inp.lp = true;
    }
    return inp;
  }

  // ---------- network snapshot ----------
  function r1(v) { return Math.round(v * 10) / 10; }
  function pack(s) {
    return { f: s.f, ph: s.phase, cd: s.cd, w: s.winner, sh: Math.round(s.shake),
      p: s.p.map(p => [Math.round(p.x), Math.round(p.y), r1(p.vx), r1(p.vy), p.face, ACT.indexOf(p.act), p.af, p.dmg, p.stocks,
        p.inv, p.respawn, p.flash, p.ground, p.hitstun, CHAR_IDS.indexOf(p.cid), p.float, p.jumps]),
      ev: s.ev.slice(-8).map(e => [e.id, e.f, e.t, e.x, e.y, e.a, e.b]) };
  }
  function unpack(o) {
    return { f: o.f, phase: o.ph, cd: o.cd, winner: o.w, shake: o.sh || 0,
      p: o.p.map((a, i) => ({ i, x: a[0], y: a[1], vx: a[2], vy: a[3], face: a[4], act: ACT[a[5]] || 'idle', af: a[6], dmg: a[7],
        stocks: a[8], inv: a[9], respawn: a[10], flash: a[11], ground: a[12], hitstun: a[13], cid: CHAR_IDS[a[14]] || 'juno', float: a[15], jumps: a[16] })),
      ev: (o.ev || []).map(e => ({ id: e[0], f: e[1], t: e[2], x: e[3], y: e[4], a: e[5], b: e[6] })) };
  }

  G.UD = { BLAST, PLATS, CHARS, CHAR_IDS, MOVES, ACT, frames, newMatch, step, emptyInput, botInput, hitbox, hurtbox, pack, unpack };
})(typeof window !== 'undefined' ? window : globalThis);
