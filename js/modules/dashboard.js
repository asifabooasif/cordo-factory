/* ============================================================================
   DASHBOARD + BOOKS CHECK (merged: Dashboard, Daily Workflow, Daily Briefing,
   Business Health, Health Check, Books Check, Accounting Guardian, Sentinel
   engines and the AI agents' rule checks — as plain, explainable checks).
   ============================================================================ */
(F => {
  const today = F.today;
  /* every integrity rule in one list: {t, d, ok, warn, go} */
  F.checks = (from, to) => {
    from = from || F.monthStart(); to = to || today();
    const out = [], add = (t, ok, d, go, warn) => out.push({ t, ok, d, go, warn });
    const L = F.lines(), dr = F.sum(L, l => l.dr), cr = F.sum(L, l => l.cr);
    add('Trial balance agrees', dr === cr, 'Total debits ' + F.m(dr) + ' = credits ' + F.m(cr), 'reports');
    const s13 = F.itemStockValue('1300'), l13 = F.bal('1300'), s32 = F.itemStockValue('1320'), l32 = F.bal('1320');
    add('Material stock = ledger 1300', s13 === l13, 'Stock records ' + F.m(s13) + ' · ledger ' + F.m(l13), 'stock');
    add('Finished goods = ledger 1320', s32 === l32, 'Stock records ' + F.m(s32) + ' · ledger ' + F.m(l32), 'stock');
    const neg = Object.entries(F.stockMap()).filter(([k, v]) => v.qty < -1e-9 || (v.qty <= 1e-9 && Math.abs(v.value) > 100));
    add('No negative stock / value without quantity', !neg.length, neg.length ? neg.slice(0, 4).map(([k, v]) => F.skuLabel(...k.split('|')) + ' ' + F.qf(v.qty) + ' / ' + F.m(v.value)).join('; ') : 'All items fine', 'stock');
    const badJobs = F.rows('prd_jobs').filter(j => j.status !== 'open' && F.wipBal(j.id) !== 0);
    add('Closed jobs have no WIP left', !badJobs.length, badJobs.length ? badJobs.map(j => j.no + ' ' + F.m(F.wipBal(j.id))).join(', ') : 'OK', 'jobs');
    const orphan = []; [['sal_invoices', 'je'], ['sal_receipts', 'je'], ['pur_bills', 'je'], ['pur_payments', 'je'], ['bnk_vouchers', 'je'], ['sal_deliveries', 'je'], ['pur_grns', 'je'], ['prd_issues', 'je'], ['prd_releases', 'je']].forEach(([c, k]) => F.rows(c).forEach(r => { if (r.status === 'cancelled' || r.status === 'bounced' || !r[k]) return; const j = F.get('acc_journal', r[k]); if (!j || j.void) orphan.push(r.no); }));
    add('Every document has its live ledger entry', !orphan.length, orphan.length ? orphan.slice(0, 8).join(', ') : 'OK');
    const cust = F.sum(F.rows('mst_parties'), p => F.custBal(p.id)), sup = F.sum(F.rows('mst_parties'), p => F.suppBal(p.id));
    add('Customer ledgers = 1200 − 2400', cust === F.drBal({ accs: ['1200', '2400'] }), 'Sum of customers ' + F.m(cust), 'customers');
    add('Supplier ledgers = 2000 − 1260', sup === -F.drBal({ accs: ['2000', '1260'] }), 'Sum of suppliers ' + F.m(sup), 'suppliers');
    const pdc = F.sum(F.live('bnk_cheques').filter(c => c.kind === 'received' && F.chqOpen(c)), c => c.amount), pdi = F.sum(F.live('bnk_cheques').filter(c => c.kind === 'issued' && F.chqOpen(c)), c => c.amount);
    add('Cheques in hand = 1110', pdc === F.bal('1110'), 'Register ' + F.m(pdc) + ' · ledger ' + F.m(F.bal('1110')), 'cheques');
    add('Cheques issued = 2150', pdi === F.bal('2150'), 'Register ' + F.m(pdi) + ' · ledger ' + F.m(F.bal('2150')), 'cheques');
    const un = F.unallocated(from, to), ua = F.sum(un, x => x.total - x.done);
    add('Production costs allocated to jobs', !ua, ua ? F.m(ua) + ' in ' + un.length + ' entries is still a period cost' : 'All allocated', 'alloc', true);
    const late = F.live('bnk_cheques').filter(c => F.chqOpen(c) && c.chqDate < F.addDays(today(), -3));
    add('No cheques waiting past their date', !late.length, late.length ? late.length + ' cheques (' + F.m(F.sum(late, c => c.amount)) + ')' : 'OK', 'cheques', true);
    const grn = F.rows('pur_grns').filter(g => g.status === 'open' && g.date < F.addDays(today(), -30));
    add('GRNs billed within 30 days', !grn.length, grn.length ? grn.map(g => g.no).join(', ') : 'OK', 'grns', true);
    const neg2 = F.cashBank().filter(a => F.bal(a.code) < 0);
    add('Cash and bank are not negative', !neg2.length, neg2.length ? neg2.map(a => a.name + ' ' + F.m(F.bal(a.code))).join(', ') : 'OK', 'cashbank', true);
    const m = to.slice(0, 7), assets = F.rows('acc_assets').filter(a => a.status === 'active' && a.date <= to);
    /* depreciation and asset register checks live in assets.js */
    /* jobs, payroll and staff sub-ledgers */
    const L13 = F.ledger({ a: '1310' }), noJob = L13.filter(l => !l.j);
    add('Work in progress = open jobs (1310)', !noJob.length && F.sum(F.rows('prd_jobs'), j => F.wipBal(j.id)) === F.bal('1310'), noJob.length ? noJob.length + ' WIP lines without a job' : 'Jobs ' + F.m(F.sum(F.rows('prd_jobs'), j => F.wipBal(j.id))) + ' · ledger ' + F.m(F.bal('1310')), 'jobs');
    const pw = F.sum(F.live('prd_logs').filter(l => !l.run), l => l.amount), p2210 = -F.drBal({ a: '2210' });
    add('Unpaid piece work = 2210', pw === p2210, 'Unpaid entries ' + F.m(pw) + ' · ledger ' + F.m(p2210), 'payroll', true);
    const owed = F.sum(F.rows('pay_runs').filter(r => ['posted', 'partial'].includes(r.status)), r => F.sum(r.lines, l => l.net - (l.paid || 0))), p2200 = -F.drBal({ a: '2200' });
    add('Unpaid salaries & wages = 2200', owed === p2200, 'Pay runs ' + F.m(owed) + ' · ledger ' + F.m(p2200), 'payroll', true);
    const emps = F.rows('mst_employees'), adv = F.sum(emps, e => F.advBal(e.id)), lo = F.sum(emps, e => F.loanBal(e.id));
    add('Staff advances & loans = 1250 / 1255', adv === F.bal('1250') && lo === F.bal('1255'), 'Advances ' + F.m(adv) + ' · loans ' + F.m(lo), 'advances');
    const mis = F.rows('acc_journal').filter(j => !j.void && (j.lines || []).some(l => (l.dr || 0) < 0 || (l.cr || 0) < 0 || ((l.dr || 0) && (l.cr || 0))));
    add('Every journal line is a clean debit or credit', !mis.length, mis.length ? mis.slice(0, 5).map(j => j.no).join(', ') : 'OK', 'journal');
    const unb = F.rows('acc_journal').filter(j => !j.void && F.sum(j.lines || [], l => l.dr || 0) !== F.sum(j.lines || [], l => l.cr || 0));
    add('Every journal entry balances', !unb.length, unb.length ? unb.slice(0, 5).map(j => j.no).join(', ') : F.rows('acc_journal').length + ' entries', 'journal');
    const rec = F.rows('acc_recurring').filter(r => r.active !== false && r.mode !== 'budget' && !(r.months || []).includes(m) && !(F.fxPayOnly && F.fxPayOnly(r, m)));
    if (F.rows('acc_recurring').some(r => r.mode !== 'budget')) add('Fixed costs posted for ' + m, !rec.length, rec.length ? rec.map(r => r.name).join(', ') : 'OK', 'recurring', true);
    add('Opening balance equity cleared to capital', !F.bal('3200'), F.bal('3200') ? '3200 holds ' + F.m(-F.drBal({ a: '3200' })) + ' — move it to capital when openings are complete' : 'OK', 'opening', true);
    (F.extraChecks || []).forEach(f => { try { f(out, from, to); } catch (e) { console.warn(e); } });
    return out;
  };

  F.route('health', {
    title: 'Books Check', render() {
      const c = F.checks(), bad = c.filter(x => !x.ok && !x.warn), w = c.filter(x => !x.ok && x.warn);
      return F.head('Books check', '<button class="btn" data-act="go" data-id="health">Run again</button>', 'Plain rules that prove the books: ledger = stock records = sub-ledgers = registers.')
        + `<div class="kpis">${F.kpi('Passed', c.filter(x => x.ok).length, 'of ' + c.length, 'ok')}${F.kpi('Errors', bad.length, '', bad.length ? 'err' : 'ok')}${F.kpi('Warnings', w.length, '', w.length ? 'warn' : 'ok')}</div>`
        + `<div class="card"><ul class="chk">${c.map(x => `<li>${x.ok ? '✅' : x.warn ? '⚠️' : '❌'}<div style="flex:1"><b>${x.t}</b><br><small class="muted">${F.esc(x.d)}</small></div>${x.fix ? `<button class="btn sm p" data-act="${x.fix}">🔧 Fix it</button> ` : ''}${x.go ? `<a class="btn sm" href="#/${x.go}">Open</a>` : ''}</li>`).join('')}</ul></div>`;
    }
  });
  F.act.go = id => F.go(id);

  F.route('dashboard', {
    title: 'Dashboard', render() {
      const ms = F.monthStart(), p = F.pnl(ms, today()), cash = F.sum(F.cashBank(), a => F.bal(a.code));
      const recv = F.drBal({ accs: ['1200', '2400'] }), pay = -F.drBal({ accs: ['2000', '1260'] });
      const due = F.live('bnk_cheques').filter(c => F.chqOpen(c) && c.chqDate <= F.addDays(today(), 7));
      const od = F.live('sal_invoices').filter(i => F.docDueDate(i) < today() && F.invStatus(i) !== 'paid');
      const low = F.rows('mst_items').filter(i => i.cat !== F.FG && i.min > 0 && i.active !== false && F.stock(i.id, '').qty <= i.min);
      const jobs = F.openJobs(), late = jobs.filter(j => j.due && j.due < today());
      const chk = F.checks(), errs = chk.filter(c => !c.ok && !c.warn), warns = chk.filter(c => !c.ok && c.warn);
      /* 6-month income vs expenses */
      const months = []; for (let i = 5; i >= 0; i--) { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - i); const m = new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 7); const x = F.pnl(m + '-01', F.monthEnd(m + '-01')); months.push({ m, rev: x.rev + x.oth, net: x.net }); }
      const mx = Math.max(1, ...months.map(x => Math.max(Math.abs(x.rev), Math.abs(x.net))));
      return `<div class="kpis">${F.kpi('Sales this month', F.rs(p.rev), F.live('sal_invoices').filter(i => i.date >= ms && !i.opening && !i.charge).length + ' invoices')}${F.kpi('Profit this month', F.rs(p.net), 'gross ' + F.m(p.gross), p.net < 0 ? 'err' : 'ok')}${F.kpi('Cash & bank', F.rs(cash), F.cashBank().length + ' accounts')}${F.kpi('Customers owe', F.rs(recv), od.length + ' overdue', od.length ? 'warn' : '')}${F.kpi('We owe suppliers', F.rs(pay))}${F.kpi('Stock', F.rs(F.bal('1300') + F.bal('1320')), 'WIP ' + F.m(F.bal('1310')))}</div>
      <div class="cols"><div class="card"><h3>Last 6 months — income vs profit</h3>${months.map(x => `<div style="display:grid;grid-template-columns:70px 1fr 110px;gap:8px;align-items:center;margin:6px 0"><small>${x.m}</small><div><div class="bar"><i style="width:${Math.abs(x.rev) / mx * 100}%"></i></div><div class="bar" style="margin-top:3px"><i style="width:${Math.abs(x.net) / mx * 100}%;background:${x.net < 0 ? 'var(--er)' : 'var(--ok)'}"></i></div></div><small class="r">${F.m(x.rev)}<br><span class="${x.net < 0 ? 'bad' : 'good'}">${F.m(x.net)}</span></small></div>`).join('')}</div>
      <div class="card"><h3>Needs attention</h3><ul class="chk">
        ${errs.map(c => `<li>❌ <a href="#/health">${c.t}</a></li>`).join('')}
        ${due.length ? `<li>🏦 <a href="#/cheques">${due.length} cheques due within 7 days (${F.m(F.sum(due, c => c.amount))})</a></li>` : ''}
        ${od.length ? `<li>⏰ <a href="#/invoices">${od.length} overdue invoices</a></li>` : ''}
        ${late.length ? `<li>🏭 <a href="#/jobs">${late.length} jobs past due date</a></li>` : ''}
        ${low.length ? `<li>📦 <a href="#/stock">${low.length} materials at or below re-order level</a></li>` : ''}
        ${warns.map(c => `<li>⚠️ <a href="#/${c.go || 'health'}">${c.t}</a> <small class="muted">${F.esc(c.d)}</small></li>`).join('')}
        ${!errs.length && !due.length && !od.length && !late.length && !low.length && !warns.length ? '<li>✅ Everything is in order.</li>' : ''}</ul></div></div>
      <div class="card"><h3>Quick actions</h3><div class="pa"><button class="btn edit" data-act="invNew">New invoice</button><button class="btn edit" data-act="rcNew">Receive money</button><button class="btn edit" data-act="billNew">Supplier bill</button><button class="btn edit" data-act="payNew">Pay supplier</button><button class="btn edit" data-act="vNew" data-id="payment">Expense / payment</button><button class="btn edit" data-act="jobNew">New job</button><button class="btn edit" data-act="logNew">Daily production</button><button class="btn edit" data-act="dnNew">Delivery note</button></div></div>
      <div class="card"><h3>Open jobs</h3>${F.table([['Job', j => `<a href="#" data-act="jobView" data-id="${j.id}">${j.no}</a> ${F.esc(j.title || '')}`], ['Due', j => `<span class="${j.due && j.due < today() ? 'bad' : ''}">${F.fd(j.due)}</span>`], ['Progress', j => `<div class="bar" style="width:140px"><i style="width:${Math.min(100, F.jobReleased(j.id) / Math.max(1, j.pairs) * 100)}%"></i></div><small>${F.jobReleased(j.id)} / ${j.pairs} pairs</small>`], ['WIP', j => F.m(F.wipBal(j.id)), 'r']], jobs, { filter: false, empty: 'No open jobs.' })}</div>`;
    }
  });
})(window.F);
