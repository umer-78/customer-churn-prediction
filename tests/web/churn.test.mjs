// The demo's models and scores against the Python package. Run with: node --test tests/web/*.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import {
  COLUMNS,
  bucket,
  campaign,
  chance,
  evaluate,
  honesty,
  learn,
  linearScore,
  names,
  parseCustomers,
  prepare,
  rankSteps,
  reasons,
} from '../../docs/churn.js';

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
const want = JSON.parse(read('./expected.json'));
const model = JSON.parse(read('../../docs/data/model.json'));
const table = JSON.parse(read('../../docs/data/customers.json'));
const customers = table.customer_id.map((_, i) => Object.fromEntries(COLUMNS.map((c) => [c, table[c][i]])));
const left = table.churned;
const close = (a, b, why, by = 1e-9) => assert.ok(Math.abs(a - b) <= by, `${why}: ${a} is not ${b}`);
const said = {
  'logistic regression': customers.map((c) => chance(model, c)),
  'gradient boosting': customers.map((c) => chance(model, c, 'boosting')),
  'random forest': table.forest,
  'baseline (always stay)': left.map(() => 0),
};

test('customers become the same rows of numbers', () => {
  assert.deepEqual(
    names(model),
    want.names.map((n) => n.replace(/^(num|cat|bool)__/, '')),
  );
  want.row.forEach((r, i) => prepare(model, customers[i]).forEach((v, j) => close(v, r[j], want.names[j])));
  assert.equal(customers.length, want.count);
});
for (const [name, list] of Object.entries(want.chance))
  test(`${name}: the same probability for every customer`, () =>
    list.forEach((p, i) => close(said[name][i * 20], p, `customer ${i * 20}`)));
for (const [name, s] of Object.entries(want.scores))
  test(`${name}: the same scores on the held-out customers`, () => {
    const got = evaluate(left, said[name]);
    const by = name === 'random forest' ? 1e-5 : 1e-9;
    for (const k of ['accuracy', 'precision', 'recall', 'f1', 'roc_auc', 'pr_auc', 'brier']) close(got[k], s[k], k, by);
    assert.deepEqual(got.confusion, s.confusion);
  });
test('the reasons add up to the score', () =>
  customers.slice(0, 50).forEach((c) => {
    const r = reasons(model, c);
    close(r.base + Object.values(r.parts).reduce((a, b) => a + b, 0), r.score, c.customer_id);
    close(r.score, linearScore(model, prepare(model, c)), 'score');
  }));
test('steps are ranked by how far they move the chance, and only offered when they fit', () => {
  const c = {
    customer_id: 'x',
    tenure_months: 4,
    monthly_charges: 90,
    total_charges: 360,
    support_calls_6m: 3,
    late_payments_12m: 0,
    extra_services: 5,
    contract: 'Month-to-month',
    internet_service: 'Fibre optic',
    payment_method: 'Electronic cheque',
    paperless_billing: true,
    senior_citizen: false,
    has_dependents: false,
  };
  const s = rankSteps(model, c);
  assert.equal(s[0].id, 'twoyear');
  assert.ok(s.every((x, i) => !i || s[i - 1].drop >= x.drop));
  assert.ok(!s.some((x) => ['late', 'service'].includes(x.id)));
  assert.deepEqual([0, 6, 7, 24, 49].map(bucket), ['0-6m', '0-6m', '6-12m', '1-2y', '4y+']);
});
test('a campaign worked out by hand', () => {
  const g = campaign([1, 0, 1, 0], [0.9, 0.8, 0.7, 0.1], { cost: 10, value: 100, success: 0.5 });
  assert.deepEqual(g.found, [0, 1, 1, 2, 2]);
  assert.deepEqual(g.money, [0, 40, 30, 70, 60]);
  assert.equal(g.best, 3);
});
test('honesty compares what was said with what happened', () => {
  const h = honesty([1, 0, 1, 1], [0.12, 0.18, 0.95, 1]);
  assert.deepEqual(
    h.map((x) => x.count),
    [2, 2],
  );
  close(h[0].was, 0.5, 'was');
  close(h[1].said, 0.975, 'said');
});
test('learning from a table finds the weights scikit-learn finds', () => {
  const all = parseCustomers(read('../../data/customers.csv'));
  const out = new Set(table.customer_id);
  const keep = all.customers.map((c, i) => i).filter((i) => !out.has(all.customers[i].customer_id));
  const m = learn(
    keep.map((i) => all.customers[i]),
    keep.map((i) => all.left[i]),
  );
  m.numeric.forEach((n, i) => {
    close(n.median, model.numeric[i].median, n.name);
    close(n.scale, model.numeric[i].scale, n.name, 1e-6);
  });
  assert.deepEqual(m.categorical, model.categorical);
  want.finished.forEach((p, i) => close(chance(m, customers[i * 20]), p, `customer ${i * 20}`, 2e-6));
});
test('files: other separators, missing values and money signs are handled, and refusals are clear', () => {
  const row = 'A1;12;"$1,055.50";;2;0;1;One year;DSL;;yes;no;1;no';
  const p = parseCustomers(`${COLUMNS.join(';')};Churned\n${row}\nB2;;1;1;1;1;1;x;y;z;1;1;1;yes\n`);
  assert.equal(p.skipped, 1);
  assert.deepEqual(
    [
      p.customers[0].monthly_charges,
      p.customers[0].total_charges,
      p.customers[0].payment_method,
      p.customers[0].has_dependents,
      p.left,
    ],
    [1055.5, null, null, true, [0]],
  );
  assert.ok(chance(model, p.customers[0]) > 0);
  assert.throws(() => parseCustomers('a,b\n1,2'), /missing these columns/);
  assert.throws(() => parseCustomers('a'), /no customers/);
  assert.throws(() => parseCustomers(`${COLUMNS.join()}\n${COLUMNS.map(() => '').join()}`), /usable numbers/);
});
