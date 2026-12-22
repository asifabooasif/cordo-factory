/* ============================================================================
   🧠 ACCOUNTING BRAIN — finds problems in the books, explains them in plain
   words, and fixes the ones that can be fixed safely — only with permission.
   ---------------------------------------------------------------------------
   · Scans everything: every Books Check rule, plus its own checks on document
     numbers (duplicates, gaps, order, counters), ledger entries left without
     their document, cancelled documents still in the ledger, possible double
     entries, cash that went below zero on past days, dates before the opening
     date or far in the future, duplicate customers / suppliers, unused advances,
     stale drafts, cancelled clutter, opening balances, backups…
   · Each problem: what it is, why it matters, the documents involved, and —
     when it can be fixed safely — a "Fix" button. The fix shows exactly what
     will change and waits for "Allow". A restore point is made first, the
     change goes to the Audit Trail, and the Brain checks again to prove it.
   · Watches in the background: a few seconds after every save it scans again
     and tells you when something new goes wrong.
   ============================================================================ */
(F => {
  const esc = F.esc, m = F.m, canFix = () => ['owner', 'accountant'].includes(F.role);
  const DOCC = ['sal_quotes', 'sal_deliveries', 'sal_invoices', 'sal_receipts', 'sal_returns', 'pur_orders', 'pur_grns', 'pur_bills', 'pur_payments', 'pur_returns', 'bnk_vouchers', 'acc_journal', 'prd_jobs', 'prd_logs', 'prd_releases', 'prd_issues', 'pay_runs', 'inv_adjust', 'bnk_cashcounts'];
  const isCx = d => ['cancelled', 'void'].includes(d && d.status);
  const numOf = no => { const k = /^([A-Z]+)-(\d{5,})$/.exec(String(no || '')); return k ? [k[1], +k[2]] : null; };
  const byOld = (a, b) => String(a.createdAt || '').localeCompare(String(b.createdAt || '')) || String(a.id).localeCompare(String(b.id));
  const label = c => F.COLS[c] || c;
  const who = u => F.who ? F.who(u) : (u || '');
  const when = r => (r.createdAt ? String(r.createdAt).slice(0, 16).replace('T', ' ') : '');

  /* ---------- renumber one document together with everything that belongs to it ---------- */
  const tokRe = no => new RegExp('(^|[^A-Za-z0-9])' + no.replace(/-/g, '\\-') + '(?![0-9])', 'g');
  const swapJ = (o, a, b) => JSON.parse(JSON.stringify(o).replace(tokRe(a), (x, p) => p + b));
  F.renumberPlan = (col, rec, newNo) => {
    const old = rec.no, out = new Map(), put = (c, r) => out.set(c + '|' + r.id, { col: c, rec: r }), cur = (c, id) => (out.get(c + '|' + id) || {}).rec || F.get(c, id);
    put(col, Object.assign(F.clone(rec), { no: newNo, oldNo: old }));
    const own = new Set([rec.id]);
    F.rows('acc_journal').forEach(j => { if (j.id !== rec.id && (j.src || {}).id === rec.id) { own.add(j.id); put('acc_journal', swapJ(cur('acc_journal', j.id), old, newNo)); } });
    F.rows('acc_journal').forEach(j => { const s = (j.src || {}).id; if (j.id !== rec.id && s !== rec.id && own.has(s)) put('acc_journal', swapJ(cur('acc_journal', j.id), old, newNo)); });
    F.rows('inv_moves').forEach(x => { if ((x.src || {}).id === rec.id) put('inv_moves', swapJ(x, old, newNo)); });
    if (col === 'acc_journal' && (rec.src || {}).t === 'void') { const O = cur('acc_journal', rec.src.id); if (O && O.voidBy === old) put('acc_journal', Object.assign(F.clone(O), { voidBy: newNo })); }
    /* anything elsewhere that points at this document by its id: the number written beside that id follows */
    F.COLLIST.filter(c => !/^sys_/.test(c) && c !== 'inv_moves').forEach(c => F.rows(c).forEach(r0 => {
      if (r0.id === rec.id) return; let hit = false;
      const fix = o => { if (Array.isArray(o)) return o.map(fix); if (!o || typeof o !== 'object') return o; const ref = Object.values(o).includes(rec.id), n = {};
        Object.entries(o).forEach(([k, v]) => { if (ref && typeof v === 'string' && tokRe(old).test(v)) { n[k] = v.replace(tokRe(old), (x, p) => p + newNo); hit = true; } else n[k] = v && typeof v === 'object' ? fix(v) : v; }); return n; };
      const nr = fix(cur(c, r0.id)); if (hit) put(c, nr);
    }));
    return [...out.values()];
  };

  /* ---------- the scan ---------- */
  const AREA = { numbers: '🔢 Document numbers', susp: '🕵 Suspicious entries', ledger: '📒 Ledger', parties: '👥 Customers & suppliers', money: '🏦 Cash, bank & cheques', stock: '📦 Stock & jobs', payroll: '👷 Payroll & staff', data: '🗂 Data & safety' };
  const areaOf = t => /cheque|cash|bank|petty/i.test(t) ? 'money' : /customer|supplier|receivable|payable|advance|party/i.test(t) ? 'parties' : /stock|job|wip|production|grn|material|alloc/i.test(t) ? 'stock' : /salar|wage|staff|piece|payroll|loan/i.test(t) ? 'payroll' : /backup|code|number|cancelled/i.test(t) ? 'data' : 'ledger';
  const WHY = { money: 'Cash, bank and cheque figures are what you count and what the bank shows — if they disagree, a receipt or payment is missing or entered twice.', parties: 'Customer and supplier balances decide who you chase and whom you pay. A wrong balance means a wrong reminder or a wrong payment.', stock: 'Stock and job figures set the cost of every pair. A gap here makes profit and stock value wrong.', payroll: 'Staff balances must match what you owe each person — otherwise someone is paid twice or not at all.', ledger: 'The ledger is the base of every report — P&L, balance sheet and tax figures all come from it.', data: 'Keeps the system clean and safe — clear numbers, recent backups, no clutter.', numbers: 'Every document must have its own number, one after another, so nothing is missed or counted twice — auditors and customers rely on it.' };

  F.numberBook = () => {
    const by = {};
    DOCC.forEach(c => F.rows(c).forEach(r => { const k = numOf(r.no); if (!k) return; const g = by[k[0]] || (by[k[0]] = { p: k[0], cols: new Set(), list: [] }); g.cols.add(c); g.list.push({ c, r, n: k[1] }); }));
    const purged = new Set(); F.rows('sys_audit').filter(a => a.action === 'purge').forEach(a => (String(a.summary).match(/[A-Z]+-\d{5,}/g) || []).forEach(x => purged.add(x)));
    return Object.values(by).map(g => {
      const nums = g.list.map(x => x.n), max = Math.max(...nums), have = new Set(nums), cnt = {}; g.list.forEach(x => cnt[x.n] = (cnt[x.n] || 0) + 1);
      const dups = Object.entries(cnt).filter(([, v]) => v > 1).map(([k]) => +k);
      const gaps = []; for (let i = 1; i <= max && gaps.length < 5000; i++) if (!have.has(i)) gaps.push(i);
      const srt = g.list.filter(x => x.c !== 'acc_journal' && x.r.date).sort((a, b) => a.n - b.n); let inv = 0, ex = []; for (let i = 1; i < srt.length; i++) if (srt[i].r.date < srt[i - 1].r.date) { inv++; if (ex.length < 4) ex.push(srt[i].r.no + ' (' + F.fd(srt[i].r.date) + ') after ' + srt[i - 1].r.no + ' (' + F.fd(srt[i - 1].r.date) + ')'); }
      const ctr = (F.get('sys_counters', g.p) || {}).n || 0;
      return { p: g.p, kinds: [...g.cols].map(label).join(', '), count: g.list.length, max, next: g.p + '-' + String(Math.max(ctr, max) + 1).padStart(5, '0'), ctr, dups, gaps, purgedGaps: gaps.filter(n => purged.has(g.p + '-' + String(n).padStart(5, '0'))).length, inv, invEx: ex, list: g.list };
    }).sort((a, b) => a.p.localeCompare(b.p));
  };

  F.brainScan = () => {
    const issues = [], passed = [], add = x => issues.push(x), ok = t => passed.push(t), T0 = F.today();
    /* 1 · document numbers */
    const NB = F.numberBook();
    const dupGroups = []; NB.forEach(b => b.dups.forEach(n => { const rs = b.list.filter(x => x.n === n).sort((a, c) => byOld(a.r, c.r)); dupGroups.push({ p: b.p, n, keep: rs[0], later: rs.slice(1) }); }));
    if (dupGroups.length) add({ key: 'num-dup', sev: 'err', area: 'numbers', t: dupGroups.length + ' document number' + (dupGroups.length > 1 ? 's are' : ' is') + ' used twice',
      what: 'Two documents carry the same number — usually two computers saved at the same moment, or one was offline. Each document is still correct inside; only the number is shared.',
      why: WHY.numbers, list: dupGroups.map(g => `${g.p}-${String(g.n).padStart(5, '0')}: ` + [g.keep].concat(g.later).map(x => `${label(x.c)} ${F.fd(x.r.date || '')} by ${who(x.r.createdBy)} ${when(x.r)}`).join(' · ')),
      fix: { label: 'Give the newer one the next free number', changes: () => { const nx = {}; return dupGroups.flatMap(g => g.later.map(x => { const p = g.p; nx[p] = nx[p] || Math.max((F.get('sys_counters', p) || {}).n || 0, F.maxUsedNo ? F.maxUsedNo(p) : 0); nx[p]++; return `${label(x.c)} ${x.r.no} of ${F.fd(x.r.date || '')} (entered ${when(x.r)} by ${who(x.r.createdBy)}) → ${p}-${String(nx[p]).padStart(5, '0')} — its ledger and stock lines follow. The older one keeps ${x.r.no}.`; })).concat(['If the renumbered document was already printed or sent, give the customer / supplier the new number.']); },
        run: () => F.run('brn', t => { dupGroups.forEach(g => g.later.forEach(x => { const nn = t.no(g.p); F.renumberPlan(x.c, F.get(x.c, x.r.id), nn).forEach(o => t.put(o.col, o.rec)); t.audit('renumber', x.c, nn, x.r.no + ' was used twice → ' + nn); })); }, 'Numbers fixed') } });
    else ok('Every document number is used once');
    const behind = NB.filter(b => b.ctr && b.ctr < b.max);
    if (behind.length) add({ key: 'num-ctr', sev: 'warn', area: 'numbers', t: 'The number counter is behind for ' + behind.map(b => b.p).join(', '),
      what: 'The saved counter is lower than the highest number already used (records came from a backup, an import or another computer). New numbers are still safe — the system skips used ones — but the counter should match.',
      why: WHY.numbers, list: behind.map(b => `${b.p}: counter ${b.ctr}, highest used ${b.max}`),
      fix: { label: 'Set the counters to the highest number used', changes: () => behind.map(b => `${b.p} counter ${b.ctr} → ${b.max} (next: ${b.p}-${String(b.max + 1).padStart(5, '0')})`), run: () => F.run('brc', t => { behind.forEach(b => t.put('sys_counters', Object.assign(F.clone(F.get('sys_counters', b.p) || {}), { id: b.p, n: b.max }))); t.audit('settings', 'sys_counters', behind.map(b => b.p).join(','), 'counters set to the highest number used'); }, 'Counters set') } });
    else ok('Number counters are up to date');
    const gp = NB.filter(b => b.p !== 'JV' && b.gaps.length);
    if (gp.length) add({ key: 'num-gap', sev: 'info', area: 'numbers', t: 'Missing numbers in ' + gp.map(b => b.p + ' (' + b.gaps.length + ')').join(', '),
      what: 'Some numbers in the sequence are not used. Normal reasons: cancelled documents that were deleted by the owner (Clean up cancelled), records brought from the old system, or a number moved forward because another computer had just used it. Nothing is lost — every money and stock movement is in the ledger.',
      why: 'Auditors may ask about gaps — this list is the answer.', list: gp.map(b => `${b.p}: ${b.gaps.slice(0, 12).map(n => b.p + '-' + String(n).padStart(5, '0')).join(', ')}${b.gaps.length > 12 ? ' …' : ''}${b.purgedGaps ? ` — ${b.purgedGaps} deleted by Clean up cancelled (see Audit Trail)` : ''}`) });
    const ord = NB.filter(b => b.inv);
    if (ord.length) add({ key: 'num-ord', sev: 'info', area: 'numbers', t: 'Some documents are numbered out of date order',
      what: 'A later number has an earlier date — an entry was made after the day it belongs to (back-dated). Allowed, and each one older than the back-date limit carries its reason.', why: 'Good to know when you read the books in number order.', list: ord.flatMap(b => b.invEx) });
    /* 2 · ledger entries without their document / of cancelled documents */
    const DOC = { invoice: 'sal_invoices', receipt: 'sal_receipts', bill: 'pur_bills', payment: 'pur_payments', voucher: 'bnk_vouchers', sreturn: 'sal_returns', preturn: 'pur_returns', delivery: 'sal_deliveries', grn: 'pur_grns' };
    const orph = F.rows('acc_journal').filter(j => !j.void && DOC[(j.src || {}).t] && j.src.id && (!F.get(DOC[j.src.t], j.src.id) || isCx(F.get(DOC[j.src.t], j.src.id))));
    if (orph.length) add({ key: 'je-orph', sev: 'err', area: 'ledger', t: orph.length + ' ledger entr' + (orph.length > 1 ? 'ies are' : 'y is') + ' still live for a document that is gone or cancelled',
      what: 'The document was deleted or cancelled, but its ledger entry still counts in the balances — so a customer, supplier, cash or stock figure includes something that no longer exists.',
      why: WHY.ledger, list: orph.map(j => `${j.no} ${F.fd(j.date)} — ${j.narr || ''} (${F.m(j.total || 0)}) · document ${j.src.no || j.src.id} ${F.get(DOC[j.src.t], j.src.id) ? 'is cancelled' : 'no longer exists'}`),
      fix: { label: 'Reverse these ledger entries', changes: () => orph.map(j => `Post the exact opposite of ${j.no} (${F.m(j.total || 0)}) on ${F.fd(j.date)} — the balances go back to what they would be without that document`), run: () => F.run('bro', t => { orph.forEach(j => t.voidJe(j.id, 'Accounting Brain: its document is gone or cancelled')); t.audit('brain-fix', 'acc_journal', orph.map(j => j.no).join(','), 'reversed ledger entries of missing / cancelled documents'); }, 'Entries reversed') } });
    else ok('No ledger entry left behind by a deleted or cancelled document');
    /* 3 · possible double entries still live */
    const DE = [['sal_invoices', d => d.total], ['sal_receipts', d => d.amount], ['pur_bills', d => d.total], ['pur_payments', d => d.amount], ['bnk_vouchers', d => d.total]], dbl = [];
    DE.forEach(([c, f]) => { const g = {}; F.live(c).filter(d => !d.opening && !d.notDup).forEach(d => { const k = (d.party || d.payee || '') + '|' + f(d) + '|' + d.date; if (f(d)) (g[k] = g[k] || []).push(d); }); Object.values(g).filter(x => x.length > 1).forEach(x => dbl.push({ c, x })); });
    const CXA = { sal_invoices: 'invCancel', sal_receipts: 'rcCancel', pur_bills: 'billCancel', pur_payments: 'payCancel', bnk_vouchers: 'vCancel' }, GO = { sal_invoices: 'invoices', sal_receipts: 'receipts', pur_bills: 'bills', pur_payments: 'payments', bnk_vouchers: 'vouchers' };
    const amtOf = (c, r) => (c.includes('receipt') || c.includes('payment') ? r.amount : r.total);
    dbl.forEach(d => { const rs = d.x.slice().sort(byOld), keep = rs[0], later = rs.slice(1), nm = F.pname(keep.party) || keep.payee || '';
      add({ key: 'dbl-' + keep.id, sev: 'warn', area: 'parties', t: 'Possible double entry: ' + rs.map(r => r.no).join(' = ') + ' (' + nm + ' ' + F.m(amtOf(d.c, keep)) + ')',
        what: 'Same ' + (label(d.c) || '').toLowerCase() + ', same customer / supplier / payee, same amount, same date — all live. If it really happened twice, leave it. If not, cancel the copy: its ledger entry is reversed and it stays in the Audit Trail.', why: WHY.parties,
        okDup: d.c + ':' + rs.map(r => r.id).join(','), list: rs.map(r => `${r.no} · ${F.fd(r.date)} · ${nm} · ${F.m(amtOf(d.c, r))} · entered ${when(r)} by ${who(r.createdBy)}${r.narr || r.note ? ' — ' + (r.narr || r.note) : ''}`), go: GO[d.c],
        fix: CXA[d.c] && F.act[CXA[d.c]] ? { label: 'Cancel ' + later.map(r => r.no).join(', ') + ' (keep ' + keep.no + ')', changes: () => later.map(r => `Cancel ${r.no} — ${F.m(amtOf(d.c, r))} reversed in the ledger · ${keep.no} stays`),
          run: async () => { const a0 = F.ask; F.ask = () => true; try { for (const r of later) { await F.act[CXA[d.c]](r.id); for (let k = 0; k < 40 && !isCx(F.get(d.c, r.id)); k++) await new Promise(z => setTimeout(z, 100)); if (!isCx(F.get(d.c, r.id))) throw new Error(r.no + ' could not be cancelled — open it and cancel by hand'); } } finally { F.ask = a0; } } } : null }); });
    if (!dbl.length) ok('No double entries');
    /* 4 · dates */
    const od = F.setting && F.setting('openingDate'), MAN = new Set(['invoice', 'receipt', 'bill', 'payment', 'voucher', 'delivery', 'grn', 'sreturn', 'preturn', 'adjust', 'journal', 'issue', 'piece', 'paypay', 'advance', 'petty']);
    const early = od ? F.rows('acc_journal').filter(j => !j.void && MAN.has((j.src || {}).t) && j.date < od) : [], fut = F.rows('acc_journal').filter(j => !j.void && MAN.has((j.src || {}).t) && j.date > F.addDays(T0, 3));
    if (early.length) add({ key: 'dt-early', sev: 'err', area: 'ledger', t: early.length + ' entr' + (early.length > 1 ? 'ies are' : 'y is') + ' dated before the books start (' + F.fd(od) + ')', what: 'Anything before the opening date belongs in the opening balances, not as a transaction — otherwise it is counted twice.', why: WHY.ledger, list: early.slice(0, 10).map(j => `${j.no} ${F.fd(j.date)} — ${j.narr || ''}`) }); else ok('Nothing dated before the opening date');
    if (fut.length) add({ key: 'dt-fut', sev: 'warn', area: 'ledger', t: fut.length + ' entr' + (fut.length > 1 ? 'ies are' : 'y is') + ' dated in the future', what: 'A wrong year or month is the usual cause (e.g. 2027 instead of 2026). Future entries change today\'s balances only when their day comes.', why: WHY.ledger, list: fut.slice(0, 10).map(j => `${j.no} ${F.fd(j.date)} — ${j.narr || ''}`) }); else ok('Nothing dated in the future');
    /* 5 · cash that went below zero on a past day */
    const negDays = []; F.cashBank().filter(a => a.kind === 'cash').forEach(a => { const by = {}; F.ledger({ a: a.code }).forEach(l => by[l.date] = (by[l.date] || 0) + l.dr - l.cr); let r = 0; Object.keys(by).sort().forEach(d => { r += by[d]; if (r < 0) negDays.push(`${a.code} ${a.name}: ${F.fd(d)} closed at ${F.m(r)}`); }); });
    if (negDays.length) add({ key: 'cash-neg', sev: 'warn', area: 'money', t: 'Cash in hand went below zero on ' + negDays.length + ' day' + (negDays.length > 1 ? 's' : ''), what: 'Real cash can never be below zero — money that came in was not entered (or entered later than it was spent).', why: WHY.money, list: negDays.slice(0, 10), go: 'cashbank' }); else ok('Cash in hand never went below zero');
    /* 6 · customers / suppliers */
    const nk = s => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, ''), pg = {}, ph = {};
    F.rows('mst_parties').forEach(p => { const k = nk(p.name); if (k) (pg[k] = pg[k] || []).push(p); const d = String(p.phone || '').replace(/\D/g, '').slice(-9); if (d.length === 9) (ph[d] = ph[d] || []).push(p); });
    const dp = Object.values(pg).filter(x => x.length > 1).concat(Object.values(ph).filter(x => x.length > 1 && new Set(x.map(p => nk(p.name))).size > 1));
    if (dp.length) add({ key: 'party-dup', sev: 'warn', area: 'parties', t: dp.length + ' customer / supplier may be entered twice', what: 'Same name, or the same phone number on different names. Their balances are split across two accounts, so reminders and statements show only part.', why: WHY.parties, list: dp.map(x => x.map(p => `${p.name} (${p.code || ''}, ${p.type}) owes ${F.m(F.custBal(p.id))}`).join(' · ')), go: 'customers' }); else ok('No customer or supplier entered twice');
    const adv = F.rows('mst_parties').filter(p => -F.drBal({ p: p.id, a: '2400' }) > 0 && F.openInvoices(p.id).some(i => i.due > 0));
    if (adv.length) add({ key: 'adv', sev: 'warn', area: 'parties', t: adv.length + ' customer' + (adv.length > 1 ? 's have' : ' has') + ' an unused advance and open invoices', what: 'Money the customer paid ahead is still waiting while their invoices show as unpaid. Use it in their next receipt ("From advance") so the invoices close.', why: WHY.parties, list: adv.map(p => `${p.name}: advance ${F.m(-F.drBal({ p: p.id, a: '2400' }))}, open invoices ${F.m(F.sum(F.openInvoices(p.id), i => i.due))}`), go: 'party' }); else ok('No unused customer advance');
    const noPh = F.rows('mst_parties').filter(p => p.type !== 'supplier' && !p.phone && F.custBal(p.id) > 0);
    if (noPh.length) add({ key: 'nophone', sev: 'info', area: 'parties', t: noPh.length + ' customer' + (noPh.length > 1 ? 's who owe' : ' who owes') + ' you ha' + (noPh.length > 1 ? 've' : 's') + ' no phone number', what: 'Without a phone number the WhatsApp reminder cannot be sent.', why: 'Faster collections.', list: noPh.map(p => `${p.name} owes ${F.m(F.custBal(p.id))}`), go: 'customers' });
    /* 7 · housekeeping */
    const drafts = DOCC.flatMap(c => F.rows(c).filter(d => d.status === 'draft' && (d.date || String(d.createdAt || '').slice(0, 10)) < F.addDays(T0, -7)).map(d => label(c) + ' ' + (d.no || '') + ' ' + F.fd(d.date || '')));
    if (drafts.length) add({ key: 'drafts', sev: 'info', area: 'data', t: drafts.length + ' draft' + (drafts.length > 1 ? 's are' : ' is') + ' older than a week', what: 'Drafts are not in the books. Post them or remove them.', why: WHY.data, list: drafts.slice(0, 10) });
    const cx = DOCC.filter(c => c !== 'acc_journal').reduce((s, c) => s + F.rows(c).filter(isCx).length, 0);
    if (cx > 20) add({ key: 'cx', sev: 'info', area: 'data', t: cx + ' cancelled documents in the books', what: 'They are hidden from the lists but still kept. The owner can delete them for good — balances never change.', why: WHY.data, go: 'cleanup' });
    /* 8 · every Books Check rule */
    try { (F.checks ? F.checks('2000-01-01', T0) : []).forEach(c => {
      if (/Codes and document numbers are unique/.test(c.t)) { const d = F.dupCodes ? F.dupCodes().filter(x => x.fixable) : []; if (d.length) add({ key: 'codes', sev: 'warn', area: 'data', t: 'Some employee / customer / supplier codes are used twice', what: c.d, why: 'Codes appear on payslips, statements and labels — two people with one code get mixed up.', fix: { label: 'Give the newer ones the next free code', changes: () => d.flatMap(x => x.recs.slice(1).map(r => `${x.label}: ${r.name || ''} ${r.code} → next free code (the older one keeps ${r.code})`)), run: () => F.fixDupCodes(true) } }); else ok('Codes are unique'); return; }
      if (c.ok) { ok(c.t); return; }
      const it = { key: 'bc-' + c.t, sev: c.warn ? 'warn' : 'err', area: areaOf(c.t), t: c.t, what: c.d || '', why: WHY[areaOf(c.t)], go: c.go };
      if (c.fix === 'booksFix') it.fix = { label: 'Re-post the opening balances cleanly', changes: () => ['Opening customer & supplier balances are posted again from the lines on the Opening Balances screen.', 'Old opening entries are reversed; opening invoices / bills that have receipts or payments stay as they are.'], run: async () => { const a0 = F.ask; F.ask = () => true; try { await F.act.booksFix(); } finally { F.ask = a0; } } };
      if (/Opening balance equity cleared/.test(c.t)) { const b = -F.drBal({ a: '3200' }); it.sev = 'warn'; it.what = '3200 Opening balance equity holds ' + F.m(b) + '. When all opening balances are in, this belongs to the owner\'s capital (3000).'; if (b) it.fix = { label: 'Move it to capital', changes: () => [`Post ${F.m(Math.abs(b))} from 3200 Opening balance equity to 3000 Owner capital, dated ${F.fd(F.setting('openingDate') || T0)}.`, 'Do this only when every opening balance is entered.'], run: () => F.run('obc', t => { t.post({ date: F.setting('openingDate') || T0, narr: 'Opening balance equity transferred to capital', src: { t: 'opening', no: 'OB-CAP' }, lines: b > 0 ? [{ a: '3200', dr: b }, { a: '3000', cr: b }] : [{ a: '3000', dr: -b }, { a: '3200', cr: -b }] }); }, 'Moved to capital') }; }
      add(it);
    }); } catch (e) { console.warn('brain checks', e); }
    const ord2 = { err: 0, warn: 1, info: 2 }; issues.sort((a, b) => ord2[a.sev] - ord2[b.sev]);
    F.S._brain = issues; F.S._brainN = issues.filter(x => x.sev !== 'info').length;
    return { issues, passed };
  };

  /* ---------- fixing, always with permission ---------- */
  const find = key => ((F.S._brain || []).find(x => x.key === key)) || F.brainScan().issues.find(x => x.key === key);
  const log = (what, res) => F.db.commit([{ col: 'sys_audit', rec: { id: F.uid(), at: new Date().toISOString(), user: F.user || '', action: 'brain-fix', col: '', ref: '', summary: (what + ' — ' + res).slice(0, 400) } }]).catch(() => { });
  F.act.brainFix = key => { const it = find(key); if (!it || !it.fix) return F.toast('Nothing to fix here — scan again', 'err'); if (!canFix()) return F.toast('Only the owner or the accountant can let the Brain fix this — ask them', 'err');
    let ch = []; try { ch = it.fix.changes(); } catch (e) { ch = [it.fix.label]; }
    F.modal('🧠 May I fix this?', `<p><b>${esc(it.t)}</b></p><p class="muted">${esc(it.what)}</p><h4>Exactly what will change</h4><ul class="sm">${ch.map(c => `<li>${esc(c)}</li>`).join('')}</ul><div class="note sm">Before fixing, a restore point of the whole books is saved on this computer. The change is written to the Audit Trail. Afterwards the Brain checks again and tells you whether it is solved.</div>`, `<button class="btn" data-act="close">Not now</button><button class="btn p" data-act="brainFixGo" data-id="${esc(key)}">✅ Allow & fix</button>`); };
  const doFix = async it => { if (F.rpCreate) { try { await F.rpCreate('Before Accounting Brain fix: ' + it.t); } catch (e) { } } F.S._noPreview = true; try { await it.fix.run(); } finally { F.S._noPreview = false; } await new Promise(r => setTimeout(r, 150)); };
  F.act.brainFixGo = async key => { F.close && F.close(); const it = find(key); if (!it || !it.fix) return;
    try { await doFix(it); } catch (e) { F.toast('Not fixed: ' + e.message, 'err'); log(it.t, 'failed: ' + e.message); return; }
    const still = F.brainScan().issues.find(x => x.key === key);
    if (still) { F.toast('Changed — but the Brain still finds: ' + still.t, 'err'); log(it.t, 'changed, still found'); } else { F.toast('✅ Fixed and checked again — all good', 'ok'); log(it.t, 'fixed and verified'); }
    F.render(); };
  F.act.brainFixAll = () => { const L = F.brainScan().issues.filter(x => x.fix && x.sev !== 'info'); if (!L.length) return F.toast('Nothing that can be fixed automatically', 'ok'); if (!canFix()) return F.toast('Only the owner or the accountant can let the Brain fix things', 'err');
    F.modal('🧠 May I fix these ' + L.length + '?', L.map(it => { let ch = []; try { ch = it.fix.changes(); } catch (e) { } return `<p><b>${esc(it.t)}</b></p><ul class="sm">${ch.map(c => `<li>${esc(c)}</li>`).join('')}</ul>`; }).join('') + '<div class="note sm">One restore point is saved first. Each fix goes to the Audit Trail, and the Brain checks again after each one.</div>', `<button class="btn" data-act="close">Not now</button><button class="btn p" data-act="brainFixAllGo">✅ Allow & fix all</button>`); };
  F.act.brainFixAllGo = async () => { F.close && F.close(); const L = F.brainScan().issues.filter(x => x.fix && x.sev !== 'info'); let ok = 0, bad = 0;
    if (F.rpCreate) { try { await F.rpCreate('Before Accounting Brain fixes'); } catch (e) { } }
    for (const it0 of L) { const it = F.brainScan().issues.find(x => x.key === it0.key); if (!it || !it.fix) { ok++; continue; } F.S._noPreview = true; try { await it.fix.run(); await new Promise(r => setTimeout(r, 150)); if (F.brainScan().issues.some(x => x.key === it.key)) { bad++; log(it.t, 'changed, still found'); } else { ok++; log(it.t, 'fixed and verified'); } } catch (e) { bad++; log(it.t, 'failed: ' + e.message); } finally { F.S._noPreview = false; } }
    F.toast(bad ? `${ok} fixed · ${bad} still need attention` : `✅ All ${ok} fixed and checked again`, bad ? 'err' : 'ok'); F.render(); };

  /* ---------- the screen ---------- */
  const SEV = { err: ['❌', 'Problem'], warn: ['⚠️', 'Needs attention'], info: ['💡', 'Good to know'] };
  F.route('brain', { title: 'Accounting Brain', render() {
    const s = F.st('brain', { area: '' }), R = F.brainScan(), I = R.issues, total = I.length + R.passed.length, score = total ? Math.round(R.passed.length * 100 / total) : 100;
    const nE = I.filter(x => x.sev === 'err').length, nW = I.filter(x => x.sev === 'warn').length, nI = I.filter(x => x.sev === 'info').length, nF = I.filter(x => x.fix && x.sev !== 'info').length;
    const show = I.filter(x => !s.area || x.area === s.area);
    let h = F.head('🧠 Accounting Brain', `<button class="btn" data-act="go" data-id="brain">↻ Scan again</button>${nF && canFix() ? `<button class="btn p" data-act="brainFixAll">🔧 Fix ${nF} safely…</button>` : ''}`, 'Checks the whole books — every ledger, customer, supplier, cash & bank account, cheque, stock line, job, staff balance and document number — explains what is wrong in plain words, and fixes what can be fixed safely, only when you allow it.')
      + `<div class="kpis">${F.kpi('Health', score + '%', R.passed.length + ' of ' + total + ' checks pass', score >= 95 ? 'ok' : score >= 80 ? '' : 'err')}${F.kpi('Problems', nE, 'fix these first', nE ? 'err' : 'ok')}${F.kpi('Needs attention', nW, '', nW ? 'w' : 'ok')}${F.kpi('Good to know', nI, '')}${F.kpi('Can fix for you', nF, canFix() ? 'with your permission' : 'owner / accountant')}</div>`
      + `<div class="pbar">${[['', 'All']].concat(Object.entries(AREA)).map(([k, l]) => { const n = I.filter(x => !k || x.area === k).length; return `<button class="btn sm ${s.area === k ? 'p' : ''}" data-act="brainArea" data-id="${k}">${l}${n ? ' · ' + n : ''}</button>`; }).join('')}</div>`;
    if (!show.length) h += `<div class="card"><h3>✅ ${s.area ? AREA[s.area] + ' — nothing wrong' : 'Everything checks out'}</h3><p class="muted">The Brain scans again by itself a few seconds after every save.</p></div>`;
    show.forEach(it => { h += `<div class="card brain ${it.sev}"><div style="display:flex;gap:10px;align-items:flex-start"><div style="font-size:22px">${SEV[it.sev][0]}</div><div style="flex:1"><div class="sm muted">${SEV[it.sev][1]} · ${AREA[it.area] || ''}</div><h3 style="margin:2px 0 6px">${esc(it.t)}</h3>${it.what ? `<p>${esc(it.what)}</p>` : ''}${it.why ? `<p class="sm muted"><b>Why it matters:</b> ${esc(it.why)}</p>` : ''}${(it.list || []).length ? `<details ${it.list.length <= 4 ? 'open' : ''}><summary class="sm">${it.list.length} item${it.list.length > 1 ? 's' : ''}</summary><ul class="sm">${it.list.slice(0, 40).map(x => `<li>${esc(x)}</li>`).join('')}${it.list.length > 40 ? '<li>…</li>' : ''}</ul></details>` : ''}</div><div class="pa" style="flex-direction:column;align-items:flex-end">${it.fix ? `<button class="btn ${canFix() ? 'p' : ''}" data-act="brainFix" data-id="${esc(it.key)}">🔧 ${esc(it.fix.label)}</button>` : ''}${it.okDup && canFix() ? `<button class="btn sm" data-act="brainNotDup" data-id="${esc(it.okDup)}">✓ Both are correct</button>` : ''}${it.go ? `<a class="btn sm" href="#/${it.go}">Open</a>` : ''}</div></div></div>`; });
    /* the numbers book */
    const NB = F.numberBook();
    h += `<div class="card"><h3>🔢 Document numbers</h3><p class="sm muted">Every kind of document has its own series, one after another. Online, numbers are reserved on the server at the moment of saving, so two computers can never get the same one; offline clashes are found here and fixed with your permission.</p>${F.table([['Series', b => `<b>${b.p}</b>`], ['Documents', b => esc(b.kinds)], ['Used', b => b.count, 'r'], ['Last', b => b.p + '-' + String(b.max).padStart(5, '0')], ['Next', b => `<b>${b.next}</b>`], ['Used twice', b => b.dups.length ? `<b class="bad">${b.dups.length}</b>` : '<span class="good">0</span>', 'r'], ['Missing', b => b.gaps.length ? b.gaps.length + (b.purgedGaps ? ` <small class="muted">(${b.purgedGaps} deleted)</small>` : '') : '0', 'r'], ['Out of date order', b => b.inv || 0, 'r']], NB, { noStamp: true, empty: 'No numbered documents yet.' })}</div>`;
    h += `<details class="card"><summary><b>✅ ${R.passed.length} checks passed</b></summary><ul class="sm">${R.passed.map(t => `<li>${esc(t)}</li>`).join('')}</ul></details>`;
    return h; } });
  F.act.brainArea = k => { F.st('brain').area = k || ''; F.render(); };

  /* ---------- background watch: scan a few seconds after every save, warn about new problems ---------- */
  let tW = null, lastKeys = null;
  const watch = () => { clearTimeout(tW); tW = setTimeout(() => { if (!F.fid || !canFix()) return; try {
    const I = F.brainScan().issues.filter(x => x.sev === 'err'), keys = new Set(I.map(x => x.key));
    if (lastKeys) { const nu = I.filter(x => !lastKeys.has(x.key)); if (nu.length && F.cur() !== 'brain') F.toast('🧠 Accounting Brain: ' + nu.map(x => x.t).join(' · ') + ' — Home → Accounting Brain', 'err'); }
    lastKeys = keys; F.refreshBadges && F.refreshBadges(); } catch (e) { console.warn('brain watch', e); } }, 5000); };
  (F.hooks.afterCommit = F.hooks.afterCommit || []).push(() => watch());
  const of = F.openFactory; if (of) F.openFactory = async function () { const r = await of.apply(this, arguments); lastKeys = null; setTimeout(watch, 2500); return r; };
  /* dashboard: one line with the Brain's verdict */
  const R = F.routes.dashboard; if (R) { const base = R.render; R.render = function () { const h = base.apply(this, arguments); try { const n = F.S._brainN; if (n == null) return h; const bar = n ? `<div class="note w">🧠 <b>Accounting Brain:</b> ${n} thing${n > 1 ? 's' : ''} to look at — <a href="#/brain">open</a></div>` : `<div class="note g">🧠 <b>Accounting Brain:</b> the books check out ✓ — <a href="#/brain">details</a></div>`; const i = h.indexOf('<div class="pa">'), j = i < 0 ? -1 : h.indexOf('</div></div>', i); return j < 0 ? bar + h : h.slice(0, j + 12) + bar + h.slice(j + 12); } catch (e) { return h; } }; }
})(window.F);

/* ============================================================================
   🕵 SUSPICIOUS ENTRIES & DAY CHECK  (v3.16)
   For catching up several days at once and for every day after: what looks
   wrong or suspicious on a day (or a range), and "Mark this day as checked".
   ============================================================================ */
(F => {
  const esc = F.esc, canFix = () => ['owner', 'accountant'].includes(F.role), who = u => F.who ? F.who(u) : (u || ''), when = r => r.createdAt ? String(r.createdAt).slice(0, 16).replace('T', ' ') : '';
  const DE = [['sal_invoices', 'total', 'Sales invoice', 'invoices'], ['sal_receipts', 'amount', 'Customer receipt', 'receipts'], ['pur_bills', 'total', 'Supplier bill', 'bills'], ['pur_payments', 'amount', 'Supplier payment', 'payments'], ['bnk_vouchers', 'total', 'Voucher / expense', 'vouchers']];
  F.dayChecks = () => (F.get('sys_settings', 'daycheck') || {}).days || {};
  F.suspicious = (from, to) => {
    const I = [], add = x => I.push(Object.assign({ area: 'susp' }, x)), inR = d => d >= from && d <= to, T0 = F.today(), od = F.setting('openingDate') || '';
    /* 1 · the same amount to the same customer / supplier a few days apart — typed twice while catching up? */
    const near = [];
    DE.forEach(([c, f, l]) => { const g = {}; F.live(c).filter(d => !d.opening && !d.notDup && d[f] && d.date >= F.addDays(from, -3) && d.date <= F.addDays(to, 3)).forEach(d => { const k = (d.party || d.payee || '?') + '|' + d[f]; (g[k] = g[k] || []).push(d); });
      Object.values(g).forEach(xs => { xs.sort((a, b) => a.date.localeCompare(b.date)); for (let i = 1; i < xs.length; i++) { const a = xs[i - 1], b = xs[i]; if (a.date !== b.date && F.days(a.date, b.date) <= 3 && (inR(a.date) || inR(b.date))) near.push(`${l}: ${a.no} (${F.fd(a.date)}) and ${b.no} (${F.fd(b.date)}) — ${F.pname(a.party) || a.payee || ''} ${F.m(a[f])} each · entered ${when(a)} / ${when(b)}`); } }); });
    if (near.length) add({ key: 'su-near', sev: 'warn', t: near.length + ' same amount to the same party on nearby days', what: 'When several days are entered at once, the same bill or payment is easily typed twice under two dates. If both really happened, ignore this; if not, cancel one.', list: near, go: 'invoices' });
    /* 2 · the same supplier invoice number entered twice */
    const rf = {}; F.live('pur_bills').filter(b => b.ref && !b.opening).forEach(b => { const k = b.party + '|' + String(b.ref).toUpperCase().replace(/[^A-Z0-9]/g, ''); (rf[k] = rf[k] || []).push(b); });
    const rd = Object.values(rf).filter(x => x.length > 1 && x.some(b => inR(b.date) || inR(String(b.createdAt || '').slice(0, 10))));
    if (rd.length) add({ key: 'su-ref', sev: 'err', t: rd.length + ' supplier invoice number' + (rd.length > 1 ? 's are' : ' is') + ' entered twice', what: 'The same supplier invoice (their bill number) is in the books twice — you would pay it twice. Cancel the extra one (with a reason).', list: rd.map(x => `${F.pname(x[0].party)} bill "${x[0].ref}": ${x.map(b => b.no + ' ' + F.fd(b.date) + ' ' + F.m(b.total) + ' by ' + who(b.createdBy)).join(' · ')}`), go: 'bills' });
    /* 3 · the same cheque number twice */
    const cq = {}; F.rows('bnk_cheques').filter(c => c.no && !['cancelled'].includes(c.status)).forEach(c => { const k = c.kind + '|' + String(c.bank || '').toUpperCase().trim() + '|' + String(c.no).replace(/\s/g, ''); (cq[k] = cq[k] || []).push(c); });
    const cd = Object.values(cq).filter(x => x.length > 1 && x.some(c => inR(c.date || '') || inR(String(c.createdAt || '').slice(0, 10))) && x.filter(c => !c.reOf && !c.represented).length + (x.some(c => c.reOf || c.represented) ? 1 : 0) > 1);   /* a bounced cheque and its re-presentation are one cheque */
    if (cd.length) add({ key: 'su-chq', sev: 'warn', t: cd.length + ' cheque number' + (cd.length > 1 ? 's appear' : ' appears') + ' twice', what: 'One cheque can be received or written only once (a re-presented cheque is linked to the first and is fine).', list: cd.map(x => `${x[0].kind === 'received' ? 'Received' : 'Issued'} cheque ${x[0].no} ${x[0].bank || ''}: ` + x.map(c => F.m(c.amount) + ' ' + (F.pname(c.party) || '') + ' ' + F.fd(c.date || '') + ' (' + c.status + ')').join(' · ')), go: 'cheques' });
    /* 4 · money left as an advance */
    const un = [];
    [['sal_receipts', 'from', 'received from'], ['pur_payments', 'to', 'paid to']].forEach(([c, , w]) => F.live(c).filter(r => inR(r.date)).forEach(r => { const left = (r.amount || 0) - F.sum(r.alloc || [], a => a.amt || 0) - F.sum((r.tenders || []).filter(x => x.m === 'disc' || x.m === 'adv'), x => x.amt || 0); if (left > 0) un.push(`${r.no} ${F.fd(r.date)}: ${F.m(left)} ${w} ${F.pname(r.party)} is not set against any ${c === 'sal_receipts' ? 'invoice' : 'bill'} (kept as advance)`); }));
    if (un.length) add({ key: 'su-adv', sev: 'info', t: un.length + ' payment' + (un.length > 1 ? 's' : '') + ' left partly as an advance', what: 'More was received / paid than the open documents, or it was not set against them. Right for a real advance; otherwise the invoice / bill is missing or was not ticked.', list: un });
    /* 5 · saved after a warning, back-dated, cash below zero */
    const ov = F.rows('sys_audit').filter(a => ['override', 'backdated', 'negative-cash'].includes(a.action) && String(a.at).slice(0, 10) >= from && String(a.at).slice(0, 10) <= F.addDays(to, 7));
    if (ov.length) add({ key: 'su-ovr', sev: 'info', t: ov.length + ' entr' + (ov.length > 1 ? 'ies were' : 'y was') + ' saved after a warning', what: 'The system warned (unusual price, double entry, back-dated, cash below zero) and the person chose to save. Worth a second look.', list: ov.map(a => `${String(a.at).slice(0, 16).replace('T', ' ')} ${who(a.user)}: ${a.ref || ''} — ${a.summary}`) });
    /* 6 · expenses without a description */
    const AUTO = new Set(['Payment / expense', 'Receipt (other income)', 'Transfer (contra)', 'Set-off (customer ⇄ supplier)']), nd = F.live('bnk_vouchers').filter(v => inR(v.date) && !v.payee && (v.lines || []).every(l => !l.memo) && (!v.narr || AUTO.has(String(v.narr).trim())));   /* the automatic text is not a description */
    if (nd.length) add({ key: 'su-desc', sev: 'info', t: nd.length + ' voucher' + (nd.length > 1 ? 's have' : ' has') + ' no description or payee', what: 'Months later nobody will know what it was for. Add who was paid and what for.', list: nd.map(v => `${v.no} ${F.fd(v.date)} ${F.m(v.total)} by ${who(v.createdBy)}`), go: 'vouchers' });
    /* 7 · working days with no attendance */
    const staff = F.rows('mst_employees').filter(e => e.active !== false && (F.isWageWorker(e) || e.payType === 'weekly' || e.payType === 'monthly' || e.payType === 'dailysal'));
    if (staff.length) { const have = new Set(F.rows('pay_attendance').map(a => a.date)), miss = []; for (let d = from < od ? od : from; d <= (to > T0 ? T0 : to); d = F.addDays(d, 1)) if ((F.dayWeight ? F.dayWeight(d) : 1) > 0 && !have.has(d)) miss.push(F.fd(d)); if (miss.length) add({ key: 'su-att', sev: 'warn', t: 'No attendance for ' + miss.length + ' working day' + (miss.length > 1 ? 's' : ''), what: 'Wage runs pay from attendance — a day not marked is paid as not present, and monthly no-pay days are missed. Mark it in People & Payroll → Attendance.', list: miss, go: 'attendance' }); }
    /* 8 · money and sales on a day off */
    const offd = []; DE.forEach(([c, , l]) => F.live(c).filter(d => !d.opening && inR(d.date) && F.dayWeight && F.dayWeight(d.date) === 0).forEach(d => offd.push(`${l} ${d.no} on ${F.fd(d.date)} (${(F.dayInfo(d.date) || {}).n || 'day off'})`)));
    if (offd.length) add({ key: 'su-off', sev: 'info', t: offd.length + ' entr' + (offd.length > 1 ? 'ies are' : 'y is') + ' dated on a day off', what: 'Sunday, holiday or shutdown day. Often the date is one day out.', list: offd });
    /* 9 · entries added to a day after it was checked */
    const dc = F.dayChecks(), late = F.rows('acc_journal').filter(j => !j.void && (j.src || {}).t !== 'void' && dc[j.date] && inR(j.date) && j.createdAt && j.createdAt > dc[j.date].at);
    if (late.length) add({ key: 'su-late', sev: 'warn', t: late.length + ' entr' + (late.length > 1 ? 'ies were' : 'y was') + ' added to a day after it was checked', what: 'Somebody entered or changed something on a day that was already checked and closed. Look at it and check the day again.', list: late.map(j => `${j.no} ${F.fd(j.date)} — ${j.narr || ''} · ${who(j.createdBy)} ${when(j)} (day checked ${String(dc[j.date].at).slice(0, 16).replace('T', ' ')} by ${who(dc[j.date].by)})`) });
    return I;
  };

  /* Brain: suspicious entries of the last 14 days are part of every scan */
  const AREA_ADD = () => { };
  /* the owner says the "double entries" are both real — mark them so the Brain stops asking */
  F.act.brainNotDup = v => { const [c, ids] = String(v).split(':'), L = (ids || '').split(',').map(id => F.get(c, id)).filter(Boolean); if (!L.length) return;
    if (!F.ask(L.map(r => r.no).join(' and ') + ' — both really happened (not typed twice)?\n\nThe Brain will stop showing them as a double entry. Nothing in the books changes.')) return;
    F.run('notdup', t => { L.forEach(r => t.put(c, Object.assign({}, r, { notDup: true }))); t.audit('checked', c, L.map(r => r.id).join(','), L.map(r => r.no).join(' and ') + ' checked: both are correct, not a double entry'); }, 'Marked as both correct').then(ok => { if (ok) F.go('brain'); }); };
  const scan0 = F.brainScan; F.brainScan = function () { const R = scan0.apply(this, arguments); try { const T0 = F.today(), S = F.suspicious(F.addDays(T0, -14), T0); S.forEach(x => R.issues.push(x)); const keys = ['su-near', 'su-ref', 'su-chq', 'su-att', 'su-late']; keys.filter(k => !S.some(x => x.key === k)).forEach(k => R.passed.push({ 'su-near': 'No same amount to the same party on nearby days', 'su-ref': 'No supplier invoice entered twice', 'su-chq': 'No cheque number used twice', 'su-att': 'Attendance marked for every working day', 'su-late': 'Nothing added to a checked day' }[k])); const o = { err: 0, warn: 1, info: 2 }; R.issues.sort((a, b) => o[a.sev] - o[b.sev]); F.S._brain = R.issues; F.S._brainN = R.issues.filter(x => x.sev !== 'info').length; } catch (e) { console.warn('suspicious', e); } return R; };

  /* Daily report: "Check of this day" panel + mark the day as checked */
  F.dayCheckHtml = d => {
    const I = F.suspicious(d, d), dc = F.dayChecks()[d], D = F.dailyData ? F.dailyData(d, d) : null, neg = D ? D.accs.filter(x => x.a.kind === 'cash' && x.cl < 0) : [];
    neg.forEach(x => I.unshift({ key: 'su-neg', sev: 'err', t: `${x.a.code} ${x.a.name} closes this day at ${F.m(x.cl)}`, what: 'Real cash cannot be below zero — a receipt of this day (or an earlier day) is missing, or a payment is entered twice.' }));
    const nE = I.filter(x => x.sev === 'err').length, nW = I.filter(x => x.sev === 'warn').length, ic = { err: '❌', warn: '⚠️', info: '💡' };
    return `<div class="card brain ${nE ? 'err' : nW ? 'warn' : 'info'}"><div style="display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;align-items:center"><h3 style="margin:0">🧠 Check of ${F.fd(d)} ${nE + nW ? `<small class="${nE ? 'bad' : 'warn'}">· ${nE + nW} to look at</small>` : '<small class="good">· looks right ✓</small>'}</h3>
      <div>${dc ? `<span class="good">✔ Checked by ${esc(who(dc.by))} ${esc(String(dc.at).slice(0, 16).replace('T', ' '))}</span> ` : ''}${canFix() ? `<button class="btn sm ${dc ? '' : 'p'}" data-act="dayMark" data-id="${d}">${dc ? 'Check again' : '✔ Mark this day as checked'}</button>` : ''}</div></div>
      ${I.length ? `<ul class="sm" style="margin:8px 0 0">${I.map(x => `<li>${ic[x.sev]} <b>${esc(x.t)}</b> — ${esc(x.what || '')}${(x.list || []).length ? `<ul>${x.list.slice(0, 8).map(y => `<li>${esc(y)}</li>`).join('')}</ul>` : ''}${x.go ? ` <a href="#/${x.go}">open</a>` : ''}</li>`).join('')}</ul>` : '<p class="sm muted" style="margin:6px 0 0">No double entries, no repeated supplier bill or cheque, attendance marked, cash not below zero. Compare the closing cash below with the cash in the box, then mark the day as checked.</p>'}</div>`;
  };
  F.act.dayMark = d => { const I = F.suspicious(d, d).filter(x => x.sev !== 'info'); if (I.length && !F.ask('There ' + (I.length > 1 ? 'are ' + I.length + ' things' : 'is 1 thing') + ' to look at on ' + F.fd(d) + ':\n\n' + I.map(x => '• ' + x.t).join('\n') + '\n\nMark the day as checked anyway?')) return;
    const r = F.clone(F.get('sys_settings', 'daycheck') || { id: 'daycheck', days: {} }); r.id = 'daycheck'; r.days = r.days || {}; r.days[d] = { by: F.user, at: new Date().toISOString(), open: I.length };
    F.run('dck', t => { t.put('sys_settings', r); t.audit('daycheck', 'sys_settings', d, 'day ' + d + ' checked' + (I.length ? ' with ' + I.length + ' open point(s)' : '')); }, F.fd(d) + ' marked as checked').then(() => F.render()); };
  const DR = F.routes.daily; if (DR) { const base = DR.render; DR.render = function () { const h = base.apply(this, arguments); try { const d = F.st('daily', { d: F.today() }).d, i = h.indexOf('<div class="pa">'), j = i < 0 ? -1 : h.indexOf('</div></div>', i), p = F.dayCheckHtml(d); return j < 0 ? p + h : h.slice(0, j + 12) + p + h.slice(j + 12); } catch (e) { return h; } }; }
})(window.F);

/* ============================================================================
   👷 PAYROLL WATCH  (v3.17) — what a careful payroll officer checks every week
   ============================================================================ */
(F => {
  const live = r => !['cancelled', 'draft'].includes(r.status);
  F.payrollIssues = () => {
    const I = [], add = x => I.push(Object.assign({ area: 'payroll' }, x)), T0 = F.today(), od = F.setting('openingDate') || '2000-01-01', E = F.rows('mst_employees'), nm = e => (e && e.name) || '?';
    const runs = F.rows('pay_runs').filter(live);
    /* 1 · balances that can never be on the wrong side */
    const over = E.filter(e => F.drBal({ e: e.id, a: '2200' }) > 0), advNeg = E.filter(e => F.advBal(e.id) < 0), loanNeg = E.filter(e => F.loanBal(e.id) < 0);
    if (over.length) add({ key: 'py-over', sev: 'err', t: over.length + ' employee' + (over.length > 1 ? 's were' : ' was') + ' paid more than earned', what: 'More was paid out than the posted pay runs owe — a payment was made twice or a run was cancelled after paying.', list: over.map(e => `${e.name}: overpaid ${F.m(F.drBal({ e: e.id, a: '2200' }))}`), go: 'payroll' });
    if (advNeg.length || loanNeg.length) add({ key: 'py-advneg', sev: 'err', t: 'More advance / loan was recovered than given', what: 'An advance or loan balance is below zero — a recovery was entered twice or an advance is missing.', list: advNeg.map(e => `${e.name}: advance ${F.m(F.advBal(e.id))}`).concat(loanNeg.map(e => `${e.name}: loan ${F.m(F.loanBal(e.id))}`)), go: 'advances' });
    /* 2 · the ledger agrees with the runs and the piece work */
    const owedRuns = {}; runs.forEach(r => (r.lines || []).forEach(l => { owedRuns[l.emp] = (owedRuns[l.emp] || 0) + (l.net || 0) - (l.paid || 0); }));
    const mis = E.filter(e => Math.abs(-F.drBal({ e: e.id, a: '2200' }) - (owedRuns[e.id] || 0)) > 1);
    if (mis.length) add({ key: 'py-2200', sev: 'err', t: 'Salary owed in the ledger differs from the unpaid pay-run lines for ' + mis.length + ' employee' + (mis.length > 1 ? 's' : ''), what: 'Every rupee owed to staff should come from a posted run and leave through a payment. A manual journal or voucher on 2200 makes them disagree.', list: mis.map(e => `${e.name}: ledger ${F.m(-F.drBal({ e: e.id, a: '2200' }))}, unpaid run lines ${F.m(owedRuns[e.id] || 0)}`), go: 'payroll' });
    const pcMis = E.filter(e => Math.abs(-F.drBal({ e: e.id, a: '2210' }) - F.sum(F.live('prd_logs').filter(l => l.emp === e.id && !l.run), l => l.amount || 0)) > 1);
    if (pcMis.length) add({ key: 'py-2210', sev: 'err', t: 'Unpaid piece work in the ledger differs from the piece-work entries for ' + pcMis.length + ' employee' + (pcMis.length > 1 ? 's' : ''), what: 'Piece work entered but not yet in a run should equal the piece-wage payable (2210).', list: pcMis.map(e => `${e.name}: ledger ${F.m(-F.drBal({ e: e.id, a: '2210' }))}, entries ${F.m(F.sum(F.live('prd_logs').filter(l => l.emp === e.id && !l.run), l => l.amount || 0))}`), go: 'prodlog' });
    /* 3 · attendance or piece work changed after it was paid */
    const ATTW = { P: 1, H: .5, L: 1, A: 0, N: 0 }, chg = [], pch = [];
    runs.filter(r => r.kind !== 'monthly').forEach(r => (r.lines || []).forEach(l => {
      if (Array.isArray(l.dates) && l.daysB != null && l.days === l.daysB && l.wd == null) { let now = 0; l.dates.forEach(d => { const a = F.get('pay_attendance', d) || F.rows('pay_attendance').find(x => x.date === d); now += ATTW[((a && a.rows) || {})[l.emp] ? a.rows[l.emp].s : 'A'] || 0; }); if (Math.abs(now - l.daysB) > .001) chg.push(`${nm(F.emp(l.emp))}: ${r.no} paid ${l.daysB} days for ${F.fd(r.from)} – ${F.fd(r.to)}, attendance now says ${now}`); }
      if ((l.logs || []).length) { const now = F.sum(F.rows('prd_logs').filter(x => l.logs.includes(x.id) && !['cancelled', 'void'].includes(x.status)), x => x.amount || 0); if (Math.abs(now - (l.piece || 0)) > 1) pch.push(`${nm(F.emp(l.emp))}: ${r.no} paid piece ${F.m(l.piece || 0)}, those entries are now ${F.m(now)}`); }
    }));
    if (chg.length) add({ key: 'py-attchg', sev: 'warn', t: 'Attendance was changed after it was paid (' + chg.length + ')', what: 'The days in a posted run no longer match attendance. Pay the difference in the next run (bonus / other deduction) or correct the attendance back.', list: chg, go: 'attendance' });
    if (pch.length) add({ key: 'py-pcchg', sev: 'warn', t: 'Piece work was changed after it was paid (' + pch.length + ')', what: 'A piece-work entry paid in a run was edited or cancelled later — the person got more or less than the entries now show.', list: pch, go: 'prodlog' });
    /* 4 · work done but not paid */
    const wk = E.filter(e => e.active !== false && (F.isWageWorker(e) && e.payType !== 'piece' || e.payType === 'weekly')), unp = [];
    if (F.attUnpaid) wk.forEach(e => { const a = F.attUnpaid(e.id, od > F.addDays(T0, -120) ? od : F.addDays(T0, -120), F.addDays(T0, -8)); if (a.days > 0) unp.push(`${e.name}: ${a.days} day${a.days === 1 ? '' : 's'} worked up to ${F.fd(F.addDays(T0, -8))} not paid yet`); });
    if (unp.length) add({ key: 'py-unpaid', sev: 'warn', t: unp.length + ' worker' + (unp.length > 1 ? 's have' : ' has') + ' days more than a week old not in any wage run', what: 'Attendance days that were never put in a posted wage run. Build the wage run for those dates.', list: unp, go: 'payroll' });
    const oldPc = F.live('prd_logs').filter(l => !l.run && l.date < F.addDays(T0, -14));
    if (oldPc.length) add({ key: 'py-oldpc', sev: 'warn', t: 'Piece work older than two weeks not paid (' + F.m(F.sum(oldPc, l => l.amount)) + ')', what: 'Piece-work entries that are not in any posted wage run yet.', list: Object.entries(F.by(oldPc, l => l.emp)).map(([k, ls]) => `${nm(F.emp(k))}: ${ls.length} entries ${F.m(F.sum(ls, l => l.amount))} since ${F.fd(ls.map(l => l.date).sort()[0])}`), go: 'payroll' });
    /* 5 · a monthly salary month missed */
    const miss = []; for (let m0 = F.monthStart(od > F.addDays(T0, -100) ? od : F.addDays(T0, -100)); F.monthEnd(m0) < T0; m0 = F.addDays(F.monthEnd(m0), 1)) { const me = F.monthEnd(m0); E.filter(e => e.payType === 'monthly' && !(F.empJoin(e) && F.empJoin(e) > me) && !(e.left && e.left < m0) && (e.active !== false || (e.left && e.left >= m0))).forEach(e => { if (!runs.some(r => r.kind === 'monthly' && r.from === m0 && r.lines.some(l => l.emp === e.id))) miss.push(`${e.name}: ${m0.slice(0, 7)}`); }); }
    if (miss.length) add({ key: 'py-month', sev: 'warn', t: 'Monthly salary not run for ' + miss.length + ' person-month' + (miss.length > 1 ? 's' : ''), what: 'A finished month with no posted monthly salary for these staff.', list: miss, go: 'payroll' });
    /* 6 · posted but not handed over, drafts forgotten, EPF due */
    const owe = runs.filter(r => r.date < F.addDays(T0, -7) && (r.lines || []).some(l => (l.net || 0) - (l.paid || 0) > 0));
    if (owe.length) add({ key: 'py-notpaid', sev: 'info', t: owe.length + ' posted run' + (owe.length > 1 ? 's are' : ' is') + ' not fully paid after a week', what: 'Staff are still owed money from these runs — pay them in Pay & issue.', list: owe.map(r => `${r.no} ${F.fd(r.from)} – ${F.fd(r.to)}: ${F.m(F.sum(r.lines, l => (l.net || 0) - (l.paid || 0)))} unpaid`), go: 'payroll' });
    const drafts = F.rows('pay_runs').filter(r => r.status === 'draft' && (r.date || r.to) < F.addDays(T0, -3));
    if (drafts.length) add({ key: 'py-draft', sev: 'info', t: drafts.length + ' draft pay run' + (drafts.length > 1 ? 's' : '') + ' not posted', what: 'A draft is not in the books and nobody is owed from it. Post it or delete it.', list: drafts.map(r => `${r.no} ${F.fd(r.from)} – ${F.fd(r.to)}`), go: 'payroll' });
    const epf = F.bal('2100'), oldE = runs.filter(r => (r.lines || []).some(l => l.epfEmp || l.epfCo) && r.to < F.monthStart(F.addDays(F.monthStart(T0), -1)));
    if (epf > 0 && oldE.length) add({ key: 'py-epf', sev: 'warn', t: 'EPF / ETF ' + F.m(epf) + ' not remitted', what: 'Contributions of a month must be paid by the end of the following month. Remit them from Payroll → EPF / ETF.', go: 'payroll' });
    /* 7 · employee records */
    const noRate = E.filter(e => e.active !== false && e.payType !== 'piece' && !e.rate);
    if (noRate.length) add({ key: 'py-norate', sev: 'err', t: noRate.length + ' employee' + (noRate.length > 1 ? 's have' : ' has') + ' no rate / salary', what: 'They would be paid 0.', list: noRate.map(e => e.name), go: 'employees' });
    const noInst = E.filter(e => F.advBal(e.id) > 0 && !e.advInstall);
    if (noInst.length) add({ key: 'py-inst', sev: 'info', t: noInst.length + ' advance' + (noInst.length > 1 ? 's have' : ' has') + ' no instalment set', what: 'Without an instalment the whole advance is taken from the next pay (it can be changed in the run). Set an instalment on the employee if it should be spread.', list: noInst.map(e => `${e.name}: ${F.m(F.advBal(e.id))}`), go: 'employees' });
    const outside = []; F.rows('pay_attendance').filter(a => a.date >= F.addDays(T0, -60)).forEach(a => Object.entries(a.rows || {}).forEach(([id, r]) => { const e = F.emp(id); if (!e || (ATTW[r.s] || 0) === 0) return; if (e.left && a.date > e.left) outside.push(`${e.name}: ${r.s} on ${F.fd(a.date)} (last day ${F.fd(e.left)})`); }));
    if (outside.length) add({ key: 'py-outside', sev: 'warn', t: 'Attendance marked after an employee\'s last working day (' + outside.length + ')', what: 'Marked present after leaving — they would be paid for it. Check the attendance or the last working day.', list: outside.slice(0, 20), go: 'attendance' });
    return I;
  };
  const scan1 = F.brainScan; F.brainScan = function () { const R = scan1.apply(this, arguments); try { const P = F.payrollIssues(); P.forEach(x => R.issues.push(x)); [['py-over', 'Nobody was paid more than earned'], ['py-2200', 'Salary owed agrees with the unpaid pay-run lines'], ['py-2210', 'Unpaid piece work agrees with the piece-work entries'], ['py-attchg', 'No attendance changed after it was paid'], ['py-pcchg', 'No piece work changed after it was paid'], ['py-unpaid', 'Every worked day is in a wage run'], ['py-month', 'Every finished month has its monthly salary']].filter(([k]) => !P.some(x => x.key === k)).forEach(([, t]) => R.passed.push(t)); const o = { err: 0, warn: 1, info: 2 }; R.issues.sort((a, b) => o[a.sev] - o[b.sev]); F.S._brain = R.issues; F.S._brainN = R.issues.filter(x => x.sev !== 'info').length; } catch (e) { console.warn('payroll watch', e); } return R; };
})(window.F);

/* ============================================================================
   📦 STOCK BY DATE (v3.18) — catch-up safety: an issue / delivery dated before the purchase that brought the stock in
   ============================================================================ */
(F => {
  F.stockDateIssues = () => { const by = {}; F.rows('inv_moves').forEach(m => { (by[F.key(m.item, m.variant)] = by[F.key(m.item, m.variant)] || []).push(m); }); const out = [];
    Object.entries(by).forEach(([k, ms]) => { ms.sort((a, b) => String(a.date).localeCompare(String(b.date)) || (b.qty - a.qty)); let q = 0, bad = null; const days = {}; ms.forEach(m => { days[m.date] = (days[m.date] || 0) + (m.qty || 0); });
      Object.keys(days).sort().forEach(d => { q += days[d]; if (q < -0.0005 && !bad) bad = { d, q }; });
      if (bad) { const m0 = ms.find(m => m.date === bad.d && m.qty < 0) || {}, later = ms.filter(m => m.date > bad.d && m.qty > 0).map(m => m.date).sort()[0]; out.push({ k, item: m0.item || ms[0].item, variant: m0.variant || ms[0].variant, d: bad.d, short: -bad.q, doc: (m0.src || {}).no || '', later }); } });
    return out; };
  const scan2 = F.brainScan; F.brainScan = function () { const R = scan2.apply(this, arguments); try { const S = F.stockDateIssues();
      if (S.length) R.issues.unshift({ area: 'stock', key: 'stk-date', sev: 'err', t: S.length + ' item' + (S.length > 1 ? 's go' : ' goes') + ' below zero on a date — taken out before it was bought', what: 'A material issue or delivery is dated before the purchase / GRN that brought the stock in. The quantity is right today, but on that day the stock was negative and the cost used the later purchase price. Change the date of the issue (or of the bill / GRN) so the stock comes in first.', list: S.map(x => `${F.skuLabel(x.item, x.variant)}: short ${F.qf(x.short)} on ${F.fd(x.d)}${x.doc ? ' (' + x.doc + ')' : ''}${x.later ? ' · came in ' + F.fd(x.later) : ''}`), go: 'stock' });
      else R.passed.push('No stock is taken out before it was bought');
      F.S._brain = R.issues; F.S._brainN = R.issues.filter(x => x.sev !== 'info').length; } catch (e) { console.warn('stock by date', e); } return R; };
})(window.F);
