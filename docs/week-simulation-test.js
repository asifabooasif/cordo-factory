(async () => {
  const out = { steps: [], log: [] }, step = n => { out.steps.push(n + (T.errs.length ? ' ERR: ' + T.errs.join(' | ') : ' ok')); if (T.errs.length) throw new Error(n + ': ' + T.errs.join(' | ')); };
  const W = ms => new Promise(r => setTimeout(r, ms || 60));
  const C = (code, name, cat, extra) => { F.act.itemEdit(); T.set('it_cat', cat); F.on.itCat(F.$('it_cat')); T.set('it_code', code); T.set('it_name', name); Object.entries(extra || {}).forEach(([k, v]) => T.set(k, v)); return T.act('itemSave'); };
  const snap = label => { const p = F.pnl('2026-11-30', '2026-12-05'); out.log.push([label, 'WIP ' + F.m(F.bal('1310')), 'FG ' + F.m(F.bal('1320')), 'Mat ' + F.m(F.bal('1300')), 'Absorbed 5291 ' + F.m(-F.bal('5291')), 'Profit ' + F.m(p.net)]); };
  try {
    /* ===================== MASTERS ===================== */
    const S = F.clone(F.get('sys_settings', 'main') || { id: 'main' }); Object.assign(S, { company: 'Lanka Slipper Works', address: 'Kandy Road, Kurunegala', phone: '037 222 3344' }); await F.run('s', t => { t.put('sys_settings', S); });
    await C('RM-EVA', 'EVA sheet 10mm', 'Raw Material', { it_unit: 'Sheet', it_buy: '850', it_min: '50' });
    await C('RM-PUS', 'PU sole pair', 'Raw Material', { it_unit: 'Pair', it_buy: '120', it_min: '100' });
    await C('AC-STR', 'Rubber strap', 'Accessory', { it_unit: 'Pcs', it_buy: '18' });
    await C('MS-THR', 'Thread roll', 'Miscellaneous', { it_unit: 'Roll', it_buy: '300', it_msub: 'Thread' });
    await C('MS-GLU', 'Rubber glue', 'Miscellaneous', { it_unit: 'Litre', it_buy: '1200', it_msub: 'Glue & chemicals' });
    await C('PK-CTN', 'Carton (6 pairs)', 'Packing', { it_unit: 'Pcs', it_buy: '55' });
    await C('MS-NYL', 'Nylon bag', 'Miscellaneous', { it_unit: 'Pcs', it_buy: '4', it_msub: 'Packing' });
    await C('MS-LBL', 'Size label', 'Miscellaneous', { it_unit: 'Pcs', it_buy: '1', it_msub: 'Labels' });
    await C('MS-PIN', 'Pins box', 'Miscellaneous', { it_unit: 'Box', it_buy: '150', it_msub: 'Pins' });
    await C('F001', 'Flat slipper', 'Finished Good', { it_sub: 'Flat', it_run: '6,7,7,8,8,9', it_cols: 'Black, Brown', it_price: '1650' });
    await C('P200', 'PU sandal', 'Finished Good', { it_sub: 'PU', it_run: '36-41', it_cols: 'Black', it_price: '2700' });
    step('items');
    const I = c => T.item(c), V = (c, col) => T.var(c, col);
    const bom = async (code, rows) => { const it = I(code); F.act.bomEdit(it.id); F.G.bom.rows = rows.map(r => ({ sku: I(r[0]).id + '|', qty: r[1], waste: r[2] || 0 })); await T.act('bomSave', it.id); };
    await bom('F001', [['RM-EVA', 0.1, 5], ['AC-STR', 2], ['MS-THR', 0.01], ['MS-GLU', 0.005], ['PK-CTN', 0.16667]]);
    await bom('P200', [['RM-PUS', 1, 2], ['AC-STR', 2], ['MS-GLU', 0.01], ['PK-CTN', 0.16667]]);
    step('BOMs');
    for (const [n, t] of [['Kamal Stores', 'customer'], ['Nimal Traders', 'customer'], ['Lanka Rubber', 'supplier'], ['Ceylon Packaging', 'supplier']]) { F.act.partyEdit(null, null, null, t); T.set('pt_name', n); T.set('pt_days', 30); await T.act('partySave'); }
    for (const [n, pt, rate, dept, tg, pc] of [['Sunil', 'daily', '1800', 'Production', 'direct'], ['Kamal W', 'daily', '1700', 'Production', 'direct'], ['Piyal', 'piece', '', 'Production', 'direct'], ['Saman', 'piece', '', 'Production', 'direct'], ['Dasun', 'dailysal', '2200', 'Production', 'direct', true], ['Ruwan (supervisor)', 'monthly', '60000', 'Production', 'direct'], ['Mala (office)', 'monthly', '45000', 'Administration', 'adm']]) { F.act.empEdit(); T.set('em_name', n); T.set('em_pt', pt); F.on.emPt(F.$('em_pt')); T.set('em_rate', rate); T.set('em_dept', dept); T.set('em_tg', tg); if (F.$('em_pc')) F.$('em_pc').checked = !!pc; if (F.$('em_epf')) F.$('em_epf').checked = true; await T.act('empSave'); }
    for (const [n, r, sq] of [['Cutting', '8', '1'], ['Stitching', '12', '2'], ['Pasting', '10', '3'], ['Packing', '4', '4']]) { F.act.opEdit(); T.set('op_name', n); T.set('op_rate', r); if (F.$('op_seq')) T.set('op_seq', sq); await T.act('opSave'); }
    const OP = n => F.rows('mst_operations').find(o => o.name === n);
    location.hash = '#/operations'; F.st('operations').tab = 'cats'; F.st('operations').eff = '2026-11-30'; F.render();
    await T.act('prRm', 'PU|' + OP('Stitching').id); F.render();
    F.$$('.prr').forEach(x => { const r = { Flat: { Cutting: 8, Stitching: 12, Pasting: 10, Packing: 4 }, PU: { Cutting: 10, Pasting: 14, Packing: 5 } }[x.dataset.c]; if (r) { const nm = (F.get('mst_operations', x.dataset.op) || {}).name; if (r[nm] != null) x.value = r[nm]; } }); await T.act('prSaveRates');
    out.process = ['F001', 'P200'].map(c => [c, F.processOf(I(c).id, '2026-12-01').map(x => (F.get('mst_operations', x.op) || {}).name + ' ' + F.m(x.rate)).join(', '), F.labourPerPair(I(c).id, '2026-12-01')]);
    step('parties, staff, operations & processes');
    /* misc amounts */
    location.hash = '#/misc'; F.st('misc').tab = 'rates'; F.render(); F.$$('.mcat').forEach(x => { x.value = { Flat: '3', PU: '4.5' }[x.dataset.c] || ''; }); await T.act('miscRatesSave'); step('misc amounts');
    out.std = ['F001', 'P200'].map(c => [c, F.bomCostPair(I(c)), F.miscRateOf(I(c))]);

    /* ===================== OPENING 30 Nov ===================== */
    location.hash = '#/opening'; F.render(); F.on.obDateAuto({ value: '2026-11-30' }); await W(200);
    const st = F.st('opening');
    F.act.obGo('acc'); F.G.ob.rows = [{ a: '1000', dr: 15000000 }, { a: '1100', dr: 120000000 }]; await T.act('obPost2', 'acc');
    F.act.obGo('cust'); F.G.ob.rows = [{ p: T.party('Kamal Stores').id, ref: 'K-OLD-88', d: '2026-11-10', amt: 8500000 }]; await T.act('obPost2', 'cust');
    F.act.obGo('supp'); F.G.ob.rows = [{ p: T.party('Lanka Rubber').id, ref: 'LR-501', d: '2026-11-20', amt: 14000000 }]; await T.act('obPost2', 'supp');
    F.act.obGo('stock'); F.G.ob.rows = [['RM-EVA', 150, 85000], ['RM-PUS', 300, 12000], ['AC-STR', 1500, 1800], ['MS-THR', 40, 30000], ['MS-GLU', 20, 120000], ['PK-CTN', 300, 5500], ['MS-NYL', 2000, 400], ['MS-LBL', 3000, 100], ['MS-PIN', 10, 15000]].map(r => ({ sku: I(r[0]).id + '|', qty: r[1], rate: r[2] })); await T.act('obPost2', 'stock');
    F.act.faNew(); T.set('fa_n', 'Cutting press 25T'); T.set('fa_cat', 'machinery'); F.on.faCat(F.$('fa_cat')); T.set('fa_c', '900000'); T.set('fa_d', '2024-12-01'); T.set('fa_pay', 'opening'); F.on.faPay(F.$('fa_pay')); T.set('fa_od', '180000'); await T.act('faSave');
    F.act.faNew(); T.set('fa_n', 'Sole moulds set'); T.set('fa_cat', 'moulds'); F.on.faCat(F.$('fa_cat')); T.set('fa_c', '360000'); T.set('fa_d', '2025-11-01'); T.set('fa_pay', 'opening'); F.on.faPay(F.$('fa_pay')); T.set('fa_od', '130000'); await T.act('faSave');
    const P0 = F.openingPosition(); out.opening = [F.sum(P0.own, x => x[1]), F.sum(P0.owe, x => x[1]), P0.net, P0.eq3200];
    await T.act('obCap'); step('opening balances'); out.cap = [F.bal('3200'), -F.bal('3000')];
    /* fixed costs */
    location.hash = '#/recurring'; F.render();
    for (const [n, a, m, mode, j] of [['Factory rent', '5220', '75000', 'accrue', true], ['Electricity (estimate)', '5210', '60000', 'budget', true], ['Security service', '5200', '30000', 'pay', true], ['Office internet', '6020', '8000', 'accrue', false]]) { F.act.recEdit(); T.set('re_n', n); T.set('re_a', a); T.set('re_m', m); T.set('re_mode', mode); if (F.$('re_p')) T.set('re_p', '1100'); F.$('re_j').checked = j; await T.act('recSave'); }
    F.st('recurring').m = '2026-12'; F.render(); out.fixedDec = [F.fixedForMonth('2026-12').fixed, F.fixedForMonth('2026-12').salaries, F.workDaysMonth('2026-12-01'), F.dailyFixedRate('2026-12')]; step('fixed costs');

    /* ===================== MON 30 Nov ===================== */
    F.act.billNew(); T.combo('bl_p', T.party('Lanka Rubber').id); T.set('bl_ref', 'LR-610'); T.set('bl_d', '2026-11-30'); F.G.bls.rows = [{ sku: I('RM-EVA').id + '|', qty: 100, rate: 90000 }, { sku: I('AC-STR').id + '|', qty: 1000, rate: 2000 }]; await T.act('billSave'); step('Mon: bill EVA & straps');
    out.avgEva = F.avgCost(I('RM-EVA').id, '');
    F.act.jobNew(); T.set('jb_d', '2026-11-30'); T.set('jb_t', 'Kamal order'); T.combo('jb_c', T.party('Kamal Stores').id); T.set('jb_due', '2026-12-05'); F.G.jb.rows = [{ sku: I('F001').id + '|' + V('F001', 'Black').id, packs: 60 }, { sku: I('F001').id + '|' + V('F001', 'Brown').id, packs: 40 }]; F.act.jobReview(); out.reviewJ1 = (F.$('mw').querySelector('.jpb') || {}).innerText; await T.act('jobCreate2', 'all');
    F.act.jobNew(); T.set('jb_d', '2026-11-30'); T.set('jb_t', 'PU stock run'); F.G.jb.rows = [{ sku: I('P200').id + '|' + V('P200', 'Black').id, packs: 30 }]; F.act.jobReview(); await T.act('jobCreate2', 'all'); step('Mon: 2 jobs created & issued');
    const J1 = F.rows('prd_jobs').find(j => j.title === 'Kamal order'), J2 = F.rows('prd_jobs').find(j => j.title === 'PU stock run');
    snap('Mon after issue');
    /* attendance Mon–Sat */
    const days = ['2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05'];
    const att = { Sunil: 'PPPPPP', 'Kamal W': 'PPPAPH', Dasun: 'PPPPPP', 'Ruwan (supervisor)': 'PPPPPP', 'Mala (office)': 'PPPPPH' };
    for (let i = 0; i < 6; i++) { const sh = F.st('attendance'); sh.d = days[i]; sh.tab = 'day'; location.hash = '#/attendance'; F.render(); F.$$('.att_s').forEach(x => { const n = (F.emp(x.dataset.e) || {}).name; x.value = att[n] ? att[n][i] : ''; }); F.$$('.att_o').forEach(x => { x.value = (F.emp(x.dataset.e) || {}).name === 'Sunil' && i < 3 ? '2' : ''; }); await T.act('attSave'); }
    step('attendance Mon–Sat');
    /* production plan per day: [day, emp, job, sku, op, pairs] */
    const B = I('F001').id + '|' + V('F001', 'Black').id, R = I('F001').id + '|' + V('F001', 'Brown').id, PU = I('P200').id + '|' + V('P200', 'Black').id;
    const plan = [
      [0, 'Piyal', J1, B, 'Cutting', 360], [0, 'Saman', J1, R, 'Cutting', 240], [0, 'Sunil', J2, PU, 'Cutting', 180],
      [1, 'Piyal', J1, B, 'Stitching', 200], [1, 'Saman', J1, R, 'Stitching', 240], [1, 'Kamal W', J2, PU, 'Pasting', 180], [1, 'Dasun', J1, B, 'Pasting', 120],
      [2, 'Piyal', J1, B, 'Stitching', 160], [2, 'Dasun', J1, B, 'Pasting', 240], [2, 'Saman', J1, R, 'Pasting', 240], [2, 'Sunil', J2, PU, 'Packing', 180],
      [3, 'Saman', J1, B, 'Packing', 360], [3, 'Piyal', J1, R, 'Packing', 120],
      [4, 'Piyal', J1, R, 'Packing', 120]
    ];
    for (let d = 0; d < 5; d++) { const rows = plan.filter(p => p[0] === d); if (!rows.length) continue; F.act.logNew(); T.set('pl_d', days[d]); if (F.$('pl_auto')) T.set('pl_auto', true); F.G.pl.rows = rows.map(p => ({ emp: T.emp(p[1]).id, job: p[2].id, sku: p[3], op: OP(p[4]).id, pairs: p[5] })); await T.act('logSave'); step('production day ' + (d + 1)); snap('after production ' + days[d]); }
    out.released = [J1, J2].map(j => [j.no, F.jobReleased(j.id), j.pairs, F.rows('prd_releases').filter(r => r.job === j.id).map(r => r.date + ' ' + r.pairs + 'prs ' + F.m(r.value))]);
    /* Tue: expenses */
    F.act.vNew('payment'); T.set('vc_d', '2026-12-01'); T.set('vc_acc', '1000'); T.set('vc_payee', 'Fuel station'); F.G.vc.rows = [{ a: '5280', amt: 450000, memo: 'Generator diesel' }, { a: '6050', amt: 150000, memo: 'Tea for staff' }]; T.set('va_mode', 'pairs'); F.on.allocMode(F.$('va_mode')); await T.act('vSave', 'payment'); step('Tue: diesel to all jobs, tea admin');
    F.act.vNew('payment'); T.set('vc_d', '2026-12-02'); T.set('vc_acc', '1000'); T.set('vc_payee', 'Printer'); F.G.vc.rows = [{ a: '5240', amt: 300000, memo: 'Brown colour logo print' }]; T.set('va_mode', 'arts'); F.on.allocMode(F.$('va_mode')); T.combo('va_ajob', J1.id); F.on.allocArtJob(F.$('va_ajob')); F.$$('.va_art').forEach(x => x.checked = x.value === R); await T.act('vSave', 'payment'); step('Wed: print for Brown only');
    F.act.vNew('payment'); T.set('vc_d', '2026-12-03'); T.set('vc_acc', '1000'); T.set('vc_payee', 'Mechanic'); F.G.vc.rows = [{ a: '5230', amt: 250000, memo: 'Press repair' }]; await T.act('vSave', 'payment'); step('Thu: repair not allocated');
    /* Thu: sales */
    F.act.dnNew(); T.combo('dn_p', T.party('Kamal Stores').id); T.set('dn_d', '2026-12-03'); F.G.dn.rows = [{ sku: B, qty: 60 }]; await T.act('dnSave');
    const dn = F.rows('sal_deliveries').slice(-1)[0]; F.act.invFromDn(dn.id); T.set('iv_d', '2026-12-03'); F.G.iv.rows.forEach(r => { r.price = 165000; r.disc = 0; }); await T.act('invSave'); step('Thu: deliver & invoice 60 packs Black');
    F.act.invNew(); T.combo('iv_p', T.party('Nimal Traders').id); T.set('iv_d', '2026-12-04'); F.G.iv.rows = [{ sku: PU, qty: 20, price: 270000 }]; await T.act('invSave'); step('Fri: invoice 20 packs PU');
    F.act.rcNew(T.party('Kamal Stores').id); T.set('rc_d', '2026-12-04'); T.set('rc_amt', '120000'); F.on.rcAmt(); T.set('rc_m', 'cheque'); T.set('rc_cno', '456789'); T.set('rc_cb', 'BOC'); T.set('rc_cd', '2026-12-10'); await T.act('rcSave'); step('Fri: cheque from Kamal');
    F.act.rcNew(T.party('Nimal Traders').id); T.set('rc_d', '2026-12-05'); T.set('rc_amt', '30000'); F.on.rcAmt(); T.set('rc_m', 'cash'); T.set('rc_acc', '1000'); await T.act('rcSave'); step('Sat: cash from Nimal');
    F.act.payNew(T.party('Lanka Rubber').id); T.set('py_d', '2026-12-05'); T.set('py_amt', '140000'); F.on.pyAmt(); T.set('py_m', 'cash'); F.on.pyM(F.$('py_m')); T.set('py_acc', '1100'); await T.act('paySave'); step('Sat: pay Lanka Rubber old bill');
    /* Sat: misc count, fixed costs, payroll */
    const nyl = F.stock(I('MS-NYL').id, ''); F.act.adjNew('count'); T.set('aj_date', '2026-12-05'); T.set('aj_reason', 'Saturday misc count'); F.G.adj.rows = F.skus(i => i.cat === 'Miscellaneous' && !F.miscMeasured().has(i.id)).map(s => ({ sku: s.item + '|', counted: F.stock(s.item, '').qty - (s.item === I('MS-NYL').id ? 40 : 0) })); await T.act('adjSave', 'count'); step('Sat: misc count (40 nylon bags short)');
    location.hash = '#/recurring'; F.st('recurring').m = '2026-11'; F.st('recurring').tab = 'daily'; F.render(); T.set('ab_to', '2026-11-30'); await T.act('abRun'); if (/Nothing to charge/.test(T.errs[T.errs.length - 1] || '')) T.errs.pop();
    F.st('recurring').m = '2026-12'; F.render(); T.set('ab_to', '2026-12-05'); await T.act('abRun'); if (/Nothing to charge/.test(T.errs[T.errs.length - 1] || '')) T.errs.pop(); step('Sat: daily fixed rate charged Mon–Sat'); snap('after fixed rate');
    out.absorb = F.rows('prd_absorb').map(x => [x.date, F.m(x.rate), F.m(x.total)]);
    F.act.wrNew(); T.set('wr_t', 'Weekly'); T.set('wr_f', '2026-11-30'); T.set('wr_to', '2026-12-05'); T.set('wr_d', '2026-12-05'); F.act.wrLoad(); await T.act('wrBuild'); await W(150);
    const wr = F.rows('pay_runs').find(r => r.kind === 'wage'); F.act.runOpen(wr.id); await T.act('runPost', wr.id); step('Sat: wage run posted');
    out.wage = wr.lines.map(l => [F.ename(l.emp), l.days, F.m(l.basic), F.m(l.piece), F.m(l.ot), F.m(l.gross), F.m(l.net)]);
    F.act.dsNew(); T.combo('ds_e', T.emp('Dasun').id); T.set('ds_f', '2026-11-30'); T.set('ds_t', '2026-12-05'); F.on.dsUpd(); T.set('ds_acc', '1000'); await T.act('dsSave'); step('Sat: Dasun daily salary paid');
    location.hash = '#/payroll'; F.st('payroll').tab = 'pay'; F.render(); F.$$('.pic').forEach(x => x.checked = true); T.set('pi_acc', '1000'); T.set('pi_m', 'cash'); await T.act('piPay'); step('Sat: wages paid in cash');
    snap('after payroll');
    /* job 2 done -> complete */
    await T.act('jobComplete', J2.id); step('Sat: PU job completed');
    snap('end of week');

    /* November month end (books started 30 Nov): fixed costs for the 1 working day, depreciation */
    location.hash = '#/recurring'; F.st('recurring').m = '2026-11'; F.st('recurring').tab = 'month'; F.render(); await T.act('recPost'); step('Nov fixed costs posted (prorated) & accruals cleared');
    out.novFixed = F.rows('acc_journal').filter(j => j.src && j.src.t === 'recurring' && j.date === '2026-11-30').map(j => [j.narr, F.m(j.total)]);
    F.st('assets').m = '2026-11'; location.hash = '#/assets'; F.render(); await T.act('faDep'); step('Nov depreciation');
    out.novCheck = (() => { const p = F.pnl('2026-11-30', '2026-11-30'); return { booked: F.m(p.prod + (-F.drBal({ a: '5291', from: '2026-11-30', to: '2026-11-30' }))), absorbed: F.m(-F.drBal({ a: '5291', from: '2026-11-30', to: '2026-11-30' })), notOnJobs: F.m(p.prod), acc2310: F.m(F.bal('2310')) }; })();
    await T.act('jobComplete', J1.id); step('Sat: Kamal order completed'); snap('after completing JOB-1');
    /* ===================== THE BOOKS AFTER ONE WEEK ===================== */
    const from = '2026-11-30', to = '2026-12-05', p = F.pnl(from, to);
    const acc = (a, f, t2) => F.drBal({ a, from: f || from, to: t2 || to });
    const prodHeads = F.rows('acc_accounts').filter(a => (a.grp === 'Cost of production' || a.grp === 'Factory overheads') && a.code !== '5291');
    out.prodIncurred = prodHeads.map(a => [a.code + ' ' + a.name, acc(a.code)]).filter(x => x[1]);
    out.pnl = { rev: p.rev, cos: p.cos, prod: p.prod, gross: p.gross, oth: p.oth, opex: p.opex, net: p.net, absorbed: -acc('5291'), incurred: F.sum(out.prodIncurred, x => x[1]), cogs: acc('5400'), adj: acc('5390') };
    out.balances = Object.fromEntries(['1000', '1100', '1110', '1200', '1300', '1310', '1320', '2000', '2100', '2200', '2210', '2300', '3000', '3200', '1400', '1403', '1410'].map(a => [a, F.bal(a)]));
    out.jobs = [J1, J2].map(j => [j.no, F.get('prd_jobs', j.id).status, F.jobArticleCost(j.id).map(a => [a.va.color || a.it.code, a.pairs, F.m(a.mat), F.m(a.labour), F.m(a.oh), F.m(a.total), F.m(a.perPair)]), F.m(F.wipBal(j.id))]);
    out.fg = F.skus(i => i.cat === F.FG).map(s => [s.label, F.stock(s.item, s.variant).qty, F.m(F.stock(s.item, s.variant).value), F.m(F.avgCost(s.item, s.variant))]);
    out.misc = (() => { const b = F.miscBrain(from, to); return [b.verdict, F.m(b.charged), F.m(b.used), F.m(b.bought), F.m(b.close)]; })();
    out.costflow = F.costFlow(from, to); out.plText = F.REPORTS.pl.f(from, to).replace(/<[^>]+>/g, ' | ').replace(/(\s*\|\s*)+/g, ' | ').slice(0, 2600);
    out.checks = F.checks(from, to).map(c => (c.ok ? 'OK ' : c.warn ? 'WARN ' : 'ERR ') + c.t + ' — ' + c.d);
    const L = F.lines(); out.tb = [F.sum(L, l => l.dr), F.sum(L, l => l.cr)];
    out.bs = F.REPORTS.bs.f(from, to).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').slice(-200);
    out.weekPL = (() => { const p = F.pnl(from, to); return { sales: F.m(p.rev), cogs: F.m(p.cos), notOnJobs: F.m(p.prod), gross: F.m(p.gross), opex: F.m(p.opex), net: F.m(p.net) }; })();
    out.ins = F.insights().map(x => x.lvl + ' ' + x.title);

    /* ===================== DECEMBER MONTH END: book & pay every fixed cost ===================== */
    const rec = n => F.rows('acc_recurring').find(r => r.name === n);
    location.hash = '#/recurring'; F.st('recurring').m = '2026-12'; F.st('recurring').tab = 'month'; F.render();
    out.dec0 = { accrued: F.m(F.sum(Object.values(F.fixedAccrued('2026-12')))), todo: (F.$('view').querySelector('.mch .bd') || {}).innerText };
    F.act.fxPay(rec('Factory rent').id); T.set('fp_d', '2026-12-05'); T.set('fp_a', '75000'); T.set('fp_acc', '1100'); T.set('fp_r', 'rent Dec'); await T.act('fxPayGo', rec('Factory rent').id); step('Dec 5: rent paid in advance (before booking)');
    out.rentAdv = F.m(F.bal('2300'));
    F.act.fxBook(rec('Factory rent').id); T.set('fb_d', '2026-12-31'); await T.act('fxBookGo', rec('Factory rent').id); step('Dec 31: rent booked');
    F.act.fxPay(rec('Security service').id); T.set('fp_d', '2026-12-31'); T.set('fp_a', '30000'); T.set('fp_acc', '1000'); await T.act('fxPayGo', rec('Security service').id); step('Dec 31: security paid & booked');
    F.act.fxBill(rec('Electricity (estimate)').id + '|cash'); await W(80); T.set('vc_d', '2026-12-31'); T.set('vc_acc', '1100'); F.G.vc.rows = [{ a: '5210', memo: 'CEB bill Dec', amt: 6420000 }]; await T.act('vSave', 'payment'); await W(300); step('Dec 31: CEB bill paid (64,200, estimate 60,000)');
    F.act.fxBook(rec('Office internet').id); T.set('fb_d', '2026-12-31'); await T.act('fxBookGo', rec('Office internet').id); step('Dec 31: internet booked');
    /* double booking guard */
    F.act.vNew('payment'); T.set('vc_d', '2026-12-31'); T.set('vc_acc', '1100'); F.G.vc.rows = [{ a: '5220', amt: 7500000, memo: 'rent again' }]; await T.act('vSave', 'payment'); out.guard = T.errs.pop() || 'NOT REFUSED'; F.close();
    /* December salaries & depreciation */
    F.act.msNew(); T.set('ms_m', '2026-12'); T.set('ms_d', '2026-12-31'); await T.act('msBuild'); await W(150); const ms = F.rows('pay_runs').find(r => r.kind === 'monthly'); F.act.runOpen(ms.id); await T.act('runPost', ms.id); step('Dec 31: monthly salaries posted');
    location.hash = '#/payroll'; F.st('payroll').tab = 'pay'; F.render(); F.$$('.pic').forEach(x => x.checked = true); T.set('pi_d', '2026-12-31'); T.set('pi_acc', '1100'); T.set('pi_m', 'bank'); await T.act('piPay'); step('Dec 31: salaries paid by bank');
    F.st('assets').m = '2026-12'; location.hash = '#/assets'; F.render(); await T.act('faDep'); step('Dec 31: depreciation');
    location.hash = '#/recurring'; F.st('recurring').m = '2026-12'; F.st('recurring').tab = 'month'; F.render();
    out.dec1 = { accruedLeft: F.m(F.sum(Object.values(F.fixedAccrued('2026-12')))), b2310: F.m(F.bal('2310')), b2300: F.m(-F.bal('2300')), todo: (F.$('view').querySelector('.mch .bd') || {}).innerText, rows: F.$$('.fxtab tr').slice(1).map(tr => tr.innerText.replace(/\s+/g, ' ').slice(0, 140)) };
    const pd = F.pnl('2026-12-01', '2026-12-31'), heads = ['5135', '5200', '5210', '5220', '5260', '6000', '6020'].map(a => [a, F.m(F.drBal({ a, from: '2026-12-01', to: '2026-12-31' }))]);
    out.decPL = { heads, absorbed: F.m(-F.drBal({ a: '5291', from: '2026-12-01', to: '2026-12-31' })), notOnJobs: F.m(pd.prod), net: F.m(pd.net) };
    out.decChecks = F.checks('2026-12-01', '2026-12-31').filter(c => !c.ok || /past months/.test(c.t)).map(c => (c.warn ? 'WARN ' : 'ERR ') + c.t + ' — ' + c.d);
    out.dbg = { nov: F.fixedAccrued('2026-11'), novAbs: F.rows('prd_absorb').map(x=>x.date), fxs: F.rows('acc_journal').filter(j => j.src && /^FXS/.test(j.src.id || '')).map(j => j.src.id + ' ' + F.m(j.total) + ' ' + j.date), st: F.get('sys_settings', 'fxsettle'), acc: F.fixedAccrued('2026-12'), warns: (window.__w || []) };
    const L2 = F.lines(); out.tb2 = [F.sum(L2, l => l.dr), F.sum(L2, l => l.cr)];
  } catch (e) { out.err = e.message; out.stack = (e.stack || '').slice(0, 400); }
  out.errs = T.errs; out.toasts = (T.toasts || []).slice(-6);
  return out;
})()
