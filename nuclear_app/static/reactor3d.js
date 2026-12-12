/* Reactor3D - procedural three.js models of the nine reactor designs. Drag = orbit, wheel = zoom, hover = part names. */
(function () {
'use strict';
const T = window.THREE;
const COL = {conc: 0xd9d4c4, steel: 0x9aa7b1, fuel: 0xe8923a, rod: 0x2b3138, gra: 0x5d6168, mod: 0x8fd0e0, hot: 0xd4573b, cold: 0x3f83c4, steam: 0xc3ccd3, na: 0xb8c4cf, ground: 0xeef1f4, turb: 0x6c7a89};
const D = {
pwr: {parts: [['Containment', 'Steel-lined concrete building around the primary system.'], ['Reactor vessel', 'Thick steel pressure vessel holding the core and pressurised water.'], ['Core', 'Fuel assemblies with control rods entering from the top.'], ['Steam generator', 'Primary water boils secondary water; turbine steam never touches the core.'], ['Pressuriser', 'Keeps primary water liquid at about 155 bar.'], ['Hot leg', 'Hot primary coolant to the steam generators.'], ['Cold leg', 'Cooled coolant returning to the vessel.'], ['Turbine hall', 'Steam turbine and generator.']]},
bwr: {parts: [['Containment', 'Primary containment with a wetwell below.'], ['Reactor vessel', 'Water boils inside the vessel; steam dryers sit at the top.'], ['Core', 'Fuel assemblies; control blades enter from below.'], ['Suppression pool', 'Torus of water that condenses steam in an accident.'], ['Steam line', 'Steam goes straight to the turbine.'], ['Turbine hall', 'Steam turbine and generator.']]},
phwr: {parts: [['Containment', 'Reinforced concrete building.'], ['Calandria', 'Horizontal tank of heavy-water moderator.'], ['Fuel channel', 'Pressure tubes refuelled while running.'], ['Steam generator', 'Boils light water using hot heavy water.'], ['Feeder pipes', 'Carry heavy-water coolant to and from the channels.'], ['Turbine hall', 'Steam turbine and generator.']]},
sghwr: {parts: [['Containment', 'Concrete shell.'], ['Calandria', 'Vertical heavy-water tank pierced by vertical tubes.'], ['Fuel channel', 'Each tube carries boiling light water.'], ['Steam drum', 'Separates steam from water above the core.'], ['Turbine hall', 'Steam turbine and generator.']]},
magnox: {parts: [['Concrete pressure vessel', 'Thick concrete shell housing core and boilers.'], ['Graphite core', 'Graphite blocks slow neutrons for natural uranium metal fuel.'], ['Boiler', 'CO₂ heats water to steam.'], ['Gas duct', 'Hot CO₂ to the boilers.'], ['Turbine hall', 'Steam turbine and generator.']]},
agr: {parts: [['Concrete pressure vessel', 'Prestressed concrete with a steel liner.'], ['Graphite core', 'Enriched UO₂ fuel in steel cans.'], ['Boiler', 'Boilers ring the core inside the vessel.'], ['Control rods', 'Enter through the top.'], ['Turbine hall', 'Steam turbine and generator.']]},
htgr: {parts: [['Reactor vessel', 'Steel vessel holding the graphite core.'], ['Pebble bed core', 'Graphite spheres filled with TRISO fuel particles.'], ['Steam generator vessel', 'Helium heats water to steam.'], ['Hot gas duct', 'Concentric duct between the two vessels.'], ['Turbine hall', 'Steam turbine and generator.']]},
fbr: {parts: [['Reactor vessel', 'Pool-type vessel full of liquid sodium.'], ['Core', 'MOX fuel, no moderator, fast neutrons.'], ['Intermediate heat exchanger', 'Passes heat to a second, non-radioactive sodium loop.'], ['Pump', 'Circulates primary sodium.'], ['Steam generator', 'Secondary sodium boils water.'], ['Turbine hall', 'Steam turbine and generator.']]},
rbmk: {parts: [['Graphite stack', 'Huge graphite block pierced by vertical channels.'], ['Fuel channel', 'Each channel cooled by boiling water, refuelled while running.'], ['Steam drum', 'Separates steam for the turbines.'], ['Upper biological shield', 'Plate above the core.'], ['Turbine hall', 'Steam turbine and generator.']]}
};

let cur = null;

function mat(c, o = {}) { return new T.MeshStandardMaterial(Object.assign({color: c, roughness: .55, metalness: .15}, o)); }
function add(g, geo, m, x, y, z, name) { const o = new T.Mesh(geo, m); o.position.set(x, y, z); if (name) o.userData.name = name; g.add(o); return o; }
function cyl(g, r, h, m, x, y, z, name, seg = 40) { return add(g, new T.CylinderGeometry(r, r, h, seg), m, x, y, z, name); }
function pipe(g, a, b, c, name, r = .13) { const A = new T.Vector3(...a), B = new T.Vector3(...b), d = B.clone().sub(A), o = new T.Mesh(new T.CylinderGeometry(r, r, d.length(), 12), mat(c)); o.position.copy(A.clone().add(B).multiplyScalar(.5)); o.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), d.normalize()); o.userData.name = name; g.add(o); return o; }
function ghost(c, op = .22) { return mat(c, {transparent: true, opacity: op, depthWrite: false, side: T.DoubleSide}); }
function dome(g, r, h, y, name) { const m = ghost(COL.conc, .2); cyl(g, r, h, m, 0, y + h / 2, 0, name, 56); const d = add(g, new T.SphereGeometry(r, 40, 20, 0, Math.PI * 2, 0, Math.PI / 2), m, 0, y + h, 0, name); return d; }
function turbine(g, x, z, rot = 0) { const t = new T.Group(); t.position.set(x, 0, z); t.rotation.y = rot; add(t, new T.BoxGeometry(5.2, 2.4, 2.6), mat(COL.conc), 0, 1.2, 0, 'Turbine hall'); add(t, new T.BoxGeometry(5.4, .18, 2.8), mat(0x7b8794), 0, 2.5, 0, 'Turbine hall'); cyl(t, .22, 3.4, mat(0xcfd5db), 2.9, 1.7, 1.6, 'Turbine hall', 16); cyl(t, .26, .3, mat(0xd4573b), 2.9, 3.5, 1.6, 'Turbine hall', 16); const m = mat(COL.turb); const s = add(t, new T.CylinderGeometry(.6, .6, 3.6, 24), m, 0, 1.2, 0, 'Turbine hall'); s.rotation.z = Math.PI / 2; add(t, new T.CylinderGeometry(.5, .5, 1.2, 24), mat(0x3b6ea0), 2.3, 1.2, 0, 'Turbine hall').rotation.z = Math.PI / 2; g.add(t); }
function rods(g, n, r, y0, y1, ring, down) { for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2, rr = ring * (i % 2 ? .55 : .9); cyl(g, .035, y1 - y0, mat(COL.rod), Math.cos(a) * rr, (y0 + y1) / 2, Math.sin(a) * rr, 'Control rods', 6); } }
function assemblies(g, rad, h, y, name, n = 3) { const m = mat(COL.fuel, {emissive: 0xc2410c, emissiveIntensity: .45}); const cells = []; for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) { if (i * i + j * j > n * n + 1) continue; const o = add(g, new T.BoxGeometry(rad * .26, h, rad * .26), m, i * rad * .3, y, j * rad * .3, name); cells.push(o); } return cells; }

const B = {
pwr(g) {
  dome(g, 4.2, 4, 0, 'Containment');
  cyl(g, 1, 3.2, mat(COL.steel), 0, 1.7, 0, 'Reactor vessel'); add(g, new T.SphereGeometry(1, 24, 12, 0, 6.3, 0, 1.6), mat(COL.steel), 0, 3.3, 0, 'Reactor vessel');
  assemblies(g, 1.4, 2, 1.5, 'Core', 2); rods(g, 8, 0, 3.4, 4.6, 1, false);
  for (let i = 0; i < 4; i++) { const a = i / 4 * Math.PI * 2 + .78, x = Math.cos(a) * 2.7, z = Math.sin(a) * 2.7; cyl(g, .55, 4.2, mat(COL.steel), x, 2.3, z, 'Steam generator'); pipe(g, [Math.cos(a) * .9, 2.8, Math.sin(a) * .9], [x, 2.8, z], COL.hot, 'Hot leg'); pipe(g, [Math.cos(a) * .9, 1.4, Math.sin(a) * .9], [x, 1.2, z], COL.cold, 'Cold leg'); if (i === 0) { cyl(g, .4, 3, mat(COL.steel), Math.cos(a + .6) * 2, 1.7 + .8, Math.sin(a + .6) * 2, 'Pressuriser'); } pipe(g, [x, 4.4, z], [Math.cos(a) * 4.8, 3.2, Math.sin(a) * 4.8], COL.steam, 'Steam line', .08); }
  turbine(g, 7.6, 0);
},
bwr(g) {
  dome(g, 3.5, 5.5, 0, 'Containment');
  cyl(g, 1.2, 5.5, mat(COL.steel), 0, 3, 0, 'Reactor vessel'); add(g, new T.SphereGeometry(1.2, 24, 12, 0, 6.3, 0, 1.6), mat(COL.steel), 0, 5.75, 0, 'Reactor vessel');
  assemblies(g, 1.7, 2.4, 1.8, 'Core', 2); rods(g, 8, 0, -.4, 1.2, 1.1, true);
  const t = add(g, new T.TorusGeometry(2.7, .55, 16, 40), ghost(COL.cold, .6), 0, .6, 0, 'Suppression pool'); t.rotation.x = Math.PI / 2;
  pipe(g, [0, 5.4, 0], [3.4, 5.4, 0], COL.steam, 'Steam line', .15); turbine(g, 7, 0);
},
phwr(g) {
  dome(g, 4.2, 3.5, 0, 'Containment');
  const c = cyl(g, 1.7, 2.8, ghost(COL.mod, .5), 0, 1.8, 0, 'Calandria'); c.rotation.z = Math.PI / 2;
  for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) { if (i * i + j * j > 10) continue; const f = cyl(g, .07, 3.5, mat(COL.fuel, {emissive: 0xc2410c, emissiveIntensity: .5}), 0, 1.8 + j * .38, i * .38, 'Fuel channel', 8); f.rotation.z = Math.PI / 2; }
  for (const s of [-1, 1]) { cyl(g, .5, 3.4, mat(COL.steel), s * 2.2, 3.4, 1.4, 'Steam generator'); pipe(g, [s * 1.6, 2.2, .6], [s * 2.2, 3, 1.4], COL.hot, 'Feeder pipes', .1); pipe(g, [s * 1.6, 1.5, -.6], [s * 2.2, 2, -1.2], COL.cold, 'Feeder pipes', .1); }
  turbine(g, 7.4, 0);
},
sghwr(g) {
  dome(g, 4, 5, 0, 'Containment');
  cyl(g, 1.8, 3, ghost(COL.mod, .5), 0, 1.8, 0, 'Calandria');
  for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) { if (i * i + j * j > 10) continue; cyl(g, .06, 5, mat(COL.fuel, {emissive: 0xc2410c, emissiveIntensity: .5}), i * .4, 2.8, j * .4, 'Fuel channel', 8); }
  const d = cyl(g, .6, 3.4, mat(COL.steel), 0, 5.2, 0, 'Steam drum'); d.rotation.z = Math.PI / 2;
  turbine(g, 7, 0);
},
magnox(g) {
  cyl(g, 4, 5, ghost(COL.conc, .35), 0, 2.5, 0, 'Concrete pressure vessel', 8);
  cyl(g, 1.8, 3, mat(COL.gra), 0, 2.2, 0, 'Graphite core'); assemblies(g, 3, 3.2, 2.2, 'Graphite core', 2);
  for (let i = 0; i < 4; i++) { const a = i / 4 * Math.PI * 2 + .78, x = Math.cos(a) * 3, z = Math.sin(a) * 3; cyl(g, .6, 4.2, mat(COL.steel), x, 2.5, z, 'Boiler'); pipe(g, [Math.cos(a) * 1.7, 3.4, Math.sin(a) * 1.7], [x, 3.6, z], COL.hot, 'Gas duct', .15); }
  turbine(g, 7.4, 0);
},
agr(g) {
  cyl(g, 4.2, 5.4, ghost(COL.conc, .3), 0, 2.7, 0, 'Concrete pressure vessel', 48);
  cyl(g, 1.6, 3.2, mat(COL.gra), 0, 2.2, 0, 'Graphite core'); assemblies(g, 2.8, 3.4, 2.2, 'Graphite core', 2);
  for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2, x = Math.cos(a) * 3.1, z = Math.sin(a) * 3.1; cyl(g, .34, 4, mat(COL.steel), x, 2.5, z, 'Boiler', 20); }
  rods(g, 6, 0, 3.8, 5.6, 1, false); turbine(g, 7.6, 0);
},
htgr(g) {
  cyl(g, 1.6, 6, mat(COL.steel, {transparent: true, opacity: .45}), -1.8, 3.2, 0, 'Reactor vessel');
  const m = mat(COL.fuel, {emissive: 0xc2410c, emissiveIntensity: .5}); for (let i = 0; i < 120; i++) { const y = 1.3 + Math.random() * 3.6, a = Math.random() * 6.3, r = Math.sqrt(Math.random()) * 1.1; add(g, new T.SphereGeometry(.13, 10, 8), m, -1.8 + Math.cos(a) * r, y, Math.sin(a) * r, 'Pebble bed core'); }
  cyl(g, 1.3, 6, mat(COL.steel, {transparent: true, opacity: .45}), 1.8, 3.2, 0, 'Steam generator vessel');
  pipe(g, [-1.8, 1, 0], [1.8, 1, 0], COL.hot, 'Hot gas duct', .3); turbine(g, 7.6, 0);
},
fbr(g) {
  cyl(g, 3.2, 5, ghost(COL.na, .35), 0, 2.5, 0, 'Reactor vessel', 48); cyl(g, 3, 2.8, ghost(COL.na, .6), 0, 1.5, 0, 'Reactor vessel', 48);
  assemblies(g, 2, 1.8, 1.2, 'Core', 2); rods(g, 6, 0, 2.3, 5.2, .9, false);
  for (let i = 0; i < 4; i++) { const a = i / 4 * Math.PI * 2 + .78, x = Math.cos(a) * 2.2, z = Math.sin(a) * 2.2; cyl(g, .34, 3.2, mat(COL.steel), x, 2.2, z, i % 2 ? 'Pump' : 'Intermediate heat exchanger'); }
  cyl(g, .6, 4.4, mat(COL.steel), 5.2, 2.3, 0, 'Steam generator'); pipe(g, [2.5, 3.4, 0], [5.2, 3.4, 0], COL.na, 'Intermediate heat exchanger', .12); turbine(g, 9, 0);
},
rbmk(g) {
  cyl(g, 3.2, 4.2, mat(COL.gra), 0, 2.1, 0, 'Graphite stack', 48); cyl(g, 3.4, .3, mat(COL.steel), 0, 4.4, 0, 'Upper biological shield', 48);
  for (let i = -5; i <= 5; i++) for (let j = -5; j <= 5; j++) { if (i * i + j * j > 28) continue; cyl(g, .05, 5.2, mat(COL.fuel, {emissive: 0xc2410c, emissiveIntensity: .5}), i * .55, 2.6, j * .55, 'Fuel channel', 6); }
  for (const s of [-1, 1]) { const d = cyl(g, .45, 5.5, mat(COL.steel), s * 4.2, 6, 0, 'Steam drum'); d.rotation.x = Math.PI / 2; pipe(g, [s * 1.5, 5, 0], [s * 4.2, 6, 0], COL.steam, 'Steam drum', .06); }
  turbine(g, 8.4, 0);
}
};

function render(host, id) {
  if (cur) cur.dispose();
  host.innerHTML = '';
  if (!T) { host.textContent = 'This browser cannot display the 3D model.'; return () => {}; }
  const W = Math.max(host.clientWidth, 320), H = Math.round(Math.min(W * .78, 520));
  const ren = new T.WebGLRenderer({antialias: true, alpha: true}); ren.setPixelRatio(Math.min(devicePixelRatio, 2)); ren.setSize(W, H); ren.shadowMap.enabled = true; ren.shadowMap.type = T.PCFSoftShadowMap;
  ren.domElement.style.cssText = 'display:block;width:100%;border-radius:8px;background:linear-gradient(#f4f7fa,#e3e9ee);cursor:grab;touch-action:none';
  host.appendChild(ren.domElement);
  const tip = document.createElement('div'); tip.className = 'tip3d'; tip.hidden = true; host.style.position = 'relative'; host.appendChild(tip);
  const hint = document.createElement('p'); hint.className = 'small'; hint.textContent = 'Drag to rotate, scroll or pinch to zoom, hover a part for its name. Orange glow = fuel.'; host.appendChild(hint);
  const scene = new T.Scene(), cam = new T.PerspectiveCamera(40, W / H, .1, 200);
  scene.add(new T.HemisphereLight(0xffffff, 0x8899aa, .9)); const dl = new T.DirectionalLight(0xffffff, .8); dl.position.set(8, 14, 6); dl.castShadow = true; dl.shadow.mapSize.set(1024, 1024); Object.assign(dl.shadow.camera, {left: -16, right: 16, top: 16, bottom: -16, near: 1, far: 50}); scene.add(dl);
  const g = new T.Group(); scene.add(g);
  add(g, new T.CylinderGeometry(12, 12.4, .3, 72), mat(0xf4f6f8, {roughness: .9, metalness: 0}), 0, -.15, 0);
  (B[id] || B.pwr)(g);
  g.traverse(o => { if (o.isMesh) { const tr = o.material && o.material.transparent; o.castShadow = !tr; o.receiveShadow = true; } });
  g.position.x = -2.2;
  let th = .8, ph = 1.1, rad = 31; const tgt = new T.Vector3(0, 2.4, 0);
  const place = () => { cam.position.set(tgt.x + rad * Math.sin(ph) * Math.sin(th), tgt.y + rad * Math.cos(ph), tgt.z + rad * Math.sin(ph) * Math.cos(th)); cam.lookAt(tgt); };
  place();
  let drag = false, lx = 0, ly = 0, auto = true; const el = ren.domElement, pts = new Map(); let pinch = 0;
  el.onpointerdown = e => { el.setPointerCapture(e.pointerId); pts.set(e.pointerId, e); drag = true; auto = false; lx = e.clientX; ly = e.clientY; el.style.cursor = 'grabbing'; };
  el.onpointerup = e => { pts.delete(e.pointerId); drag = pts.size > 0; pinch = 0; el.style.cursor = 'grab'; };
  const ray = new T.Raycaster(), mv = new T.Vector2();
  el.onpointermove = e => {
    if (pts.has(e.pointerId)) pts.set(e.pointerId, e);
    if (pts.size === 2) { const [a, b] = [...pts.values()], d = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY); if (pinch) rad = Math.min(55, Math.max(10, rad * pinch / d)); pinch = d; place(); return; }
    if (drag) { th -= (e.clientX - lx) * .008; ph = Math.min(1.5, Math.max(.2, ph - (e.clientY - ly) * .008)); lx = e.clientX; ly = e.clientY; place(); return; }
    const r = el.getBoundingClientRect(); mv.set((e.clientX - r.left) / r.width * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1); ray.setFromCamera(mv, cam);
    const hit = ray.intersectObjects(g.children, false).find(h => h.object.userData.name);
    if (hit) { const n = hit.object.userData.name, p = (D[id] || D.pwr).parts.find(x => x[0] === n); tip.hidden = false; tip.innerHTML = `<b>${n}</b>${p ? '<br>' + p[1] : ''}`; tip.style.left = Math.min(e.clientX - r.left + 12, r.width - 200) + 'px'; tip.style.top = (e.clientY - r.top + 12) + 'px'; } else tip.hidden = true;
  };
  el.onpointerleave = () => { tip.hidden = true; };
  el.onwheel = e => { e.preventDefault(); rad = Math.min(55, Math.max(10, rad * (1 + Math.sign(e.deltaY) * .08))); place(); };
  let raf, t0 = 0;
  const loop = t => { raf = requestAnimationFrame(loop); if (auto) { th += .003; place(); } const k = .35 + .2 * Math.sin(t / 600); g.traverse(o => { if (o.material && o.material.emissive && o.material.emissiveIntensity) o.material.emissiveIntensity = .3 + k * .5; }); ren.render(scene, cam); };
  loop(0);
  const me = cur = {dispose() { cancelAnimationFrame(raf); ren.dispose(); scene.traverse(o => { if (o.geometry) o.geometry.dispose(); }); if (cur === me) cur = null; }};
  return me.dispose;
}
window.Reactor3D = {render, dispose() { cur && cur.dispose(); }, ok: !!T};
})();
