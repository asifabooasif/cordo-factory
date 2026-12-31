/* ============================================================================
   DAILY PRODUCTION — ANALYTICS
   ---------------------------------------------------------------------------
   Tabs on the Daily Production screen:
     Overview      KPIs vs the previous period, day-by-day chart, top workers,
                   top articles, finished goods into stock
     Workers       leaderboard: days, pair-operations, completed pairs (last
                   operation of the article process), wages, per-day average,
                   best day, trend; click a worker for the full breakdown/slip
     Articles      article × operation pairs, finished pairs & packs into
                   stock, piece wages, labour cost per finished pair
     Operations    pairs, workers, wages, average rate, output per worker-day
     Worker × day  heat grid of pairs per worker per day
     Entries       the posted production lines (cancel / paid status)
   Figures come only from posted production lines (prd_logs, not cancelled)
   and finished-goods releases (prd_releases) — the same records the ledger
   uses, so the analytics always agree with the books.
   ============================================================================ */
(F => {
  const esc = F.esc;
  const opName = id => (F.get('mst_operations', id) || {}).name || '?';
  const catOf = it => (it && it.sub) || 'Other';
  const css = `<style id="psx">.psf{display:flex;flex-wrap:wrap;gap:8px;align-items:end;margin:6px 0 10px}.psf label{display:flex;flex-direction:column;font-size:11.5px;color:var(--mu);gap:3px}.psf select{min-width:150px}
  .pgrid{display:grid;grid-template-columns:1.6fr 1fr;gap:12px}@media(max-width:1100px){.pgrid{grid-template-columns:1fr}}
  .pchart{width:100%;height:230px}.pchart text{font-size:10px;fill:var(--mu)}.psbw{display:flex;align-items:center;gap:6px}.psbf{height:8px;border-radius:5px;background:var(--ac);min-width:2px}.psbb{flex:1;background:var(--ac2);border-radius:5px;overflow:hidden}
  .prank{display:inline-grid;place-items:center;width:22px;height:22px;border-radius:50%;background:var(--ac2);color:var(--ac);font-weight:700;font-size:11px}.prank.g1{background:#f5c542;color:#4a3500}.prank.g2{background:#cfd4dc;color:#333}.prank.g3{background:#e3a36b;color:#4a2300}
  .heat td{text-align:center;font-variant-numeric:tabular-nums;min-width:34px;padding:4px 3px!important}.heat th{font-size:10.5px;padding:4px 3px!important;white-space:nowrap}
  .chg{font-size:11px;font-weight:600}.chg.up{color:var(--ok)}.chg.dn{color:var(--er)}.spk{width:90px;height:22px}.pw{cursor:pointer}.pw:hover b{text-decoration:underline}
  .pleg{display:flex;gap:14px;font-size:11.5px;color:var(--mu);margin-top:4px}.pleg i{display:inline-block;width:10px;height:10px;border-radius:2px;margin-right:4px;vertical-align:-1px}</style>`;

  /* ---------------- data ---------------- */
  const filt = s => l => (!s.emp || l.emp === s.emp) && (!s.job || l.job === s.job) && (!s.op || l.op === s.op) && (!s.art || l.item === s.art) && (!s.cat || catOf(F.item(l.item)) === s.cat);
  const logsIn = (s, from, to) => F.live('prd_logs').filter(l => l.date >= from && l.date <= to).filter(filt(s));
  const relIn = (s, from, to) => { const out = []; F.live('prd_releases').filter(r => r.date >= from && r.date <= to && (!s.job || r.job === s.job)).forEach(r => (r.lines || []).forEach(x => { const it = F.item(x.item); if ((s.art && x.item !== s.art) || (s.cat && catOf(it) !== s.cat)) return; out.push({ date: r.date, job: r.job, item: x.item, variant: x.variant || '', packs: x.packs || 0, pairs: x.pairs || (x.packs || 0) * ((it || {}).pack || 1), value: x.value || 0 }); })); return out; };
  /* a pair is "completed" by the worker who does the LAST operation of the article process */
  const lastOp = (item, date) => { const p = F.processOf ? F.processOf(item, date) : []; return p.length ? p[p.length - 1].op : ''; };
  const isFinal = l => F.isFinishOp ? F.isFinishOp(l) : l.op === lastOp(l.item, l.date);
  const daysOf = (from, to) => { const d = []; for (let x = from; x <= to && d.length < 400; x = F.addDays(x, 1)) d.push(x); return d; };
  const stats = (s, from, to) => {
    const logs = logsIn(s, from, to), rel = s.emp || s.op ? [] : relIn(s, from, to);
    const wd = new Set(logs.map(l => l.emp + '|' + l.date)).size;
    return { logs, rel, pairs: F.sum(logs, l => l.pairs), wages: F.sum(logs, l => l.amount), workers: new Set(logs.map(l => l.emp)).size, wd, days: new Set(logs.map(l => l.date)).size, finPairs: F.sum(rel, r => r.pairs), finPacks: F.sum(rel, r => r.packs), finVal: F.sum(rel, r => r.value), compl: F.sum(logs.filter(isFinal), l => l.pairs) };
  };
  F.prodStats = stats;

  /* ---------------- small visuals ---------------- */
  const chg = (a, b) => { if (!b) return a ? '<span class="chg up">new</span>' : ''; const p = Math.round((a - b) / Math.abs(b) * 100); return `<span class="chg ${p >= 0 ? 'up' : 'dn'}">${p >= 0 ? '▲' : '▼'} ${Math.abs(p)}%</span>`; };
  const bar = (v, max, col) => `<div class="psbw"><div class="psbb"><div class="psbf" style="width:${max ? Math.max(1, v / max * 100) : 0}%;${col ? 'background:' + col : ''}"></div></div></div>`;
  const spark = vals => { const mx = Math.max(1, ...vals), n = vals.length; if (n < 2) return ''; const pts = vals.map((v, i) => `${(i / (n - 1) * 88 + 1).toFixed(1)},${(21 - v / mx * 19).toFixed(1)}`).join(' '); return `<svg class="spk" viewBox="0 0 90 22"><polyline points="${pts}" fill="none" stroke="var(--ac)" stroke-width="1.6"/></svg>`; };
  const chart = (days, pairsBy, wagesBy, finBy) => {
    const W = 760, H = 230, L = 40, R = 46, T = 12, B = 34, n = days.length || 1, bw = (W - L - R) / n;
    const mp = Math.max(1, ...days.map(d => Math.max(pairsBy[d] || 0, finBy[d] || 0))), mw = Math.max(1, ...days.map(d => wagesBy[d] || 0));
    const y = v => T + (H - T - B) * (1 - v / mp), yw = v => T + (H - T - B) * (1 - v / mw);
    let g = ''; for (let i = 0; i <= 4; i++) { const v = mp * i / 4, yy = y(v); g += `<line x1="${L}" x2="${W - R}" y1="${yy}" y2="${yy}" stroke="var(--bd)"/><text x="${L - 4}" y="${yy + 3}" text-anchor="end">${Math.round(v)}</text><text x="${W - R + 4}" y="${yy + 3}">${F.m(Math.round(mw * i / 4)).replace(/\.00$/, '')}</text>`; }
    const step = Math.ceil(n / 15);
    const bars = days.map((d, i) => { const x = L + i * bw, p = pairsBy[d] || 0, f = finBy[d] || 0, w1 = Math.max(2, bw * (f ? .45 : .7)); return `<g><title>${F.fd(d)} — ${p} pair-ops${f ? ', ' + f + ' finished pairs' : ''}, wages ${F.m(wagesBy[d] || 0)}</title><rect x="${x + bw * .15}" y="${y(p)}" width="${w1}" height="${H - B - y(p)}" rx="2" fill="var(--ac)" opacity=".85"/>${f ? `<rect x="${x + bw * .15 + w1 + 1}" y="${y(f)}" width="${w1}" height="${H - B - y(f)}" rx="2" fill="var(--ok)"/>` : ''}${i % step === 0 ? `<text x="${x + bw / 2}" y="${H - B + 14}" text-anchor="middle">${d.slice(8)}/${d.slice(5, 7)}</text>` : ''}</g>`; }).join('');
    const line = days.map((d, i) => `${(L + i * bw + bw / 2).toFixed(1)},${yw(wagesBy[d] || 0).toFixed(1)}`).join(' ');
    return `<svg class="pchart" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">${g}${bars}<polyline points="${line}" fill="none" stroke="var(--wa)" stroke-width="2"/></svg><div class="pleg"><span><i style="background:var(--ac)"></i>Pair-operations</span><span><i style="background:var(--ok)"></i>Finished pairs into stock</span><span><i style="background:var(--wa)"></i>Piece wages (right axis)</span></div>`;
  };

  /* ---------------- filters ---------------- */
  const filters = s => {
    const logs = F.live('prd_logs'), emps = [...new Set(logs.map(l => l.emp))].map(id => [id, F.ename(id)]).sort((a, b) => a[1].localeCompare(b[1]));
    const arts = [...new Set(logs.map(l => l.item))].map(id => { const it = F.item(id) || {}; return [id, (it.code || '') + ' ' + (it.name || '')]; }).sort((a, b) => a[1].localeCompare(b[1]));
    const cats = [...new Set(logs.map(l => catOf(F.item(l.item))))].sort(), ops = F.rows('mst_operations').sort((a, b) => (a.seq || 0) - (b.seq || 0)).map(o => [o.id, o.name]);
    const jobs = F.rows('prd_jobs').filter(j => logs.some(l => l.job === j.id)).map(j => [j.id, j.no + (j.status === 'open' ? '' : ' (' + j.status + ')')]);
    const sel = (k, l, list) => `<label>${l}<select data-on="psF" data-k="${k}"><option value="">All</option>${list.map(([v, t]) => `<option value="${esc(v)}" ${s[k] === v ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></label>`;
    const any = s.emp || s.job || s.op || s.art || s.cat;
    return `<div class="psf">${sel('emp', 'Worker', emps)}${sel('cat', 'Category', cats.map(c => [c, c]))}${sel('art', 'Article', arts)}${sel('op', 'Operation', ops)}${sel('job', 'Job', jobs)}${any ? '<button class="btn sm" data-act="psClear">Clear filters</button>' : ''}<span style="flex:1"></span><button class="btn sm" data-act="psPrint">🖨 Print this view</button></div>`;
  };
  F.on.psF = el => { F.st('prodlog')[el.dataset.k] = el.value; F.render(); };
  F.act.psClear = () => { const s = F.st('prodlog'); ['emp', 'job', 'op', 'art', 'cat'].forEach(k => s[k] = ''); F.render(); };
  F.act.psPrint = () => { const v = F.$('view').cloneNode(true); v.querySelectorAll('.psf,.tabs,.pbar,.pa,input.tf,button,.ph .pa').forEach(x => x.remove()); F.print('Production analytics — ' + F.fd(F.st('prodlog').from) + ' to ' + F.fd(F.st('prodlog').to), v.innerHTML); };

  /* ---------------- per-tab views ---------------- */
  const overview = (s, A, P, days) => {
    const pBy = {}, wBy = {}, fBy = {}; A.logs.forEach(l => { pBy[l.date] = (pBy[l.date] || 0) + l.pairs; wBy[l.date] = (wBy[l.date] || 0) + l.amount; }); A.rel.forEach(r => { fBy[r.date] = (fBy[r.date] || 0) + r.pairs; });
    const best = Object.entries(pBy).sort((a, b) => b[1] - a[1])[0];
    const perWd = A.wd ? A.pairs / A.wd : 0, pPerWd = P.wd ? P.pairs / P.wd : 0, lab = A.finPairs ? A.wages / A.finPairs : 0;
    const k = F.kpi('Pair-operations', A.pairs.toLocaleString() + ' ' + chg(A.pairs, P.pairs), 'all operations, all workers')
      + F.kpi('Finished pairs into stock', A.finPairs.toLocaleString() + ' ' + chg(A.finPairs, P.finPairs), A.finPacks + ' packs · ' + F.rs(A.finVal), 'ok')
      + F.kpi('Completed by workers', A.compl.toLocaleString(), 'pairs at the last operation')
      + F.kpi('Piece wages', F.rs(A.wages) + ' ' + chg(A.wages, P.wages), 'accrued to workers')
      + F.kpi('Workers', A.workers, A.wd + ' worker-days · ' + A.days + ' working days')
      + F.kpi('Output per worker-day', perWd.toFixed(1) + ' ' + chg(perWd, pPerWd), 'pair-operations')
      + F.kpi('Labour per finished pair', lab ? F.rs(Math.round(lab)) : '—', 'piece wages ÷ finished pairs', lab ? '' : 'warn')
      + F.kpi('Best day', best ? best[1] + ' prs' : '—', best ? F.fd(best[0]) : '');
    const W = workerRows(A, days).slice(0, 8), mxW = Math.max(1, ...W.map(w => w.pairs));
    const ar = articleRows(A).slice(0, 8), mxA = Math.max(1, ...ar.map(a => a.pairs));
    const prev = `<p class="muted sm">▲▼ compared with the previous ${days.length} days (${F.fd(F.addDays(s.from, -days.length))} – ${F.fd(F.addDays(s.from, -1))}).</p>`;
    return `<div class="kpis">${k}</div>${prev}<div class="pgrid"><div class="card"><h3>Day by day</h3>${A.logs.length || A.rel.length ? chart(days, pBy, wBy, fBy) : F.empty('No production in this period.')}</div>
      <div class="card"><h3>Top workers</h3>${W.length ? `<table>${W.map((w, i) => `<tr class="pw" data-act="psWorker" data-id="${w.emp}"><td><span class="prank ${i < 3 ? 'g' + (i + 1) : ''}">${i + 1}</span></td><td><b>${esc(F.ename(w.emp))}</b><br><small class="muted">${w.days} days · ${w.perDay.toFixed(0)}/day</small></td><td style="width:38%">${bar(w.pairs, mxW)}</td><td class="r"><b>${w.pairs}</b><br><small class="muted">${F.m(w.wages)}</small></td></tr>`).join('')}</table>` : F.empty('No workers yet.')}</div></div>
      <div class="pgrid"><div class="card"><h3>Top articles</h3>${ar.length ? `<table><tr><th>Article</th><th></th><th class="r">Pair-ops</th><th class="r">Finished</th><th class="r">Labour / pair</th></tr>${ar.map(a => `<tr><td><b>${esc(a.code)}</b> <small class="muted">${esc(a.cat)}</small></td><td style="width:30%">${bar(a.pairs, mxA)}</td><td class="r">${a.pairs}</td><td class="r">${a.fin || ''}</td><td class="r">${a.fin ? F.m(Math.round(a.wages / a.fin)) : ''}</td></tr>`).join('')}</table>` : F.empty('No articles yet.')}</div>
      <div class="card"><h3>By operation</h3>${opRows(A).map(o => `<div style="margin:6px 0"><div style="display:flex;justify-content:space-between"><span>${esc(o.name)}</span><b>${o.pairs} <small class="muted">prs · ${F.m(o.wages)}</small></b></div>${bar(o.pairs, Math.max(1, ...opRows(A).map(x => x.pairs)), 'var(--bl)')}</div>`).join('') || F.empty('—')}</div></div>`;
  };
  const workerRows = (A, days) => {
    const by = F.by(A.logs, l => l.emp);
    return Object.keys(by).map(emp => { const ls = by[emp], d = F.by(ls, l => l.date), dd = Object.keys(d), best = dd.map(x => [x, F.sum(d[x], l => l.pairs)]).sort((a, b) => b[1] - a[1])[0], pairs = F.sum(ls, l => l.pairs);
      const topArt = Object.entries(F.by(ls, l => l.item)).map(([i, x]) => [i, F.sum(x, l => l.pairs)]).sort((a, b) => b[1] - a[1])[0];
      return { emp, pairs, wages: F.sum(ls, l => l.amount), days: dd.length, perDay: dd.length ? pairs / dd.length : 0, compl: F.sum(ls.filter(isFinal), l => l.pairs), best, ops: new Set(ls.map(l => l.op)).size, topArt: topArt ? (F.item(topArt[0]) || {}).code : '', unpaid: F.sum(ls.filter(l => !l.run), l => l.amount), trend: days.map(x => F.sum(d[x] || [], l => l.pairs)) };
    }).sort((a, b) => b.pairs - a.pairs);
  };
  const articleRows = A => {
    const by = F.by(A.logs, l => l.item), rb = F.by(A.rel, r => r.item), ids = [...new Set(Object.keys(by).concat(Object.keys(rb)))];
    return ids.map(id => { const it = F.item(id) || {}, ls = by[id] || [], rs = rb[id] || [], ops = {}; ls.forEach(l => ops[l.op] = (ops[l.op] || 0) + l.pairs);
      return { id, code: it.code || '?', name: it.name || '', cat: catOf(it), pairs: F.sum(ls, l => l.pairs), wages: F.sum(ls, l => l.amount), ops, fin: F.sum(rs, r => r.pairs), packs: F.sum(rs, r => r.packs), val: F.sum(rs, r => r.value), std: F.labourPerPair ? F.labourPerPair(id) : 0 };
    }).sort((a, b) => b.pairs - a.pairs || b.fin - a.fin);
  };
  const opRows = A => { const by = F.by(A.logs, l => l.op); return Object.keys(by).map(op => { const ls = by[op], wd = new Set(ls.map(l => l.emp + '|' + l.date)).size, p = F.sum(ls, l => l.pairs), w = F.sum(ls, l => l.amount); return { op, name: opName(op), seq: (F.get('mst_operations', op) || {}).seq || 0, pairs: p, wages: w, workers: new Set(ls.map(l => l.emp)).size, rate: p ? w / p : 0, perWd: wd ? p / wd : 0 }; }).sort((a, b) => a.seq - b.seq); };

  const workersTab = (A, days) => {
    const W = workerRows(A, days), mx = Math.max(1, ...W.map(w => w.pairs)), tot = A.pairs || 1;
    return `<div class="card">${F.table([['#', (w) => `<span class="prank ${W.indexOf(w) < 3 ? 'g' + (W.indexOf(w) + 1) : ''}">${W.indexOf(w) + 1}</span>`], ['Worker', w => `<span class="pw" data-act="psWorker" data-id="${w.emp}"><b>${esc(F.ename(w.emp))}</b></span><br><small class="muted">${esc((F.PAYSHORT || {})[(F.emp(w.emp) || {}).payType] || '')}</small>`],
      ['Days', w => w.days, 'r'], ['Pair-operations', w => `<b>${w.pairs}</b>`, 'r', rs => F.sum(rs, w => w.pairs)], ['Share', w => `<div style="min-width:110px">${bar(w.pairs, mx)}<small class="muted">${(w.pairs / tot * 100).toFixed(1)}%</small></div>`], ['Completed pairs', w => w.compl || '', 'r', rs => F.sum(rs, w => w.compl)], ['Avg / day', w => w.perDay.toFixed(1), 'r'], ['Best day', w => w.best ? `${w.best[1]} <small class="muted">${F.fd(w.best[0]).slice(0, 6)}</small>` : '', 'r'], ['Ops', w => w.ops, 'r'], ['Main article', w => esc(w.topArt)], ['Trend', w => spark(w.trend)], ['Wages', w => F.m(w.wages), 'r', rs => F.m(F.sum(rs, w => w.wages))], ['Not yet paid', w => w.unpaid ? `<span class="bad">${F.m(w.unpaid)}</span>` : '<span class="good">paid</span>', 'r', rs => F.m(F.sum(rs, w => w.unpaid))]], W, { empty: 'No production in this period.' })}
      <p class="muted sm">Completed pairs = pairs a worker did at the LAST operation of the article's process (so the pair is finished). Click a worker for the day-by-day breakdown and a printable production slip.</p></div>`;
  };
  const articlesTab = A => {
    const R = articleRows(A), ops = opRows(A);
    const byCat = F.by(R, r => r.cat);
    let h = `<div class="card"><div class="tw"><table><thead><tr><th>Category</th><th>Article</th>${ops.map(o => `<th class="r">${esc(o.name)}</th>`).join('')}<th class="r">Pair-ops</th><th class="r">Finished pairs</th><th class="r">Packs</th><th class="r">Stock value</th><th class="r">Wages</th><th class="r">Labour / pair</th><th class="r">Process rate</th></tr></thead><tbody>`;
    Object.keys(byCat).sort().forEach(c => { byCat[c].forEach((a, i) => { const lp = a.fin ? a.wages / a.fin : 0; h += `<tr><td>${i ? '' : '<b>' + esc(c) + '</b>'}</td><td><b>${esc(a.code)}</b> <small class="muted">${esc(a.name)}</small></td>${ops.map(o => `<td class="r">${a.ops[o.op] || ''}</td>`).join('')}<td class="r"><b>${a.pairs}</b></td><td class="r">${a.fin || ''}</td><td class="r">${a.packs || ''}</td><td class="r">${a.val ? F.m(a.val) : ''}</td><td class="r">${F.m(a.wages)}</td><td class="r ${lp && a.std && lp > a.std * 1.05 ? 'bad' : ''}">${lp ? F.m(Math.round(lp)) : ''}</td><td class="r muted">${a.std ? F.m(a.std) : ''}</td></tr>`; });
      const x = byCat[c]; h += `<tr class="sub"><td colspan="2">${esc(c)} total</td>${ops.map(o => `<td class="r">${F.sum(x, a => a.ops[o.op] || 0) || ''}</td>`).join('')}<td class="r">${F.sum(x, a => a.pairs)}</td><td class="r">${F.sum(x, a => a.fin) || ''}</td><td class="r">${F.sum(x, a => a.packs) || ''}</td><td class="r">${F.m(F.sum(x, a => a.val))}</td><td class="r">${F.m(F.sum(x, a => a.wages))}</td><td></td><td></td></tr>`; });
    h += `<tr class="grp"><td colspan="2">All articles</td>${ops.map(o => `<td class="r">${o.pairs}</td>`).join('')}<td class="r">${A.pairs}</td><td class="r">${A.finPairs}</td><td class="r">${A.finPacks}</td><td class="r">${F.m(A.finVal)}</td><td class="r">${F.m(A.wages)}</td><td class="r">${A.finPairs ? F.m(Math.round(A.wages / A.finPairs)) : ''}</td><td></td></tr></tbody></table></div>
      <p class="muted sm">Finished pairs / packs = goods moved into finished-goods stock in this period (job releases). Labour / pair = piece wages of the period ÷ finished pairs; red when it is more than 5% above the article's process rate (sum of its operation rates), which usually means work in progress is building up or extra operations were paid.</p></div>`;
    return R.length ? h : F.empty('No production in this period.');
  };
  const opsTab = A => { const O = opRows(A), mx = Math.max(1, ...O.map(o => o.pairs)); return `<div class="card">${F.table([['Operation', o => `<b>${esc(o.name)}</b>`], ['Pairs', o => `<b>${o.pairs}</b>`, 'r', rs => F.sum(rs, o => o.pairs)], ['', o => `<div style="min-width:140px">${bar(o.pairs, mx, 'var(--bl)')}</div>`], ['Workers', o => o.workers, 'r'], ['Pairs / worker-day', o => o.perWd.toFixed(1), 'r'], ['Average rate', o => F.m(Math.round(o.rate)), 'r'], ['Wages', o => F.m(o.wages), 'r', rs => F.m(F.sum(rs, o => o.wages))]], O, { empty: 'No production in this period.' })}<p class="muted sm">An operation with far fewer pairs than the others is the bottleneck: pairs wait there before they can be finished.</p></div>`; };
  const heatTab = (A, days) => {
    const W = workerRows(A, days); if (!W.length) return F.empty('No production in this period.');
    const ds = days.length > 62 ? days.slice(-62) : days, mx = Math.max(1, ...W.flatMap(w => w.trend.slice(-ds.length)));
    const cell = v => v ? `<td style="background:color-mix(in srgb,var(--ac) ${Math.round(12 + v / mx * 70)}%,transparent);color:${v / mx > .55 ? '#fff' : 'inherit'}">${v}</td>` : '<td class="muted">·</td>';
    return `<div class="card"><div class="tw"><table class="heat"><thead><tr><th>Worker</th>${ds.map(d => `<th>${d.slice(8)}<br>${['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'][new Date(d + 'T00:00:00').getDay()]}</th>`).join('')}<th class="r">Total</th></tr></thead><tbody>${W.map(w => { const t = w.trend.slice(-ds.length); return `<tr><td class="pw" data-act="psWorker" data-id="${w.emp}" style="text-align:left;white-space:nowrap"><b>${esc(F.ename(w.emp))}</b></td>${t.map(cell).join('')}<td class="r"><b>${F.sum(t, x => x)}</b></td></tr>`; }).join('')}</tbody><tfoot><tr><td><b>Total</b></td>${ds.map((d, i) => `<td><b>${F.sum(W, w => w.trend.slice(-ds.length)[i]) || ''}</b></td>`).join('')}<td class="r"><b>${A.pairs}</b></td></tr></tfoot></table></div>${days.length > 62 ? '<p class="muted sm">Showing the last 62 days of the period.</p>' : ''}<p class="muted sm">Darker = more pairs. Empty days on working days point to absence or work not yet entered.</p></div>`;
  };

  /* ---------------- worker drill-down / slip ---------------- */
  const workerBody = (emp, from, to) => {
    const s = Object.assign({}, F.st('prodlog'), { emp }), ls = logsIn(s, from, to).sort((a, b) => a.date.localeCompare(b.date)), e = F.get('mst_employees', emp) || {};
    const byD = F.by(ls, l => l.date);
    const rows = Object.keys(byD).map(d => byD[d].map((l, i) => `<tr><td>${i ? '' : '<b>' + F.fd(d) + '</b>'}</td><td>${esc(F.skuLabel(l.item, l.variant || ''))}</td><td>${esc(opName(l.op))}</td><td>${esc(F.jno(l.job))}</td><td class="r">${l.pairs}</td><td class="r">${F.m(l.rate)}</td><td class="r">${F.m(l.amount)}</td><td>${l.run ? 'paid' : ''}</td></tr>`).join('') + `<tr class="sub"><td colspan="4">${F.fd(d)} total</td><td class="r">${F.sum(byD[d], l => l.pairs)}</td><td></td><td class="r">${F.m(F.sum(byD[d], l => l.amount))}</td><td></td></tr>`).join('');
    const ob = F.by(ls, l => l.op);
    return `<p><b>${esc(e.name || F.ename(emp))}</b> ${e.code ? '· ' + esc(e.code) : ''} · ${F.fd(from)} – ${F.fd(to)}</p>
      <div class="kpis">${F.kpi('Days worked', Object.keys(byD).length)}${F.kpi('Pair-operations', F.sum(ls, l => l.pairs))}${F.kpi('Completed pairs', F.sum(ls.filter(isFinal), l => l.pairs))}${F.kpi('Piece wages', F.rs(F.sum(ls, l => l.amount)))}${F.kpi('Not yet paid', F.rs(F.sum(ls.filter(l => !l.run), l => l.amount)))}</div>
      <p class="sm">${Object.keys(ob).map(o => `${esc(opName(o))}: <b>${F.sum(ob[o], l => l.pairs)}</b> prs`).join(' · ')}</p>
      <div class="tw"><table><tr><th>Date</th><th>Article / colour</th><th>Operation</th><th>Job</th><th class="r">Pairs</th><th class="r">Rate</th><th class="r">Amount</th><th></th></tr>${rows}<tr class="grp"><td colspan="4">Total</td><td class="r">${F.sum(ls, l => l.pairs)}</td><td></td><td class="r">${F.m(F.sum(ls, l => l.amount))}</td><td></td></tr></table></div>`;
  };
  F.act.psWorker = emp => { const s = F.st('prodlog'); F.modal('Worker production — ' + F.ename(emp), workerBody(emp, s.from, s.to), `<button class="btn" data-act="close">Close</button><button class="btn p" data-act="psSlip" data-id="${emp}">🖨 Print production slip</button>`, 'xl'); };
  F.act.psSlip = emp => { const s = F.st('prodlog'); F.print('Production slip — ' + F.ename(emp), workerBody(emp, s.from, s.to).replace(/<div class="kpis">[\s\S]*?<\/div><\/div>/, m => m.replace(/class="kpi[^"]*"/g, 'style="display:inline-block;border:1px solid #ccc;border-radius:6px;padding:6px 10px;margin:0 6px 6px 0"')) + '<div class="sig"><div>Worker</div><div>Supervisor</div><div>Approved</div></div>'); };

  /* ---------------- the screen ---------------- */
  const base = F.routes.prodlog.render;
  F.routes.prodlog.render = () => {
    const s = F.st('prodlog', { tab: 'overview' }); if (!s.tab) s.tab = 'overview';
    const per = F.period('prodlog'), days = daysOf(s.from, s.to), n = days.length;
    const A = stats(s, s.from, s.to), P = stats(s, F.addDays(s.from, -n), F.addDays(s.from, -1));
    const tabs = F.tabs('prodlog', [['overview', '📊 Overview'], ['workers', '👷 Workers'], ['articles', '👟 Articles'], ['ops', '⚙️ Operations'], ['heat', '🗓 Worker × day'], ['entries', '📝 Entries']], s.tab);
    const head = F.head('Daily production', `<button class="btn p" data-act="logNew">+ Enter production</button>`, 'Who made how much, which articles, which operations — and what went into finished-goods stock. Filters apply to every tab.');
    if (s.tab === 'entries') {
      const list = F.rows('prd_logs').filter(l => l.date >= s.from && l.date <= s.to).filter(filt(s)).sort((a, b) => b.date.localeCompare(a.date) || String(b.no).localeCompare(String(a.no)));
      return css + head + tabs + per + filters(s) + `<div class="kpis">${F.kpi('Lines', A.logs.length)}${F.kpi('Pair-operations', A.pairs)}${F.kpi('Piece wages', F.rs(A.wages))}${F.kpi('Unpaid piece wages (all)', F.rs(-F.drBal({ a: '2210' })))}</div>`
        + F.table([['Date', l => F.fd(l.date)], ['No', l => l.no], ['Worker', l => `<span class="pw" data-act="psWorker" data-id="${l.emp}"><b>${esc(F.ename(l.emp))}</b></span>`], ['Job', l => esc(F.jno(l.job))], ['Article / colour', l => esc(F.skuLabel(l.item, l.variant || '')) + (l.rateSrc && l.rateSrc !== 'default' ? ` <small class="muted">${esc(l.rateSrc)} rate</small>` : '')], ['Operation', l => esc(opName(l.op)) + (isFinal(l) ? ' <small class="good">✔ last</small>' : '')], ['Pairs', l => l.pairs, 'r', rs => F.sum(rs.filter(x => x.status !== 'cancelled'), x => x.pairs)], ['Rate', l => F.m(l.rate), 'r'], ['Amount', l => l.byWage ? '<small class="good">daily wage</small>' : F.m(l.amount), 'r', rs => F.m(F.sum(rs.filter(x => x.status !== 'cancelled'), x => x.amount))], ['', l => l.status === 'cancelled' ? F.stBadge('cancelled') : l.run ? F.badge('paid', 'g') + (F.topExtra() && F.topIsMain(l.op) ? ` <button class="btn sm edit" data-act="topSwap" data-id="${l.id}" title="The top of these pairs was made by a piece worker">Top by…</button>` : '') : (F.topIsMain(l.op) ? `<button class="btn sm edit" data-act="topSwap" data-id="${l.id}" title="The top of these pairs was made by another worker">Top by…</button> ` : '') + `<button class="btn sm d edit" data-act="logCancel" data-id="${l.id}">Cancel</button>`]], list, { empty: 'No production entered in this period.' });
    }
    const body = s.tab === 'workers' ? workersTab(A, days) : s.tab === 'articles' ? articlesTab(A) : s.tab === 'ops' ? opsTab(A) : s.tab === 'heat' ? heatTab(A, days) : overview(s, A, P, days);
    return css + head + tabs + per + filters(s) + body;
  };
})(window.F);
