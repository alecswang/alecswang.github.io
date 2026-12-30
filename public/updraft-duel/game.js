/* Updraft Duel - rendering, controls, menus and online play */
{
  'use strict';
  const U = window.UD;
  const { CHARS, CHAR_IDS, MOVES, PLATS } = U;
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
    screen: 'title', mode: null, // 'bot' | 'local' | 'host' | 'guest'
    picks: ['juno', 'gravel'], pickStep: 0,
    s: null, botMem: {}, paused: false, demo: null, demoMem: [{}, {}],
    lastEv: 0, muted: false
  };
  try { app.muted = localStorage.getItem('ud-mute') === '1'; const p = localStorage.getItem('ud-pick'); if (CHARS[p]) app.picks[0] = p; } catch (e) {}

  function show(name) {
    app.screen = name;
    document.querySelectorAll('.scr').forEach(e => e.classList.toggle('on', e.id === 's-' + name));
    document.body.classList.toggle('fight', name === 'fight');
  }
  let toastT = 0;
  function toast(msg, ms) { const t = $('toast'); t.textContent = msg; t.style.display = 'block'; toastT = performance.now() + (ms || 2600); }

  // ---------------- audio ----------------
  let AC = null, master = null;
  function audio() {
    if (AC) { if (AC.state === 'suspended') AC.resume().catch(() => {}); return; }
    try { AC = new (window.AudioContext || window.webkitAudioContext)(); master = AC.createGain(); master.gain.value = 0.5; master.connect(AC.destination); } catch (e) { AC = null; }
  }
  let noiseBuf = null;
  function noise(dur, freq, q, vol, type) {
    if (!AC || app.muted) return;
    if (!noiseBuf) { noiseBuf = AC.createBuffer(1, AC.sampleRate, AC.sampleRate); const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
    const src = AC.createBufferSource(); src.buffer = noiseBuf;
    const f = AC.createBiquadFilter(); f.type = type || 'bandpass'; f.frequency.value = freq; f.Q.value = q;
    const g = AC.createGain(); const t = AC.currentTime;
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(f); f.connect(g); g.connect(master); src.start(t); src.stop(t + dur + 0.05);
  }
  function tone(f0, f1, dur, vol, type) {
    if (!AC || app.muted) return;
    const o = AC.createOscillator(), g = AC.createGain(), t = AC.currentTime;
    o.type = type || 'sine'; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.05);
  }
  const SFX = {
    hit(str) { const k = Math.min(1, str / 22); noise(0.12 + k * 0.2, 900 - k * 500, 0.8, 0.5 + k * 0.4); tone(180 - k * 80, 50, 0.15 + k * 0.2, 0.5 + k * 0.3, 'triangle'); },
    swing(h) { noise(h ? 0.22 : 0.12, h ? 700 : 1600, 1.5, h ? 0.18 : 0.1); },
    jump(air) { tone(air ? 420 : 300, air ? 760 : 560, 0.12, 0.12, 'square'); },
    land() { noise(0.08, 300, 1, 0.12, 'lowpass'); },
    dodge() { noise(0.18, 2600, 3, 0.12, 'highpass'); },
    ko() { tone(90, 30, 0.9, 0.8, 'sawtooth'); noise(0.9, 400, 0.5, 0.6, 'lowpass'); tone(500, 1400, 0.5, 0.2, 'triangle'); },
    tick() { tone(660, 660, 0.12, 0.2, 'square'); },
    go() { tone(523, 523, 0.3, 0.2, 'square'); tone(784, 784, 0.4, 0.15, 'square'); },
    rec() { tone(300, 1200, 0.3, 0.15, 'triangle'); noise(0.3, 1800, 1, 0.12); },
    pound() { noise(0.25, 200, 0.7, 0.4, 'lowpass'); }
  };

  // ---------------- input ----------------
  // a slot is one local player's controls
  function newSlot() { return { mx: 0, my: 0, held: { j: 0, l: 0, h: 0, d: 0 }, cnt: { j: 0, l: 0, h: 0, d: 0, dn: 0 }, used: { j: 0, l: 0, h: 0, d: 0, dn: 0 }, wasDown: false }; }
  const slots = [newSlot(), newSlot()];
  const kb = {};
  const KEYMAP = [
    { l: 'KeyA', r: 'KeyD', u: 'KeyW', d: 'KeyS', j: ['Space'], lt: 'KeyJ', hv: 'KeyK', dg: 'KeyL' },
    { l: 'ArrowLeft', r: 'ArrowRight', u: 'ArrowUp', d: 'ArrowDown', j: ['Enter', 'NumpadEnter', 'Numpad0'], lt: 'Comma', hv: 'Period', dg: 'Slash' }
  ];
  function keySlot(code) { // which slot a key drives
    for (let k = 0; k < 2; k++) { const m = KEYMAP[k]; if ([m.l, m.r, m.u, m.d, m.lt, m.hv, m.dg].includes(code) || m.j.includes(code)) return k; }
    return -1;
  }
  window.addEventListener('keydown', e => {
    if (e.target && e.target.tagName === 'INPUT') return;
    let k = keySlot(e.code); if (k < 0) return;
    if (app.mode !== 'local') k = 0; // single local player can use either keyset
    if (app.screen === 'fight') e.preventDefault();
    if (kb[e.code]) return; kb[e.code] = true; audio();
    const m = KEYMAP[keySlot(e.code)], sl = slots[k];
    if (m.j.includes(e.code)) sl.cnt.j++; else if (e.code === m.lt) sl.cnt.l++; else if (e.code === m.hv) sl.cnt.h++; else if (e.code === m.dg) sl.cnt.d++;
    if (app.screen === 'fight' && e.code === 'Escape') togglePause();
  });
  window.addEventListener('keyup', e => { kb[e.code] = false; });
  window.addEventListener('keydown', e => { if (e.code === 'Escape' && (app.screen === 'fight' || app.screen === 'pause')) togglePause(); });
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
          { id: 'd', x: cx + u * 1.22, y: cy, r: r * 0.9, label: 'Dodge', col: '#c6b6ff' }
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
            { id: 'd', x: bx + side * u * 1.25, y: by - u * 0.1, r: r * 0.9, label: 'Dodge', col: '#c6b6ff' }
          ] });
      }
    }
    return (layout = L);
  }
  const pointers = new Map(); // pointerId -> {kind:'stick'|'btn', set, id, ox, oy, x, y}
  const sticks = [null, null]; // active stick per set: {ox,oy,x,y,pid}
  function localSlotForSet(k) { return k; }
  function setForPoint(L, x, y) {
    // buttons first
    let best = null, bd = 1e9;
    L.sets.forEach((st, k) => st.btns.forEach(b => { const d = Math.hypot(x - b.x, y - b.y); if (d < b.r * 1.35 && d < bd) { bd = d; best = { k, b }; } }));
    if (best) return { kind: 'btn', k: best.k, id: best.b.id };
    for (let k = 0; k < L.sets.length; k++) { const z = L.sets[k].zone; if (x >= z[0] && x <= z[2] && y >= z[1] && y <= z[3]) return { kind: 'stick', k }; }
    return null;
  }
  cv.addEventListener('pointerdown', e => {
    if (app.screen !== 'fight') return;
    e.preventDefault(); audio();
    const L = getLayout(), x = e.clientX, y = e.clientY;
    if (Math.hypot(x - L.pause.x, y - L.pause.y) < L.pause.r * 1.4) { togglePause(); return; }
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
  function buzz(ms) { try { if (navigator.vibrate) navigator.vibrate(ms); } catch (e) {} }
  ['touchstart', 'touchmove', 'gesturestart', 'dblclick'].forEach(ev => document.addEventListener(ev, e => {
    if (app.screen === 'fight' || e.type === 'gesturestart' || e.type === 'dblclick') { if (e.cancelable) e.preventDefault(); }
  }, { passive: false }));
  document.addEventListener('contextmenu', e => e.preventDefault());

  // turn a slot (+ keyboard) into one frame of sim input
  function readSlot(k) {
    const sl = slots[k];
    let mx = sl.mx, my = sl.my;
    const sets = app.mode === 'local' ? [KEYMAP[k]] : KEYMAP;
    let held = { j: sl.held.j > 0, l: false, h: false, d: false };
    for (const m of sets) {
      const kx = (kb[m.r] ? 1 : 0) - (kb[m.l] ? 1 : 0), ky = (kb[m.d] ? 1 : 0) - (kb[m.u] ? 1 : 0);
      if (kx || ky) { mx = kx; my = ky; }
      if (m.j.some(c => kb[c])) held.j = true;
    }
    const down = my > 0.75;
    if (down && !sl.wasDown) sl.cnt.dn++;
    sl.wasDown = down;
    return { mx, my, jump: held.j, cnt: sl.cnt };
  }
  function edges(raw, used) { // compare counters with what was consumed
    const r = { mx: raw.mx, my: raw.my, jump: raw.jump, jp: raw.cnt.j > used.j, lp: raw.cnt.l > used.l, hp: raw.cnt.h > used.h, dp: raw.cnt.d > used.d, dpress: raw.cnt.dn > used.dn };
    used.j = raw.cnt.j; used.l = raw.cnt.l; used.h = raw.cnt.h; used.d = raw.cnt.d; used.dn = raw.cnt.dn;
    return r;
  }
  function resetSlots() { for (const sl of slots) { sl.mx = sl.my = 0; for (const k in sl.held) sl.held[k] = 0; for (const k in sl.cnt) sl.used[k] = sl.cnt[k]; } pointers.clear(); sticks[0] = sticks[1] = null; }

  // ---------------- particles & effects ----------------
  const parts = [];
  const fx = { shake: 0, flashKO: 0, koSide: null };
  function burst(x, y, n, col, sp, life, size, grav) {
    for (let i = 0; i < n; i++) { const a = Math.random() * Math.PI * 2, v = sp * (0.3 + Math.random()); parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life, max: life, col, size: size * (0.6 + Math.random() * 0.8), grav: grav || 0, kind: 'dot' }); }
  }
  function playEvent(e, view) {
    const who = view && view.p[e.a];
    switch (e.t) {
      case 'hit': {
        SFX.hit(e.a);
        const n = 8 + Math.min(20, e.a);
        burst(e.x, e.y, n, '#fff6c9', 6 + e.a * 0.5, 18, 5);
        parts.push({ x: e.x, y: e.y, life: 10, max: 10, kind: 'ring', size: 20 + e.a * 3, col: '#ffffff' });
        if (e.a > 14) parts.push({ x: e.x, y: e.y, life: 14, max: 14, kind: 'star', size: 30 + e.a * 2, col: '#ffd35c' });
        buzz(e.a > 14 ? 30 : 12);
        break; }
      case 'swing': SFX.swing(e.a); break;
      case 'jump': SFX.jump(e.a); burst(e.x, e.y, e.a ? 6 : 8, 'rgba(255,255,255,.8)', 3, 16, 6, -0.05); break;
      case 'land': SFX.land(); burst(e.x, e.y, 5, 'rgba(230,210,180,.8)', 2.5, 14, 5, -0.03); break;
      case 'dodge': SFX.dodge(); break;
      case 'rec': SFX.rec(); burst(e.x, e.y, 14, '#bff6ff', 5, 20, 5); break;
      case 'pound': SFX.pound(); burst(e.x, e.y, 16, 'rgba(230,210,180,.9)', 5, 20, 7, 0.1); break;
      case 'bounce': SFX.land(); break;
      case 'spawn': burst(e.x, e.y + 10, 18, '#ffffff', 3, 30, 9, -0.02); break;
      case 'ko': {
        SFX.ko(); buzz(60);
        const col = who ? CHARS[who.cid].color : '#fff';
        parts.push({ x: e.x, y: e.y, life: 50, max: 50, kind: 'ko', size: 1, col });
        burst(e.x, e.y, 40, col, 14, 40, 10);
        fx.flashKO = 1;
        break; }
      case 'tick': SFX.tick(); break;
      case 'go': SFX.go(); break;
    }
  }
  function stepParts() {
    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i]; p.life--;
      if (p.kind === 'dot') { p.x += p.vx; p.y += p.vy; p.vx *= 0.9; p.vy = p.vy * 0.9 + p.grav * 10; }
      if (p.life <= 0) parts.splice(i, 1);
    }
    if (parts.length > 400) parts.splice(0, parts.length - 400);
  }

  // ---------------- background art ----------------
  const clouds = []; for (let i = 0; i < 14; i++) clouds.push({ x: Math.random() * 3000 - 1500, y: Math.random() * 700 - 600, s: 0.6 + Math.random() * 1.2, d: 0.15 + Math.random() * 0.35, v: 0.1 + Math.random() * 0.25 });
  const isles = [{ x: -900, y: -260, s: 0.55, d: 0.25 }, { x: 760, y: -360, s: 0.45, d: 0.2 }, { x: 1300, y: -120, s: 0.7, d: 0.3 }, { x: -1500, y: -80, s: 0.6, d: 0.28 }];
  const stars = []; for (let i = 0; i < 40; i++) stars.push({ x: Math.random(), y: Math.random() * 0.35, r: Math.random() * 1.5 + 0.5 });

  const cam = { x: 0, y: -150, z: 0.5 };
  function updateCam(view, snap) {
    const live = view ? view.p.filter(p => !p.respawn) : [];
    let x1 = -450, x2 = 450, y1 = -420, y2 = 60;
    if (live.length) {
      x1 = Math.min(...live.map(p => p.x)) - 220; x2 = Math.max(...live.map(p => p.x)) + 220;
      y1 = Math.min(...live.map(p => p.y)) - 280; y2 = Math.max(...live.map(p => p.y)) + 130;
      x1 = Math.min(x1, -500); x2 = Math.max(x2, 500); y1 = Math.min(y1, -380); y2 = Math.max(y2, 90);
      x1 = Math.max(x1, -1150); x2 = Math.min(x2, 1150); y1 = Math.max(y1, -950); y2 = Math.min(y2, 760);
    }
    const tw = Math.max(1, x2 - x1), th = Math.max(1, y2 - y1);
    let z = Math.min(W / tw, H / th);
    const zmax = Math.min(W / 1060, H / 610), zmin = Math.min(W / 2300, H / 1500);
    z = Math.max(zmin, Math.min(zmax, z));
    const tx = (x1 + x2) / 2, ty = (y1 + y2) / 2;
    const k = snap ? 1 : 0.08;
    cam.x += (tx - cam.x) * k; cam.y += (ty - cam.y) * k; cam.z += (z - cam.z) * k;
  }

  function drawSky(t) {
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#0f2f4a'); g.addColorStop(0.45, '#2c6b84'); g.addColorStop(0.75, '#f0a274'); g.addColorStop(1, '#ffcf8f');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = 'rgba(255,255,255,.7)';
    for (const s of stars) { ctx.globalAlpha = 0.3 + 0.3 * Math.sin(t * 0.002 + s.x * 40); ctx.beginPath(); ctx.arc(s.x * W, s.y * H, s.r, 0, 7); ctx.fill(); }
    ctx.globalAlpha = 1;
    // sun
    const sx = W * 0.72 - cam.x * 0.02 * cam.z, sy = H * 0.74 - cam.y * 0.03 * cam.z, sr = Math.min(W, H) * 0.22;
    const sg = ctx.createRadialGradient(sx, sy, sr * 0.2, sx, sy, sr * 2.2);
    sg.addColorStop(0, 'rgba(255,230,150,.9)'); sg.addColorStop(0.3, 'rgba(255,190,120,.35)'); sg.addColorStop(1, 'rgba(255,170,110,0)');
    ctx.fillStyle = sg; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#ffe7a3'; ctx.beginPath(); ctx.arc(sx, sy, sr * 0.55, 0, 7); ctx.fill();
  }
  function px(wx, d) { return (wx - cam.x * d) * cam.z + W / 2; }
  function py(wy, d) { return (wy - cam.y * d) * cam.z + H / 2; }
  function drawCloud(x, y, s) {
    ctx.beginPath();
    ctx.arc(x, y, 40 * s, 0, 7); ctx.arc(x + 46 * s, y - 14 * s, 52 * s, 0, 7); ctx.arc(x + 100 * s, y, 38 * s, 0, 7); ctx.arc(x + 50 * s, y + 12 * s, 44 * s, 0, 7);
    ctx.fill();
  }
  function drawFar(t) {
    for (const c of clouds) {
      c.x += c.v; if (c.x > 1700) c.x = -1700;
      ctx.fillStyle = `rgba(255,236,220,${0.18 + c.d * 0.4})`;
      drawCloud(px(c.x, c.d), py(c.y, c.d), c.s * cam.z * 1.4);
    }
    for (const is of isles) {
      const x = px(is.x, is.d), y = py(is.y, is.d), s = is.s * cam.z * 1.6;
      ctx.fillStyle = 'rgba(40,70,90,.55)';
      ctx.beginPath(); ctx.moveTo(x - 120 * s, y); ctx.lineTo(x + 120 * s, y); ctx.lineTo(x + 40 * s, y + 90 * s); ctx.lineTo(x, y + 150 * s); ctx.lineTo(x - 50 * s, y + 80 * s); ctx.closePath(); ctx.fill();
      ctx.fillStyle = 'rgba(70,110,90,.6)'; ctx.fillRect(x - 120 * s, y - 8 * s, 240 * s, 10 * s);
      ctx.fillStyle = 'rgba(40,70,90,.55)'; ctx.beginPath(); ctx.arc(x - 40 * s, y - 30 * s, 26 * s, 0, 7); ctx.arc(x - 10 * s, y - 50 * s, 30 * s, 0, 7); ctx.fill();
    }
  }
  function drawStage(t) {
    // main island (world space)
    const p = PLATS[0];
    ctx.fillStyle = '#5b3a2a';
    ctx.beginPath();
    ctx.moveTo(p.x1, p.y); ctx.lineTo(p.x2, p.y); ctx.lineTo(p.x2 - 10, p.y + 64);
    ctx.quadraticCurveTo(p.x2 - 60, p.y + 150, 190, p.y + 210); ctx.lineTo(60, p.y + 330); ctx.lineTo(-20, p.y + 260);
    ctx.lineTo(-120, p.y + 300); ctx.lineTo(-210, p.y + 190); ctx.quadraticCurveTo(p.x1 + 60, p.y + 150, p.x1 + 10, p.y + 64); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#7a5038';
    ctx.beginPath(); ctx.moveTo(p.x1 + 10, p.y + 20); ctx.lineTo(p.x2 - 10, p.y + 20); ctx.lineTo(p.x2 - 20, p.y + 64); ctx.lineTo(p.x1 + 20, p.y + 64); ctx.closePath(); ctx.fill();
    // strata lines
    ctx.strokeStyle = 'rgba(0,0,0,.18)'; ctx.lineWidth = 4;
    for (let i = 0; i < 4; i++) { ctx.beginPath(); ctx.moveTo(p.x1 + 60 + i * 30, p.y + 90 + i * 40); ctx.lineTo(p.x2 - 70 - i * 40, p.y + 100 + i * 38); ctx.stroke(); }
    // crystals
    ctx.fillStyle = '#7fe0ff';
    [[-150, 230, 1], [120, 250, 0.8], [40, 300, 0.7]].forEach(([x, y, s]) => { ctx.globalAlpha = 0.75 + 0.25 * Math.sin(t * 0.003 + x); ctx.beginPath(); ctx.moveTo(x, y - 22 * s); ctx.lineTo(x + 9 * s, y); ctx.lineTo(x, y + 26 * s); ctx.lineTo(x - 9 * s, y); ctx.closePath(); ctx.fill(); });
    ctx.globalAlpha = 1;
    // vines
    ctx.strokeStyle = '#3f8a47'; ctx.lineWidth = 5; ctx.lineCap = 'round';
    [-380, -260, 300, 395].forEach((x, i) => { const L = 80 + (i % 2) * 70; ctx.beginPath(); ctx.moveTo(x, p.y + 30); ctx.quadraticCurveTo(x + 14 * Math.sin(t * 0.0015 + i), p.y + L / 2, x + 6 * Math.sin(t * 0.002 + i), p.y + L); ctx.stroke(); });
    // grass top
    ctx.fillStyle = '#5fbf5a'; roundRect(p.x1 - 6, p.y - 4, p.x2 - p.x1 + 12, 26, 12); ctx.fill();
    ctx.fillStyle = '#86dc6c'; roundRect(p.x1 + 4, p.y - 4, p.x2 - p.x1 - 8, 9, 5); ctx.fill();
    ctx.fillStyle = '#4aa64b';
    for (let x = p.x1 + 8; x < p.x2 - 8; x += 26) { ctx.beginPath(); ctx.moveTo(x, p.y + 20); ctx.lineTo(x + 7, p.y + 34); ctx.lineTo(x + 14, p.y + 20); ctx.fill(); }
    // little tree & lantern props
    ctx.fillStyle = '#4a2f22'; ctx.fillRect(-372, -78, 12, 78);
    ctx.fillStyle = '#e57a59'; ctx.beginPath(); ctx.arc(-366, -92, 34, 0, 7); ctx.arc(-392, -70, 24, 0, 7); ctx.arc(-342, -70, 24, 0, 7); ctx.fill();
    ctx.fillStyle = '#4a2f22'; ctx.fillRect(390, -60, 6, 60);
    ctx.fillStyle = `rgba(255,214,120,${0.75 + 0.2 * Math.sin(t * 0.005)})`; ctx.beginPath(); ctx.arc(393, -66, 10, 0, 7); ctx.fill();
    // soft platforms: wooden planks
    for (let k = 1; k < PLATS.length; k++) {
      const q = PLATS[k], w = q.x2 - q.x1;
      if (k === 3) { // stone ledge
        ctx.fillStyle = '#8d97a6'; roundRect(q.x1, q.y - 2, w, 22, 9); ctx.fill();
        ctx.fillStyle = '#b6c0cc'; roundRect(q.x1 + 4, q.y - 2, w - 8, 7, 4); ctx.fill();
        ctx.fillStyle = '#6c7584'; ctx.beginPath(); ctx.moveTo(q.x1 + 20, q.y + 20); ctx.lineTo(q.x2 - 20, q.y + 20); ctx.lineTo((q.x1 + q.x2) / 2, q.y + 70); ctx.closePath(); ctx.fill();
        continue;
      }
      ctx.strokeStyle = 'rgba(70,40,25,.8)'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(q.x1 + 14, q.y + 14); ctx.lineTo(q.x1 + 24, q.y + 60); ctx.moveTo(q.x2 - 14, q.y + 14); ctx.lineTo(q.x2 - 24, q.y + 60); ctx.stroke();
      ctx.fillStyle = '#b97a45'; roundRect(q.x1, q.y - 2, w, 18, 6); ctx.fill();
      ctx.strokeStyle = 'rgba(80,45,20,.6)'; ctx.lineWidth = 2;
      for (let x = q.x1 + 30; x < q.x2 - 10; x += 32) { ctx.beginPath(); ctx.moveTo(x, q.y); ctx.lineTo(x, q.y + 14); ctx.stroke(); }
      ctx.fillStyle = '#d99a5c'; roundRect(q.x1 + 3, q.y - 2, w - 6, 5, 3); ctx.fill();
    }
  }
  function roundRect(x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }

  // ---------------- fighters ----------------
  const trails = [[], []];
  function attackPhase(p) {
    const m = MOVES[p.act]; if (!m) return null;
    const fr = U.frames(m, CHARS[p.cid]);
    if (p.af < fr.s) return { ph: 'wind', k: p.af / fr.s, m, fr };
    if (p.af < fr.s + fr.a) return { ph: 'hit', k: (p.af - fr.s) / fr.a, m, fr };
    return { ph: 'end', k: (p.af - fr.s - fr.a) / fr.e, m, fr };
  }
  function drawFighter(p, t, label, ctx2) {
    const c = CHARS[p.cid];
    const g = ctx2 || ctx;
    if (p.respawn > 0) return;
    const ap = attackPhase(p);
    let alpha = 1;
    if (p.act === 'spot' || p.act === 'roll' || p.act === 'adodge') alpha = 0.45;
    else if (p.inv > 0 && Math.floor(t / 70) % 2) alpha = 0.6;
    g.save();
    g.globalAlpha = alpha;
    // spawn cloud
    if (p.float > 0) { g.fillStyle = 'rgba(255,255,255,.85)'; g.beginPath(); g.ellipse(p.x, p.y + 6, c.w * 0.9, 14, 0, 0, 7); g.fill(); }
    // shadow on ground
    if (p.ground >= 0) { g.fillStyle = 'rgba(0,0,0,.22)'; g.beginPath(); g.ellipse(p.x, p.y + 2, c.w * 0.55, 7, 0, 0, 7); g.fill(); }
    // swoosh behind
    if (ap && ap.ph === 'hit') drawSwoosh(g, p, ap, c);
    g.translate(p.x, p.y);
    let sx = 1, sy = 1, rot = 0;
    const bob = p.ground >= 0 && p.act === 'idle' ? Math.sin(t * 0.008 + p.i) * 2 : 0;
    if (p.act === 'land') { sx = 1.15; sy = 0.85; }
    if (p.ground < 0 && p.act === 'idle') { sy = 1 + Math.min(0.12, Math.abs(p.vy) * 0.01); sx = 2 - sy; }
    if (p.act === 'hurt') rot = Math.atan2(p.vy, p.vx * p.face) * 0.25 + (Math.hypot(p.vx, p.vy) > 14 ? t * 0.02 : 0);
    if (p.act === 'roll') rot = p.face * (p.af / 24) * Math.PI * 2;
    if (ap && ap.m === MOVES.rec) rot = Math.sin(ap.k * Math.PI) * 0.2;
    g.translate(0, -c.h / 2 + bob);
    g.rotate(rot);
    g.scale(sx * p.face, sy);
    const flash = p.flash > 0 && p.flash % 4 < 2;
    if (p.cid === 'gravel') drawGravel(g, p, c, ap, flash, t);
    else if (p.cid === 'wisp') drawWisp(g, p, c, ap, flash, t);
    else drawJuno(g, p, c, ap, flash, t);
    g.restore();
    if (label) {
      g.save();
      g.font = '800 22px Nunito, sans-serif'; g.textAlign = 'center';
      const col = p.i === 0 ? '#ffd35c' : '#7fe0ff';
      g.fillStyle = col;
      g.beginPath(); g.moveTo(p.x - 9, p.y - c.h - 30); g.lineTo(p.x + 9, p.y - c.h - 30); g.lineTo(p.x, p.y - c.h - 18); g.closePath(); g.fill();
      g.fillText(label, p.x, p.y - c.h - 38);
      g.restore();
    }
  }
  // local helpers: in fighter space, origin = body center, +x = facing
  function handTarget(p, ap, c) {
    // where the striking limb/weapon reaches, in local space
    if (!ap) return null;
    const m = ap.m, sc = Math.sqrt(c.w / 58);
    const hx = m.hb[0] * sc, hy = m.hb[1] * (c.h / 86) + c.h / 2;
    let k = ap.ph === 'wind' ? -0.35 * ap.k : ap.ph === 'hit' ? 1 : 1 - ap.k;
    if (m.both && ap.ph === 'hit') return { x: (ap.k < 0.5 ? 1 : -1) * 70 * sc, y: hy, k: 1 };
    return { x: hx * k, y: hy * Math.max(0, k), k };
  }
  function drawSwoosh(g, p, ap, c) {
    const hb = U.hitbox(p); if (!hb) return;
    const cx = (hb[0] + hb[2]) / 2, cy = (hb[1] + hb[3]) / 2, rx = (hb[2] - hb[0]) / 2, ry = (hb[3] - hb[1]) / 2;
    g.save();
    const grd = g.createRadialGradient(cx, cy, 2, cx, cy, Math.max(rx, ry));
    grd.addColorStop(0, 'rgba(255,255,255,.85)'); grd.addColorStop(0.6, hexA(c.color, 0.55)); grd.addColorStop(1, hexA(c.color, 0));
    g.fillStyle = grd;
    g.beginPath(); g.ellipse(cx, cy, rx * 1.05, ry * 1.05, 0, 0, 7); g.fill();
    g.strokeStyle = 'rgba(255,255,255,.9)'; g.lineWidth = 5; g.lineCap = 'round';
    const a0 = ap.m.ang * Math.PI / 180;
    g.beginPath(); g.ellipse(cx, cy, rx * 0.9, ry * 0.9, 0, -Math.PI * 0.8 - a0 * p.face * 0.3, -Math.PI * 0.8 + Math.PI * 1.2 * (0.3 + ap.k * 0.7)); g.stroke();
    g.restore();
  }
  function hexA(hex, a) { const n = parseInt(hex.slice(1), 16); return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`; }
  function eyes(g, x, y, s, col, blink, hurt) {
    if (hurt) { g.strokeStyle = '#1a1010'; g.lineWidth = 3; for (const ex of [x - s, x + s * 0.9]) { g.beginPath(); g.moveTo(ex - 4, y - 4); g.lineTo(ex + 4, y + 4); g.moveTo(ex + 4, y - 4); g.lineTo(ex - 4, y + 4); g.stroke(); } return; }
    g.fillStyle = col;
    for (const ex of [x - s, x + s * 0.9]) { g.beginPath(); g.ellipse(ex, y, 4.5, blink ? 1 : 6.5, 0, 0, 7); g.fill(); }
  }
  function drawGravel(g, p, c, ap, flash, t) {
    const w = c.w, h = c.h;
    // body: boulder
    g.fillStyle = flash ? '#fff' : '#9a7a63';
    g.beginPath();
    g.moveTo(-w * 0.48, h * 0.42); g.lineTo(-w * 0.55, -h * 0.05); g.lineTo(-w * 0.35, -h * 0.45); g.lineTo(w * 0.1, -h * 0.52);
    g.lineTo(w * 0.48, -h * 0.32); g.lineTo(w * 0.55, h * 0.1); g.lineTo(w * 0.42, h * 0.48); g.closePath(); g.fill();
    if (!flash) {
      g.fillStyle = '#b8977c'; g.beginPath(); g.moveTo(-w * 0.3, -h * 0.4); g.lineTo(w * 0.08, -h * 0.47); g.lineTo(w * 0.38, -h * 0.28); g.lineTo(w * 0.1, -h * 0.2); g.closePath(); g.fill();
      g.strokeStyle = c.dark; g.lineWidth = 3; g.beginPath(); g.moveTo(-w * 0.2, h * 0.1); g.lineTo(-w * 0.05, h * 0.25); g.lineTo(-w * 0.15, h * 0.4); g.stroke();
      g.fillStyle = '#5fbf5a'; g.beginPath(); g.ellipse(-w * 0.08, -h * 0.5, w * 0.22, 7, -0.15, 0, 7); g.fill();
      // band
      g.fillStyle = c.color; g.fillRect(-w * 0.52, h * 0.18, w * 1.02, 9);
    }
    eyes(g, w * 0.18, -h * 0.15, 11, '#ffcf4a', Math.sin(t * 0.003 + 1) > 0.98, p.act === 'hurt');
    // fists
    const tgt = handTarget(p, ap, c);
    const back = { x: -w * 0.55, y: h * 0.12 + Math.sin(t * 0.006) * 3 };
    const front = tgt ? { x: w * 0.5 + tgt.x * 0.9, y: h * 0.1 + (tgt.y - h * 0.1) * Math.max(0, tgt.k) } : { x: w * 0.6, y: h * 0.12 + Math.cos(t * 0.006) * 3 };
    for (const f of [back, front]) {
      g.fillStyle = flash ? '#fff' : c.color; g.beginPath(); g.arc(f.x, f.y, f === front && ap && ap.m.heavy ? 19 : 15, 0, 7); g.fill();
      if (!flash) { g.fillStyle = c.dark; g.beginPath(); g.arc(f.x + 4, f.y + 3, 5, 0, 7); g.fill(); }
    }
  }
  function drawJuno(g, p, c, ap, flash, t) {
    const w = c.w, h = c.h;
    // cloak
    g.fillStyle = flash ? '#fff' : c.dark;
    g.beginPath(); g.moveTo(-w * 0.45, h * 0.5); g.quadraticCurveTo(-w * 0.62 - Math.min(14, Math.abs(p.vx) * 2), h * 0.1, -w * 0.3, -h * 0.15); g.lineTo(w * 0.2, -h * 0.1); g.lineTo(w * 0.4, h * 0.5); g.closePath(); g.fill();
    // body
    g.fillStyle = flash ? '#fff' : c.color;
    roundRectG(g, -w * 0.42, -h * 0.3, w * 0.84, h * 0.78, w * 0.36); g.fill();
    // head
    g.beginPath(); g.arc(0, -h * 0.28, w * 0.42, 0, 7); g.fill();
    if (!flash) {
      g.fillStyle = '#ffe8d2'; g.beginPath(); g.ellipse(w * 0.1, -h * 0.26, w * 0.28, w * 0.24, 0, 0, 7); g.fill();
      // crest
      g.fillStyle = '#ffd35c'; g.beginPath(); g.moveTo(-w * 0.1, -h * 0.5); g.lineTo(w * 0.05, -h * 0.72); g.lineTo(w * 0.15, -h * 0.48); g.closePath(); g.fill();
      g.fillStyle = c.dark; g.fillRect(-w * 0.42, h * 0.15, w * 0.84, 6);
    }
    eyes(g, w * 0.15, -h * 0.27, 8, '#2a1020', Math.sin(t * 0.0027 + 2) > 0.98, p.act === 'hurt');
    // staff
    const tgt = handTarget(p, ap, c);
    let ang = -1.2 + Math.sin(t * 0.004) * 0.05, len = 82;
    if (tgt) { ang = Math.atan2(tgt.y - h * 0.05, tgt.x + 4); len = 70 + Math.max(0, tgt.k) * 30; if (ap.m.both && ap.ph === 'hit') ang = ap.k < 0.5 ? 0.1 : Math.PI - 0.1; }
    const hx = w * 0.25, hy = h * 0.08;
    g.strokeStyle = flash ? '#fff' : '#6b4a2f'; g.lineWidth = 7; g.lineCap = 'round';
    g.beginPath(); g.moveTo(hx - Math.cos(ang) * len * 0.35, hy - Math.sin(ang) * len * 0.35); g.lineTo(hx + Math.cos(ang) * len * 0.65, hy + Math.sin(ang) * len * 0.65); g.stroke();
    g.fillStyle = '#7fe0ff'; g.beginPath(); g.arc(hx + Math.cos(ang) * len * 0.65, hy + Math.sin(ang) * len * 0.65, ap && ap.ph === 'hit' ? 10 : 7, 0, 7); g.fill();
    g.fillStyle = flash ? '#fff' : '#ffe8d2'; g.beginPath(); g.arc(hx, hy, 7, 0, 7); g.fill();
  }
  function drawWisp(g, p, c, ap, flash, t) {
    const w = c.w, h = c.h;
    // scarf trailing opposite to motion
    const sway = Math.sin(t * 0.012 + p.i) * 6;
    const back = -18 - Math.min(26, Math.abs(p.vx) * 3);
    g.strokeStyle = flash ? '#fff' : '#ffd35c'; g.lineWidth = 9; g.lineCap = 'round';
    g.beginPath(); g.moveTo(-w * 0.1, -h * 0.12); g.quadraticCurveTo(back, -h * 0.1 + sway, back * 1.9, -h * 0.02 - sway + p.vy * 1.2); g.stroke();
    // body teardrop
    g.fillStyle = flash ? '#fff' : c.color;
    g.beginPath(); g.moveTo(0, -h * 0.55); g.bezierCurveTo(w * 0.62, -h * 0.2, w * 0.55, h * 0.45, 0, h * 0.45); g.bezierCurveTo(-w * 0.55, h * 0.45, -w * 0.62, -h * 0.2, 0, -h * 0.55); g.fill();
    if (!flash) {
      g.fillStyle = '#9ff2e6'; g.beginPath(); g.ellipse(w * 0.08, -h * 0.05, w * 0.3, h * 0.24, 0, 0, 7); g.fill();
      g.fillStyle = '#2b9a54'; g.beginPath(); g.ellipse(-w * 0.05, -h * 0.58, 6, 14, -0.6, 0, 7); g.fill();
    }
    eyes(g, w * 0.14, -h * 0.07, 8, '#062c2a', Math.sin(t * 0.0031) > 0.98, p.act === 'hurt');
    // feet / hands
    const tgt = handTarget(p, ap, c);
    g.fillStyle = flash ? '#fff' : c.dark;
    const ft = tgt ? { x: tgt.x * 0.95, y: tgt.y * 0.95 } : { x: w * 0.35, y: h * 0.05 + Math.sin(t * 0.01) * 3 };
    g.beginPath(); g.arc(ft.x + (tgt ? 0 : 6), ft.y, tgt && ap.ph === 'hit' ? 10 : 7, 0, 7); g.fill();
    g.beginPath(); g.arc(-w * 0.32, h * 0.1, 7, 0, 7); g.fill();
    g.beginPath(); g.ellipse(-w * 0.12, h * 0.48, 9, 6, 0, 0, 7); g.ellipse(w * 0.16, h * 0.48, 9, 6, 0, 0, 7); g.fill();
  }
  function roundRectG(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }

  function drawParts() {
    for (const p of parts) {
      const a = p.life / p.max;
      if (p.kind === 'dot') { ctx.globalAlpha = a; ctx.fillStyle = p.col; ctx.beginPath(); ctx.arc(p.x, p.y, p.size * (0.5 + a * 0.5), 0, 7); ctx.fill(); }
      else if (p.kind === 'ring') { ctx.globalAlpha = a; ctx.strokeStyle = p.col; ctx.lineWidth = 6 * a; ctx.beginPath(); ctx.arc(p.x, p.y, p.size * (1.6 - a), 0, 7); ctx.stroke(); }
      else if (p.kind === 'star') { ctx.globalAlpha = a; ctx.fillStyle = p.col; ctx.beginPath(); for (let i = 0; i < 16; i++) { const r = i % 2 ? p.size * 0.35 : p.size * (1.3 - a * 0.5); const an = i / 16 * Math.PI * 2; ctx.lineTo(p.x + Math.cos(an) * r, p.y + Math.sin(an) * r); } ctx.closePath(); ctx.fill(); }
      else if (p.kind === 'ko') {
        ctx.globalAlpha = a; ctx.fillStyle = p.col;
        const ang = Math.atan2(cam.y - p.y, cam.x - p.x);
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(ang);
        const len = 1600 * (1 - a * 0.3), wd = 140 * a;
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(len, -wd); ctx.lineTo(len, wd); ctx.closePath(); ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,' + a + ')'; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(len, -wd * 0.35); ctx.lineTo(len, wd * 0.35); ctx.closePath(); ctx.fill();
        ctx.restore();
      }
    }
    ctx.globalAlpha = 1;
  }

  // ---------------- HUD & controls ----------------
  function dmgColor(d) { if (d < 50) return '#ffffff'; if (d < 100) return '#ffe066'; if (d < 150) return '#ff9a3c'; return '#ff4d4d'; }
  function names() {
    if (app.mode === 'bot') return ['You', 'Bot'];
    if (app.mode === 'host') return ['You', 'Friend'];
    if (app.mode === 'guest') return ['Friend', 'You'];
    return ['P1', 'P2'];
  }
  function drawHUD(view) {
    const nm = names();
    const u = Math.min(W, H);
    const pw = Math.min(210, W * 0.26), ph = Math.max(54, u * 0.15);
    view.p.forEach((p, i) => {
      const c = CHARS[p.cid];
      const x = i === 0 ? safe.l + 10 : W - safe.r - 10 - pw, y = safe.t + 8;
      ctx.fillStyle = 'rgba(8,26,40,.62)'; roundRect(x, y, pw, ph, 14); ctx.fill();
      ctx.fillStyle = c.color; ctx.beginPath(); ctx.arc(x + ph / 2, y + ph / 2, ph * 0.34, 0, 7); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.font = `800 ${Math.round(ph * 0.22)}px Nunito, sans-serif`; ctx.textAlign = 'left';
      ctx.fillText(nm[i] + ' · ' + c.name, x + ph * 0.95, y + ph * 0.32);
      const shakeD = p.flash > 0 ? (Math.random() - 0.5) * 4 : 0;
      ctx.font = `400 ${Math.round(ph * 0.5)}px 'Lilita One', Nunito, sans-serif`;
      ctx.fillStyle = 'rgba(0,0,0,.4)'; ctx.fillText(Math.round(p.dmg) + '%', x + ph * 0.95 + 2 + shakeD, y + ph * 0.86 + 2);
      ctx.fillStyle = dmgColor(p.dmg); ctx.fillText(Math.round(p.dmg) + '%', x + ph * 0.95 + shakeD, y + ph * 0.86);
      for (let k = 0; k < 3; k++) {
        ctx.fillStyle = k < p.stocks ? c.color : 'rgba(255,255,255,.18)';
        ctx.beginPath(); ctx.arc(x + pw - 14 - k * 16, y + ph * 0.72, 6, 0, 7); ctx.fill();
      }
    });
    // countdown
    if (view.phase === 'cd') {
      const n = Math.ceil(view.cd / 50);
      bigText(n > 0 ? String(n) : '', 1);
    } else if (view.phase === 'fight' && view.f !== undefined && goShownUntil > performance.now()) bigText('FIGHT!', 1);
  }
  let goShownUntil = 0;
  function bigText(s, a) {
    ctx.save(); ctx.globalAlpha = a; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = `400 ${Math.round(Math.min(W, H) * 0.19)}px 'Lilita One', Nunito, sans-serif`;
    ctx.fillStyle = '#b24a2c'; ctx.fillText(s, W / 2, H * 0.42 + 6);
    ctx.fillStyle = '#ffd35c'; ctx.fillText(s, W / 2, H * 0.42);
    ctx.restore();
  }
  function drawControls() {
    const L = getLayout();
    ctx.save();
    // pause
    ctx.fillStyle = 'rgba(8,26,40,.5)'; ctx.beginPath(); ctx.arc(L.pause.x, L.pause.y, L.pause.r, 0, 7); ctx.fill();
    ctx.fillStyle = '#fff'; const pr = L.pause.r * 0.35;
    ctx.fillRect(L.pause.x - pr, L.pause.y - pr, pr * 0.65, pr * 2); ctx.fillRect(L.pause.x + pr * 0.35, L.pause.y - pr, pr * 0.65, pr * 2);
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
      if (!s && !L.two) { ctx.globalAlpha = 0.5; ctx.font = `800 ${Math.round(st.R * 0.22)}px Nunito`; ctx.textAlign = 'center'; ctx.fillText('drag to move', base.x, base.y + st.R + st.R * 0.32); }
      // buttons
      for (const b of st.btns) {
        const on = sl.held[b.id] > 0;
        ctx.globalAlpha = on ? 0.95 : 0.6;
        ctx.fillStyle = on ? b.col : 'rgba(8,26,40,.7)';
        ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, 7); ctx.fill();
        ctx.strokeStyle = b.col; ctx.lineWidth = 4; ctx.stroke();
        ctx.globalAlpha = 1;
        ctx.fillStyle = on ? '#1b0f08' : '#fff';
        ctx.font = `800 ${Math.round(b.r * 0.36)}px Nunito, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(b.label, b.x, b.y);
      }
    });
    ctx.restore();
  }

  // ---------------- render a view ----------------
  function render(view, t, opts) {
    opts = opts || {};
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    drawSky(t);
    updateCam(view, opts.snap);
    drawFar(t);
    let shx = 0, shy = 0;
    const sh = Math.max(view ? view.shake || 0 : 0, fx.shake);
    if (sh > 0.3) { shx = (Math.random() - 0.5) * sh * 2; shy = (Math.random() - 0.5) * sh * 2; }
    const z = cam.z;
    ctx.setTransform(DPR * z, 0, 0, DPR * z, DPR * (W / 2 - cam.x * z + shx), DPR * (H / 2 - cam.y * z + shy));
    drawStage(t);
    if (view) {
      const labels = opts.labels || [];
      view.p.forEach((p, i) => drawFighter(p, t, labels[i]));
    }
    drawParts();
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    if (fx.flashKO > 0) { ctx.fillStyle = `rgba(255,255,255,${fx.flashKO * 0.35})`; ctx.fillRect(0, 0, W, H); fx.flashKO = Math.max(0, fx.flashKO - 0.06); }
    // offscreen arrows
    if (view && opts.hud) {
      view.p.forEach(p => {
        if (p.respawn) return;
        const sx = (p.x - cam.x) * z + W / 2, sy = (p.y - CHARS[p.cid].h / 2 - cam.y) * z + H / 2;
        if (sx > -10 && sx < W + 10 && sy > -10 && sy < H + 10) return;
        const ax = Math.max(30, Math.min(W - 30, sx)), ay = Math.max(30 + safe.t, Math.min(H - 30, sy));
        ctx.fillStyle = CHARS[p.cid].color; ctx.beginPath(); ctx.arc(ax, ay, 18, 0, 7); ctx.fill();
        ctx.fillStyle = '#fff'; ctx.font = '800 12px Nunito'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(Math.round(p.dmg) + '%', ax, ay);
      });
    }
    if (view && opts.hud) drawHUD(view);
    if (opts.controls) drawControls();
  }

  // ---------------- character cards ----------------
  const cardCanvases = {};
  function buildCards(sel) {
    const box = $('cards'); box.textContent = '';
    for (const id of CHAR_IDS) {
      const c = CHARS[id];
      const b = document.createElement('button'); b.className = 'card' + (id === sel ? ' sel' : ''); b.dataset.id = id;
      const cvs = document.createElement('canvas'); cvs.width = 220; cvs.height = 220; cardCanvases[id] = cvs;
      const nm = document.createElement('b'); nm.textContent = c.name; nm.style.color = c.color;
      const bl = document.createElement('small'); bl.textContent = c.blurb;
      const bars = document.createElement('div'); bars.className = 'bars';
      for (const [k, v] of Object.entries(c.stats)) { const r = document.createElement('div'); const s = document.createElement('span'); s.textContent = k; const i = document.createElement('i'); i.style.setProperty('--v', v * 20 + '%'); i.style.setProperty('--c', c.color); r.append(s, i); bars.append(r); }
      b.append(cvs, nm, bl, bars);
      b.addEventListener('click', () => { audio(); app.picks[app.pickStep] = id; box.querySelectorAll('.card').forEach(e => e.classList.toggle('sel', e.dataset.id === id)); });
      box.append(b);
    }
  }
  const cardPose = {};
  function drawCards(t) {
    for (const id of CHAR_IDS) {
      const cvs = cardCanvases[id]; if (!cvs || !cvs.isConnected) continue;
      const g = cvs.getContext('2d'); g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, 220, 220);
      const grd = g.createRadialGradient(110, 120, 10, 110, 120, 110); grd.addColorStop(0, hexA(CHARS[id].color, 0.45)); grd.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = grd; g.fillRect(0, 0, 220, 220);
      const sel = app.picks[app.pickStep] === id;
      const cp = cardPose[id] || (cardPose[id] = { act: 'idle', af: 0, next: 60 });
      if (sel) { cp.next--; if (cp.next <= 0) { cp.act = ['jab', 'sHv', 'uLt', 'nAir'][Math.floor(Math.random() * 4)]; cp.af = 0; cp.next = 120; } }
      if (MOVES[cp.act]) { cp.af++; if (cp.af >= U.frames(MOVES[cp.act], CHARS[id]).t) { cp.act = 'idle'; cp.af = 0; } }
      const sc = 1.25;
      g.setTransform(sc, 0, 0, sc, 110 - 0 * sc, 190);
      drawFighter({ i: 0, x: 0, y: 0, cid: id, act: cp.act, af: cp.af, face: 1, vx: 0, vy: 0, ground: 0, inv: 0, respawn: 0, flash: 0, float: 0 }, t, null, g);
    }
  }

  // ---------------- local game loop ----------------
  function startLocal(mode) {
    app.mode = mode; layout = null;
    const p0 = app.picks[0];
    let p1 = app.picks[1];
    if (mode === 'bot') { const others = CHAR_IDS.filter(c => c !== p0); p1 = others[Math.floor(Math.random() * others.length)]; }
    app.s = U.newMatch(p0, p1, 3); app.botMem = {}; app.lastEv = 0; parts.length = 0;
    resetSlots(); enterFight();
  }
  function enterFight() {
    show('fight'); app.paused = false; goShownUntil = 0;
    trails[0] = []; trails[1] = [];
    updateCam(null, true);
    try { const d = document.documentElement; if (d.requestFullscreen && !document.fullscreenElement && matchMedia('(pointer:coarse)').matches) d.requestFullscreen({ navigationUI: 'hide' }).catch(() => {}); } catch (e) {}
    try { if (navigator.wakeLock) navigator.wakeLock.request('screen').catch(() => {}); } catch (e) {}
  }
  function togglePause() {
    if (app.mode === 'host' || app.mode === 'guest') { // online: no pausing, show quit option
      if (app.screen === 'pause') { show('fight'); return; }
      $('b-resume').textContent = 'Back to the fight'; show('pause'); return;
    }
    if (app.screen === 'pause') { app.paused = false; show('fight'); }
    else if (app.screen === 'fight') { app.paused = true; $('b-resume').textContent = 'Resume'; show('pause'); }
  }
  function processEvents(s) {
    for (const e of s.ev) if (e.id > app.lastEv) { app.lastEv = e.id; playEvent(e, s); if (e.t === 'go') goShownUntil = performance.now() + 700; }
  }
  function checkEnd(view) {
    if (view.phase !== 'end' || app.screen !== 'fight') { net.endAt = 0; return; }
    if (app.mode === 'guest') { const now = performance.now(); if (!net.endAt) net.endAt = now; if (now - net.endAt < 1200) return; }
    else if (view.endT !== undefined && view.endT <= 70) return;
    showEnd(view.winner, view);
  }
  let endShownFor = null;
  function showEnd(w, view) {
    const nm = names();
    const youWon = (app.mode === 'bot' || app.mode === 'host') ? w === 0 : app.mode === 'guest' ? w === 1 : null;
    $('end-h').textContent = youWon === null ? `${nm[w]} wins!` : youWon ? 'You win!' : (app.mode === 'bot' ? 'The bot wins' : 'Your friend wins');
    const c = CHARS[view.p[w].cid].name;
    $('end-sub').textContent = `${c} kept ${view.p[w].stocks} ${view.p[w].stocks === 1 ? 'life' : 'lives'}.`;
    $('b-again').disabled = false; $('b-again').textContent = 'Rematch';
    show('end');
  }

  // ---------------- online ----------------
  const net = { ch: null, code: '', role: null, mid: 0, guestSeen: 0, hostSeen: 0, used: { j: 0, l: 0, h: 0, d: 0, dn: 0 }, inited: false,
    snaps: [], renderF: null, lastSnapF: -1, lastSnapAt: 0, evQ: [], lastEvId: 0, myRm: 0, peerGoneAt: 0, roomP: null, oppPick: null, startT: 0, joinT: 0 };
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
  function peerChannel(code, role) {
    return new Promise((resolve, reject) => {
      if (!window.Peer || !window.RTCPeerConnection) { reject(new Error('nopeer')); return; }
      const id = 'updraftduel-' + code.toLowerCase();
      let peer, conn = null, remote = null, remoteAt = 0, mine = {}, lastSend = 0, pending = false, done = false, dead = false;
      const ch = { kind: 'peer', lobby: false, err: '', connecting: false,
        set(o) { for (const k in o) { if (o[k] === null) delete mine[k]; else mine[k] = o[k]; } flush(); return Promise.resolve(); },
        others() { return conn && conn.open && remote && performance.now() - remoteAt < 3000 ? [{ peer: 'friend', sameTab: false, isMe: false, kind: 'viewer', presence: remote }] : []; },
        all() { return ch.others(); },
        leave() { dead = true; try { peer && peer.destroy(); } catch (e) {} return Promise.resolve(); } };
      function flush(force) {
        if (!conn || !conn.open) return;
        const now = performance.now();
        if (!force && now - lastSend < 14) { if (!pending) { pending = true; setTimeout(() => { pending = false; flush(true); }, 15); } return; }
        lastSend = now;
        try { conn.send({ t: 'p', p: mine }); } catch (e) {}
      }
      function wire(c) {
        if (conn && conn !== c) { try { conn.close(); } catch (e) {} }
        conn = c; remote = null;
        c.on('open', () => { ch.connecting = false; flush(true); });
        c.on('data', d => { if (d && d.t === 'p' && d.p && typeof d.p === 'object' && c === conn) { remote = d.p; remoteAt = performance.now(); } });
        c.on('close', () => { if (c === conn) { remote = null; conn = null; } });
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
      leave: () => room.presence({ code: null, role: null, s: null, in: null, pick: null, rm: null, rmh: null, mid: null }).catch(() => {}) };
  }
  function randCode() { const A = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; let s = ''; for (let i = 0; i < 4; i++) s += A[Math.floor(Math.random() * A.length)]; return s; }
  function lobbyShow(h, code, st, sub) { $('lob-h').textContent = h; $('lob-code').textContent = code; $('lob-st').textContent = st; $('lob-sub').textContent = sub || ''; show('lobby'); }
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
    Object.assign(net, { ch, code, role: 'host', mid: 0, inited: false, used: { j: 0, l: 0, h: 0, d: 0, dn: 0 }, guestSeen: 0 });
    app.mode = 'hostwait';
    ch.set({ role: 'host', pick: app.picks[0], mid: 0, s: null, v: 1 });
    lobbyShow('Tell your friend this room code', code, 'Waiting for your friend to join…', 'They open this same page, tap Play online, pick a fighter, then type the code.');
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
    Object.assign(net, { ch, code, role: 'guest', snaps: [], renderF: null, lastSnapF: -1, evQ: [], lastEvId: 0, myRm: 0, mid: -1, joinT: performance.now() });
    resetSlots();
    app.mode = 'guestwait';
    ch.set({ role: 'guest', pick: app.picks[0], in: [0, 0, 0, 0, 0, 0, 0, 0], rm: 0, v: 1 });
    lobbyShow('Joining room', code, 'Looking for your friend…', 'Your friend’s page needs to stay open on the room code screen.');
  }
  function leaveNet() {
    if (net.ch) { try { net.ch.leave(); } catch (e) {} }
    net.ch = null; net.role = null;
    try { history.replaceState(null, '', location.pathname + location.search); } catch (e) {}
  }
  function encodeInput() {
    const raw = readSlot(0);
    return [Math.round(raw.mx * 100), Math.round(raw.my * 100), raw.jump ? 1 : 0, raw.cnt.j, raw.cnt.l, raw.cnt.h, raw.cnt.d, raw.cnt.dn];
  }
  function decodeInput(a, used) {
    if (!Array.isArray(a) || a.length < 8) return U.emptyInput();
    const num = (v, lo, hi) => { v = +v; return isFinite(v) ? Math.max(lo, Math.min(hi, v)) : 0; };
    const raw = { mx: num(a[0], -100, 100) / 100, my: num(a[1], -100, 100) / 100, jump: !!a[2], cnt: { j: num(a[3], 0, 1e9), l: num(a[4], 0, 1e9), h: num(a[5], 0, 1e9), d: num(a[6], 0, 1e9), dn: num(a[7], 0, 1e9) } };
    if (!net.inited) { Object.assign(used, raw.cnt); net.inited = true; }
    // a reset of the guest's counters (new page) would read as negative: resync
    for (const k in raw.cnt) if (raw.cnt[k] < used[k]) used[k] = raw.cnt[k];
    return edges(raw, used);
  }
  function hostTick() { // runs once per sim step while hosting
    const ch = net.ch; if (!ch) return;
    const guest = ch.others().find(p => p.presence && p.presence.role === 'guest');
    const now = performance.now();
    if (guest) net.guestSeen = now;
    if (app.mode === 'hostwait') {
      if (!guest && app.screen === 'lobby' && (net.lobbyTick = (net.lobbyTick || 0) + 1) % 30 === 0) {
        const n = ch.all ? ch.all().length : 0;
        $('lob-sub').textContent = ch.kind === 'peer' ? 'Your friend opens this same link, taps Play online, picks a fighter, then types the code.' : net.lastSetErr ? `The room didn't accept this phone (${net.lastSetErr}). Reload the page and try again.`
          : n ? `${n === 1 ? 'Someone else has' : n + ' others have'} this page open but hasn't joined yet. They tap Play online, pick a fighter, then type the code.`
          : `Nobody else has this page open yet. Invite your friend by email from Share, then they open the page signed in to Claude, tap Play online and type the code.`;
      }
      if (guest && CHARS[guest.presence.pick]) {
        net.oppPick = guest.presence.pick;
        $('lob-st').textContent = 'Your friend joined. Starting…';
        if (!net.startT) net.startT = now + 900;
        if (now > net.startT) { net.startT = 0; hostStartMatch(); }
      } else net.startT = 0;
      return null;
    }
    return guest;
  }
  function hostStartMatch() {
    net.mid++; net.inited = false; net.myRm = 0;
    app.mode = 'host'; layout = null;
    app.s = U.newMatch(app.picks[0], net.oppPick || 'juno', 3); app.lastEv = 0; parts.length = 0;
    resetSlots(); enterFight();
  }
  function guestTick(now) {
    const ch = net.ch; if (!ch) return;
    ch.set({ in: encodeInput() });
    const host = ch.others().find(p => p.presence && p.presence.role === 'host');
    if (host) net.hostSeen = now;
    if (!host) {
      if (app.mode === 'guestwait' && now - net.joinT > 4000) {
        const all = ch.all ? ch.all() : [];
        const hosts = all.filter(p => p.presence && p.presence.role === 'host' && typeof p.presence.code === 'string').map(p => String(p.presence.code).slice(0, 4));
        let msg;
        if (ch.kind === 'peer') msg = ch.err === 'noroom' ? `No room ${net.code} is open. Check the code, and ask your friend to keep the room code screen open.`
          : now - net.joinT > 12000 ? "Still can't reach your friend's phone. Some mobile networks block direct phone-to-phone links, so try both phones on Wi-Fi." : 'Connecting to your friend’s phone…';
        else if (net.lastSetErr) msg = `The room didn't accept this phone (${net.lastSetErr}). Your friend needs to invite you from Share, then reload.`;
        else if (hosts.length) msg = `Your friend is here, but their room code is ${hosts.join(' or ')}, not ${net.code}. Go back and type that code.`;
        else if (all.length) msg = `Someone else has this page open, but no room ${net.code} is open. Ask your friend to tap Create a room and keep that screen open.`;
        else msg = `I can't see your friend on this page. You both need to open the same page while signed in to Claude, and they need to keep the room code screen open.`;
        $('lob-st').textContent = msg;
      }
      if ((app.mode === 'guest') && now - net.hostSeen > 4000) { toast('Your friend left the room.'); leaveNet(); app.mode = null; show('title'); }
      return;
    }
    const pr = host.presence;
    if (typeof pr.mid === 'number' && pr.mid !== net.mid && pr.s) { // new match
      net.mid = pr.mid; net.snaps = []; net.renderF = null; net.lastSnapF = -1; net.evQ = []; net.lastEvId = 0; net.myRm = 0;
      parts.length = 0; resetSlots(); app.mode = 'guest'; layout = null;
      enterFight();
    }
    const s = pr.s;
    if (s && typeof s.f === 'number' && s.f !== net.lastSnapF && app.mode === 'guest') {
      let st; try { st = U.unpack(s); } catch (e) { st = null; }
      if (st && st.p && st.p.length === 2) {
        if (s.f < net.lastSnapF - 120) { net.snaps = []; net.renderF = null; } else if (s.f < net.lastSnapF) return;
        net.lastSnapF = s.f; net.lastSnapAt = now;
        net.snaps.push({ f: s.f, s: st, at: now }); if (net.snaps.length > 40) net.snaps.shift();
        for (const e of st.ev) if (e.id > net.lastEvId) { net.lastEvId = e.id; net.evQ.push(e); }
      }
    }
    if (app.mode === 'guestwait') {
      $('lob-st').textContent = 'Found your friend. Waiting for the match to start…';
    }
  }
  function lerp(a, b, k) { return a + (b - a) * k; }
  function guestView(now, dt) {
    const S = net.snaps; if (!S.length) return null;
    const latest = S[S.length - 1];
    const DELAY = 5;
    const target = latest.f + (now - latest.at) / 16.67 - DELAY;
    if (net.renderF === null || Math.abs(target - net.renderF) > 25) net.renderF = target;
    else net.renderF += dt * 60 + (target - net.renderF) * 0.08;
    const rf = net.renderF;
    let a = S[0], b = S[0];
    for (let i = 0; i < S.length; i++) { if (S[i].f <= rf) a = S[i]; if (S[i].f > rf) { b = S[i]; break; } b = S[i]; }
    const k = b.f > a.f ? Math.max(0, Math.min(1, (rf - a.f) / (b.f - a.f))) : 0;
    const view = { f: Math.round(rf), phase: a.s.phase, cd: a.s.cd, winner: a.s.winner, shake: a.s.shake, p: [] };
    for (let i = 0; i < 2; i++) {
      let p;
      if (i === 1) { // my own fighter: latest state, nudged forward by its velocity for snappier feel
        const q = latest.s.p[1]; const ex = Math.min(4, (now - latest.at) / 16.67);
        p = Object.assign({}, q);
        if (!q.respawn && q.float <= 0 && !(q.act === 'hurt' && q.hitstun > 60)) { p.x = q.x + q.vx * ex; p.y = Math.min(q.ground >= 0 ? q.y : 1e9, q.y + q.vy * ex); }
      } else {
        const pa = a.s.p[i], pb = b.s.p[i];
        p = Object.assign({}, pa);
        const jump = Math.abs(pb.x - pa.x) > 300 || Math.abs(pb.y - pa.y) > 300;
        if (!jump) { p.x = lerp(pa.x, pb.x, k); p.y = lerp(pa.y, pb.y, k); }
      }
      view.p.push(p);
    }
    if (latest.s.phase === 'end') { view.phase = 'end'; view.winner = latest.s.winner; }
    // events due
    while (net.evQ.length && net.evQ[0].f <= rf + 1) { const e = net.evQ.shift(); playEvent(e, view); if (e.t === 'go') goShownUntil = performance.now() + 700; }
    if (net.evQ.length > 30) net.evQ.splice(0, net.evQ.length - 30);
    return view;
  }

  // ---------------- main loop ----------------
  let last = performance.now(), acc = 0, lastView = null;
  function frame(now) {
    requestAnimationFrame(frame);
    let dt = Math.min(0.1, (now - last) / 1000); last = now;
    if (toastT && now > toastT) { $('toast').style.display = 'none'; toastT = 0; }
    acc += dt;
    let steps = 0;
    const inFight = app.screen === 'fight' || app.screen === 'pause' || app.screen === 'end';
    // online background work happens on every screen
    if (net.role === 'host') {
      // keep stepping the host while the end/pause screen shows
    }
    if (net.role === 'guest') guestTick(now);
    while (acc >= 1 / 60 && steps < 4) {
      acc -= 1 / 60; steps++;
      if (net.role === 'host') {
        const guest = hostTick();
        if (app.mode === 'host' && app.s) {
          const inp0 = edges(readSlot(0), slots[0].used);
          const inp1 = guest ? decodeInput(guest.presence.in, net.used) : U.emptyInput();
          U.step(app.s, [inp0, inp1]);
          if (!guest && performance.now() - net.guestSeen > 4000) { toast('Your friend left the room.'); app.s = null; app.mode = 'hostwait'; net.ch.set({ s: null }); lobbyShow('Tell your friend this room code', net.code, 'Waiting for your friend to join…', 'Your friend disconnected. They can join again with the same code.'); break; }
          // rematch handshake
          if (app.s.phase === 'end' && guest && guest.presence.rm === net.mid && net.myRm === net.mid) { hostStartMatch(); break; }
        }
      } else if ((app.mode === 'bot' || app.mode === 'local') && app.s && !app.paused) {
        const i0 = edges(readSlot(0), slots[0].used);
        const i1 = app.mode === 'bot' ? U.botInput(app.s, 1, app.botMem) : edges(readSlot(1), slots[1].used);
        U.step(app.s, [i0, i1]);
      }
      if (app.screen === 'title' || app.screen === 'how' || app.screen === 'pick' || app.screen === 'online' || app.screen === 'lobby') {
        if (!app.demo || app.demo.phase === 'end') { const a = CHAR_IDS[Math.floor(Math.random() * 3)], b = CHAR_IDS[Math.floor(Math.random() * 3)]; app.demo = U.newMatch(a, b, 3); app.demo.cd = 1; app.demoMem = [{}, {}]; }
        U.step(app.demo, [U.botInput(app.demo, 0, app.demoMem[0]), U.botInput(app.demo, 1, app.demoMem[1])]);
      }
      stepParts();
    }
    if (acc > 0.25) acc = 0;
    // host publishes its state every frame; the platform coalesces sends
    if (net.role === 'host' && net.ch && app.mode === 'host' && app.s) {
      net.ch.set({ role: 'host', pick: app.picks[0], mid: net.mid, s: U.pack(app.s), rmh: net.myRm });
    }

    const t = now;
    if (inFight && app.mode && app.mode !== 'hostwait' && app.mode !== 'guestwait') {
      let view = null;
      if (app.mode === 'guest') view = guestView(now, dt) || lastView;
      else if (app.s) { view = app.s; processEvents(app.s); }
      if (view) {
        lastView = view;
        const lab = app.mode === 'bot' ? ['YOU', null] : app.mode === 'host' ? ['YOU', null] : app.mode === 'guest' ? [null, 'YOU'] : ['P1', 'P2'];
        render(view, t, { hud: true, controls: app.screen === 'fight', labels: lab });
        if (app.screen === 'fight') checkEnd(view);
      } else render(null, t, {});
    } else {
      // menus: the demo fight plays behind them
      if (app.demo) { for (const e of app.demo.ev) if (e.id > (app.demo._seen || 0)) { app.demo._seen = e.id; if (e.t === 'hit' || e.t === 'ko' || e.t === 'spawn') { const keep = app.muted; app.muted = true; playEvent(e, app.demo); app.muted = keep; } } }
      render(app.demo, t, {});
      ctx.fillStyle = 'rgba(6,20,30,.35)'; ctx.fillRect(0, 0, W, H);
      if (app.screen === 'pick') drawCards(t);
    }
  }

  // ---------------- menu wiring ----------------
  let pickFor = null;
  function openPick(mode) {
    pickFor = mode; app.pickStep = 0;
    $('pick-h').textContent = mode === 'local' ? 'Player 1, pick your fighter' : 'Pick your fighter';
    $('b-pick').textContent = mode === 'online' ? 'Next' : mode === 'local' ? 'Next' : 'Fight';
    buildCards(app.picks[0]); show('pick');
  }
  $('b-online').onclick = () => { audio(); openPick('online'); };
  $('b-bot').onclick = () => { audio(); openPick('bot'); };
  $('b-local').onclick = () => { audio(); openPick('local'); };
  $('b-how').onclick = () => show('how');
  document.querySelectorAll('[data-back]').forEach(b => b.addEventListener('click', () => { if (b.dataset.back === 'pick' && pickFor) { buildCards(app.picks[0]); show('pick'); } else show(b.dataset.back); }));
  $('b-pick').onclick = () => {
    audio();
    try { localStorage.setItem('ud-pick', app.picks[0]); } catch (e) {}
    if (pickFor === 'local' && app.pickStep === 0) { app.pickStep = 1; $('pick-h').textContent = 'Player 2, pick your fighter'; $('b-pick').textContent = 'Fight'; buildCards(app.picks[1]); return; }
    if (pickFor === 'online') { $('on-err').textContent = ''; show('online'); updOnlineStatus(); return; }
    startLocal(pickFor);
  };
  $('b-create').onclick = hostRoom;
  $('b-join').onclick = joinRoom;
  $('code').addEventListener('keydown', e => { if (e.key === 'Enter') joinRoom(); });
  $('b-cancel').onclick = () => { leaveNet(); app.mode = null; show('online'); };
  $('b-resume').onclick = () => togglePause();
  $('b-quit').onclick = () => { leaveNet(); app.s = null; app.mode = null; app.paused = false; show('title'); };
  $('b-menu').onclick = () => { leaveNet(); app.s = null; app.mode = null; show('title'); };
  $('b-again').onclick = () => {
    audio();
    if (app.mode === 'bot' || app.mode === 'local') { startLocal(app.mode); return; }
    if (app.mode === 'host') { net.myRm = net.mid; $('b-again').disabled = true; $('b-again').textContent = 'Waiting for your friend…'; return; }
    if (app.mode === 'guest') { net.myRm = net.mid; net.ch && net.ch.set({ rm: net.mid }); $('b-again').disabled = true; $('b-again').textContent = 'Waiting for your friend…'; }
  };
  $('b-mute').onclick = () => { app.muted = !app.muted; $('b-mute').textContent = 'Sound: ' + (app.muted ? 'off' : 'on'); try { localStorage.setItem('ud-mute', app.muted ? '1' : '0'); } catch (e) {} };
  $('b-mute').textContent = 'Sound: ' + (app.muted ? 'off' : 'on');
  $('b-rotok').onclick = () => { document.body.classList.add('rotok'); resize(); };
  // a code in the link (#ABCD) pre-fills the join box
  try { const h = (location.hash || '').replace('#', '').toUpperCase(); if (/^[A-Z0-9]{4}$/.test(h)) $('code').value = h; } catch (e) {}
  // when the guest is on the end screen, show the friend's rematch status
  setInterval(() => {
    if (app.screen !== 'end' || !net.ch) return;
    const other = net.ch.others().find(p => p.presence && p.presence.role === (net.role === 'host' ? 'guest' : 'host'));
    if (!other) { $('end-sub').textContent = 'Your friend left the room.'; $('b-again').disabled = true; return; }
    const theyWant = net.role === 'host' ? other.presence.rm === net.mid : other.presence.rmh === net.mid;
    if (theyWant && net.myRm !== net.mid) $('b-again').textContent = 'Rematch (your friend is ready)';
  }, 400);

  resize();
  requestAnimationFrame(frame);
  window.__ud = { app, net, slots, getLayout }; // handy for testing
}
