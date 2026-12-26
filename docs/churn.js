// The churn Python package, for the browser: the same preparation, the same two trained models and the same scores.
// tests/web checks the probabilities and every metric against Python.

export const COLUMNS = [
  'customer_id',
  'tenure_months',
  'monthly_charges',
  'total_charges',
  'support_calls_6m',
  'late_payments_12m',
  'extra_services',
  'contract',
  'internet_service',
  'payment_method',
  'paperless_billing',
  'senior_citizen',
  'has_dependents',
];
export const sigmoid = (z) => 1 / (1 + Math.exp(-z));
const mean = (list) => list.reduce((a, b) => a + b, 0) / list.length;

// ── from a customer to the row of numbers a model reads ──
export function bucket(months) {
  if (months <= 6) return '0-6m';
  if (months <= 12) return '6-12m';
  if (months <= 24) return '1-2y';
  return months <= 48 ? '2-4y' : '4y+';
}
export function derive(customer) {
  const months = Math.max(customer.tenure_months, 1);
  const total = customer.total_charges ?? customer.monthly_charges * months;
  return {
    ...customer,
    charges_per_month_of_tenure: total / months,
    tenure_bucket: bucket(customer.tenure_months),
  };
}
export const names = (recipe) => [
  ...recipe.numeric.map((n) => n.name),
  ...recipe.categorical.flatMap((c) => c.values.map((v) => `${c.name}_${v}`)),
  ...recipe.boolean,
];
export function prepare(recipe, customer) {
  const full = derive(customer);
  return [
    ...recipe.numeric.map((n) => ((full[n.name] ?? n.median) - n.mean) / n.scale),
    ...recipe.categorical.flatMap((c) => {
      const value = full[c.name] ?? c.usual;
      return c.values.map((v) => (v === value ? 1 : 0));
    }),
    ...recipe.boolean.map((b) => (full[b] ? 1 : 0)),
  ];
}

// ── the two models ──
export const linearScore = (model, row) =>
  row.reduce((sum, v, i) => sum + v * model.logistic.weights[i], model.logistic.start);
export function treeScore(model, row) {
  const { start, rate, trees } = model.boosting;
  let sum = 0;
  for (const [feature, threshold, left, right, value] of trees) {
    let node = 0;
    while (left[node] !== -1) node = Math.fround(row[feature[node]]) <= threshold[node] ? left[node] : right[node]; // scikit-learn compares 32-bit numbers
    sum += value[node];
  }
  return start + rate * sum;
}
export const chance = (model, customer, kind = 'logistic') => {
  const row = prepare(model, customer);
  return sigmoid(kind === 'boosting' ? treeScore(model, row) : linearScore(model, row));
};

// what each thing about a customer adds to the score, next to the average customer. The parts add up exactly.
export const GROUPS = {
  tenure: ['tenure_months', 'tenure_bucket'],
  bill: ['monthly_charges', 'total_charges', 'charges_per_month_of_tenure'],
  calls: ['support_calls_6m'],
  late: ['late_payments_12m'],
  services: ['extra_services'],
  contract: ['contract'],
  internet: ['internet_service'],
  payment: ['payment_method'],
  paperless: ['paperless_billing'],
  senior: ['senior_citizen'],
  dependents: ['has_dependents'],
};
export function reasons(model, customer) {
  const row = prepare(model, customer);
  const labels = names(model);
  const { weights } = model.logistic;
  const parts = {};
  const base = linearScore(model, model.average);
  for (const [group, fields] of Object.entries(GROUPS))
    parts[group] = labels.reduce(
      (sum, label, i) =>
        fields.some((f) => label === f || label.startsWith(`${f}_`))
          ? sum + weights[i] * (row[i] - model.average[i])
          : sum,
      0,
    );
  return { base, parts, score: linearScore(model, row) };
}

// ── things a retention team could try, and what the model expects of each ──
export const STEPS = {
  year: { fits: (c) => c.contract === 'Month-to-month', change: (c) => ({ ...c, contract: 'One year' }) },
  twoyear: { fits: (c) => c.contract !== 'Two year', change: (c) => ({ ...c, contract: 'Two year' }) },
  discount: {
    fits: (c) => c.monthly_charges >= 25,
    change: (c) => ({
      ...c,
      monthly_charges: c.monthly_charges - 10,
      total_charges: c.total_charges === null ? null : Math.max(0, c.total_charges - 10 * Math.max(c.tenure_months, 1)),
    }),
  },
  support: { fits: (c) => c.support_calls_6m > 0, change: (c) => ({ ...c, support_calls_6m: 0 }) },
  late: { fits: (c) => c.late_payments_12m > 0, change: (c) => ({ ...c, late_payments_12m: 0 }) },
  card: {
    fits: (c) => c.payment_method === 'Electronic cheque',
    change: (c) => ({ ...c, payment_method: 'Credit card' }),
  },
  service: { fits: (c) => c.extra_services < 5, change: (c) => ({ ...c, extra_services: c.extra_services + 1 }) },
};
export function rankSteps(model, customer, kind) {
  const now = chance(model, customer, kind);
  return Object.entries(STEPS)
    .filter(([, s]) => s.fits(customer))
    .map(([id, s]) => {
      const after = chance(model, s.change(customer), kind);
      return { id, after, drop: now - after };
    })
    .sort((a, b) => b.drop - a.drop);
}
export const band = (p) => (p <= 0.33 ? 'low' : p <= 0.66 ? 'medium' : 'high');

// ── scores ──
export function confusion(left, said) {
  const m = [
    [0, 0],
    [0, 0],
  ];
  left.forEach((y, i) => {
    m[y][said[i] ? 1 : 0]++;
  });
  return m;
}
const byChance = (p) => p.map((_, i) => i).sort((a, b) => p[b] - p[a]);
export function rocAuc(left, p) {
  const order = byChance(p).reverse();
  let ranks = 0;
  for (let i = 0; i < order.length;) {
    let j = i;
    while (j < order.length && p[order[j]] === p[order[i]]) j++;
    for (let k = i; k < j; k++) if (left[order[k]]) ranks += (i + j + 1) / 2;
    i = j;
  }
  const yes = left.reduce((a, b) => a + b, 0);
  return (ranks - (yes * (yes + 1)) / 2) / (yes * (left.length - yes));
}
export function averagePrecision(left, p) {
  const order = byChance(p);
  const yes = left.reduce((a, b) => a + b, 0);
  let found = 0;
  let area = 0;
  let before = 0;
  for (let i = 0; i < order.length;) {
    let j = i;
    while (j < order.length && p[order[j]] === p[order[i]]) found += left[order[j++]];
    area += ((found - before) / yes) * (found / j);
    before = found;
    i = j;
  }
  return area;
}
export function evaluate(left, p, at = 0.5) {
  const m = confusion(
    left,
    p.map((v) => v >= at),
  );
  const [[tn, fp], [fn, tp]] = m;
  const precision = tp + fp ? tp / (tp + fp) : 0;
  const recall = tp + fn ? tp / (tp + fn) : 0;
  return {
    accuracy: (tp + tn) / left.length,
    precision,
    recall,
    f1: precision + recall ? (2 * precision * recall) / (precision + recall) : 0,
    roc_auc: rocAuc(left, p),
    pr_auc: averagePrecision(left, p),
    brier: mean(left.map((y, i) => (p[i] - y) ** 2)),
    confusion: m,
  };
}

// contacting the riskiest customers first: how many leavers each call reaches, and what it earns
export function campaign(left, p, { cost, value, success }) {
  const found = [0];
  const money = [0];
  byChance(p).forEach((i, k) => {
    found.push(found[k] + left[i]);
    money.push(money[k] - cost + left[i] * success * value);
  });
  const best = money.reduce((a, v, i) => (v > money[a] ? i : a), 0);
  return { order: byChance(p), found, money, best };
}
// when a model says 70%, how often is it 70%? Tenths of the scale, leaving out empty ones.
export function honesty(left, p, tenths = 10) {
  return Array.from({ length: tenths }, (_, t) =>
    p.flatMap((v, i) => (Math.min(tenths - 1, Math.floor(v * tenths)) === t ? [i] : [])),
  )
    .filter((l) => l.length)
    .map((l) => ({ said: mean(l.map((i) => p[i])), was: mean(l.map((i) => left[i])), count: l.length }));
}

// ── learning from a visitor's own table: the same preparation and the same balanced logistic regression ──
export function learn(customers, left) {
  const full = customers.map(derive);
  const middle = (list) => {
    const s = list.filter((v) => v !== null && v !== undefined).sort((a, b) => a - b);
    const k = s.length >> 1;
    return s.length ? (s.length % 2 ? s[k] : (s[k - 1] + s[k]) / 2) : 0;
  };
  const numeric = [
    'tenure_months',
    'monthly_charges',
    'total_charges',
    'support_calls_6m',
    'late_payments_12m',
    'extra_services',
    'charges_per_month_of_tenure',
  ].map((name) => {
    const median = middle(full.map((c) => c[name]));
    const v = full.map((c) => c[name] ?? median);
    const m = mean(v);
    return { name, median, mean: m, scale: Math.sqrt(mean(v.map((x) => (x - m) ** 2))) || 1 };
  });
  const categorical = ['contract', 'internet_service', 'payment_method', 'tenure_bucket'].map((name) => {
    const seen = new Map();
    full.forEach((c) => {
      if (c[name] !== null && c[name] !== undefined) seen.set(c[name], (seen.get(c[name]) || 0) + 1);
    });
    const values = [...seen.keys()].sort();
    return { name, usual: values.reduce((a, b) => (seen.get(b) > seen.get(a) ? b : a), values[0]), values };
  });
  const recipe = { numeric, categorical, boolean: ['paperless_billing', 'senior_citizen', 'has_dependents'] };
  const rows = customers.map((c) => prepare(recipe, c));
  const d = rows[0].length;
  return {
    ...recipe,
    average: Array.from({ length: d }, (_, j) => mean(rows.map((r) => r[j]))),
    logistic: fitLogistic(rows, left),
  };
}
// one Newton step's slopes and curvature: every customer adds their row, weighted by how sure the model is about them
function curvature(rows, left, weights, classWeight) {
  const d = weights.length;
  const slope = new Float64Array(d);
  const curve = Array.from({ length: d }, () => new Float64Array(d));
  rows.forEach((row, i) => {
    const x = [...row, 1]; // the last weight is the intercept
    const p = sigmoid(x.reduce((sum, v, j) => sum + v * weights[j], 0));
    const c = classWeight[left[i]];
    for (let j = 0; j < d; j++) {
      if (!x[j]) continue;
      slope[j] += c * (p - left[i]) * x[j];
      for (let k = 0; k <= j; k++) curve[j][k] += c * p * (1 - p) * x[j] * x[k];
    }
  });
  for (let j = 0; j < d; j++) for (let k = 0; k < j; k++) curve[k][j] = curve[j][k];
  return { slope, curve };
}

// Newton's method on scikit-learn's objective: classes weighted equally, half the squared weights as a penalty, a free intercept
export function fitLogistic(rows, left, strength = 1, passes = 30) {
  const n = rows.length;
  const yes = left.reduce((a, b) => a + b, 0);
  if (!yes || yes === n) throw new Error('I need customers who left and customers who stayed.');
  const classWeight = [n / (2 * (n - yes)), n / (2 * yes)];
  const last = rows[0].length;
  const weights = new Float64Array(last + 1);
  for (let pass = 0; pass < passes; pass++) {
    const { slope, curve } = curvature(rows, left, weights, classWeight);
    for (let j = 0; j < last; j++) {
      slope[j] += weights[j] / strength;
      curve[j][j] += 1 / strength;
    }
    curve[last][last] += 1e-12;
    const step = solve(curve, slope);
    step.forEach((v, j) => (weights[j] -= v));
    if (Math.max(...step.map(Math.abs)) < 1e-10) break;
  }
  return { weights: [...weights.slice(0, last)], start: weights[last] };
}

// Gaussian elimination, taking the largest pivot each time
function solve(A, b) {
  const n = b.length;
  const M = A.map((r, i) => [...r, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = c + 1; r < n; r++) {
      const f = M[r][c] / M[c][c];
      if (f) for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k];
    }
  }
  const x = new Float64Array(n);
  for (let r = n - 1; r >= 0; r--) {
    let s = M[r][n];
    for (let k = r + 1; k < n; k++) s -= M[r][k] * x[k];
    x[r] = s / M[r][r];
  }
  return x;
}

// ── reading a table of customers ──
const TEXT = ['contract', 'internet_service', 'payment_method'];
const FLAGS = ['paperless_billing', 'senior_citizen', 'has_dependents'];
const MOST_ROWS = 50000;
const isYes = (text) => /^(true|yes|y|1)$/i.test(text);

// one line of a CSV file: a quoted cell may hold the separator, and "" inside it is a quote
function cells(line, separator) {
  const out = [];
  let cell = '';
  let quoted = false;
  for (const mark of line.replaceAll('""', '\0')) {
    if (mark === '"') quoted = !quoted;
    else if (mark === separator && !quoted) {
      out.push(cell);
      cell = '';
    } else cell += mark;
  }
  return [...out, cell].map((text) => (text === '\0' ? '' : text.replaceAll('\0', '"').trim()));
}

function checkColumns(head) {
  const missing = COLUMNS.slice(1).filter((name) => !head.includes(name) && name !== 'total_charges');
  if (!missing.length) return;
  const which = missing.length === 1 ? 'the column' : 'these columns:';
  const more = missing.length > 5 ? ` and ${missing.length - 5} more` : '';
  throw new Error(
    `This file is missing ${which} ${missing.slice(0, 5).join(', ')}${more}. Save the sample to see the layout.`,
  );
}

function readValue(name, raw) {
  if (TEXT.includes(name)) return raw || null;
  if (FLAGS.includes(name)) return isYes(raw);
  const number = Number(raw.replace(/[$€£,]/g, ''));
  return raw === '' || !Number.isFinite(number) ? null : number;
}

const usable = (customer) =>
  Object.entries(customer).every(([name, value]) => value !== null || TEXT.includes(name) || name === 'total_charges');

// text of a CSV, semicolon or tab file → { customers, left (who left, if the file says so for everyone), skipped }
export function parseCustomers(text) {
  const [first, ...lines] = text
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .filter((line) => line.trim());
  if (!lines.length) throw new Error('That file has no customers in it.');
  const separator = [',', ';', '\t'].reduce((a, b) => (first.split(b).length > first.split(a).length ? b : a));
  const head = cells(first, separator).map((name) => name.toLowerCase().replace(/[\s-]+/g, '_'));
  checkColumns(head);
  const customers = [];
  const outcomes = [];
  lines.slice(0, MOST_ROWS).forEach((line, i) => {
    const row = cells(line, separator);
    const raw = (name) => row[head.indexOf(name)] ?? '';
    const customer = { customer_id: raw('customer_id') || `Row ${i + 1}` };
    for (const name of COLUMNS.slice(1)) customer[name] = readValue(name, raw(name));
    if (!usable(customer)) return;
    customers.push(customer);
    outcomes.push(raw('churned'));
  });
  if (!customers.length)
    throw new Error(
      'None of the rows had usable numbers. tenure_months, monthly_charges and the counts must be filled in.',
    );
  const skipped = Math.min(lines.length, MOST_ROWS) - customers.length;
  return { customers, left: outcomes.includes('') ? null : outcomes.map((v) => Number(isYes(v))), skipped };
}
