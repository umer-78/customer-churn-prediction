// Small controls made of buttons.
import { $, h } from './dom.js';

// a row of buttons where one is chosen: items() lists [value, text]; returns a redraw function
export function choices(where, items, get, set, look = '') {
  const button = ([value, text]) =>
    h(
      'button',
      {
        type: 'button',
        class: look || null,
        'aria-pressed': String(get() === value),
        onclick: () => {
          set(value);
          draw(value);
        },
      },
      text,
    );
  // redrawing replaces the buttons, so the pressed one gets the keyboard's place back
  const draw = (pressed) => {
    const list = items();
    const host = $(where);
    const focused = host.contains(document.activeElement);
    host.replaceChildren(...list.map(button));
    if (focused) host.children[list.findIndex(([value]) => value === pressed)]?.focus();
  };
  draw();
  return () => draw(get());
}
