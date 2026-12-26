// The meeting point of the hero's 3D scene and the page: the scene waits for `ready`, then reads what the page put in `live`.
export const live = (globalThis.fxLive ||= {});
let open;
live.ready = new Promise((resolve) => (open = resolve));
export const showHero = () => open();
