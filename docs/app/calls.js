// "Who's worth a call?": what a campaign makes, by how far down the list it goes.
import { $, chart, dollars, hit, pct, plural, say, tween, whole } from '../ui/index.js';
import { campaign } from '../churn.js';
import { held } from './data.js';

const DIALS = ['cost', 'value', 'success', 'stop'];
const draw = chart('#moneyChart');

export const terms = () => ({
  cost: Number($('#cost').value),
  value: Number($('#value').value),
  success: Number($('#success').value) / 100,
});

function verdict({ found, money, best }, stop) {
  if (best === 0)
    return [
      'On these terms ',
      hit('no call pays for itself'),
      '. An offer costs more than it brings back, even with the riskiest customers.',
    ];
  const close = Math.abs(stop - best) < 12;
  return [
    `${plural(stop, 'call')} would reach `,
    hit(`${whole(found[stop])} of the ${whole(found.at(-1))} leavers`),
    ` and make ${dollars(money[stop])}. `,
    close
      ? 'That’s about as good as it gets.'
      : `The best place to stop is ${whole(best)}, for ${dollars(money[best])}.`,
  ];
}

function moneyLines(logistic, boosting, { cost, value, success }) {
  const x = logistic.money.map((_, i) => i).filter((i) => i % 10 === 0);
  const each = (logistic.found.at(-1) / held.left.length) * success * value - cost; // a call to anyone at all
  return [
    { name: 'Logistic regression', color: 'var(--c1)', x, y: x.map((i) => logistic.money[i]), width: 2.8 },
    { name: 'Gradient boosting', color: 'var(--c3)', x, y: x.map((i) => boosting.money[i]) },
    { name: 'Calling at random', color: 'var(--w-dim)', x, y: x.map((i) => i * each), dash: '3 5' },
  ];
}

function show() {
  const deal = terms();
  const stop = Number($('#stop').value);
  const [logistic, boosting] = ['logistic', 'boosting'].map((name) => campaign(held.left, held.chance[name], deal));
  const { money, best } = logistic;
  $('#costV').textContent = dollars(deal.cost);
  $('#valueV').textContent = dollars(deal.value);
  $('#successV').textContent = pct(deal.success);
  $('#stopV').textContent = plural(stop, 'customer');
  $('#toBest').disabled = stop === best;
  say('#callsSay', ...verdict(logistic, stop));
  draw({
    height: innerWidth < 620 ? 250 : 320,
    series: moneyLines(logistic, boosting, deal),
    marks: [{ x: stop, name: 'you' }],
    dots: [
      { x: best, y: money[best], color: 'var(--c2)', r: 6 },
      { x: stop, y: money[stop], color: 'var(--c1)', r: 5 },
    ],
    x: { label: 'Customers called, riskiest first', fmt: whole, name: 'After' },
    y: { fmt: dollars },
    table: true,
    label: 'Money made against customers called',
  });
}

for (const id of DIALS) $(`#${id}`).addEventListener('input', show);
$('#toBest').addEventListener('click', () => {
  const from = Number($('#stop').value);
  const to = campaign(held.left, held.chance.logistic, terms()).best;
  tween((t) => {
    $('#stop').value = String(Math.round(from + (to - from) * t));
    show();
  }, 600);
});

show();
