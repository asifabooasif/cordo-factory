/* ============================================================================
   ACCOUNT CENTRE — one screen per customer / supplier, everything connected
   · Header: contact, credit terms, quick actions (invoice, quotation, receipt
     / bill, order, payment, statement, WhatsApp reminder, set-off, edit).
   · Figures: balance, overdue, not yet due, advance, cheques in hand / issued,
     credit limit used, average days to pay, this year's sales / purchases.
   · Ageing strip for this party (by due date).
   · Tabs: Open documents (receive / pay straight from the list) · Statement
     (any date range, running balance, print / CSV / WhatsApp) · All documents
     · Cheques · 12-month trend.
   · Set-off: clear a customer balance against a supplier balance (same
     business on both sides) — Dr 2000 / Cr 1200, matched to the oldest
     invoices and bills, cancellable.
   · Credit control: warn or block new invoices / delivery notes for customers
     over their credit limit or with invoices overdue more than N days.
   Every customer / supplier name in lists and ageing opens this screen.
   ============================================================================ */
(F => {
  const esc = F.esc, m = F.m, today = () => F.today();
  const COL = { invoice: 'sal_invoices', receipt: 'sal_receipts', sreturn: 'sal_returns', bill: 'pur_bills', payment: 'pur_payments', preturn: 'pur_returns' };
  const B = ['Not due', '1–30', '31–60', '61–90', '90+'];
  const bk = od => od <= 0 ? 0 : od <= 30 ? 1 : od <= 60 ? 2 : od <= 90 ? 3 : 4;
  const isCust = p => p.type !== 'supplier', isSupp = p => p.type !== 'customer';

  /* figures for one side of a party */
  F.partySide = (pid, cust) => {
    const docs = cust ? F.openInvoices(pid) : F.openBills(pid), td = today(), b = [0, 0, 0, 0, 0];
    docs.forEach(d => { d.late = F.days(d.dueDate, td); b[bk(d.late)] += d.due; });
    const bal = cust ? F.custBal(pid) : F.suppBal(pid), open = F.sum(docs, d => d.due), over = docs.filter(d => d.late > 0);
    const chq = F.live('bnk_cheques').filter(c => c.party === pid && F.chqOpen(c) && c.kind === (cust ? 'received' : 'issued'));
    const fy = F.fyStart(), dcol = cust ? 'sal_invoices' : 'pur_bills', pcol = cust ? 'sal_receipts' : 'pur_payments';
    const pays = F.live(pcol).filter(r => r.party === pid).sort((a, c) => c.date.localeCompare(a.date));
    let w = 0, wd = 0; pays.forEach(r => (r.alloc || []).forEach(a => { const d = F.get(dcol, a.doc); if (d && !d.opening) { w += a.amt; wd += a.amt * Math.max(0, F.days(d.date, r.date)); } }));
    return { cust, docs, b, bal, open, adv: Math.min(0, bal - open), over, overAmt: F.sum(over, d => d.due), chq, chqAmt: F.sum(chq, c => c.amount),
      year: F.sum(F.live(dcol).filter(d => d.party === pid && !d.opening && d.date >= fy), d => d.total), paidYear: F.sum(pays.filter(r => r.date >= fy), r => r.amount || 0),
      avgDays: w ? Math.round(wd / w) : null, last: pays[0], oldest: over.length ? over[0] : null };
  };

  const acts = p => { const c = isCust(p), s = isSupp(p), b = (a, l, cls, id) => `<button class="btn ${cls || ''}" data-act="${a}" data-id="${id == null ? p.id : id}">${l}</button>`;
    return (c ? b('pcInv', '+ Invoice', 'p') + b('pcQt', '+ Quotation') + b('rcNew', '+ Receipt') : '') + (s ? b('pcBill', '+ Bill', c ? '' : 'p') + b('pcPo', '+ Purchase order') + b('payNew', '+ Payment') : '')
      + b('pcStmt', '🖨 Statement') + (c ? b('waRem', '💬 Remind') : '') + b('soNew', '⇄ Set-off') + b('partyEdit', 'Edit') + `<a class="btn" href="#/ledgers?p=${p.id}">Ledger</a><button class="btn" data-act="pcHome">All accounts</button>`; };

  const sideCard = (p, x) => { const lim = x.cust && p.creditLimit, used = lim ? Math.round(Math.max(0, x.bal) * 100 / p.creditLimit) : 0, tot = F.sum(x.b) || 1;
    return `<div class="pcside"><h3>${x.cust ? '🏪 As a customer' : '🏭 As a supplier'}</h3><div class="kpis">
      ${F.kpi(x.bal < 0 ? (x.cust ? 'Advance with us' : 'Paid to them in advance') : (x.cust ? 'Owes us' : 'We owe'), F.rs(Math.abs(x.bal)), x.open ? m(x.open) + ' in ' + x.docs.length + (x.cust ? ' invoices' : ' bills') : 'nothing open', x.bal < 0 ? 'ok' : '')}
      ${F.kpi('Overdue', F.rs(x.overAmt), x.over.length ? x.over.length + ' · oldest ' + x.oldest.late + ' days late' : 'none', x.overAmt ? 'err' : 'ok')}
      ${F.kpi(x.cust ? 'Cheques in hand' : 'Our cheques not cleared', F.rs(x.chqAmt), x.chq.length ? x.chq.length + ' · next ' + F.fd(x.chq.map(c => c.chqDate || c.date).sort()[0]) : '')}
      ${F.kpi(x.cust ? 'Sales this year' : 'Purchases this year', F.rs(x.year), (x.cust ? 'received ' : 'paid ') + m(x.paidYear))}
      ${F.kpi(x.cust ? 'Pays in (average)' : 'We pay in (average)', x.avgDays == null ? '–' : x.avgDays + ' days', p.creditDays ? 'terms ' + p.creditDays + ' days' : 'no credit terms set', x.avgDays != null && p.creditDays && x.avgDays > p.creditDays ? 'warn' : '')}
      ${lim ? F.kpi('Credit limit used', used + '%', m(Math.max(0, x.bal)) + ' of ' + m(p.creditLimit), used > 100 ? 'err' : used > 80 ? 'warn' : 'ok') : ''}</div>
      ${x.open ? `<div class="agebar">${B.map((l, i) => x.b[i] ? `<div class="${i >= 3 ? 'bad' : i >= 2 ? 'warn' : ''}" style="flex:${x.b[i] / tot}"><small>${l}</small><b>${m(x.b[i])}</b></div>` : '').join('')}</div>` : ''}
      ${x.last ? `<p class="sm muted">Last ${x.cust ? 'receipt' : 'payment'}: ${esc(x.last.no)} · ${F.fd(x.last.date)} · ${m(x.last.amount)} (${F.tenderText ? F.tenderText(x.last, true).replace(/<[^>]+>/g, '') : ''})</p>` : ''}</div>`; };

  const openTab = (p, x) => F.table([[x.cust ? 'Invoice' : 'Bill', d => `<a href="#" data-act="docFile" data-id="${x.cust ? 'sal_invoices' : 'pur_bills'}|${d.id}">${esc(d.no)}</a>${d.ref && !String(d.no).includes(d.ref) ? ' <small class="muted">' + esc(d.ref) + '</small>' : ''}${d.opening ? ' ' + F.badge('opening', 'b') : ''}`], ['Date', d => F.fd(d.date)], ['Due', d => F.fd(d.dueDate)],
    ['Status', d => d.late > 0 ? `<b class="bad">${d.late} days late</b>` : `<span class="good">due in ${-d.late} days</span>`], ['Total', d => m(d.total), 'r'], ['Paid', d => m(d.total - d.due), 'r'], ['Still open', d => `<b>${m(d.due)}</b>`, 'r', ds => m(F.sum(ds, d => d.due))]], x.docs, { empty: 'Nothing open — all settled.', filter: false })
    + (x.docs.length ? `<div class="pa"><button class="btn p" data-act="${x.cust ? 'rcNew' : 'payNew'}" data-id="${p.id}">${x.cust ? 'Receive payment' : 'Pay'} — ${m(x.open)}</button>${x.adv < 0 ? ` <button class="btn" data-act="pcUseAdv" data-id="${p.id}|${x.cust ? 'c' : 's'}">Use the advance ${m(-x.adv)} against these</button>` : ''}</div>` : '');

  const stmtRows = (pid, cust, from, to) => { const accs = cust ? ['1200', '2400'] : ['2000', '1260'], sg = cust ? 1 : -1, open = sg * F.drBal({ p: pid, accs, to: F.addDays(from, -1) }); let run = open;
    const C = F.cleanLines(F.ledger({ p: pid, accs, from, to })); F.S._pstC = C;
    const rows = (F.showVoid() ? F.ledger({ p: pid, accs, from, to }) : C.lines).map(l => { run += sg * (l.dr - l.cr); const src = l.je.src || {}; return { date: l.date, no: src.no || l.je.no, col: COL[src.t], id: src.id, narr: l.je.narr + (l.memo && !/^OB-/.test(l.memo) ? ' — ' + l.memo : ''), dr: l.dr, cr: l.cr, run }; });
    return { open, rows, close: run }; };
  const stmtTab = (p, x) => { const S = F.S._pst || (F.S._pst = { from: F.fyStart(), to: today() }), st = stmtRows(p.id, x.cust, S.from, S.to);
    return `<div class="pbar"><label class="sm">From <input type="date" id="pst_f" value="${S.from}" data-on="pstD"></label><label class="sm">To <input type="date" id="pst_t" value="${S.to}" data-on="pstD"></label><button class="btn sm" data-act="pcStmt" data-id="${p.id}|${x.cust ? 'c' : 's'}">🖨 Print</button><button class="btn sm" data-act="pcCsv" data-id="${p.id}|${x.cust ? 'c' : 's'}">CSV</button></div>${F.voidBar(F.S._pstC || { hidden: 0 })}
      <table class="tbl"><tr><th>Date</th><th>Ref</th><th>Details</th><th class="r">${x.cust ? 'Invoiced (Dr)' : 'Paid / returned (Dr)'}</th><th class="r">${x.cust ? 'Received (Cr)' : 'Billed (Cr)'}</th><th class="r">Balance</th></tr><tr class="sub"><td colspan="5">Opening balance ${F.fd(S.from)}</td><td class="r">${m(st.open)}</td></tr>
      ${st.rows.map(r => `<tr><td>${F.fd(r.date)}</td><td>${r.col && r.id ? `<a href="#" data-act="docFile" data-id="${r.col}|${r.id}">${esc(r.no)}</a>` : esc(r.no)}</td><td>${esc(r.narr)}</td><td class="r">${r.dr ? m(r.dr) : ''}</td><td class="r">${r.cr ? m(r.cr) : ''}</td><td class="r">${m(r.run)}</td></tr>`).join('')}
      <tr class="tot"><td colspan="5">Closing balance ${F.fd(S.to)} — ${st.close >= 0 ? (x.cust ? 'due from customer' : 'due to supplier') : 'advance'}</td><td class="r">${m(st.close)}</td></tr></table>`; };

  const docsTab = (p, x) => { const L = []; const add = (col, t, amt, extra) => F.rows(col).filter(d => d.party === p.id).forEach(d => L.push({ col, t, d, amt: amt(d), extra: extra ? extra(d) : '' }));
    if (x.cust) { add('sal_quotes', 'Quotation', d => d.total || 0); add('sal_deliveries', 'Delivery note', d => d.total || 0); add('sal_invoices', 'Invoice', d => d.total); add('sal_receipts', 'Receipt', d => d.amount, d => F.tenderText ? F.tenderText(d, true).replace(/<[^>]+>/g, '') : ''); add('sal_returns', 'Return', d => d.total || 0); }
    else { add('pur_orders', 'Purchase order', d => d.total || 0); add('pur_grns', 'GRN', d => d.total || d.value || 0); add('pur_bills', 'Bill', d => d.total, d => d.ref || ''); add('pur_payments', 'Payment', d => d.amount, d => F.tenderText ? F.tenderText(d, true).replace(/<[^>]+>/g, '') : ''); add('pur_returns', 'Return', d => d.total || 0); }
    F.rows('bnk_vouchers').filter(v => v.kind === 'setoff' && (v.party === p.id || v.party2 === p.id)).forEach(v => L.push({ col: 'bnk_vouchers', t: 'Set-off', d: v, amt: v.total, extra: F.pname(v.party) + ' ⇄ ' + F.pname(v.party2) }));
    L.sort((a, b) => b.d.date.localeCompare(a.d.date) || String(b.d.no).localeCompare(String(a.d.no)));
    return F.table([['Date', r => F.fd(r.d.date)], ['Type', r => r.t], ['No', r => r.col === 'bnk_vouchers' ? esc(r.d.no) : `<a href="#" data-act="docFile" data-id="${r.col}|${r.d.id}">${esc(r.d.no)}</a>`], ['Details', r => esc(r.extra || '')], ['Amount', r => m(r.amt), 'r'], ['Status', r => F.stBadge ? F.stBadge(r.d.status || 'posted') : esc(r.d.status || '')], ['', r => r.col === 'bnk_vouchers' && r.d.status === 'posted' ? `<button class="btn sm d edit" data-act="soCancel" data-id="${r.d.id}">Cancel</button>` : '']], L, { empty: 'No documents yet.' }); };

  const chqTab = (p) => F.table([['Cheque', c => esc(c.no)], ['Bank', c => esc(c.bank || '')], ['Type', c => c.kind === 'issued' ? 'Our cheque' : 'Received'], ['Cheque date', c => F.fd(c.chqDate || c.date)], ['Ref', c => esc(c.ref || '')], ['Amount', c => m(c.amount), 'r'], ['Status', c => F.stBadge ? F.stBadge(c.status) : c.status]], F.rows('bnk_cheques').filter(c => c.party === p.id).sort((a, b) => (b.chqDate || b.date).localeCompare(a.chqDate || a.date)), { empty: 'No cheques.' });

  const trendTab = (p, x) => { const months = []; let d = new Date(today().slice(0, 7) + '-01T00:00:00'); for (let i = 0; i < 12; i++) { months.unshift(d.toISOString().slice(0, 7)); d.setMonth(d.getMonth() - 1); }
    const dcol = x.cust ? 'sal_invoices' : 'pur_bills', pcol = x.cust ? 'sal_receipts' : 'pur_payments', a = months.map(mo => F.sum(F.live(dcol).filter(v => v.party === p.id && !v.opening && v.date.slice(0, 7) === mo), v => v.total)), b = months.map(mo => F.sum(F.live(pcol).filter(v => v.party === p.id && v.date.slice(0, 7) === mo), v => v.amount || 0)), mx = Math.max(1, ...a, ...b);
    return `<div class="pctrend">${months.map((mo, i) => `<div title="${mo}: ${x.cust ? 'sold' : 'bought'} ${m(a[i])}, ${x.cust ? 'received' : 'paid'} ${m(b[i])}"><div class="bars"><i class="a" style="height:${a[i] * 100 / mx}%"></i><i class="b" style="height:${b[i] * 100 / mx}%"></i></div><small>${mo.slice(5)}/${mo.slice(2, 4)}</small></div>`).join('')}</div><p class="sm muted"><span class="dot a"></span> ${x.cust ? 'Invoiced' : 'Billed'} · <span class="dot b"></span> ${x.cust ? 'Received' : 'Paid'} — last 12 months. Total ${m(F.sum(a))} / ${m(F.sum(b))}.</p>`; };

  F.route('party', { title: 'Account Centre', render() {
    const s = F.st('party', { tab: 'open', side: 'c' }); if (F.qs('id')) { s.id = F.qs('id'); history.replaceState(null, '', '#/party'); }
    const p = s.id && F.party(s.id);
    const pick = `<div class="pbar"><div style="min-width:320px">${F.combo ? F.combo('pc_p', F.partyItems(), s.id || '', { on: 'pcPick', ph: 'Find a customer or supplier…' }) : ''}</div></div>`;
    if (!p) { const top = F.rows('mst_parties').filter(x => x.active !== false).map(x => ({ x, b: Math.abs((isCust(x) ? F.custBal(x.id) : 0)) + Math.abs(isSupp(x) ? F.suppBal(x.id) : 0) })).sort((a, b) => b.b - a.b).slice(0, 24);
      return F.head('Account Centre', '', 'Everything about one customer or supplier on one screen.') + pick + `<div class="pcgrid">${top.map(({ x }) => `<a class="card pccard" href="#/party?id=${x.id}"><b>${esc(x.name)}</b><small class="muted">${x.type}</small>${isCust(x) ? (b => `<span class="${b < 0 ? 'good' : ''}">${b < 0 ? 'advance with us ' + m(-b) : 'owes ' + m(b)}</span>`)(F.custBal(x.id)) : ''}${isSupp(x) ? (b => `<span>${b < 0 ? 'paid in advance ' + m(-b) : 'we owe ' + m(b)}</span>`)(F.suppBal(x.id)) : ''}</a>`).join('')}</div>`; }
    const both = isCust(p) && isSupp(p), side = both ? s.side : isCust(p) ? 'c' : 's', x = F.partySide(p.id, side === 'c');
    const other = both ? null : F.rows('mst_parties').find(o => o.id !== p.id && o.name.trim().toLowerCase() === p.name.trim().toLowerCase());
    let h = F.head(esc(p.name), acts(p), [p.code, p.type === 'both' ? 'customer & supplier' : p.type, p.phone, p.email, p.address].filter(Boolean).map(esc).join(' · ')) + pick;
    if (other) h += `<div class="note sm">${esc(p.name)} is also a ${other.type} (${esc(other.code || '')}). <a href="#/party?id=${other.id}">Open that account</a> · <a href="#" data-act="soNew" data-id="${p.id}">Set off the two balances</a></div>`;
    if (both) h += `<div class="pbar">${[['c', '🏪 Customer side'], ['s', '🏭 Supplier side']].map(([k, l]) => `<button class="btn sm ${side === k ? 'p' : ''}" data-act="pcSide" data-id="${k}">${l}</button>`).join('')}<span class="sm muted">Net: ${(() => { const n = F.custBal(p.id) - F.suppBal(p.id); return n >= 0 ? 'they owe us ' + m(n) : 'we owe them ' + m(-n); })()}</span></div>`;
    h += sideCard(p, x);
    h += F.tabs('party', [['open', 'Open ' + (x.cust ? 'invoices' : 'bills') + (x.docs.length ? ' (' + x.docs.length + ')' : '')], ['stmt', 'Statement'], ['docs', 'All documents'], ['chq', 'Cheques' + (x.chq.length ? ' (' + x.chq.length + ')' : '')], ['trend', '12 months']], s.tab);
    h += '<div class="card">' + (s.tab === 'stmt' ? stmtTab(p, x) : s.tab === 'docs' ? docsTab(p, x) : s.tab === 'chq' ? chqTab(p) : s.tab === 'trend' ? trendTab(p, x) : openTab(p, x)) + '</div>';
    return h; } });

  F.on.pcPick = el => { const v = el.dataset ? el.dataset.value : el.value; if (v) { F.st('party').id = v; F.render(); } };
  F.act.pcHome = () => { F.st('party').id = ''; F.render(); };
  F.act.pcSide = k => { F.st('party').side = k; F.render(); };
  F.on.pstD = () => { const S = F.S._pst || (F.S._pst = {}); S.from = F.val('pst_f') || F.fyStart(); S.to = F.val('pst_t') || today(); F.render(); };
  const after = f => setTimeout(f, 40);
  F.act.pcInv = pid => F.act.invNew(null, null, null, { party: pid });
  F.act.pcQt = pid => { F.act.qtNew && F.act.qtNew(); after(() => { const el = F.$('qt_p'); if (el) { el.dataset.value = pid; el.value = F.pname(pid); } }); };
  F.act.pcBill = pid => F.act.billNew(null, null, null, { party: pid });
  F.act.pcPo = pid => { F.act.poNew && F.act.poNew(); after(() => { const el = F.$('po_p'); if (el) { el.dataset.value = pid; el.value = F.pname(pid); } }); };
  F.act.pcUseAdv = v => { const [pid, k] = v.split('|'), c = k === 'c', adv = Math.max(0, c ? -F.drBal({ p: pid, a: '2400' }) : F.drBal({ p: pid, a: '1260' })), open = F.sum(c ? F.openInvoices(pid) : F.openBills(pid), d => d.due), amt = Math.min(adv, open);
    if (!(amt > 0)) return F.toast('No advance to use, or nothing open', 'warn');
    if (c) F.act.rcNew(pid); else F.act.payNew(pid); F.tenderSet(c ? 'rc' : 'py', [{ m: 'advance', amt }]); };

  /* ---------- statement (print / CSV) ---------- */
  const sideOf = (pid, k) => { const p = F.party(pid); return k ? k === 'c' : (F.st('party').id === pid && p.type === 'both' ? F.st('party').side !== 's' : isCust(p)); };
  F.act.pcStmt = v => { const [pid, k] = String(v).split('|'), p = F.party(pid), cust = sideOf(pid, k), S = F.S._pst && F.st('party').id === pid ? F.S._pst : { from: F.fyStart(), to: today() }, st = stmtRows(pid, cust, S.from, S.to), x = F.partySide(pid, cust);
    F.print('Statement of Account', `<table style="border:0"><tr><td style="border:0"><b>${esc(p.name)}</b><br>${esc(p.address || '')}${p.phone ? '<br>' + esc(p.phone) : ''}</td><td style="border:0" class="r">Period ${F.fd(S.from)} – ${F.fd(S.to)}<br>Printed ${F.fd(today())}${p.creditDays ? '<br>Credit terms ' + p.creditDays + ' days' : ''}</td></tr></table>
      <table><tr><th>Date</th><th>Ref</th><th>Details</th><th class="r">Debit</th><th class="r">Credit</th><th class="r">Balance</th></tr><tr><td colspan="5">Opening balance</td><td class="r">${m(st.open)}</td></tr>${st.rows.map(r => `<tr><td>${F.fd(r.date)}</td><td>${esc(r.no)}</td><td>${esc(r.narr)}</td><td class="r">${r.dr ? m(r.dr) : ''}</td><td class="r">${r.cr ? m(r.cr) : ''}</td><td class="r">${m(r.run)}</td></tr>`).join('')}<tr class="tot"><td colspan="5">Balance ${st.close >= 0 ? (cust ? 'due from you' : 'due to you') : 'in advance'}</td><td class="r">${m(Math.abs(st.close))}</td></tr></table>
      ${x.docs.length ? `<h3>Open ${cust ? 'invoices' : 'bills'}</h3><table><tr><th>No</th><th>Date</th><th>Due</th><th class="r">Days late</th><th class="r">Open</th></tr>${x.docs.map(d => `<tr><td>${esc(d.no)}</td><td>${F.fd(d.date)}</td><td>${F.fd(d.dueDate)}</td><td class="r">${d.late > 0 ? d.late : ''}</td><td class="r">${m(d.due)}</td></tr>`).join('')}</table>
      <table><tr>${B.map(l => `<th class="r">${l}</th>`).join('')}<th class="r">Total</th></tr><tr>${x.b.map(v => `<td class="r">${m(v)}</td>`).join('')}<td class="r"><b>${m(x.open)}</b></td></tr></table>` : ''}
      ${x.chq.length ? `<p>${cust ? 'Cheques received, not yet cleared' : 'Our cheques not yet cleared'}: ${x.chq.map(c => esc(c.no) + ' (' + F.fd(c.chqDate || c.date) + ') ' + m(c.amount)).join(', ')}</p>` : ''}`); };
  F.act.stmt = id => F.act.pcStmt(id);
  F.act.pcCsv = v => { const [pid, k] = v.split('|'), S = F.S._pst || { from: F.fyStart(), to: today() }, st = stmtRows(pid, k === 'c', S.from, S.to);
    const csv = [['Date', 'Ref', 'Details', 'Debit', 'Credit', 'Balance'], ['', '', 'Opening balance', '', '', F.dc ? F.dc(st.open) : st.open / 100]].concat(st.rows.map(r => [r.date, r.no, r.narr, r.dr / 100, r.cr / 100, r.run / 100])).map(r => r.map(c => '"' + String(c).replace(/"/g, '""') + '"').join(',')).join('\n');
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' })); a.download = 'Statement ' + F.pname(pid).replace(/[^\w ]/g, '') + '.csv'; a.click(); };

  /* ---------- set-off (customer balance against supplier balance) ---------- */
  F.act.soNew = pid => { const p = F.party(pid) || {}, twin = F.rows('mst_parties').find(o => o.id !== pid && o.name.trim().toLowerCase() === String(p.name || '').trim().toLowerCase());
    const c = isCust(p) ? pid : twin && isCust(twin) ? twin.id : '', s = isSupp(p) ? pid : twin && isSupp(twin) ? twin.id : '';
    F.modal('Set-off — customer against supplier', `<p class="sm">Use this when the same business buys from you and sells to you. The amount comes off what <b>they owe you</b> and off what <b>you owe them</b>; no money moves. It is matched to the oldest invoices and bills.</p>
      <div class="row2">${F.fld('Customer (owes us)', F.combo('so_c', F.partyItems('customer'), c, { on: 'soCalc' }))}${F.fld('Supplier (we owe)', F.combo('so_s', F.partyItems('supplier'), s, { on: 'soCalc' }))}</div>
      <div class="row3">${F.fld('Date', F.inp('so_d', today(), { type: 'date' }))}${F.fld('Amount to set off', F.inp('so_a', '', { cls: 'r' }))}${F.fld('Note', F.inp('so_n', ''))}</div><div id="so_info" class="sm"></div>`,
      `<button class="btn" data-act="close">Cancel</button><button class="btn p" data-act="soSave">Post set-off</button>`, 'md');
    after(() => F.on.soCalc()); };
  const comboV = id => { const el = F.$(id); return el ? (el.dataset.value || '') : ''; };
  F.on.soCalc = () => { const c = comboV('so_c'), s = comboV('so_s'), i = F.$('so_info'); if (!i) return; if (!c || !s) { i.innerHTML = '<span class="muted">Choose both.</span>'; return; }
    const cb = F.custBal(c), sb = F.suppBal(s), mx = Math.max(0, Math.min(cb, sb)); i.innerHTML = `${esc(F.pname(c))} owes us <b>${m(cb)}</b> · we owe ${esc(F.pname(s))} <b>${m(sb)}</b> · most that can be set off <b>${m(mx)}</b>`; if (F.$('so_a') && !F.$('so_a').value && mx) F.$('so_a').value = F.dc ? F.dc(mx) : (mx / 100).toFixed(2); };
  F.act.soSave = () => F.run('so', t => { const c = comboV('so_c'), s = comboV('so_s'), date = F.val('so_d') || today(), amt = F.c(F.val('so_a'));
    if (!c || !s) throw new Error('Choose the customer and the supplier'); if (!(amt > 0)) throw new Error('Enter the amount');
    const cb = F.custBal(c), sb = F.suppBal(s); if (amt > cb) throw new Error(F.pname(c) + ' owes only ' + m(cb)); if (amt > sb) throw new Error('We owe ' + F.pname(s) + ' only ' + m(sb));
    const alloc = []; let r = amt; F.openInvoices(c).forEach(d => { if (r <= 0) return; const a = Math.min(r, d.due); alloc.push({ doc: d.id, no: d.no, amt: a, k: 'inv' }); r -= a; });
    r = amt; F.openBills(s).forEach(d => { if (r <= 0) return; const a = Math.min(r, d.due); alloc.push({ doc: d.id, no: d.no, amt: a, k: 'bill' }); r -= a; });
    const id = F.uid(), no = t.no('SO'), src = { t: 'voucher', id, no }, note = F.val('so_n');
    const je = t.post({ date, narr: 'Set-off ' + F.pname(c) + ' ⇄ ' + F.pname(s) + (note ? ' — ' + note : ''), src, lines: [{ a: '2000', dr: amt, p: s, memo: 'set-off ' + no }, { a: '1200', cr: amt, p: c, memo: 'set-off ' + no }] });
    t.put('bnk_vouchers', { id, no, kind: 'setoff', date, party: c, party2: s, payee: F.pname(c) + ' ⇄ ' + F.pname(s), acc: '', lines: [{ a: '2000', memo: 'set-off with ' + F.pname(c) }], total: amt, alloc, je: je.id, note, status: 'posted' });
    t.audit('post', 'bnk_vouchers', no, 'set-off ' + m(amt)); }, 'Set-off posted').then(ok => { if (ok !== false) { F.close(); F.render(); } });
  F.act.soCancel = id => { if (!F.ask('Cancel this set-off? Both balances go back as they were.')) return; F.run('soc', t => { const v = F.get('bnk_vouchers', id); t.voidJe(v.je); t.put('bnk_vouchers', Object.assign(F.clone(v), { status: 'cancelled' })); t.audit('cancel', 'bnk_vouchers', v.no); }, 'Set-off cancelled').then(() => F.render()); };
  const vp = F.act.vPrint; F.act.vPrint = id => { const v = F.get('bnk_vouchers', id); if (v && v.kind === 'setoff') return F.print('Set-off ' + v.no, `<p><b>${esc(v.no)}</b> · ${F.fd(v.date)}</p><p>${esc(v.payee)} — ${m(v.total)}</p><table><tr><th>Document</th><th class="r">Amount</th></tr>${(v.alloc || []).map(a => `<tr><td>${esc(a.no)}</td><td class="r">${m(a.amt)}</td></tr>`).join('')}</table>${v.note ? '<p>' + esc(v.note) + '</p>' : ''}`); return vp(id); };

  /* ---------- credit control ---------- */
  const CC = () => (F.setting && F.setting('credit')) || { mode: 'warn', overdue: 0 };
  F.creditStop = pid => { const p = F.party(pid) || {}, c = CC(); if (c.mode === 'off') return ''; const bal = F.custBal(pid), why = [];
    if (p.creditLimit && bal > p.creditLimit) why.push('over the credit limit (' + m(bal) + ' of ' + m(p.creditLimit) + ')');
    if (c.overdue > 0) { const od = F.openInvoices(pid).filter(d => F.days(d.dueDate, today()) > c.overdue); if (od.length) why.push(od.length + ' invoice(s) more than ' + c.overdue + ' days overdue (' + m(F.sum(od, d => d.due)) + ')'); }
    return why.join(' and '); };
  const guard = (act, field) => { const f = F.act[act]; if (!f) return; F.act[act] = function () { const pid = comboV(field) || (F.$(field) && F.$(field).value); const why = pid && F.creditStop(pid), c = CC();
    if (why) { if (c.mode === 'block' && !(F.isOwner && F.isOwner())) { F.toast(F.pname(pid) + ' is ' + why + '. Credit control is set to block — receive payment first or ask the owner.', 'err'); return; } if (!F.ask(F.pname(pid) + ' is ' + why + '.\n\nContinue anyway?')) return; }
    return f.apply(this, arguments); }; };
  guard('invSave', 'iv_p'); guard('dnSave', 'dn_p');
  F.act.ccSet = () => { const c = CC(); F.modal('Credit control', `<p class="sm">Checked when a sales invoice or delivery note is saved. Credit limit and credit days are set on each customer (Edit).</p>${F.fld('When a customer is over the limit or overdue', F.sel('cc_m', [['warn', 'Warn and ask'], ['block', 'Block (owner / admin can still continue)'], ['off', 'Do nothing']], c.mode))}${F.fld('Count as overdue after (days past the due date, 0 = only the credit limit)', F.inp('cc_o', c.overdue || 0, { type: 'number' }))}`, `<button class="btn" data-act="close">Cancel</button><button class="btn p" data-act="ccSave">Save</button>`, 'sm'); };
  F.act.ccSave = () => F.run('cc', t => { t.put('sys_settings', Object.assign(F.clone(F.get('sys_settings', 'main') || { id: 'main' }), { credit: { mode: F.val('cc_m'), overdue: +F.val('cc_o') || 0 } })); }, 'Credit control saved').then(() => { F.close(); F.render(); });

  /* ---------- connect: names open the Account Centre ---------- */
  ['customers', 'suppliers'].forEach(r => { const R = F.routes[r]; if (!R) return; const base = R.render; R.render = function () { let h = base.apply(this, arguments).replace(/href="#\/ledgers\?p=([\w-]+)"/g, 'href="#/party?id=$1"'); if (r === 'customers') h = h.replace(/(data-act="partyNew" data-id="customer">[^<]*<\/button>)/, '$1 <button class="btn" data-act="ccSet">Credit control</button> <button class="btn" data-act="soNew" data-id="">⇄ Set-off</button>'); return h; }; });
  if (F.MENU) { const grp = F.MENU.find(g => (g.items || g[1] || []).some && (g.items || g[1]).some(i => (i.id || i[0]) === 'customers')); if (grp) { const items = grp.items || grp[1], idx = items.findIndex(i => (i.id || i[0]) === 'customers'), proto = items[idx]; if (!items.some(i => (i.id || i[0]) === 'party')) items.splice(idx, 0, Array.isArray(proto) ? ['party', 'Account Centre', '🗂'] : Object.assign({}, proto, { id: 'party', t: 'Account Centre', label: 'Account Centre', ic: '🗂', icon: '🗂' })); } }
})(window.F);
/* Books Check: every customer / supplier ledger agrees with its open documents */
(F => {
  (F.extraChecks = F.extraChecks || []).push(out => {
    const bad = [];
    F.rows('mst_parties').forEach(p => {
      const ar = F.drBal({ p: p.id, a: '1200' }), inv = F.sum(F.openInvoices(p.id), d => d.due), ap = -F.drBal({ p: p.id, a: '2000' }), bl = F.sum(F.openBills(p.id), d => d.due);
      if (ar !== inv) bad.push(p.name + ': receivable ' + F.m(ar) + ' but open invoices ' + F.m(inv));
      if (ap !== bl) bad.push(p.name + ': payable ' + F.m(ap) + ' but open bills ' + F.m(bl));
      if (-F.drBal({ p: p.id, a: '2400' }) < 0) bad.push(p.name + ': customer advance below zero');
      if (F.drBal({ p: p.id, a: '1260' }) < 0) bad.push(p.name + ': supplier advance below zero');
    });
    out.push({ t: 'Customer & supplier balances agree with their open invoices / bills', ok: !bad.length, warn: true, d: bad.slice(0, 6).join(' · ') + (bad.length > 6 ? ' · +' + (bad.length - 6) + ' more' : '') + (bad.length ? ' — open the Account Centre of each to see the documents' : '') });
  });
})(window.F);
