/* Online match logic, with no DOM and no transport, so node can run a host and several guests over a pretend bad network.
   The host runs the match. Guests send their controls and draw what the host sends back.
   A channel is anything with set(presence) and others() -> [{ presence }]. */
(function (G) {
  'use strict';
  const U = G.UD;
  const AWAY_MS = 1000; // a guest this long out of sight is covered by a bot
  const HOST_LOST_MS = 4000;
  const PAIRS = [[0, 1, 0, 1], [0, 0, 1, 1], [0, 1, 1, 0]]; // the three ways four players make two teams

  // a match setup: mode 'ffa' | 'teams', count 2..4, teamDamage, pairing 0..2, map (a map id or 'random')
  function config(o) {
    o = o || {};
    const mode = o.mode === 'teams' ? 'teams' : 'ffa';
    const count = mode === 'teams' ? 4 : Math.max(2, Math.min(4, o.count | 0 || 2));
    return { mode, count, teamDamage: mode === 'teams' && !!o.teamDamage, pairing: (o.pairing | 0) % 3, map: U.MAPS[o.map] || o.map === 'random' ? o.map : 'sky' };
  }
  const teamsFor = c => c.mode === 'teams' ? PAIRS[c.pairing].slice() : Array.from({ length: c.count }, (_, i) => i);
  const mapFor = (c, rand) => c.map === 'random' ? U.MAP_IDS[Math.floor(rand() * U.MAP_IDS.length)] : c.map;
  // fighters for the bots: ones nobody has picked
  function fill(picks, rand) {
    const out = picks.slice();
    for (let i = 0; i < out.length; i++) if (!U.CHARS[out[i]]) { const free = U.CHAR_IDS.filter(c => !out.includes(c)); out[i] = free[Math.floor(rand() * free.length)]; }
    return out;
  }

  // ---------- controls on the wire: [x, y, jumpHeld, presses of jump, light, heavy, dodge, throw, sequence] ----------
  const KEYS = ['j', 'l', 'h', 'd', 't'];
  const seat = () => ({ used: null, seq: -1, hold: U.emptyInput() });
  function decode(a, st) {
    if (!Array.isArray(a) || a.length < 9) return st.hold;
    const num = (v, lo, hi) => { v = +v; return isFinite(v) ? Math.max(lo, Math.min(hi, v)) : 0; };
    const seq = num(a[8], 0, 1e12);
    if (seq <= st.seq && st.seq - seq < 600) return st.hold; // an old or repeated packet: keep holding, press nothing
    if (seq < st.seq) st.used = null; // a fresh page: start counting again
    st.seq = seq;
    const cnt = {}; KEYS.forEach((k, i) => { cnt[k] = num(a[3 + i], 0, 1e9); });
    if (!st.used) st.used = Object.assign({}, cnt);
    const inp = { mx: num(a[0], -100, 100) / 100, my: num(a[1], -100, 100) / 100, jump: !!a[2] };
    for (const k of KEYS) { inp[k + 'p'] = cnt[k] > st.used[k]; st.used[k] = cnt[k]; }
    st.hold = Object.assign({}, inp, { jp: false, lp: false, hp: false, dp: false, tp: false });
    return inp;
  }

  // ---------- host ----------
  // o: { ch, me, pick, config, rand, mid }
  function makeHost(o) {
    const rand = o.rand || Math.random;
    const h = { cfg: config(o.config), s: null, mid: 0, v: 1, steps: 0, ready: false, waiting: [],
      slots: [] }; // slot: { id: client id or null for a bot, pick, away, lastSeen, seat, mem, human }
    const brain = () => ({ rng: rand }); // bots roll the host's dice, so a seeded test repeats exactly
    const blank = () => ({ id: null, pick: null, away: false, lastSeen: 0, seat: seat(), mem: brain(), human: false });
    h.slots.push(Object.assign(blank(), { id: o.me, pick: o.pick, human: true }));
    const resize = () => { while (h.slots.length < h.cfg.count) h.slots.push(blank()); while (h.slots.length > h.cfg.count) { const x = h.slots.pop(); if (x.id) h.waiting.push(x.id); } };
    resize();
    const guests = () => {
      const map = new Map();
      for (const p of o.ch.others()) { const pr = p.presence; if (pr && pr.role === 'guest' && typeof pr.me === 'string' && pr.me !== o.me && !map.has(pr.me)) map.set(pr.me, pr); }
      return map;
    };
    let here = new Map();

    function seatGuests(now) {
      let changed = false;
      for (let i = 1; i < h.slots.length; i++) {
        const x = h.slots[i]; if (!x.id) continue;
        const pr = here.get(x.id);
        if (pr) {
          x.lastSeen = now;
          if (x.away) { x.away = false; changed = true; }
          if (!h.s && U.CHARS[pr.pick] && x.pick !== pr.pick) { x.pick = pr.pick; changed = true; }
        } else if (now - x.lastSeen > AWAY_MS) {
          if (!h.s) { h.slots[i] = blank(); changed = true; } // before a match they simply leave the list
          else if (!x.away) { x.away = true; x.seat = seat(); x.mem = brain(); changed = true; } // during one, a bot covers
        }
      }
      h.waiting = h.waiting.filter(id => here.has(id));
      for (const [id, pr] of here) {
        if (h.slots.some(x => x.id === id)) continue;
        // a free place before the match; during it, only the place of someone who left
        const i = h.slots.findIndex((x, k) => k > 0 && (h.s ? x.away : !x.id));
        if (i > 0) {
          const x = h.slots[i];
          Object.assign(x, { id, pick: h.s ? x.pick : U.CHARS[pr.pick] ? pr.pick : null, away: false, human: true, lastSeen: now, seat: seat(), mem: brain() });
          h.waiting = h.waiting.filter(w => w !== id); changed = true;
        } else if (!h.waiting.includes(id)) { h.waiting.push(id); changed = true; }
      }
      if (changed) h.v++;
    }

    h.setConfig = (patch) => {
      if (h.s) return;
      h.cfg = config(Object.assign({}, h.cfg, patch)); resize(); h.v++;
    };
    h.start = () => {
      // anyone waiting takes a bot's place, and whoever has gone gives theirs up
      for (let i = 1; i < h.slots.length; i++) if (h.slots[i].away) h.slots[i] = blank();
      for (const id of h.waiting.slice()) {
        const i = h.slots.findIndex((x, k) => k > 0 && !x.id), pr = here.get(id);
        if (i > 0 && pr) { Object.assign(h.slots[i], { id, pick: pr.pick, human: true, lastSeen: h.now || 0 }); h.waiting = h.waiting.filter(w => w !== id); }
      }
      for (const x of h.slots) { x.seat = seat(); x.mem = brain(); x.human = !!x.id; if (x.id && x.id !== o.me && here.get(x.id) && U.CHARS[here.get(x.id).pick]) x.pick = here.get(x.id).pick; }
      const cids = fill(h.slots.map(x => x.pick), rand);
      h.s = U.newGame(cids, { teams: teamsFor(h.cfg), teamDamage: h.cfg.teamDamage, map: mapFor(h.cfg, rand), seed: (rand() * 0x7fffffff) | 0 });
      h.mid = Math.max(h.mid + 1, o.mid || 1); h.ready = false; h.steps = 0; h.v++;
    };
    h.lobby = () => ({ v: h.v, mode: h.cfg.mode, count: h.cfg.count, td: h.cfg.teamDamage ? 1 : 0, pairing: h.cfg.pairing, map: h.cfg.map, playing: !!h.s,
      slots: h.slots.map(x => ({ id: x.id, pick: x.pick, away: x.away })), wait: h.waiting.slice(0, 4) });
    // guests (present ones) still to press Rematch
    h.unready = () => h.slots.filter((x, i) => i > 0 && x.id && !x.away && !(here.get(x.id) && here.get(x.id).rm === h.mid)).length;
    // Rematch starts once everyone still here has asked. Pressing it a second time starts without them.
    h.rematch = () => { if (!h.s || h.s.phase !== 'end') return false; if (h.ready || !h.unready()) { h.start(); return true; } h.ready = true; return false; };

    // call once per simulation step. input: the host player's own controls
    h.tick = (now, input) => {
      h.now = now; here = guests(); seatGuests(now);
      const s = h.s; if (!s) return;
      const inputs = h.slots.map((x, i) => {
        if (i === 0) return input || U.emptyInput();
        if (x.id && !x.away) { const pr = here.get(x.id); return pr ? decode(pr.in, x.seat) : x.seat.hold; }
        return U.botInput(s, i, x.mem);
      });
      U.step(s, inputs); h.steps++;
      if (s.phase === 'end' && h.ready && !h.unready()) h.start();
    };
    // send the state. With three or four players it goes every other step, which halves what the host uploads
    h.publish = (force) => {
      if (h.s && !force && h.s.p.length > 2 && h.steps % 2 && h.v === h.sentV) return;
      h.sentV = h.v;
      o.ch.set({ role: 'host', me: o.me, mid: h.mid, lob: h.lobby(), rmh: h.ready ? h.mid : 0, s: h.s ? U.pack(h.s) : null });
    };
    return h;
  }

  // ---------- guest ----------
  // o: { ch, me, pick }
  function makeGuest(o) {
    const g = { lob: null, index: -1, mid: 0, rm: 0, rmh: 0, hostSeen: 0, hostMe: null, snaps: [], renderF: null, lastF: -1, lastAt: 0, evQ: [], lastEv: 0, seq: 0, started: false };
    const hello = () => ({ role: 'guest', me: o.me, pick: o.pick, rm: g.rm });
    o.ch.set(Object.assign(hello(), { in: null }));
    // a: [x, y, jumpHeld, five press counters]
    g.send = (a) => { o.ch.set(Object.assign(hello(), { in: a.concat(++g.seq) })); };
    g.rematch = () => { g.rm = g.mid; o.ch.set(hello()); };
    g.lost = (now) => g.hostSeen > 0 && now - g.hostSeen > HOST_LOST_MS;
    // read what the host last sent. Sets g.started when a new match begins
    g.poll = (now) => {
      g.started = false;
      o.ch.set(hello()); // every time: in the lobby this is all the host hears, and any one packet can be lost
      const host = o.ch.others().map(p => p.presence).find(p => p && p.role === 'host');
      if (!host) return false;
      g.hostSeen = now;
      if (host.lob && (!g.lob || host.lob.v >= g.lob.v)) {
        g.lob = host.lob;
        g.index = g.lob.slots.findIndex(x => x.id === o.me);
      }
      if (typeof host.rmh === 'number') g.rmh = host.rmh;
      if (typeof host.mid !== 'number' || host.mid < g.mid || g.index < 0 || !host.s) return true;
      if (host.mid > g.mid) { g.mid = host.mid; g.snaps = []; g.renderF = null; g.lastF = -1; g.evQ = []; g.lastEv = 0; g.started = true; }
      const s = host.s;
      if (typeof s.f === 'number' && s.f > g.lastF) {
        let st; try { st = U.unpack(s); } catch (e) { return true; }
        if (!st.p || st.p.length < 2 || st.p.length > 4) return true;
        // joining late: don't replay everything that already happened
        if (g.lastF < 0) g.lastEv = st.ev.length ? st.ev[st.ev.length - 1].id : 0;
        g.lastF = s.f; g.lastAt = now;
        g.snaps.push({ f: s.f, s: st }); if (g.snaps.length > 40) g.snaps.shift();
        for (const e of st.ev) if (e.id > g.lastEv) { g.lastEv = e.id; g.evQ.push(e); }
      }
      return true;
    };
    // the state to draw now, a few frames behind the host, plus the events that have come due
    g.view = (now, dt) => {
      const S = g.snaps; if (!S.length) return null;
      const latest = S[S.length - 1], L = latest.s;
      const target = latest.f + (now - g.lastAt) / 16.67 - (L.p.length > 2 ? 6 : 5);
      if (g.renderF === null || Math.abs(target - g.renderF) > 25) g.renderF = target;
      else g.renderF += dt * 60 + (target - g.renderF) * 0.08;
      const rf = g.renderF;
      let a = S[0], b = S[0];
      for (let i = 0; i < S.length; i++) { if (S[i].f <= rf) a = S[i]; if (S[i].f > rf) { b = S[i]; break; } b = S[i]; }
      const k = b.f > a.f ? Math.max(0, Math.min(1, (rf - a.f) / (b.f - a.f))) : 0;
      const nx = Math.min(4, (now - g.lastAt) / 16.67);
      const nudge = q => Object.assign({}, q, { x: q.x + q.vx * nx, y: q.y + q.vy * nx });
      const view = { f: Math.round(rf), phase: a.s.phase, cd: a.s.cd, winner: a.s.winner, shake: a.s.shake, map: L.map, teamDamage: L.teamDamage,
        items: L.items.map(nudge), shots: L.shots.map(nudge), p: [] };
      for (let i = 0; i < L.p.length; i++) {
        let p;
        if (i === g.index) { // my own fighter: newest state, nudged forward so it feels quicker
          const q = L.p[i]; p = Object.assign({}, q);
          if (!q.respawn && q.float <= 0 && !q.hitlag) { p.x = q.x + q.vx * nx; p.y = Math.min(q.ground >= 0 ? q.y : 1e9, q.y + q.vy * nx); }
        } else {
          const pa = a.s.p[i], pb = b.s.p[i]; p = Object.assign({}, pa);
          if (Math.abs(pb.x - pa.x) <= 300 && Math.abs(pb.y - pa.y) <= 300) { p.x = pa.x + (pb.x - pa.x) * k; p.y = pa.y + (pb.y - pa.y) * k; }
        }
        // lives, damage and the result are never held back
        p.stocks = L.p[i].stocks; p.dmg = L.p[i].dmg; p.kos = L.p[i].kos;
        view.p.push(p);
      }
      if (L.phase === 'end') { view.phase = 'end'; view.winner = L.winner; }
      const events = [];
      while (g.evQ.length && (g.evQ[0].f <= rf + 1 || L.phase === 'end')) events.push(g.evQ.shift());
      if (g.evQ.length > 40) g.evQ.splice(0, g.evQ.length - 40);
      return { view, events };
    };
    return g;
  }

  G.UDN = { makeHost, makeGuest, config, teamsFor, mapFor, fill, decode, seat, PAIRS, HOST_LOST_MS };
})(typeof window !== 'undefined' ? window : globalThis);
