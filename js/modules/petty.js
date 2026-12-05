/* ============================================================================
   PETTY CASH (imprest) — from the old system, upgraded
   · Float (imprest) level, balance, top-up suggestion "top up to float".
   · Top up  = transfer voucher  Dr 1010 Petty Cash / Cr cash or bank.
   · Expense = payment voucher paid from 1010 (job charging works as usual).
   · Count   = cash count; a difference goes to 6920 Cash Over / Short.
   · Register with running balance + spending by account for the period.
   Everything posts through the normal vouchers, so books, cash book and
   reports stay one set of figures.
   ============================================================================ */
(F => {
  const esc = F.esc, PC = '1010';
  const flt = () => F.setting('pettyFloat') || 0;
  F.route('petty', {
    title: 'Petty Cash', render() {
      const s = F.st('petty'); const per = F.period('petty');
      const bal = F.bal(PC), fl = flt(), need = fl ? Math.max(0, fl - bal) : 0;
      const open = F.bal(PC, { to: F.addDays(s.from, -1) });
      const ls = F.ledger({ a: PC, from: s.from, to: s.to }); let run = open;
      const rows = ls.map(l => { run += l.dr - l.cr; return Object.assign({}, l, { run }); }).reverse();
      const spend = {}; ls.filter(l => l.cr).forEach(l => (l.je.lines || []).filter(x => x.dr && x.a !== PC).forEach(x => { spend[x.a] = (spend[x.a] || 0) + x.dr; }));
      const sp = Object.entries(spend).sort((a, b) => b[1] - a[1]), mx = Math.max(1, ...sp.map(x => x[1]));
      const last = F.setting('pettyCount');
      return F.head('Petty cash', `<button class="btn edit" data-act="pcTop">＋ Top up</button><button class="btn p edit" data-act="pcExp">− Petty expense</button><button class="btn edit" data-act="pcCount">Count cash</button><button class="btn" data-act="pcFloat">Float level</button>`, 'Small daily payments (tea, transport, repairs, stationery). Top up from the main cash or bank; every expense is a voucher, so it appears in the cash book and the reports.')
        + `<div class="kpis">${F.kpi('Petty cash balance', F.rs(bal), bal < 0 ? 'below zero — check entries' : 'in the box now', bal < 0 ? 'bad' : '')}${F.kpi('Float (imprest)', fl ? F.rs(fl) : 'not set', fl ? 'normal amount in the box' : 'set it with "Float level"')}${F.kpi('Top up needed', need ? F.rs(need) : '—', need ? 'to bring it back to the float' : '', need ? 'warn' : 'ok')}${F.kpi('Spent this period', F.rs(F.sum(ls, l => l.cr)), ls.filter(l => l.cr).length + ' payments')}${F.kpi('Last count', last ? F.fd(last.date) : 'never', last ? (last.diff ? (last.diff < 0 ? 'short ' : 'over ') + F.m(Math.abs(last.diff)) : 'agreed') : 'count the box weekly', last ? (last.diff ? 'warn' : 'ok') : 'warn')}</div>`
        + per + `<div style="display:grid;grid-template-columns:2fr 1fr;gap:12px;align-items:start"><div class="card"><h3>Petty cash book</h3>${F.table([['Date', l => F.fd(l.date)], ['No', l => esc(l.je.no || '')], ['Details', l => esc(l.je.narr || '') + (l.memo ? ` <small class="muted">${esc(l.memo)}</small>` : '')], ['In', l => l.dr ? F.m(l.dr) : '', 'r', r => F.m(F.sum(r, l => l.dr))], ['Out', l => l.cr ? F.m(l.cr) : '', 'r', r => F.m(F.sum(r, l => l.cr))], ['Balance', l => `<b>${F.m(l.run)}</b>`, 'r']], rows, { empty: 'No petty cash entries in this period.' })}<p class="muted sm">Opening balance ${F.fd(s.from)}: <b>${F.m(open)}</b></p></div>
          <div class="card"><h3>Where it was spent</h3>${sp.length ? sp.map(([a, v]) => `<div style="margin:6px 0"><div style="display:flex;justify-content:space-between"><span>${esc((F.acct(a) || {}).name || a)}</span><b>${F.m(v)}</b></div><div style="background:var(--ac2);border-radius:5px;height:7px"><div style="width:${v / mx * 100}%;background:var(--ac);height:7px;border-radius:5px"></div></div></div>`).join('') : F.empty('Nothing spent in this period.')}</div></div>`;
    }
  });
  const after = (fn, ms) => setTimeout(fn, ms || 30);
  F.act.pcTop = () => { F.act.vNew('contra'); after(() => { const to = F.$('vc_to'), fr = F.$('vc_acc'); if (to) to.value = PC; if (fr && fr.value === PC) { const o = [...fr.options].find(x => x.value !== PC); if (o) fr.value = o.value; } const need = flt() ? Math.max(0, flt() - F.bal(PC)) : 0; if (need && F.$('vc_amt')) F.$('vc_amt').value = F.dc(need); if (F.$('vc_n')) F.$('vc_n').value = 'Petty cash top-up'; }); };
  F.act.pcExp = () => { F.act.vNew('payment'); after(() => { const a = F.$('vc_acc'); if (a) a.value = PC; }); };
  F.act.pcFloat = () => F.modal('Petty cash float', `<p class="muted sm">The usual amount kept in the petty cash box. The screen then shows how much to top up.</p>${F.fld('Float (Rs)', F.inp('pc_fl', flt() ? F.dc(flt()) : '', { type: 'number' }))}`, `<button class="btn" data-act="close">Cancel</button><button class="btn p" data-act="pcFloatSave">Save</button>`);
  F.act.pcFloatSave = () => F.run('pcf', t => { t.put('sys_settings', Object.assign(F.clone(F.get('sys_settings', 'main') || { id: 'main' }), { pettyFloat: F.c(F.val('pc_fl')) })); }, 'Saved').then(ok => { if (ok) { F.close(); F.render(); } });
  F.act.pcCount = () => { const bal = F.bal(PC); F.modal('Count petty cash', `<p>Books say <b>${F.rs(bal)}</b> is in the box.</p><div class="row3">${F.fld('Date', F.inp('pc_d', F.today(), { type: 'date' }))}${F.fld('Counted (Rs)', F.inp('pc_c', '', { type: 'number', on: 'pcC' }))}</div><div id="pc_diff" class="sm"></div>`, `<button class="btn" data-act="close">Cancel</button><button class="btn p" data-act="pcCountSave">Save count</button>`); };
  F.on.pcC = () => { const d = F.c(F.val('pc_c')) - F.bal(PC, { to: F.val('pc_d') }); F.$('pc_diff').innerHTML = !F.val('pc_c') ? '' : d === 0 ? '<span class="good">✔ Agrees with the books.</span>' : `<span class="bad">${d < 0 ? 'Short' : 'Over'} by ${F.rs(Math.abs(d))}</span> — it will be posted to 6920 Cash Over / Short.`; };
  F.act.pcCountSave = () => F.run('pcc', t => {
    const date = F.val('pc_d'), c = F.c(F.val('pc_c')); if (F.val('pc_c') === '') throw new Error('Enter the counted amount');
    const d = c - F.bal(PC, { to: date }), id = F.uid(), no = t.no('PCC');
    if (d) t.post({ date, narr: no + ' Petty cash count ' + F.m(c) + (d < 0 ? ' — short ' : ' — over ') + F.m(Math.abs(d)), src: { t: 'pettycount', id, no }, lines: d < 0 ? [{ a: '6920', dr: -d }, { a: PC, cr: -d }] : [{ a: PC, dr: d }, { a: '6920', cr: d }] });
    t.put('sys_settings', Object.assign(F.clone(F.get('sys_settings', 'main') || { id: 'main' }), { pettyCount: { date, amt: c, diff: d, no } }));
    t.audit('count', 'petty', no, F.m(c));
  }, 'Count saved').then(ok => { if (ok) { F.close(); F.render(); } });
})(window.F);
