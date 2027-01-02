/* Rendering, controls, menus and online play */
{
  'use strict';
  const GAME = window.GAME;
  document.querySelector('h1').textContent = GAME.name;
  const U = window.UD;
  const { CHARS, CHAR_IDS, WEAPONS, MOVES } = U, N = window.UDN;
  const A = window.UDA, J = window.UDJ, K = window.UDK, hexA = A.hexA;
  const $ = id => document.getElementById(id);
  const cv = $('cv'), ctx = cv.getContext('2d');
  let W = 0, H = 0, DPR = 1;
  const safe = { l: 0, r: 0, t: 0, b: 0 };

  function resize() {
    DPR = Math.min(2, window.devicePixelRatio || 1);
    W = window.innerWidth; H = window.innerHeight;
    cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR);
    const cs = getComputedStyle($('safe'));
    safe.t = parseFloat(cs.paddingTop) || 0; safe.r = parseFloat(cs.paddingRight) || 0;
    safe.b = parseFloat(cs.paddingBottom) || 0; safe.l = parseFloat(cs.paddingLeft) || 0;
    document.body.classList.toggle('portrait', H > W);
    layout = null;
  }
  window.addEventListener('resize', resize);
  window.addEventListener('orientationchange', () => setTimeout(resize, 200));

  // ---------------- app state ----------------
  const app = {
    screen: 'title', mode: null, // 'bot' | 'practice' | 'local' | 'host' | 'guest'
    ctrlFrom: 'title', dummyFights: false,
    picks: ['juno', 'gravel'], pickStep: 0, setup: N.config({}), kinds: null, me: 0,
    s: null, botMem: {}, mems: [{}, {}, {}, {}], paused: false, demo: null, demoMem: [{}, {}],
    lastEv: 0
  };
  try { J.muted = localStorage.getItem(GAME.id + '-mute') === '1'; const p = localStorage.getItem(GAME.id + '-pick'); if (CHARS[p]) app.picks[0] = p; app.setup = N.config(JSON.parse(localStorage.getItem(GAME.id + '-setup'))); } catch (e) {}

  function show(name) {
    const was = app.screen;
    app.screen = name;
    document.querySelectorAll('.scr').forEach(e => e.classList.toggle('on', e.id === 's-' + name));
    document.body.classList.toggle('fight', name === 'fight');
    document.body.classList.toggle('range', name === 'fight' && app.mode === 'practice');
    if (name !== 'fight' && name !== was) J.enter(document.querySelector('#s-' + name + ' .box'));
  }
  let toastT = 0;
  function toast(msg, ms) { const t = $('toast'); t.textContent = msg; t.style.display = 'block'; toastT = performance.now() + (ms || 2600); }

  const audio = () => J.unlock();

  // ---------------- input ----------------
  // a slot is one local player's controls
  function newSlot() { return { mx: 0, my: 0, held: { j: 0, l: 0, h: 0, d: 0, t: 0 }, cnt: { j: 0, l: 0, h: 0, d: 0, t: 0 }, used: { j: 0, l: 0, h: 0, d: 0, t: 0 } }; }
  const slots = [newSlot(), newSlot()];
  const kb = {};
  const keymap = k => K.map(k ? 'p2' : 'p1');
  const BTN = { j: 'j', lt: 'l', hv: 'h', dg: 'd', th: 't' };
  window.addEventListener('keydown', e => {
    if (e.target && e.target.tagName === 'INPUT') return;
    const hit = K.find(e.code); if (!hit) return;
    if (hit.group === 'range') { if (app.mode === 'practice' && app.screen === 'fight' && !e.repeat) { e.preventDefault(); rangeDo(hit.action); } return; }
    let k = hit.group === 'p2' ? 1 : 0;
    if (app.mode !== 'local') k = 0; // single local player can use either keyset
    if (app.screen === 'fight') e.preventDefault();
    setTouchy(false);
    if (kb[e.code]) return; kb[e.code] = true; audio();
    if (BTN[hit.action]) slots[k].cnt[BTN[hit.action]]++;
  });
  window.addEventListener('keyup', e => { kb[e.code] = false; });
  window.addEventListener('keydown', e => { if (e.code !== 'Escape' || listening) return; if (app.screen === 'fight' || app.screen === 'pause') togglePause(); else if (app.screen === 'controls') closeControls(); });
  window.addEventListener('blur', () => { for (const k in kb) kb[k] = false; });

  // touch layout
  let layout = null;
  function getLayout() {
    if (layout) return layout;
    const two = app.mode === 'local';
    const u = Math.min(W, H) * (two ? 0.1 : 0.125);
    const L = { two, u, sets: [], pause: { x: W / 2, y: safe.t + Math.max(22, u * 0.45), r: Math.max(20, u * 0.42) } };
    if (!two) {
      const cx = W - safe.r - u * 2.35, cy = H - safe.b - u * 2.2;
      const r = u * 0.74;
      L.sets.push({ zone: [0, H * 0.22, W * 0.5, H], R: u * 0.95, home: { x: safe.l + u * 1.9, y: H - safe.b - u * 1.9 },
        btns: [
          { id: 'j', x: cx, y: cy + u * 1.12, r: r * 1.08, label: 'Jump', col: '#ffd35c' },
          { id: 'l', x: cx - u * 1.22, y: cy, r, label: 'Light', col: '#7fe0ff' },
          { id: 'h', x: cx, y: cy - u * 1.12, r, label: 'Heavy', col: '#ff7b6b' },
          { id: 'd', x: cx + u * 1.22, y: cy, r: r * 0.9, label: 'Dodge', col: '#c6b6ff' },
          { id: 't', x: cx - u * 1.3, y: cy - u * 1.28, r: r * 0.72, label: 'Throw', col: '#9be7a6', armed: true }
        ] });
    } else {
      const r = u * 0.62;
      for (let k = 0; k < 2; k++) {
        const side = k === 0 ? 1 : -1, ex = k === 0 ? safe.l : W - safe.r;
        const sx = ex + side * u * 1.6, sy = H - safe.b - u * 1.7;
        const bx = ex + side * u * 4.4, by = H - safe.b - u * 1.7;
        L.sets.push({ zone: k === 0 ? [0, H * 0.25, W * 0.3, H] : [W * 0.7, H * 0.25, W, H], R: u * 0.9, home: { x: sx, y: sy }, fixed: true,
          btns: [
            { id: 'j', x: bx, y: by + u * 0.75, r, label: 'Jump', col: '#ffd35c' },
            { id: 'l', x: bx - side * u * 1.3, y: by - u * 0.55, r, label: 'Light', col: '#7fe0ff' },
            { id: 'h', x: bx, y: by - u * 1.1, r, label: 'Heavy', col: '#ff7b6b' },
            { id: 'd', x: bx + side * u * 1.25, y: by - u * 0.1, r: r * 0.9, label: 'Dodge', col: '#c6b6ff' },
            { id: 't', x: bx - side * u * 1.2, y: by - u * 1.75, r: r * 0.75, label: 'Throw', col: '#9be7a6', armed: true }
          ] });
      }
    }
    return (layout = L);
  }
  const pointers = new Map(); // pointerId -> {kind:'stick'|'btn', set, id, ox, oy, x, y}
  const sticks = [null, null]; // active stick per set: {ox,oy,x,y,pid}
  function localSlotForSet(k) { return k; }
  // the fighter that a set of controls drives, as last drawn
  function mine(k) { const v = lastView; if (!v) return null; return v.p[app.mode === 'local' ? k : app.me]; }
  const shown = (b, k) => !b.armed || !!(mine(k) && mine(k).wpn);
  function setForPoint(L, x, y) {
    // buttons first
    let best = null, bd = 1e9;
    L.sets.forEach((st, k) => st.btns.forEach(b => { if (!shown(b, k)) return; const d = Math.hypot(x - b.x, y - b.y); if (d < b.r * 1.35 && d < bd) { bd = d; best = { k, b }; } }));
    if (best) return { kind: 'btn', k: best.k, id: best.b.id };
    for (let k = 0; k < L.sets.length; k++) { const z = L.sets[k].zone; if (x >= z[0] && x <= z[2] && y >= z[1] && y <= z[3]) return { kind: 'stick', k }; }
    return null;
  }
  // on-screen buttons are for fingers; with a keyboard they only get in the way
  // Auto shows them on a device whose main input is touch, and then follows whatever was used last
  let touchy = !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
  let touchPref = 'auto';
  try { const v = localStorage.getItem(GAME.id + '-touch'); if (v === 'on' || v === 'off') touchPref = v; } catch (e) {}
  const touchOn = () => touchPref === 'on' || (touchPref === 'auto' && touchy);
  function touchSync() {
    document.body.classList.toggle('notouch', !touchOn());
    for (const id of ['b-touch', 'b-ktouch']) $(id).textContent = 'Touch controls: ' + { auto: 'Auto', on: 'On', off: 'Off' }[touchPref];
  }
  function setTouchy(v) { if (touchy === v) return; touchy = v; for (const s of slots) { s.mx = s.my = 0; for (const k in s.held) s.held[k] = 0; } sticks[0] = sticks[1] = null; pointers.clear(); touchSync(); }
  function cycleTouch() {
    touchPref = { auto: 'on', on: 'off', off: 'auto' }[touchPref];
    try { localStorage.setItem(GAME.id + '-touch', touchPref); } catch (e) {}
    touchSync();
  }
  window.addEventListener('pointerdown', e => { if (e.pointerType === 'touch' || e.pointerType === 'pen') setTouchy(true); }, true);
  cv.addEventListener('pointerdown', e => {
    if (app.screen !== 'fight') return;
    e.preventDefault(); audio();
    const L = getLayout(), x = e.clientX, y = e.clientY;
    if (Math.hypot(x - L.pause.x, y - L.pause.y) < L.pause.r * 1.4) { togglePause(); return; }
    if (!touchOn()) return;
    const hit = setForPoint(L, x, y); if (!hit) return;
    try { cv.setPointerCapture(e.pointerId); } catch (er) {}
    const sl = slots[localSlotForSet(hit.k)];
    if (hit.kind === 'btn') { sl.held[hit.id]++; sl.cnt[hit.id]++; pointers.set(e.pointerId, { kind: 'btn', k: hit.k, id: hit.id }); buzz(8); }
    else {
      const st = L.sets[hit.k];
      const o = st.fixed ? st.home : { x, y };
      sticks[hit.k] = { ox: o.x, oy: o.y, x, y, pid: e.pointerId };
      pointers.set(e.pointerId, { kind: 'stick', k: hit.k });
      updStick(hit.k);
    }
  }, { passive: false });
  cv.addEventListener('pointermove', e => {
    const p = pointers.get(e.pointerId); if (!p) return;
    e.preventDefault();
    if (p.kind === 'stick' && sticks[p.k]) { sticks[p.k].x = e.clientX; sticks[p.k].y = e.clientY; updStick(p.k); }
    else if (p.kind === 'btn') { // slide onto another button of the same set
      const L = getLayout(); const hit = setForPoint(L, e.clientX, e.clientY);
      if (hit && hit.kind === 'btn' && hit.k === p.k && hit.id !== p.id) { const sl = slots[p.k]; sl.held[p.id] = Math.max(0, sl.held[p.id] - 1); sl.held[hit.id]++; sl.cnt[hit.id]++; p.id = hit.id; buzz(6); }
    }
  }, { passive: false });
  function endPtr(e) {
    const p = pointers.get(e.pointerId); if (!p) return;
    pointers.delete(e.pointerId);
    const sl = slots[p.k];
    if (p.kind === 'btn') sl.held[p.id] = Math.max(0, sl.held[p.id] - 1);
    else if (sticks[p.k] && sticks[p.k].pid === e.pointerId) { sticks[p.k] = null; sl.mx = 0; sl.my = 0; }
  }
  cv.addEventListener('pointerup', endPtr); cv.addEventListener('pointercancel', endPtr); cv.addEventListener('lostpointercapture', endPtr);
  function updStick(k) {
    const s = sticks[k], L = getLayout(), R = L.sets[k].R, sl = slots[k];
    let dx = s.x - s.ox, dy = s.y - s.oy; const d = Math.hypot(dx, dy);
    if (!L.sets[k].fixed && d > R * 1.15) { s.ox = s.x - dx / d * R * 1.15; s.oy = s.y - dy / d * R * 1.15; dx = s.x - s.ox; dy = s.y - s.oy; } // stick follows thumb
    const dd = Math.hypot(dx, dy), dead = R * 0.16;
    if (dd < dead) { sl.mx = 0; sl.my = 0; return; }
    const m = Math.min(1, (dd - dead) / (R * 0.75));
    sl.mx = dx / dd * m; sl.my = dy / dd * m;
  }
  const buzz = J.buzz;
  ['touchstart', 'touchmove', 'gesturestart', 'dblclick'].forEach(ev => document.addEventListener(ev, e => {
    if (app.screen === 'fight' || e.type === 'gesturestart' || e.type === 'dblclick') { if (e.cancelable) e.preventDefault(); }
  }, { passive: false }));
  document.addEventListener('contextmenu', e => e.preventDefault());

  // turn a slot (+ keyboard) into one frame of sim input
  function readSlot(k) {
    const sl = slots[k];
    let mx = sl.mx, my = sl.my;
    const sets = app.mode === 'local' ? [keymap(k)] : [keymap(0), keymap(1)];
    const held = { j: sl.held.j > 0 };
    for (const m of sets) {
      const kx = (kb[m.r] ? 1 : 0) - (kb[m.l] ? 1 : 0), ky = (kb[m.d] ? 1 : 0) - (kb[m.u] ? 1 : 0);
      if (kx || ky) { mx = kx; my = ky; }
      if (kb[m.j] || (m.j === 'Enter' && kb.NumpadEnter)) held.j = true;
    }
    return { mx, my, jump: held.j, cnt: sl.cnt };
  }
  function edges(raw, used) { // compare counters with what was consumed
    const r = { mx: raw.mx, my: raw.my, jump: raw.jump, jp: raw.cnt.j > used.j, lp: raw.cnt.l > used.l, hp: raw.cnt.h > used.h, dp: raw.cnt.d > used.d, tp: raw.cnt.t > used.t };
    used.j = raw.cnt.j; used.l = raw.cnt.l; used.h = raw.cnt.h; used.d = raw.cnt.d; used.t = raw.cnt.t;
    return r;
  }
  function resetSlots() { for (const sl of slots) { sl.mx = sl.my = 0; for (const k in sl.held) sl.held[k] = 0; for (const k in sl.cnt) sl.used[k] = sl.cnt[k]; } pointers.clear(); sticks[0] = sticks[1] = null; }

  // ---------------- background art ----------------
  const clouds = []; for (let i = 0; i < 14; i++) clouds.push({ x: Math.random() * 3000 - 1500, y: Math.random() * 700 - 600, s: 0.6 + Math.random() * 1.2, d: 0.15 + Math.random() * 0.35, v: 0.1 + Math.random() * 0.25 });
  const isles = [{ x: -900, y: -260, s: 0.55, d: 0.25 }, { x: 760, y: -360, s: 0.45, d: 0.2 }, { x: 1300, y: -120, s: 0.7, d: 0.3 }, { x: -1500, y: -80, s: 0.6, d: 0.28 }];
  const stars = []; for (let i = 0; i < 40; i++) stars.push({ x: Math.random(), y: Math.random() * 0.35, r: Math.random() * 1.5 + 0.5 });

  const C = window.UDC, cam = C.make();

  // The stage stays quiet: flat, pale and few shapes, so the fighters are the strongest thing on screen.
  const INK = '#171b2e', PAPER = '#fbfcfd';
  // Sky islands and wind, calm and nearly flat. Each island is one silhouette, its walking edge a single ink line on the same path.
  // under: the cut of the main island as [across 0..1, how far down]
  const SCENES = {
    sky: { top: '#dbe7ee', low: '#f6f4ef', rock: '#b4c3d0', under: [[0.955, 80], [0.72, 120], [0.65, 200], [0.62, 316], [0.4, 240], [0.16, 120], [0.02, 70]] },
    bridge: { top: '#d6e7e4', low: '#f5f4ec', rock: '#aec6c4', under: [[0.985, 44], [0.72, 62], [0.5, 40], [0.28, 62], [0.015, 44]], piers: [0.14, 0.5, 0.86] },
    stones: { top: '#e9e4dc', low: '#f8f5ee', rock: '#c6b9ac', under: [[0.94, 100], [0.84, 250], [0.64, 140], [0.52, 210], [0.38, 130], [0.22, 300], [0.07, 110]] },
    ledge: { top: '#e0dfec', low: '#f6f3f2', rock: '#bcbbd2', ring: true, under: [[0.9, 60], [0.66, 120], [0.44, 280], [0.3, 110], [0.07, 66]] }
  };
  const scene = map => SCENES[map.id] || SCENES.sky;
  function drawSky(map) {
    const S = scene(map), sky = ctx.createLinearGradient(0, 0, 0, H); sky.addColorStop(0, S.top); sky.addColorStop(1, S.low);
    ctx.fillStyle = sky; ctx.fillRect(0, 0, W, H);
    if (S.ring) { const x = W * 0.3 - cam.x * 0.02 * cam.z, y = H * 0.42 - cam.y * 0.03 * cam.z, r = Math.min(W, H) * 0.22; A.pen(ctx, Array.from({ length: 49 }, (_, i) => [x + Math.cos(i / 48 * 6 - 1) * r, y + Math.sin(i / 48 * 6 - 1) * r]), PAPER, [[0, 0.5], [0.4, 9], [1, 0.5]]); }
  }
  function px(wx, d) { return (wx - cam.x * d) * cam.z + W / 2; }
  function py(wy, d) { return (wy - cam.y * d) * cam.z + H / 2; }
  function drawFar(map) {
    const S = scene(map), z = cam.z;
    // wind: single strokes drifting by
    for (const c of clouds) {
      c.x += c.v * 0.6; if (c.x > 1700) c.x = -1700;
      const x = px(c.x, c.d), y = py(c.y, c.d), l = 190 * c.s * z;
      A.pen(ctx, [[x, y], [x + l * 0.35, y - 7 * z, x + l * 0.7, y + 7 * z, x + l, y - 2 * z]], '#c3d4df', [[0, 0.3], [0.6, 5 * z + 0.6], [1, 0.3]]);
    }
    // far islands, paler than anything you can stand on
    ctx.save(); ctx.globalAlpha = 0.38; ctx.fillStyle = S.rock;
    for (const is of isles) {
      const x = px(is.x, is.d), y = py(is.y, is.d), s = is.s * z * 1.6;
      ctx.beginPath();
      if (map.id === 'bridge') { ctx.moveTo(x - 230 * s, y + 60 * s); ctx.lineTo(x + 230 * s, y + 60 * s); ctx.quadraticCurveTo(x, y + 130 * s, x - 230 * s, y + 60 * s); }
      else if (map.id === 'stones') { ctx.moveTo(x - 30 * s, y - 60 * s); ctx.quadraticCurveTo(x + 46 * s, y - 90 * s, x + 24 * s, y + 20 * s); ctx.lineTo(x + 4 * s, y + 280 * s); ctx.lineTo(x - 28 * s, y + 40 * s); }
      else if (map.id === 'ledge') { ctx.moveTo(x - 60 * s, y); ctx.lineTo(x, y - 70 * s); ctx.lineTo(x + 60 * s, y); ctx.lineTo(x, y + 170 * s); }
      else { ctx.moveTo(x - 120 * s, y); ctx.lineTo(x + 120 * s, y); ctx.quadraticCurveTo(x + 30 * s, y + 50 * s, x + 10 * s, y + 130 * s); ctx.quadraticCurveTo(x - 40 * s, y + 40 * s, x - 120 * s, y); }
      ctx.fill();
    }
    ctx.restore();
  }
  function drawStage(map) {
    const PLATS = map.plats, p = PLATS[0], S = scene(map), w = p.x2 - p.x1;
    const at = ([u, d]) => [p.x1 + u * w, p.y + d];
    // a walking edge: one ink line, heavy in the middle, thinning at the ends
    const edge = (x1, x2, y, t) => A.pen(ctx, [[x1, y], [x1 + (x2 - x1) * 0.3, y - 2, x2 - (x2 - x1) * 0.3, y - 2, x2, y]], INK, [[0, 1], [0.12, t], [0.88, t], [1, 1]]);
    // an island's body: curves through its underside points
    const body = (top, pts) => {
      ctx.fillStyle = S.rock; ctx.beginPath(); ctx.moveTo(top[0], top[2]); ctx.lineTo(top[1], top[2]);
      for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[i + 1] || [top[0], top[2]]; ctx.quadraticCurveTo(a[0], a[1], (a[0] + b[0]) / 2, (a[1] + b[1]) / 2); }
      ctx.closePath(); ctx.fill();
    };
    for (const u of S.piers || []) body([p.x1 + (u - 0.05) * w, p.x1 + (u + 0.05) * w, p.y + 30], [at([u + 0.02, 130]), at([u + 0.008, 340]), at([u - 0.02, 200])]);
    body([p.x1, p.x2, p.y], S.under.map(at));
    A.pen(ctx, [at([0.2, 44]), at([0.34, 70]).concat(at([0.44, 40])).concat(at([0.56, 58]))], PAPER, [[0, 0.5], [0.5, 7], [1, 0.5]]);
    edge(p.x1, p.x2, p.y, 7);
    for (let k = 1; k < PLATS.length; k++) {
      const q = PLATS[k], m = (q.x1 + q.x2) / 2, qw = q.x2 - q.x1;
      body([q.x1, q.x2, q.y], [[q.x2 - qw * 0.14, q.y + 18], [m, q.y + 44], [q.x1 + qw * 0.14, q.y + 18]]);
      edge(q.x1, q.x2, q.y, 6);
    }
  }
  function roundRect(x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }

  // ---------------- fighters ----------------
  function drawFighter(p, t, ctx2) {
    const c = CHARS[p.cid];
    const g = ctx2 || ctx;
    if (p.respawn > 0) return;
    const ap = A.attackPhase(p);
    let alpha = 1;
    if (p.act === 'spot' || p.act === 'roll' || p.act === 'adodge' || (p.act === 'hover' && p.inv > 0)) alpha = 0.45;
    else if (p.inv > 0 && Math.floor(t / 70) % 2) alpha = 0.6;
    g.save();
    g.globalAlpha = alpha;
    // spawn cloud
    if (p.float > 0) { g.fillStyle = PAPER; g.beginPath(); g.ellipse(p.x, p.y + 6, c.w * 0.9, 14, 0, 0, 7); g.fill(); }
    // shadow on ground
    if (p.ground >= 0) { g.fillStyle = 'rgba(23,27,46,.18)'; g.beginPath(); g.ellipse(p.x, p.y + 2, c.w * 0.55, 7, 0, 0, 7); g.fill(); }
    // gravity cancel: a brief footing under their feet, as long as they are standing on it
    if (!ctx2 && p.ground < 0 && (p.gc || p.act === 'hover')) {
      g.strokeStyle = INK; g.lineCap = 'butt';
      for (const [w, y, lw] of [[0.62, 4, 5], [0.34, 12, 3]]) { g.lineWidth = lw; g.beginPath(); g.moveTo(p.x - c.w * w, p.y + y); g.lineTo(p.x + c.w * w, p.y + y); g.stroke(); }
    }
    g.translate(p.x, p.y);
    let sx = 1, sy = 1, rot = 0;
    // springs, wind-up and teeter (the picker cards pose themselves)
    const js = ctx2 ? { ox: 0, oy: 0, sx: 1, sy: 1, rot: 0 } : J.pose(p, t);
    const bob = p.ground >= 0 && p.act === 'idle' ? Math.sin(t * 0.008 + p.i) * 2 : 0;
    if (p.ground < 0 && p.act === 'idle') { sy = 1 + Math.min(0.12, Math.abs(p.vy) * 0.01); sx = 2 - sy; }
    if (p.act === 'hurt') rot = Math.atan2(p.vy, p.vx * p.face) * 0.25 + (Math.hypot(p.vx, p.vy) > 14 ? t * 0.02 : 0);
    if (p.act === 'roll') rot = p.face * (p.af / 24) * Math.PI * 2;
    if (ap && ap.m.rec) rot = Math.sin(ap.k * Math.PI) * 0.2;
    g.translate(js.ox, -c.h / 2 + js.oy + bob);
    g.rotate(rot + js.rot);
    sx *= js.sx; sy *= js.sy;
    g.scale(sx * p.face, sy);
    const flash = p.flash > 7; // a three-frame blink, so you can still see who was hit
    A.glide = ctx2 ? (p.glide ? 1 : 0) : J.glide(p.i);
    const tip = A.drawBody(g, p, c, flash, t, !ctx2);
    g.restore();
    if (!ctx2 && tip) J.setTip(p.i, p.x + js.ox + tip[0] * p.face * js.sx, p.y - c.h / 2 + js.oy + bob + tip[1] * js.sy);
    if (ctx2 && ap && ap.m.sig) { g.save(); g.translate(0, 0); A.drawAttack(g, p, t); g.restore(); }
  }
  // ---------------- HUD & controls ----------------
  // Sides are told apart by shape as well as colour: the same mark sits over the fighter and on their panel.
  const SIDE = ['#d63c22', '#1a63d0', '#2e8b47', '#b57a00'], SHAPE = ['triangle', 'square', 'circle', 'diamond'];
  const isTeams = view => new Set(view.p.map(p => p.team)).size < view.p.length;
  const markOf = (view, p) => isTeams(view) ? p.team : p.i;
  function mark(g, k, x, y, r, text) {
    const col = SIDE[k];
    g.save(); g.fillStyle = col; g.strokeStyle = PAPER; g.lineWidth = 3; g.lineJoin = 'round'; g.beginPath();
    if (SHAPE[k] === 'triangle') { g.moveTo(x - r * 1.2, y - r); g.lineTo(x + r * 1.2, y - r); g.lineTo(x, y + r * 1.15); g.closePath(); }
    else if (SHAPE[k] === 'square') g.rect(x - r, y - r, r * 2, r * 2);
    else if (SHAPE[k] === 'circle') g.arc(x, y, r * 1.1, 0, 7);
    else { g.moveTo(x, y - r * 1.35); g.lineTo(x + r * 1.35, y); g.lineTo(x, y + r * 1.35); g.lineTo(x - r * 1.35, y); g.closePath(); }
    g.stroke(); g.fill();
    if (text) { g.fillStyle = '#fff'; g.font = `800 ${Math.round(r * 1.35)}px Nunito, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, x, y - (SHAPE[k] === 'triangle' ? r * .25 : -0.5)); }
    g.restore();
  }
  // kinds: for each fighter 'you', 'human' or 'bot'
  function names(view) {
    const n = view ? view.p.length : 2;
    const kinds = app.kinds || Array.from({ length: n }, (_, i) => i === 0 ? 'you' : 'bot');
    if (app.mode === 'practice') return ['You', 'Dummy'];
    const bots = kinds.filter(k => k === 'bot').length, others = kinds.filter(k => k === 'human').length;
    let b = 0;
    return kinds.map((k, i) => app.mode === 'local' && i < 2 ? 'P' + (i + 1) : k === 'you' ? 'You' : k === 'bot' ? (bots > 1 ? 'Bot ' + (++b) : 'Bot') : others > 1 ? 'P' + (i + 1) : 'Friend');
  }
  // one size drives the whole panel, so nothing can spill out of it on any screen
  const hudH = n => Math.round(n > 2 ? Math.max(38, Math.min(70, H * 0.13, (W - safe.l - safe.r - 110) / 4 / 2.75)) : Math.max(44, Math.min(86, H * 0.15, (W - 90) / 2 / 2.75)));
  // two fighters: one panel each side. More: a pair each side, team mates together, the middle left for Pause
  function panels(view) {
    const n = view.p.length, ph = hudH(n), pw = Math.round(ph * 2.75), y = safe.t + 8;
    const order = view.p.map(p => p.i).sort((a, b) => view.p[a].team - view.p[b].team || a - b);
    const left = Math.ceil(n / 2);
    return order.map((i, k) => ({ i, ph, pw, y, x: k < left ? safe.l + 8 + k * (pw + 6) : W - safe.r - 8 - (n - k) * (pw + 6) + 6 }));
  }
  function drawHUD(view) {
    const nm = names(view), teams = isTeams(view), many = view.p.length > 2;
    for (const { i, ph, pw, x, y } of panels(view)) {
      const p = view.p[i], k = markOf(view, p), out = p.stocks <= 0 && app.mode !== 'practice';
      ctx.save(); ctx.globalAlpha = out ? 0.55 : 1;
      ctx.fillStyle = PAPER; roundRect(x, y, pw, ph, 6); ctx.fill();
      A.pen(ctx, [[x + ph * 0.24, y + ph - 4], [x + pw * 0.35, y + ph - 3, x + pw * 0.65, y + ph - 5, x + pw - ph * 0.24, y + ph - 4]], SIDE[k], [[0, 0.8], [0.2, 5], [1, 0.8]]);
      A.emblem(ctx, p.cid, x + ph * 0.5, y + ph * 0.5, ph * 0.72);
      const tx = x + ph * 0.96, nameSize = Math.max(10, Math.round(ph * 0.23));
      let nx = tx;
      if (many) { mark(ctx, k, tx + nameSize * .45, y + ph * 0.25, nameSize * .38); nx += nameSize * 1.3; }
      ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      ctx.fillStyle = SIDE[k]; ctx.font = `800 ${nameSize}px Nunito, sans-serif`; ctx.fillText((teams ? 'AB'[p.team] + ' · ' : '') + nm[i], nx, y + ph * 0.25, x + pw - ph * 0.7 - nx);
      // damage: a straight cut to the new number, kicked, bigger and hotter as it climbs
      const h = J.hud(i), heat = Math.min(1, p.dmg / 180);
      const text = out ? 'Out' : Math.round(p.dmg) + '%';
      ctx.save();
      ctx.translate(tx, y + ph * 0.67); ctx.rotate(h.r); ctx.scale(h.s, h.s);
      ctx.font = `400 ${Math.round(ph * (0.45 + heat * 0.05))}px 'Lilita One', Nunito, sans-serif`; ctx.lineJoin = 'round';
      ctx.lineWidth = 4; ctx.strokeStyle = PAPER; ctx.strokeText(text, 0, 0);
      ctx.fillStyle = h.flash ? '#eda900' : J.heat(out ? 0 : p.dmg); ctx.fillText(text, 0, 0);
      ctx.restore();
      for (let l = 0; app.mode !== 'practice' && l < 3; l++) { // lives sit on the name row, clear of the number
        const lx = x + pw - ph * 0.19 - l * ph * 0.2, ly = y + ph * 0.25, lr = Math.max(3.5, ph * 0.075);
        ctx.fillStyle = l < p.stocks ? INK : 'rgba(23,27,46,.16)';
        ctx.beginPath(); ctx.arc(lx, ly, lr, 0, 7); ctx.fill();
        if (h.lifeT > 0 && l === h.lifeAt) { // the lost life pops off its dot
          const u = 1 - h.lifeT / 46;
          ctx.globalAlpha = 1 - u; ctx.fillStyle = INK;
          ctx.beginPath(); ctx.arc(lx - u * 14, ly - Math.sin(u * 2.6) * 30 + u * u * 40, lr + Math.sin(Math.min(1, u * 3) * 3.14) * 9, 0, 7); ctx.fill();
          ctx.globalAlpha = 1;
        }
      }
      ctx.restore();
    }
    // countdown
    if (view.phase === 'cd') {
      const n = Math.ceil(view.cd / 50);
      bigText(n > 0 ? String(n) : '', J.reduce ? 1 : 1 + Math.max(0, (view.cd % 50 || 50) - 40) * 0.09);
    }
  }
  // the mark over each fighter, drawn at screen size so it stays readable when the camera is far out
  function drawMarks(view, cx, cy, z) {
    const teams = isTeams(view), many = view.p.length > 2, nm = names(view);
    for (const p of view.p) {
      if (p.respawn) continue;
      const k = markOf(view, p), x = (p.x - cx) * z + W / 2, y = (p.y - CHARS[p.cid].h - 27 - cy) * z + H / 2;
      const r = Math.max(many ? 7.5 : 6, 11 * z);
      mark(ctx, k, x, y, r, teams ? 'AB'[p.team] : many ? String(p.i + 1) : '');
      if (many && nm[p.i] === 'You') { ctx.font = '800 11px Nunito, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'bottom'; ctx.lineWidth = 3; ctx.strokeStyle = PAPER; ctx.strokeText('You', x, y - r * 1.4); ctx.fillStyle = INK; ctx.fillText('You', x, y - r * 1.4); }
    }
  }
  function bigText(s, k) {
    ctx.save(); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.translate(W / 2, H * 0.42); ctx.scale(k, k);
    ctx.font = `400 ${Math.round(Math.min(W, H) * 0.19)}px 'Lilita One', Nunito, sans-serif`;
    ctx.fillStyle = INK; ctx.fillText(s, 0, 0);
    ctx.restore();
  }
  // the same pictures appear in How to play
  function icon(id, x, y, r, col, g) {
    g = g || ctx;
    g.save(); g.translate(x, y); g.strokeStyle = col; g.fillStyle = col; g.lineWidth = r * 0.26; g.lineCap = 'round'; g.lineJoin = 'round';
    g.beginPath();
    if (id === 'j') { g.moveTo(-r * 0.75, 0); g.lineTo(0, -r * 0.7); g.lineTo(r * 0.75, 0); g.moveTo(-r * 0.75, r * 0.7); g.lineTo(0, 0); g.lineTo(r * 0.75, r * 0.7); g.stroke(); }
    else if (id === 'd') { for (const s of [-1, 1]) { g.moveTo(s * r * 0.25, -r * 0.6); g.lineTo(s * r * 0.85, 0); g.lineTo(s * r * 0.25, r * 0.6); } g.stroke(); }
    else { const n = id === 'h' ? 8 : 4, R = id === 'h' ? r : r * 0.75; for (let i = 0; i < n * 2; i++) { const q = i % 2 ? R * (id === 'h' ? 0.55 : 0.34) : R, a = i * Math.PI / n - Math.PI / 2; g.lineTo(Math.cos(a) * q, Math.sin(a) * q); } g.closePath(); g.fill(); }
    g.restore();
  }
  document.querySelectorAll('canvas.ic').forEach(c => { c.width = c.height = 54; icon(c.dataset.ic, 27, 27, 23, '#ffd35c', c.getContext('2d')); });
  const padGrab = [false, false];
  // with a keyboard there is no Grab button, so the key shows over your fighter when a weapon is in reach
  function grabHints() {
    for (let k = 0; k < (app.mode === 'local' ? 2 : 1); k++) {
      const me = mine(k);
      if (!me || me.wpn || me.respawn || !lastView.items || !lastView.items.some(it => U.canReach(me, it))) continue;
      const text = K.label(k ? 'p2' : 'p1', 'lt') + '  Grab';
      ctx.font = '800 15px Nunito, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      const w = ctx.measureText(text).width + 22, x = (me.x - cam.x) * cam.z + W / 2, y = (me.y - CHARS[me.cid].h - 58 - cam.y) * cam.z + H / 2 - (lastView.p.length > 2 ? 26 : 0); // clear of the mark and "You"
      ctx.fillStyle = 'rgba(8,26,40,.85)'; roundRect(x - w / 2, y - 14, w, 28, 9); ctx.fill();
      ctx.strokeStyle = SIDE[markOf(lastView, me)]; ctx.lineWidth = 2; roundRect(x - w / 2, y - 14, w, 28, 9); ctx.stroke();
      ctx.fillStyle = '#fff'; ctx.fillText(text, x, y + 1);
    }
  }
  function drawControls() {
    const L = getLayout();
    ctx.save();
    // pause
    ctx.fillStyle = 'rgba(8,26,40,.5)'; ctx.beginPath(); ctx.arc(L.pause.x, L.pause.y, L.pause.r, 0, 7); ctx.fill();
    ctx.fillStyle = '#fff'; const pr = L.pause.r * 0.35;
    ctx.fillRect(L.pause.x - pr, L.pause.y - pr, pr * 0.65, pr * 2); ctx.fillRect(L.pause.x + pr * 0.35, L.pause.y - pr, pr * 0.65, pr * 2);
    if (!touchOn()) { grabHints(); ctx.restore(); return; }
    L.sets.forEach((st, k) => {
      const sl = slots[k];
      // stick
      const s = sticks[k];
      const base = s ? { x: s.ox, y: s.oy } : st.home;
      ctx.globalAlpha = s ? 0.55 : 0.28;
      ctx.fillStyle = '#081a28'; ctx.beginPath(); ctx.arc(base.x, base.y, st.R, 0, 7); ctx.fill();
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 3; ctx.stroke();
      ctx.globalAlpha = s ? 0.9 : 0.45;
      const kx = base.x + sl.mx * st.R * 0.8, ky = base.y + sl.my * st.R * 0.8;
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(kx, ky, st.R * 0.42, 0, 7); ctx.fill();
      // buttons
      const me = mine(k), canGrab = !!(me && lastView.items && !me.wpn && !me.respawn && lastView.items.some(it => U.canReach(me, it)));
      for (const b of st.btns) {
        const key = k + b.id, size = J.pad(key, sl.held[b.id] > 0, shown(b, k));
        if (!shown(b, k)) continue;
        const grab = b.id === 'l' && canGrab;
        const on = sl.held[b.id] > 0;
        // a button with a fighter behind it fades, so you never lose sight of anyone
        const covers = lastView.p.some(p => !p.respawn && Math.hypot((p.x - cam.x) * cam.z + W / 2 - b.x, (p.y - CHARS[p.cid].h / 2 - cam.y) * cam.z + H / 2 - b.y) < b.r + CHARS[p.cid].h * cam.z * 0.5);
        const fade = covers && !on ? 0.35 : 1;
        ctx.globalAlpha = (on ? 0.95 : 0.6) * fade;
        ctx.fillStyle = on ? b.col : 'rgba(8,26,40,.7)';
        ctx.save(); ctx.translate(b.x, b.y); ctx.scale(size, size); ctx.translate(-b.x, -b.y);
        ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, 7); ctx.fill();
        ctx.strokeStyle = grab ? '#ffd35c' : b.col; ctx.lineWidth = grab ? 8 : 4; ctx.stroke();
        ctx.globalAlpha = fade;
        ctx.fillStyle = on ? '#1b0f08' : '#fff';
        ctx.font = `800 ${Math.round(b.r * 0.36)}px Nunito, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        if (grab || b.id === 't') ctx.fillText(grab ? 'Grab' : 'Throw', b.x, b.y); else icon(b.id, b.x, b.y, b.r * 0.42, ctx.fillStyle);
        ctx.restore(); ctx.globalAlpha = 1;
        if (grab && !padGrab[k]) J.bumpPad(key, 6); // Grab announces itself with a pop
        if (b.id === 'l') padGrab[k] = grab;
      }
    });
    ctx.restore();
  }

  // ---------------- render a view ----------------
  function render(view, t, opts) {
    opts = opts || {};
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    const map = U.world(view || {});
    drawSky(map);
    C.step(cam, view, W, H, opts.dt || 0);
    drawFar(map);
    // the camera is punched by hits and KOs, on top of following the fight
    const off = J.offset(), z = cam.z * (1 + off.z), cx = cam.x + off.x, cy = cam.y + off.y;
    ctx.setTransform(DPR * z, 0, 0, DPR * z, DPR * (W / 2 - cx * z), DPR * (H / 2 - cy * z));
    J.setView(cx - W / 2 / z, cy - H / 2 / z, cx + W / 2 / z, cy + H / 2 / z);
    // signature effects and projectiles go behind the stage and the fighters, so neither is ever covered
    if (view) for (const p of view.p) if (!p.respawn && MOVES[p.act] && MOVES[p.act].sig) { ctx.save(); ctx.globalAlpha = 0.8; A.drawAttack(ctx, p, t); ctx.restore(); }
    drawStage(map);
    if (view) {
      for (const it of view.items || []) A.drawItem(ctx, it, t);
      J.drawBack(ctx, view);
      for (const sh of view.shots || []) A.drawShot(ctx, sh, view, t);
      view.p.forEach(p => drawFighter(p, t));
      if (opts.hud) J.drawJumps(ctx, view);
      J.drawFront(ctx);
    }
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    if (view && opts.hud) drawMarks(view, cx, cy, z);
    if (opts.hud) J.drawScreen(ctx, W, H);
    // offscreen arrows
    if (view && opts.hud) {
      view.p.forEach(p => {
        if (p.respawn) return;
        const sx = (p.x - cx) * z + W / 2, sy = (p.y - CHARS[p.cid].h / 2 - cy) * z + H / 2;
        if (sx > -10 && sx < W + 10 && sy > -10 && sy < H + 10) return;
        const ax = Math.max(30, Math.min(W - 30, sx)), ay = Math.max(30 + safe.t, Math.min(H - 30, sy));
        ctx.fillStyle = CHARS[p.cid].color; ctx.beginPath(); ctx.arc(ax, ay, 18, 0, 7); ctx.fill();
        mark(ctx, markOf(view, p), ax, ay - 25, 6, isTeams(view) ? 'AB'[p.team] : '');
        ctx.fillStyle = '#fff'; ctx.font = '800 12px Nunito'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(Math.round(p.dmg) + '%', ax, ay);
      });
    }
    if (view && opts.hud) drawHUD(view);
    if (opts.controls) drawControls();
  }

  // ---------------- character cards ----------------
  const cardCanvases = {};
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
  const weaponNames = id => CHARS[id].weapons.map(w => WEAPONS[w].name);
  function showDetail(id) {
    const c = CHARS[id], box = $('detail'); box.textContent = '';
    const head = el('div', 'dhead');
    const nm = el('b', '', c.name); nm.style.color = c.color;
    head.append(nm, el('span', '', c.blurb));
    const bars = el('div', 'bars');
    for (const [k, v] of Object.entries(c.stats)) { const r = el('div'), i = el('i'); i.style.setProperty('--v', v * 20 + '%'); i.style.setProperty('--c', c.color); r.append(el('span', '', k), i); bars.append(r); }
    box.append(head, bars);
  }
  function buildCards(sel) {
    tapped = null;
    const box = $('cards'); box.textContent = '';
    for (const id of CHAR_IDS) {
      const c = CHARS[id];
      const b = el('button', 'card' + (id === sel ? ' sel' : '')); b.dataset.id = id;
      const cvs = el('canvas'); cvs.width = 220; cvs.height = 220; cardCanvases[id] = cvs;
      const nm = el('b', '', c.name); nm.style.color = c.color;
      b.setAttribute('aria-label', c.name + ', ' + weaponNames(id).join(' and '));
      b.append(cvs, nm, ...weaponNames(id).map(w => el('small', '', w)));
      b.addEventListener('click', () => {
        if (tapped === id) { $('b-pick').click(); return; } // tap the same fighter again to go
        tapped = id; app.picks[app.pickStep] = id;
        box.querySelectorAll('.card').forEach(e => e.classList.toggle('sel', e.dataset.id === id));
        showDetail(id);
        J.kick(b, 3, 1.5); J.voice(id, 'go'); J.buzz([8, 20, 12]);
        if (cardPose[id]) cardPose[id].next = 8; // show off the weapon right away
      });
      box.append(b);
    }
    showDetail(sel);
  }
  const cardPose = {};
  // The previews are drawn on one layer as large as the window, not inside each card, so a swing or a wing
  // runs over the card's edge instead of stopping at it. Names and buttons sit above the layer.
  const cardFx = el('canvas'); cardFx.id = 'cardfx'; cardFx.setAttribute('aria-hidden', 'true');
  // one preview, in the card's own 220 unit square
  function cardFrame(g, id, act, af, face, wpn, t) {
    g.save(); g.transform(1.3, 0, 0, 1.3, 100, 196);
    drawFighter({ i: 0, x: 0, y: 0, cid: id, act, af, face, vx: 0, vy: 0, ground: 0, inv: 0, respawn: 0, flash: 0, float: 0, wpn }, t, g);
    g.restore();
  }
  function drawCards(t) {
    const panel = $('cards').parentElement;
    if (cardFx.parentElement !== panel) panel.append(cardFx);
    const host = panel.getBoundingClientRect(), dpr = Math.min(2, window.devicePixelRatio || 1), scr = $('s-pick'), vw = scr.clientWidth, vh = scr.clientHeight; // inside any scrollbar, so the layer never makes one
    cardFx.style.cssText = `left:${-host.left - panel.clientLeft}px;top:${-host.top - panel.clientTop}px;width:${vw}px;height:${vh}px`;
    if (cardFx.width !== Math.round(vw * dpr) || cardFx.height !== Math.round(vh * dpr)) { cardFx.width = Math.round(vw * dpr); cardFx.height = Math.round(vh * dpr); }
    const g = cardFx.getContext('2d'); g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, cardFx.width, cardFx.height);
    const picked = app.picks[app.pickStep];
    for (const id of [...CHAR_IDS.filter(c => c !== picked), picked]) { // the chosen one is drawn last, on top
      const cvs = cardCanvases[id]; if (!cvs || !cvs.isConnected) continue;
      const r = cvs.getBoundingClientRect(), k = r.width / 220 * dpr;
      g.setTransform(k, 0, 0, k, r.left * dpr, r.top * dpr);
      A.emblem(g, id, 30, 30, 44);
      const sel = picked === id;
      const cp = cardPose[id] || (cardPose[id] = { act: 'idle', af: 0, next: 30, w: 0 });
      const wpn = CHARS[id].weapons[cp.w % 2];
      if (sel) { cp.next--; if (cp.next <= 0) { cp.w++; const w = CHARS[id].weapons[cp.w % 2]; cp.act = id + '.' + w + '.' + 'nsd'[Math.floor(Math.random() * 3)]; cp.af = 0; cp.next = 110; } }
      if (MOVES[cp.act]) { cp.af++; if (cp.af >= U.frames(MOVES[cp.act], CHARS[id]).t) { cp.act = 'idle'; cp.af = 0; } }
      cardFrame(g, id, sel ? cp.act : 'idle', cp.af, 1, MOVES[cp.act] ? MOVES[cp.act].weapon : wpn, t);
    }
  }

  // ---------------- local game loop ----------------
  const newSeed = () => (Math.random() * 0x7fffffff) | 0;
  // ---------------- practice range ----------------
  const dummyFor = cid => cid === 'gravel' ? 'juno' : 'gravel';
  function startPractice(keep) {
    const cid = app.picks[0];
    app.mode = 'practice'; layout = null; app.me = 0; app.kinds = ['you', 'bot'];
    app.s = U.newMatch(cid, dummyFor(cid), 3, newSeed());
    Object.assign(app.s, { practice: true, phase: 'fight', spawnT: 1e9 });
    app.botMem = {}; app.lastEv = 0; J.reset(); resetSlots();
    rangeReset(keep === undefined ? 0 : keep);
    rangePanel(); enterFight();
  }
  // weapon: 0 or 1 for the fighter's two, -1 for unarmed
  function rangeReset(weapon) {
    const s = app.s, was = s.p[0].wpn;
    const wpn = weapon === undefined ? was : weapon < 0 ? '' : CHARS[s.p[0].cid].weapons[weapon];
    const fresh = U.newMatch(s.p[0].cid, s.p[1].cid, 3, 1);
    fresh.p.forEach((p, i) => { Object.assign(s.p[i], p, { y: 0, ground: 0, hitId: s.p[i].hitId }); });
    s.p[0].wpn = wpn; s.p[1].wpn = app.dummyFights ? CHARS[s.p[1].cid].weapons[0] : '';
    s.items.length = 0; s.shots.length = 0; app.botMem = {};
  }
  function setWeapon(w) {
    const p = app.s.p[0];
    p.wpn = w < 0 ? '' : CHARS[p.cid].weapons[w];
    if (p.act !== 'hurt') { p.act = 'idle'; p.af = 0; }
    app.s.items.length = 0; J.play('pickup');
  }
  function rangeDo(action) {
    if (app.mode !== 'practice' || !app.s) return;
    if (action === 'w1') setWeapon(0); else if (action === 'w2') setWeapon(1); else if (action === 'w0') setWeapon(-1);
    else if (action === 'reset') { rangeReset(); J.reset(); J.play('spawn'); }
    else if (action === 'dummy') { app.dummyFights = !app.dummyFights; app.s.p[1].wpn = app.dummyFights ? CHARS[app.s.p[1].cid].weapons[0] : ''; app.botMem = {}; J.play('select'); }
    else if (action === 'fighter') { pickFor = 'practice'; app.pickStep = 0; $('pick-h').textContent = 'Pick your fighter'; $('b-pick').textContent = 'Practice'; buildCards(app.picks[0]); show('pick'); return; }
    rangePanel();
  }
  const fineKeys = window.matchMedia('(any-pointer: fine) and (any-hover: hover)');
  function rangePanel() {
    if (app.mode !== 'practice' || !app.s) return;
    const p = app.s.p[0], w = CHARS[p.cid].weapons;
    const items = [['w1', WEAPONS[w[0]].name, p.wpn === w[0]], ['w2', WEAPONS[w[1]].name, p.wpn === w[1]], ['w0', 'Unarmed', !p.wpn], ['reset', 'Reset'], ['dummy', app.dummyFights ? 'Dummy: fights' : 'Dummy: still', app.dummyFights], ['fighter', 'Fighter']];
    const box = $('range');
    if (box.children.length !== items.length) { box.textContent = ''; for (const [id] of items) { const b = document.createElement('button'); b.dataset.do = id; b.addEventListener('click', () => { b.blur(); audio(); rangeDo(id); }); box.append(b); } }
    items.forEach(([id, text, on], i) => {
      const b = box.children[i]; b.className = on ? 'on' : ''; b.textContent = text;
      if (fineKeys.matches) { const k = document.createElement('kbd'); k.textContent = K.label('range', id); b.append(k); }
    });
  }
  // picking up or throwing changes which weapon is in hand
  let rangeWpn = null;
  function rangeSync() { if (app.mode === 'practice' && app.s && app.s.p[0].wpn !== rangeWpn) { rangeWpn = app.s.p[0].wpn; rangePanel(); } }

  const myName = i => app.kinds ? app.kinds[i] : i ? 'bot' : 'you';
  function startLocal(mode) {
    app.mode = mode; layout = null; app.me = 0;
    const cfg = app.setup, humans = mode === 'local' ? 2 : 1;
    const picks = N.fill(Array.from({ length: cfg.count }, (_, i) => i < humans ? app.picks[i] : null), Math.random);
    app.kinds = picks.map((_, i) => i === 0 ? 'you' : i < humans ? 'human' : 'bot');
    app.s = U.newGame(picks, { teams: N.teamsFor(cfg), teamDamage: cfg.teamDamage, map: N.mapFor(cfg, Math.random), seed: newSeed() });
    app.mems = [{}, {}, {}, {}]; app.lastEv = 0; J.reset();
    resetSlots(); enterFight();
  }
  function enterFight() {
    show('fight'); app.paused = false;
    lastView = null;
    C.reset(cam);
    try { const d = document.documentElement; if (d.requestFullscreen && !document.fullscreenElement && matchMedia('(pointer:coarse)').matches) d.requestFullscreen({ navigationUI: 'hide' }).catch(() => {}); } catch (e) {}
    try { if (navigator.wakeLock) navigator.wakeLock.request('screen').catch(() => {}); } catch (e) {}
  }
  // ---------------- controls screen ----------------
  let listening = null; // { group, action }
  function renderKeys(msg) {
    const box = $('binds'); box.textContent = '';
    for (const g of K.GROUPS) {
      const col = document.createElement('div'); const h = document.createElement('h3'); h.textContent = g.title; col.append(h);
      for (const [action, title] of g.actions) {
        const on = listening && listening.group === g.id && listening.action === action;
        const b = document.createElement('button'); b.className = 'bind' + (on ? ' on' : ''); b.dataset.group = g.id; b.dataset.action = action;
        const n = document.createElement('span'); n.textContent = title; const k = document.createElement('kbd'); k.textContent = on ? 'Press a key' : K.label(g.id, action);
        b.append(n, k);
        b.addEventListener('click', () => { listening = { group: g.id, action }; for (const c in kb) kb[c] = false; renderKeys('Press the new key, or Escape to cancel.'); });
        col.append(b);
      }
      box.append(col);
    }
    $('keymsg').textContent = msg || 'Click an action, then press the new key.';
    howKeys();
  }
  function howKeys() {
    const set = g => `${['u', 'l', 'd', 'r'].map(a => K.label(g, a)).join(' ')} move, ${K.label(g, 'j')} jump, ${K.label(g, 'lt')} light, ${K.label(g, 'hv')} heavy, ${K.label(g, 'dg')} dodge, ${K.label(g, 'th')} throw.`;
    $('keys').textContent = `Keyboard: ${set('p1')} Player 2 on one keyboard: ${set('p2')} Escape pauses. You can change these under Controls.`;
  }
  K.onlayout = () => { howKeys(); rangePanel(); };
  // capture phase, so the key being bound does nothing else
  window.addEventListener('keydown', e => {
    if (!listening || app.screen !== 'controls') return;
    e.preventDefault(); e.stopImmediatePropagation();
    if (e.repeat) return;
    if (e.code === 'Escape') { listening = null; renderKeys('Cancelled.'); return; }
    if (!e.code) return;
    const r = K.set(listening.group, listening.action, e.code, K.nameFrom(e));
    if (r.ok) listening = null;
    renderKeys(r.ok ? r.msg || 'Saved.' : r.msg);
  }, true);
  window.addEventListener('keyup', e => { if (app.screen === 'controls') e.preventDefault(); }, true); // Space must not click the focused row again
  function openControls(from) { app.ctrlFrom = from; listening = null; renderKeys(); show('controls'); }
  function closeControls() { listening = null; rangePanel(); show(app.ctrlFrom); }

  function togglePause() {
    if (app.mode === 'host' || app.mode === 'guest') { // online: no pausing, show quit option
      if (app.screen === 'pause') { show('fight'); return; }
      $('b-resume').textContent = 'Back to the fight'; show('pause'); return;
    }
    if (app.screen === 'pause') { app.paused = false; show('fight'); }
    else if (app.screen === 'fight') { app.paused = true; $('b-resume').textContent = 'Resume'; show('pause'); }
  }
  function processEvents(s) {
    for (const e of s.ev) if (e.id > app.lastEv) { app.lastEv = e.id; J.onEvent(e, s, { camX: cam.x }); }
  }
  function checkEnd(view) {
    if (view.phase !== 'end' || app.screen !== 'fight') { net.endAt = 0; return; }
    if (app.mode === 'guest') { const now = performance.now(); if (!net.endAt) net.endAt = now; if (now - net.endAt < 3300) return; }
    else if (view.endT !== undefined && view.endT <= 150) return; // the last knockout gets longer before the result
    showEnd(view.winner, view);
  }
  function showEnd(w, view) {
    const nm = names(view), teams = isTeams(view), me = app.mode === 'local' ? -1 : app.me;
    let title;
    if (w < 0) title = 'It’s a draw';
    else if (teams) {
      const t = view.p[w].team, mates = view.p.filter(p => p.team === t).map(p => p.i), humans = [0, 1].every(i => mates.includes(i));
      title = me >= 0 ? (view.p[me].team === t ? 'Your team wins!' : 'Your team lost') : humans ? 'You both win!' : `Team ${'AB'[t]} wins!`;
    } else title = w === me ? 'You win!' : `${nm[w]} wins`;
    $('end-h').textContent = title;
    $('end-sub').textContent = view.p.map(p => `${teams ? 'AB'[p.team] + ' · ' : ''}${nm[p.i]} (${CHARS[p.cid].name}): ${p.kos} ${p.kos === 1 ? 'knockout' : 'knockouts'}, ${p.stocks} ${p.stocks === 1 ? 'life' : 'lives'} left`).join('\n');
    $('b-again').disabled = app.mode === 'guest' && !net.guest; $('b-again').textContent = 'Rematch'; // no rematch once the host has gone
    show('end');
  }

  // ---------------- online ----------------
  const net = { ch: null, code: '', role: null, host: null, guest: null, mid: 0, endAt: 0, roomP: null, startT: 0, joinT: 0 };
  // one id for this tab, so a player who drops can come back into their own fighter
  const myId = (() => { const k = GAME.id + '-me'; let v = ''; try { v = sessionStorage.getItem(k) || ''; } catch (e) {} if (!v) { v = Math.random().toString(36).slice(2, 10); try { sessionStorage.setItem(k, v); } catch (e) {} } return v; })();
  function withTimeout(p, ms) { return Promise.race([p, new Promise(r => setTimeout(() => r(null), ms))]); }
  // room status: 'loading' | 'ok' | 'none' (no capability: signed out, public link, or not invited) | 'err:<code>'
  net.status = 'loading'; net.room = null;
  // Inside a Claude page we use the platform's room; on a normal website we connect the two phones directly (PeerJS / WebRTC).
  net.kind = (window.claude && window.claude.use) ? 'room' : 'peer';
  function getRoom() {
    if (!net.roomP) {
      const has = !!(window.claude && window.claude.use);
      net.roomP = has ? withTimeout(window.claude.use('room').catch(() => null), 25000) : Promise.resolve(null);
      net.roomP.then(room => {
        net.room = room;
        if (!room) { net.status = 'none'; updOnlineStatus(); return; }
        net.status = 'ok';
        try { room.onConnection(c => { net.connected = c; updOnlineStatus(); }, e => { net.status = 'err:' + (e && e.code); updOnlineStatus(); }); } catch (e) {}
        try { room.onPeers(() => updOnlineStatus(), e => { net.status = 'err:' + (e && e.code); updOnlineStatus(); }); } catch (e) {}
        updOnlineStatus();
      });
    }
    return net.roomP;
  }
  function othersHere() { try { return net.room ? net.room.peers().filter(p => !p.sameTab && p.kind === 'viewer') : []; } catch (e) { return []; } }
  function statusText() {
    if (net.kind === 'peer') {
      if (!window.Peer || !window.RTCPeerConnection) return "Online play couldn't load in this browser. Check your connection and reload the page.";
      return 'Online ready. Send your friend this page’s link, then one of you creates a room.';
    }
    if (net.status === 'loading') return 'Connecting to online play…';
    if (net.status === 'none') return "Online play isn't available on this screen. This happens when the page is opened from a public link, while signed out, or by someone who wasn't invited. Fix: sign in to Claude, and have the page's owner invite you by email from Share.";
    if (net.status.startsWith('err:')) return 'Online play stopped working (' + net.status.slice(4) + '). Reload the page. If it keeps happening, the owner needs to invite you again from Share.';
    if (net.connected === false) return 'Online play is reconnecting…';
    const n = othersHere().length;
    return n ? `Online ready. ${n} other ${n === 1 ? 'person has' : 'people have'} this page open right now.` : 'Online ready. Nobody else has this page open yet.';
  }
  function updOnlineStatus() {
    if (net.kind === 'peer') net.status = (window.Peer && window.RTCPeerConnection) ? 'ok' : 'none';
    const el = $('on-status'); if (el) { el.textContent = statusText(); el.className = 'small ' + (net.status === 'ok' ? 'okst' : net.status === 'loading' ? '' : 'err'); }
  }
  if (net.kind === 'room') getRoom(); else setTimeout(updOnlineStatus, 0); // warm up early
  if (net.kind === 'peer') { const n = $('on-note'); if (n) n.textContent = 'Send your friend this page’s link. It works in any phone browser, no account needed. If you can’t connect on mobile data, try both phones on Wi-Fi.'; }
  const ICE = { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun1.l.google.com:19302' }, { urls: 'stun:global.stun.twilio.com:3478' }] };
  // The host keeps a connection to every guest; a guest keeps one, to the host.
  function peerChannel(code, role) {
    return new Promise((resolve, reject) => {
      if (!window.Peer || !window.RTCPeerConnection) { reject(new Error('nopeer')); return; }
      const id = GAME.id + '-' + code.toLowerCase();
      const conns = new Map(); // connection -> { presence, at }
      let peer, mine = {}, lastSend = 0, pending = false, done = false, dead = false;
      const ch = { kind: 'peer', err: '', connecting: false,
        set(o) { for (const k in o) { if (o[k] === null) delete mine[k]; else mine[k] = o[k]; } flush(); return Promise.resolve(); },
        others() { const out = [], now = performance.now(); for (const [c, x] of conns) if (c.open && x.presence && now - x.at < 3000) out.push({ presence: x.presence }); return out; },
        leave() { dead = true; try { peer && peer.destroy(); } catch (e) {} return Promise.resolve(); } };
      function flush(force) {
        const now = performance.now();
        if (!force && now - lastSend < 14) { if (!pending) { pending = true; setTimeout(() => { pending = false; flush(true); }, 15); } return; }
        lastSend = now;
        for (const c of conns.keys()) if (c.open) try { c.send({ t: 'p', p: mine }); } catch (e) {}
      }
      function wire(c) {
        if (conns.size >= 6) { try { c.close(); } catch (e) {} return; }
        const x = { presence: null, at: 0 }; conns.set(c, x);
        c.on('open', () => { ch.connecting = false; flush(true); });
        c.on('data', d => { if (d && d.t === 'p' && d.p && typeof d.p === 'object') { x.presence = d.p; x.at = performance.now(); } });
        c.on('close', () => conns.delete(c));
        c.on('error', () => {});
      }
      try { peer = new window.Peer(role === 'host' ? id : undefined, { config: ICE, debug: 0 }); } catch (e) { reject(e); return; }
      const to = setTimeout(() => { if (!done) { done = true; reject(new Error('timeout')); try { peer.destroy(); } catch (e) {} } }, 15000);
      peer.on('open', () => {
        if (role === 'host') { if (!done) { done = true; clearTimeout(to); resolve(ch); } return; }
        ch.connecting = true;
        wire(peer.connect(id, { reliable: false, serialization: 'json' }));
        if (!done) { done = true; clearTimeout(to); resolve(ch); }
      });
      if (role === 'host') peer.on('connection', c => wire(c));
      peer.on('error', e => {
        const t = e && e.type;
        ch.err = t === 'peer-unavailable' ? 'noroom' : t === 'unavailable-id' ? 'taken' : (t || 'error');
        if (!done) { done = true; clearTimeout(to); const er = new Error(ch.err); reject(er); try { peer.destroy(); } catch (x) {} }
      });
      peer.on('disconnected', () => { if (!dead) try { peer.reconnect(); } catch (e) {} });
    });
  }
  async function openChannel(code, role) {
    if (net.kind === 'peer') return peerChannel(code, role);
    const room = await getRoom();
    if (!room) throw new Error('noroom');
    if (net.status.startsWith('err:')) throw new Error(net.status);
    // everyone shares one lobby; presence is tagged with the room code. (Named rooms can split two people into
    // different rooms when one of them is not allowed to join named rooms, so they are not used.)
    return { r: room, lobby: true,
      set: o => room.presence(Object.assign({ code }, o)).then(() => { net.lastSetErr = ''; }, e => { net.lastSetErr = (e && e.code) || 'error'; }),
      others: () => room.peers().filter(p => !p.sameTab && p.kind === 'viewer' && p.presence && p.presence.code === code),
      all: () => room.peers().filter(p => !p.sameTab && p.kind === 'viewer'),
      leave: () => room.presence({ code: null, role: null, me: null, lob: null, s: null, in: null, pick: null, rm: null, rmh: null, mid: null }).catch(() => {}) };
  }
  function randCode() { const A = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; let s = ''; for (let i = 0; i < 4; i++) s += A[Math.floor(Math.random() * A.length)]; return s; }
  function lobbyShow(h, code, st, sub) { $('lob-h').textContent = h; $('lob-code').textContent = code; $('lob-st').textContent = st; $('lob-sub').textContent = sub || ''; lobbyKey = ''; $('lob-list').textContent = ''; $('lob-setup').textContent = ''; $('b-start').style.display = 'none'; show('lobby'); }
  // who is in, on which side, and the host's settings
  let lobbyKey = '';
  function lobbyDraw(lob, host) {
    const key = JSON.stringify(lob) + host;
    if (key === lobbyKey) return; lobbyKey = key;
    const cfg = N.config(Object.assign({}, lob, { teamDamage: !!lob.td })), teams = N.teamsFor(cfg), list = $('lob-list');
    list.textContent = '';
    lob.slots.forEach((x, i) => {
      const li = el('li'), c = document.createElement('canvas'); c.width = c.height = 34;
      mark(c.getContext('2d'), cfg.mode === 'teams' ? teams[i] : i, 17, 17, 10, cfg.mode === 'teams' ? 'AB'[teams[i]] : String(i + 1));
      const who = x.id === myId ? 'You' : x.id ? (i === 0 ? 'Host' : 'Player ' + (i + 1)) : 'Bot';
      li.append(c, el('b', '', who + (x.away ? ' (dropped)' : '')), el('span', '', x.id && CHARS[x.pick] ? CHARS[x.pick].name : x.id ? 'choosing' : 'fills the empty place'));
      if (cfg.mode === 'teams') li.append(el('em', '', 'Team ' + 'AB'[teams[i]]));
      list.append(li);
    });
    renderSetup($('lob-setup'), cfg, host, patch => { net.host.setConfig(patch); saveSetup(net.host.cfg); });
    $('b-start').style.display = host ? '' : 'none';
  }
  function noRoomMsg() { $('on-err').textContent = statusText() + ' Bot and one-phone modes still work.'; }

  async function hostRoom() {
    audio();
    $('on-err').textContent = '';
    const code = randCode();
    lobbyShow('Tell your friend this room code', code, 'Opening the room…');
    try { location.hash = code; } catch (e) {}
    let ch;
    try { ch = await openChannel(code, 'host'); } catch (e) {
      if (e && e.message === 'taken' && !net.retryHost) { net.retryHost = true; return hostRoom(); }
      net.retryHost = false; show('online');
      if (net.kind === 'peer') $('on-err').textContent = "Couldn't open a room (" + (e && e.message || 'error') + '). Check your connection and try again.';
      else noRoomMsg();
      return;
    }
    net.retryHost = false;
    if (app.screen !== 'lobby') { ch.leave(); return; }
    Object.assign(net, { ch, code, role: 'host', mid: 0, host: N.makeHost({ ch, me: myId, pick: app.picks[0], config: app.setup }) });
    app.mode = 'hostwait';
    lobbyShow('Room code', code, 'Press Start when everyone is in. Bots take empty places.', ch.kind === 'peer' ? 'Friends open this same link, tap Play online, pick a fighter, then type the code.' : 'Friends open this same page, tap Play online, pick a fighter, then type the code.');
    net.host.tick(performance.now()); net.host.publish();
  }
  async function joinRoom() {
    audio();
    const code = ($('code').value || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (code.length !== 4) { $('on-err').textContent = 'Room codes have 4 letters or numbers.'; return; }
    $('on-err').textContent = '';
    lobbyShow('Joining room', code, 'Connecting…');
    let ch;
    try { ch = await openChannel(code, 'guest'); } catch (e) {
      show('online');
      if (net.kind !== 'peer') noRoomMsg();
      else if (e && e.message === 'noroom') $('on-err').textContent = `No room ${code} is open. Check the code, and ask your friend to tap Create a room and keep that screen open.`;
      else $('on-err').textContent = "Couldn't reach your friend's phone (" + (e && e.message || 'error') + '). Check your connection and try again.';
      return;
    }
    if (app.screen !== 'lobby') { ch.leave(); return; }
    Object.assign(net, { ch, code, role: 'guest', guest: N.makeGuest({ ch, me: myId, pick: app.picks[0] }), joinT: performance.now() });
    resetSlots();
    app.mode = 'guestwait';
    lobbyShow('Joining room', code, 'Looking for the host…', 'The host needs to keep the room code screen open.');
  }
  function leaveNet() {
    if (net.ch) { try { net.ch.leave(); } catch (e) {} }
    net.ch = null; net.role = null; net.host = null; net.guest = null;
    try { history.replaceState(null, '', location.pathname + location.search); } catch (e) {}
  }
  function encodeInput() {
    const raw = readSlot(0);
    return [Math.round(raw.mx * 100), Math.round(raw.my * 100), raw.jump ? 1 : 0, raw.cnt.j, raw.cnt.l, raw.cnt.h, raw.cnt.d, raw.cnt.t];
  }
  function hostStarted() { // a new match is running: show it
    const h = net.host;
    net.mid = h.mid; app.mode = 'host'; layout = null; app.s = h.s; app.me = 0;
    app.kinds = h.slots.map((x, i) => i === 0 ? 'you' : x.id ? 'human' : 'bot');
    app.lastEv = 0; J.reset(); resetSlots(); enterFight();
  }
  function hostTick() { // runs once per sim step while hosting
    const h = net.host; if (!h) return;
    h.tick(performance.now(), h.s ? edges(readSlot(0), slots[0].used) : null);
    if (h.s) {
      if (h.mid !== net.mid) hostStarted(); // a rematch everyone asked for
      app.kinds = h.slots.map((x, i) => i === 0 ? 'you' : x.id && !x.away ? 'human' : 'bot');
    } else if (app.screen === 'lobby') lobbyDraw(h.lobby(), true);
  }
  function guestTick(now) {
    const q = net.guest, ch = net.ch; if (!q) return;
    const found = q.poll(now);
    if (q.started) { J.reset(); resetSlots(); app.mode = 'guest'; layout = null; app.me = q.index; enterFight(); }
    if (app.mode === 'guest') {
      q.send(encodeInput());
      app.me = q.index;
      if (q.lob) app.kinds = q.lob.slots.map((x, i) => i === q.index ? 'you' : x.id && !x.away ? 'human' : 'bot');
    }
    if (q.lost(now)) {
      // if the match had already finished, keep the result up
      const done = app.screen === 'end' || (app.mode === 'guest' && lastView && lastView.phase === 'end');
      leaveNet(); toast(done ? 'The host left.' : 'The host left. Match over.');
      if (done) { $('b-again').disabled = true; return; }
      app.s = null; app.mode = null; show('title'); return;
    }
    if (app.mode !== 'guestwait') return;
    if (found && q.lob) {
      if (app.screen === 'lobby') {
        lobbyDraw(q.lob, false);
        $('lob-h').textContent = 'Room code';
        $('lob-st').textContent = q.index < 0 ? (q.lob.playing ? 'A match is on. You join the next one.' : 'The room is full. You get in if a place opens.') : q.lob.playing ? 'Joining the match…' : 'You’re in. Waiting for the host to press Start.';
      }
    } else if (now - net.joinT > 4000) {
      let msg;
      if (ch.kind === 'peer') msg = ch.err === 'noroom' ? `No room ${net.code} is open. Check the code, and ask the host to keep the room code screen open.`
        : now - net.joinT > 12000 ? "Still can't reach the host. Some mobile networks block direct phone-to-phone links, so try both phones on Wi-Fi." : 'Connecting to the host…';
      else msg = net.lastSetErr ? `The room didn't accept this phone (${net.lastSetErr}). The host needs to invite you from Share, then reload.`
        : `I can't see room ${net.code}. Check the code. You both need to open the same page while signed in to Claude.`;
      $('lob-st').textContent = msg;
    }
  }
  function guestView(now, dt) {
    const got = net.guest && net.guest.view(now, dt); if (!got) return null;
    for (const e of got.events) J.onEvent(e, got.view, { camX: cam.x });
    return got.view;
  }

  // ---------------- main loop ----------------
  let last = performance.now(), acc = 0, lastView = null;
  // screens with the demo fight behind them
  const isMenu = () => ['title', 'how', 'online', 'lobby', 'setup'].includes(app.screen) || (app.screen === 'pick' && app.mode !== 'practice') || (app.screen === 'controls' && app.ctrlFrom === 'title');
  function frame(now) {
    requestAnimationFrame(frame);
    let dt = Math.min(0.1, (now - last) / 1000); last = now;
    if (toastT && now > toastT) { $('toast').style.display = 'none'; toastT = 0; }
    acc += net.role === 'guest' ? dt : dt * J.timeScale(); // slow motion after a knockout
    let steps = 0;
    const inFight = app.screen === 'fight' || app.screen === 'pause' || app.screen === 'end' || (app.screen === 'controls' && app.ctrlFrom === 'pause');
    // online background work happens on every screen
    if (net.role === 'guest') guestTick(now);
    while (acc >= 1 / 60 && steps < 4) {
      acc -= 1 / 60; steps++;
      if (net.role === 'host') {
        hostTick();
      } else if ((app.mode === 'bot' || app.mode === 'local' || app.mode === 'practice') && app.s && !app.paused && !(app.mode === 'practice' && app.screen !== 'fight')) {
        const inputs = app.s.p.map((p, i) => {
          if (i === 0) return edges(readSlot(0), slots[0].used);
          if (app.mode === 'local' && i === 1) return edges(readSlot(1), slots[1].used);
          if (app.mode === 'practice') return app.dummyFights ? U.botInput(app.s, i, app.botMem) : U.emptyInput();
          return U.botInput(app.s, i, app.mems[i]);
        });
        U.step(app.s, inputs);
        rangeSync();
      }
      if (isMenu()) {
        if (!app.demo || app.demo.phase === 'end') { const any = () => CHAR_IDS[Math.floor(Math.random() * CHAR_IDS.length)]; app.demo = U.newMatch(any(), any(), 3, newSeed()); app.demo.cd = 1; app.demoMem = [{}, {}]; }
        U.step(app.demo, [U.botInput(app.demo, 0, app.demoMem[0]), U.botInput(app.demo, 1, app.demoMem[1])]);
      }
      J.stepUI(); // buttons and screens move on a paused screen too
      // effects and springs run on the same 60 Hz clock as the match
      if (!app.paused) {
        const menu = isMenu();
        J.tick(menu ? app.demo : app.mode === 'guest' ? lastView : app.s, menu);
      }
    }
    if (acc > 0.25) acc = 0;
    // the host sends its state once a frame
    if (net.role === 'host' && net.host) net.host.publish();

    const t = now;
    if (app.screen === 'pick') drawCards(t);
    if (inFight && app.mode && app.mode !== 'hostwait' && app.mode !== 'guestwait') {
      let view = null;
      if (app.mode === 'guest') view = guestView(now, dt) || lastView;
      else if (app.s) { view = app.s; processEvents(app.s); }
      if (view) {
        lastView = view;
        render(view, t, { hud: true, controls: app.screen === 'fight', dt });
        if (app.screen === 'fight') checkEnd(view);
      } else render(null, t, { dt });
    } else {
      // menus: the demo fight plays behind them
      if (app.demo) { for (const e of app.demo.ev) if (e.id > (app.demo._seen || 0)) { app.demo._seen = e.id; if (e.t === 'hit' || e.t === 'ko' || e.t === 'spawn') J.onEvent(e, app.demo, { quiet: true }); } }
      render(app.demo, t, { dt });
      ctx.fillStyle = 'rgba(6,20,30,.35)'; ctx.fillRect(0, 0, W, H);
      
    }
  }

  // ---------------- menu wiring ----------------
  let pickFor = null;
  function openPick(mode) {
    pickFor = mode; app.pickStep = 0;
    $('pick-h').textContent = mode === 'local' ? 'Player 1, pick your fighter' : 'Pick your fighter';
    if (mode !== 'practice') app.mode = null;
    $('b-pick').textContent = mode === 'practice' ? 'Practice' : 'Next';
    buildCards(app.picks[0]); show('pick');
  }
  $('b-online').onclick = () => { audio(); openPick('online'); };
  $('b-bot').onclick = () => { audio(); openPick('bot'); };
  $('b-local').onclick = () => { audio(); openPick('local'); };
  $('b-how').onclick = () => { howKeys(); show('how'); };
  $('b-practice').onclick = () => { audio(); openPick('practice'); };
  $('b-controls').onclick = () => openControls('title');
  $('b-pkeys').onclick = () => openControls('pause');
  $('b-kback').onclick = closeControls;
  $('b-kreset').onclick = () => { K.reset(); listening = null; renderKeys('Controls are back to the defaults.'); };
  howKeys();
  if (!touchy) $('b-local').textContent = 'Two players, one keyboard';
  $('b-touch').onclick = cycleTouch; $('b-ktouch').onclick = cycleTouch; touchSync();
  document.querySelectorAll('[data-back]').forEach(b => b.addEventListener('click', () => { if (app.screen === 'pick' && pickFor === 'practice' && app.mode === 'practice') { rangePanel(); show('fight'); } else if (b.dataset.back === 'pick' && pickFor) openPick(pickFor); else show(b.dataset.back); }));
  $('b-pick').onclick = () => {
    audio();
    try { localStorage.setItem(GAME.id + '-pick', app.picks[0]); } catch (e) {}
    if (pickFor === 'local' && app.pickStep === 0) { app.pickStep = 1; $('pick-h').textContent = 'Player 2, pick your fighter'; buildCards(app.picks[1]); return; }
    if (pickFor === 'online') { $('on-err').textContent = ''; show('online'); updOnlineStatus(); return; }
    if (pickFor === 'practice') { startPractice(); return; }
    openSetup();
  };
  const saveSetup = cfg => { app.setup = cfg; try { localStorage.setItem(GAME.id + '-setup', JSON.stringify(cfg)); } catch (e) {} };
  // the match settings, as rows of choices. The same block serves the setup screen and the lobby
  function renderSetup(box, cfg, editable, change) {
    box.textContent = '';
    const row = (label, options, value, key) => {
      const r = el('div', 'opt'); r.append(el('span', '', label));
      for (const [v, text] of options) { const b = el('button', 'ghost' + (v === value ? ' on' : ''), text); b.type = 'button'; b.disabled = !editable; b.dataset.opt = key + ':' + v; b.setAttribute('aria-pressed', v === value); b.addEventListener('click', () => { audio(); change({ [key]: v }); }); r.append(b); }
      box.append(r);
    };
    row('Game', [['ffa', 'Free for all'], ['teams', 'Teams 2 v 2']], cfg.mode, 'mode');
    if (cfg.mode === 'ffa') {
      row('Fighters', [[2, '2'], [3, '3'], [4, '4']], cfg.count, 'count');
      // teams have one row more: hold its place, so picking a mode doesn't shift the buttons under the pointer
      row('Sides', [[0, '1+2 v 3+4']], 0, 'spare'); box.lastChild.style.visibility = 'hidden';
    }
    else {
      row('Team damage', [[false, 'Off'], [true, 'On']], cfg.teamDamage, 'teamDamage');
      row('Sides', N.PAIRS.map((t, i) => [i, [0, 1, 2, 3].filter(k => t[k] === 0).map(k => k + 1).join('+') + ' v ' + [0, 1, 2, 3].filter(k => t[k] === 1).map(k => k + 1).join('+')]), cfg.pairing, 'pairing');
    }
    if (U.MAP_IDS.length > 1) row('Stage', U.MAP_IDS.map(id => [id, U.MAPS[id].name]).concat([['random', 'Random']]), cfg.map, 'map');
  }
  function openSetup() {
    const draw = () => {
      renderSetup($('setup'), app.setup, true, patch => { saveSetup(N.config(Object.assign({}, app.setup, patch))); draw(); });
      const humans = pickFor === 'local' ? 2 : 1, teams = N.teamsFor(app.setup), who = i => pickFor === 'local' ? (i < 2 ? `${i + 1} is P${i + 1}` : `${i + 1} is a bot`) : i === 0 ? '1 is you' : `${i + 1} is a bot`;
      $('setup-note').textContent = app.setup.count === humans ? '' : Array.from({ length: app.setup.count }, (_, i) => who(i)).join(', ') + '.' + (app.setup.mode === 'teams' ? ` ${app.setup.teamDamage ? 'You can hurt your team mate.' : 'Team mates can’t hurt each other.'}` : '');
    };
    draw(); show('setup');
  }
  $('b-go').onclick = () => { audio(); startLocal(pickFor); };
  $('b-start').onclick = () => { if (net.host && !net.host.s) { audio(); net.host.start(); hostStarted(); } };
  $('b-create').onclick = hostRoom;
  $('b-join').onclick = joinRoom;
  $('code').addEventListener('keydown', e => { if (e.key === 'Enter') joinRoom(); });
  $('b-cancel').onclick = () => { leaveNet(); app.mode = null; show('online'); };
  $('b-resume').onclick = () => togglePause();
  $('b-quit').onclick = () => { leaveNet(); app.s = null; app.mode = null; app.paused = false; pickFor = null; show('title'); };
  $('b-menu').onclick = () => { leaveNet(); app.s = null; app.mode = null; show('title'); };
  $('b-again').onclick = () => {
    audio();
    if (app.mode === 'bot' || app.mode === 'local') { startLocal(app.mode); return; }
    if (app.mode === 'host' && net.host) { if (net.host.rematch()) hostStarted(); else $('b-again').textContent = 'Waiting. Tap again to start now'; return; }
    if (app.mode === 'guest' && net.guest) { net.guest.rematch(); $('b-again').disabled = true; $('b-again').textContent = 'Waiting for the host…'; }
  };
  $('b-mute').onclick = () => { J.muted = !J.muted; $('b-mute').textContent = 'Sound: ' + (J.muted ? 'off' : 'on'); try { localStorage.setItem(GAME.id + '-mute', J.muted ? '1' : '0'); } catch (e) {} };
  $('b-mute').textContent = 'Sound: ' + (J.muted ? 'off' : 'on');
  J.pressy();
  $('b-rotok').onclick = () => { document.body.classList.add('rotok'); resize(); };
  // a code in the link (#ABCD) pre-fills the join box
  try { const h = (location.hash || '').replace('#', '').toUpperCase(); if (/^[A-Z0-9]{4}$/.test(h)) $('code').value = h; } catch (e) {}
  // on the result screen, show where the rematch stands
  setInterval(() => {
    if (app.screen !== 'end' || !net.ch) return;
    if (net.host) { const n = net.host.unready(); if (net.host.ready && n) $('b-again').textContent = `Waiting for ${n}. Tap to start now`; else if (!n && net.host.slots.some((x, i) => i && x.id && !x.away)) $('b-again').textContent = 'Rematch (everyone is ready)'; }
    else if (net.guest && net.guest.rmh === net.guest.mid && net.guest.rm !== net.guest.mid) $('b-again').textContent = 'Rematch (the host is ready)';
  }, 400);

  resize();
  requestAnimationFrame(frame);
  window.__game = { app, net, slots, getLayout, view: () => lastView, frame, cardFrame, drawCards }; // handy for testing
}
