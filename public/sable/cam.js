/* The match camera: where to look and how far out. Pure, so tests can run it. */
{
  'use strict';
  const G = typeof window !== 'undefined' ? window : globalThis;

  const OUT = 0.11, IN = 0.3, PAN = 0.11; // seconds; each is applied twice, which eases in and out and never overshoots
  const HOLD = 2.5; // how long a closer framing has to stay possible before the camera takes it
  const make = () => ({ x: 0, y: -150, z: 0.5, x1: 0, y1: -150, z1: 0.5, want: 0.5, hold: 0, low: 0, size: '', seen: false });

  // what would frame this view right now
  function frameFor(view, W, H) {
    const live = view ? view.p.filter(p => !p.respawn) : [];
    let x1 = -450, x2 = 450, y1 = -420, y2 = 60;
    if (live.length) {
      const pad = view.p.length > 2 ? 170 : 220;
      x1 = Math.min(...live.map(p => p.x)) - pad; x2 = Math.max(...live.map(p => p.x)) + pad;
      y1 = Math.min(...live.map(p => p.y)) - pad - 60; y2 = Math.max(...live.map(p => p.y)) + 130;
      x1 = Math.min(x1, -500); x2 = Math.max(x2, 500); y1 = Math.min(y1, -380); y2 = Math.max(y2, 90);
    }
    const b = G.UD.world(view || {}).blast; // each stage has its own edges
    x1 = Math.max(x1, b.l - 50); x2 = Math.min(x2, b.r + 50); y1 = Math.max(y1, b.t + 30); y2 = Math.min(y2, b.b);
    const zmax = Math.min(W / 1060, H / 610), zmin = Math.min(W / (b.r - b.l + 100), H / (b.b - b.t - 240));
    const z = Math.min(W / Math.max(1, x2 - x1), H / Math.max(1, y2 - y1));
    return { x: (x1 + x2) / 2, y: (y1 + y2) / 2, z: Math.max(zmin, Math.min(zmax, z)), zmin, zmax };
  }

  function step(c, view, W, H, dt) {
    const f = frameFor(view, W, H), size = W + 'x' + H;
    // a new match or a resized window starts on its framing, with nothing to travel from
    if (c.size !== size || (view && !c.seen)) {
      Object.assign(c, { x: f.x, y: f.y, z: f.z, x1: f.x, y1: f.y, z1: f.z, want: f.z, hold: 0, size, seen: !!view });
      return c;
    }
    // Pull back at once, with a little room to spare. Close in only after the fight has stayed small for a while,
    // so that a jump, a knockout or a respawn doesn't pump the view in and out.
    if (f.z < c.want) { c.want = Math.max(f.zmin, f.z * 0.9); c.hold = 0; }
    else if (f.z > c.want * 1.18 || (f.z > f.zmax - 1e-6 && c.want < f.zmax)) {
      c.low = c.hold ? Math.min(c.low, f.z) : f.z; c.hold += dt;
      if (c.hold > HOLD) { c.want = c.low >= f.zmax - 1e-6 ? f.zmax : c.low * 0.95; c.hold = 0; }
    } else c.hold = 0;
    const toward = (a, b, tau) => a + (b - a) * (1 - Math.exp(-dt / tau));
    const tau = c.want < c.z ? OUT : IN;
    c.z1 = toward(c.z1, c.want, tau); c.z = toward(c.z, c.z1, tau);
    c.x1 = toward(c.x1, f.x, PAN); c.x = toward(c.x, c.x1, PAN);
    c.y1 = toward(c.y1, f.y, PAN); c.y = toward(c.y, c.y1, PAN);
    return c;
  }
  // forget the last match
  const reset = c => { c.seen = false; c.size = ''; };

  G.UDC = { make, frameFor, step, reset };
}
