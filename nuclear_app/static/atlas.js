/* Reactor Atlas - 3D reactor designs (cutaway + isometric plant site) with the project's isotope map.
   Based on the team's Reactor_Atlas.html; extended with an RBMK model, a plant-site view, and live isotope data
   (/api/atlas) drawn from the SQLite database. three.js is served from /static/vendor (works offline). */
(function () {
const $ = id => document.getElementById(id), stage = $('stage');
const qs = new URLSearchParams(location.search);
const renderer = new THREE.WebGLRenderer({canvas: $('c'), antialias: true, alpha: true});
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
const scene = new THREE.Scene();
const camP = new THREE.PerspectiveCamera(42, 1, .1, 100); camP.position.set(4.5, 2.6, 9);
const camO = new THREE.OrthographicCamera(-6, 6, 4, -4, .1, 100); camO.position.set(9, 8, 9); camO.lookAt(0, .6, 0);
let cam = camP, ctl = null, view = 'cut', mode = '3d';
function makeControls() {
  if (ctl) ctl.dispose();
  ctl = new THREE.OrbitControls(cam, $('c'));
  ctl.enableDamping = true; ctl.autoRotate = true; ctl.autoRotateSpeed = .6; ctl.maxPolarAngle = Math.PI * .52;
  ctl.target.set(0, view === 'cut' ? -.1 : .6, 0);
}
scene.add(new THREE.AmbientLight(0xffffff, .8));
const dl = new THREE.DirectionalLight(0xffffff, .75); dl.position.set(5, 8, 6); scene.add(dl);

const K = {blue: 0x3b7fd6, red: 0xd9482b, green: 0x3aa56b, yel: 0xe8c93a, org: 0xf08a24, gry: 0x8a9199, con: 0xb9b2a0, pale: 0xe9edf0, dk: 0x2b3138, gra: 0x55585d, cy: 0x6fd3e0, pnk: 0xd94f9a};
const mats = {}, mat = (c, op) => { const k = c + '_' + (op || 1); return mats[k] || (mats[k] = new THREE.MeshStandardMaterial(Object.assign({color: c, roughness: .5, metalness: .15}, op ? {transparent: true, opacity: op, depthWrite: false, side: THREE.DoubleSide} : {}))) };
let grp, anch = [], rods = [], tags = [], steam = [];
const add = (g, c, x, y, z, op, rot) => { const m = new THREE.Mesh(g, mat(c, op)); m.position.set(x, y, z); if (rot) m.rotation.set(...rot); grp.add(m); return m };
const cy = (r, h, c, x, y, z, op, rot) => add(new THREE.CylinderGeometry(r, r, h, 32), c, x, y, z, op, rot);
const bx = (w, h, d, c, x, y, z, op) => add(new THREE.BoxGeometry(w, h, d), c, x, y, z, op);
const sp = (r, c, x, y, z, op) => add(new THREE.SphereGeometry(r, 24, 16), c, x, y, z, op);
const V = a => new THREE.Vector3(...a);
function pipe(p, c, r = .06) { const cp = new THREE.CurvePath(); for (let i = 0; i < p.length - 1; i++) cp.add(new THREE.LineCurve3(V(p[i]), V(p[i + 1]))); grp.add(new THREE.Mesh(new THREE.TubeGeometry(cp, 160, r, 8), mat(c))) }
function coil(x, z, y0, h, r, c) { const p = []; for (let i = 0; i <= 36; i++) { const a = i * .7; p.push(new THREE.Vector3(x + Math.cos(a) * r, y0 + h * i / 36, z + Math.sin(a) * r)) } grp.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(p), 140, .025, 6), mat(c))) }
const tag = (n, x, y, z) => anch.push([n, V([x, y, z])]);
const floor = () => bx(7.4, .1, 4, 0x9aa3a8, 0, -1.6, 0);
const crane = (w, y) => { bx(w, .1, .3, K.yel, 0, y, 0); bx(.55, .2, .5, K.yel, 0, y + .02, 0) };
const dome = (r, h) => { add(new THREE.CylinderGeometry(r, r, h, 48, 1, true), K.con, 0, -1.55 + h / 2, 0, .13); add(new THREE.SphereGeometry(r, 48, 16, 0, 6.283, 0, 1.571), K.con, 0, -1.55 + h, 0, .13) };
const drives = (x, y, z, n) => { for (let i = 0; i < n; i++) rods.push(cy(.03, .5, K.dk, x + (i - (n - 1) / 2) * .18, y, z)) };
const chan = (x, y, z, h, n, s) => { for (let i = 0; i < n; i++) cy(.035, h, K.org, x + (i - (n - 1) / 2) * s, y, z) };

/* ---------------------------------------------------------------- cutaway models */
const B = {
pwr() { floor(); dome(2.4, 1.8); crane(3.4, 1.5);
 cy(.55, 1.8, K.blue, 0, -.6, 0, .55); sp(.55, K.blue, 0, .3, 0, .55); sp(.55, K.blue, 0, -1.5, 0, .55); cy(.32, .8, K.org, 0, -.7, 0); drives(0, 1, 0, 3);
 cy(.4, 1.8, K.blue, -1.4, -.65, 0, .6); sp(.4, K.green, -1.4, .25, 0); coil(-1.4, 0, -1.5, 1.5, .2, K.red);
 cy(.28, 1.6, K.green, 1.4, -.7, 0); sp(.28, K.green, 1.4, .1, 0);
 pipe([[-.55, -.2, 0], [-1.4, -.2, 0], [-1.4, -1.3, 0]], K.red); pipe([[-1.1, -1.5, .1], [0, -1.5, .1], [0, -1.3, .1]], K.blue); sp(.18, K.dk, -.6, -1.5, .1); pipe([[.5, -.3, 0], [1.4, -.3, 0]], K.red);
 pipe([[-1.4, .65, .2], [-1.4, 1.1, .2], [-3.3, 1.1, .2]], K.pale);
 tag('Reactor vessel', 0, -1.1, .8); tag('Control rods', 0, 1.3, 0); tag('Steam generator', -1.4, .6, .2); tag('Pressurizer', 1.4, .4, 0); tag('Steam to turbine', -2.9, 1.4, 0) },
bwr() { floor(); dome(2.4, 1.8); crane(3.4, 1.6);
 cy(.75, 2.6, K.blue, 0, -.25, 0, .45); sp(.75, K.blue, 0, 1.05, 0, .45); sp(.75, K.blue, 0, -1.55, 0, .45); cy(.5, 1, K.org, 0, -.95, 0);
 for (let i = -1; i <= 1; i++) cy(.11, .7, K.pale, i * .25, .55, 0); cy(.6, .2, K.cy, 0, .95, 0);
 for (let i = -1; i <= 1; i += 2) rods.push(cy(.03, .9, K.dk, i * .25, -1.7, .2));
 add(new THREE.TorusGeometry(1.35, .28, 16, 48), K.blue, 0, -1.3, 0, .6, [1.571, 0, 0]);
 pipe([[.3, 1.5, 0], [2, 1.5, 0]], K.pale); pipe([[2, .9, .1], [.7, .9, .1]], K.blue); pipe([[.6, -.8, 0], [1.2, -.8, 0], [1.2, -1.2, 0]], K.gry, .04);
 tag('Reactor core', 0, -1, .8); tag('Steam separators', 0, .7, .6); tag('Suppression pool', 1.3, -1.9, .6); tag('Steam to turbine', 2, 1.8, 0); tag('Control blades (from below)', 0, -2, .2) },
phwr() { floor(); dome(2.6, 1.8); crane(3.6, 1.5);
 cy(.7, 1.8, K.cy, 0, -.5, 0, .5, [0, 0, 1.571]); for (let j = -2; j <= 2; j++) for (let k = -1; k <= 1; k++) cy(.03, 2.6, K.org, 0, -.5 + j * .17, k * .2, null, [0, 0, 1.571]);
 bx(.5, .6, .6, K.gry, -1.5, -.5, 0); bx(.5, .6, .6, K.gry, 1.5, -.5, 0);
 [-1, 1].forEach(s => { cy(.32, 2, K.blue, s * 2, -.45, 0, .6); sp(.32, K.green, s * 2, .55, 0); coil(s * 2, 0, -1.3, 1.5, .16, K.red); pipe([[s * .9, -.25, 0], [s * 2, -.25, 0]], K.red); pipe([[s * .9, -.9, 0], [s * 2, -.9, 0]], K.blue); sp(.16, K.dk, s * 1.45, -.9, 0) });
 tag('Calandria (heavy-water tank)', 0, .45, .6); tag('Fuel channels', 0, -.5, .85); tag('Steam generator', 2, .95, 0); tag('Fuelling machine', -1.5, -.05, .5); tag('Steam generator', -2, .95, 0) },
sghwr() { floor(); bx(5.4, 3.2, 2.6, K.con, 0, 0, 0, .1); crane(4.2, 1.45);
 cy(.75, 1.8, K.cy, 0, -.6, 0, .5); for (let i = -2; i <= 2; i++) cy(.035, 2.7, K.org, i * .25, -.3, 0);
 [-1, 1].forEach(s => { cy(.28, .8, K.green, s * 1.6, .8, 0); sp(.28, K.green, s * 1.6, 1.2, 0); cy(.28, .1, K.green, s * 1.6, .4, 0); pipe([[s * .5, .9, 0], [s * .5, 1.2, .01], [s * 1.4, 1.2, .01]], K.blue); pipe([[s * 1.6, .4, 0], [s * 1.6, -1.3, 0], [s * .5, -1.3, 0]], K.blue); sp(.16, K.dk, s * 1.6, -.8, 0) });
 tag('Pressure tubes', 0, .2, .8); tag('Steam drum', 1.6, 1.6, 0); tag('Heavy-water moderator tank', 0, -1.5, .9); tag('Steam drum', -1.6, 1.6, 0) },
magnox() { floor(); dome(2.7, 1.7); crane(2.4, 1.45);
 sp(1, 0xa6845c, -.9, -.35, 0, .4); cy(.7, 1.3, K.gra, -.9, -.35, 0); chan(-.9, -.35, .1, 1.3, 5, .25); cy(.18, .6, K.dk, -.9, 1.1, 0);
 cy(.4, 2.8, K.green, 1.7, -.2, 0, .7); coil(1.7, 0, -1.5, 2.6, .2, K.red); cy(.43, .12, K.dk, 1.7, 1.25, 0);
 pipe([[-.2, .1, 0], [1.2, .1, 0], [1.2, .5, 0]], K.red); pipe([[1.4, -1.5, .1], [-.9, -1.55, .1], [-.9, -.9, .1]], K.blue); sp(.2, K.dk, .3, -1.5, .1);
 tag('Graphite core', -.9, -.35, 1.1); tag('Concrete/steel pressure vessel', -.9, 1.0, .9); tag('Boiler', 1.7, 1.55, 0); tag('Hot CO₂ gas duct', .5, .5, .3); tag('Charge machine', -.9, 1.55, 0) },
agr() { floor(); bx(4.4, 3.4, 3.2, K.con, 0, 0, 0, .1); crane(3.4, 1.6);
 cy(1.6, 2.8, K.con, 0, -.2, 0, .38); cy(.65, 1.4, K.gra, 0, -.4, 0); chan(0, -.4, .1, 1.4, 5, .24);
 for (let i = 0; i < 6; i++) { const a = i * 1.047; cy(.17, 2, K.green, Math.cos(a) * 1.15, -.2, Math.sin(a) * 1.15); sp(.15, K.dk, Math.cos(a) * 1.15, -1.4, Math.sin(a) * 1.15) }
 drives(0, .9, 0, 3); cy(.2, .5, K.dk, 0, 1.3, 0);
 tag('Concrete pressure vessel', 1.9, .9, 0); tag('Graphite core', 0, -.4, .9); tag('Boilers', 1.2, .9, .8); tag('Gas circulators', 0, -1.8, 1.3); tag('Control rods', 0, 1.3, .4) },
htgr() { floor(); bx(6, 3.4, 3, K.con, 0, 0, 0, .08); crane(3.6, 1.7);
 bx(2.5, 3, 1.9, 0xf2e08a, 0, -.1, 0, .45); for (let y = 0; y < 5; y++) add(new THREE.CylinderGeometry(.7, .7, .22, 6), K.gra, 0, -.9 + y * .26, 0); chan(0, -.5, .1, 1.4, 3, .3); drives(0, .55, 0, 3);
 [-1, 1].forEach(s => { cy(.28, 2.2, K.green, s * .95, -.1, 0); coil(s * .95, 0, -1, 1.8, .14, K.red); sp(.2, K.dk, s * .95, 1.1, 0) });
 tag('Pressure vessel', -1.5, 1.4, .9); tag('Graphite core', 0, -.5, 1); tag('Steam generator', 1, 1.4, 0); tag('Helium circulator', -1, 1.35, 0); tag('Control rods', 0, .85, .2) },
fbr() { floor(); bx(6.4, 3.2, 2.8, K.con, 0, 0, 0, .08); crane(5.2, 1.55);
 cy(1.2, 2, K.org, 0, -.5, 0, .5); cy(.4, .8, K.pnk, 0, -.9, 0); cy(1.25, .2, K.gry, 0, .55, 0);
 [-1, 1].forEach(s => { cy(.2, 1.5, K.cy, s * .8, -.25, 0) }); for (let s = -1; s <= 1; s += 2) cy(.16, 1.4, K.blue, 0, -.25, s * .8); drives(0, .9, 0, 3);
 cy(.35, 2.2, K.blue, 2.4, -.5, 0, .6); coil(2.4, 0, -1.5, 1.9, .17, K.red); sp(.35, K.green, 2.4, .6, 0, .7);
 pipe([[.8, .55, 0], [.8, .9, 0], [2.4, .9, .1], [2.4, .6, .1]], K.red); pipe([[-.8, .55, 0], [-.8, 1.05, 0], [2.1, 1.05, -.1]], K.red, .05); pipe([[2.4, -1.4, 0], [1.8, -1.5, 0], [-.8, -1.5, 0], [-.8, -.9, 0]], K.blue);
 tag('Sodium pool', 0, .1, 1.4); tag('Core', 0, -.9, .9); tag('Intermediate heat exchanger', .8, .8, .3); tag('Primary pump', 0, .3, .9); tag('Steam generator', 2.4, 1.2, 0); tag('Rotating plug', 0, .75, -.6) },
rbmk() { floor(); bx(4.4, 3.4, 3, K.con, 0, 0, 0, .09); crane(4.2, 1.62);
 cy(1.25, 1.9, K.gra, 0, -.55, 0, .9);
 for (let j = -2; j <= 2; j++) for (let k = -2; k <= 2; k++) if (j * j + k * k <= 5) cy(.035, 2.7, K.org, j * .36, -.45, k * .36);
 cy(1.3, .16, K.gry, 0, .55, 0); cy(1.3, .16, K.gry, 0, -1.58, 0); drives(0, .9, 0, 3);
 [-1, 1].forEach(s => { cy(.27, 2.4, K.green, s * 1.45, 1.2, 0, null, [1.571, 0, 0]); sp(.27, K.green, s * 1.45, 1.2, 1.2); sp(.27, K.green, s * 1.45, 1.2, -1.2);
   pipe([[s * .7, .65, .3], [s * .9, 1.0, .3], [s * 1.45, 1.1, .3]], K.pale, .05);
   pipe([[s * 1.45, .95, -.4], [s * 1.95, .95, -.4], [s * 1.95, -1.1, -.4], [s * 1.3, -1.45, -.2], [s * .7, -1.45, 0]], K.blue); sp(.2, K.dk, s * 1.95, -.4, -.4) });
 bx(1.3, .3, .8, K.yel, 0, 1.25, 0); cy(.05, .5, K.dk, 0, .95, 0);
 tag('Graphite stack', 0, -.6, 1.3); tag('Vertical fuel channels', 0, -.1, .9); tag('Steam drum', -1.45, 1.55, 0); tag('Steam drum', 1.45, 1.55, 0); tag('Refuelling machine (on load)', 0, 1.65, 0); tag('Circulation pump', 1.95, -.2, -.4) }
};

/* ---------------------------------------------------------------- plant-site (isometric) models */
const matD = (c) => new THREE.MeshStandardMaterial({color: c, roughness: .7, metalness: .05, side: THREE.DoubleSide});
function ground() { bx(11.4, .3, 7.4, 0xc4ccd1, 0, -.15, 0); bx(10.8, .06, 6.8, 0x86b46f, 0, .02, 0) }
function road(x, z, w, d) { bx(w, .05, d, 0x3a3f45, x, .06, z) }
function tree(x, z, s = 1) { cy(.035 * s, .22 * s, 0x6b4a2b, x, .15 * s, z); add(new THREE.ConeGeometry(.15 * s, .46 * s, 8), 0x2f7d3b, x, .46 * s, z) }
function water(w, d, x, z) { bx(w, .08, d, 0x3b8fd6, x, .06, z, .85) }
function tower(x, z, r, h) {
  const pts = [], rt = r * .55, yt = h * .7, c = h * .45;
  for (let i = 0; i <= 24; i++) { const y = h * i / 24; pts.push(new THREE.Vector2(rt * Math.sqrt(1 + ((y - yt) / c) ** 2), y)) }
  const m = new THREE.Mesh(new THREE.LatheGeometry(pts, 40), matD(0xe3e8ec)); m.position.set(x, 0, z); grp.add(m);
  const top = pts[pts.length - 1].x;
  const ring = new THREE.Mesh(new THREE.TorusGeometry(top, .022, 8, 40), mat(K.red)); ring.rotation.x = Math.PI / 2; ring.position.set(x, h, z); grp.add(ring);
  for (let k = 0; k < 3; k++) { const s = add(new THREE.SphereGeometry(top * (.6 + k * .12), 16, 12), 0xffffff, x + k * .12, h + .25 + k * .32, z - k * .05, .5 - k * .12); steam.push([s, k]) }
}
function stack(x, z, h) { const n = 5, r = .07; for (let i = 0; i < n; i++) cy(r - i * .004, h / n, i % 2 ? 0xf2f2f2 : K.red, x, h / n * (i + .5), z) }
function containment(x, z, r, h) { cy(r, h, 0xd8d3c4, x, h / 2, z); add(new THREE.SphereGeometry(r, 32, 12, 0, 6.283, 0, 1.571), 0xd8d3c4, x, h, z) }
function hall(x, z, w, d, h) { bx(w, h, d, 0xdfe5e9, x, h / 2, z); bx(w + .06, .06, d + .06, 0x5a6670, x, h + .03, z); bx(w + .02, .12, d + .02, 0x386cb0, x, h * .55, z, .0 || null) }
function pylon(x, z) { cy(.015, .6, K.gry, x, .3, z); bx(.28, .02, .02, K.gry, x, .55, z); bx(.2, .02, .02, K.gry, x, .45, z) }
function sitecrane(x, z, h) { cy(.025, h, K.org, x, h / 2, z); bx(.7, .04, .04, K.org, x + .25, h, z); bx(.05, .12, .05, K.org, x - .08, h - .07, z) }
function plant(o) {
  ground(); road(0, 3, 10.8, .45); road(-4.9, 0, .4, 6.4);
  (o.domes || []).forEach(a => containment(...a));
  (o.boxes || []).forEach(([x, z, w, d, h]) => { bx(w, h, d, 0xd8d3c4, x, h / 2, z); bx(w + .05, .06, d + .05, 0x9aa3a8, x, h + .03, z) });
  (o.cyls || []).forEach(([x, z, r, h]) => cy(r, h, 0xd8d3c4, x, h / 2, z));
  if (o.hall) hall(...o.hall);
  (o.towers || []).forEach(a => tower(...a));
  (o.stacks || []).forEach(a => stack(...a));
  if (o.water) water(11.2, 1.4, 0, -3.2);
  for (let i = 0; i < 4; i++) pylon(4.4 + i * .35, 2.3);
  sitecrane(-4.1, 2.3, 1.1); sitecrane(1.9, -2.4, .9);
  [[-4.6, 1.8], [-4.6, -2.6], [-3.6, -2.7], [4.8, -2.6], [4.8, 0], [5.0, 1.4], [-1.2, 2.5], [0.8, 2.5], [2.4, 2.4], [-5.0, 2.7]].forEach(([x, z], i) => tree(x, z, .8 + (i % 3) * .2));
  (o.labels || []).forEach(l => tag(...l));
}
const SITE = {
 pwr: {domes: [[-3.1, -.9, .85, 1.5], [-3.1, 1.0, .85, 1.5]], hall: [.3, -.1, 3.4, 1.1, 1.1], towers: [[3.7, -1.5, .95, 2.5], [3.7, 1.3, .8, 2.1]], stacks: [[-1.7, 2.3, 1.7]],
   labels: [['Containment (reactor inside)', -3.1, 2.0, -.9], ['Turbine hall', .3, 1.5, -.1], ['Cooling towers', 3.7, 2.9, -1.5]]},
 bwr: {boxes: [[-3.1, -.3, 1.7, 1.7, 1.9]], hall: [.1, -.3, 3.6, 1.2, 1.2], towers: [[3.7, -.2, .95, 2.5]], stacks: [[-1.7, 2.3, 1.8]],
   labels: [['Reactor building', -3.1, 2.2, -.3], ['Turbine hall (steam comes straight from core)', .1, 1.6, -.3], ['Cooling tower', 3.7, 2.9, -.2]]},
 phwr: {domes: [[-3.2, -.6, 1.05, 1.5]], cyls: [[-1.7, 1.2, .5, 2.0]], hall: [.8, -.6, 3.2, 1.2, 1.1], water: true, stacks: [[-1.9, -2.2, 1.4]],
   labels: [['Containment', -3.2, 2.1, -.6], ['Vacuum building (accident steam)', -1.7, 2.3, 1.2], ['Turbine hall', .8, 1.5, -.6], ['Lake / sea cooling water', 0, .4, -3.2]]},
 magnox: {boxes: [[-3.0, -1.3, 1.9, 2.0, 2.3], [-3.0, 1.3, 1.9, 2.0, 2.3]], hall: [.6, 0, 3.4, 1.3, 1.1], towers: [[3.7, -1.2, .9, 2.3]], stacks: [[-1.5, 3.1, 1.3]],
   labels: [['Reactor + boiler buildings (gas-graphite)', -3.0, 2.8, 0], ['Turbine hall', .6, 1.5, 0], ['Cooling tower', 3.7, 2.7, -1.2]]},
 agr: {boxes: [[-3.0, -.6, 2.3, 2.5, 2.2]], hall: [.5, -.6, 3.6, 1.2, 1.1], water: true,
   labels: [['Reactor building (pressure vessel inside)', -3.0, 2.6, -.6], ['Turbine hall', .5, 1.5, -.6], ['Sea cooling water', 0, .4, -3.2]]},
 htgr: {boxes: [[-3.1, -.8, 1.5, 1.3, 1.5], [-3.1, .9, 1.5, 1.3, 1.5]], hall: [.3, 0, 3.2, 1.1, .9], towers: [[3.7, 0, .8, 2.1]],
   labels: [['Reactor modules (helium-cooled)', -3.1, 1.9, 0], ['Turbine hall (shared)', .3, 1.3, 0], ['Cooling tower', 3.7, 2.5, 0]]},
 fbr: {cyls: [[-3.2, -.6, .9, 1.8]], boxes: [[-1.7, -.6, 1.2, 1.4, 1.5]], hall: [1.1, -.6, 2.8, 1.2, 1.1], towers: [[3.8, -1.3, .9, 2.4], [3.8, 1.3, .8, 2.1]], stacks: [[-1.9, 2.4, 1.4]],
   labels: [['Reactor building (sodium pool)', -3.2, 2.2, -.6], ['Steam generator building', -1.7, 1.9, -.6], ['Turbine hall', 1.1, 1.5, -.6], ['Cooling towers', 3.8, 2.8, 0]]},
 rbmk: {boxes: [[-2.7, -.9, 3.8, 1.5, 2.1]], hall: [.8, -.9, 4.4, 1.3, 1.2], towers: [[3.9, -1.6, 1.0, 2.7], [3.9, 1.3, .85, 2.2]], stacks: [[-.8, 1.7, 2.8], [-1.2, 1.7, 2.3]],
   labels: [['Long reactor hall (no full containment dome)', -2.7, 2.5, -.9], ['Turbine hall', .8, 1.6, -.9], ['Ventilation stacks', -1, 3.1, 1.7], ['Cooling towers', 3.9, 3.0, -1.6]]}
};
SITE.sghwr = SITE.phwr;

/* ---------------------------------------------------------------- descriptive data */
const I = {u235: ['U-235', 'fissile fuel', '#ff7a3d'], u238: ['U-238', 'fertile bulk; breeds Pu-239', '#b0a090'], pu: ['Pu-239', 'bred in the fuel, adds to the power', '#d94f9a'], h1: ['H-1', 'light-water moderator and coolant', '#2f8fe0'], h2: ['H-2', 'heavy-water moderator', '#7fd6e8'], b10: ['B-10', 'neutron absorber for control', '#5fb3a1'], fp: ['Cs-137 / Sr-90', 'fission products', '#e2c13a'], c12: ['C-12', 'graphite moderator', '#8a8d92'], gd: ['Gd-157', 'burnable absorber in the fuel', '#c47f3a']};
const mk = (k, t) => { const a = [...I[k]]; if (t) a[1] = t; return a };
const T = {
magnox: {n: 'Magnox gas-cooled', fuel: 'Natural uranium metal', mod: 'Graphite', cool: 'CO₂ gas', d: 'Early gas-graphite design. Natural uranium metal in magnesium-alloy cans, graphite blocks slow the neutrons, and CO₂ carries heat to boilers.', iso: [mk('u235', 'only 0.72% of natural uranium'), mk('u238'), mk('pu'), mk('c12'), ['Mg-24', 'magnesium alloy fuel cladding', '#c9a35a'], ['CO₂ (C-12, O-16)', 'coolant gas', '#9fb4c8'], mk('fp')]},
agr: {n: 'Advanced gas-cooled (AGR)', fuel: 'UO₂, 2–3.5% U-235', mod: 'Graphite', cool: 'CO₂ gas', d: 'Gas-graphite reactor with enriched fuel in steel cans and boilers inside a concrete pressure vessel. A UK design.', iso: [mk('u235', 'fissile fuel, 2–3.5% enriched'), mk('u238'), mk('pu'), mk('c12'), ['CO₂ (C-12, O-16)', 'coolant gas', '#9fb4c8'], mk('b10', 'boron steel control rods'), mk('fp')]},
htgr: {n: 'High-temperature gas-cooled (HTGR)', fuel: 'Coated-particle (TRISO) fuel', mod: 'Graphite', cool: 'Helium gas', d: 'Helium-cooled core of graphite blocks or pebbles holding coated fuel particles. Runs hotter than water reactors.', iso: [mk('u235', 'fissile kernels; HTR-PM uses about 8.5%'), mk('u238'), ['Th-232', 'fertile thorium in early US designs', '#46b36b'], mk('c12', 'graphite blocks, pebbles and reflector'), ['He-4', 'inert helium coolant', '#e6a8f0'], mk('b10', 'boron carbide control rods'), mk('fp', 'fission products held in the coatings')]},
bwr: {n: 'Boiling-water reactor (BWR)', fuel: 'UO₂, 3–5% U-235', mod: 'Light water', cool: 'Boiling light water', d: 'Water boils in the core and the steam goes straight to the turbine. Control blades enter from below, and a suppression pool handles accident steam.', iso: [mk('u235', 'fissile fuel, 3–5%'), mk('u238'), mk('pu'), mk('h1', 'water boils in the core'), mk('b10', 'boron carbide blades from below'), mk('gd'), mk('fp')]},
pwr: {n: 'Pressurised-water reactor (PWR)', fuel: 'UO₂, 3–5% U-235', mod: 'Light water', cool: 'Pressurised water', d: 'Water stays liquid under pressure in the primary loop and makes steam in separate steam generators, so turbine steam never touches the core. Russia’s VVER is the same principle with horizontal steam generators.', iso: [mk('u235', 'fissile fuel, 3–5%'), mk('u238'), mk('pu'), mk('h1'), mk('b10', 'boric acid and control rods'), mk('gd'), mk('fp')]},
sghwr: {n: 'Steam-generating heavy-water (SGHWR)', fuel: 'Slightly enriched UO₂', mod: 'Heavy water', cool: 'Boiling light water', d: 'Heavy-water tank pierced by vertical pressure tubes where light water boils into steam drums. A UK prototype design.', iso: [mk('u235', 'slightly enriched fuel'), mk('u238'), mk('pu'), mk('h2'), mk('h1', 'boiling light-water coolant'), mk('b10'), mk('fp')]},
phwr: {n: 'Pressurised heavy-water (PHWR / CANDU)', fuel: 'Natural UO₂', mod: 'Heavy water', cool: 'Pressurised heavy water', d: 'Heavy water slows neutrons so well that natural uranium works. Horizontal fuel channels are refuelled while running.', iso: [mk('u235', 'only 0.72% of natural uranium'), mk('u238', '99.28% of the fuel'), mk('pu'), mk('h2'), ['H-3', 'tritium formed from deuterium', '#4a86d8'], ['Cd / B-10', 'shutoff and control absorbers', '#e6c34a'], mk('fp')]},
fbr: {n: 'Fast breeder (FBR)', fuel: 'MOX (Pu-239 + U-238)', mod: 'None', cool: 'Liquid sodium', d: 'No moderator. Fast neutrons fission plutonium and convert U-238 into more Pu-239. Sodium cools the core, passing heat to a second sodium loop.', iso: [mk('pu', 'main fissile material'), mk('u238', 'converted into more Pu-239'), mk('u235', 'minor fissile component'), ['Na-23', 'molten sodium coolant', '#c9ccd2'], mk('b10', 'boron carbide control rods'), mk('fp')]},
rbmk: {n: 'RBMK (graphite, boiling water channels)', fuel: 'UO₂, about 2% U-235', mod: 'Graphite', cool: 'Boiling light water', d: 'A graphite block pierced by vertical pressure channels, each cooled by boiling water, with fuel replaced while running. Only the Soviet Union built it at scale; the 1986 Chernobyl reactor was this type. It has no full containment dome.', iso: [mk('u235', 'about 2% enriched fuel'), mk('u238'), mk('pu'), mk('c12', 'graphite stack: carbon-14 builds up here'), mk('h1', 'boiling light-water coolant'), mk('b10', 'boron carbide control rods'), mk('fp')]}
};
const ORDER = ['magnox', 'agr', 'htgr', 'bwr', 'pwr', 'sghwr', 'phwr', 'rbmk', 'fbr'];
const CO = {
US: {n: 'USA', f: 'United States', t: {pwr: 'Westinghouse and Combustion Engineering plants, plus the AP1000', bwr: 'GE designs, e.g. Peach Bottom and Browns Ferry', htgr: 'Fort St. Vrain, Colorado (closed 1989)'}},
RU: {n: 'Russia', f: 'Russia', t: {pwr: 'VVER-440, 1000 and 1200 at Novovoronezh and others', rbmk: 'RBMK channel reactors at Leningrad, Kursk and Smolensk (older units retired)', fbr: 'BN-600 and BN-800 at Beloyarsk'}},
CN: {n: 'China', f: 'China', t: {pwr: 'CPR-1000, Hualong One and imported designs', phwr: 'Qinshan III, CANDU 6 (2 units)', htgr: 'HTR-PM at Shidaowan, pebble bed', fbr: 'CEFR, experimental sodium fast reactor'}},
FR: {n: 'France', f: 'France', t: {pwr: 'EDF fleet of 900, 1300 and 1450 MWe units, plus the EPR', magnox: 'UNGG gas-graphite family at Chinon, Saint-Laurent, Bugey (all retired)', fbr: 'Phénix and Superphénix (retired)'}},
KR: {n: 'S. Korea', f: 'South Korea', t: {pwr: 'OPR-1000 and APR1400', phwr: 'Wolsong units, CANDU 6'}},
ALL: {n: 'All', f: 'All designs', t: {}}
};
const BANDS = ['< 1 day', '1 day - 1 year', '1 - 100 years', '100 - 100,000 years', '> 100,000 years'];
const BCOL = ['#e8f1f5', '#bcd7e3', '#7fb2cc', '#386cb0', '#1b2a6b'];
const CCOL = {'Fission product': '#d95f02', 'Activation': '#1b7f79', 'Actinide': '#386cb0'};
const catOf = c => (c.startsWith('Fuel') || c.startsWith('Actinide')) ? 'Actinide' : c;
const FAM_NAME = {LWR: 'light-water', PHWR: 'heavy-water', GCR: 'gas-graphite', RBMK: 'RBMK', HTGR: 'high-temperature gas', FAST: 'fast / sodium'};

let cc = 'US', ct = 'pwr', tYears = 0, isoCache = {}, famMap = {pwr: 'LWR', bwr: 'LWR', phwr: 'PHWR', sghwr: 'PHWR', magnox: 'GCR', agr: 'GCR', htgr: 'HTGR', fbr: 'FAST', rbmk: 'RBMK'};

function fy(y) { if (y < 1 / 365.25 * 2) return y * 8766 >= 1 ? Math.round(y * 8766) + ' h' : Math.round(y * 3.15576e7) + ' s'; if (y < 1) return Math.round(y * 365.25) + ' d'; if (y < 1000) return (+y.toPrecision(3)) + ' y'; if (y < 1e6) return Math.round(y).toLocaleString() + ' y'; if (y < 1e9) return (+(y / 1e6).toPrecision(3)) + ' million y'; return (+(y / 1e9).toPrecision(3)) + ' billion y' }
const remain = (t, hl) => Math.pow(2, -t / hl);
const fpct = r => r >= .995 ? '100%' : r < 1e-4 ? '<0.01%' : (r * 100 < 10 ? (r * 100).toFixed(2) : (r * 100).toFixed(0)) + '%';
function sliderYears(v) { v = +v; return v === 0 ? 0 : Math.pow(10, -3 + 9 * v / 100) }

/* ---------------------------------------------------------------- scene management */
function show(id) {
  ct = id; grp && scene.remove(grp); grp = new THREE.Group(); scene.add(grp); anch = []; rods = []; steam = [];
  if (view === 'cut') B[id](); else plant(SITE[id]);
  Reactor2D.render($('dia'), id, {label: T[id].n + ' schematic'});
  tags.forEach(t => t.el.remove());
  tags = anch.map(([n, v]) => { const el = document.createElement('div'); el.className = 'tag'; el.textContent = n; stage.appendChild(el); return {el, v} });
  const t = T[id], c = CO[cc], ex = c.t[id];
  $('info').innerHTML = '<h2>' + t.n + '</h2>' + (cc === 'ALL' ? '' : '<div class="ex">' + c.f + ': ' + (ex || 'none of this type') + '</div>') +
    (cc === 'ALL' && (id === 'agr' || id === 'sghwr') ? '<div class="ex">UK designs: none in the five countries covered</div>' : '') +
    '<p>' + t.d + '</p><div class="spec"><span>Fuel <b>' + t.fuel + '</b></span><span>Moderator <b>' + t.mod + '</b></span><span>Coolant <b>' + t.cool + '</b></span></div><div id="iso">' +
    t.iso.map(([s, d, col]) => '<div style="--c:' + col + '"><i></i><div><b>' + s + '</b><br><span>' + d + '</span></div></div>').join('') + '</div>' +
    '<h3>Isotopes expected in this design <span style="font-weight:400;color:var(--mute)">(project isotope map, from the database)</span></h3><div id="isomap" class="lead">Loading...</div>';
  [...$('chips').children].forEach(b => b.setAttribute('aria-pressed', b.dataset.id === id));
  notify({atlas: {country: cc, type: id, family: famMap[id], name: t.n}});
  loadIso();
}
function notify(m) { if (window.parent !== window) try { window.parent.postMessage(m, '*') } catch (e) {} }
function loadIso() {
  const code = cc, id = ct;
  (isoCache[code] ? Promise.resolve(isoCache[code]) : fetch('/api/atlas?country=' + code).then(r => r.json()).then(j => (isoCache[code] = j))).then(j => {
    if (code !== cc || id !== ct) return;
    famMap = j.atlas_family || famMap; drawIso(j);
  }).catch(() => { const el = $('isomap'); if (el) el.textContent = 'Isotope data unavailable (is the Flask server running?).' });
}
function drawIso(j) {
  const el = $('isomap'); if (!el) return;
  const fam = famMap[ct], f = j.families[fam];
  const approx = (ct === 'sghwr' || ct === 'agr');
  if (!f) { el.innerHTML = 'No team-reviewed ' + (FAM_NAME[fam] || fam) + ' reactors for ' + CO[cc].f + ' in the reviewed records.'; return }
  const counts = BANDS.map(b => f.isotopes.filter(i => i.band === b).length), tot = f.isotopes.length;
  let h = '<p class="lead">' + f.units + ' ' + FAM_NAME[fam] + ' team-reviewed reactor' + (f.units > 1 ? 's' : '') + (cc === 'ALL' ? ' across the five countries' : ' in ' + CO[cc].f) +
    (f.median_burnup_gwd_t ? ' &middot; median design burn-up ' + f.median_burnup_gwd_t.toFixed(1) + ' GWd/t' : '') +
    (ct === 'pwr' || ct === 'bwr' ? ' &middot; PWR and BWR share one list (the map works at light-water level)' : '') +
    (approx ? ' &middot; <b>no such units in the five countries: closest family shown</b>' : '') +
    '. Isotopes carried by at least half of these reviewed units are shown; dashed = flagged trend-based estimate. Half-lives are linked to the IAEA Live Chart.</p>' +
    '<div class="slider"><label for="tsl">Time after shutdown</label><input id="tsl" type="range" min="0" max="100" value="' + (tYears === 0 ? 0 : Math.round((Math.log10(tYears) + 3) / 9 * 100)) + '"><b id="tlab"></b></div>' +
    '<div class="bandbar">' + counts.map((n, k) => n ? '<span title="' + BANDS[k] + ': ' + n + '" style="width:' + (n / tot * 100) + '%;background:' + BCOL[k] + '"></span>' : '').join('') + '</div>';
  BANDS.forEach((b, k) => {
    const rows = f.isotopes.filter(i => i.band === b); if (!rows.length) return;
    h += '<div class="band">' + b + ' (' + rows.length + ')</div><div class="chips">' + rows.map(i =>
      '<span class="chip' + (i.assumed ? ' asm' : '') + '" data-hl="' + i.half_life_years + '" title="' + i.why.replace(/"/g, '') + ' | half-life source: ' + i.source + '" style="--c:' + CCOL[catOf(i.category)] + '"><i></i><b>' + i.name + '</b><em data-fy="' + fy(i.half_life_years) + '">' + fy(i.half_life_years) + '</em></span>').join('') + '</div>';
  });
  h += '<div class="legend">' + Object.entries(CCOL).map(([k, c]) => '<span><i style="background:' + c + '"></i>' + k + '</span>').join('') + '<span>Slide to see what is still radioactive after that time (share remaining shown on each isotope).</span></div>';
  el.className = ''; el.innerHTML = h;
  el.querySelectorAll('.chip').forEach(c => { c.style.cursor = 'pointer'; c.onclick = () => notify({isotope: c.querySelector('b').textContent}) });
  const sl = $('tsl'); sl.oninput = () => { tYears = sliderYears(sl.value); applyTime() }; applyTime();
}
function applyTime() {
  const lab = $('tlab'); if (!lab) return;
  lab.textContent = tYears === 0 ? 'at shutdown' : 'after ' + fy(tYears);
  document.querySelectorAll('#isomap .chip').forEach(c => {
    const hl = +c.dataset.hl, r = remain(tYears, hl), em = c.querySelector('em');
    c.style.opacity = tYears === 0 ? 1 : (.14 + .86 * r).toFixed(2);
    em.textContent = tYears === 0 ? em.dataset.fy : em.dataset.fy + ' · ' + fpct(r) + ' left';
  });
}
function country(k) {
  cc = k; $('sub').textContent = CO[k].f;
  const list = k === 'ALL' ? ORDER : ORDER.filter(i => CO[k].t[i]);
  $('chips').innerHTML = ''; list.forEach(i => { const b = document.createElement('button'); b.dataset.id = i; b.textContent = T[i].n.split(' (')[0]; b.onclick = () => show(i); $('chips').appendChild(b) });
  [...$('nav').children].forEach(b => b.setAttribute('aria-pressed', b.dataset.k === k)); show(list.includes(ct) ? ct : list[0]);
}
function setView(v) {
  view = v; cam = v === 'cut' ? camP : camO; size(); makeControls();
  $('vCut').setAttribute('aria-pressed', v === 'cut'); $('vSite').setAttribute('aria-pressed', v === 'site'); show(ct);
}
function setMode(v) {
  mode = v;
  $('c').hidden = v !== '3d';
  $('flat').hidden = v !== '2d';
  $('sceneViews').hidden = v !== '3d';
  $('v3d').setAttribute('aria-pressed', v === '3d');
  $('v2d').setAttribute('aria-pressed', v === '2d');
  if (v === '3d') size();
}
Object.keys(CO).forEach(k => { const b = document.createElement('button'); b.dataset.k = k; b.innerHTML = '<i>' + (k === 'ALL' ? 'All' : k) + '</i>' + CO[k].n; b.onclick = () => country(k); $('nav').appendChild(b) });
$('grab').onclick = () => $('sheet').classList.toggle('min');
$('vCut').onclick = () => setView('cut'); $('vSite').onclick = () => setView('site');
$('v3d').onclick = () => setMode('3d'); $('v2d').onclick = () => setMode('2d');
let lastShift = -1;
function shiftView() {                      // keep the model centred in the part of the canvas the sheet does not cover
  const w = stage.clientWidth, h = stage.clientHeight, sh = $('sheet');
  if (!w || !h || !sh) return;
  const cover = sh.classList.contains('min') ? 70 : Math.min(sh.offsetHeight + 8, h * .5);
  if (Math.abs(cover - lastShift) < 2) return;
  lastShift = cover;
  [camP, camO].forEach(c => { c.setViewOffset(w, h, 0, Math.round(cover / 2), w, h); c.updateProjectionMatrix() });
}
function size() {
  const w = stage.clientWidth, h = stage.clientHeight; if (!w || !h) return;
  lastShift = -1;
  renderer.setSize(w, h, false); const a = w / h;
  camP.aspect = a; camP.updateProjectionMatrix(); camP.position.setLength(w < 600 ? 13 : 10.5);
  const s = w < 600 ? 6.6 : 5.0; camO.left = -s * a; camO.right = s * a; camO.top = s; camO.bottom = -s; camO.updateProjectionMatrix(); shiftView();
}
addEventListener('resize', size);
addEventListener('message', e => { const d = e.data || {}; if (d.country && CO[d.country]) country(d.country) });
size(); makeControls();
const startCountry = CO[qs.get('country')] ? qs.get('country') : 'US';
if (qs.get('type') && T[qs.get('type')]) ct = qs.get('type');
if (qs.get('view') === 'site') { view = 'site'; cam = camO; makeControls(); size(); $('vCut').setAttribute('aria-pressed', false); $('vSite').setAttribute('aria-pressed', true) }
country(startCountry);
setMode(qs.get('mode') === '2d' ? '2d' : '3d');
const sp0 = $('splash'); if (sp0) setTimeout(() => { sp0.style.opacity = 0; setTimeout(() => sp0.remove(), 500) }, 900);
window.__atlas = {show, country, setView, setMode, get state() { return {cc, ct, view, mode} }};

function loop(t) {
  requestAnimationFrame(loop);
  rods.forEach((r, i) => { r.position.y += (Math.sin(t / 1800 + i * 2) * .0015) });
  steam.forEach(([s, k]) => { const p = (t / 2600 + k * .33) % 1; s.scale.setScalar(1 + .22 * Math.sin(p * 6.283)); });
  if ((t | 0) % 7 === 0) shiftView();
  ctl.update(); renderer.render(scene, cam);
  const w = stage.clientWidth, h = stage.clientHeight;
  tags.forEach(({el, v}) => { const p = v.clone().project(cam); el.style.visibility = (p.z > 1 || Math.abs(p.x) > .98 || Math.abs(p.y) > .98) ? 'hidden' : 'visible'; el.style.left = ((p.x + 1) / 2 * w) + 'px'; el.style.top = ((1 - p.y) / 2 * h) + 'px' });
}
requestAnimationFrame(loop);
})();
