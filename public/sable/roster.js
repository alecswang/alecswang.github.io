/* Roster data: fighters, weapons and every move. No logic and no DOM, so adding a fighter means adding data here
   (plus a look in art.js). */
(function (G) {
  'use strict';
  // The game's name and the prefix for saved settings and online rooms. The only other place is the head of index.html.
  G.GAME = { name: 'Sable', id: 'sable' };

  // ---------- move building blocks ----------
  // hit: active from frame `from` up to `to` (counted from the end of startup). box = [x (times facing), y from feet, w, h]
  // d damage, kb base knockback, g knockback growth, ang launch angle. extra: away, pull, fixed
  const H = (from, to, box, d, kb, g, ang, extra) => Object.assign({ from, to, box, d, kb, g, ang }, extra);
  // motion: from frame `at` for `len` frames set velocity (vx is times facing) or gravity scale
  const M = (at, len, o) => Object.assign({ at, len }, o);
  // shot: fired at active frame `at`. x,y from feet; vx,vy velocity; g gravity; life in frames; w,h size
  const S = (at, o) => Object.assign({ at, x: 40, y: -50, vx: 0, vy: 0, g: 0, life: 40, w: 24, h: 24, d: 8, kb: 6, gk: 8, ang: 40, kind: 'orb' }, o);
  const move = (name, s, e, o) => Object.assign({ name, s, e, hits: [], mo: [], shots: [] }, o);

  // simple strike: startup, active, endlag, box, damage, base kb, growth, angle
  const strike = (s, a, e, box, d, kb, g, ang, o) => {
    o = o || {};
    const m = move(o.name || '', s, e, { a, hits: [H(0, a, box, d, kb, g, ang, o.away ? { away: 1 } : null)] });
    if (o.lunge) m.mo.push(M(-s, s + 2, { vx: o.lunge, ground: 1 }));
    if (o.air) m.air = 1;
    return m;
  };

  const SLOTS = ['jab', 'sLt', 'uLt', 'dLt', 'nAir', 'sAir', 'uAir', 'dAir'];
  const lightSet = (rows) => {
    const out = {};
    SLOTS.forEach((k, i) => { const r = rows[i]; out[k] = strike(r[0], r[1], r[2], r[3], r[4], r[5], r[6], r[7], Object.assign({ air: i >= 4 }, r[8])); });
    return out;
  };

  // ---------- weapons: light attacks come from the weapon ----------
  const WEAPONS = {
    fists: { name: 'Unarmed', moves: lightSet([
      [4, 3, 8, [26, -50, 44, 30], 3, 3.5, 3, 35],
      [6, 4, 12, [34, -46, 52, 28], 5, 4.5, 5, 25, { lunge: 7 }],
      [5, 5, 12, [6, -100, 56, 44], 4, 5, 5, 86, { away: 1 }],
      [5, 4, 12, [36, -14, 58, 22], 4, 4, 4, 18],
      [4, 8, 10, [0, -46, 92, 72], 4, 4, 5, 45, { away: 1 }],
      [6, 5, 12, [38, -48, 54, 34], 5, 5, 6, 35],
      [5, 6, 12, [0, -104, 66, 40], 5, 5, 6, 82, { away: 1 }],
      [7, 6, 14, [0, 8, 50, 38], 5, 4, 6, -72]
    ]) },
    sword: { name: 'Sword', moves: lightSet([
      [5, 3, 10, [46, -50, 68, 30], 5, 4, 4, 40],
      [7, 4, 14, [54, -48, 86, 34], 8, 5.5, 8, 28, { lunge: 8 }],
      [6, 6, 13, [14, -104, 86, 58], 7, 6, 8, 85, { away: 1 }],
      [6, 4, 13, [50, -16, 88, 24], 6, 5, 6, 70],
      [5, 9, 11, [0, -50, 132, 88], 7, 5, 7, 45, { away: 1 }],
      [7, 5, 13, [56, -46, 84, 50], 9, 6, 10, 38],
      [6, 7, 13, [8, -112, 96, 48], 8, 6, 9, 84, { away: 1 }],
      [8, 7, 15, [14, 4, 66, 56], 8, 5, 9, -60]
    ]) },
    maul: { name: 'Maul', moves: lightSet([
      [9, 4, 14, [46, -52, 66, 50], 8, 6, 7, 40],
      [11, 5, 18, [58, -44, 76, 46], 11, 7, 11, 32, { lunge: 6 }],
      [10, 6, 17, [8, -112, 84, 60], 10, 7, 10, 88, { away: 1 }],
      [10, 5, 17, [54, -18, 82, 36], 9, 6, 9, 75],
      [8, 10, 15, [0, -50, 126, 94], 9, 6, 9, 50, { away: 1 }],
      [10, 6, 18, [56, -50, 76, 62], 12, 7, 12, 36],
      [9, 7, 17, [0, -118, 94, 50], 10, 7, 11, 86, { away: 1 }],
      [12, 8, 18, [6, 10, 66, 56], 11, 6, 11, -82]
    ]) },
    spear: { name: 'Spear', moves: lightSet([
      [6, 3, 10, [66, -50, 96, 18], 5, 4, 4, 30],
      [9, 4, 15, [78, -46, 126, 22], 8, 6, 8, 22, { lunge: 6 }],
      [7, 6, 13, [10, -128, 40, 92], 7, 6, 8, 89],
      [7, 4, 14, [68, -10, 112, 18], 6, 5, 6, 65],
      [6, 9, 12, [0, -48, 158, 40], 7, 5, 7, 35, { away: 1 }],
      [8, 5, 14, [76, -52, 108, 24], 9, 6, 10, 30],
      [7, 6, 14, [4, -134, 36, 90], 8, 6, 9, 88],
      [9, 7, 16, [10, 20, 34, 80], 8, 6, 9, -86]
    ]) },
    bow: { name: 'Bow', moves: lightSet([
      [6, 3, 11, [48, -52, 62, 26], 4, 4, 4, 40],
      [8, 5, 14, [72, -50, 112, 20], 7, 5, 7, 30],
      [7, 6, 13, [4, -108, 76, 52], 6, 6, 7, 86, { away: 1 }],
      [6, 4, 13, [44, -16, 72, 28], 5, 5, 5, 72],
      [5, 9, 11, [0, -52, 106, 100], 6, 5, 6, 55, { away: 1 }],
      [8, 5, 14, [68, -50, 98, 22], 8, 6, 9, 34],
      [6, 7, 13, [0, -116, 62, 62], 7, 6, 8, 87, { away: 1 }],
      [7, 6, 15, [28, 6, 58, 48], 7, 5, 8, -45]
    ]) },
    gauntlets: { name: 'Gauntlets', moves: lightSet([
      [3, 3, 7, [30, -52, 48, 32], 4, 3.5, 3, 55],
      [5, 6, 11, [36, -46, 64, 36], 7, 5, 7, 35, { lunge: 11 }],
      [4, 6, 10, [12, -96, 52, 52], 6, 6, 7, 84],
      [4, 5, 10, [36, -18, 60, 30], 5, 4, 5, 80],
      [3, 9, 9, [0, -46, 86, 84], 5, 4, 5, 60, { away: 1 }],
      [5, 6, 11, [40, -46, 62, 40], 7, 5, 9, 40],
      [4, 7, 11, [8, -102, 58, 46], 6, 5, 8, 86],
      [5, 8, 13, [8, 6, 48, 46], 7, 5, 8, -68]
    ]) },
    chain: { name: 'Chain', moves: lightSet([
      [7, 4, 11, [64, -50, 90, 24], 4, 4, 4, 150],
      [10, 5, 15, [86, -46, 130, 28], 7, 5, 6, 145, { lunge: 4 }],
      [8, 7, 14, [0, -108, 120, 56], 7, 6, 8, 86, { away: 1 }],
      [8, 5, 14, [72, -10, 118, 20], 5, 4, 5, 110],
      [7, 10, 13, [0, -46, 174, 60], 6, 5, 7, 40, { away: 1 }],
      [9, 6, 15, [76, -48, 116, 38], 8, 6, 10, 32],
      [8, 7, 14, [0, -122, 112, 48], 7, 6, 8, 80, { away: 1 }],
      [9, 8, 17, [34, 14, 44, 70], 8, 6, 9, -55]
    ]) }
  };
  const WEAPON_IDS = ['fists', 'sword', 'maul', 'spear', 'bow', 'gauntlets', 'chain'];

  // Heavy attacks without a weapon, the air heavies, and the recovery. Shared by everyone.
  const COMMON = {
    sHv: strike(15, 5, 23, [46, -50, 66, 40], 11, 7, 13, 38, { lunge: 5 }),
    dHv: strike(13, 6, 23, [0, -18, 140, 30], 9, 6, 11, 22, { away: 1 }),
    sAirHv: strike(11, 5, 20, [48, -48, 72, 46], 12, 8, 15, 42, { air: 1 }),
    dAirHv: strike(8, 40, 16, [0, 0, 66, 52], 12, 7, 14, -80, { air: 1 }),
    rec: strike(3, 14, 12, [0, -92, 74, 74], 9, 7, 8, 80, { air: 1, away: 1 })
  };
  COMMON.dAirHv.pound = 1; COMMON.rec.rec = 1;
  for (const k in COMMON) COMMON[k].heavy = 1;

  // ---------- fighters ----------
  const F = (o) => Object.assign({ airJumps: 2, dodgeCd: 62 }, o);
  const CHARS = {
    gravel: F({ name: 'Gravel', blurb: 'Very hard to launch.', color: '#c8643b', dark: '#7a3d1c', weapons: ['maul', 'gauntlets'],
      w: 72, h: 90, walk: 5.4, air: 4.7, accel: 1.19, airAccel: 0.57, grav: 0.83, fall: 14, ffall: 20.2, jump: 16.5, ajump: 14.4, weight: 1.158, pow: 0.934, spd: 1.08, rise: 17.5, stats: { power: 4, speed: 2, weight: 5 } }),
    juno: F({ name: 'Juno', blurb: 'Good at everything.', color: '#e8336d', dark: '#6d1838', weapons: ['spear', 'sword'],
      w: 58, h: 86, walk: 6.4, air: 5.5, accel: 1.38, airAccel: 0.74, grav: 0.74, fall: 13, ffall: 19, jump: 16.1, ajump: 14, weight: 1.01, pow: 1.073, spd: 1.0, rise: 18, stats: { power: 3, speed: 3, weight: 3 } }),
    wisp: F({ name: 'Wisp', blurb: 'Light and quick in the air.', color: '#0f9f8c', dark: '#0d5a52', weapons: ['spear', 'bow'],
      w: 52, h: 76, walk: 7.6, air: 6.3, accel: 1.69, airAccel: 0.97, grav: 0.63, fall: 11.3, ffall: 17.4, jump: 15.3, ajump: 13.1, weight: 1.012, pow: 1.074, spd: 0.95, rise: 16.4, stats: { power: 2, speed: 5, weight: 1 } }),
    cinder: F({ name: 'Cinder', blurb: 'Dodge comes back sooner.', color: '#ff4d1f', dark: '#5a1408', weapons: ['gauntlets', 'chain'], dodgeCd: 50,
      w: 54, h: 74, walk: 7.3, air: 5.6, accel: 1.88, airAccel: 0.81, grav: 0.87, fall: 14.6, ffall: 21.3, jump: 16.3, ajump: 14.2, weight: 0.899, pow: 0.921, spd: 0.9, rise: 18, stats: { power: 3, speed: 4, weight: 2 } }),
    brine: F({ name: 'Brine', blurb: 'Its air jumps go high.', color: '#1f5fd0', dark: '#0f2f63', weapons: ['maul', 'chain'],
      w: 76, h: 94, walk: 4.9, air: 4.4, accel: 1, airAccel: 0.51, grav: 0.67, fall: 11.9, ffall: 17.9, jump: 16.3, ajump: 15.5, weight: 1.224, pow: 1.066, spd: 1.08, rise: 18.6, stats: { power: 4, speed: 1, weight: 5 } }),
    volt: F({ name: 'Volt', blurb: 'Gets up to speed at once.', color: '#eda900', dark: '#5a4a08', weapons: ['bow', 'gauntlets'],
      w: 60, h: 82, walk: 6.0, air: 5.0, accel: 2.25, airAccel: 0.68, grav: 0.78, fall: 13.5, ffall: 19.6, jump: 15.7, ajump: 13.8, weight: 1.09, pow: 1.019, spd: 1.02, rise: 17.5, stats: { power: 3, speed: 3, weight: 4 } }),
    thorn: F({ name: 'Thorn', blurb: 'Highest first jump.', color: '#3d9b3a', dark: '#24480f', weapons: ['chain', 'spear'],
      w: 60, h: 96, walk: 5.8, air: 5.0, accel: 1.25, airAccel: 0.65, grav: 0.76, fall: 13, ffall: 19, jump: 17.4, ajump: 13.8, weight: 1.02, pow: 1.089, spd: 1.0, rise: 18, stats: { power: 3, speed: 2, weight: 3 } }),
    moth: F({ name: 'Moth', blurb: 'Hold Jump to glide.', color: '#8b5cd6', dark: '#3b2266', weapons: ['bow', 'sword'], glide: 2.6,
      w: 56, h: 80, walk: 5.9, air: 6.6, accel: 1.25, airAccel: 1.08, grav: 0.52, fall: 9.7, ffall: 16.8, jump: 14.2, ajump: 12.5, weight: 0.891, pow: 1.043, spd: 1.01, rise: 15.4, stats: { power: 3, speed: 3, weight: 1 } }),
    rook: F({ name: 'Rook', blurb: 'Big and hard hitting.', color: '#ffb224', dark: '#1d2436', weapons: ['sword', 'maul'],
      w: 66, h: 98, walk: 5.6, air: 5.1, accel: 1.12, airAccel: 0.62, grav: 0.81, fall: 14, ffall: 20.7, jump: 16.7, ajump: 14.2, weight: 1.094, pow: 1.062, spd: 1.03, rise: 18, stats: { power: 4, speed: 2, weight: 4 } }),
    pip: F({ name: 'Pip', blurb: 'Tiny. Dodge comes back sooner.', color: '#ff6fa5', dark: '#7b2f52', weapons: ['maul', 'spear'], dodgeCd: 48,
      w: 46, h: 62, walk: 6.9, air: 5.8, accel: 1.62, airAccel: 0.88, grav: 0.78, fall: 13, ffall: 19, jump: 17.2, ajump: 14.8, weight: 0.99, pow: 1.016, spd: 0.91, rise: 17.5, stats: { power: 2, speed: 4, weight: 1 } })
  };
  const CHAR_IDS = Object.keys(CHARS);

  // ---------- signatures: one set of neutral / side / down per fighter AND weapon ----------
  const SIGS = {
    gravel: {
      maul: {
        n: move('Twin Tremors', 20, 26, { fx: 'rock', hits: [H(0, 5, [0, -20, 110, 44], 9, 6, 10, 75, { away: 1 })],
          shots: [S(2, { x: 60, y: -14, vx: 9, life: 26, w: 44, h: 34, d: 8, kb: 6, gk: 10, ang: 70, slide: 1, pierce: 1, kind: 'wave' }),
            S(2, { x: -60, y: -14, vx: -9, life: 26, w: 44, h: 34, d: 8, kb: 6, gk: 10, ang: 70, slide: 1, pierce: 1, kind: 'wave' })] }),
        s: move('Landslide', 18, 24, { fx: 'rock', armor: [-10, 20], mo: [M(0, 22, { vx: 9 })], hits: [H(0, 22, [44, -46, 76, 84], 15, 8, 16, 32)] }),
        d: move('Bedrock Bell', 14, 24, { fx: 'rock', landAt: 40, mo: [M(0, 14, { vy: -13, vx: 4 }), M(22, 18, { vy: 20, vx: 2, thru: 1 })],
          hits: [H(2, 10, [30, -100, 70, 60], 6, 6, 6, 88), H(40, 48, [0, -24, 230, 56], 14, 8, 15, 66, { away: 1 })], a: 48 })
      },
      gauntlets: {
        n: move('Stone Geyser', 15, 22, { fx: 'rock', hits: [H(0, 6, [70, -30, 58, 60], 4, 5, 0.5, 90, { fixed: 1 }), H(6, 12, [70, -80, 62, 90], 4, 5, 0.5, 90, { fixed: 1 }), H(12, 20, [70, -130, 70, 110], 8, 7, 14, 88)] }),
        s: move('Double Quarry', 11, 22, { fx: 'rock', mo: [M(0, 5, { vx: 8 }), M(12, 5, { vx: 10 })], hits: [H(0, 5, [46, -46, 66, 44], 5, 5, 1, 10, { fixed: 1 }), H(14, 19, [54, -56, 80, 62], 10, 8, 15, 36)] }),
        d: move('Rubble Toss', 16, 26, { fx: 'rock', shots: [
          S(0, { x: 30, y: -60, vx: 4, vy: -12, g: 0.7, life: 80, w: 30, h: 30, d: 6, kb: 5, gk: 8, ang: 60, bounce: 1, kind: 'rock' }),
          S(4, { x: 30, y: -60, vx: 7, vy: -10, g: 0.7, life: 80, w: 34, h: 34, d: 7, kb: 6, gk: 9, ang: 50, bounce: 1, kind: 'rock' }),
          S(8, { x: 30, y: -60, vx: 10, vy: -8, g: 0.7, life: 80, w: 28, h: 28, d: 6, kb: 5, gk: 8, ang: 40, bounce: 1, kind: 'rock' })] })
      }
    },
    juno: {
      spear: {
        n: move('Halo Spin', 12, 20, { fx: 'ribbon', hits: [H(0, 4, [46, -96, 96, 50], 3, 4, 0.5, 105, { fixed: 1 }), H(6, 10, [-46, -96, 96, 50], 3, 4, 0.5, 75, { fixed: 1 }), H(12, 16, [46, -100, 96, 50], 3, 4, 0.5, 105, { fixed: 1 }), H(19, 25, [0, -112, 180, 56], 7, 7, 14, 86, { away: 1 })] }),
        s: move('Comet Thrust', 15, 24, { fx: 'ribbon', mo: [M(0, 8, { vx: 13 })], hits: [H(0, 10, [62, -48, 76, 24], 8, 5, 9, 35), H(0, 10, [130, -48, 62, 34], 15, 9, 16, 34, { sweet: 1 })] }),
        d: move('Spear Vault', 12, 18, { fx: 'ribbon', landAt: 30, mo: [M(0, 10, { vy: -13, vx: 3 }), M(10, 22, { vx: 9 })], hits: [H(0, 6, [26, -30, 50, 60], 4, 6, 3, 85), H(14, 32, [34, -20, 66, 56], 11, 7, 13, 40)] })
      },
      sword: {
        n: move('Sunrise Cut', 11, 26, { fx: 'ribbon', mo: [M(0, 12, { vy: -10, vx: 2 })], hits: [H(0, 5, [46, -50, 80, 70], 5, 6, 1, 88, { fixed: 1 }), H(6, 14, [20, -104, 100, 74], 10, 8, 14, 84)] }),
        s: move('Ribbon Step', 16, 24, { fx: 'ribbon', inv: [0, 8], mo: [M(0, 8, { vx: 27 })], hits: [H(0, 9, [0, -46, 110, 56], 12, 7, 14, 68)] }),
        d: move('Mirror Sweep', 10, 22, { fx: 'ribbon', hits: [H(0, 5, [66, -18, 126, 30], 6, 6, 3, 100), H(10, 15, [-66, -18, 126, 30], 6, 6, 3, 80), H(19, 24, [0, -40, 190, 60], 6, 7, 12, 55, { away: 1 })] })
      }
    },
    wisp: {
      spear: {
        n: move('Updraft Lance', 13, 22, { fx: 'wind', mo: [M(0, 18, { vy: -9, vx: 0 })], hits: [H(0, 5, [0, -96, 46, 110], 3, 9, 0.5, 90, { fixed: 1 }), H(6, 11, [0, -96, 46, 110], 3, 9, 0.5, 90, { fixed: 1 }), H(13, 20, [0, -112, 70, 120], 8, 8, 13, 86)] }),
        s: move('Gale Javelin', 17, 24, { fx: 'wind', mo: [M(0, 8, { vx: -5 })], shots: [S(0, { x: 56, y: -46, vx: 21, life: 34, w: 74, h: 16, d: 13, kb: 7, gk: 13, ang: 30, pierce: 1, kind: 'javelin' })] }),
        d: move('Dust Devil', 16, 26, { fx: 'wind', hits: [H(0, 4, [30, -20, 80, 36], 4, 5, 3, 80)],
          shots: [S(4, { x: 50, y: -40, vx: 3.2, life: 75, w: 56, h: 92, d: 3, kb: 6, gk: 1.5, ang: 92, rehit: 14, pierce: 1, slide: 1, kind: 'twister' })] })
      },
      bow: {
        n: move('Arrow Shower', 14, 20, { fx: 'wind', shots: [
          S(0, { x: 10, y: -80, vx: 2.2, vy: -17, g: 0.62, life: 75, w: 18, h: 34, d: 6, kb: 5, gk: 8, ang: -70, kind: 'arrow' }),
          S(6, { x: 10, y: -80, vx: 4, vy: -17, g: 0.62, life: 75, w: 18, h: 34, d: 6, kb: 5, gk: 8, ang: 80, kind: 'arrow' }),
          S(12, { x: 10, y: -80, vx: 5.8, vy: -17, g: 0.62, life: 75, w: 18, h: 34, d: 6, kb: 5, gk: 8, ang: 60, kind: 'arrow' })], hits: [H(0, 4, [10, -106, 52, 48], 4, 6, 6, 88)] }),
        s: move('Split Breeze', 18, 22, { fx: 'wind', shots: [
          S(0, { x: 44, y: -46, vx: 15, vy: -4.5, life: 30, w: 34, h: 14, d: 6, kb: 6, gk: 10, ang: 50, kind: 'arrow' }),
          S(0, { x: 44, y: -46, vx: 16, life: 30, w: 34, h: 14, d: 7, kb: 6, gk: 11, ang: 35, kind: 'arrow' }),
          S(0, { x: 44, y: -46, vx: 15, vy: 4.5, life: 30, w: 34, h: 14, d: 6, kb: 6, gk: 10, ang: 20, kind: 'arrow' })] }),
        d: move('Tailwind Flip', 9, 20, { fx: 'wind', mo: [M(0, 7, { vy: -11, vx: -11 })], hits: [H(0, 8, [34, -34, 76, 66], 6, 7, 6, 70)],
          shots: [S(10, { x: 30, y: -50, vx: 12, vy: 9, life: 36, w: 24, h: 24, d: 9, kb: 6, gk: 11, ang: 45, kind: 'arrow' })] })
      }
    },
    cinder: {
      gauntlets: {
        n: move('Flashpoint', 17, 30, { fx: 'fire', hits: [H(0, 6, [0, -48, 168, 136], 17, 8, 17, 60, { away: 1 })] }),
        s: move('Blaze Rush', 8, 22, { fx: 'fire', mo: [M(0, 24, { vx: 7 })], hits: [H(0, 3, [40, -44, 62, 40], 2, 6.5, 0.3, 12, { fixed: 1 }), H(5, 8, [40, -56, 62, 40], 2, 6.5, 0.3, 12, { fixed: 1 }), H(10, 13, [40, -38, 62, 40], 2, 6.5, 0.3, 12, { fixed: 1 }), H(15, 18, [40, -52, 62, 40], 2, 6.5, 0.3, 12, { fixed: 1 }), H(22, 26, [48, -50, 74, 56], 7, 8, 14, 45)] }),
        d: move('Coal Dive', 10, 20, { fx: 'fire', landAt: 36, mo: [M(0, 12, { vy: -12, vx: 1 }), M(16, 20, { vy: 15, vx: 14, thru: 1 })], hits: [H(16, 36, [20, -18, 56, 54], 9, 7, 10, 45), H(36, 43, [0, -30, 144, 72], 9, 8, 12, 78, { away: 1 })], a: 43 })
      },
      chain: {
        n: move('Firewheel', 14, 22, { fx: 'fire', hits: [H(0, 5, [78, -48, 100, 64], 3, 5, 1, 150, { fixed: 1 }), H(7, 12, [0, -126, 140, 56], 3, 5, 1, 90, { fixed: 1 }), H(14, 19, [-78, -48, 100, 64], 3, 5, 1, 30, { fixed: 1 }), H(21, 28, [0, -50, 210, 76], 8, 8, 14, 48, { away: 1 })] }),
        s: move('Comet Lash', 14, 34, { fx: 'fire', shots: [S(0, { x: 40, y: -50, vx: 17, ret: 0.95, life: 37, w: 48, h: 48, d: 8, kb: 6, gk: 9, ang: 55, rehit: 16, pierce: 1, leash: 1, kind: 'fireball' })] }),
        d: move('Ember Snare', 14, 18, { fx: 'fire', hits: [H(0, 4, [0, -16, 90, 30], 4, 5, 3, 80, { away: 1 })], shots: [
          S(2, { x: 70, y: -20, vx: 6, vy: -7, g: 0.7, life: 270, w: 30, h: 22, d: 11, kb: 7, gk: 12, ang: 82, rest: 1, arm: 26, boom: { w: 92, h: 84, t: 8 }, kind: 'mine' }),
          S(2, { x: -70, y: -20, vx: -6, vy: -7, g: 0.7, life: 270, w: 30, h: 22, d: 11, kb: 7, gk: 12, ang: 82, rest: 1, arm: 26, boom: { w: 92, h: 84, t: 8 }, kind: 'mine' })] })
      }
    },
    brine: {
      maul: {
        n: move('Anchor Fall', 18, 28, { fx: 'water', hits: [H(0, 5, [40, -96, 62, 70], 4, 5, 5, 88)],
          shots: [S(4, { x: 130, y: -430, vy: 6, g: 1.1, life: 40, w: 66, h: 84, d: 16, kb: 8, gk: 16, ang: -70, pierce: 1, boom: { w: 150, h: 60, t: 6 }, kind: 'anchor' })] }),
        s: move('Breaker', 22, 26, { fx: 'water', shots: [S(0, { x: 46, y: -36, vx: 6.5, life: 52, w: 44, h: 50, grow: 1.5, d: 13, kb: 8, gk: 13, ang: 52, slide: 1, pierce: 1, kind: 'breaker' })] }),
        d: move('Maelstrom', 16, 28, { fx: 'water', armor: [0, 30], hits: [H(0, 5, [0, -40, 300, 96], 2, 6, 0.2, 10, { pull: 1, fixed: 1 }), H(9, 14, [0, -40, 260, 96], 2, 6, 0.2, 10, { pull: 1, fixed: 1 }), H(18, 23, [0, -40, 220, 96], 2, 6, 0.2, 10, { pull: 1, fixed: 1 }), H(30, 36, [0, -56, 170, 130], 10, 8, 15, 76, { away: 1 })] })
      },
      chain: {
        n: move('Harpoon Haul', 17, 28, { fx: 'water', shots: [S(0, { x: 40, y: -52, vx: 19, ret: 0.9, life: 40, w: 38, h: 22, d: 8, kb: 14, gk: 1, ang: 22, pull: 1, leash: 1, pierce: 1, kind: 'harpoon' })] }),
        s: move('Keel Swing', 22, 28, { fx: 'water', armor: [-8, 12], hits: [H(0, 5, [-86, -92, 90, 70], 14, 8, 15, 125), H(5, 10, [0, -150, 140, 64], 14, 8, 15, 80), H(10, 17, [94, -76, 104, 104], 16, 9, 16, 38), H(17, 22, [92, -18, 100, 44], 12, 7, 13, -45)] }),
        d: move('Bubble Trap', 15, 22, { fx: 'water', shots: [S(2, { x: 80, y: -30, vx: 0.8, vy: -1.7, life: 150, w: 70, h: 70, d: 7, kb: 11, gk: 2, ang: 90, kind: 'bubble' })], hits: [H(0, 6, [58, -20, 70, 40], 5, 6, 6, 80)] })
      }
    },
    volt: {
      bow: {
        n: move('Seeker Orb', 16, 22, { fx: 'bolt', shots: [S(0, { x: 40, y: -60, vx: 4.2, life: 130, w: 40, h: 40, d: 10, kb: 6, gk: 10, ang: 55, home: 0.22, kind: 'orb' })] }),
        s: move('Rail Shot', 30, 30, { fx: 'bolt', hits: [H(0, 4, [340, -50, 610, 20], 16, 8, 16, 30)], mo: [M(2, 8, { vx: -8 })] }),
        d: move('Sky Spark', 24, 24, { fx: 'bolt', hits: [H(0, 4, [210, -26, 70, 52], 4, 6, 1, 90, { fixed: 1 }), H(12, 17, [210, -200, 74, 410], 13, 8, 15, 84), H(12, 17, [34, -50, 50, 50], 5, 5, 6, 45)] })
      },
      gauntlets: {
        n: move('Overload', 12, 24, { fx: 'bolt', hits: [H(0, 4, [0, -44, 84, 84], 3, 4, 0.5, 70, { fixed: 1, away: 1 }), H(8, 12, [0, -44, 126, 122], 3, 4, 0.5, 70, { fixed: 1, away: 1 }), H(16, 22, [0, -44, 178, 164], 8, 7, 14, 68, { away: 1 })] }),
        s: move('Blink Strike', 14, 24, { fx: 'bolt', mo: [M(2, 1, { tp: 170 })], hits: [H(3, 9, [34, -50, 70, 50], 13, 8, 15, 36)] }),
        d: move('Ground Wire', 11, 22, { fx: 'bolt', hits: [H(0, 5, [0, -16, 76, 36], 5, 5, 4, 85, { away: 1 })], shots: [
          S(2, { x: 34, y: -10, vx: 15, life: 20, w: 46, h: 20, d: 8, kb: 7, gk: 8, ang: 84, slide: 1, pierce: 1, kind: 'spark' }),
          S(2, { x: -34, y: -10, vx: -15, life: 20, w: 46, h: 20, d: 8, kb: 7, gk: 8, ang: 84, slide: 1, pierce: 1, kind: 'spark' })] })
      }
    },
    thorn: {
      chain: {
        n: move('Bramble Gate', 16, 24, { fx: 'vine', hits: [H(0, 7, [100, -76, 56, 156], 12, 7, 14, 95), H(0, 7, [-100, -76, 56, 156], 12, 7, 14, 85), H(9, 14, [0, -130, 180, 46], 6, 6, 8, 88)] }),
        s: move('Vine Reel', 14, 22, { fx: 'vine', mo: [M(12, 10, { vx: 16 })], hits: [H(0, 6, [160, -52, 220, 24], 5, 7, 0.5, 160, { fixed: 1 }), H(12, 24, [36, -48, 70, 60], 10, 8, 13, 46)] }),
        d: move('Root March', 14, 24, { fx: 'vine', hits: [H(0, 5, [70, -30, 58, 66], 8, 7, 8, 92), H(9, 14, [150, -42, 62, 92], 9, 7, 10, 92), H(18, 23, [234, -56, 68, 120], 11, 8, 13, 88)] })
      },
      spear: {
        n: move('Sapling Spire', 24, 26, { fx: 'vine', armor: [-12, 6], hits: [H(0, 4, [34, -90, 50, 184], 7, 8, 2, 90, { fixed: 1 }), H(6, 16, [34, -200, 66, 130], 11, 8, 15, 89)] }),
        s: move('Thorn Stream', 13, 22, { fx: 'vine', shots: [0, 5, 10, 15, 20].map((t, i) => S(t, { x: 56, y: -52 + (i % 2) * 14, vx: 17, life: 20, w: 30, h: 12, d: 3, kb: 4, gk: i === 4 ? 9 : 1, ang: 30, kind: 'thorn' })) }),
        d: move('Seed Vault', 10, 18, { fx: 'vine', mo: [M(0, 9, { vy: -12, vx: -9 })], hits: [H(0, 6, [50, -20, 110, 34], 6, 6, 6, 70)],
          shots: [S(0, { x: 20, y: -30, vx: 1, vy: -2, g: 0.8, life: 200, w: 26, h: 26, d: 12, kb: 8, gk: 13, ang: 88, rest: 1, arm: 45, boom: { w: 70, h: 170, t: 10 }, kind: 'seed' })] })
      }
    },
    moth: {
      bow: {
        n: move('Moonfall', 20, 26, { fx: 'dust', shots: [S(0, { x: 30, y: -100, vx: 4.6, vy: -11, g: 0.36, life: 120, w: 62, h: 62, d: 14, kb: 8, gk: 14, ang: 70, boom: { w: 140, h: 120, t: 9 }, kind: 'moon' })] }),
        s: move('Crescent Return', 14, 24, { fx: 'dust', shots: [S(0, { x: 40, y: -48, vx: 13, ret: 0.46, life: 58, w: 44, h: 40, d: 9, kb: 6, gk: 10, ang: 50, rehit: 26, pierce: 1, kind: 'crescent' })] }),
        d: move('Dust Veil', 12, 22, { fx: 'dust', mo: [M(0, 10, { vx: -6 })], shots: [S(0, { x: 30, y: -40, life: 90, w: 140, h: 90, d: 2.5, kb: 3.4, gk: 1, ang: 88, rehit: 18, pierce: 1, kind: 'cloud' })] })
      },
      sword: {
        n: move('Lantern Waltz', 12, 22, { fx: 'dust', mo: [M(0, 8, { vy: -7, vx: 0 }), M(8, 24, { vy: -1.5, vx: 2.5 })], hits: [H(0, 5, [34, -54, 96, 62], 4, 6, 1, 110, { fixed: 1 }), H(11, 16, [-34, -54, 96, 62], 4, 6, 1, 70, { fixed: 1 }), H(24, 30, [0, -52, 156, 96], 9, 7, 14, 76, { away: 1 })] }),
        s: move('Silk Dive', 13, 22, { fx: 'dust', landAt: 34, mo: [M(0, 8, { vy: -11, vx: 5 }), M(10, 24, { vy: 6, vx: 13 })], hits: [H(10, 34, [40, -32, 74, 48], 13, 7, 14, 38), H(34, 39, [30, -20, 100, 40], 6, 6, 8, 60)], a: 39 }),
        d: move('Wingbeat', 10, 24, { fx: 'dust', hits: [H(0, 8, [90, -50, 128, 100], 4, 10, 6, 28), H(0, 8, [-90, -50, 128, 100], 4, 10, 6, 28, { away: 1 })] })
      }
    },
    rook: {
      sword: {
        n: move('Perch Guard', 8, 24, { fx: 'steel', armor: [0, 22], hits: [H(24, 30, [62, -68, 122, 120], 17, 8, 17, 46)] }),
        s: move('Quill Slash', 15, 24, { fx: 'steel', mo: [M(0, 6, { vx: 8 })], hits: [H(0, 5, [62, -52, 104, 48], 7, 6, 6, 50)], shots: [
          S(8, { x: 80, y: -70, vx: 12, vy: -2, g: 0.2, life: 18, w: 30, h: 14, d: 4, kb: 4, gk: 5, ang: 40, kind: 'feather' }),
          S(12, { x: 80, y: -50, vx: 13, g: 0.2, life: 18, w: 30, h: 14, d: 4, kb: 4, gk: 5, ang: 40, kind: 'feather' }),
          S(16, { x: 80, y: -30, vx: 12, vy: 2, life: 18, w: 30, h: 14, d: 4, kb: 5, gk: 8, ang: 40, kind: 'feather' })] }),
        d: move('Headsman Drop', 16, 30, { fx: 'steel', landAt: 46, mo: [M(0, 18, { vy: -15, vx: 5 }), M(18, 8, { vy: 0, vx: 0 }), M(26, 20, { vy: 24, vx: 0, thru: 1 })], hits: [H(26, 46, [8, -6, 56, 90], 14, 7, 14, -84), H(46, 52, [0, -22, 150, 50], 10, 7, 12, 70, { away: 1 })], a: 52 })
      },
      maul: {
        n: move('Tower Bell', 28, 30, { fx: 'steel', armor: [-14, 10], hits: [H(0, 4, [-30, -130, 100, 90], 18, 9, 18, 95), H(4, 9, [44, -128, 120, 96], 18, 9, 18, 72), H(9, 16, [86, -40, 108, 92], 18, 9, 18, 40)] }),
        s: move('Iron Charge', 20, 30, { fx: 'steel', armor: [0, 30], mo: [M(0, 30, { vx: 12.5 })], hits: [H(0, 14, [30, -50, 64, 86], 11, 7, 11, 58), H(14, 32, [30, -50, 58, 80], 8, 6, 9, 45)] }),
        d: move('Crow Call', 18, 24, { fx: 'steel', shots: [
          S(0, { x: -60, y: -330, vx: 9, vy: 7, life: 60, w: 44, h: 30, d: 6, kb: 5, gk: 8, ang: -50, pierce: 1, kind: 'crow' }),
          S(9, { x: 20, y: -350, vx: 9, vy: 7.5, life: 60, w: 44, h: 30, d: 6, kb: 5, gk: 8, ang: 20, pierce: 1, kind: 'crow' }),
          S(18, { x: 100, y: -370, vx: 9, vy: 8, life: 60, w: 44, h: 30, d: 6, kb: 6, gk: 10, ang: 40, pierce: 1, kind: 'crow' })], hits: [H(0, 5, [40, -40, 80, 60], 6, 6, 6, 55)] })
      }
    },
    pip: {
      maul: {
        n: move('Jack Spring', 12, 24, { fx: 'gear', mo: [M(0, 14, { vy: -15, vx: 1 })], hits: [H(0, 6, [0, -82, 74, 66], 7, 9, 2, 90, { fixed: 1 }), H(8, 18, [6, -90, 104, 70], 9, 8, 14, 82, { away: 1 })] }),
        s: move('Whirligig', 16, 28, { fx: 'gear', mo: [M(0, 32, { vx: 6 })], hits: [H(0, 4, [46, -36, 72, 52], 3, 6, 0.5, 20, { fixed: 1 }), H(7, 11, [-46, -36, 72, 52], 3, 6, 0.5, 160, { fixed: 1 }), H(14, 18, [46, -36, 72, 52], 3, 6, 0.5, 20, { fixed: 1 }), H(21, 25, [-46, -36, 72, 52], 3, 6, 0.5, 160, { fixed: 1 }), H(29, 34, [0, -38, 172, 62], 7, 8, 14, 42, { away: 1 })] }),
        d: move('Hop Anvil', 17, 24, { fx: 'gear', shots: [S(0, { x: 36, y: -90, vx: 5.5, vy: -7, g: 0.85, life: 110, w: 46, h: 40, d: 10, kb: 7, gk: 11, ang: 68, bounce: 3, bouncy: 0.82, rehit: 30, pierce: 1, kind: 'anvil' })] })
      },
      spear: {
        n: move('Bottle Rocket', 16, 22, { fx: 'gear', hits: [H(0, 4, [14, -74, 48, 60], 4, 6, 4, 88)], shots: [S(2, { x: 16, y: -80, vx: 1.2, vy: -13, life: 26, w: 22, h: 44, d: 12, kb: 7, gk: 13, ang: 75, boom: { w: 170, h: 150, t: 12 }, boomAtEnd: 1, kind: 'rocket' })] }),
        s: move('Pogo Pike', 10, 20, { fx: 'gear', mo: [M(0, 7, { vy: -7, vx: 8 }), M(12, 4, { vy: -8, vx: 8 }), M(26, 4, { vy: -9, vx: 8 })], a: 44,
          hits: [H(6, 14, [28, -8, 36, 66], 4, 6, 1, 75, { fixed: 1 }), H(20, 28, [28, -8, 36, 66], 4, 6, 1, 75, { fixed: 1 }), H(34, 44, [34, -14, 46, 72], 8, 7, 14, 55)] }),
        d: move('Windup Critter', 15, 22, { fx: 'gear', shots: [S(0, { x: 36, y: -16, vx: 3.6, g: 0.9, life: 200, w: 40, h: 34, d: 10, kb: 7, gk: 11, ang: 74, slide: 1, arm: 10, boom: { w: 100, h: 90, t: 8 }, boomAtEnd: 1, kind: 'critter' })], hits: [H(0, 4, [32, -20, 50, 34], 3, 4, 3, 70)] })
      }
    }
  };

  // ---------- flatten into one move table ----------
  const MOVES = {};
  function finish(m) {
    let a = m.a || 0;
    for (const h of m.hits) a = Math.max(a, h.to);
    for (const h of m.mo) a = Math.max(a, h.at + h.len);
    for (const h of m.shots) a = Math.max(a, h.at + 1);
    m.a = Math.max(2, a);
  }
  for (const k in COMMON) MOVES[k] = COMMON[k];
  for (const w of WEAPON_IDS) for (const k of SLOTS) { const m = WEAPONS[w].moves[k]; m.weapon = w; m.slot = k; MOVES[w + '.' + k] = m; }
  for (const c of CHAR_IDS) for (const w of CHARS[c].weapons) for (const d of ['n', 's', 'd']) {
    const m = SIGS[c][w][d];
    m.sig = 1; m.heavy = 1; m.owner = c; m.weapon = w; m.slot = d;
    MOVES[c + '.' + w + '.' + d] = m;
  }
  for (const k in MOVES) finish(MOVES[k]);

  G.UDR = { CHARS, CHAR_IDS, WEAPONS, WEAPON_IDS, MOVES, SIGS, SLOTS };
})(typeof window !== 'undefined' ? window : globalThis);
