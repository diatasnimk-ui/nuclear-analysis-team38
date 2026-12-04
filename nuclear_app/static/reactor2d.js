/* reactor2d.js - flat 2D schematics of nine reactor designs, drawn as inline SVG.
   Reactor2D.render(el, id) fills `el` with the diagram and returns the part list.
   Hover (or focus) a part to read what it does; the flow arrows show where heat travels to become electricity. */
(function () {
'use strict';
const K = {hot: '#d4573b', cold: '#3f83c4', steam: '#9aa7b1', fuel: '#e8923a', rod: '#2b3138', gra: '#5d6168', mod: '#bfe3ec', conc: '#e3dece', concS: '#b3ab94',
  metal: '#8c969e', vessel: '#f1f4f6', vS: '#66717a', na: '#e2c775', yel: '#e6c23a', pink: '#d77fb0', water: '#cfe3f3', ink: '#26302b'};
let parts;
const attr = o => Object.entries(o).map(([k, v]) => `${k}="${v}"`).join(' ');
const part = (key, name, text) => { parts[key] = {name, text}; return key; };
const rect = (k, x, y, w, h, f, o = {}) => `<rect data-part="${k}" tabindex="0" x="${x}" y="${y}" width="${w}" height="${h}" rx="${o.rx ?? 3}" fill="${f}" stroke="${o.s ?? K.vS}" stroke-width="${o.sw ?? 1.5}" ${o.dash ? 'stroke-dasharray="5 4"' : ''} ${o.op ? `opacity="${o.op}"` : ''}/>`;
const circ = (k, x, y, r, f, o = {}) => `<circle data-part="${k}" tabindex="0" cx="${x}" cy="${y}" r="${r}" fill="${f}" stroke="${o.s ?? K.vS}" stroke-width="${o.sw ?? 1.5}"/>`;
const path = (k, d, f, o = {}) => `<path data-part="${k}" tabindex="0" d="${d}" fill="${f}" stroke="${o.s ?? K.vS}" stroke-width="${o.sw ?? 1.5}" ${o.op ? `opacity="${o.op}"` : ''}/>`;
const line = (x1, y1, x2, y2, c = K.rod, w = 2) => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${c}" stroke-width="${w}" stroke-linecap="round"/>`;
const text = (x, y, t, o = {}) => `<text x="${x}" y="${y}" text-anchor="${o.a ?? 'middle'}" font-size="${o.s ?? 11}" font-weight="${o.w ?? 600}" fill="${o.c ?? K.ink}" pointer-events="none">${t}</text>`;
const pipe = (k, pts, kind) => { const p = pts.map(q => q.join(',')).join(' ');
  return `<g data-part="${k}" tabindex="0"><polyline class="pipe" points="${p}" stroke="${K[kind]}"/><polyline class="flow" points="${p}"/></g>`; };
const rods = (k, x0, n, step, y0, y1) => Array.from({length: n}, (_, i) => line(x0 + i * step, y0, x0 + i * step, y1, K.rod, 3)).join('').replace(/^/, `<g data-part="${k}" tabindex="0">`) + '</g>';
const dome = (x0, x1, yb, h) => `<path d="M${x0},${yb} L${x0},${yb - h * .45} Q${x0},${yb - h} ${(x0 + x1) / 2},${yb - h} Q${x1},${yb - h} ${x1},${yb - h * .45} L${x1},${yb} Z" fill="${K.conc}" fill-opacity=".55" stroke="${K.concS}" stroke-width="2"/>`;
const hatch = (id, c) => `<pattern id="${id}" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="8" height="8" fill="${K.gra}"/><line x1="0" y1="0" x2="0" y2="8" stroke="${c}" stroke-width="2.4"/></pattern>`;

/* turbine hall, condenser, cooling tower and grid: the same for every design, steam arrives at (450,140) */
function power() {
  return `<g>
  ${path(part('turbine', 'Steam turbine', 'Steam expands through the blades and spins the shaft. This is where heat becomes motion.'), 'M452,128 L566,104 L566,176 L452,152 Z', '#c9d1d7')}
  ${rect(part('generator', 'Generator', 'The shaft turns a generator that makes the electricity. Output depends on how much steam the reactor can supply.'), 570, 116, 56, 48, '#9fb2c2', {rx: 8})}
  ${text(598, 145, 'G', {s: 16, c: '#fff'})}
  ${rect(part('condenser', 'Condenser', 'Exhaust steam is cooled back into water here and pumped back to the heat source.'), 470, 200, 100, 28, K.water)}
  ${pipe('cooling', [[520, 228], [520, 262], [630, 262], [630, 300]], 'cold')}
  ${path(part('tower', 'Cooling tower or sea water', 'Waste heat leaves the plant here. A reactor can only make as much electricity as this and the turbine can pass.'), 'M600,396 C622,340 626,314 616,282 L690,282 C680,314 684,340 706,396 Z', '#e8ecef')}
  <g opacity=".55" fill="#fff" stroke="#c4ccd2">${circ('tower', 636, 266, 12, '#fff', {s: '#c4ccd2', sw: 1})}${circ('tower', 656, 250, 15, '#fff', {s: '#c4ccd2', sw: 1})}</g>
  ${line(618, 396, 700, 396, K.concS, 3)}
  <g data-part="${part('grid', 'Electricity to the grid', 'Output goes out on power lines. Operators set it by how hard the reactor is run.')}" tabindex="0">${line(668, 96, 668, 180, K.metal, 2)}${line(654, 112, 684, 112, K.metal, 2)}${line(658, 128, 678, 128, K.metal, 2)}${line(626, 140, 668, 112, K.yel, 1.5)}${line(668, 112, 706, 140, K.yel, 1.5)}${text(668, 92, 'Grid')}</g>
  ${text(510, 96, 'Turbine hall', {c: '#59665f', s: 11})}</g>`;
}

const B = {};
B.pwr = () => {
  parts = {};
  const p = power(), v = part('vessel', 'Reactor vessel', 'Thick steel vessel holding the core. Water at about 155 bar stays liquid, so it carries heat without boiling.');
  return `<defs></defs>${dome(24, 410, 384, 300)}
  ${rect(v, 120, 208, 72, 150, K.vessel, {rx: 30, sw: 2.5})}
  ${rect(part('core', 'Core (fuel)', 'Uranium-oxide fuel rods. Fission here makes the heat and every fission product in this tool.'), 133, 288, 46, 52, K.fuel, {rx: 2})}
  ${rods(part('rods', 'Control rods', 'Neutron-absorbing rods (boron, silver, cadmium). Moving them up or down sets power; fully in, the chain reaction stops.'), 138, 4, 11, 150, 290)}
  ${rect(part('drive', 'Rod drives', 'Mechanisms that move the control rods.'), 130, 138, 52, 14, K.metal)}
  ${rect(part('sg', 'Steam generator', 'Hot primary water flows through thousands of tubes and boils separate secondary water. Turbine steam never touches the core.'), 262, 168, 54, 190, K.vessel, {rx: 22, sw: 2.5})}
  <path d="M276,350 V260 Q289,236 302,260 V350" fill="none" stroke="${K.hot}" stroke-width="3"/>
  ${rect(part('pzr', 'Pressuriser', 'A heated tank that holds the primary loop at pressure.'), 346, 190, 36, 150, K.vessel, {rx: 16, sw: 2.5})}
  ${pipe(part('hot', 'Primary loop, hot leg', 'Water leaving the core at about 325 °C.'), [[192, 252], [236, 252], [236, 352], [276, 352]], 'hot')}
  ${pipe(part('cold', 'Primary loop, cold leg', 'Cooled water returns to the vessel.'), [[302, 352], [302, 372], [156, 372], [156, 358]], 'cold')}
  ${circ(part('pump', 'Coolant pump', 'Keeps the primary water moving. If it stops, decay heat must still be removed.'), 230, 372, 11, K.metal)}
  ${pipe('pzrpipe', [[192, 236], [364, 236], [364, 190]], 'hot')}
  ${pipe(part('steam', 'Steam line', 'Secondary-side steam going to the turbine.'), [[289, 168], [289, 120], [452, 140]], 'steam')}
  ${text(156, 400, 'Containment', {c: '#7a7260', s: 10})}${p}`;
};
B.bwr = () => {
  parts = {};
  const p = power();
  return `${dome(24, 410, 384, 300)}
  ${rect(part('vessel', 'Reactor vessel', 'Water boils inside the vessel, so the vessel itself is the steam source. About 70 bar.'), 130, 130, 110, 230, K.water, {rx: 34, sw: 2.5})}
  ${rect(part('core', 'Core (fuel)', 'Fuel assemblies where the water boils. Steam bubbles (voids) slow the reaction, which helps self-regulate power.'), 148, 268, 74, 62, K.fuel, {rx: 2})}
  ${rect(part('dryer', 'Steam separators and dryers', 'Remove water droplets so only dry steam leaves for the turbine.'), 148, 160, 74, 40, '#e6ecef', {rx: 6})}
  ${text(185, 185, 'dryers', {s: 10, c: '#59665f'})}
  ${rods(part('blades', 'Control blades (from below)', 'Blades enter from underneath, so they must be driven up against gravity. Hydraulics push them in.'), 156, 5, 15, 368, 332)}
  ${rect(part('pool', 'Suppression pool', 'A large water pool that condenses steam if a pipe breaks, keeping containment pressure down.'), 60, 354, 330, 22, K.water, {rx: 10})}
  ${pipe(part('steam', 'Steam line to turbine', 'Radioactive steam (N-16) goes straight to the turbine, so the turbine hall needs shielding.'), [[200, 160], [200, 120], [452, 140]], 'steam')}
  ${pipe(part('feed', 'Feedwater return', 'Condensed water returns to the vessel.'), [[452, 214], [330, 214], [330, 250], [240, 250]], 'cold')}
  ${pipe(part('recirc', 'Recirculation loop', 'Pumps push water through the core to set power.'), [[130, 300], [96, 300], [96, 330], [140, 330]], 'cold')}
  ${circ('recirc', 96, 316, 9, K.metal)}${p}`;
};
B.phwr = () => {
  parts = {};
  const p = power();
  return `${dome(24, 410, 384, 300)}
  ${rect(part('calandria', 'Calandria (heavy-water tank)', 'A horizontal tank of cool heavy water that slows neutrons so well that natural uranium works.'), 118, 262, 160, 90, K.mod, {rx: 14, sw: 2.5})}
  ${Array.from({length: 5}, (_, i) => line(94, 280 + i * 15, 302, 280 + i * 15, K.fuel, 4)).join('')}
  ${rect(part('channels', 'Fuel channels', 'Hundreds of horizontal pressure tubes of fuel bundles. Machines refuel them while the reactor runs.'), 100, 276, 196, 70, 'none', {s: K.fuel, dash: true, sw: 1.2})}
  ${rect(part('fuelling', 'Fuelling machines', 'Load and unload fuel at both ends without shutting down, so a CANDU can be refuelled online.'), 52, 288, 38, 46, K.yel, {rx: 4})}
  ${rect('fuelling', 306, 288, 38, 46, K.yel, {rx: 4})}
  ${rods(part('rods', 'Control devices', 'Adjuster rods, liquid zone controllers and shut-off rods enter from above.'), 170, 4, 18, 190, 262)}
  ${rect(part('sg', 'Steam generators', 'Hot heavy water from the channels boils ordinary water here.'), 92, 150, 40, 100, K.vessel, {rx: 18, sw: 2.5})}
  ${rect('sg', 264, 150, 40, 100, K.vessel, {rx: 18, sw: 2.5})}
  ${pipe(part('hot', 'Heat transport loop', 'Pressurised heavy water carrying heat from the fuel channels.'), [[100, 296], [74, 296], [74, 240], [100, 240]], 'hot')}
  ${pipe('hot', [[296, 296], [326, 296], [326, 240], [300, 240]], 'hot')}
  ${pipe(part('steam', 'Steam line', 'Steam from both generators goes to the turbine.'), [[112, 150], [112, 120], [220, 120], [284, 120], [284, 150]], 'steam')}
  ${pipe('steam', [[220, 120], [220, 100], [440, 100], [452, 140]], 'steam')}
  ${text(206, 376, 'Containment', {c: '#7a7260', s: 10})}${p}`;
};
B.sghwr = () => {
  parts = {};
  const p = power();
  return `${rect('building', 40, 120, 360, 266, K.conc, {op: .5, s: K.concS, sw: 2})}
  ${rect(part('tank', 'Heavy-water moderator tank', 'A tank of heavy water pierced by vertical pressure tubes.'), 110, 210, 190, 150, K.mod, {rx: 12, sw: 2.5})}
  ${Array.from({length: 7}, (_, i) => line(130 + i * 25, 160, 130 + i * 25, 360, K.fuel, 4)).join('')}
  ${rect(part('tubes', 'Pressure tubes', 'Light water boils inside each tube and rises to the steam drums above.'), 120, 180, 170, 170, 'none', {s: K.fuel, dash: true, sw: 1.2})}
  ${rect(part('drum', 'Steam drum', 'Separates steam from water for the turbine.'), 140, 130, 130, 30, K.vessel, {rx: 14, sw: 2.5})}
  ${rods(part('rods', 'Control rods', 'Absorber rods entering the tank.'), 150, 3, 50, 80, 170)}
  ${pipe(part('steam', 'Steam line', 'Dry steam to the turbine.'), [[270, 144], [330, 144], [330, 100], [440, 100], [452, 140]], 'steam')}${p}`;
};
B.magnox = (agr = false) => {
  parts = {};
  const p = power();
  const pid = 'gra' + (agr ? 'a' : 'm');
  return `<defs>${hatch(pid, '#7b8087')}</defs>${agr ? rect(part('vessel', 'Concrete pressure vessel', 'A prestressed concrete vessel holds the core, gas and boilers together, with a steel liner.'), 40, 150, 360, 236, K.conc, {rx: 14, sw: 2.5}) : dome(24, 410, 384, 300)}
  ${rect(part('core', 'Graphite core', 'Graphite blocks slow the neutrons. Fuel sits in vertical channels. Graphite also holds carbon-14 and stores energy.'), 90, 214, 130, 132, `url(#${pid})`, {rx: 6, sw: 2})}
  ${Array.from({length: 6}, (_, i) => line(106 + i * 22, 222, 106 + i * 22, 338, K.fuel, 4)).join('')}
  ${rods(part('rods', 'Control rods', 'Boron-steel rods lowered into the graphite.'), 130, 3, 24, 160, 220)}
  ${agr ? '' : rect(part('vessel', 'Steel pressure vessel', 'Holds hot CO₂ gas around the core.'), 76, 200, 158, 160, 'none', {s: K.vS, sw: 3, rx: 22})}
  ${rect(part('boiler', 'Boiler (heat exchanger)', 'Hot gas passes over tubes full of water and turns it to steam.'), 290, 196, 60, 166, K.vessel, {rx: 20, sw: 2.5})}
  <path d="M304,350 V250 Q320,226 336,250 V350" fill="none" stroke="${K.hot}" stroke-width="3"/>
  ${pipe(part('gashot', 'Hot CO₂ gas', 'Carbon dioxide carries heat from the core to the boiler.'), [[234, 250], [262, 250], [262, 220], [290, 220]], 'hot')}
  ${pipe(part('gascold', 'Cooled gas return', 'Blown back by the gas circulator.'), [[320, 362], [320, 376], [150, 376], [150, 348]], 'cold')}
  ${circ(part('circ', 'Gas circulator', 'A large blower. Its failure ends cooling, so back-up flow is needed.'), 250, 376, 11, K.metal)}
  ${pipe(part('steam', 'Steam line', 'Boiler steam to the turbine.'), [[320, 196], [320, 130], [452, 140]], 'steam')}${p}`;
};
B.agr = () => B.magnox(true);
B.htgr = () => {
  parts = {};
  const p = power();
  return `<defs><pattern id="pebb" width="12" height="12" patternUnits="userSpaceOnUse"><rect width="12" height="12" fill="#e9dfa0"/><circle cx="6" cy="6" r="4" fill="${K.gra}"/></pattern></defs>
  ${rect('building', 40, 140, 360, 246, K.conc, {op: .5, s: K.concS, sw: 2})}
  ${rect(part('vessel', 'Reactor pressure vessel', 'Steel vessel full of helium around a graphite core.'), 80, 180, 120, 180, K.vessel, {rx: 20, sw: 2.5})}
  ${rect(part('core', 'Pebble or block core', 'Graphite spheres or blocks holding thousands of tiny coated fuel particles (TRISO). The coating is the first barrier.'), 98, 230, 84, 100, 'url(#pebb)', {rx: 4})}
  ${rods(part('rods', 'Control rods', 'Rods in the side reflector.'), 112, 3, 28, 196, 236)}
  ${rect(part('sg', 'Steam generator', 'Hot helium makes steam in a second vessel.'), 260, 180, 70, 180, K.vessel, {rx: 20, sw: 2.5})}
  <path d="M280,350 V260 Q295,236 310,260 V350" fill="none" stroke="${K.hot}" stroke-width="3"/>
  ${pipe(part('hot', 'Hot helium duct', 'Helium outlet at about 750 °C.'), [[200, 250], [230, 250], [230, 214], [260, 214]], 'hot')}
  ${pipe(part('cold', 'Cooled helium return', 'Helium is chemically inert and does not become radioactive.'), [[290, 360], [290, 376], [140, 376], [140, 360]], 'cold')}
  ${circ(part('blower', 'Helium circulator', 'Blower that drives the helium.'), 210, 376, 11, K.metal)}
  ${pipe(part('steam', 'Steam line', 'To the turbine.'), [[295, 180], [295, 130], [452, 140]], 'steam')}${p}`;
};
B.fbr = () => {
  parts = {};
  const p = power();
  return `${rect('building', 40, 120, 380, 266, K.conc, {op: .5, s: K.concS, sw: 2})}
  ${rect(part('pool', 'Sodium pool', 'The whole primary circuit sits in one big pool of liquid sodium at low pressure. Sodium is an excellent coolant but burns in air and water.'), 70, 190, 190, 170, K.na, {rx: 10, sw: 2.5})}
  ${rect(part('core', 'Fast core (plutonium MOX)', 'No moderator: fast neutrons fission plutonium and turn U-238 into more plutonium.'), 120, 292, 60, 56, K.pink, {rx: 3})}
  ${rect(part('blanket', 'Breeder blanket', 'U-238 around the core captures neutrons and becomes plutonium-239.'), 98, 300, 20, 40, K.fuel)}${rect('blanket', 182, 300, 20, 40, K.fuel)}
  ${rods(part('rods', 'Control rods', 'Absorber rods above the core.'), 128, 3, 22, 150, 292)}
  ${rect(part('plug', 'Rotating plug', 'Sealed lid that rotates to position the refuelling arm.'), 100, 172, 100, 18, K.metal)}
  ${rect(part('ihx', 'Intermediate heat exchanger', 'Passes heat to a second, non-radioactive sodium loop so radioactive sodium never meets water.'), 216, 210, 26, 100, K.vessel, {rx: 8})}
  ${circ(part('pump', 'Primary sodium pump', 'Circulates sodium through the core.'), 232, 340, 12, K.metal)}
  ${pipe(part('secondary', 'Secondary sodium loop', 'Non-radioactive sodium carrying heat to the steam generator.'), [[242, 230], [300, 230], [300, 330], [332, 330]], 'hot')}
  ${rect(part('sg', 'Steam generator', 'Water boils against secondary sodium. A leak here is the design concern.'), 332, 200, 54, 160, K.vessel, {rx: 18, sw: 2.5})}
  ${pipe(part('steam', 'Steam line', 'To the turbine.'), [[359, 200], [359, 130], [452, 140]], 'steam')}${p}`;
};
B.rbmk = () => {
  parts = {};
  const p = power();
  return `<defs>${hatch('grar', '#7b8087')}</defs>
  ${rect(part('hall', 'Reactor hall', 'A large hall, not a full containment dome.'), 30, 130, 390, 256, K.conc, {op: .5, s: K.concS, sw: 2})}
  ${rect(part('stack', 'Graphite stack', 'A huge graphite block, with the water channels running through it. Graphite moderates; water only cools.'), 90, 230, 180, 110, 'url(#grar)', {rx: 4, sw: 2})}
  ${Array.from({length: 9}, (_, i) => line(104 + i * 20, 200, 104 + i * 20, 372, K.fuel, 4)).join('')}
  ${rect(part('channels', 'Vertical fuel channels', 'About 1,600 pressure channels. Water boils in each, so a power rise can raise the boiling and change the reaction rate.'), 96, 214, 168, 140, 'none', {s: K.fuel, dash: true, sw: 1.2})}
  ${rods(part('rods', 'Control rods', 'Rods entering from above. In the 1986 accident, graphite tips on the rods briefly added reactivity.'), 112, 4, 40, 170, 232)}
  ${rect(part('machine', 'Refuelling machine', 'Rides above the stack and refuels while the reactor runs.'), 120, 142, 90, 24, K.yel, {rx: 4})}
  ${rect(part('drum', 'Steam drums', 'Two long drums separate steam from water.'), 70, 96, 220, 26, K.vessel, {rx: 12, sw: 2.5})}
  ${pipe(part('risers', 'Steam-water risers', 'Pipes carry the boiling mixture from each channel to the drums.'), [[130, 214], [130, 128], [150, 122]], 'steam')}
  ${pipe('risers', [[230, 214], [230, 128], [210, 122]], 'steam')}
  ${pipe(part('steam', 'Steam line', 'Dry steam from the drums to the turbine.'), [[290, 109], [380, 109], [380, 140], [452, 140]], 'steam')}
  ${circ(part('pump', 'Main circulation pumps', 'Push water up through the channels.'), 330, 340, 13, K.metal)}
  ${pipe('pumpp', [[290, 109], [310, 109], [310, 340], [318, 340]], 'cold')}
  ${pipe('pumpp', [[342, 340], [356, 340], [356, 380], [180, 380], [180, 354]], 'cold')}${p}`;
};

/* overlay tooltip + highlight; also keyboard focus */
function render(el, id, opts = {}) {
  const f = B[id]; if (!f) { el.textContent = 'No diagram for this design.'; return {}; }
  const inner = f();
  const svgParts = parts;
  el.innerHTML = `<svg viewBox="0 0 720 420" role="img" aria-label="${opts.label || 'Reactor diagram'}" class="r2d"><rect width="720" height="420" fill="#fbfcfb"/>${inner}</svg><div class="r2d-tip" hidden></div>`;
  const svg = el.querySelector('svg'), tip = el.querySelector('.r2d-tip');
  const show = (key, ev) => {
    const d = svgParts[key]; if (!d) return;
    tip.innerHTML = `<b>${d.name}</b><br>${d.text}`; tip.hidden = false;
    const r = el.getBoundingClientRect(), x = (ev?.clientX ?? r.left + r.width / 2) - r.left, y = (ev?.clientY ?? r.top + 40) - r.top;
    tip.style.left = Math.min(Math.max(8, x + 12), r.width - tip.offsetWidth - 8) + 'px'; tip.style.top = Math.min(y + 14, r.height - tip.offsetHeight - 6) + 'px';
    el.querySelectorAll(`[data-part="${key}"]`).forEach(n => n.classList.add('hot-part'));
  };
  const hide = () => { tip.hidden = true; el.querySelectorAll('.hot-part').forEach(n => n.classList.remove('hot-part')); };
  svg.addEventListener('pointermove', e => { const t = e.target.closest('[data-part]'); if (t) { hide(); show(t.dataset.part, e); } else hide(); });
  svg.addEventListener('pointerleave', hide);
  svg.addEventListener('focusin', e => { const t = e.target.closest('[data-part]'); if (t) show(t.dataset.part); });
  svg.addEventListener('focusout', hide);
  return svgParts;
}
const DES = {
  pwr: {n: 'Pressurised-water reactor (PWR)', fam: 'LWR', fuel: 'UO₂, 3-5% U-235', mod: 'Light water', cool: 'Pressurised water', d: 'Water stays liquid under pressure in the primary loop and makes steam in separate steam generators, so turbine steam never touches the core. Russia’s VVER follows the same principle.'},
  bwr: {n: 'Boiling-water reactor (BWR)', fam: 'LWR', fuel: 'UO₂, 3-5% U-235', mod: 'Light water', cool: 'Boiling light water', d: 'Water boils in the core and the steam goes straight to the turbine. Control blades enter from below and a suppression pool handles accident steam.'},
  phwr: {n: 'Pressurised heavy-water (CANDU)', fam: 'PHWR', fuel: 'Natural UO₂', mod: 'Heavy water', cool: 'Pressurised heavy water', d: 'Heavy water slows neutrons so well that natural uranium works. Horizontal fuel channels are refuelled while running, and the tritium that heavy water makes is a feature of these plants.'},
  sghwr: {n: 'Steam-generating heavy-water (SGHWR)', fam: 'PHWR', fuel: 'Slightly enriched UO₂', mod: 'Heavy water', cool: 'Boiling light water', d: 'A UK prototype: a heavy-water tank pierced by vertical tubes in which light water boils into steam drums.'},
  magnox: {n: 'Magnox gas-cooled', fam: 'GCR', fuel: 'Natural uranium metal', mod: 'Graphite', cool: 'CO₂ gas', d: 'Early gas-graphite design. Natural uranium metal in magnesium-alloy cans, graphite blocks to slow neutrons, CO₂ to carry heat to boilers.'},
  agr: {n: 'Advanced gas-cooled (AGR)', fam: 'GCR', fuel: 'UO₂, 2-3.5% U-235', mod: 'Graphite', cool: 'CO₂ gas', d: 'Gas-graphite reactor with enriched fuel in steel cans and boilers inside a concrete pressure vessel. A UK design.'},
  htgr: {n: 'High-temperature gas-cooled (HTGR)', fam: 'HTGR', fuel: 'Coated-particle (TRISO) fuel', mod: 'Graphite', cool: 'Helium gas', d: 'A helium-cooled core of graphite blocks or pebbles holding coated fuel particles. It runs hotter than water reactors and cools itself well after shutdown.'},
  fbr: {n: 'Fast breeder (FBR)', fam: 'FAST', fuel: 'MOX (Pu-239 + U-238)', mod: 'None', cool: 'Liquid sodium', d: 'No moderator. Fast neutrons fission plutonium and turn U-238 into more Pu-239. Sodium cools the core and passes heat to a second sodium loop.'},
  rbmk: {n: 'RBMK (graphite, boiling channels)', fam: 'RBMK', fuel: 'UO₂, about 2% U-235', mod: 'Graphite', cool: 'Boiling light water', d: 'A graphite block pierced by vertical channels, each cooled by boiling water, refuelled while running. Only the Soviet Union built it at scale; Chernobyl 4 was this type. It has no full containment dome.'}
};
const CO = {
  US: {pwr: 'Westinghouse and Combustion Engineering plants, plus the AP1000', bwr: 'GE designs such as Peach Bottom and Browns Ferry', htgr: 'Fort St. Vrain, Colorado (closed 1989)'},
  RU: {pwr: 'VVER-440, 1000 and 1200 at Novovoronezh and others', rbmk: 'RBMK channel reactors at Leningrad, Kursk and Smolensk (older units retired)', fbr: 'BN-600 and BN-800 at Beloyarsk'},
  CN: {pwr: 'CPR-1000, Hualong One and imported designs', phwr: 'Qinshan III, CANDU 6 (2 units)', htgr: 'HTR-PM at Shidaowan, pebble bed', fbr: 'CEFR, experimental sodium fast reactor'},
  FR: {pwr: 'EDF fleet of 900, 1300 and 1450 MWe units, plus the EPR', magnox: 'UNGG gas-graphite family at Chinon, Saint-Laurent and Bugey (all retired)', fbr: 'Phénix and Superphénix (retired)'},
  KR: {pwr: 'OPR-1000 and APR1400', phwr: 'Wolsong units, CANDU 6'}
};
window.Reactor2D = {render, ids: Object.keys(B), DES, CO};
})();
