/* ============================================================================
   PURCHASES: Purchase orders → GRN → Supplier bills → Payments, Returns.
     GRN            Dr 1300 Stock (PO rate)      / Cr 2050 Goods received not billed
     Bill from GRN  Dr 2050 (GRN value) + price difference (stock or 5310) + VAT / Cr 2000 Supplier
     Direct bill    Dr stock and/or expense lines + 1270 VAT  / Cr 2000 Supplier
     Payment        Dr 2000 (allocated) + 1260 (advance) / Cr Cash/Bank or 2150 Cheques issued
     Return         Dr 2000 / Cr 1300 at average cost, difference → 5310
   Every purchase updates the item's latest purchase price.
   ============================================================================ */
(F => {
  const today = F.today, skuOf = r => r.sku ? r.sku.split('|') : ['', ''];
  /* purchase lists show materials, accessories, packing & misc; finished articles only when "Also show finished articles" is ticked */
  const matItems = () => F.skuItems(i => i.cat !== F.FG || !!F.S._buyFg);
  F.on.buyFg = el => { F.S._buyFg = el.checked; ['po', 'gr', 'bls', 'prt'].forEach(k => { if (F.G[k] && F.$('g_' + k)) F.gridRedraw(k); }); };
  const fgToggle = () => `<label class="muted sm" style="display:inline-block;margin:4px 0"><input type="checkbox" data-on="buyFg" ${F.S._buyFg ? 'checked' : ''}> Also show finished articles (only if you buy ready-made slippers to resell)</label>`;
  const supCombo = (id, v, on) => F.combo(id, F.partyItems('supplier'), v, { ph: 'Choose supplier', on });
  const bstat = b => { if (b.status === 'cancelled') return 'cancelled'; const d = b.total - F.docPaid('bill', b.id); return d <= 0 ? 'paid' : d < b.total ? 'partial' : 'unpaid'; };
  F.billStatus = bstat;
  const poRecv = (po, exceptBill) => { const m = {}, add = l => { const k = F.key(l.item, l.variant); m[k] = (m[k] || 0) + l.qty; }; F.live('pur_grns').filter(g => g.po === po.id).forEach(g => g.lines.forEach(add)); F.live('pur_bills').filter(b => b.id !== exceptBill).forEach(b => (b.lines || []).filter(l => l.po === po.id).forEach(add)); return m; };
  F.poRecv = poRecv;
  /* what is still to come on a PO, line by line */
  const poPending = po => { const rc = poRecv(po); return po.lines.map(l => ({ item: l.item, variant: l.variant, ordered: l.qty, rate: l.rate, rec: rc[F.key(l.item, l.variant)] || 0, pend: Math.max(0, F.q3(l.qty - (rc[F.key(l.item, l.variant)] || 0))) })); };
  F.poPending = poPending;
  const openPOs = party => F.rows('pur_orders').filter(p => p.party === party && ['open', 'partial'].includes(p.status)).sort((a, b) => a.date.localeCompare(b.date));
  const openGRNs = party => F.rows('pur_grns').filter(g => g.party === party && g.status === 'open').sort((a, b) => a.date.localeCompare(b.date));
  const linesTxt = (ls, n) => ls.slice(0, n || 4).map(l => `${F.esc((F.item(l.item) || {}).code || '?')}${l.variant ? ' ' + F.esc((F.variant(l.variant) || {}).color || '') : ''} × ${F.qf(l.qty)}`).join(', ') + (ls.length > (n || 4) ? ` +${ls.length - (n || 4)} more` : '');
  /* a cancelled GRN / bill must not leave its price as the item's "last purchase" (v3.28.1) */
  F.lastLiveBuy = (item, skip) => { const L = []; ['pur_grns', 'pur_bills'].forEach(c => F.rows(c).filter(d => d.id !== skip && !['cancelled', 'void'].includes(d.status)).forEach(d => (d.lines || []).filter(l => l.item === item && (l.rate || 0) > 0).forEach(l => L.push({ date: d.date, at: d.createdAt || '', rate: l.rate })))); L.sort((a, b) => String(a.date).localeCompare(String(b.date)) || String(a.at).localeCompare(String(b.at))); return L.length ? L[L.length - 1] : null; };
  /* only if this document set the price (same rate): go back to the last live purchase, else the price it had before, else the real average — never 0 */
  const fixBuy = (t, doc) => [...new Set((doc.lines || []).map(l => l.item))].forEach(i => { const it = F.item(i); if (!it || it.cat === F.FG) return; const mine = (doc.lines || []).filter(l => l.item === i).map(l => l.rate); if (!mine.includes(it.buyPrice)) return;
    const lb = F.lastLiveBuy(i, doc.id), back = lb ? lb.rate : (it.prevBuy || (F.lastAvgCost ? F.lastAvgCost(i, '') : 0) || it.buyPrice); if (back === it.buyPrice) return;
    t.put('mst_items', Object.assign(F.clone(it), { buyPrice: back, lastBuy: lb ? lb.date : (it.prevBuyDate || '') })); });
  const setLatest = (t, item, rate) => { const it = F.item(item); if (it && it.cat !== F.FG && rate > 0) t.put('mst_items', Object.assign(F.clone(it), { buyPrice: rate, lastBuy: today(), prevBuy: it.buyPrice !== rate ? (it.buyPrice || 0) : (it.prevBuy || 0), prevBuyDate: it.buyPrice !== rate ? (it.lastBuy || '') : (it.prevBuyDate || '') })); };

  /* ======================= PURCHASE ORDERS ======================= */
  F.route('porders', {
    title: 'Purchase Orders', render() {
      const D = F.docBar('porders', F.rows('pur_orders').filter(F.cxF), { party: 'party', amt: x => x.total }), list = D.rows;
      return F.head('Purchase orders', `<button class="btn p" data-act="poNew">+ New PO</button>`, 'A PO does not post to the books. Receive goods against it with a GRN.')
        + D.html + F.table([['No', p => `<b>${p.no}</b>`], ['Date', p => F.fd(p.date)], ['Supplier', p => F.esc(F.pname(p.party))], ['Expected', p => F.fd(p.exp)], ['Total', p => F.m(p.total), 'r'], ['Received', p => { const r = poRecv(p); return F.pct(F.sum(p.lines, l => Math.min(l.qty, r[F.key(l.item, l.variant)] || 0)), F.sum(p.lines, l => l.qty)); }, 'r'], ['Status', p => F.stBadge(p.status)],
        ['', p => `<button class="btn sm" data-act="docFile" data-id="pur_orders|${p.id}">View</button> <button class="btn sm" data-act="poPrint" data-id="${p.id}">Print</button>${['open', 'partial'].includes(p.status) ? ` <button class="btn sm edit" data-act="grnNew" data-id="${p.id}">Receive</button> <button class="btn sm d edit" data-act="poClose" data-id="${p.id}">Close</button>` : ''}`]], list, { empty: 'No purchase orders.' });
    }
  });
  F.act.poNew = () => F.modal('New purchase order', `<div class="row3">${F.fld('Supplier', supCombo('po_p', ''))}${F.fld('Date', F.inp('po_d', today(), { type: 'date' }))}${F.fld('Expected delivery', F.inp('po_e', F.addDays(today(), 7), { type: 'date' }))}</div>`
    + fgToggle() + F.grid('po', [{ k: 'sku', h: 'Item', t: 'sku', items: matItems, w: '45%' }, { k: 'qty', h: 'Qty', t: 'num' }, { k: 'rate', h: 'Rate', t: 'money' }, { k: 'a', h: 'Amount', t: 'calc', f: r => F.m(Math.round((r.qty || 0) * (r.rate || 0))) }], [], { change: (r, k) => { if (k === 'sku' && r.sku && !r.rate) { r.rate = (F.item(skuOf(r)[0]) || {}).buyPrice || 0; return true; } }, foot: rs => `<div class="totbox"><div class="t"><span>Total</span><b>${F.m(F.sum(rs, r => Math.round((r.qty || 0) * (r.rate || 0))))}</b></div></div>` })
    + F.fld('Notes', F.inp('po_n', '')), `<button class="btn" data-act="close">Cancel</button><button class="btn p" data-act="poSave">Save PO</button>`, 'lg');
  F.act.poSave = () => F.run('po', t => {
    const party = F.val('po_p'); if (!party) throw new Error('Choose the supplier');
    const lines = F.G.po.rows.filter(r => r.sku && r.qty > 0).map(r => { const [item, variant] = skuOf(r); return { item, variant, qty: r.qty, rate: r.rate || 0 }; }); if (!lines.length) throw new Error('Add lines');
    const no = t.no('PO'); t.put('pur_orders', { no, date: F.val('po_d'), exp: F.val('po_e'), party, lines, total: F.sum(lines, l => Math.round(l.qty * l.rate)), note: F.val('po_n'), status: 'open' }); t.audit('create', 'pur_orders', no);
  }).then(ok => { if (ok) { F.close(); F.render(); } });
  F.act.poPrint = id => { const p = F.get('pur_orders', id), s = F.party(p.party) || {}; F.print('PURCHASE ORDER', `<p><b>To: ${F.esc(s.name)}</b><br>${F.esc(s.address || '')}</p><p>PO: <b>${p.no}</b> · Date ${F.fd(p.date)} · Deliver by ${F.fd(p.exp)}</p><table><tr><th>Item</th><th class="r">Qty</th><th class="r">Rate</th><th class="r">Amount</th></tr>${p.lines.map(l => `<tr><td>${F.esc(F.skuLabel(l.item, l.variant))}</td><td class="r">${F.qf(l.qty)}</td><td class="r">${F.m(l.rate)}</td><td class="r">${F.m(Math.round(l.qty * l.rate))}</td></tr>`).join('')}<tr class="tot"><td colspan="3">Total</td><td class="r">${F.m(p.total)}</td></tr></table>${p.note ? '<p>' + F.esc(p.note) + '</p>' : ''}<div class="sig"><div>Prepared</div><div></div><div>Authorised</div></div>`); };
  F.act.poClose = id => { if (F.ask('Close this PO? Nothing more will be received against it.')) F.run('poc', t => { t.put('pur_orders', Object.assign(F.clone(F.get('pur_orders', id)), { status: 'cancelled' })); }).then(() => F.render()); };

  /* ======================= GRN ======================= */
  F.route('grns', {
    title: 'Goods Received', render() {
      const D = F.docBar('grns', F.rows('pur_grns').filter(F.cxF), { party: 'party', amt: x => x.value }), list = D.rows;
      return F.head('Goods received notes', `<button class="btn p" data-act="grnNew">+ New GRN</button>`, 'Stock comes in at the PO / typed rate: Dr 1300 / Cr 2050 Goods received not billed. When the supplier bill arrives, make the bill "From GRN".')
        + D.html + F.table([['No', g => `<b>${g.no}</b>`], ['Date', g => F.fd(g.date)], ['Supplier', g => F.esc(F.pname(g.party))], ['PO', g => F.esc(g.poNo || '')], ['Value', g => F.m(g.value), 'r'], ['Status', g => F.stBadge(g.status)], ['', g => `<button class="btn sm" data-act="docFile" data-id="pur_grns|${g.id}">View</button> ` + (g.status === 'open' ? `<button class="btn sm edit" data-act="billFromGrn" data-id="${g.id}">Bill</button> <button class="btn sm d edit" data-act="grnCancel" data-id="${g.id}">Cancel</button>` : '')]], list, { empty: 'No GRNs.' });
    }
  });
  F.act.grnNew = poId => {
    const keep = { d: F.val('gr_d'), ref: F.val('gr_ref') };
    const po = poId ? F.get('pur_orders', poId) : null, pend = po ? poPending(po) : [];
    const rows = pend.filter(x => x.pend > 0).map(x => ({ sku: x.item + '|' + x.variant, qty: x.pend, rate: x.rate }));
    F.S._grnPo = poId || '';
    const strip = po ? `<div class="flowbox"><div class="fbh">📋 <b>${po.no}</b> · ordered ${F.fd(po.date)} · expected ${F.fd(po.exp)} <button class="btn sm" data-act="docFile" data-id="pur_orders|${po.id}">View PO</button></div><table class="grid sm"><tr><th>Item</th><th class="r">Ordered</th><th class="r">Received before</th><th class="r">Still to come</th></tr>${pend.map(x => `<tr><td>${F.esc(F.skuLabel(x.item, x.variant))}</td><td class="r">${F.qf(x.ordered)}</td><td class="r">${F.qf(x.rec)}</td><td class="r"><b>${F.qf(x.pend)}</b></td></tr>`).join('')}</table><p class="muted sm">The lines below are filled with what is still to come — change the quantities to what really arrived.</p></div>` : '<div id="gr_link"></div>';
    F.modal(po ? 'Receive against ' + po.no : 'New GRN', `<div class="row3">${F.fld('Supplier', po ? `<input readonly value="${F.esc(F.pname(po.party))}"><input type="hidden" id="gr_p" value="${po.party}">` : supCombo('gr_p', '', 'grSup'))}${F.fld('Date', F.inp('gr_d', keep.d || today(), { type: 'date' }))}${F.fld('Supplier delivery note no', F.inp('gr_ref', keep.ref || ''))}</div>`
      + strip + fgToggle() + F.grid('gr', [{ k: 'sku', h: 'Item', t: 'sku', items: matItems, w: '45%' }, { k: 'qty', h: 'Qty received', t: 'num' }, { k: 'rate', h: 'Rate', t: 'money' }, { k: 'a', h: 'Value', t: 'calc', f: r => F.m(Math.round((r.qty || 0) * (r.rate || 0))) }], rows, { change: (r, k) => { if (k === 'sku' && r.sku && !r.rate) { r.rate = (F.item(skuOf(r)[0]) || {}).buyPrice || F.avgCost(...skuOf(r)); return true; } }, foot: rs => `<div class="totbox"><div class="t"><span>Value</span><b>${F.m(F.sum(rs, r => Math.round((r.qty || 0) * (r.rate || 0))))}</b></div></div>` }),
      `<button class="btn" data-act="close">Cancel</button><button class="btn p" data-act="grnSave">Receive into stock</button>`, 'lg');
  };
  /* supplier chosen on a new GRN: show the purchase orders still waiting for goods */
  F.on.grSup = () => { const pid = F.val('gr_p'), box = F.$('gr_link'); if (!box) return; const ps = pid ? openPOs(pid) : [];
    box.innerHTML = !pid ? '' : ps.length ? `<div class="flowbox"><div class="fbh">📋 <b>Purchase orders waiting for goods</b> from ${F.esc(F.pname(pid))}</div><table class="grid sm"><tr><th>PO</th><th>Date</th><th>Expected</th><th>Still to come</th><th class="r">Value</th><th></th></tr>${ps.map(p => { const pd = poPending(p).filter(x => x.pend > 0); return `<tr><td><b>${p.no}</b> ${F.stBadge(p.status)}</td><td>${F.fd(p.date)}</td><td class="${p.exp < today() ? 'bad' : ''}">${F.fd(p.exp)}</td><td>${linesTxt(pd.map(x => ({ item: x.item, variant: x.variant, qty: x.pend })))}</td><td class="r">${F.m(F.sum(pd, x => Math.round(x.pend * x.rate)))}</td><td><button class="btn sm p" data-act="grnNew" data-id="${p.id}">Receive this PO</button></td></tr>`; }).join('')}</table><p class="muted sm">Or type the lines below for goods that came without a PO.</p></div>` : `<p class="muted sm">No open purchase orders for this supplier — type the lines below.</p>`; };
  F.act.grnSave = () => F.run('grn', t => {
    const party = F.val('gr_p'), date = F.val('gr_d'), poId = F.S._grnPo; if (!party) throw new Error('Choose the supplier');
    const ls = F.G.gr.rows.filter(r => r.sku && r.qty > 0); if (!ls.length) throw new Error('Add lines');
    const id = F.uid(), no = t.no('GRN'), src = { t: 'grn', id, no }, jl = [], lines = [];
    ls.forEach(r => { const [item, variant] = skuOf(r), v = Math.round(r.qty * (r.rate || 0)); if (!v) throw new Error('Enter the rate for ' + F.skuLabel(item, variant)); t.in({ date, item, variant, qty: r.qty, value: v, type: 'GRN', src }); jl.push({ a: F.stockAcc(item), dr: v, it: item }); lines.push({ item, variant, qty: F.q3(r.qty), rate: r.rate, value: v }); setLatest(t, item, r.rate); });
    if (poId) { const po0 = F.get('pur_orders', poId), pd = poPending(po0); lines.forEach(l => { const x = pd.find(y => y.item === l.item && y.variant === l.variant); if (!x) { if (!F.ask(F.skuLabel(l.item, l.variant) + ' is not on ' + po0.no + '. Receive it anyway?')) throw new Error('Cancelled'); } else if (l.qty > x.pend + 1e-9 && !F.ask(F.skuLabel(l.item, l.variant) + ': receiving ' + F.qf(l.qty) + ' but only ' + F.qf(x.pend) + ' is still to come on ' + po0.no + '. Continue?')) throw new Error('Cancelled'); }); }
    const value = F.sum(lines, l => l.value); jl.push({ a: '2050', cr: value, memo: F.pname(party) });
    const je = t.post({ date, narr: 'GRN ' + no + ' — ' + F.pname(party), src, lines: jl });
    const po = poId ? F.get('pur_orders', poId) : null;
    t.put('pur_grns', { id, no, date, party, po: poId, poNo: po ? po.no : '', ref: F.val('gr_ref'), lines, value, je: je.id, status: 'open' });
    if (po) { const rc = poRecv(po); lines.forEach(l => { const k = F.key(l.item, l.variant); rc[k] = (rc[k] || 0) + l.qty; }); const full = po.lines.every(l => (rc[F.key(l.item, l.variant)] || 0) >= l.qty - 1e-9); t.put('pur_orders', Object.assign(F.clone(po), { status: full ? 'received' : 'partial' })); }
    t.audit('post', 'pur_grns', no, F.m(value));
  }, 'Goods received').then(ok => { if (ok) { F.close(); F.render(); } });
  F.act.grnCancel = id => { if (!F.ask('Cancel this GRN? The stock is taken out again.')) return; F.run('grnc', t => { const g = F.get('pur_grns', id); t.voidMoves(id); t.voidJe(g.je); t.put('pur_grns', Object.assign(F.clone(g), { status: 'cancelled' })); fixBuy(t, g); if (g.status === 'billed') throw new Error(g.no + ' is already billed (' + (g.billNo || 'bill') + '). Cancel the bill first.'); if (g.po) { const po = F.get('pur_orders', g.po); if (po && po.status !== 'cancelled') { const rc = poRecv(po); g.lines.forEach(l => { const k = F.key(l.item, l.variant); rc[k] = (rc[k] || 0) - l.qty; }); const any = po.lines.some(l => (rc[F.key(l.item, l.variant)] || 0) > 1e-9); t.put('pur_orders', Object.assign(F.clone(po), { status: any ? 'partial' : 'open' })); } } t.audit('cancel', 'pur_grns', g.no); }, 'GRN cancelled').then(() => F.render()); };

  /* ======================= SUPPLIER BILLS ======================= */
  F.route('bills', {
    title: 'Supplier Bills', render() {
      const D = F.docBar('bills', F.rows('pur_bills').filter(F.cxF), { party: 'party', amt: x => x.total, bal: x => x.status === 'cancelled' ? 0 : x.total - F.docPaid('bill', x.id) }), list = D.rows, live = F.live('pur_bills');
      return F.head('Supplier bills', `<button class="btn" data-act="billGrnPick">From GRN</button><button class="btn" data-act="cashBuy">💵 Cash purchase</button><button class="btn p" data-act="billNew">+ Direct bill</button>`, 'A direct bill can mix stock lines (materials, misc items) and expense lines (electricity, transport, repairs…). Expense lines can be allocated to jobs.')
        + `<div class="kpis">${F.kpi('Payable', F.rs(F.sum(live, b => Math.max(0, b.total - F.docPaid('bill', b.id)))))}${F.kpi('GRNs not billed', F.rs(F.bal('2050')), F.rows('pur_grns').filter(g => g.status === 'open').length + ' GRNs')}${F.kpi('Bills this month', F.rs(F.sum(live.filter(b => b.date >= F.monthStart()), b => b.total)))}</div>`
        + D.html + F.table([['No', b => `<b>${b.no}</b>`], ['Supplier inv', b => F.esc(b.ref || '') + (b.status !== 'cancelled' && !b.opening && F.act.billRefEdit ? ` <button class="btn sm edit" data-act="billRefEdit" data-id="${b.id}" title="Change the supplier invoice number">✎</button>` : '')], ['Date', b => F.fd(b.date)], ['Supplier', b => F.esc(F.pname(b.party))], ['Due', b => F.fd(b.due)], ['Total', b => F.m(b.total), 'r'], ['Balance', b => b.status === 'cancelled' ? '' : F.m(b.total - F.docPaid('bill', b.id)), 'r'], ['Status', b => F.stBadge(bstat(b))],
        ['', b => `<button class="btn sm" data-act="docFile" data-id="pur_bills|${b.id}">View</button> ${bstat(b) !== 'paid' && bstat(b) !== 'cancelled' ? `<button class="btn sm edit" data-act="payNew" data-id="${b.party}">Pay</button>` : ''}${bstat(b) === 'unpaid' || (b.paidNow && b.status !== 'cancelled' && F.docPaid('bill', b.id) <= ((F.get('pur_payments', b.paidNow) || {}).status === 'posted' ? F.get('pur_payments', b.paidNow).amount : 0)) ? ` <button class="btn sm d edit" data-act="billCancel" data-id="${b.id}">Cancel</button>` : ''}`]], list, { empty: 'No bills.' });
    }
  });
  const billModal = pre => {
    pre = pre || {}; F.S._bill = { grns: [], pos: [], cash: !!pre.cash }; const cb = F.cashBank ? F.cashBank() : F.rows('acc_accounts').filter(a => a.kind === 'cash' || a.kind === 'bank'), cash1 = (cb.find(a => a.kind === 'cash') || cb[0] || {}).code;
    F.modal(pre.cash ? '💵 Cash purchase — items go to stock, paid now' : 'Supplier bill', (pre.cash ? `<p class="muted sm">For small buys paid on the spot (raw materials, thread, glue, packing, misc items…). Stock lines go into stock at the price paid — they are <b>not</b> expenses; they become cost when issued to a job. No PO or GRN needed. Leave the supplier empty for a shop with no account — it is kept under "Cash purchases (sundry)".</p>` : '') + `<div class="row4">${F.fld(pre.cash ? 'Supplier / shop (optional)' : 'Supplier', supCombo('bl_p', pre.party || '', 'blSup'))}${F.fld('Supplier invoice no', F.inp('bl_ref', '', { ph: F.ctl && F.ctl('billNoMode') === 'auto' && !pre.cash ? 'empty = next number' : '' }))}${F.fld('Bill date', F.inp('bl_d', today(), { type: 'date' }))}${pre.cash ? `<input type="hidden" id="bl_days" value="0">` : F.fld('Credit days', F.inp('bl_days', (F.party(pre.party) || {}).creditDays || 30, { type: 'number' }))}</div>`
      + `<div class="row3">${F.fld('Payment', `<select id="bl_pay"><option value="">On credit — pay later</option>${cb.map(a => `<option value="${F.esc(a.code)}" ${pre.cash && a.code === cash1 ? 'selected' : ''}>Paid now from ${F.esc(a.code + ' ' + a.name)}</option>`).join('')}</select>`)}</div>`
      + `<div id="bl_link"></div><h3>Stock lines</h3>` + fgToggle() + F.grid('bls', [{ k: 'sku', h: 'Item', t: 'sku', items: matItems, w: '36%' }, { k: 'from', h: 'From', t: 'calc', f: r => r.grn ? `<span class="pill-s g">${F.esc((F.get('pur_grns', r.grn) || {}).no || 'GRN')}</span>` : r.po ? `<span class="pill-s b">${F.esc((F.get('pur_orders', r.po) || {}).no || 'PO')}</span>` : '<span class="muted sm">direct</span>' }, { k: 'qty', h: 'Qty', t: 'num' }, { k: 'rate', h: 'Bill rate', t: 'money' }, { k: 'a', h: 'Amount', t: 'calc', f: r => F.m(Math.round((r.qty || 0) * (r.rate || 0))) }], [], { change: (r, k) => { if (k === 'sku' && r.sku && !r.rate) { r.rate = (F.item(skuOf(r)[0]) || {}).buyPrice || 0; return true; } }, foot: () => billFoot() })
      + `<h3 style="margin-top:12px">Expense / service lines <small class="muted">(transport, loading, repairs… on the same bill — leave empty if none)</small></h3>` + F.grid('ble', [{ k: 'acc', h: 'Expense account', t: 'acc', items: () => F.accItems(a => a.type === 'expense' && !['contra', 'cogs'].includes(a.nature) || a.type === 'asset' && ['Fixed assets', 'Receivables'].includes(a.grp) && !a.ctl), w: '42%' }, { k: 'memo', h: 'Description', t: 'text' }, { k: 'amt', h: 'Amount', t: 'money' }], [], { foot: () => billFoot() }) + `<div class="row2"><label class="sm"><input type="checkbox" id="bl_land"> Add these expense lines to the cost of the materials (transport, loading, duty)</label>${F.fld('… materials of', `<select id="bl_landfor"><option value="">this bill</option>${F.live('pur_bills').filter(b => !b.opening && (b.lines || []).some(l => l.item)).sort((x, y) => x.date < y.date ? 1 : -1).slice(0, 40).map(b => `<option value="${b.id}">${b.no} · ${F.fd(b.date)} · ${F.esc(F.pname(b.party))}</option>`).join('')}</select>`)}</div>` + F.allocUI('bla')
      + `<div class="row2" style="margin-top:10px"><div>${F.setting('vatOn') ? `<label class="sm"><input type="checkbox" id="bl_vat" data-on="blVat"> Input VAT ${F.setting('vatRate')}% (claimable)</label>` : ''}</div><div id="bl_tot"></div></div>`,
      `<button class="btn" data-act="close">Cancel</button><button class="btn p" data-act="billSave">${pre.cash ? 'Post &amp; pay' : 'Post bill'}</button>`, 'xl');
    F.$('bl_tot').innerHTML = billTotals().html;
    if (pre.party) { F.on.blSup(); (pre.grns || []).forEach(id => { const c = document.querySelector(`.blg[value="${id}"]`); if (c) c.checked = true; }); (pre.pos || []).forEach(id => { const c = document.querySelector(`.blo[value="${id}"]`); if (c) c.checked = true; }); F.on.blPick(); }
  };
  /* supplier chosen: everything of that supplier still waiting for a bill */
  F.on.blSup = () => { const pid = F.val('bl_p'), box = F.$('bl_link'); if (pid && F.$('bl_ref') && F.ctl && F.ctl('billNoMode') === 'auto' && !(F.party(pid) || {}).sundry) F.$('bl_ref').placeholder = 'next: ' + F.nextBillRef(pid); if (!box) return; if (!pid) { box.innerHTML = ''; return; }
    const gs = openGRNs(pid), ps = openPOs(pid);
    box.innerHTML = (gs.length || ps.length) ? `<div class="flowbox"><div class="fbh">🔗 <b>Waiting for a bill from ${F.esc(F.pname(pid))}</b> — tick what this bill is for</div>
      ${gs.length ? `<table class="grid sm"><tr><th style="width:26px"></th><th>Goods received (GRN)</th><th>Date</th><th>PO</th><th>Delivery note</th><th>Items</th><th class="r">Value</th></tr>${gs.map(g => `<tr><td><input type="checkbox" class="blg" value="${g.id}" data-on="blPick"></td><td><b>${g.no}</b></td><td>${F.fd(g.date)}</td><td>${F.esc(g.poNo || '—')}</td><td>${F.esc(g.ref || '')}</td><td>${linesTxt(g.lines)}</td><td class="r"><b>${F.m(g.value)}</b></td></tr>`).join('')}</table>` : ''}
      ${ps.length ? `<table class="grid sm" style="margin-top:6px"><tr><th style="width:26px"></th><th>Purchase order — goods came WITH this bill (no GRN)</th><th>Date</th><th>Still to come</th><th class="r">Value</th></tr>${ps.map(p => { const pd = poPending(p).filter(x => x.pend > 0); return `<tr><td><input type="checkbox" class="blo" value="${p.id}" data-on="blPick"></td><td><b>${p.no}</b> ${F.stBadge(p.status)}</td><td>${F.fd(p.date)}</td><td>${linesTxt(pd.map(x => ({ item: x.item, variant: x.variant, qty: x.pend })))}</td><td class="r">${F.m(F.sum(pd, x => Math.round(x.pend * x.rate)))}</td></tr>`; }).join('')}</table>` : ''}
      <p class="muted sm">GRN lines keep the received quantity (change only the rate if the bill price differs). PO lines are received into stock by this bill. You can also add lines that were not ordered.</p></div>` : `<p class="muted sm">Nothing from ${F.esc(F.pname(pid))} is waiting for a bill — type the lines below.</p>`;
    const p = F.party(pid); if (p && p.creditDays && F.$('bl_days')) F.$('bl_days').value = p.creditDays; };
  F.on.blPick = () => {
    const gs = F.$$('.blg:checked').map(x => x.value), ps = F.$$('.blo:checked').map(x => x.value); F.S._bill = { grns: gs, pos: ps };
    const own = F.G.bls.rows.filter(r => !r.grn && !r.po && (r.sku || r.qty));
    const rows = [];
    gs.forEach(id => F.get('pur_grns', id).lines.forEach(l => rows.push({ sku: l.item + '|' + l.variant, qty: l.qty, rate: l.rate, grn: id })));
    ps.forEach(id => poPending(F.get('pur_orders', id)).filter(x => x.pend > 0).forEach(x => rows.push({ sku: x.item + '|' + x.variant, qty: x.pend, rate: x.rate, po: id })));
    F.G.bls.rows = rows.concat(own); if (!F.G.bls.rows.length) F.G.bls.rows.push({}); F.gridRedraw('bls');
  };
  const billTotals = () => { const s = F.sum((F.G.bls ? F.G.bls.rows : []).filter(r => r.sku && r.qty), r => Math.round(r.qty * (r.rate || 0))), e = F.sum((F.G.ble && F.$('g_ble') ? F.G.ble.rows : []).filter(r => r.acc && r.amt), r => r.amt), vat = F.chk('bl_vat') ? Math.round((s + e) * F.setting('vatRate') / 100) : 0; return { s, e, vat, total: s + e + vat, html: `<div class="totbox"><div><span>Stock</span><b>${F.m(s)}</b></div><div><span>Expenses</span><b>${F.m(e)}</b></div>${vat ? `<div><span>VAT</span><b>${F.m(vat)}</b></div>` : ''}<div class="t"><span>Bill total</span><b>${F.m(s + e + vat)}</b></div></div>` }; };
  const billFoot = () => { setTimeout(() => { const b = F.$('bl_tot'); if (b) b.innerHTML = billTotals().html; }); return ''; };
  F.on.blVat = () => { F.$('bl_tot').innerHTML = billTotals().html; };
  F.act.billNew = (i, e, v, pre) => billModal(pre && pre.party ? pre : undefined);
  F.act.cashBuy = () => billModal({ cash: true });
  F.act.billFromGrn = id => { const g = F.get('pur_grns', id); billModal({ party: g.party, grns: [id] }); };
  F.act.billFromPo = id => { const p = F.get('pur_orders', id); billModal({ party: p.party, pos: [id] }); };
  F.act.billGrnPick = () => { const open = F.rows('pur_grns').filter(g => g.status === 'open'); if (!open.length) return F.toast('No GRNs waiting for a bill'); F.modal('GRNs waiting for a bill', F.table([['GRN', g => `<b>${g.no}</b>`], ['Date', g => F.fd(g.date)], ['Supplier', g => F.esc(F.pname(g.party))], ['PO', g => F.esc(g.poNo || '')], ['Items', g => linesTxt(g.lines, 3)], ['Value', g => F.m(g.value), 'r'], ['', g => `<button class="btn sm p" data-act="billFromGrn" data-id="${g.id}">Bill</button>`]], open), '<button class="btn" data-act="close">Close</button>', 'lg'); };
  F.act.billSave = () => F.run('bill', t => {
    let party = F.val('bl_p'); const date = F.val('bl_d'), payAcc = F.val('bl_pay');
    if (!party && payAcc) { const ex = F.rows('mst_parties').find(p => p.sundry === 'cashbuy'); if (ex) party = ex.id; else { party = F.uid(); t.put('mst_parties', { id: party, code: t.no('P'), name: 'Cash purchases (sundry)', type: 'supplier', sundry: 'cashbuy', creditDays: 0, active: true }); } }
    if (!party) throw new Error('Choose the supplier (or choose "Paid now" for a cash purchase without a supplier)');
    const rows = F.G.bls.rows.filter(r => r.sku && r.qty > 0), el = F.G.ble && F.$('g_ble') ? F.G.ble.rows.filter(r => r.acc && r.amt) : [];
    if (!rows.length && !el.length) throw new Error('Add stock or expense lines');
    const RF = F.billRef ? F.billRef(party, F.val('bl_ref')) : { ref: F.val('bl_ref') };   /* empty → the supplier's next number (Control Centre); a double number is stopped by the save guard */
    const grns = [...new Set(rows.filter(r => r.grn).map(r => r.grn))], pos = [...new Set(rows.filter(r => r.po && !r.grn).map(r => r.po))];
    const tt = billTotals(), id = F.uid(), no = t.no('BILL'), src = { t: 'bill', id, no }, jl = [], lines = [];
    grns.forEach(gid => {
      const g = F.get('pur_grns', gid); if (!g || g.status !== 'open') throw new Error('GRN ' + (g ? g.no : '') + ' is already billed or cancelled');
      if (g.party !== party) throw new Error(g.no + ' belongs to another supplier');
      jl.push({ a: '2050', dr: g.value, memo: g.no });
      g.lines.forEach(gl => { const rs = rows.filter(r => r.grn === gid && skuOf(r)[0] === gl.item && (skuOf(r)[1] || '') === (gl.variant || '')); if (!rs.length) throw new Error(g.no + ': the line ' + F.skuLabel(gl.item, gl.variant) + ' was removed — untick the GRN instead of deleting its lines'); });
      rows.filter(r => r.grn === gid).forEach(r => { const [item, variant] = skuOf(r), gl = g.lines.find(l => l.item === item && (l.variant || '') === (variant || '')); if (!gl) throw new Error(F.skuLabel(item, variant) + ' is not on ' + g.no); if (Math.abs(r.qty - gl.qty) > 1e-9) throw new Error(g.no + ': ' + F.skuLabel(item, variant) + ' was received as ' + F.qf(gl.qty) + ' — the bill must have the same quantity (bill the difference as a direct line)');
        const v = Math.round(r.qty * r.rate), diff = v - gl.value; lines.push({ item, variant, qty: r.qty, rate: r.rate, amount: v, grn: gid });
        if (diff) { const oh = t.stock(item, variant).qty; if (oh >= r.qty - 1e-9) { t.revalue({ date, item, variant, value: diff, type: 'price adj', src }); jl.push({ a: F.stockAcc(item), dr: diff, it: item }); } else jl.push({ a: '5310', dr: diff, it: item }); }
        setLatest(t, item, r.rate); });
      t.put('pur_grns', Object.assign(F.clone(g), { status: 'billed', bill: id, billNo: no }));
    });
    rows.filter(r => !r.grn).forEach(r => { const [item, variant] = skuOf(r), v = Math.round(r.qty * (r.rate || 0)); if (!v) throw new Error('Enter the rate for ' + F.skuLabel(item, variant)); t.in({ date, item, variant, qty: r.qty, value: v, type: 'purchase', src }); jl.push({ a: F.stockAcc(item), dr: v, it: item }); lines.push(Object.assign({ item, variant, qty: r.qty, rate: r.rate, amount: v }, r.po ? { po: r.po } : {})); setLatest(t, item, r.rate); });
    pos.forEach(pid => { const po = F.get('pur_orders', pid), rc = poRecv(po); lines.filter(l => l.po === pid).forEach(l => { const k = F.key(l.item, l.variant); rc[k] = (rc[k] || 0) + l.qty; }); t.put('pur_orders', Object.assign(F.clone(po), { status: po.lines.every(l => (rc[F.key(l.item, l.variant)] || 0) >= l.qty - 1e-9) ? 'received' : 'partial' })); });
    const land = F.chk('bl_land') && el.length;
    if (land) { const fb = F.val('bl_landfor') && F.get('pur_bills', F.val('bl_landfor')), tl = ((fb ? fb.lines : lines) || []).filter(l => l.item && l.qty > 0); if (!tl.length) throw new Error('There are no material lines to add the transport to — choose the bill of those materials');
      if (fb && fb.date > date) throw new Error('This bill is dated before ' + fb.no + ' — use the same date or later');
      F.split(F.sum(el, r => r.amt), tl.map(l => l.amount || 1)).forEach((v, i) => { if (!v) return; const l = tl[i], oh = Math.max(0, t.stock(l.item, l.variant).qty), st = Math.round(v * Math.min(1, oh / l.qty)); if (st) { t.revalue({ date, item: l.item, variant: l.variant, value: st, type: 'transport cost', src }); jl.push({ a: F.stockAcc(l.item), dr: st, it: l.item, memo: 'Transport / landed cost' }); } if (v - st) jl.push({ a: '5250', dr: v - st, memo: 'Transport of materials already used' }); }); }
    else el.forEach(r => jl.push({ a: r.acc, dr: r.amt, memo: r.memo || '' }));
    if (tt.vat) jl.push({ a: '1270', dr: tt.vat });
    jl.push({ a: '2000', cr: tt.total, p: party });
    const je = t.post({ date, narr: 'Bill ' + no + (RF.ref ? ' (' + RF.ref + ')' : '') + ' — ' + F.pname(party) + (grns.length ? ' · ' + grns.map(g => F.get('pur_grns', g).no).join(', ') : ''), src, lines: jl });
    if (el.length && !land) { const sh = F.readAlloc('bla', null); if (sh) F.txAllocate(t, je, sh); }
    t.put('pur_bills', { id, no, ...RF, date, due: F.addDays(date, parseInt(F.val('bl_days')) || 0), party, grns, pos, lines, exp: el.map(r => ({ acc: r.acc, memo: r.memo || '', amount: r.amt })), ...(land ? { landed: F.val('bl_landfor') || 'this' } : {}), vat: tt.vat, total: tt.total, je: je.id, status: 'posted' });
    if (payAcc) { const pid = F.uid(), pno = t.no('PAY'), psrc = { t: 'payment', id: pid, no: pno }, an = (F.acct(payAcc) || {}).name || payAcc;
      const pje = t.post({ date, narr: 'Payment ' + pno + ' to ' + F.pname(party) + ' — bill ' + no + ' paid on purchase', src: psrc, lines: [{ a: payAcc, cr: tt.total }, { a: '2000', dr: tt.total, p: party }] });
      t.put('pur_payments', { id: pid, no: pno, date, party, method: 'cash', acc: payAcc, chq: null, tenders: [{ m: 'cash', acc: payAcc, amt: tt.total }], endorsed: [], amount: tt.total, adj: 0, settled: tt.total, alloc: [{ doc: id, no, amt: tt.total }], advance: 0, je: pje.id, status: 'posted', withBill: id });
      t.put('pur_bills', Object.assign(F.clone(t.ops.filter(o => o.col === 'pur_bills' && o.rec.id === id).pop().rec), { paidNow: pid, payNo: pno }));
      t.audit('post', 'pur_payments', pno, F.m(tt.total) + ' with ' + no); }
    t.audit('post', 'pur_bills', no, F.m(tt.total));
  }, F.val('bl_pay') ? 'Purchase posted and paid' : 'Bill posted').then(ok => { if (ok) { F.close(); F.render(); } });
  F.act.billCancel = id => { const b0 = F.get('pur_bills', id); if (!F.ask(b0 && b0.paidNow ? 'Cancel this cash purchase? The stock is taken out and the payment ' + (b0.payNo || '') + ' is cancelled too (money back in the cash account).' : 'Cancel this bill?')) return; F.run('billc', t => { const b = F.get('pur_bills', id); if (b.charge) throw new Error(b.no + ' is a returned-cheque charge from the supplier; it cannot be cancelled here.'); const pn = b.paidNow && F.get('pur_payments', b.paidNow), pnLive = pn && pn.status === 'posted'; if (F.docPaid('bill', id) - (pnLive ? pn.amount : 0) > 0) throw new Error('This bill has payments against it. Cancel them first.'); if (pnLive) { t.voidJe(pn.je); t.put('pur_payments', Object.assign(F.clone(pn), { status: 'cancelled' })); t.audit('cancel', 'pur_payments', pn.no, 'with ' + b.no); } if (!(b.grns || []).length) t.voidMoves(id); else { t.voidMoves(id); b.grns.forEach(g => t.put('pur_grns', Object.assign(F.clone(F.get('pur_grns', g)), { status: 'open', bill: '', billNo: '' }))); } (b.pos || []).forEach(pid => { const po = F.get('pur_orders', pid); if (!po || po.status === 'cancelled') return; const rc = poRecv(po, b.id), any = po.lines.some(l => (rc[F.key(l.item, l.variant)] || 0) > 0); t.put('pur_orders', Object.assign(F.clone(po), { status: any ? 'partial' : 'open' })); }); t.voidJe(b.je); t.put('pur_bills', Object.assign(F.clone(b), { status: 'cancelled' })); fixBuy(t, b); t.audit('cancel', 'pur_bills', b.no); }, 'Bill cancelled').then(() => F.render()); };

  /* ======================= PAYMENTS ======================= */
  F.route('payments', {
    title: 'Supplier Payments', render() {
      const D = F.docBar('payments', F.rows('pur_payments').filter(F.cxF), { party: 'party', amt: x => x.amount }), list = D.rows;
      return F.head('Supplier payments', `<button class="btn p" data-act="payNew">+ Pay supplier</button>`, 'A cheque payment reduces the supplier at once and sits in 2150 Cheques issued until the bank clears it (Cheques screen).')
        + D.html + F.table([['No', r => `<b>${r.no}</b>`], ['Date', r => F.fd(r.date)], ['Supplier', r => F.esc(F.pname(r.party))], ['Method', r => F.tenderText(r, true)], ['Amount', r => F.m(r.amount), 'r'], ['Against', r => (r.alloc || []).map(a => a.no).join(', ') + (r.advance ? ' · advance ' + F.m(r.advance) : '')], ['Status', r => F.stBadge(r.status)], ['', r => `<button class="btn sm" data-act="docFile" data-id="pur_payments|${r.id}">View</button> <button class="btn sm" data-act="payPrint" data-id="${r.id}">Voucher</button>${r.status === 'posted' ? ` <button class="btn sm d edit" data-act="payCancel" data-id="${r.id}">Cancel</button>` : ''}`]], list, { empty: 'No payments.' });
    }
  });
  F.act.payNew = (pid, el, ev, pre) => {
    F.modal('Pay supplier', `<div class="row3">${F.fld('Supplier', supCombo('py_p', pid || '', 'pyParty'))}${F.fld('Date', F.inp('py_d', today(), { type: 'date' }))}${F.fld('Total paid (Rs)', F.inp('py_amt', '', { type: 'number', step: '0.01', attr: 'readonly tabindex="-1"' }))}</div>
      ${F.tenderBox('py', pre && pre.tenders)}<div id="py_open"></div>`,
      `<button class="btn" data-act="close">Cancel</button><button class="btn p" data-act="paySave">Post payment</button>`, 'lg');
    F.tenderDraw('py'); if (pid) F.on.pyParty();
  };
  F.on.pyM = () => { }; F.on.pyEnd = () => { };
  F.on.pyParty = () => { const pid = F.val('py_p'), bl = pid ? F.openBills(pid) : [], adv = pid ? F.drBal({ p: pid, a: '1260' }) : 0; F.$('py_open').innerHTML = pid ? `<h3>Unpaid bills</h3>${bl.length ? `<table class="grid"><tr><th>Bill</th><th>Supplier inv</th><th>Date</th><th class="r">Due</th><th class="r">Pay</th></tr>${bl.map(b => `<tr><td>${b.no}</td><td>${F.esc(b.ref || '')}</td><td>${F.fd(b.date)}</td><td class="r">${F.m(b.due)}</td><td><input class="pya r" type="number" step="0.01" data-id="${b.id}" data-no="${b.no}" data-max="${b.due}"></td></tr>`).join('')}</table>` : '<p class="muted">No unpaid bills.</p>'}<p class="muted sm">Anything not allocated is recorded as an advance to the supplier (1260). Advance available: <b>${F.m(adv)}</b>.</p>` : ''; F.on.pyAmt(); };
  F.on.pyAmt = () => { let a = F.c(F.val('py_amt')); F.$$('.pya').forEach(x => { const v = Math.min(a, +x.dataset.max); x.value = v > 0 ? F.dc(v) : ''; a -= Math.max(0, v); }); };
  F.act.paySave = () => F.run('pay', t => {
    const party = F.val('py_p'), date = F.val('py_d'); if (!party) throw new Error('Choose the supplier');
    const tenders = F.tenderRead('py', party, date), adj = F.sum(tenders.filter(x => x.adj), x => x.amt), settled = F.sum(tenders, x => x.amt), amount = settled - adj; if (!(settled > 0)) throw new Error('Enter the amount');
    const alloc = F.$$('.pya').map(x => ({ doc: x.dataset.id, no: x.dataset.no, amt: F.c(x.value), max: +x.dataset.max })).filter(a => a.amt > 0);
    alloc.forEach(a => { if (a.amt > a.max) throw new Error('Too much allocated to ' + a.no); delete a.max; });
    const allocated = F.sum(alloc, a => a.amt); if (allocated > settled) throw new Error('Allocated more than paid');
    if (adj > allocated) throw new Error('A discount received can only clear bills — set at least ' + F.m(adj) + ' against bills');
    const advance = settled - allocated, id = F.uid(), no = t.no('PAY'), src = { t: 'payment', id, no };
    if (tenders.some(x => x.m === 'advance') && advance > F.sum(tenders.filter(x => x.m !== 'advance'), x => x.amt)) throw new Error('Money taken from the advance must be set against bills');
    const jl = tenders.map(x => x.m === 'cheque' ? { a: '2150', cr: x.amt, p: party, memo: 'Cheque ' + x.no } : x.m === 'endorse' ? { a: '1110', cr: x.amt, p: x.cparty, memo: 'Cheque ' + x.no + ' endorsed' } : x.m === 'advance' ? { a: '1260', cr: x.amt, p: party, memo: 'from advance' } : x.m === 'discr' ? { a: '4130', cr: x.amt, p: party, memo: 'Discount received' } : { a: x.acc, cr: x.amt });
    if (allocated) jl.push({ a: '2000', dr: allocated, p: party }); if (advance) jl.push({ a: '1260', dr: advance, p: party });
    const chqs = tenders.filter(x => x.m === 'cheque'), ends = tenders.filter(x => x.m === 'endorse'), one = tenders.length === 1 ? tenders[0] : null;
    const je = t.post({ date, narr: 'Payment ' + no + ' to ' + F.pname(party) + (chqs.length ? ' — cheque' + (chqs.length > 1 ? 's ' : ' ') + chqs.map(c => c.no).join(', ') : '') + (ends.length ? ' — endorsed cheques ' + ends.map(c => c.no).join(', ') : ''), src, lines: jl });
    ends.forEach(x => { const c = F.get('bnk_cheques', x.chq); t.put('bnk_cheques', Object.assign(F.clone(c), { status: 'endorsed', endorsedTo: party, payment: id, endorsed: date, jes: (c.jes || []).concat(je.id) })); });
    const chq = chqs[0] ? { no: chqs[0].no, acc: chqs[0].acc, date: chqs[0].date } : null;
    t.put('pur_payments', { id, no, date, party, method: one ? one.m : 'mixed', acc: one && one.m === 'cash' ? one.acc : one && one.m === 'cheque' ? '2150' : one && one.m === 'endorse' ? '1110' : one ? '1260' : '', chq, tenders, endorsed: ends.map(x => x.chq), amount, adj, settled, alloc, advance, je: je.id, status: 'posted' });
    chqs.forEach(c => t.put('bnk_cheques', { kind: 'issued', party, no: c.no, acc: c.acc, chqDate: c.date, date, amount: c.amt, status: 'pending', payment: id, ref: no, jes: [je.id] }));
    t.audit('post', 'pur_payments', no, F.m(amount));
  }, 'Payment posted').then(ok => { if (ok) { F.close(); F.render(); } });
  F.act.payPrint = id => { const r = F.get('pur_payments', id); F.print('PAYMENT VOUCHER', `<p>Voucher <b>${r.no}</b> · ${F.fd(r.date)}</p><p>Paid to <b>${F.esc(F.pname(r.party))}</b> the sum of <b>Rs ${F.m(r.amount)}</b> by ${F.tenderText(r)}</p>${F.printExtras(r.amount)}${(r.alloc || []).length ? '<table><tr><th>Bill</th><th class="r">Amount</th></tr>' + r.alloc.map(a => `<tr><td>${a.no}</td><td class="r">${F.m(a.amt)}</td></tr>`).join('') + '</table>' : ''}<div class="sig"><div>Prepared</div><div>Approved</div><div>Received by</div></div>`); };
  F.act.payCancel = id => { if (!F.ask('Cancel this payment?')) return; F.run('payc', t => { const r = F.get('pur_payments', id), cs = F.rows('bnk_cheques').filter(x => x.payment === id && x.kind === 'issued' && x.status !== 'cancelled'); cs.forEach(x => { if (x.status !== 'pending') throw new Error('Cheque ' + x.no + ' is already ' + x.status + '.'); }); if (r.advance && F.drBal({ p: r.party, a: '1260' }) < r.advance) throw new Error('The advance from this payment was already used'); t.voidJe(r.je); cs.forEach(x => t.put('bnk_cheques', Object.assign(F.clone(x), { status: 'cancelled' }))); (r.endorsed || []).forEach(cid => { const ec = F.get('bnk_cheques', cid); if (ec.status !== 'endorsed') throw new Error('Endorsed cheque ' + ec.no + ' is already ' + ec.status); t.put('bnk_cheques', Object.assign(F.clone(ec), { status: 'pending', endorsedTo: '', payment: '' })); }); t.put('pur_payments', Object.assign(F.clone(r), { status: 'cancelled' })); t.audit('cancel', 'pur_payments', r.no); }, 'Payment cancelled').then(() => F.render()); };

  /* ======================= PURCHASE RETURNS ======================= */
  F.route('preturns', {
    title: 'Purchase Returns', render() {
      const D = F.docBar('preturns', F.rows('pur_returns').filter(F.cxF), { party: 'party', amt: x => x.total || x.value }), list = D.rows;
      return F.head('Purchase returns (debit notes)', `<button class="btn p" data-act="prNew">+ New return</button>`, 'Goods leave stock at average cost; the supplier is debited at the bill rate; any difference goes to 5310 Purchase price variance.')
        + D.html + F.table([['No', r => `<b>${r.no}</b>`], ['Date', r => F.fd(r.date)], ['Supplier', r => F.esc(F.pname(r.party))], ['Bill', r => F.esc((r.alloc[0] || {}).no || '')], ['Amount', r => F.m(r.total), 'r'], ['Status', r => F.stBadge(r.status)], ['', r => `<button class="btn sm" data-act="docFile" data-id="pur_returns|${r.id}">View</button>` + (r.status === 'posted' ? ` <button class="btn sm d edit" data-act="prCancel" data-id="${r.id}">Cancel</button>` : '')]], list, { empty: 'No returns.' });
    }
  });
  F.act.prNew = () => F.modal('Return to supplier', `<div class="row3">${F.fld('Supplier', supCombo('pr_p', '', 'prParty'))}${F.fld('Date', F.inp('pr_d', today(), { type: 'date' }))}${F.fld('Against bill', '<select id="pr_bill" data-on="prBill"><option value="">— none —</option></select>')}</div>`
    + '<div id="pr_link"></div>' + fgToggle() + F.grid('prt', [{ k: 'sku', h: 'Item', t: 'sku', items: matItems, w: '45%' }, { k: 'qty', h: 'Qty', t: 'num' }, { k: 'rate', h: 'Rate', t: 'money' }, { k: 'a', h: 'Amount', t: 'calc', f: r => F.m(Math.round((r.qty || 0) * (r.rate || 0))) }], [], {}) + F.fld('Reason', F.inp('pr_why', '')),
    `<button class="btn" data-act="close">Cancel</button><button class="btn p" data-act="prSave">Post return</button>`, 'lg');
  F.on.prParty = () => { const pid = F.val('pr_p'); F.$('pr_bill').innerHTML = '<option value="">— none —</option>' + F.live('pur_bills').filter(b => b.party === pid).map(b => `<option value="${b.id}">${b.no} · ${F.esc(b.ref || '')} · ${F.m(b.total)}</option>`).join(''); };
  F.on.prBill = t => { const b = F.get('pur_bills', t.value), box = F.$('pr_link'); if (!b) { if (box) box.innerHTML = ''; return; } const rt = F.returnable('bill', b); F.G.prt.rows = rt.filter(x => x.left > 0).map(x => ({ sku: x.item + '|' + x.variant, qty: 0, rate: x.price })); F.gridRedraw('prt'); if (box) box.innerHTML = F.returnBox(b.no, rt); };
  F.act.prSave = () => F.run('pr', t => {
    const party = F.val('pr_p'), date = F.val('pr_d'), billId = F.val('pr_bill'); if (!party) throw new Error('Choose the supplier');
    const ls = F.G.prt.rows.filter(r => r.sku && r.qty > 0); if (!ls.length) throw new Error('Enter quantities');
    const bill = billId ? F.get('pur_bills', billId) : null;
    if (bill) { const rt = F.returnable('bill', bill); ls.forEach(r => { const k = r.sku.split('|'), x = rt.find(y => y.item === k[0] && (y.variant || '') === (k[1] || '')); if (!x) throw new Error(F.skuLabel(k[0], k[1]) + ' is not on ' + bill.no); if (r.qty > x.left + 1e-9) throw new Error(F.skuLabel(k[0], k[1]) + ': only ' + F.qf(x.left) + ' can still be returned on ' + bill.no); }); }
    const id = F.uid(), no = t.no('PR'), src = { t: 'preturn', id, no }, jl = [];
    const lines = ls.map(r => { const [item, variant] = skuOf(r), amt = Math.round(r.qty * (r.rate || 0)), v = t.out({ date, item, variant, qty: r.qty, type: 'purchase return', src }); jl.push({ a: F.stockAcc(item), cr: v, it: item }); if (amt !== v) jl.push({ a: '5310', dr: v - amt, it: item }); return { item, variant, qty: r.qty, rate: r.rate, amount: amt, cost: v }; });
    const net = F.sum(lines, l => l.amount), vat = bill && bill.vat ? Math.round(net * F.setting('vatRate') / 100) : 0, total = net + vat;
    if (vat) jl.push({ a: '1270', cr: vat }); jl.push({ a: '2000', dr: total, p: party });
    let alloc = []; if (bill) { const due = bill.total - F.docPaid('bill', bill.id); alloc = [{ doc: bill.id, no: bill.no, amt: Math.min(due, total) }].filter(a => a.amt > 0); }
    const je = t.post({ date, narr: 'Purchase return ' + no + ' — ' + F.pname(party) + ' ' + F.val('pr_why'), src, lines: jl });
    t.put('pur_returns', { id, no, date, party, bill: billId, lines, total, vat, alloc, reason: F.val('pr_why'), je: je.id, status: 'posted' });
    t.audit('post', 'pur_returns', no);
  }, 'Return posted').then(ok => { if (ok) { F.close(); F.render(); } });
  F.act.prCancel = id => { if (!F.ask('Cancel this return?')) return; F.run('prc', t => { const r = F.get('pur_returns', id); t.voidMoves(id); t.voidJe(r.je); t.put('pur_returns', Object.assign(F.clone(r), { status: 'cancelled' })); }, 'Cancelled').then(() => F.render()); };
})(window.F);
