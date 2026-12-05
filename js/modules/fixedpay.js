/* ============================================================================
   FIXED COSTS — MONTH CHECKLIST: PLAN → BOOK → PAY
   One row per fixed cost of the month, with its status and the one button to
   press next. Three ways a fixed cost can be handled:
     · "Booked at month end, paid later" (rent to a landlord, lease):
          Book  → Dr rent / Cr 2300 Accrued expenses   (at month end)
          Pay   → Dr 2300 / Cr cash or bank            (whenever it is paid;
                  paying before booking is fine — 2300 then shows it as prepaid)
     · "Paid when due" (security service, cleaning): Pay & book in one step
          → Dr cost / Cr cash or bank
     · "Comes as a bill" (electricity, water, phone): the estimate is only used
          for the daily rate; enter the real bill — paid now (voucher) or on
          credit (supplier bill, then pay the supplier as usual).
   Monthly salaries and factory depreciation are rows too; they are booked and
   paid on their own screens (Payroll → Monthly salaries, Fixed assets).
   When the real cost is booked, the daily accrual of that cost for the month
   is cleared in the same save, so nothing is ever booked twice.
   ============================================================================ */
(F => {
  const esc = F.esc;
  const MODES = { accrue: 'Booked at month end, paid later', pay: 'Paid when due', budget: 'Comes as a bill' };
  const T = () => F.rows('acc_recurring').filter(r => r.active !== false).sort((a, b) => a.name.localeCompare(b.name));
  const shared = acc => F.rows('acc_recurring').filter(r => r.active !== false && r.acc === acc).length > 1;
  /* real cost booked on an account in a month (not the daily accruals / their clearing) */
  const realBooked = (acc, m) => F.sum(F.lines().filter(l => l.a === acc && l.date.slice(0, 7) === m && !(l.je.src && l.je.src.t === 'alloc' && /^(ABS|FXS)-/.test(l.je.src.id || ''))), l => l.dr - l.cr);
  const st = (r, m) => { const b = (r.book || {})[m], p = (r.paid || {})[m] || [], plan = Math.round(F.recAmount(r, m) * F.firstMonthShare(m));
    let booked = b ? b.amt : (r.months || []).includes(m) ? plan : 0, how = b ? b.how : '';
    if (!booked && !shared(r.acc)) { const x = realBooked(r.acc, m); if (x > 0) { booked = x; how = 'entry'; } }
    const paid = r.mode === 'pay' || how === 'cash' ? booked : F.sum(p, x => x.amt);
    return { plan, booked, paid, how, bills: how === 'credit' }; };
  F.fxStatus = st;

  F.fxChecklist = m => {
    const rows = T(), set = F.settings(), sal = F.salaryDetail(m), monthEnd = F.monthEnd(m + '-01');
    const runs = F.rows('pay_runs').filter(r => r.kind === 'monthly' && r.from === m + '-01' && r.status !== 'cancelled');
    const salBooked = F.sum(runs.filter(r => r.status !== 'draft'), r => F.sum(r.lines, l => l.gross + (l.epfCo || 0) + (l.etf || 0))), salPaid = F.sum(runs, r => F.sum(r.lines, l => l.paid || 0)), salPlan = F.sum(sal, x => x.amt + x.allow + x.co);
    const dep = F.depForMonth ? F.depForMonth(m) : [], depAll = F.rows('acc_assets').filter(a => a.status === 'active' && a.method !== 'none' && a.date <= monthEnd), depBooked = F.sum(depAll, a => F.sum((a.depr || []).filter(d => d.m === m && !d.void), d => d.amount)), depPlan = F.sum(depAll, a => F.faMonthly ? F.faMonthly(a) : 0);
    const chip = (ok, part, txt) => `<span class="bd ${ok ? 'g' : part ? 'y' : ''}">${txt}</span>`;
    const R = rows.map(r => { const x = st(r, m), act = [];
      if (r.mode === 'accrue') { if (!x.booked) act.push(`<button class="btn sm p edit" data-act="fxBook" data-id="${r.id}">Book</button>`); if (x.paid < Math.max(x.booked, x.plan)) act.push(`<button class="btn sm edit" data-act="fxPay" data-id="${r.id}">Pay…</button>`); }
      else if (r.mode === 'pay') { if (!x.booked) act.push(`<button class="btn sm p edit" data-act="fxPay" data-id="${r.id}">Pay & book…</button>`); }
      else { if (!x.booked) act.push(`<button class="btn sm p edit" data-act="fxBill" data-id="${r.id}|cash">Bill paid now…</button><button class="btn sm edit" data-act="fxBill" data-id="${r.id}|credit">Bill on credit…</button>`); }
      const done = x.booked && (x.paid >= x.booked || x.how === 'credit');
      return `<tr class="${done ? 'fxdone' : ''}"><td><b>${esc(r.name)}</b><br><small class="muted">${esc(r.acc + ' ' + ((F.acct(r.acc) || {}).name || ''))}${(r.absorb != null ? r.absorb : r.jobs) && F.isProdNature((F.acct(r.acc) || {}).nature) ? ' · in the daily rate' : ' · period cost'}</small></td><td><small>${MODES[r.mode || 'accrue']}</small></td>
        <td class="r">${F.m(x.plan)}${F.firstMonthShare(m) < 1 ? '<br><small class="muted">part month</small>' : ''}</td><td class="r">${x.booked ? F.m(x.booked) + (x.booked !== x.plan ? `<br><small class="${x.booked > x.plan ? 'bad' : 'good'}">${x.booked > x.plan ? '+' : ''}${F.m(x.booked - x.plan)}</small>` : '') : ''}</td>
        <td>${chip(!!x.booked, false, x.booked ? '✓ booked' : 'not booked')} ${r.mode === 'budget' && x.how === 'credit' ? chip(false, true, 'on credit — pay the supplier') : chip(x.booked && x.paid >= x.booked, x.paid > 0, x.paid >= x.booked && x.booked ? '✓ paid' : x.paid ? 'paid ' + F.m(x.paid) : 'not paid')}</td><td class="r fxact">${act.join(' ')}${r.mode === 'accrue' && (r.paid || {})[m] ? `<br><small class="muted">${(r.paid[m]).map(p => F.fd(p.date) + ' ' + F.m(p.amt)).join(', ')}</small>` : ''}</td></tr>`; });
    const salRow = sal.length ? `<tr class="${salBooked && salPaid >= runs.reduce((a, r) => a + F.sum(r.lines, l => l.net), 0) ? 'fxdone' : ''}"><td><b>Monthly salaries</b> <small class="muted">${sal.length} staff</small><br><small class="muted">${sal.filter(x => x.prod).length} factory staff (in the daily rate) · ${sal.filter(x => !x.prod).length} office / sales (not charged to jobs)</small>${F.settings().absorbDaily && !F.settings().absorbSalaries && sal.some(x => x.prod) ? '<br><small class="bad">⚠ Factory salaries are switched OFF for the daily rate — Settings tab → tick “Include monthly production salaries”.</small>' : ''}${sal.some(x => !x.prod) ? `<br><small class="muted">Not in the daily rate: ${sal.filter(x => !x.prod).map(x => F.esc(x.e.name) + ' (' + F.esc((F.CHARGE[x.tg] || '').split(' (')[0]) + ')').join(', ')} — change “Pay charged to” in Employees if they work in the factory.</small>` : ''}</td><td><small>Payroll → Monthly salaries</small></td><td class="r">${F.m(salPlan)}</td><td class="r">${salBooked ? F.m(salBooked) : ''}</td><td>${chip(!!salBooked, false, salBooked ? '✓ run posted' : 'not posted')} ${chip(salBooked && salPaid >= F.sum(runs, r => F.sum(r.lines, l => l.net)), salPaid > 0, salPaid ? 'paid ' + F.m(salPaid) : 'not paid')}</td><td class="r fxact"><button class="btn sm ${salBooked ? '' : 'p'}" data-act="fxGoSal">${salBooked ? 'Pay & issue' : 'Monthly salaries'}</button></td></tr>` : '';
    const depRow = depAll.length ? `<tr class="${depBooked ? 'fxdone' : ''}"><td><b>Depreciation</b> <small class="muted">${depAll.length} assets</small><br><small class="muted">factory part ${F.m(F.sum(dep, x => x.amt))} is in the daily rate</small></td><td><small>Fixed assets (no money paid)</small></td><td class="r">${F.m(depPlan)}</td><td class="r">${depBooked ? F.m(depBooked) : ''}</td><td>${chip(!!depBooked, false, depBooked ? '✓ posted' : 'not posted')} <span class="bd">no payment</span></td><td class="r fxact">${depBooked ? '' : `<button class="btn sm p edit" data-act="fxGoDep" data-id="${m}">Post depreciation</button>`}</td></tr>` : '';
    const todo = rows.filter(r => { const x = st(r, m); return !x.booked || (r.mode === 'accrue' && x.paid < x.booked); }).length + (sal.length && !salBooked ? 1 : 0) + (depAll.length && !depBooked ? 1 : 0);
    return `<div class="card"><div class="mch"><h3>Month checklist — ${m}</h3><span class="bd ${todo ? 'y' : 'g'}">${todo ? todo + ' to do' : '✓ all booked & paid'}</span></div>
      <div class="fxsteps"><div><b>1 · Plan</b><span>Each cost with its usual monthly amount. The jobs are charged every working day from these amounts (daily fixed rate).</span></div><div><b>2 · Book</b><span>At month end book the real cost: rent by <i>Book</i>, bills by <i>Bill…</i>, salaries in Payroll, depreciation in Fixed assets. The daily accrual of that cost is cleared automatically.</span></div><div><b>3 · Pay</b><span>Pay when the money goes out. Rent: <i>Pay…</i> (clears what is owed). Paid-when-due items book and pay together. Bills on credit are paid in Supplier payments.</span></div></div>
      <div class="tw"><table class="fxtab"><tr><th>Cost</th><th>How it is handled</th><th class="r">Plan</th><th class="r">Booked</th><th>Status</th><th class="r">Next step</th></tr>${R.join('')}${salRow}${depRow}
      <tr class="sub"><td colspan="2">Total</td><td class="r">${F.m(F.sum(rows, r => st(r, m).plan) + salPlan + depPlan)}</td><td class="r">${F.m(F.sum(rows, r => st(r, m).booked) + salBooked + depBooked)}</td><td colspan="2"></td></tr></table></div>
      ${rows.length ? '' : '<p class="muted">No fixed costs yet — press <b>+ Fixed cost</b> (rent, electricity, security…).</p>'}
      <div class="pa" style="margin-top:8px"><button class="btn edit" data-act="recAmt">Save changed plan amounts</button><button class="btn edit" data-act="fxBookAll">Book all month-end items</button><button class="btn edit" data-act="fxSettle" title="Normally automatic">Clear remaining daily accruals</button></div>
      <p class="muted sm">Still accrued for ${m} (jobs charged, real cost not booked yet): <b>${F.m(F.sum(Object.values(F.fixedAccrued(m))))}</b>. Plan amounts can be changed for this month in the plan table below.</p></div>`;
  };

  /* ---------- actions ---------- */
  const recById = id => F.get('acc_recurring', id);
  const mark = (t, r, m, patch) => { const x = F.clone(r); if (patch.book) { x.book = Object.assign({}, x.book || {}, { [m]: patch.book }); x.months = [...new Set((x.months || []).concat(m))]; } if (patch.pay) { x.paid = Object.assign({}, x.paid || {}); x.paid[m] = (x.paid[m] || []).concat(patch.pay); } t.put('acc_recurring', x); };
  const txBook = (t, r, m, amt, date) => { const no = t.no('REC'), je = t.post({ date, narr: r.name + ' — ' + m + ' (booked)', src: { t: 'recurring', id: r.id, no }, lines: [{ a: r.acc, dr: amt, memo: r.name + ' ' + m }, { a: '2300', cr: amt, memo: r.name + ' ' + m }] }); mark(t, r, m, { book: { amt, date, je: je.id, how: 'accrue' } }); return je; };
  F.act.fxBook = id => { const r = recById(id), m = F.st('recurring').m, x = st(r, m);
    F.modal('Book ' + r.name + ' for ' + m, `<p>The cost of the month goes to <b>${esc(r.acc + ' ' + ((F.acct(r.acc) || {}).name || ''))}</b> and is owed (2300 Accrued expenses) until you pay it.</p><div class="row2">${F.fld('Date', F.inp('fb_d', F.monthEnd(m + '-01'), { type: 'date' }))}${F.fld('Amount (Rs)', F.inp('fb_a', F.dc(x.plan), { type: 'number' }))}</div>`, `<button class="btn" data-act="close">Cancel</button><button class="btn p" data-act="fxBookGo" data-id="${id}">Book</button>`); };
  F.act.fxBookGo = id => F.run('fxb', t => { const r = recById(id), m = F.st('recurring').m, amt = F.c(F.val('fb_a')); if (!(amt > 0)) throw new Error('Enter the amount'); if (st(r, m).booked) throw new Error(r.name + ' is already booked for ' + m); txBook(t, r, m, amt, F.val('fb_d')); }, 'Booked').then(ok => { if (ok) { F.close(); F.render(); } });
  F.act.fxBookAll = () => { const m = F.st('recurring').m, due = T().filter(r => r.mode === 'accrue' && !st(r, m).booked); if (!due.length) return F.toast('Nothing to book at month end for ' + m); F.run('fxba', t => { due.forEach(r => txBook(t, r, m, st(r, m).plan, F.monthEnd(m + '-01'))); }, due.length + ' booked').then(() => F.render()); };
  F.act.fxPay = id => { const r = recById(id), m = F.st('recurring').m, x = st(r, m), owe = r.mode === 'pay' ? x.plan : Math.max(0, (x.booked || x.plan) - x.paid);
    F.modal((r.mode === 'pay' ? 'Pay & book ' : 'Pay ') + r.name + ' — ' + m, `<p>${r.mode === 'pay' ? 'Books the cost and pays it in one entry: Dr ' + esc(r.acc) + ' / Cr cash or bank.' : x.booked ? 'Pays what is owed: Dr 2300 Accrued expenses / Cr cash or bank.' : 'Not booked yet — paying now is fine (paid in advance); <i>Book</i> at month end settles it.'}</p>
      <div class="row3">${F.fld('Date', F.inp('fp_d', F.today(), { type: 'date' }))}${F.fld('Amount (Rs)', F.inp('fp_a', F.dc(owe), { type: 'number' }))}${F.fld('Paid from', `<select id="fp_acc">${F.accOpts(a => a.kind === 'cash' || a.kind === 'bank', r.payAcc)}</select>`)}</div>${F.fld('Reference / cheque no', F.inp('fp_r', ''))}`, `<button class="btn" data-act="close">Cancel</button><button class="btn p" data-act="fxPayGo" data-id="${id}">${r.mode === 'pay' ? 'Pay & book' : 'Pay'}</button>`); };
  F.act.fxPayGo = id => F.run('fxp', t => { const r = recById(id), m = F.st('recurring').m, amt = F.c(F.val('fp_a')), acc = F.val('fp_acc'), date = F.val('fp_d'), ref = F.val('fp_r'); if (!(amt > 0)) throw new Error('Enter the amount'); if (!acc) throw new Error('Choose the cash or bank account');
    const no = t.no('REC');
    if (r.mode === 'pay') { if (st(r, m).booked) throw new Error(r.name + ' is already booked for ' + m); const je = t.post({ date, narr: r.name + ' — ' + m + ' paid' + (ref ? ' (' + ref + ')' : ''), src: { t: 'recurring', id: r.id, no }, lines: [{ a: r.acc, dr: amt, memo: r.name + ' ' + m }, { a: acc, cr: amt }] }); mark(t, r, m, { book: { amt, date, je: je.id, how: 'cash' }, pay: { amt, date, acc, je: je.id, ref } }); }
    else { const je = t.post({ date, narr: r.name + ' — ' + m + ' payment' + (ref ? ' (' + ref + ')' : ''), src: { t: 'recurring', id: r.id, no }, lines: [{ a: '2300', dr: amt, memo: r.name + ' ' + m + ' paid' }, { a: acc, cr: amt }] }); mark(t, r, m, { pay: { amt, date, acc, je: je.id, ref } }); }
  }, 'Paid').then(ok => { if (ok) { F.close(); F.render(); } });
  /* bills (electricity, water…): open a voucher or a supplier bill already filled in; the row is marked when it is saved */
  F.act.fxBill = v => { const [id, how] = v.split('|'), r = recById(id), m = F.st('recurring').m, x = st(r, m); F.S._fxBill = { id, m, how }; F.S._fxMonth = m;
    if (how === 'cash') { F.act.vNew('payment'); setTimeout(() => { F.G.vc.rows = [{ a: r.acc, memo: r.name + ' ' + m, amt: x.plan }]; F.gridRedraw('vc'); if (F.$('vc_payee')) F.$('vc_payee').value = r.name; F.toast('Type the real amount from the bill, then post'); }, 40); }
    else { F.act.billNew(); setTimeout(() => { if (F.G.ble) { F.G.ble.rows = [{ acc: r.acc, memo: r.name + ' ' + m, amt: x.plan }]; F.gridRedraw('ble'); } F.toast('Choose the supplier (e.g. CEB), type the real amount, then post'); }, 40); } };
  F.hooks.afterCommit.push(ops => { const b = F.S._fxBill; if (!b) return; const je = ops.find(o => o.col === 'acc_journal' && !o.del && o.rec.src && ['voucher', 'bill'].includes(o.rec.src.t) && (o.rec.lines || []).some(l => l.a === (recById(b.id) || {}).acc && l.dr > 0)); if (!je) return; F.S._fxBill = null; delete F.S._fxMonth; const r = recById(b.id), amt = F.sum(je.rec.lines.filter(l => l.a === r.acc), l => l.dr - l.cr); F.db.commit([{ col: 'acc_recurring', rec: Object.assign(F.clone(r), { months: [...new Set((r.months || []).concat(b.m))], book: Object.assign({}, r.book || {}, { [b.m]: { amt, date: je.rec.date, je: je.rec.id, how: b.how === 'cash' ? 'cash' : 'credit' } }) }) }]).then(() => { if (F.cur() === 'recurring') F.render(); }).catch(() => { }); });
  addEventListener('click', e => { if (F.S._fxMonth && F.S._fxBill && e.target.closest && e.target.closest('[data-act=close]')) { F.S._fxBill = null; delete F.S._fxMonth; } }, true);
  F.act.fxGoSal = () => { F.go('payroll'); F.st('payroll').tab = 'monthly'; setTimeout(() => F.render(), 50); };
  F.act.fxGoDep = m => { F.st('assets').m = m; F.go('assets'); };

  /* a voucher straight to a fixed-cost account that is already booked for the month would book it twice — refuse inside the save */
  const tx1 = F.tx; F.tx = () => { const t = tx1(), post = t.post; t.post = function (o) { if (o.src && o.src.t === 'voucher') (o.lines || []).forEach(l => { if (!((l.dr || 0) > 0)) return; const m = (o.date || '').slice(0, 7), r = F.rows('acc_recurring').find(x => x.active !== false && x.mode === 'accrue' && x.acc === l.a && !shared(x.acc)); if (r && st(r, m).booked) throw new Error(r.name + ' for ' + m + ' is already booked (owed in 2300 Accrued expenses). Pay it from Fixed & Recurring Costs → ' + r.name + ' → Pay, otherwise it is booked twice.'); }); return post.call(t, o); }; return t; };
  /* "Post due items" = book month-end items and pay-when-due items with their usual account */
  F.act.recPost = () => { const m = F.st('recurring').m, due = T().filter(r => r.mode !== 'budget' && !st(r, m).booked); if (!due.length) return F.toast('Everything is already booked for ' + m);
    F.run('recP', t => { const date = F.monthEnd(m + '-01'); due.forEach(r => { const amt = st(r, m).plan; if (r.mode === 'pay') { if (!r.payAcc) throw new Error(r.name + ': choose the account it is paid from (Edit)'); const no = t.no('REC'), je = t.post({ date, narr: r.name + ' — ' + m + ' paid', src: { t: 'recurring', id: r.id, no }, lines: [{ a: r.acc, dr: amt, memo: r.name + ' ' + m }, { a: r.payAcc, cr: amt }] }); mark(t, r, m, { book: { amt, date, je: je.id, how: 'cash' }, pay: { amt, date, acc: r.payAcc, je: je.id } }); } else txBook(t, r, m, amt, date); }); t.audit('post', 'acc_recurring', m, due.length + ' items'); }, 'Booked').then(() => F.render()); };
  /* plug the checklist into the month view (replaces the old plain table) */
  F.MODES_FX = MODES;
})(window.F);
