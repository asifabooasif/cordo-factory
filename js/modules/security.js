/* ============================================================================
   CORDO SECURITY SUITE
   Every save passes through F.db.commit → these guards run there, so no screen
   can skip them. They ask, warn, need the owner's approval, or refuse.

   WRONG ENTRIES
   1 Dates: not before the opening date, not more than N days ahead; older
     than N days back needs a reason (kept on the entry and in the Audit Trail).
   2 Unusual amounts: price 0, price far from the article's price, selling
     below cost, a supplier rate far from the average cost, a payment much
     bigger than usual for that supplier → "please check" (continue = logged).
   3 Double entry: same customer / supplier, same amount, same day, entered in
     the last 24 hours → "looks like a double entry".
   4 Cash in hand can't go below zero (owner may override with a reason).
   5 Cancelling needs a reason; staff can cancel only what was entered today —
     older entries need the owner's approval.
   6 Daily cash count (Money → Cash count): notes & coins vs the books; the
     difference goes to 6920 Cash over / short with a reason.
   APPROVALS (maker – checker)
   7 Above limits the owner sets — money paid out, invoice / settlement
     discount %, stock adjustments, sales returns, manual journals, pay-rate
     changes — staff send a request; the owner approves in the Security Center;
     the staff member presses Save again. Each approval is used once.
   SECURITY
   8 Roles: Sales, Storekeeper, Production supervisor, Payroll clerk (plus
     Owner, Accountant, View only) — each sees only its screens and can change
     only its records (also enforced by the server rules); sales staff do not
     see costs or profit; only payroll / accountant / owner see pay records.
   9 Auto-lock after N idle minutes; unlock with a personal PIN (5 wrong tries
     → signed out). No PIN yet → sign in again.
  10 Sign-in history & devices; a new device is reported to the owner.
  11 Owner alerts (bell + WhatsApp button): approvals waiting, cancellations,
     overrides, big payments, new devices, security attempts.
  12 Audit trail, sign-ins and approvals are append-only on the server (cannot
     be edited or deleted — see firestore.rules); "entered by" is checked by the
     server against the signed-in user.
  13 Restore points: one a day automatically on this computer (last 7 kept) and
     before every risky action; exact restore by the owner; download, or back
     up to Google Drive (private file).
  14 App Check (Firebase) — set up steps in the Security Center.
   ============================================================================ */
(F => {
  const esc = F.esc, m = F.m, today = () => F.today(), fd = d => F.fd(d);
  const DEF = { futureDays: 3, backDays: 7, unusual: true, dupCheck: true, noNegCash: true, cancelReason: true, cancelToday: true, idleMin: 10, alertPay: 100000, ownerPhone: '', ap: { pay: 0, disc: 0, stock: 0, ret: 0, journal: 0, rate: false } };
  F.sec = () => { const s = F.get('sys_settings', 'security') || {}; return Object.assign({}, DEF, s, { ap: Object.assign({}, DEF.ap, s.ap || {}) }); };
  const owner = () => !!(F.isOwner && F.isOwner());

  /* ======================= 8 · ROLES ======================= */
  const COMMONW = /^(acc_journal|inv_moves|sys_(counters|audit|notify|usage|pictures|approvals|signins))$/;   /* keep in step with firestore.rules */
  F.ROLES = {
    owner: { l: 'Owner' }, accountant: { l: 'Accountant' }, viewer: { l: 'View only' },
    sales: { l: 'Sales staff', w: /^(sal_[a-z_]+|mst_parties|bnk_cheques|prd_jobs)$/, routes: ['today', 'quotes', 'deliveries', 'invoices', 'receipts', 'sreturns', 'customers', 'party', 'cheques', 'labels'] },
    store: { l: 'Storekeeper', w: /^(inv_[a-z_]+|pur_orders|pur_grns|pur_returns|prd_issues|prd_misc|prd_jobs|mst_items|mst_variants)$/, routes: ['today', 'porders', 'grns', 'suppliers', 'items', 'misc', 'stock', 'adjust', 'mrp', 'labels', 'jobs', 'job'] },
    production: { l: 'Production supervisor', w: /^(prd_[a-z_]+|pay_attendance|mst_operations)$/, routes: ['today', 'jobs', 'job', 'prodlog', 'operations', 'qc', 'stock', 'items', 'mrp', 'labels', 'attendance'] },
    payroll: { l: 'Payroll clerk', w: /^(pay_[a-z_]+|mst_employees|bnk_cheques|bnk_vouchers|prd_logs)$/, routes: ['today', 'employees', 'attendance', 'calendar', 'payroll', 'advances'] }
  };
  F.roleLabel = r => (F.ROLES[r] || {}).l || r;
  F.routeAllowed = id => { const R = F.ROLES[F.role]; return !R || !R.routes || R.routes.includes(id) || ['security', 'guide'].includes(id); };
  F.colWritable = c => { if (F.role === 'owner' || F.role === 'accountant' || c === 'sys_usage') return true; if (F.role === 'viewer') return false; const R = F.ROLES[F.role]; return !R || !R.w || COMMONW.test(c) || R.w.test(c); };
  F.colReadable = c => !(/^pay_/.test(c) && (['sales', 'store'].includes(F.role) || (F.role === 'production' && c !== 'pay_attendance' && c !== 'pay_calendar')));
  F.canSeeCost = () => F.role !== 'sales';
  /* landing page for limited roles */
  const of = F.openFactory; if (of) F.openFactory = async function (fid) { const r = await of.apply(this, arguments); const R = F.ROLES[F.role]; if (R && R.routes && !F.routeAllowed(F.cur())) { location.hash = '#/' + R.routes[0]; } return r; };

  /* ======================= ask the user (own overlay, keeps the entry form open) ======================= */
  F.secAsk = o => new Promise(res => {
    const box = document.createElement('div'); box.className = 'secask';
    const blocks = o.items.filter(x => x[0] === 'block'), needR = o.reason === 'required';
    box.innerHTML = `<div class="sa-box ${blocks.length ? 'blk' : ''}"><div class="sa-h">${o.icon || (blocks.length ? '⛔' : '⚠️')} ${esc(o.title)}</div><ul>${o.items.map(([l, t]) => `<li class="${l}">${esc(t)}</li>`).join('')}</ul>
      ${o.reason ? `<label class="sa-r">${esc(o.reasonLabel || 'Reason')}${needR ? ' *' : ' (optional)'}<textarea rows="2" maxlength="300" placeholder="${esc(o.ph || 'Type the reason — it is kept with the entry and in the Audit Trail')}"></textarea></label>` : ''}
      <div class="sa-b"><button class="btn sa-no">${esc(o.no || 'Go back')}</button>${o.yes ? `<button class="btn p sa-yes">${esc(o.yes)}</button>` : ''}</div></div>`;
    document.body.appendChild(box); const ta = box.querySelector('textarea'), yes = box.querySelector('.sa-yes');
    const done = v => { box.remove(); res(v); };
    if (ta) setTimeout(() => ta.focus(), 30);
    box.querySelector('.sa-no').onclick = () => done({ ok: false });
    if (yes) yes.onclick = () => { const r = ta ? ta.value.trim() : ''; if (needR && r.length < 4) { ta.classList.add('err'); ta.focus(); return; } done({ ok: true, reason: r }); };
  });

  /* ======================= the guard ======================= */
  const MANUAL = new Set(['invoice', 'receipt', 'bill', 'payment', 'voucher', 'delivery', 'grn', 'sreturn', 'preturn', 'adjust', 'journal', 'issue', 'mreturn', 'misc', 'advance', 'loan', 'paypay', 'payroll', 'epf', 'asset', 'cheque', 'piece', 'release', 'petty', 'cashcount', 'setoff']);
  const DOCN = { invoice: 'Invoice', receipt: 'Receipt', bill: 'Supplier bill', payment: 'Payment', voucher: 'Voucher', delivery: 'Delivery note', grn: 'GRN', sreturn: 'Sales return', preturn: 'Purchase return', adjust: 'Stock adjustment', journal: 'Journal', issue: 'Material issue', piece: 'Daily production', release: 'Release', payroll: 'Payroll', paypay: 'Salary payment', advance: 'Advance', cheque: 'Cheque', asset: 'Fixed asset', cashcount: 'Cash count' };
  const jl = j => (DOCN[(j.src || {}).t] || 'Entry') + ' ' + ((j.src || {}).no || j.no || '');
  const CANCOLS = ['sal_quotes', 'sal_deliveries', 'sal_invoices', 'sal_receipts', 'sal_returns', 'pur_orders', 'pur_grns', 'pur_bills', 'pur_payments', 'pur_returns', 'bnk_vouchers', 'bnk_cheques', 'prd_jobs', 'prd_issues', 'prd_releases', 'pay_runs', 'inv_adjust', 'acc_assets', 'acc_loans'];
  const DUPC = { sal_invoices: d => d.total, sal_receipts: d => d.amount, pur_bills: d => d.total, pur_payments: d => d.amount, bnk_vouchers: d => d.total };
  const cashAcc = () => F.cashBank().filter(a => a.kind === 'cash').map(a => a.code), moneyAcc = () => F.cashBank().map(a => a.code).concat(['2150']);
  const dayOf = iso => { const d = new Date(iso); return isNaN(d) ? '' : d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  const auditOp = (action, ref, summary, col) => ({ col: 'sys_audit', rec: { id: F.uid(), at: new Date().toISOString(), user: F.user || '', action, col: col || '', ref: ref || '', summary: String(summary || '').slice(0, 400) } });
  const alertOp = (title, body, level) => ({ col: 'sys_notify', rec: { id: F.uid(), at: new Date().toISOString(), kind: 'security', title, body: body || '', route: 'security', level: level || 'warn', by: F.user || '', to: 'owner' } });

  F.hooks.guard = F.hooks.guard || [];
  F.hooks.guard.push(async ops => {
    if (!F.fid) return;
    const S = F.sec(), own = owner(), extra = [];
    /* roles */
    for (const o of ops) if (!F.colWritable(o.col)) throw new Error(`Your role (${F.roleLabel(F.role)}) cannot change ${(F.COLS[o.col] || o.col).toLowerCase()}. Ask the owner.`);
    if (ops.every(o => /^sys_/.test(o.col))) return;   /* settings, counters, audit, notifications only */
    const ex = o => o.del ? F.get(o.col, o.id) : F.get(o.col, o.rec.id), isNew = o => !o.del && !ex(o);
    const J = ops.filter(o => o.col === 'acc_journal' && isNew(o) && !o.rec.void).map(o => o.rec), JM = J.filter(j => MANUAL.has((j.src || {}).t));
    const block = new Set(), reasonI = new Set(), warnI = new Set(), approvals = [], tags = [];
    /* 1 · dates */
    const od = F.setting('openingDate'), t = today();
    const seen = new Set(); JM.forEach(j => { const k = (j.src || {}).id || j.id; if (seen.has(k + j.date)) return; seen.add(k + j.date);
      if (od && j.date < od) block.add(`${jl(j)} is dated ${fd(j.date)}, before the books start (${fd(od)}).`);
      else if (S.futureDays >= 0 && j.date > F.addDays(t, S.futureDays)) block.add(`${jl(j)} is dated ${fd(j.date)} — more than ${S.futureDays} days ahead. Check the day, month and year.`);
      else if (S.backDays > 0 && j.date < F.addDays(t, -S.backDays)) { reasonI.add(`${jl(j)} is dated ${fd(j.date)} — ${F.days(j.date, t)} days ago. Entries older than ${S.backDays} days need a reason.`); tags.push('backdated'); } });
    /* 2 · unusual amounts */
    const newDocs = ops.filter(o => !o.del && isNew(o) && o.rec.status !== 'draft');
    if (S.unusual) newDocs.forEach(o => { const d = o.rec, no = d.no || '';
      if (['sal_invoices', 'sal_quotes'].includes(o.col)) (d.lines || []).filter(l => l.item).forEach(l => { const it = F.item(l.item) || {}, lb = F.skuLabel(l.item, l.variant);
        if (!l.price) warnI.add(`${no}: ${lb} has price 0.`);
        else if (it.price && (l.price < it.price * 0.5 || l.price > it.price * 2)) warnI.add(`${no}: ${lb} at ${m(l.price)} — the article price is ${m(it.price)} (${Math.round(l.price * 100 / it.price)}%).`);
        if (o.col === 'sal_invoices' && l.cost && l.qty && l.price && l.cost / l.qty > l.price * (1 - (l.disc && l.disc < 100 ? l.disc / 100 : 0))) warnI.add(`${no}: ${lb} sells at ${m(l.price)} but costs ${m(Math.round(l.cost / l.qty))} — below cost.`); });
      if (o.col === 'pur_bills') (d.lines || []).filter(l => l.item && l.rate).forEach(l => { const av = F.avgCost(l.item, l.variant); if (av > 0 && (l.rate > av * 3 || l.rate < av / 3)) warnI.add(`${no}: ${F.skuLabel(l.item, l.variant)} at ${m(l.rate)} — the average cost is ${m(Math.round(av))}.`); });
      if (o.col === 'pur_payments') { const h = F.live('pur_payments').filter(p => p.party === d.party).map(p => p.amount); if (h.length >= 3) { const avg = F.sum(h) / h.length; if (d.amount > avg * 3 && d.amount > 5000000) warnI.add(`${no}: payment of ${m(d.amount)} to ${F.pname(d.party)} — usually about ${m(Math.round(avg))}.`); } } });
    /* 3 · double entries */
    if (S.dupCheck) newDocs.filter(o => DUPC[o.col] && !o.rec.opening).forEach(o => { const d = o.rec, v = DUPC[o.col](d), who = d.party || d.payee; if (!v || !who) return;
      const twin = F.live(o.col).find(x => x.id !== d.id && (x.party || x.payee) === who && DUPC[o.col](x) === v && x.date === d.date);
      if (twin) { tags.push('double entry'); reasonI.add(`⚠ DOUBLE ENTRY? Looks like a double entry: ${twin.no} for ${F.pname(who) || who} of ${m(v)} on ${fd(d.date)} was entered ${String(twin.createdAt).slice(11, 16)} by ${F.who ? F.who(twin.createdBy || twin.updatedBy) : ''}. If it really happened twice, save with the reason; if not, go back.`); } });
    /* 4 · cash in hand below zero */
    if (S.noNegCash && F.cashCheck) F.cashCheck(ops).forEach(x => {
      reasonI.add(`⚠ CASH IN HAND WILL GO MINUS — ${x.a} ${x.name} ${x.from && x.from !== x.at ? `goes minus from ${fd(x.from)}, lowest ${m(x.bal)} on ${fd(x.at)}` : `becomes ${m(x.bal)} on ${fd(x.at)}`} (short by ${m(-x.bal)}). Real cash can't be below zero: usually money that came in (a receipt, bank withdrawal, owner's money) is not entered yet, or the date is wrong. Save only if you are sure — the reason is kept and shown in the Brain.`); tags.push('negative cash'); });
    /* 5 · cancellations */
    const canc = ops.filter(o => !o.del && CANCOLS.includes(o.col) && ex(o) && !['cancelled', 'void'].includes(ex(o).status) && ['cancelled', 'void'].includes(o.rec.status))
      .concat(ops.filter(o => o.col === 'acc_journal' && !o.del && ex(o) && !ex(o).void && o.rec.void && ((ex(o).src || {}).t === 'journal')));
    const primary = canc.filter(o => o.col !== 'bnk_cheques').length ? canc.filter(o => o.col !== 'bnk_cheques') : canc;
    if (primary.length) { const old = primary.filter(o => { const c = ex(o).createdAt; return c && dayOf(c) !== t; });
      if (!own && S.cancelToday && old.length) old.forEach(o => approvals.push({ kind: 'cancel', key: 'cancel|' + o.col + '|' + o.rec.id, title: `Cancel ${(ex(o).no || '')} (${(F.COLS[o.col] || o.col)})`, detail: `entered ${fd(dayOf(ex(o).createdAt))} by ${ex(o).createdBy || ex(o).updatedBy || '—'}`, amount: ex(o).total || ex(o).amount || 0, party: ex(o).party || '' }));
      tags.push('cancel'); }
    /* 7 · approvals (staff only) */
    if (!own) { const A = S.ap;
      if (A.pay > 0) J.filter(j => !['void', 'bounce', 'opening'].includes((j.src || {}).t)).forEach(j => { const ma = moneyAcc(), out = F.sum(j.lines.filter(l => ma.includes(l.a)), l => (l.cr || 0) - (l.dr || 0)), p = (j.lines.find(l => l.p) || {}).p || '';
        if (out >= A.pay && !j.lines.every(l => ma.includes(l.a))) approvals.push({ kind: 'pay', key: 'pay|' + p + '|' + out, title: `Pay out ${m(out)}${p ? ' to ' + F.pname(p) : ''}`, detail: jl(j) + ' · ' + (j.narr || ''), amount: out, party: p }); });
      if (A.disc > 0) newDocs.filter(o => o.col === 'sal_invoices' && o.rec.gross).forEach(o => { const pc = Math.max((o.rec.disc || 0) * 100 / o.rec.gross, (o.rec.lines || []).reduce((s, l) => Math.max(s, l.disc || 0), 0)); if (pc >= A.disc) approvals.push({ kind: 'disc', key: 'disc|' + o.rec.party + '|' + o.rec.total, title: `Discount ${pc.toFixed(1)}% on invoice ${m(o.rec.total)}`, detail: F.pname(o.rec.party), amount: o.rec.total, party: o.rec.party }); });
      if (A.disc > 0) newDocs.filter(o => o.col === 'sal_receipts').forEach(o => { const dsc = F.sum((o.rec.tenders || []).filter(x => x.m === 'disc'), x => x.amt), base = o.rec.settled || o.rec.amount || 0; if (dsc && base && dsc * 100 / base >= A.disc) approvals.push({ kind: 'disc', key: 'rdisc|' + o.rec.party + '|' + dsc, title: `Settlement discount ${m(dsc)} (${(dsc * 100 / base).toFixed(1)}%)`, detail: F.pname(o.rec.party), amount: dsc, party: o.rec.party }); });
      if (A.stock > 0) { const v = F.sum(ops.filter(o => o.col === 'inv_moves' && isNew(o) && (o.rec.src || {}).t === 'adjust'), o => Math.abs(o.rec.value || 0)); if (v >= A.stock) approvals.push({ kind: 'stock', key: 'stock|' + v, title: `Stock adjustment worth ${m(v)}`, detail: '', amount: v }); }
      if (A.ret > 0) newDocs.filter(o => o.col === 'sal_returns' && o.rec.total >= A.ret).forEach(o => approvals.push({ kind: 'ret', key: 'ret|' + o.rec.party + '|' + o.rec.total, title: `Sales return ${m(o.rec.total)}`, detail: F.pname(o.rec.party), amount: o.rec.total, party: o.rec.party }));
      if (A.journal > 0) J.filter(j => (j.src || {}).t === 'journal' && F.sum(j.lines, l => l.dr || 0) >= A.journal).forEach(j => approvals.push({ kind: 'journal', key: 'journal|' + F.sum(j.lines, l => l.dr || 0) + '|' + j.date, title: `Journal of ${m(F.sum(j.lines, l => l.dr || 0))}`, detail: j.narr || '', amount: F.sum(j.lines, l => l.dr || 0) }));
      if (A.rate) ops.filter(o => o.col === 'mst_employees' && !o.del && ex(o) && (ex(o).rate || 0) !== (o.rec.rate || 0)).forEach(o => approvals.push({ kind: 'rate', key: 'rate|' + o.rec.id + '|' + (o.rec.rate || 0), title: `Pay rate of ${o.rec.name}: ${m(ex(o).rate || 0)} → ${m(o.rec.rate || 0)}`, detail: '', amount: o.rec.rate || 0 })); }
    /* approvals: use an approved one, or send a request */
    if (approvals.length) { const AP = F.rows('sys_approvals'), need = [];
      approvals.forEach(a => { const ok = AP.find(x => x.key === a.key && x.status === 'approved' && !x.used && Date.now() - new Date(x.decidedAt || x.at) < 7 * 864e5); if (ok) extra.push({ col: 'sys_approvals', rec: Object.assign(F.clone(ok), { used: true, usedAt: new Date().toISOString(), usedBy: F.user }) }); else need.push(a); });
      if (need.length) { const pend = need.map(a => AP.find(x => x.key === a.key && x.status === 'pending')).filter(Boolean);
        if (pend.length === need.length) { await F.secAsk({ title: 'Waiting for the owner', icon: '⏳', items: need.map(a => ['warn', a.title + ' — requested ' + String(pend[0].at).slice(0, 16).replace('T', ' ') + '. Press Save again after the owner approves.']), no: 'OK' }); throw new Error('Waiting for the owner\'s approval'); }
        const r = await F.secAsk({ title: 'Owner approval needed', icon: '🔐', items: need.map(a => ['warn', a.title + (a.detail ? ' — ' + a.detail : '')]), reason: 'optional', reasonLabel: 'Note to the owner', ph: 'Why is this needed?', yes: 'Send to the owner', no: 'Go back' });
        if (!r.ok) throw new Error('Not saved');
        const reqOps = need.filter(a => !AP.some(x => x.key === a.key && x.status === 'pending')).map(a => ({ col: 'sys_approvals', rec: Object.assign({ id: F.uid(), at: new Date().toISOString(), by: F.user, status: 'pending', note: r.reason || '' }, a) }));
        reqOps.forEach(o => reqOps.push(alertOp('Approval needed: ' + o.rec.title, (F.who ? F.who(F.user) : F.user) + (o.rec.note ? ' — “' + o.rec.note + '”' : ''))));
        F.S._secSkip = true; try { await F.db.commit(reqOps); } finally { F.S._secSkip = false; }
        throw new Error('Sent to the owner for approval. When it is approved, press Save again.'); } }
    /* refuse */
    if (block.size) { await F.secAsk({ title: 'This entry cannot be saved', items: [...block].map(x => ['block', x]), no: 'Go back and correct' }); throw new Error([...block][0]); }
    /* warn / reason */
    const needCancelReason = primary.length && S.cancelReason;
    if (reasonI.size || warnI.size || needCancelReason) {
      const items = [...reasonI].map(x => ['reason', x]).concat([...warnI].map(x => ['warn', x])).concat(needCancelReason ? [['reason', 'Cancelling ' + primary.map(o => ex(o).no || ex(o).id).join(', ') + ' — the reason is kept with it.']] : []);
      const r = await F.secAsk({ title: reasonI.size || needCancelReason ? 'A reason is needed' : 'Please check before saving', items, reason: reasonI.size || needCancelReason ? 'required' : 'optional', yes: needCancelReason ? 'Cancel it' : 'Save anyway', no: 'Go back' });
      if (!r.ok) throw new Error('Not saved — nothing was changed');
      const why = r.reason || '';
      J.forEach(j => { if (why) j.reason = why; });
      primary.forEach(o => Object.assign(o.rec, { cancelReason: why, cancelledBy: F.user, cancelledAt: new Date().toISOString() }));
      const ref = (JM[0] && ((JM[0].src || {}).no || JM[0].no)) || (primary[0] && ex(primary[0]).no) || '';
      if (warnI.size) extra.push(auditOp('override', ref, 'Saved after warning: ' + [...warnI].join(' | ') + (why ? ' — ' + why : '')));
      if (reasonI.size) extra.push(auditOp(tags.includes('negative cash') ? 'negative-cash' : 'backdated', ref, [...reasonI].join(' | ') + ' — reason: ' + why));
      if (primary.length) extra.push(auditOp('cancel-reason', ref, why, primary[0].col));
      if (!own && (warnI.size || reasonI.size)) extra.push(alertOp((warnI.size ? 'Warning overridden' : 'Backdated entry') + ' — ' + ref, (F.who ? F.who(F.user) : F.user) + ': ' + [...reasonI, ...warnI][0] + (why ? ' · “' + why + '”' : '')));
      if (!own && primary.length) extra.push(alertOp('Cancelled ' + ref, (F.who ? F.who(F.user) : F.user) + ' · “' + why + '”')); }
    /* 11 · big payment alert */
    if (!own && S.alertPay > 0) J.forEach(j => { const ma = moneyAcc(), out = F.sum(j.lines.filter(l => ma.includes(l.a)), l => (l.cr || 0) - (l.dr || 0)); if (out >= S.alertPay && !j.lines.every(l => ma.includes(l.a))) extra.push(alertOp('Big payment ' + m(out), jl(j) + ' · ' + (j.narr || '') + ' · by ' + (F.who ? F.who(F.user) : F.user), 'info')); });
    extra.forEach(o => ops.push(o));
  });

  /* ======================= 6 · DAILY CASH COUNT ======================= */
  const NOTES = [5000, 2000, 1000, 500, 100, 50, 20, 10, 5, 2, 1];
  F.route('cashcount', { title: 'Cash count', render() {
    const ca = F.cashBank().filter(a => a.kind === 'cash'), s = F.st('cashcount', { acc: (ca[0] || {}).code || '' }), bal = s.acc ? F.bal(s.acc) : 0;
    const hist = F.rows('bnk_cashcounts').filter(c => c.status !== 'void').sort((a, b) => (b.date + b.no).localeCompare(a.date + a.no)).slice(0, 30);
    return F.head('Daily cash count', '', 'Count the notes and coins in the cash box. Any difference with the books is posted to 6920 Cash over / short with a reason.')
      + `<div class="card"><div class="row3">${F.fld('Cash account', F.sel('cc_acc', ca.map(a => [a.code, a.code + ' ' + a.name]), s.acc, { on: 'ccAcc' }))}${F.fld('Date', F.inp('cc_d', today(), { type: 'date' }))}<div><small class="muted">Books say</small><div style="font-size:20px;font-weight:700">${m(bal)}</div></div></div>
      <table class="tbl cc"><tr><th>Note / coin</th><th class="r">Count</th><th class="r">Amount</th></tr>${NOTES.map(n => `<tr><td>Rs ${n.toLocaleString()}</td><td class="r"><input type="number" min="0" step="1" class="ccn r" data-n="${n}" data-on="ccCalc" data-live="1" style="width:90px"></td><td class="r" id="cca_${n}"></td></tr>`).join('')}
      <tr class="tot"><td>Counted</td><td></td><td class="r" id="cc_tot">0.00</td></tr><tr><td>Books</td><td></td><td class="r">${m(bal)}</td></tr><tr class="tot"><td>Difference</td><td></td><td class="r" id="cc_dif">${m(-bal)}</td></tr></table>
      ${F.fld('Reason for any difference', F.inp('cc_r', '', { ph: 'e.g. change given short to a customer' }))}<div class="pa"><button class="btn p" data-act="cashCountSave">Save the count</button></div></div>
      <div class="card"><h3>Earlier counts</h3>${F.table([['Date', c => fd(c.date)], ['No', c => esc(c.no)], ['Account', c => esc(c.acc)], ['Counted', c => m(c.counted), 'r'], ['Books', c => m(c.books), 'r'], ['Difference', c => `<b class="${c.counted - c.books ? 'bad' : 'good'}">${m(c.counted - c.books)}</b>`, 'r'], ['Reason', c => esc(c.reason || '')]], hist, { empty: 'No counts yet.' })}</div>`; } });
  F.on.ccAcc = el => { F.st('cashcount').acc = el.value; F.render(); };
  F.on.ccCalc = () => { let t = 0; F.$$('.ccn').forEach(i => { const v = (parseInt(i.value) || 0) * +i.dataset.n; t += v; F.$('cca_' + i.dataset.n).textContent = v ? m(v * 100) : ''; }); const bal = F.bal(F.st('cashcount').acc); F.$('cc_tot').textContent = m(t * 100); const d = t * 100 - bal; F.$('cc_dif').innerHTML = `<b class="${d ? 'bad' : 'good'}">${d > 0 ? '+' : ''}${m(d)}${d ? (d > 0 ? ' over' : ' short') : ' ✓'}</b>`; };
  F.act.cashCountSave = () => { const acc = F.st('cashcount').acc, date = F.val('cc_d') || today(), counts = {}; let t = 0; let neg = false; F.$$('.ccn').forEach(i => { const c = parseInt(i.value) || 0; if (c < 0) neg = true; if (c > 0) { counts[i.dataset.n] = c; t += c * +i.dataset.n; } });
    if (neg) return F.toast('A count cannot be below zero', 'err'); if (!acc) return F.toast('Choose the cash account', 'err'); const counted = t * 100, books = F.bal(acc), dif = counted - books, why = F.val('cc_r'); if (!Object.keys(counts).length && books) return F.toast('Enter the count of notes and coins', 'err'); if (dif && why.length < 4) return F.toast('Give the reason for the difference', 'err');
    F.run('cc', tx => { const id = F.uid(), no = 'CC-' + date + '-' + id.slice(-4);
      tx.put('bnk_cashcounts', { id, no, date, acc, counted, books, counts, reason: why, status: 'posted' });
      if (dif) tx.post({ date, narr: 'Cash count ' + no + ' — ' + (dif > 0 ? 'over ' : 'short ') + m(Math.abs(dif)) + (why ? ' · ' + why : ''), src: { t: 'cashcount', id, no }, lines: dif > 0 ? [{ a: acc, dr: dif }, { a: '6920', cr: dif, memo: 'cash over' }] : [{ a: '6920', dr: -dif, memo: 'cash short' }, { a: acc, cr: -dif }] });
      tx.audit('cashcount', 'bnk_cashcounts', no, 'counted ' + m(counted) + ' · books ' + m(books) + (why ? ' · ' + why : '')); }, dif ? 'Cash count saved — difference posted to 6920' : 'Cash count saved — agrees with the books ✓').then(ok => { if (ok) F.render(); }); };

  /* ======================= 9 · AUTO-LOCK & PIN ======================= */
  const hashPin = async pin => { const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode((F.user || '') + ':' + pin + ':cordo')); return Array.from(new Uint8Array(b)).map(x => x.toString(16).padStart(2, '0')).join(''); };
  const pinHash = () => F.mode === 'cloud' ? (F.profile || {}).pinHash : localStorage.getItem('cordo_pin_local');
  const savePin = async h => { if (F.mode === 'cloud') { await firebase.firestore().collection('users').doc(F.user).set({ pinHash: h }, { merge: true }); F.profile = Object.assign(F.profile || {}, { pinHash: h }); } else localStorage.setItem('cordo_pin_local', h); };
  let lastAct = Date.now(), lockEl = null, tries = 0;
  ['mousemove', 'keydown', 'mousedown', 'touchstart', 'wheel'].forEach(ev => window.addEventListener(ev, () => { if (!lockEl) lastAct = Date.now(); }, { passive: true, capture: true }));
  const lock = why => { why = typeof why === 'string' ? why : ''; if (lockEl || !F.fid) return; const has = !!pinHash(); lockEl = document.createElement('div'); lockEl.className = 'idlelock'; document.documentElement.classList.add('cordo-locked');
    lockEl.innerHTML = `<div class="il-box"><div class="logo cordo-mark big"></div><h2>Locked</h2><p class="muted">${esc(F.who ? F.who(F.user) : F.user)} · ${esc((F.factory || {}).name || '')}<br>${why || 'No activity for ' + F.sec().idleMin + ' minutes.'}</p>${has ? `<input type="password" inputmode="numeric" maxlength="8" class="il-pin" placeholder="Your PIN" autocomplete="off"><div class="il-err bad sm"></div><button class="btn p big il-go">Unlock</button>` : `<p class="sm">${F.mode === 'cloud' ? 'No PIN is set for you yet — sign in again to continue.' : 'No PIN is set yet.'} (Set a PIN in Security Center → My PIN${F.mode === 'cloud' ? ' to unlock faster next time' : ' so only you can unlock'}.)</p><button class="btn p big il-out">${F.mode === 'cloud' ? 'Sign in again' : 'Continue'}</button>`}<button class="btn sm il-so">Sign out</button></div>`;
    document.body.appendChild(lockEl); const pin = lockEl.querySelector('.il-pin');
    const go = async () => { if ((await hashPin(pin.value)) === pinHash()) { tries = 0; unlockIdle(); } else { tries++; pin.value = ''; lockEl.querySelector('.il-err').textContent = 'Wrong PIN (' + tries + ' of 5)'; if (tries >= 5) { if (F.db && F.fid) F.db.commit([auditOp('SECURITY', '', '5 wrong PINs on the lock screen — signed out')]).catch(() => { }); F.act.signOut(); } } };
    if (pin) { setTimeout(() => pin.focus(), 50); pin.onkeydown = e => { if (e.key === 'Enter') go(); }; lockEl.querySelector('.il-go').onclick = go; }
    const out = lockEl.querySelector('.il-out'); if (out) out.onclick = () => F.mode === 'cloud' ? F.act.signOut() : unlockIdle();
    lockEl.querySelector('.il-so').onclick = () => F.act.signOut(); };
  const unlockIdle = () => { try { sessionStorage.setItem('cordo_unlocked', '1'); } catch (e) { } if (lockEl) lockEl.remove(); lockEl = null; lastAct = Date.now(); if (!document.querySelector('.cordo-warn')) document.documentElement.classList.remove('cordo-locked'); };
  setInterval(() => { const n = F.fid ? F.sec().idleMin : 0; if (n > 0 && !lockEl && Date.now() - lastAct > n * 60000) lock(); }, 15000);
  F.secLockNow = lock;
  /* "This computer" has no Google sign-in: when a PIN is set, it is asked every time the books are opened */
  { const of0 = F.openFactory; F.openFactory = async fid => { const r = await of0(fid); let ok = ''; try { ok = sessionStorage.getItem('cordo_unlocked'); } catch (e) { } if (F.mode === 'local' && !ok && pinHash()) lock('Enter your PIN to open the books.'); return r; }; }
  F.act.pinSet = async () => { const a = F.val('pin_a'), b = F.val('pin_b'), old = F.val('pin_o'); if (pinHash() && (await hashPin(old)) !== pinHash()) return F.toast('The current PIN is wrong', 'err'); if (!/^\d{4,8}$/.test(a)) return F.toast('The PIN must be 4 to 8 digits', 'err'); if (a !== b) return F.toast('The two PINs are not the same', 'err'); if (/^(\d)\1+$/.test(a) || '0123456789'.includes(a) || '9876543210'.includes(a)) return F.toast('Choose a PIN that is not so easy to guess', 'err');
    try { await savePin(await hashPin(a)); try { sessionStorage.setItem('cordo_unlocked', '1'); } catch (e) { } F.toast('PIN saved', 'ok'); F.render(); } catch (e) { F.toast(e.message, 'err'); } };

  /* ======================= 10 · SIGN-INS & DEVICES ======================= */
  const devId = () => { let d = localStorage.getItem('cordo_device'); if (!d) { d = F.uid() + F.uid(); localStorage.setItem('cordo_device', d); } return d; };
  const devName = () => { const u = navigator.userAgent, os = /Windows/.test(u) ? 'Windows' : /Mac OS X/.test(u) ? (/(iPhone|iPad)/.test(u) ? 'iPhone / iPad' : 'Mac') : /Android/.test(u) ? 'Android' : /Linux/.test(u) ? 'Linux' : 'Other', br = /Edg\//.test(u) ? 'Edge' : /Chrome\//.test(u) ? 'Chrome' : /Firefox\//.test(u) ? 'Firefox' : /Safari\//.test(u) ? 'Safari' : 'Browser'; return br + ' on ' + os + (/Electron/.test(u) ? ' (CORDO desktop app)' : '') + ' · ' + screen.width + '×' + screen.height; };
  const sessKey = () => 'cordo_signin_' + F.fid;
  const recordSignin = async () => { if (!F.fid || sessionStorage.getItem(sessKey())) return; sessionStorage.setItem(sessKey(), '1');
    const d = devId(), prev = F.rows('sys_signins').filter(x => x.user === F.user), known = prev.some(x => x.device === d), ops = [{ col: 'sys_signins', rec: { id: F.uid(), at: new Date().toISOString(), user: F.user, device: d, devName: devName(), mode: F.mode, role: F.role, ver: F.ver || '' } }];
    if (!known && prev.length && !owner()) ops.push(alertOp('New device: ' + (F.who ? F.who(F.user) : F.user), devName()));
    try { F.S._secSkip = true; await F.db.commit(ops); } catch (e) { } finally { F.S._secSkip = false; } };
  const of2 = F.openFactory; if (of2) F.openFactory = async function () { const r = await of2.apply(this, arguments); setTimeout(() => { recordSignin(); autoPoint(); }, 1500); return r; };

  /* ======================= 13 · RESTORE POINTS & BACKUPS ======================= */
  const IMMUT = ['sys_audit', 'sys_signins', 'sys_approvals'];
  const rpDb = () => new Promise((res, rej) => { const r = indexedDB.open('cordo_restore', 1); r.onupgradeneeded = () => r.result.createObjectStore('points', { keyPath: 'id' }); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  const rpTx = async (mode, fn) => { const db = await rpDb(); return new Promise((res, rej) => { const tx = db.transaction('points', mode), st = tx.objectStore('points'); const out = fn(st); tx.oncomplete = () => res(out && out.result !== undefined ? out.result : out); tx.onerror = () => rej(tx.error); }); };
  const snapshot = () => { const d = { _app: 'lanka-factory-erp', _ver: F.ver, _factory: F.factory, _at: new Date().toISOString() }; F.COLLIST.forEach(c => d[c] = F.rows(c)); return d; };
  F.rpList = async () => (await rpTx('readonly', st => st.getAll())).filter(p => p.fid === F.fid).sort((a, b) => b.at.localeCompare(a.at));
  F.rpCreate = async (label, auto) => { if (!F.fid) return; const data = JSON.stringify(snapshot()), p = { id: F.uid(), fid: F.fid, at: new Date().toISOString(), label, auto: !!auto, by: F.user, size: data.length, recs: F.sum(F.COLLIST, c => F.rows(c).length), data };
    await rpTx('readwrite', st => st.put(p)); const all = await F.rpList(); const autos = all.filter(x => x.auto); if (autos.length > 7) await rpTx('readwrite', st => autos.slice(7).forEach(x => st.delete(x.id))); const man = all.filter(x => !x.auto); if (man.length > 10) await rpTx('readwrite', st => man.slice(10).forEach(x => st.delete(x.id))); return p; };
  const autoPoint = async () => { try { if (!F.fid || (F.mode === 'cloud' && !F.canEdit())) return; const all = await F.rpList(); if (!all.some(x => x.auto && dayOf(x.at) === today())) await F.rpCreate('Daily automatic', true); } catch (e) { console.warn('restore point', e); } };
  setInterval(autoPoint, 3600e3);
  F.act.rpNow = async () => { try { await F.rpCreate('Made by ' + (F.who ? F.who(F.user) : F.user)); F.toast('Restore point saved on this computer', 'ok'); F.render(); } catch (e) { F.toast(e.message, 'err'); } };
  F.act.rpDown = async id => { const p = (await F.rpList()).find(x => x.id === id); if (p) F.download('CORDO-' + ((F.factory || {}).code || 'factory') + '-restore-point-' + p.at.slice(0, 16).replace(/[:T]/g, '-') + '.json', p.data, 'application/json'); };
  F.act.rpRestore = async id => { if (!owner()) return F.toast('Only the owner can restore', 'err'); const p = (await F.rpList()).find(x => x.id === id); if (!p) return;
    if (prompt(`Put the books back exactly as they were on ${new Date(p.at).toLocaleString('en-GB')}?\n\nEverything entered after that is removed (the audit trail, sign-ins and approvals are kept). A restore point of NOW is made first.\n\nType RESTORE to continue`) !== 'RESTORE') return;
    try { await F.rpCreate('Before restoring ' + new Date(p.at).toLocaleString('en-GB')); const d = JSON.parse(p.data), ops = [];
      F.COLLIST.filter(c => !IMMUT.includes(c)).forEach(c => { const keep = new Set((d[c] || []).map(r => r.id)); (d[c] || []).forEach(rec => ops.push({ col: c, rec })); F.rows(c).forEach(r => { if (!keep.has(r.id)) ops.push({ col: c, id: r.id, del: true }); }); });
      await F.db.importOps(ops); F.S._secSkip = true; try { await F.db.commit([auditOp('restore', '', 'Books restored to ' + p.at + ' (' + p.label + ')'), alertOp('Books restored to ' + new Date(p.at).toLocaleString('en-GB'), 'by ' + (F.who ? F.who(F.user) : F.user))]); } finally { F.S._secSkip = false; }
      F.toast('Restored — ' + ops.length + ' changes', 'ok'); F.render(); } catch (e) { F.toast(e.message, 'err'); } };
  /* restore point before risky actions */
  ['restore', 'reset', 'yearEnd', 'obClear', 'importOld'].forEach(k => { const f = F.act[k]; if (!f) return; F.act[k] = function () { const a = arguments, self = this; return F.rpCreate('Before ' + ({ restore: 'restoring a backup file', reset: 'erasing data', yearEnd: 'year-end close', obClear: 'clearing the openings', importOld: 'importing the old system' })[k]).catch(() => { }).then(() => f.apply(self, a)); }; });
  F.act.driveBackup = async () => { if (!F.gdrive || !F.gdrive.upload) return F.toast('Google Drive is not available', 'err'); try { F.toast('Backing up to Google Drive…'); const data = JSON.stringify(snapshot()), name = 'CORDO-' + ((F.factory || {}).code || 'factory') + '-backup-' + today() + '.json';
    const f = await F.gdrive.upload(new Blob([data], { type: 'application/json' }), name, 'Backups', 'CORDO backup ' + new Date().toISOString(), { private: true });
    localStorage.setItem('cordo_lastbk_' + F.fid, new Date().toISOString()); localStorage.setItem('cordo_lastdrive_' + F.fid, new Date().toISOString()); F.toast('Backed up to Google Drive (private): ' + f.name, 'ok'); F.render(); } catch (e) { F.toast(e.message, 'err'); } };

  /* ======================= 11 · cordo protection attempts → owner alert ======================= */
  F.hooks.beforeCommit = F.hooks.beforeCommit || [];
  F.hooks.beforeCommit.push(ops => { ops.filter(o => o.col === 'sys_audit' && !o.del && o.rec.action === 'SECURITY' && !o.rec._al).forEach(o => { o.rec._al = 1; ops.push(alertOp('Security: ' + String(o.rec.summary).split(' — ')[0], (F.who ? F.who(o.rec.user) : o.rec.user) + ' · ' + String(o.rec.summary).split(' · ').slice(1).join(' · '), 'err')); }); });

  /* ======================= SECURITY CENTER ======================= */
  const TABS = [['over', 'Overview'], ['appr', 'Approvals'], ['alerts', 'Alerts'], ['signins', 'Sign-ins & devices'], ['backup', 'Restore points & backups'], ['pin', 'My PIN'], ['set', 'Settings'], ['appcheck', 'App Check']];
  F.route('security', { title: 'Security Center', render() {
    const s = F.st('security', { tab: 'over' }), own = owner(), S = F.sec(), tabs = TABS.filter(([k]) => own || ['over', 'appr', 'pin'].includes(k));
    let h = F.head('🛡 Security Center', '', own ? 'Wrong-entry guards, approvals, alerts, sign-ins, restore points — all in one place.' : 'Your approvals and your PIN.') + F.tabs('security', tabs, tabs.some(x => x[0] === s.tab) ? s.tab : 'over');
    const AP = F.rows('sys_approvals').sort((a, b) => b.at.localeCompare(a.at));
    if (s.tab === 'appr') { const mine = own ? AP : AP.filter(a => a.by === F.user);
      return h + `<div class="card">${F.table([['Requested', a => esc(String(a.at).slice(0, 16).replace('T', ' '))], ['By', a => esc(F.who ? F.who(a.by) : a.by)], ['What', a => `<b>${esc(a.title)}</b><br><small class="muted">${esc(a.detail || '')}</small>${a.note ? `<br><small>“${esc(a.note)}”</small>` : ''}`], ['Status', a => F.stBadge(a.status === 'approved' && a.used ? 'used' : a.status) + (a.decidedBy ? `<br><small class="muted">${esc(F.who ? F.who(a.decidedBy) : a.decidedBy)} ${esc(String(a.decidedAt || '').slice(0, 16).replace('T', ' '))}${a.decNote ? ' · ' + esc(a.decNote) : ''}</small>` : '')], ['', a => own && a.status === 'pending' ? `<button class="btn sm p" data-act="apDo" data-id="${a.id}|approved">Approve</button> <button class="btn sm d" data-act="apDo" data-id="${a.id}|rejected">Reject</button>` : '']], mine, { empty: 'No approval requests.', noStamp: true })}</div>`; }
    if (s.tab === 'alerts' && own) { const N = F.rows('sys_notify').filter(n => n.kind === 'security').sort((a, b) => b.at.localeCompare(a.at)).slice(0, 200);
      return h + `<div class="card">${F.table([['When', n => esc(String(n.at).slice(0, 16).replace('T', ' '))], ['Alert', n => `<b class="${n.level === 'err' ? 'bad' : ''}">${esc(n.title)}</b><br><small class="muted">${esc(n.body || '')}</small>`], ['', n => S.ownerPhone ? `<button class="btn sm" data-act="secWa" data-id="${n.id}">💬 WhatsApp</button>` : '']], N, { empty: 'No security alerts. ✅', noStamp: true })}${S.ownerPhone ? '' : '<p class="muted sm">Add the owner\'s phone in Settings to send alerts to WhatsApp.</p>'}</div>`; }
    if (s.tab === 'signins' && own) { const L = F.rows('sys_signins').sort((a, b) => b.at.localeCompare(a.at)), dev = Object.values(F.by(L, x => x.user + '|' + x.device)).map(xs => ({ u: xs[0].user, n: xs[0].devName, last: xs[0].at, first: xs[xs.length - 1].at, count: xs.length, me: xs[0].device === devId() }));
      return h + `<div class="card"><h3>Devices</h3>${F.table([['User', d => esc(F.who ? F.who(d.u) : d.u) + `<br><small class="muted">${esc(d.u)}</small>`], ['Device', d => esc(d.n) + (d.me ? ' ' + F.badge('this one', 'g') : '')], ['First seen', d => esc(String(d.first).slice(0, 16).replace('T', ' '))], ['Last seen', d => esc(String(d.last).slice(0, 16).replace('T', ' '))], ['Sign-ins', d => d.count, 'r']], dev, { noStamp: true })}</div><div class="card"><h3>Sign-in history</h3>${F.table([['When', x => esc(String(x.at).slice(0, 16).replace('T', ' '))], ['User', x => esc(F.who ? F.who(x.user) : x.user)], ['Role', x => esc(F.roleLabel(x.role))], ['Device', x => esc(x.devName)], ['Version', x => esc(x.ver || '')]], L.slice(0, 300), { noStamp: true })}</div>`; }
    if (s.tab === 'backup') { setTimeout(async () => { const el = F.$('rp_list'); if (!el) return; try { const L = await F.rpList(); el.innerHTML = L.length ? `<table class="tbl"><tr><th>When</th><th>Kind</th><th class="r">Records</th><th class="r">Size</th><th></th></tr>${L.map(p => `<tr><td>${esc(new Date(p.at).toLocaleString('en-GB'))}</td><td>${esc(p.label)}</td><td class="r">${p.recs}</td><td class="r">${(p.size / 1048576).toFixed(2)} MB</td><td class="r"><button class="btn sm" data-act="rpDown" data-id="${p.id}">⬇ Download</button>${own ? ` <button class="btn sm d" data-act="rpRestore" data-id="${p.id}">Restore</button>` : ''}</td></tr>`).join('')}</table>` : '<p class="muted">No restore points on this computer yet.</p>'; } catch (e) { el.textContent = e.message; } }, 30);
      const lb = localStorage.getItem('cordo_lastbk_' + F.fid), ld = localStorage.getItem('cordo_lastdrive_' + F.fid);
      return h + `<div class="cols"><div class="card"><h3>Restore points (this computer)</h3><p class="sm muted">A full copy of the books is kept on this computer once a day automatically (last 7 days) and before every risky action (restore, erase, year-end, clearing openings, importing). The owner can put the books back exactly to any point.</p><button class="btn p" data-act="rpNow">Make a restore point now</button></div>
        <div class="card"><h3>Backups</h3><p class="sm">Last backup file: <b>${lb ? new Date(lb).toLocaleString('en-GB') : 'never on this computer'}</b><br>Last Google Drive backup: <b>${ld ? new Date(ld).toLocaleString('en-GB') : 'never'}</b></p><button class="btn" data-act="backup">⬇ Download backup file</button> <button class="btn" data-act="driveBackup">☁ Back up to Google Drive (private)</button><p class="sm muted">Google Drive uses the connection set in Pictures & Google Drive; backup files are never shared.</p></div></div><div class="card" id="rp_list">Loading…</div>`; }
    if (s.tab === 'pin') { const has = !!pinHash();
      return h + `<div class="card" style="max-width:520px"><h3>${has ? 'Change' : 'Set'} your PIN</h3><p class="sm muted">The screen locks after ${S.idleMin || '—'} minutes without activity. Unlock with this PIN (4–8 digits). 5 wrong tries sign you out. Only a coded form of the PIN is stored.</p>${has ? F.fld('Current PIN', F.inp('pin_o', '', { type: 'password' })) : ''}${F.fld('New PIN', F.inp('pin_a', '', { type: 'password' }))}${F.fld('New PIN again', F.inp('pin_b', '', { type: 'password' }))}<div class="pa"><button class="btn p" data-act="pinSet">Save PIN</button> <button class="btn" data-act="secLock">Lock the screen now</button></div></div>`; }
    if (s.tab === 'set' && own) { const A = S.ap, n = (id, v, ph) => F.inp(id, v || '', { type: 'number', ph }), c = (id, v, l) => `<label class="sm" style="display:block;margin:4px 0"><input type="checkbox" id="${id}" ${v ? 'checked' : ''}> ${l}</label>`;
      return h + `<div class="cols"><div class="card"><h3>Wrong-entry guards</h3>${F.fld('Allow entries up to … days in the future', n('se_fut', S.futureDays))}${F.fld('Entries older than … days need a reason (0 = off)', n('se_back', S.backDays))}${c('se_unu', S.unusual, 'Warn about unusual prices and amounts')}${c('se_dup', S.dupCheck, 'Warn about double entries')}${c('se_neg', S.noNegCash, 'Cash in hand can never go below zero')}${c('se_cr', S.cancelReason, 'Cancelling needs a reason')}${c('se_ct', S.cancelToday, 'Staff can cancel only today\'s entries (older → owner approval)')}</div>
        <div class="card"><h3>Owner approval for staff (0 = off)</h3>${F.fld('Money paid out from Rs', n('ap_pay', A.pay ? A.pay / 100 : '', 'e.g. 100000'))}${F.fld('Discount from %', n('ap_disc', A.disc, 'e.g. 10'))}${F.fld('Stock adjustment from Rs', n('ap_stock', A.stock ? A.stock / 100 : '', 'e.g. 25000'))}${F.fld('Sales return from Rs', n('ap_ret', A.ret ? A.ret / 100 : '', 'e.g. 50000'))}${F.fld('Manual journal from Rs', n('ap_jr', A.journal ? A.journal / 100 : '', 'e.g. 100000'))}${c('ap_rate', A.rate, 'Changing an employee\'s pay rate')}</div>
        <div class="card"><h3>Sessions & alerts</h3>${F.fld('Lock the screen after … idle minutes (0 = off)', n('se_idle', S.idleMin))}${F.fld('Alert the owner for payments from Rs', n('se_alp', S.alertPay ? S.alertPay / 100 : '', 'e.g. 100000'))}${F.fld('Owner\'s WhatsApp number', F.inp('se_ph', S.ownerPhone, { ph: '077 123 4567' }))}<div class="pa"><button class="btn p" data-act="secSave">Save settings</button></div></div></div>`; }
    if (s.tab === 'appcheck' && own) return h + `<div class="card" style="max-width:820px"><h3>Firebase App Check — only CORDO may use your database</h3><p>Without it, anyone who copies the website's keys could try to talk to your database with their own program (they would still need a sign-in that you allowed, and the security rules still apply). App Check adds a second lock: the database answers only requests that come from your real CORDO website.</p><ol class="sm"><li>Open <b>console.cloud.google.com/security/recaptcha</b> (same Google account) → <b>Create key</b> → type <i>Website</i>, domain <b>asifabooasif.github.io</b> (and <i>localhost</i> for testing), <b>score-based (v3)</b>. Copy the <b>site key</b>.</li><li>Firebase console → project <b>cordo-factory</b> → <b>App Check</b> → Apps → your web app → <b>reCAPTCHA v3</b> → paste the <b>secret key</b> shown on the reCAPTCHA page → Save.</li><li>Send me the <b>site key</b> (or put it in <code>js/core/main.js</code> → <code>appCheckKey: '…'</code>) and upload that file.</li><li>Use CORDO for a few days; in Firebase → App Check → Firestore you will see "verified requests". Then press <b>Enforce</b>.</li></ol><p class="sm">Status here: <b>${(typeof firebase !== 'undefined' && firebase.appCheck) ? 'App Check is switched on in this version' : 'not set up yet'}</b>.</p><p class="sm muted">The desktop app also loads the website, so it is covered by the same key.</p></div>`;
    /* overview */
    const pend = AP.filter(a => a.status === 'pending').length, on = (b, t, d) => `<div class="lrow ${b ? 'ok' : 'warn'}"><span class="lic">${b ? '✅' : '⚠️'}</span><div><b>${t}</b><small>${d}</small></div></div>`;
    return h + (own && pend ? `<div class="note w">🔐 <b>${pend} approval request${pend > 1 ? 's' : ''} waiting</b> — <a href="#" data-act="tab" data-id="security|appr">open</a></div>` : '')
      + `<div class="card launch">${[on(true, 'Every save is checked', 'Dates, unusual amounts, double entries, cash, cancellations, approvals and roles are checked in the data layer — no screen can skip them.'),
        on(S.backDays > 0, 'Backdated entries need a reason', S.backDays > 0 ? 'Older than ' + S.backDays + ' days · future limit ' + S.futureDays + ' days · nothing before the opening date' : 'Off'),
        on(S.unusual && S.dupCheck, 'Unusual amounts & double entries', (S.unusual ? 'warn on' : 'off') + ' · ' + (S.dupCheck ? 'double-entry check on' : 'double-entry check off')),
        on(S.noNegCash, 'Cash in hand never below zero', S.noNegCash ? 'On (owner can override with a reason)' : 'Off'),
        on(S.cancelReason, 'Cancelling needs a reason', S.cancelToday ? 'Staff: today\'s entries only, older → owner approval' : 'Staff may cancel older entries'),
        on(Object.entries(S.ap).some(([k, v]) => v), 'Owner approvals', Object.entries(S.ap).filter(([k, v]) => v).map(([k, v]) => ({ pay: 'payments from ' + m(v), disc: 'discount from ' + v + '%', stock: 'stock adjustments from ' + m(v), ret: 'returns from ' + m(v), journal: 'journals from ' + m(v), rate: 'pay-rate changes' })[k]).join(' · ') || 'No limits set yet — set them in Settings'),
        on(true, 'Roles', 'Owner · Accountant · Sales · Storekeeper · Production supervisor · Payroll clerk · View only — set per person in Users & Access'),
        on(S.idleMin > 0, 'Auto-lock', S.idleMin > 0 ? 'After ' + S.idleMin + ' idle minutes' + (pinHash() ? ' · your PIN is set' : ' · set your PIN in "My PIN"') : 'Off'),
        on(true, 'Sign-ins & devices recorded', F.rows('sys_signins').length + ' sign-ins · new devices are reported to the owner'),
        on(!!S.ownerPhone, 'Owner alerts', 'In the bell 🔔' + (S.ownerPhone ? ' and to WhatsApp ' + esc(S.ownerPhone) : ' — add a WhatsApp number in Settings')),
        on(F.mode === 'cloud', 'Append-only audit trail', F.mode === 'cloud' ? 'Audit, sign-ins and approvals cannot be edited or deleted on the server; "entered by" is checked against the signed-in user' : 'Applies to the cloud version'),
        on(true, 'Restore points', 'Daily on this computer + before risky actions · owner can restore exactly'),
        on(typeof firebase !== 'undefined' && !!firebase.appCheck, 'App Check', 'See the App Check tab')].join('')}</div>`; } });
  F.act.secLock = () => { lock(); };
  F.act.secSave = () => { const num = (id, k) => Math.max(0, +(F.val(id) || 0)), rs = id => Math.round(num(id) * 100);
    const rec = Object.assign(F.clone(F.get('sys_settings', 'security') || { id: 'security' }), { futureDays: num('se_fut'), backDays: num('se_back'), unusual: F.chk('se_unu'), dupCheck: F.chk('se_dup'), noNegCash: F.chk('se_neg'), cancelReason: F.chk('se_cr'), cancelToday: F.chk('se_ct'), idleMin: num('se_idle'), alertPay: rs('se_alp'), ownerPhone: F.val('se_ph'), ap: { pay: rs('ap_pay'), disc: num('ap_disc'), stock: rs('ap_stock'), ret: rs('ap_ret'), journal: rs('ap_jr'), rate: F.chk('ap_rate') } });
    F.run('secset', t => { t.put('sys_settings', rec); t.audit('settings', 'sys_settings', 'security', 'security settings changed'); }, 'Security settings saved').then(() => F.render()); };
  F.act.apDo = v => { const [id, st] = v.split('|'), a = F.get('sys_approvals', id); if (!a || !owner()) return; const note = st === 'rejected' ? (prompt('Reason for rejecting (shown to ' + (F.who ? F.who(a.by) : a.by) + ')') || '') : '';
    F.S._secSkip = true; F.db.commit([{ col: 'sys_approvals', rec: Object.assign(F.clone(a), { status: st, decidedBy: F.user, decidedAt: new Date().toISOString(), decNote: note }) }, auditOp('approval', a.title, st + (note ? ' — ' + note : '')), { col: 'sys_notify', rec: { id: F.uid(), at: new Date().toISOString(), kind: 'security', title: (st === 'approved' ? '✅ Approved: ' : '❌ Rejected: ') + a.title, body: st === 'approved' ? 'Press Save again on that entry.' : note, route: 'security', level: st === 'approved' ? 'info' : 'warn', by: F.user, to: a.by } }]).then(() => { F.toast(st === 'approved' ? 'Approved' : 'Rejected', 'ok'); F.render(); }).catch(e => F.toast(e.message, 'err')).finally(() => { F.S._secSkip = false; }); };
  F.act.secWa = id => { const n = F.get('sys_notify', id), S = F.sec(); if (n && F.wa) F.wa(S.ownerPhone, `🛡 CORDO · ${(F.factory || {}).name || ''}\n${n.title}\n${n.body || ''}\n${String(n.at).slice(0, 16).replace('T', ' ')}`); };
  /* sales staff: no cost or profit in the document viewer */
  const dv = F.act.docFile; if (dv) F.act.docFile = key => { dv(key); if (F.canSeeCost()) return; document.querySelectorAll('.dvbody th, .kpis .kpi').forEach(x => { if (/cost|margin|gross profit/i.test(x.innerText)) { if (x.tagName === 'TH') { const i = [...x.parentNode.children].indexOf(x); x.closest('table').querySelectorAll('tr').forEach(tr => { if (tr.children[i]) tr.children[i].style.display = 'none'; }); } else x.style.display = 'none'; } }); };
})(window.F);
