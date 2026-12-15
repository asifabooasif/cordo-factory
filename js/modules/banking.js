/* ============================================================================
   CASH & BANK (merged: Cash & Bank Accounts, Vouchers, Expenses & Costs,
   Petty Cash, Banking & Cheques, Cheque Desk, Settlement, Fixed Expenses,
   Recurring, Bank Reconciliation).
     Payment voucher   Dr expense / asset lines        / Cr cash or bank
     Receipt voucher   Dr cash or bank                 / Cr income / capital / loan lines
     Contra            Dr to-account                   / Cr from-account (deposit, withdrawal, petty-cash top-up)
   Customer and supplier money goes through Receipts / Payments so every
   invoice and bill knows what is paid. Production lines can be tagged to jobs.
   ============================================================================ */
(F => {
  const today = F.today;
  const BLOCK = ['1200', '1110', '1260', '2000', '2150', '2400', '1250', '1255', '2200', '2210', '1300', '1310', '1320', '5291', '2050'];
  const vAccItems = () => F.accItems(a => !BLOCK.includes(a.code) && a.kind !== 'cash' && a.kind !== 'bank');
  const KIND = { payment: 'Payment / expense', receipt: 'Receipt (other income)', contra: 'Transfer (contra)', setoff: 'Set-off (customer ⇄ supplier)' };

  /* ======================= VOUCHERS ======================= */
  F.route('vouchers', {
    title: 'Vouchers & Expenses', render() {
      const s = F.st('vouchers', { k: '' }); const per = F.period('vouchers');
      const list = F.rows('bnk_vouchers').filter(F.cxF).filter(v => v.date >= s.from && v.date <= s.to && (!s.k || v.kind === s.k)).sort((a, b) => b.date.localeCompare(a.date) || String(b.no || '').localeCompare(String(a.no || '')));
      return F.head('Vouchers & expenses', `<button class="btn p" data-act="vSheet">🧾 Day expense sheet</button><button class="btn" data-act="vNew" data-id="payment">+ Payment / expense</button><button class="btn" data-act="vNew" data-id="receipt">+ Receipt</button><button class="btn" data-act="vNew" data-id="contra">+ Transfer</button>`, 'Every day-to-day expense (electricity, transport, tea, repairs, petty cash…) is a payment voucher. Factory costs can be charged to jobs on the same voucher.')
        + per + `<div class="pbar">${[['', 'All'], ['payment', 'Payments'], ['receipt', 'Receipts'], ['contra', 'Transfers']].map(([k, l]) => `<button class="btn sm ${s.k === k ? 'p' : ''}" data-act="vF" data-id="${k}">${l}</button>`).join('')}</div>`
        + F.table([['No', v => `<b>${v.no}</b>`], ['Date', v => F.fd(v.date)], ['Type', v => KIND[v.kind]], ['Account', v => F.esc((F.acct(v.acc) || {}).name || '')], ['Details', v => v.kind === 'contra' ? '→ ' + F.esc((F.acct(v.to) || {}).name || '') : v.lines.map(l => F.esc((F.acct(l.a) || {}).name || l.a) + (l.memo ? ' (' + F.esc(l.memo) + ')' : '')).join('; ')], ['Payee / payer', v => F.esc(v.payee || '')], ['Amount', v => F.m(v.total), 'r', rs => F.m(F.sum(rs.filter(v => v.status !== 'cancelled'), v => v.total))], ['Jobs', v => { const a = F.allocsOf(v.je); return a.length ? F.badge(a.length + ' job', 'b') : ''; }], ['', v => `<button class="btn sm" data-act="vPrint" data-id="${v.id}">Print</button>${v.status === 'posted' ? ` <button class="btn sm d edit" data-act="vCancel" data-id="${v.id}">Cancel</button>` : ' ' + F.stBadge(v.status)}`]], list, { empty: 'No vouchers in this period.' });
    }
  });
  F.act.vF = k => { F.st('vouchers').k = k; F.render(); };
  /* 🧾 DAY EXPENSE SHEET (v3.18) — all the small expenses of one day on one screen: each row its own payee, head, amount and job;
     one save posts a numbered payment voucher per row (so every expense keeps its own payee, number and job) */
  const jobOpts = () => [['', '— not to a job —'], ['pairs', 'Split over open jobs by size']].concat(F.openJobs().map(j => [j.id, 'Job ' + j.no + (j.title ? ' · ' + j.title : '')]));
  F.act.vSheet = () => {
    F.modal('🧾 Day expense sheet', `<p class="muted sm">Type every expense of the day — tea, transport, repairs, electricity, small purchases of services… One row = one voucher. Stock items (glue, thread, packing) go in <b>Purchases → 💵 Cash purchase</b> instead, so they come into stock.</p>
      <div class="row3">${F.fld('Date', F.inp('vs_d', today(), { type: 'date' }))}${F.fld('Paid from', `<select id="vs_acc">${F.accOpts(a => a.kind === 'cash' || a.kind === 'bank')}</select>`)}${F.fld('', `<label class="sm"><input type="checkbox" id="vs_copy" checked> New row copies the head of the row above</label>`)}</div>`
      + F.grid('vs', [{ k: 'payee', h: 'Paid to', t: 'text', w: '16%' }, { k: 'a', h: 'Expense head', t: 'acc', items: vAccItems, w: '26%' }, { k: 'memo', h: 'Description', t: 'text' }, { k: 'amt', h: 'Amount', t: 'money', w: '12%' }, { k: 'job', h: 'Charge to job', t: 'sel', opts: jobOpts(), w: '18%' }], [{}, {}, {}, {}, {}], { foot: rs => { const v = rs.filter(r => r.a && r.amt); return `<div class="totbox"><div><span>Rows</span><b>${v.length}</b></div><div class="t"><span>Total paid</span><b>${F.m(F.sum(v, r => r.amt || 0))}</b></div></div>`; }, change: (r, k) => { if (k === 'amt' && F.chk('vs_copy')) { const rs = F.G.vs.rows, i = rs.indexOf(r); if (i === rs.length - 1) { rs.push({ a: r.a, job: r.job }); return true; } } } }),
      `<button class="btn" data-act="close">Cancel</button><button class="btn p" data-act="vSheetSave">Post all</button>`, 'xl');
  };
  F.act.vSheetSave = () => F.run('vsheet', t => {
    const date = F.val('vs_d'), acc = F.val('vs_acc'); if (!date || !acc) throw new Error('Choose the date and the account');
    const rows = F.G.vs.rows.map((r, i) => Object.assign({ n: i + 1 }, r)).filter(r => r.a || r.amt || r.payee || r.memo);
    rows.forEach(r => { if (!r.a || !(r.amt > 0)) throw new Error('Row ' + r.n + ': choose the expense head and enter the amount (or clear the row)'); });
    if (!rows.length) throw new Error('Type at least one expense');
    const total = F.sum(rows, r => r.amt);
    if ((F.acct(acc) || {}).kind === 'cash' && F.bal(acc, { to: date }) < total ) throw new Error('Cash in ' + F.acct(acc).name + ' would go below zero (' + F.m(F.bal(acc, { to: date })) + ' available, ' + F.m(total) + ' to pay). Enter the cash that came in first, or pay from the bank.');
    const nos = [];
    rows.forEach(r => { const id = F.uid(), no = t.no('PV'), src = { t: 'voucher', id, no }, narr = 'Payment / expense' + (r.payee ? ' — ' + r.payee : '') + (r.memo ? ' · ' + r.memo : '');
      const je = t.post({ date, narr: no + ' ' + narr, src, lines: [{ a: r.a, dr: r.amt, memo: r.memo || '' }, { a: acc, cr: r.amt }] });
      if (r.job) { try { F.txAllocate(t, je, r.job === 'pairs' ? F.openJobs().map(j => ({ job: j.id, w: Math.max(1, (j.pairs || 0) - F.jobReleased(j.id)) })) : [{ job: r.job, w: 1 }]); } catch (e) { throw new Error('Row ' + r.n + ' (' + ((F.acct(r.a) || {}).name || r.a) + '): ' + e.message); } }
      t.put('bnk_vouchers', { id, no, kind: 'payment', date, acc, to: '', payee: r.payee || '', ref: '', narr, lines: [{ a: r.a, amount: r.amt, memo: r.memo || '' }], total: r.amt, je: je.id, status: 'posted', sheet: date });
      nos.push(no); });
    t.audit('post', 'bnk_vouchers', nos[0] + (nos.length > 1 ? ' – ' + nos[nos.length - 1] : ''), rows.length + ' expenses ' + F.m(total));
    t.note && t.note(`<h3>Day expense sheet</h3><p>${rows.length} vouchers ${nos[0]}${nos.length > 1 ? ' – ' + nos[nos.length - 1] : ''} · total <b>${F.rs(total)}</b> from ${F.esc((F.acct(acc) || {}).name || acc)}</p>`);
  }, 'Expenses posted').then(ok => { if (ok) { F.close(); F.render(); } });
  /* a supplier with unpaid bills typed as payee: point to Supplier Payments so the bills get settled */
  F.on.vcPayee = t => { const p = F.rows('mst_parties').find(x => x.name.toLowerCase() === t.value.trim().toLowerCase() && x.type !== 'customer'), w = F.$('vc_pw'); if (!w) return; w.textContent = p && F.openBills(p.id).length ? p.name + ' has unpaid bills — use Purchases → Supplier Payments so they are settled.' : ''; };
  F.act.vNew = kind => {
    const cb = `<select id="vc_acc">${F.accOpts(a => a.kind === 'cash' || a.kind === 'bank')}</select>`;
    F.modal(KIND[kind], `<div class="row4">${F.fld('Date', F.inp('vc_d', today(), { type: 'date' }))}${F.fld(kind === 'receipt' ? 'Into account' : kind === 'contra' ? 'From account' : 'Paid from', cb)}${kind === 'contra' ? F.fld('To account', `<select id="vc_to">${F.accOpts(a => a.kind === 'cash' || a.kind === 'bank')}</select>`) + F.fld('Amount (Rs)', F.inp('vc_amt', '', { type: 'number' })) : F.fld(kind === 'receipt' ? 'Received from (person / company)' : 'Paid to (person / shop)', F.inp('vc_payee', '', { ph: kind === 'receipt' ? 'e.g. scrap buyer, bank, owner' : 'e.g. CEB, Abans, Nimal', attr: 'list="vc_payees" data-on="vcPayee"' }) + `<datalist id="vc_payees">${[...new Set(F.rows('bnk_vouchers').map(v => v.payee).filter(Boolean).concat(F.rows('mst_employees').map(e => e.name)).concat(F.rows('mst_parties').map(p => p.name)))].sort().map(x => `<option value="${F.esc(x)}">`).join('')}</datalist><small id="vc_pw" class="bad"></small>`) + F.fld('Reference / bill no', F.inp('vc_ref', ''))}</div>`
      + (kind === 'contra' ? F.fld('Narration', F.inp('vc_n', '', { ph: 'Cash deposited, petty cash top-up…' })) :
        F.grid('vc', [{ k: 'a', h: kind === 'receipt' ? 'Income / other account' : 'Expense / asset account', t: 'acc', items: vAccItems, w: '45%' }, { k: 'memo', h: 'Description', t: 'text' }, { k: 'amt', h: 'Amount', t: 'money' }, { k: 'n', h: '', t: 'calc', f: r => r.a ? `<small class="muted">${F.NATURE[(F.acct(r.a) || {}).nature] || ''}</small>` : '' }], [], { foot: rs => `<div class="totbox"><div class="t"><span>Total</span><b>${F.m(F.sum(rs.filter(r => r.a), r => r.amt || 0))}</b></div></div>` })
        + F.fld('Narration', F.inp('vc_n', '')) + (kind === 'payment' ? F.allocUI('va') : '')),
      `<button class="btn" data-act="close">Cancel</button><button class="btn p" data-act="vSave" data-id="${kind}">Post</button>`, 'lg');
  };
  F.act.vSave = kind => F.run('v', t => {
    const date = F.val('vc_d'), acc = F.val('vc_acc'), id = F.uid(), no = t.no(kind === 'payment' ? 'PV' : kind === 'receipt' ? 'RV' : 'CV'), src = { t: 'voucher', id, no };
    let lines = [], total, jl;
    if (kind === 'contra') { const to = F.val('vc_to'); total = F.c(F.val('vc_amt')); if (to === acc) throw new Error('Choose two different accounts'); if (!(total > 0)) throw new Error('Enter the amount'); jl = [{ a: to, dr: total }, { a: acc, cr: total }]; }
    else {
      lines = F.G.vc.rows.filter(r => r.a || r.amt).map(r => { if (!r.a || !(r.amt > 0)) throw new Error('Each line needs an account and an amount'); return { a: r.a, amount: r.amt, memo: r.memo || '' }; });
      if (!lines.length) throw new Error('Add at least one line'); total = F.sum(lines, l => l.amount);
      jl = kind === 'payment' ? lines.map(l => ({ a: l.a, dr: l.amount, memo: l.memo })).concat([{ a: acc, cr: total }]) : [{ a: acc, dr: total }].concat(lines.map(l => ({ a: l.a, cr: l.amount, memo: l.memo })));
    }
    if ((F.acct(acc) || {}).kind === 'cash' && kind !== 'receipt' && F.bal(acc, { to: date }) < total ) throw new Error('Cash in ' + F.acct(acc).name + ' would go below zero (' + F.m(F.bal(acc, { to: date })) + ' available). Enter the cash that came in first, or pay from the bank.');
    const narr = F.val('vc_n') || (KIND[kind] + (F.val('vc_payee') ? ' — ' + F.val('vc_payee') : ''));
    const je = t.post({ date, narr: no + ' ' + narr, src, lines: jl });
    if (kind === 'payment') { const sh = F.readAlloc('va', null); if (sh) F.txAllocate(t, je, sh); }
    t.put('bnk_vouchers', { id, no, kind, date, acc, to: kind === 'contra' ? F.val('vc_to') : '', payee: F.val('vc_payee'), ref: F.val('vc_ref'), narr, lines, total, je: je.id, status: 'posted' });
    t.audit('post', 'bnk_vouchers', no, F.m(total));
  }, 'Voucher posted').then(ok => { if (ok) { F.close(); F.render(); } });
  F.act.vCancel = id => { if (!F.ask('Cancel this voucher? Any job allocation of it is removed too.')) return; F.run('vc', t => { const v = F.get('bnk_vouchers', id); t.voidJe(v.je); t.put('bnk_vouchers', Object.assign(F.clone(v), { status: 'cancelled' })); t.audit('cancel', 'bnk_vouchers', v.no); }, 'Cancelled').then(() => F.render()); };
  F.act.vPrint = id => { const v = F.get('bnk_vouchers', id); F.print(v.kind === 'receipt' ? 'RECEIPT VOUCHER' : v.kind === 'contra' ? 'CONTRA VOUCHER' : 'PAYMENT VOUCHER', `<p>No <b>${v.no}</b> · ${F.fd(v.date)} · ${F.esc((F.acct(v.acc) || {}).name)}${v.payee ? '<br>' + (v.kind === 'receipt' ? 'Received from' : 'Paid to') + ': <b>' + F.esc(v.payee) + '</b>' : ''}</p><table><tr><th>Account</th><th>Description</th><th class="r">Amount</th></tr>${v.kind === 'contra' ? `<tr><td>${F.esc((F.acct(v.to) || {}).name)}</td><td>${F.esc(v.narr)}</td><td class="r">${F.m(v.total)}</td></tr>` : v.lines.map(l => `<tr><td>${F.esc((F.acct(l.a) || {}).name)}</td><td>${F.esc(l.memo)}</td><td class="r">${F.m(l.amount)}</td></tr>`).join('')}<tr class="tot"><td colspan="2">Total</td><td class="r">${F.m(v.total)}</td></tr></table><p>${F.esc(v.narr)}</p><div class="sig"><div>Prepared</div><div>Approved</div><div>${v.kind === 'receipt' ? 'Paid by' : 'Received by'}</div></div>`); };

  /* ======================= CASH & BANK BOOKS ======================= */
  F.route('cashbank', {
    title: 'Cash & Bank Books', render() {
      const s = F.st('cashbank'); const per = F.period('cashbank'); const accs = F.cashBank(); if (!s.acc) s.acc = (accs[0] || {}).code;
      const open = F.bal(s.acc, { to: F.addDays(s.from, -1) }); let run = open;
      const ls = F.ledger({ a: s.acc, from: s.from, to: s.to });
      const pdc = F.live('bnk_cheques').filter(c => F.chqOpen(c));
      return F.head('Cash & bank books', `<button class="btn" data-act="vNew" data-id="contra">Transfer / deposit</button><button class="btn" data-act="cbCsv">CSV</button>`)
        + `<div class="kpis">${accs.map(a => F.kpi(F.esc(a.name), F.rs(F.bal(a.code)), a.code)).join('')}${F.kpi('Cheques in hand', F.rs(F.sum(pdc.filter(c => c.kind === 'received'), c => c.amount)), 'not yet banked')}${F.kpi('Cheques issued', F.rs(F.sum(pdc.filter(c => c.kind === 'issued'), c => c.amount)), 'not yet presented')}</div>`
        + `<div class="pbar"><select data-on="cbAcc" style="width:auto">${accs.map(a => `<option value="${a.code}" ${a.code === s.acc ? 'selected' : ''}>${a.code} · ${F.esc(a.name)}</option>`).join('')}</select></div>` + per
        + `<div class="tw"><table><thead><tr><th>Date</th><th>Entry</th><th>Ref</th><th>Details</th><th class="r">Receipts</th><th class="r">Payments</th><th class="r">Balance</th></tr></thead><tbody><tr class="sub"><td colspan="6">Opening balance</td><td class="r">${F.m(open)}</td></tr>${ls.map(l => { run += l.dr - l.cr; return `<tr><td>${F.fd(l.date)}</td><td><a href="#/journal?je=${l.je.id}">${l.je.no}</a></td><td>${F.esc((l.je.src && l.je.src.no) || '')}</td><td>${F.esc(l.je.narr)}</td><td class="r">${l.dr ? F.m(l.dr) : ''}</td><td class="r">${l.cr ? F.m(l.cr) : ''}</td><td class="r">${F.m(run)}</td></tr>`; }).join('')}</tbody><tfoot><tr><td colspan="4">Closing balance</td><td class="r">${F.m(F.sum(ls, l => l.dr))}</td><td class="r">${F.m(F.sum(ls, l => l.cr))}</td><td class="r">${F.m(run)}</td></tr></tfoot></table></div>`;
    }
  });
  F.on.cbAcc = t => { F.st('cashbank').acc = t.value; F.render(); };
  F.act.cbCsv = () => { const s = F.st('cashbank'); F.download('book-' + s.acc + '.csv', F.csv([['Date', 'Entry', 'Details', 'Dr', 'Cr']].concat(F.ledger({ a: s.acc, from: s.from, to: s.to }).map(l => [l.date, l.je.no, l.je.narr, F.dc(l.dr), F.dc(l.cr)])))); };

  /* ======================= CHEQUES ======================= */
  F.route('cheques', {
    title: 'Cheques', render() {
      const s = F.st('cheques', { k: 'received', f: 'pending' });
      const list = F.rows('bnk_cheques').filter(c => c.kind === s.k && (!s.f || c.status === s.f)).sort((a, b) => (a.chqDate || '').localeCompare(b.chqDate || ''));
      const due7 = F.live('bnk_cheques').filter(c => F.chqOpen(c) && c.chqDate <= F.addDays(today(), 7));
      return F.head('Cheques', '', 'Received cheques sit in 1110 until deposited and cleared. Issued cheques sit in 2150 until the bank pays them. Bounces put the amount back on the customer / supplier automatically.')
        + `<div class="kpis">${F.kpi('Cheques in hand', F.rs(F.bal('1110')), F.rows('bnk_cheques').filter(c => c.kind === 'received' && c.status === 'pending').length + ' cheques')}${F.kpi('Issued, not presented', F.rs(F.bal('2150')), F.rows('bnk_cheques').filter(c => c.kind === 'issued' && c.status === 'pending').length + ' cheques')}${F.kpi('Due within 7 days', due7.length, F.rs(F.sum(due7, c => c.amount)), due7.length ? 'warn' : '')}</div>`
        + F.tabs('cheques', [['received', 'Received'], ['issued', 'Issued']], s.k).replace(/data-act="tab" data-id="cheques\|/g, 'data-act="chqK" data-id="')
        + `<div class="pbar">${['pending', 'cleared', 'endorsed', 'bounced', 'cancelled', ''].map(x => `<button class="btn sm ${s.f === x ? 'p' : ''}" data-act="chqF" data-id="${x}">${x || 'All'}</button>`).join('')}</div>`
        + F.table([['Cheque date', c => `<span class="${c.status === 'pending' && c.chqDate <= today() ? 'good' : ''}">${F.fd(c.chqDate)}</span>`], ['No', c => `<b>${F.esc(c.no)}</b>`], [s.k === 'received' ? 'Customer' : 'Supplier', c => F.esc(F.pname(c.party))], ['Bank', c => F.esc(c.bank || (F.acct(c.acc) || {}).name || '')], ['Ref', c => F.esc(c.ref || '')], ['Amount', c => F.m(c.amount), 'r', rs => F.m(F.sum(rs, c => c.amount))], ['Status', c => F.stBadge(c.status) + (c.cleared ? ' <small class="muted">' + F.fd(c.cleared) + '</small>' : '')],
        ['', c => c.status === 'pending' ? `<button class="btn sm p edit" data-act="chqClear" data-id="${c.id}">${c.kind === 'received' ? 'Deposit & clear' : 'Presented'}</button> <button class="btn sm d edit" data-act="chqBounce" data-id="${c.id}">${c.kind === 'received' ? 'Bounced' : 'Returned / stop'}</button>` : (c.status === 'cleared' || c.status === 'endorsed') && c.kind === 'received' ? `${c.status === 'endorsed' ? '<small class="muted">to ' + F.esc(F.pname(c.endorsedTo)) + '</small> ' : ''}<button class="btn sm d edit" data-act="chqBounce" data-id="${c.id}">Returned unpaid</button>` : '']], list, { empty: 'No cheques here.' });
    }
  });
  F.act.chqK = k => { F.st('cheques').k = k; F.render(); };
  F.act.chqF = f => { F.st('cheques').f = f; F.render(); };
  F.act.chqClear = id => { const c = F.get('bnk_cheques', id); F.modal((c.kind === 'received' ? 'Deposit & clear ' : 'Cheque presented ') + c.no, `<div class="row2">${F.fld('Date cleared', F.inp('cq_d', c.chqDate > today() ? today() : c.chqDate, { type: 'date' }))}${F.fld('Bank account', `<select id="cq_acc">${F.accOpts(a => a.kind === 'bank', c.acc)}</select>`)}</div><p>${F.esc(F.pname(c.party))} · <b>${F.rs(c.amount)}</b></p>`, `<button class="btn" data-act="close">Cancel</button><button class="btn p" data-act="chqClearGo" data-id="${id}">Post</button>`); };
  F.act.chqClearGo = id => F.run('cq', t => {
    const c = F.clone(F.get('bnk_cheques', id)), date = F.val('cq_d'), acc = F.val('cq_acc');
    if (!F.chqOpen(c)) throw new Error('Cheque is ' + c.status);
    const L = c.kind === 'received' ? [{ a: acc, dr: c.amount }, { a: '1110', cr: c.amount, p: c.party }] : [{ a: '2150', dr: c.amount, p: c.party }, { a: acc, cr: c.amount }];
    const je = t.post({ date, narr: 'Cheque ' + c.no + ' ' + (c.kind === 'received' ? 'deposited & cleared' : 'presented') + ' — ' + F.pname(c.party), src: { t: 'cheque', id, no: c.no }, lines: L });
    Object.assign(c, { status: 'cleared', cleared: date, acc, jes: (c.jes || []).concat(je.id) }); t.put('bnk_cheques', c); t.audit('clear', 'bnk_cheques', c.no);
  }, 'Cheque cleared').then(ok => { if (ok) { F.close(); F.render(); } });
  F.act.chqBounce = id => { const c = F.get('bnk_cheques', id); F.modal('Cheque ' + c.no + ' returned', `<div class="row2">${F.fld('Date', F.inp('cb_d', today(), { type: 'date' }))}${F.fld('Bank charges (Rs)', F.inp('cb_ch', '', { type: 'number' }))}</div>${c.kind === 'received' ? '<label class="sm"><input type="checkbox" id="cb_rech" checked> Recover the bank charges from the customer</label>' : ''}<p class="muted sm">The ${c.kind === 'received' ? 'customer owes the amount again and the invoices it paid become unpaid' : 'supplier is owed the amount again'}.</p>`, `<button class="btn" data-act="close">Cancel</button><button class="btn p d" data-act="chqBounceGo" data-id="${id}">Post</button>`); };
  /* take a returned cheque's amount back off the receipt / payment it was part of:
     off the invoices / bills it paid (latest first), then off the advance it created; the rest stays owed */
  const cut = (doc, amt, recv, chqId, chqNo, date) => {
    let left = amt; const al = F.clone(doc.alloc || []), back = [];
    for (let i = al.length - 1; i >= 0 && left > 0; i--) { const x = Math.min(left, al[i].amt); al[i].amt -= x; left -= x; back.push({ doc: al[i].doc, no: al[i].no, amt: x }); }
    const fromAlloc = amt - left, ctl = recv ? '1200' : '2000', adv = recv ? '2400' : '1260';
    const avail = recv ? -F.drBal({ p: doc.party, a: '2400' }) : F.drBal({ p: doc.party, a: '1260' }), fromAdv = Math.min(left, Math.max(0, Math.min(avail, doc.advance || 0))), rest = left - fromAdv, lines = [];
    if (fromAlloc + rest) lines.push(recv ? { a: ctl, dr: fromAlloc + rest, p: doc.party, memo: 'cheque ' + chqNo + ' returned' } : { a: ctl, cr: fromAlloc + rest, p: doc.party, memo: 'cheque ' + chqNo + ' returned' });
    if (fromAdv) lines.push(recv ? { a: adv, dr: fromAdv, p: doc.party, memo: 'cheque ' + chqNo + ' returned' } : { a: adv, cr: fromAdv, p: doc.party, memo: 'cheque ' + chqNo + ' returned' });
    return { lines, doc: Object.assign(F.clone(doc), { alloc: al.filter(x => x.amt > 0), advance: (doc.advance || 0) - fromAdv, bounced: (doc.bounced || []).concat([{ chq: chqId, no: chqNo, amt, date, back }]) }) };
  };
  /* a returned-cheque charge put on a customer / supplier becomes a small document, so later receipts / payments match it */
  const chargeDoc = (t, recv, party, amt, date, chqNo, je) => { const id = F.uid(), no = t.no(recv ? 'CHG' : 'SCHG'), base = { id, no, ref: 'Cheque ' + chqNo + ' returned', date, due: date, party, lines: [], vat: 0, total: amt, charge: true, je, status: 'posted' };
    t.put(recv ? 'sal_invoices' : 'pur_bills', recv ? Object.assign(base, { gross: amt, disc: 0, net: amt }) : Object.assign(base, { exp: [] })); };
  F.act.chqBounceGo = id => F.run('cb', t => {
    const c = F.clone(F.get('bnk_cheques', id)), date = F.val('cb_d'), ch = F.c(F.val('cb_ch')), doc = c.receipt ? F.get('sal_receipts', c.receipt) : c.payment ? F.get('pur_payments', c.payment) : null;
    const src = { t: 'bounce', id, no: c.no }, from = c.status === 'cleared' ? c.acc : (c.kind === 'received' ? '1110' : '2150');
    let L, chCust = 0, chSupp = 0;
    if (c.status === 'endorsed') {
      /* customer side: the receipt that brought the cheque in */
      const rc = c.receipt && F.get('sal_receipts', c.receipt), L2 = [];
      if (rc && rc.status !== 'bounced') { const x = cut(rc, c.amount, true, id, c.no, date); L2.push(...x.lines); t.put('sal_receipts', (rc.tenders || []).length > 1 ? x.doc : Object.assign(F.clone(rc), { status: 'bounced' })); }
      else L2.push({ a: '1200', dr: c.amount, p: c.party, memo: 'Endorsed cheque returned' });
      /* supplier side: the payment that passed the cheque on */
      const py = F.live('pur_payments').find(x => (x.tenders || []).some(y => y.m === 'endorse' && y.chq === id)) || (c.endorsedPay && F.get('pur_payments', c.endorsedPay));
      if (py && py.status !== 'bounced') { const x = cut(py, c.amount, false, id, c.no, date); L2.push(...x.lines); t.put('pur_payments', (py.tenders || []).length > 1 ? x.doc : Object.assign(F.clone(py), { status: 'bounced' })); }
      else L2.push({ a: '2000', cr: c.amount, p: c.endorsedTo });
      if (ch) { L2.push({ a: '1200', dr: ch, p: c.party, memo: 'return charge' }, { a: '2000', cr: ch, p: c.endorsedTo, memo: 'return charge' }); chCust = ch; chSupp = ch; }
      const je = t.post({ date, narr: 'Endorsed cheque ' + c.no + ' returned by ' + F.pname(c.endorsedTo) + ' — ' + F.pname(c.party) + ' owes again', src, lines: L2 });
      if (chCust) chargeDoc(t, true, c.party, chCust, date, c.no, je.id); if (chSupp) chargeDoc(t, false, c.endorsedTo, chSupp, date, c.no, je.id);
      t.put('bnk_cheques', Object.assign(c, { status: 'bounced', bounced: date })); t.audit('bounce', 'bnk_cheques', c.no); return;
    }
    const multi = doc && (doc.tenders || []).length > 1, recv = c.kind === 'received';
    if (multi) { const x = cut(doc, c.amount, recv, id, c.no, date); L = (recv ? [{ a: from, cr: c.amount, p: from === '1110' ? c.party : '' }] : [{ a: from, dr: c.amount, p: from === '2150' ? c.party : '' }]).concat(x.lines); t.put(recv ? 'sal_receipts' : 'pur_payments', x.doc); }
    else if (doc) { const o = F.get('acc_journal', doc.je); L = o.lines.map(l => Object.assign({}, l, { dr: l.cr, cr: l.dr })).map(l => (l.a === '1110' || l.a === '2150') ? Object.assign(l, { a: from, p: from === c.acc ? '' : l.p }) : l); }
    else L = recv ? [{ a: '1200', dr: c.amount, p: c.party }, { a: from, cr: c.amount, p: from === '1110' ? c.party : '' }] : [{ a: from, dr: c.amount, p: from === '2150' ? c.party : '' }, { a: '2000', cr: c.amount, p: c.party }];
    if (ch) { const bank = c.acc || (F.cashBank().find(a => a.kind === 'bank') || {}).code; if (recv && F.chk('cb_rech')) { L.push({ a: '1200', dr: ch, p: c.party, memo: 'return charge' }, { a: bank, cr: ch }); chCust = ch; } else L.push({ a: '6200', dr: ch }, { a: bank, cr: ch }); }
    const je = t.post({ date, narr: 'Cheque ' + c.no + ' returned unpaid — ' + F.pname(c.party), src, lines: L });
    if (chCust) chargeDoc(t, true, c.party, chCust, date, c.no, je.id);
    if (doc && !multi) t.put(c.receipt ? 'sal_receipts' : 'pur_payments', Object.assign(F.clone(doc), { status: 'bounced' }));
    t.put('bnk_cheques', Object.assign(c, { status: 'bounced', bounced: date })); t.audit('bounce', 'bnk_cheques', c.no);
  }, 'Cheque marked returned').then(ok => { if (ok) { F.close(); F.render(); } });

  /* ======================= BANK RECONCILIATION ======================= */
  F.route('bankrec', {
    title: 'Bank Reconciliation', render() {
      const s = F.st('bankrec', { d: today() }), banks = F.accts(a => a.kind === 'bank'); if (!s.acc) s.acc = (banks[0] || {}).code;
      const done = new Set(F.rows('bnk_recons').filter(r => r.acc === s.acc).flatMap(r => r.cleared || []));
      const ls = F.ledger({ a: s.acc, to: s.d }).filter(l => !done.has(l.je.id + ':' + l.i));
      const book = F.bal(s.acc, { to: s.d }), unDr = F.sum(ls, l => l.dr), unCr = F.sum(ls, l => l.cr);
      return F.head('Bank reconciliation', '', 'Tick the lines that appear on the bank statement. Book balance − uncleared receipts + uncleared payments must equal the statement balance.')
        + `<div class="pbar"><select data-on="brAcc" style="width:auto">${banks.map(a => `<option value="${a.code}" ${a.code === s.acc ? 'selected' : ''}>${F.esc(a.name)}</option>`).join('')}</select><label>Statement date <input type="date" value="${s.d}" data-on="brD"></label><label>Statement balance <input id="br_sb" type="number" step="0.01" value="${s.sb || ''}" data-on="brSb" data-live="1" style="width:140px"></label></div>`
        + `<div class="kpis">${F.kpi('Book balance', F.rs(book))}${F.kpi('Uncleared receipts', F.rs(unDr))}${F.kpi('Uncleared payments', F.rs(unCr))}${F.kpi('Ticked so far', '<span id="br_tk">' + F.m(0) + '</span>')}${F.kpi('Difference', '<span id="br_diff">—</span>')}</div>`
        + F.table([['', l => `<input type="checkbox" class="brc" value="${l.je.id}:${l.i}" data-v="${l.dr - l.cr}" data-on="brTick">`], ['Date', l => F.fd(l.date)], ['Entry', l => l.je.no], ['Details', l => F.esc(l.je.narr)], ['Deposit', l => l.dr ? F.m(l.dr) : '', 'r'], ['Withdrawal', l => l.cr ? F.m(l.cr) : '', 'r']], ls, { filter: false, empty: 'Everything up to this date is reconciled. ✓' })
        + `<div class="pbar" style="margin-top:10px"><button class="btn p edit" data-act="brSave">Save reconciliation</button></div>`
        + '<h3 style="margin-top:14px">History</h3>' + F.table([['Date', r => F.fd(r.date)], ['Statement balance', r => F.m(r.sb), 'r'], ['Lines cleared', r => (r.cleared || []).length, 'r']], F.rows('bnk_recons').filter(r => r.acc === s.acc).sort((a, b) => b.date.localeCompare(a.date)), { filter: false, empty: 'None yet.' });
    }, after() { F.on.brTick(); }
  });
  F.on.brAcc = t => { F.st('bankrec').acc = t.value; F.render(); };
  F.on.brD = t => { F.st('bankrec').d = t.value; F.render(); };
  F.on.brSb = t => { F.st('bankrec').sb = t.value; F.on.brTick(); };
  F.on.brTick = () => { const s = F.st('bankrec'), done = new Set(F.rows('bnk_recons').filter(r => r.acc === s.acc).flatMap(r => r.cleared || [])); const doneBal = F.sum(F.ledger({ a: s.acc, to: s.d }).filter(l => done.has(l.je.id + ':' + l.i)), l => l.dr - l.cr); const tk = F.sum(F.$$('.brc:checked'), x => +x.dataset.v); if (F.$('br_tk')) F.$('br_tk').textContent = F.m(tk); const sb = F.c(F.val('br_sb')); if (F.$('br_diff')) F.$('br_diff').innerHTML = F.val('br_sb') === '' ? '—' : (doneBal + tk === sb ? '<span class="good">0.00 ✓</span>' : `<span class="bad">${F.m(sb - doneBal - tk)}</span>`); };
  F.act.brSave = () => { const s = F.st('bankrec'), ids = F.$$('.brc:checked').map(x => x.value); if (!ids.length) return F.toast('Tick cleared lines', 'err'); F.run('br', t => { t.put('bnk_recons', { acc: s.acc, date: s.d, sb: F.c(F.val('br_sb')), cleared: ids }); }, 'Reconciliation saved').then(() => F.render()); };

})(window.F);
