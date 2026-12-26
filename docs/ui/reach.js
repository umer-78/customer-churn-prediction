// For keyboards and screen readers: whatever scrolls can be reached, and the floating tools are a place of their own.
import { $, $$, h } from './dom.js';

function reach() {
  for (const el of $$('.scroll, .scroll-x, pre')) {
    if (!el.hasAttribute('tabindex')) el.tabIndex = 0;
    if (el.hasAttribute('aria-label') && !el.hasAttribute('role')) el.setAttribute('role', 'group');
  }
}

function wrapTools() {
  const tools = $('.fx-dock');
  if (!tools) return false;
  if (!tools.closest('aside')) {
    const place = h('aside', { 'aria-label': 'Page tools' });
    tools.before(place);
    place.append(tools);
  }
  return true;
}

reach();
document.addEventListener('toggle', reach, true);
if (!wrapTools()) {
  const watch = new MutationObserver(() => wrapTools() && watch.disconnect());
  watch.observe(document.body, { childList: true, subtree: true });
  setTimeout(() => watch.disconnect(), 15000);
}
