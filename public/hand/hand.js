// Handwriting engine. Every word is drawn from pen-stroke skeletons
// (glyphs.js) the way a fast hand writes it: letters lean, run into each
// other in one pen movement, change size from one to the next, and the word
// climbs. Every letter is drawn fresh, so no two instances come out the same.
(function () {
  const PEN = 42;       // pen width, 1000 units per em
  const SB_LOW = 44;    // room each side of a lowercase letter
  const SB = 52;        // and of everything else
  const SLANT = 0.15;   // the hand's usual lean to the right

  let seed = 171;
  function rnd() {
    seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  // roughly normal, standard deviation s
  const g = (s) => (rnd() + rnd() + rnd() + rnd() - 2) * 1.732 * s;

  function parse(def, ch) {
    let src = def, xl = null, xr = null;
    if (Array.isArray(def)) [src, xl, xr] = def;
    const strokes = src.split(';').map((s) => {
      s = s.trim();
      let loose = false, dot = false;
      if (s[0] === '~') { loose = true; s = s.slice(1); }
      if (s[0] === '.') { dot = true; s = s.slice(1); }
      const pts = s.trim().split(/\s+/).map((t) => {
        const c = t.endsWith('^'), fl = t.endsWith('+');
        const [x, y] = (c || fl ? t.slice(0, -1) : t).split(',').map(Number);
        return { x, y, c, fl };
      });
      return { pts, loose, dot };
    });
    let mn = Infinity, mx = -Infinity;
    for (const s of strokes) for (const p of s.pts) if (!p.fl) { mn = Math.min(mn, p.x); mx = Math.max(mx, p.x); }
    xl = xl ?? mn; xr = xr ?? mx;
    // the last full stroke is where the pen leaves. It can run on into the
    // next letter only if it ends on the right, between baseline and x-height.
    let exitIdx = -1;
    if (/[a-z]/.test(ch) && ch !== 'c') {   // c never runs on: the join closes it into an o
      for (let i = strokes.length - 1; i >= 0; i--) if (!strokes[i].dot && !strokes[i].loose) { exitIdx = i; break; }
      if (exitIdx >= 0) {
        const e = strokes[exitIdx].pts[strokes[exitIdx].pts.length - 1];
        if (!(e.x > xl + 0.6 * (xr - xl) && e.y > -40 && e.y < 430)) exitIdx = -1;
      }
    }
    return { strokes, xl, xr, exitIdx, upright: ch === '|' || ch === '\u2225', low: /[a-z]/.test(ch),
      // drawn signs have no habit behind them, so they come out rougher; a star never twice the same
      rough: ch === '\u2605' ? 3 : /[a-zA-Z0-9.,:;'"()\[\]\/=+\u2212\u222b-\u222e\u2202\u2207\u03b8\u03c0\u00d7\u00b1<>|\u2264\u2265\u27e8\u27e9\u221a\u2192\u03c1\u03c6\u03bb\u03bc-]/.test(ch) ? 1 : 1.7 };
  }
  const G = {};
  for (const [ch, def] of Object.entries(window.GLYPHS)) {
    G[ch] = (def && def.alt ? def.alt : [def]).map((d) => parse(d, ch));
  }
  const ALIAS = { '\u2019': "'", '\u2018': "'", '\u201c': '"', '\u201d': '"', '\u2032': "'" };

  // How willingly the pen runs on into a letter. Into c it would close the
  // letter into an e, so never. Tall letters are reached less often.
  const ENTRY = {};
  // into a round letter the join has to loop over the top, which turns long
  // words into a tangle, so the pen mostly lifts there
  for (const c of 'eimnpruvwy') ENTRY[c] = 0.8;
  for (const c of 'adgoq') ENTRY[c] = 0.3;
  for (const c of 'bhklt') ENTRY[c] = 0.4;
  ENTRY.s = 0.35;

  // slow wander shared by consecutive words: baseline height, lean, size
  let drift = 0, lean = 0, size = 0;
  const missing = new Set();
  const f1 = (v) => (Math.round(v * 10) / 10).toString();

  function drawGlyph(def, penx, base, wordScale) {
    const wild = (rnd() < 0.1 ? 1.5 : 1) * def.rough;
    const upright = def.upright;
    const tall = def.xr - def.xl < 130;
    const sb = def.low ? SB_LOW : SB;
    // lowercase is written wide and round
    const sx = wordScale * (def.low ? 1.22 : 1.05) * (1 + g(Math.min(0.14, 0.075 * wild)));
    const sy = wordScale * (1 + g(Math.min(0.14, 0.08 * wild)));
    // bars must stay bars: no lean, or they read as a slash
    const sl = upright ? g(0.012) : SLANT + lean + g((tall ? 0.035 : 0.055) * wild);
    const rot = upright ? g(0.008) : g((tall ? 0.02 : 0.04) * wild);
    const cr = Math.cos(rot), sr = Math.sin(rot);
    const cx = (def.xl + def.xr) / 2, cy = 190;
    const ox = penx + sb + (cx - def.xl) * sx;
    const out = [];
    for (const s of def.strokes) {
      const amp = (s.loose ? 18 : 7) * wild;
      const tx = g(amp), ty = g(amp);
      const srot = upright ? 0 : g((def.strokes.length === 1 && !tall ? 0.06 : tall ? 0.025 : 0.04) * wild);
      const ss = 1 + g(0.05 * wild);
      const c2 = Math.cos(srot), s2 = Math.sin(srot);
      let mx = 0, my = 0;
      for (const p of s.pts) { mx += p.x; my += p.y; }
      mx /= s.pts.length; my /= s.pts.length;
      let pts = s.pts.map((p) => ({ x: p.x + g(8.5 * wild), y: p.y + g(8.5 * wild), c: p.c, fl: p.fl }));
      if (s.dot) pts = [{ x: s.pts[0].x + g(22), y: s.pts[0].y + g(16), c: false }];
      // ends overshoot or stop short
      if (pts.length > 1) {
        for (const [a, b] of [[0, 1], [pts.length - 1, pts.length - 2]]) {
          const dx = pts[a].x - pts[b].x, dy = pts[a].y - pts[b].y;
          const len = Math.hypot(dx, dy) || 1, e = g(15 * wild);
          pts[a].x += (dx / len) * e; pts[a].y += (dy / len) * e;
        }
      }
      // a crossbar is sometimes slashed long
      if (s.loose && pts.length === 2 && rnd() < 0.3) {
        const k = 0.2 + rnd() * 0.5;
        pts[1].x += (pts[1].x - pts[0].x) * k; pts[1].y += (pts[1].y - pts[0].y) * k;
      }
      pts = pts.map((p) => {
        // the stroke's own shift, turn and stretch
        let x = mx + ((p.x - mx) * c2 - (p.y - my) * s2) * ss + tx;
        let y = my + ((p.x - mx) * s2 + (p.y - my) * c2) * ss + ty;
        // then the whole letter's
        const X = (x - cx) * sx, Y = (y - cy) * sy;
        const Xr = X * cr - Y * sr, Yr = X * sr + Y * cr;
        return { x: ox + Xr + sl * (Yr + cy), y: cy + Yr + base, c: p.c, fl: p.fl };
      });
      out.push({ pts, dot: s.dot, loose: s.loose });
    }
    return { strokes: out, adv: (def.xr - def.xl) * sx + 2 * sb + g(10) };
  }

  function runPath(run) {
    // straight strokes bow a little
    if (run.length === 2) {
      const [a, b] = run, len = Math.hypot(b.x - a.x, b.y - a.y);
      if (len > 90) {
        const bow = g(len * 0.03), t = 0.35 + rnd() * 0.3;
        run = [a, { x: a.x + (b.x - a.x) * t - ((b.y - a.y) / len) * bow, y: a.y + (b.y - a.y) * t + ((b.x - a.x) / len) * bow }, b];
      }
    }
    const k = 0.14 + rnd() * 0.06;
    let d = '';
    for (let i = 0; i < run.length - 1; i++) {
      const p0 = run[Math.max(0, i - 1)], p1 = run[i], p2 = run[i + 1], p3 = run[Math.min(run.length - 1, i + 2)];
      d += `C${f1(p1.x + (p2.x - p0.x) * k)} ${f1(-(p1.y + (p2.y - p0.y) * k))} ${f1(p2.x - (p3.x - p1.x) * k)} ${f1(-(p2.y - (p3.y - p1.y) * k))} ${f1(p2.x)} ${f1(-p2.y)}`;
    }
    return d;
  }

  function polyPath(poly) {
    const p = poly.pts;
    if (poly.dot || p.length === 1) {
      const a = rnd() * 6.283, r = 14 + rnd() * 24;
      return `M${f1(p[0].x)} ${f1(-p[0].y)}l${f1(Math.cos(a) * r)} ${f1(Math.sin(a) * r)}l${f1(g(7))} ${f1(g(7))}`;
    }
    let d = `M${f1(p[0].x)} ${f1(-p[0].y)}`, run = [p[0]];
    for (let i = 1; i < p.length; i++) {
      run.push(p[i]);
      if (p[i].c || i === p.length - 1) { d += runPath(run); run = [p[i]]; }
    }
    return d;
  }

  // the flick at the end of a letter only stays sometimes when the pen lifts
  function dropFlick(poly) {
    const p = poly.pts;
    if (p.length > 2 && p[p.length - 1].fl && rnd() < 0.6) p.pop();
  }

  // small: an exponent or subscript, written plainly with no joins or loops
  function renderWord(text, small) {
    drift = 0.86 * drift + g(10);
    lean = 0.9 * lean + g(0.02);
    size = 0.85 * size + g(0.022);
    const wordScale = 1 + size + g(0.045);
    const joinP = small ? 0 : Math.min(1, Math.max(0, 0.3 + rnd() * 0.75));
    const climb = 0.012 + g(0.03);            // words run uphill
    const polys = [];
    let penx = 0, wave = 0, exit = null, chain = 0;
    for (let ch of text) {
      ch = ALIAS[ch] || ch;
      const alts = G[ch];
      if (ch === '\u00a0') { if (exit) dropFlick(exit); exit = null; penx += 200 + g(30); continue; }
      if (!alts) { missing.add(ch); if (exit) dropFlick(exit); exit = null; penx += 300; continue; }
      const def = alts[small ? 0 : Math.floor(rnd() * alts.length)];
      // letters do not sit on a ruled line: each one lands a bit above or below the last
      // (a smooth wander with a ceiling, so no single letter jumps out)
      wave = 0.7 * wave + g(small ? 8 : 25);
      wave = Math.max(-64, Math.min(64, wave));
      const gl = drawGlyph(def, penx, drift + wave + Math.max(-50, Math.min(60, climb * penx)), wordScale);
      const first = gl.strokes[0];
      let joined = false;
      // nobody writes a long word in one go: the pen lifts after three or four letters
      if (exit && chain < 2 + Math.floor(rnd() * 2) && ENTRY[ch] && !first.dot && !first.loose && rnd() < joinP * ENTRY[ch]) {
        const a = exit.pts[exit.pts.length - 1], b = first.pts[0], n = first.pts[1];
        const gap = Math.hypot(b.x - a.x, b.y - a.y);
        if (gap < 460 && b.x - a.x > -80) {
          // a hard doubling-back at the entry stays a corner, anything gentler flows
          const v1x = b.x - a.x, v1y = b.y - a.y, v2x = n.x - b.x, v2y = n.y - b.y;
          const cos = (v1x * v2x + v1y * v2y) / ((Math.hypot(v1x, v1y) || 1) * (Math.hypot(v2x, v2y) || 1));
          a.c = false;
          b.c = cos < -0.35;
          exit.pts.push(...first.pts);
          joined = true;
        }
      }
      if (exit && !joined) dropFlick(exit);
      chain = joined ? chain + 1 : 0;
      polys.push(...(joined ? gl.strokes.slice(1) : gl.strokes));
      exit = def.exitIdx < 0 ? null : (def.exitIdx === 0 && joined ? exit : gl.strokes[def.exitIdx]);
      penx += gl.adv;
    }
    if (exit) dropFlick(exit);
    const NS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', `0 -836 ${f1(penx)} 1191`);
    svg.setAttribute('class', text === '\u2605' ? 'w star' : 'w');
    svg.style.width = (penx / 1000).toFixed(3) + 'em';
    const path = document.createElementNS(NS, 'path');
    path.setAttribute('d', polys.map(polyPath).join(''));
    path.setAttribute('stroke-width', f1(PEN * (1 + g(0.07))));
    svg.appendChild(path);
    // where the ink is (viewBox units, y down), so the page can check that no two lines touch
    svg.__t = text;
    svg.__ink = polys.map((p) => p.pts.map((q) => [q.x, -q.y]));
    return svg;
  }

  window.HW = { renderWord, rnd, g, missing };
})();
