/* Isotope data (IAEA Live Chart) + the "why half-life affects safety" section. Runs after explorer.js. */
(function () {
'use strict';
const X = window.NI, {$, $$, esc, get, fy, fyShort, sci, num, ramp, COUNTRIES, st, charts, chartCard, mk, logTicks, pointer, zoomOpts, openIsotope} = X;
let NUC = null, XC = null, sel = null, built = false;
const parse = s => { const t = String(s).trim().toLowerCase().replace(/[\s-]/g, ''); const m = t.match(/^([a-z]{1,2})(\d{1,3})$/); return m ? m[2] + m[1] : t; };
const label = n => { const m = n.match(/^(\d+)([a-z]+)$/); return m ? m[2][0].toUpperCase() + m[2].slice(1) + '-' + m[1] : n; };
const YR = 31557600;
const bandOf = s => { const y = s / YR; return y < 1 / 365.25 ? 0 : y < 1 ? 1 : y < 100 ? 2 : y < 1e5 ? 3 : 4; };

function build() {
  if (built) return; built = true;
  $('#isoBody').innerHTML = `<div class="iso-grid"><div id="nucCol"></div><div class="card" id="nucDetail"><p class="muted">Loading the nuclide table...</p></div></div><p class="small" id="isoTrust"></p>`;
  const col = $('#nucCol');
  const nc = chartCard(col, 'nuc', 'Chart of nuclides', 'Every known nuclide: neutrons across, protons up. Colour is half-life; grey is stable. Rings mark isotopes this project tracks.', {zoom: true});
  nc.ctl.innerHTML = `<label>Find a nuclide <input id="nucFind" placeholder="e.g. Xe-135" list="isoList"></label><button class="chip" id="nucGo">Show</button>`;
  $('#nucGo').onclick = () => pick($('#nucFind').value, false); $('#nucFind').onkeydown = e => e.key === 'Enter' && pick(e.target.value, false);
  nc.ex.innerHTML = '<p>Each dot is one nuclide. Most are short-lived and sit far from the stable (grey) band; fission products land in a band of neutron-rich nuclides to the right of it. A nuclide’s half-life tells you how long it stays a problem, so this chart is the map behind every other chart on the page.</p>';
  Promise.all([get('/api/nuclides'), get('/api/crosscheck')]).then(([n, x]) => { NUC = n; XC = x; drawNuc(nc); const t = $('#isoTrust');
    t.innerHTML = `Nuclide table: ${num(n.rows.length)} ground states, source <b>${esc(n.source)}</b>${n.extracted ? ', IAEA extraction ' + esc(n.extracted) : ''}. Cross-check: <b>${x.matching} of ${x.checked}</b> half-lives in the reviewed reactor lists match the IAEA table within 1%${x.differing.length ? ' (' + x.differing.map(d => esc(d.isotope)).join(', ') + ' differ)' : ''}.`;
    pick(sel || 'Xe-135', false); }).catch(e => { $('#nucDetail').innerHTML = `<p class="load-error">Could not load nuclide data: ${esc(e.message)}</p>`; });
  X.nucCard = nc;
}
function drawNuc(c) {
  const cn = X.cinfo(), BC = ramp(cn.col, 5), rows = NUC.rows, tracked = new Set(X.allIsoNames().map(n => parse(n)));
  const sets = [[], [], [], [], [], []], ringPts = [];
  rows.forEach(([z, n, sym, hl, dec, ab, nuc]) => { const p = {x: n, y: z, nuc, s: sym, hl, dec}; if (hl == null) sets[5].push(p); else sets[bandOf(hl)].push(p); if (tracked.has(nuc)) ringPts.push(p); });
  const names = [...X.BANDS, 'Stable or no half-life'], cols = [...BC, '#c5ccd3'];
  c.sub.textContent = 'Drag to zoom, Shift and drag to pan, click a dot. Zoom into the fission-product region (about Z 35 to 60) to see the tracked isotopes.';
  mk(c, {type: 'scatter', data: {datasets: [...sets.map((d, k) => ({label: names[k], data: d, backgroundColor: cols[k], pointRadius: 2.6, pointHoverRadius: 6, pointHitRadius: 5, borderWidth: 0, order: 3})),
    {label: 'Tracked in this project', data: ringPts, backgroundColor: 'rgba(0,0,0,0)', borderColor: '#18212b', borderWidth: 1.6, pointRadius: 5.5, pointHoverRadius: 8, pointHitRadius: 7, order: 1},
    {label: 'Selected', data: sel ? [rows.filter(r => r[6] === sel).map(r => ({x: r[1], y: r[0], nuc: r[6], s: r[2], hl: r[3]}))[0]].filter(Boolean) : [], backgroundColor: '#fff', borderColor: cn.ink, borderWidth: 3, pointRadius: 8, order: 0}]},
    options: {animation: false, onHover: pointer, interaction: {mode: 'nearest', intersect: true}, onClick: (e, els, ch) => { if (els.length) { const p = ch.data.datasets[els[0].datasetIndex].data[els[0].index]; if (p) pick(p.nuc, false); } },
      scales: {x: {title: {display: true, text: 'Neutrons (N)'}, min: -2, grid: {color: '#eef1f4'}}, y: {title: {display: true, text: 'Protons (Z)'}, min: -2, grid: {color: '#eef1f4'}}},
      plugins: {legend: {position: 'bottom', labels: {font: {size: 11}}}, zoom: zoomOpts(), tooltip: {callbacks: {title: i => label(i[0].raw.nuc), label: i => i.raw.hl != null ? [`Half-life ${fy(i.raw.hl / YR)}`, i.raw.dec ? `Decay ${i.raw.dec}` : ''] : 'Stable, or no half-life listed'}}}}});
}
function pick(q, scroll) {
  if (!NUC) { sel = parse(q); return; }
  const nuc = parse(q), row = NUC.rows.find(r => r[6] === nuc);
  if (!row) { $('#nucDetail').innerHTML = `<p class="load-error">No nuclide called “${esc(q)}” in the table. Try a name like Cs-137.</p>`; return; }
  sel = nuc; if (scroll) $('#isotopes').scrollIntoView({behavior: 'smooth'});
  if (X.nucCard) drawNuc(X.nucCard); showDetail(nuc, false);
}
X.pickNuclide = (q, scroll) => { if (!built) build(); pick(q, scroll); };
async function showDetail(nuc, refresh) {
  const host = $('#nucDetail'); host.innerHTML = '<p class="muted">Loading ' + esc(label(nuc)) + '...</p>';
  let d; try { d = await get('/api/nuclide/' + nuc + (refresh ? '?refresh=1' : '')); } catch (e) { host.innerHTML = `<p class="load-error">${esc(e.message)}</p>`; return; }
  if (sel !== nuc) return;
  const g = d.ground || {}, L = d.levels_data, lv = L.levels, name = label(nuc), cn = X.cinfo();
  const hl = g.half_life_sec != null ? g.half_life_sec / YR : null, info = window.ISOTOPE_INFO[name];
  const f = (v, dd = 3) => v == null ? '-' : esc(typeof v === 'number' ? +v.toPrecision(dd + 2) : v);
  const facts = [['Half-life', g.half_life != null ? `${f(g.half_life)} ${esc(g.unit_hl || '')}` + (hl != null ? ` (${fy(hl)})` : '') : 'stable or not listed'], ['Main decay', g.decay_1 ? `${esc(g.decay_1)} ${f(g['decay_1_%'])}%` : '-'], ['Spin and parity', f(g.jp)], ['Natural abundance', g.abundance != null ? f(g.abundance) + '%' : '-'],
    ['Beta-minus Q value', g.qbm != null ? f(g.qbm) + ' keV' : '-'], ['Atomic mass', g.atomic_mass != null ? f(g.atomic_mass, 6) + ' µu' : '-'], ['Binding energy per nucleon', g.binding != null ? f(g.binding) + ' keV' : '-'], ['Evaluation', g.ensdfauthors ? `${esc(g.ensdfauthors)} (${esc(g['ensdfpublicationcut-off'] || '')})` : '-']];
  host.innerHTML = `<div class="detail-head"><h3>${esc(name)}</h3><span class="badge">Z ${g.z ?? ''} · N ${g.n ?? ''}</span><span class="badge src">${esc(g.source || 'iaea')}</span></div>
    ${info ? `<p><b>Why it matters:</b> ${esc(info.s)}</p>` : ''}
    <dl class="facts">${facts.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>
    <div class="detail-head"><h4>Excited levels ${lv.length ? `(${lv.length})` : ''}</h4><span class="badge src">${esc(L.source)}</span><button class="chip" id="fetchLv">Fetch latest from IAEA</button></div>
    <p class="small" id="lvMsg">${L.error ? 'The IAEA service could not be reached from here, so the stored copy is shown. ' + esc(L.error) : (L.source === 'cache' ? 'Stored copy of the IAEA levels table.' : '')}</p>
    ${lv.length ? `<div id="lvScheme" class="scheme"></div><details class="tw-wrap"><summary>Levels as a table</summary><div class="tw"><table class="k"><thead><tr><th class="n">Level</th><th class="n">Energy (keV)</th><th>Spin, parity</th><th>Half-life</th><th>Decay</th></tr></thead><tbody>${lv.map(l => `<tr><td class="n">${l.idx}</td><td class="n">${f(l.energy_kev, 6)}${l.unc_kev != null ? ' ± ' + f(l.unc_kev, 1) : ''}</td><td>${esc(l.jp || '-')}</td><td>${l.half_life ? esc(l.half_life) + ' ' + esc(l.unit || '') : '-'}</td><td>${l.decay ? esc(l.decay) + (l.decay_pct != null ? ' ' + l.decay_pct + '%' : '') : '-'}</td></tr>`).join('')}</tbody></table></div></details>` : '<p class="muted">No levels stored for this nuclide yet. Press the button to ask the IAEA service.</p>'}`;
  $('#fetchLv').onclick = async e => { e.target.disabled = true; e.target.textContent = 'Asking the IAEA...'; await showDetail(nuc, true); };
  if (lv.length) scheme($('#lvScheme'), lv, cn);
}
function scheme(el, lv, cn) {
  const W = 560, rowH = 20, n = lv.length, top = 14, maxE = Math.max(...lv.map(l => l.energy_kev)) || 1;
  const H = Math.max(260, n * 15 + 30), y = e => top + (H - 2 * top) * (1 - e / maxE), cols = 2;
  let s = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Level scheme: horizontal lines at each level energy, in keV"><line x1="44" y1="${top}" x2="44" y2="${H - top}" stroke="#c9d1da"/>`;
  [0, .25, .5, .75, 1].forEach(t => { const e = maxE * t, yy = y(e); s += `<line x1="40" y1="${yy}" x2="48" y2="${yy}" stroke="#8a95a1"/><text x="36" y="${yy + 4}" text-anchor="end" font-size="10" fill="#5c6773">${Math.round(e)}</text>`; });
  s += `<text x="4" y="10" font-size="10" fill="#5c6773">keV</text>`;
  const placed = []; lv.forEach((l, i) => {
    const yy = y(l.energy_kev), iso = l.half_life != null, c = iso ? cn.col : '#6a7580', lane = (placed.filter(p => Math.abs(p - yy) < 13).length) % cols; placed.push(yy);
    const x0 = 60 + lane * 250, x1 = x0 + 90;
    s += `<g tabindex="0"><title>Level ${l.idx}: ${l.energy_kev} keV, ${l.jp || 'spin unknown'}${iso ? ', half-life ' + l.half_life + ' ' + (l.unit || '') : ''}</title><line x1="${x0}" y1="${yy}" x2="${x1}" y2="${yy}" stroke="${c}" stroke-width="${iso ? 3.5 : 2}"/><text x="${x1 + 6}" y="${yy + 3.5}" font-size="10" fill="#2a3440">${(+l.energy_kev.toFixed(1)).toLocaleString('en-GB')}  ${esc(l.jp || '')}${iso ? '  t½ ' + esc(l.half_life) + ' ' + esc(l.unit || '') : ''}</text></g>`;
  });
  el.innerHTML = s + '</svg><p class="small">Coloured lines have a measured half-life (the ground state and long-lived excited states). Grey lines decay by gamma emission almost at once.</p>';
}

/* ------------------------------------------------------------------ why half-life affects safety */
function xenon(p2, phi) {                         // iodine-xenon chain after a change of power: returns hours and Xe-135 relative to the full-power balance
  const lI = Math.LN2 / (6.57 * 3600), lX = Math.LN2 / (9.14 * 3600), gI = .0629, gX = .0025, sig = 2.6e-18 * phi;
  let I = gI / lI, Xe = (gI + gX) / (lX + sig); const X0 = Xe, ts = [], ys = [], dt = 60;
  for (let t = 0; t <= 72 * 3600; t += dt) { if (t % 1800 === 0) { ts.push(t / 3600); ys.push(Xe / X0); } const dI = gI * p2 - lI * I, dX = gX * p2 + lI * I - (lX + sig * p2) * Xe; I += dI * dt; Xe += dX * dt; }
  return {ts, ys};
}
function buildWhy() {
  const host = $('#whyBody');
  host.innerHTML = `<div class="why-steps">
    <article class="card step"><span class="num">1</span><h3>Fuel is used up as it runs</h3><p>Over a fuel cycle the fissile U-235 is consumed and fission products that soak up neutrons build up. The reactor can still run, but with less to spare. The US regulator defines a <i>coastdown</i> as “an action that permits the reactor power level to decrease gradually as the fuel in the core is depleted”. Output drifts down unless operators compensate.</p></article>
    <article class="card step"><span class="num">2</span><h3>Half-life sets how fast things change</h3><p>The poison Xe-135 has a half-life of about 9 hours and its parent I-135 about 6.6. Cut power and the iodine keeps feeding xenon while less xenon is burned away, so the poison rises for hours before it falls. In the model below a full shutdown at typical flux pushes xenon to 1.9 times its full-power level about 8 hours later.</p></article>
    <article class="card step"><span class="num">3</span><h3>Asking for more power narrows the margin</h3><p>When a country raises output (a power increase after a cut, a power uprate, or longer fuel cycles), the safety margin is smaller. Chernobyl-4 is the extreme case: power fell to about 30 MW(t) with xenon building up, power was pushed back up, and the reactor ended up with the equivalent of 8 control rods in the core against a required 15. Regulated plants avoid this by hard limits, but the pressure is real.</p></article></div>
    <div class="grid2" id="whyGrid"></div>
    <div class="card evidence"><h3>What backs this up</h3>
      <ul class="ev">
        <li><b>Xenon after a power cut.</b> The IAEA table gives I-135 6.58 h and Xe-135 9.14 h; the iodine keeps feeding xenon after power falls, so the poison rises before it decays (our model below; general background: <a href="https://en.wikipedia.org/wiki/Xenon_pit" target="_blank" rel="noopener">Xenon pit</a>).</li>
        <li><b>Chernobyl.</b> Power fell to about 30 MW(t) at 00:28 on 26 April 1986 and xenon made it hard to recover; it stabilised near 200 MW(t) at about 01:03, and at 01:22:30 the operating reactivity margin was equal to 8 control rods against a required minimum of 15. WNA calls xenon poisoning a significant contributor. <a href="https://world-nuclear.org/information-library/safety-and-security/safety-of-plants/appendices/chernobyl-accident-appendix-1-sequence-of-events" target="_blank" rel="noopener">World Nuclear Association, sequence of events</a></li>
        <li><b>Output falls with burn-up.</b> <a href="https://www.nrc.gov/reading-rm/basic-ref/glossary/coastdown.html" target="_blank" rel="noopener">US NRC glossary: coastdown</a></li>
        <li><b>Uprates cut margin.</b> After a 17.8% uprate, Quad Cities steam dryers cracked (shutdowns in 2002 and 2003); plants that have uprated since have modified or replaced the dryer, and the NRC now requires a detailed structural analysis before approving an extended uprate. <a href="https://www.power-eng.com/nuclear/steam-dryers-face-scrutiny-in-uprates/" target="_blank" rel="noopener">Power Engineering</a></li>
        <li><b>Decay heat.</b> About 6-7% of full power straight after shutdown and below 1% within a day, from fission-product half-lives. <a href="https://whatisnuclear.com/decay-heat.html" target="_blank" rel="noopener">What is Nuclear</a></li>
        <li><b>France adjusts output the most.</b> EDF’s own 2026 study counts 31 TWh of modulation in 2024 and 33 TWh in 2025, says safety requirements take precedence over economic optimisation, and treats fuel management as a major constraint. <a href="https://www.edf.fr/sites/groupe/files/2026-02/2026_02_16_ETUDE_MODULATION.pdf" target="_blank" rel="noopener">EDF study (PDF)</a></li>
      </ul>
      <p class="honest"><b>What we can and cannot say.</b> The mechanism is established physics and the examples are documented. Our own data cannot confirm it for each country: there is no per-country safety record, only five countries, and the load factor is calculated, not measured. The claim holds as "less margin, and trouble if limits are overridden", not "unsafe by default": regulated operators work inside written limits, and the one catastrophic case here involved limits being overridden. <a href="/report#safety-link">Read the full argument</a></p></div>`;
  const g = $('#whyGrid'), c = chartCard(g, 'xenon', 'Xenon-135 after a power cut', 'Poison level relative to full-power balance. Light-water reactor model with the IAEA half-lives of I-135 and Xe-135.', {wide: true});
  c.ctl.innerHTML = `<label>Power after the cut <select id="xp"><option value="0">0% (shutdown)</option><option value=".2">20%</option><option value=".5" selected>50%</option></select></label><label>Neutron flux <select id="xf"><option value="1e13">1 × 10¹³ (low)</option><option value="3e13" selected>3 × 10¹³ (typical)</option><option value="5e13">5 × 10¹³ (high)</option></select></label>`;
  const draw = () => { const p = +$('#xp').value, phi = +$('#xf').value, r = xenon(p, phi), pk = Math.max(...r.ys), tk = r.ts[r.ys.indexOf(pk)];
    c.sub.textContent = pk > 1.02 ? `Peak: ${pk.toFixed(2)} times the full-power level, about ${tk.toFixed(1)} hours after the cut. Until it falls, raising power again needs extra spare reactivity.` : 'At this setting xenon never rises above its full-power level.';
    mk(c, {type: 'line', data: {datasets: [{label: 'Xe-135 relative to full power', data: r.ts.map((t, i) => ({x: t, y: r.ys[i]})), borderColor: X.cinfo().col, backgroundColor: X.cinfo().col + '22', fill: true, pointRadius: 0, borderWidth: 3}]},
      options: {parsing: false, interaction: {mode: 'index', intersect: false}, scales: {x: {type: 'linear', min: 0, max: 72, title: {display: true, text: 'Hours after the power cut'}}, y: {min: 0, title: {display: true, text: 'Xe-135 relative to full-power balance'}}},
        plugins: {legend: {display: false}, tooltip: {callbacks: {title: i => `${i[0].parsed.x.toFixed(1)} hours`, label: i => `${i.parsed.y.toFixed(2)} × full-power level`}}}},
      plugins: [{id: 'one', afterDraw(ch) { const {ctx, scales: {y}, chartArea: a} = ch, py = y.getPixelForValue(1); ctx.save(); ctx.setLineDash([4, 4]); ctx.strokeStyle = '#7b8693'; ctx.beginPath(); ctx.moveTo(a.left, py); ctx.lineTo(a.right, py); ctx.stroke(); ctx.restore(); }}]}); };
  $('#xp').onchange = draw; $('#xf').onchange = draw; X.drawXenon = draw; draw();
  c.ex.innerHTML = '<p>This is a simplified one-group model of the iodine-xenon chain (cumulative yields 6.29% for I-135 and 0.25% direct for Xe-135, absorption cross-section 2.6 million barns). It shows the shape and timing, not the exact numbers for any plant.</p>';
}
function init() {
  const io = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) { build(); io.disconnect(); } }, {rootMargin: '600px'});
  io.observe($('#isotopes'));
  const io2 = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) { buildWhy(); io2.disconnect(); } }, {rootMargin: '600px'}); io2.observe($('#why'));
  X.onCountry = () => { if (X.nucCard && NUC) drawNuc(X.nucCard); X.drawXenon && X.drawXenon(); };
}
if (X.ready) init(); else document.addEventListener('ni-ready', init);
})();
