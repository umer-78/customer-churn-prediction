// "Four models, one test": the scores at whatever line the visitor flags customers from.
import { $, h, hit, pct, say, whole } from '../ui/index.js';
import { evaluate } from '../churn.js';
import { MODELS, held } from './data.js';

const share = (value) => pct(value, 1);
const number = (value) => value.toFixed(3);
const MEASURES = [
  { key: 'accuracy', name: 'Accuracy', read: share },
  { key: 'precision', name: 'Flagged and left', read: share },
  { key: 'recall', name: 'Leavers caught', read: share },
  { key: 'roc_auc', name: 'Ranks leavers first', read: share },
  { key: 'pr_auc', name: 'PR-AUC', read: number },
  { key: 'brier', name: 'Brier, lower is better', read: number, low: true },
];

function board(results) {
  const best = Object.fromEntries(
    MEASURES.map(({ key, low }) => [key, (low ? Math.min : Math.max)(...results.map(([, scores]) => scores[key]))]),
  );
  const cell = (scores, { key, read }) =>
    h('td', { class: scores[key] === best[key] ? 'win' : null }, read(scores[key]));
  const rows = results.map(([name, scores]) =>
    h(
      'tr',
      {},
      h('th', { scope: 'row' }, MODELS[name]),
      MEASURES.map((m) => cell(scores, m)),
    ),
  );
  const head = ['Model', ...MEASURES.map(({ name }) => name)].map((name) => h('th', { scope: 'col' }, name));
  return h('table', {}, h('thead', {}, h('tr', {}, head)), h('tbody', {}, rows));
}

function show() {
  const cut = Number($('#cut').value) / 100;
  const results = Object.keys(MODELS).map((name) => [name, evaluate(held.left, held.chance[name], cut)]);
  $('#cutV').textContent = pct(cut);
  $('#board').replaceChildren(board(results));
  const [[, { confusion }]] = results;
  const [[, bothered], [missed, caught]] = confusion;
  const trade =
    cut < 0.35
      ? ' A low line catches more and wastes more.'
      : cut > 0.65
        ? ' A high line is rarely wrong, and mostly too late.'
        : '';
  const rest = `, misses ${whole(missed)} and bothers ${whole(bothered)} who were staying.${trade}`;
  say('#boardSays', `Flag from ${pct(cut)} and logistic regression catches `, hit(`${whole(caught)} leavers`), rest);
}

$('#cut').addEventListener('input', show);
show();
