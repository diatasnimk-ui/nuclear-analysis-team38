(function () {
'use strict';
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)], esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));
const get = u => fetch(u).then(r => r.json());
const YR = 31557600, INFO = window.ISOTOPE_INFO || {};
const BANDS = ['< 1 day', '1 day - 1 year', '1 - 100 years', '100 - 100,000 years', '> 100,000 years'], BC = ['#bcd9ec', '#7fb4d6', '#3b8cc0', '#1c5f93', '#0b3a63'];
const band = y => y < 1 / 365.25 ? 0 : y < 1 ? 1 : y < 100 ? 2 : y < 1e5 ? 3 : 4;
function fy(y) { if (y < 1 / 365.25) { const h = y * 8766; return h < 1 ? (h * 60).toFixed(h * 60 < 10 ? 1 : 0) + ' min' : h.toFixed(h < 10 ? 1 : 0) + ' h'; } if (y < 1) return (y * 365.25).toFixed(y * 365.25 < 10 ? 1 : 0) + ' days'; if (y < 1e3) return (+y.toPrecision(3)) + ' y'; if (y < 1e6) return Math.round(y).toLocaleString('en-GB') + ' y'; if (y < 1e9) return (y / 1e6).toPrecision(3) + ' million y'; return (y / 1e9).toPrecision(3) + ' billion y'; }
Chart.defaults.font.family = 'Inter, "Segoe UI", system-ui, sans-serif'; Chart.defaults.color = '#5c6773'; Chart.defaults.maintainAspectRatio = false;
const mk = (id, cfg) => { const el = document.getElementById(id); if (el._c) el._c.destroy(); return el._c = new Chart(el, cfg); };
const nuc = n => { const m = n.match(/^([A-Za-z]+)-(\d+)/); return m ? m[2] + m[1].toLowerCase() : n; };

/* ------------------------------------------------ slides + autoplay */
const slides = $$('.slide'), TOTAL = slides.reduce((a, s) => a + +s.dataset.sec, 0);
let cur = 0, playing = false, t0 = 0, elapsed = 0, timer = null;
const starts = []; slides.reduce((a, s) => (starts.push(a), a + +s.dataset.sec), 0);
$('#dots').innerHTML = slides.map((s, i) => `<button data-i="${i}">${i + 1}. ${esc(s.dataset.t)}</button>`).join('');
$$('#dots button').forEach(b => b.onclick = () => { go(+b.dataset.i); if (playing) elapsed = starts[cur]; });
const mmss = s => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');
function go(i) { cur = Math.max(0, Math.min(slides.length - 1, i)); slides.forEach((s, k) => s.classList.toggle('on', k === cur)); $$('#dots button').forEach((b, k) => b.setAttribute('aria-current', k === cur)); enter[cur] && enter[cur](); window.scrollTo({top: 0, behavior: 'smooth'}); }
function tick() { elapsed = (performance.now() - t0) / 1000; $('#bar').style.width = Math.min(100, elapsed / TOTAL * 100) + '%'; $('#clock').textContent = mmss(Math.min(elapsed, TOTAL)) + ' / ' + mmss(TOTAL);
  const k = starts.findLastIndex(s => elapsed >= s); if (k !== cur && k >= 0) go(k);
  if (cur === 2 && autoSweep) { const f = (elapsed - starts[2]) / (+slides[2].dataset.sec * .85); $('#tt').value = Math.max(0, Math.min(100, f * 100)); upd3(); }
  if (elapsed >= TOTAL) stop(); }
function play() { playing = true; autoSweep = true; $('#play').innerHTML = '&#10074;&#10074; Pause'; t0 = performance.now() - elapsed * 1000; timer = setInterval(tick, 200); }
function stop() { playing = false; clearInterval(timer); $('#play').innerHTML = elapsed >= TOTAL ? '&#9654; Replay' : '&#9654; Resume'; }
let autoSweep = false;
$('#play').onclick = () => { if (playing) stop(); else { if (elapsed >= TOTAL) { elapsed = 0; go(0); } else if (!elapsed) go(0); play(); } };
$('#prev').onclick = () => { go(cur - 1); elapsed = starts[cur]; tick0(); };
$('#next').onclick = () => { go(cur + 1); elapsed = starts[cur]; tick0(); };
$('#again').onclick = () => { elapsed = 0; go(0); stop(); $('#play').click(); };
function tick0() { if (playing) t0 = performance.now() - elapsed * 1000; $('#bar').style.width = elapsed / TOTAL * 100 + '%'; $('#clock').textContent = mmss(elapsed) + ' / ' + mmss(TOTAL); }
addEventListener('keydown', e => { if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return; if (e.key === 'ArrowRight') $('#next').click(); if (e.key === 'ArrowLeft') $('#prev').click(); if (e.key === ' ') { e.preventDefault(); $('#play').click(); } });

/* ------------------------------------------------ slide 1: chart of nuclides */
let NUC, MODEL;
const REG = {fp: {k: 'Fission products', col: '#D55E00', box: [38, 80, 26, 66], t: 'Fragments are neutron-rich', d: 'Heavy nuclei need about 1.5 neutrons per proton to hold together; light ones need about 1. When uranium-235 splits, the two fragments keep the heavy nucleus\'s neutron-to-proton ratio, so they land above the stable band with too many neutrons. They shed the surplus by beta decay (a neutron becomes a proton), step by step, each step with its own half-life. Examples: Cs-137, Sr-90, I-131, Xe-135.'},
  ac: {k: 'Heavy actinides', col: '#CC79A7', box: [135, 160, 88, 100], t: 'Too big to be stable', d: 'In a very large nucleus the repulsion between protons acts across the whole nucleus, while the strong force that holds it together only reaches neighbours. Above lead (82 protons) no isotope is stable. These shed helium nuclei (alpha decay), turn neutrons into protons, or split. Examples: Pu-239, Am-241, U-235.'},
  ac2: {k: 'Activation products', col: '#009E73', box: [10, 40, 6, 30], t: 'Stable atoms absorbed a neutron', d: 'Neutrons inside a reactor hit ordinary atoms in water, steel and graphite. A stable atom that captures a neutron has one too many and becomes radioactive: cobalt-59 becomes Co-60, carbon-13 becomes C-14, hydrogen-2 becomes tritium. Examples: Co-60, C-14, H-3, Fe-55.'}};
let reg = 'fp';
function s1() {
  if (!NUC) return get('/api/nuclides').then(d => { NUC = d.rows; s1(); });
  $('#causePick').innerHTML = Object.entries(REG).map(([k, v]) => `<button class="pill" data-k="${k}" aria-pressed="${k === reg}">${v.k}</button>`).join('');
  $$('#causePick .pill').forEach(b => b.onclick = () => { reg = b.dataset.k; s1(); });
  const R = REG[reg]; $('#cause').innerHTML = `<div class="cause" style="--k:${R.col}"><b>${R.t}</b><span class="big">${R.d}</span></div><div class="cause" style="--k:#5c6773"><b>The general rule</b>Nuclei decay to move toward the "valley of stability". Decay is not damage; it is a nucleus rebalancing, and the half-life says how reluctant it is.</div>`;
  const tracked = new Set(Object.keys(INFO).map(nuc)), sets = [[], [], [], [], [], []];
  NUC.forEach(r => { const p = {x: r[1], y: r[0], n: r[6], hl: r[3]}; (r[3] == null ? sets[5] : sets[band(r[3] / YR)]).push(p); });
  const tr = NUC.filter(r => tracked.has(r[6])).map(r => ({x: r[1], y: r[0], n: r[6], hl: r[3]}));
  const lab = n => { const m = n.match(/^(\d+)([a-z]+)$/); return m ? m[2][0].toUpperCase() + m[2].slice(1) + '-' + m[1] : n; };
  mk('c1', {type: 'scatter', data: {datasets: [...sets.slice(0, 5).map((d, i) => ({label: BANDS[i], data: d, backgroundColor: BC[i], pointRadius: 2.4, borderWidth: 0})), {label: 'Stable', data: sets[5], backgroundColor: '#c3c9d0', pointRadius: 2.4}, {label: 'N = Z', type: 'line', data: [{x: 0, y: 0}, {x: 130, y: 130}], borderColor: '#8a95a1', borderDash: [5, 5], borderWidth: 1.5, pointRadius: 0}, {label: 'Tracked isotopes', data: tr, backgroundColor: 'rgba(0,0,0,0)', borderColor: '#18212b', borderWidth: 1.6, pointRadius: 5}]},
    options: {animation: false, scales: {x: {title: {display: true, text: 'Neutrons (N)'}, min: 0, max: 180, grid: {color: '#eceff3'}}, y: {title: {display: true, text: 'Protons (Z)'}, min: 0, max: 120, grid: {color: '#eceff3'}}}, plugins: {legend: {position: 'bottom', labels: {boxWidth: 10, font: {size: 11}}}, tooltip: {filter: i => i.raw.n, callbacks: {title: i => lab(i[0].raw.n), label: i => i.raw.hl != null ? 'Half-life ' + fy(i.raw.hl / YR) : 'Stable'}}}},
    plugins: [{id: 'box', afterDraw(ch) { const {ctx, scales: {x, y}} = ch, b = R.box, x0 = x.getPixelForValue(b[0]), x1 = x.getPixelForValue(b[1]), y0 = y.getPixelForValue(b[3]), y1 = y.getPixelForValue(b[2]); ctx.save(); ctx.strokeStyle = R.col; ctx.lineWidth = 3; ctx.fillStyle = R.col + '1f'; ctx.fillRect(x0, y0, x1 - x0, y1 - y0); ctx.strokeRect(x0, y0, x1 - x0, y1 - y0); ctx.fillStyle = R.col; ctx.font = '700 13px Inter,sans-serif'; ctx.fillText(R.k, x0 + 6, y0 - 6); ctx.restore(); }}]});
  $('#n1').textContent = 'Colour = half-life band (light short, dark long). Grey = stable. Rings = isotopes this project tracks.';
}

/* ------------------------------------------------ slide 2: half-life bars */
function s2() {
  if (!NUC) return get('/api/nuclides').then(d => { NUC = d.rows; s2(); });
  const hl = {}; NUC.forEach(r => hl[r[6]] = r[3]);
  const rows = Object.keys(INFO).map(n => ({n, y: hl[nuc(n)] != null ? hl[nuc(n)] / YR : null})).filter(r => r.y).sort((a, b) => a.y - b.y);
  const sel = rows.find(r => r.n === 'Cs-137') || rows[0];
  const show = r => { const i = INFO[r.n] || {}; $('#info2').innerHTML = `<h3>${esc(r.n)} <span class="note">half-life ${fy(r.y)}</span></h3><p class="big"><b>What it is.</b> ${esc(i.w || '')}</p><p class="big"><b>Why it matters for safety.</b> ${esc(i.s || '')}</p>`; };
  mk('c2', {type: 'bar', data: {labels: rows.map(r => r.n), datasets: [{data: rows.map(r => r.y), backgroundColor: rows.map(r => BC[band(r.y)]), borderRadius: 3}]},
    options: {indexAxis: 'y', onClick: (e, els) => { if (els.length) show(rows[els[0].index]); }, onHover: (e, els) => { e.native.target.style.cursor = els.length ? 'pointer' : 'default'; }, scales: {x: {type: 'logarithmic', min: 1e-8, title: {display: true, text: 'Half-life in years (log scale)'}, grid: {color: '#eceff3'}, ticks: {callback: v => ({1e-8: '0.3 s', 1e-6: '30 s', 1e-4: '53 min', .01: '4 days', 1: '1 y', 100: '100 y', 1e4: '10,000 y', 1e6: '1 M y', 1e8: '100 M y', 1e10: '10 B y'})[v] || ''}}, y: {ticks: {font: {size: 10}}, grid: {display: false}}}, plugins: {legend: {display: false}, tooltip: {callbacks: {label: i => 'Half-life ' + fy(i.parsed.x)}}}}});
  show(sel);
}

/* ------------------------------------------------ slide 3: most problematic */
const SL = v => v <= 0 ? 0 : 10 ** (-2.56 + v / 100 * 7.56);   // 1 day .. 100,000 years
function upd3() {
  if (!MODEL) return; const t = SL(+$('#tt').value), c = $('#cty3').value;
  $('#ttl').textContent = t < .003 ? 'at discharge' : fy(t);
  const iso = Object.fromEntries(MODEL.isotopes.map(i => [i.name, i]));
  const rows = MODEL.per_tonne.filter(r => r.country === c || r.short_name === c).map(r => ({n: r.name, a: r.activity_bq_per_t * 2 ** (-t / iso[r.name].half_life_years), hl: iso[r.name].half_life_years, note: iso[r.name].note})).sort((a, b) => b.a - a.a);
  const el = $('#c3'); const data = {labels: rows.map(r => r.n), datasets: [{data: rows.map(r => r.a), backgroundColor: rows.map(r => BC[band(r.hl)]), borderRadius: 4}]};
  if (el._c) { el._c.data = data; el._c.update('none'); } else mk('c3', {type: 'bar', data, options: {animation: false, scales: {y: {type: 'logarithmic', min: 1e6, max: 1e17, title: {display: true, text: 'Becquerels per tonne of used fuel'}, grid: {color: '#eceff3'}, ticks: {callback: v => v >= 1e6 && Math.log10(v) % 2 === 0 ? '1e' + Math.log10(v) : ''}}, x: {grid: {display: false}, ticks: {font: {size: 11}}}}, plugins: {legend: {display: false}, tooltip: {callbacks: {label: i => i.parsed.y.toExponential(2) + ' Bq/t · half-life ' + fy(rows[i.dataIndex].hl)}}}}});
  const tot = rows.reduce((a, r) => a + r.a, 0);
  $('#top3').innerHTML = rows.slice(0, 3).map((r, i) => `<div><span class="rk">${i + 1}</span><span><b>${esc(r.n)}</b> · ${(r.a / tot * 100).toFixed(0)}% of the activity<small>${esc(r.note || '')} · half-life ${fy(r.hl)}</small></span></div>`).join('');
  $('#why3').textContent = t < .01 ? 'At discharge the short-lived iodine, barium and krypton isotopes carry most of the activity: the accident-release window.' : t < 5 ? 'After months to a few years, cerium, ruthenium and caesium-134 fade and caesium-137 and strontium-90 take over: the heat and dose that spent-fuel pools manage.' : t < 1000 ? 'Cs-137 and Sr-90 dominate, and they have nearly gone after about 300 years (ten half-lives).' : 'Only the very long-lived Tc-99, Cs-135, Zr-93 and iodine-129 remain. Their activity is low but they last for geological time: the repository problem.';
}
function s3() {
  if (MODEL) return upd3();
  get('/api/model').then(m => { MODEL = m; const cs = [...new Set(m.per_tonne.map(r => r.country))]; $('#cty3').innerHTML = cs.map(c => `<option>${esc(c)}</option>`).join(''); $('#cty3').value = cs.find(c => /United/.test(c)) || cs[0]; $('#cty3').onchange = upd3; $('#tt').oninput = () => { autoSweep = false; upd3(); }; upd3(); });
}

/* ------------------------------------------------ slide 4: why used */
const CARDS = [
  ['Cs-137', '30 y', '#D55E00', 'Fission product (6% of fissions).', 'Industrial gauges, blood irradiators, radiotherapy sources.', 'Strong gamma, behaves like potassium in the body; main long-term fallout isotope (Chernobyl, Fukushima).'],
  ['Sr-90', '29 y', '#E69F00', 'Fission product (about 6%).', 'Heat source for remote power generators, thickness gauges.', 'Chemically like calcium, so it settles in bone.'],
  ['I-131', '8 days', '#56B4E9', 'Fission product.', 'Treating thyroid disease and thyroid cancer.', 'Thyroid takes up iodine, so it is the main early dose after an accident. Gone in about three months.'],
  ['Mo-99 / Tc-99m', '66 h', '#009E73', 'Fission product (Mo-99 decays to Tc-99m).', 'The most-used medical imaging isotope, tens of millions of scans a year.', 'Short half-life means constant production in research reactors.'],
  ['Xe-135', '9 h', '#0072B2', 'Fission product gas.', 'None.', 'Strongest neutron absorber; poisons the reaction after power cuts.'],
  ['Pu-239', '24,110 y', '#CC79A7', 'Made when U-238 absorbs a neutron.', 'Reactor fuel (MOX), and weapons material.', 'Alpha emitter, toxic if inhaled, and a proliferation concern. Lasts millennia.'],
  ['Co-60', '5.3 y', '#7a4a9e', 'Activation of cobalt in steel.', 'Sterilising medical equipment, radiotherapy, food irradiation.', 'Strong gamma; lost or stolen sources are a real hazard.'],
  ['H-3 (tritium)', '12.3 y', '#1c5f93', 'Rare fission, and neutrons on heavy water.', 'Fusion fuel, self-luminous signs.', 'Weak beta, but it is hydrogen so it travels with water.'],
  ['C-14', '5,700 y', '#5d6168', 'Neutrons on nitrogen and graphite.', 'Radiocarbon dating.', 'Long-lived and enters the food chain; main issue for graphite reactors.'],
  ['Am-241', '433 y', '#8a5c00', 'Grows from Pu-241 decay in spent fuel.', 'Smoke detectors.', 'Alpha emitter that adds heat to waste for centuries.'],
  ['Tc-99 / I-129', '0.2 / 16 M y', '#18212b', 'Long-lived fission products.', 'Tc-99 has no major use.', 'Low activity but mobile in groundwater, so they drive repository design.']];
function s4() { $('#cards').innerHTML = CARDS.map(c => `<div class="ic" style="--k:${c[2]}"><h3>${esc(c[0])}<span>half-life ${esc(c[1])}</span></h3><dl><dt>Where</dt><dd>${esc(c[3])}</dd><dt>Used for</dt><dd>${esc(c[4])}</dd><dt>Problem</dt><dd>${esc(c[5])}</dd></dl></div>`).join(''); }

/* ------------------------------------------------ slide 5 */
function s5() {
  const T = 3.156e7, ts = Array.from({length: 100}, (_, k) => 10 ** (k * .075)), f = t => 100 * .066 * (t ** -.2 - (t + T) ** -.2);
  mk('c5a', {type: 'line', data: {datasets: [{data: ts.map(t => ({x: t, y: f(t)})), borderColor: '#D55E00', backgroundColor: '#D55E0022', fill: true, borderWidth: 3, pointRadius: 0}]}, options: {parsing: false, animation: false, scales: {x: {type: 'logarithmic', title: {display: true, text: 'Time after shutdown'}, grid: {color: '#eceff3'}, ticks: {callback: v => ({1: '1 s', 10: '10 s', 1e3: '17 min', 1e4: '2.8 h', 1e5: '1.2 d', 1e6: '12 d', 1e7: '116 d'})[v] || ''}}, y: {type: 'logarithmic', min: .01, max: 10, title: {display: true, text: '% of full power'}, grid: {color: '#eceff3'}, ticks: {callback: v => [.01, .1, 1, 10].includes(v) ? v + '%' : ''}}}, plugins: {legend: {display: false}}}});
  const lI = Math.LN2 / (6.57 * 3600), lX = Math.LN2 / (9.14 * 3600), gI = .0629, gX = .0025, sig = 2.6e-18 * 3e13, p2 = .5; let I = gI / lI, Xe = (gI + gX) / (lX + sig); const X0 = Xe, d = [], dt = 60;
  for (let t = 0; t <= 72 * 3600; t += dt) { if (t % 1800 === 0) d.push({x: t / 3600, y: Xe / X0}); const dI = gI * p2 - lI * I, dX = gX * p2 + lI * I - (lX + sig * p2) * Xe; I += dI * dt; Xe += dX * dt; }
  const pk = d.reduce((a, b) => b.y > a.y ? b : a); $('#n5b').textContent = `Xenon peaks at ${pk.y.toFixed(2)} times its full-power level about ${pk.x.toFixed(0)} hours after the cut, then decays: less spare reactivity exactly when operators may want to raise power.`;
  mk('c5b', {type: 'line', data: {datasets: [{data: d, borderColor: '#0072B2', backgroundColor: '#0072B222', fill: true, borderWidth: 3, pointRadius: 0}, {data: [{x: 0, y: 1}, {x: 72, y: 1}], borderColor: '#8a95a1', borderDash: [5, 5], borderWidth: 1.5, pointRadius: 0}]}, options: {parsing: false, animation: false, scales: {x: {type: 'linear', min: 0, max: 72, title: {display: true, text: 'Hours after the power cut'}, grid: {color: '#eceff3'}}, y: {min: 0, title: {display: true, text: 'Xe-135 vs full power'}, grid: {color: '#eceff3'}}}, plugins: {legend: {display: false}}}});
  const N = ['Half-life sets how fast it builds and fades', 'Fuel changes: poisons build up', 'Output falls or heat lingers', 'Pressure to raise power', 'Smaller margin, so limits matter'], k = N.length, cx = 450, cy = 150, R = 85; let s = `<svg viewBox="0 0 900 290" role="img" aria-label="Safety loop"><defs><marker id="m5" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="11" markerHeight="11" markerUnits="userSpaceOnUse" orient="auto"><path d="M0 0L10 5L0 10z" fill="#5c6773"/></marker></defs>`;
  const P = N.map((_, i) => [cx + 330 * Math.cos(-Math.PI / 2 + i * 2 * Math.PI / k), cy + R * 1.2 * Math.sin(-Math.PI / 2 + i * 2 * Math.PI / k)]);
  P.forEach((a, i) => { const b = P[(i + 1) % k], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy), ux = dx / l, uy = dy / l, ex = Math.abs(ux) > Math.abs(uy) ? 74 : 38; s += `<path d="M${a[0] + ux * ex} ${a[1] + uy * 30} L${b[0] - ux * ex} ${b[1] - uy * 30}" stroke="#5c6773" stroke-width="2.5" marker-end="url(#m5)"/>`; });
  P.forEach((p, i) => { const w = N[i].match(/.{1,22}(\s|$)/g); s += `<rect x="${p[0] - 80}" y="${p[1] - 30}" width="160" height="60" rx="12" fill="${i ? '#fff' : '#e4f0f8'}" stroke="${i ? '#c9d1da' : '#0072B2'}" stroke-width="1.6"/><text text-anchor="middle" font-size="12.5" font-weight="600" fill="#18212b">${w.map((t, j) => `<tspan x="${p[0]}" y="${p[1] - (w.length - 1) * 8 + j * 16 + 4}">${esc(t.trim())}</tspan>`).join('')}</text>`; });
  $('#cyc').innerHTML = s + '</svg>';
}
const enter = [s1, s2, s3, s4, s5, null];
go(0);
})();
