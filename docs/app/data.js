// The trained models, the 1,400 customers they never saw, and the words for what the models look at.
import { load, plural, whole } from '../ui/index.js';
import { COLUMNS, chance } from '../churn.js';

const [model, table] = await Promise.all([load('data/model.json'), load('data/customers.json')]);

const customers = table.customer_id.map((_, i) => Object.fromEntries(COLUMNS.map((name) => [name, table[name][i]])));

export const MODELS = {
  logistic: 'Logistic regression',
  boosting: 'Gradient boosting',
  forest: 'Random forest',
  none: 'Always say “stays”',
};

// the forest is too large to send, so its answers for these customers come from the package
export const held = {
  customers,
  left: table.churned,
  chance: {
    logistic: customers.map((customer) => chance(model, customer)),
    boosting: customers.map((customer) => chance(model, customer, 'boosting')),
    forest: table.forest,
    none: customers.map(() => 0),
  },
};

// which model answers: the package's, until a visitor trains one on their own file
export const desk = { trained: model, model };

export const months = (value) => (value >= 24 ? `${+(value / 12).toFixed(1)} years` : plural(value, 'month'));
const yes = (value) => (value ? 'yes' : 'no');
const known = (value) => value ?? 'not known';

// what each part of a customer's score is called, and how their own value reads
export const REASONS = {
  tenure: ['Time as a customer', (c) => months(c.tenure_months)],
  bill: ['The bill', (c) => `$${whole(c.monthly_charges)} a month`],
  calls: ['Support calls', (c) => String(c.support_calls_6m)],
  late: ['Late payments', (c) => String(c.late_payments_12m)],
  services: ['Extra services', (c) => String(c.extra_services)],
  contract: ['Contract', (c) => known(c.contract)],
  internet: ['Internet', (c) => known(c.internet_service)],
  payment: ['Pays by', (c) => known(c.payment_method)],
  paperless: ['Paperless bills', (c) => yes(c.paperless_billing)],
  senior: ['Senior', (c) => yes(c.senior_citizen)],
  dependents: ['Dependents', (c) => yes(c.has_dependents)],
};

export const STEP_NAMES = {
  year: 'Move to a one-year contract',
  twoyear: 'Move to a two-year contract',
  discount: 'Take $10 off the bill',
  support: 'Settle what they keep calling about',
  late: 'Clear the late payments',
  card: 'Switch from cheque to card',
  service: 'Add one more service',
};
