// Numbers and sentences, written the same way everywhere on the page.
import { $, h } from './dom.js';

export const whole = (value) => Math.round(value).toLocaleString('en-US');
export const pct = (value, digits = 0) => `${(value * 100).toFixed(digits)}%`;
export const dollars = (value) => `${value < 0 ? '−' : ''}$${whole(Math.abs(value))}`;
export const plural = (count, word, words = `${word}s`) => `${whole(count)} ${Math.round(count) === 1 ? word : words}`;

// the part of a sentence that carries the answer
export const hit = (text) => h('mark', {}, text);

// say('#here', 'Text and ', hit('the answer'), '.') replaces what stands there
export const say = (where, ...parts) => $(where).replaceChildren(...parts.filter((part) => part || part === 0));
