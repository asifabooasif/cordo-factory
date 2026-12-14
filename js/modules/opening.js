/* ============================================================================
   OPENING BALANCES — the ONE place where opening figures enter the books.
   (Merged: Opening Balances, Opening Manager, Setup Wizard opening steps,
    item-screen opening stock, opening cheques, existing advances & loans.)
   Each section is one journal entry dated the opening date, balanced against
   3200 Opening Balance Equity. A section can be corrected and re-posted: the
   old entry is cancelled and the new one posted in the same save.
   ============================================================================ */
(F => {
  const SEC = [['acc', 'Cash, bank & other balances'], ['cust', 'Customers owe us'], ['supp', 'We owe suppliers'], ['stock', 'Stock on hand'], ['emp', 'Staff advances & loans'], ['chq', 'Cheques in hand / issued']];
  const ob = () => (F.get('sys_settings', 'opening') || { id: 'opening', sections: {} });
  const skuOf = s => s ? s.split('|') : ['', ''];
  const dueOf = (p, d) => { const x = F.party(p) || {}; return x.creditDays ? F.addDays(d, x.creditDays) : d; };
  /* advance lines (customer overpaid / we paid a supplier in advance) */
  const advLine = (sec, p, v) => sec === 'cust' ? { a: '2400', cr: v, p, memo: 'Opening — paid in advance / overpaid' } : { a: '1260', dr: v, p, memo: 'Opening — paid in advance' };
  const lineOk = r => { if (!r.p) throw new Error('Each line needs a customer / supplier'); { const od = F.setting('openingDate'); if (od && r.d && r.d > od) throw new Error(F.pname(r.p) + (r.ref ? ' ' + r.ref : '') + ': dated ' + F.fd(r.d) + ', after the opening date ' + F.fd(od) + '. Enter it as a normal ' + (F.party(r.p) && F.party(r.p).type === 'supplier' ? 'bill' : 'invoice') + ' instead, or move the opening date.'); } if (!(r.amt > 0) && !(r.adv > 0)) throw new Error(F.pname(r.p) + ': enter the amount still open or the amount paid in advance'); };
  const BLOCK = ['1200', '1110', '1260', '2000', '2150', '2400', '1250', '1255', '2200', '2210', '1300', '1310', '1320', '5291', '3200', '2050'];

  F.route('opening', {
    title: 'Opening Balances', render() {
      const s = F.st('opening', { tab: 'acc' }), o = ob(), od = F.setting('openingDate');
      let h = F.head('Opening balances', '', 'Enter what the factory owns and owes on the day you start using this system. Fixed assets and bank loans that already exist are entered on their own screens with the option "Existing (opening)".');
      h += `<div class="card"><div class="row3">${F.fld('Opening date (the books start on this day)', F.inp('ob_date', od || F.fyStart(), { type: 'date' }))}<div>${F.fld('Opening balance equity (3200)', `<input readonly value="${F.m(-F.drBal({ a: '3200' }))}">`)}</div><div style="align-self:end;display:flex;gap:6px;flex-wrap:wrap"><button class="btn edit" data-act="obDate">Save date</button><button class="btn edit" data-act="obCap">Move 3200 to Owner capital</button></div></div>
        <div class="row3">${SEC.map(([k, l]) => `<div>${(o.sections[k] && o.sections[k].je) ? '✅' : '⬜'} ${l}${o.sections[k] && o.sections[k].total ? ' · ' + F.m(o.sections[k].total) : ''}</div>`).join('')}</div></div>`;
      if (!od) return h + '<p class="note w">Set and save the opening date first.</p>';
      h += F.tabs('opening', SEC, s.tab);
      const rows = (o.sections[s.tab] || {}).rows || [];
      if (s.tab === 'acc') h += '<p class="muted sm">Debit = what you have (cash, bank, deposits, VAT recoverable). Credit = what you owe or own (accrued expenses, EPF payable, capital). The difference goes to 3200.</p>' + F.grid('ob', [{ k: 'a', h: 'Account', t: 'acc', items: () => F.accItems(a => !BLOCK.includes(a.code) && a.type !== 'income' && a.type !== 'expense'), w: '50%' }, { k: 'dr', h: 'Debit', t: 'money' }, { k: 'cr', h: 'Credit', t: 'money' }], F.clone(rows), { foot: rs => `<b>Dr ${F.m(F.sum(rs, r => r.dr || 0))} · Cr ${F.m(F.sum(rs, r => r.cr || 0))}</b>` });
      if (s.tab === 'cust') h += '<p class="muted sm">One line per unpaid invoice (best for ageing) or one total per customer. Receipts can then be allocated to these lines.</p>' + F.grid('ob', [{ k: 'p', h: 'Customer', t: 'party', items: () => F.partyItems('customer'), w: '35%' }, { k: 'ref', h: 'Invoice no', t: 'text' }, { k: 'd', h: 'Invoice date', t: 'text' }, { k: 'amt', h: 'Amount due', t: 'money' }], F.clone(rows), { foot: rs => `<b>Total ${F.m(F.sum(rs, r => r.amt || 0))}</b>` });
      if (s.tab === 'supp') h += '<p class="muted sm">One line per unpaid bill or one total per supplier.</p>' + F.grid('ob', [{ k: 'p', h: 'Supplier', t: 'party', items: () => F.partyItems('supplier'), w: '35%' }, { k: 'ref', h: 'Bill no', t: 'text' }, { k: 'd', h: 'Bill date', t: 'text' }, { k: 'amt', h: 'Amount owed', t: 'money' }], F.clone(rows), { foot: rs => `<b>Total ${F.m(F.sum(rs, r => r.amt || 0))}</b>` });
      if (s.tab === 'stock') h += `<div class="pbar"><button class="btn sm" data-act="obStockAll" data-id="mat">Load all materials</button><button class="btn sm" data-act="obStockAll" data-id="fg">Load all finished goods</button>${F.get('sys_settings', 'legacy') ? '<button class="btn sm" data-act="obStockOld">Fill from old system</button>' : ''}</div><p class="muted sm">Materials: quantity in their unit × purchase cost. Finished goods: packs × cost per pack.</p>` + F.grid('ob', [{ k: 'sku', h: 'Item', t: 'sku', items: () => F.skuItems(), w: '45%' }, { k: 'qty', h: 'Quantity', t: 'num' }, { k: 'rate', h: 'Cost per unit / pack', t: 'money' }, { k: 'v', h: 'Value', t: 'calc', f: r => F.m(Math.round((r.qty || 0) * (r.rate || 0))) }], F.clone(rows), { change: (r, k) => { if (k === 'sku' && r.sku && !r.rate) { const [i] = skuOf(r.sku), it = F.item(i) || {}; r.rate = it.cat === F.FG ? Math.round((it.cost || 0) * (it.pack || 1)) || F.bomCostPair(it) * (it.pack || 1) : it.buyPrice || 0; return true; } }, foot: rs => `<b>Total ${F.m(F.sum(rs, r => Math.round((r.qty || 0) * (r.rate || 0))))}</b>` });
      if (s.tab === 'emp') h += F.grid('ob', [{ k: 'e', h: 'Employee', t: 'emp', items: F.empItems, w: '35%' }, { k: 'adv', h: 'Salary advance balance', t: 'money' }, { k: 'loan', h: 'Staff loan balance', t: 'money' }, { k: 'inst', h: 'Loan instalment / month', t: 'money' }], F.clone(rows), { foot: rs => `<b>Advances ${F.m(F.sum(rs, r => r.adv || 0))} · Loans ${F.m(F.sum(rs, r => r.loan || 0))}</b>` });
      if (s.tab === 'chq') h += '<p class="muted sm">Post-dated cheques received from customers and not yet banked, and cheques you issued that the bank has not yet paid. (Do not include these amounts again in Customers / Suppliers.)</p>' + F.grid('ob', [{ k: 'kind', h: 'Type', t: 'sel', opts: [['received', 'Received'], ['issued', 'Issued']] }, { k: 'p', h: 'Customer / supplier', t: 'party', items: () => F.partyItems(), w: '25%' }, { k: 'no', h: 'Cheque no', t: 'text' }, { k: 'bank', h: 'Bank', t: 'text' }, { k: 'd', h: 'Cheque date', t: 'text' }, { k: 'amt', h: 'Amount', t: 'money' }], F.clone(rows), {});
      h += `<div class="pbar" style="margin-top:10px"><button class="btn p edit" data-act="obPost" data-id="${s.tab}">${(o.sections[s.tab] || {}).je ? 'Re-post this section' : 'Post this section'}</button>${(o.sections[s.tab] || {}).je ? `<a class="btn" href="#/journal?je=${o.sections[s.tab].je}">View entry</a>` : ''}</div>`;
      return h;
    }
  });
  F.act.obDate = () => { const d = F.val('ob_date'); if (!d) return; if (Object.values(ob().sections).some(x => x.je) && d !== F.setting('openingDate')) return F.toast('Sections are already posted on ' + F.fd(F.setting('openingDate')) + '. Re-post them after changing… (clear them first).', 'err'); F.run('obd', t => { t.put('sys_settings', Object.assign(F.clone(F.get('sys_settings', 'main') || { id: 'main' }), { openingDate: d })); }, 'Opening date saved').then(() => F.render()); };
  F.act.obCap = () => { const b = -F.drBal({ a: '3200' }); if (!b) return F.toast('3200 is zero'); if (!F.ask('Move ' + F.m(b) + ' from Opening balance equity to Owner capital?')) return; F.run('obc', t => { t.post({ date: F.setting('openingDate'), narr: 'Opening balance equity transferred to capital', src: { t: 'opening', no: 'OB-CAP' }, lines: b > 0 ? [{ a: '3200', dr: b }, { a: '3000', cr: b }] : [{ a: '3000', dr: -b }, { a: '3200', cr: -b }] }); }, 'Moved to capital').then(() => F.render()); };
  F.act.obStockAll = w => { const fg = w === 'fg', have = new Set(F.G.ob.rows.map(r => r.sku)); F.skus(i => (i.cat === F.FG) === fg).forEach(s => { const k = s.item + '|' + s.variant; if (!have.has(k)) { const it = F.item(s.item); F.G.ob.rows.push({ sku: k, qty: 0, rate: fg ? Math.round((it.cost || 0) * (it.pack || 1)) : it.buyPrice || 0 }); } }); F.G.ob.rows = F.G.ob.rows.filter(r => r.sku || r.qty); F.gridRedraw('ob'); };
  F.act.obStockOld = () => { const L = F.get('sys_settings', 'legacy') || {}, st = L.stock || {}; F.G.ob.rows = Object.keys(st).filter(k => st[k].qty > 0 && F.item(k.split('|')[0])).map(k => ({ sku: k, qty: st[k].qty, rate: Math.round(st[k].value / st[k].qty) })); F.gridRedraw('ob'); F.toast(F.G.ob.rows.length + ' items filled from the old system — check every line before posting'); };

  F.act.obPost = sec => F.run('obp', t => {
    if (!F.G.ob || !F.G.ob.rows) throw new Error('Nothing to post');
    const date = F.setting('openingDate'), o = F.clone(ob()), prev = o.sections[sec] || {}, rows = F.G.ob.rows.filter(r => Object.keys(r).some(k => r[k]));
    if (!date) throw new Error('Set the opening date first');
    /* customers / suppliers already posted: change only what changed (receipts / payments on unchanged lines stay) */
    if (prev.je && (sec === 'cust' || sec === 'supp')) {
      const col = sec === 'cust' ? 'sal_invoices' : 'pur_bills', kind = sec === 'cust' ? 'inv' : 'bill', acc = sec === 'cust' ? '1200' : '2000';
      const docs = F.rows(col).filter(d => d.opening && d.status !== 'cancelled'), used = new Set(), keyOf = (p, amt, d, ref) => [p, amt, d, ref || ''].join('|');
      const docKey = d => keyOf(d.party, d.total, d.date, d.ref != null && d.ref !== '' ? d.ref : (d.no.split(' ').slice(1).join(' ') || ''));
      /* Nothing matched to receipts / payments yet → rebuild this step cleanly, so 1200 / 2000 always equals
         the open opening invoices. This avoids the add-and-remove-the-same-invoice churn that could leave the
         ledger balance at 0 while the opening invoice still shows as open. */
      if (!docs.some(d => F.docPaid(kind, d.id))) {
        /* Robust rebuild: reverse EVERY opening journal that hit this section's control account —
           not only the ones this device's settings tracked. On multi-user / multi-device setups each
           device created its own opening journals, so stray self-cancelling entries could survive and
           keep the balance at 0. This sweeps them all, then posts the step fresh from the current lines. */
        const ctrl = sec === 'cust' ? ['1200', '2400'] : ['2000', '1260'], lbl = SEC.find(x => x[0] === sec)[1];
        F.rows('acc_journal').filter(j => !j.void && (j.src || {}).t === 'opening' && (j.narr || '').indexOf(lbl) >= 0 && (j.lines || []).some(l => ctrl.includes(l.a))).forEach(j => t.voidJe(j.id, 'opening re-posted'));
        F.rows(col).filter(d => d.opening && d.status !== 'cancelled').forEach(d => t.put(col, Object.assign(F.clone(d), { status: 'cancelled' })));
        const L0 = []; let i0 = 0;
        rows.forEach(r => { lineOk(r); if (r.adv > 0) L0.push(advLine(sec, r.p, r.adv)); if (!(r.amt > 0)) return;
          const id = F.uid(), no = 'OB-' + (sec === 'cust' ? 'INV' : 'BILL') + '-' + String(++i0).padStart(3, '0') + (r.ref ? ' ' + r.ref : ''), d2 = /^\d{4}-\d\d-\d\d$/.test(r.d || '') ? r.d : date;
          if (sec === 'cust') { L0.push({ a: '1200', dr: r.amt, p: r.p, memo: no }); t.put('sal_invoices', { id, no, ref: r.ref || '', date: d2, due: dueOf(r.p, d2), party: r.p, lines: [], gross: r.amt, disc: 0, net: r.amt, vat: 0, total: r.amt, opening: true, status: 'posted' }); }
          else { L0.push({ a: '2000', cr: r.amt, p: r.p, memo: no }); t.put('pur_bills', { id, no, ref: r.ref || '', date: d2, due: dueOf(r.p, d2), party: r.p, lines: [], exp: [], vat: 0, total: r.amt, opening: true, status: 'posted' }); } });
        if (!L0.length) { o.sections[sec] = { je: '', rows, total: 0, at: new Date().toISOString() }; t.put('sys_settings', o); t.audit('opening', 'acc_journal', sec, 'cleared'); return; }
        const net0 = F.sum(L0, l => (l.dr || 0) - (l.cr || 0)); L0.push(net0 > 0 ? { a: '3200', cr: net0 } : { a: '3200', dr: -net0 });
        const je0 = t.post({ date, narr: 'Opening balances — ' + SEC.find(x => x[0] === sec)[1], src: { t: 'opening', id: 'OB-' + sec, no: 'OB-' + sec }, lines: L0 });
        o.sections[sec] = { je: je0.id, rows, total: Math.abs(net0), at: new Date().toISOString() };
        t.put('sys_settings', o); t.audit('opening', 'acc_journal', sec, F.m(Math.abs(net0))); return;
      }
      const L2 = []; let n = F.rows(col).filter(d => d.opening).reduce((mx, d) => { const mm = /OB-(?:INV|BILL)-0*(\d+)/.exec(d.no || ''); return mm ? Math.max(mx, +mm[1]) : mx; }, 0);
      rows.forEach(r => { lineOk(r); if (!(r.amt > 0)) return; const d = /^\d{4}-\d\d-\d\d$/.test(r.d || '') ? r.d : date, hit = docs.find(x => !used.has(x.id) && docKey(x) === keyOf(r.p, r.amt, d, r.ref)); if (hit) { used.add(hit.id); return; }
        const id = F.uid(), no = 'OB-' + (sec === 'cust' ? 'INV' : 'BILL') + '-' + String(++n).padStart(3, '0') + (r.ref ? ' ' + r.ref : '');
        if (sec === 'cust') { L2.push({ a: acc, dr: r.amt, p: r.p, memo: no }); t.put(col, { id, no, ref: r.ref || '', date: d, due: dueOf(r.p, d), party: r.p, lines: [], gross: r.amt, disc: 0, net: r.amt, vat: 0, total: r.amt, opening: true, status: 'posted' }); }
        else { L2.push({ a: acc, cr: r.amt, p: r.p, memo: no }); t.put(col, { id, no, ref: r.ref || '', date: d, due: dueOf(r.p, d), party: r.p, lines: [], exp: [], vat: 0, total: r.amt, opening: true, status: 'posted' }); } });
      docs.filter(x => !used.has(x.id)).forEach(x => { if (F.docPaid(kind, x.id)) throw new Error(x.no + ' (' + F.pname(x.party) + ' ' + F.m(x.total) + ') already has ' + (sec === 'cust' ? 'receipts' : 'payments') + ' matched to it, so it cannot be removed or changed. Keep that line as it is; add a new line for any difference.'); t.put(col, Object.assign(F.clone(x), { status: 'cancelled' })); L2.push(sec === 'cust' ? { a: acc, cr: x.total, p: x.party, memo: 'removed ' + x.no } : { a: acc, dr: x.total, p: x.party, memo: 'removed ' + x.no }); });
      { const aa = sec === 'cust' ? '2400' : '1260', sg = sec === 'cust' ? -1 : 1, was = {}, now = {}; (prev.jes || [prev.je]).forEach(j => { const e = F.get('acc_journal', j); if (e && !e.void) (e.lines || []).filter(l => l.a === aa && l.p).forEach(l => { was[l.p] = (was[l.p] || 0) + sg * ((l.dr || 0) - (l.cr || 0)); }); });
        rows.forEach(r => { if (r.adv > 0) now[r.p] = (now[r.p] || 0) + r.adv; });
        new Set(Object.keys(was).concat(Object.keys(now))).forEach(p => { const d = (now[p] || 0) - (was[p] || 0); if (!d) return; if (d > 0) L2.push(advLine(sec, p, d)); else { const x = advLine(sec, p, -d); L2.push(x.cr ? { a: x.a, dr: x.cr, p, memo: 'Opening advance reduced' } : { a: x.a, cr: x.dr, p, memo: 'Opening advance reduced' }); } }); }
      const net2 = F.sum(L2, l => (l.dr || 0) - (l.cr || 0)); if (!L2.length) throw new Error('Nothing changed in this step');
      L2.push(net2 > 0 ? { a: '3200', cr: net2 } : { a: '3200', dr: -net2 });
      const je2 = t.post({ date, narr: 'Opening balances — ' + SEC.find(x => x[0] === sec)[1] + ' (correction)', src: { t: 'opening', id: 'OB-' + sec + '-' + F.uid().slice(-4), no: 'OB-' + sec }, lines: L2 });
      o.sections[sec] = { je: prev.je, jes: (prev.jes || [prev.je]).concat(je2.id), rows, total: F.sum(rows, r => (r.amt || 0) - (r.adv || 0)), at: new Date().toISOString() };
      t.put('sys_settings', o); t.audit('opening', 'acc_journal', sec, 'correction ' + F.m(Math.abs(net2))); return;
    }
    /* STOCK CORRECTION (v3.19.3): post only the difference per item. Items already used are never touched,
       so one line can be changed or removed even after the opening stock has been issued to jobs. */
    if (sec === 'stock' && prev.je && F.rows('inv_moves').some(m => (m.src || {}).id === 'OB-stock' && !m.void && m.type !== 'cancel')) {
      const was = {}, now = {}, key = (i, v) => i + '|' + (v || '');
      F.rows('inv_moves').filter(m => (m.src || {}).id === 'OB-stock' && !m.void && m.type !== 'cancel').forEach(m => { const k = key(m.item, m.variant); was[k] = was[k] || { q: 0, v: 0 }; was[k].q = F.q3(was[k].q + m.qty); was[k].v += m.value; });
      rows.forEach(r => { if (!r.sku || !(r.qty > 0) || !(r.rate > 0)) throw new Error('Each stock line needs item, quantity and cost'); const [item, variant] = skuOf(r.sku), k = key(item, variant); now[k] = now[k] || { q: 0, v: 0 }; now[k].q = F.q3(now[k].q + r.qty); now[k].v += Math.round(r.qty * r.rate); });
      const L3 = [], ch = [], src3 = { t: 'opening', id: 'OB-stock', no: 'OB-stock' };
      new Set(Object.keys(was).concat(Object.keys(now))).forEach(k => { const w = was[k] || { q: 0, v: 0 }, n = now[k] || { q: 0, v: 0 }, dq = F.q3(n.q - w.q), dv = n.v - w.v; if (!dq && !dv) return; const [item, variant] = k.split('|');
        if (dq > 0) t.in({ date, item, variant, qty: dq, value: dv, type: 'opening', src: src3 });
        else if (dq < 0) { const have = F.stock(item, variant).qty; if (have + 1e-9 < -dq) throw new Error(F.skuLabel(item, variant) + ': the opening quantity can come down by at most ' + F.qf(Math.max(0, have)) + ' — the rest was already issued or sold. Lower it to ' + F.qf(F.q3(w.q - Math.max(0, have))) + ' or more, or make a return first.'); t._mv({ date, item, variant: variant || '', qty: dq, value: dv, type: 'opening', src: src3, job: '' }); }
        else t._mv({ date, item, variant: variant || '', qty: 0, value: dv, type: 'opening', src: src3, job: '' });
        L3.push(dv > 0 ? { a: F.stockAcc(item), dr: dv, it: item } : { a: F.stockAcc(item), cr: -dv, it: item }); ch.push(F.skuLabel(item, variant) + ' ' + (dq ? (dq > 0 ? '+' : '') + F.qf(dq) : '') + ' ' + F.m(dv)); });
      if (!ch.length) throw new Error('Nothing changed in this step');
      const net3 = F.sum(L3, l => (l.dr || 0) - (l.cr || 0)); if (net3) L3.push(net3 > 0 ? { a: '3200', cr: net3 } : { a: '3200', dr: -net3});
      const je3 = L3.length > 1 ? t.post({ date, narr: 'Opening balances — ' + SEC.find(x => x[0] === sec)[1] + ' (correction: ' + ch.slice(0, 6).join(', ') + (ch.length > 6 ? ' …' : '') + ')', src: { t: 'opening', id: 'OB-stock-' + F.uid().slice(-4), no: 'OB-stock' }, lines: L3 }) : null;
      o.sections[sec] = { je: prev.je, jes: (prev.jes || [prev.je]).concat(je3 ? [je3.id] : []), rows, total: F.sum(rows, r => Math.round(r.qty * r.rate)), at: new Date().toISOString() };
      t.put('sys_settings', o); t.audit('opening', 'inv_moves', 'stock', 'correction: ' + ch.join(', ')); return;
    }
    /* take back the previous posting of this section */
    if (prev.je) {
      t.voidJe(prev.je, 'opening re-posted');
      if (sec === 'stock') t.voidMoves('OB-stock');
      if (sec === 'cust' || sec === 'supp') F.rows(sec === 'cust' ? 'sal_invoices' : 'pur_bills').filter(d => d.opening && d.status !== 'cancelled').forEach(d => { if (F.docPaid(sec === 'cust' ? 'inv' : 'bill', d.id)) throw new Error('Opening ' + d.no + ' already has receipts / payments against it. Cancel them before re-posting.'); t.put(sec === 'cust' ? 'sal_invoices' : 'pur_bills', Object.assign(F.clone(d), { status: 'cancelled' })); });
      if (sec === 'chq') F.rows('bnk_cheques').filter(c => c.opening && c.status === 'pending').forEach(c => t.put('bnk_cheques', Object.assign(F.clone(c), { status: 'cancelled' })));
      if (sec === 'emp') F.rows('pay_loans').filter(l => l.opening && l.status === 'active').forEach(l => t.put('pay_loans', Object.assign(F.clone(l), { status: 'cancelled' })));
    }
    const src = { t: 'opening', id: 'OB-' + sec, no: 'OB-' + sec }, L = [];
    if (sec === 'acc') rows.forEach(r => { if (!r.a) throw new Error('Choose the account on every line'); L.push({ a: r.a, dr: r.dr || 0, cr: r.cr || 0 }); });
    if (sec === 'cust' || sec === 'supp') rows.forEach((r, i) => {
      lineOk(r); if (r.adv > 0) L.push(advLine(sec, r.p, r.adv)); if (!(r.amt > 0)) return;
      const id = F.uid(), no = 'OB-' + (sec === 'cust' ? 'INV' : 'BILL') + '-' + String(i + 1).padStart(3, '0') + (r.ref ? ' ' + r.ref : ''), d = /^\d{4}-\d\d-\d\d$/.test(r.d || '') ? r.d : date;
      if (sec === 'cust') { L.push({ a: '1200', dr: r.amt, p: r.p, memo: no }); t.put('sal_invoices', { id, no, ref: r.ref || '', date: d, due: dueOf(r.p, d), party: r.p, lines: [], gross: r.amt, disc: 0, net: r.amt, vat: 0, total: r.amt, opening: true, status: 'posted' }); }
      else { L.push({ a: '2000', cr: r.amt, p: r.p, memo: no }); t.put('pur_bills', { id, no, ref: r.ref || '', date: d, due: dueOf(r.p, d), party: r.p, lines: [], exp: [], vat: 0, total: r.amt, opening: true, status: 'posted' }); }
    });
    if (sec === 'stock') rows.forEach(r => { if (!r.sku || !(r.qty > 0) || !(r.rate > 0)) throw new Error('Each stock line needs item, quantity and cost'); const [item, variant] = skuOf(r.sku), v = Math.round(r.qty * r.rate); t.in({ date, item, variant, qty: r.qty, value: v, type: 'opening', src: { t: 'opening', id: 'OB-stock', no: 'OB-stock' } }); L.push({ a: F.stockAcc(item), dr: v, it: item }); });
    if (sec === 'emp') rows.forEach(r => { if (!r.e) throw new Error('Choose the employee'); if (r.adv) L.push({ a: '1250', dr: r.adv, e: r.e }); if (r.loan) { L.push({ a: '1255', dr: r.loan, e: r.e }); t.put('pay_loans', { emp: r.e, date, amount: r.loan, inst: r.inst || r.loan, status: 'active', opening: true }); } });
    if (sec === 'chq') rows.forEach(r => { if (!r.p || !r.no || !(r.amt > 0)) throw new Error('Each cheque needs party, number and amount'); const d = /^\d{4}-\d\d-\d\d$/.test(r.d || '') ? r.d : date; if (r.kind === 'issued') L.push({ a: '2150', cr: r.amt, p: r.p }); else L.push({ a: '1110', dr: r.amt, p: r.p }); t.put('bnk_cheques', { kind: r.kind || 'received', party: r.p, no: r.no, bank: r.bank || '', chqDate: d, date, amount: r.amt, status: 'pending', ref: 'Opening', opening: true }); });
    const net = F.sum(L, l => (l.dr || 0) - (l.cr || 0));
    let je = null;
    if (L.length) { L.push(net > 0 ? { a: '3200', cr: net } : { a: '3200', dr: -net }); je = t.post({ date, narr: 'Opening balances — ' + SEC.find(x => x[0] === sec)[1], src, lines: L }); }
    o.sections[sec] = { je: je ? je.id : '', rows, total: Math.abs(net), at: new Date().toISOString() };
    t.put('sys_settings', o); t.audit('opening', 'acc_journal', sec, F.m(Math.abs(net)));
  }, 'Opening balances posted');
})(window.F);
