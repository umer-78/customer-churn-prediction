// The hero's scene: every held-out customer as a peg, sorted by the risk the model gave them, so the field climbs to the right.
// The ones who really left are orange. A gate slides in from the risky side; whoever it passes has been called and lights up.
const DEEP = 28; // customers in one column
const GAP = 0.128;
const DAY = { gone: '#e2631c', goneQuiet: '#f3cdb6', stay: '#5a7fc0', stayQuiet: '#cdd7e6', gate: 0.3 };
const NIGHT = { gone: '#ff8a4c', goneQuiet: '#5d3a2b', stay: '#5b8def', stayQuiet: '#27344b', gate: 0.42 };

const near = (rate, dt) => Math.min(1, dt * rate); // how far to move towards a goal this frame

// the gate: it sweeps most of the way in and back, or goes to the number of calls the visitor picked
function makeSweep(live, n) {
  const far = n * 0.72;
  let reach = 0;
  let way = 1;
  let rest = 0;
  return (dt) => {
    if (live.hold !== undefined) reach += (live.hold - reach) * near(5, dt);
    else if (rest > 0) rest -= dt;
    else {
      reach += way * dt * n * 0.11;
      if (reach > far || reach < 0) {
        reach = Math.max(0, Math.min(far, reach));
        way = -way;
        rest = 1.6;
      }
    }
    return reach;
  };
}

function makePegs({ THREE, lite, plain }, { risk, left }, look) {
  const n = risk.length;
  const shape = lite ? new THREE.BoxGeometry(0.085, 1, 0.085) : new THREE.CylinderGeometry(0.046, 0.046, 1, 10);
  const mesh = plain(new THREE.InstancedMesh(shape, new THREE.MeshStandardMaterial({ roughness: 0.55 }), n));
  mesh.frustumCulled = false;
  mesh.userData.loose = true;
  const [gone, goneQuiet, stay, stayQuiet] = ['gone', 'goneQuiet', 'stay', 'stayQuiet'].map(
    (name) => new THREE.Color(look[name]),
  );
  const colour = new THREE.Color();
  const place = new THREE.Matrix4();
  const lit = new Float32Array(n);
  const width = Math.ceil(n / DEEP) * GAP;
  const paint = (i) =>
    left[i] ? colour.copy(goneQuiet).lerp(gone, 0.45 + 0.55 * lit[i]) : colour.copy(stayQuiet).lerp(stay, lit[i]);
  const update = (called, dt) => {
    for (let i = 0; i < n; i++) {
      lit[i] += ((i < called ? 1 : 0) - lit[i]) * near(9, dt);
      const tall = 0.08 + risk[i] * 1.25;
      const x = width / 2 - (Math.floor(i / DEEP) + 0.5) * GAP;
      place.makeScale(1, tall, 1).setPosition(x, tall / 2, ((i % DEEP) - (DEEP - 1) / 2) * GAP);
      mesh.setMatrixAt(i, place);
      mesh.setColorAt(i, paint(i));
    }
    mesh.instanceMatrix.needsUpdate = true;
    mesh.instanceColor.needsUpdate = true;
  };
  return { mesh, update, width, depth: DEEP * GAP };
}

function makeGate({ THREE, A, plain, label }, { width, depth }, look) {
  const shape = new THREE.BoxGeometry(0.03, 1.75, depth + 0.3);
  const mesh = plain(
    new THREE.Mesh(shape, new THREE.MeshBasicMaterial({ color: A, transparent: true, opacity: look.gate })),
  );
  mesh.position.y = 0.88;
  mesh.userData.loose = true;
  const top = new THREE.Object3D();
  top.position.set(0, 0.95, -depth / 2);
  mesh.add(top);
  const words = label('Called this side', top, { dy: -12, cls: 'big' });
  const update = (reach) => {
    mesh.position.x = width / 2 - (reach / DEEP) * GAP;
    words.on = reach > DEEP;
  };
  return { mesh, update };
}

// the front edge and what its two ends mean
function makeFloor({ THREE, INK, path, label }, { width, depth }) {
  const front = depth / 2;
  const end = (x, words) => {
    const spot = new THREE.Object3D();
    spot.position.set(x, 0, front);
    label(words, spot, { dy: 16 });
    return spot;
  };
  const edge = path(
    [
      [-width / 2, 0, front + 0.08],
      [width / 2, 0, front + 0.08],
    ],
    INK,
    0.4,
  );
  return [edge, end(-width / 2, 'Lowest risk'), end(width / 2, 'Highest risk')];
}

export default function field(s) {
  const { THREE, live, night, root, tick, plain, tilt } = s;
  if (!live.crowd) return;
  const look = night ? NIGHT : DAY;
  const pegs = makePegs(s, live.crowd, look);
  const gate = makeGate(s, pegs, look);
  const frame = plain(
    new THREE.Mesh(new THREE.BoxGeometry(pegs.width * 1.02, 1.9, pegs.depth), new THREE.MeshBasicMaterial()),
  );
  frame.position.y = 0.6; // unseen: tells the camera how much room the field needs
  frame.visible = false;
  const group = new THREE.Group();
  group.add(pegs.mesh, gate.mesh, frame, ...makeFloor(s, pegs));
  root.add(group);
  tilt(0.42);
  const sweep = makeSweep(live, live.crowd.risk.length);
  tick.push((t, dt) => {
    const reach = sweep(dt);
    const called = Math.round(reach);
    live.at?.(called);
    gate.update(reach);
    pegs.update(called, dt);
    group.rotation.y = -0.34 + Math.sin(t * 0.2) * 0.14;
  });
}
