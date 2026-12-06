/* ============================================================================
   DOCUMENT VIEWER — one rich view for every document
   Purchase order · GRN · supplier bill · supplier payment · return to supplier ·
   quotation · delivery note · sales invoice · customer receipt · sales return ·
   voucher (incl. set-off) · cheque
   · Header: type, number, status, dates, due / overdue, links (job, quotation,
     PO, bill), the customer / supplier with balance now → Account Centre.
   · Key figures for the document type (paid, balance, margin, received %…).
   · Tabs: Document (lines, packs → pairs, prices, discounts, cost & margin per
     line, expense lines, payment lines with cheque status, totals, notes) ·
     Flow (the whole PO→GRN→Bill / Quote→DN→Invoice chain) · Payments (what
     paid it / what it paid, running balance) · Accounting (every journal,
     reversals included, Dr = Cr proved) · Stock (every stock movement) ·
     History (audit trail: who did what, when).
   · ‹ › steps through documents of the same type; Print, WhatsApp, Account
     Centre and the document's own actions in the footer.
   ============================================================================ */
(F => {
  const esc = F.esc, m = F.m, q = F.qf, packOf = it => (F.item(it) || {}).pack || 1;
  const T = {
    pur_orders: { t: 'Purchase order', ic: '📋', amt: d => d.total, pr: 'poPrint', side: 's' },
    pur_grns: { t: 'Goods received note', ic: '📥', amt: d => d.value, side: 's' },
    pur_bills: { t: 'Supplier bill', ic: '📄', amt: d => d.total, side: 's', kind: 'bill' },
    pur_payments: { t: 'Supplier payment', ic: '💸', amt: d => d.amount, pr: 'payPrint', side: 's', pay: 1 },
    pur_returns: { t: 'Return to supplier', ic: '↩️', amt: d => d.total, side: 's' },
    sal_quotes: { t: 'Quotation', ic: '📝', amt: d => d.total, pr: 'qtPrint', side: 'c' },
    sal_deliveries: { t: 'Delivery note', ic: '🚚', amt: d => F.sum(d.lines, l => l.cost || 0), pr: 'dnPrint', side: 'c' },
    sal_invoices: { t: 'Sales invoice', ic: '🧾', amt: d => d.total, pr: 'invPrint', side: 'c', kind: 'inv', wa: 'waInv' },
    sal_receipts: { t: 'Customer receipt', ic: '💵', amt: d => d.amount, pr: 'rcPrint', side: 'c', pay: 1, wa: 'waRc' },
    sal_returns: { t: 'Sales return', ic: '↩️', amt: d => d.total, pr: 'srPrint', side: 'c' },
    bnk_vouchers: { t: 'Voucher', ic: '🧾', amt: d => d.total, pr: 'vPrint' },
    bnk_cheques: { t: 'Cheque', ic: '🏦', amt: d => d.amount }
  };
  const FLOW = ['pur_orders', 'pur_grns', 'pur_bills', 'pur_payments', 'pur_returns', 'sal_quotes', 'sal_deliveries', 'sal_invoices', 'sal_receipts', 'sal_returns'];
  const orig = F.act.docFile;
  const S = () => F.S._dv || (F.S._dv = { tab: 'doc' });
  const link = (col, d, txt) => d ? `<a href="#" data-act="docFile" data-id="${col}|${d.id}">${esc(txt || d.no)}</a>` : '';
  const acct = a => { const x = F.acct(a) || {}; return `<b>${esc(a)}</b> ${esc(x.name || '')}`; };
  const chip = (l, v) => v ? `<span class="dvchip"><small>${l}</small> ${v}</span>` : '';
  const balOf = (col, d) => T[col].kind ? d.total - F.docPaid(T[col].kind, d.id) : null;
  const statusOf = (col, d) => { if (d.status === 'cancelled' || d.status === 'void') return 'cancelled'; const b = balOf(col, d); if (b == null) return d.status || 'posted'; return b <= 0 ? 'paid' : b < d.total ? 'partial' : 'unpaid'; };

  /* ---------- the parts ---------- */
  const kpis = (col, d) => { const k = []; const K = (l, v, s, c) => k.push(F.kpi(l, v, s || '', c || ''));
    const pairs = F.sum((d.lines || []).filter(l => l.item && (F.item(l.item) || {}).cat === F.FG), l => l.qty * packOf(l.item));
    if (col === 'sal_invoices' || col === 'pur_bills') { const b = balOf(col, d), dd = F.docDueDate(d), late = b > 0 ? F.days(dd, F.today()) : 0;
      K('Total', F.rs(d.total), d.vat ? 'incl. VAT ' + m(d.vat) : ''); K('Paid / settled', F.rs(d.total - b), d.total ? F.pct(d.total - b, d.total) : ''); K('Balance', F.rs(Math.max(0, b)), b > 0 ? (late > 0 ? late + ' days overdue' : 'due ' + F.fd(dd)) : 'settled ✓', b > 0 ? (late > 0 ? 'err' : 'warn') : 'ok');
      if (col === 'sal_invoices' && !d.opening && !d.charge) { const cost = d.cost || F.sum((d.dns || []).map(x => F.get('sal_deliveries', x)).filter(Boolean), x => F.sum(x.lines, l => l.cost || 0)); if (cost) K('Gross profit', F.rs(d.net - cost), F.pct(d.net - cost, d.net) + ' margin · cost ' + m(cost), d.net - cost < 0 ? 'err' : 'ok'); }
      if (col === 'pur_bills') K('Items / expenses', m(F.sum(d.lines || [], l => l.amount || 0)) + ' / ' + m(F.sum(Array.isArray(d.exp) ? d.exp : [], l => l.amt || 0)), (d.grns || []).length ? (d.grns.length + ' GRN') : '');
      if (pairs) K('Pairs', pairs); }
    else if (T[col].pay) { const al = F.sum(d.alloc || [], a => a.amt), ch = (d.tenders || []).filter(x => x.m === 'cheque' || x.m === 'endorse').length;
      K('Amount', F.rs(d.amount), d.adj ? '+ adjustments ' + m(d.adj) : ''); K('Set against ' + (col === 'sal_receipts' ? 'invoices' : 'bills'), F.rs(al), (d.alloc || []).length + ' documents'); K('Advance', F.rs(d.advance || 0), d.advance ? 'kept for later' : ''); if (ch) K('Cheques', ch, Array.isArray(d.bounced) && d.bounced.length ? (d.bounced.length + ' returned') : '', Array.isArray(d.bounced) && d.bounced.length ? 'err' : ''); }
    else if (col === 'pur_orders') { const r = F.poRecv ? F.poRecv(d) : null, ord = F.sum(d.lines, l => l.qty), rec = r ? F.sum(Object.values(r), v => v) : 0; K('Total', F.rs(d.total)); K('Received', ord ? F.pct(Math.min(rec, ord), ord) : '–', q(rec) + ' of ' + q(ord) + ' units'); if (d.exp) K('Expected', F.fd(d.exp)); }
    else if (col === 'sal_quotes') { K('Total', F.rs(d.total)); K('Valid until', F.fd(d.valid), d.valid < F.today() ? 'expired' : '', d.valid < F.today() ? 'warn' : ''); if (pairs) K('Pairs', pairs); if (F.quoteLeft) { const lf = F.quoteLeft(d); const left = F.sum(lf, x => x.qty || 0); K('Still to deliver', q(left) + ' packs'); } }
    else if (col === 'sal_deliveries') { K('Pairs', pairs); K('Stock cost', F.rs(T[col].amt(d))); const iv = F.live('sal_invoices').find(i => (i.dns || []).includes(d.id)); K('Invoice', iv ? iv.no : 'not yet', iv ? F.fd(iv.date) : '', iv ? 'ok' : 'warn'); }
    else if (col === 'bnk_cheques') { K('Amount', F.rs(d.amount)); K('Cheque date', F.fd(d.chqDate || d.date), (d.chqDate || d.date) > F.today() ? 'in ' + F.days(F.today(), d.chqDate) + ' days' : ''); K('Status', d.status); }
    else K('Amount', F.rs(T[col].amt(d) || 0));
    return `<div class="kpis">${k.join('')}</div>`; };

  const docTab = (col, d) => { let h = '';
    if (d.opening) h += `<div class="note sm">📌 <b>Opening balance</b> — carried in from before the books started${d.ref ? ' (their reference ' + esc(d.ref) + ')' : ''}. It has no item lines; receipts / payments are matched to it like any ${col === 'sal_invoices' ? 'invoice' : 'bill'}.</div>`;
    if (d.charge) h += `<div class="note w sm">🏦 <b>Returned cheque charge</b> — ${esc(d.ref || '')}. Put on the account when the cheque came back unpaid.</div>`;
    const L = (d.lines || []).filter(l => l.item);
    if (L.length) { const hasP = L.some(l => l.price != null), hasR = L.some(l => l.rate != null), hasD = L.some(l => l.disc), hasC = L.some(l => l.cost), hasA = L.some(l => l.amount != null || l.value != null);
      h += `<table class="tbl dvl"><tr><th>#</th><th>Item / article</th><th class="r">Qty</th><th class="r">Pairs</th>${hasP || hasR ? '<th class="r">' + (hasP ? 'Price' : 'Rate') + '</th>' : ''}${hasD ? '<th class="r">Disc.</th>' : ''}${hasA ? '<th class="r">Amount</th>' : ''}${hasC ? '<th class="r">Cost</th><th class="r">Margin</th>' : ''}</tr>`
        + L.map((l, i) => { const it = F.item(l.item) || {}, fg = it.cat === F.FG, amt = l.amount != null ? l.amount : l.value != null ? l.value : null, dsc = l.disc ? (l.disc < 100 && !Number.isInteger(l.disc / 100) ? l.disc + '%' : m(l.disc)) : '';
          return `<tr><td class="muted">${i + 1}</td><td>${esc(F.skuLabel(l.item, l.variant))}${l.grn || l.po ? ` <small class="muted">${l.grn ? 'GRN' : 'PO'}</small>` : ''}</td><td class="r">${q(l.qty)} <small class="muted">${fg ? 'packs' : esc(it.unit || '')}</small></td><td class="r">${fg ? l.qty * packOf(l.item) : ''}</td>${hasP || hasR ? `<td class="r">${m(l.price != null ? l.price : l.rate)}</td>` : ''}${hasD ? `<td class="r">${dsc}</td>` : ''}${hasA ? `<td class="r"><b>${amt != null ? m(amt) : ''}</b></td>` : ''}${hasC ? `<td class="r">${l.cost ? m(l.cost) : ''}</td><td class="r">${l.cost && amt ? `<span class="${amt - l.cost < 0 ? 'bad' : 'good'}">${F.pct(amt - l.cost, amt)}</span>` : ''}</td>` : ''}</tr>`; }).join('') + '</table>'; }
    const E = (Array.isArray(d.exp) ? d.exp : []).filter(l => l.acc || l.a);
    if (E.length) h += `<h3>Expense / service lines</h3><table class="tbl"><tr><th>Account</th><th>Description</th><th class="r">Amount</th></tr>${E.map(l => `<tr><td>${acct(l.acc || l.a)}</td><td>${esc(l.memo || '')}</td><td class="r">${m(l.amt || l.amount || 0)}</td></tr>`).join('')}</table>`;
    if (col === 'bnk_vouchers' && (d.lines || []).some(l => l.a)) h += `<table class="tbl"><tr><th>Account</th><th>Description</th><th class="r">Amount</th></tr>${d.lines.filter(l => l.a).map(l => `<tr><td>${acct(l.a)}</td><td>${esc(l.memo || '')}</td><td class="r">${l.amt || l.amount ? m(l.amt || l.amount) : ''}</td></tr>`).join('')}</table>`;
    if (Array.isArray(d.tenders) && d.tenders.length) h += `<h3>How it was ${col === 'sal_receipts' ? 'received' : 'paid'}</h3><table class="tbl"><tr><th>Line</th><th>Details</th><th>Cheque status</th><th class="r">Amount</th></tr>${d.tenders.map(x => { const c = x.m === 'cheque' ? F.live('bnk_cheques').concat(F.rows('bnk_cheques')).find(c => c.no === x.no && c.party === d.party) : x.m === 'endorse' ? F.get('bnk_cheques', x.chq) : null;
      const lab = { cash: 'Cash / bank', cheque: col === 'sal_receipts' ? 'Cheque' : 'Our cheque', endorse: 'Customer cheque passed on', advance: 'From advance', disc: 'Discount allowed', bankchg: 'Bank charges', discr: 'Discount received' }[x.m] || x.m;
      return `<tr><td>${lab}</td><td>${x.m === 'cash' ? acct(x.acc) : x.m === 'cheque' || x.m === 'endorse' ? esc((x.no || (c && c.no) || '') + (x.bank ? ' · ' + x.bank : '') + (x.date ? ' · dated ' + F.fd(x.date) : '')) : ''}</td><td>${c ? `${F.stBadge(c.status)} ${link('bnk_cheques', c, 'view cheque')}` : ''}</td><td class="r">${m(x.amt)}</td></tr>`; }).join('')}<tr class="tot"><td colspan="3">Total</td><td class="r">${m(F.sum(d.tenders, x => x.amt))}</td></tr></table>`;
    /* totals */
    const tot = []; if (d.gross != null) tot.push(['Gross', d.gross]); if (d.disc) tot.push(['Discount', -d.disc]); if (d.net != null && d.net !== d.gross) tot.push(['Net', d.net]); if (d.vat) tot.push(['VAT', d.vat]); if (d.total != null) tot.push(['Total', d.total, 1]);
    if (tot.length > 1 || (tot.length && !L.length)) h += `<table class="dvtot">${tot.map(([l, v, b]) => `<tr class="${b ? 'tot' : ''}"><td>${l}</td><td class="r">${m(v)}</td></tr>`).join('')}</table>`;
    const notes = [['Note', d.note], ['Terms', d.terms], ['Reason', d.reason], ['Delivered to', d.to], ['Vehicle / reference', col === 'sal_deliveries' ? d.ref : '']].filter(x => x[1]);
    if (notes.length) h += `<div class="dvnotes">${notes.map(([l, v]) => `<div><small>${l}</small>${esc(v)}</div>`).join('')}</div>`;
    if (Array.isArray(d.bounced) && d.bounced.length) h += `<div class="note e sm">↩ Returned cheques: ${d.bounced.map(b => `${esc(b.no)} ${m(b.amt)} on ${F.fd(b.date)}${(b.back || []).length ? ' — re-opened ' + b.back.map(x => esc(x.no) + ' ' + m(x.amt)).join(', ') : ''}`).join(' · ')}</div>`;
    if (col === 'bnk_cheques') h += `<table class="tbl">${[['Type', d.kind === 'issued' ? 'Our cheque (issued)' : 'Received from customer'], ['Bank', d.bank], ['Cheque no', d.no], ['Cheque date', F.fd(d.chqDate || d.date)], ['Recorded', F.fd(d.date)], ['From document', d.receipt ? link('sal_receipts', F.get('sal_receipts', d.receipt)) : d.payment ? link('pur_payments', F.get('pur_payments', d.payment)) : esc(d.ref || '')], ['Passed to', d.endorsedTo ? esc(F.pname(d.endorsedTo)) : ''], ['Returned', d.bounced ? F.fd(d.bounced) : '']].filter(x => x[1]).map(([a, b]) => `<tr><td class="muted">${a}</td><td>${b}</td></tr>`).join('')}</table>`;
    return h || '<p class="muted">This document has no lines.</p>'; };

  const moneyTab = (col, d) => { const kind = T[col].kind;
    if (kind) { const id = d.id, rows = []; [['sal_receipts', 'Receipt'], ['sal_returns', 'Sales return'], ['pur_payments', 'Payment'], ['pur_returns', 'Return to supplier'], ['bnk_cheques', 'Cheque'], ['bnk_vouchers', 'Voucher / set-off']].forEach(([c, l]) => F.live(c).forEach(r => (r.alloc || []).filter(a => a.doc === id).forEach(a => rows.push({ c, l, r, a: a.amt }))));
      rows.sort((a, b) => a.r.date.localeCompare(b.r.date)); let run = d.total;
      return rows.length ? `<table class="tbl"><tr><th>Date</th><th>Document</th><th>Type</th><th>How</th><th class="r">Amount</th><th class="r">Still open</th></tr><tr class="sub"><td>${F.fd(d.date)}</td><td>${esc(d.no)}</td><td>${T[col].t}</td><td></td><td></td><td class="r">${m(run)}</td></tr>${rows.map(x => { run -= x.a; return `<tr><td>${F.fd(x.r.date)}</td><td>${link(x.c, x.r)}</td><td>${x.l}</td><td class="sm">${F.tenderText && x.r.tenders ? F.tenderText(x.r, true) : esc(x.r.kind || x.r.method || '')}</td><td class="r">${m(x.a)}</td><td class="r"><b>${m(run)}</b></td></tr>`; }).join('')}</table>` : `<p class="muted">Nothing ${kind === 'inv' ? 'received' : 'paid'} against this yet.</p>`; }
    if (Array.isArray(d.alloc)) { const C = col.startsWith('sal') ? 'sal_invoices' : col === 'bnk_vouchers' ? null : 'pur_bills';
      return `<table class="tbl"><tr><th>Set against</th><th>Date</th><th class="r">Document total</th><th class="r">This ${T[col].t.toLowerCase()}</th><th class="r">Still open now</th></tr>${d.alloc.map(a => { const c = C || (a.k === 'bill' ? 'pur_bills' : 'sal_invoices'), x = F.get(c, a.doc); return `<tr><td>${x ? link(c, x) : esc(a.no)}</td><td>${x ? F.fd(x.date) : ''}</td><td class="r">${x ? m(x.total) : ''}</td><td class="r"><b>${m(a.amt)}</b></td><td class="r">${x ? m(Math.max(0, balOf(c, x))) : ''}</td></tr>`; }).join('')}${d.advance ? `<tr><td colspan="3">Kept as advance</td><td class="r"><b>${m(d.advance)}</b></td><td></td></tr>` : ''}</table>`; }
    return '<p class="muted">No payments for this document type.</p>'; };

  const journalsOf = (col, d) => { const ids = new Set([d.id].concat((d.tenders || []).map(x => x.chq).filter(Boolean)).concat(col === 'sal_receipts' || col === 'pur_payments' ? F.rows('bnk_cheques').filter(c => c.receipt === d.id || c.payment === d.id).map(c => c.id) : [])), jes = new Set([d.je].concat(d.jes || []).filter(Boolean));
    return F.rows('acc_journal').filter(j => jes.has(j.id) || (j.src && ids.has(j.src.id))).sort((a, b) => a.date.localeCompare(b.date) || String(a.no).localeCompare(String(b.no))); };
  const accTab = (col, d) => { const J = journalsOf(col, d); if (!J.length) return '<p class="muted">No accounting entry — this document does not post to the books (e.g. a purchase order or quotation).</p>';
    return J.map(j => { const dr = F.sum(j.lines, l => l.dr || 0), cr = F.sum(j.lines, l => l.cr || 0);
      return `<div class="dvje ${j.void ? 'x' : ''}"><div class="dvjeh"><b>${esc(j.no)}</b> · ${F.fd(j.date)} · ${esc(j.narr || '')} ${j.void ? F.badge('reversed', 'r') : ''}</div><table class="tbl"><tr><th>Account</th><th>Customer / supplier / job</th><th>Memo</th><th class="r">Dr</th><th class="r">Cr</th></tr>${j.lines.map(l => `<tr><td>${acct(l.a)}</td><td class="sm">${[l.p && F.pname(l.p), l.j && (F.job(l.j) || {}).no, l.e && F.ename && F.ename(l.e)].filter(Boolean).map(esc).join(' · ')}</td><td class="sm muted">${esc(l.memo || '')}</td><td class="r">${l.dr ? m(l.dr) : ''}</td><td class="r">${l.cr ? m(l.cr) : ''}</td></tr>`).join('')}<tr class="tot"><td colspan="3">${dr === cr ? '<span class="good">✓ Dr = Cr</span>' : '<span class="bad">✗ not balanced</span>'}</td><td class="r">${m(dr)}</td><td class="r">${m(cr)}</td></tr></table></div>`; }).join(''); };
  const stockOf = d => F.rows('inv_moves').filter(x => x.src && x.src.id === d.id).sort((a, b) => a.date.localeCompare(b.date));
  const stockTab = (col, d) => { const M = stockOf(d); if (!M.length) return '<p class="muted">This document did not move stock.</p>';
    return `<table class="tbl"><tr><th>Date</th><th>Item</th><th>Movement</th><th class="r">Qty</th><th class="r">Value</th><th class="r">Per unit</th><th>Job</th></tr>${M.map(x => `<tr class="${x.void ? 'x' : ''}"><td>${F.fd(x.date)}</td><td>${esc(F.skuLabel(x.item, x.variant))}</td><td>${esc(x.type || '')}${x.void ? ' ' + F.badge('reversed', 'r') : ''}</td><td class="r ${x.qty < 0 ? 'bad' : 'good'}">${x.qty > 0 ? '+' : ''}${q(x.qty)}</td><td class="r">${m(x.value)}</td><td class="r">${x.qty ? m(Math.round(Math.abs(x.value / x.qty))) : ''}</td><td>${x.job ? esc((F.job(x.job) || {}).no || '') : ''}</td></tr>`).join('')}</table>`; };
  const histTab = (col, d) => { const A = F.rows('sys_audit').filter(a => a.ref === d.no && (!a.col || a.col === col)).sort((a, b) => String(a.at).localeCompare(String(b.at)));
    return `<table class="tbl"><tr><th>When</th><th>Who</th><th>What</th><th>Details</th></tr>${d.createdAt ? `<tr><td>${esc(String(d.createdAt).replace('T', ' ').slice(0, 16))}</td><td>${esc(d.createdBy || d.updatedBy || '')}</td><td>created</td><td></td></tr>` : ''}${A.map(a => `<tr><td>${esc(String(a.at).replace('T', ' ').slice(0, 16))}</td><td>${esc(a.user || '')}</td><td>${esc(a.action)}</td><td class="sm">${esc(a.summary || '')}</td></tr>`).join('')}${d.updatedAt && d.updatedAt !== d.createdAt ? `<tr><td>${esc(String(d.updatedAt).replace('T', ' ').slice(0, 16))}</td><td>${esc(d.updatedBy || '')}</td><td>last change</td><td></td></tr>` : ''}</table>`; };

  /* ---------- the viewer ---------- */
  F.act.docFile = key => { const [col, id] = String(key).split('|'), d = F.get(col, id), t = T[col]; if (!d || !t) return orig ? orig(key) : F.toast('Document not found', 'err');
    const st = S(); if (st.key !== key) { st.key = key; } const tab = st.tab || 'doc';
    /* the original chain view → Flow tab + its action buttons */
    let flow = '', acts = ''; if (FLOW.includes(col) && orig) { const fm = F.modal; F.modal = (tt, b, f) => { flow = b; acts = f; }; try { orig(key); } catch (e) { flow = ''; } finally { F.modal = fm; } acts = (acts || '').replace(/<button class="btn" data-act="close">Close<\/button>/, ''); }
    const p = F.party(d.party) || {}, cust = t.side === 'c' || (t.side == null && p.type !== 'supplier'), pbal = p.id ? (cust && p.type !== 'supplier' ? F.custBal(p.id) : F.suppBal(p.id)) : null;
    const same = F.rows(col).filter(x => x.no).sort((a, b) => String(a.no).localeCompare(String(b.no), undefined, { numeric: true })), ix = same.findIndex(x => x.id === id), prev = same[ix - 1], next = same[ix + 1];
    const links = [d.job && F.job(d.job) ? `<a href="#/job?j=${d.job}" data-act="close">🛠 ${esc(F.job(d.job).no)}</a>` : '', d.quote && F.get('sal_quotes', d.quote) ? link('sal_quotes', F.get('sal_quotes', d.quote), '📝 ' + F.get('sal_quotes', d.quote).no) : '', d.po && F.get('pur_orders', d.po) ? link('pur_orders', F.get('pur_orders', d.po), '📋 ' + F.get('pur_orders', d.po).no) : '', d.inv && F.get('sal_invoices', d.inv) ? link('sal_invoices', F.get('sal_invoices', d.inv), '🧾 ' + F.get('sal_invoices', d.inv).no) : '', d.bill && F.get('pur_bills', d.bill) ? link('pur_bills', F.get('pur_bills', d.bill), '📄 ' + F.get('pur_bills', d.bill).no) : ''].filter(Boolean).join(' ');
    const due = t.kind ? F.docDueDate(d) : '';
    const hero = `<div class="dvhero"><div class="dvh1"><div class="dvic">${t.ic}</div><div><div class="dvtype">${col === 'bnk_vouchers' && d.kind ? esc(({ setoff: 'Set-off (customer ⇄ supplier)', payment: 'Payment voucher', receipt: 'Receipt voucher', contra: 'Transfer', expense: 'Expense voucher' })[d.kind] || 'Voucher ' + d.kind) : t.t}</div><div class="dvno">${esc(d.no || '')} ${F.stBadge(statusOf(col, d))}</div>
      <div class="dvchips">${chip('Date', F.fd(d.date))}${due && due !== d.date ? chip('Due', F.fd(due)) : ''}${chip('Their ref', col !== 'sal_deliveries' && d.ref ? esc(d.ref) : '')}${chip('Valid until', d.valid ? F.fd(d.valid) : '')}${chip('Expected', d.exp && typeof d.exp === 'string' ? F.fd(d.exp) : '')}${links ? `<span class="dvchip"><small>Linked</small> ${links}</span>` : ''}</div></div></div>
      ${p.id ? `<div class="dvparty"><small>${cust && p.type !== 'supplier' ? 'Customer' : 'Supplier'}</small><a href="#/party?id=${p.id}" data-act="close"><b>${esc(p.name)}</b></a>${p.phone ? `<div class="sm muted">📞 ${esc(p.phone)}</div>` : ''}${pbal != null ? `<div class="sm">${pbal < 0 ? 'Advance ' + m(-pbal) : (cust ? 'Owes us ' : 'We owe ') + m(pbal)}</div>` : ''}<a class="sm" href="#/party?id=${p.id}" data-act="close">Account Centre →</a></div>` : d.payee ? `<div class="dvparty"><small>Payee</small><b>${esc(d.payee)}</b></div>` : ''}</div>`;
    const tabs = [['doc', 'Document'], FLOW.includes(col) && flow ? ['flow', 'Flow'] : null, t.kind || Array.isArray(d.alloc) ? ['money', t.kind ? 'Payments' : 'Set against'] : null, ['acc', 'Accounting'], stockOf(d).length ? ['stock', 'Stock'] : null, ['hist', 'History']].filter(Boolean), cur = tabs.some(x => x[0] === tab) ? tab : 'doc';
    const body = hero + kpis(col, d) + `<div class="tabs dvtabs">${tabs.map(([k, l]) => `<button class="tab ${k === cur ? 'on' : ''}" data-act="dvTab" data-id="${k}">${l}</button>`).join('')}</div><div class="dvbody">${cur === 'flow' ? flow : cur === 'money' ? moneyTab(col, d) : cur === 'acc' ? accTab(col, d) : cur === 'stock' ? stockTab(col, d) : cur === 'hist' ? histTab(col, d) : docTab(col, d)}</div>`;
    const foot = `<div class="dvnav">${prev ? `<button class="btn" data-act="docFile" data-id="${col}|${prev.id}" title="${esc(prev.no)}">‹</button>` : '<button class="btn" disabled>‹</button>'}<span class="sm muted">${ix + 1} / ${same.length}</span>${next ? `<button class="btn" data-act="docFile" data-id="${col}|${next.id}" title="${esc(next.no)}">›</button>` : '<button class="btn" disabled>›</button>'}</div><button class="btn" data-act="close">Close</button>${t.pr && F.act[t.pr] ? `<button class="btn" data-act="${t.pr}" data-id="${id}">🖨 Print</button>` : ''}${t.wa && F.act[t.wa] ? `<button class="btn" data-act="${t.wa}" data-id="${id}">💬 WhatsApp</button>` : ''}${acts || ''}`;
    F.modal(t.t + ' ' + (d.no || ''), body, foot, 'xl'); };
  F.act.dvTab = k => { S().tab = k; F.act.docFile(S().key); };

  /* every "View" in lists already calls docFile; cheques and vouchers get one too */
  [['vouchers', /(data-act="vPrint" data-id="([\w-]+)">[^<]*<\/button>)/g, 'bnk_vouchers'], ['cheques', /(data-act="chqView" data-id="([\w-]+)"[^>]*>[^<]*<\/button>)/g, 'bnk_cheques']].forEach(([r, re, c]) => { const R = F.routes[r]; if (!R) return; const base = R.render; R.render = function () { return base.apply(this, arguments).replace(re, (m0, a, id) => a + ` <button class="btn sm" data-act="docFile" data-id="${c}|${id}">View</button>`); }; });
})(window.F);
