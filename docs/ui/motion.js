// Movement, and when not to: the system's reduced motion setting and the page's own pause button both count.
import { clamp } from './dom.js';

const calm = matchMedia('(prefers-reduced-motion: reduce)');
export const still = () => calm.matches || document.documentElement.classList.contains('fx-still');

const easeOut = (t) => 1 - (1 - t) ** 3;

// runs draw(0…1) over a time, eased; at once when motion is off. Returns a stop function.
export function tween(draw, ms = 400, ease = easeOut) {
  if (still()) {
    draw(1);
    return () => {};
  }
  let id;
  let start;
  const go = (now) => {
    start ??= now;
    const share = clamp((now - start) / ms, 0, 1);
    draw(ease(share));
    if (share < 1) id = requestAnimationFrame(go);
  };
  id = requestAnimationFrame(go);
  return () => cancelAnimationFrame(id);
}
