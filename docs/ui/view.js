// What fits and what's on the screen: sharp canvases, and calls when a box changes width or comes into view.

// a canvas sized to its box and the screen's density, cleared and ready to draw on in CSS pixels
export function sharp(canvas, width = canvas.clientWidth, height = canvas.clientHeight) {
  const density = Math.min(2, devicePixelRatio || 1);
  const [w, h] = [Math.round(width * density), Math.round(height * density)];
  if (canvas.width !== w || canvas.height !== h) Object.assign(canvas, { width: w, height: h });
  const context = canvas.getContext('2d');
  context.setTransform(density, 0, 0, density, 0, 0);
  context.clearRect(0, 0, width, height);
  return context;
}

export function onResize(el, fn) {
  let width = 0;
  new ResizeObserver(() => {
    if (!el.clientWidth || el.clientWidth === width) return;
    width = el.clientWidth;
    fn();
  }).observe(el);
}

export function onSeen(el, fn, margin = '300px') {
  const watch = new IntersectionObserver(
    (entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      watch.disconnect();
      fn();
    },
    { rootMargin: margin },
  );
  watch.observe(el);
}
