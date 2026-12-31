import test from 'node:test';
import assert from 'node:assert/strict';
import * as L from '../public/lib.js';

let n = 0;
const entry = (o = {}) => ({ id: `e${++n}`, kind: 'skip', name: 'コーヒー', price: 180, paid: 0, category: 'カフェ・飲み物', date: '2026-12-31', memo: '', createdAt: n, ...o });

test('金額の読み取り', () => {
  assert.equal(L.parseAmount('１，２００円'), 1200);
  assert.equal(L.parseAmount('¥38,000'), 38000);
  for (const bad of ['', 'abc', '-5', '1.5', '9999999999']) assert.equal(L.parseAmount(bad), null);
});

test('節約額は元の値段との差額', () => {
  assert.equal(L.total([entry(), entry({ kind: 'save', price: 1000, paid: 300 })]), 880);
});

test('月の移動は年をまたぐ', () => {
  assert.equal(L.shiftMonth('2026-12', 1), '2027-01');
  assert.equal(L.shiftMonth('2027-01', -1), '2026-12');
  assert.deepEqual(L.byMonth([entry()], '2027-01', 2), [{ month: '2026-12', total: 180 }, { month: '2027-01', total: 0 }]);
});

test('不正な記録を拒否する', () => {
  assert.ok(L.cleanEntry(entry()));
  for (const bad of [null, { name: ' ' }, { price: 0 }, { price: '180' }, { kind: 'x' }, { kind: 'toString' }, { date: '2026-02-30' }, { kind: 'save', price: 100, paid: 100 }]) {
    assert.equal(L.cleanEntry(bad && entry(bad)), null);
  }
});

test('金額帯の境界', () => {
  const r = L.bySize([999, 1000, 9999, 10000].map((price) => entry({ price })));
  assert.deepEqual(r.map((s) => s.count), [1, 2, 1]);
});

test('よく記録するものは2回以上、最新の金額', () => {
  const r = L.frequent([entry(), entry({ price: 200 }), entry({ name: 'コート', price: 38000 })]);
  assert.deepEqual(r.map((e) => [e.name, e.price]), [['コーヒー', 200]]);
});

test('バックアップの往復と重複防止', () => {
  const s = { version: 1, goal: 10000, entries: [entry(), entry()] };
  const back = L.parseState(JSON.stringify(s));
  assert.deepEqual(back, s);
  assert.equal(L.mergeState(s, back).added, 0);
  const merged = L.mergeState(L.emptyState(), back);
  assert.equal(merged.added, 2);
  assert.equal(merged.state.goal, 10000);
  assert.throws(() => L.parseState('{}'));
  assert.throws(() => L.parseState('{"version":1,"entries":[{}]}'));
});
