// "Work the list": everyone scored, riskiest first, for the sample or a visitor's own file.
import { $, choices, clamp, csv, download, dropFile, h, pct, plural, whole } from '../ui/index.js';
import { COLUMNS, band, chance, learn, parseCustomers, rankSteps, reasons, evaluate } from '../churn.js';
import { openPerson, newModel } from './customer.js';
import { REASONS, STEP_NAMES, desk, held } from './data.js';

const PAGE = 10;
const BANDS = { high: 'High', medium: 'Medium', low: 'Low', all: 'Everyone' };
const tables = {
  sample: {
    customers: held.customers,
    left: held.left,
    note: '1,400 customers kept back while the models were trained. Generated for this project, so nobody real is on the list.',
  },
};
const view = { table: 'sample', band: 'high', page: 0 };

// a table is scored once for each model
function scores(table = tables[view.table]) {
  table.scores ??= new Map();
  if (!table.scores.has(desk.model))
    table.scores.set(
      desk.model,
      table.customers.map((customer) => chance(desk.model, customer)),
    );
  return table.scores.get(desk.model);
}
const riskiest = (p) => p.map((_, i) => i).sort((a, b) => p[b] - p[a]);

// ── one page of the list ──
function row(i, p) {
  const { customers, left } = tables[view.table];
  const customer = customers[i];
  const [reason] = Object.entries(reasons(desk.model, customer).parts).sort((a, b) => b[1] - a[1])[0];
  const [name, read] = REASONS[reason];
  const [help] = rankSteps(desk.model, customer);
  const bar = h('i', {}, h('em', { style: { width: `${p * 100}%` } }));
  const outcome = left && h('span', { class: left[i] ? 'fate gone' : 'fate' }, left[i] ? 'Left' : 'Stayed');
  return h(
    'tr',
    {},
    h('td', {}, h('button', { type: 'button', onclick: () => openPerson(customer) }, customer.customer_id)),
    h('td', {}, h('span', { class: 'risk' }, bar, pct(p))),
    h('td', { 'data-l': 'Main reason' }, `${name}: ${read(customer)}`),
    h(
      'td',
      { 'data-l': 'Try first' },
      help ? `${STEP_NAMES[help.id]}, to ${pct(help.after)}` : 'Nothing left to offer',
    ),
    left && h('td', { 'data-l': 'What happened' }, outcome),
  );
}

function listTable(rows, p) {
  const names = ['Customer', 'Risk', 'Main reason', 'Try first'];
  if (tables[view.table].left) names.push('What happened');
  const head = names.map((name) => h('th', { scope: 'col' }, name));
  return h(
    'table',
    {},
    h('thead', {}, h('tr', {}, head)),
    h(
      'tbody',
      {},
      rows.map((i) => row(i, p[i])),
    ),
  );
}

function showList() {
  const p = scores();
  const order = riskiest(p).filter((i) => view.band === 'all' || band(p[i]) === view.band);
  const last = Math.max(0, Math.ceil(order.length / PAGE) - 1);
  view.page = clamp(view.page, 0, last);
  const start = view.page * PAGE;
  const rows = order.slice(start, start + PAGE);
  $('#people').replaceChildren(rows.length ? listTable(rows, p) : h('p', { class: 'fine' }, 'Nobody at this risk.'));
  $('#page').textContent = rows.length
    ? `${whole(start + 1)} to ${whole(start + rows.length)} of ${whole(order.length)}`
    : '';
  $('#back').disabled = view.page === 0;
  $('#fore').disabled = view.page === last;
}

function turn(by) {
  view.page += by;
  showList();
}
$('#back').addEventListener('click', () => turn(-1));
$('#fore').addEventListener('click', () => turn(1));

// ── which customers, and at which risk ──
function bandCounts() {
  const p = scores();
  const count = (id) => (id === 'all' ? p.length : p.filter((v) => band(v) === id).length);
  return Object.entries(BANDS).map(([id, name]) => [id, `${name} (${whole(count(id))})`]);
}
const drawBands = choices(
  '#bands',
  bandCounts,
  () => view.band,
  (id) => {
    view.band = id;
    view.page = 0;
    showList();
  },
);
const drawTables = choices(
  '#tables',
  () => [['sample', 'Sample customers'], ...(tables.own ? [['own', 'Your file']] : [])],
  () => view.table,
  open,
);

function open(id) {
  Object.assign(view, { table: id, page: 0 });
  if (id === 'sample' && desk.model !== desk.trained) {
    desk.model = desk.trained;
    newModel();
  }
  $('#tableSays').textContent = tables[id].note;
  $('#learnt').hidden = !(id === 'own' && tables.own.left);
  $('#learnSays').textContent =
    'Your file says who left, so the model can learn from your customers. It trains on 80% and is tested on the rest.';
  drawBands();
  showList();
}

// ── a visitor's own file ──
const problem = (text) => {
  $('#problem').hidden = !text;
  $('#problem').textContent = text;
};
dropFile($('#drop'), $('#pick'), (text) => {
  try {
    const { customers, left, skipped } = parseCustomers(text);
    const gaps = skipped ? `, and ${plural(skipped, 'row')} skipped for missing numbers` : '';
    const note = `${plural(customers.length, 'customer')}${gaps}. Scored here in your browser and never uploaded.`;
    tables.own = { customers, left, note };
    problem('');
    open('own');
    drawTables();
  } catch (error) {
    problem(error.message);
  }
});

// four in five to learn from, the rest to be tested on, picked by a fixed shuffle so a second press gives the same answer
function split(count) {
  const order = Array.from({ length: count }, (_, i) => i).sort(
    (a, b) => ((a * 7919) % 104729) - ((b * 7919) % 104729),
  );
  const cut = Math.floor(count * 0.8);
  return [order.slice(0, cut), order.slice(cut)];
}

function train({ customers, left }) {
  const [seen, unseen] = split(customers.length);
  if (unseen.length < 20) throw new Error('I need at least 100 customers to train and test on.');
  const pick = (list, from) => list.map((i) => from[i]);
  const model = learn(pick(seen, customers), pick(seen, left));
  const ranks = (one) =>
    evaluate(
      pick(unseen, left),
      pick(unseen, customers).map((c) => chance(one, c)),
    ).roc_auc;
  return { model, tested: unseen.length, mine: ranks(model), sample: ranks(desk.trained) };
}

$('#learn').addEventListener('click', () => {
  try {
    const { model, tested, mine, sample } = train(tables.own);
    desk.model = model;
    $('#learnSays').textContent =
      `Done. On ${plural(tested, 'customer')} it hadn’t seen, your model puts a leaver above a stayer ${pct(mine)} of the time. The sample’s model manages ${pct(sample)}.`;
    drawBands();
    showList();
    newModel();
  } catch (error) {
    problem(error.message);
  }
});

// ── files to save ──
$('#sample').addEventListener('click', () => {
  const rows = held.customers
    .slice(0, 500)
    .map((customer, i) => [...COLUMNS.map((name) => customer[name]), held.left[i]]);
  download('customers.csv', csv([[...COLUMNS, 'churned'], ...rows]));
});
$('#save').addEventListener('click', () => {
  const { customers } = tables[view.table];
  const p = scores();
  const rows = riskiest(p).map((i) => {
    const [help] = rankSteps(desk.model, customers[i]);
    return [customers[i].customer_id, p[i].toFixed(4), band(p[i]), help ? STEP_NAMES[help.id] : ''];
  });
  download('scored.csv', csv([['customer_id', 'churn_probability', 'risk', 'try_first'], ...rows]));
});

open('sample');
