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
    T.set('pl_auto', false); const BK = T.item('F001').id + '|' + T.var('F001', 'Black').id, BR = T.item('F001').id + '|' + T.var('F001', 'Brown').id; F.G.pl.rows = [{ emp: T.emp('Piyal').id, job: job.id, sku: BK, op: ops.find(o => o.name === 'Cutting').id, pairs: 300 }, { emp: T.emp('Piyal').id, job: job.id, sku: BR, op: ops.find(o => o.name === 'Cutting').id, pairs: 300 }, { emp: T.emp('Piyal').id, job: job.id, sku: BK, op: ops.find(o => o.name === 'Pasting').id, pairs: 300 }];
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


    /* ===== extra coverage ===== */
    const K = T.party('Kamal Stores').id, N = T.party('Nimal Traders').id, S = T.party('Lanka Rubber').id;
    /* quotation -> job */
    F.act.qtNew(); T.combo('qt_p', N); F.G.qt.rows = [{ sku: T.item('F001').id + '|' + T.var('F001', 'Brown').id, qty: 20, price: 150000 }]; await T.act('qtSave'); step('quote');
    const q = F.rows('sal_quotes')[0]; F.act.qtToJob(q.id); F.act.jobReview(); await T.act('jobCreate'); step('quote->job');
    const job2 = F.rows('prd_jobs').find(j => j.quote === q.id); out.q2 = [F.get('sal_quotes', q.id).status, job2.pairs, F.wipBal(job2.id)];
    /* material return + issue cancel */
    F.act.issNew(job2.id); T.set('is_k', 'return'); F.G.is.rows = [{ sku: T.item('RM-EVA').id + '|', qty: 1 }]; await T.act('issSave', job2.id); step('mat return');
    /* direct bill with expense line allocated to job2 by % split with job2 only */
    F.act.billNew(); T.combo('bl_p', S); T.set('bl_ref', 'LR-202'); T.set('bl_d', '2026-11-21'); F.G.bls.rows = [{ sku: T.item('AC-STR').id + '|', qty: 100, rate: 2100 }]; F.G.ble.rows = [{ acc: '5250', amt: 500000, memo: 'Transport in' }, { acc: '6100', amt: 100000, memo: 'Delivery out' }]; T.set('bla_mode', 'pct'); F.on.allocMode(F.$('bla_mode')); const rws = F.$$('[data-alrow=bla]'); rws[0].querySelector('[data-k=job]').dataset.value = job2.id; rws[0].querySelector('[data-k=v]').value = 100; rws[1].remove(); await T.act('billSave'); step('direct bill + alloc');
    out.job2cost = F.jobCost(job2.id);
    /* purchase return against that bill */
    const b2 = F.rows('pur_bills').find(b => b.ref === 'LR-202'); F.act.prNew(); T.combo('pr_p', S); F.on.prParty(); T.set('pr_bill', b2.id); F.on.prBill(F.$('pr_bill')); F.G.prt.rows[0].qty = 10; await T.act('prSave'); step('purchase return');
    out.b2 = [b2.total, F.docPaid('bill', b2.id), F.billStatus(b2)];
    /* release half then cancel release, reopen job1 then complete again */
    F.act.relNew(job2.id); F.$$('.rlq').forEach(x => x.value = 10); await T.act('relSave', job2.id); step('rel job2');
    const r2 = F.rows('prd_releases').find(r => r.job === job2.id); await T.act('relCancel', r2.id); step('rel cancel');
    const job1 = F.rows('prd_jobs').find(j => j.no === 'JOB-00001'); await T.act('jobReopen', job1.id); step('reopen'); out.reopenWip = F.wipBal(job1.id);
    await T.act('jobComplete', job1.id); step('complete again'); out.rewip = F.wipBal(job1.id);
    /* receipt by cheque cleared */
    F.act.rcNew(K); T.set('rc_d', '2026-11-22'); T.set('rc_amt', '20000'); F.on.rcAmt(); T.set('rc_m', 'cheque'); T.set('rc_cno', 'K-777'); T.set('rc_cd', '2026-11-25'); await T.act('rcSave');
    const c7 = F.rows('bnk_cheques').find(c => c.no === 'K-777'); F.act.chqClear(c7.id); T.set('cq_d', '2026-11-25'); await T.act('chqClearGo', c7.id); step('cheque received cleared');
    /* advance (unallocated) then use it */
    F.act.rcNew(N); T.set('rc_d', '2026-11-23'); T.set('rc_amt', '5000'); F.on.rcAmt(); T.set('rc_acc', '1000'); await T.act('rcSave'); step('customer advance'); out.nAdv = F.custBal(N);
    /* staff advance + loan + repayment */
    F.act.advNew('advance'); T.combo('av_e', T.emp('Ruwan').id); T.set('av_a', '10000'); T.set('av_acc', '1000'); await T.act('advSave');
    F.act.advNew('loan'); T.combo('av_e', T.emp('Ruwan').id); T.set('av_k', 'loan'); T.set('av_a', '30000'); T.set('av_i', '10000'); T.set('av_acc', '1100'); await T.act('advSave'); step('advance+loan');
    /* monthly payroll with recovery */
    F.act.runNew(); T.set('rn_t', 'monthly'); T.set('rn_f', '2026-11-01'); T.set('rn_to', '2026-11-30'); F.act.runBuild(); await new Promise(r => setTimeout(r, 200));
    const mr = F.rows('pay_runs').find(r => r.type === 'monthly'); out.mrun = mr.lines.map(l => [F.ename(l.emp), l.basic, l.epfEmp, l.adv, l.loan, l.net]);
    F.act.runOpen(mr.id); await T.act('runPost', mr.id); step('monthly payroll'); out.ruwan = [F.advBal(T.emp('Ruwan').id), F.loanBal(T.emp('Ruwan').id)];
    F.act.runPay(mr.id); T.set('rp_acc', '1100'); await T.act('runPayGo', mr.id); step('monthly pay');
    /* EPF remit */
    F.act.epfPay(); T.set('ep_d', '2026-11-30'); await T.act('epfGo'); step('epf'); out.epfLeft = F.bal('2100');
    /* recurring */
    F.act.recEdit(); T.set('re_n', 'Factory rent'); T.set('re_a', '5220'); T.set('re_m', '25000'); T.set('re_j', true); await T.act('recSave');
    F.st('recurring').m = '2026-11'; await T.act('recPost'); step('recurring');
    /* fixed asset + depreciation + disposal */
    F.act.faNew(); T.set('fa_n', 'Cutting press'); T.set('fa_c', '600000'); T.set('fa_l', '5'); T.set('fa_d', '2026-11-02'); T.set('fa_pa', '1100'); await T.act('faSave');
    F.st('assets').m = '2026-11'; await T.act('faDep'); step('asset+dep'); out.dep = F.bal('5260');
    const fa = F.rows('acc_assets')[0]; F.act.faDisp(fa.id); T.set('fd_d', '2026-11-30'); T.set('fd_p', '550000'); await T.act('faDispGo', fa.id); step('disposal'); out.fa = [F.bal('1400'), F.bal('1410'), F.bal('6910')];
    /* bank loan + instalment */
    F.act.lnNew(); T.set('ln_n', 'BOC machine loan'); T.set('ln_a', '1200000'); T.set('ln_r', '12'); T.set('ln_m', '12'); T.set('ln_d', '2026-11-01'); await T.act('lnSave');
    const ln = F.rows('acc_loans')[0]; F.act.lnPay(ln.id); T.set('lp_d', '2026-11-30'); await T.act('lnPayGo', ln.id); step('loan'); out.loan = [ln.acc, F.bal(ln.acc), F.bal('6210')];
    /* manual journal ok: drawings */
    F.act.mjNew(); T.set('mj_d', '2026-11-30'); T.set('mj_n', 'Owner drawings'); F.G.mj.rows = [{ a: '3300', dr: 1000000 }, { a: '1100', cr: 1000000 }]; await T.act('mjSave'); step('manual journal');
    /* contra */
    F.act.vNew('contra'); T.set('vc_d', '2026-11-30'); T.set('vc_acc', '1100'); T.set('vc_to', '1010'); T.set('vc_amt', '10000'); await T.act('vSave', 'contra'); step('contra');
    /* cancel invoice that has receipts -> refused; cancel direct invoice */
    F.act.invNew(); T.combo('iv_p', N); T.set('iv_d', '2026-11-26'); F.G.iv.rows = [{ sku: T.item('F001').id + '|' + T.var('F001', 'Brown').id, qty: 2, price: 150000 }]; await T.act('invSave'); step('direct invoice');
    const iv2 = F.rows('sal_invoices').filter(i => i.party === N && !i.opening).pop(); const before = F.stock(T.item('F001').id, T.var('F001', 'Brown').id).qty; await T.act('invCancel', iv2.id); step('invoice cancel'); out.invCancelStock = [before, F.stock(T.item('F001').id, T.var('F001', 'Brown').id).qty];
    /* bank rec */
    location.hash = '#/bankrec'; F.st('bankrec').acc = '1100'; F.st('bankrec').d = '2026-11-30'; F.render(); F.$$('.brc').slice(0, 3).forEach(x => x.checked = true); T.set('br_sb', '100'); await T.act('brSave'); step('bankrec');
    /* migration from old-format backup */
    const old = { items: [{ id: 'oldi1', art: 'OLD-RM', name: 'Old rubber', cat: 'Raw Material', unit: 'Kg', buyPrice: 50000, active: true }, { id: 'oldfg', art: 'F900', name: 'Old article', cat: 'Finished Good', sub: 'Flat', pack: 6, sizeRun: '6,7,7,8,8,9', bom: [{ itemId: 'oldi1', variantId: '', qty: 0.2 }], active: true }], variants: [{ id: 'oldv1', itemId: 'oldfg', sku: 'F900-BLK', color: 'Black', barcode: '890000000017', active: true }], parties: [{ id: 'oldp', name: 'Old Customer', type: 'Customer', addr: 'Colombo', limit: 5000000, days: 45 }], employees: [{ id: 'olde', name: 'Old Worker', payType: 'DailySalaried', amount: 160000, epf: true }], operations: [{ id: 'oldo', name: 'Stitching', order: 3, rate: 1200 }], rateCards: [{ opId: 'oldo', itemId: 'oldfg', rate: 1500, from: '2026-01-01' }], stockMoves: [{ itemId: 'oldi1', variantId: '', qty: 40, value: 2000000 }, { itemId: 'oldi1', variantId: '', qty: -10, value: -500000 }] };
    await F.db.importOps((() => { const fn = F.on.migFile; return []; })());
    /* call the mapper through the public path: simulate file read */
    const blob = new File([JSON.stringify(old)], 'old.json'); const inp = document.createElement('input'); Object.defineProperty(inp, 'files', { value: [blob] }); location.hash = '#/data'; F.render(); F.on.migFile(inp); await new Promise(r => setTimeout(r, 800)); step('migration');
    out.mig = [F.item('oldfg') && F.item('oldfg').code, (F.item('oldfg').bom[0] || {}).item, F.party('oldp').creditDays, F.emp('olde').payType, F.get('mst_operations', 'oldo').rates.oldfg, JSON.stringify(F.get('sys_settings', 'legacy').stock)];
    /* year-end close for FY ending 2027-03-31 not possible yet; close a test month lock */
    await T.act('lockTo', '2026-11-30'); F.act.vNew('payment'); T.set('vc_d', '2026-11-15'); F.G.vc.rows = [{ a: '6050', amt: 1000 }]; await T.act('vSave', 'payment'); out.lockRefused = T.errs.pop() || 'NOT REFUSED'; F.close();


    /* ===== round-2 features ===== */
    await T.act('lockTo', ''); 
    /* calendar */
    F.st('calendar').m = '2026-12'; location.hash = '#/calendar'; F.render(); await T.act('calFixed'); out.dec25 = F.dayInfo('2026-12-25'); out.wdDec = F.workDaysMonth('2026-12-10');
    F.act.calDay('2026-12-24'); T.set('cd_w', '0'); T.set('cd_t', 'poya'); T.set('cd_n', 'Unduvap Poya'); await T.act('calSave', '2026-12-24'); out.wdDec2 = F.workDaysMonth('2026-12-10'); step('calendar');
    /* customer price list */
    F.act.partyEdit(N); F.$$('.pt_pl')[0].value = '1999'; await T.act('partySave', N); out.priceFor = F.priceFor(N, T.item('F001').id); step('price list');
    /* endorsement: customer cheque -> supplier, then supplier returns it */
    F.act.rcNew(K); T.set('rc_d', '2026-12-01'); T.set('rc_amt', '15000'); F.on.rcAmt(); T.set('rc_m', 'cheque'); T.set('rc_cno', 'E-1'); T.set('rc_cd', '2026-12-05'); await T.act('rcSave');
    F.act.payNew(S); T.set('py_d', '2026-12-02'); T.set('py_m', 'endorse'); F.on.pyM(F.$('py_m')); F.$$('.pye').forEach(x => x.checked = true); F.on.pyEnd(); await T.act('paySave'); step('endorse');
    const e1 = F.rows('bnk_cheques').find(c => c.no === 'E-1'); out.endorsed = [e1.status, F.bal('1110'), F.suppBal(S)];
    F.act.chqBounce(e1.id); T.set('cb_d', '2026-12-06'); await T.act('chqBounceGo', e1.id); step('endorsed bounce'); out.afterEB = [F.get('bnk_cheques', e1.id).status, F.custBal(K), F.suppBal(S)];
    /* refund customer advance */
    F.act.refNew('customer'); T.combo('rf_p', N); F.on.rfP(); T.set('rf_a', '2000'); T.set('rf_acc', '1000'); await T.act('refSave', 'customer'); step('refund'); out.nAfterRefund = F.custBal(N);
    /* budget */
    F.st('budgets').m = '2026-11'; location.hash = '#/budgets'; F.render(); F.$$('.bud').find(x => x.dataset.a === '5210').value = '10000'; await T.act('budSave'); step('budget');
    /* every report renders */
    out.reportErrors = []; for (const k of Object.keys(F.REPORTS)) { try { const h = F.REPORTS[k].f('2026-11-01', '2026-12-31'); if (!h) out.reportErrors.push(k + ': empty'); } catch (e) { out.reportErrors.push(k + ': ' + e.message); } }
    out.reportCount = Object.keys(F.REPORTS).length;
    /* assistant */
    out.asst = ['who owes us', 'cash', 'profit last month', 'stock of F001', 'job JOB-00001', 'unallocated costs', 'advance of Sunil', 'check books', 'explain allocation', 'help', 'cheques due'].map(q => { try { return q + ' => ' + F.assistant(q).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').slice(0, 90); } catch (e) { return q + ' => ERROR ' + e.message; } });
    F.close();
    /* notifications created by saves */
    out.notify = F.rows('sys_notify').length; out.notifyPay = F.rows('sys_notify').filter(n => n.kind === 'pay').map(n => n.title).slice(0, 4);
    /* CSV import employees */
    F.act.csvImp('employee'); const csv = new File(['name,nic,phone,department,pay_type,rate,allowance,epf\nKasun Silva,931234567V,077,Production,daily,1800,,yes\n'], 'e.csv'); Object.defineProperty(F.$('ci_f'), 'files', { value: [csv] }); F.act.csvGo('employee'); await new Promise(r => setTimeout(r, 500)); out.csvEmp = !!T.emp('Kasun Silva'); step('csv import');
    /* words */
    out.words = F.words(4882278);


    /* ===== round-3: cheque desk, tabs, ledgers, shortcuts ===== */
    const KS = T.party('Kamal Stores').id;
    for (const [no, amt] of [['D-1', '5000'], ['D-2', '7000'], ['D-3', '3000']]) { F.act.rcNew(KS); T.set('rc_d', '2026-12-03'); T.set('rc_amt', amt); F.on.rcAmt(); T.set('rc_m', 'cheque'); T.set('rc_cno', no); T.set('rc_cb', 'Sampath'); T.set('rc_cd', '2026-12-04'); await T.act('rcSave'); }
    const dids = ['D-1', 'D-2', 'D-3'].map(n => F.rows('bnk_cheques').find(c => c.no === n).id);
    location.hash = '#/cheques'; F.st('cheques').tab = 'deposit'; F.render(); F.$$('.chs').forEach(x => x.checked = dids.includes(x.value)); T.set('ds_acc', '1100'); T.set('ds_d', '2026-12-04');
    await T.act('chqBatchDep'); step('batch deposit');
    out.deps = dids.map(id => F.get('bnk_cheques', id).status); out.in1110 = F.bal('1110');
    F.st('cheques').tab = 'received'; F.st('cheques').f = 'open'; F.render(); F.$$('.chs').forEach(x => x.checked = dids.slice(0, 2).includes(x.value)); F.act.chqBatchClr(); T.set('bc_d', '2026-12-06'); await T.act('chqBatchClrGo', dids.slice(0, 2).join(',')); step('batch clear');
    out.clr = dids.map(id => F.get('bnk_cheques', id).status);
    F.act.chqBounce(dids[2]); T.set('cb_d', '2026-12-05'); await T.act('chqBounceGo', dids[2]); step('deposited bounce');
    F.act.chqRep(dids[2]); T.set('rp_cd', '2026-12-10'); await T.act('chqRepGo', dids[2]); step('re-present');
    out.rep = [F.get('bnk_cheques', dids[2]).status, F.rows('bnk_cheques').filter(c => c.no === 'D-3').map(c => c.status), F.bal('1110')];
    /* cheque book + next leaf */
    F.st('cheques').tab = 'books'; F.render(); F.act.cbkNew(); T.set('ck_acc', '1100'); T.set('ck_f', '000501'); T.set('ck_t', '000525'); await T.act('cbkSave');
    F.act.payNew(S); T.set('py_cacc', '1100'); F.$('py_cacc').dispatchEvent(new Event('change')); out.leaf1 = F.val('py_cno');
    T.set('py_d', '2026-12-04'); T.set('py_amt', '1000'); F.on.pyAmt(); T.set('py_m', 'cheque'); await T.act('paySave'); step('cheque from book');
    F.act.payNew(S); out.leaf2 = F.val('py_cno'); F.close();
    F.act.cbkSpoil('0|000503'); await new Promise(r => setTimeout(r, 200)); F.act.payNew(S); out.leaf3 = F.val('py_cno'); F.close();
    /* render every cheque tab */
    out.chqTabs = []; for (const tb of ['dash', 'received', 'issued', 'deposit', 'books', 'print']) { F.st('cheques').tab = tb; F.render(); out.chqTabs.push(tb + ':' + (F.$('view').innerHTML.includes('Could not show') ? 'ERR' : 'ok')); }
    F.act.chqTl(dids[2]); out.tl = F.$('mw').querySelectorAll('.tl li').length; F.close();
    /* tabs & favourites */
    location.hash = '#/jobs'; F.render(); await T.act('favToggle'); location.hash = '#/stock'; F.render();
    out.tabs = F.$$('#tabbar .tb').map(x => x.textContent.trim()).slice(0, 12);
    /* alt+1 */
    document.dispatchEvent(new KeyboardEvent('keydown', { key: '1', altKey: true, bubbles: true })); await new Promise(r => setTimeout(r, 150)); out.alt1 = F.cur();
    /* G then L */
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'g', bubbles: true })); document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'l', bubbles: true })); await new Promise(r => setTimeout(r, 150)); out.gl = F.cur();
    /* ledger directory */
    F.st('ledgers').v = ''; F.st('ledgers').dq = 'kamal'; F.render(); out.dir = F.$$('#view tbody tr').map(r => r.textContent.replace(/\s+/g, ' ').trim()).slice(0, 4);
    F.act.ledFav('p:' + KS); F.st('ledgers').dq = ''; F.st('ledgers').dg = 'Customers'; F.render(); F.act.ledOpen('p:' + KS, null, { target: document.body }); out.ledNav = !!F.$('view').querySelector('[data-act=ledStep]');
    F.act.ledStep('1'); out.ledNext = F.st('ledgers').v;
    /* N then I opens new invoice */
    F.close(); document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'n', bubbles: true })); document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'i', bubbles: true })); await new Promise(r => setTimeout(r, 400)); out.ni = F.$('mw').querySelector('.mh b') && F.$('mw').querySelector('.mh b').textContent; F.close();
    /* copy invoice */
    const iv1 = F.rows('sal_invoices').find(i => !i.opening && i.status !== 'cancelled'); F.act.invCopy(iv1.id); out.copyLines = F.G.iv.rows.length; F.close();


    /* ===== round-4: category rates, auto finished goods, preview ===== */
    /* category rate: PU-type article and Flat category rate */
    await C('P200', 'PU sandal', 'Finished Good', { it_sub: 'PU', it_run: '36-41', it_cols: 'Black' });
    const pu = T.item('P200'); F.act.bomEdit(pu.id); F.G.bom.rows = [{ sku: T.item('RM-EVA').id + '|', qty: 0.1 }]; await T.act('bomSave', pu.id);
    F.act.opEdit(); T.set('op_name', 'Strap fixing'); T.set('op_seq', '4'); T.set('op_rate', '5'); await T.act('opSave');
    const opC = F.rows('mst_operations').find(o => o.name === 'Cutting'), opP = F.rows('mst_operations').find(o => o.name === 'Pasting'), opS = F.rows('mst_operations').find(o => o.name === 'Stitching'), opX = F.rows('mst_operations').find(o => o.name === 'Strap fixing');
    location.hash = '#/operations'; F.st('operations').tab = 'cats'; F.st('operations').eff = '2026-12-01'; F.render();
    out.procBuilt = F.processOf(pu.id, '2026-12-05').map(x => (F.get('mst_operations', x.op) || {}).name);
    await T.act('prRm', 'PU|' + opS.id); await T.act('prRm', 'PU|' + opX.id); step('unlink stitching & strap from PU');
    F.render(); F.$$('.prr').forEach(x => { if (x.dataset.c === 'PU') x.value = x.dataset.op === opC.id ? '12' : '20'; }); await T.act('prSaveRates'); step('PU rates');
    F.act.prArt(pu.id); F.$$('.par').forEach(x => { if (x.dataset.op === opP.id) x.value = '22'; }); T.set('pa_op', opX.id); T.set('pa_rt', '6'); F.act.paAdd(); await T.act('paSave', pu.id); step('article process');
    out.procPU = F.processOf(pu.id, '2026-12-05').map(x => [(F.get('mst_operations', x.op) || {}).name, x.rate, x.src]);
    out.procPUold = F.processOf(pu.id, '2026-11-20').map(x => [(F.get('mst_operations', x.op) || {}).name, x.rate, x.src]);
    out.procFlat = F.processOf(T.item('F001').id, '2026-12-05').map(x => [(F.get('mst_operations', x.op) || {}).name, x.rate, x.src]);
    out.labourPU = F.labourPerPair(pu.id, '2026-12-05');
    for (const tb of ['cats', 'arts', 'ops', 'labour', 'history']) { F.st('operations').tab = tb; F.st('operations').c = 'PU'; F.render(); if (F.$('view').innerHTML.includes('Could not show')) out.procTabErr = tb; }
    F.act.jobNew(); T.set('jb_d', '2026-12-04'); T.set('jb_t', 'PU run'); F.G.jb.rows = [{ sku: pu.id + '|' + F.rows('mst_variants').find(v => v.item === pu.id).id, packs: 10 }]; F.act.jobReview(); await T.act('jobCreate'); step('PU job');
    const pj = F.rows('prd_jobs').find(j => j.title === 'PU run'), psku = pu.id + '|' + pj.lines[0].variant;
    /* stitching is not in the PU process -> refused */
    F.act.logNew(); T.set('pl_d', '2026-12-05'); F.G.pl.rows = [{ emp: T.emp('Piyal').id, job: pj.id, sku: psku, op: opS.id, pairs: 10 }]; await T.act('logSave'); out.refused = T.errs.pop() || 'NOT REFUSED'; F.close();
    out.opChoices = F.procOpItems(psku).map(x => x.l + ' ' + x.s);
    /* day 1: cutting 60, pasting 40, strap 30 -> 30 finished -> 5 packs */
    F.act.logNew(); T.set('pl_d', '2026-12-05'); F.G.pl.rows = [{ emp: T.emp('Piyal').id, job: pj.id, sku: psku, op: opC.id, pairs: 60 }, { emp: T.emp('Piyal').id, job: pj.id, sku: psku, op: opP.id, pairs: 40 }, { emp: T.emp('Sunil').id, job: pj.id, sku: psku, op: opX.id, pairs: 30 }];
    F.S._noPreview = false; const prom = F.act.logSave(); await new Promise(r => setTimeout(r, 400));
    out.previewShown = !!(F.$('pv') && F.$('pv').classList.contains('o')); const ptx = F.$('pv') ? F.$('pv').innerText.replace(/\s+/g, ' ') : ''; out.previewProg = (ptx.match(/Process progress.{0,260}/) || [''])[0]; out.previewFG = (ptx.match(/Finished goods going into inventory.{0,330}/) || [''])[0];
    F.$('pv_ok').click(); await prom; await new Promise(r => setTimeout(r, 300)); F.S._noPreview = true; step('daily production auto');
    out.auto1 = [F.stock(pu.id, pj.lines[0].variant), F.jobReleased(pj.id), F.rows('prd_logs').filter(l => l.job === pj.id).map(l => [l.rate, l.rateSrc, l.amount])];
    F.act.logNew(); T.set('pl_d', '2026-12-06'); F.G.pl.rows = [{ emp: T.emp('Piyal').id, job: pj.id, sku: psku, op: opP.id, pairs: 20 }, { emp: T.emp('Sunil').id, job: pj.id, sku: psku, op: opX.id, pairs: 30 }]; await T.act('logSave'); step('day 2');
    out.auto2 = [F.stock(pu.id, pj.lines[0].variant).qty, F.jobReleased(pj.id), F.wipBal(pj.id)];
    /* preview test on a purchase: back out */
    F.S._noPreview = false; F.act.billNew(); T.combo('bl_p', S); T.set('bl_ref', 'PV-1'); T.set('bl_d', '2026-12-06'); F.G.bls.rows = [{ sku: T.item('RM-EVA').id + '|', qty: 50, rate: 120000 }];
    const pb = F.act.billSave(); await new Promise(r => setTimeout(r, 400)); out.billPreview = F.$('pv').innerText.replace(/\s+/g, ' ').match(/Stock & moving-average cost.{0,400}/) ? F.$('pv').innerText.replace(/\s+/g, ' ').match(/Stock & moving-average cost.{0,300}/)[0] : 'none'; out.billWarn = (F.$('pv').querySelector('.note') || {}).innerText;
    F.$$('#pv [data-pv="0"]')[1].click(); await pb; F.S._noPreview = true; out.billNotSaved = !F.rows('pur_bills').some(b => b.ref === 'PV-1') && !!F.$('bl_ref'); F.close();
    /* chips */
    location.hash = '#/items'; F.act.itemsChip('FG:PU'); out.chipPU = F.$$('#view tbody tr').length; F.act.itemsChip('MISC:Thread'); out.chipThr = F.$$('#view tbody tr').length; F.act.itemsChip('');

    out.checks = F.checks('2026-11-01', '2026-11-30').map(c => (c.ok ? 'OK ' : c.warn ? 'WARN ' : 'ERR ') + c.t + ' — ' + c.d);
    const p = F.pnl('2026-11-01', '2026-11-30'); out.pnl = { rev: p.rev, cos: p.cos, prod: p.prod, gross: p.gross, opex: p.opex, net: p.net };
    const tb = F.tb(); out.tbDiff = F.sum(Object.values(tb), x => x.dr + x.odr - x.cr - x.ocr);
    location.hash = '#/reports'; F.st('reports').r = 'bs'; F.st('reports').from = '2026-11-01'; F.st('reports').to = '2026-11-30'; F.render(); out.bs = F.$('repBody').querySelector('p').textContent;
    out.balances = Object.fromEntries(['1000', '1100', '1110', '1200', '1250', '1255', '1300', '1310', '1320', '2000', '2050', '2100', '2150', '2200', '2210', '2400', '3000', '3200', '4000', '5291', '5390', '5400'].map(a => [a, F.bal(a)]));
  } catch (e) { out.FAIL = e.message; out.stack = e.stack; }
  out.errs = T.errs; out.toasts = T.toastLog.slice(-8);
  return out;
})()
