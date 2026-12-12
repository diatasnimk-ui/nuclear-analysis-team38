/* Report page: interactive link explorer (cycle diagram + scatter), fleet, persistence, decay heat, xenon and burn-up graphs. */
(function () {
'use strict';
const D = window.REPORT || {}, $ = (s, r = document) => r.querySelector(s), esc = s => String(s).replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));
const COL = {USA: '#0072B2', France: '#CC79A7', China: '#D55E00', Russia: '#009E73', 'S. Korea': '#E69F00', Korea: '#E69F00'};
const INK = '#18212b', MUT = '#5c6773', GRID = '#eceff3';
if (window.Chart) { Chart.defaults.font.family = 'Inter, "Segoe UI", system-ui, sans-serif'; Chart.defaults.color = MUT; Chart.defaults.maintainAspectRatio = false; }
const sci = v => { if (v === 0) return '0'; const e = Math.floor(Math.log10(Math.abs(v))); return Math.abs(e) < 4 ? (+v.toPrecision(3)).toLocaleString('en-GB') : (v / 10 ** e).toFixed(1) + '×10^' + e; };
const fmt = v => Math.abs(v) >= 1e5 || (v !== 0 && Math.abs(v) < .01) ? sci(v) : (+v.toPrecision(4)).toLocaleString('en-GB');
const make = (id, cfg) => { const el = document.getElementById(id); if (!el) return null; if (el._c) el._c.destroy(); return el._c = new Chart(el, cfg); };

/* ---------------- link explorer: dropdown + cycle diagram + scatter */
function links() {
  const L = D.links; if (!L || !$('#lkSel')) return;
  const P = L.pairs, byId = Object.fromEntries(P.map(p => [p.id, p]));
  const order = ['T', 'B', 'I', 'P', 'A'], pos = {}; const cx = 250, cy = 205, R = 150;
  order.forEach((k, i) => { const a = -Math.PI / 2 + i * 2 * Math.PI / 5; pos[k] = [cx + R * Math.cos(a), cy + R * Math.sin(a)]; });
  const rcol = r => r > .3 ? '#0a7a55' : r < -.3 ? '#c2570c' : '#8a95a1';
  const reading = p => p.note ? 'Built-in effect: ' + p.note.replace(/^built-in: /, '') + '.' : (Math.abs(p.rho) < .5 ? 'No clear pattern across the five countries.' : (p.rho > 0 ? 'The countries that rank higher on one tend to rank higher on the other, but with five countries this could be chance (p ' + p.p.toFixed(2) + ').' : 'The countries that rank higher on one tend to rank lower on the other, but with five countries this could be chance (p ' + p.p.toFixed(2) + ').'));
  $('#lkSel').innerHTML = '<optgroup label="Around the cycle">' + P.filter(p => p.kind === 'cycle').map(p => `<option value="${p.id}">${esc(p.xl)} → ${esc(p.yl)}</option>`).join('') + '</optgroup><optgroup label="Direct links">' + P.filter(p => p.kind === 'direct').map(p => `<option value="${p.id}">${esc(p.xl)} → ${esc(p.yl)}</option>`).join('') + '</optgroup>';
  let cur = 'BI';
  function diagram() {
    let s = `<svg viewBox="0 0 500 420" role="img" aria-label="Cycle: reactor technology, burn-up, isotope inventory, power production, fleet age, and back to technology. Line colour shows how the countries rank together."><defs><marker id="ah" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="11" markerHeight="11" markerUnits="userSpaceOnUse" orient="auto"><path d="M0 0L10 5L0 10z" fill="context-stroke"/></marker></defs>`;
    const edge = (p, curved) => {
      const [x1, y1] = pos[p.a], [x2, y2] = pos[p.b], sel = p.id === cur, c = rcol(p.rho), w = 2 + 6 * Math.abs(p.rho);
      const dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy), ux = dx / len, uy = dy / len, off = 46, a = [x1 + ux * off, y1 + uy * off], b = [x2 - ux * (off + 4), y2 - uy * (off + 4)];
      const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
      let d = `M${a[0]} ${a[1]} L${b[0]} ${b[1]}`, lx = mx, ly = my;
      if (curved) { const nx = -uy, ny = ux, k = 26, qx = mx + nx * k, qy = my + ny * k; d = `M${a[0]} ${a[1]} Q${qx} ${qy} ${b[0]} ${b[1]}`; lx = (a[0] + 2 * qx + b[0]) / 4; ly = (a[1] + 2 * qy + b[1]) / 4; }
      return `<g class="ed" data-id="${p.id}" tabindex="0" style="cursor:pointer" opacity="${sel ? 1 : .55}"><path d="${d}" fill="none" stroke="transparent" stroke-width="18"/><path d="${d}" fill="none" stroke="${c}" stroke-width="${sel ? w + 2 : w}" ${p.note ? 'stroke-dasharray="2 8" stroke-linecap="round"' : ''} marker-end="url(#ah)"/><g><rect x="${lx - 26}" y="${ly - 10}" width="52" height="20" rx="10" fill="#fff" stroke="${sel ? INK : c}" stroke-width="${sel ? 2 : 1}"/><text x="${lx}" y="${ly + 4}" text-anchor="middle" font-size="11.5" font-weight="700" fill="${INK}">ρ ${p.rho >= 0 ? '+' : ''}${p.rho.toFixed(2)}</text></g></g>`;
    };
    P.filter(p => p.kind === 'direct').forEach(p => s += edge(p, false));
    P.filter(p => p.kind === 'cycle').forEach(p => s += edge(p, true));
    const sel = byId[cur];
    order.forEach(k => { const [x, y] = pos[k], on = sel && (sel.a === k || sel.b === k); s += `<g><circle cx="${x}" cy="${y}" r="44" fill="${on ? '#e4f0f8' : '#fff'}" stroke="${on ? '#0072B2' : '#c9d1da'}" stroke-width="${on ? 3 : 1.5}"/><text text-anchor="middle" font-size="12.5" font-weight="700" fill="${INK}">${L.nodes[k].split(' ').map((w, i, a) => `<tspan x="${x}" y="${y + (i - (a.length - 1) / 2) * 15 + 4}">${esc(w)}</tspan>`).join('')}</text></g>`; });
    s += '</svg>';
    $('#lkDia').innerHTML = s;
    document.querySelectorAll('#lkDia .ed').forEach(g => { g.onclick = () => pick(g.dataset.id); g.onkeydown = e => { if (e.key === 'Enter') pick(g.dataset.id); }; });
  }
  function scatter() {
    const p = byId[cur], xs = p.pts.map(q => q.x), ys = p.pts.map(q => q.y), n = xs.length, mx = xs.reduce((a, b) => a + b) / n, my = ys.reduce((a, b) => a + b) / n;
    const sxx = xs.reduce((a, x) => a + (x - mx) ** 2, 0), sxy = xs.reduce((a, x, i) => a + (x - mx) * (ys[i] - my), 0), m = sxx ? sxy / sxx : 0, b0 = my - m * mx;
    const lo = Math.min(...xs), hi = Math.max(...xs), pad = (hi - lo) * .08;
    make('lkChart', {type: 'scatter', data: {datasets: [
      {label: 'Trend', type: 'line', data: [{x: lo - pad, y: m * (lo - pad) + b0}, {x: hi + pad, y: m * (hi + pad) + b0}], borderColor: '#8a95a1', borderDash: [6, 5], borderWidth: 2, pointRadius: 0},
      {label: 'Countries', data: p.pts.map(q => ({x: q.x, y: q.y, c: q.c})), backgroundColor: p.pts.map(q => COL[q.c] || '#5c6773'), pointRadius: 9, pointHoverRadius: 12}]},
      options: {animation: false, scales: {x: {title: {display: true, text: p.xl + ' (' + p.xu + ')'}, grid: {color: GRID}, ticks: {callback: v => fmt(v)}}, y: {title: {display: true, text: p.yl + ' (' + p.yu + ')'}, grid: {color: GRID}, ticks: {callback: v => fmt(v)}}},
        plugins: {legend: {display: false}, tooltip: {filter: i => i.datasetIndex === 1, callbacks: {title: i => i[0].raw.c, label: i => [p.xl + ': ' + fmt(i.raw.x), p.yl + ': ' + fmt(i.raw.y)]}}}},
      plugins: [{id: 'lab', afterDatasetsDraw(ch) { const {ctx} = ch; ctx.save(); ctx.font = '600 12px Inter, sans-serif'; ctx.fillStyle = INK; ch.getDatasetMeta(1).data.forEach((pt, i) => ctx.fillText(p.pts[i].c, pt.x + 12, pt.y - 10)); ctx.restore(); }}]});
    $('#lkStats').innerHTML = `<div><b>ρ ${p.rho >= 0 ? '+' : ''}${p.rho.toFixed(2)}</b><span>rank agreement (−1 to +1)</span></div><div><b>p ${p.p.toFixed(3)}</b><span>exact chance of a ranking this strong</span></div><div><b>${p.loo[0] >= 0 ? '+' : ''}${p.loo[0].toFixed(1)} to ${p.loo[1] >= 0 ? '+' : ''}${p.loo[1].toFixed(1)}</b><span>ρ when any one country is left out</span></div>`;
    $('#lkRead').innerHTML = `<b>${esc(p.xl)} → ${esc(p.yl)}.</b> ${esc(reading(p))}`;
  }
  function pick(id) { cur = id; $('#lkSel').value = id; diagram(); scatter(); }
  $('#lkSel').onchange = e => pick(e.target.value);
  pick(cur);
}

/* ---------------- fleets */
function fleets() {
  const F = D.fleet; if (!F || !$('#flSel')) return;
  const M = {reactors: ['Operating reactors', 'reactors'], gw: ['Net capacity', 'GW'], age: ['Mean reactor age', 'years'], lf: ['Implied load factor', '%'], twh: ['Lifetime output', 'TWh'], per_gw: ['Lifetime output per GW', 'TWh per GW'], burnup: ['Median design burn-up', 'GWd/t']};
  $('#flSel').innerHTML = Object.entries(M).map(([k, v]) => `<option value="${k}">${v[0]}</option>`).join('');
  const draw = () => { const k = $('#flSel').value, d = [...F].sort((a, b) => b[k] - a[k]);
    make('flChart', {type: 'bar', data: {labels: d.map(x => x.c), datasets: [{data: d.map(x => x[k]), backgroundColor: d.map(x => COL[x.c] || '#5c6773'), borderRadius: 5}]},
      options: {indexAxis: 'y', plugins: {legend: {display: false}, tooltip: {callbacks: {label: i => fmt(i.parsed.x) + ' ' + M[k][1]}}}, scales: {x: {title: {display: true, text: M[k][0] + ' (' + M[k][1] + ')'}, grid: {color: GRID}, beginAtZero: true}, y: {grid: {display: false}}}}}); };
  $('#flSel').onchange = draw; draw();
}

/* ---------------- isotope persistence + decay heat */
const ISO = [['Xe-135', 9.14 / 8766, '#9bc6e4'], ['I-131', 8.02 / 365.25, '#56B4E9'], ['Kr-85', 10.76, '#009E73'], ['Sr-90', 28.9, '#E69F00'], ['Cs-137', 30.17, '#D55E00'], ['Pu-239', 24110, '#CC79A7'], ['Tc-99', 211100, '#7a4a9e'], ['I-129', 1.57e7, '#18212b']];
function persistence() {
  if (!$('#psChart')) return;
  $('#psPick').innerHTML = ISO.map(([n, , c], i) => `<label class="chip pk" style="--k:${c}"><input type="checkbox" value="${i}" ${[0, 1, 4, 5].includes(i) ? 'checked' : ''}> <i style="background:${c}"></i>${n}</label>`).join('');
  const draw = () => { const on = [...document.querySelectorAll('#psPick input:checked')].map(i => +i.value), xs = Array.from({length: 121}, (_, k) => 10 ** (-4 + k * .1));
    make('psChart', {type: 'line', data: {datasets: on.map(i => ({label: ISO[i][0], data: xs.map(t => ({x: t, y: 100 * 2 ** (-t / ISO[i][1])})), borderColor: ISO[i][2], backgroundColor: ISO[i][2], borderWidth: 3, pointRadius: 0}))},
      options: {parsing: false, animation: false, interaction: {mode: 'nearest', axis: 'x', intersect: false}, scales: {x: {type: 'logarithmic', min: 1e-4, max: 1e8, title: {display: true, text: 'Years after the reactor stops (log scale)'}, grid: {color: GRID}, ticks: {callback: v => [1e-4, 1e-2, 1, 1e2, 1e4, 1e6, 1e8].includes(v) ? (v < 1 ? v : v.toLocaleString('en-GB')) : ''}}, y: {min: 0, max: 100, title: {display: true, text: '% of the isotope left'}, grid: {color: GRID}}},
        plugins: {legend: {position: 'bottom'}, tooltip: {callbacks: {title: i => 'After ' + fmt(i[0].parsed.x) + ' years', label: i => i.dataset.label + ': ' + i.parsed.y.toFixed(1) + '% left'}}}}}); };
  document.querySelectorAll('#psPick input').forEach(i => i.onchange = draw); draw();
}
function heat() {
  if (!$('#dhChart')) return;
  const draw = () => { const T = +$('#dhSel').value * 3.156e7, ts = Array.from({length: 100}, (_, k) => 10 ** (k * .075)), f = t => 100 * 0.066 * (t ** -.2 - (t + T) ** -.2);
    make('dhChart', {type: 'line', data: {datasets: [{label: 'Decay heat', data: ts.map(t => ({x: t, y: f(t)})), borderColor: '#D55E00', backgroundColor: '#D55E0022', fill: true, borderWidth: 3, pointRadius: 0}]},
      options: {parsing: false, animation: false, scales: {x: {type: 'logarithmic', title: {display: true, text: 'Time after shutdown'}, grid: {color: GRID}, ticks: {callback: v => ({1: '1 s', 10: '10 s', 100: '', 1e3: '17 min', 1e4: '2.8 h', 1e5: '1.2 d', 1e6: '12 d', 1e7: '116 d'})[v] || ''}}, y: {type: 'logarithmic', min: .01, max: 10, title: {display: true, text: '% of full thermal power'}, grid: {color: GRID}, ticks: {callback: v => [.01, .1, 1, 10].includes(v) ? v + '%' : ''}}},
        plugins: {legend: {display: false}, tooltip: {callbacks: {title: i => 'After ' + (i[0].parsed.x < 3600 ? (i[0].parsed.x / 60).toFixed(1) + ' min' : i[0].parsed.x < 86400 ? (i[0].parsed.x / 3600).toFixed(1) + ' h' : (i[0].parsed.x / 86400).toFixed(1) + ' days'), label: i => i.parsed.y.toFixed(2) + '% of full power'}}}}}); };
  $('#dhSel').onchange = draw; draw();
}

/* ---------------- xenon */
function xenon() {
  if (!$('#xeChart')) return;
  const sim = (p2, phi) => { const lI = Math.LN2 / (6.57 * 3600), lX = Math.LN2 / (9.14 * 3600), gI = .0629, gX = .0025, sig = 2.6e-18 * phi; let I = gI / lI, Xe = (gI + gX) / (lX + sig); const X0 = Xe, out = [], dt = 60;
    for (let t = 0; t <= 72 * 3600; t += dt) { if (t % 1800 === 0) out.push({x: t / 3600, y: Xe / X0}); const dI = gI * p2 - lI * I, dX = gX * p2 + lI * I - (lX + sig * p2) * Xe; I += dI * dt; Xe += dX * dt; } return out; };
  const draw = () => { const d = sim(+$('#xeSel').value, 3e13), pk = d.reduce((a, b) => b.y > a.y ? b : a);
    $('#xeNote').textContent = pk.y > 1.02 ? `Peak: ${pk.y.toFixed(2)} times the full-power level, ${pk.x.toFixed(1)} hours after the cut.` : 'At this setting xenon never rises above its full-power level.';
    make('xeChart', {type: 'line', data: {datasets: [{label: 'Xe-135', data: d, borderColor: '#0072B2', backgroundColor: '#0072B222', fill: true, borderWidth: 3, pointRadius: 0}, {label: 'Full-power level', data: [{x: 0, y: 1}, {x: 72, y: 1}], borderColor: '#8a95a1', borderDash: [5, 5], borderWidth: 1.5, pointRadius: 0}]},
      options: {parsing: false, animation: false, scales: {x: {type: 'linear', min: 0, max: 72, title: {display: true, text: 'Hours after the power cut'}, grid: {color: GRID}}, y: {min: 0, title: {display: true, text: 'Xe-135 relative to full power'}, grid: {color: GRID}}}, plugins: {legend: {display: false}, tooltip: {callbacks: {label: i => i.parsed.y.toFixed(2) + ' × full-power level'}}}}}); };
  $('#xeSel').onchange = draw; draw();
}

/* ---------------- burn-up */
function burn() {
  const B = D.burn; if (!B || !$('#buChart')) return; const cs = Object.keys(B.all);
  make('buChart', {type: 'bar', data: {labels: cs, datasets: [{label: 'All technologies', data: cs.map(c => B.all[c]), backgroundColor: cs.map(c => COL[c] || '#5c6773'), borderRadius: 5}, {label: 'Light-water only', data: cs.map(c => B.lwr[c]), backgroundColor: cs.map(c => (COL[c] || '#5c6773') + '66'), borderColor: cs.map(c => COL[c] || '#5c6773'), borderWidth: 2, borderRadius: 5}]},
    options: {scales: {y: {beginAtZero: true, title: {display: true, text: 'Median design burn-up (GWd/t)'}, grid: {color: GRID}}, x: {grid: {display: false}}}, plugins: {legend: {position: 'bottom'}, tooltip: {callbacks: {label: i => i.dataset.label + ': ' + i.parsed.y.toFixed(1) + ' GWd/t'}}}}});
}

/* ---------------- generic cycle diagram: <div class="cyc" data-nodes="a|b|c"> */
function cycles() {
  document.querySelectorAll('.cyc').forEach(el => {
    const n = el.dataset.nodes.split('|'), k = n.length, R = 128, cx = 250, cy = 170; let s = `<svg viewBox="0 0 500 345" role="img" aria-label="${esc(el.dataset.label || 'Feedback cycle')}"><defs><marker id="cy${el.id}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="11" markerHeight="11" markerUnits="userSpaceOnUse" orient="auto"><path d="M0 0L10 5L0 10z" fill="#5c6773"/></marker></defs>`;
    const P = n.map((_, i) => [cx + R * 1.5 * Math.cos(-Math.PI / 2 + i * 2 * Math.PI / k), cy + R * Math.sin(-Math.PI / 2 + i * 2 * Math.PI / k)]);
    P.forEach((a, i) => { const b = P[(i + 1) % k], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy), ux = dx / l, uy = dy / l; s += `<path d="M${a[0] + ux * 58} ${a[1] + uy * 30} L${b[0] - ux * 62} ${b[1] - uy * 34}" stroke="#5c6773" stroke-width="2.5" fill="none" marker-end="url(#cy${el.id})"/>`; });
    P.forEach((p, i) => { const w = n[i].split(' / '); s += `<g><rect x="${p[0] - 62}" y="${p[1] - 30}" width="124" height="60" rx="12" fill="${i === 0 ? '#e4f0f8' : '#fff'}" stroke="${i === 0 ? '#0072B2' : '#c9d1da'}" stroke-width="1.6"/><text text-anchor="middle" font-size="11.5" fill="#18212b" font-weight="600">${w.map((t, j) => `<tspan x="${p[0]}" y="${p[1] - (w.length - 1) * 7 + j * 14 + 4}">${esc(t)}</tspan>`).join('')}</text></g>`; });
    el.innerHTML = s + '</svg>';
  });
}
function init() { [cycles, links, fleets, persistence, heat, xenon, burn].forEach(f => { try { f(); } catch (e) { console.error(f.name, e); } }); }
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
