/* How fighters, weapons, signature effects and projectiles look. Drawing only, it never changes the match. */
(function (G) {
  'use strict';
  const U = G.UD;
  const { CHARS, MOVES } = U;
  const TAU = Math.PI * 2;
  const api = { glide: 0, silhouette: null };

  function hexA(hex, a) { const n = parseInt(hex.slice(1), 16); return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`; }
  // ---------- one line for everyone ----------
  // Each fighter is one clean shape with line detail and one idea that shows in how it moves.
  // Everything is drawn with the same pen: a line whose width swells and tapers. Wisp alone is painted with a brush.
  const INK = '#171b2e', PALE = '#fbfcfd';
  let MONO = null; // set while drawing a flash or a silhouette
  const paint = col => MONO || col;
  const lerp = (a, b, k) => a + (b - a) * k, clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const ease = k => k * k * (3 - 2 * k);
  const S = (...a) => a; // one curve segment: [c1x, c1y, c2x, c2y, x, y]

  // a curve is a start point followed by cubic segments
  function sample(path, n) {
    const out = [path[0]]; let [x, y] = path[0];
    for (let i = 1; i < path.length; i++) {
      const s = path[i], len = Math.hypot(s[0] - x, s[1] - y) + Math.hypot(s[2] - s[0], s[3] - s[1]) + Math.hypot(s[4] - s[2], s[5] - s[3]);
      const steps = clamp(Math.ceil(len / (n || 5)), 5, 40);
      for (let k = 1; k <= steps; k++) { const t = k / steps, m = 1 - t;
        out.push([m * m * m * x + 3 * m * m * t * s[0] + 3 * m * t * t * s[2] + t * t * t * s[4], m * m * m * y + 3 * m * m * t * s[1] + 3 * m * t * t * s[3] + t * t * t * s[5]]); }
      x = s[4]; y = s[5];
    }
    return out;
  }
  const isPath = p => p.length > 1 && p[1].length === 6;
  const lengths = pts => { const d = [0]; for (let i = 1; i < pts.length; i++) d.push(d[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])); return d; };
  // weight: [position 0..1, width]. from/to draw only part of the line, so a stroke can draw itself
  const widthAt = (weight, u) => { let i = 0; while (i < weight.length - 2 && u > weight[i + 1][0]) i++; const a = weight[i], b = weight[i + 1]; return lerp(a[1], b[1], ease(clamp((u - a[0]) / (b[0] - a[0] || 1), 0, 1))); };
  // overlapping discs filled once, so there are no seams, corners or joints
  function pen(g, path, col, weight, from = 0, to = 1) {
    const pts = isPath(path) ? sample(path) : path, d = lengths(pts), L = d[d.length - 1] || 1;
    g.beginPath();
    for (let i = 1; i < pts.length; i++) {
      const seg = d[i] - d[i - 1];
      for (let at = 0; at < seg;) { const t = at / seg, u = (d[i - 1] + at) / L, r = widthAt(weight, u) / 2; at += clamp(r * 0.4, 0.5, 2.6);
        if (u < from || u > to || r <= 0.15) continue;
        const x = lerp(pts[i - 1][0], pts[i][0], t), y = lerp(pts[i - 1][1], pts[i][1], t); g.moveTo(x + r, y); g.arc(x, y, r, 0, TAU); }
    }
    g.fillStyle = paint(col); g.fill();
  }
  function fill(g, col) { g.closePath(); g.fillStyle = paint(col); g.fill(); }
  function shape(g, path, col) { const p = isPath(path) ? sample(path, 4) : path; g.beginPath(); p.forEach((v, i) => i ? g.lineTo(v[0], v[1]) : g.moveTo(v[0], v[1])); fill(g, col); return p; }
  const dot = (g, x, y, r, col) => { g.beginPath(); g.arc(x, y, Math.max(0.4, r), 0, TAU); fill(g, col); };
  // a shape with its ink edge laid on the same path, heavier where it turns under
  const inked = (g, path, col, w) => { const p = shape(g, path, col); pen(g, p.concat([p[0]]), INK, [[0, w * 0.55], [0.35, w * 0.8], [0.7, w * 1.25], [1, w * 0.55]]); return p; };
  // paths are written in percent of the fighter's box
  const fit = (path, w, h) => path.map(s => s.map((v, i) => v * (i % 2 ? h : w) / 100));
  const morph = (a, b, k) => a.map((s, i) => s.map((v, j) => lerp(v, b[i][j], k)));

  // one eye style: a single lidded stroke. It narrows and slants to strike; a hit turns it into a chevron
  function eyeLine(g, x, y, len, tilt, o, col, w) {
    if (o.quiet) return;
    if (o.mood === 2) return pen(g, [[x - len / 2, y - 3], S(x, y - 1, x, y, x + len / 4, y), S(x, y, x, y + 1, x - len / 2, y + 3)], col, [[0, 1], [0.5, w * 0.8], [1, 1]]);
    const h = o.blink ? 0.8 : o.mood === 1 ? w * 0.65 : w, k = o.mood === 1 ? tilt * 1.8 : tilt;
    pen(g, [[x - len / 2, y - k], S(x - len / 6, y + h * 0.2, x + len / 6, y + h * 0.2, x + len / 2, y + k)], col, [[0, 0.8], [0.55, h], [1, 1]]);
  }
  const eyes = (g, x, y, gap, o, col, len = 9, w = 5) => { eyeLine(g, x - gap, y, len * 0.9, 1.6, o, col, w * 0.9); eyeLine(g, x + gap, y, len, -1.6, o, col, w); };
  // ---------- weapons, drawn pointing along +x from the grip, with the same pen: ink plus the fighter's colour ----------
  function weapon(g, type, accent, flash, stretch) {
    const a = flash ? PALE : accent, d = flash ? PALE : INK;
    if (type === 'sword') {
      pen(g, [[-13, 0], [8, 0]], d, [[0, 5], [1, 7]]); pen(g, [[9, -11], S(13, -4, 13, 4, 9, 11)], a, [[0, 1.5], [0.5, 7.5], [1, 1.5]]);
      pen(g, [[13, 1], S(34, -4, 58, -6, 84, -2)], d, [[0, 8], [0.3, 12], [0.75, 8], [1, 0.6]]); pen(g, [[18, -1], S(36, -4, 52, -5, 68, -4)], a, [[0, 0.4], [0.5, 2.6], [1, 0.4]]);
    } else if (type === 'maul') {
      pen(g, [[-16, 0], [46, 0]], d, [[0, 5], [1, 7]]);
      const head = shape(g, [[42, -20], S(54, -30, 72, -28, 78, -18), S(83, -6, 83, 8, 77, 20), S(68, 30, 52, 28, 42, 21), S(47, 8, 47, -8, 42, -20)], a);
      pen(g, head.concat([head[0]]), d, [[0, 2], [0.5, 5], [1, 2]]); pen(g, [[52, -18], S(62, -6, 58, 6, 66, 18)], d, [[0, 0.5], [0.5, 3], [1, 0.5]]);
    } else if (type === 'spear') {
      pen(g, [[-36, 0], S(0, 0, 40, -1, 78, 0)], d, [[0, 1.5], [0.2, 5], [1, 5.5]]); pen(g, [[72, 0], S(82, -2, 94, -1, 110, 0)], a, [[0, 3], [0.3, 19], [1, 0.4]]);
      pen(g, [[-36, 0], [-44, -8]], a, [[0, 5], [1, 0.5]]); pen(g, [[-36, 0], [-44, 8]], a, [[0, 5], [1, 0.5]]);
    } else if (type === 'bow') {
      pen(g, [[6, -36], S(38, -20, 38, 20, 6, 36)], a, [[0, 1], [0.5, 11], [1, 1]]); pen(g, [[6, -36], [6, 36]], d, [[0, 2], [1, 2]]);
      pen(g, [[2, 0], [52, 0]], d, [[0, 2], [0.85, 3.6], [1, 2]]); pen(g, [[46, 0], [58, 0]], d, [[0, 12], [1, 0.4]]);
    } else if (type === 'gauntlets') {
      const fist = shape(g, [[-10, -14], S(4, -22, 22, -16, 25, -4), S(27, 10, 16, 18, -2, 17), S(-12, 14, -15, -6, -10, -14)], a);
      pen(g, fist.concat([fist[0]]), d, [[0, 2.5], [0.5, 5], [1, 2.5]]); pen(g, [[12, -13], S(17, -5, 17, 4, 12, 12)], d, [[0, 0.5], [0.5, 3.5], [1, 0.5]]);
    } else if (type === 'chain') { // swinging it pays out more chain; the head keeps its shape
      const reach = 70 * (stretch || 1), n = Math.round(reach / 13) - 1;
      for (let i = 0; i < n; i++) { const x = 10 + i * (reach - 28) / Math.max(1, n - 1); pen(g, i % 2 ? [[x - 5, 0], [x + 5, 0]] : [[x, -3], [x, 3]], d, [[0, 3.5], [0.5, 5], [1, 3.5]]); }
      for (const [x, y] of [[24, 0], [-14, 0], [0, -20], [0, 20]]) pen(g, [[reach, 0], [reach + x, y]], a, [[0, 14], [1, 0.5]]);
      dot(g, reach, 0, 5.5, d);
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

  // ---------- the ten fighters ----------
  // All in a box c.w by c.h around (0,0), facing +x.
  // o: open 0..1 (spread or uncoiled), sp spring (-0.5 gathered, 1 flung), speed 0..1, rise -1..1, mood 0 calm 1 striking 2 hurt
  // arm: where it leaves the body (percent), its colour and its width at shoulder and grip. It always joins the shape.
  const rookShut = [[60, -24], [6, -51], [-12, -48], [-24, -40], [-32, -28], [-37, -14], [-40, 2], [-42, 18], [-70, 47], [-4, 43], [30, -2]];
  const rookOpen = [[60, -24], [6, -51], [-60, -66], [-22, -34], [-84, -30], [-28, -8], [-86, 12], [-30, 20], [-68, 54], [-4, 43], [30, -2]];
  const rookBend = [[-6, -16], [-6, -4], [-3, -2], [-3, -1], [-2, -1], [-2, 0], [-2, 0], [-3, 8], [2, 6], [12, 2], [-10, -2]];
  // closed, every back segment leaves along the line through its neighbours, so the back is one long curve
  function rookOutline(anchors, featherK) {
    const path = [anchors[0]];
    for (let i = 0; i < anchors.length; i++) {
      const a = anchors[i], b = anchors[(i + 1) % anchors.length], n = rookBend[i], f = i >= 1 && i <= 7 ? featherK * (i % 2 ? -9 : 7) : 0;
      let seg = [a[0] + (b[0] - a[0]) / 3 + n[0], a[1] + (b[1] - a[1]) / 3 + n[1] + f, a[0] + (b[0] - a[0]) * 2 / 3 + n[0], a[1] + (b[1] - a[1]) * 2 / 3 + n[1] + f];
      if (i >= 1 && i <= 6) { const z = anchors[i - 1], d = anchors[i + 2], s = clamp(1 - (featherK - 0.16) * 3, 0, 1); seg = seg.map((v, j) => lerp(v, [a[0] + (b[0] - z[0]) / 6, a[1] + (b[1] - z[1]) / 6, b[0] - (d[0] - a[0]) / 6, b[1] - (d[1] - a[1]) / 6][j], s)); }
      path.push([...seg, b[0], b[1]]);
    }
    const c = anchors[1]; path[1][2] = 2 * c[0] - path[2][0]; path[1][3] = 2 * c[1] - path[2][1]; // no notch at the crown
    return path;
  }

  const BODIES = {
    // Gravel: one boulder with one crack. It rocks as it walks, and splits open to hit
    gravel: { accent: '#c8643b', arm: [22, 24, '#9a4a2c', 20, 13], hy: 0.28,
      body(g, p, c, o) { const { w, h } = o, gap = Math.max(0, o.open - 0.15) * 15, rock = p.ground >= 0 ? Math.sin(p.x / 22) * 0.1 * o.speed : 0;
        const crack = [[-2, -50], [9, -30], [-7, -10], [6, 10], [-8, 30], [0, 50]];
        const half = side => crack.concat(side < 0 ? [[-36, 50], [-56, 24], [-48, -18], [-26, -44]] : [[34, 50], [52, 26], [54, -14], [28, -44]]);
        g.save(); g.translate(0, h * 0.5); g.rotate(rock); g.translate(0, -h * 0.5);
        if (gap > 0.5) shape(g, fit([[0, -42], [gap + 7, -8], [gap + 5, 28], [0, 46], [-gap - 5, 20], [-gap - 7, -16]], w, h), '#ffd9a0');
        for (const s of [-1, 1]) {
          g.save(); g.translate(s * gap * w / 100, -gap * h / 260); g.rotate(s * gap * 0.012);
          const pts = fit(half(s), w, h); shape(g, pts, '#c8643b');
          if (s < 0) shape(g, fit([[-56, 24], [-24, 20], [-8, 30], [0, 50], [-36, 50]], w, h), '#9a4a2c');
          pen(g, pts.concat([pts[0]]), INK, [[0, 3], [0.3, 5.5], [0.6, 2.5], [0.85, 5], [1, 3]]);
          if (s > 0) eyes(g, w * 0.22, -h * 0.2, w * 0.13, o, INK, 11, 6.5);
          g.restore();
        }
        pen(g, fit([[-40, -12], [-24, -4], [-28, 8]], w, h), INK, [[0, 0.5], [0.4, 3], [1, 0.5]]);
        g.restore(); } },
    // Juno: a crescent. Its horns draw together to wind up and fly apart to strike
    juno: { accent: '#e8336d', arm: [30, 24, '#e8336d', 12, 7],
      body(g, p, c, o) { const { w, h } = o, k = clamp(o.sp, -0.5, 1), back = -20 * k - 16 * o.speed, front = 14 * k, up = o.rise * 12;
        const path = fit([[-14 + back, -54 + up], S(-58 + back * 0.6, -32, -62, 26, -22, 44), S(10, 60, 48, 40, 50 + front, -30 - up), S(36 + front * 0.5, -2, 20, 6, 2, 4), S(-24, -2, -34 + back * 0.4, -24, -14 + back, -54 + up)], w * 1.18, h);
        inked(g, path, '#e8336d', 3.4);
        pen(g, fit([[-24 + back * 0.6, -30 + up], S(-46, -6, -40, 28, -8, 37)], w, h), '#7a1f4a', [[0, 0.5], [0.55, 6.5], [1, 0.5]]);
        eyes(g, -w * 0.13, h * 0.26, w * 0.13, o, PALE, 10, 6); } },
    // Wisp: one brush stroke, pressed at the head and lifted into a dry tail. The only calligraphy fighter
    wisp: { accent: '#0b8f80', arm: [20, 4, '#0b8f80', 11, 4], dx: 14, noFeet: true, noEdge: true,
      body(g, p, c, o) { const { w, h, t } = o, k = h / 76, wave = Math.sin(t * 0.007 + p.i) * 5, L = o.speed * 22 + Math.max(0, o.sp) * 16, up = o.rise * 24;
        const spine = sample([[25 * k, -34 * k], S(12 * k, -14 * k, -8 * k, (10 - o.speed * 8) * k, -34 * k, (22 - o.speed * 12) * k), S((-56 - L * 0.4) * k, (30 - o.speed * 12) * k, (-76 - L) * k, (32 + wave - o.speed * 14) * k, (-98 - L) * k, (24 + wave + up - o.speed * 16) * k)], 3);
        const d = lengths(spine), total = d[d.length - 1];
        const nor = spine.map((q, i) => { const a = spine[Math.max(0, i - 1)], b = spine[Math.min(spine.length - 1, i + 1)], x = b[0] - a[0], y = b[1] - a[1], l = Math.hypot(x, y) || 1; return [-y / l, x / l]; });
        const W = [[0, 30], [0.09, 40], [0.34, 27], [0.6, 15], [0.82, 8], [1, 2]];
        const along = (off, col, weight, from, to) => pen(g, spine.map((q, i) => { const s = widthAt(W, d[i] / total) * off * k; return [q[0] + nor[i][0] * s, q[1] + nor[i][1] * s]; }), col, weight, from, to);
        // the entry: the brush lands on a slant, leaving a flat cut across the top and a pressed heel
        shape(g, [[-2 * k, -40 * k], S(10 * k, -41 * k, 28 * k, -48 * k, 40 * k, -56 * k), S(39 * k, -46 * k, 44 * k, -34 * k, 38 * k, -24 * k), S(30 * k, -14 * k, 4 * k, -20 * k, -2 * k, -40 * k)], '#0b8f80');
        along(0, '#0b8f80', W.map(([u, v]) => [u, v * k * (u > 0.5 ? 0.55 : 1)]), 0, 0.7);
        // the bristles: they part toward the tail and each runs out at its own length
        [[-0.55, 0.16, 0.72, 4.6], [-0.33, 0.38, 0.98, 3.8], [-0.07, 0.55, 0.88, 5.4], [0.2, 0.4, 1, 3.6], [0.44, 0.22, 0.82, 5], [0.68, 0.32, 0.6, 2.8], [-0.78, 0.42, 0.58, 2.4]]
          .forEach(([off, a, b, wd]) => along(off * (1 + o.open * 0.4), '#0b8f80', [[0, wd * k], [a, wd * 1.2 * k], [b, 0.6 * k], [1, 0.4]], a - 0.18, b));
        // flying white: paper showing through where the brush ran dry
        if (!MONO) { along(0.16, PALE, [[0, 0], [0.32, 0.4], [0.5, 2.8 * k], [0.72, 0.6]], 0.3, 0.72); along(-0.2, PALE, [[0, 0], [0.42, 0.4], [0.6, 2 * k], [0.76, 0.4]], 0.4, 0.76); }
        eyeLine(g, 13 * k, -30 * k, 10, 1.8, o, PALE, 5.8); eyeLine(g, 29 * k, -33 * k, 10, -1.8, o, PALE, 5.8); } },
    // Cinder: one flame. It streams back when it runs and stands up tall to strike
    cinder: { accent: '#ff4d1f', arm: [26, 30, '#ff4d1f', 13, 7], hy: 0.3,
      body(g, p, c, o) { const { w, h, t } = o, f = Math.sin(t * 0.019) * 5, f2 = Math.sin(t * 0.027 + 2) * 5, back = o.speed * 40, up = 1 + clamp(o.sp, -0.45, 1) * 0.42;
        const path = fit([[-6, 50], S(-46, 48, -58, 14, -42, -8), S(-34, -20, -36 - back * 0.6, -32 * up, -52 - back + f, -50 * up), S(-26 - back * 0.5, -40 * up, -16, -32, -10, -22 * up),
          S(-12, -52 * up, 6 - back * 0.4, -62 * up, 4 - back * 0.8 + f2, -84 * up), S(20 - back * 0.3, -62 * up, 42, -42, 44, -10), S(52, 30, 28, 50, -6, 50)], w, h);
        inked(g, path, '#ff4d1f', 3.2);
        pen(g, fit([[-4, 42], S(-32, 32, -30, 2, -10, -6), S(6, -14, 8, -34 * up, -2 - back * 0.5 + f, -54 * up)], w, h), '#ffc233', [[0, 2], [0.3, 9], [1, 0.5]]);
        shape(g, fit([[-10, 0], S(0, -16, 28, -18, 44, -6), S(32, 14, 4, 16, -10, 0)], w, h), INK);
        eyes(g, w * 0.17, -h * 0.02, w * 0.11, o, '#ffc233', 9, 5.4); } },
    // Brine: one breaking wave. Its crest rolls forward and over to strike
    brine: { accent: '#1f5fd0', arm: [26, 32, '#1f5fd0', 22, 12], hy: 0.28,
      body(g, p, c, o) { const { w, h, t } = o, r = Math.sin(t * 0.006 + p.i) * 3, k = clamp(o.sp, -0.4, 1), cx = 52 + k * 20, cy = -12 + k * 22, top = -54 - k * 6 + r;
        const path = fit([[-54, 50], S(-54, 4, -40, -44 + r, 0, top), S(34, top - 8, cx + 10, -40, cx, cy), S(cx - 10, cy - 24, 24, -30, 12, -16), S(2, -2, 8, 14, 26, 22), S(42, 30, 48, 40, 52, 50), S(20, 50, -20, 50, -54, 50)], w, h);
        inked(g, path, '#1f5fd0', 4);
        pen(g, fit([[-40, 30], S(-40, -8, -18, -40 + r, 16, -42 + r), S(32, -43, cx - 10, -32, cx - 4, cy - 8)], w, h), PALE, [[0, 0.5], [0.6, 7], [1, 1]]);
        pen(g, fit([[-22, 44], S(-26, 26, -22, 6, -12, -8)], w, h), '#123a8a', [[0, 1], [0.5, 8], [1, 0.5]]);
        for (const [x, y, s] of [[cx + 8, cy - 2, 4.5], [cx + 2, cy + 12 + r, 3], [cx + 14, cy - 16 - r, 2.6]]) dot(g, x * w / 100, y * h / 100, s, '#1f5fd0');
        eyes(g, -w * 0.08, -h * 0.01, w * 0.11, o, PALE, 11, 6.5); } },
    // Volt: a hard-edged bolt. It never eases: it snaps from pose to pose
    volt: { accent: '#eda900', arm: [14, -2, '#eda900', 10, 8], bolt: true,
      body(g, p, c, o) { const { w, h } = o;
        g.save(); g.transform(1, 0, o.snap, 1, 0, 0);
        const pts = fit([[-10, -64], [66, -64], [26, -12], [62, -12], [-38, 50], [-8, 4], [-52, 4]], w, h);
        shape(g, pts, '#eda900'); pen(g, pts.concat([pts[0]]), INK, [[0, 3.4], [1, 3.4]]);
        shape(g, fit([[-24, -46], [60, -55], [40, -27], [-36, -19]], w, h), INK);
        pen(g, fit([[30, -16], [-2, 8], [6, 8], [-22, 34]], w, h), INK, [[0, 3.6], [1, 0.5]]);
        eyes(g, w * 0.18, -h * 0.37, w * 0.14, o, '#ffd75e', 10, 5.4); g.restore(); } },
    // Thorn: a curled shoot. It winds its tip in and lashes it out
    thorn: { accent: '#3d9b3a', arm: [-2, 26, '#3d9b3a', 12, 7], hy: 0.28,
      body(g, p, c, o) { const { w, h, t } = o, sway = Math.sin(t * 0.004 + p.i) * 4 - o.speed * 20, k = clamp((o.open - 0.25) / 0.65, 0, 1);
        const coil = [[-6, 42], S(-34, 14, -34 + sway, -36, 0 + sway, -52), S(34 + sway, -66, 60 + sway, -34, 40 + sway, -18), S(22 + sway, -6, 6 + sway, -22, 18 + sway, -34), S(24 + sway, -40, 34 + sway, -36, 30 + sway, -28)];
        const lash = [[-6, 42], S(-26, 14, -18, -24, 6, -42), S(34, -62, 66, -60, 88, -40), S(100, -30, 108, -22, 116, -14), S(124, -6, 130, -2, 138, 2)];
        const spine = sample(fit(morph(coil, lash, k), w, h), 4);
        pen(g, spine, INK, [[0, 40], [0.1, 48], [0.32, 28], [0.7, 15], [1, 7]]);
        pen(g, spine, '#3d9b3a', [[0, 34], [0.1, 42], [0.32, 22], [0.7, 10], [1, 2.5]]);
        const d = lengths(spine), L = d[d.length - 1];
        const at = u => { let i = 1; while (i < spine.length - 1 && d[i] < u * L) i++; const a = spine[i - 1], b = spine[i], x = b[0] - a[0], y = b[1] - a[1], l = Math.hypot(x, y) || 1; return { x: b[0], y: b[1], tx: x / l, ty: y / l }; };
        for (const [u, s] of [[0.28, 15], [0.44, 14], [0.6, 11]]) { const q = at(u), nx = q.ty, ny = -q.tx, r = (widthAt([[0, 34], [0.1, 42], [0.32, 22], [0.7, 10], [1, 2.5]], u)) / 2;
          shape(g, [[q.x + nx * r - q.tx * 7, q.y + ny * r - q.ty * 7], [q.x + nx * (r + s), q.y + ny * (r + s)], [q.x + nx * r + q.tx * 6, q.y + ny * r + q.ty * 6]], INK); }
        const e = at(1); dot(g, e.x, e.y, 7.5, '#ff5d8f'); dot(g, e.x + 2, e.y - 1, 3, '#a8275f');
        pen(g, fit([[-18, 42], S(-30, 28, -30, 18, -28, 6)], w, h), '#a9dd7a', [[0, 0.5], [0.5, 4.5], [1, 0.5]]);
        const f = at(0.2); eyes(g, f.x + w * 0.02, f.y, w * 0.11, o, PALE, 11, 6.5); } },
    // Moth: huge ragged hawk-moth wings over a thin dark body. They shut like a cloak and open like a sail
    moth: { accent: '#7448d8', arm: [4, -6, INK, 8, 5], wings: true,
      body(g, p, c, o) { const { w, h, t } = o, open = clamp(o.open, 0, 1), gl = o.glide;
        const beat = gl ? Math.sin(t * 0.0075) * 0.14 : o.air ? Math.sin(t * 0.021) * 0.12 : Math.sin(t * 0.003 + p.i) * 0.035;
        const fore = [[4, -22], S(34, -54, 88, -82, 168, -76), S(140, -56, 132, -30, 106, -20), S(98, -30, 84, -12, 70, -8), S(62, -18, 40, 2, 4, -6)];
        const hind = [[4, -8], S(44, -8, 88, -2, 106, 20), S(92, 18, 88, 30, 76, 28), S(74, 40, 76, 52, 94, 66), S(54, 60, 20, 30, 4, 8)];
        // the near wing trails behind, full size; the far one leads, smaller and lifted
        for (const [side, sc] of [[1, 0.74], [-1, 1]]) {
          g.save(); g.translate(side * w * 0.03, -h * 0.24); g.scale(side * sc * (0.74 + open * 0.34), sc); g.rotate(0.24 - open * 0.34 - beat); g.translate(0, h * 0.14 - (side > 0 ? h * 0.06 : 0));
          for (const [wing, col] of [[hind, '#4a2f92'], [fore, '#6a45c4']]) inked(g, fit(wing, w, h), col, 3.4);
          pen(g, fit([[8, -20], S(46, -40, 90, -62, 150, -72)], w, h), '#cbb8f5', [[0, 4.5], [1, 0.4]]);
          pen(g, fit([[10, -14], S(44, -24, 70, -30, 100, -32)], w, h), '#cbb8f5', [[0, 3], [1, 0.3]]);
          pen(g, fit([[10, -2], S(40, 8, 62, 26, 82, 52)], w, h), '#cbb8f5', [[0, 3], [1, 0.3]]);
          g.restore();
        }
        shape(g, fit([[-4, -40], S(18, -42, 24, -20, 12, 0), S(12, 24, 2, 44, -14, 58), S(-12, 36, -18, 16, -12, -2), S(-22, -22, -18, -38, -4, -40)], w, h), INK);
        for (const s of [-1, 1]) { const q = sample(fit([[2, -38], S(2 + s * 6, -58, 18 + s * 14, -74, 40 + s * 20, -76)], w, h), 4);
          pen(g, q, INK, [[0, 3], [1, 1.5]]); for (let i = 3; i < q.length; i += 2) pen(g, [q[i], [q[i][0] + 3, q[i][1] + 6]], INK, [[0, 2], [1, 0.4]]); }
        eyeLine(g, -w * 0.04, -h * 0.27, 8, 2.4, o, '#f0eaff', 3.6); eyeLine(g, w * 0.14, -h * 0.27, 9, -2.4, o, '#f0eaff', 3.8); } },
    // Rook: closed, a single hooked blade; opening, the same outline splits into feathers
    rook: { accent: '#f29b12', arm: [8, 8, INK, 15, 7],
      body(g, p, c, o) { const { w, h, t } = o, sway = Math.sin(t * 0.003) * 1.5 - o.speed * 9, fan = clamp((o.open - 0.16) / 0.84, 0, 1); // below this the back stays one curve
        const pts = rookShut.map((a, i) => [lerp(a[0], rookOpen[i][0], fan), lerp(a[1], rookOpen[i][1], fan)]);
        pts[8] = [pts[8][0] + sway, pts[8][1] - o.speed * 8 - o.rise * 6];
        const edge = shape(g, fit(rookOutline(pts, fan ? o.open : 0), w, h), INK); pen(g, edge, INK, [[0, 1.6], [0.5, 2.4], [1, 1.6]]);
        pen(g, fit([[-2, -22], S(-24, -10, -20, 20, -46 + sway * 0.6, 36 - o.rise * 4)], w, h), '#f29b12', [[0, 0.6], [0.3, 4.6], [1, 0.4]]);
        if (o.quiet) return;
        const ex = w * 0.17, ey = -h * 0.3;
        if (o.mood === 2) eyeLine(g, ex, ey, 17, 0, o, '#f29b12', 6);
        else if (o.blink) pen(g, [[ex - 9, ey + 1], S(ex - 3, ey + 2, ex + 3, ey, ex + 10, ey - 3)], '#f29b12', [[0, 0.8], [0.5, 2.5], [1, 0.8]]);
        else { const d = o.mood === 1 ? 4 : 7; shape(g, [[ex - 9, ey + 2], S(ex - 4, ey - d, ex + 5, ey - d, ex + 11, ey - 5), S(ex + 6, ey + 4, ex - 3, ey + 6, ex - 9, ey + 2)], '#f29b12'); } } },
    // Pip: a spinning top. Its stripes never stop going round, and it leans into every move
    pip: { accent: '#ff6fa5', arm: [36, 10, INK, 8, 5], hy: 0.3, noFeet: true,
      body(g, p, c, o) { const { w, h, t } = o, fast = o.air || p.act !== 'idle' || o.speed > 0.15;
        const turn = (t * (fast ? 0.0034 : 0.0009)) % 1, tilt = Math.sin(t * 0.006 + p.i) * 0.08 + o.speed * 0.24, wide = 1 + clamp(o.sp, -0.4, 1) * 0.16;
        g.save(); g.translate(0, h * 0.52); g.rotate(tilt); g.translate(0, -h * 0.52);
        pen(g, fit([[0, -40], [0, -70]], w, h), INK, [[0, 7], [1, 5]]); dot(g, 0, -h * 0.74, w * 0.13, INK);
        inked(g, fit([[-4, -42], S(34, -46, 74 * wide, -26, 70 * wide, -6), S(46, 14, 14, 30, 0, 53), S(-14, 30, -46, 14, -70 * wide, -6), S(-74 * wide, -26, -38, -46, -4, -42)], w, h), '#ff6fa5', 3);
        pen(g, fit([[-62 * wide, -2], S(-26, 12, 26, 12, 62 * wide, -2)], w, h), '#a8275f', [[0, 1], [0.5, 8], [1, 1]]);
        for (let i = 0; i < 2; i++) { const u = (turn + i / 2) % 1, x = (u * 2 - 1) * 56 * wide, m = Math.cos((u - 0.5) * Math.PI);
          pen(g, fit([[x, 8], S(x * 0.86, 20, x * 0.5, 32, x * 0.12, 44)], w, h), PALE, [[0, 0.5], [0.5, 6 * m], [1, 0.5]]); }
        eyes(g, w * 0.06, -h * 0.22, w * 0.17, o, INK, 11, 6.5); g.restore(); } }
  };

  // feet: short strokes. Planted standing, stepping when running, tucked going up, reaching on the way down
  function feet(p, c) {
    const w = c.w, y = c.h * 0.5;
    if (p.ground >= 0 && p.act === 'idle' && Math.abs(p.vx) > 1.2) {
      const a = p.x / 17;
      return [[-w * 0.04 + Math.cos(a) * w * 0.34, y - Math.max(0, Math.sin(a)) * 12], [w * 0.04 - Math.cos(a) * w * 0.34, y - Math.max(0, -Math.sin(a)) * 12]];
    }
    if (p.ground < 0 && p.act === 'hurt') return [[w * 0.14, y - 2], [w * 0.5, y - 14]];
    if (p.ground < 0) return p.vy < 0 ? [[-w * 0.3, y - 3], [w * 0.22, y - 9]] : [[-w * 0.36, y + 5], [w * 0.32, y - 1]];
    return [[-w * 0.24, y], [w * 0.24, y]];
  }
  // how the shape wants to hold itself right now
  function target(p, ap, t) {
    const air = p.ground < 0, run = !air && p.act === 'idle' && Math.abs(p.vx) > 1.2;
    const glide = air ? clamp(api.glide || 0, 0, 1) : 0;
    const o = { open: 0.04 + Math.sin(t * 0.005 + p.i) * 0.02, sp: Math.sin(t * 0.005 + p.i) * 0.05, snap: Math.floor(t / 520 + p.i) % 2 ? 0.05 : -0.03 };
    if (run) Object.assign(o, { open: 0.14, sp: 0.14 + Math.abs(Math.sin(p.x / 17)) * 0.16, snap: -0.22 });
    if (air) Object.assign(o, { open: p.vy < 0 ? 0.42 : 0.28, sp: p.vy < 0 ? 0.4 : 0.2, snap: p.vy < 0 ? -0.1 : 0.12 });
    if (p.act === 'hover') Object.assign(o, { open: 0.35, sp: 0.1 });
    if (ap) {
      if (ap.ph === 'wind') { const k = ease(Math.min(1, ap.k * 1.4)); Object.assign(o, { open: 0.05, sp: -0.5 * k, snap: 0.22 }); }
      else if (ap.ph === 'hit') Object.assign(o, { open: 0.9, sp: 0.85, snap: -0.3 });
      else { const k = ease(clamp(ap.k, 0, 1)); Object.assign(o, { open: lerp(0.9, o.open, k), sp: lerp(0.85, o.sp, k), snap: 0 }); }
    }
    if (p.act === 'spot' || p.act === 'adodge' || p.act === 'roll') Object.assign(o, { open: 0, sp: -0.4 });
    if (p.act === 'hurt') Object.assign(o, { open: 0.7, sp: 0.7 });
    if (glide > 0.05) Object.assign(o, { open: 0.6 + glide * 0.4, sp: Math.max(o.sp, 0.3) });
    return o;
  }
  // each fighter eases from whatever pose it was in: strikes follow fast, everything else settles
  const held = [];
  function smooth(p, ap, want, pose, t) {
    const B = BODIES[p.cid]; let s = held[p.i];
    if (!s || s.cid !== p.cid || t < s.t || t - s.t > 250) s = held[p.i] = { cid: p.cid, t, open: want.open, sp: want.sp, ang: pose.ang, reach: pose.reach };
    const dt = t - s.t, k = 1 - Math.exp(-dt / (ap && ap.ph === 'hit' ? 14 : 55));
    s.t = t;
    for (const [key, v] of [['open', want.open], ['sp', want.sp], ['reach', pose.reach]]) s[key] = B.bolt ? v : lerp(s[key], v, k);
    s.ang = B.bolt ? pose.ang : s.ang + (((pose.ang - s.ang + Math.PI * 3) % TAU) - Math.PI) * k;
    return s;
  }

  const TIP = { sword: 78, maul: 66, spear: 100, bow: 40, gauntlets: 22, chain: 92 };
  // live: ease between poses (the fight). Cards and emblems draw the pose exactly
  function drawBody(g, p, c, flash, t, live) {
    const ap = attackPhase(p), B = BODIES[p.cid], w = c.w, h = c.h;
    const want = target(p, ap, t), aim = armPose(p, ap, c, t);
    const now = live ? smooth(p, ap, want, aim, t) : { open: want.open, sp: want.sp, ang: aim.ang, reach: aim.reach };
    const o = { w, h, t, open: clamp(now.open, 0, 1), sp: now.sp, snap: want.snap, air: p.ground < 0, glide: api.glide || 0, quiet: api.silhouette,
      speed: p.ground >= 0 || p.act === 'idle' ? clamp(Math.abs(p.vx) / 8, 0, 1) : 0, rise: p.ground < 0 ? clamp(p.vy / 14, -1, 1) : 0,
      mood: p.act === 'hurt' ? 2 : ap && ap.ph !== 'end' ? 1 : 0, blink: Math.sin(t * 0.0023 + p.i * 2 + w) > 0.985 };
    const keep = MONO; if (flash) MONO = PALE; if (api.silhouette) MONO = api.silhouette;
    const reach = Math.max(-0.3, now.reach), ca = Math.cos(now.ang), sa = Math.sin(now.ang);
    const len = p.wpn === 'spear' || p.wpn === 'chain' ? 24 : 20;
    // aiming up pushes the hand further out, so the weapon passes in front of the fighter and not across the face
    const hx = (B.dx || 0) + w * (0.62 + (ap && ca > 0.05 ? Math.max(0, -sa) * 0.3 : 0)) + ca * len * reach, hy = h * (B.hy || 0.2) + sa * len * reach;
    // a strike or wind-up pointing backwards goes behind the body, never across the face
    const behind = !!ap && (ap.ph === 'wind' || ca < 0.05);
    const punching = ap && (ap.ph !== 'end' || ap.k < 0.5);
    const front = () => {
      if (p.wpn || punching || p.act === 'throw') { // the arm grows out of the body to the grip; with nothing to hold it is not there
        const [ax, ay, col, w0, w1] = B.arm, x0 = ax * w / 100, y0 = ay * h / 100;
        const arm = [[x0, y0], S(lerp(x0, hx, 0.35), lerp(y0, hy, 0.35) + 9, lerp(x0, hx, 0.75), lerp(y0, hy, 0.75) + 6, hx, hy)];
        if (!B.noEdge) pen(g, arm, INK, [[0, w0 + 3], [0.6, (w0 + w1) * 0.42 + 3], [1, w1 + 3]]);
        pen(g, arm, col, [[0, w0], [0.6, (w0 + w1) * 0.42], [1, w1]]);
        if (p.wpn) {
          g.save(); g.translate(hx, hy); g.rotate(now.ang);
          const stretch = p.wpn === 'chain' && ap && ap.ph === 'hit' && ap.m.hits.length ? 1 + 0.55 * Math.sin(Math.min(1, ap.k) * Math.PI) : 1;
          const big = ap && ap.m.sig ? 1.18 : 1; g.scale(big, big);
          weapon(g, p.wpn, B.accent, false, stretch); g.restore();
        }
        if (p.wpn !== 'gauntlets') dot(g, hx, hy, w1 * 0.7 + (punching && !p.wpn ? 4 : 0), col);
      }
      // charge mark while a signature winds up, out at the end of the weapon
      if (ap && ap.m.sig && ap.ph === 'wind') {
        const r = 6 + 10 * ap.k, gx = hx + ca * (TIP[p.wpn] || 14), gy = hy + sa * (TIP[p.wpn] || 14);
        for (let i = 0; i < 4; i++) { const a = i / 4 * TAU + t * 0.01; pen(g, [[gx + Math.cos(a) * r * 2, gy + Math.sin(a) * r * 2], [gx + Math.cos(a) * r * 0.7, gy + Math.sin(a) * r * 0.7]], i % 2 ? INK : B.accent, [[0, 0.5], [1, r * 0.45]]); }
      }
    };
    if (behind) front();
    if (!B.noFeet) for (const [x, y] of feet(p, c)) pen(g, [[x - 8, y], S(x - 3, y - 5, x + 4, y - 4, x + 11, y)], INK, [[0, 1.5], [0.35, 7], [1, 1.5]]);
    B.body(g, p, c, o);
    if (!behind) front();
    MONO = keep;
    const tipLen = TIP[p.wpn] || 14;
    return [hx + ca * tipLen, hy + sa * tipLen]; // where the weapon ends, for its trail
  }
  // the fighter's mark for cards and the HUD: its own shape, centred on (x, y). [middle x, middle y, widest span] in pixels
  const EMB = { gravel: [0, 0, 96], juno: [-4, -2, 98], wisp: [-22, -6, 124], cinder: [-2, -12, 112], brine: [4, -2, 108], volt: [4, -6, 100], thorn: [4, -4, 108], moth: [-16, -12, 158], rook: [-6, -6, 112], pip: [0, -6, 84] };
  function emblem(g, cid, x, y, size) {
    const c = CHARS[cid], B = BODIES[cid], [mx, my, span] = EMB[cid], k = size / span;
    const p = { cid, i: 0, act: 'idle', af: 0, ground: 0, vx: 0, vy: 0, x: 0, wpn: '' };
    g.save(); g.translate(x - mx * k, y - my * k); g.scale(k, k);
    B.body(g, p, c, { w: c.w, h: c.h, t: 0, open: 0.04, sp: 0, snap: 0, air: false, glide: 0, speed: 0, rise: 0, mood: 0, blink: false });
    g.restore();
  }

  // ---------- attack effects: each fighter its own shape and motion ----------
  const noise = n => { const v = Math.sin(n * 127.1) * 43758.5; return v - Math.floor(v); };
  const ring = (cx, cy, rx, ry, a0, a1, n = 20) => Array.from({ length: n + 1 }, (_, i) => { const a = a0 + (a1 - a0) * i / n; return [cx + Math.cos(a) * rx, cy + Math.sin(a) * ry]; });
  const diamond = (g, x, y, r, col, a = 0) => shape(g, ring(x, y, r, r, a, a + TAU * 0.75, 3), col);
  // signature moves fill their real hit box. o: cx, cy, rx, ry, k 0..1 through the strike, d facing, t time
  const FX = {
    // scythes of feather, sweeping down one after another
    rook(g, { cx, cy, rx, ry, k, d }) {
      for (let i = 0; i < 4; i++) {
        const u = i / 3, y = cy - ry * 0.8 + ry * 1.6 * u, bow = ry * (0.9 - u * 0.6), X = v => cx + v * rx * d;
        const path = [[X(-0.9 + u * 0.25), y - bow * 0.2], S(X(-0.3), y - bow, X(0.45), y - bow * 0.7, X(1 - Math.abs(u - 0.4) * 0.4), y + bow * 0.4)];
        const to = clamp(k * 2.4 - i * 0.14 + 0.25, 0, 1), from = clamp(k * 1.6 - 0.8, 0, 1);
        pen(g, path, INK, [[0, 0.5], [0.72, 22 - i * 3], [1, 0.5]], from, to); pen(g, path, '#f29b12', [[0, 0.3], [0.75, 7], [1, 0.3]], from + 0.2, to - 0.1);
      }
    },
    // the ground cracks: slabs of rock heave up from the bottom of the box, then chips fly
    gravel(g, { cx, cy, rx, ry, k }) {
      const n = clamp(Math.round(rx / 24), 2, 7), base = cy + ry, rise = Math.min(1, k * 2.5);
      for (let i = 0; i < n; i++) { const w = rx * 2 / n, x = cx - rx + i * w, h = ry * 2 * rise * (0.55 + noise(i) * 0.45) * (1 - Math.max(0, k - 0.6));
        const pts = [[x + w * 0.05, base], [x + w * 0.25, base - h * 0.8], [x + w * 0.62, base - h], [x + w * 0.95, base - h * 0.35], [x + w, base]];
        shape(g, pts, i % 2 ? '#9a4a2c' : '#c8643b'); pen(g, pts, INK, [[0, 1], [0.5, 5], [1, 1]]); }
      for (let i = 0; i < 5; i++) diamond(g, cx + (noise(i + 9) * 2 - 1) * rx * (0.5 + k), base - ry * (0.6 + noise(i + 3)) * (k * 3 - k * k * 2), 7 - k * 4, INK, i + k * 4);
    },
    // crescents opening outward from the middle, one inside the next
    juno(g, { cx, cy, rx, ry, k, d }) {
      for (let i = 0; i < 3; i++) { const u = clamp(k * 1.7 - i * 0.22 + 0.2, 0, 1); if (u <= 0) continue;
        const s = 0.35 + u * 0.65 - i * 0.04, mid = (d > 0 ? 0 : Math.PI) + [0, Math.PI, 0][i];
        pen(g, ring(cx, cy, rx * s, ry * s, mid - 1.5, mid + 1.5), i === 1 ? INK : '#e8336d', [[0, 0.4], [0.5, (20 - i * 4) * (1.2 - u * 0.6)], [1, 0.4]]); }
    },
    // one great brush stroke across the box, dry hairs running beside it
    wisp(g, { cx, cy, rx, ry, k, d }) {
      const X = u => cx + (u * 2 - 1) * rx * d, Y = v => cy + (v * 2 - 1) * ry, to = clamp(k * 2.2 + 0.25, 0, 1), from = clamp(k * 1.8 - 0.9, 0, 1);
      const line = (dy, w, col, a, b) => pen(g, [[X(0.02), Y(0.74 + dy)], S(X(0.22), Y(1 + dy), X(0.46), Y(0.16 + dy), X(0.72), Y(0.22 + dy)), S(X(0.9), Y(0.28 + dy), X(0.99), Y(0.5 + dy), X(0.96), Y(0.62 + dy))], col, w, a, b);
      line(0, [[0, 0.5], [0.45, ry * 0.22], [0.8, ry * 0.62], [1, ry * 0.3]], '#0b8f80', from, to);
      for (const [dy, w, a, b] of [[-0.15, 3.5, 0, 0.9], [0.13, 5, 0.1, 0.8], [0.22, 3, 0, 0.66], [-0.07, 2.5, 0.35, 1]]) line(dy, [[0, 0.3], [0.6, w], [1, 0.3]], '#0b8f80', Math.max(from, a), Math.min(to, b));
      line(0.01, [[0, 0], [0.5, 0.5], [0.72, 3.4], [1, 0.5]], PALE, Math.max(from, 0.45), Math.min(to, 0.9));
    },
    // flames licking up from the floor of the box, never still
    cinder(g, { cx, cy, rx, ry, k, t }) {
      const n = clamp(Math.round(rx / 17), 3, 9), grow = Math.min(1, k * 2.2 + 0.3) * (1 - Math.max(0, k - 0.65) * 1.6);
      for (let i = 0; i < n; i++) { const x = cx - rx + (i + 0.5) * rx * 2 / n, h = ry * 2 * grow * (0.6 + 0.4 * noise(i)), sway = Math.sin(t * 0.03 + i * 2) * 12, y = cy + ry;
        const path = [[x, y], S(x - 14, y - h * 0.35, x + 18 + sway, y - h * 0.55, x + sway * 0.6, y - h)];
        pen(g, path, '#ff4d1f', [[0, 14], [0.25, rx * 1.5 / n], [1, 0.5]]); pen(g, path, i % 2 ? '#ffc233' : INK, [[0, 2], [0.3, rx * 0.4 / n], [1, 0.3]], 0, 0.7); }
    },
    // a wave that rolls forward through the box, curling as it goes
    brine(g, { cx, cy, rx, ry, k, d }) {
      const at = clamp(k * 1.5, 0, 1), X = u => cx + u * rx * d, base = cy + ry, lead = lerp(-0.2, 0.74, ease(at)), h = ry * 2 * (1 - Math.max(0, k - 0.7) * 2);
      const crest = [[X(-1), base], S(X(-0.5), base, X(lead - 0.7), base - h, X(lead - 0.15), base - h), S(X(lead + 0.25), base - h, X(lead + 0.2), base - h * 0.45, X(lead - 0.08), base - h * 0.55)];
      pen(g, crest, '#1f5fd0', [[0, 1], [0.55, 24], [0.85, 16], [1, 2]]); pen(g, crest, PALE, [[0, 0], [0.5, 0.5], [0.72, 6], [1, 1]]);
      pen(g, [[X(-0.9), base - 3], S(X(-0.3), base - h * 0.1, X(lead - 0.4), base - h * 0.6, X(lead - 0.1), base - h * 0.7)], '#123a8a', [[0, 0.5], [0.6, 9], [1, 0.5]]);
      for (let i = 0; i < 6; i++) dot(g, X(lead + 0.1 + noise(i) * 0.3), base - h * (0.25 + noise(i + 5) * 0.75) + k * k * 40, 6 - (i % 3) * 1.4, '#1f5fd0');
    },
    // hard zigzags that jump to a new place every few frames
    volt(g, { cx, cy, rx, ry, k, t }) {
      const tall = ry > rx, step = Math.floor(t / 50);
      for (let j = 0; j < 3; j++) { const pts = []; for (let i = 0; i <= 6; i++) { const u = i / 6 * 2 - 1, n = (i % 2 ? 1 : -1) * (0.3 + noise(i + j * 11 + step * 3) * 0.7) * (j ? 0.9 : 0.45) * (i && i < 6 ? 1 : 0);
        pts.push(tall ? [cx + n * rx, cy + u * ry] : [cx + u * rx, cy + n * ry]); }
        const w = (j === 0 ? 17 : 6) * (1 - k * 0.6); pen(g, pts, j === 0 ? '#eda900' : j === 1 ? INK : '#eda900', [[0, 1], [0.5, w], [1, 1]]); if (!j) pen(g, pts, PALE, [[0, 0.3], [0.5, w * 0.3], [1, 0.3]]); }
    },
    // a thorned shoot grows across the box from behind, then withers from its root
    thorn(g, { cx, cy, rx, ry, k, d }) {
      const tall = ry > rx * 0.8, to = clamp(k * 2.2 + 0.2, 0, 1), from = clamp(k * 1.8 - 0.8, 0, 1);
      for (let j = 0; j < 2; j++) { const pts = [];
        for (let i = 0; i <= 24; i++) { const u = i / 24, wob = Math.sin(u * 7 + j * 3) * (1 - u * 0.5);
          pts.push(tall ? [cx + (j - 0.5) * rx * 0.8 + wob * rx * 0.45, cy + ry - u * 2 * ry] : [cx - rx * d + u * 2 * rx * d, cy + (j - 0.5) * ry * 0.7 + wob * ry * 0.45]); }
        pen(g, pts, j ? '#24581f' : '#3d9b3a', [[0, 15], [0.7, 9], [1, 2]], from, to);
        for (let i = 3; i < 24; i += 4) { if (i / 24 > to || i / 24 < from) continue; const [x, y] = pts[i], s = (i % 8 === 3 ? 1 : -1) * 17; shape(g, [[x - 5, y], tall ? [x + s, y - 6] : [x - 6, y + s], [x + 5, y + (tall ? 5 : 0)]], INK); }
        if (to >= 1) { const [x, y] = pts[24]; dot(g, x, y, 8, '#ff5d8f'); }
      }
    },
    // two veils open from the middle like wings, shedding scales that drift down
    moth(g, { cx, cy, rx, ry, k, t }) {
      const u = ease(clamp(k * 1.8 + 0.15, 0, 1)), fade = 1 - Math.max(0, k - 0.6) * 1.5;
      for (const s of [-1, 1]) { const X = v => cx + s * v * rx * u;
        const vein = [[X(0), cy], S(X(0.35), cy - ry * 1.3, X(0.9), cy - ry * 1.1, X(1), cy - ry * 0.35), S(X(0.75), cy - ry * 0.2, X(0.9), cy + ry * 0.5, X(0.55), cy + ry * 0.9), S(X(0.45), cy + ry * 0.35, X(0.15), cy + ry * 0.25, X(0), cy)];
        pen(g, vein, s > 0 ? '#7448d8' : '#4a2f92', [[0, 1], [0.25, 13 * fade], [0.5, 3], [0.75, 9 * fade], [1, 1]]); }
      for (let i = 0; i < 12; i++) diamond(g, cx + (noise(i) * 2 - 1) * rx * u, cy + (noise(i + 20) * 2 - 1) * ry * 0.7 + k * 34 + Math.sin(t * 0.01 + i) * 5, 5 * fade, i % 3 ? '#b59df0' : INK, i);
    },
    // rings of a spinning top: dashed ovals turning against each other, with points thrown off
    pip(g, { cx, cy, rx, ry, k, d, t }) {
      const u = clamp(k * 2 + 0.4, 0, 1);
      for (let i = 0; i < 3; i++) { const s = (1 - i * 0.27) * u, spin = t * 0.018 * (i % 2 ? -1 : 1) * d;
        for (let j = 0; j < 4; j++) { const a = spin + j * TAU / 4; pen(g, ring(cx, cy + i * ry * 0.18, rx * s, ry * s * (0.75 - i * 0.1), a, a + 0.95, 10), i === 1 ? INK : '#ff6fa5', [[0, 0.4], [0.75, (13 - i * 2) * (1 - k * 0.5)], [1, 1.5]]); } }
      for (let i = 0; i < 4; i++) { const a = t * 0.012 * d + i * TAU / 4, x = cx + Math.cos(a) * rx * u, y = cy + Math.sin(a) * ry * u; for (const [ox, oy] of [[11, 0], [-11, 0], [0, 11], [0, -11]]) pen(g, [[x, y], [x + ox * (1 - k), y + oy * (1 - k)]], '#a8275f', [[0, 5], [1, 0.4]]); }
    }
  };

  // a smooth line through the points the weapon tip has just taken
  function through(raw) {
    const pts = [];
    for (let i = 0; i < raw.length - 1; i++) { const a = raw[Math.max(0, i - 1)], b = raw[i], d = raw[i + 1], e = raw[Math.min(raw.length - 1, i + 2)];
      for (let k = i ? 1 : 0; k <= 6; k++) { const t = k / 6; pts.push([0, 1].map(j => 0.5 * (2 * b[j] + (d[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * d[j] - e[j]) * t * t + (3 * b[j] - a[j] - 3 * d[j] + e[j]) * t * t * t))); } }
    return pts;
  }
  // light attacks: what each fighter's weapon leaves behind it. raw: tip points, oldest first
  function trail(g, cid, raw, heavy, t) {
    if (raw.length < 2) return;
    const pts = through(raw), n = pts.length, W = heavy ? 1.45 : 1;
    const side = (off) => pts.map((q, i) => { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)], x = b[0] - a[0], y = b[1] - a[1], l = Math.hypot(x, y) || 1, s = typeof off === 'function' ? off(i) : off; return [q[0] - y / l * s, q[1] + x / l * s]; });
    const every = (m, fn) => { for (let i = m; i < n; i += m) fn(pts[i][0], pts[i][1], i / n, i); };
    const taper = w => [[0, 0.4], [0.85, w * W], [1, w * 0.4 * W]];
    const T = {
      rook: () => { for (const [o, w, col] of [[0, 12, '#f29b12'], [13, 7, INK], [-12, 5, INK]]) pen(g, side(i => o * W * i / n), col, [[0, 0.3], [0.8, w * W], [1, 0.3]], o ? 0.25 : 0); },
      gravel: () => every(3, (x, y, u, i) => { diamond(g, x, y, (2 + 9 * u) * W, i % 2 ? '#9a4a2c' : '#c8643b', i); diamond(g, x + 6, y + (1 - u) * 14, 3 * u, INK, i * 2); }),
      juno: () => { pen(g, side(i => 10 * W * Math.sin(Math.PI * i / n)), '#e8336d', [[0, 0.3], [0.55, 9 * W], [1, 0.3]]); pen(g, side(i => -8 * W * Math.sin(Math.PI * i / n)), '#7a1f4a', [[0, 0.3], [0.6, 5 * W], [1, 0.3]]); },
      wisp: () => { pen(g, pts, '#0b8f80', [[0, 0.5], [0.6, 7 * W], [0.9, 18 * W], [1, 10 * W]], 0.3); for (const [o, a, w] of [[-9, 0, 2.6], [-4, 0.1, 4], [3, 0.04, 3], [8, 0.22, 2.4]]) pen(g, side(o * W), '#0b8f80', [[0, 0.3], [0.6, w * W], [1, 0.4]], a, 0.85); },
      cinder: () => { pen(g, pts, '#ff4d1f', taper(9)); every(4, (x, y, u, i) => { const h = (8 + 20 * u) * W * (0.7 + 0.3 * Math.sin(t * 0.04 + i)); pen(g, [[x, y], S(x - 6, y - h * 0.4, x + 7, y - h * 0.6, x + Math.sin(t * 0.03 + i) * 5, y - h)], i % 8 ? '#ff4d1f' : '#ffc233', [[0, 9 * u * W], [1, 0.4]]); }); },
      brine: () => { pen(g, pts, '#1f5fd0', taper(13)); pen(g, side(4 * W), PALE, taper(3), 0.3); every(5, (x, y, u) => pen(g, ring(x, y - 8 * u * W, 8 * u * W, 8 * u * W, 1.6, -2.4, 10), '#1f5fd0', [[0, 5 * u * W], [1, 0.5]])); },
      volt: () => { const z = side(i => (i % 6 < 3 ? 1 : -1) * 9 * W * i / n); const zz = z.filter((_, i) => i % 3 === 0 || i === n - 1); pen(g, zz, '#eda900', taper(10)); pen(g, zz, INK, taper(2.5), 0.2); },
      thorn: () => { pen(g, pts, '#3d9b3a', taper(8)); every(4, (x, y, u, i) => { const s = (i % 8 ? 1 : -1) * 13 * u * W; shape(g, [[x - 4, y], [x + 2, y - s], [x + 5, y]], INK); }); },
      moth: () => { pen(g, pts, '#7448d8', taper(4)); every(2, (x, y, u, i) => diamond(g, x + (noise(i) - 0.5) * 22 * W, y + (noise(i + 7) - 0.3) * 22 * W + (1 - u) * 14, (1 + 5 * u) * W, i % 3 ? '#8b66dd' : '#4a2f92', i)); },
      pip: () => every(4, (x, y, u, i) => pen(g, ring(x, y, 10 * u * W, 6 * u * W, t * 0.02 + i, t * 0.02 + i + 4.6, 12), i % 8 ? '#ff6fa5' : INK, [[0, 0.4], [0.6, 4.5 * u * W], [1, 0.4]]))
    };
    T[cid]();
  }

  // drawn before the body, so a mark never sits on the fighter who made it
  function drawAttack(g, p, t) {
    const ap = attackPhase(p); if (!ap) return;
    // a signature lingers a moment after the strike and thins away; light attacks are the weapon trail alone
    if (!ap.m.sig || ap.ph === 'wind' || (ap.ph === 'end' && ap.k > 0.25)) return;
    const live = U.hitboxes(p), boxes = live.length ? live : ap.ph === 'end' ? U.hitboxes(Object.assign({}, p, { af: ap.fr.s + ap.fr.a - 1 })) : [];
    for (const hit of boxes) {
      // each hit of a move plays its own mark through, from the frame it turns on; a little wider than the box so it shows round the fighter
      const b = hit.box, into = clamp((ap.t - hit.h.from + 1) / Math.max(6, Math.min(hit.h.to, ap.fr.a) - hit.h.from), 0, 1);
      const o = { cx: (b[0] + b[2]) / 2, cy: (b[1] + b[3]) / 2, rx: (b[2] - b[0]) / 2 + Math.min(10, (b[2] - b[0]) * 0.08), ry: (b[3] - b[1]) / 2 + Math.min(10, (b[3] - b[1]) * 0.08), k: ap.ph === 'hit' ? into * 0.8 : 0.8 + ap.k * 0.8, d: p.face, t };
      g.save();
      if (o.rx > 200) { // the long beam
        const col = CHARS[p.cid].color;
        for (const [h, c] of [[o.ry * 2.2, hexA(col, 0.4)], [o.ry, col], [o.ry * 0.4, PALE]]) { g.fillStyle = c; g.fillRect(b[0], o.cy - h / 2, b[2] - b[0], h); }
        FX[p.cid](g, Object.assign(o, { ry: o.ry * 1.6 }));
      } else {
        FX[p.cid](g, o);
        if (hit.h.sweet) dot(g, o.cx + o.rx * 0.5 * p.face, o.cy, 9, PALE);
        if (hit.h.pull) for (const s of [-1, 1]) pen(g, [[o.cx + s * o.rx, o.cy - 16], [o.cx + s * (o.rx - 24), o.cy], [o.cx + s * o.rx, o.cy + 16]], INK, [[0, 1], [0.5, 7], [1, 1]]);
      }
      g.restore();
    }
  }

  // ---------- projectiles: a few strokes of the owner's line, filling the real shot box ----------
  function drawShot(g, sh, view, t) {
    const d = U.shotDef(sh); if (!d) return;
    const own = view.p[sh.o], c = CHARS[own.cid], col = BODIES[own.cid].accent;
    const b = U.shotBox(sh), cx = (b[0] + b[2]) / 2, cy = (b[1] + b[3]) / 2, rx = (b[2] - b[0]) / 2, ry = (b[3] - b[1]) / 2;
    const ang = Math.atan2(sh.vy, sh.vx), spin = sh.t * 0.3 * sh.dir;
    g.save();
    if (sh.ph) { FX[own.cid](g, { cx, cy, rx, ry, k: sh.t / d.boom.t, d: sh.dir, t }); g.restore(); return; }
    if (d.leash && !own.respawn) pen(g, [[own.x + own.face * 20, own.y - c.h * 0.55], [cx, cy]], INK, [[0, 3], [1, d.kind === 'harpoon' ? 3 : 5]]);
    const at = fn => { g.translate(cx, cy); fn(); };
    const blob = (pts, fillCol, w = 3.5) => inked(g, pts, fillCol, w);
    switch (d.kind) {
      case 'arrow': case 'thorn': case 'javelin': at(() => {
        g.rotate(ang);
        const L = d.kind === 'javelin' ? 78 : d.kind === 'thorn' ? 30 : 48, W = d.kind === 'javelin' ? 1.7 : 1;
        if (d.kind === 'javelin') for (const y of [-9, 9]) pen(g, [[-L, y], [L * 0.2, y * 0.6]], col, [[0, 0.3], [1, 4]]);
        pen(g, [[-L / 2, 0], [L / 2, 0]], d.kind === 'thorn' ? col : INK, [[0, 2], [1, 4.5 * W]]);
        pen(g, [[L / 2 - 4, 0], [L / 2 + 16, 0]], d.kind === 'arrow' ? INK : col, [[0, 13 * W], [1, 0.4]]);
        for (const s of [-1, 1]) pen(g, [[-L / 2 + 6, 0], [-L / 2 - 9, s * 9]], col, [[0, 5], [1, 0.4]]);
      }); break;
      case 'rock': at(() => { g.rotate(spin); const pts = blob([[-rx, -ry * 0.2], [-rx * 0.4, -ry], [rx * 0.6, -ry * 0.8], [rx, ry * 0.2], [rx * 0.3, ry], [-rx * 0.7, ry * 0.7], [-rx, -ry * 0.2]], col); pen(g, [[-rx * 0.4, -ry * 0.7], [0, -ry * 0.1], [-rx * 0.2, ry * 0.5]], INK, [[0, 1], [0.4, 3.5], [1, 0.5]]); return pts; }); break;
      case 'wave': case 'breaker': {
        const water = d.kind === 'breaker', y = b[3], X = u => cx + u * rx * sh.dir;
        const crest = [[X(-1), y], S(X(-0.3), y - ry * 0.2, X(-0.2), b[1], X(0.4), b[1]), S(X(1.1), b[1], X(1.1), cy, X(0.55), cy), S(X(0.9), cy + ry * 0.5, X(1), y, X(1), y)];
        shape(g, crest, water ? col : '#9a4a2c'); pen(g, crest, water ? '#123a8a' : INK, [[0, 1], [0.4, 7], [0.7, 4], [1, 2]]); pen(g, [[X(-0.4), y - 5], S(X(-0.2), cy, X(0.1), b[1] + 9, X(0.55), b[1] + 9)], water ? PALE : col, [[0, 0.5], [0.7, 6], [1, 1]]);
        break; }
      case 'twister': for (let i = 0; i < 6; i++) { const u = i / 5, a = t * 0.03 + i; pen(g, ring(cx + Math.sin(t * 0.02 + i) * 7, b[3] - u * ry * 2, rx * (0.3 + u * 0.75), 8 + u * 5, a, a + 4.6), i % 2 ? '#08665c' : col, [[0, 0.4], [0.6, 8], [1, 0.4]]); } break;
      case 'fireball': FX.cinder(g, { cx, cy, rx: rx * 1.1, ry: ry * 1.1, k: 0.4, d: sh.dir, t }); dot(g, cx, cy + ry * 0.2, rx * 0.55, col); dot(g, cx, cy + ry * 0.2, rx * 0.25, '#ffc233'); break;
      case 'harpoon': at(() => { g.rotate(Math.atan2(sh.vy, sh.vx * sh.dir > 0 ? sh.vx : sh.dir)); pen(g, [[-18, 0], [12, 0]], INK, [[0, 5], [1, 7]]); pen(g, [[8, 0], [32, 0]], col, [[0, 26], [1, 0.5]]); for (const s of [-1, 1]) pen(g, [[14, 0], [0, s * 15]], INK, [[0, 6], [1, 0.5]]); dot(g, -18, 0, 6, col); }); break;
      case 'mine': at(() => { const armed = sh.t >= d.arm; for (let i = 0; i < 6; i++) { const a = i / 6 * TAU; pen(g, [[Math.cos(a) * 9, Math.sin(a) * 9], [Math.cos(a) * 21, Math.sin(a) * 21]], INK, [[0, 7], [1, 0.5]]); } dot(g, 0, 0, 13, INK); dot(g, 0, 0, 6, armed && Math.sin(t * 0.02) > 0 ? '#ffc233' : col); }); break;
      case 'bubble': g.fillStyle = hexA(col, 0.18); g.beginPath(); g.arc(cx, cy, rx, 0, TAU); g.fill(); pen(g, ring(cx, cy, rx, ry, -2, 3.9, 30), col, [[0, 1], [0.5, 8], [1, 1]]); pen(g, ring(cx, cy, rx * 0.68, ry * 0.68, 3.5, 4.5, 8), PALE, [[0, 1], [0.5, 7], [1, 1]]); break;
      case 'orb': dot(g, cx, cy, rx * 0.6, col); dot(g, cx, cy, rx * 0.26, PALE); for (let i = 0; i < 3; i++) { const a = t * 0.02 + i * TAU / 3; pen(g, [[cx + Math.cos(a) * rx * 0.6, cy + Math.sin(a) * ry * 0.6], [cx + Math.cos(a + 0.5) * rx, cy + Math.sin(a + 0.5) * ry], [cx + Math.cos(a + 0.9) * rx * 0.8, cy + Math.sin(a + 0.9) * ry * 0.8], [cx + Math.cos(a + 1.4) * rx * 1.25, cy + Math.sin(a + 1.4) * ry * 1.25]], i ? col : INK, [[0, 8], [1, 0.5]]); } break;
      case 'spark': FX.volt(g, { cx, cy, rx, ry, k: 0.2, d: sh.dir, t }); break;
      case 'moon': dot(g, cx, cy, rx * 1.15, hexA('#7448d8', 0.22)); blob(ring(cx, cy, rx, ry, 0, TAU, 28), '#d9ccf8'); pen(g, ring(cx, cy, rx * 0.62, ry * 0.62, 0.3, 2.6), col, [[0, 0.5], [0.5, 9], [1, 0.5]]); break;
      case 'crescent': at(() => { g.rotate(spin * 1.4); pen(g, ring(0, 0, rx * 0.86, rx * 0.86, -2.2, 2.2, 24), col, [[0, 0.5], [0.5, rx * 0.5], [1, 0.5]]); pen(g, ring(0, 0, rx * 0.86, rx * 0.86, -1.4, 1.4, 16), PALE, [[0, 0.3], [0.5, 4], [1, 0.3]]); }); break;
      case 'cloud': g.globalAlpha = Math.min(1, (d.life - sh.t) / 20) * 0.85; for (let i = 0; i < 22; i++) diamond(g, cx + (noise(i) * 2 - 1) * rx + Math.sin(t * 0.003 + i) * 8, cy + (noise(i + 30) * 2 - 1) * ry + Math.cos(t * 0.004 + i * 2) * 6, 4 + noise(i + 60) * 7, i % 3 ? '#8b66dd' : '#4a2f92', i + t * 0.002); pen(g, ring(cx, cy, rx, ry, t * 0.002, t * 0.002 + 4.4, 30), col, [[0, 0.5], [0.5, 4], [1, 0.5]]); break;
      case 'feather': at(() => { g.rotate(ang); pen(g, [[-20, 0], S(-6, -4, 6, -4, 20, 0)], INK, [[0, 1], [0.6, 12], [1, 0.5]]); pen(g, [[-16, 0], [14, -1]], col, [[0, 1], [0.5, 2.6], [1, 0.5]]); }); break;
      case 'crow': at(() => { g.scale(sh.vx < 0 ? -1 : 1, 1); g.rotate(0.5); const f = Math.sin(t * 0.035 + sh.id) * 17;
        pen(g, [[-26, 2], S(-10, -8, 6, -9, 18, -4)], INK, [[0, 2], [0.65, 18], [1, 13]]); pen(g, [[20, -5], [36, -1]], col, [[0, 8], [1, 0.4]]); pen(g, [[0, -4], S(-6, -14 - f * 0.5, -14, -18 - f, -30, -14 - f)], INK, [[0, 13], [1, 0.5]]); dot(g, 18, -7, 2.4, col); }); break;
      case 'anchor': at(() => { g.scale(1.25, 1.25); pen(g, [[0, -30], [0, 26]], INK, [[0, 8], [1, 11]]); pen(g, [[-19, -16], [19, -16]], INK, [[0, 3], [0.5, 9], [1, 3]]); pen(g, ring(0, 2, 27, 27, 0.15, Math.PI - 0.15), INK, [[0, 1], [0.5, 13], [1, 1]]); pen(g, ring(0, -36, 7, 7, 0, TAU), col, [[0, 4], [1, 4]]); for (const s of [-1, 1]) pen(g, [[s * 24, 14], [s * 33, -2]], INK, [[0, 11], [1, 0.5]]); }); break;
      case 'anvil': at(() => { g.rotate(spin * 0.6); blob([[-rx, -ry], [rx, -ry], [rx * 0.7, -ry * 0.25], [rx * 0.3, 0], [rx * 0.6, ry], [-rx * 0.6, ry], [-rx * 0.3, 0], [-rx * 0.8, -ry * 0.3], [-rx, -ry]], '#5a6478'); pen(g, [[-rx * 0.8, -ry * 0.72], [rx * 0.8, -ry * 0.72]], col, [[0, 2], [0.5, 8], [1, 2]]); }); break;
      case 'rocket': at(() => { g.rotate(ang + Math.PI / 2); blob([[0, -30], S(13, -20, 13, 0, 9, 18), S(3, 22, -3, 22, -9, 18), S(-13, 0, -13, -20, 0, -30)], col); for (const s of [-1, 1]) pen(g, [[s * 8, 8], [s * 20, 24]], INK, [[0, 8], [1, 0.5]]); pen(g, [[0, 20], [0, 38 + Math.sin(t * 0.05) * 9]], '#ffc233', [[0, 12], [1, 0.5]]); }); break;
      case 'critter': at(() => { g.scale(sh.dir, 1); blob([[-19, 0], S(-19, -17, 19, -17, 19, 0), S(19, 14, -19, 14, -19, 0)], col); dot(g, 10, -4, 3, INK); const s = Math.sin(sh.t * 0.6) * 5; for (const [x, dx] of [[-9, -s], [9, s]]) pen(g, [[x, 10], [x + dx, 18]], INK, [[0, 6], [1, 3]]); g.translate(-14, -14); g.rotate(t * 0.01); pen(g, [[-11, 0], [11, 0]], INK, [[0, 1], [0.5, 6], [1, 1]]); }); break;
      case 'seed': at(() => { const armed = sh.t >= d.arm; blob([[0, -15], S(13, -8, 13, 12, 0, 14), S(-13, 12, -13, -8, 0, -15)], '#24581f'); pen(g, [[0, -10], S(0, -16, 4, -20, armed ? 11 : 3, armed ? -26 : -18)], col, [[0, 5], [1, 2]]); if (armed) { dot(g, 12, -27, 5, '#ff5d8f'); } }); break;
      default: dot(g, cx, cy, rx, col);
    }
    g.restore();
  }

  // ---------- a weapon waiting on the stage, or flying ----------
  function drawItem(g, it, t) {
    g.save();
    if (it.st === 'thrown') {
      g.translate(it.x, it.y); g.rotate(t * 0.03 * (it.vx < 0 ? -1 : 1));
      weapon(g, 'sword', '#eda900', false);
    } else {
      const y = it.y - 6 + (it.st === 'rest' ? Math.sin(t * 0.005 + it.id) * 4 : 0);
      if (it.st === 'fall' && it.y < -200) pen(g, [[it.x, y - 96], [it.x, y - 30]], '#eda900', [[0, 0.5], [1, 7]]);
      const tile = [[it.x, y - 26], [it.x + 21, y], [it.x, y + 26], [it.x - 21, y], [it.x, y - 26]];
      shape(g, tile, PALE); pen(g, tile, INK, [[0, 2], [0.25, 5], [0.5, 2], [0.75, 5], [1, 2]]);
      g.translate(it.x - 9, y + 9); g.rotate(-Math.PI / 4); g.scale(0.34, 0.6); weapon(g, 'sword', '#eda900', false);
    }
    g.restore();
  }

  Object.assign(api, { drawBody, drawAttack, drawShot, drawItem, weapon, emblem, attackPhase, hexA, trail, pen, sample, INK, PALE });
  G.UDA = api;
})(typeof window !== 'undefined' ? window : globalThis);
