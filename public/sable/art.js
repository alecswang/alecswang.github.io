/* How fighters, weapons, signature effects and projectiles look. Drawing only, it never changes the match. */
(function (G) {
  'use strict';
  const U = G.UD;
  const { CHARS, MOVES } = U;
  const TAU = Math.PI * 2;
  const api = { glide: 0, silhouette: null };

  function hexA(hex, a) { const n = parseInt(hex.slice(1), 16); return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`; }
  function disc(g, x, y, r, col) { g.fillStyle = col; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); }
  function oval(g, x, y, rx, ry, col, rot) { g.fillStyle = col; g.beginPath(); g.ellipse(x, y, Math.abs(rx), Math.abs(ry), rot || 0, 0, TAU); g.fill(); }
  function poly(g, pts, col) { g.fillStyle = col; g.beginPath(); g.moveTo(pts[0], pts[1]); for (let i = 2; i < pts.length; i += 2) g.lineTo(pts[i], pts[i + 1]); g.closePath(); g.fill(); }
  function line(g, pts, col, w) { g.strokeStyle = col; g.lineWidth = w; g.lineCap = 'round'; g.lineJoin = 'round'; g.beginPath(); g.moveTo(pts[0], pts[1]); for (let i = 2; i < pts.length; i += 2) g.lineTo(pts[i], pts[i + 1]); g.stroke(); }
  function box(g, x, y, w, h, r, col) { g.fillStyle = col; g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); g.fill(); }

  // ---------- one language for everyone ----------
  // Each fighter is one bold cut shape with one idea, plus floating hands and feet.
  // Flat colour only: no outlines, no gradients. At most three colours of its own, plus one shared dark and one shared light.
  const DARK = '#17161f', LIGHT = '#f7f2e8';
  let MONO = null; // set while drawing a silhouette or an emblem
  const paint = col => MONO || col;
  function fill(g, col) { g.closePath(); g.fillStyle = paint(col); g.fill(); }
  // a cut polygon; points are fractions of the fighter's width and height
  function cut(g, w, h, pts, col) { g.beginPath(); pts.forEach((q, i) => i ? g.lineTo(q[0] * w, q[1] * h) : g.moveTo(q[0] * w, q[1] * h)); fill(g, col); }
  // a smooth closed shape: a start point, then quadratic curves [cx, cy, x, y]
  function sweep(g, w, h, s, qs, col) { g.beginPath(); g.moveTo(s[0] * w, s[1] * h); for (const q of qs) g.quadraticCurveTo(q[0] * w, q[1] * h, q[2] * w, q[3] * h); fill(g, col); }
  function dot(g, x, y, r, col) { g.beginPath(); g.arc(x, y, Math.max(0.5, r), 0, TAU); fill(g, col); }
  const mix = (a, b, k) => a.map((q, i) => [q[0] + (b[i][0] - q[0]) * k, q[1] + (b[i][1] - q[1]) * k]);
  const flip = pts => pts.map(q => [-q[0], q[1]]);

  // one eye style: a light round eye under a flat lid. The lid drops and slants to strike; a hit turns it into a chevron.
  function eye(g, x, y, r, side, o, iris) {
    if (o.quiet) return;
    g.save(); g.translate(x, y);
    if (o.mood === 2 || o.blink) {
      g.strokeStyle = MONO ? LIGHT : iris || LIGHT; g.lineWidth = r * 0.5; g.lineCap = 'butt'; g.beginPath();
      if (o.mood === 2) { g.moveTo(side * r * 0.7, -r * 0.8); g.lineTo(-side * r * 0.5, 0); g.lineTo(side * r * 0.7, r * 0.8); } else { g.moveTo(-r, 0); g.lineTo(r, 0); }
      g.stroke(); g.restore(); return;
    }
    const lid = o.mood === 1 ? 0.08 : 0.55;
    g.rotate(-side * (o.mood === 1 ? 0.42 : 0.14));
    g.beginPath(); g.arc(0, 0, r, -lid, Math.PI + lid); g.closePath(); g.fillStyle = iris || LIGHT; g.fill();
    g.fillStyle = DARK; g.beginPath(); g.arc(r * 0.24, r * 0.22, r * 0.46, 0, TAU); g.fill();
    g.restore();
  }
  function eyes(g, x, y, r, gap, o) { eye(g, x - gap, y, r * 0.9, -1, o); eye(g, x + gap, y, r, 1, o); }

  // ---------- weapons, drawn pointing along +x from the grip, in the same language: dark plus the fighter's colour ----------
  function weapon(g, type, accent, flash, stretch) {
    const a = flash ? LIGHT : accent, d = flash ? LIGHT : DARK;
    const c = (pts, col) => cut(g, 1, 1, pts, col);
    if (type === 'sword') {
      c([[-14, -4], [10, -4], [10, 4], [-14, 4]], d); c([[10, -11], [56, -9], [80, 0], [10, 0]], a); c([[10, 0], [80, 0], [56, 9], [10, 11]], d);
    } else if (type === 'maul') {
      c([[-16, -4], [42, -4], [42, 4], [-16, 4]], d); c([[40, -20], [48, -28], [62, -28], [62, 28], [48, 28], [40, 20]], a); c([[62, -28], [72, -28], [80, -20], [80, 20], [72, 28], [62, 28]], d);
    } else if (type === 'spear') {
      c([[-34, -3], [74, -3], [74, 3], [-34, 3]], d); c([[68, 0], [80, -13], [106, 0]], a); c([[68, 0], [106, 0], [80, 13]], d); c([[-42, 0], [-32, -7], [-32, 7]], a);
    } else if (type === 'bow') {
      g.strokeStyle = paint(d); g.lineWidth = 2; g.beginPath(); g.moveTo(9, -31); g.lineTo(9, 31); g.stroke();
      g.beginPath(); g.moveTo(9, -35); g.quadraticCurveTo(48, 0, 9, 35); g.quadraticCurveTo(27, 0, 9, -35); fill(g, a);
      c([[6, -2], [42, -2], [42, 2], [6, 2]], d); c([[40, -8], [56, 0], [40, 8]], d);
    } else if (type === 'gauntlets') { // one fist; the other hand gets the same
      c([[-12, -17], [14, -17], [24, -7], [24, 8], [14, 17], [-12, 17]], a); c([[-23, -14], [-12, -14], [-12, 14], [-23, 14]], d); c([[10, -2], [24, -2], [24, 2], [10, 2]], d);
    } else if (type === 'chain') { // swinging it pays out more chain; the head keeps its shape
      const reach = 70 * (stretch || 1), n = Math.round(reach / 14) - 1;
      for (let i = 0; i < n; i++) dot(g, 12 + i * (reach - 30) / Math.max(1, n - 1), 0, i % 2 ? 3.5 : 5, d);
      c([[reach - 20, 0], [reach - 6, -7], [reach, -22], [reach + 7, -7], [reach + 24, 0], [reach + 7, 7], [reach, 22], [reach - 6, 7]], a); dot(g, reach, 0, 6, d);
    }
  }

  // ---------- where the striking hand is ----------
  function attackPhase(p) {
    const m = MOVES[p.act]; if (!m) return null;
    const fr = U.frames(m, CHARS[p.cid]);
    if (p.af < fr.s) return { ph: 'wind', k: p.af / fr.s, m, fr, t: p.af - fr.s };
    if (p.af < fr.s + fr.a) return { ph: 'hit', k: (p.af - fr.s) / fr.a, m, fr, t: p.af - fr.s };
    return { ph: 'end', k: (p.af - fr.s - fr.a) / fr.e, m, fr, t: p.af - fr.s };
  }
  // how each weapon rests: held low and forward, so it never crosses the face or runs through the body
  const REST = { '': 0.35, sword: -0.85, maul: -0.95, spear: -1.38, bow: 0.05, gauntlets: 0.15, chain: 0.95 };
  // angle and stretch of the weapon hand, in fighter space (origin = body center, +x = facing)
  function armPose(p, ap, c, t) {
    if (p.act === 'throw') return { ang: p.af < 5 ? -2.4 : 0.1, reach: p.af < 5 ? 0 : 1 };
    if (!ap) return { ang: (REST[p.wpn] || 0) + Math.sin(t * 0.004) * 0.05, reach: 0 };
    // aim at the live hitbox, or the next one
    const hs = ap.m.hits;
    const h = hs.find(x => ap.t >= x.from && ap.t < x.to) || hs.find(x => x.from > ap.t) || hs[hs.length - 1];
    let tx = 1, ty = 0;
    if (h) { tx = h.box[0]; ty = h.box[1] + c.h / 2; } else if (ap.m.shots[0]) { tx = 60; ty = ap.m.shots[0].vy * 5; }
    let ang = Math.atan2(ty, tx + (h && h.box[0] === 0 ? 12 : 0));
    if (ap.ph === 'wind') return { ang: ang - 1.7 * (1 - ap.k * 0.3), reach: -0.3 * ap.k };
    if (ap.ph === 'hit') return { ang: ang + (ap.m.hits.length > 2 && ap.m.sig ? Math.sin(ap.t * 0.9) * 0.6 : 0), reach: 1 };
    return { ang: ang + 0.3 * ap.k, reach: 1 - ap.k };
  }

  // ---------- the fighters ----------
  // All in a box c.w by c.h around (0,0). o.sp is how far the shape has sprung apart or opened (-0.5 pressed, 1 wide),
  // o.lift how much it is flying. hand: [shape, colour]. accent: the colour of its weapons.
  const BODIES = {
    // Gravel: a cairn of cut stone that comes apart and slams back together
    gravel: { accent: '#c8643b', hand: ['stone', '#8f4129'], big: 1.4,
      body(g, p, c, o) { const { w, h, sp } = o, s = Math.max(-0.06, sp);
        cut(g, w, h, [[-0.66, 0.42], [-0.54, 0.16], [0.6, 0.13], [0.72, 0.42]], '#8f4129');
        g.save(); g.translate(-s * w * 0.1, -s * h * 0.09); g.rotate(-s * 0.08);
        cut(g, w, h, [[-0.48, 0.1], [-0.56, -0.22], [0.5, -0.29], [0.6, 0.07]], '#c8643b'); eyes(g, w * 0.17, -h * 0.09, 8.5, 11, o); g.restore();
        g.save(); g.translate(s * w * 0.14, -s * h * 0.2); g.rotate(s * 0.22);
        cut(g, w, h, [[-0.36, -0.27], [-0.08, -0.53], [0.4, -0.42], [0.34, -0.33]], '#7d9457'); g.restore(); } },
    // Juno: a crescent cradling her own face; the horns open wide to strike
    juno: { accent: '#e8336d', hand: ['disc', '#7a1f4a'],
      body(g, p, c, o) { const { w, h, sp } = o, open = Math.max(-0.1, sp) * 0.22, up = o.rise * 0.14;
        sweep(g, w, h, [-0.5 - open, -0.74 + up], [[-1.0 - open, -0.02, -0.5, 0.36], [0.06, 0.74, 0.62, 0.3], [0.94 + open, 0.02, 0.66 + open, -0.4 + up], [0.54, -0.04, 0.16, -0.02], [-0.5, -0.06, -0.5 - open, -0.74 + up]], '#e8336d');
        sweep(g, w, h, [-0.5, 0.36], [[0.06, 0.74, 0.62, 0.3], [0.08, 0.42, -0.5, 0.36]], '#7a1f4a');
        sweep(g, w, h, [-0.5 - open, -0.74 + up], [[-0.48, -0.26, -0.2, -0.05], [-0.66, -0.22, -0.5 - open, -0.74 + up]], '#ffb000');
        eyes(g, w * 0.14, h * 0.18, 7.5, 9.5, o); } },
    // Wisp: a single brush stroke of wind
    wisp: { accent: '#0f9f8c', hand: ['drop', '#0f9f8c'], noFeet: true,
      body(g, p, c, o) { const { w, h, t, sp, speed } = o, s = Math.sin(t * 0.008 + p.i) * 0.09, L = 1.05 + speed * 0.45 + sp * 0.2, up = o.rise * 0.22;
        sweep(g, w, h, [0.1, -0.42], [[0.66, -0.4, 0.62, 0], [0.58, 0.4, 0.04, 0.36], [-0.4, 0.34, -0.66, 0.16 + s], [-0.9, -0.02 + s, -L - 0.2, 0.08 - s + up], [-0.86, -0.2 + s, -0.52, -0.14 + s], [-0.3, -0.4, 0.1, -0.42]], '#0f9f8c');
        sweep(g, w, h, [-0.34, 0.3], [[-0.7, 0.34 + s, -L, 0.42 + s + up], [-0.7, 0.54 + s, -0.14, 0.38]], '#7fd8c6');
        sweep(g, w, h, [-0.3, -0.34], [[-0.62, -0.46 - s, -L + 0.2, -0.36 - s + up], [-0.66, -0.3 - s, -0.46, -0.2]], '#7fd8c6');
        eyes(g, w * 0.2, -h * 0.08, 7.5, 9, o); } },
    // Cinder: three tongues of flame round a dark coal
    cinder: { accent: '#ff4d1f', hand: ['drop', '#ff4d1f'],
      body(g, p, c, o) { const { w, h, t, sp, speed } = o, f = Math.sin(t * 0.02) * 0.07, f2 = Math.sin(t * 0.027 + 2) * 0.07, up = 1 + sp * 0.34, back = speed * 0.3;
        sweep(g, w, h, [-0.6, 0.12], [[-0.66, -0.2, -0.56 - back + f, -0.62 * up], [-0.34, -0.36, -0.2, -0.34], [-0.28, -0.6, 0.02 + f2 - back, -0.82 * up], [0.08, -0.48, 0.26, -0.36], [0.4, -0.42, 0.58 - back * 0.6 - f, -0.6 * up], [0.7, -0.2, 0.62, 0.12], [0.52, 0.46, 0, 0.46], [-0.52, 0.46, -0.6, 0.12]], '#ff4d1f');
        sweep(g, w, h, [-0.36, 0.14], [[-0.26, -0.16 - sp * 0.12, -0.02 + f, -0.4 * up], [0.06, -0.12, 0.34, -0.2], [0.52, 0.02, 0.42, 0.2], [0.04, 0.5, -0.36, 0.14]], '#ffb01f');
        dot(g, w * 0.1, h * 0.12, w * 0.33, DARK);
        eyes(g, w * 0.13, h * 0.1, 7, 8.5, o); } },
    // Brine: a heavy breaker that never quite settles
    brine: { accent: '#1f5fd0', hand: ['drop', '#123a8a'], big: 1.3,
      body(g, p, c, o) { const { w, h, t, sp } = o, r = Math.sin(t * 0.006) * 0.05, r2 = Math.sin(t * 0.009 + 1) * 0.04, curl = sp * 0.16;
        sweep(g, w, h, [-0.7, 0.45], [[-0.66, -0.3, -0.1, -0.52 - curl + r], [0.44, -0.66 - curl, 0.74 + curl, -0.24 + r2], [0.7, -0.02, 0.46, -0.14], [0.44, -0.34 - curl, 0.12, -0.24], [0.66, 0.04, 0.62, 0.45], [0, 0.45 + r2, -0.7, 0.45]], '#1f5fd0');
        sweep(g, w, h, [-0.7, 0.45], [[-0.42, 0.06 + r, -0.06, 0.28 + r2], [0.26, 0.46, 0.62, 0.26 - r], [0.62, 0.36, 0.62, 0.45], [0, 0.45, -0.7, 0.45]], '#123a8a');
        for (const [x, y, s] of [[0.74 + curl, -0.24 + r2, 5.5], [0.62, -0.04 + r, 4], [0.48 + curl * 0.5, -0.5 - curl + r, 3.5]]) dot(g, x * w, y * h, s, LIGHT);
        eyes(g, w * 0.14, h * 0.03, 8, 10.5, o); } },
    // Volt: a hard-edged bolt that snaps from pose to pose
    volt: { accent: '#eda900', hand: ['block', DARK],
      body(g, p, c, o) { const { w, h, t, snap } = o;
        g.save(); g.transform(1, 0, snap, 1, 0, 0);
        cut(g, w, h, [[-0.1, -0.64], [0.66, -0.64], [0.26, -0.12], [0.62, -0.12], [-0.38, 0.52], [-0.08, 0.04], [-0.52, 0.04]], '#eda900');
        cut(g, w, h, [[-0.24, -0.46], [0.58, -0.54], [0.4, -0.27], [-0.36, -0.2]], DARK);
        eyes(g, w * 0.16, -h * 0.37, 7, 9.5, o); g.restore(); } },
    // Thorn: one tall spike that hooks over like a claw, with a single bud; it coils before it springs
    thorn: { accent: '#3d9b3a', hand: ['diamond', '#1f5c33'],
      body(g, p, c, o) { const { w, h, t, sp } = o, sway = Math.sin(t * 0.004 + p.i) * 0.05 - o.speed * 0.16, up = 1 + sp * 0.18, x = -0.92 + sway, y = (-0.3 + Math.min(0, sp) * -0.3) * up;
        cut(g, w, h, [[-0.3, -0.06], [-0.8, 0.04], [-0.38, 0.2]], '#1f5c33'); cut(g, w, h, [[0.34, -0.12], [0.76, -0.24], [0.44, 0.14]], '#1f5c33');
        sweep(g, w, h, [-0.56, 0.45], [[-0.2, 0.1, -0.3, -0.36 * up], [-0.46, -0.6 * up, x, y], [-0.8, -0.84 * up, -0.14 + sway, -0.76 * up], [0.34, -0.68 * up, 0.38, -0.2], [0.44, 0.14, 0.58, 0.45], [0, 0.4, -0.56, 0.45]], '#3d9b3a');
        cut(g, w, h, [[0.2, -0.5 * up], [0.56, -0.66 * up], [0.5, -0.46 * up], [0.62, -0.34 * up], [0.3, -0.34 * up]], '#ff5d8f');
        eyes(g, w * 0.07, -h * 0.08, 7.5, 9.5, o); } },
    // Moth: two huge patterned wings that fold into a cloak
    moth: { accent: '#8b5cd6', hand: ['disc', '#4b2a86'],
      body(g, p, c, o) { const { w, h, t, lift } = o, open = Math.max(0, Math.min(1, lift)), gl = o.glide, beat = gl ? Math.sin(t * 0.0075) * 0.16 * gl : p.ground < 0 ? Math.sin(t * 0.022) * 0.08 * open : 0;
        const folded = [[0.02, -0.34], [0.86, -0.62], [0.96, 0.02], [0.6, 0.16], [0.72, 0.46], [0.26, 0.55], [0.02, 0.4]];
        const wide = [[0.02, -0.26], [1.36, -0.74 + beat], [1.46, -0.12 + beat], [0.58, 0.04], [1.04, 0.5 - beat], [0.3, 0.6], [0.02, 0.18]];
        const wing = mix(folded, wide, open);
        cut(g, w, h, wing, '#8b5cd6'); cut(g, w, h, flip(wing), '#8b5cd6');
        const [ex, ey] = mix([[0.45, 0.14]], [[0.98, -0.38 + beat]], open)[0];
        for (const s of [-1, 1]) { dot(g, s * ex * w, ey * h, 6 + open * 5, '#ffc94a'); dot(g, s * ex * w, ey * h, 2.5 + open * 2, '#4b2a86'); }
        cut(g, w, h, [[-0.24, -0.34], [0.3, -0.34], [0.16, 0.16], [0.03, 0.5], [-0.1, 0.16]], DARK);
        g.strokeStyle = paint(DARK); g.lineWidth = 3.5; g.lineCap = 'round';
        for (const s of [-1, 1]) { g.beginPath(); g.moveTo(w * (0.03 + s * 0.06), -h * 0.32); g.quadraticCurveTo(w * (0.03 + s * 0.08), -h * 0.72, w * (0.03 + s * 0.4), -h * 0.7); g.stroke(); dot(g, w * (0.03 + s * 0.4), -h * 0.7, 4.5, DARK); }
        eyes(g, w * 0.05, -h * 0.2, 6.5, 7.5, o); } },
    // Rook: a black triangle with one bright eye, that opens into feathers
    rook: { accent: '#ffb224', hand: ['tri', DARK],
      body(g, p, c, o) { const { w, h, t, lift } = o, open = Math.max(0, Math.min(1, lift)), lag = o.speed * 0.2;
        if (open > 0.04) for (const s of [-1, 1]) for (let i = 2; i >= 0; i--) {
          g.save(); g.translate(s * w * 0.14, h * 0.06); g.rotate(s * open * (0.5 + i * 0.42 + Math.sin(t * 0.012 + i) * 0.04));
          cut(g, w, h, [[0, -0.2], [s * (0.24 + open * 0.5), -0.5], [s * 0.3, 0.2]], i % 2 ? '#5b2a5e' : DARK); g.restore(); }
        cut(g, w, h, [[0.1, -0.66], [0.66, 0.44], [0, 0.36 - open * 0.08], [-0.66 - lag, 0.44]], DARK);
        const r = 13;
        if (o.mood === 2 || o.blink) eye(g, w * 0.13, -h * 0.06, r, 1, o, '#ffb224');
        else if (!o.quiet) { g.save(); g.translate(w * 0.13, -h * 0.06); g.rotate(o.mood === 1 ? -0.3 : 0); const lid = o.mood === 1 ? 0.05 : 0.6; g.beginPath(); g.arc(0, 0, r, -lid, Math.PI + lid); g.closePath(); g.fillStyle = '#ffb224'; g.fill(); g.fillStyle = DARK; g.fillRect(2, -r * Math.sin(lid), 5, r * 1.3); g.restore(); } } },
    // Pip: a spinning top that never quite falls over
    pip: { accent: '#ff6fa5', hand: ['disc', '#a8275f'], noFeet: true,
      body(g, p, c, o) { const { w, h, t, sp } = o, fast = p.ground < 0 || p.act !== 'idle' || Math.abs(p.vx) > 1.2;
        const turn = (t * (fast ? 0.0042 : 0.0011)) % 1, tilt = Math.sin(t * 0.006 + p.i) * 0.07 + o.speed * 0.2, wide = 1 + sp * 0.12;
        g.save(); g.translate(0, h * 0.52); g.rotate(tilt); g.translate(0, -h * 0.52);
        cut(g, w, h, [[-0.09, -0.72 - sp * 0.1], [0.09, -0.72 - sp * 0.1], [0.07, -0.4], [-0.07, -0.4]], '#a8275f');
        dot(g, 0, -h * (0.74 + sp * 0.1), w * 0.13, '#a8275f');
        sweep(g, w, h, [-0.76 * wide, -0.08], [[-0.62, -0.5, 0, -0.5], [0.62, -0.5, 0.76 * wide, -0.08], [0.34, 0.14, 0, 0.55], [-0.34, 0.14, -0.76 * wide, -0.08]], '#ff6fa5');
        sweep(g, w, h, [-0.55, 0.09], [[0, 0.24, 0.55, 0.09], [0.34, 0.24, 0.2, 0.3], [0, 0.36, -0.2, 0.3], [-0.34, 0.24, -0.55, 0.09]], '#a8275f');
        for (let i = 0; i < 2; i++) { const u = (turn + i / 2) % 1; dot(g, (u - 0.5) * w * 0.8, h * 0.19 + Math.sin(u * Math.PI) * h * 0.035, Math.sin(u * Math.PI) * 3.4, LIGHT); }
        eyes(g, w * 0.12, -h * 0.18, 6.8, 8.5, o); g.restore(); } }
  };

  function handShape(g, kind, x, y, r, col, ang) {
    g.save(); g.translate(x, y); g.rotate(ang);
    if (kind === 'disc') dot(g, 0, 0, r, col);
    else if (kind === 'drop') { g.beginPath(); g.arc(0, 0, r, -2.2, 2.2); g.lineTo(-r * 1.8, 0); fill(g, col); }
    else {
      const pts = kind === 'stone' ? [[-1, -0.5], [-0.3, -1], [0.9, -0.8], [1.1, 0.4], [0.3, 1], [-0.9, 0.7]] : kind === 'block' ? [[-0.9, -0.9], [0.9, -0.9], [0.9, 0.9], [-0.9, 0.9]] : kind === 'diamond' ? [[-1.25, 0], [0, -1], [1.25, 0], [0, 1]] : [[-0.9, -1], [1.3, 0], [-0.9, 1]];
      cut(g, r, r, pts, col);
    }
    g.restore();
  }
  // feet: planted when standing, stepping when running, tucked going up, reaching down on the way down
  function feet(p, c) {
    const w = c.w, h = c.h, y = h * 0.5;
    if (p.ground >= 0 && p.act === 'idle' && Math.abs(p.vx) > 1.2) {
      const a = p.x / 17;
      return [[-w * 0.04 + Math.cos(a) * w * 0.34, y - Math.max(0, Math.sin(a)) * 12], [w * 0.04 - Math.cos(a) * w * 0.34, y - Math.max(0, -Math.sin(a)) * 12]];
    }
    if (p.ground < 0 && p.act === 'hurt') return [[w * 0.14, y - 2], [w * 0.5, y - 14]];
    if (p.ground < 0) return p.vy < 0 ? [[-w * 0.3, y - 3], [w * 0.22, y - 9]] : [[-w * 0.36, y + 5], [w * 0.32, y - 1]];
    return [[-w * 0.26, y], [w * 0.26, y]];
  }
  // how the shape is holding itself right now
  function posture(p, ap, c, t) {
    const air = p.ground < 0, run = !air && p.act === 'idle' && Math.abs(p.vx) > 1.2;
    const glide = air ? Math.max(0, Math.min(1, api.glide || 0)) : 0;
    let sp = Math.sin(t * 0.005 + p.i) * 0.05, lift = 0;
    if (run) sp = 0.14 + Math.abs(Math.sin(p.x / 17)) * 0.16;
    if (air) { sp = p.vy < 0 ? 0.5 : 0.24; lift = p.vy < 0 ? 0.45 : 0.28; }
    if (p.act === 'hover') { sp = 0.12; lift = 0.3; }
    if (ap) { sp = ap.ph === 'wind' ? -0.5 * ap.k : ap.ph === 'hit' ? 0.75 : 0.75 * (1 - ap.k); lift = ap.ph === 'wind' ? 0.15 : ap.ph === 'hit' ? 0.85 : 0.85 * (1 - ap.k) + lift * ap.k; }
    if (p.act === 'spot' || p.act === 'adodge' || p.act === 'roll') { sp = -0.35; lift = 0; }
    if (p.act === 'hurt') { sp = 1; lift = 0.3; }
    if (glide > 0.05) { lift = 0.5 + glide * 0.5; sp = Math.max(sp, 0.3); }
    const snap = run ? -0.2 : ap ? (ap.ph === 'wind' ? 0.2 : ap.ph === 'hit' ? -0.3 : 0) : air ? (p.vy < 0 ? -0.1 : 0.12) : Math.floor(t / 520 + p.i) % 2 ? 0.05 : -0.03;
    return { sp, lift, glide, snap, speed: Math.min(1, Math.abs(p.vx) / 8), rise: Math.max(-1, Math.min(1, -p.vy / 14)) * (air ? -1 : 0) };
  }

  const TIP = { sword: 76, maul: 66, spear: 98, bow: 40, gauntlets: 22, chain: 92 };
  function drawBody(g, p, c, flash, t) {
    const ap = attackPhase(p), B = BODIES[p.cid], w = c.w, h = c.h, k = B.big || 1;
    const o = Object.assign({ w, h, t, mood: p.act === 'hurt' ? 2 : ap && ap.ph !== 'end' ? 1 : 0, blink: Math.sin(t * 0.0023 + p.i * 2 + w) > 0.985, quiet: api.silhouette }, posture(p, ap, c, t));
    const keep = MONO; if (flash) MONO = LIGHT; if (api.silhouette) MONO = api.silhouette;
    const pose = armPose(p, ap, c, t), reach = Math.max(-0.3, pose.reach);
    const ca = Math.cos(pose.ang), sa = Math.sin(pose.ang);
    const gaunt = p.wpn === 'gauntlets';
    const len = p.wpn === 'spear' || p.wpn === 'chain' ? 24 : 20;
    // aiming up pushes the hand further out, so the weapon passes in front of the fighter and not across the face
    const hx = (gaunt ? 16 : 0) + w * (0.62 + (ap && ca > 0.05 ? Math.max(0, -sa) * 0.3 : 0)) + ca * len * reach, hy = h * 0.2 + sa * len * reach;
    // a strike or wind-up pointing backwards goes behind the body, never across the face
    const behind = !!ap && (ap.ph === 'wind' || ca < 0.05);
    const hand = (x, y, ang, punch) => {
      if (gaunt) { g.save(); g.translate(x, y); g.rotate(ang); weapon(g, 'gauntlets', B.accent, false); g.restore(); } else handShape(g, B.hand[0], x, y, (punch ? 12 : 9) * k, B.hand[1], punch ? ang : 0);
    };
    const front = () => {
      if (p.wpn && !gaunt) {
        g.save(); g.translate(hx, hy); g.rotate(pose.ang);
        // chains stretch out to the hitbox while swinging
        const stretch = p.wpn === 'chain' && ap && ap.ph === 'hit' && ap.m.hits.length ? 1 + 0.55 * Math.sin(Math.min(1, ap.k) * Math.PI) : 1;
        const big = ap && ap.m.sig ? 1.18 : 1; g.scale(big, big);
        weapon(g, p.wpn, B.accent, false, stretch); g.restore();
      }
      hand(hx, hy, pose.ang, ap && !p.wpn && ap.ph === 'hit');
      // charge mark while a signature winds up, out at the end of the weapon
      if (ap && ap.m.sig && ap.ph === 'wind') {
        const r = 5 + 9 * ap.k, gx = hx + ca * (TIP[p.wpn] || 14), gy = hy + sa * (TIP[p.wpn] || 14);
        for (let i = 0; i < 4; i++) { g.save(); g.translate(gx, gy); g.rotate(i / 4 * TAU + t * 0.01); cut(g, r, r, [[0.8, -0.22], [1.9, 0], [0.8, 0.22]], i % 2 ? DARK : B.accent); g.restore(); }
      }
    };
    const bx = -w * 0.66 - (gaunt ? 16 : 0) - (ap && ap.ph === 'hit' ? 7 : 0), by = h * 0.18 + Math.sin(t * 0.005 + p.i) * 2;
    hand(bx, by, gaunt ? 0.2 : 0, false);
    if (behind) front();
    if (!B.noFeet) for (const [x, y] of feet(p, c)) { g.beginPath(); g.ellipse(x, y, w * 0.17, h * 0.085, 0, Math.PI, TAU); fill(g, DARK); }
    B.body(g, p, c, o);
    if (!behind) front();
    MONO = keep;
    const tipLen = TIP[p.wpn] || 14;
    return [hx + ca * tipLen, hy + sa * tipLen]; // where the weapon ends, for its trail
  }
  // the fighter's mark for cards and the HUD: its own shape in its own colour, centred on (x, y)
  function emblem(g, cid, x, y, size) {
    const c = CHARS[cid], B = BODIES[cid], k = size / Math.max(c.w * 1.5, c.h * 1.15);
    const p = { cid, i: 0, act: 'idle', af: 0, ground: 0, vx: 0, vy: 0, x: 0, wpn: '' };
    g.save(); g.translate(x, y + c.h * 0.06 * k); g.scale(k, k);
    const keep = api.glide; api.glide = 0;
    B.body(g, p, c, Object.assign({ w: c.w, h: c.h, t: 0, mood: 0, blink: false }, posture(p, null, c, 0)));
    api.glide = keep; g.restore();
  }

  // ---------- attack effects, in world space, filling the real hitbox ----------
  // cx,cy center, rx,ry half sizes, col fighter color, d facing, k 0..1 progress, t time
  const FX = {
    rock(g, cx, cy, rx, ry, col, d, k, t) {
      oval(g, cx, cy, rx, ry, hexA(col, 0.28));
      const n = Math.max(4, Math.round(rx / 18));
      for (let i = 0; i < n; i++) { const x = cx - rx + (i + 0.5) * 2 * rx / n, hh = ry * (0.7 + 0.5 * ((i * 7) % 3) / 2) * (1 - k * 0.4), y = cy + ry;
        poly(g, [x - rx / n, y, x - rx / n * 0.3, y - hh * 1.3, x + rx / n * 0.2, y - hh * 1.7, x + rx / n, y], i % 2 ? '#9a7a63' : '#c4a283'); }
    },
    ribbon(g, cx, cy, rx, ry, col, d, k, t) {
      for (let i = 0; i < 3; i++) { g.strokeStyle = [col, '#ffd35c', '#fff'][i]; g.lineWidth = 9 - i * 3; g.lineCap = 'round';
        g.beginPath(); g.ellipse(cx, cy + i * 3, Math.max(4, rx - i * 9), Math.max(3, ry - i * 7), Math.sin(k * 3 + i) * 0.12 * d, k * 5 + i, k * 5 + i + 4.2); g.stroke(); }
    },
    wind(g, cx, cy, rx, ry, col, d, k, t) {
      oval(g, cx, cy, rx, ry, hexA(col, 0.18));
      for (let i = 0; i < 5; i++) { g.strokeStyle = i % 2 ? '#ffffff' : col; g.lineWidth = 4; g.lineCap = 'round'; const a = t * 0.02 + i * 1.3, s = 0.35 + i * 0.16;
        g.beginPath(); g.ellipse(cx, cy + (i - 2) * ry * 0.22, rx * s, ry * s * 0.55, 0, a, a + 3.4); g.stroke(); }
    },
    fire(g, cx, cy, rx, ry, col, d, k, t) {
      oval(g, cx, cy, rx * 0.95, ry * 0.95, hexA(col, 0.45));
      for (let i = 0; i < 11; i++) { const a = i / 11 * TAU + k, j = 1.05 + 0.3 * Math.sin(t * 0.03 + i * 2);
        poly(g, [cx + Math.cos(a - 0.22) * rx * 0.62, cy + Math.sin(a - 0.22) * ry * 0.62, cx + Math.cos(a) * rx * j, cy + Math.sin(a) * ry * j - 8, cx + Math.cos(a + 0.22) * rx * 0.62, cy + Math.sin(a + 0.22) * ry * 0.62], i % 2 ? '#ffb52e' : col); }
      oval(g, cx, cy, rx * 0.45, ry * 0.45, 'rgba(255,240,170,.9)');
    },
    water(g, cx, cy, rx, ry, col, d, k, t) {
      oval(g, cx, cy, rx, ry, hexA(col, 0.4));
      for (let j = 0; j < 3; j++) { const pts = []; for (let i = 0; i <= 12; i++) pts.push(cx - rx + i * rx / 6, cy + (j - 1) * ry * 0.48 + Math.sin(i * 1.4 + t * 0.02 + j * 2) * Math.min(12, ry * 0.2)); line(g, pts, j === 1 ? '#fff' : '#9fd8ff', 4); }
      for (let i = 0; i < 6; i++) { const a = i * 1.7 + t * 0.008; disc(g, cx + Math.cos(a) * rx * 0.8, cy + Math.sin(a * 1.3) * ry * 0.85, 4 + (i % 3), 'rgba(230,248,255,.85)'); }
    },
    bolt(g, cx, cy, rx, ry, col, d, k, t) {
      oval(g, cx, cy, rx, ry, hexA(col, 0.2));
      const tall = ry > rx;
      for (let j = 0; j < 3; j++) { const pts = []; for (let i = 0; i <= 8; i++) { const u = i / 8 * 2 - 1, n = Math.sin(i * 12.9 + j * 7 + Math.floor(t / 45) * 3.1) * (i && i < 8 ? 1 : 0.1);
        pts.push(tall ? cx + n * rx * 0.7 : cx + u * rx, tall ? cy + u * ry : cy + n * ry * 0.8); } line(g, pts, j === 0 ? col : '#fffbe0', j === 0 ? 9 : 3); }
    },
    vine(g, cx, cy, rx, ry, col, d, k, t) {
      const tall = ry > rx * 0.8;
      const n = tall ? 3 : 2;
      for (let j = 0; j < n; j++) {
        const pts = [];
        for (let i = 0; i <= 8; i++) { const u = i / 8; const w = Math.sin(u * 6 + j * 2.1) * (1 - u) ;
          pts.push(tall ? cx + (j - 1) * rx * 0.5 + w * rx * 0.45 : cx - rx * d + u * 2 * rx * d, tall ? cy + ry - u * 2 * ry : cy + (j - 0.5) * ry * 0.8 + Math.sin(u * 9 + j * 3) * ry * 0.4); }
        line(g, pts, j % 2 ? '#3f7a24' : col, 9 - j * 2);
        for (let i = 1; i < 8; i += 2) { const x = pts[i * 2], y = pts[i * 2 + 1], s = i % 4 === 1 ? 1 : -1; poly(g, [x, y - 4, x + s * 15, y - 9, x, y + 4], '#e8f5c8'); }
        disc(g, pts[16], pts[17], 6, '#e0457b');
      }
    },
    dust(g, cx, cy, rx, ry, col, d, k, t) {
      oval(g, cx, cy, rx, ry, hexA(col, 0.3));
      for (let i = 0; i < 14; i++) { const a = i * 2.4 + t * 0.006, r = 0.35 + (i % 5) * 0.16, x = cx + Math.cos(a) * rx * r, y = cy + Math.sin(a) * ry * r, s = 4 + (i % 3) * 3;
        poly(g, [x, y - s * 1.7, x + s * 0.45, y - s * 0.45, x + s * 1.7, y, x + s * 0.45, y + s * 0.45, x, y + s * 1.7, x - s * 0.45, y + s * 0.45, x - s * 1.7, y, x - s * 0.45, y - s * 0.45], i % 3 ? '#efe4ff' : '#ffe9a8'); }
    },
    steel(g, cx, cy, rx, ry, col, d, k, t) {
      for (let i = 0; i < 2; i++) {
        g.fillStyle = i ? 'rgba(255,255,255,.9)' : hexA('#2b3550', 0.75); g.beginPath();
        const a = -1.6 + k * 2 + i * 0.25, s = 1 - i * 0.18;
        g.save(); g.translate(cx, cy); g.scale(d * rx, ry); g.arc(0, 0, 1.08 * s, a - 1.1, a + 1.3); g.arc(-0.25, 0.05, 0.8 * s, a + 1.1, a - 0.9, true); g.restore(); g.fill();
      }
      line(g, [cx - rx * 0.7 * d, cy + ry * 0.7, cx + rx * 0.7 * d, cy - ry * 0.7], '#ff5d73', 3);
    },
    gear(g, cx, cy, rx, ry, col, d, k, t) {
      oval(g, cx, cy, rx, ry, hexA(col, 0.3));
      const r = Math.min(rx, ry) * 0.85;
      g.save(); g.translate(cx, cy); g.scale(rx / Math.max(1, Math.min(rx, ry)), ry / Math.max(1, Math.min(rx, ry))); g.rotate(t * 0.014 * d);
      for (let i = 0; i < 9; i++) { g.rotate(TAU / 9); g.fillStyle = i % 2 ? '#ffd35c' : col; g.fillRect(-r * 0.14, -r * 1.12, r * 0.28, r * 0.36); }
      g.strokeStyle = '#fff'; g.lineWidth = 3; g.beginPath(); g.arc(0, 0, r * 0.72, 0, TAU); g.stroke(); g.restore();
    }
  };

  // drawn before the body for light attacks, after it for signatures
  function drawAttack(g, p, t) {
    const ap = attackPhase(p); if (!ap || ap.ph !== 'hit') return;
    const c = CHARS[p.cid];
    for (const hit of U.hitboxes(p)) {
      const b = hit.box, cx = (b[0] + b[2]) / 2, cy = (b[1] + b[3]) / 2, rx = (b[2] - b[0]) / 2, ry = (b[3] - b[1]) / 2;
      g.save();
      if (ap.m.sig) {
        if (rx > 200) { // beam
          for (const [h, col] of [[ry * 2.2, hexA(c.color, 0.45)], [ry, c.color], [ry * 0.4, '#fff']]) { g.fillStyle = col; g.fillRect(b[0], cy - h / 2, b[2] - b[0], h); }
          FX[ap.m.fx](g, cx, cy, rx, ry * 1.6, c.color, p.face, ap.k, t);
        } else {
          g.globalAlpha *= 0.94;
          FX[ap.m.fx](g, cx, cy, rx, ry, c.color, p.face, ap.k, t);
          if (hit.h.sweet) disc(g, cx + rx * 0.5 * p.face, cy, 9, '#fff');
          if (hit.h.pull) for (const s of [-1, 1]) line(g, [cx + s * rx, cy - 14, cx + s * (rx - 22), cy, cx + s * rx, cy + 14], '#fff', 4);
        }
      } else {
        const a = -Math.PI * 0.8 - hit.h.ang * Math.PI / 180 * p.face * 0.3, len = Math.PI * 1.25 * (0.3 + ap.k * 0.7);
        g.fillStyle = hexA(BODIES[p.cid].accent, 0.7); g.beginPath();
        g.ellipse(cx, cy, rx, ry, 0, a, a + len); g.ellipse(cx - Math.cos(a + len / 2) * rx * 0.14, cy - Math.sin(a + len / 2) * ry * 0.14, rx * 0.74, ry * 0.74, 0, a + len, a, true); g.closePath(); g.fill();
      }
      g.restore();
    }
  }

  // ---------- projectiles ----------
  function drawShot(g, sh, view, t) {
    const d = U.shotDef(sh); if (!d) return;
    const own = view.p[sh.o], c = CHARS[own.cid], col = c.color;
    const b = U.shotBox(sh), cx = (b[0] + b[2]) / 2, cy = (b[1] + b[3]) / 2, rx = (b[2] - b[0]) / 2, ry = (b[3] - b[1]) / 2;
    const ang = Math.atan2(sh.vy, sh.vx), spin = sh.t * 0.3 * sh.dir, m = MOVES[U.MOVE_IDS[sh.m]];
    g.save();
    if (sh.ph) { FX[m.fx](g, cx, cy, rx, ry, col, sh.dir, sh.t / d.boom.t, t); g.restore(); return; }
    if (d.leash && !own.respawn) line(g, [own.x + own.face * 20, own.y - CHARS[own.cid].h * 0.55, cx, cy], '#c9d2dc', d.kind === 'harpoon' ? 3 : 5);
    const at = (fn) => { g.translate(cx, cy); fn(); };
    switch (d.kind) {
      case 'arrow': case 'thorn': case 'javelin': at(() => {
        g.rotate(ang);
        const L = d.kind === 'javelin' ? 76 : d.kind === 'thorn' ? 30 : 46;
        if (d.kind === 'javelin') { oval(g, -10, 0, L * 0.8, 10, hexA(col, 0.4)); }
        line(g, [-L / 2, 0, L / 2, 0], d.kind === 'thorn' ? '#3f7a24' : d.kind === 'javelin' ? '#d9fffa' : '#8a5a30', d.kind === 'javelin' ? 6 : 4);
        poly(g, [L / 2 - 4, -7, L / 2 + 14, 0, L / 2 - 4, 7], d.kind === 'thorn' ? '#e8f5c8' : '#fff');
        poly(g, [-L / 2 - 8, -8, -L / 2 + 6, 0, -L / 2 - 8, 8, -L / 2, 0], col);
      }); break;
      case 'rock': at(() => { g.rotate(spin); poly(g, [-rx, -ry * 0.2, -rx * 0.4, -ry, rx * 0.6, -ry * 0.8, rx, ry * 0.2, rx * 0.3, ry, -rx * 0.7, ry * 0.7], '#9a7a63'); poly(g, [-rx * 0.5, -ry * 0.4, 0, -ry * 0.8, rx * 0.4, -ry * 0.4, 0, -ry * 0.1], '#c4a283'); }); break;
      case 'wave': case 'breaker': {
        const water = d.kind === 'breaker', y = b[3];
        poly(g, [cx - rx, y, cx - rx * 0.4 * sh.dir, cy - ry * 0.2, cx + rx * 0.5 * sh.dir, b[1], cx + rx * 1.05 * sh.dir, cy - ry * 0.1, cx + rx * 0.6 * sh.dir, cy, cx + rx, y], water ? col : '#9a7a63');
        line(g, [cx - rx * 0.3 * sh.dir, cy - ry * 0.25, cx + rx * 0.5 * sh.dir, b[1] + 4, cx + rx * 0.95 * sh.dir, cy - ry * 0.1], water ? '#fff' : col, 5);
        if (water) for (let i = 0; i < 4; i++) disc(g, cx - (i * 14 - 10) * sh.dir, b[1] + 8 + Math.sin(t * 0.03 + i) * 7, 4, '#dff3ff');
        break; }
      case 'twister': for (let i = 0; i < 6; i++) { const u = i / 5; g.strokeStyle = i % 2 ? '#fff' : col; g.lineWidth = 5; g.beginPath(); g.ellipse(cx + Math.sin(t * 0.02 + i) * 7, b[3] - u * ry * 2, rx * (0.3 + u * 0.75), 8 + u * 5, 0, t * 0.03 + i, t * 0.03 + i + 4.6); g.stroke(); } break;
      case 'fireball': FX.fire(g, cx, cy, rx, ry, col, sh.dir, 0, t); break;
      case 'harpoon': at(() => { g.rotate(Math.atan2(sh.vy, sh.vx * sh.dir > 0 ? sh.vx : sh.dir)); poly(g, [-18, -5, 8, -5, 8, -13, 28, 0, 8, 13, 8, 5, -18, 5], '#c9d2dc'); disc(g, -18, 0, 7, col); }); break;
      case 'mine': at(() => { const armed = sh.t >= d.arm; disc(g, 0, 0, 13, '#33201c'); for (let i = 0; i < 6; i++) { const a = i / 6 * TAU; line(g, [Math.cos(a) * 11, Math.sin(a) * 11, Math.cos(a) * 18, Math.sin(a) * 18], '#33201c', 4); } disc(g, 0, 0, 6, armed && Math.sin(t * 0.02) > 0 ? '#fff1a8' : col); }); break;
      case 'bubble': { g.fillStyle = hexA(col, 0.25); g.beginPath(); g.arc(cx, cy, rx, 0, TAU); g.fill(); g.strokeStyle = '#dff3ff'; g.lineWidth = 4; g.stroke(); disc(g, cx - rx * 0.35, cy - ry * 0.4, 8, 'rgba(255,255,255,.85)'); break; }
      case 'orb': disc(g, cx, cy, rx * 1.2 + Math.sin(t * 0.02) * 3, hexA(col, 0.3)); disc(g, cx, cy, rx * 0.65, col); disc(g, cx, cy, rx * 0.3, '#fff'); FX.bolt(g, cx, cy, rx, ry * 0.6, col, 1, 0, t); break;
      case 'spark': FX.bolt(g, cx, cy, rx, ry, col, sh.dir, 0, t); break;
      case 'moon': disc(g, cx, cy, rx * 1.25, 'rgba(255,233,168,.25)'); disc(g, cx, cy, rx, '#ffe9a8'); disc(g, cx - 9, cy - 6, 9, '#e8c977'); disc(g, cx + 11, cy + 10, 6, '#e8c977'); break;
      case 'crescent': at(() => { g.rotate(spin * 1.4); g.fillStyle = '#efe4ff'; g.beginPath(); g.arc(0, 0, rx, -2.2, 2.2); g.arc(-rx * 0.45, 0, rx * 0.78, 1.75, -1.75, true); g.fill(); line(g, [rx * 0.8, -6, rx * 0.8, 6], col, 5); }); break;
      case 'cloud': g.globalAlpha = Math.min(1, (d.life - sh.t) / 20); for (let i = 0; i < 7; i++) { const a = i * 0.9 + t * 0.002; disc(g, cx + Math.cos(a) * rx * 0.6, cy + Math.sin(a * 2) * ry * 0.35, ry * 0.55, hexA(col, 0.3)); } FX.dust(g, cx, cy, rx, ry, col, 1, 0, t); break;
      case 'feather': at(() => { g.rotate(ang); oval(g, 0, 0, 17, 6, '#1d2436'); line(g, [-20, 0, 16, 0], '#aab6cc', 2); }); break;
      case 'crow': at(() => { g.scale(sh.vx < 0 ? -1 : 1, 1); g.rotate(0.5); const f = Math.sin(t * 0.035 + sh.id) * 17; oval(g, 0, 0, 20, 10, '#1d2436'); disc(g, 16, -5, 8, '#1d2436'); poly(g, [22, -7, 33, -3, 22, -1], '#ffb13d'); poly(g, [-6, -4, -16, -18 - f, 10, -4], '#3a4560'); disc(g, 18, -7, 2, '#ff5d73'); }); break;
      case 'anchor': at(() => { g.scale(1.25, 1.25); line(g, [0, -30, 0, 26], '#54627a', 10); line(g, [-17, -16, 17, -16], '#54627a', 8); g.strokeStyle = '#54627a'; g.lineWidth = 10; g.beginPath(); g.arc(0, 4, 27, 0.25, Math.PI - 0.25); g.stroke(); poly(g, [-34, 16, -22, 2, -17, 20], '#8d97a6'); poly(g, [34, 16, 22, 2, 17, 20], '#8d97a6'); g.strokeStyle = col; g.lineWidth = 4; g.beginPath(); g.arc(0, -36, 7, 0, TAU); g.stroke(); }); break;
      case 'anvil': at(() => { g.rotate(spin * 0.6); poly(g, [-rx, -ry, rx, -ry, rx * 0.7, -ry * 0.25, rx * 0.3, 0, rx * 0.6, ry, -rx * 0.6, ry, -rx * 0.3, 0, -rx * 0.8, -ry * 0.3], '#54627a'); g.fillStyle = col; g.fillRect(-rx * 0.85, -ry * 0.95, rx * 1.7, 7); }); break;
      case 'rocket': at(() => { g.rotate(ang + Math.PI / 2); box(g, -10, -18, 20, 36, 7, col); poly(g, [-10, -14, 0, -32, 10, -14], '#ffd35c'); poly(g, [-10, 6, -19, 22, -8, 18], '#7b2f52'); poly(g, [10, 6, 19, 22, 8, 18], '#7b2f52'); poly(g, [-7, 19, 0, 34 + Math.sin(t * 0.05) * 9, 7, 19], '#ffb52e'); }); break;
      case 'critter': at(() => { g.scale(sh.dir, 1); box(g, -18, -12, 36, 24, 11, '#d9a93e'); disc(g, 13, -7, 7, '#bff2ff'); disc(g, 14, -7, 3, '#20303c'); g.save(); g.translate(-12, -16); g.rotate(t * 0.01); line(g, [-9, 0, 9, 0], col, 6); g.restore(); line(g, [-12, -10, -12, -14], '#8a6038', 4); const s = Math.sin(sh.t * 0.6) * 5; line(g, [-9, 11, -9 - s, 17], '#5a3a26', 5); line(g, [9, 11, 9 + s, 17], '#5a3a26', 5); }); break;
      case 'seed': at(() => { const armed = sh.t >= d.arm; oval(g, 0, 0, 10, 14, '#8a5c34', 0.3); line(g, [0, -10, armed ? 9 : 3, armed ? -24 : -15], col, 4); if (armed) oval(g, 12, -24, 8, 4, col, -0.5); }); break;
      default: disc(g, cx, cy, rx, col);
    }
    g.restore();
  }

  // ---------- a weapon waiting on the stage, or flying ----------
  function drawItem(g, it, t) {
    g.save();
    if (it.st === 'thrown') {
      g.translate(it.x, it.y); g.rotate(t * 0.03 * (it.vx < 0 ? -1 : 1));
      line(g, [-24, 0, 24, 0], DARK, 7); line(g, [0, -16, 0, 16], '#eda900', 7); poly(g, [20, -9, 34, 0, 20, 9], DARK);
    } else {
      const y = it.y - 6 + (it.st === 'rest' ? Math.sin(t * 0.005 + it.id) * 4 : 0);
      if (it.st === 'fall' && it.y < -200) line(g, [it.x, y - 90, it.x, y - 30], 'rgba(237,169,0,.5)', 8);
      poly(g, [it.x, y - 30, it.x + 25, y, it.x, y + 30, it.x - 25, y], 'rgba(237,169,0,.35)');
      poly(g, [it.x, y - 21, it.x + 17, y, it.x, y + 21, it.x - 17, y], DARK);
      poly(g, [it.x - 9, y + 6, it.x + 6, y - 11, it.x + 9, y - 8, it.x - 6, y + 9], LIGHT);
      poly(g, [it.x - 10, y - 2, it.x + 2, y + 10, it.x - 1, y + 13, it.x - 13, y + 1], '#eda900');
    }
    g.restore();
  }

  Object.assign(api, { drawBody, drawAttack, drawShot, drawItem, weapon, emblem, attackPhase, hexA });
  G.UDA = api;
})(typeof window !== 'undefined' ? window : globalThis);
