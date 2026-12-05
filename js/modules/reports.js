/* ============================================================================
   REPORT CENTER — one categorized place (merged: Financial Reports, Report
   Suite's 66 reports, Report Center, Period Summary, Profitability, Cash
   Forecast, Cost Reconciliation, Classic Books, Business Health).
   Every financial figure is read from the ledger, so reports always agree.
   ============================================================================ */
(F => {
  const R = {};   // id -> {cat, t, f(from, to) -> html}
  const rep = (id, cat, t, f, d) => R[id] = { cat, t, f, d };
  F.addReport = rep; F.REPORTS = R;
  const rowsOf = (from, to, excl) => F.lines().filter(l => l.date >= from && l.date <= to && !(excl && l.je.src && l.je.src.t === excl));
  const byAcc = ls => { const m = {}; ls.forEach(l => { m[l.a] = (m[l.a] || 0) + l.dr - l.cr; }); return m; };
  const tr = (l, v, cls, ind) => `<tr class="${cls || ''}"><td class="${ind ? 'ind' : ''}">${l}</td><td class="r">${v == null ? '' : F.m(v)}</td></tr>`;

  /* ---------- P&L figures (used by dashboard too) ---------- */
  F.pnl = (from, to) => {
    const m = byAcc(rowsOf(from, to, 'close')), g = {}, accs = {};
    F.rows('acc_accounts').filter(a => a.type === 'income' || a.type === 'expense').forEach(a => { const v = a.type === 'income' ? -(m[a.code] || 0) : (m[a.code] || 0); if (!v) return; (accs[a.grp] = accs[a.grp] || []).push([a, v]); g[a.grp] = (g[a.grp] || 0) + v; });
    const rev = g['Revenue'] || 0, cos = g['Cost of sales'] || 0, prod = (g['Cost of production'] || 0) + (g['Factory overheads'] || 0);
    const gross = rev - cos - prod, oth = g['Other income'] || 0, opex = ['Administrative expenses', 'Selling & distribution', 'Finance costs', 'Other expenses'].reduce((s, k) => s + (g[k] || 0), 0);
    return { g, accs, rev, cos, prod, gross, oth, opex, net: gross + oth - opex };
  };

  /* where this period's production cost went (materials, labour and overheads → jobs → stock → cost of goods sold) */
  F.costFlow = (from, to) => { const L = F.ledger({ a: '1310', from, to }), relL = F.ledger({ a: '1320', from, to }), d = a => F.drBal({ a, from, to }), prodAcc = F.rows('acc_accounts').filter(a => (a.grp === 'Cost of production' || a.grp === 'Factory overheads') && a.code !== '5291');
    return { mat: F.sum(L.filter(l => l.memo === 'Material'), l => l.dr - l.cr), absorbed: -d('5291'), booked: F.sum(prodAcc, a => d(a.code)), released: F.sum(L.filter(l => l.memo === 'Released'), l => l.cr - l.dr), wipOpen: F.drBal({ a: '1310', to: F.addDays(from, -1) }), wipClose: F.drBal({ a: '1310', to }), fgOpen: F.drBal({ a: '1320', to: F.addDays(from, -1) }), fgClose: F.drBal({ a: '1320', to }), cogs: d('5400') + d('5390'), fgOther: F.sum(relL.filter(l => !['release', 'complete', 'sale', 'delivery', 'sreturn', 'void'].includes(l.je.src && l.je.src.t)), l => l.dr - l.cr) }; };
  rep('pl', 'Financial statements', 'Profit & Loss', (from, to) => {
    const p = F.pnl(from, to), list = grp => (p.accs[grp] || []).filter(x => x[0].code !== '5291').sort((a, b) => a[0].code.localeCompare(b[0].code)).map(([a, v]) => tr(a.code + ' ' + F.esc(a.name), v, '', 1)).join('');
    const absorbed = -(((p.accs['Cost of production'] || []).find(x => x[0].code === '5291') || [0, 0])[1]), booked = p.prod + absorbed, cf = F.costFlow(from, to);
    return `<table>${tr('<b>Revenue</b>', null, 'grp')}${list('Revenue')}${tr('Net sales', p.rev, 'sub')}
      ${tr('<b>Cost of goods sold</b> <small class="muted">— the pairs sold, at their full job cost (materials + labour + overheads)</small>', null, 'grp')}${list('Cost of sales')}${tr('Cost of goods sold', p.cos, 'sub')}
      ${tr('<b>Production costs of the period</b> <small class="muted">— what was spent on making</small>', null, 'grp')}${list('Cost of production')}${list('Factory overheads')}${tr('Booked this period', booked, 'sub')}
      ${tr('Less: charged to jobs — moved into work in progress, reaches the P&L only as cost of goods sold when the pairs are sold', -absorbed, '', 1)}
      ${tr(p.prod >= 0 ? 'Production cost not charged to any job (period cost)' : 'Charged to jobs ahead of booking (over-charged) — evens out when the month\'s fixed costs and salaries are posted', p.prod, 'sub')}
      ${tr('Total cost of sales', p.cos + p.prod, 'sub')}
      ${tr('GROSS PROFIT', p.gross, 'grp')}${p.g['Other income'] ? tr('<b>Other income</b>', null, '') + list('Other income') + tr('Total other income', p.oth, 'sub') : ''}
      ${['Administrative expenses', 'Selling & distribution', 'Finance costs', 'Other expenses'].map(gn => p.g[gn] ? tr('<b>' + gn + '</b>', null, '') + list(gn) + tr('Total ' + gn.toLowerCase(), p.g[gn], 'sub') : '').join('')}
      ${tr(p.net >= 0 ? 'NET PROFIT' : 'NET LOSS', p.net, 'grp')}</table>
      <div class="note sm" style="margin-top:12px"><b>Why nothing is counted twice.</b> A factory cost is booked once in its own account (e.g. electricity). When it is charged to a job the same amount is taken out again on the line <i>charged to jobs</i> and added to the job's work in progress. It comes back into the P&L only inside <i>cost of goods sold</i> when those pairs are sold; pairs not yet sold keep it in stock on the balance sheet.<br>This period: materials ${F.m(cf.mat)} + labour & overheads ${F.m(cf.absorbed)} went into jobs; ${F.m(cf.released)} went on to finished goods; ${F.m(cf.cogs)} was sold (cost of goods sold). Still in stock: work in progress ${F.m(cf.wipClose)}, finished goods ${F.m(cf.fgClose)}. See the report <i>Where the production cost went</i>.</div>`;
  }, 'Gross profit and net profit for the period, grouped like a professional statement');
  rep('costflow', 'Financial statements', 'Where the production cost went', (from, to) => { const c = F.costFlow(from, to), p = F.pnl(from, to);
    const row = (l, v, cls, note) => `<tr class="${cls || ''}"><td>${l}${note ? `<br><small class="muted">${note}</small>` : ''}</td><td class="r">${F.m(v)}</td></tr>`;
    return `<div class="cols"><div><h3>1. Work in progress (jobs)</h3><table>${row('In jobs at the start', c.wipOpen, 'sub')}${row('+ Materials issued to jobs', c.mat, '', 'from material stock — never an expense on its own')}${row('+ Labour & overheads charged to jobs', c.absorbed, '', 'piece work, wages, daily fixed rate, allocated costs')}${row('− Finished pairs sent to stock (releases & completion)', -c.released)}${row('In jobs at the end', c.wipClose, 'sub', 'ledger 1310')}</table>
      <h3>2. Finished goods</h3><table>${row('Finished goods at the start', c.fgOpen, 'sub')}${row('+ From jobs', c.released)}${row('− Sold (cost of goods sold)', -c.cogs)}${c.fgOther ? row('± Returns, counts, adjustments', c.fgOther) : ''}${row('Finished goods at the end', c.fgClose, 'sub', 'ledger 1320')}</table></div>
      <div><h3>3. Production costs in the P&L</h3><table>${row('Booked this period (wages, salaries, overheads…)', c.booked)}${row('− Charged to jobs (now in 1 and 2 above)', -c.absorbed)}${row(p.prod >= 0 ? '= Not charged to any job → P&L period cost' : '= Charged ahead of booking (over-charged)', p.prod, 'sub', p.prod < 0 ? 'Usually because the month\'s rent / salaries are booked at month end while jobs are charged daily.' : 'Allocate these in Job Cost Allocation if they belong to jobs.')}${row('+ Cost of goods sold', c.cogs)}${row('Total production cost in this P&L', p.prod + c.cogs, 'grp')}</table>
      <p class="muted sm">Check: the totals of 1 and 2 agree with the ledger, so every rupee spent on production is either still in stock (work in progress or finished goods) or in this P&L — exactly once.</p></div></div>`; }, 'Materials, labour and overheads → jobs → finished goods → cost of goods sold, in rupees');

  rep('bs', 'Financial statements', 'Balance Sheet', (from, to) => {
    const m = byAcc(F.lines().filter(l => l.date <= to)), fy = F.fyStart(to), grp = {}, eq = [];
    F.rows('acc_accounts').forEach(a => { const d = m[a.code] || 0; if (!d) return; if (a.type === 'asset') (grp[a.grp] = grp[a.grp] || []).push([a, d]); if (a.type === 'liability') (grp[a.grp] = grp[a.grp] || []).push([a, -d]); if (a.type === 'equity') eq.push([a, -d]); });
    const ie = ls => -F.sum(ls.filter(l => { const a = F.acct(l.a); return a && (a.type === 'income' || a.type === 'expense'); }), l => l.dr - l.cr);
    const cur = ie(F.lines().filter(l => l.date >= fy && l.date <= to)), before = ie(F.lines().filter(l => l.date < fy));
    const sec = (name, gs, sign) => { let tot = 0; const body = gs.map(gn => { const xs = (grp[gn] || []).sort((a, b) => a[0].code.localeCompare(b[0].code)); const s = F.sum(xs, x => x[1]); tot += s; return xs.length ? tr('<b>' + gn + '</b>', null) + xs.map(([a, v]) => tr(a.code + ' ' + F.esc(a.name), v, '', 1)).join('') + tr('', s, 'sub') : ''; }).join(''); return [tr('<b>' + name + '</b>', null, 'grp') + body + tr('Total ' + name.toLowerCase(), tot, 'grp'), tot]; };
    const [A, ta] = sec('ASSETS', ['Fixed assets', 'Inventories', 'Receivables', 'Cash & bank']), [L, tl] = sec('LIABILITIES', ['Long-term liabilities', 'Current liabilities']);
    const te = F.sum(eq, x => x[1]) + cur + before;
    return `<table>${A}${L}${tr('<b>EQUITY</b>', null, 'grp')}${eq.sort((a, b) => a[0].code.localeCompare(b[0].code)).map(([a, v]) => tr(a.code + ' ' + F.esc(a.name), v, '', 1)).join('')}${before ? tr('Profit of earlier years not yet closed', before, '', 1) : ''}${tr('Profit for the current financial year', cur, '', 1)}${tr('Total equity', te, 'grp')}${tr('LIABILITIES + EQUITY', tl + te, 'grp')}</table>
      <p class="${ta === tl + te ? 'good' : 'bad'}"><b>${ta === tl + te ? '✓ Balanced' : '✗ Out by ' + F.m(ta - tl - te)}</b></p>`;
  }, 'Position on the "To" date, grouped into current / non-current', true);

  rep('tb', 'Financial statements', 'Trial Balance', (from, to) => {
    const t = F.tb(from, to), rows = Object.values(t).map(x => Object.assign(x, { acc: F.acct(x.a) })).filter(x => x.acc).sort((a, b) => a.a.localeCompare(b.a));
    const ob = x => x.odr - x.ocr, cb = x => ob(x) + x.dr - x.cr;
    return F.table([['Code', x => x.a], ['Account', x => F.esc(x.acc.name)], ['Opening Dr', x => ob(x) > 0 ? F.m(ob(x)) : '', 'r'], ['Opening Cr', x => ob(x) < 0 ? F.m(-ob(x)) : '', 'r'], ['Period Dr', x => F.m(x.dr), 'r', rs => F.m(F.sum(rs, x => x.dr))], ['Period Cr', x => F.m(x.cr), 'r', rs => F.m(F.sum(rs, x => x.cr))], ['Closing Dr', x => cb(x) > 0 ? F.m(cb(x)) : '', 'r', rs => F.m(F.sum(rs, x => Math.max(0, cb(x))))], ['Closing Cr', x => cb(x) < 0 ? F.m(-cb(x)) : '', 'r', rs => F.m(F.sum(rs, x => Math.max(0, -cb(x))))]], rows.filter(x => x.odr || x.ocr || x.dr || x.cr), { filter: false });
  }, 'Opening, movement and closing for every account');

  rep('mfg', 'Financial statements', 'Inventory & Production Account', (from, to) => {
    const col = a => { const op = F.drBal({ a, to: F.addDays(from, -1) }), ls = F.ledger({ a, from, to }), by = {}; ls.forEach(l => { const k = F.SRC[l.je.src && l.je.src.t] || 'Other'; by[k] = (by[k] || 0) + l.dr - l.cr; }); return { op, by, cl: op + F.sum(ls, l => l.dr - l.cr) }; };
    const box = (t, c) => `<div><h3>${t}</h3><table>${tr('Opening', c.op, 'sub')}${Object.keys(c.by).sort().map(k => tr(k, c.by[k], '', 1)).join('')}${tr('Closing', c.cl, 'sub')}</table></div>`;
    return `<div class="row3">${box('1300 Materials & misc.', col('1300'))}${box('1310 Work in progress', col('1310'))}${box('1320 Finished goods', col('1320'))}</div><p class="muted sm">Each column proves itself: opening + movements = closing = ledger. Material issues move value from 1300 to 1310; releases move it from 1310 to 1320; deliveries and invoices move it to cost of sales.</p>`;
  }, 'Opening → purchases → issues → WIP → finished goods → cost of sales');

  rep('cf', 'Financial statements', 'Cash Flow (cash & bank)', (from, to) => {
    const cb = F.cashBank().map(a => a.code), ls = F.ledger({ accs: cb, from, to }).filter(l => !(l.je.lines.every(x => cb.includes(x.a)))), by = {};
    ls.forEach(l => { const k = F.SRC[l.je.src && l.je.src.t] || 'Other'; const x = by[k] || (by[k] = { i: 0, o: 0 }); x.i += l.dr; x.o += l.cr; });
    const op = F.drBal({ accs: cb, to: F.addDays(from, -1) }), cl = F.drBal({ accs: cb, to });
    return `<table><tr class="sub"><td>Cash & bank at start</td><td class="r"></td><td class="r"></td><td class="r">${F.m(op)}</td></tr><tr><th>Source</th><th class="r">Money in</th><th class="r">Money out</th><th class="r">Net</th></tr>${Object.keys(by).sort().map(k => `<tr><td>${k}</td><td class="r">${F.m(by[k].i)}</td><td class="r">${F.m(by[k].o)}</td><td class="r">${F.m(by[k].i - by[k].o)}</td></tr>`).join('')}<tr class="sub"><td>Cash & bank at end</td><td></td><td></td><td class="r">${F.m(cl)}</td></tr></table>`;
  }, 'Money in and out by source; transfers between your own accounts are left out');

  rep('day', 'Financial statements', 'Day Book', (from, to) => F.table([['Date', j => F.fd(j.date)], ['Entry', j => j.no], ['Type', j => F.SRC[j.src && j.src.t] || ''], ['Ref', j => F.esc((j.src && j.src.no) || '')], ['Narration', j => F.esc(j.narr)], ['Amount', j => F.m(j.total), 'r', rs => F.m(F.sum(rs, j => j.total))]], F.rows('acc_journal').filter(j => j.date >= from && j.date <= to).sort((a, b) => a.date.localeCompare(b.date) || a.no.localeCompare(b.no))), 'Every entry in date order');

  /* ---------- parties ---------- */
  const ageing = cust => (from, to) => {
    const ps = F.rows('mst_parties').filter(p => cust ? p.type !== 'supplier' : p.type !== 'customer');
    const rows = ps.map(p => { const docs = cust ? F.openInvoices(p.id) : F.openBills(p.id), b = [0, 0, 0, 0, 0]; docs.forEach(d => { const od = F.days(d.due || d.date, to); b[od <= 0 ? 0 : od <= 30 ? 1 : od <= 60 ? 2 : od <= 90 ? 3 : 4] += d.due; }); const bal = cust ? F.custBal(p.id) : F.suppBal(p.id); return { p, b, docs: F.sum(b), bal, adv: bal - F.sum(b) }; }).filter(r => r.bal || r.docs);
    return F.table([[cust ? 'Customer' : 'Supplier', r => F.esc(r.p.name)], ['Not due', r => F.m(r.b[0]), 'r', rs => F.m(F.sum(rs, r => r.b[0]))], ['1–30', r => F.m(r.b[1]), 'r', rs => F.m(F.sum(rs, r => r.b[1]))], ['31–60', r => F.m(r.b[2]), 'r', rs => F.m(F.sum(rs, r => r.b[2]))], ['61–90', r => F.m(r.b[3]), 'r', rs => F.m(F.sum(rs, r => r.b[3]))], ['90+', r => `<b class="${r.b[4] ? 'bad' : ''}">${F.m(r.b[4])}</b>`, 'r', rs => F.m(F.sum(rs, r => r.b[4]))], ['Advances / unallocated', r => r.adv ? F.m(r.adv) : '', 'r', rs => F.m(F.sum(rs, r => r.adv))], ['Ledger balance', r => `<b>${F.m(r.bal)}</b>`, 'r', rs => F.m(F.sum(rs, r => r.bal))]], rows, { empty: 'Nothing outstanding.' }) + '<p class="muted sm">Days overdue counted from the due date to the "To" date.</p>';
  };
  rep('ar', 'Customers & suppliers', 'Receivables ageing', ageing(true), 'Who owes what and how late', true);
  rep('ap', 'Customers & suppliers', 'Payables ageing', ageing(false), 'What we owe and how late', true);
  rep('sreg', 'Customers & suppliers', 'Sales register', (from, to) => F.table([['Date', i => F.fd(i.date)], ['Invoice', i => i.no], ['Customer', i => F.esc(F.pname(i.party))], ['Gross', i => F.m(i.gross), 'r', rs => F.m(F.sum(rs, i => i.gross))], ['Discount', i => F.m(i.disc), 'r', rs => F.m(F.sum(rs, i => i.disc))], ['VAT', i => F.m(i.vat), 'r', rs => F.m(F.sum(rs, i => i.vat))], ['Total', i => F.m(i.total), 'r', rs => F.m(F.sum(rs, i => i.total))], ['Status', i => F.stBadge(F.invStatus(i))]], F.live('sal_invoices').filter(i => !i.opening && i.date >= from && i.date <= to).sort((a, b) => a.date.localeCompare(b.date))), 'All invoices in the period');
  rep('preg', 'Customers & suppliers', 'Purchase register', (from, to) => F.table([['Date', b => F.fd(b.date)], ['Bill', b => b.no], ['Supplier inv', b => F.esc(b.ref || '')], ['Supplier', b => F.esc(F.pname(b.party))], ['VAT', b => F.m(b.vat), 'r', rs => F.m(F.sum(rs, b => b.vat))], ['Total', b => F.m(b.total), 'r', rs => F.m(F.sum(rs, b => b.total))], ['Status', b => F.stBadge(F.billStatus(b))]], F.live('pur_bills').filter(b => !b.opening && b.date >= from && b.date <= to).sort((a, b) => a.date.localeCompare(b.date))), 'All supplier bills in the period');
  rep('sales', 'Customers & suppliers', 'Sales & profit by article / customer', (from, to) => {
    const inv = F.live('sal_invoices').filter(i => !i.opening && i.date >= from && i.date <= to), ret = F.live('sal_returns').filter(r => r.date >= from && r.date <= to), a = {}, c = {};
    inv.forEach(i => { const sh = i.gross ? i.net / i.gross : 1; i.lines.forEach(l => { const k = l.item, x = a[k] || (a[k] = { q: 0, s: 0, c: 0 }); x.q += l.qty; x.s += l.amount; x.c += l.cost || 0; }); const y = c[i.party] || (c[i.party] = { s: 0, c: 0 }); y.s += i.net; y.c += i.cost || 0; });
    ret.forEach(r => r.lines.forEach(l => { const x = a[l.item] || (a[l.item] = { q: 0, s: 0, c: 0 }); x.q -= l.qty; x.s -= l.amount; if (r.restock) x.c -= l.cost; const y = c[r.party] || (c[r.party] = { s: 0, c: 0 }); y.s -= l.amount; if (r.restock) y.c -= l.cost; }));
    const t = (m, nm) => F.table([[nm, k => F.esc(nm === 'Article' ? ((F.item(k) || {}).code + ' ' + (F.item(k) || {}).name) : F.pname(k))], ...(nm === 'Article' ? [['Qty', k => F.qf(m[k].q), 'r']] : []), ['Net sales', k => F.m(m[k].s), 'r', ks => F.m(F.sum(ks, k => m[k].s))], ['Cost', k => F.m(m[k].c), 'r', ks => F.m(F.sum(ks, k => m[k].c))], ['Profit', k => F.m(m[k].s - m[k].c), 'r', ks => F.m(F.sum(ks, k => m[k].s - m[k].c))], ['Margin', k => F.pct(m[k].s - m[k].c, m[k].s), 'r']], Object.keys(m).sort((x, y) => (m[y].s - m[y].c) - (m[x].s - m[x].c)), { filter: false, empty: 'No sales.' });
    return '<h3>By article</h3>' + t(a, 'Article') + '<h3 style="margin-top:12px">By customer</h3>' + t(c, 'Customer') + '<p class="muted sm">Line amounts are after line discounts; invoice-level figures in "By customer". Cost = average cost at delivery.</p>';
  }, 'Quantity, sales, cost, profit and margin');

  /* ---------- inventory & production ---------- */
  rep('smov', 'Inventory & production', 'Stock movement summary', (from, to) => {
    const op = F.stockMap(F.addDays(from, -1)), mv = {}; F.rows('inv_moves').filter(m => m.date >= from && m.date <= to).forEach(m => { const k = F.key(m.item, m.variant), x = mv[k] || (mv[k] = { iq: 0, iv: 0, oq: 0, ov: 0 }); if (m.qty > 0 || (m.qty === 0 && m.value > 0)) { x.iq += m.qty; x.iv += m.value; } else { x.oq -= m.qty; x.ov -= m.value; } });
    const ks = F.skus().map(s => F.key(s.item, s.variant)).filter(k => op[k] || mv[k]);
    const o = k => op[k] || { qty: 0, value: 0 }, x = k => mv[k] || { iq: 0, iv: 0, oq: 0, ov: 0 };
    return F.table([['Item', k => F.esc(F.skuLabel(...k.split('|')))], ['Opening qty', k => F.qf(o(k).qty), 'r'], ['Opening value', k => F.m(o(k).value), 'r', r => F.m(F.sum(r, k => o(k).value))], ['In qty', k => F.qf(x(k).iq), 'r'], ['In value', k => F.m(x(k).iv), 'r', r => F.m(F.sum(r, k => x(k).iv))], ['Out qty', k => F.qf(x(k).oq), 'r'], ['Out value', k => F.m(x(k).ov), 'r', r => F.m(F.sum(r, k => x(k).ov))], ['Closing qty', k => F.qf(o(k).qty + x(k).iq - x(k).oq), 'r'], ['Closing value', k => F.m(o(k).value + x(k).iv - x(k).ov), 'r', r => F.m(F.sum(r, k => o(k).value + x(k).iv - x(k).ov))]], ks);
  }, 'Opening, in, out and closing — quantity and value');
  rep('wip', 'Inventory & production', 'Jobs: cost summary & WIP', (from, to) => F.table([['Job', j => j.no + ' ' + F.esc(j.title || '')], ['Status', j => F.stBadge(j.status)], ['Pairs', j => F.jobReleased(j.id) + '/' + j.pairs, 'r'], ['Materials', j => F.m(F.jobCost(j.id).Material), 'r', rs => F.m(F.sum(rs, j => F.jobCost(j.id).Material))], ['Labour', j => F.m(F.jobCost(j.id).Labour), 'r', rs => F.m(F.sum(rs, j => F.jobCost(j.id).Labour))], ['Overheads', j => F.m(F.jobCost(j.id).Overhead), 'r', rs => F.m(F.sum(rs, j => F.jobCost(j.id).Overhead))], ['Released', j => F.m(F.jobCost(j.id).Released), 'r', rs => F.m(F.sum(rs, j => F.jobCost(j.id).Released))], ['WIP', j => F.m(F.wipBal(j.id, to)), 'r', rs => F.m(F.sum(rs, j => F.wipBal(j.id, to)))], ['Cost / pair', j => { const r = F.jobReleased(j.id); return r ? F.m(Math.round(F.jobCost(j.id).charged / r)) : ''; }, 'r']], F.rows('prd_jobs').filter(j => j.status !== 'cancelled' && j.date <= to && (j.status === 'open' || (j.completed || '9') >= from)).sort((a, b) => a.no.localeCompare(b.no))) + `<p class="muted sm">Total WIP of all jobs = ledger 1310 (${F.m(F.bal('1310', { to }))}).</p>`, 'Materials, labour, overheads, released and WIP per job', true);
  rep('ppair', 'Inventory & production', 'Cost per pair by article', (from, to) => { const m = {}; F.live('prd_releases').filter(r => r.date >= from && r.date <= to).forEach(r => r.lines.forEach(l => { const x = m[l.item] || (m[l.item] = { p: 0, v: 0 }); x.p += l.pairs; x.v += l.value; })); return F.table([['Article', k => F.esc((F.item(k) || {}).code + ' ' + (F.item(k) || {}).name)], ['Pairs released', k => m[k].p, 'r'], ['Value', k => F.m(m[k].v), 'r'], ['Avg cost / pair', k => F.m(Math.round(m[k].v / m[k].p)), 'r'], ['BOM material / pair', k => F.m(F.bomCostPair(F.item(k) || {})), 'r'], ['Selling price / pair', k => { const it = F.item(k) || {}; return it.price && it.pack ? F.m(Math.round(it.price / it.pack)) : ''; }, 'r']], Object.keys(m), { empty: 'No releases in the period.' }) + '<p class="muted sm">Provisional until each job is completed (completion trues the cost up).</p>'; }, 'Actual released cost vs BOM material cost and selling price');
  rep('alloc', 'Inventory & production', 'Job allocations by expense head', (from, to) => { const al = F.live('prd_alloc').filter(a => a.date >= from && a.date <= to), m = F.by(al, a => a.head); return F.table([['Head', k => k + ' ' + F.esc((F.acct(k) || {}).name || '')], ['Type', k => m[k][0].cat], ['Allocated to jobs', k => F.m(F.sum(m[k], a => a.amount)), 'r', ks => F.m(F.sum(ks, k => F.sum(m[k], a => a.amount)))], ['Booked in period', k => F.m(F.drBal({ a: k, from, to })), 'r'], ['Jobs', k => [...new Set(m[k].map(a => F.jno(a.job)))].join(', ')]], Object.keys(m).sort(), { empty: 'No allocations.' }) + `<p class="muted sm">Not yet allocated in this period: ${F.m(F.sum(F.unallocated(from, to), x => x.total - x.done))}.</p>`; }, 'How much of each expense went to which jobs');

  /* ---------- payroll ---------- */
  rep('pay', 'Payroll', 'Payroll summary by employee', (from, to) => { const m = {}; F.rows('pay_runs').filter(r => ['posted', 'paid', 'partial'].includes(r.status) && r.to >= from && r.to <= to).forEach(r => r.lines.forEach(l => { const x = m[l.emp] || (m[l.emp] = { g: 0, epf: 0, co: 0, adv: 0, loan: 0, net: 0, paid: 0 }); x.g += l.gross; x.epf += l.epfEmp; x.co += l.epfCo + l.etf; x.adv += l.adv || 0; x.loan += l.loan || 0; x.net += l.net; x.paid += l.paid || 0; })); const k = Object.keys(m), c = (h, f) => [h, e => F.m(f(m[e])), 'r', ks => F.m(F.sum(ks, e => f(m[e])))]; return F.table([['Employee', e => F.esc(F.ename(e))], c('Gross', x => x.g), c('EPF 8%', x => x.epf), c('EPF 12% + ETF', x => x.co), c('Advances', x => x.adv), c('Loans', x => x.loan), c('Net', x => x.net), c('Paid', x => x.paid)], k, { empty: 'No payroll in the period.' }); }, 'Gross, EPF/ETF, deductions and net per employee');

  /* ---------- screen ---------- */
  F.route('reports', {
    title: 'Report Center', render() {
      const s = F.st('reports'); const per = F.period('reports', 'fy');
      if (!s.r) { const cats = F.by(Object.keys(R), k => R[k].cat); return F.head('Report center', '', 'Every report reads the ledger, so all of them agree with each other.') + `<div class="rcat">${Object.keys(cats).map(c => `<div class="card"><h3>${c}</h3>${cats[c].map(k => `<a href="#" data-act="repOpen" data-id="${k}">${R[k].t}</a><small class="muted">${R[k].d || ''}</small>`).join('')}</div>`).join('')}<div class="card"><h3>More</h3><a href="#/ledgers">Any ledger (account, customer, supplier, employee, job)</a><a href="#/stock">Stock valuation & stock card</a><a href="#/health">Books check</a><a href="#/audit">Audit trail</a></div></div>`; }
      const r = R[s.r];
      return F.head(r.t, `<button class="btn" data-act="repBack">← All reports</button><button class="btn" data-act="repPrint">Print</button><button class="btn" data-act="repCsv">CSV</button>`, r.d) + per + `<div class="card" id="repBody">${r.f(s.from, s.to)}</div>`;
    }
  });
  F.act.repOpen = k => { F.st('reports').r = k; F.render(); };
  F.act.repBack = () => { F.st('reports').r = ''; F.render(); };
  F.act.repPrint = () => { const s = F.st('reports'); F.print(R[s.r].t.toUpperCase(), `<p>${F.fd(s.from)} – ${F.fd(s.to)}</p>` + F.$('repBody').innerHTML.replace(/<input[^>]*>/g, '')); };
  F.act.repCsv = () => { const rows = []; F.$$('#repBody tr').forEach(tr => rows.push(Array.from(tr.children).map(td => td.textContent.trim()))); F.download(F.st('reports').r + '.csv', F.csv(rows)); };
})(window.F);
