/* Nuclear Insight - main page.
   One colour system: a country = a hue (used for its tab, KPIs, bars and dots); an isotope's half-life = lightness within that hue
   (light = short-lived, dark = long-lived). Data: /api/reviewed, /api/model, /api/summary, /api/atlas, /api/nuclides. */
(function () {
'use strict';
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));
const get = u => fetch(u).then(r => { if (!r.ok) throw new Error(u + ' ' + r.status); return r.json(); });

/* ------------------------------------------------------------------ colour system (Okabe-Ito based, checked with the dataviz validator) */
const COUNTRIES = [
  {code: 'US', full: 'United States of America', name: 'USA', col: '#0072B2', ink: '#005a8c', soft: '#e4f0f8'},
  {code: 'FR', full: 'France', name: 'France', col: '#CC79A7', ink: '#98457a', soft: '#f8e9f1'},
  {code: 'CN', full: 'China', name: 'China', col: '#D55E00', ink: '#a24800', soft: '#fbebdc'},
  {code: 'RU', full: 'Russian Federation', name: 'Russia', col: '#009E73', ink: '#00755a', soft: '#dff3ec'},
  {code: 'KR', full: 'Korea, Republic of', name: 'S. Korea', col: '#E69F00', ink: '#8a5c00', soft: '#fcf0d3'}
];
const byCode = c => COUNTRIES.find(x => x.code === c);
const hex2 = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const toHex = a => '#' + a.map(v => Math.round(v).toString(16).padStart(2, '0')).join('');
const mix = (a, b, t) => { const A = hex2(a), B = hex2(b); return toHex(A.map((v, i) => v + (B[i] - v) * t)); };
function ramp(base, n) {                       // light -> dark, one hue; the base colour sits at about 60% of the way
  return Array.from({length: n}, (_, k) => { const t = n === 1 ? .6 : k / (n - 1); return t < .6 ? mix('#ffffff', base, .2 + .8 * (t / .6)) : mix(base, '#10161c', (t - .6) / .4 * .5); });
}
const BANDS = ['< 1 day', '1 day - 1 year', '1 - 100 years', '100 - 100,000 years', '> 100,000 years'];
const bandIdx = y => y < 1 / 365.25 ? 0 : y < 1 ? 1 : y < 100 ? 2 : y < 1e5 ? 3 : 4;
let BC = ramp('#0072B2', 5);                   // band colours for the selected country
const FAMILY_NAME = {LWR: 'Light-water (PWR / BWR / VVER)', PHWR: 'Heavy-water (CANDU)', GCR: 'Gas-graphite', HTGR: 'High-temperature gas', FAST: 'Fast / sodium', RBMK: 'RBMK (graphite-water)', UNKNOWN: 'Unknown design', GRAPHITE: 'Graphite (other)', NO_DATA: 'No design data'};
const FAM_SHORT = {LWR: 'Light-water', PHWR: 'Heavy-water', GCR: 'Gas-graphite', HTGR: 'High-temp gas', FAST: 'Fast sodium', RBMK: 'RBMK', UNKNOWN: 'Unknown', GRAPHITE: 'Graphite', NO_DATA: 'No data'};
const FAM_ORDER = ['LWR', 'PHWR', 'GCR', 'HTGR', 'FAST', 'RBMK', 'GRAPHITE', 'UNKNOWN', 'NO_DATA'];
const CATS = [['all', 'All'], ['Fission product', 'Fission products'], ['Actinide', 'Actinides'], ['Activation', 'Activation products']];

/* ------------------------------------------------------------------ state */
const st = {code: null, family: null, cat: 'all', tYears: 0, metric: 'capacity_gw', cmp: null, cmpLwr: false, design: null, invIso: 'Cs-137', invView: 'fleet_accumulated', all: false};
let S, M, REV, ATL = {}, atlasFrameReady = false;
const charts = {};
const X = window.NI = {};                        // shared with isodata.js

/* ------------------------------------------------------------------ formatting */
function fy(y) {
  if (y < 2 / 365.25) { const h = y * 8766; return h >= 1 ? Math.round(h) + ' hours' : y * 525960 >= 1 ? Math.round(y * 525960) + ' minutes' : (+(y * 3.15576e7).toPrecision(2)) + ' seconds'; }
  if (y < 1) return Math.round(y * 365.25) + ' days';
  if (y < 1000) return (+y.toPrecision(3)) + ' years';
  if (y < 1e6) return Math.round(y).toLocaleString('en-GB') + ' years';
  if (y < 1e9) return (+(y / 1e6).toPrecision(3)) + ' million years';
  return (+(y / 1e9).toPrecision(3)) + ' billion years';
}
const fyShort = y => fy(y).replace(' years', ' y').replace(' days', ' d').replace(' hours', ' h').replace(' minutes', ' min').replace(' seconds', ' s').replace(' million y', ' My').replace(' billion y', ' By');
const pct = r => r >= .995 ? '100%' : r < 1e-4 ? '<0.01%' : (r * 100 < 10 ? (r * 100).toFixed(2) : (r * 100).toFixed(0)) + '%';
const sci = v => v === 0 ? '0' : v.toExponential(2).replace('e+', ' x 10^').replace('e-', ' x 10^-');
const remain = (t, hl) => Math.pow(2, -t / hl);
const num = (v, d = 0) => v == null ? '-' : (+v).toLocaleString('en-GB', {maximumFractionDigits: d});
const sliderYears = v => +v === 0 ? 0 : Math.pow(10, -3 + 9 * (+v) / 100);
const yearsToSlider = y => y === 0 ? 0 : Math.round((Math.log10(y) + 3) / 9 * 100);
const normName = s => String(s).toLowerCase().replace(/[^a-z0-9]/g, '');
Object.assign(X, {$, $$, esc, get, fy, fyShort, pct, sci, remain, num, ramp, mix, COUNTRIES, byCode, BANDS, bandIdx, st, charts});

/* ------------------------------------------------------------------ data helpers */
const cinfo = () => byCode(st.code), R = () => REV[st.code];
const core = c => S.core.find(r => r.country === (c || cinfo()).full);
const reviewedReactors = (code, fam) => REV[code].reactors.filter(r => r.status !== 'skipped' && (!fam || r.family === fam));
function rowsFor(code, fam) {
  const rev = REV[code], rs = reviewedReactors(code, fam), cnt = new Array(rev.isotopes.length).fill(0);
  rs.forEach(r => r.iso.forEach(i => cnt[i]++));
  return rev.isotopes.map((x, i) => ({...x, reactors: cnt[i], share: cnt[i] / (rs.length || 1), n: rs.length})).filter(x => x.reactors > 0);
}
const rows = () => rowsFor(st.code, st.family).filter(x => st.cat === 'all' || x.group === st.cat);
function isoMeta(name) {
  let rec = R().isotopes.find(x => x.name === name);
  if (!rec) for (const c of COUNTRIES) { rec = REV[c.code].isotopes.find(x => x.name === name); if (rec) break; }
  if (rec) return rec;
  const m = M.isotopes.find(x => x.name === name);
  return m ? {name, years: m.half_life_years, group: 'Fission product', category: 'Fission product', band: BANDS[bandIdx(m.half_life_years)], half_life: fy(m.half_life_years), decay: m.decay_mode || '', why: m.note || ''} : null;
}
const hlOf = name => { const r = isoMeta(name); return r ? r.years : M.isotopes.find(x => x.name === name).half_life_years; };
const modelIso = () => M.isotopes.slice().sort((a, b) => hlOf(b.name) - hlOf(a.name));
const tonne = () => Object.fromEntries(M.per_tonne.filter(r => r.country === cinfo().full).map(r => [r.name, r.activity_bq_per_t]));
const allIsoNames = () => [...new Set(COUNTRIES.flatMap(c => REV[c.code].isotopes.map(i => i.name)).concat(M.isotopes.map(i => i.name)))];
const famLine = () => st.family ? `${FAMILY_NAME[st.family] || st.family} only (${reviewedReactors(st.code, st.family).length} of ${R().reactors_reviewed} reviewed reactors)` : `All ${R().reactors_reviewed} reviewed reactors`;
Object.assign(X, {cinfo, R, core, rowsFor, isoMeta, hlOf, allIsoNames, reviewedReactors, famLine});

/* ------------------------------------------------------------------ chart plumbing */
function chartDefaults() {
  const D = Chart.defaults;
  D.color = '#4b5663'; D.borderColor = '#e3e7ec'; D.font.family = 'Inter,"Segoe UI",system-ui,sans-serif'; D.font.size = 12;
  D.maintainAspectRatio = false; D.animation.duration = 220;
  Object.assign(D.plugins.tooltip, {padding: 10, backgroundColor: '#ffffff', titleColor: '#18212b', bodyColor: '#33404d', borderColor: '#c9d1da', borderWidth: 1, cornerRadius: 6, boxPadding: 4});
  D.plugins.legend.labels.boxWidth = 10; D.plugins.legend.labels.boxHeight = 10; D.plugins.legend.labels.usePointStyle = true;
}
const pointer = (e, els) => { if (e.native) e.native.target.style.cursor = els.length ? 'pointer' : 'default'; };
const logTicks = f => ({callback: v => { const l = Math.log10(v); return Math.abs(l - Math.round(l)) < 1e-9 ? f(v) : ''; }, maxRotation: 0});
const zoomOpts = (mode = 'xy') => ({zoom: {drag: {enabled: true, backgroundColor: 'rgba(30,40,55,.12)', borderColor: '#5c6773', borderWidth: 1}, wheel: {enabled: true, modifierKey: 'ctrl'}, pinch: {enabled: true}, mode}, pan: {enabled: true, mode, modifierKey: 'shift'}});
function chartCard(parent, id, title, lead, o = {}) {
  const el = document.createElement('article');
  el.className = 'card chart' + (o.wide ? ' wide' : ''); el.id = 'c-' + id;
  el.innerHTML = `<header><div><h3>${esc(title)}</h3><p class="lead">${esc(lead)}</p></div><div class="tools">
    ${o.zoom ? '<button class="tool" data-t="reset" title="Reset zoom">Reset zoom</button>' : ''}<button class="tool" data-t="table" aria-pressed="false" title="Show the numbers as a table">Table</button><button class="tool" data-t="png" title="Download the chart as an image">PNG</button></div></header>
    <div class="ctl"></div><div class="cv"><div class="in"><canvas role="img" aria-label="${esc(title)}"></canvas></div></div><div class="tbl" hidden></div><p class="status"></p>
    <details class="explain"><summary>How this links to safety</summary><div class="ex"></div></details>`;
  parent.appendChild(el);
  const c = {id, el, ctl: $('.ctl', el), sub: $('.status', el), ex: $('.ex', el), cv: $('.cv', el), tbl: $('.tbl', el), chart: null};
  $('[data-t=png]', el).onclick = () => { if (!c.chart) return; const a = document.createElement('a'); a.href = c.chart.toBase64Image('image/png', 1); a.download = `${id}-${st.code || 'all'}.png`; a.click(); };
  $('[data-t=reset]', el)?.addEventListener('click', () => c.chart && c.chart.resetZoom());
  $('[data-t=table]', el).onclick = e => { const on = c.tbl.hidden; c.tbl.hidden = !on; c.cv.hidden = on; e.currentTarget.setAttribute('aria-pressed', on); if (on) fillTable(c); };
  charts[id] = c; return c;
}
function mk(c, cfg) { if (c.chart) c.chart.destroy(); c.chart = new Chart($('canvas', c.el), cfg); if (!c.tbl.hidden) fillTable(c); return c.chart; }
function fillTable(c) {                          // every chart is also readable as numbers
  const ch = c.chart; if (!ch) return; const d = ch.data, f = v => typeof v === 'number' ? (Math.abs(v) >= 1e5 || (v !== 0 && Math.abs(v) < .01) ? sci(v) : +v.toPrecision(4)) : v;
  let head, body;
  if (d.datasets[0] && d.datasets[0].data[0] && typeof d.datasets[0].data[0] === 'object' && d.datasets[0].data[0] !== null) {
    head = ['Series', 'X', 'Y']; body = d.datasets.flatMap(s => s.data.filter(p => p && p.x != null).slice(0, 400).filter((p, i) => s.data.length <= 40 || i % Math.ceil(s.data.length / 40) === 0).map(p => [s.label || p.n || '', f(p.x), f(p.y)]));
  } else { head = ['', ...d.datasets.map(s => s.label || 'Value')]; body = (d.labels || []).map((l, i) => [l, ...d.datasets.map(s => s.data[i] == null ? '-' : f(s.data[i]))]); }
  c.tbl.innerHTML = `<table class="k"><thead><tr>${head.map(h => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${body.map(r => `<tr>${r.map((v, i) => `<td${i ? ' class="n"' : ''}>${esc(v)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
}
function tall(c, n, per = 17, extra = 70) { c.cv.classList.add('scroll'); $('.in', c.el).style.height = Math.max(n * per + extra, 240) + 'px'; }
const chips = (c, id, list, cur, on) => { const d = document.createElement('div'); d.className = 'chips'; d.innerHTML = list.map(([k, l]) => `<button class="chip" data-k="${esc(k)}" aria-pressed="${k === cur}">${esc(l)}</button>`).join(''); c.ctl.appendChild(d); $$('.chip', d).forEach(b => b.onclick = () => { $$('.chip', d).forEach(x => x.setAttribute('aria-pressed', x === b)); on(b.dataset.k); }); return d; };
Object.assign(X, {chartCard, mk, tall, chips, logTicks, pointer, zoomOpts, fillTable});

/* ------------------------------------------------------------------ drawer: isotope + reactor details */
function openDrawer(title, html, after) { $('#drawerTitle').textContent = title; $('#drawerBody').innerHTML = html; $('#drawer').hidden = false; $('#scrim').hidden = false; document.body.classList.add('drawer-open'); $('#drawer').scrollTop = 0; $('#drawerClose').focus(); after && after(); }
function closeDrawer() { $('#drawer').hidden = true; $('#scrim').hidden = true; document.body.classList.remove('drawer-open'); if (X.drawerChart) { X.drawerChart.destroy(); X.drawerChart = null; } }
const NOTE = hl => hl < 1 / 365.25 ? 'seconds to hours: an operating and early-accident isotope' : hl < 1 ? 'days to months: an accident-response and cooling-pool isotope' : hl < 100 ? 'years to decades: sets how long used fuel and waste must be guarded' : hl < 1e5 ? 'centuries to millennia: a waste-storage and repository isotope' : 'hundreds of thousands of years or more: effectively permanent, so a repository isotope';
function openIsotope(name) {
  const m = isoMeta(name); if (!m) return;
  const hl = m.years, info = window.ISOTOPE_INFO[name], c = cinfo(), col = ramp(c.col, 5)[bandIdx(hl)];
  const per = COUNTRIES.map(x => { const r = REV[x.code].isotopes.find(i => i.name === name); return r ? [x, r] : null; }).filter(Boolean);
  const mt = M.per_tonne.find(r => r.country === c.full && r.name === name), mf = M.fleet.find(r => r.country === c.full && r.name === name && r.view === 'fleet_accumulated');
  const html = `<div class="badges"><span class="badge" style="--b:${col}">${esc(m.category)}</span><span class="badge">Half-life ${fy(hl)}</span><span class="badge">${esc(m.band || BANDS[bandIdx(hl)])}</span>${m.decay ? `<span class="badge">Decay ${esc(m.decay)}</span>` : ''}</div>
  <h4>What it is</h4><p>${esc(info ? info.w : (window.CATEGORY_NOTE[m.group] || ''))}</p>
  <h4>How it affects nuclear safety</h4><p>${esc(info ? info.s : `With a half-life of ${fy(hl)} this is ${NOTE(hl)}.`)}</p>
  <h4>What the half-life means</h4><p>This is ${NOTE(hl)}.</p><div class="mini"><canvas></canvas></div>
  <table class="k"><thead><tr><th>Elapsed</th><th>Time</th><th class="n">Still present</th></tr></thead><tbody>${[1, 2, 5, 10].map(n => `<tr><td>${n} half-li${n > 1 ? 'ves' : 'fe'}</td><td>${fy(hl * n)}</td><td class="n">${pct(Math.pow(.5, n))}</td></tr>`).join('')}</tbody></table>
  <h4>In the reviewed reactor lists</h4>${per.length ? `<table class="k"><thead><tr><th>Country</th><th class="n">Reactors</th><th class="n">Share</th><th class="n">Estimates</th></tr></thead><tbody>${per.map(([x, r]) => `<tr><td><i class="dot" style="background:${x.col}"></i>${esc(x.name)}</td><td class="n">${r.reactors}</td><td class="n">${(r.share * 100).toFixed(0)}%</td><td class="n">${r.assumed_reactors}</td></tr>`).join('')}</tbody></table><p class="small">Estimates are trend-based values flagged where no reactor-specific source was found.</p>` : '<p>Not in the reviewed lists. It comes from the fission-product model.</p>'}
  ${mt ? `<h4>Modelled amount (${esc(c.name)})</h4><p>${sci(mt.activity_bq_per_t)} Bq and ${(+mt.mass_g_per_t).toFixed(1)} g per tonne of fuel at discharge${mf ? `; up to ${sci(mf.activity_bq)} Bq accumulated across the whole fleet (an upper bound: nothing is removed)` : ''}.</p>` : ''}
  <p><button class="btn" id="seeNuc">See it on the nuclide chart</button></p>`;
  openDrawer(name, html, () => {
    const xs = []; for (let k = 0; k <= 80; k++) xs.push(Math.pow(10, Math.log10(hl) - 2 + 4 * k / 80));
    X.drawerChart = new Chart($('#drawerBody canvas'), {type: 'line', data: {datasets: [{data: xs.map(x => ({x, y: remain(x, hl) * 100})), borderColor: col, backgroundColor: col + '33', fill: true, pointRadius: 0, borderWidth: 2.5}]},
      options: {parsing: false, scales: {x: {type: 'logarithmic', title: {display: true, text: 'Time'}, ticks: logTicks(v => fyShort(v))}, y: {min: 0, max: 100, ticks: {callback: v => v + '%'}}}, plugins: {legend: {display: false}, tooltip: {callbacks: {title: i => fy(i[0].parsed.x), label: i => `${pct(i.parsed.y / 100)} left`}}}}});
    $('#seeNuc').onclick = () => { closeDrawer(); X.pickNuclide && X.pickNuclide(name, true); };
  });
}
function openReactor(name) {
  const r = R().reactors.find(x => x.name === name); if (!r) return;
  const list = r.iso.map(i => R().isotopes[i]);
  openDrawer(name, `<div class="badges"><span class="badge">${esc(FAMILY_NAME[r.family] || r.family || 'No design data')}</span><span class="badge">${esc(r.status)}</span><span class="badge">${r.burnup != null ? 'Burn-up ' + (r.burnup / 1000).toFixed(1) + ' GWd/t' : 'Burn-up not found'}</span></div>
   <p>Fuel ${esc(r.fuel || '-')}, moderator ${esc(r.moderator || '-')}, coolant ${esc(r.coolant || '-')}. ${r.n_iso} isotopes${r.n_assumed ? `, ${r.n_assumed} with a flagged trend estimate` : ''}.</p>
   ${BANDS.map((b, k) => { const l = list.filter(i => bandIdx(i.years) === k); return l.length ? `<h4>${b} (${l.length})</h4><div class="isochips">${l.map(i => `<button class="isochip" data-i="${esc(i.name)}"><i style="background:${BC[k]}"></i>${esc(i.name)} <em>${fyShort(i.years)}</em></button>`).join('')}</div>` : ''; }).join('')}`,
   () => $$('#drawerBody [data-i]').forEach(b => b.onclick = () => openIsotope(b.dataset.i)));
}
Object.assign(X, {openIsotope, openReactor, openDrawer, closeDrawer});

/* ------------------------------------------------------------------ hero */
function renderHero() {
  const c = cinfo(), r = R(), k = core(), fam = Object.entries(r.families).sort((a, b) => b[1] - a[1]), long = r.isotopes.filter(i => i.years > 1e5).length;
  const kpi = [[num(k.reactors_operating), 'operating reactors'], [num(k.capacity_gw, 1) + ' GW', 'net capacity'], [num(k.avg_reactor_age_yrs, 1) + ' y', 'mean reactor age'], [num(k.implied_load_factor * 100) + '%', 'lifetime load factor'], [num(r.reactors_reviewed), 'reviewed units'], [num(r.isotopes.length), 'isotopes tracked']];
  $('#hero').innerHTML = `<div class="hero-in"><div class="hero-copy"><h1><span class="flag" style="background:${c.col}"></span>${esc(c.name)}</h1>
    <p class="hero-lead">${esc(FAMILY_NAME[fam[0][0]] || fam[0][0])} reactors make up ${pct(fam[0][1] / r.reactors_reviewed)} of the ${r.reactors_reviewed} reviewed units. Their fuel produces ${r.isotopes.length} isotopes, ${long} of them with half-lives over 100,000 years.</p>
    <p class="hero-link"><a class="btn solid" href="#safety">See half-life and hazard</a> <a class="btn" href="/report#safety-link">How half-life links to safety</a></p></div>
    <dl class="kpis">${kpi.map(([v, l]) => `<div><dt>${l}</dt><dd>${v}</dd></div>`).join('')}</dl></div>`;
}

/* ------------------------------------------------------------------ designs (2D) */
const {DES, CO} = Reactor2D;
const ORDER = ['pwr', 'bwr', 'phwr', 'sghwr', 'magnox', 'agr', 'htgr', 'fbr', 'rbmk'];
const designsFor = code => ORDER.filter(i => CO[code][i]);
async function atlasData(code) { return ATL[code] || (ATL[code] = await get('/api/atlas?country=' + code)); }
async function renderDesigns() {
  const code = st.code, c = cinfo(), list = st.all ? ORDER : designsFor(code);
  if (!list.includes(st.design)) st.design = list[0];
  const d = DES[st.design], host = $('#designBody');
  host.innerHTML = `<div class="design-bar"><div class="chips" id="dTabs">${list.map(i => `<button class="chip" data-k="${i}" aria-pressed="${i === st.design}">${esc(DES[i].n.split(' (')[0])}</button>`).join('')}</div>
    <label class="check"><input type="checkbox" id="allDes" ${st.all ? 'checked' : ''}> Browse all nine designs</label></div>
    <div class="design-grid"><div class="card diagram"><div id="dia"></div><p class="legend-line"><i class="k hot"></i>hot coolant <i class="k cold"></i>cooled coolant <i class="k steam"></i>steam to the turbine</p></div>
    <div class="card design-info"><h3>${esc(d.n)}</h3>${CO[code][st.design] ? `<p class="where" style="--c:${c.col}"><b>${esc(c.name)}:</b> ${esc(CO[code][st.design])}</p>` : `<p class="where none">No ${esc(c.name)} reactor of this design.</p>`}
    <p>${esc(d.d)}</p><dl class="spec"><div><dt>Fuel</dt><dd>${esc(d.fuel)}</dd></div><div><dt>Moderator</dt><dd>${esc(d.mod)}</dd></div><div><dt>Coolant</dt><dd>${esc(d.cool)}</dd></div></dl>
    <div id="dIso" class="diso">Loading isotopes...</div></div></div><div id="roster"></div>`;
  Reactor2D.render($('#dia'), st.design, {label: d.n + ' diagram'});
  $$('#dTabs .chip').forEach(b => b.onclick = () => { st.design = b.dataset.k; renderDesigns(); });
  $('#allDes').onchange = e => { st.all = e.target.checked; renderDesigns(); };
  const j = await atlasData(st.all ? 'ALL' : code); 
  const f = j.families[d.fam], el = $('#dIso'); if (!el) return;
  if (!f) { el.innerHTML = `<p class="muted">No team-reviewed ${esc(FAM_SHORT[d.fam] || d.fam)} reactors ${st.all ? 'in the five countries' : 'for ' + esc(c.name)}.</p>`; $('#roster').innerHTML = ''; return; }
  const bc = BC, counts = BANDS.map(b => f.isotopes.filter(i => i.band === b).length), tot = f.isotopes.length || 1;
  el.innerHTML = `<h4>Isotopes in ${f.units} reviewed ${esc(FAM_SHORT[d.fam].toLowerCase())} reactor${f.units > 1 ? 's' : ''}</h4>
    <p class="small">Shown when at least half of those reactors carry them. Dashed outline = trend-based estimate.${st.design === 'pwr' || st.design === 'bwr' ? ' PWR and BWR share one list.' : ''}${f.median_burnup_gwd_t ? ` Median burn-up ${f.median_burnup_gwd_t.toFixed(1)} GWd/t.` : ''}</p>
    <div class="slider"><label for="tsl">Time after shutdown</label><input id="tsl" type="range" min="0" max="100" value="${yearsToSlider(st.tYears)}"><b id="tlab"></b></div>
    <div class="bandbar">${counts.map((n, k) => n ? `<span title="${BANDS[k]}: ${n}" style="flex:${n};background:${bc[k]}"></span>` : '').join('')}</div>
    ${BANDS.map((b, k) => { const rs = f.isotopes.filter(i => i.band === b); return rs.length ? `<div class="bandname">${b} <span>(${rs.length})</span></div><div class="isochips">${rs.map(i => `<button class="isochip${i.assumed ? ' asm' : ''}" data-hl="${i.half_life_years}" data-i="${esc(i.name)}" title="${esc(i.why)}"><i style="background:${bc[k]}"></i><b>${esc(i.name)}</b> <em data-t="${fyShort(i.half_life_years)}">${fyShort(i.half_life_years)}</em></button>`).join('')}</div>` : ''; }).join('')}`;
  $$('.isochip', el).forEach(b => b.onclick = () => openIsotope(b.dataset.i));
  const sl = $('#tsl'); sl.oninput = () => { st.tYears = sliderYears(sl.value); applyTime(); syncDecay(); }; applyTime();
  renderRoster(d.fam);
}
function applyTime() {
  const lab = $('#tlab'); if (!lab) return; lab.textContent = st.tYears === 0 ? 'at shutdown' : 'after ' + fy(st.tYears);
  $$('#dIso .isochip').forEach(c => { const r = remain(st.tYears, +c.dataset.hl), em = $('em', c); c.style.opacity = st.tYears === 0 ? 1 : (.18 + .82 * r).toFixed(2); em.textContent = st.tYears === 0 ? em.dataset.t : `${em.dataset.t} · ${pct(r)} left`; });
}
function renderRoster(fam) {
  const rev = R(), host = $('#roster'); if (st.all) { host.innerHTML = ''; return; }
  const list = rev.reactors.filter(r => r.family === fam);
  host.innerHTML = `<details class="card roster"><summary>${list.length} ${esc(FAM_SHORT[fam].toLowerCase())} reactors on the ${esc(cinfo().name)} roster</summary><div class="tw"><table class="k"><thead><tr><th>Reactor</th><th>Status</th><th class="n">Burn-up (GWd/t)</th><th class="n">Isotopes</th><th class="n">Estimates</th></tr></thead><tbody>${list.map(r => `<tr class="go" tabindex="0" data-r="${esc(r.name)}"><td>${esc(r.name)}</td><td>${esc(r.status)}</td><td class="n">${r.burnup != null ? (r.burnup / 1000).toFixed(1) : '-'}</td><td class="n">${r.n_iso}</td><td class="n">${r.n_assumed}</td></tr>`).join('')}</tbody></table></div></details>`;
  $$('tr.go', host).forEach(tr => { tr.onclick = () => openReactor(tr.dataset.r); tr.onkeydown = e => e.key === 'Enter' && openReactor(tr.dataset.r); });
}

/* ------------------------------------------------------------------ safety charts */
function buildSafety() {
  const f = $('#safetyFilters'), g = $('#safetyGrid'); f.innerHTML = ''; g.innerHTML = '';
  const fc = {ctl: f}; f.insertAdjacentHTML('beforeend', '<span class="flabel">Show</span>'); chips(fc, 'cat', CATS, st.cat, k => { st.cat = k; redrawSafety(['ladder', 'decay']); });
  f.insertAdjacentHTML('beforeend', '<span class="flabel">Design</span><select id="famSel" aria-label="Reactor design"></select><span class="note" id="famNote"></span>');
  $('#famSel').onchange = e => { st.family = e.target.value || null; redrawSafety(); renderDesignsIso(); };
  const hz = chartCard(g, 'hazard', 'Half-life against radioactivity', 'One dot per main fission product in a tonne of used fuel. Right means longer-lived, up means more radioactive.', {zoom: true});
  const ld = chartCard(g, 'ladder', 'Half-life ladder', 'Every reviewed isotope, shortest to longest. Click a bar.');
  const dc = chartCard(g, 'decay', 'What is left after shutdown', 'Drag the slider, press play, or pick a moment. Bars show the share not yet decayed.');
  const dm = chartCard(g, 'dom', 'Who dominates when', 'Which isotopes carry the radioactivity at each time after fuel leaves the reactor.');
  const cl = chartCard(g, 'cool', 'Cooling of used fuel', 'One tonne of used fuel, isotope by isotope, over a million years. Click a legend entry to hide a line.', {wide: true, zoom: true});
  dc.ctl.innerHTML = `<label for="tsl2">Time after shutdown</label><input id="tsl2" type="range" min="0" max="100" value="${yearsToSlider(st.tYears)}"><b id="tlab2" class="tl"></b><button class="chip" id="play" aria-label="Play the decay over time">&#9654; Play</button>
    <div class="chips" id="presets">${[['1 day', 1 / 365.25], ['3 months', .25], ['30 years', 30], ['300 years', 300], ['10,000 years', 1e4], ['1 million years', 1e6]].map(([l, y]) => `<button class="chip" data-y="${y}">${l}</button>`).join('')}</div>`;
  $('#tsl2').oninput = () => { st.tYears = sliderYears($('#tsl2').value); updateDecay(); applyTime(); };
  $$('#presets .chip').forEach(b => b.onclick = () => { st.tYears = +b.dataset.y; $('#tsl2').value = yearsToSlider(st.tYears); updateDecay(); applyTime(); });
  let timer = null; $('#play').onclick = () => {
    if (timer) { clearInterval(timer); timer = null; $('#play').innerHTML = '&#9654; Play'; return; }
    let v = 0; $('#play').innerHTML = '&#10074;&#10074; Pause';
    timer = setInterval(() => { v += 1; if (v > 100) { clearInterval(timer); timer = null; $('#play').innerHTML = '&#9654; Play'; return; } $('#tsl2').value = v; st.tYears = sliderYears(v); updateDecay(); applyTime(); }, 90);
  };
  hz.ex.innerHTML = '<p>Short-lived isotopes (left) are intense but fade within weeks, so they matter while a reactor runs and in the first days of an accident. Long-lived isotopes (right) are weak per second but never really go away, so they matter for waste. The two goals pull against each other, which is why a single "safe isotope" does not exist.</p>';
  ld.ex.innerHTML = '<p><b>Hours to weeks:</b> operating and accident hazards, like Xe-135 and I-131. <b>Years to a century:</b> how long used fuel is guarded (Sr-90, Cs-137). <b>Millennia and beyond:</b> a repository question (Pu-239, Tc-99, I-129).</p>';
  dc.ex.innerHTML = '<p>After a day, Xe-135 is gone. After about three months, I-131 is below 0.1%, the end of the thyroid-dose window. After 300 years Cs-137 and Sr-90 are below 0.1%, which is why used fuel is guarded for centuries. After 100,000 years only plutonium-class actinides, Tc-99 and I-129 remain near full strength.</p>';
  dm.ex.innerHTML = '<p>The hazard is handed from one isotope to the next in order of half-life. This is the same reason a reactor’s power is easiest to change in the first weeks of a fuel cycle, when the short-lived poisons are in balance, and hardest right after a power cut, when Xe-135 builds up.</p>';
  cl.ex.innerHTML = '<p>Steep lines are short half-lives. The dark total line flattens where Sr-90 and Cs-137 take over and drops again about 300 years later. Whatever remains after that is the long-lived waste.</p>';
  fillFam();
}
function fillFam() {
  const fams = Object.keys(R().families), sel = $('#famSel'); if (!sel) return;
  sel.innerHTML = `<option value="">All designs</option>` + fams.map(f => `<option value="${f}"${st.family === f ? ' selected' : ''}>${esc(FAMILY_NAME[f] || f)} (${R().families[f]})</option>`).join('');
  $('#famNote').textContent = famLine();
}
function redrawSafety(only) {
  const all = ['hazard', 'ladder', 'decay', 'dom', 'cool'], ids = only || all; fillFam();
  const fn = {hazard: drawHazard, ladder: drawLadder, decay: drawDecay, dom: drawDom, cool: drawCool};
  ids.forEach(i => charts[i] && fn[i](charts[i]));
}
const zoneDefs = [[1e-5, 30 / 365.25, 'Accident hazard'], [30 / 365.25, 100, 'Waste guarding'], [100, 1e9, 'Repository']];
function drawHazard(c) {
  const pt = tonne(), iso = modelIso(), cn = cinfo(); c.sub.textContent = `${cn.name}: modelled fission products at discharge. Drag to zoom, press Shift and drag to pan.`;
  const pts = iso.map(i => ({x: hlOf(i.name), y: pt[i.name], n: i.name})), ys = pts.map(p => p.y);
  const ymin = Math.pow(10, Math.floor(Math.log10(Math.min(...ys))) - 1), ymax = Math.pow(10, Math.ceil(Math.log10(Math.max(...ys))) + 1);
  mk(c, {type: 'scatter', data: {datasets: [{data: pts, pointRadius: 8, pointHoverRadius: 12, pointHitRadius: 14, backgroundColor: pts.map(p => BC[bandIdx(p.x)]), borderColor: cn.ink, borderWidth: 1.5}]},
    options: {onClick: (e, els) => els.length && openIsotope(pts[els[0].index].n), onHover: pointer, layout: {padding: {right: 24, top: 4}},
      scales: {x: {type: 'logarithmic', min: 1e-4, max: 1e8, title: {display: true, text: 'Half-life (log scale)'}, ticks: logTicks(v => fyShort(v))}, y: {type: 'logarithmic', min: ymin, max: ymax, title: {display: true, text: 'Radioactivity at discharge (Bq per tonne)'}, ticks: logTicks(v => '10^' + Math.round(Math.log10(v)))}},
      plugins: {legend: {display: false}, zoom: zoomOpts(), tooltip: {callbacks: {title: i => i[0].raw.n, label: i => [`Half-life ${fy(i.raw.x)}`, `${sci(i.raw.y)} Bq per tonne`, `About 0.1% left after ${fy(i.raw.x * 10)}`]}}}},
    plugins: [{id: 'zones', beforeDatasetsDraw(ch) {
      const {ctx, chartArea: a, scales: {x}} = ch; ctx.save(); const shade = [.07, .12, .18];
      zoneDefs.forEach(([x0, x1, lab], k) => { const l = Math.max(a.left, x.getPixelForValue(x0)), r = Math.min(a.right, x.getPixelForValue(x1)); if (r <= l) return; ctx.globalAlpha = shade[k]; ctx.fillStyle = cn.col; ctx.fillRect(l, a.top, r - l, a.bottom - a.top); ctx.globalAlpha = 1; ctx.fillStyle = cn.ink; ctx.font = '600 11px Inter,system-ui'; ctx.textAlign = 'center'; ctx.fillText(lab, (l + r) / 2, a.top + 14); });
      ctx.restore(); }},
      {id: 'lbl', afterDatasetsDraw(ch) { const {ctx, chartArea: a} = ch; ctx.save(); ctx.font = '11px Inter,system-ui'; ctx.fillStyle = '#1d2733'; ch.getDatasetMeta(0).data.forEach((p, i) => { if (p.x > a.left && p.x < a.right && p.y > a.top && p.y < a.bottom) ctx.fillText(pts[i].n, p.x + 11, p.y + (i % 2 ? 15 : -8)); }); ctx.restore(); }}]});
}
function drawLadder(c) {
  const list = rows().slice().sort((a, b) => a.years - b.years); tall(c, list.length); c.sub.textContent = `${famLine()}.`;
  mk(c, {type: 'bar', data: {labels: list.map(i => i.name), datasets: [{label: 'Half-life (years)', data: list.map(i => i.years), backgroundColor: list.map(i => BC[bandIdx(i.years)]), borderRadius: 3, barPercentage: .82}]},
    options: {indexAxis: 'y', onClick: (e, els) => els.length && openIsotope(list[els[0].index].name), onHover: pointer,
      scales: {x: {type: 'logarithmic', min: 1e-8, max: 1e11, title: {display: true, text: 'Half-life (years, log scale)'}, ticks: logTicks(v => fyShort(v))}, y: {ticks: {autoSkip: false, font: {size: 11}}, grid: {display: false}}},
      plugins: {legend: {display: false}, tooltip: {callbacks: {title: i => i[0].label, label: i => { const r = list[i.dataIndex]; return [`Half-life: ${fy(r.years)}`, `${r.category}, ${r.band}`, `Carried by ${r.reactors} of ${r.n} reviewed reactors`]; }}}}},
    plugins: [{id: 'bandkey', afterDraw(ch) { const {ctx, chartArea: a} = ch; ctx.save(); ctx.font = '11px Inter,system-ui'; BANDS.forEach((b, k) => { const y = a.bottom - 8 - (4 - k) * 16; ctx.fillStyle = BC[k]; ctx.fillRect(a.right - 150, y - 9, 10, 10); ctx.fillStyle = '#33404d'; ctx.fillText(b, a.right - 135, y); }); ctx.restore(); }}]});
}
function drawDecay(c) {
  const list = rows().slice().sort((a, b) => a.years - b.years); c.list = list; tall(c, list.length);
  mk(c, {type: 'bar', data: {labels: list.map(i => i.name), datasets: [{label: '% still present', data: [], backgroundColor: list.map(i => BC[bandIdx(i.years)]), borderRadius: 3, barPercentage: .82}]},
    options: {indexAxis: 'y', onClick: (e, els) => els.length && openIsotope(list[els[0].index].name), onHover: pointer,
      scales: {x: {min: 0, max: 100, title: {display: true, text: '% of the isotope still present'}, ticks: {callback: v => v + '%'}}, y: {ticks: {autoSkip: false, font: {size: 11}}, grid: {display: false}}},
      plugins: {legend: {display: false}, tooltip: {callbacks: {label: i => { const r = list[i.dataIndex]; return [`${pct(remain(st.tYears, r.years))} left after ${st.tYears === 0 ? 'shutdown' : fy(st.tYears)}`, `Half-life ${fy(r.years)}`]; }}}}}});
  updateDecay();
}
function updateDecay() {
  const c = charts.decay; if (!c || !c.chart) return; $('#tlab2').textContent = st.tYears === 0 ? 'at shutdown' : 'after ' + fy(st.tYears);
  c.chart.data.datasets[0].data = c.list.map(i => remain(st.tYears, i.years) * 100); c.chart.update('none'); if (!c.tbl.hidden) fillTable(c);
  const left = c.list.filter(i => remain(st.tYears, i.years) >= .01).length; c.sub.textContent = `${left} of ${c.list.length} isotopes still above 1% ${st.tYears === 0 ? 'at shutdown' : 'after ' + fy(st.tYears)}.`;
}
function syncDecay() { const s = $('#tsl2'); if (s) { s.value = yearsToSlider(st.tYears); updateDecay(); } }
function drawDom(c) {
  const pt = tonne(), iso = modelIso().slice().reverse(), cn = cinfo(), cols = ramp(cn.col, iso.length);
  const T = [[0, 'discharge'], [1 / 365.25, '1 day'], [30 / 365.25, '1 month'], [1, '1 year'], [10, '10 years'], [100, '100 years'], [300, '300 years'], [1e3, '1,000 years'], [1e4, '10,000 years'], [1e6, '1 million']];
  const tot = T.map(([t]) => iso.reduce((a, i) => a + pt[i.name] * remain(t, hlOf(i.name)), 0));
  c.sub.textContent = `${cn.name}: share of total radioactivity of the ${iso.length} modelled fission products. Light = short-lived, dark = long-lived.`;
  mk(c, {type: 'bar', data: {labels: T.map(t => t[1]), datasets: iso.map((i, k) => ({label: i.name, backgroundColor: cols[k], borderColor: '#fff', borderWidth: 1, data: T.map(([t], j) => 100 * pt[i.name] * remain(t, hlOf(i.name)) / tot[j])}))},
    options: {interaction: {mode: 'nearest', intersect: true}, onHover: pointer, onClick: (e, els, ch) => els.length && openIsotope(ch.data.datasets[els[0].datasetIndex].label),
      scales: {x: {stacked: true, grid: {display: false}, ticks: {maxRotation: 45}}, y: {stacked: true, max: 100, title: {display: true, text: '% of total radioactivity'}, ticks: {callback: v => v + '%'}}},
      plugins: {legend: {position: 'bottom', labels: {font: {size: 11}}}, tooltip: {callbacks: {label: i => `${i.dataset.label}: ${i.parsed.y.toFixed(1)}%`}}}}});
}
function drawCool(c) {
  const pt = tonne(), iso = modelIso(), cn = cinfo(), cols = ramp(cn.col, iso.length), xs = []; for (let k = 0; k <= 120; k++) xs.push(Math.pow(10, -3 + 9 * k / 120));
  const ds = iso.map((i, k) => ({label: i.name, borderColor: cols[iso.length - 1 - k], backgroundColor: cols[iso.length - 1 - k], borderWidth: 2, pointRadius: 0, pointHitRadius: 8, data: xs.map(x => ({x, y: pt[i.name] * remain(x, hlOf(i.name))}))}));
  const sum = xs.map(x => ({x, y: iso.reduce((a, i) => a + pt[i.name] * remain(x, hlOf(i.name)), 0)}));
  ds.push({label: 'Total', borderColor: '#18212b', backgroundColor: '#18212b', borderWidth: 3.5, pointRadius: 0, pointHitRadius: 8, data: sum});
  c.sub.textContent = `${cn.name}: about ${sci(sum[0].y)} Bq per tonne when the fuel leaves the reactor. Dashed line: 300 years.`;
  mk(c, {type: 'line', data: {datasets: ds}, options: {parsing: false, interaction: {mode: 'nearest', intersect: false, axis: 'xy'}, onHover: pointer,
    onClick: (e, els, ch) => { if (els.length) { const d = ch.data.datasets[els[0].datasetIndex]; if (d.label !== 'Total') openIsotope(d.label); } },
    scales: {x: {type: 'logarithmic', min: 1e-3, max: 1e6, title: {display: true, text: 'Time after the fuel leaves the reactor'}, ticks: logTicks(v => fyShort(v))}, y: {type: 'logarithmic', min: 1e6, title: {display: true, text: 'Bq per tonne of fuel'}, ticks: logTicks(v => '10^' + Math.round(Math.log10(v)))}},
    plugins: {legend: {position: 'bottom', labels: {font: {size: 11}}}, zoom: zoomOpts(), tooltip: {callbacks: {title: i => i[0].dataset.label, label: i => [`${fy(i.parsed.x)} after discharge`, `${sci(i.parsed.y)} Bq per tonne`]}}}},
    plugins: [{id: 'ref', afterDraw(ch) { const {ctx, scales: {x}, chartArea: a} = ch, px = x.getPixelForValue(300); if (px < a.left || px > a.right) return; ctx.save(); ctx.setLineDash([4, 4]); ctx.strokeStyle = '#7b8693'; ctx.beginPath(); ctx.moveTo(px, a.top); ctx.lineTo(px, a.bottom); ctx.stroke(); ctx.restore(); }}]});
}
function renderDesignsIso() { if ($('#dIso')) renderDesigns(); }

function syncAtlasCountry() {
  const frame = $('#design3d');
  if (atlasFrameReady && frame.contentWindow) frame.contentWindow.postMessage({country: st.code}, location.origin);
}
function setDesignMode(mode) {
  const is3d = mode === '3d', frame = $('#design3d');
  $('#design2d').hidden = is3d;
  frame.hidden = !is3d;
  $$('#designModes button').forEach(button => button.setAttribute('aria-pressed', button.dataset.mode === mode));
  if (!is3d) return;
  if (!atlasFrameReady && !frame.dataset.loaded) {
    frame.dataset.loaded = 'true';
    frame.onload = () => { atlasFrameReady = true; syncAtlasCountry(); };
    frame.src = `/atlas?embed=1&country=${encodeURIComponent(st.code)}&mode=3d`;
  } else {
    syncAtlasCountry();
  }
}

/* ------------------------------------------------------------------ comparison charts */
const METRICS = {
  capacity_gw: ['Net capacity (GW)', v => v], reactors_operating: ['Operating reactors', v => v], avg_reactor_age_yrs: ['Mean reactor age (years)', v => v],
  lifetime_twh: ['Lifetime generation (TWh)', v => v], implied_load_factor: ['Lifetime load factor (%)', v => v * 100], design_median_burnup_mwd_t: ['Median design burn-up (GWd/t)', v => v / 1000]
};
const ring = (c, sel) => sel ? '#18212b' : 'transparent';
function buildCompare() {
  const g = $('#compareGrid'); g.innerHTML = '';
  const fl = chartCard(g, 'fleet', 'Fleet profile', 'The five fleets on one measure. Pick the measure; click a bar to switch country.');
  const ag = chartCard(g, 'age', 'Fleet age against load factor', 'Each dot is a country. Output relative to maximum, against how long the fleet has run.');
  const inv = chartCard(g, 'inv', 'How much of one isotope each fleet holds', 'Modelled inventory for one isotope across the five fleets.');
  const mix = chartCard(g, 'mix', 'Reactor design mix', 'Reviewed reactors by design, one bar per country. Shades within a country run from light-water (lightest) to the rarer designs.');
  const cmp = chartCard(g, 'cmp', 'Which isotopes two countries share', 'Share of reviewed reactors carrying each isotope, for the selected country and one other.', {wide: true});
  fl.ctl.innerHTML = `<label>Measure <select id="metSel">${Object.entries(METRICS).map(([k, m]) => `<option value="${k}">${m[0]}</option>`).join('')}</select></label>`;
  $('#metSel').onchange = e => { st.metric = e.target.value; drawFleet(fl); };
  inv.ctl.innerHTML = `<label>Isotope <select id="invSel">${modelIso().map(i => `<option>${esc(i.name)}</option>`).join('')}</select></label><label>View <select id="invView"><option value="fleet_accumulated">Accumulated by the fleet</option><option value="fleet_in_core">In operating cores today</option></select></label>`;
  $('#invSel').value = st.invIso; $('#invSel').onchange = e => { st.invIso = e.target.value; drawInv(inv); }; $('#invView').onchange = e => { st.invView = e.target.value; drawInv(inv); };
  cmp.ctl.innerHTML = `<label>Compare with <select id="cmpSel"></select></label><label class="check"><input type="checkbox" id="cmpLwr"> Light-water designs only</label>`;
  $('#cmpSel').onchange = e => { st.cmp = e.target.value; drawCmp(cmp); }; $('#cmpLwr').onchange = e => { st.cmpLwr = e.target.checked; drawCmp(cmp); };
  fl.ex.innerHTML = '<p>More lifetime generation means more fissions and so more of every isotope. Older fleets have had longer to build up the long-lived ones (Cs-137, Sr-90, plutonium), while the short-lived ones (I-131, Xe-135) depend on current power, not age. A fleet’s size and age are not a measure of how safely it is run.</p>';
  ag.ex.innerHTML = '<p>Load factor is output as a share of the maximum possible. A fleet that is asked to vary its output runs below the maximum, and every power change moves its short-lived poisons (see "Why half-life affects safety"). France, which says it adjusts its output to the grid (EDF counts 31 TWh of modulation in 2024), has the lowest value here; that fits, but five countries cannot prove it.</p>';
  inv.ex.innerHTML = '<p>Amount and half-life together set the hazard. Short-lived isotopes have huge activity inside a running core but vanish in weeks. Long-lived isotopes give little radiation per kilogram yet pile up in storage.</p>';
  mix.ex.innerHTML = '<p>Design sets which isotopes appear: graphite designs add carbon-14, heavy-water designs add tritium, sodium-cooled designs add sodium-22. Light-water reactors dominate every fleet, so the isotope lists are similar between countries.</p>';
  cmp.ex.innerHTML = '<p>Bars show how many reviewed reactors list each isotope, not how much of it there is. Isotopes that appear for only one country come from designs only that country operates.</p>';
}
function drawFleet(c) {
  const [lab, f] = METRICS[st.metric], data = COUNTRIES.map(x => { const v = core(x)[st.metric]; return v == null ? null : f(v); }), order = COUNTRIES.map((x, i) => i).sort((a, b) => (data[b] ?? -1) - (data[a] ?? -1)); $('#metSel').value = st.metric;
  c.sub.textContent = `${cinfo().name} is outlined. Operating fleet, IAEA PRIS figures.`;
  mk(c, {type: 'bar', data: {labels: order.map(i => COUNTRIES[i].name), datasets: [{label: lab, data: order.map(i => data[i]), borderRadius: 5, backgroundColor: order.map(i => COUNTRIES[i].col), borderColor: order.map(i => ring(0, COUNTRIES[i].code === st.code)), borderWidth: 3, maxBarThickness: 64}]},
    options: {onHover: pointer, onClick: (e, els) => els.length && selectCountry(COUNTRIES[order[els[0].index]].code), scales: {y: {beginAtZero: true, title: {display: true, text: lab}}, x: {grid: {display: false}}}, plugins: {legend: {display: false}, tooltip: {callbacks: {label: i => `${lab}: ${num(i.parsed.y, 2)}`}}}}});
}
function drawAge(c) {
  c.sub.textContent = 'Implied load factor = lifetime output divided by what the fleet would make at full power for its mean age.';
  mk(c, {type: 'scatter', data: {datasets: COUNTRIES.map(x => { const r = core(x), sel = x.code === st.code; return {label: x.name, data: [{x: r.avg_reactor_age_yrs, y: r.implied_load_factor * 100}], backgroundColor: x.col, borderColor: sel ? '#18212b' : '#ffffff', borderWidth: sel ? 3 : 2, pointRadius: sel ? 13 : 10, pointHoverRadius: 14, pointHitRadius: 18}; })},
    options: {onHover: pointer, onClick: (e, els) => els.length && selectCountry(COUNTRIES[els[0].datasetIndex].code), layout: {padding: {right: 40}}, scales: {x: {title: {display: true, text: 'Mean reactor age (years)'}, min: 0, max: 50}, y: {title: {display: true, text: 'Implied lifetime load factor (%)'}, min: 55, max: 85}},
      plugins: {legend: {position: 'bottom'}, tooltip: {callbacks: {label: i => `${i.dataset.label}: age ${i.parsed.x.toFixed(1)} y, load factor ${i.parsed.y.toFixed(0)}%`}}}},
    plugins: [{id: 'lbl', afterDatasetsDraw(ch) { const {ctx} = ch; ctx.save(); ctx.font = '600 12px Inter,system-ui'; ch.data.datasets.forEach((d, i) => { const p = ch.getDatasetMeta(i).data[0]; if (!p || ch.getDatasetMeta(i).hidden) return; ctx.fillStyle = COUNTRIES[i].ink; ctx.fillText(d.label, p.x + 16, p.y + 4); }); ctx.restore(); }}]});
}
function drawInv(c) {
  const rws = M.fleet.filter(r => r.view === st.invView && r.name === st.invIso), unit = 'Bq', hl = hlOf(st.invIso);
  const order = COUNTRIES.map((x, i) => i).sort((a, b) => (rws.find(r => r.country === COUNTRIES[b].full)?.activity_bq ?? 0) - (rws.find(r => r.country === COUNTRIES[a].full)?.activity_bq ?? 0));
  $('#invSel').value = st.invIso; $('#invView').value = st.invView;
  c.sub.textContent = `${st.invIso} has a half-life of ${fy(hl)}. ${st.invView === 'fleet_accumulated' ? (hl < 1 ? 'Short-lived: this is an equilibrium amount, not a stockpile.' : 'Accumulated total is an upper bound; nothing is removed.') : 'Average amount in operating cores today.'}`;
  mk(c, {type: 'bar', data: {labels: order.map(i => COUNTRIES[i].name), datasets: [{label: st.invIso + ' (Bq)', data: order.map(i => rws.find(r => r.country === COUNTRIES[i].full)?.activity_bq ?? null), backgroundColor: order.map(i => COUNTRIES[i].col), borderColor: order.map(i => ring(0, COUNTRIES[i].code === st.code)), borderWidth: 3, borderRadius: 5, maxBarThickness: 64}]},
    options: {onHover: pointer, onClick: (e, els) => els.length && selectCountry(COUNTRIES[order[els[0].index]].code), scales: {y: {type: 'logarithmic', title: {display: true, text: unit + ' (log scale)'}, ticks: logTicks(v => '10^' + Math.round(Math.log10(v)))}, x: {grid: {display: false}}}, plugins: {legend: {display: false}, tooltip: {callbacks: {label: i => `${sci(i.parsed.y)} ${unit}`}}}}});
}
function drawMix(c) {
  const fams = FAM_ORDER.filter(f => COUNTRIES.some(x => REV[x.code].families[f])), order = COUNTRIES;
  c.sub.textContent = 'Share of each country’s reviewed reactors. Numbers inside bars are reactors.';
  mk(c, {type: 'bar', data: {labels: order.map(x => x.name), datasets: fams.map((f, k) => ({label: FAM_SHORT[f], family: f, backgroundColor: order.map(x => ramp(x.col, Math.max(fams.length, 2))[k]), borderColor: '#fff', borderWidth: 1.5, data: order.map(x => 100 * (REV[x.code].families[f] || 0) / REV[x.code].reactors_reviewed), n: order.map(x => REV[x.code].families[f] || 0)}))},
    options: {indexAxis: 'y', onHover: pointer, onClick: (e, els) => els.length && selectCountry(order[els[0].index].code), scales: {x: {stacked: true, max: 100, ticks: {callback: v => v + '%'}, title: {display: true, text: '% of reviewed reactors'}}, y: {stacked: true, grid: {display: false}}},
      plugins: {legend: {display: false}, tooltip: {callbacks: {label: i => `${i.dataset.label}: ${i.dataset.n[i.dataIndex]} reactors (${i.parsed.x.toFixed(0)}%)`}}}},
    plugins: [{id: 'inner', afterDatasetsDraw(ch) { const {ctx} = ch; ctx.save(); ctx.font = '600 11px Inter,system-ui'; ctx.textAlign = 'center'; ch.data.datasets.forEach((d, i) => ch.getDatasetMeta(i).data.forEach((b, j) => { const w = Math.abs(b.base - b.x); if (w > 46) { ctx.fillStyle = d.family === 'LWR' ? '#1a2430' : (i > 1 ? '#fff' : '#1a2430'); ctx.fillText(FAM_SHORT[d.family] + ' ' + d.n[j], (b.x + b.base) / 2, b.y + 4); } else if (w > 18) { ctx.fillStyle = '#1a2430'; ctx.fillText(d.n[j], (b.x + b.base) / 2, b.y + 4); } })); ctx.restore(); }}]});
}
function drawCmp(c) {
  const me = cinfo(); if (!st.cmp || st.cmp === st.code) st.cmp = st.code === 'US' ? 'RU' : 'US';
  const ot = byCode(st.cmp), fam = st.cmpLwr ? 'LWR' : null; $('#cmpSel').innerHTML = COUNTRIES.filter(x => x.code !== st.code).map(x => `<option value="${x.code}"${x.code === st.cmp ? ' selected' : ''}>${x.name}</option>`).join(''); $('#cmpLwr').checked = st.cmpLwr;
  const A = rowsFor(st.code, fam), B = rowsFor(st.cmp, fam), ya = Object.fromEntries(A.map(x => [x.name, x])), yb = Object.fromEntries(B.map(x => [x.name, x]));
  const names = [...new Set([...A, ...B].map(x => x.name))].sort((a, b) => isoMeta(b).years - isoMeta(a).years); tall(c, names.length, 26, 80);
  c.sub.textContent = `${me.name}: ${A.length} isotopes. ${ot.name}: ${B.length} isotopes. ${names.filter(n => ya[n] && yb[n]).length} shared.`;
  mk(c, {type: 'bar', data: {labels: names, datasets: [{label: me.name, data: names.map(n => ya[n] ? ya[n].share * 100 : 0), backgroundColor: me.col}, {label: ot.name, data: names.map(n => yb[n] ? yb[n].share * 100 : 0), backgroundColor: ot.col}]},
    options: {indexAxis: 'y', onClick: (e, els) => els.length && openIsotope(names[els[0].index]), onHover: pointer, interaction: {mode: 'nearest', axis: 'y', intersect: false},
      scales: {x: {min: 0, max: 100, title: {display: true, text: '% of reviewed reactors carrying the isotope'}, ticks: {callback: v => v + '%'}}, y: {ticks: {autoSkip: false, font: {size: 11}}, grid: {display: false}}},
      plugins: {legend: {position: 'top'}, tooltip: {callbacks: {label: i => { const r = (i.datasetIndex ? yb : ya)[names[i.dataIndex]]; return `${i.dataset.label}: ${r ? `${r.reactors} of ${r.n} reactors (${(r.share * 100).toFixed(0)}%)` : 'not listed'}`; }}}}}});
}
function redrawCompare() { const f = {fleet: drawFleet, age: drawAge, inv: drawInv, mix: drawMix, cmp: drawCmp}; Object.keys(f).forEach(k => charts[k] && f[k](charts[k])); }

/* ------------------------------------------------------------------ selection + wiring */
function theme() {
  const c = cinfo(), r = document.documentElement.style; r.setProperty('--c', c.col); r.setProperty('--c-ink', c.ink); r.setProperty('--c-soft', c.soft);
  BC = ramp(c.col, 5); document.title = `${c.name} - Nuclear Insight`;
  $$('#countryNav a').forEach(a => a.setAttribute('aria-current', a.dataset.code === st.code));
}
async function selectCountry(code, push = true) {
  const c = byCode(code); if (!c) return;
  const first = !st.code; st.code = code; st.family = null; st.all = false; if (st.cmp === code) st.cmp = null;
  theme(); if (push) history.replaceState(null, '', '#' + code + (location.hash.includes('/') ? '' : ''));
  renderHero(); if (first) { buildSafety(); buildCompare(); } else fillFam();
  redrawSafety(); redrawCompare(); renderDesigns(); syncAtlasCountry(); X.onCountry && X.onCountry();
}
Object.assign(X, {selectCountry});
function openIsoFromText(txt) { const n = normName(txt); if (!n) return false; const hit = allIsoNames().find(x => normName(x) === n); if (hit) { openIsotope(hit); return true; } return false; }
function wireMenus() {
  const close = () => $$('.dd').forEach(d => { d.classList.remove('open'); $('.dd-btn', d).setAttribute('aria-expanded', 'false'); });
  $$('.dd-btn').forEach(b => b.onclick = e => { e.stopPropagation(); const d = b.parentElement, was = d.classList.contains('open'); close(); if (!was) { d.classList.add('open'); b.setAttribute('aria-expanded', 'true'); } });
  document.addEventListener('click', close); $$('.dd-menu a').forEach(a => a.addEventListener('click', close));
  addEventListener('keydown', e => { if (e.key === 'Escape') { close(); closeDrawer(); } });
  $('#drawerClose').onclick = closeDrawer; $('#scrim').onclick = closeDrawer;
}
function wireDesignModes() {
  $$('#designModes button').forEach(button => button.onclick = () => setDesignMode(button.dataset.mode));
}
async function init() {
  chartDefaults(); wireMenus(); wireDesignModes();
  $('#countryNav').innerHTML = COUNTRIES.map(c => `<a href="#${c.code}" data-code="${c.code}" style="--c:${c.col};--ci:${c.ink}"><i></i>${c.name}</a>`).join('');
  $$('#countryNav a').forEach(a => a.onclick = e => { e.preventDefault(); selectCountry(a.dataset.code); });
  $('#bar').onsubmit = e => { e.preventDefault(); const v = $('#isoInput').value; if (openIsoFromText(v)) $('#isoInput').value = ''; else if (X.pickNuclide && v.trim()) X.pickNuclide(v.trim(), true); };
  [S, M, REV] = await Promise.all([get('/api/summary'), get('/api/model'), get('/api/reviewed')]);
  $('#isoList').innerHTML = allIsoNames().sort().map(n => `<option value="${n}">`).join('');
  const h = location.hash.slice(1).toUpperCase().slice(0, 2);
  await selectCountry(byCode(h) ? h : 'US', false);
  addEventListener('hashchange', () => { const x = location.hash.slice(1).toUpperCase(); if (byCode(x) && x !== st.code) selectCountry(x, false); });
  X.ready = true; document.dispatchEvent(new Event('ni-ready'));
}
init().catch(err => { $('#hero').innerHTML = `<div class="load-error">Could not load the data: ${esc(err.message)}. Is the Flask server running?</div>`; console.error(err); });
})();
