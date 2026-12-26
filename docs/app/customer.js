// "Meet a customer": change anything about them, see the chance, why, and what could keep them.
import { $, h, hit, pct, plural, say, still, tween, whole } from '../ui/index.js';
import { STEPS, band, chance, rankSteps, reasons } from '../churn.js';
import { REASONS, STEP_NAMES, desk, months } from './data.js';

const SLIDERS = [
  { name: 'tenure_months', text: 'With you for', min: 0, max: 72, show: months },
  { name: 'monthly_charges', text: 'Pays a month', min: 15, max: 130, show: (v) => `$${whole(v)}` },
  { name: 'support_calls_6m', text: 'Support calls in six months', min: 0, max: 10, show: String },
  { name: 'late_payments_12m', text: 'Late payments in a year', min: 0, max: 6, show: String },
  { name: 'extra_services', text: 'Extra services', min: 0, max: 5, show: String },
];
const LISTS = { contract: 'Contract', internet_service: 'Internet', payment_method: 'Pays by' };
const FLAGS = { has_dependents: 'Has dependents', senior_citizen: 'Senior', paperless_billing: 'Paperless bills' };
const MADE_UP = 'You';

let person = {
  customer_id: MADE_UP,
  tenure_months: 5,
  monthly_charges: 85,
  total_charges: 425,
  support_calls_6m: 3,
  late_payments_12m: 1,
  extra_services: 1,
  contract: 'Month-to-month',
  internet_service: 'Fibre optic',
  payment_method: 'Electronic cheque',
  paperless_billing: true,
  senior_citizen: false,
  has_dependents: false,
};
let step = null; // the offer being tried out

function change(name, value) {
  person = { ...person, [name]: value };
  if (name === 'tenure_months' || name === 'monthly_charges')
    person.total_charges = person.monthly_charges * Math.max(person.tenure_months, 1);
  step = null;
  showPerson();
}

// ── the form ──
function slider({ name, text, min, max, show }) {
  const out = h('output', {}, show(person[name]));
  const oninput = ({ target }) => {
    out.textContent = show(Number(target.value));
    change(name, Number(target.value));
  };
  const top = Math.max(max, Math.ceil(person[name]));
  const input = h('input', { id: name, type: 'range', min, max: top, value: String(person[name]), oninput });
  return h('div', { class: 'field' }, h('label', { for: name }, `${text} `, out), input);
}

function list([name, text]) {
  const { values } = desk.model.categorical.find((column) => column.name === name);
  const options = values.map((value) => h('option', { value, selected: value === person[name] }, value));
  const onchange = ({ target }) => change(name, target.value);
  return h('div', { class: 'field' }, h('label', { for: name }, text), h('select', { id: name, onchange }, options));
}

function flag([name, text]) {
  const onchange = ({ target }) => change(name, target.checked);
  return h('label', {}, h('input', { type: 'checkbox', checked: person[name], onchange }), text);
}

function drawForm() {
  const flags = h('div', { class: 'wide' }, Object.entries(FLAGS).map(flag));
  $('#dials').replaceChildren(...SLIDERS.map(slider), ...Object.entries(LISTS).map(list), flags);
}

// ── the answer ──
let shown = 0;
let stopCounting = () => {};
function countTo(p) {
  stopCounting();
  const from = shown;
  shown = p;
  stopCounting = tween((t) => ($('#chance').textContent = pct(from + (p - from) * t)), 300);
}

function reasonBar(id, value, widest, now) {
  const [name, read] = REASONS[id];
  const width = (Math.abs(value) / widest) * 50;
  const place = { width: `${width}%`, left: `${value >= 0 ? 50 : 50 - width}%` };
  return h(
    'div',
    { class: `push ${value >= 0 ? 'up' : 'down'}` },
    h('span', {}, name, h('small', {}, read(now))),
    h('i', {}, h('em', { style: place })),
    h('b', {}, `${value >= 0 ? '+' : '−'}${Math.abs(value).toFixed(2)}`),
  );
}

export function showPerson() {
  const now = step ? STEPS[step].change(person) : person;
  const p = chance(desk.model, now);
  countTo(p);
  $('#meter').firstElementChild.style.left = `${p * 100}%`;
  const name = person.customer_id === MADE_UP ? '' : ` for ${person.customer_id}`;
  $('#chanceNote').textContent = `chance of leaving in the next month. That’s ${band(p)} risk${name}.`;
  const strongest = Object.entries(reasons(desk.model, now).parts)
    .sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]))
    .slice(0, 7);
  const widest = Math.max(0.4, ...strongest.map(([, value]) => Math.abs(value)));
  $('#pushes').replaceChildren(...strongest.map(([id, value]) => reasonBar(id, value, widest, now)));
  showSteps();
}

// ── what could keep them ──
function effect({ drop }) {
  const points = Math.round(drop * 100);
  if (points > 0) return `${plural(points, 'point')} lower`;
  return drop < -0.005 ? 'The model expects this to raise it' : 'Hardly any difference';
}

function stepButton(option) {
  const onclick = () => {
    step = step === option.id ? null : option.id;
    showPerson();
    $(`#step-${option.id}`)?.focus();
  };
  return h(
    'button',
    { type: 'button', id: `step-${option.id}`, 'aria-pressed': String(step === option.id), onclick },
    h('span', {}, STEP_NAMES[option.id]),
    h('b', {}, pct(option.after)),
    h('small', {}, effect(option)),
  );
}

function showSteps() {
  const before = pct(chance(desk.model, person));
  const options = rankSteps(desk.model, person);
  $('#steps').replaceChildren(...options.map(stepButton));
  if (!options.length) return say('#stepsSay', 'There’s nothing left on the list to offer them.');
  const tried = options.find((option) => option.id === step);
  if (tried) {
    const answer = hit(`${before} to become ${pct(tried.after)}`);
    return say('#stepsSay', `${STEP_NAMES[step]}, and the model expects `, answer, '. Press it again to undo.');
  }
  const [best] = options;
  const start =
    best.drop > 0.02
      ? 'The biggest difference would come from this: '
      : 'Nothing here would change much. The closest is this: ';
  const name = STEP_NAMES[best.id];
  return say('#stepsSay', start, hit(name[0].toLowerCase() + name.slice(1)), `, ${before} down to ${pct(best.after)}.`);
}

export function openPerson(customer) {
  person = { ...customer };
  step = null;
  drawForm();
  showPerson();
  $('#customer').scrollIntoView({ behavior: still() ? 'instant' : 'smooth' });
}

// the visitor's own model may know other contract names, so the form is drawn again too
export function newModel() {
  drawForm();
  showPerson();
}

newModel();
