// Finding and making elements.
export const $ = (selector, root = document) => root.querySelector(selector);
export const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

const nothing = (value) => value === null || value === undefined || value === false;
const put = (el, kids) => {
  el.append(...kids.flat(3).filter((kid) => !nothing(kid)));
  return el;
};

function setProp(el, name, value) {
  if (nothing(value)) return;
  if (name.startsWith('on')) el.addEventListener(name.slice(2), value);
  else if (name === 'style' && typeof value === 'object')
    for (const [property, v] of Object.entries(value)) el.style.setProperty(property, v);
  else if (name in el && !name.startsWith('aria') && typeof value !== 'string') el[name] = value;
  else el.setAttribute(name, value === true ? '' : value);
}

// h('button', { type: 'button', onclick }, 'Go') makes an HTML element; kids may be text, elements or lists of either
export function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [name, value] of Object.entries(props)) setProp(el, name, value);
  return put(el, kids);
}

// the same for SVG, where everything is an attribute
export function s(tag, attrs = {}, ...kids) {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [name, value] of Object.entries(attrs)) if (!nothing(value)) el.setAttribute(name, value);
  return put(el, kids);
}

export const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
