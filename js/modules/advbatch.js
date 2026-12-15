/* ============================================================================
   👥 ADVANCES — MANY AT ONCE (v3.21)
   Every worker in one list: type an amount for each, one date and one cash / bank.
   Each becomes its own advance (or staff loan) with its own number and journal,
   all in one save. Button on Advances & Staff Loans.
   ============================================================================ */
(F => {
  const today = F.today, KIND = { advance: 'Salary advance', loan: 'Staff loan' };
  /* 👥 ADVANCES — MANY AT ONCE (v3.21): every worker in one list, type an amount for each, one date and one cash/bank,
     each becomes its own advance record (own number, own journal) — all in one save */
  F.act.advBatch = () => { const E = F.rows('mst_employees').filter(e => e.active !== false).sort((a, b) => String(a.name).localeCompare(String(b.name)));
    F.modal('👥 Advances — many at once', `<div class="row4">${F.fld('Date', F.inp('ab_d', today(), { type: 'date' }))}${F.fld('Paid from', `<select id="ab_acc">${F.accOpts(a => a.kind === 'cash' || a.kind === 'bank')}</select>`)}${F.fld('Type', F.sel('ab_k', [['advance', 'Salary advance'], ['loan', 'Staff loan']], 'advance'))}${F.fld('Note (all lines)', F.inp('ab_n', ''))}</div>
      <input type="search" id="ab_q" placeholder="🔍 Find a worker…" style="margin:6px 0;width:260px">
      <div class="tw" style="max-height:52vh;overflow:auto"><table class="grid" id="ab_t"><tr><th>Worker</th><th>Pay type</th><th class="r">Advance now</th><th class="r">Loan now</th><th class="r">Amount (Rs)</th><th class="r">Instalment (loans)</th></tr>${E.map(e => `<tr data-n="${F.esc(String(e.name).toLowerCase())}"><td><b>${F.esc(e.name)}</b> <small class="muted">${F.esc(e.code || '')}</small></td><td><small>${F.esc(e.payType || '')}</small></td><td class="r">${F.m(F.advBal(e.id))}</td><td class="r">${F.m(F.loanBal(e.id))}</td><td><input class="abm r" data-e="${e.id}" type="number" step="0.01" min="0" style="width:120px"></td><td><input class="abi r" data-e="${e.id}" type="number" step="0.01" min="0" style="width:110px"></td></tr>`).join('')}</table></div>
      <div class="totbox" style="margin-top:8px"><div><span>Workers</span><b id="ab_n2">0</b></div><div class="t"><span>Total to pay</span><b id="ab_tot">0.00</b></div></div>`,
      `<button class="btn" data-act="close">Cancel</button><button class="btn p" data-act="advBatchSave">Pay all</button>`, 'xl');
    const re = () => { const v = F.$$('.abm').filter(x => F.c(x.value) > 0); F.$('ab_n2').textContent = v.length; F.$('ab_tot').textContent = F.m(F.sum(v, x => F.c(x.value))); };
    F.$$('.abm').forEach(x => x.addEventListener('input', re)); F.$('ab_q').addEventListener('input', e => { const q = e.target.value.trim().toLowerCase(); F.$$('#ab_t tr[data-n]').forEach(r => { r.style.display = !q || r.dataset.n.includes(q) ? '' : 'none'; }); }); };
  F.act.advBatchSave = () => F.run('advb', t => { const date = F.val('ab_d'), acc = F.val('ab_acc'), kind = F.val('ab_k'), note = F.val('ab_n'); if (!date || !acc) throw new Error('Choose the date and the account');
    const L = F.$$('.abm').map(x => ({ emp: x.dataset.e, amount: F.c(x.value), inst: F.c((F.$$('.abi').find(y => y.dataset.e === x.dataset.e) || {}).value || 0) })).filter(x => x.amount > 0); if (!L.length) throw new Error('Type an amount for at least one worker');
    const total = F.sum(L, x => x.amount); if ((F.acct(acc) || {}).kind === 'cash' && F.bal(acc, { to: date }) < total ) throw new Error(((F.acct(acc) || {}).name || acc) + ' has ' + F.m(F.bal(acc, { to: date })) + ' on ' + F.fd(date) + ' — paying ' + F.m(total) + ' would take it below zero. Enter the cash that came in first, or pay from the bank.');
    const nos = []; L.forEach(x => { const id = F.uid(), no = t.no('ADV'), src = { t: 'advance', id, no }, nm = F.ename(x.emp);
      const je = t.post({ date, narr: KIND[kind] + ' ' + no + ' — ' + nm + (note ? ' · ' + note : ''), src, lines: kind === 'loan' ? [{ a: '1255', dr: x.amount, e: x.emp }, { a: acc, cr: x.amount }] : [{ a: '1250', dr: x.amount, e: x.emp }, { a: acc, cr: x.amount }] });
      t.put('pay_advances', { id, no, date, emp: x.emp, kind, amount: x.amount, acc, note, je: je.id, status: 'posted', batch: true });
      if (kind === 'loan') t.put('pay_loans', { emp: x.emp, adv: id, date, amount: x.amount, inst: x.inst || x.amount, status: 'active' });
      else if (x.inst) { const e = F.emp(x.emp); if (e && e.advInstall !== x.inst) t.put('mst_employees', Object.assign(F.clone(e), { advInstall: x.inst })); }
      nos.push(no); });
    t.audit('post', 'pay_advances', nos[0] + (nos.length > 1 ? ' – ' + nos[nos.length - 1] : ''), L.length + ' workers ' + F.m(total));
    t.note && t.note(`<h3>${KIND[kind]}s</h3><p>${L.length} workers · ${F.rs(total)} from ${F.esc((F.acct(acc) || {}).name || acc)} · ${nos.join(', ')}</p>`);
  }, 'Advances paid').then(ok => { if (ok) { F.close(); F.render(); } });
  /* the button on the Advances screen */
  const r0 = F.routes.advances && F.routes.advances.render; if (r0) F.routes.advances.render = function () { const h = r0.apply(this, arguments); return typeof h === 'string' ? h.replace('<button class="btn p" data-act="advNew" data-id="advance">+ Advance</button>', '<button class="btn p" data-act="advBatch">👥 Advances — many at once</button><button class="btn" data-act="advNew" data-id="advance">+ Advance</button>') : h; };
})(window.F);
