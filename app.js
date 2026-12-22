import { computeGame, newRound, roundPoints, comboPoints, FULL_DECK_TOTAL, LAST_TRICK, DEFAULT_SETTINGS } from './scoring.js';
import * as store from './store.js';
import { randomTeamName } from './names.js';

const S = store.state();
const $ = (s) => document.querySelector(s);
const app = $('#app');
const layer = $('#layer');

// ---------- small helpers ----------
function h(tag, attrs, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') e.className = v;
    else if (k === 'value') e.value = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat(9)) {
    if (c == null || c === false) continue;
    e.append(c.nodeType ? c : document.createTextNode(c));
  }
  return e;
}
const sign = (n) => (n > 0 ? '+' + n : n < 0 ? '−' + Math.abs(n) : '0');
const fmt = (n) => (n < 0 ? '−' + Math.abs(n) : String(n));
let toastTimer;
function toast(msg, undo = null) {
  const t = $('#toast');
  t.replaceChildren(h('span', null, msg));
  if (undo) t.append(h('button', { class: 'undo', onclick: () => { t.classList.remove('on', 'act'); clearTimeout(toastTimer); undo(); } }, 'Undo'));
  t.classList.add('on'); t.classList.toggle('act', !!undo);
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('on', 'act'), undo ? 5000 : 2600);
}

// Swipe a row left to delete it (with an Undo button in the toast).
function swipeRow(content, onDelete) {
  const row = h('div', { class: 'swipe' }, h('div', { class: 'bin' }, '🗑 Delete'), content);
  let x0 = 0, y0 = 0, dx = 0, drag = false, decided = false, id = null;
  const set = (v, anim) => { content.style.transition = anim ? 'transform .2s' : 'none'; content.style.transform = v ? `translateX(${v}px)` : ''; row.classList.toggle('open', v < -8); };
  content.addEventListener('pointerdown', (e) => { x0 = e.clientX; y0 = e.clientY; dx = 0; drag = false; decided = false; id = e.pointerId; });
  content.addEventListener('pointermove', (e) => {
    if (e.pointerId !== id) return;
    const mx = e.clientX - x0, my = e.clientY - y0;
    if (!decided && (Math.abs(mx) > 8 || Math.abs(my) > 8)) { decided = true; drag = Math.abs(mx) > Math.abs(my) && mx < 0; if (drag) content.setPointerCapture(id); }
    if (drag) { dx = Math.min(0, mx); set(dx); }
  });
  const end = () => {
    if (!drag) { id = null; return; }
    const w = content.offsetWidth;
    if (dx < -w * 0.35) { content.style.transition = 'transform .2s'; content.style.transform = `translateX(${-w - 20}px)`; setTimeout(onDelete, 180); }
    else set(0, true);
    id = null;
  };
  content.addEventListener('pointerup', end);
  content.addEventListener('pointercancel', () => { drag = false; set(0, true); id = null; });
  content.addEventListener('click', (e) => { if (drag || dx < -8) { e.stopImmediatePropagation(); e.preventDefault(); drag = false; dx = 0; } }, true);
  return row;
}

function deleteGame(g) {
  const idx = S.games.indexOf(g);
  if (idx < 0) return;
  const wasCurrent = S.currentId === g.id;
  S.games.splice(idx, 1);
  if (wasCurrent) S.currentId = null;
  store.save(); route();
  toast('Game deleted', () => { S.games.splice(idx, 0, g); if (wasCurrent) S.currentId = g.id; store.save(); route(); });
}
function deleteTeam(t) {
  const idx = S.teams.indexOf(t);
  if (idx < 0) return;
  const refs = [];
  S.games.forEach((g) => g.sides.forEach((x) => { if (x.teamId === t.id) { refs.push(x); delete x.teamId; } }));
  S.teams.splice(idx, 1);
  store.save(); route();
  toast(`"${t.name}" deleted`, () => { S.teams.splice(idx, 0, t); refs.forEach((x) => { x.teamId = t.id; }); store.save(); route(); });
}
store.setToast(toast);

function sheet(build, cls = '') {
  const back = h('div', { class: 'back' });
  const panel = h('div', { class: 'sheet ' + cls });
  back.append(panel);
  const close = () => back.remove();
  back.addEventListener('click', (e) => { if (e.target === back) close(); });
  const api = { close, render: () => { panel.replaceChildren(h('div', { class: 'grab' }), ...[].concat(build(api))); } };
  api.render();
  layer.append(back);
  return api;
}
function ask(text, okLabel, danger = true) {
  return new Promise((res) => {
    sheet((s) => [
      h('h3', null, text),
      h('div', { class: 'stack' },
        h('button', { class: 'btn' + (danger ? ' danger' : ''), onclick: () => { s.close(); res(true); } }, okLabel),
        h('button', { class: 'btn secondary', onclick: () => { s.close(); res(false); } }, 'Cancel')),
    ]);
  });
}

// ---------- data ----------
const gameById = (id) => S.games.find((g) => g.id === id);
const currentGame = () => { const g = gameById(S.currentId); return g && !computeGame(g).finished ? g : null; };
const isTeams = (g) => g.mode === 't2';
const defName = (mode, i) => (mode === 't2' ? 'Team ' + (i + 1) : 'Player ' + (i + 1));
// Team name when none was typed: sometimes "Name + Name" (if players are filled in), otherwise a random Kharkiv one.
function autoName(s, taken) {
  const mem = (s.members || []).map((m) => (m || '').trim()).filter(Boolean);
  const key = (arr) => arr.map((m) => m.toLowerCase()).sort().join('|');
  const known = mem.length === 2 && S.teams.find((t) => (t.members || []).length === 2 && key(t.members) === key(mem));
  if (known) return known.name; // this pair has played before: reuse its old name so the history stays together
  if (!s.auto) s.auto = { pick: randomTeamName(taken), byMembers: Math.random() < 0.5 };
  return mem.length === 2 && s.auto.byMembers ? mem.join(' + ') : s.auto.pick;
}
const sidesCount = (mode) => (mode === 'p3' ? 3 : 2);
const modeLabel = { p2: '2 players', p3: '3 players', t2: '2 × 2 teams' };
const find = (name) => S.teams.find((t) => t.name.trim().toLowerCase() === name.trim().toLowerCase());

function rememberSide(side, typed) {
  // keep it in the teams/players list so it can be picked with one tap and its history is visible
  const name = side.name.trim();
  if (!name || !typed) return side;
  let t = find(name);
  const members = (side.members || []).map((m) => m.trim()).filter(Boolean);
  // copy the arrays: otherwise editing names in a new game would change the saved team and old games
  if (!t) { t = { id: store.uid(), name, members: [...members] }; S.teams.push(t); }
  else if (members.length) t.members = [...members];
  return { ...side, name, members, teamId: t.id };
}

function startGame(setup) {
  const sides = setup.sides.map((s, i) => {
    const typed = !!s.name.trim();
    const members = (s.members || []).map((m) => (m || '').trim()).filter(Boolean);
    const blank = setup.mode === 't2' ? autoName(s, setup.sides.map((x) => x.name)) : defName(setup.mode, i);
    const side = { name: s.name.trim() || blank, members, teamId: typed ? s.teamId : undefined };
    // remember an unnamed team only if players are filled in, otherwise the list fills up with random names
    return rememberSide(side, typed || (setup.mode === 't2' && members.length > 0));
  });
  const g = {
    id: store.uid(), created: Date.now(), mode: setup.mode, target: setup.target, simple: !!setup.simple, sides, rounds: [],
    settings: { ...DEFAULT_SETTINGS, ...(S.settings || {}) },
  };
  S.games.push(g); S.currentId = g.id;
  S.last = { mode: setup.mode, target: setup.target, simple: !!setup.simple, sides: sides.map((s) => ({ name: s.name, members: s.members, teamId: s.teamId })) };
  store.save();
  location.hash = '#/game/' + g.id;
}

// ---------- router ----------
function route() {
  const [, page, id] = location.hash.split('/');
  layer.replaceChildren();
  window.scrollTo(0, 0);
  const view = { undefined: home, '': home, new: newGame, history, teams, game: () => gameView(id), team: () => teamView(id) }[page] || home;
  app.replaceChildren(view());
}
window.addEventListener('hashchange', route);

function tabs(active) {
  const t = (key, ico, label, href) => h('button', { class: active === key ? 'on' : '', onclick: () => (location.hash = href) }, h('span', null, ico), label);
  return h('nav', { class: 'tabs' }, h('div', { class: 'in' }, t('home', '🂡', 'Game', '#/'), t('history', '📜', 'History', '#/history'), t('teams', '👥', 'Teams', '#/teams')));
}

// ---------- home screen ----------
function home() {
  const cur = currentGame();
  const last = S.last;
  const wrap = h('div', { class: 'stack' }, h('div', null, h('h1', null, 'Deberz'), h('div', { class: 'muted' }, 'Kharkiv style · offline score keeper')));
  if (cur) {
    const r = computeGame(cur);
    wrap.append(h('div', { class: 'card stack' },
      h('div', { class: 'row between' }, h('b', null, 'Game in progress'), h('span', { class: 'muted small' }, `target ${cur.target} · deals ${r.rows.length}`)),
      h('div', { class: 'scores n' + cur.sides.length }, cur.sides.map((s, i) => miniScore(s, i, r.totals[i]))),
      h('button', { class: 'btn', onclick: () => (location.hash = '#/game/' + cur.id) }, 'Continue game')));
  }
  if (last) {
    wrap.append(h('button', { class: 'btn' + (cur ? ' secondary' : ''), onclick: () => startGame({ ...last, sides: last.sides.map((s) => ({ ...s })) }) },
      h('span', null, '▶'), h('span', null, 'Another game: ' + last.sides.map((s) => s.name).join(' — '))));
  }
  wrap.append(h('button', { class: 'btn' + (cur || last ? ' secondary' : ''), onclick: () => (location.hash = '#/new') }, '＋ New game'));
  wrap.append(h('button', { class: 'btn ghost', onclick: rulesSheet }, 'How scoring works'));
  if (!S.games.length) wrap.append(h('div', { class: 'empty small' }, 'Tap "New game", enter the names and record points after every deal.'));
  return h('div', null, wrap, tabs('home'));
}
function miniScore(s, i, total) {
  return h('div', { class: 'sc c' + i },
    h('div', { class: 'nm' }, s.name), h('div', { class: 'big' }, fmt(total)));
}

function rulesSheet() {
  sheet((s) => [
    h('h3', null, 'How scoring works'),
    h('div', { class: 'rule small' },
      h('p', null, h('b', null, 'After each deal enter: '), 'who declared, card points in each side\'s tricks (ace 11, ten 10, king 4, queen 3, jack 2; trumps: jack 20, nine 14) and melds. The last trick (+10) is marked with the "Last" button.'),
      h('ul', null,
        h('li', null, 'Tierce (3 in a row) +20, fifty (4 in a row) +50, bela (trump K+Q) +20.'),
        h('li', null, h('b', null, 'The declarer'), ' must score more than each opponent (cards + melds).'),
        h('li', null, h('b', null, 'Fail'), ' - scored less: the declarer writes 0 and the defender takes all points of the deal. With three players the declarer\'s points go to whoever has more (settings allow "split").'),
        h('li', null, h('b', null, 'A tie'), ' is a "hanging fail": the declarer writes 0 and their points go to whoever wins the next deal.'),
        h('li', null, h('b', null, 'Simple mode'), ': pick the game total (162, 182, 202, 212... - all points of the deal including melds) and enter points; the other sides are calculated.'),
        h('li', null, 'Penalties: every fail from the third one on is −100; a deal with no tricks is −50 (can be turned off).'),
        h('li', null, 'A game goes to 1001 (or 301/501). The higher score wins; on a tie, the defender of the last deal. "Deberz" is an instant win.'),
        h('li', null, 'With four players (2×2) all 32 cards are played, so the second team\'s points are calculated: 162 minus the first team\'s.'))),
    h('p', { class: 'muted small' }, 'House rules differ a little; the disputed points are in the game settings (⋯).'),
    h('button', { class: 'btn secondary', onclick: s.close }, 'Got it'),
  ]);
}

// ---------- new game ----------
let setup = null;
function newGame() {
  if (!setup) {
    const l = S.last;
    setup = l ? { mode: l.mode, target: l.target, simple: !!l.simple, sides: l.sides.map((s) => ({ ...s, members: [...(s.members || [])], auto: null })) } : { mode: 'p2', target: 1001, simple: false, sides: [{ name: '', members: [] }, { name: '', members: [] }] };
  }
  const draw = () => app.replaceChildren(newGame());
  const setMode = (m) => {
    setup.mode = m;
    const n = sidesCount(m);
    while (setup.sides.length < n) setup.sides.push({ name: '', members: [] });
    setup.sides.length = n;
    setup.sides.forEach((s) => { if (m !== 't2') s.members = []; });
    draw();
  };
  const usedIds = () => setup.sides.map((s) => s.teamId).filter(Boolean);
  const sideCard = (s, i) => {
    const free = S.teams.filter((t) => !usedIds().includes(t.id) || t.id === s.teamId);
    return h('div', { class: 'card stack c' + i },
      h('div', { class: 'row' }, h('span', { class: 'dot' }), h('b', null, defName(setup.mode, i))),
      setup.mode === 't2'
        ? h('div', { class: 'row namerow' },
          h('input', {
            class: 'text grow', placeholder: autoName(s, setup.sides.map((x) => x.name)), value: s.name, maxlength: 24, autocomplete: 'off', 'aria-label': 'Team name',
            oninput: (e) => { s.name = e.target.value; s.teamId = find(s.name)?.id; },
          }),
          h('button', { class: 'iconbtn dice', 'aria-label': 'Random name', onclick: () => { s.name = randomTeamName(setup.sides.map((x) => x.name)); s.teamId = find(s.name)?.id; draw(); } }, '🎲'))
        : h('input', {
          class: 'text', placeholder: defName(setup.mode, i), value: s.name, maxlength: 24, autocomplete: 'off',
          oninput: (e) => { s.name = e.target.value; s.teamId = find(s.name)?.id; },
        }),
      setup.mode === 't2' && h('div', { class: 'row' }, [0, 1].map((k) => h('input', {
        class: 'text', placeholder: 'Player ' + (k + 1), value: s.members[k] || '', maxlength: 20,
        oninput: (e) => {
          s.members[k] = e.target.value;
          const inp = e.target.closest('.card').querySelector('.namerow input');
          if (inp) inp.placeholder = autoName(s, setup.sides.map((x) => x.name));
        },
      }))),
      setup.mode === 't2' && !s.name.trim() && h('div', { class: 'muted small' }, 'Without a name we use the grey one in the field (or "Name + Name" of the players). 🎲 for another.'),
      free.length > 0 && h('div', { class: 'chips' }, free.map((t) => h('button', {
        class: 'chip' + (s.teamId === t.id ? ' on' : ''),
        onclick: () => { s.name = t.name; s.members = [...(t.members || [])]; s.teamId = t.id; draw(); },
      }, t.name))));
  };
  return h('div', { class: 'stack' },
    h('div', { class: 'topbar' }, h('button', { class: 'iconbtn', 'aria-label': 'Back', onclick: () => history_back() }, '‹'), h('h1', null, 'New game')),
    h('div', { class: 'seg' }, ['p2', 'p3', 't2'].map((m) => h('button', { class: setup.mode === m ? 'on' : '', onclick: () => setMode(m) }, modeLabel[m]))),
    setup.sides.map(sideCard),
    h('div', null, h('label', { class: 'lbl' }, 'Play to'),
      h('div', { class: 'seg' }, [301, 501, 1001].map((t) => h('button', { class: setup.target === t ? 'on' : '', onclick: () => { setup.target = t; draw(); } }, t)))),
    h('div', null, h('label', { class: 'lbl' }, 'How to record deals'),
      h('div', { class: 'seg' }, [[false, 'Pro'], [true, 'Simple']].map(([v, t]) => h('button', { class: !!setup.simple === v ? 'on' : '', onclick: () => { setup.simple = v; draw(); } }, t))),
      h('div', { class: 'muted small', style: 'margin:6px 2px 0' }, setup.simple ? 'Simple: no tierces, belas or last trick - pick the game total (162, 182, 202...) and enter points. You can switch mode while recording a deal.' : 'Pro: card points, last trick, tierces, fifties and bela separately. You can switch mode while recording a deal.')),
    h('button', { class: 'btn', onclick: () => { const s = setup; setup = null; startGame(s); } }, 'Start game'));
}
function history_back() { setup = null; location.hash = '#/'; }

// ---------- game screen ----------
function gameView(id) {
  const g = gameById(id);
  if (!g) { location.hash = '#/'; return h('div'); }
  const r = computeGame(g);
  const n = g.sides.length;
  const wrap = h('div', null);
  wrap.append(h('div', { class: 'topbar' },
    h('button', { class: 'iconbtn', 'aria-label': 'Back', onclick: () => (location.hash = '#/') }, '‹'),
    h('div', { class: 'grow' }, h('b', null, `To ${g.target}`), h('span', { class: 'muted small' }, ` · ${modeLabel[g.mode]}`)),
    h('button', { class: 'iconbtn', 'aria-label': 'Menu', onclick: () => gameMenu(g, r) }, '⋯')));
  const maxT = Math.max(...r.totals);
  const leaders = r.totals.filter((t) => t === maxT).length;
  wrap.append(h('div', { class: 'scores n' + n }, g.sides.map((s, i) => h('button', {
    class: `sc c${i}` + (r.finished && r.winner === i ? ' win' : '') + (!r.finished && g.rounds.length && r.totals[i] === maxT && leaders === 1 ? ' lead' : ''), onclick: () => editSide(g, i), 'aria-label': 'Edit ' + s.name,
  }, h('div', { class: 'nm' }, (r.finished && r.winner === i ? '🏆 ' : '') + s.name),
    (s.members || []).filter(Boolean).length ? h('div', { class: 'mem' }, s.members.filter(Boolean).join(' · ')) : null,
    h('div', { class: 'big' }, fmt(r.totals[i])),
    h('div', { class: 'bar' }, h('i', { style: `width:${Math.max(0, Math.min(100, (r.totals[i] / g.target) * 100))}%` })),
    h('div', { class: 'left' }, r.finished ? '' : `${fmt(Math.max(0, g.target - r.totals[i]))} to go`)))));
  if (g.rounds.length && !r.finished) {
    const sorted = [...r.totals.keys()].sort((x, y) => r.totals[y] - r.totals[x]);
    const gap = r.totals[sorted[0]] - r.totals[sorted[1]];
    wrap.append(h('div', { class: 'lead-line' }, gap === 0 ? 'Tied - the next deal decides' : [h('b', { class: 'c' + sorted[0] }, g.sides[sorted[0]].name), ` leads by ${gap}`]));
  }
  if (g.rounds.length >= 2) wrap.append(trend(g, r));
  const metas = [];
  if (r.hanging > 0 && !r.finished) metas.push(h('span', { class: 'pill warn' }, `hanging fail ${r.hanging}`));
  g.sides.forEach((s, i) => { if (r.baits[i] > 0) metas.push(h('span', { class: 'pill' + (r.baits[i] >= 2 ? ' warn' : '') }, `${s.name}: fails ${r.baits[i]}`)); });
  if (metas.length) wrap.append(h('div', { class: 'meta' }, metas));

  const list = h('div', { class: 'rounds' });
  if (!g.rounds.length) list.append(h('div', { class: 'empty' }, h('b', null, 'No deals yet'), 'After each deal tap "＋ Deal" and enter the points.'));
  else {
    for (let k = r.rows.length - 1; k >= 0; k--) list.append(roundRow(g, r.rows[k], k, n, k === r.rows.length - 1));
  }
  wrap.append(list);
  if (r.finished) {
    wrap.append(h('div', { class: 'stack', style: 'margin-top:12px' },
      h('div', { class: 'card', style: 'text-align:center' }, h('div', { class: 'big-ico' }, '🏆'), h('b', null, `Winner: ${g.sides[r.winner].name}`),
        h('div', { class: 'muted' }, g.sides.map((s, i) => `${s.name} ${fmt(r.totals[i])}`).join(' : '))),
      h('button', { class: 'btn', onclick: () => startGame({ mode: g.mode, target: g.target, simple: g.simple, sides: g.sides.map((s) => ({ ...s })) }) }, 'Another game, same players'),
      h('button', { class: 'btn secondary', onclick: () => undoLast(g) }, 'Undo last deal')));
  } else {
    wrap.append(h('div', { class: 'fab' }, h('button', { class: 'btn', onclick: () => roundSheet(g) }, '＋ Deal')));
    if (g.rounds.length) wrap.append(h('div', { style: 'text-align:center;margin-top:6px' }, h('button', { class: 'btn ghost sm', onclick: () => undoLast(g) }, '↶ Undo last')));
  }
  return wrap;
}

function roundRow(g, row, k, n, latest) {
  const rnd = g.rounds[k];
  const cls = 'rrow n' + n + (latest ? ' latest' : '');
  if (row.kind === 'debertz') return h('button', { class: cls, onclick: () => roundSheet(g, k) }, h('div', { class: 'no' }, k + 1), h('div', { class: 'cell', style: 'grid-column: 2 / -1' }, h('b', null, `Deberz! ${g.sides[rnd.side].name} wins`)));
  const cells = g.sides.map((s, i) => {
    const isL = row.loader === i;
    const tag = isL ? h('span', { class: 'tag ' + (row.kind === 'ok' ? 'load' : row.kind) }, row.kind === 'bait' ? 'FAIL' : row.kind === 'hang' ? 'HANGS' : 'declared') : null;
    return h('div', { class: 'cell c' + i },
      h('span', { class: 'd' + (row.delta[i] === 0 ? ' zero' : '') }, sign(row.delta[i])), tag, h('span', { class: 't' }, fmt(row.totals[i])));
  });
  const el = h('button', { class: cls, onclick: () => roundSheet(g, k) },
    h('div', { class: 'no' }, h('b', null, k + 1), rnd.total ? h('small', null, rnd.total) : null), cells);
  const combos = g.sides.map((s, i) => { const t = (comboText(rnd.combos[i]) + (rnd.last === i ? ' last' : '')).trim(); return t && (n > 2 || isTeams(g) ? `${s.name}: ${t}` : `${s.name}: ${t}`); }).filter(Boolean);
  const notes = [...combos, ...row.notes];
  if (notes.length) el.append(h('div', { class: 'note' }, notes.join(' · ')));
  return el;
}
// game progress chart: running totals per deal
function trend(g, r) {
  const W = 320, H = 64, P = 6, n = g.sides.length;
  const series = g.sides.map((_, i) => [0, ...r.rows.map((row) => row.totals[i])]);
  const maxY = Math.max(g.target * 0.12, ...series.flat());
  const X = (j) => P + (j / (series[0].length - 1)) * (W - 2 * P);
  const Y = (v) => H - P - (v / maxY) * (H - 2 * P);
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg'); svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.setAttribute('class', 'trend'); svg.setAttribute('aria-hidden', 'true');
  const add = (tag, at) => { const el = document.createElementNS(ns, tag); for (const k in at) el.setAttribute(k, at[k]); svg.append(el); return el; };
  if (maxY >= g.target) add('line', { x1: P, x2: W - P, y1: Y(g.target), y2: Y(g.target), class: 'goal' });
  series.forEach((s, i) => {
    add('polyline', { points: s.map((v, j) => `${X(j).toFixed(1)},${Y(v).toFixed(1)}`).join(' '), class: 'ln c' + i });
    add('circle', { cx: X(s.length - 1).toFixed(1), cy: Y(s.at(-1)).toFixed(1), r: 3.5, class: 'dot c' + i });
  });
  return h('div', { class: 'trendbox' }, svg);
}
const comboText = (c) => [c.terc ? 'tierce' + (c.terc > 1 ? '×' + c.terc : '') : '', c.berc ? 'fifty' + (c.berc > 1 ? '×' + c.berc : '') : '', c.bela ? 'bela' : ''].filter(Boolean).join(' ');

async function undoLast(g) {
  if (!g.rounds.length) return;
  if (!(await ask('Undo the last deal?', 'Undo'))) return;
  g.rounds.pop(); S.currentId = g.id; store.save(); route();
}

// ---------- deal entry sheet ----------
function modeSwitch(g, current, getDraft, editIndex) {
  const go = (target) => {
    if (target === current) return;
    const d = getDraft();
    const n = g.sides.length;
    const seed = target === 'simple'
      ? (() => { const cards = Array.from({ length: n }, (_, i) => roundPoints(d, i)); return { ...d, cards, last: null, combos: d.combos.map(() => ({ terc: 0, berc: 0, bela: false })), noTricks: Array(n).fill(false), total: cards.reduce((a, b) => a + b, 0) }; })()
      : { ...d, total: undefined };
    document.querySelectorAll('#layer .back').forEach((b) => b.remove());
    g.simple = target === 'simple'; if (S.last) S.last.simple = g.simple; store.save();
    roundSheet(g, editIndex, target, seed);
  };
  return h('div', { class: 'seg mode' }, [['simple', 'Simple'], ['pro', 'Pro']].map(([m, t]) => h('button', { class: current === m ? 'on' : '', onclick: () => go(m) }, t)));
}

function roundSheet(g, editIndex = null, force = null, seed = null) {
  const mode = force || (editIndex != null ? (g.rounds[editIndex].total != null ? 'simple' : 'pro') : g.simple ? 'simple' : 'pro');
  if (mode === 'simple') return roundSheetSimple(g, editIndex, seed);
  const n = g.sides.length;
  const full = isTeams(g);
  const src = seed || (editIndex != null ? g.rounds[editIndex] : null);
  const prevLoader = g.rounds.filter((r) => r.type === 'round').at(-1)?.loader ?? null;
  const st = src
    ? { loader: src.loader, cards: src.cards.map(String), last: src.last, combos: src.combos.map((c) => ({ ...c })), noTricks: [...src.noTricks], active: 0, primary: 0 }
    : { loader: null, cards: Array(n).fill(''), last: null, combos: Array.from({ length: n }, () => ({ terc: 0, berc: 0, bela: false })), noTricks: Array(n).fill(false), active: 0, primary: 0 };
  const toRound = () => ({ ...newRound(n, st.loader), cards: st.cards.map((c) => Number(c) || 0), last: st.last, combos: st.combos, noTricks: st.noTricks });
  const autoFill = () => {
    if (!full) return;
    const total = FULL_DECK_TOTAL - (st.last != null ? LAST_TRICK : 0);
    const p = st.primary;
    if (st.cards[p] === '') { st.cards[1 - p] = ''; return; }
    st.cards[1 - p] = String(Math.max(0, total - Number(st.cards[p])));
  };
  const sheetApi = sheet((s) => {
    const preview = () => {
      if (st.loader == null) return h('div', { class: 'preview' }, h('div', { class: 'msg muted' }, 'Mark who declared'));
      const base = { ...g, rounds: g.rounds.slice(0, editIndex ?? g.rounds.length) };
      const res = computeGame({ ...base, rounds: [...base.rounds, toRound()] });
      const row = res.rows[res.rows.length - 1];
      const msg = row.kind === 'bait' ? ['bait', `Fail: ${g.sides[st.loader].name}`] : row.kind === 'hang' ? ['hang', 'Tie - hanging fail'] : ['ok', 'Contract made'];
      return h('div', { class: 'preview' },
        h('div', { class: 'nums n' + n }, g.sides.map((x, i) => h('div', { class: 'c' + i }, h('b', null, sign(row.delta[i])), h('span', { class: 'muted small' }, ' = ' + fmt(row.totals[i]))))),
        h('div', { class: 'msg ' + msg[0] }, msg[1] + (row.notes.length ? ' · ' + row.notes.join(' · ') : '') + (res.finished ? ' · 🏆 game over' : '')));
    };
    const key = (k) => {
      const a = st.active;
      let v = st.cards[a];
      if (k === '⌫') v = v.slice(0, -1);
      else if (v.length < 3) v += k;
      v = v === '' ? '' : String(Math.min(999, Number(v)));
      st.cards[a] = v;
      if (full) { st.primary = a; autoFill(); }
      s.render();
    };
    return [
      h('div', { class: 'sbody' },
      h('div', { class: 'lrow' }, h('label', { class: 'lbl' }, `Deal ${editIndex != null ? editIndex + 1 : g.rounds.length + 1} · who declared?`), modeSwitch(g, 'pro', toRound, editIndex)),
      h('div', { class: 'who' }, g.sides.map((x, i) => h('button', { class: `c${i}` + (st.loader === i ? ' on' : ''), onclick: () => { st.loader = i; s.render(); } }, x.name))),
      h('div', { class: 'rgrid n' + n }, g.sides.map((x, i) => h('div', { class: 'col c' + i },
        h('button', { class: 'pts' + (st.active === i ? ' active' : '') + (st.cards[i] === '' ? ' empty' : ''), onclick: () => { st.active = i; if (full) st.primary = i; s.render(); } },
          h('span', { class: 'who-n' }, x.name), st.cards[i] === '' ? '0' : st.cards[i], full && st.primary !== i && st.cards[i] !== '' && h('small', null, 'auto')),
        h('div', { class: 'tgs' },
          h('button', { class: 'tg' + (st.last === i ? ' on' : ''), onclick: () => { st.last = st.last === i ? null : i; autoFill(); s.render(); } }, 'Last', h('b', null, '+10')),
          h('button', { class: 'tg' + (st.combos[i].terc ? ' on' : ''), onclick: () => { st.combos[i].terc = (st.combos[i].terc + 1) % 4; s.render(); } }, 'Tierce', h('b', null, st.combos[i].terc ? `×${st.combos[i].terc}` : '20')),
          h('button', { class: 'tg' + (st.combos[i].berc ? ' on' : ''), onclick: () => { st.combos[i].berc = (st.combos[i].berc + 1) % 3; s.render(); } }, 'Fifty', h('b', null, st.combos[i].berc ? `×${st.combos[i].berc}` : '50')),
          h('button', { class: 'tg' + (st.combos[i].bela ? ' on' : ''), onclick: () => { st.combos[i].bela = !st.combos[i].bela; s.render(); } }, 'Bela', h('b', null, '20'))),
        h('button', { class: 'tg neg' + (st.noTricks[i] ? ' on' : ''), onclick: () => { st.noTricks[i] = !st.noTricks[i]; s.render(); } }, 'No tricks', h('b', null, '−50')))))),
      h('div', { class: 'sfoot' },
      preview(),
      h('div', { class: 'keys' }, ['1', '2', '3', '4', '5', '6', '7', '8', '9', '⌫', '0'].map((k) => h('button', { onclick: () => key(k), 'aria-label': k }, k)),
        h('button', { class: 'next', onclick: () => { st.active = (st.active + 1) % n; if (full) st.primary = st.active; s.render(); } }, 'next ›')),
      h('div', { class: 'stack', style: 'margin-top:10px' },
        h('button', {
          class: 'btn', disabled: st.loader == null,
          onclick: () => {
            const round = toRound();
            if (editIndex != null) g.rounds[editIndex] = round; else g.rounds.push(round);
            S.currentId = g.id; store.save(); s.close();
            route();
          },
        }, editIndex != null ? 'Save' : 'Record'),
        editIndex != null && h('button', { class: 'btn danger', onclick: async () => { if (await ask('Delete this deal?', 'Delete')) { g.rounds.splice(editIndex, 1); store.save(); s.close(); route(); } } }, 'Delete deal'))),
    ];
  }, 'split');
  return sheetApi;
}

// ---------- simple entry: pick the game total (162/182/202...) and type points ----------
const TOTALS = [162, 182, 202, 212, 222, 232, 252];
function roundSheetSimple(g, editIndex = null, seed = null) {
  const n = g.sides.length;
  const src = seed || (editIndex != null ? g.rounds[editIndex] : null);
  const lastTotal = [...g.rounds].reverse().find((r) => r.total)?.total ?? 162;
  const st = {
    loader: src ? src.loader : null, total: src?.total ?? lastTotal,
    cards: src ? src.cards.map(String) : Array(n).fill(''), manual: src ? [...Array(n - 1).keys()] : [],
    active: 0, fresh: true, totalStr: '',
    nt: src ? src.noTricks.map((v) => (seed && !v ? null : v)) : Array(n).fill(null), // null = auto: 0 points means no tricks
  };
  const noTr = (i) => (st.nt[i] != null ? st.nt[i] : st.cards[i] === '0');
  const refill = () => {
    const autos = [...Array(n).keys()].filter((i) => !st.manual.includes(i));
    if (autos.length !== 1) return;
    const vals = st.manual.map((i) => st.cards[i]);
    st.cards[autos[0]] = vals.some((v) => v === '') ? '' : String(Math.max(0, st.total - vals.reduce((a, v) => a + Number(v), 0)));
  };
  const touch = (i) => { st.manual = st.manual.filter((x) => x !== i); st.manual.push(i); while (st.manual.length > n - 1) st.manual.shift(); };
  const toRound = () => ({ ...newRound(n, st.loader), cards: st.cards.map((c) => Number(c) || 0), total: st.total, noTricks: g.sides.map((_, i) => noTr(i)) });
  return sheet((s) => {
    const preview = () => {
      if (st.loader == null) return h('div', { class: 'preview' }, h('div', { class: 'msg muted' }, 'Mark who declared'));
      const base = g.rounds.slice(0, editIndex ?? g.rounds.length);
      const res = computeGame({ ...g, rounds: [...base, toRound()] });
      const row = res.rows[res.rows.length - 1];
      const msg = row.kind === 'bait' ? ['bait', `Fail: ${g.sides[st.loader].name}`] : row.kind === 'hang' ? ['hang', 'Tie - hanging fail'] : ['ok', 'Contract made'];
      const sum = toRound().cards.reduce((a, b) => a + b, 0);
      return h('div', { class: 'preview' },
        h('div', { class: 'nums n' + n }, g.sides.map((x, i) => h('div', { class: 'c' + i }, h('b', null, sign(row.delta[i])), h('span', { class: 'muted small' }, ' = ' + fmt(row.totals[i]))))),
        h('div', { class: 'msg ' + msg[0] }, msg[1] + (row.notes.length ? ' · ' + row.notes.join(' · ') : '') + (res.finished ? ' · 🏆 game over' : '') + (sum !== st.total ? ` · total ${sum} of ${st.total}` : '')));
    };
    const key = (k) => {
      if (st.active === -1) { // custom game total
        st.totalStr = k === '⌫' ? st.totalStr.slice(0, -1) : (st.fresh ? '' : st.totalStr) + k;
        st.fresh = false; st.totalStr = st.totalStr.slice(0, 3);
        st.total = Number(st.totalStr) || 0; refill(); return s.render();
      }
      const a = st.active;
      let v = st.fresh ? '' : st.cards[a];
      if (k === '⌫') v = st.fresh ? '' : v.slice(0, -1); else if (v.length < 3) v += k;
      st.fresh = false;
      st.cards[a] = v === '' ? '' : String(Math.min(999, Number(v)));
      touch(a); refill(); s.render();
    };
    const pick = (i) => { st.active = i; st.fresh = true; s.render(); };
    const custom = !TOTALS.includes(st.total) || st.active === -1;
    return [
      h('div', { class: 'sbody' },
        h('div', { class: 'lrow' }, h('label', { class: 'lbl' }, `Deal ${editIndex != null ? editIndex + 1 : g.rounds.length + 1} · who declared?`), modeSwitch(g, 'simple', toRound, editIndex)),
        h('div', { class: 'who' }, g.sides.map((x, i) => h('button', { class: `c${i}` + (st.loader === i ? ' on' : ''), onclick: () => { st.loader = i; s.render(); } }, x.name))),
        h('label', { class: 'lbl', style: 'margin-top:8px' }, 'Game total (all points of the deal)'),
        h('div', { class: 'chips tot' }, TOTALS.map((t) => h('button', { class: 'chip' + (st.total === t && st.active !== -1 ? ' on' : ''), onclick: () => { st.total = t; if (st.active === -1) st.active = 0; st.fresh = true; refill(); s.render(); } }, t)),
          h('button', { class: 'chip' + (custom ? ' on' : ''), onclick: () => { st.active = -1; st.fresh = true; st.totalStr = ''; s.render(); } }, custom ? `Custom: ${st.total}` : 'Custom')),
        h('div', { class: 'rgrid n' + n, style: 'margin-top:8px' }, g.sides.map((x, i) => h('div', { class: 'col c' + i },
          h('button', { class: 'pts' + (st.active === i ? ' active' : '') + (st.cards[i] === '' ? ' empty' : ''), onclick: () => pick(i) },
            h('span', { class: 'who-n' }, x.name), st.cards[i] === '' ? '0' : st.cards[i], !st.manual.includes(i) && st.cards[i] !== '' && h('small', null, 'auto')),
          h('button', { class: 'tg neg' + (noTr(i) ? ' on' : ''), style: 'margin-top:5px;width:100%', onclick: () => { st.nt[i] = !noTr(i); s.render(); } }, 'No tricks', h('b', null, '−50')))))),
      h('div', { class: 'sfoot' },
        preview(),
        h('div', { class: 'keys' }, ['1', '2', '3', '4', '5', '6', '7', '8', '9', '⌫', '0'].map((k) => h('button', { onclick: () => key(k), 'aria-label': k }, k)),
          h('button', { class: 'next', onclick: () => { st.active = st.active < 0 ? 0 : (st.active + 1) % n; st.fresh = true; s.render(); } }, 'next ›')),
        h('div', { class: 'stack', style: 'margin-top:10px' },
          h('button', {
            class: 'btn', disabled: st.loader == null,
            onclick: () => { const round = toRound(); if (editIndex != null) g.rounds[editIndex] = round; else g.rounds.push(round); S.currentId = g.id; store.save(); s.close(); route(); },
          }, editIndex != null ? 'Save' : 'Record'),
          editIndex != null && h('button', { class: 'btn danger', onclick: async () => { if (await ask('Delete this deal?', 'Delete')) { g.rounds.splice(editIndex, 1); store.save(); s.close(); route(); } } }, 'Delete deal'))),
    ];
  }, 'split');
}

// ---------- editing sides / settings ----------
function editSide(g, i) {
  const side = g.sides[i];
  const draft = { name: side.name, members: [...(side.members || [])], teamId: side.teamId };
  sheet((s) => [
    h('h3', null, isTeams(g) ? 'Team and players' : 'Player'),
    h('div', { class: 'stack' },
      h('input', { class: 'text', value: draft.name, maxlength: 24, oninput: (e) => { draft.name = e.target.value; draft.teamId = find(draft.name)?.id; } }),
      isTeams(g) && h('div', { class: 'row' }, [0, 1].map((k) => h('input', { class: 'text', placeholder: 'Player ' + (k + 1), value: draft.members[k] || '', maxlength: 20, oninput: (e) => { draft.members[k] = e.target.value; } }))),
      S.teams.length > 0 && h('div', { class: 'chips' }, S.teams.filter((t) => !g.sides.some((x, k) => k !== i && x.teamId === t.id)).map((t) => h('button', { class: 'chip' + (draft.teamId === t.id ? ' on' : ''), onclick: () => { Object.assign(draft, { name: t.name, members: [...(t.members || [])], teamId: t.id }); s.render(); } }, t.name))),
      h('button', {
        class: 'btn', onclick: () => {
          const upd = rememberSide({ name: draft.name.trim() || side.name, members: draft.members, teamId: draft.teamId }, !!draft.name.trim());
          g.sides[i] = upd; store.save(); s.close(); route();
        },
      }, 'Save'),
      h('div', { class: 'muted small' }, 'Names can be changed any time; the points stay.')),
  ]);
}

function gameMenu(g, r) {
  sheet((s) => [
    h('h3', null, 'Game'),
    h('div', { class: 'list' },
      h('button', { onclick: () => { s.close(); settingsSheet(g); } }, h('span', null, '⚙️'), h('span', { class: 'grow' }, 'Settings and house rules')),
      !r.finished && h('button', { onclick: () => { s.close(); debertzSheet(g); } }, h('span', null, '🃏'), h('span', { class: 'grow' }, 'Deberz! Instant win')),
      h('button', { onclick: () => { s.close(); rulesSheet(); } }, h('span', null, '📖'), h('span', { class: 'grow' }, 'How scoring works')),
      h('button', { onclick: async () => { s.close(); if (await ask('Delete this game forever?', 'Delete')) { S.games = S.games.filter((x) => x !== g); if (S.currentId === g.id) S.currentId = null; store.save(); location.hash = '#/history'; } } }, h('span', null, '🗑'), h('span', { class: 'grow' }, 'Delete game'))),
  ]);
}
function debertzSheet(g) {
  sheet((s) => [h('h3', null, 'Who showed deberz?'), h('div', { class: 'stack' }, g.sides.map((x, i) => h('button', { class: `btn secondary c${i}`, onclick: () => { g.rounds.push({ type: 'debertz', side: i }); store.save(); s.close(); route(); } }, x.name)))]);
}
function settingsSheet(g) {
  g.settings = { ...DEFAULT_SETTINGS, ...(g.settings || {}) };
  sheet((s) => {
    const set = (k, v) => { g.settings[k] = v; S.settings = { ...(S.settings || {}), [k]: v }; store.save(); s.render(); route(); };
    return [
      h('h3', null, 'Game settings'),
      h('div', { class: 'stack' },
        h('div', null, h('label', { class: 'lbl' }, 'Play to'), h('div', { class: 'seg' }, [301, 501, 1001].map((t) => h('button', { class: g.target === t ? 'on' : '', onclick: () => { g.target = t; store.save(); s.render(); route(); } }, t)))),
        h('div', null, h('label', { class: 'lbl' }, 'Recording new deals'),
          h('div', { class: 'seg' }, [[false, 'Pro'], [true, 'Simple']].map(([v, t]) => h('button', { class: !!g.simple === v ? 'on' : '', onclick: () => { g.simple = v; if (S.last) S.last.simple = v; store.save(); s.render(); route(); } }, t)))),
        h('div', null, h('label', { class: 'lbl' }, 'Penalties (−100 for the 3rd and later fails, −50 for no tricks)'),
          h('div', { class: 'seg' }, [[true, 'On'], [false, 'Off']].map(([v, t]) => h('button', { class: g.settings.penalties === v ? 'on' : '', onclick: () => set('penalties', v) }, t)))),
        g.sides.length === 3 && h('div', null, h('label', { class: 'lbl' }, 'Fail with three players: the declarer\'s points go to'),
          h('div', { class: 'seg' }, [['most', 'whoever has more'], ['split', 'split']].map(([v, t]) => h('button', { class: g.settings.baitMode === v ? 'on' : '', onclick: () => set('baitMode', v) }, t)))),
        h('button', { class: 'btn secondary', onclick: s.close }, 'Done')),
    ];
  });
}

// ---------- history ----------
function winnerOf(g) { const r = computeGame(g); return { r, done: r.finished }; }
function gameCard(g) {
  const { r, done } = winnerOf(g);
  const d = new Date(g.created);
  return h('button', { class: 'hg', onclick: () => (location.hash = '#/game/' + g.id) },
    h('div', { class: 'row between small muted' }, h('span', null, d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) + ' · ' + d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })), h('span', null, done ? `to ${g.target}` : `in progress · to ${g.target}`)),
    h('div', { class: 'sc2' }, g.sides.map((s, i) => h('span', { class: done && r.winner === i ? 'w' : '' }, `${done && r.winner === i ? '🏆 ' : ''}${s.name} ${fmt(r.totals[i])}`))),
    isTeams(g) && g.sides.some((s) => (s.members || []).some(Boolean)) && h('div', { class: 'muted small' }, g.sides.map((s) => (s.members || []).filter(Boolean).join(' + ') || '—').join(' · ')));
}
function history() {
  const games = [...S.games].sort((a, b) => b.created - a.created).filter((g) => g.rounds.length || g.id === S.currentId);
  return h('div', null, h('h1', null, 'History'), h('div', { style: 'margin-top:12px' },
    games.length ? [h('div', { class: 'muted small', style: 'margin:-4px 2px 8px' }, 'Swipe a game left to delete it.'), ...games.map((g) => swipeRow(gameCard(g), () => deleteGame(g)))] : h('div', { class: 'empty' }, h('b', null, 'Nothing yet'), 'Played games will show up here.')), tabs('history'));
}

// ---------- teams and players ----------
function teamStats(t) {
  const gs = S.games.filter((g) => g.sides.some((s) => s.teamId === t.id));
  let played = 0, wins = 0;
  gs.forEach((g) => { const r = computeGame(g); if (r.finished) { played++; if (g.sides[r.winner].teamId === t.id) wins++; } });
  return { gs, played, wins };
}
function teams() {
  const wrap = h('div', null, h('div', { class: 'row between' }, h('h1', null, 'Teams and players'), h('button', { class: 'btn sm', onclick: () => teamEdit(null) }, '＋')));
  wrap.append(h('div', { class: 'muted small', style: 'margin-bottom:10px' }, 'Saved automatically when you start a game. Tap for history, swipe left to delete.'));
  const list = h('div', { class: 'list' });
  if (!S.teams.length) list.append(h('div', { class: 'empty' }, h('b', null, 'The list is empty'), 'Add a team with "＋" or just start a game.'));
  S.teams.forEach((t) => {
    const st = teamStats(t);
    list.append(swipeRow(h('button', { onclick: () => (location.hash = '#/team/' + t.id) },
      h('div', { class: 'grow' }, h('b', null, t.name), t.members?.length > 0 && h('div', { class: 'muted small' }, t.members.join(' · '))),
      h('div', { class: 'stat' }, h('span', null, `${st.played} games`), h('span', null, `${st.wins} wins`))), () => deleteTeam(t)));
  });
  wrap.append(list);
  wrap.append(h('div', { class: 'row', style: 'margin-top:10px;gap:8px' },
    h('button', { class: 'btn secondary sm', onclick: doExport }, 'Save a backup'),
    h('label', { class: 'btn secondary sm', style: 'cursor:pointer' }, 'Load a backup', h('input', { type: 'file', accept: 'application/json', hidden: true, onchange: doImport }))));
  wrap.append(tabs('teams'));
  return wrap;
}
function doExport() {
  const blob = new Blob([store.exportJson()], { type: 'application/json' });
  const a = h('a', { href: URL.createObjectURL(blob), download: 'deberz-backup.json' });
  document.body.append(a); a.click(); a.remove(); toast('Backup saved to Downloads');
}
async function doImport(e) {
  const f = e.target.files[0]; if (!f) return;
  try { store.importJson(await f.text()); toast('Data loaded'); route(); } catch (err) { console.warn('deberz: import', err); toast('Failed: ' + err.message); }
}
function teamEdit(t) {
  const d = t ? { name: t.name, members: [...(t.members || [])] } : { name: '', members: ['', ''] };
  sheet((s) => [
    h('h3', null, t ? 'Edit' : 'New team or player'),
    h('div', { class: 'stack' },
      h('div', null, h('label', { class: 'lbl' }, 'Name'), h('input', { class: 'text', value: d.name, maxlength: 24, oninput: (e) => { d.name = e.target.value; } })),
      h('div', null, h('label', { class: 'lbl' }, 'Team players (optional)'), h('div', { class: 'row' }, [0, 1].map((k) => h('input', { class: 'text', placeholder: 'Player ' + (k + 1), value: d.members[k] || '', maxlength: 20, oninput: (e) => { d.members[k] = e.target.value; } })))),
      h('button', {
        class: 'btn', onclick: () => {
          const name = d.name.trim(); if (!name) return toast('Enter a name');
          const members = d.members.map((m) => m.trim()).filter(Boolean);
          if (t) { t.name = name; t.members = members; S.games.forEach((g) => g.sides.forEach((x) => { if (x.teamId === t.id) { x.name = name; x.members = members; } })); }
          else if (find(name)) return toast('Already exists');
          else S.teams.push({ id: store.uid(), name, members });
          store.save(); s.close(); route();
        },
      }, 'Save'),
      t && h('button', { class: 'btn danger', onclick: async () => { s.close(); if (await ask('Remove from the list? Played games stay.', 'Delete')) { S.teams = S.teams.filter((x) => x !== t); S.games.forEach((g) => g.sides.forEach((x) => { if (x.teamId === t.id) delete x.teamId; })); store.save(); location.hash = '#/teams'; } } }, 'Remove from list')),
  ]);
}
function teamView(id) {
  const t = S.teams.find((x) => x.id === id);
  if (!t) { location.hash = '#/teams'; return h('div'); }
  const st = teamStats(t);
  return h('div', { class: 'stack' },
    h('div', { class: 'topbar' }, h('button', { class: 'iconbtn', onclick: () => (location.hash = '#/teams') }, '‹'), h('h1', { class: 'grow' }, t.name), h('button', { class: 'btn sm secondary', onclick: () => teamEdit(t) }, 'Edit')),
    t.members?.length > 0 && h('div', { class: 'muted' }, t.members.join(' · ')),
    h('div', { class: 'card row between' }, h('div', null, h('b', null, st.played), h('div', { class: 'muted small' }, 'games')), h('div', null, h('b', null, st.wins), h('div', { class: 'muted small' }, 'wins')), h('div', null, h('b', null, st.played ? Math.round((st.wins / st.played) * 100) + '%' : '—'), h('div', { class: 'muted small' }, 'win rate'))),
    h('h2', null, 'Games'),
    h('div', null, st.gs.length ? [...st.gs].sort((a, b) => b.created - a.created).map((g) => swipeRow(gameCard(g), () => deleteGame(g))) : h('div', { class: 'empty' }, 'No games yet')),
    tabs('teams'));
}

// ---------- startup ----------
if (new URLSearchParams(location.search).has('reset')) { try { localStorage.clear(); } catch (e) { console.warn(e); } }
route();
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  const hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register('./sw.js').catch((e) => console.warn('deberz: service worker did not start', e));
  // a new version is out: reload the page once to show it right away
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadController && !window.__reloaded) { window.__reloaded = true; location.reload(); } });
}
