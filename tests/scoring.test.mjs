// Run: node --test tests
import test from 'node:test';
import assert from 'node:assert/strict';
import { computeGame, newRound, roundPoints, comboPoints } from '../scoring.js';

const game = (n, rounds, extra = {}) => ({
  sides: Array.from({ length: n }, (_, i) => ({ name: 'S' + i })),
  target: 1001,
  rounds,
  settings: {},
  ...extra,
});
const R = (n, loader, cards, o = {}) => ({ ...newRound(n, loader), cards, ...o });

test('points for melds and the last trick', () => {
  assert.equal(comboPoints({ terc: 2, berc: 1, bela: true }), 40 + 50 + 20);
  const r = R(2, 0, [50, 40], { last: 1, combos: [{ terc: 1, berc: 0, bela: true }, { terc: 0, berc: 0, bela: false }] });
  assert.equal(roundPoints(r, 0), 50 + 20 + 20);
  assert.equal(roundPoints(r, 1), 40 + 10);
});

test('2 players: the declarer scored more, everyone writes their own', () => {
  const g = computeGame(game(2, [R(2, 0, [90, 62])]));
  assert.deepEqual(g.totals, [90, 62]);
  assert.equal(g.rows[0].kind, 'ok');
});

test('2 players: fail, the defender writes ALL points of the deal, the declarer 0', () => {
  const g = computeGame(game(2, [R(2, 0, [60, 80], { combos: [{ terc: 1, berc: 0, bela: false }, { terc: 0, berc: 0, bela: false }] })]));
  // declarer: 60+20=80 vs 80 -> that is a tie, not a fail; adjust the numbers
  assert.equal(g.rows[0].kind, 'hang');
  const g2 = computeGame(game(2, [R(2, 0, [60, 85])]));
  assert.equal(g2.rows[0].kind, 'bait');
  assert.deepEqual(g2.totals, [0, 145]);
  assert.deepEqual(g2.baits, [1, 0]);
});

test('hanging fail: points hang and go to the winner of the next deal, they do not accumulate', () => {
  const g = computeGame(game(2, [R(2, 0, [70, 70]), R(2, 1, [50, 80])]));
  assert.equal(g.rows[0].kind, 'hang');
  assert.deepEqual(g.rows[0].delta, [0, 70]);
  // 2nd deal: side 1 declared with 80 > 50 -> side 1 wins the deal and gets the 70 hanging points
  assert.deepEqual(g.rows[1].delta, [50, 80 + 70]);
  assert.equal(g.hanging, 0);
  // two ties in a row: the old hanging points burn
  const g2 = computeGame(game(2, [R(2, 0, [70, 70]), R(2, 1, [60, 60])]));
  assert.equal(g2.hanging, 60);
  assert.deepEqual(g2.totals, [60, 70]); // 2nd deal is a tie again, the previous hanging points burned
});

test('3 players: fail, the declarer\'s points go to whoever has more', () => {
  const g = computeGame(game(3, [R(3, 0, [30, 50, 40])]));
  assert.equal(g.rows[0].kind, 'bait');
  assert.deepEqual(g.totals, [0, 50 + 30, 40]);
});

test('3 players: if defenders tie, the declarer\'s points are split evenly', () => {
  const g = computeGame(game(3, [R(3, 0, [31, 45, 45])]));
  assert.deepEqual(g.totals, [0, 45 + 15, 45 + 15]);
});

test('3 players: split mode', () => {
  const g = computeGame(game(3, [R(3, 0, [30, 50, 40])], { settings: { baitMode: 'split' } }));
  assert.deepEqual(g.totals, [0, 65, 55]);
});

test('−100 penalty for the third and every later fail', () => {
  const bait = () => R(2, 0, [10, 100]);
  const g = computeGame(game(2, [bait(), bait(), bait(), bait()]));
  assert.deepEqual(g.rows.map((r) => r.delta[0]), [0, 0, -100, -100]);
  assert.deepEqual(g.totals, [-200, 440]);
  const off = computeGame(game(2, [bait(), bait(), bait()], { settings: { penalties: false } }));
  assert.deepEqual(off.totals, [0, 330]);
});

test('no tricks: −50', () => {
  const g = computeGame(game(2, [R(2, 0, [152, 0], { noTricks: [false, true] })]));
  assert.deepEqual(g.totals, [152, -50]);
});

test('game end: target reached; the higher score wins', () => {
  const g = computeGame(game(2, [R(2, 0, [100, 50]), R(2, 0, [100, 50]), R(2, 0, [100, 50])], { target: 300 }));
  assert.equal(g.finished, true);
  assert.equal(g.winner, 0);
  assert.equal(g.rows.length, 3);
  // rounds after the end are ignored
  const g2 = computeGame(game(2, [R(2, 0, [100, 50]), R(2, 0, [100, 50]), R(2, 0, [101, 50]), R(2, 1, [1, 150])], { target: 301 }));
  assert.equal(g2.rows.length, 3);
});

test('game end: both ≥ target, the higher score wins', () => {
  const g = computeGame(game(2, [R(2, 0, [120, 100]), R(2, 1, [100, 121])], { target: 200 }));
  assert.deepEqual(g.totals, [220, 221]);
  assert.equal(g.winner, 1);
});

test('game end: on a tie the defender of the last deal wins', () => {
  // side 0 declared, scored 100 (200 before) -> 300; side 1: 100 + 200 = 300
  const g = computeGame(game(2, [R(2, 1, [60, 100]), R(2, 0, [100, 60])], { target: 160 }));
  // round 1: side 1 declared (100 vs 60) -> [60,100]; round 2: side 0 declared -> [100,60] => [160,160], target 160
  assert.deepEqual(g.totals, [160, 160]);
  assert.equal(g.winner, 1); // side 0 was the declarer in the last deal
});

test('deberz: instant win', () => {
  const g = computeGame(game(2, [R(2, 0, [90, 62]), { type: 'debertz', side: 1 }]));
  assert.equal(g.finished, true);
  assert.equal(g.winner, 1);
});
