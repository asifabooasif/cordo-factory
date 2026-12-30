/* ============================================================================
   JOB & ARTICLE ANALYSIS — reports (Reports → Job & article analysis)
   · Job analysis        one job, everything: pairs flow, cost build-up per
                         article, materials (BOM vs issued vs used vs in WIP),
                         every cost charged, labour by worker / operation,
                         releases, sales and profit of the job, proof to 1310.
   · Article analysis    one article (and colour): every job that made it with
                         cost per pair by type, average cost, stock, sales,
                         margin, customers.
   · Material tracker    one material (or all): in store, in each job's WIP,
                         used in finished pairs, purchases and issues.
   · WIP & finished in jobs  open jobs per article: planned, finished in job,
                         released, WIP value, materials in WIP.
   Totals are proved against the ledger (1310 work in progress, 1300 / 1320).
   ============================================================================ */
(F => {
  if (!F.addReport) return;
  const esc = F.esc, m = F.m, q = F.qf, CAT = 'Job & article analysis', CATS = ['Material', 'Labour', 'Overhead', 'Adjustment'];
  const packOf = item => (F.item(item) || {}).pack || 1, lbl = (i, v) => F.skuLabel(i, v);
  const S = () => F.S._ja2 || (F.S._ja2 = {});
  const sel = (key, opts, cur, ph) => `<select data-on="jrSel" data-k="${key}" style="min-width:320px"><option value="">${ph}</option>${opts.map(([v, l]) => `<option value="${v}" ${v === cur ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
  F.on.jrSel = el => { S()[el.dataset.k] = el.value; if (el.dataset.k === 'art') S().col = ''; F.render(); };
  const ok = (a, b) => a === b ? `<span class="good">✓ agrees</span>` : `<span class="bad">✗ differs by ${m(a - b)}</span>`;
  const tbl = (head, rows, foot) => `<table class="tbl"><tr>${head.map(h => `<th class="${h[1] || ''}">${h[0]}</th>`).join('')}</tr>${rows.join('')}${foot || ''}</table>`;
  const tr = (cells, cls) => `<tr class="${cls || ''}">${cells.map(c => Array.isArray(c) ? `<td class="${c[1]}">${c[0]}</td>` : `<td>${c}</td>`).join('')}</tr>`;
  const R = v => [v, 'r'];

  /* ---------------- JOB ANALYSIS ---------------- */
  F.addReport('jobana', CAT, 'Job analysis (one job, complete)', (from, to) => {
    const jobs = F.rows('prd_jobs').filter(j => j.status !== 'cancelled').sort((a, b) => String(b.no || '').localeCompare(String(a.no || ''))), cur = S().job && F.job(S().job) ? S().job : (jobs[0] || {}).id;
    let h = `<div class="pbar"><b>Job</b> ${sel('job', jobs.map(j => [j.id, j.no + ' — ' + (j.title || '') + (j.party ? ' · ' + F.pname(j.party) : '') + ' (' + j.status + ')']), cur, 'Choose a job')}<span class="muted sm">The whole life of the job (the period above is not used here).</span></div>`;
    const j = cur && F.job(cur); if (!j) return h + '<p class="muted">No jobs yet.</p>';
    const W = F.jobArtWip(j.id), fl = F.jobFlow ? F.jobFlow(j.id) : [], mf = F.jobMatFlow ? F.jobMatFlow(j.id) : [], wip = F.wipBal(j.id), L = F.ledger({ a: '1310', j: j.id });
    const logs = F.live('prd_logs').filter(l => l.job === j.id), rels = F.live('prd_releases').filter(r => r.job === j.id);
    const tot = c => F.sum(W.arts, a => a[c]), charged = F.sum(CATS, tot), released = F.sum(W.arts, a => a.rel), pairs = F.sum(W.arts, a => a.pairs), relP = F.sum(W.arts, a => a.relPairs), fin = F.sum(fl, x => x.finished || 0);
    h += `<div class="kpis">${F.kpi('Status', j.status, F.fd(j.date) + (j.completed ? ' → ' + F.fd(j.completed) : j.due ? ' · due ' + F.fd(j.due) : ''))}${F.kpi('Pairs planned', pairs, W.arts.length + ' articles / colours')}${F.kpi('Finished (all ops)', fin, F.pct(fin, pairs))}${F.kpi('Released to stock', relP, F.pct(relP, pairs))}${F.kpi('Cost charged', F.rs(charged), m(Math.round(charged / Math.max(1, pairs))) + ' / planned pair')}${F.kpi('Work in progress', F.rs(wip), 'ledger 1310: ' + (W.total === wip ? 'agrees' : 'DIFFERS'), W.total === wip ? 'ok' : 'err')}</div>`;
    /* 1 · pairs + cost per article */
    h += `<h3>1 · Articles — pairs and cost</h3>` + tbl([['Article / colour'], ['Planned', 'r'], ['Finished', 'r'], ['In job (not released)', 'r'], ['Released', 'r'], ['Delivered', 'r'], ['Material', 'r'], ['Labour', 'r'], ['Overheads', 'r'], ['Adjust.', 'r'], ['Total cost', 'r'], ['Cost / pair', 'r'], ['Released value', 'r'], ['Released / pair', 'r'], ['WIP', 'r'], ['Standard / pair', 'r'], ['Sell / pair', 'r']],
      W.arts.map(a => { const x = fl.find(f => f.key === a.key) || {}, it = a.it || {}, std = ((it.bom || []).length ? F.bomCostPair(it) : 0) + (F.labourPerPair ? F.labourPerPair(a.item, j.date) : 0), sell = it.price && it.pack ? Math.round(it.price / it.pack) : 0;
        return tr([esc(lbl(a.item, a.variant)), R(a.pairs), R(x.route ? x.finished : '–'), R(x.inJob || ''), R(a.relPairs), R(x.delivered || ''), R(m(a.Material)), R(m(a.Labour)), R(m(a.Overhead)), R(a.Adjustment ? m(a.Adjustment) : ''), R('<b>' + m(a.charged) + '</b>'), R(m(a.perPair)), R(m(a.rel)), R(a.relPairs ? '<b>' + m(Math.round(a.rel / a.relPairs)) + '</b>' : ''), R(m(a.wip)), R(std ? m(std) : '–'), R(sell ? m(sell) : '–')]); }),
      tr(['<b>Total</b>', R(pairs), R(fin), R(F.sum(fl, x => x.inJob || 0)), R(relP), R(F.sum(fl, x => x.delivered || 0)), ...CATS.map(c => R(m(tot(c)))), R('<b>' + m(charged) + '</b>'), R(m(Math.round(charged / Math.max(1, pairs)))), R(m(released)), R(relP ? m(Math.round(released / relP)) : ''), R(m(W.total)), R(''), R('')], 'tot'));
    h += `<p class="sm muted">Cost / pair = cost charged so far ÷ planned pairs of the article. Released / pair = what each released pair went into stock at${j.status === 'completed' ? ' (final, after the completion true-up)' : ' (provisional until the job is completed)'}.</p>`;
    /* 2 · materials */
    const stdVal = x => Math.round(x.need * (x.unit || F.avgCost(x.item, x.variant) || 0));
    h += `<h3>2 · Materials — BOM, issued, used, still in the job</h3>` + tbl([['Material'], ['Unit'], ['BOM need (plan)', 'r'], ['Issued', 'r'], ['Returned', 'r'], ['Net issued', 'r'], ['% of BOM', 'r'], ['Value issued (net)', 'r'], ['Used in finished pairs', 'r'], ['Still in job', 'r'], ['Value in job', 'r'], ['Still to issue', 'r']].concat(j.status === 'completed' ? [['Over (+) / under (−) BOM', 'r']] : []),
      mf.map(x => tr([esc(lbl(x.item, x.variant)), esc(x.it.unit || ''), R(q(x.need)), R(q(x.issued)), R(x.returned ? q(x.returned) : ''), R('<b>' + q(x.net) + '</b>'), R(x.pct == null ? '' : x.pct + '%'), R(m(x.value)), R(q(x.usedStd)), R(q(x.inWip)), R(m(x.inWipVal)), R(x.toIssue ? q(x.toIssue) : '')].concat(j.status === 'completed' ? [R((v => v > 1e-9 ? `<span class="bad">+${q(v)}</span>` : v < -1e-9 ? q(v) : '')(x.variance))] : []))),
      tr(['<b>Total value</b>', '', '', '', '', '', '', R('<b>' + m(F.sum(mf, x => x.value)) + '</b>'), '', '', R('<b>' + m(F.sum(mf, x => x.inWipVal)) + '</b>'), ''].concat(j.status === 'completed' ? [''] : []), 'tot'));
    const matLedger = tot('Material'); h += `<p class="sm">Materials in the job's ledger (net of returns, incl. miscellaneous charges): <b>${m(matLedger)}</b> · from issue notes: ${m(F.sum(mf, x => x.value))}${matLedger !== F.sum(mf, x => x.value) ? ' <span class="muted">(difference = miscellaneous allowance / material costs allocated from bills or vouchers)</span>' : ' ' + ok(matLedger, F.sum(mf, x => x.value))}</p>`;
    /* 3 · every cost charged */
    const SRC = { issue: 'Material issue / return', alloc: 'Allocation (expense, wages, daily fixed rate)', misc: 'Miscellaneous', release: 'Release to stock', complete: 'Completion true-up', jobadd: 'Articles added (cost split fixed)', void: 'Cancelled / reversed', payroll: 'Payroll', voucher: 'Voucher', bill: 'Supplier bill' };
    const by = F.by(L, l => (l.je.src && l.je.src.t) || 'other');
    h += `<h3>3 · Every cost charged (ledger 1310 of ${esc(j.no)})</h3>` + tbl([['Source'], ['Entries', 'r'], ['Material', 'r'], ['Labour', 'r'], ['Overhead', 'r'], ['Adjustment', 'r'], ['Released (Cr)', 'r'], ['Net', 'r']],
      Object.entries(by).map(([k, ls]) => { const c = cat => F.sum(ls.filter(l => l.memo === cat), l => l.dr - l.cr), relv = F.sum(ls.filter(l => l.memo === 'Released'), l => l.cr - l.dr); return tr([esc(SRC[k] || k), R(new Set(ls.map(l => l.je.id)).size), ...CATS.map(cat => R(c(cat) ? m(c(cat)) : '')), R(relv ? m(relv) : ''), R('<b>' + m(F.sum(ls, l => l.dr - l.cr)) + '</b>')]); }),
      tr(['<b>Balance = work in progress</b>', '', '', '', '', '', '', R('<b>' + m(F.sum(L, l => l.dr - l.cr)) + '</b> ' + ok(F.sum(L, l => l.dr - l.cr), wip))], 'tot'));
    const al = F.live('prd_alloc').filter(a => a.job === j.id);
    if (al.length) h += `<details><summary class="sm">Allocations in detail (${al.length})</summary>${F.table([['Date', a => F.fd(a.date)], ['Head', a => esc(a.head || '')], ['Account', a => esc(a.acc || '')], ['Basis', a => esc(a.basis || a.how || '')], ['Amount', a => m(a.amount), 'r', xs => m(F.sum(xs, a => a.amount))]], al.sort((a, b) => a.date.localeCompare(b.date)), { filter: false })}</details>`;
    /* 4 · labour */
    if (logs.length) { const bw = F.by(logs, l => l.emp), bo = F.by(logs, l => l.op);
      h += `<h3>4 · Labour — piece work</h3><div class="cols"><div>${tbl([['Worker'], ['Pair-ops', 'r'], ['Wages', 'r']], Object.entries(bw).map(([e, ls]) => tr([esc(F.ename(e)), R(F.sum(ls, l => l.pairs)), R(m(F.sum(ls, l => l.amount)))])), tr(['<b>Total</b>', R(F.sum(logs, l => l.pairs)), R('<b>' + m(F.sum(logs, l => l.amount)) + '</b>')], 'tot'))}</div><div>${tbl([['Operation'], ['Pairs', 'r'], ['Wages', 'r'], ['Per pair', 'r']], Object.entries(bo).map(([o, ls]) => tr([esc((F.get('mst_operations', o) || {}).name || o), R(F.sum(ls, l => l.pairs)), R(m(F.sum(ls, l => l.amount))), R(m(Math.round(F.sum(ls, l => l.amount) / Math.max(1, F.sum(ls, l => l.pairs)))))])))}</div></div>`; }
    /* 5 · releases & sales */
    if (rels.length) h += `<h3>5 · Releases to finished-goods stock</h3>` + F.table([['Release', r => esc(r.no)], ['Date', r => F.fd(r.date)], ['Articles', r => r.lines.map(l => l.packs + ' × ' + esc(lbl(l.item, l.variant))).join(', ')], ['Pairs', r => r.pairs, 'r', xs => F.sum(xs, r => r.pairs)], ['Value', r => m(r.value), 'r', xs => m(F.sum(xs, r => r.value))], ['Per pair', r => m(Math.round(r.value / Math.max(1, r.pairs))), 'r'], ['', r => r.auto ? '<small class="muted">from daily production</small>' : '']], rels, { filter: false });
    const dns = F.live('sal_deliveries').filter(d => d.job === j.id), dnIds = new Set(dns.map(d => d.id)), invs = F.live('sal_invoices').filter(i => i.job === j.id || (i.dns || []).some(d => dnIds.has(d)));
    if (dns.length || invs.length) { const dnCost = d => F.sum(d.lines, l => l.cost || 0), invDn = new Set(invs.flatMap(i => i.dns || [])), rev = F.sum(invs, i => i.net);
      const cogs = F.sum(dns.filter(d => invDn.has(d.id)), dnCost) + F.sum(invs.filter(i => !(i.dns || []).length), i => i.cost || 0), open = dns.filter(d => !invDn.has(d.id)), openCost = F.sum(open, dnCost), openPairs = F.sum(open, d => F.sum(d.lines, l => l.qty * packOf(l.item)));
      h += `<h3>6 · Sales of this job</h3><div class="kpis">${F.kpi('Invoiced (net)', F.rs(rev), invs.length + ' invoices')}${F.kpi('Cost of the invoiced pairs', F.rs(cogs), 'stock cost when they left')}${F.kpi('Gross profit on invoiced', rev ? F.rs(rev - cogs) : '–', rev ? F.pct(rev - cogs, rev) + ' margin' : 'nothing invoiced yet', rev && rev - cogs < 0 ? 'err' : rev ? 'ok' : '')}${open.length ? F.kpi('Delivered, not invoiced yet', openPairs + ' pairs', 'cost ' + m(openCost) + ' · ' + open.map(d => d.no).join(', '), 'warn') : ''}</div>` + F.table([['Document', d => esc(d.no)], ['Date', d => F.fd(d.date)], ['Pairs', d => F.sum(d.lines, l => l.qty * packOf(l.item)), 'r'], ['Cost', d => m(d.cost != null ? d.cost : F.sum(d.lines, l => l.cost || 0)), 'r'], ['Net sales', d => d.net != null ? m(d.net) : '', 'r']], dns.concat(invs).sort((a, b) => a.date.localeCompare(b.date)), { filter: false }); }
    if ((j.changes || []).length) h += `<h3>Changes</h3><ul class="sm">${j.changes.map(c => F.jobChangeText && F.jobChangeText(c) ? '<li>' + F.jobChangeText(c) + '</li>' : `<li>${F.fd(c.date)} — added ${c.adds.map(a => a.packs + ' packs ' + esc(lbl(a.item, a.variant))).join(', ')}; past costs ${c.mode === 'fresh' ? 'kept on existing articles' : c.mode === 'share' ? 'shared again' : 'custom'}</li>`).join('')}</ul>`;
    return h;
  }, 'Everything about one job: pairs, cost per article, materials, every cost, labour, releases, sales — proved to ledger 1310.');

  /* ---------------- ARTICLE ANALYSIS ---------------- */
  F.addReport('artana', CAT, 'Article analysis (one article, all jobs & sales)', (from, to) => {
    const items = F.rows('mst_items').filter(i => i.cat === F.FG).sort((a, b) => String(a.code).localeCompare(String(b.code))), cur = S().art && F.item(S().art) ? S().art : (items[0] || {}).id;
    const vars = cur ? F.rows('mst_variants').filter(v => v.item === cur) : [], col = S().col && vars.some(v => v.id === S().col) ? S().col : '';
    let h = `<div class="pbar"><b>Article</b> ${sel('art', items.map(i => [i.id, (i.code || '') + ' — ' + i.name + (i.sub ? ' (' + i.sub + ')' : '')]), cur, 'Choose an article')} <b>Colour</b> ${sel('col', vars.map(v => [v.id, v.color || v.name || v.id]), col, 'All colours')}</div>`;
    const it = cur && F.item(cur); if (!it) return h + '<p class="muted">No articles.</p>';
    const pk = it.pack || 1, match = (i, v) => i === cur && (!col || (v || '') === col);
    /* production: every job line of this article */
    const prod = []; F.rows('prd_jobs').filter(j => j.status !== 'cancelled').forEach(j => { if (!j.lines.some(l => match(l.item, l.variant))) return; const W = F.jobArtWip(j.id), fl = F.jobFlow ? F.jobFlow(j.id) : []; W.arts.filter(a => match(a.item, a.variant)).forEach(a => { const x = fl.find(f => f.key === a.key) || {}; prod.push({ j, a, x }); }); });
    const relP = F.sum(prod, p => p.a.relPairs), relV = F.sum(prod, p => p.a.rel);
    h += `<h3>Production — every job</h3>` + tbl([['Job'], ['Started'], ['Status'], ['Colour'], ['Planned', 'r'], ['Finished', 'r'], ['Released', 'r'], ['Material / pair', 'r'], ['Labour / pair', 'r'], ['Overheads / pair', 'r'], ['Cost / pair so far', 'r'], ['Released at / pair', 'r'], ['WIP', 'r']],
      prod.map(p => { const pp = v => m(Math.round(v / Math.max(1, p.a.pairs))); return tr([`<a href="#/job?j=${p.j.id}">${esc(p.j.no)}</a>`, F.fd(p.j.date), F.stBadge(p.j.status), esc((F.variant(p.a.variant) || {}).color || ''), R(p.a.pairs), R(p.x.route ? p.x.finished : '–'), R(p.a.relPairs), R(pp(p.a.Material)), R(pp(p.a.Labour)), R(pp(p.a.Overhead + p.a.Adjustment)), R('<b>' + m(p.a.perPair) + '</b>'), R(p.a.relPairs ? '<b>' + m(Math.round(p.a.rel / p.a.relPairs)) + '</b>' : ''), R(m(p.a.wip))]); }),
      tr(['<b>All jobs</b>', '', '', '', R(F.sum(prod, p => p.a.pairs)), R(F.sum(prod, p => p.x.finished || 0)), R(relP), R(''), R(''), R(''), R(''), R(relP ? '<b>' + m(Math.round(relV / relP)) + '</b> avg' : ''), R(m(F.sum(prod, p => p.a.wip)))], 'tot'));
    /* stock */
    const vs = col ? [col] : vars.map(v => v.id).concat(vars.length ? [] : ['']), st = vs.map(v => ({ v, s: F.stock(cur, v) })), sq = F.sum(st, x => x.s.qty), sv = F.sum(st, x => x.s.value);
    /* sales in the period */
    const inv = F.live('sal_invoices').filter(i => i.date >= from && i.date <= to && !i.opening && !i.charge), sl = [];
    inv.forEach(i => (i.lines || []).filter(l => match(l.item, l.variant)).forEach(l => { const f = i.gross ? i.net / i.gross : 1; sl.push({ i, l, qty: l.qty, net: Math.round((l.amount || 0) * f), cost: l.cost || 0 }); }));
    const dnCost = F.live('sal_deliveries').filter(d => d.date >= from && d.date <= to).flatMap(d => d.lines.filter(l => match(l.item, l.variant)).map(l => l.cost || 0));
    const ret = F.live('sal_returns').filter(r => r.date >= from && r.date <= to).flatMap(r => (r.lines || []).filter(l => match(l.item, l.variant)));
    const sq2 = F.sum(sl, x => x.qty), rev = F.sum(sl, x => x.net), cogs = F.sum(sl, x => x.cost) + F.sum(dnCost), rq = F.sum(ret, l => l.qty), rv = F.sum(ret, l => l.amount || 0);
    h += `<h3>Stock & sales ${F.fd(from)} – ${F.fd(to)}</h3><div class="kpis">${F.kpi('In stock now', q(sq) + ' packs', (sq * pk) + ' pairs · ' + m(sv), '')}${F.kpi('Average stock cost / pair', sq ? m(Math.round(sv / (sq * pk))) : '–')}${F.kpi('Sold', q(sq2) + ' packs', (sq2 * pk) + ' pairs')}${F.kpi('Sales (net)', F.rs(rev), sq2 ? m(Math.round(rev / (sq2 * pk))) + ' / pair' : '')}${F.kpi('Cost of goods sold', F.rs(cogs))}${F.kpi('Gross profit', F.rs(rev - rv - cogs), rev ? F.pct(rev - rv - cogs, rev) + ' margin' : '', rev - cogs < 0 ? 'err' : 'ok')}${rq ? F.kpi('Returned', q(rq) + ' packs', m(rv)) : ''}</div>`;
    if (st.length > 1) h += tbl([['Colour'], ['Packs', 'r'], ['Pairs', 'r'], ['Value', 'r'], ['Per pair', 'r']], st.map(x => tr([esc((F.variant(x.v) || {}).color || '—'), R(q(x.s.qty)), R(x.s.qty * pk), R(m(x.s.value)), R(x.s.qty ? m(Math.round(x.s.value / (x.s.qty * pk))) : '')])));
    const byC = F.by(sl, x => x.i.party);
    if (sl.length) h += `<h3>Customers</h3>` + tbl([['Customer'], ['Packs', 'r'], ['Pairs', 'r'], ['Net sales', 'r'], ['Per pair', 'r'], ['Cost', 'r'], ['Profit', 'r']], Object.entries(byC).sort((a, b) => F.sum(b[1], x => x.net) - F.sum(a[1], x => x.net)).map(([p, xs]) => { const n = F.sum(xs, x => x.net), c = F.sum(xs, x => x.cost), qq = F.sum(xs, x => x.qty); return tr([`<a href="#/party?id=${p}">${esc(F.pname(p))}</a>`, R(q(qq)), R(qq * pk), R(m(n)), R(m(Math.round(n / Math.max(1, qq * pk)))), R(c ? m(c) : '<small class="muted">via DN</small>'), R(c ? m(n - c) : '')]); }));
    return h + `<p class="sm muted">Cost per pair from each job's own article costing (materials by BOM use, piece work of the article, whole-job costs by pairs) — the same figures used for releases. Sales net of invoice discounts; cost of goods sold from the stock cost of what left (delivery notes or direct invoices).</p>`;
  }, 'One article: every job that made it with cost per pair by type, stock, sales, margin and customers.');

  /* ---------------- MATERIAL TRACKER ---------------- */
  F.addReport('mattrack', CAT, 'Material tracker (store · jobs · used)', (from, to) => {
    const items = F.rows('mst_items').filter(i => i.cat !== F.FG).sort((a, b) => String(a.code).localeCompare(String(b.code))), cur = S().mat && F.item(S().mat) ? S().mat : '';
    let h = `<div class="pbar"><b>Material</b> ${sel('mat', items.map(i => [i.id, (i.code || '') + ' — ' + i.name]), cur, 'All materials (summary)')}</div>`;
    const openJobs = F.rows('prd_jobs').filter(j => j.status === 'open'), flows = {}; openJobs.forEach(j => { flows[j.id] = F.jobMatFlow(j.id); });
    if (!cur) { const rows = items.map(it => { const st = F.sum(F.skus(i => i.id === it.id), s => F.stock(s.item, s.variant).qty), sv = F.sum(F.skus(i => i.id === it.id), s => F.stock(s.item, s.variant).value); const jw = openJobs.map(j => flows[j.id].filter(x => x.item === it.id)).flat(); return { it, st, sv, wq: F.sum(jw, x => x.inWip), wv: F.sum(jw, x => x.inWipVal), toIssue: F.sum(jw, x => x.toIssue), jobs: new Set(openJobs.filter(j => flows[j.id].some(x => x.item === it.id && x.net)).map(j => j.no)).size }; }).filter(r => r.st || r.wq || r.toIssue);
      h += tbl([['Material'], ['Unit'], ['In store', 'r'], ['Store value', 'r'], ['In open jobs (not yet used)', 'r'], ['Value in jobs', 'r'], ['Total on hand', 'r'], ['Still to issue to open jobs', 'r'], ['Short for open jobs', 'r'], ['Jobs', 'r']],
        rows.map(r => tr([`<a href="#" data-act="jrMatSel" data-id="${esc(r.it.id)}">${esc((r.it.code || '') + ' — ' + r.it.name)}</a>`, esc(r.it.unit || ''), R(q(r.st)), R(m(r.sv)), R(q(r.wq)), R(m(r.wv)), R('<b>' + q(r.st + r.wq) + '</b>'), R(r.toIssue ? q(r.toIssue) : ''), R(r.toIssue > r.st ? `<b class="bad">${q(r.toIssue - r.st)}</b>` : ''), R(r.jobs || '')])),
        tr(['<b>Total</b>', '', '', R('<b>' + m(F.sum(rows, r => r.sv)) + '</b>'), '', R('<b>' + m(F.sum(rows, r => r.wv)) + '</b>'), '', '', '', ''], 'tot'));
      return h + `<p class="sm">Store value total ${m(F.sum(rows, r => r.sv))} · raw-material stock ledger 1300: <b>${m(F.drBal({ a: '1300', to: F.today() }))}</b> (1300 also holds finished-good-free items such as misc and accessories). In jobs = issued − returned − used in finished pairs (BOM × pairs finished), at each job's own issue cost.</p>`; }
    const it = F.item(cur), mf = F.matFlow(cur), mv = F.moves ? F.moves(cur) : F.live('inv_moves').filter(x => x.item === cur);
    const inP = mv.filter(x => x.date >= from && x.date <= to), byT = F.by(inP, x => x.type || 'other');
    h += `<div class="kpis">${F.kpi('In store', q(mf.store.qty) + ' ' + (it.unit || ''), m(mf.store.value))}${F.kpi('In open jobs (not used yet)', q(F.sum(mf.open, x => x.inWip)), m(F.sum(mf.open, x => x.inWipVal)))}${F.kpi('Used in finished pairs (open jobs)', q(F.sum(mf.open, x => x.used)))}${F.kpi('Still to issue to open jobs', q(F.sum(mf.open, x => x.toIssue)), F.sum(mf.open, x => x.toIssue) > mf.store.qty ? 'store is short' : '', F.sum(mf.open, x => x.toIssue) > mf.store.qty ? 'err' : 'ok')}</div>`;
    h += `<h3>Jobs</h3>` + tbl([['Job'], ['Status'], ['BOM need', 'r'], ['Issued', 'r'], ['Returned', 'r'], ['Net issued', 'r'], ['Used in finished pairs', 'r'], ['Still in job', 'r'], ['Value in job', 'r'], ['Still to issue', 'r'], ['Over (+) / under (−) BOM', 'r']],
      mf.jobs.map(x => tr([`<a href="#/job?j=${x.j.id}">${esc(x.j.no)}</a> <small class="muted">${esc(x.j.title || '')}</small>`, F.stBadge(x.j.status), R(q(x.need)), R(q(x.issued)), R(x.returned ? q(x.returned) : ''), R('<b>' + q(x.net) + '</b>'), R(q(x.used)), R(x.j.status === 'open' ? q(x.inWip) : '–'), R(x.j.status === 'open' ? m(x.inWipVal) : ''), R(x.j.status === 'open' && x.toIssue ? q(x.toIssue) : ''), R(x.variance != null && Math.abs(x.variance) > 1e-9 ? `<span class="${x.variance > 0 ? 'bad' : ''}">${x.variance > 0 ? '+' : ''}${q(x.variance)}</span>` : '')])), '');
    h += `<h3>Movements ${F.fd(from)} – ${F.fd(to)}</h3>` + tbl([['Type'], ['Entries', 'r'], ['Qty in', 'r'], ['Qty out', 'r'], ['Value', 'r']], Object.entries(byT).map(([k, xs]) => tr([esc(k), R(xs.length), R(q(F.sum(xs.filter(x => x.qty > 0), x => x.qty))), R(q(-F.sum(xs.filter(x => x.qty < 0), x => x.qty))), R(m(F.sum(xs, x => x.value || 0)))])));
    return h;
  }, 'Where every material is: in store, inside each job (issued, not yet used), used in finished pairs, still to issue.');

  /* ---------------- WIP & FINISHED IN JOBS ---------------- */
  F.addReport('wipjobs', CAT, 'WIP & finished pairs in jobs', (from, to) => {
    const js = F.rows('prd_jobs').filter(j => j.status === 'open').sort((a, b) => a.no.localeCompare(b.no)), rows = [];
    js.forEach(j => { const W = F.jobArtWip(j.id), fl = F.jobFlow(j.id), mf = F.jobMatFlow(j.id); W.arts.forEach((a, i) => { const x = fl.find(f => f.key === a.key) || {}; rows.push({ j, a, x, first: i === 0, matIn: i === 0 ? F.sum(mf, y => y.inWipVal) : null }); }); });
    const tw = F.sum(rows, r => r.a.wip);
    return tbl([['Job'], ['Article / colour'], ['Planned', 'r'], ['Finished in job (not released)', 'r'], ['Released', 'r'], ['Still to make', 'r'], ['Cost charged', 'r'], ['Released value', 'r'], ['WIP', 'r'], ['Cost / pair so far', 'r'], ['Materials not yet used (job)', 'r']],
      rows.map(r => tr([r.first ? `<a href="#/job?j=${r.j.id}"><b>${esc(r.j.no)}</b></a> <small class="muted">${esc(r.j.title || '')}</small>` : '', esc(lbl(r.a.item, r.a.variant)), R(r.a.pairs), R(r.x.inJob ? `<b class="warn">${r.x.inJob}</b>` : ''), R(r.a.relPairs), R(r.x.toMake != null ? r.x.toMake : ''), R(m(r.a.charged)), R(m(r.a.rel)), R('<b>' + m(r.a.wip) + '</b>'), R(m(r.a.perPair)), R(r.matIn != null ? m(r.matIn) : '')], r.first ? 'grp0' : '')),
      tr(['<b>Total</b>', '', R(F.sum(rows, r => r.a.pairs)), R(F.sum(rows, r => r.x.inJob || 0)), R(F.sum(rows, r => r.a.relPairs)), R(F.sum(rows, r => r.x.toMake || 0)), R(m(F.sum(rows, r => r.a.charged))), R(m(F.sum(rows, r => r.a.rel))), R('<b>' + m(tw) + '</b>'), '', R(m(F.sum(rows.filter(r => r.matIn != null), r => r.matIn)))], 'tot'))
      + `<p class="sm">Work in progress of open jobs ${m(tw)} · ledger 1310 (all jobs): <b>${m(F.bal('1310'))}</b> ${ok(F.sum(F.rows('prd_jobs'), j => F.wipBal(j.id)), F.bal('1310'))} (open jobs ${m(tw)}${F.sum(F.rows('prd_jobs').filter(j => j.status !== 'open'), j => F.wipBal(j.id)) ? ', closed jobs ' + m(F.sum(F.rows('prd_jobs').filter(j => j.status !== 'open'), j => F.wipBal(j.id))) : ''}).</p>`;
  }, 'Open jobs per article: planned, finished in the job, released, still to make, WIP and materials not yet used.');
  F.act.jrMatSel = id => { F.S._ja2 = F.S._ja2 || {}; F.S._ja2.mat = id; F.render(); };
})(window.F);
