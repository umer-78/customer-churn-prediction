// The theme's colours as numbers, for canvases and 3D, and a call when the theme changes.
import { h } from './dom.js';

let probe;
const getProbe = () => {
  if (!probe) {
    probe = h('i', { style: { position: 'absolute', visibility: 'hidden' } });
    document.body.append(probe);
  }
  return probe;
};

// css('--accent') or css('#fff', 0.5): { r, g, b, a }, and a colour string when used as text
export function css(value, alpha) {
  const el = getProbe();
  el.style.color = '';
  el.style.color = value.startsWith('--') ? `var(${value})` : value;
  const text = getComputedStyle(el).color;
  const scale = text.startsWith('color(') ? 255 : 1;
  const [r, g, b, a = 1] = (text.match(/-?[\d.]+(e-?\d+)?/g) || [0, 0, 0]).map(Number);
  const colour = { r: r * scale, g: g * scale, b: b * scale, a };
  return Object.defineProperty(colour, 'toString', {
    value: () => `rgb(${colour.r} ${colour.g} ${colour.b} / ${alpha ?? a})`,
  });
}

export const mix = (a, b, t) => ({ r: a.r + (b.r - a.r) * t, g: a.g + (b.g - a.g) * t, b: a.b + (b.b - a.b) * t });

const listeners = new Set();
export function onTheme(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

let timer;
const tell = () => {
  clearTimeout(timer);
  timer = setTimeout(() => listeners.forEach((fn) => fn()), 60);
};
addEventListener('fx:theme', tell);
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', tell);
