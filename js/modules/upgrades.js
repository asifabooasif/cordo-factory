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
    (mm, a) => a + '<a class="btn edit" href="#/tocollect">⏰ To collect</a><button class="btn edit" data-act="waDaily">💬 Share summary</button>');
})(window.F);
