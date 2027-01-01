/* Game feel: springs, layered hit and KO effects, sounds, haptics and button squash.
   Everything here only watches the match and draws on top of it. It never changes the simulation, so online stays in sync. */
(function (G) {
  'use strict';
  const U = G.UD, A = G.UDA;
  const { CHARS, MOVES, PLATS } = U;
  const TAU = Math.PI * 2;
  const reduce = !!(G.matchMedia && G.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const rnd = (a, b) => a + Math.random() * (b - a);

  // ---------- springs: everything that reacts overshoots and settles ----------
  const DT = 1 / 60;
  const S = (x, k, c) => ({ x, v: 0, t: x, k, c });
  const step = (s) => { s.v += (-s.k * (s.x - s.t) - s.c * s.v) * DT; s.x += s.v * DT; };

  // ---------- sound: built from oscillators and noise, never played the same way twice ----------
  let AC = null, out = null, noiseBuf = null, muted = false;
  function unlock() {
    if (AC) { if (AC.state === 'suspended') AC.resume().catch(() => {}); return; }
    try {
      AC = new (G.AudioContext || G.webkitAudioContext)();
      const comp = AC.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 6;
      out = AC.createGain(); out.gain.value = 0.55; out.connect(comp); comp.connect(AC.destination);
      noiseBuf = AC.createBuffer(1, AC.sampleRate, AC.sampleRate);
      const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    } catch (e) { AC = null; }
  }
  // ten variations of [pitch, volume, start delay] per sound, never the same one twice in a row
  const VARS = [[1, 1, 0], [1.059, .9, .004], [.944, 1.08, 0], [1.03, .84, .009], [.97, .95, .002], [1.09, .8, 0], [.917, 1.02, .006], [1.015, 1.1, .012], [.985, .88, 0], [1.045, 1, .007]];
  const lastVar = {};
  let V = VARS[0];
  function vary(name) {
    let i = Math.floor(Math.random() * VARS.length);
    if (i === lastVar[name]) i = (i + 1 + Math.floor(Math.random() * (VARS.length - 1))) % VARS.length;
    lastVar[name] = i; V = VARS[i];
  }
  const live = () => AC && !muted && AC.state === 'running';
  function osc(type, f0, f1, dur, vol, delay) {
    if (!live()) return;
    const t = AC.currentTime + (delay || 0) + V[2], o = AC.createOscillator(), g = AC.createGain(), j = V[0] * rnd(.99, 1.01);
    o.type = type; o.frequency.setValueAtTime(f0 * j, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1 * j), t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol * V[1], t + .004); g.gain.exponentialRampToValueAtTime(.0001, t + dur);
    o.connect(g); g.connect(out); o.start(t); o.stop(t + dur + .03);
  }
  function hiss(freq, q, dur, vol, delay, type, f1, swell) {
    if (!live()) return;
    const t = AC.currentTime + (delay || 0) + V[2], src = AC.createBufferSource(), f = AC.createBiquadFilter(), g = AC.createGain(), j = V[0];
    src.buffer = noiseBuf; f.type = type || 'bandpass'; f.Q.value = q; f.frequency.setValueAtTime(freq * j, t);
    if (f1) f.frequency.exponentialRampToValueAtTime(f1 * j, t + dur);
    if (swell) { g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(vol * V[1], t + dur); g.gain.linearRampToValueAtTime(.0001, t + dur + .02); } // a reverse whoosh
    else { g.gain.setValueAtTime(vol * V[1], t); g.gain.exponentialRampToValueAtTime(.0001, t + dur); }
    src.connect(f); f.connect(g); g.connect(out); src.start(t, Math.random() * .4); src.stop(t + dur + .05);
  }
  function buzz(p) {
    try { if (!muted && navigator.vibrate && (!navigator.userActivation || navigator.userActivation.hasBeenActive)) navigator.vibrate(p); } catch (e) {}
  }
  const chord = (type, root, steps, gap, dur, vol, delay) => steps.forEach((n, i) => { const f = root * 2 ** (n / 12); osc(type, f, f, dur, vol, (delay || 0) + i * gap); });

  // each fighter's own signature voice: wind-up, release, and the hit when it lands
  const VOICE = {
    gravel: { charge: (d) => { hiss(90, 1, d, .5, 0, 'lowpass', 320, 1); osc('square', 50, 80, d, .06); }, go: () => { hiss(380, .7, .34, .7, 0, 'lowpass', 60); osc('sine', 110, 34, .36, .55); hiss(1400, 2, .05, .25, .03); }, hit: () => { osc('sine', 80, 30, .3, .5); hiss(900, 1, .12, .35, .02); } },
    juno: { charge: (d) => { osc('triangle', 392, 784, d, .09); }, go: () => { hiss(1800, 3, .2, .3, 0, 'bandpass', 5200); chord('triangle', 784, [0, 7, 12], .035, .16, .1); }, hit: () => chord('sine', 1046, [0, 4], .02, .18, .13) },
    wisp: { charge: (d) => { hiss(600, 6, d, .4, 0, 'bandpass', 2600, 1); }, go: () => { hiss(2600, 4, .36, .45, 0, 'bandpass', 500); osc('sine', 880, 1760, .18, .07); }, hit: () => { hiss(4200, 5, .14, .35); osc('sine', 1318, 1760, .12, .08); } },
    cinder: { charge: (d) => { hiss(300, 1, d, .35, 0, 'bandpass', 1800, 1); osc('sawtooth', 90, 180, d, .05); }, go: () => { hiss(700, .6, .3, .6, 0, 'lowpass', 2400); osc('sawtooth', 180, 60, .24, .16); for (let i = 0; i < 4; i++) hiss(3800, 3, .03, .2, .03 + i * .035); }, hit: () => { for (let i = 0; i < 3; i++) hiss(2600 + i * 700, 4, .04, .3, i * .028); osc('sawtooth', 140, 50, .16, .14); } },
    brine: { charge: (d) => { osc('sine', 120, 300, d, .14); hiss(400, 8, d, .3, 0, 'bandpass', 900, 1); }, go: () => { hiss(500, 1.5, .42, .6, 0, 'lowpass', 1600); [0, .05, .1, .17].forEach((t, i) => osc('sine', 300 + i * 90, 900 + i * 160, .07, .1, t)); }, hit: () => { osc('sine', 200, 70, .22, .34); osc('sine', 500, 1100, .08, .12, .05); hiss(1100, 2, .2, .3); } },
    volt: { charge: (d) => { osc('sawtooth', 200, 1600, d, .05); osc('square', 100, 800, d, .03); }, go: () => { osc('square', 1900, 110, .2, .14); hiss(5200, 1, .14, .35, 0, 'highpass'); osc('sawtooth', 60, 60, .25, .14); }, hit: () => { for (let i = 0; i < 4; i++) osc('square', 1500 - i * 260, 700, .025, .1, i * .022); hiss(6500, 2, .08, .3); } },
    thorn: { charge: (d) => { hiss(1400, 10, d, .35, 0, 'bandpass', 500, 1); osc('triangle', 147, 220, d, .08); }, go: () => { hiss(2200, 6, .09, .5); hiss(900, 8, .18, .4, .05, 'bandpass', 300); osc('triangle', 196, 98, .22, .2, .02); }, hit: () => { osc('triangle', 330, 120, .14, .25); hiss(3000, 7, .06, .35, .02); } },
    moth: { charge: (d) => { chord('sine', 523, [0, 7], 0, d, .06); hiss(3000, 3, d, .16, 0, 'bandpass', 5000, 1); }, go: () => { chord('sine', 880, [0, 3, 7, 10], .03, .3, .09); for (let i = 0; i < 5; i++) hiss(2200, 2, .025, .16, i * .03); }, hit: () => chord('sine', 1175, [0, 5, 10], .025, .24, .08) },
    rook: { charge: (d) => { osc('sawtooth', 110, 104, d, .07); hiss(2400, 12, d, .25, 0, 'bandpass', 3400, 1); }, go: () => { hiss(4200, 9, .22, .5, 0, 'bandpass', 2000); osc('sine', 147, 70, .4, .3); osc('square', 1244, 1244, .22, .05); }, hit: () => { osc('square', 620, 590, .26, .09); osc('square', 937, 920, .18, .06); osc('sine', 100, 50, .2, .3); } },
    pip: { charge: (d) => { for (let i = 0; i < 6; i++) osc('square', 500 + i * 110, 480 + i * 110, .022, .08, i * d / 6); }, go: () => { osc('sine', 260, 900, .13, .24); osc('sine', 900, 340, .14, .18, .11); hiss(3000, 3, .08, .3); }, hit: () => { osc('square', 880, 440, .07, .14); osc('triangle', 1318, 1318, .14, .14, .04); } }
  };
  const SFX = {
    tick(tier) { hiss(2600 - tier * 500, 2, .04 + tier * .02, .35 + tier * .1); osc('triangle', 260 - tier * 60, 70, .07 + tier * .05, .28 + tier * .12); },
    smack() { hiss(900, .8, .22, .65); osc('triangle', 150, 40, .25, .6); osc('square', 90, 45, .1, .18); },
    lethal() { hiss(200, .7, .5, .8, 0, 'lowpass', 50); osc('sine', 70, 28, .55, .7); hiss(5000, 2, .09, .5); osc('sawtooth', 300, 1400, .3, .08, .05); },
    swing(heavy) { hiss(heavy ? 500 : 1500, 1.5, heavy ? .2 : .1, heavy ? .24 : .13, 0, 'bandpass', heavy ? 1400 : 3200); },
    jump(air) { osc('square', air ? 420 : 300, air ? 760 : 560, .11, .07); osc('sine', air ? 210 : 150, air ? 380 : 280, .1, .14); },
    land(hard) { hiss(300, 1, .06 + hard * .05, .14 + hard * .18, 0, 'lowpass'); osc('sine', 130, 60, .07, .08 + hard * .16); },
    dodge() { hiss(2600, 3, .17, .16, 0, 'highpass'); osc('sine', 600, 240, .12, .06); },
    rec() { osc('triangle', 300, 1200, .28, .14); hiss(1800, 1, .3, .16, 0, 'bandpass', 4200); },
    pound() { hiss(220, .7, .24, .55, 0, 'lowpass'); osc('sine', 90, 36, .22, .35); },
    pickup() { osc('square', 660, 990, .07, .1); chord('triangle', 990, [0, 7, 12], .03, .12, .1, .04); hiss(6000, 2, .05, .12); },
    drop() { osc('triangle', 500, 250, .09, .08); },
    throw() { hiss(900, 2, .2, .3, 0, 'bandpass', 3200); osc('triangle', 700, 300, .15, .1); },
    shot() { osc('triangle', 520, 240, .13, .09); hiss(1500, 1.5, .09, .1); },
    boom() { hiss(350, .6, .34, .55, 0, 'lowpass', 80); osc('sawtooth', 140, 40, .28, .24); },
    blink() { osc('square', 400, 2400, .07, .09); osc('square', 2400, 400, .07, .07, .07); },
    clank() { osc('square', 1400, 900, .09, .14); osc('square', 2100, 1800, .12, .08, .01); hiss(3000, 4, .07, .2); },
    koWind() { hiss(200, 1.5, .15, .5, 0, 'bandpass', 2400, 1); osc('sine', 120, 520, .15, .14); },
    koBlast() { hiss(500, .5, 1.0, .85, 0, 'lowpass', 60); osc('sine', 80, 26, .9, .8); osc('sawtooth', 160, 30, .6, .2); hiss(4000, 1, .18, .45); osc('triangle', 500, 1500, .4, .12, .08); },
    fanfare() { chord('square', 392, [0, 4, 7, 12, 16], .08, .22, .06, .2); },
    spawn() { chord('sine', 523, [0, 7, 12], .05, .2, .09); },
    count() { osc('square', 660, 660, .1, .14); hiss(2400, 3, .03, .2); },
    go() { chord('square', 523, [0, 7, 12], .015, .34, .1); hiss(400, .8, .25, .3, 0, 'lowpass', 2000); },
    press() { hiss(2400, 3, .03, .24); osc('sine', 170, 70, .07, .18); },
    release() { osc('sine', 120, 190, .05, .07); },
    koThud() { osc('sine', 130, 34, .24, .5); hiss(180, .8, .12, .3); },
    koBoom() { osc('sine', 78, 24, .9, .55); hiss(420, .5, .5, .3); },
    select() { osc('sine', 340, 720, .1, .14); osc('triangle', 680, 1360, .07, .05, .03); }
  };
  function play(name, arg) { if (!live()) return; vary(name); SFX[name](arg); }
  function voice(cid, part, arg) { if (!live() || !VOICE[cid]) return; vary(cid + part); VOICE[cid][part](arg); }

  // ---------- particles: a fixed pool, the oldest one is reused ----------
  const MAXP = reduce ? 90 : 220;
  const parts = []; for (let i = 0; i < MAXP; i++) parts.push({ on: false });
  let pi = 0;
  function part(kind, x, y, vx, vy, size, life, col, g, drag) {
    const p = parts[pi]; pi = (pi + 1) % MAXP;
    p.on = true; p.kind = kind; p.x = x; p.y = y; p.vx = vx; p.vy = vy; p.size = size; p.life = p.max = life; p.col = col;
    p.g = g || 0; p.drag = drag === undefined ? 0.9 : drag; p.rot = Math.random() * TAU; p.vr = rnd(-.25, .25);
  }
  const count = (n) => reduce ? Math.ceil(n * 0.4) : n;
  function spray(kind, x, y, n, ang, spread, speed, size, life, col, g, drag) {
    n = count(n);
    for (let i = 0; i < n; i++) { const a = ang + rnd(-spread, spread), v = speed * rnd(.45, 1.25); part(kind, x, y, Math.cos(a) * v, Math.sin(a) * v, size * rnd(.7, 1.3), Math.round(life * rnd(.75, 1.25)), col, g, drag); }
  }
  // what each fighter throws off: rock chunks, ribbons, gusts, embers, bubbles, sparks, leaves, stars, feathers, cogs
  const BITS = { gravel: ['chunk', '#c4a283', .9], juno: ['ribbon', '#ff6fa0', 0], wisp: ['gust', '#bffcf2', -.05], cinder: ['ember', '#ffb52e', -.12], brine: ['bubble', '#bfe6ff', -.1], volt: ['zig', '#fff27a', 0], thorn: ['leaf', '#8fe05a', .25], moth: ['star', '#e2d2ff', .03], rook: ['feather', '#aab6cc', .1], pip: ['cog', '#ffd35c', .55] };
  function bits(cid, x, y, n, ang, spread, speed, size) {
    const b = BITS[cid];
    n = count(n);
    for (let i = 0; i < n; i++) { const a = ang + rnd(-spread, spread), v = speed * rnd(.4, 1.2); part(b[0], x, y, Math.cos(a) * v, Math.sin(a) * v, size * rnd(.8, 1.3), Math.round(rnd(20, 34)), i % 3 === 2 ? CHARS[cid].color : b[1], b[2], .93); }
  }

  // ---------- short-lived shapes and the camera ----------
  const effects = [];
  function fx(kind, x, y, dur, o) { if (effects.length > 40) effects.shift(); effects.push(Object.assign({ kind, x, y, t: 0, dur }, o)); }
  const cam = { x: S(0, 300, 18), y: S(0, 300, 18), z: S(0, 260, 17) };
  let rumble = 0, flash = 0, vignette = 0, shakeX = 0, shakeY = 0;
  let slow = 0, slowTo = 1; // slow motion after a knockout: the match steps less often, nothing else changes
  const timeScale = () => slow > 0 ? slowTo : 1;
  function punch(x, y, z) { if (reduce) return; cam.x.v += x; cam.y.v += y; cam.z.v += z; }
  const offset = () => ({ x: clamp(cam.x.x, -30, 30) + shakeX, y: clamp(cam.y.x, -30, 30) + shakeY, z: clamp(cam.z.x, -.03, .07) });

  // ---------- per fighter ----------
  const fighter = () => ({ sq: S(0, 420, 14), rot: S(0, 300, 12), ox: S(0, 420, 20), oy: S(0, 420, 20), pop: S(1, 380, 13),
    vy: 0, ground: 0, act: '', ph: '', trail: [], tip: null, ghosts: [], dmg: 0, stocks: 3, hud: S(1, 420, 15), hudR: S(0, 320, 11), hudFlash: 0, lifeT: 0, lifeAt: 0, seen: false, shake: 0, gl: S(0, 170, 15), cool: false, jumps: null, spent: [], full: 0, air: false });
  const four = () => [fighter(), fighter(), fighter(), fighter()];
  let F = four();
  let frame = 0;
  function reset() {
    F = four(); effects.length = 0; for (const p of parts) p.on = false;
    rumble = flash = vignette = shakeX = shakeY = 0; for (const k in cam) cam[k].x = cam[k].v = 0;
  }

  // ---------- reacting to what happened in the match ----------
  // A hit gets one small mark, a sound and a flinch. Screen shake, camera moves and flashes are saved for the KO.
  function onHit(e, view, quiet) {
    const victim = view.p[e.b], src = view.p[e.d & 3], isSig = !!(e.d & 4), ko = !!(e.d & 8);
    if (!victim || !src) return;
    const v = e.a, ang = e.c * Math.PI / 180, dx = Math.cos(ang);
    const big = isSig || ko || v >= 14;
    const col = CHARS[src.cid].color, x = e.x, y = e.y;
    fx('star', x, y, big ? 6 : 4, { r: big ? 22 : 16, col, rot: rnd(0, TAU) });
    spray('streak', x, y, big ? 5 : 3, ang, .5, big ? 9 : 7, 3, 10, '#fff6c9', 0, .84);
    if (isSig) bits(src.cid, x, y, 4, ang, 1.1, 5, 5);
    const f = F[e.b];
    f.sq.v += (Math.abs(dx) > .6 ? -1 : 1) * (big ? 3.5 : 2);
    f.rot.v += dx * (big ? 3 : 1.5);
    if (!quiet) {
      play(ko ? 'lethal' : big ? 'smack' : 'tick', big ? 1 : 0);
      if (isSig) voice(src.cid, 'hit');
      buzz(big ? 16 : 8);
    }
  }

  function onEvent(e, view, o) {
    const quiet = !!(o && o.quiet);
    if (!view) return;
    const at = (i) => view.p[i];
    const snd = (n, a) => { if (!quiet) play(n, a); };
    switch (e.t) {
      case 'hit': onHit(e, view, quiet); break;
      case 'swing': snd('swing', e.a); break;
      case 'jump': { const p = at(e.b); if (p) { F[e.b].sq.v -= e.a ? 3.5 : 4.5; if (e.a) F[e.b].rot.v += p.face * 9; } snd('jump', e.a);
        if (e.a) fx('ring', e.x, e.y, 10, { r: 24, col: '#57566a', w: 3, flat: .4 }); else spray('puff', e.x, e.y, 3, -Math.PI / 2, 1.5, 3, 8, 18, '#57566a', -.04, .9);
        break; }
      case 'land': break; // handled from the fall speed in tick()
      case 'dodge': { F[e.a].sq.v += 3; snd('dodge'); spray('puff', e.x, e.y - 20, 3, 0, 3.14, 3, 9, 14, '#dfeaf2', 0, .86); if (!quiet) buzz(6); break; }
      case 'rec': F[e.a].sq.v -= 7; snd('rec'); if (at(e.a)) bits(at(e.a).cid, e.x, e.y, 4, Math.PI / 2, .8, 5, 5); fx('ring', e.x, e.y, 12, { r: 34, col: '#bff6ff', w: 3, flat: .4 }); break;
      case 'sig': { const m = MOVES[U.MOVE_IDS[e.a]]; if (!m) break;
        const f = F[e.b]; f.sq.v += 2.5;
        if (!quiet) { voice(m.owner, 'charge', U.frames(m, CHARS[m.owner]).s / 60); buzz(10); }
        break; }
      case 'pickup': { if (!at(e.b)) break;
        F[e.b].pop.v += 5; F[e.b].sq.v -= 4;
        fx('ring', e.x, e.y, 12, { r: 32, col: '#ffd35c', w: 3 });
        spray('dot', e.x, e.y, 4, -Math.PI / 2, 2, 7, 4, 20, '#ffe7a3', .25, .9);
        snd('pickup'); if (!quiet) buzz([10, 30, 14]); break; }
      case 'throw': F[e.a].ox.v += (at(e.a) ? at(e.a).face : 1) * 220; F[e.a].sq.v -= 3; snd('throw'); if (!quiet) buzz(10); break;
      case 'drop': snd('drop'); break;
      case 'shot': snd('shot'); if (at(e.b)) bits(at(e.b).cid, e.x, e.y, 3, 0, Math.PI, 4, 6); break;
      case 'boom': { const m = MOVES[U.MOVE_IDS[e.a]]; snd('boom'); if (m) { bits(m.owner, e.x, e.y, 5, -Math.PI / 2, Math.PI, 6, 6); voice(quiet ? '' : m.owner, 'hit'); }
        fx('ring', e.x, e.y, 12, { r: 46, col: '#fff1c0', w: 3 }); if (!quiet) buzz(16); break; }
      case 'blink': spray('zig', e.x, e.y, 4, 0, Math.PI, 5, 6, 10, '#fff27a', 0, .85); snd('blink'); break;
      case 'clank': fx('star', e.x, e.y, 5, { r: 18, col: '#c9d2dc', rot: .4 }); snd('clank'); if (!quiet) buzz([10, 20, 10]); break;
      case 'pound': snd('pound'); spray('puff', e.x, e.y, 3, 0, .25, 5, 7, 14, '#e6d2b4', 0, .86); spray('puff', e.x, e.y, 3, Math.PI, .25, 5, 7, 14, '#e6d2b4', 0, .86); if (!quiet) buzz(14); break;
      case 'bounce': snd('land', 1); F[e.a].sq.v += 7; spray('puff', e.x, e.y, 3, -Math.PI / 2, 1.5, 4, 7, 14, '#e6d2b4', 0, .86); break;
      case 'spawn': F[e.a] && (F[e.a].pop.x = .2); fx('ring', e.x, e.y - 30, 18, { r: 50, col: '#17161f', w: 4 }); spray('dot', e.x, e.y, 6, -Math.PI / 2, 3.14, 6, 6, 30, '#17161f', -.04, .92); snd('spawn'); break;
      case 'ko': {
        // beat one: the hit and a short silence where they left. e.a is who went out, e.b who gets the credit.
        const p = at(e.a); if (!p) break;
        const [ex, ey] = toEdge(e.x, e.y), win = at(e.b) || p; // nobody gets the credit: their own colour
        const final = p.stocks <= 0 && new Set(view.p.filter(q => q.stocks > 0).map(q => q.team)).size <= 1; // the one that ends it
        const col = CHARS[win.cid].color;
        fx('implode', ex, ey, 20, { col, then: { col, cid: p.cid, final, quiet } });
        fx('streak', ex, ey, 24, { col, fx: e.x * .25, fy: -90 });
        if (!quiet) { play('koThud'); buzz(40); if (!reduce) { slow = final ? 60 : 26; slowTo = final ? .22 : .4; rumble = final ? 12 : 7; } }
        break; }
      case 'tick': snd('count'); break;
      case 'go': snd('go'); if (!quiet) buzz(20); break;
    }
  }

  // the blast zone is usually off screen, so KO effects are pulled in to the edge of what you can see
  const seen = [-600, -450, 600, 250];
  const setView = (l, t, r, b) => { seen[0] = l; seen[1] = t; seen[2] = r; seen[3] = b; };
  const toEdge = (x, y) => [clamp(x, seen[0] + 14, seen[2] - 14), clamp(y, seen[1] + 14, seen[3] - 14)];
  // beat two: the blast, in the winner's colour, with the loser's own shape breaking apart inside it
  function blast(e) {
    const o = e.then, inward = Math.atan2(-150 - e.y, -e.x), k = o.final ? 1.45 : 1, long = o.final ? 1.5 : 1;
    fx('column', e.x, e.y, Math.round(100 * long), { col: o.col, ang: inward, wide: 330 * k });
    fx('shards', e.x, e.y, Math.round(84 * long), { cid: o.cid, ang: inward, size: 230 * k });
    for (let i = 0; i < 3; i++) fx('arc', e.x, e.y, Math.round((40 + i * 16) * long), { col: i === 1 ? '#17161f' : o.col, ang: inward, r: (330 + i * 190) * k, w: (58 - i * 14) * k });
    bits(o.cid, e.x, e.y, 30, inward, 1.1, 26, 14);
    if (o.quiet) return;
    play('koBlast'); play('koBoom'); buzz(o.final ? [150, 60, 150, 60, 320] : [120, 50, 220]);
    if (!reduce) { punch(-Math.cos(inward) * 1100 * k, -Math.sin(inward) * 1100 * k, 2.6 * k); rumble = 24 * k; flash = .42; vignette = 1; } // one flash per knockout
    if (o.final) play('fanfare');
  }

  const BEHIND = ['column', 'shards', 'arc', 'streak'];

  // ---------- once per 60 Hz step ----------
  function tick(view, quiet) {
    frame++;
    for (const k in cam) step(cam[k]);
    if (slow > 0) slow -= 1 / slowTo; // counted in real time
    rumble *= 0.85; if (rumble < .3) rumble = 0;
    shakeX = rumble && !reduce ? rnd(-rumble, rumble) : 0; shakeY = rumble && !reduce ? rnd(-rumble, rumble) : 0;
    flash = Math.max(0, flash - .045); vignette = Math.max(0, vignette - .018);
    for (const p of parts) {
      if (!p.on) continue;
      if (--p.life <= 0) { p.on = false; continue; }
      p.x += p.vx; p.y += p.vy; p.vx *= p.drag; p.vy = p.vy * p.drag + p.g; p.rot += p.vr;
    }
    for (let i = effects.length - 1; i >= 0; i--) {
      const e = effects[i];
      if (++e.t >= e.dur) { effects.splice(i, 1); if (e.then) blast(e); }
    }
    stepUI();
    if (!view) return;
    for (let i = 0; i < view.p.length; i++) fighterTick(view.p[i], F[i], quiet);
  }

  function fighterTick(p, f, quiet) {
    const c = CHARS[p.cid];
    for (const k of ['sq', 'rot', 'ox', 'oy', 'pop', 'hud', 'hudR', 'gl']) step(f[k]);
    // glide: the wings open and close on a spring, with a faint dusting behind
    const glide = !!p.glide && !p.respawn;
    if (glide !== f.gl.t > 0) { f.gl.t = glide ? 1 : 0; f.sq.v += glide ? -3 : 2.5; }
    if (glide && frame % 5 === 0) part('dot', p.x + rnd(-c.w, c.w), p.y - c.h * rnd(.3, .7), -p.vx * .2, -.5, 3.5, 24, '#e7d6ff', 0, .96);
    // air jumps: one chevron pops off for each one used, and they all snap back on landing
    const air = p.ground < 0 && !p.respawn;
    if (f.jumps !== null && !p.respawn) {
      for (let k = p.jumps; k < f.jumps && air; k++) f.spent.push({ k, t: 0 });
      if (p.jumps > f.jumps && p.jumps === c.airJumps) f.full = 30;
    }
    f.jumps = p.respawn ? null : p.jumps; f.air = air;
    if (f.full > 0) f.full--;
    for (let k = f.spent.length - 1; k >= 0; k--) if (++f.spent[k].t > 20) f.spent.splice(k, 1);
    // fighters whose dodge comes back early give a small glint when it does
    const cool = p.dodgeCd > 0;
    if (f.cool && !cool && !p.respawn && c.dodgeCd < 62) { fx('ring', p.x, p.y - c.h / 2, 10, { r: c.w * .6, col: c.color, w: 3 }); f.sq.v -= 1.5; }
    f.cool = cool;
    if (f.hudFlash > 0) f.hudFlash--;
    if (f.lifeT > 0) f.lifeT--;
    if (!f.seen) { f.seen = true; f.dmg = p.dmg; f.stocks = p.stocks; f.ground = p.ground; }
    // numbers cut straight to the new value and get a kick
    if (p.dmg !== f.dmg) {
      if (p.dmg > f.dmg) { const d = p.dmg - f.dmg; f.hud.v += 3 + Math.min(9, d * .3) + p.dmg * .015; f.hudR.v += rnd(-1, 1) * (1.5 + p.dmg * .02); f.hudFlash = 5; }
      f.dmg = p.dmg;
    }
    if (p.stocks < f.stocks) { f.lifeT = 46; f.lifeAt = p.stocks; f.hud.v += 8; }
    f.stocks = p.stocks;
    if (p.respawn > 0) { f.trail.length = 0; f.ghosts.length = 0; f.ground = p.ground; return; }

    // landing: squash as hard as they fell
    if (p.ground >= 0 && f.ground < 0 && f.vy > 2) {
      const hard = clamp((f.vy - 4) / 12, 0, 1);
      f.sq.v += 2.5 + hard * 6;
      spray('puff', p.x, p.y, 2 + Math.round(hard * 2), 0, .3, 3 + hard * 4, 6 + hard * 5, 16, '#e6d2b4', 0, .86);
      spray('puff', p.x, p.y, 2 + Math.round(hard * 2), Math.PI, .3, 3 + hard * 4, 6 + hard * 5, 16, '#e6d2b4', 0, .86);
      if (!quiet) play('land', hard);
    }
    f.ground = p.ground; f.vy = p.vy;

    const ap = A.attackPhase(p), ph = ap ? ap.ph : '';
    if (p.act !== f.act) f.ph = '';
    if (ap && ph === 'hit' && f.ph !== 'hit') { // the release
      f.sq.v -= ap.m.heavy ? 5 : 2.5; f.ox.v += p.face * (ap.m.heavy ? 200 : 90);
      if (ap.m.sig) {
        voice(quiet ? '' : p.cid, 'go');
        const h = ap.m.hits[0], sh = ap.m.shots[0];
        const x = p.x + p.face * (h ? h.box[0] : sh.x), y = p.y + (h ? h.box[1] : sh.y);
        bits(p.cid, x, y, 4, p.face > 0 ? 0 : Math.PI, 1.2, 5, 5);
      }
    }
    f.act = p.act; f.ph = ph;
    // gathering up for a signature: the fighter's own bits are pulled in
    if (ap && ap.m.sig && ph === 'wind' && frame % 7 === 0) {
      const a = rnd(0, TAU), r = rnd(34, 50), hx = p.x + p.face * c.w * .3, hy = p.y - c.h * .5, b = BITS[p.cid];
      part(b[0], hx + Math.cos(a) * r, hy + Math.sin(a) * r, -Math.cos(a) * r / 13, -Math.sin(a) * r / 13, 6, 13, b[1], 0, 1);
    }
    // weapon trail follows the tip while the strike is live
    if (ap && ph === 'hit' && ap.m.hits.length && f.tip && p.hitlag <= 0) { f.trail.push({ x: f.tip.x, y: f.tip.y }); if (f.trail.length > 6) f.trail.shift(); }
    else if (f.trail.length && p.hitlag <= 0) f.trail.shift();
    // dodge afterimages
    if ((p.act === 'roll' || p.act === 'adodge') && frame % 3 === 0) f.ghosts.push({ x: p.x, y: p.y - c.h / 2, life: 12 });
    for (let i = f.ghosts.length - 1; i >= 0; i--) if (--f.ghosts[i].life <= 0) f.ghosts.splice(i, 1);
    // hit pause: the one being hit rattles in place
    f.shake = p.hitlag > 0 && p.act === 'hurt' && !reduce ? (frame % 2 ? 1 : -1) * 2 : 0;
  }

  // the springy transform for a fighter: squash, lean, wind-up crouch, teeter on the ledge
  function pose(p, t) {
    const f = F[p.i];
    if (reduce) return { ox: 0, oy: 0, sx: 1, sy: 1, rot: 0 };
    let q = clamp(f.sq.x, -.32, .4), rot = clamp(f.rot.x, -.6, .6) * .5, ox = clamp(f.ox.x, -14, 14) + f.shake;
    const ap = A.attackPhase(p);
    if (ap && ap.ph === 'wind') { const w = ap.m.sig ? 1 : ap.m.heavy ? .8 : .25, k = Math.sin(ap.k * Math.PI / 2); q += .17 * w * k; rot -= .2 * w * k * p.face; ox -= 9 * w * k * p.face; }
    else if (ap && ap.ph === 'hit') { const w = ap.m.heavy ? 1 : .4; q -= .08 * w * (1 - ap.k); rot += .1 * w * p.face * (1 - ap.k); }
    if (p.ground >= 0 && p.act === 'idle' && Math.abs(p.vx) < 1) { // teetering on the edge
      const pl = PLATS[p.ground], edge = p.x > pl.x2 - 14 ? 1 : p.x < pl.x1 + 14 ? -1 : 0;
      if (edge) { rot += edge * (.1 + Math.sin(t * .016) * .09); ox += edge * Math.sin(t * .016) * 2; }
    }
    const pop = clamp(f.pop.x, .1, 1.35), c = CHARS[p.cid];
    return { ox, oy: q * c.h * .5, sx: (1 + q) * pop, sy: (1 - q) * pop, rot }; // feet stay planted
  }
  function setTip(i, x, y) { F[i].tip = { x, y }; }

  // ---------- drawing ----------
  function drawBack(g, view) {
    for (let i = 0; i < view.p.length; i++) {
      const f = F[i], p = view.p[i], c = CHARS[p.cid];
      for (const gh of f.ghosts) { g.globalAlpha = gh.life / 30; g.fillStyle = c.color; g.beginPath(); g.ellipse(gh.x, gh.y, c.w * .42, c.h * .44, 0, 0, TAU); g.fill(); }
      const tr = f.trail;
      if (tr.length > 1) {
        g.lineCap = 'round';
        const heavy = MOVES[p.act] && MOVES[p.act].heavy;
        for (const [col, w] of [[c.color, heavy ? 18 : 10], ['#fff', heavy ? 6 : 4]]) {
          g.strokeStyle = col;
          for (let k = 1; k < tr.length; k++) { const u = k / tr.length; g.globalAlpha = .6 * u; g.lineWidth = w * u; g.beginPath(); g.moveTo(tr[k - 1].x, tr[k - 1].y); g.lineTo(tr[k].x, tr[k].y); g.stroke(); }
        }
      }
    }
    g.globalAlpha = 1;
    for (const e of effects) if (BEHIND.includes(e.kind)) drawEffect(g, e); // the survivor always stays in front
    for (const p of parts) if (p.on) drawPart(g, p); // behind the fighters, so debris never hides anyone
    g.globalAlpha = 1;
  }

  function drawPart(g, p) {
    const a = p.life / p.max, s = p.size;
    g.globalAlpha = Math.min(1, a * 1.8);
    if (p.kind === 'streak') { g.strokeStyle = p.col; g.lineWidth = s * a + .5; g.lineCap = 'round'; g.beginPath(); g.moveTo(p.x, p.y); g.lineTo(p.x - p.vx * 2.6, p.y - p.vy * 2.6); g.stroke(); return; }
    g.fillStyle = p.col; g.strokeStyle = p.col;
    if (p.kind === 'dot') { g.beginPath(); g.arc(p.x, p.y, s * (.4 + a * .6), 0, TAU); g.fill(); return; }
    if (p.kind === 'puff') { g.globalAlpha = a * .5; g.beginPath(); g.arc(p.x, p.y, s * (1.6 - a * .7), 0, TAU); g.fill(); return; }
    if (p.kind === 'bubble') { g.lineWidth = 2.5; g.beginPath(); g.arc(p.x, p.y, s * .9, 0, TAU); g.stroke(); return; }
    if (p.kind === 'ember') { g.beginPath(); g.moveTo(p.x, p.y - s * 1.7 * a - 2); g.lineTo(p.x + s * .7, p.y + s * .3); g.lineTo(p.x, p.y + s * .8); g.lineTo(p.x - s * .7, p.y + s * .3); g.closePath(); g.fill(); return; }
    g.save(); g.translate(p.x, p.y); g.rotate(p.rot);
    g.beginPath();
    switch (p.kind) {
      case 'chunk': g.moveTo(-s, -s * .3); g.lineTo(-s * .2, -s); g.lineTo(s, -s * .4); g.lineTo(s * .6, s * .8); g.lineTo(-s * .7, s * .6); g.fill(); break;
      case 'ribbon': g.lineWidth = s * .5; g.lineCap = 'round'; g.moveTo(-s * 1.8, 0); g.quadraticCurveTo(-s * .6, -s * 1.3, 0, 0); g.quadraticCurveTo(s * .6, s * 1.3, s * 1.8, 0); g.stroke(); break;
      case 'gust': g.lineWidth = 2.5; g.arc(0, 0, s * 1.4, 0, 3.6); g.stroke(); break;
      case 'zig': g.lineWidth = 3; g.lineJoin = 'miter'; g.moveTo(-s * 1.4, -s * .5); g.lineTo(-s * .3, s * .5); g.lineTo(s * .3, -s * .5); g.lineTo(s * 1.4, s * .4); g.stroke(); break;
      case 'leaf': g.moveTo(-s * 1.3, 0); g.quadraticCurveTo(0, -s, s * 1.3, 0); g.quadraticCurveTo(0, s, -s * 1.3, 0); g.fill(); break;
      case 'star': for (let i = 0; i < 8; i++) { const r = i % 2 ? s * .35 : s * 1.3, an = i * TAU / 8; g.lineTo(Math.cos(an) * r, Math.sin(an) * r); } g.fill(); break;
      case 'feather': g.ellipse(0, 0, s * 1.6, s * .45, 0, 0, TAU); g.fill(); g.fillStyle = '#2b3550'; g.fillRect(-s * 1.9, -1, s * 3.2, 2); break;
      case 'cog': for (let i = 0; i < 12; i++) { const r = i % 4 < 2 ? s * 1.15 : s * .75, an = i * TAU / 12; g.lineTo(Math.cos(an) * r, Math.sin(an) * r); } g.fill(); break;
    }
    g.restore();
  }
  const easeOut = (p) => 1 - (1 - p) * (1 - p) * (1 - p);
  function drawEffect(g, e, camX, camY) {
    const k = e.t / e.dur, q = easeOut(k);
    g.globalAlpha = 1;
    if (e.kind === 'star') { // a hard white shape for a few frames
      const r = e.r * (e.t < 2 ? .75 : 1 + k * .25) * (1 - k * .45);
      for (const [col, s] of [[e.col, 1.25], ['#fff', .9]]) { g.fillStyle = col; g.beginPath(); for (let i = 0; i < 14; i++) { const rr = i % 2 ? r * .34 * s : r * s * (i % 4 ? .72 : 1), a = e.rot + i * TAU / 14; g.lineTo(e.x + Math.cos(a) * rr, e.y + Math.sin(a) * rr); } g.closePath(); g.fill(); }
    } else if (e.kind === 'ring') {
      g.globalAlpha = 1 - k; g.strokeStyle = e.col; g.lineWidth = e.w * (1 - k) + 1; g.beginPath(); g.ellipse(e.x, e.y, e.r * (.2 + q * .8), e.r * (.2 + q * .8) * (e.flat || 1), 0, 0, TAU); g.stroke();
    } else if (e.kind === 'lines') {
      g.globalAlpha = k > .65 ? (1 - k) / .35 : 1; g.strokeStyle = e.col; g.lineWidth = 3.5 * (1 - k * .6); g.lineCap = 'round';
      g.beginPath();
      for (let i = 0; i < e.n; i++) { const a = e.rot + i * TAU / e.n, r1 = e.r + q * e.len * .6, r2 = e.r + 10 + Math.min(1, k * 2) * e.len; if (r2 <= r1) continue; g.moveTo(e.x + Math.cos(a) * r1, e.y + Math.sin(a) * r1); g.lineTo(e.x + Math.cos(a) * r2, e.y + Math.sin(a) * r2); }
      g.stroke();
    } else if (e.kind === 'implode') {
      g.strokeStyle = '#17161f'; g.lineWidth = 3 + k * 8; g.beginPath(); g.arc(e.x, e.y, 130 * (1 - q) + 8, 0, TAU); g.stroke();
      g.strokeStyle = e.col; g.lineWidth = 6; g.beginPath(); for (let i = 0; i < 10; i++) { const a = i * TAU / 10 + 1; g.moveTo(e.x + Math.cos(a) * 220 * (1 - k), e.y + Math.sin(a) * 220 * (1 - k)); g.lineTo(e.x + Math.cos(a) * 90 * (1 - k), e.y + Math.sin(a) * 90 * (1 - k)); } g.stroke();
    } else if (e.kind === 'streak') { // the loser leaving: one long tapered cut to the edge
      const dx = e.fx - e.x, dy = e.fy - e.y, L = Math.hypot(dx, dy) || 1, nx = -dy / L * 26 * (1 - k), ny = dx / L * 26 * (1 - k), u = Math.min(1, k * 2.4);
      g.fillStyle = e.col; g.beginPath(); g.moveTo(e.x + dx * (1 - u), e.y + dy * (1 - u)); g.lineTo(e.x + nx, e.y + ny); g.lineTo(e.x - nx, e.y - ny); g.closePath(); g.fill();
    } else if (e.kind === 'arc') { // rings of the blast, thick in the middle and tapered to nothing
      const R = e.r * (.18 + q * .82), w = e.w * (1 - k);
      g.globalAlpha = 1 - k * k; g.fillStyle = e.col; g.beginPath(); g.arc(e.x, e.y, R, e.ang - 1.25, e.ang + 1.25);
      g.arc(e.x - Math.cos(e.ang) * w, e.y - Math.sin(e.ang) * w, R, e.ang + 1.25, e.ang - 1.25, true); g.closePath(); g.fill();
    } else if (e.kind === 'shards') { // the loser's shape, cut into six and thrown back toward the stage
      const go = 1 - Math.pow(1 - k, 2.4), half = e.size * .8;
      g.globalAlpha = k > .6 ? (1 - k) / .4 : 1;
      for (let i = 0; i < 6; i++) {
        const a0 = i * TAU / 6, mid = a0 + TAU / 12, d = 40 + go * (220 + (i % 3) * 90);
        g.save(); g.translate(e.x + Math.cos(e.ang) * (90 + go * 200) + Math.cos(mid) * d, e.y + Math.sin(e.ang) * (90 + go * 200) + Math.sin(mid) * d);
        g.rotate((i % 2 ? 1 : -1) * go * 1.4);
        g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, half, a0, a0 + TAU / 6); g.closePath(); g.clip();
        G.UDA.emblem(g, e.cid, 0, 0, e.size); g.restore();
      }
    } else if (e.kind === 'column') { // the blast, pointing back onto the stage
      const a = 1 - k * k, len = 2600 * Math.min(1, .25 + k * 5), wd = e.wide * a * (e.t < 5 ? 1.4 : 1);
      g.save(); g.translate(e.x, e.y); g.rotate(e.ang);
      for (const [col, s] of [[e.col, 1], ['#f7f2e8', .55], ['#17161f', .14]]) { g.globalAlpha = Math.min(1, a * 1.4) * (s < 1 ? 1 : .85); g.fillStyle = col; g.beginPath(); g.moveTo(-60, 0); g.lineTo(len, -wd * s); g.lineTo(len, wd * s); g.closePath(); g.fill(); }
      g.restore();
    }
    g.globalAlpha = 1;
  }
  // one small flat diamond for each air jump; a used one drops away and leaves a dash
  function diamond(g, x, y, r, col, alpha) {
    g.globalAlpha = alpha; g.fillStyle = col; g.beginPath(); g.moveTo(x, y - r); g.lineTo(x + r, y); g.lineTo(x, y + r); g.lineTo(x - r, y); g.closePath(); g.fill();
  }
  function drawJumps(g, view) {
    for (let i = 0; i < view.p.length; i++) {
      const f = F[i], p = view.p[i], c = CHARS[p.cid];
      if (p.respawn || p.float > 0 || !f.air) continue; // only while they are in the air
      const at = k => p.x + (k - (c.airJumps - 1) / 2) * 14, y = p.y + 20;
      const snap = f.full && !reduce ? 1 + (f.full / 30) * .5 : 1;
      for (let k = 0; k < c.airJumps; k++) if (k < p.jumps) diamond(g, at(k), y, 5.5 * snap, '#17161f', .9);
      else { g.globalAlpha = .35; g.fillStyle = '#17161f'; g.fillRect(at(k) - 4, y - 1.2, 8, 2.4); }
      for (const s of f.spent) { const u = s.t / 20; diamond(g, at(s.k), y + u * u * 34 - u * 5, 5.5 * (1 - u * .4), '#17161f', 1 - u); }
    }
    g.globalAlpha = 1;
  }
  function drawFront(g) {
    for (const e of effects) if (!BEHIND.includes(e.kind)) drawEffect(g, e);
    g.globalAlpha = 1;
  }
  let vig = null;
  function drawScreen(g, W, H) {
    if (vignette > 0) {
      if (!vig) { vig = document.createElement('canvas'); vig.width = vig.height = 128; const v = vig.getContext('2d'), gr = v.createRadialGradient(64, 64, 30, 64, 64, 90); gr.addColorStop(0, 'rgba(5,12,24,0)'); gr.addColorStop(1, 'rgba(5,12,24,.8)'); v.fillStyle = gr; v.fillRect(0, 0, 128, 128); }
      g.globalAlpha = Math.min(1, vignette * 1.6) * .8; g.drawImage(vig, 0, 0, W, H); g.globalAlpha = 1;
    }
    if (flash > 0) { g.fillStyle = `rgba(255,255,255,${flash})`; g.fillRect(0, 0, W, H); }
  }

  // damage % colour heats up smoothly as it climbs
  const HEAT = [[0, 23, 22, 31], [50, 138, 90, 0], [90, 196, 82, 0], [130, 208, 42, 20], [180, 150, 8, 32]];
  function heat(d) {
    let i = 0; while (i < HEAT.length - 2 && d > HEAT[i + 1][0]) i++;
    const a = HEAT[i], b = HEAT[i + 1], k = clamp((d - a[0]) / (b[0] - a[0]), 0, 1), m = (n) => Math.round(a[n] + (b[n] - a[n]) * k);
    return `rgb(${m(1)},${m(2)},${m(3)})`;
  }
  function hud(i) {
    const f = F[i];
    return reduce ? { s: 1, r: 0, flash: false, lifeT: 0 } : { s: clamp(f.hud.x, .8, 1.25), r: clamp(f.hudR.x, -.15, .15), flash: f.hudFlash > 2, lifeT: f.lifeT, lifeAt: f.lifeAt };
  }

  // ---------- touch buttons on the canvas, and real buttons in the menus ----------
  const pads = new Map(); // key -> spring of the button's size
  function pad(key, down, visible) {
    let b = pads.get(key);
    if (!b) { b = { s: S(1, 520, 17), down: false, vis: visible }; pads.set(key, b); }
    if (visible && !b.vis) { b.s.x = reduce ? 1 : .15; b.s.v = 0; } // Grab and Throw pop into place
    if (down !== b.down) { b.s.t = down ? .84 : 1; b.s.v += down ? -3 : 4; }
    b.down = down; b.vis = visible;
    return reduce ? 1 : b.s.x;
  }
  const bumpPad = (key, v) => { const b = pads.get(key); if (b) b.s.v += v; };
  const els = new Map(); // element -> { s, q }
  function body(el) { let b = els.get(el); if (!b) { b = { s: S(1, 360, 14), q: S(0, 440, 12) }; els.set(el, b); } return b; }
  function kick(el, s, q) { if (!el || reduce) return; const b = body(el); b.s.v += s || 0; b.q.v += q || 0; }
  function enter(el) { if (!el || reduce) return; const b = body(el); b.s.x = .9; b.s.v = 0; }
  function stepUI() {
    for (const b of pads.values()) step(b.s);
    for (const [el, b] of els) {
      step(b.s); step(b.q);
      const still = Math.abs(b.s.x - b.s.t) < .002 && Math.abs(b.s.v) < .02 && Math.abs(b.q.x) < .002 && Math.abs(b.q.v) < .02;
      if (still || !el.isConnected) { el.style.transform = ''; els.delete(el); }
      else el.style.transform = `scale(${(b.s.x + b.q.x).toFixed(4)},${(b.s.x - b.q.x).toFixed(4)})`;
    }
  }
  // every menu button squashes under the finger and springs back
  function pressy() {
    let held = null;
    const up = () => { if (!held) return; const b = body(held); b.s.t = 1; b.s.v += 1.6; b.q.v -= 1.2; held = null; play('release'); };
    document.addEventListener('pointerdown', (e) => {
      const el = e.target instanceof Element && e.target.closest('button');
      if (!el || el.disabled) return;
      unlock(); play('press'); buzz(8);
      if (reduce) return;
      held = el; const b = body(el); b.s.t = .93; b.q.v += 2;
    });
    document.addEventListener('pointerup', up); document.addEventListener('pointercancel', up);
  }

  G.UDJ = { timeScale, drawJumps, glide: (i) => reduce ? (F[i].gl.t > 0 ? 1 : 0) : clamp(F[i].gl.x, 0, 1.15), setView, reduce, unlock, play, voice, buzz, reset, tick, onEvent, pose, setTip, drawBack, drawFront, drawScreen, offset, hud, heat, pad, bumpPad, kick, enter, pressy,
    get muted() { return muted; }, set muted(v) { muted = !!v; },
    stats: () => ({ parts: parts.filter(p => p.on).length, effects: effects.length }) };
})(typeof window !== 'undefined' ? window : globalThis);
