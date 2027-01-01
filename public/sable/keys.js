/* Keyboard binds. Bound by physical key (event.code), shown by the name on the player's keyboard, saved in this
   browser only. Binds only decide which local key drives which local control, so they never reach an online opponent. */
(function (G) {
  'use strict';
  const STORE = G.GAME.id + '-keys';
  // settings saved under the old storage names move across once
  try {
    for (const k of ['keys', 'mute', 'pick', 'touch']) {
      const was = G.localStorage.getItem('ud-' + k), name = G.GAME.id + '-' + k;
      if (was === null) continue;
      if (G.localStorage.getItem(name) === null) G.localStorage.setItem(name, was);
      G.localStorage.removeItem('ud-' + k);
    }
  } catch (e) {}
  const MOVES = [['l', 'Move left'], ['r', 'Move right'], ['u', 'Aim up'], ['d', 'Down'], ['j', 'Jump'], ['lt', 'Light'], ['hv', 'Heavy'], ['dg', 'Dodge'], ['th', 'Throw']];
  const GROUPS = [
    { id: 'p1', title: 'Player 1', actions: MOVES, def: ['KeyA', 'KeyD', 'KeyW', 'KeyS', 'Space', 'KeyJ', 'KeyK', 'KeyL', 'KeyU'] },
    { id: 'p2', title: 'Player 2, same keyboard', actions: MOVES, def: ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Enter', 'Comma', 'Period', 'Slash', 'KeyM'] },
    { id: 'range', title: 'Practice range', actions: [['w1', 'First weapon'], ['w2', 'Second weapon'], ['w0', 'Unarmed'], ['reset', 'Reset'], ['dummy', 'Dummy still or fighting'], ['fighter', 'Change fighter']], def: ['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6'] }
  ];
  const RESERVED = /^(Escape|Tab|MetaLeft|MetaRight|OSLeft|OSRight|ContextMenu|F\d+)$/; // the browser or the pause menu needs these
  const NAMES = { Space: 'Space', Enter: 'Enter', NumpadEnter: 'Numpad Enter', Backspace: 'Backspace', ArrowLeft: 'Left arrow', ArrowRight: 'Right arrow', ArrowUp: 'Up arrow', ArrowDown: 'Down arrow',
    Comma: 'Comma', Period: 'Period', Slash: 'Slash', Semicolon: 'Semicolon', Quote: 'Quote', BracketLeft: '[', BracketRight: ']', Backslash: 'Backslash', Minus: 'Minus', Equal: 'Equals', Backquote: 'Backtick', CapsLock: 'Caps Lock',
    ShiftLeft: 'Left Shift', ShiftRight: 'Right Shift', ControlLeft: 'Left Ctrl', ControlRight: 'Right Ctrl', AltLeft: 'Left Alt', AltRight: 'Right Alt' };
  const layout = {}; // code -> what this keyboard prints on that key, when the browser will tell us
  const baseName = (code) => NAMES[code] || layout[code] || code.replace(/^Key|^Digit/, '').replace(/^Numpad/, 'Numpad ');
  // what to call a key that was just pressed: letters and digits use the character on the player's own keyboard
  const nameFrom = (e) => !NAMES[e.code] && !/^Numpad/.test(e.code) && e.key && e.key.length === 1 && e.key.trim() ? e.key.toUpperCase() : null;

  const defaults = () => { const o = {}; for (const g of GROUPS) { o[g.id] = {}; g.actions.forEach((a, i) => { o[g.id][a[0]] = { code: g.def[i], name: null }; }); } return o; };
  let binds = defaults();
  const slots = () => GROUPS.flatMap(g => g.actions.map(a => [g, a[0], a[1]]));

  function load() {
    try {
      const saved = JSON.parse(G.localStorage.getItem(STORE));
      if (!saved) return;
      const next = defaults(), used = new Set();
      for (const [g, a] of slots()) {
        const s = saved[g.id] && saved[g.id][a];
        if (s && typeof s.code === 'string' && s.code && !RESERVED.test(s.code)) next[g.id][a] = { code: s.code, name: typeof s.name === 'string' ? s.name.slice(0, 12) : null };
        if (used.has(next[g.id][a].code)) return; // a damaged save: keep the defaults
        used.add(next[g.id][a].code);
      }
      binds = next;
    } catch (e) { /* storage blocked or unreadable: defaults, for this visit only */ }
  }
  let saved = true;
  function save() { try { G.localStorage.setItem(STORE, JSON.stringify(binds)); saved = true; } catch (e) { saved = false; } }

  const code = (group, action) => binds[group][action].code;
  const label = (group, action) => { const b = binds[group][action]; return b.name || baseName(b.code); };
  const map = (group) => { const o = {}; for (const k in binds[group]) o[k] = binds[group][k].code; return o; };
  function find(c) { for (const [g, a, title] of slots()) if (binds[g.id][a].code === c) return { group: g.id, action: a, title, who: g.title }; return null; }

  // Give a key to an action. If something else had it, the two swap, and the message says so.
  function set(group, action, c, name) {
    if (RESERVED.test(c)) return { ok: false, msg: 'That key is taken by the game or the browser. Try another.' };
    const other = find(c), mine = binds[group][action];
    let msg = '';
    if (other && !(other.group === group && other.action === action)) {
      binds[other.group][other.action] = { code: mine.code, name: mine.name };
      binds[group][action] = { code: c, name };
      msg = `${label(group, action)} was used by ${other.who}: ${other.title}. The two keys have swapped, so that is now ${label(other.group, other.action)}.`;
    } else binds[group][action] = { code: c, name };
    save();
    if (!saved) msg += ' This browser will not save it, so it lasts until you close the page.';
    return { ok: true, msg };
  }
  function reset() { binds = defaults(); try { G.localStorage.removeItem(STORE); } catch (e) {} }

  load();
  try { if (G.navigator.keyboard && G.navigator.keyboard.getLayoutMap) G.navigator.keyboard.getLayoutMap().then(m => { m.forEach((v, k) => { if (v.length === 1 && v.trim()) layout[k] = v.toUpperCase(); }); if (G.UDK.onlayout) G.UDK.onlayout(); }).catch(() => {}); } catch (e) {}

  G.UDK = { GROUPS, code, label, map, find, set, reset, load, nameFrom, onlayout: null };
})(typeof window !== 'undefined' ? window : globalThis);
