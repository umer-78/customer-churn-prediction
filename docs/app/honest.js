// "When it says 70%, is it 70%?": what each model said against what happened.
import { $, choices, h, hit, onResize, pct, plural, s, say, tip } from '../ui/index.js';
import { honesty } from '../churn.js';
import { MODELS, held } from './data.js';

const MARGIN = { left: 48, bottom: 46, right: 14, top: 12 };
const STOPS = [0, 0.25, 0.5, 0.75, 1];
const ADVICE = {
  logistic:
    ' It was trained to treat leavers and stayers as equally common, which finds more leavers but pushes every number up. Use it to rank, not to quote.',
  forest: ' Its order is useful. Its percentages run a little high.',
  boosting: ' This is the one to use if you’ll show the percentage to anyone.',
};
let judged = 'logistic';

function frame(width) {
  const height = Math.min(460, width * 0.86);
  const { left, bottom, right, top } = MARGIN;
  return {
    width,
    height,
    X: (v) => left + v * (width - left - right),
    Y: (v) => top + (1 - v) * (height - top - bottom),
  };
}

function axes({ height, X, Y }) {
  const under = height - MARGIN.bottom + 18;
  const middle = 'middle';
  return [
    STOPS.flatMap((v) => [
      s('line', { x1: X(0), x2: X(1), y1: Y(v), y2: Y(v), class: 'grid' }),
      s('text', { x: X(0) - 8, y: Y(v) + 4, 'text-anchor': 'end' }, pct(v)),
      s('text', { x: X(v), y: under, 'text-anchor': middle }, pct(v)),
    ]),
    s('text', { x: (X(0) + X(1)) / 2, y: height - 6, 'text-anchor': middle }, 'What the model said'),
    s('text', { x: X(0) + 6, y: MARGIN.top + 6 }, 'How many really left'),
    s('line', { x1: X(0), x2: X(1), y1: Y(0), y2: Y(1), class: 'truth' }),
  ];
}

function group({ said, was, count }, { X, Y }) {
  const dot = s('circle', { cx: X(said), cy: Y(was), r: 4 + Math.sqrt(count) * 0.55, class: 'said' });
  const tell = (event) =>
    tip.show(event.clientX, event.clientY, plural(count, 'customer'), [
      { value: pct(said), label: 'said' },
      { value: pct(was), label: 'left' },
    ]);
  dot.addEventListener('pointermove', tell);
  dot.addEventListener('pointerdown', tell);
  dot.addEventListener('pointerleave', () => tip.hide());
  return [s('line', { x1: X(said), x2: X(said), y1: Y(said), y2: Y(was), class: 'miss' }), dot];
}

function show() {
  const host = $('#honestChart');
  if (!host.clientWidth) return;
  const points = honesty(held.left, held.chance[judged]);
  const geo = frame(host.clientWidth);
  const words = points.map((p) => `${pct(p.said)} said, ${pct(p.was)} left`).join('; ');
  const { width, height } = geo;
  const about = { role: 'img', 'aria-label': `What ${MODELS[judged]} said against what happened: ${words}` };
  const svg = s(
    'svg',
    { width, height, viewBox: `0 0 ${width} ${height}`, ...about },
    axes(geo),
    points.map((p) => group(p, geo)),
  );
  host.replaceChildren(h('div', { class: 'chart' }, svg));

  const miss = (p) => Math.abs(p.said - p.was);
  const worst = points.filter((p) => p.count > 40).reduce((a, p) => (miss(p) > miss(a) ? p : a));
  const end = miss(worst) < 0.1 ? ', and that’s its worst miss.' : '.';
  say(
    '#honestSays',
    `When ${MODELS[judged].toLowerCase()} says ${pct(worst.said)}, `,
    hit(`${pct(worst.was)} leave`),
    end,
    ADVICE[judged],
  );
}

const judgedOnes = Object.keys(ADVICE).map((name) => [name, MODELS[name]]);
choices(
  '#which',
  () => judgedOnes,
  () => judged,
  (name) => {
    judged = name;
    show();
  },
);
onResize($('#honestChart'), show);
show();
