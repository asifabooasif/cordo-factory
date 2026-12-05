(async () => {
  const out = { steps: [] }, step = (n) => { out.steps.push(n + (T.errs.length ? ' ERR: ' + T.errs.join(' | ') : ' ok')); if (T.errs.length) throw new Error(n + ': ' + T.errs.join(' | ')); };
  const C = (code, name, cat, extra) => { F.act.itemEdit(); T.set('it_cat', cat); F.on.itCat(F.$('it_cat')); T.set('it_code', code); T.set('it_name', name); Object.entries(extra || {}).forEach(([k, v]) => T.set(k, v)); return T.act('itemSave'); };
  try {
    /* ---------- masters ---------- */
    await C('RM-EVA', 'EVA sheet 10mm', 'Raw Material', { it_unit: 'Sheet', it_buy: '800' });
    await C('AC-STR', 'Strap', 'Accessory', { it_unit: 'Pcs', it_buy: '20' });
    await C('MS-THR', 'Thread roll', 'Miscellaneous', { it_unit: 'Roll', it_buy: '300', it_msub: 'Thread' });
    await C('PK-CTN', 'Carton (holds 6 pairs)', 'Packing', { it_unit: 'Pcs', it_buy: '60' });
    await C('F001', 'Flat slipper', 'Finished Good', { it_run: '6,7,7,8,8,9', it_price: '', it_cols: 'Black, Brown', it_cost: '' });
    step('items');
    const f = T.item('F001'); if (f.pack !== 6) throw new Error('pack ' + f.pack);
    F.act.bomEdit(f.id); F.G.bom.rows = [{ sku: T.item('RM-EVA').id + '|', qty: 0.1, waste: 5 }, { sku: T.item('AC-STR').id + '|', qty: 2 }, { sku: T.item('MS-THR').id + '|', qty: 0.01 }, { sku: T.item('PK-CTN').id + '|', qty: 0.16667 }]; await T.act('bomSave', f.id); step('bom');
    for (const [n, t] of [['Kamal Stores', 'customer'], ['Nimal Traders', 'customer'], ['Lanka Rubber', 'supplier']]) { F.act.partyEdit(null, null, null, t); T.set('pt_name', n); T.set('pt_days', 30); await T.act('partySave'); }
    for (const [n, pt, rate, dept] of [['Sunil', 'daily', '1500', 'Production'], ['Ruwan', 'monthly', '45000', 'Production'], ['Piyal', 'piece', '', 'Production'], ['Office Mala', 'monthly', '60000', 'Administration']]) { F.act.empEdit(); T.set('em_name', n); T.set('em_pt', pt); T.set('em_rate', rate); T.set('em_dept', dept); await T.act('empSave'); }
    for (const [n, r] of [['Cutting', '10'], ['Pasting', '15']]) { F.act.opEdit(); T.set('op_name', n); T.set('op_rate', r); await T.act('opSave'); }
    step('masters');

    /* ---------- opening ---------- */
    location.hash = '#/opening'; F.render(); T.set('ob_date', '2026-11-01'); await T.act('obDate');
    const st = F.st('opening');
    st.tab = 'acc'; F.render(); F.G.ob.rows = [{ a: '1100', dr: 50000000 }, { a: '1000', dr: 5000000 }, { a: '2100', cr: 1500000 }]; await T.act('obPost', 'acc');
    st.tab = 'cust'; F.render(); F.G.ob.rows = [{ p: T.party('Kamal Stores').id, ref: 'OLD-11', d: '2026-10-05', amt: 10000000 }]; await T.act('obPost', 'cust');
    st.tab = 'supp'; F.render(); F.G.ob.rows = [{ p: T.party('Lanka Rubber').id, ref: 'LR-9', d: '2026-10-20', amt: 6000000 }]; await T.act('obPost', 'supp');
    st.tab = 'stock'; F.render(); F.G.ob.rows = [{ sku: T.item('RM-EVA').id + '|', qty: 100, rate: 80000 }, { sku: T.item('PK-CTN').id + '|', qty: 200, rate: 6000 }]; await T.act('obPost', 'stock');
    st.tab = 'emp'; F.render(); F.G.ob.rows = [{ e: T.emp('Sunil').id, adv: 500000, loan: 2000000, inst: 500000 }]; await T.act('obPost', 'emp');
    /* re-post stock section with a correction (tests void + repost) */
    st.tab = 'stock'; F.render(); F.G.ob.rows = [{ sku: T.item('RM-EVA').id + '|', qty: 120, rate: 80000 }, { sku: T.item('PK-CTN').id + '|', qty: 200, rate: 6000 }, { sku: T.item('MS-THR').id + '|', qty: 10, rate: 30000 }]; await T.act('obPost', 'stock');
    step('opening');
    out.obe = F.drBal({ a: '3200' });
    await T.act('obCap'); out.cap = F.bal('3000');
    out.stockAfterOpening = F.stock(T.item('RM-EVA').id, '');

    /* ---------- purchases ---------- */
    F.act.poNew(); T.combo('po_p', T.party('Lanka Rubber').id); F.G.po.rows = [{ sku: T.item('RM-EVA').id + '|', qty: 200, rate: 85000 }, { sku: T.item('AC-STR').id + '|', qty: 2000, rate: 2000 }]; await T.act('poSave');
    const po = F.rows('pur_orders')[0]; F.act.grnNew(po.id); T.set('gr_d', '2026-11-03'); await T.act('grnSave');
    const grn = F.rows('pur_grns')[0]; F.act.billFromGrn(grn.id); T.set('bl_ref', 'LR-101'); T.set('bl_d', '2026-11-04'); F.G.bls.rows[0].rate = 86000; await T.act('billSave');
    step('purchases');
    out.po = F.get('pur_orders', po.id).status;
    out.evaAvg = F.avgCost(T.item('RM-EVA').id, '');
    F.act.payNew(T.party('Lanka Rubber').id); T.set('py_d', '2026-11-05'); T.set('py_amt', '60000'); F.on.pyAmt(); T.set('py_m', 'cheque'); T.set('py_cno', '100234'); T.set('py_cd', '2026-11-10'); await T.act('paySave');
    step('payment');

    /* ---------- job ---------- */
    F.act.jobNew(); T.set('jb_d', '2026-11-05'); T.set('jb_t', 'Kamal order'); F.G.jb.rows = [{ sku: T.item('F001').id + '|' + T.var('F001', 'Black').id, packs: 50 }, { sku: T.item('F001').id + '|' + T.var('F001', 'Brown').id, packs: 50 }];
    F.act.jobReview(); await T.act('jobCreate'); step('job');
    const job = F.rows('prd_jobs')[0]; out.jobPairs = job.pairs; out.wipAfterIssue = F.wipBal(job.id);
    /* piece work */
    F.act.logNew(); T.set('pl_d', '2026-11-06'); const ops = F.rows('mst_operations');
    F.G.pl.rows = [{ emp: T.emp('Piyal').id, job: job.id, item: T.item('F001').id, op: ops.find(o => o.name === 'Cutting').id, pairs: 600 }, { emp: T.emp('Piyal').id, job: job.id, item: T.item('F001').id, op: ops.find(o => o.name === 'Pasting').id, pairs: 300 }];
    await T.act('logSave'); step('piece');
    /* attendance for Sunil 6 days + OT */
    const sh = F.st('attendance'); for (const d of ['2026-11-02', '2026-11-03', '2026-11-04', '2026-11-05', '2026-11-06', '2026-11-07']) { sh.d = d; sh.tab = 'day'; location.hash = '#/attendance'; F.render(); F.$$('.att_s').forEach(x => x.value = x.dataset.e === T.emp('Sunil').id ? 'P' : ''); F.$$('.att_o').forEach(x => x.value = x.dataset.e === T.emp('Sunil').id ? '2' : ''); await T.act('attSave'); }
    step('attendance');
    /* payroll run daily+piece */
    F.act.runNew(); T.set('rn_t', 'daily'); T.set('rn_f', '2026-11-01'); T.set('rn_to', '2026-11-07'); F.act.runBuild(); await new Promise(r => setTimeout(r, 200));
    const run = F.rows('pay_runs')[0]; out.runLines = run.lines.map(l => [F.ename(l.emp), l.days, l.basic, l.piece, l.ot, l.adv, l.loan, l.gross, l.net]);
    F.act.runOpen(run.id); T.set('pr_mode', 'one'); F.on.allocMode(F.$('pr_mode')); T.combo('pr_job', job.id); await T.act('runPost', run.id); step('payroll post');
    F.act.runPay(run.id); T.set('rp_d', '2026-11-08'); T.set('rp_acc', '1000'); await T.act('runPayGo', run.id); step('payroll pay');
    out.runStatus = F.get('pay_runs', run.id).status; out.sunilLoan = F.loanBal(T.emp('Sunil').id); out.sunilAdv = F.advBal(T.emp('Sunil').id);
    /* expenses */
    F.act.vNew('payment'); T.set('vc_d', '2026-11-08'); T.set('vc_acc', '1100'); T.set('vc_payee', 'CEB'); F.G.vc.rows = [{ a: '5210', amt: 1200000, memo: 'Electricity Nov' }, { a: '6050', amt: 200000, memo: 'Tea' }]; T.set('va_mode', 'one'); F.on.allocMode(F.$('va_mode')); T.combo('va_job', job.id); await T.act('vSave', 'payment');
    step('voucher');
    out.alloc = F.live('prd_alloc').map(a => [a.head, a.amount]);
    out.jobCost = F.jobCost(job.id);

    /* ---------- release, sell ---------- */
    F.act.relNew(job.id); T.set('rl_d', '2026-11-09'); F.$$('.rlq').forEach(x => x.value = x.dataset.i === '0' ? 50 : 0); await T.act('relSave', job.id); step('release1');
    out.rel1 = F.rows('prd_releases')[0].value; out.fgBlack = F.stock(T.item('F001').id, T.var('F001', 'Black').id);
    F.act.dnNew(); T.combo('dn_p', T.party('Kamal Stores').id); T.set('dn_d', '2026-11-10'); F.G.dn.rows = [{ sku: T.item('F001').id + '|' + T.var('F001', 'Black').id, qty: 30 }]; await T.act('dnSave'); step('delivery');
    const dn = F.rows('sal_deliveries')[0]; F.act.invFromDn(dn.id); T.set('iv_d', '2026-11-10'); const r0 = F.G.iv.rows[0]; r0.mk = 40; r0.price = Math.round(F.avgCost(T.item('F001').id, T.var('F001', 'Black').id) * 1.4); r0.disc = 5; await T.act('invSave'); step('invoice');
    const inv = F.rows('sal_invoices').find(i => !i.opening); out.inv = { total: inv.total, cost: inv.cost, net: inv.net };
    /* receipt by cheque for opening + part of invoice */
    F.act.rcNew(T.party('Kamal Stores').id); T.set('rc_d', '2026-11-11'); T.set('rc_amt', '150000'); F.on.rcAmt(); T.set('rc_m', 'cheque'); T.set('rc_cno', 'K-555'); T.set('rc_cb', 'HNB'); T.set('rc_cd', '2026-11-15'); await T.act('rcSave'); step('receipt cheque');
    const chq = F.rows('bnk_cheques').find(c => c.no === 'K-555'); F.act.chqBounce(chq.id); T.set('cb_d', '2026-11-16'); T.set('cb_ch', '500'); await T.act('chqBounceGo', chq.id); step('bounce');
    out.afterBounce = { cust: F.custBal(T.party('Kamal Stores').id), invStatus: F.invStatus(inv), open: F.openInvoices(T.party('Kamal Stores').id).map(i => [i.no, i.due]) };
    F.act.rcNew(T.party('Kamal Stores').id); T.set('rc_d', '2026-11-17'); T.set('rc_amt', '100500'); F.on.rcAmt(); T.set('rc_m', 'cash'); T.set('rc_acc', '1100'); await T.act('rcSave'); step('receipt cash');
    const issued = F.rows('bnk_cheques').find(c => c.no === '100234'); F.act.chqClear(issued.id); T.set('cq_d', '2026-11-12'); T.set('cq_acc', '1100'); await T.act('chqClearGo', issued.id); step('cheque clear');

    /* ---------- second release, complete with sold packs ---------- */
    F.act.relNew(job.id); T.set('rl_d', '2026-11-18'); F.$$('.rlq').forEach(x => x.value = x.dataset.i === '1' ? 50 : 0); await T.act('relSave', job.id); step('release2');
    /* a late overhead allocated to the job before completion */
    F.act.vNew('payment'); T.set('vc_d', '2026-11-18'); T.set('vc_acc', '1000'); F.G.vc.rows = [{ a: '5230', amt: 300000, memo: 'Machine repair' }]; T.set('va_mode', 'one'); F.on.allocMode(F.$('va_mode')); T.combo('va_job', job.id); await T.act('vSave', 'payment'); step('late overhead');
    out.wipBeforeComplete = F.wipBal(job.id);
    await T.act('jobComplete', job.id); step('complete');
    out.wipAfter = F.wipBal(job.id); out.j5390 = F.bal('5390');
    /* return 2 packs */
    F.act.srNew(); T.combo('sr_p', T.party('Kamal Stores').id); F.on.srParty(); T.set('sr_inv', inv.id); F.on.srInv(F.$('sr_inv')); F.G.sr.rows[0].qty = 2; await T.act('srSave'); step('sales return');
    /* stock take: count EVA 1 less */
    F.act.adjNew('count'); T.set('aj_date', '2026-11-20'); F.G.adj.rows = [{ sku: T.item('RM-EVA').id + '|', counted: F.stock(T.item('RM-EVA').id, '').qty - 1 }]; await T.act('adjSave', 'count'); step('stocktake');
    /* unallocated factory cost */
    F.act.vNew('payment'); T.set('vc_d', '2026-11-20'); T.set('vc_acc', '1000'); F.G.vc.rows = [{ a: '5220', amt: 2500000, memo: 'Factory rent' }]; await T.act('vSave', 'payment'); step('rent');
    /* manual journal into stock must be refused */
    F.act.mjNew(); T.set('mj_n', 'try'); F.G.mj.rows = [{ a: '1300', dr: 100 }, { a: '1000', cr: 100 }]; await T.act('mjSave'); out.mjRefused = T.errs.pop() || 'NOT REFUSED'; F.close();
    /* cancel a voucher with allocation and confirm allocation goes */
    const v1 = F.rows('bnk_vouchers').find(v => v.lines.some(l => l.a === '5210'));
    out.cancelAllocCompleted = await (async () => { await T.act('vCancel', v1.id); return T.errs.pop() || 'cancelled'; })();

    out.checks = F.checks('2026-11-01', '2026-11-30').map(c => (c.ok ? 'OK ' : c.warn ? 'WARN ' : 'ERR ') + c.t + ' — ' + c.d);
    const p = F.pnl('2026-11-01', '2026-11-30'); out.pnl = { rev: p.rev, cos: p.cos, prod: p.prod, gross: p.gross, opex: p.opex, net: p.net };
    const tb = F.tb(); out.tbDiff = F.sum(Object.values(tb), x => x.dr + x.odr - x.cr - x.ocr);
    location.hash = '#/reports'; F.st('reports').r = 'bs'; F.st('reports').from = '2026-11-01'; F.st('reports').to = '2026-11-30'; F.render(); out.bs = F.$('repBody').querySelector('p').textContent;
    out.balances = Object.fromEntries(['1000', '1100', '1110', '1200', '1250', '1255', '1300', '1310', '1320', '2000', '2050', '2100', '2150', '2200', '2210', '2400', '3000', '3200', '4000', '5291', '5390', '5400'].map(a => [a, F.bal(a)]));
  } catch (e) { out.FAIL = e.message; out.stack = e.stack; }
  out.errs = T.errs; out.toasts = T.toastLog.slice(-8);
  return out;
})()
