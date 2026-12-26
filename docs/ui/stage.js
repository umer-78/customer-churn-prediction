// A 3D view in the page. It's built when it nears the screen, rests when it's out of sight or motion is paused, turns by drag
// or arrow keys, and is rebuilt when the theme changes.
//
// stage(host, build, settings) returns the view: { yaw, pitch, dist, target, fit, wake(), rebuild(), ready }
// build({ THREE, scene, root, camera, colour, label, host }) returns frame(time, step, view), or { frame, pick(ray, event, kind) }
import { clamp, h } from './dom.js';
import { still } from './motion.js';
import { css, onTheme } from './theme.js';
import { onSeen } from './view.js';

let three;
export const loadThree = () => (three ??= import('../vendor/three.js'));

const SETTINGS = {
  fov: 38,
  distance: 12,
  pitch: 0.2,
  yaw: 0,
  minPitch: -0.5,
  maxPitch: 1.3,
  sway: 0.12,
  turn: true,
  zoom: false,
  height: 1,
  lift: 0,
};
const NO_3D =
  'The 3D view needs WebGL, which this browser has switched off. Everything else on the page works without it.';
const KEYS = { ArrowLeft: [-0.12, 0], ArrowRight: [0.12, 0], ArrowUp: [0, 0.08], ArrowDown: [0, -0.08] };

class Stage {
  constructor(host, build, settings) {
    const all = { ...SETTINGS, ...settings };
    Object.assign(this, { host, build, settings: all, yaw: all.yaw, pitch: all.pitch, dist: all.distance });
    this.seen = true;
    this.spin = 0; // what's left of a push after letting go
    this.held = false;
    this.labels = [];
    host.tabIndex = 0;
    if (!host.hasAttribute('role')) host.setAttribute('role', 'group');
    this.ready = new Promise((resolve) => onSeen(host, async () => resolve(await this.start())));
  }

  async start() {
    try {
      this.THREE = await loadThree();
      this.renderer = new this.THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' });
    } catch {
      this.host.classList.add('no-3d');
      this.host.append(h('p', { class: 'no-3d-note' }, NO_3D));
      return null;
    }
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.host.prepend(this.renderer.domElement);
    this.camera = new this.THREE.PerspectiveCamera(this.settings.fov, 1, 0.1, 200);
    this.watch();
    this.listen();
    this.rebuild();
    this.resize();
    onTheme(() => this.rebuild());
    return this;
  }

  // ── the scene ──
  colour(value) {
    const { r, g, b } = css(value);
    return new this.THREE.Color().setRGB(r / 255, g / 255, b / 255, this.THREE.SRGBColorSpace);
  }

  label(text, cls = '') {
    const el = h('span', { class: `tag3d ${cls}`, 'aria-hidden': 'true' }, text);
    this.host.append(el);
    const tag = {
      el,
      p: new this.THREE.Vector3(),
      set(x, y, z) {
        tag.p.set(x, y, z);
        return tag;
      },
      text(words) {
        el.textContent = words;
        tag.width = undefined;
        return tag;
      },
    };
    this.labels.push(tag);
    return tag;
  }

  clear() {
    for (const tag of this.labels) tag.el.remove();
    this.labels = [];
    this.scene?.traverse((part) => {
      part.geometry?.dispose();
      for (const material of [part.material].flat()) material?.dispose?.();
    });
  }

  light(strength, ...place) {
    const lamp = new this.THREE.DirectionalLight(0xffffff, strength);
    lamp.position.set(...place);
    this.scene.add(lamp);
  }

  rebuild() {
    if (!this.renderer) return;
    this.clear();
    const { THREE, camera, host } = this;
    this.scene = new THREE.Scene();
    this.root = new THREE.Group();
    this.scene.add(this.root, new THREE.HemisphereLight(0xffffff, 0xaab0bc, 2.1));
    this.light(1.9, 6, 8, 7);
    this.light(0.9, -7, 2, 5);
    const parts = {
      THREE,
      scene: this.scene,
      root: this.root,
      camera,
      host,
      colour: (v) => this.colour(v),
      label: (...a) => this.label(...a),
    };
    const made = this.build(parts);
    this.frame = made?.frame || made;
    this.pick = made?.pick;
    this.wake();
  }

  // ── each picture ──
  wake() {
    if (this.renderer) this.next ||= requestAnimationFrame((now) => this.draw(now));
  }

  draw(now) {
    this.next = 0;
    if (!this.seen || document.hidden) return;
    const step = Math.min(0.25, (now - (this.last ?? now)) / 1000 || 0.016);
    this.last = now;
    const quiet = still();
    if (!this.held && this.settings.turn) {
      this.yaw += this.spin;
      this.spin *= 0.93;
    }
    const busy = this.frame?.(quiet ? 0 : now / 1000, step, this);
    this.aim(quiet || this.held ? 0 : Math.sin(now / 4200) * this.settings.sway);
    this.renderer.render(this.scene, this.camera);
    this.placeLabels();
    if (!quiet || busy || this.held || Math.abs(this.spin) > 1e-4) this.wake();
  }

  aim(sway) {
    const { camera, pitch, target, root } = this;
    const angle = this.yaw + sway;
    const far = this.dist * (this.fit === false ? 1 : clamp(1.25 / camera.aspect, 1, 2.1)); // narrow boxes step back
    const around = Math.cos(pitch) * far;
    camera.position.set(
      Math.sin(angle) * around,
      Math.sin(pitch) * far * this.settings.height,
      Math.cos(angle) * around,
    );
    if (target) camera.position.add(target);
    camera.lookAt(target || root.position);
  }

  placeLabels() {
    const { clientWidth: wide, clientHeight: tall } = this.host;
    this.spot ??= new this.THREE.Vector3();
    for (const tag of this.labels) {
      const spot = this.spot.copy(tag.p).applyMatrix4(this.root.matrixWorld).project(this.camera);
      tag.width ??= tag.el.offsetWidth;
      const x = clamp(
        ((spot.x + 1) / 2) * wide,
        Math.min(wide, tag.width) / 2,
        Math.max(wide / 2, wide - tag.width / 2),
      );
      tag.el.style.transform = `translate(-50%,-50%) translate(${x}px,${((1 - spot.y) / 2) * tall}px)`;
      tag.el.style.opacity = spot.z < 1 ? '' : 0;
    }
  }

  resize() {
    const { clientWidth: wide, clientHeight: tall } = this.host;
    if (!wide || !tall) return;
    this.renderer.setSize(wide, tall, false);
    this.camera.aspect = wide / tall;
    const { lift } = this.settings;
    if (lift) this.camera.setViewOffset(wide, tall, 0, tall * lift, wide, tall);
    else this.camera.updateProjectionMatrix();
    this.wake();
  }

  watch() {
    new ResizeObserver(() => this.resize()).observe(this.host);
    new IntersectionObserver(([entry]) => {
      this.seen = entry.isIntersecting;
      if (this.seen) this.wake();
    }).observe(this.host);
    document.addEventListener('visibilitychange', () => this.wake());
    addEventListener('fx:motion', () => this.wake());
  }

  // ── the visitor ──
  tilt(by) {
    this.pitch = clamp(this.pitch + by, this.settings.minPitch, this.settings.maxPitch);
  }

  ray(event) {
    this.caster ??= new this.THREE.Raycaster();
    const box = this.host.getBoundingClientRect();
    const place = {
      x: ((event.clientX - box.left) / box.width) * 2 - 1,
      y: 1 - ((event.clientY - box.top) / box.height) * 2,
    };
    this.caster.setFromCamera(place, this.camera);
    return this.caster;
  }

  grab(event) {
    this.held = true;
    this.from = { x: event.clientX, y: event.clientY, moved: 0 };
    this.spin = 0;
    if (event.pointerType === 'mouse') event.target.setPointerCapture(event.pointerId);
    this.wake();
  }

  drag(event) {
    if (!this.held || !this.settings.turn) {
      this.pick?.(this.ray(event), event, 'move');
      return;
    }
    const dx = event.clientX - this.from.x;
    const dy = event.clientY - this.from.y;
    this.from = { x: event.clientX, y: event.clientY, moved: this.from.moved + Math.abs(dx) + Math.abs(dy) };
    this.spin = -dx * 0.006;
    this.yaw += this.spin;
    if (event.pointerType === 'mouse') this.tilt(dy * 0.005); // a finger going up or down scrolls the page
    this.wake();
  }

  release(event) {
    if (this.held && this.from.moved < 6 && event.type === 'pointerup') this.pick?.(this.ray(event), event, 'click');
    this.held = false;
    this.wake();
  }

  wheel(event) {
    if (!event.ctrlKey && !event.metaKey) return; // a plain scroll belongs to the page
    event.preventDefault();
    const { distance } = this.settings;
    this.dist = clamp(this.dist * (1 + event.deltaY * 0.002), distance * 0.4, distance * 1.8);
    this.wake();
  }

  key(event) {
    const move = KEYS[event.key];
    if (!move || event.target !== this.host) return;
    event.preventDefault();
    this.yaw += move[0];
    this.tilt(move[1]);
    this.wake();
  }

  listen() {
    const canvas = this.renderer.domElement;
    canvas.addEventListener('pointerdown', (event) => this.grab(event));
    canvas.addEventListener('pointermove', (event) => this.drag(event));
    canvas.addEventListener('pointerup', (event) => this.release(event));
    canvas.addEventListener('pointercancel', (event) => this.release(event));
    canvas.addEventListener('pointerleave', () => this.pick?.(null, null, 'leave'));
    if (this.settings.zoom) canvas.addEventListener('wheel', (event) => this.wheel(event), { passive: false });
    this.host.addEventListener('keydown', (event) => this.key(event));
  }
}

export const stage = (host, build, settings) => new Stage(host, build, settings);
