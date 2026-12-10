/* ============================================================================
   CORDO UPGRADES — seamless, user-friendly extras (v3.13)
   Self-healing · backup reminder · To-Collect worklist · WhatsApp day summary
   · keyboard save. All additive and defensive — the core engine is untouched.
   ============================================================================ */
(F => {
  const esc = F.esc, m = F.m, today = () => F.today();
  const co = () => (F.settings && F.settings().company) || (F.factory || {}).name || 'CORDO';

  /* ---------- 1. SELF-HEAL: repair opening balances in one click ---------- */
  F.act.booksFix = async () => {
    const o = F.get('sys_settings', 'opening') || { sections: {} }, S = o.sections || {};
    const secs = ['cust', 'supp'].filter(s => (S[s] || {}).rows && (S[s].rows || []).length);
    if (!secs.length) return F.toast('There are no opening customer or supplier balances to repair.', 'err');
    if (!F.ask('Repair the opening customer & supplier balances so the ledgers match the open invoices and bills on every device?\n\nThis re-posts the openings cleanly. Anything that already has receipts or payments is left untouched.')) return;
    F.S._noPreview = true;
    try { for (const s of secs) { F.G.ob = { rows: F.clone(S[s].rows) }; await F.act.obPost(s); } F.toast('Repaired — balances now match the documents.', 'ok'); }
    catch (e) { F.toast('Could not repair: ' + e.message, 'err'); }
    finally { F.S._noPreview = false; }
    F.render();
  };
  /* offer the Fix-it button only when a mismatch is actually auto-repairable (opening docs, none paid) */
  (F.extraChecks = F.extraChecks || []).push(out => {
    try {
      let repairable = false;
      F.rows('mst_parties').forEach(p => {
        const oi = F.openInvoices(p.id).filter(d => d.opening), ob = F.openBills(p.id).filter(d => d.opening);
        if (oi.length && F.drBal({ p: p.id, a: '1200' }) !== F.sum(F.openInvoices(p.id), d => d.due) && !oi.some(d => F.docPaid('inv', d.id))) repairable = true;
        if (ob.length && -F.drBal({ p: p.id, a: '2000' }) !== F.sum(F.openBills(p.id), d => d.due) && !ob.some(d => F.docPaid('bill', d.id))) repairable = true;
      });
      if (repairable) out.push({ t: 'Opening balances can be auto-repaired', ok: false, warn: true, fix: 'booksFix', d: 'A customer or supplier balance does not match its opening invoices — press "Fix it" to re-post the openings cleanly.' });
    } catch (e) { }
  });

  /* ---------- 2. BACKUP REMINDER in Books Check ---------- */
  (F.extraChecks = F.extraChecks || []).push(out => {
    try {
      if (!F.fid) return;
      const last = localStorage.getItem('cordo_lastdrive_' + F.fid) || localStorage.getItem('cordo_lastbk_' + F.fid);
      const days = last ? Math.floor((Date.now() - new Date(last)) / 864e5) : null;
      out.push({ t: 'Backed up in the last 7 days', ok: days != null && days <= 7, warn: true, go: 'security',
        d: days == null ? 'No backup yet — make one in Security Center → Restore points & backups' : (days === 0 ? 'Backed up today ✓' : 'Last backup ' + days + ' days ago' + (days > 7 ? ' — time to back up again' : '')) });
    } catch (e) { }
  });

  /* ---------- 3. TO COLLECT — a simple debtor worklist, overdue first ---------- */
  F.route('tocollect', { title: 'To Collect', render() {
    const t = today();
    const rows = F.rows('mst_parties').filter(p => p.type !== 'supplier').map(p => {
      const open = F.openInvoices(p.id).filter(x => x.due > 0), od = open.filter(x => x.dueDate && x.dueDate < t);
      return { p, bal: F.custBal(p.id), n: open.length, odn: od.length, odAmt: F.sum(od, x => x.due), oldest: od.length ? od.map(x => x.dueDate).sort()[0] : '' };
    }).filter(r => r.bal > 0).sort((a, b) => b.odAmt - a.odAmt || b.bal - a.bal);
    const totOd = F.sum(rows, r => r.odAmt), totBal = F.sum(rows, r => r.bal);
    return F.head('To collect', '<button class="btn p" data-act="waDaily">💬 Share day summary</button>', 'Customers who owe you — most overdue first. Send a reminder on WhatsApp or open the account.')
      + `<div class="kpis">${F.kpi('Total owed', F.rs(totBal), rows.length + ' customers')}${F.kpi('Overdue now', F.rs(totOd), '', totOd ? 'err' : 'ok')}</div>`
      + F.table([
        ['Customer', r => `<b>${esc(r.p.name)}</b>`],
        ['Phone', r => esc(r.p.phone || '—')],
        ['Open', r => r.n, 'r'],
        ['Overdue', r => r.odn ? `<b class="bad">${m(r.odAmt)}</b><br><small class="muted">${r.odn} inv</small>` : '<span class="muted">—</span>', 'r'],
        ['Oldest due', r => r.oldest ? F.fd(r.oldest) : '', 'r'],
        ['Balance', r => `<b>${m(r.bal)}</b>`, 'r'],
        ['', r => `${r.p.phone ? `<button class="btn sm p" data-act="waRem" data-id="${r.p.id}" title="Payment reminder on WhatsApp">💬 Remind</button> ` : ''}<a class="btn sm" href="#/ledgers?p=${r.p.id}">Account</a>`]
      ], rows, { empty: 'No customer owes you right now. ✅', noStamp: true });
  } });

  /* ---------- 4. SHARE DAY SUMMARY on WhatsApp ---------- */
  F.act.waDaily = () => {
    const t = today();
    const salesToday = F.sum(F.live('sal_invoices').filter(i => !i.opening && !i.charge && i.date === t), i => i.total);
    const cash = F.sum(F.cashBank(), a => F.bal(a.code));
    const recv = F.drBal({ accs: ['1200', '2400'] }), pay = -F.drBal({ accs: ['2000', '1260'] });
    const due7 = F.live('bnk_cheques').filter(c => c.kind === 'received' && F.chqOpen(c) && c.chqDate && c.chqDate <= F.addDays(t, 7));
    let od = 0; F.rows('mst_parties').forEach(p => { if (F.openInvoices(p.id).some(x => x.due > 0 && x.dueDate && x.dueDate < t)) od++; });
    const txt = `*${co()}* — ${F.fd(t)}\n\n`
      + `Sales today: ${F.rs(salesToday)}\n`
      + `Cash & bank: ${F.rs(cash)}\n`
      + `Customers owe us: ${F.rs(recv)}\n`
      + `We owe suppliers: ${F.rs(pay)}\n`
      + `Cheques due in 7 days: ${F.rs(F.sum(due7, c => c.amount))} (${due7.length})\n`
      + `Overdue customers: ${od}`;
    F.wa('', txt);
  };

  /* ---------- 5. KEYBOARD: Ctrl/⌘+Enter saves the open form ---------- */
  document.addEventListener('keydown', e => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      const mw = document.getElementById('mw');
      if (mw && mw.classList.contains('o')) { const b = mw.querySelector('.mf .btn.p') || mw.querySelector('.btn.p:not([data-act="close"])'); if (b) { e.preventDefault(); b.click(); } }
    }
  }, true);

  /* ---------- buttons on the Dashboard quick actions ---------- */
  const wrap = (route, re, add) => { const R = F.routes[route]; if (!R) return; const base = R.render; R.render = function () { try { return base.apply(this, arguments).replace(re, add); } catch (e) { return base.apply(this, arguments); } }; };
  wrap('dashboard', /(<div class="pa"><button class="btn edit" data-act="invNew">New invoice<\/button>)/,
    (mm, a) => a + '<a class="btn edit" href="#/daily">📅 Daily report</a><a class="btn edit" href="#/tocollect">⏰ To collect</a><button class="btn edit" data-act="waDaily">💬 Share summary</button>');
})(window.F);

/* ============================================================================
   CLEAN UP CANCELLED DOCUMENTS (owner) · DAILY TRANSACTIONS REPORT   (v3.14)
   ============================================================================ */
(F => {
  const esc = F.esc, m = F.m, owner = () => !!(F.isOwner && F.isOwner());

  /* ---------- show / hide cancelled in the lists ---------- */
  F.act.cxToggle = () => { try { localStorage.setItem('cordo_showcx', F.showCx() ? '0' : '1'); } catch (e) { } F.render(); };
  const LISTS = { invoices: 'sal_invoices', receipts: 'sal_receipts', sreturns: 'sal_returns', quotes: 'sal_quotes', deliveries: 'sal_deliveries', bills: 'pur_bills', payments: 'pur_payments', preturns: 'pur_returns', porders: 'pur_orders', grns: 'pur_grns', vouchers: 'bnk_vouchers' };
  Object.entries(LISTS).forEach(([route, col]) => { const R = F.routes[route]; if (!R) return; const base = R.render;
    R.render = function () { const h = base.apply(this, arguments); try { const n = F.rows(col).filter(d => ['cancelled', 'void'].includes(d.status)).length; if (!n) return h;
      const bar = `<div class="note sm cxbar">${F.showCx() ? `Showing ${n} cancelled · <a href="#" data-act="cxToggle">hide them</a>` : `${n} cancelled hidden · <a href="#" data-act="cxToggle">show</a>`}${owner() ? ` · <a href="#/cleanup">🗑 delete cancelled permanently</a>` : ''}</div>`;
      const i = h.indexOf('<div class="pa">'), j = i < 0 ? -1 : h.indexOf('</div></div>', i); return j < 0 ? bar + h : h.slice(0, j + 12) + bar + h.slice(j + 12); } catch (e) { return h; } }; });

  /* ---------- the purge plan: a cancelled document goes only with everything it left behind, all netting to zero ---------- */
  const DOCS = [['sal_invoices', 'Sales invoices'], ['sal_receipts', 'Customer receipts'], ['sal_returns', 'Sales returns'], ['sal_deliveries', 'Delivery notes'], ['sal_quotes', 'Quotations'], ['pur_bills', 'Supplier bills'], ['pur_payments', 'Supplier payments'], ['pur_returns', 'Purchase returns'], ['pur_grns', 'Goods received notes'], ['pur_orders', 'Purchase orders'], ['bnk_vouchers', 'Vouchers & expenses']];
  const isCx = d => ['cancelled', 'void'].includes(d.status);
  F.purgePlan = only => {
    const bySrc = {}, mBy = {}, aBy = {};
    F.rows('acc_journal').forEach(j => { const k = (j.src || {}).id; if (k) (bySrc[k] = bySrc[k] || []).push(j); });
    F.rows('inv_moves').forEach(x => { const k = (x.src || {}).id; if (k) (mBy[k] = mBy[k] || []).push(x); });
    F.rows('prd_alloc').forEach(a => { if (a.srcJe) (aBy[a.srcJe] = aBy[a.srcJe] || []).push(a); });
    const cands = []; DOCS.forEach(([c]) => F.rows(c).filter(isCx).forEach(d => { if (!only || only === c + '|' + d.id) cands.push({ c, d }); }));
    const purgeIds = new Set(cands.map(x => x.d.id));
    /* every id still used by a live record (journals and stock moves are judged separately) */
    const refs = new Set(), walk = v => { if (v == null) return; if (typeof v === 'string') { refs.add(v); return; } if (typeof v === 'object') Object.values(v).forEach(walk); };
    F.COLLIST.filter(c => !/^sys_/.test(c) && !['acc_journal', 'inv_moves', 'prd_alloc'].includes(c)).forEach(c => F.rows(c).forEach(r => { if (isCx(r) || purgeIds.has(r.id)) return; if (c === 'bnk_cheques' && r.status === 'cancelled') return; Object.entries(r).forEach(([k, v]) => { if (k !== 'id') walk(v); }); }));
    const ok = [], kept = [];
    cands.forEach(({ c, d }) => {
      const jes = new Map(), allocs = new Map(), moves = new Map(), chqs = F.rows('bnk_cheques').filter(x => x.receipt === d.id || x.payment === d.id || x.voucher === d.id);
      const addJe = j => { if (!j || jes.has(j.id)) return; jes.set(j.id, j); (bySrc[j.id] || []).forEach(addJe); (aBy[j.id] || []).forEach(a => { allocs.set(a.id, a); if (a.je) addJe(F.get('acc_journal', a.je)); }); };
      (bySrc[d.id] || []).forEach(addJe); [d.je].concat(d.jes || []).forEach(id => id && addJe(F.get('acc_journal', id)));
      chqs.forEach(x => (bySrc[x.id] || []).forEach(addJe));
      (mBy[d.id] || []).forEach(x => moves.set(x.id, x));
      let why = '';
      if (chqs.some(x => x.status !== 'cancelled')) why = 'a cheque of it is still live';
      else if ([...jes.values()].some(j => !j.void && (j.src || {}).t !== 'void')) why = 'it still has a live ledger entry';
      else if ([...jes.values()].some(j => F.locked(j.date))) why = 'it is in a locked (closed) period';
      else if ([...allocs.values()].some(a => !(a.void || ['void', 'cancelled'].includes(a.status)))) why = 'a job allocation of it is still live';
      else if (refs.has(d.id)) why = 'another document still refers to it';
      else if ([...moves.values()].some(x => !x.void && x.type !== 'cancel')) why = 'it still has live stock movements';
      if (!why) { const net = {}; jes.forEach(j => (j.lines || []).forEach(l => { const k = j.date + '|' + l.a + '|' + (l.p || '') + '|' + (l.j || '') + '|' + (l.e || ''); net[k] = (net[k] || 0) + (l.dr || 0) - (l.cr || 0); })); if (Object.values(net).some(v => v)) why = 'its ledger entries do not cancel out exactly'; }
      if (!why) { const net = {}; moves.forEach(x => { const k = x.date + '|' + x.item + '|' + (x.variant || ''); const n = net[k] || (net[k] = [0, 0]); n[0] += x.qty || 0; n[1] += x.value || 0; }); if (Object.values(net).some(([q, v]) => Math.abs(q) > 1e-9 || v)) why = 'its stock movements do not cancel out exactly'; }
      if (why) { kept.push({ c, d, why }); return; }
      const ops = [{ col: c, id: d.id, del: true }];
      jes.forEach(j => ops.push({ col: 'acc_journal', id: j.id, del: true })); moves.forEach(x => ops.push({ col: 'inv_moves', id: x.id, del: true }));
      allocs.forEach(a => ops.push({ col: 'prd_alloc', id: a.id, del: true })); chqs.forEach(x => ops.push({ col: 'bnk_cheques', id: x.id, del: true }));
      ok.push({ c, d, ops, nje: jes.size, nmv: moves.size });
    });
    return { ok, kept };
  };
  const runPurge = async (plan, what) => {
    if (!owner()) return F.toast('Only the owner can delete permanently', 'err');
    if (!plan.ok.length) return F.toast(plan.kept.length ? 'Nothing can be deleted safely: ' + plan.kept[0].why : 'There are no cancelled documents', 'err');
    const n = plan.ok.length, ops = plan.ok.flatMap(x => x.ops);
    if (prompt(`Delete ${what} permanently?\n\n${n} cancelled document${n > 1 ? 's' : ''} and the ${ops.length - n} cancelled ledger / stock lines they left behind will be removed from every computer. Balances do not change (each one cancels out exactly). Document numbers are not reused.\n\nA restore point is made first. The Audit Trail keeps a record.\n\nType DELETE to continue`) !== 'DELETE') return;
    try {
      if (F.rpCreate) await F.rpCreate('Before deleting cancelled documents');
      ops.push({ col: 'sys_audit', rec: { id: F.uid(), at: new Date().toISOString(), user: F.user || '', action: 'purge', col: '', ref: n + ' docs', summary: ('Deleted cancelled: ' + plan.ok.map(x => x.d.no || x.d.id).join(', ')).slice(0, 400) } });
      F.S._secSkip = true; try { await F.db.commit(ops); } finally { F.S._secSkip = false; }
      F.toast(n + ' cancelled document' + (n > 1 ? 's' : '') + ' deleted permanently', 'ok'); F.render();
    } catch (e) { F.toast(e.message, 'err'); }
  };
  F.act.cxPurgeAll = () => runPurge(F.purgePlan(), 'all cancelled documents');
  F.act.cxPurgeOne = key => runPurge(F.purgePlan(key), 'this cancelled document');

  F.route('cleanup', { title: 'Clean up cancelled', owner: true, render() {
    if (!owner()) return '<div class="card"><h2>🔒 Owner only</h2></div>';
    const P = F.purgePlan(), by = {}; P.ok.forEach(x => (by[x.c] = by[x.c] || []).push(x));
    return F.head('Clean up cancelled documents', P.ok.length ? `<button class="btn d" data-act="cxPurgeAll">🗑 Delete all ${P.ok.length} permanently</button>` : '', 'Cancelled documents stay in the books as history. Here the owner can remove them for good, together with the cancelled ledger and stock lines they left behind. Balances never change — each one is checked to cancel out exactly first.')
      + `<div class="kpis">${F.kpi('Can be deleted', P.ok.length, 'cancelled documents', P.ok.length ? '' : 'ok')}${F.kpi('Kept', P.kept.length, 'not safe to delete')}</div>`
      + (P.ok.length ? DOCS.filter(([c]) => by[c]).map(([c, l]) => `<div class="card"><h3>${l} · ${by[c].length}</h3>${F.table([['No', x => `<b>${esc(x.d.no || '')}</b>`], ['Date', x => F.fd(x.d.date || '')], ['Party', x => esc(F.pname(x.d.party) || x.d.payee || '')], ['Amount', x => m(x.d.total || x.d.amount || 0), 'r'], ['Cancel reason', x => esc(x.d.cancelReason || '')], ['Lines removed', x => (x.nje + x.nmv), 'r'], ['', x => `<button class="btn sm" data-act="docFile" data-id="${c}|${x.d.id}">View</button> <button class="btn sm d" data-act="cxPurgeOne" data-id="${c}|${x.d.id}">🗑 Delete</button>`]], by[c], { noStamp: true })}</div>`).join('') : '<div class="card"><p>✅ No cancelled documents to clean up.</p></div>')
      + (P.kept.length ? `<div class="card"><h3>Kept — not safe to delete</h3>${F.table([['Document', x => esc((F.COLS[x.c] || x.c) + ' ' + (x.d.no || ''))], ['Why it is kept', x => esc(x.why)]], P.kept, { noStamp: true })}</div>` : '');
  } });

  /* ---------- DAILY TRANSACTIONS: everything entered on a day, grouped, with totals ---------- */
  const CAT = [
    ['sale', '🧾 Sales invoices', ['invoice']], ['rec', '💵 Money received from customers', ['receipt']], ['sret', '↩️ Sales returns', ['sreturn']],
    ['buy', '📥 Purchases (supplier bills)', ['bill']], ['pay', '💸 Paid to suppliers', ['payment']], ['pret', '↪️ Purchase returns', ['preturn']],
    ['exp', '🧾 Expenses & vouchers', ['voucher', 'petty']], ['adv', '👷 Staff advances & loans', ['advance', 'loan']],
    ['sal', '💼 Salaries & wages', ['paypay', 'payroll', 'epf']], ['piece', '🏭 Daily production (piece work earned)', ['piece']],
    ['chq', '🏦 Cheques (deposited, cleared, returned)', ['cheque', 'bounce']], ['stock', '📦 Stock & production', ['grn', 'delivery', 'issue', 'mreturn', 'misc', 'release', 'complete', 'alloc', 'adjust', 'jobadd', 'absorb']],
    ['cash', '🧮 Cash counts', ['cashcount']], ['open', '📂 Opening balances', ['opening']], ['oth', '📒 Other entries', null]];
  const DOCOF = { invoice: ['sal_invoices', 'total'], receipt: ['sal_receipts', 'amount'], sreturn: ['sal_returns', 'total'], bill: ['pur_bills', 'total'], payment: ['pur_payments', 'amount'], preturn: ['pur_returns', 'total'], voucher: ['bnk_vouchers', 'total'] };
  F.dailyData = (from, to) => {
    const cb = F.cashBank(), cba = new Set(cb.map(a => a.code)), out = {}; CAT.forEach(([k]) => out[k] = []);
    F.rows('acc_journal').filter(j => j.date >= from && j.date <= to && !j.void && (j.src || {}).t !== 'void' && (j.src || {}).t !== 'close').forEach(j => {
      const t = (j.src || {}).t || 'journal', cat = (CAT.find(c => c[2] && c[2].includes(t)) || CAT[CAT.length - 1])[0];
      const di = DOCOF[t], doc = di ? F.get(di[0], (j.src || {}).id) : null;
      const cash = F.sum((j.lines || []).filter(l => cba.has(l.a)), l => (l.dr || 0) - (l.cr || 0));
      const amt = doc && doc[di[1]] != null ? doc[di[1]] : (cash ? Math.abs(cash) : (j.total || 0));
      const pid = (doc && (doc.party || '')) || ((j.lines || []).find(l => l.p) || {}).p || '';
      out[cat].push({ j, doc, date: j.date, no: (j.src || {}).no || j.no, who: F.pname(pid) || (doc && doc.payee) || '', narr: j.narr || '', amt, cash, how: doc && doc.tenders && F.tenderText ? String(F.tenderText(doc, true)).replace(/<[^>]+>/g, '') : '' });
    });
    const accs = cb.map(a => { const op = F.drBal({ a: a.code, to: F.addDays(from, -1) }), cl = F.drBal({ a: a.code, to }), ls = F.ledger({ a: a.code, from, to }).filter(l => !(l.je && (l.je.void || (l.je.src || {}).t === 'void')));
      return { a, op, cl, inn: F.sum(ls, l => l.dr || 0), out: F.sum(ls, l => l.cr || 0) }; });
    return { cats: out, accs };
  };
  const dailyHtml = (from, to, forPrint) => {
    const D = F.dailyData(from, to), range = from !== to, tot = k => F.sum(D.cats[k], r => r.amt);
    const cin = F.sum(D.accs, x => x.inn), cout = F.sum(D.accs, x => x.out);
    let h = `<div class="kpis">${F.kpi('Sales', F.rs(tot('sale')), D.cats.sale.length + ' invoices')}${F.kpi('Received', F.rs(tot('rec')), D.cats.rec.length + ' receipts')}${F.kpi('Expenses', F.rs(tot('exp')), D.cats.exp.length + ' vouchers')}${F.kpi('Salaries & advances', F.rs(tot('sal') + tot('adv')), '')}${F.kpi('Cash & bank in', F.rs(cin), '', 'ok')}${F.kpi('Cash & bank out', F.rs(cout), '', cout ? 'err' : '')}</div>`;
    CAT.forEach(([k, l]) => { const rows = D.cats[k]; if (!rows.length) return;
      h += `<div class="card"><h3>${l} <small class="muted">· ${rows.length} · total ${F.rs(tot(k))}</small></h3>${F.table([].concat(range ? [['Date', r => F.fd(r.date)]] : [], [['No', r => `<b>${esc(r.no || '')}</b>`], ['Customer / supplier / detail', r => esc(r.who || r.narr) + (r.who && r.narr ? `<br><small class="muted">${esc(r.narr)}</small>` : '')], ['How', r => esc(r.how || '')], ['Cash / bank', r => r.cash ? `<span class="${r.cash > 0 ? 'good' : 'bad'}">${r.cash > 0 ? '+' : '−'}${m(Math.abs(r.cash))}</span>` : '', 'r'], ['Amount', r => `<b>${m(r.amt)}</b>`, 'r']]), rows.sort((a, b) => (a.date + a.no).localeCompare(b.date + b.no)), { noStamp: true })}<div class="r"><b>Total ${F.rs(tot(k))}</b></div></div>`; });
    if (!CAT.some(([k]) => D.cats[k].length)) h += `<div class="card"><p class="muted">Nothing was entered ${range ? 'in this period' : 'on this day'}.</p></div>`;
    h += `<div class="card"><h3>💰 Cash & bank ${range ? 'for the period' : 'for the day'}</h3>${F.table([['Account', x => esc(x.a.code + ' ' + x.a.name)], ['Opening', x => m(x.op), 'r'], ['In', x => x.inn ? `<span class="good">+${m(x.inn)}</span>` : '', 'r'], ['Out', x => x.out ? `<span class="bad">−${m(x.out)}</span>` : '', 'r'], ['Closing', x => `<b>${m(x.cl)}</b>`, 'r']], D.accs, { noStamp: true })}
      <div class="r"><b>Total: opening ${F.rs(F.sum(D.accs, x => x.op))} + in ${F.rs(cin)} − out ${F.rs(cout)} = closing ${F.rs(F.sum(D.accs, x => x.cl))}</b></div></div>`;
    return h;
  };
  F.addReport('dailytx', 'Daily & period', 'Daily transactions — everything entered, with totals', (from, to) => dailyHtml(from, to));
  F.route('daily', { title: 'Daily report', render() {
    const s = F.st('daily', { d: F.today() });
    return F.head('📅 Daily report — ' + F.fd(s.d), `<button class="btn" data-act="dlyDay" data-id="-1">◀ Previous day</button><input type="date" value="${s.d}" data-on="dlyPick" style="width:auto"><button class="btn" data-act="dlyDay" data-id="1">Next day ▶</button><button class="btn" data-act="dlyDay" data-id="0">Today</button><button class="btn" data-act="dlyPrint">🖨 Print</button><button class="btn" data-act="dlyCsv">⬇ CSV</button><button class="btn p" data-act="dlyWa">💬 WhatsApp</button>`, 'Every transaction entered on the day — sales, money received, purchases, payments, expenses, advances, salaries, cheques, stock — each group with its total, and cash & bank from opening to closing.')
      + dailyHtml(s.d, s.d);
  } });
  F.on.dlyPick = el => { if (el.value) { F.st('daily').d = el.value; F.render(); } };
  F.act.dlyDay = n => { const s = F.st('daily', { d: F.today() }); s.d = +n === 0 ? F.today() : F.addDays(s.d, +n); F.render(); };
  F.act.dlyPrint = () => { const d = F.st('daily', { d: F.today() }).d; F.print('Daily report — ' + F.fd(d), dailyHtml(d, d, true)); };
  F.act.dlyCsv = () => { const d = F.st('daily', { d: F.today() }).d, D = F.dailyData(d, d), rows = [['Group', 'No', 'Customer / supplier / detail', 'How', 'Cash / bank', 'Amount']];
    CAT.forEach(([k, l]) => { D.cats[k].forEach(r => rows.push([l.replace(/^\S+\s/, ''), r.no, r.who || r.narr, r.how, (r.cash / 100).toFixed(2), (r.amt / 100).toFixed(2)])); if (D.cats[k].length) rows.push([l.replace(/^\S+\s/, '') + ' — TOTAL', '', '', '', '', (F.sum(D.cats[k], r => r.amt) / 100).toFixed(2)]); });
    F.download('daily-report-' + d + '.csv', F.csv(rows), 'text/csv'); };
  F.act.dlyWa = () => { const d = F.st('daily', { d: F.today() }).d, D = F.dailyData(d, d), co = (F.settings && F.settings().company) || (F.factory || {}).name || 'CORDO';
    let t = `*${co}* — daily report ${F.fd(d)}\n`; CAT.forEach(([k, l]) => { const r = D.cats[k]; if (r.length) t += `\n${l}: ${F.rs(F.sum(r, x => x.amt))} (${r.length})`; });
    t += `\n\nCash & bank in: ${F.rs(F.sum(D.accs, x => x.inn))}\nCash & bank out: ${F.rs(F.sum(D.accs, x => x.out))}\nClosing cash & bank: ${F.rs(F.sum(D.accs, x => x.cl))}`; F.wa('', t); };
})(window.F);
