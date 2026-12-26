// From numbers to places on a chart: ranges, round tick values and the two axes.

// about n round values between two ends
export function ticks(low, high, n) {
  const raw = (high - low) / n || 1;
  const power = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].find((k) => k * power >= raw) * power;
  const out = [];
  for (let v = Math.ceil(low / step) * step; v <= high + step * 1e-6; v += step)
    out.push(Math.abs(v) < step * 1e-9 ? 0 : v);
  return out;
}

function rangeX({ x, series }, xs) {
  if (x?.domain) return x.domain;
  const columns = series.map((one) => one.x || xs);
  const low = Math.min(...columns.map((column) => column[0]));
  const high = Math.max(...columns.map((column) => column.at(-1)));
  return [low, high === low ? low + 1 : high];
}

function rangeY({ y, series, bands = [], dots = [] }) {
  if (y?.domain) return y.domain;
  const values = [
    ...series.flatMap((one) => one.y),
    ...bands.flatMap((band) => [...band.lo, ...band.hi]),
    ...dots.map((dot) => dot.y),
  ].filter(Number.isFinite);
  if (!values.length) return [0, 1];
  const low = Math.min(...values);
  const high = Math.max(...values);
  if (y?.log) return [low, high];
  const room = (high - low || Math.abs(high) || 1) * 0.06;
  return [y?.zero ? Math.min(0, low) : low - room, high + room];
}

// everything a chart needs to place its parts: X and Y turn values into pixels
export function plan(options, width, height) {
  const { x, y, series } = options;
  const fx = x?.fmt || String;
  const fy = y?.fmt || ((v) => String(+v.toPrecision(3)));
  const xs = series[0].x || series[0].y.map((_, i) => i);
  const [x0, x1] = rangeX(options, xs);
  const [y0, y1] = rangeY(options);
  const flat = y?.log ? (v) => Math.log10(Math.max(v, 1e-9)) : (v) => v;
  const yTicks = y?.log
    ? ticks(flat(y0), flat(y1), 3).map((v) => 10 ** v)
    : ticks(y0, y1, Math.max(2, Math.round(height / 60)));
  const left = Math.max(26, ...yTicks.map((v) => fy(v).length * 6.9 + 12));
  const right = width - 12;
  const top = 10;
  const bottom = height - (x?.label ? 38 : 24);
  const whole = (v) => !x?.whole || Number.isInteger(v);
  return {
    fx,
    fy,
    xs,
    left,
    right,
    top,
    bottom,
    xTicks: x?.ticks || ticks(x0, x1, Math.max(2, Math.floor(width / 110))).filter(whole),
    yTicks,
    X: (v) => left + ((v - x0) / (x1 - x0)) * (right - left),
    Y: (v) => top + (1 - (flat(v) - flat(y0)) / (flat(y1) - flat(y0) || 1)) * (bottom - top),
  };
}
