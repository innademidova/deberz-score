import test from 'node:test';
import assert from 'node:assert/strict';
import { teamNames, randomTeamName } from '../names.js';

test('thousands of Kharkiv names, all different and fit the field (24 characters)', () => {
  const a = teamNames();
  assert.ok(a.length > 3000, 'variants: ' + a.length);
  assert.equal(new Set(a.map((s) => s.toLowerCase())).size, a.length);
  assert.ok(a.every((s) => s.length > 3 && s.length <= 24 && s === s.trim() && !/\s{2}/.test(s)));
  assert.ok(a.some((s) => /Saltivka/.test(s)) && a.some((s) => /Kholodna Hora/.test(s)));
});

test('a random name does not repeat a taken one', () => {
  const taken = teamNames().slice(0, teamNames().length - 1);
  const last = teamNames()[teamNames().length - 1];
  let k = 0;
  const rnd = () => (k++ < 49 ? 0 : 0.999999);
  assert.equal(randomTeamName(taken, rnd), last);
});
