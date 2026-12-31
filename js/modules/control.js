/* ============================================================================
   CONTROL CENTRE (v3.30.0) — one screen where the owner sets how CORDO behaves.
   · Every rule can be OFF / WARN (save with a reason) / OWNER ONLY / BLOCK.
   · Every change is kept in the Audit Trail with the old and the new value.
   · Settings live in sys_settings: main, security (as before) and control (new).
   · The rules that keep the books true (debits = credits, audit trail, gapless
     numbers, average cost) are shown but can't be switched.
   Loaded after guards2.js; the save guard here also runs the checks of guards2.
   ============================================================================ */
(F => {
  const esc = F.esc, m = F.m, fd = d => F.fd(d), today = () => F.today();
  const own = () => !!(F.isOwner && F.isOwner());
  const MODE = [['off', 'Off'], ['warn', 'Warn — reason needed'], ['owner', 'Owner only'], ['block', 'Block everyone']];

  /* ---------------- the catalogue ----------------
     d = document in sys_settings · y = type · def = value when never set · rec = recommended · h = help */
  const A = [
    ['company', '🏢', 'Company & documents', [
      { k: 'company', d: 'main', y: 'text', t: 'Company / trade name', def: '' },
      { k: 'legalName', d: 'main', y: 'text', t: 'Legal name', def: '' },
      { k: 'address', d: 'main', y: 'text', t: 'Address', def: '' },
      { k: 'phone', d: 'main', y: 'text', t: 'Phone', def: '' },
      { k: 'email', d: 'main', y: 'text', t: 'Email', def: '' },
      { k: 'regNo', d: 'main', y: 'text', t: 'Business registration no', def: '' },
      { k: 'printFooter', d: 'main', y: 'text', t: 'Footer on documents', def: '' },
      { k: 'bankDetails', d: 'main', y: 'text', t: 'Bank details on invoices', def: '' },
      { k: 'terms', d: 'main', y: 'text', t: 'Terms on invoices', def: '' },
      { k: 'showWords', d: 'main', y: 'bool', t: 'Show the amount in words', def: true }], [['settings', 'Logo and print colour']]],
    ['numbers', '🔢', 'Numbers & bills', [
      { k: 'billNoMode', y: 'sel', t: 'Supplier invoice number', o: [['auto', 'Automatic when left empty'], ['required', 'Must be typed'], ['optional', 'May stay empty']], def: 'auto', rec: 'auto', h: 'Automatic gives the next number of that supplier: 001, 002, 003… If the supplier printed a number on his bill, type that number.' },
      { k: 'billNoPad', y: 'num', t: 'Digits in the automatic number', def: 3, min: 1, max: 8, h: '3 → 001, 5 → 00001' },
      { k: 'billDup', y: 'mode', t: 'Same supplier invoice number entered twice', def: 'block', rec: 'block', h: 'Stops paying the same bill twice. "0001", "001" and "1" count as the same number.' }]],
    ['stock', '📦', 'Stock & purchases', [
      { k: 'negStock', y: 'mode', t: 'Stock would go below zero on a past date', def: 'block', rec: 'block', h: 'Taking out more than the total stock today is always refused.' },
      { k: 'locNeg', y: 'mode', t: 'Taking out more than there is in that store location', def: 'warn', rec: 'warn', h: 'Only when you use more than one store location.' },
      { k: 'poOver', y: 'mode', t: 'Receiving more than the purchase order', def: 'off', rec: 'owner' },
      { k: 'poOverPct', y: 'num', t: '… allowed extra %', def: 5, min: 0, max: 100 },
      { k: 'priceDiff', y: 'mode', t: 'Buying price far from the average cost', def: 'off', rec: 'warn' },
      { k: 'pricePct', y: 'num', t: '… allowed difference %', def: 25, min: 1, max: 500 },
      { k: 'billNoGrn', y: 'mode', t: 'Supplier bill with stock but no GRN', def: 'off', rec: 'off', h: 'Use this only if the storekeeper enters every GRN before the bill.' },
      { k: 'units', d: 'main', y: 'list', t: 'Units', def: [] },
      { k: 'miscSubs', d: 'main', y: 'list', t: 'Miscellaneous sub-categories', def: [] }]],
    ['production', '🏭', 'Production & jobs', [
      { k: 'overIssue', y: 'mode', t: 'Issuing more material than the job\'s BOM needs', def: 'warn', rec: 'owner', h: 'Counts everything already issued to the job. This stops "Fill" being saved again and again.' },
      { k: 'overIssuePct', y: 'num', t: '… allowed extra % (normal waste)', def: 5, min: 0, max: 100 },
      { k: 'offBom', y: 'mode', t: 'Issuing a material that is not on the job\'s BOM', def: 'off', rec: 'warn' },
      { k: 'matFirst', y: 'mode', t: 'Finished pairs before their materials are issued', def: 'block', rec: 'block' },
      { k: 'owedRel', y: 'mode', t: 'Releasing or completing pairs whose materials are not all issued', def: 'owner', rec: 'owner', h: 'Until the missing purchase is entered and issued, the cost of these pairs is too low.' },
      { k: 'jobDates', y: 'mode', t: 'Work outside the job\'s dates, or on a closed job', def: 'block', rec: 'block' },
      { k: 'fgCats', d: 'main', y: 'list', t: 'Finished-goods categories', def: [] }], [['operations', 'Operations & processes'], ['items', 'Items & BOM']]],
    ['costing', '🧮', 'Costing', [
      { k: 'absorbDaily', d: 'main', y: 'bool', t: 'Charge fixed costs to jobs every working day', def: true, rec: true },
      { k: 'absorbBy', d: 'main', y: 'sel', t: 'Share a day\'s fixed cost between jobs by', o: [['work', 'Work done that day'], ['remaining', 'Pairs still to make'], ['planned', 'Planned pairs']], def: 'work', rec: 'work' },
      { k: 'absorbSalaries', d: 'main', y: 'bool', t: 'Include monthly production salaries', def: true },
      { k: 'absorbDep', d: 'main', y: 'bool', t: 'Include factory depreciation', def: true },
      { k: 'idleDay', y: 'sel', t: 'A working day with no production entered', o: [['jobs', 'Charge the day to the open jobs'], ['expense', 'Keep it as an expense, not in the jobs']], def: 'jobs', rec: 'expense', from: 1, h: 'The accounting rule for stock (LKAS 2) keeps idle-day cost out of the job cost. If production is typed later, the Brain offers to share that day again.' },
      { k: 'waitProd', y: 'bool', t: 'Wait when the production of a day is not entered yet', def: true, h: 'The rent, electricity and daily wages of that day wait. They are not put on a job and do not show as a loss until the production is entered, or you press "No work that day". Works with "Keep it as an expense" above.' },
      { k: 'normalPairs', y: 'num', t: 'Normal finished pairs per day (0 = not used)', def: 0, min: 0, max: 100000, from: 1, h: 'On a slow day the jobs get only pairs finished ÷ normal pairs of the fixed cost; the rest stays an expense.' },
      { k: 'recost', y: 'bool', t: 'Brain offers to correct material costs after a purchase is typed late', def: true, rec: true },
      { k: 'bGrade', y: 'num', t: 'Second-quality pairs are worth … % of the normal price', def: 50, min: 0, max: 100 },
      { k: 'wageDaily', y: 'bool', t: 'Charge daily wages to the jobs every day, from attendance', def: false, rec: true, stamp: 'wageFrom', h: 'The job gets the wage on the day the work is done, not when it is paid. The pay run then only clears it.' },
      { k: 'convWork', y: 'bool', t: 'Fixed costs and daily wages follow the pairs really made, not the planned pairs', def: false, rec: true, stamp: 'convFrom', h: 'Counts for jobs that start from the day it is switched on.' },
      { k: 'topMode', y: 'sel', t: 'The rate of the complete operation is for', o: [['split', 'The whole pair: TOP + BOTTOM (shared when another worker makes the top)'], ['extra', 'Finishing only: the TOP is by daily workers or paid extra']], def: 'split', stamp: 'topFrom', stampIf: 'extra', h: 'Finishing only: the week\'s daily wages are shared over the articles whose tops the daily workers made. Tops by piece workers carry no daily wage, and the System Brain asks when the tops of a day are not clear.' },
      { k: 'costReady', y: 'mode', t: 'Selling or releasing pairs while a cost is still missing', def: 'off', rec: 'warn', h: 'Shows what is missing: attendance, materials, small materials, production not typed.' },
      { k: 'lateSep', y: 'bool', t: 'Profit & Loss shows costs counted late on their own lines', def: true, rec: true, h: 'The net profit is the same either way.' },
      { k: 'autoWageAlloc', d: 'main', y: 'bool', t: 'Charge production wages to jobs automatically', def: true, rec: true },
      { k: 'defaultMarkup', d: 'main', y: 'num', t: 'Default profit % on cost', def: 25, min: 0, max: 1000 }], [['recurring', 'Fixed & recurring costs']]],
    ['payroll', '👷', 'Payroll', [
      { k: 'epfEmp', d: 'main', y: 'num', t: 'EPF employee %', def: 8, rec: 8, min: 0, max: 100 },
      { k: 'epfCo', d: 'main', y: 'num', t: 'EPF employer %', def: 12, rec: 12, min: 0, max: 100 },
      { k: 'etf', d: 'main', y: 'num', t: 'ETF %', def: 3, rec: 3, min: 0, max: 100 },
      { k: 'otMult', d: 'main', y: 'num', t: 'Overtime × normal rate', def: 1.5, min: 1, max: 5 },
      { k: 'workDays', d: 'main', y: 'num', t: 'Working days per month', def: 26, min: 1, max: 31 },
      { k: 'hoursDay', d: 'main', y: 'num', t: 'Hours per day', def: 8, min: 1, max: 24 },
      { k: 'minWage', y: 'bool', t: 'Brain checks pay against the minimum wage', def: true, rec: true },
      { k: 'minDay', y: 'money', t: 'Minimum wage per day', def: 120000, h: 'National minimum from 1 January 2026: Rs 1,200 a day. The footwear Wages Board rate may be higher — check with the Labour Department.' },
      { k: 'minMonth', y: 'money', t: 'Minimum wage per month', def: 3000000, h: 'National minimum from 1 January 2026: Rs 30,000 a month.' }], [['calendar', 'Working days'], ['employees', 'Employees & pay rates']]],
    ['money', '🏦', 'Money & customers', [
      { k: 'noNegCash', d: 'security', y: 'bool', t: 'Warn when cash in hand would go below zero', def: true, rec: true },
      { k: 'credit.mode', d: 'main', y: 'sel', t: 'Customer over the credit limit', o: [['off', 'Off'], ['warn', 'Warn'], ['block', 'Block']], def: 'warn', rec: 'warn' },
      { k: 'credit.overdue', d: 'main', y: 'num', t: '… also when overdue more than … days (0 = off)', def: 0, min: 0, max: 3650 },
      { k: 'lateRate', y: 'num', t: 'Interest on late payments, % a year (0 = not used)', def: 0, min: 0, max: 100, h: 'Used by Report Center → Interest on late payments. Nothing is charged by itself.' },
      { k: 'lateGrace', y: 'num', t: '… only when more than … days late', def: 0, min: 0, max: 365 },
      { k: 'budgetOver', y: 'mode', t: 'Spending more than the month\'s budget', def: 'off', rec: 'warn', h: 'Checks vouchers, bills and journals against Accounting → Budgets. An account without a budget is never stopped.' },
      { k: 'pettyFloat', d: 'main', y: 'money', t: 'Petty cash float', def: 0 },
      { k: 'vatOn', d: 'main', y: 'bool', t: 'VAT registered', def: false },
      { k: 'vatRate', d: 'main', y: 'num', t: 'VAT rate %', def: 18, min: 0, max: 100 },
      { k: 'vatNo', d: 'main', y: 'text', t: 'VAT number', def: '' }], [['coa', 'Chart of accounts'], ['petty', 'Petty cash']]],
    ['dates', '📅', 'Dates & month lock', [
      { k: 'backDays', d: 'security', y: 'num', t: 'Entries older than … days need a reason (0 = off)', def: 7, rec: 7, min: 0, max: 3650 },
      { k: 'staffBack', y: 'num', t: 'Staff can\'t enter anything older than … days (0 = no limit)', def: 0, rec: 14, min: 0, max: 3650, h: 'The owner can still enter it.' },
      { k: 'futureDays', d: 'security', y: 'num', t: 'Entries allowed up to … days ahead', def: 3, rec: 3, min: 0, max: 366 },
      { k: 'autoLock', y: 'num', t: 'Lock last month by itself on day … of the new month (0 = off)', def: 0, rec: 10, min: 0, max: 28, h: 'From that day nobody can add or cancel entries dated last month. Set 0 to open it again.' }], [['close', 'Period close & lock']]],
    ['approve', '🔐', 'Approvals & safety', [
      { k: 'ap.pay', d: 'security', y: 'money', t: 'Paying out from Rs … needs the owner (0 = off)', def: 0 },
      { k: 'ap.disc', d: 'security', y: 'num', t: 'Discount from … % needs the owner (0 = off)', def: 0, min: 0, max: 100 },
      { k: 'ap.stock', d: 'security', y: 'money', t: 'Stock adjustment from Rs … (0 = off)', def: 0 },
      { k: 'ap.ret', d: 'security', y: 'money', t: 'Sales return from Rs … (0 = off)', def: 0 },
      { k: 'ap.journal', d: 'security', y: 'money', t: 'Manual journal from Rs … (0 = off)', def: 0 },
      { k: 'ap.rate', d: 'security', y: 'bool', t: 'Changing a pay rate needs the owner', def: false, rec: true },
      { k: 'cancelReason', d: 'security', y: 'bool', t: 'Cancelling needs a reason', def: true, rec: true },
      { k: 'cancelToday', d: 'security', y: 'bool', t: 'Staff can cancel only today\'s entries', def: true, rec: true },
      { k: 'unusual', d: 'security', y: 'bool', t: 'Warn about unusual prices and amounts', def: true, rec: true },
      { k: 'dupCheck', d: 'security', y: 'bool', t: 'Warn about double entries', def: true, rec: true },
      { k: 'idleMin', d: 'security', y: 'num', t: 'Lock the screen after … idle minutes (0 = off)', def: 10, rec: 10, min: 0, max: 1440 },
      { k: 'alertPay', d: 'security', y: 'money', t: 'Tell the owner about payments from Rs …', def: 100000 }], [['security', 'Security Center'], ['users', 'Users & access']]]
  ];
  const ALL = A.flatMap(a => a[3].map(s => Object.assign(s, { d: s.d || 'control', area: a[0], areaT: a[2] })));
  const REG = {}; ALL.forEach(s => { REG[s.k] = s; });
  const NEVER = [
    ['Debits must equal credits', 'Without this no report can be trusted.'],
    ['Audit Trail', 'Always on. Nobody can edit or delete it, not even the owner.'],
    ['Posted entries are cancelled, not deleted', 'The cancelled entry and its opposite both stay in the books. Only the owner\'s clean-up tools remove records, and they are written in the Audit Trail.'],
    ['Document numbers (BILL-, INV-, JV- …)', 'Given one after another by the server when an entry is saved, so two computers never get the same number.'],
    ['Stock is valued at average cost', 'Changing the method after entries exist would make old costs meaningless.'],
    ['Customer, supplier, employee and job names on control accounts', 'This is what keeps every balance equal to its account.']];
  /* Brain hints that may be hidden (money and stock errors can't be) */
  const MUTE = [['nophone', 'Customers without a phone number'], ['num-ord', 'Documents numbered out of date order'], ['num-gap', 'Missing numbers'], ['su-near', 'Same amount on nearby days'], ['su-off', 'Entries dated on a day off'], ['su-ovr', 'Entries saved after a warning'], ['dt-noproc', 'Categories without operations'], ['dt-pdconf', 'Production days not confirmed'], ['py-inst', 'Advances without an instalment'], ['pb-ready', 'Finished pairs waiting to go to stock'], ['pb-wait', 'Half-made pairs waiting'], ['ct-wage', 'Pay below the minimum wage'], ['ct-out', 'Outside work not back yet']];

  /* ---------------- reading ---------------- */
  const raw = d => F.get('sys_settings', d) || { id: d };
  const path = (o, k) => k.split('.').reduce((x, p) => (x == null ? undefined : x[p]), o);
  F.ctl = k => { const s = REG[k]; if (!s) return path(raw('control'), k); const v = path(raw(s.d), k); if (v !== undefined) return v;
    if (k === 'matFirst') return raw('main').matBeforeProd === false ? 'off' : 'block';
    if (s.d === 'main') { const x = path(F.settings(), k); if (x !== undefined) return x; } if (s.d === 'security') { const x = path(F.sec(), k); if (x !== undefined) return x; } return s.def; };
  F.ctlList = () => ALL;

  /* ---------------- month lock by itself ---------------- */
  F.autoLockDate = t => { const n = +(raw('control').autoLock || 0); if (!n) return ''; t = t || today(); const first = t.slice(0, 7) + '-01', lastPrev = F.addDays(first, -1); return +t.slice(8) >= n ? lastPrev : F.addDays(lastPrev.slice(0, 7) + '-01', -1); };
  const set0 = F.settings; F.settings = () => { const s = set0(), a = F.autoLockDate(); if (a && a > (s.lockDate || '')) s.lockDate = a; return s; };

  /* ---------------- supplier invoice numbers ---------------- */
  F.billRefKey = r => { const x = String(r || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); return /^\d+$/.test(x) ? x.replace(/^0+(?=\d)/, '') : x; };
  F.nextBillRef = party => { let n = 0; F.live('pur_bills').forEach(b => { if (b.party !== party) return; const r = String(b.ref || '').trim(); if (/^\d{1,8}$/.test(r) && (b.refAuto || r.length <= 4)) n = Math.max(n, +r); }); return String(n + 1).padStart(Math.max(1, +F.ctl('billNoPad') || 3), '0'); };
  /* used by the bill screen: what goes in the number field */
  F.billRef = (party, typed) => { typed = String(typed || '').trim(); if (typed) return { ref: typed }; const md = F.ctl('billNoMode'); if (md === 'required') throw new Error('Type the supplier\'s invoice number'); return md === 'auto' && !(F.party(party) || {}).sundry ? { ref: F.nextBillRef(party), refAuto: true } : { ref: '' }; };
  F.act.billRefEdit = id => { const b = F.get('pur_bills', id); if (!b) return; F.modal('Supplier invoice number — ' + b.no, `<p>${esc(F.pname(b.party))} · ${fd(b.date)} · ${m(b.total)}</p>${F.fld('Supplier invoice no', F.inp('brf', b.ref || '', { ph: F.nextBillRef(b.party) }))}<p class="muted sm">Next automatic number for this supplier: <b>${esc(F.nextBillRef(b.party))}</b>. Amounts do not change.</p>`, `<button class="btn" data-act="close">Cancel</button><button class="btn p" data-act="billRefSave" data-id="${id}">Save</button>`); };
  F.txBillRef = (t, id, ref, auto) => { const b = F.get('pur_bills', id), o = b.ref || '', x = Object.assign(F.clone(b), { ref }); if (auto) x.refAuto = true; else delete x.refAuto; t.put('pur_bills', x);
    const j = F.get('acc_journal', b.je); if (j) { const c = F.clone(j); c.narr = o && c.narr.includes(b.no + ' (' + o + ')') ? c.narr.replace(b.no + ' (' + o + ')', b.no + (ref ? ' (' + ref + ')' : '')) : c.narr.replace('Bill ' + b.no + ' —', 'Bill ' + b.no + (ref ? ' (' + ref + ')' : '') + ' —'); if (c.narr !== j.narr) t.put('acc_journal', c); }
    t.audit('edit', 'pur_bills', b.no, 'supplier invoice no "' + (o || 'empty') + '" → "' + (ref || 'empty') + '"'); };
  F.act.billRefSave = id => { const v = F.val('brf'); F.run('brf', t => F.txBillRef(t, id, v), 'Number saved').then(ok => { if (ok) { F.close(); F.render(); } }); };

  /* ---------------- the save guard ---------------- */
  const dead = r => !r || r.void || ['cancelled', 'void', 'draft'].includes(r.status);
  const isNew = o => !o.del && o.rec && !F.get(o.col, o.rec.id);
  const DATED = /^(sal_(invoices|receipts|returns|deliveries)|pur_(bills|payments|grns|returns)|bnk_vouchers|prd_(logs|issues|misc|releases)|pay_(runs|advances|loans)|inv_adjust)$/;
  F.controlCheck = ops => { const hit = []; const add = (k, L) => { const md = F.ctl(k); if (md && md !== 'off') L.forEach(x => hit.push([md, x, k])); };
    add('jobDates', F.jobDateCheck(ops)); add('negStock', F.stockDateCheck(ops)); if (F.ctl('matFirst') !== 'off') add('matFirst', F.matCoverCheck(ops, true).map(x => F.ctl('matFirst') === 'block' ? x : x + ' If you save, the missing quantity stays on the list "Used but not issued" until its purchase is entered and issued.')); if (F.owedReleaseCheck) add('owedRel', F.owedReleaseCheck(ops));
    /* bills */
    const bills = ops.filter(o => o.col === 'pur_bills' && !o.del && !dead(o.rec) && !o.rec.opening);
    if (F.ctl('billDup') !== 'off') bills.forEach(o => { const b = o.rec, old = F.get('pur_bills', b.id), k = F.billRefKey(b.ref); if (!k || (old && F.billRefKey(old.ref) === k)) return;
      const twin = F.live('pur_bills').find(x => x.id !== b.id && x.party === b.party && F.billRefKey(x.ref) === k); if (twin) add('billDup', [`${F.pname(b.party)}'s bill number "${b.ref}" is already on ${twin.no} (${fd(twin.date)}, ${m(twin.total)}). Check it is not the same bill, or type the correct number. Next free number: ${F.nextBillRef(b.party)}.`]); });
    bills.filter(isNew).forEach(o => { const b = o.rec, st = (b.lines || []).filter(l => l.item);
      if (st.some(l => !l.grn) && !(F.party(b.party) || {}).sundry && !b.paidNow) add('billNoGrn', [`${b.no}: stock is billed without a GRN (${st.filter(l => !l.grn).slice(0, 3).map(l => (F.item(l.item) || {}).name).join(', ')}).`]); });
    if (F.ctl('priceDiff') !== 'off') ops.filter(o => ['pur_bills', 'pur_grns'].includes(o.col) && isNew(o) && !dead(o.rec) && !o.rec.opening).forEach(o => { const pc = +F.ctl('pricePct') || 25; (o.rec.lines || []).filter(l => l.item && l.rate && !(o.col === 'pur_bills' && l.grn)).forEach(l => { const av = F.avgCost(l.item, l.variant || ''); if (av > 0 && Math.abs(l.rate - av) * 100 / av > pc) add('priceDiff', [`${o.rec.no}: ${F.skuLabel(l.item, l.variant)} at ${m(l.rate)} — the average cost is ${m(Math.round(av))} (${l.rate > av ? '+' : ''}${Math.round((l.rate - av) * 100 / av)}%).`]); }); });
    /* received against an order */
    if (F.ctl('poOver') !== 'off') { const now = {}; ops.forEach(o => { if (o.col === 'pur_grns' && isNew(o) && o.rec.po) (o.rec.lines || []).forEach(l => { const k = o.rec.po + '#' + F.key(l.item, l.variant); now[k] = (now[k] || 0) + l.qty; }); if (o.col === 'pur_bills' && isNew(o)) (o.rec.lines || []).filter(l => l.po && !l.grn).forEach(l => { const k = l.po + '#' + F.key(l.item, l.variant); now[k] = (now[k] || 0) + l.qty; }); });
      Object.entries(now).forEach(([k, q]) => { const [pid, sk] = k.split('#'), po = F.get('pur_orders', pid); if (!po) return; const [it, va] = sk.split('|'), same = l => l.item === it && (l.variant || '') === (va || ''), ord = F.sum(po.lines.filter(same), l => l.qty);
        const got = F.sum(F.live('pur_grns').filter(g => g.po === pid), g => F.sum((g.lines || []).filter(same), l => l.qty)) + F.sum(F.live('pur_bills'), b => F.sum((b.lines || []).filter(l => l.po === pid && !l.grn && same(l)), l => l.qty));
        if (got + q > ord * (1 + (+F.ctl('poOverPct') || 0) / 100) + 1e-6) add('poOver', [`${po.no}: ${F.skuLabel(it, va)} — ordered ${F.qf(ord)}, received ${F.qf(F.q3(got + q))}.`]); }); }
    /* issued against the BOM of the whole job */
    if ((F.ctl('overIssue') !== 'off' || F.ctl('offBom') !== 'off') && F.jobNetMat) { const by = {}; ops.filter(o => o.col === 'prd_issues' && isNew(o) && !dead(o.rec) && o.rec.kind !== 'return').forEach(o => { const x = by[o.rec.job] || (by[o.rec.job] = {}); (o.rec.lines || []).filter(l => !l.allow).forEach(l => { x[l.item] = (x[l.item] || 0) + l.qty; }); });
      /* a note that is split or made smaller in the same save gives its quantity back — it is not issued twice (v3.33.3) */
      ops.filter(o => o.col === 'prd_issues' && o.rec && !o.del && !isNew(o) && o.rec.kind !== 'return' && by[o.rec.job]).forEach(o => { const was = F.get('prd_issues', o.rec.id), x = by[o.rec.job]; if (!was || dead(was)) return; const q = (r, m) => dead(r) ? 0 : F.sum((r.lines || []).filter(l => !l.allow && l.item === m), l => l.qty); Object.keys(x).forEach(m => { x[m] = F.q3(x[m] - Math.max(0, q(was, m) - q(o.rec, m))); if (!(x[m] > 0)) delete x[m]; }); });
      Object.entries(by).forEach(([jid, Q]) => { const j = F.job(jid); if (!j) return; const N = F.jobNetMat(jid), pc = +F.ctl('overIssuePct') || 0; if (!Object.keys(N.need || {}).length) return;
        Object.entries(Q).forEach(([it, q]) => { const need = N.need[it] || 0, iss = (N.iss[it] || 0) + q, i = F.item(it) || {}; if (!need) return add('offBom', [`${j.no}: ${i.name || i.code} is not on the BOM of this job's articles.`]);
          if (iss > need * (1 + pc / 100) + 0.0015) add('overIssue', [`${j.no}: ${i.name || i.code} — the BOM needs ${F.qf(F.q3(need))} ${i.unit || ''}, this makes ${F.qf(F.q3(iss))} issued (${F.qf(F.q3(iss - need))} more than needed).`]); }); }); }
    if (F.costMissing && F.ctl('costReady') !== 'off') { const jobs = new Map(); ops.filter(o => o.col === 'prd_releases' && isNew(o) && !dead(o.rec)).forEach(o => jobs.set(o.rec.job, o.rec.date)); ops.filter(o => ['sal_invoices', 'sal_deliveries'].includes(o.col) && isNew(o) && !dead(o.rec) && !o.rec.opening && !(o.rec.dns || []).length).forEach(o => (o.rec.lines || []).forEach(l => F.live('prd_releases').forEach(r => { const j = F.job(r.job); if (j && j.status === 'open' && r.lines.some(x => x.item === l.item && (x.variant || '') === (l.variant || ''))) jobs.set(j.id, o.rec.date); })));
      jobs.forEach((d, id) => { const M = F.costMissing(id, d); if (M.length) add('costReady', [`${F.jno(id)}: the cost is not complete — ${M.slice(0, 4).join('; ')}. The profit you see now may be too high.`]); }); }
    /* staff: how far back */
    const sb = +F.ctl('staffBack') || 0; if (sb && !own()) { const lim = F.addDays(today(), -sb); ops.filter(o => DATED.test(o.col) && isNew(o) && !dead(o.rec) && !o.rec.opening && o.rec.date && o.rec.date < lim).forEach(o => hit.push(['owner', `${o.rec.no || F.COLS[o.col] || 'Entry'} is dated ${fd(o.rec.date)} — staff can enter only the last ${sb} days.`, 'staffBack'])); }
    return hit; };

  F.controlGate = async ops => {
    if (!F.fid || F.S._secSkip) return;
    ops.filter(o => o.col === 'sys_settings' && ((o.rec || {}).id || o.id) === 'control').forEach(() => { if (!own()) throw new Error('Only the owner can change the Control Centre'); });
    if (ops.every(o => /^sys_/.test(o.col))) return;
    const H = F.controlCheck(ops); if (!H.length) return;
    const no = H.filter(h => h[0] === 'block' || (h[0] === 'owner' && !own()));
    if (no.length) throw new Error(no[0][1] + (no[0][0] === 'owner' ? ' Only the owner can save this.' : '') + (no.length > 1 ? ` (and ${no.length - 1} more)` : ''));
    const r = await F.secAsk({ title: 'Check before saving', items: H.map(h => ['reason', h[1]]), reason: 'required', yes: 'Save anyway', no: 'Go back' });
    if (!r.ok) throw new Error('Not saved — nothing was changed');
    const doc = (ops.find(o => o.rec && !/^(sys_|acc_journal|inv_moves)/.test(o.col) && o.rec.no) || {}).rec || {};
    ops.push({ col: 'sys_audit', rec: { id: F.uid(), at: new Date().toISOString(), user: F.user || '', action: 'override', col: '', ref: doc.no || '', summary: ('Rule passed with a reason: ' + H.map(h => h[1]).join(' | ')).slice(0, 330) + ' — ' + String(r.reason || '').slice(0, 60) } });
  };

  /* ---------------- screens each role may open ---------------- */
  const KEEP = ['security', 'guide', 'dashboard', 'today', 'control'];
  const ra0 = F.routeAllowed; F.routeAllowed = id => { if (!ra0(id)) return false; if (own() || KEEP.includes(id)) return true; return !(((raw('control').hide || {})[F.role]) || []).includes(id); };

  /* ---------------- the Brain ---------------- */
  F.wageLow = () => { if (!F.ctl('minWage')) return []; const D = +F.ctl('minDay') || 0, M = +F.ctl('minMonth') || 0, lim = F.addDays(today(), -45), out = [];
    F.rows('pay_runs').filter(r => !dead(r) && r.to >= lim).forEach(r => (r.lines || []).forEach(l => { const e = F.get('mst_employees', l.emp) || {}, pay = (l.basic || 0) + (l.piece || 0) + (l.allow || 0);
      if (r.kind === 'monthly' || l.cat === 'monthly') { if (M && r.from.slice(8) === '01' && r.to === F.monthEnd(r.from) && !(l.noPay || l.absent) && pay && pay < M) out.push(`${r.no} · ${e.name || ''}: ${m(pay)} for the month (minimum ${m(M)})`); return; }
      let n = +l.days || 0; if (!n && r.from && r.to) for (let d = r.from; d <= r.to; d = F.addDays(d, 1)) { const x = (((F.get('pay_attendance', d) || {}).rows) || {})[l.emp]; if (x && x.s === 'P') n++; else if (x && x.s === 'H') n += 0.5; }
      if (D && n && pay && pay / n < D - 1) out.push(`${r.no} · ${e.name || ''}: ${m(Math.round(pay / n))} a day for ${n} day${n === 1 ? '' : 's'} (minimum ${m(D)})`); }));
    return out; };
  const scan0 = F.brainScan; if (scan0) F.brainScan = function () { const R = scan0.apply(this, arguments);
    try { const L = F.wageLow(); if (L.length) R.issues.push({ key: 'ct-wage', sev: 'warn', area: 'pay', t: `Pay below the minimum wage (${L.length})`, what: 'The pay for the days worked is less than the minimum set in the Control Centre. Check the attendance and the piece work first; if they are right, a top-up is due.', list: L, go: 'payroll' }); else if (F.ctl('minWage')) R.passed.push('Nobody was paid below the minimum wage'); } catch (e) { console.warn(e); }
    const off = raw('control').mute || []; if (off.length) R.issues = R.issues.filter(x => !off.includes(x.key)); return R; };

  /* ---------------- the screen ---------------- */
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const show = (s, v) => s.y === 'bool' ? (v ? 'Yes' : 'No') : s.y === 'money' ? 'Rs ' + m(v || 0) : s.y === 'mode' ? (MODE.find(x => x[0] === v) || ['', v])[1] : s.y === 'sel' ? (s.o.find(x => x[0] === v) || ['', v])[1] : Array.isArray(v) ? v.join(', ') : v === '' || v == null ? 'empty' : String(v);
  const draft = () => F.S._ctl || (F.S._ctl = {});
  const val = k => k in draft() ? draft()[k] : F.ctl(k);
  const field = s => { const v = val(s.k), at = `class="ctl" data-k="${s.k}" data-on="ctlSet" aria-label="${esc(s.t)}"`;
    if (s.y === 'bool') return `<select ${at}><option value="1" ${v ? 'selected' : ''}>Yes</option><option value="0" ${v ? '' : 'selected'}>No</option></select>`;
    if (s.y === 'mode' || s.y === 'sel') return `<select ${at}>${(s.y === 'mode' ? MODE : s.o).map(([a, b]) => `<option value="${a}" ${a === v ? 'selected' : ''}>${esc(b)}</option>`).join('')}</select>`;
    if (s.y === 'num' || s.y === 'money') return `<input ${at} type="number" step="any" min="${s.min ?? 0}" ${s.max != null ? `max="${s.max}"` : ''} value="${s.y === 'money' ? (v || 0) / 100 : (v ?? 0)}">`;
    return `<input ${at} type="text" value="${esc(Array.isArray(v) ? v.join(', ') : v ?? '')}">`; };
  const row = (s, area) => { const v = val(s.k), ch = s.k in draft(), rec = s.rec !== undefined && !same(v, s.rec);
    return `<div class="ctrow ${ch ? 'ch' : ''}"><div class="ctl-t"><b>${esc(s.t)}</b>${area ? ` <small class="muted">${esc(s.areaT)}</small>` : ''}${s.h ? `<small>${esc(s.h)}</small>` : ''}${rec ? `<small class="ctrec">Recommended: ${esc(show(s, s.rec))} <button class="btn sm" data-act="ctlRec" data-id="${s.k}">Use</button></small>` : ''}</div><div class="ctl-f">${field(s)}</div></div>`; };
  F.route('control', { title: 'Control Centre', owner: true, render() {
    if (!own()) return '<div class="card"><h2>🔒 Owner only</h2><p>Ask the owner to change these settings.</p></div>';
    const s = F.st('control', { tab: 'company', q: '' }), n = Object.keys(draft()).length, q = (s.q || '').toLowerCase().trim();
    const tabs = A.map(a => [a[0], a[1] + ' ' + a[2]]).concat([['screens', '👁 Screens by role'], ['brain', '🧠 Brain hints'], ['fixed', '🔒 Always on'], ['log', '🕘 Changes']]);
    let h = F.head('🎛 Control Centre', `<button class="btn" data-act="ctlDrop">Undo</button><button class="btn p" data-act="ctlSave">Save${n ? ' ' + n + ' change' + (n > 1 ? 's' : '') : ''}</button>`, 'Every rule of the system in one place. Nothing changes until you press Save, and every change is kept in the Audit Trail.')
      + `<div class="ctbar"><input id="ct_q" placeholder="Find a setting…" value="${esc(s.q || '')}" data-on="ctlQ"></div>`;
    if (q) { const L = ALL.filter(x => (x.t + ' ' + (x.h || '') + ' ' + x.areaT).toLowerCase().includes(q)); return h + `<div class="card">${L.map(x => row(x, true)).join('') || '<p class="muted">No setting matches.</p>'}</div>`; }
    h += `<div class="ctwrap"><nav class="ctnav">${tabs.map(([k, l]) => `<button data-act="tab" data-id="control|${k}" class="${k === s.tab ? 'on' : ''}">${l}</button>`).join('')}</nav><div class="ctbody">`;
    const a = A.find(x => x[0] === s.tab);
    if (a) { const modes = a[3].some(x => x.y === 'mode'); h += `<div class="card"><h3>${a[1]} ${esc(a[2])}</h3>${modes ? '<p class="muted sm"><b>Off</b> no check · <b>Warn</b> asks for a reason, then saves · <b>Owner only</b> staff are stopped · <b>Block</b> nobody can save it</p>' : ''}${a[3].map(x => row(x)).join('')}${a[4] ? `<div class="pa">${a[4].map(([r, l]) => `<a class="btn sm" href="#/${r}">${esc(l)} →</a>`).join(' ')}</div>` : ''}</div>`; }
    else if (s.tab === 'screens') { const hide = val('hide') || {}, roles = Object.keys(F.ROLES).filter(r => r !== 'owner'), role = roles.includes(s.role) ? s.role : roles[0], R = F.ROLES[role];
      h += `<div class="card"><h3>Screens by role</h3><p class="muted sm">Untick a screen to hide it from that role. Which records a role may change is set by the role itself.</p>${F.fld('Role', `<select data-on="ctlRole">${roles.map(r => `<option value="${r}" ${r === role ? 'selected' : ''}>${esc(F.roleLabel(r))}</option>`).join('')}</select>`)}<div class="ctscr">${F.MENU.map(g => { const its = g.items.filter(([id]) => !KEEP.includes(id) && F.routes[id] && !F.routes[id].owner && (!R.routes || R.routes.includes(id))); return its.length ? `<div><b>${esc(g.g)}</b>${its.map(([id, l]) => `<label><input type="checkbox" data-on="ctlHide" data-r="${role}" data-k="${id}" ${(hide[role] || []).includes(id) ? '' : 'checked'}> ${esc(l)}</label>`).join('')}</div>` : ''; }).join('')}</div></div>`; }
    else if (s.tab === 'brain') { const off = val('mute') || []; h += `<div class="card"><h3>Brain hints</h3><p class="muted sm">Untick a hint you don't need. Errors in money, stock and job costs are always shown.</p><div class="ctscr"><div>${MUTE.map(([k, l]) => `<label><input type="checkbox" data-on="ctlMute" data-k="${k}" ${off.includes(k) ? '' : 'checked'}> ${esc(l)}</label>`).join('')}</div></div></div>`; }
    else if (s.tab === 'fixed') h += `<div class="card"><h3>Always on</h3><p class="muted sm">These can't be switched off, because the books would stop being true.</p>${NEVER.map(([t, d]) => `<div class="ctrow"><div class="ctl-t"><b>🔒 ${esc(t)}</b><small>${esc(d)}</small></div></div>`).join('')}</div>`;
    else { const L = F.rows('sys_audit').filter(x => x.action === 'control').sort((x, y) => String(y.at).localeCompare(String(x.at))).slice(0, 200); h += `<div class="card"><h3>Changes</h3>${F.table([['When', x => esc(new Date(x.at).toLocaleString('en-GB'))], ['By', x => esc(F.who ? F.who(x.user) : x.user)], ['Change', x => esc(x.summary)]], L, { empty: 'No changes yet.', noStamp: true })}</div>`; }
    return h + '</div></div>'; } });

  const put = (k, v) => { const D = draft(); if (same(v, k in REG ? F.ctl(k) : (raw('control')[k] || (k === 'hide' ? {} : [])))) delete D[k]; else D[k] = v; };
  /* only the Save button changes while typing — the page is not redrawn, so a click on Save right after typing is never lost */
  const bar = () => { const n = Object.keys(draft()).length, b = document.querySelector('[data-act="ctlSave"]'); if (b) b.textContent = 'Save' + (n ? ' ' + n + ' change' + (n > 1 ? 's' : '') : ''); };
  F.on.ctlSet = t => { const s = REG[t.dataset.k]; let v = t.value; if (s.y === 'bool') v = v === '1'; else if (s.y === 'num' || s.y === 'money') { v = +v; if (!isFinite(v)) v = 0; const lo = s.min ?? 0; if (v < lo || (s.max != null && v > s.max)) { F.toast(`${s.t}: ${lo} to ${s.max ?? 'any'}`, 'err'); F.render(); return; } if (s.y === 'money') v = Math.round(v * 100); } else if (s.y === 'list') { v = v.split(',').map(x => x.trim()).filter(Boolean); if (!v.length) { F.toast('The list can\'t be empty', 'err'); F.render(); return; } } else if (s.y === 'text') v = v.trim(); put(s.k, v); const r = t.closest('.ctrow'); if (r) r.classList.toggle('ch', s.k in draft()); bar(); };
  F.on.ctlQ = t => { F.st('control').q = t.value; F.render(); };
  F.on.ctlRole = t => { F.st('control').role = t.value; F.render(); };
  F.on.ctlHide = t => { const H = F.clone(val('hide') || {}), r = t.dataset.r, S = new Set(H[r] || []); if (t.checked) S.delete(t.dataset.k); else S.add(t.dataset.k); if (S.size) H[r] = [...S].sort(); else delete H[r]; put('hide', H); F.render(); };
  F.on.ctlMute = t => { const S = new Set(val('mute') || []); if (t.checked) S.delete(t.dataset.k); else S.add(t.dataset.k); put('mute', [...S].sort()); F.render(); };
  F.act.ctlRec = k => { put(k, REG[k].rec); F.render(); };
  F.act.ctlDrop = () => { F.S._ctl = {}; F.render(); };
  F.txControl = (t, ch) => { if (!own()) throw new Error('Only the owner can change the Control Centre'); const docs = {};
    Object.entries(ch).forEach(([k, v]) => { const s = REG[k], d = s ? s.d : 'control', o = docs[d] || (docs[d] = F.clone(raw(d))), ps = k.split('.'); let x = o; if (ps.length > 1) { const cur = k.startsWith('ap.') ? F.sec().ap : F.settings()[ps[0]]; o[ps[0]] = Object.assign({}, cur || {}, o[ps[0]] || {}); x = o[ps[0]]; } const old = s ? F.ctl(k) : (raw('control')[k] || ''); x[ps[ps.length - 1]] = v;
      if (s && s.stamp && (s.stampIf ? v === s.stampIf : v) && !o[s.stamp]) o[s.stamp] = today();
      if (s && s.from) o.costFrom = today();   /* costing rules count from the day they are changed; earlier days keep the old rule */
      if (k === 'matFirst') { const M = docs.main || (docs.main = F.clone(raw('main'))); M.matBeforeProd = v !== 'off'; }
      t.audit('control', 'sys_settings', k, s ? `${s.t}: ${show(s, old)} → ${show(s, v)}` : k === 'hide' ? 'Screens by role: ' + (Object.entries(v).map(([r, L]) => F.roleLabel(r) + ' can\'t open ' + L.join(', ')).join('; ') || 'all shown') : 'Brain hints hidden: ' + (v.join(', ') || 'none')); });
    Object.values(docs).forEach(o => t.put('sys_settings', o)); };
  F.act.ctlSave = () => { const D = draft(), ks = Object.keys(D); if (!ks.length) return F.toast('Nothing was changed'); F.run('ctl', t => F.txControl(t, D), 'Settings saved').then(ok => { if (ok) { F.S._ctl = {}; F.render(); } }); };
})(window.F);
