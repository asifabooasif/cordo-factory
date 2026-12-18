/* ============================================================================
   APPROVED = DONE (v3.29.1)
   Before: a staff member's "cancel" of an older entry only sent a request; the
   owner's "Approve" only recorded it, and nothing happened until the staff member
   pressed Cancel again — so an "approved" cancel could leave the entry, its ledger
   lines and the cash exactly as they were.
   Now: when the owner approves a cancel, the cancel is carried out at once — the
   same cancel the owner would do (ledger reversed, stock / cash back, job costs
   moved back), the approval is marked used and the staff member is told.
   The Brain lists any approved cancel that was never carried out, with a fix.
   ============================================================================ */
(F => {
  const ACT = { bnk_vouchers: v => (v && v.kind === 'setoff' ? 'soCancel' : 'vCancel'), inv_adjust: 'adjCancel', pay_runs: 'runCancel', pay_advances: 'advCancel', prd_issues: 'issCancel', prd_releases: 'relCancel', prd_logs: 'logCancel',
    pur_grns: 'grnCancel', pur_bills: 'billCancel', pur_payments: 'payCancel', pur_returns: 'prCancel', sal_deliveries: 'dnCancel', sal_invoices: 'invCancel', sal_receipts: 'rcCancel', sal_returns: 'srCancel' };
  const dead = r => !r || r.void || ['cancelled', 'void'].includes(r.status);
  const parse = a => { const p = String(a.key || '').split('|'); return p[0] === 'cancel' ? { col: p[1], id: p.slice(2).join('|') } : null; };
  const actOf = (col, doc) => { const x = ACT[col]; return typeof x === 'function' ? x(doc) : x; };
  const owner = () => (F.isOwner ? F.isOwner() : true);
  const wait = ms => new Promise(r => setTimeout(r, ms));

  /* carry out one approved cancel; returns true when the entry is cancelled */
  F.doApprovedCancel = async a => { const t = parse(a); if (!t) return false; const doc = F.get(t.col, t.id), name = actOf(t.col, doc);
    if (!doc) throw new Error('The entry of "' + a.title + '" is not there any more');
    if (!dead(doc)) { if (!name || !F.act[name]) throw new Error('No cancel for ' + (F.COLS[t.col] || t.col) + ' — cancel it by hand');
      const a0 = F.ask; F.ask = () => true; try { await F.act[name](t.id); } finally { F.ask = a0; }
      for (let k = 0; k < 60 && !dead(F.get(t.col, t.id)); k++) await wait(100);
      if (!dead(F.get(t.col, t.id))) throw new Error((doc.no || '') + ' was not cancelled — open it and cancel it');
      /* a cancel must have reversed its ledger entry */
      const je = doc.je && F.get('acc_journal', doc.je); if (je && !je.void && !F.rows('acc_journal').some(x => (x.src || {}).t === 'void' && (x.src || {}).id === je.id)) throw new Error((doc.no || '') + ' is cancelled but its ledger entry ' + je.no + ' was not reversed — tell support'); }
    const cur = F.get('sys_approvals', a.id) || a; F.S._secSkip = true;
    try { await F.db.commit([{ col: 'sys_approvals', rec: Object.assign(F.clone(cur), { used: true, usedAt: new Date().toISOString(), usedBy: F.user, done: 'cancelled by the owner on approval' }) },
      { col: 'sys_notify', rec: { id: F.uid(), at: new Date().toISOString(), kind: 'security', title: '✅ Cancelled: ' + a.title, body: 'The owner approved it and the entry is now cancelled — ledger and balances reversed. Nothing more to do.', route: 'security', level: 'info', by: F.user, to: a.by } }]); } finally { F.S._secSkip = false; }
    return true; };

  const ap0 = F.act.apDo;
  F.act.apDo = v => { const [id, st] = String(v).split('|'), a = F.get('sys_approvals', id); ap0(v); if (st !== 'approved' || !a || a.kind !== 'cancel' || !owner()) return;
    (async () => { for (let k = 0; k < 50 && (F.get('sys_approvals', id) || {}).status !== 'approved'; k++) await wait(100);
      try { await F.doApprovedCancel(F.get('sys_approvals', id)); F.toast('Approved and cancelled — ' + a.title + ' · ledger reversed', 'ok'); } catch (e) { F.toast('Approved, but: ' + e.message, 'err'); } F.render(); })(); };

  /* Brain: approved cancels that were never carried out */
  F.approvedNotDone = () => F.rows('sys_approvals').filter(a => a.kind === 'cancel' && a.status === 'approved' && !a.used).map(a => ({ a, t: parse(a) })).filter(x => x.t).map(x => Object.assign(x, { doc: F.get(x.t.col, x.t.id) })).filter(x => x.doc && !dead(x.doc));
  const scan0 = F.brainScan; if (scan0) F.brainScan = function () { const r = scan0.apply(this, arguments); try { const L = F.approvedNotDone();
    if (L.length) r.issues.unshift({ key: 'ap-notdone', sev: 'err', area: 'parties', t: L.length + ' approved cancel' + (L.length > 1 ? 's were' : ' was') + ' never carried out', what: 'The owner approved these cancels, but the entries are still live — their ledger lines, stock and cash were not reversed. (Older versions waited for the staff member to press Cancel again.)',
      list: L.map(x => `${x.doc.no || ''} · ${F.COLS[x.t.col] || x.t.col} · ${F.fd(x.doc.date)} · ${F.m(x.doc.total || x.doc.amount || 0)} — asked by ${F.who ? F.who(x.a.by) : x.a.by}, approved ${String(x.a.decidedAt || '').slice(0, 16).replace('T', ' ')}`),
      fix: owner() ? { label: 'Carry out these cancels now', changes: () => L.map(x => `Cancel ${x.doc.no || ''} — its ledger entry is reversed (${F.m(x.doc.total || x.doc.amount || 0)})`), run: async () => { for (const x of L) await F.doApprovedCancel(x.a); } } : null, go: 'security' });
    else r.passed.push('Every approved cancel was carried out');
    /* any cancelled document whose ledger entry is still live (money not reversed) */
    const bad = []; Object.keys(ACT).forEach(c => F.rows(c).filter(d => dead(d)).forEach(d => [d.je].concat(d.jes || []).filter(Boolean).forEach(id => { const je = F.get('acc_journal', id); if (je && !je.void) bad.push({ c, d, je }); })));
    if (bad.length) r.issues.unshift({ key: 'cx-live', sev: 'err', area: 'parties', t: bad.length + ' cancelled entr' + (bad.length > 1 ? 'ies still have' : 'y still has') + ' a live ledger entry', what: 'The document says cancelled, but its money was never reversed in the ledger — balances (cash, bank, customers, suppliers, stock) still include it.',
      list: bad.map(x => `${x.d.no || ''} (${F.COLS[x.c] || x.c}, ${F.fd(x.d.date)}) — ledger ${x.je.no} ${F.m(F.sum(x.je.lines || [], l => l.dr || 0))} still live`),
      fix: owner() ? { label: 'Reverse those ledger entries', changes: () => bad.map(x => `Reverse ${x.je.no} (of cancelled ${x.d.no || ''})`), run: () => F.run('cxfix', t => { bad.forEach(x => t.voidJe(x.je.id, 'document ' + (x.d.no || '') + ' was cancelled')); t.audit('fix', 'acc_journal', bad.length + ' entries', 'reversed: their documents were cancelled'); }) } : null, go: 'journal' });
    else r.passed.push('Every cancelled document has its ledger entry reversed'); } catch (e) { console.warn('approvals', e); } return r; };
})(window.F);
