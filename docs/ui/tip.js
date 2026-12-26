// One tooltip for the page. Values lead, names follow.
import { clamp, h } from './dom.js';

let bubble;
const line = ({ color, value, label }) =>
  h('p', {}, color && h('i', { style: { background: color } }), h('b', {}, String(value)), label && ` ${label}`);

export const tip = {
  show(x, y, title, rows = []) {
    if (!bubble) {
      bubble = h('div', { class: 'tip', role: 'status' });
      document.body.append(bubble);
    }
    bubble.replaceChildren(...(title ? [h('p', { class: 'tip-t' }, title)] : []), ...rows.map(line));
    bubble.classList.add('on');
    const { offsetWidth: wide, offsetHeight: tall } = bubble;
    const left = x + 14 + wide > innerWidth ? x - wide - 14 : x + 14;
    const top = y - tall - 12 < 6 ? y + 18 : y - tall - 12;
    bubble.style.left = `${clamp(left, 6, innerWidth - wide - 6)}px`;
    bubble.style.top = `${clamp(top, 6, innerHeight - tall - 6)}px`;
  },
  hide() {
    bubble?.classList.remove('on');
  },
};
addEventListener('scroll', () => tip.hide(), { passive: true });
