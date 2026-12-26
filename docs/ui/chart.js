// A line chart that can be read three ways: by eye, with a pointer or the arrow keys, and as a table.
//
// lineChart(host, {
//   series: [{ name, color, y: [], x?: [], dash?, area?, width? }],
//   x: { label, fmt, tick, domain, ticks, whole, name }, y: { fmt, domain, log, zero },
//   bands: [{ lo: [], hi: [], x?, color, name }], marks: [{ x, name }], dots: [{ x, y, color, r }],
//   height, table, label, legend, onpoint, onleave,
// })
import { clamp, h, s } from './dom.js';
import { plan } from './scale.js';
import { tip } from './tip.js';
import { onResize } from './view.js';

const at = (v) => v.toFixed(1);
const ring = (color) => `fill:${color};stroke:var(--w-panel);stroke-width:2`;

// ── the parts of the picture ──
const gridLines = ({ yTicks, Y, fy, left, right, top, bottom }) =>
  yTicks
    .map((v) => [v, Y(v)])
    .filter(([, y]) => y >= top - 1 && y <= bottom + 1)
    .flatMap(([v, y]) => [
      s('line', { x1: left, x2: right, y1: y, y2: y, class: 'grid' }),
      s('text', { x: left - 7, y: y + 3.5, 'text-anchor': 'end' }, fy(v)),
    ]);

function xLabels({ x }, { xTicks, X, fx, left, right, bottom }, height) {
  const anchor = (place) => (place < left + 14 ? 'start' : place > right - 24 ? 'end' : 'middle');
  const labels = xTicks.map((v) =>
    s('text', { x: clamp(X(v), left + 4, right - 4), y: bottom + 16, 'text-anchor': anchor(X(v)) }, (x?.tick || fx)(v)),
  );
  const title = { x: (left + right) / 2, y: height - 4, 'text-anchor': 'middle', class: 'ax' };
  return x?.label ? [...labels, s('text', title, x.label)] : labels;
}

function bandShape({ x, lo, hi, color, opacity = 0.16 }, { X, Y, xs }) {
  const edge = (values) => values.map((v, i) => `${at(X((x || xs)[i]))},${at(Y(v))}`);
  const outline = [...edge(hi), ...edge(lo).reverse()];
  return s('path', { d: `M${outline.join('L')}Z`, style: `fill:${color};opacity:${opacity}` });
}

function markLine({ x, name }, { X, left, right, top, bottom }) {
  const place = X(x);
  const late = place > left + (right - left) * 0.7;
  const words = { x: place + (late ? -5 : 5), y: top + 9, 'text-anchor': late ? 'end' : 'start', class: 'ax' };
  return [
    s('line', { x1: place, x2: place, y1: top, y2: bottom, class: 'mark' }),
    name ? s('text', words, name) : null,
  ];
}

// a gap in the numbers is a gap in the line
function linePath({ x, y }, { X, Y, xs }) {
  let path = '';
  let drawing = false;
  y.forEach((v, i) => {
    const known = Number.isFinite(v);
    if (known) path += `${drawing ? 'L' : 'M'}${at(X((x || xs)[i]))},${at(Y(v))}`;
    drawing = known;
  });
  return path;
}

function seriesShapes(one, geo) {
  const d = linePath(one, geo);
  const dash = one.dash ? `stroke-dasharray:${one.dash};` : '';
  const line = s('path', {
    d,
    fill: 'none',
    style: `stroke:${one.color};stroke-width:${one.width || 2};${dash}`,
    'stroke-linejoin': 'round',
    'stroke-linecap': 'round',
    'data-series': one.name,
  });
  if (!one.area) return [line];
  const xs = one.x || geo.xs;
  const floor = `L${geo.X(xs[one.y.length - 1])},${geo.bottom}L${geo.X(xs[0])},${geo.bottom}Z`;
  return [s('path', { d: d + floor, style: `fill:${one.color};opacity:.12` }), line];
}

function legend({ series, bands = [], legend: always }) {
  if (series.length < 2 && !bands.length && !always) return [];
  const kind = (one) => (one.lo ? 'swatch' : one.dash ? 'dash' : '');
  return [...series, ...bands]
    .filter((one) => one.name)
    .map((one) => h('span', {}, h('i', { class: kind(one), style: { '--c': one.color } }), one.name));
}

// the same numbers as text, thinned to about sixty rows
function numbers({ x, series }, { xs, fx, fy }) {
  const step = Math.max(1, Math.ceil(xs.length / 60));
  const cell = (one, v, i) => one.y[one.x ? one.x.indexOf(v) : i];
  const row = (v, i) =>
    h(
      'tr',
      {},
      h('td', {}, fx(v)),
      series.map((one) => h('td', {}, Number.isFinite(cell(one, v, i)) ? fy(cell(one, v, i)) : '')),
    );
  const names = [x?.label || x?.name || 'When', ...series.map((one) => one.name)];
  return h(
    'div',
    { class: 'scroll', tabIndex: 0, role: 'group', 'aria-label': 'The numbers in this chart' },
    h(
      'table',
      {},
      h(
        'thead',
        {},
        h(
          'tr',
          {},
          names.map((name) => h('th', { scope: 'col' }, name)),
        ),
      ),
      h(
        'tbody',
        {},
        xs.map((v, i) => (i % step ? null : row(v, i))),
      ),
    ),
  );
}

// ── the chart ──
class LineChart {
  constructor(host, options) {
    this.options = options;
    this.index = null; // which value the reader points at
    this.box = h('div', { class: 'chart', tabIndex: 0, role: 'img' });
    this.keys = h('div', { class: 'keys' });
    this.more = h('details', { class: 'chart-table' }, h('summary', {}, 'Show the numbers'));
    host.replaceChildren(this.keys, this.box);
    if (options.table) host.append(this.more);
    this.listen();
    onResize(this.box, () => this.draw());
    this.draw();
  }

  update(options) {
    this.options = { ...this.options, ...options };
    this.draw();
  }

  draw() {
    const { options, box } = this;
    const width = box.clientWidth;
    const height = options.height || 240;
    if (!width) return;
    const geo = plan(options, width, height);
    this.geo = geo;
    this.cross = s('g', { class: 'cross' });
    const { series, bands = [], marks = [], dots = [] } = options;
    box.replaceChildren(
      s(
        'svg',
        { width, height, viewBox: `0 0 ${width} ${height}`, 'aria-hidden': 'true' },
        gridLines(geo),
        xLabels(options, geo, height),
        bands.map((band) => bandShape(band, geo)),
        marks.map((mark) => markLine(mark, geo)),
        series.map((one) => seriesShapes(one, geo)),
        dots.map((dot) => s('circle', { cx: geo.X(dot.x), cy: geo.Y(dot.y), r: dot.r || 4.5, style: ring(dot.color) })),
        this.cross,
      ),
    );
    this.keys.replaceChildren(...legend(options));
    box.setAttribute('aria-label', options.label || `Line chart of ${series.map((one) => one.name).join(', ')}`);
    if (options.table && this.more.open) this.showNumbers();
  }

  showNumbers() {
    if (this.geo) this.more.replaceChildren(this.more.firstChild, numbers(this.options, this.geo));
  }

  // every x that any line has a value for
  stops() {
    const all = this.options.series.flatMap((one) => one.x || this.geo.xs);
    return [...new Set(all)].sort((a, b) => a - b);
  }

  nearest(x) {
    const { X } = this.geo;
    return this.stops().reduce((best, v, i, all) => (Math.abs(X(v) - x) < Math.abs(X(all[best]) - x) ? i : best), 0);
  }

  point(index, clientX, clientY) {
    const { options, geo, cross, box } = this;
    const { X, Y, fx, fy, top, bottom } = geo;
    const stops = this.stops();
    this.index = clamp(index, 0, stops.length - 1);
    const v = stops[this.index];
    const place = (one) => (one.x ? one.x.indexOf(v) : this.index);
    const lines = options.series
      .map((one) => ({ color: one.color, y: one.y[place(one)], label: one.name }))
      .filter((one) => Number.isFinite(one.y));
    const ranges = (options.bands || []).filter((band) => band.name && Number.isFinite(band.lo[place(band)]));
    cross.replaceChildren(
      s('line', { x1: X(v), x2: X(v), y1: top, y2: bottom }),
      ...lines.map((one) => s('circle', { cx: X(v), cy: Y(one.y), r: 4, style: ring(one.color) })),
    );
    const frame = box.getBoundingClientRect();
    tip.show(
      clientX ?? frame.left + X(v),
      clientY ?? frame.top + 40,
      `${options.x?.name ? `${options.x.name} ` : ''}${fx(v)}`,
      [
        ...lines.map((one) => ({ ...one, value: fy(one.y) })),
        ...ranges.map((band) => ({
          value: `${fy(band.lo[place(band)])} to ${fy(band.hi[place(band)])}`,
          label: band.name,
        })),
      ],
    );
    options.onpoint?.(v);
  }

  leave() {
    this.index = null;
    this.cross?.replaceChildren();
    tip.hide();
    this.options.onleave?.();
  }

  listen() {
    const { box, more } = this;
    more.addEventListener('toggle', () => more.open && this.showNumbers());
    box.addEventListener('pointermove', (event) => {
      if (this.geo)
        this.point(this.nearest(event.clientX - box.getBoundingClientRect().left), event.clientX, event.clientY);
    });
    box.addEventListener('pointerleave', () => this.leave());
    box.addEventListener('blur', () => this.leave());
    box.addEventListener('keydown', (event) => {
      const way = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
      if (!way || !this.geo) return;
      event.preventDefault();
      const start = way > 0 ? -1 : this.stops().length;
      this.point((this.index ?? start) + way);
    });
  }
}

export const lineChart = (host, options) => new LineChart(host, options);

// makes the chart on the first call and updates it on the next ones
export function chart(host) {
  let made;
  return (options) => {
    if (made) made.update(options);
    else made = lineChart(typeof host === 'string' ? document.querySelector(host) : host, options);
  };
}
