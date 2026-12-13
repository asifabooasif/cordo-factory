/* ============================================================================
   SALES: Quotations → Delivery notes → Invoices → Receipts, Sales returns.
   Accounting (professional perpetual inventory):
     Delivery note  Dr 5400 COGS            / Cr 1320 FG stock (avg cost)
     Invoice        Dr 1200 Customer (total) / Cr 4000 Sales, Dr 4010 discount, Cr 2500 VAT
                    (a direct invoice without a delivery note also does the COGS lines)
     Receipt        Dr Cash/Bank or 1110 Cheques in hand / Cr 1200 (allocated) + 2400 (advance)
     Return         Dr 4020 Returns (+VAT) / Cr 1200 ; Dr 1320 / Cr 5400 at cost
   Cost and profit % are shown on screen only — never on printed documents.
   ============================================================================ */
(F => {
  const today = F.today;
  const st = r => { if (r.status === 'cancelled') return 'cancelled'; const due = r.total - F.docPaid('inv', r.id); return due <= 0 ? 'paid' : due < r.total ? 'partial' : 'unpaid'; };
  F.invStatus = st;
  /* sales lists show finished articles only; materials appear only when "Also sell materials" is ticked (selling leftover/scrap) */
  const fgItems = () => F.skuItems(i => i.cat === F.FG || !!F.S._sellMat);
  F.on.sellMat = el => { F.S._sellMat = el.checked; ['qt', 'iv', 'dn', 'sr'].forEach(k => { if (F.G[k] && F.$('g_' + k)) F.gridRedraw(k); }); };
  const matToggle = () => `<label class="muted sm" style="display:inline-block;margin:4px 0"><input type="checkbox" data-on="sellMat" ${F.S._sellMat ? 'checked' : ''}> Also show materials & accessories (only to sell leftover stock)</label>`;
  const skuOf = r => r.sku ? r.sku.split('|') : ['', ''];
  const costOf = r => r.sku ? F.avgCost(...skuOf(r)) : 0;
  const markupOf = pid => { const p = F.party(pid); return p && p.markup != null ? p.markup : F.setting('defaultMarkup'); };
  const lineAmt = r => Math.round((r.qty || 0) * (r.price || 0) * (1 - (r.disc || 0) / 100));
  const lineGross = r => Math.round((r.qty || 0) * (r.price || 0));
  const totals = (rows, vat) => { const ls = rows.filter(r => r.sku && r.qty); const gross = F.sum(ls, lineGross), net = F.sum(ls, lineAmt), disc = gross - net, tax = vat ? Math.round(net * F.setting('vatRate') / 100) : 0; return { gross, disc, net, tax, total: net + tax, cost: F.sum(ls, r => Math.round(costOf(r) * r.qty)) }; };
  const totBox = (t, showProfit) => `<div class="totbox"><div><span>Gross</span><b>${F.m(t.gross)}</b></div>${t.disc ? `<div><span>Discount</span><b>−${F.m(t.disc)}</b></div>` : ''}${t.tax ? `<div><span>VAT ${F.setting('vatRate')}%</span><b>${F.m(t.tax)}</b></div>` : ''}<div class="t"><span>Total</span><b>${F.m(t.total)}</b></div>${showProfit ? `<div class="muted sm"><span>Cost (internal)</span><span>${F.m(t.cost)}</span></div><div class="muted sm"><span>Profit (internal)</span><span class="${t.net - t.cost < 0 ? 'bad' : 'good'}">${F.m(t.net - t.cost)} · ${F.pct(t.net - t.cost, t.net)}</span></div>` : ''}</div>`;
  /* price grid: cost & markup % drive the price (or type the price and see the markup) */
  const priceCols = (fixedQty) => [
    { k: 'sku', h: 'Article / item', t: 'sku', items: fgItems, w: '32%' },
    { k: 'qty', h: 'Qty (packs)', t: 'num', ro: fixedQty },
    { k: 'cost', h: 'Cost / unit', t: 'calc', f: r => r.sku ? F.m(costOf(r)) : '' },
    { k: 'mk', h: 'Profit % on cost', t: 'num' },
    { k: 'price', h: 'Price / unit', t: 'money' },
    { k: 'disc', h: 'Disc %', t: 'num' },
    { k: 'amt', h: 'Amount', t: 'calc', f: r => F.m(lineAmt(r)) }
  ];
  const priceChange = pidFn => (r, k) => {
    if (k === 'sku') { if (!r.sku) return false; const it = F.item(skuOf(r)[0]), c = costOf(r), lp = F.priceFor ? F.priceFor(pidFn(), skuOf(r)[0]) : (it && it.price); if (!r.qty) r.qty = 1; if (lp) { r.price = lp; r.mk = c ? Math.round((lp / c - 1) * 1000) / 10 : 0; } else { r.mk = markupOf(pidFn()); r.price = Math.round(c * (1 + (r.mk || 0) / 100)); } return true; }
    if (k === 'mk') { r.price = Math.round(costOf(r) * (1 + (r.mk || 0) / 100)); return { price: F.dc(r.price) }; }
    if (k === 'price') { const c = costOf(r); r.mk = c ? Math.round((r.price / c - 1) * 1000) / 10 : 0; return { mk: r.mk }; }
    return false;
  };
  const readLines = (key) => { const ls = F.G[key].rows.filter(r => r.sku || r.qty); ls.forEach(r => { if (!r.sku) throw new Error('Choose an item on every line'); if (!(r.qty > 0)) throw new Error('Quantity must be more than zero'); }); if (!ls.length) throw new Error('Add at least one line'); return ls.map(r => { const [item, variant] = skuOf(r); return { item, variant, qty: F.q3(r.qty), price: r.price || 0, disc: r.disc || 0, amount: lineAmt(r), mk: r.mk || 0 }; }); };
  const docLinesHtml = (lines, priced) => `<table><tr><th>#</th><th>Description</th><th class="r">Qty</th>${priced ? '<th class="r">Price</th><th class="r">Disc</th><th class="r">Amount</th>' : '<th>Unit</th>'}</tr>${lines.map((l, i) => { const it = F.item(l.item) || {}, v = F.variant(l.variant) || {}; return `<tr><td>${i + 1}</td><td><b>${F.esc(it.code || '')}</b> ${F.esc(it.name || '')}${v.color ? ' — ' + F.esc(v.color) : ''}${it.sizeRun ? `<br><small>Sizes ${F.esc(it.sizeRun)} (${it.pack} pairs/pack)</small>` : ''}</td><td class="r">${F.qf(l.qty)}</td>${priced ? `<td class="r">${F.m(l.price)}</td><td class="r">${l.disc ? l.disc + '%' : ''}</td><td class="r">${F.m(l.amount)}</td>` : `<td>${it.cat === F.FG ? 'Packs' : F.esc(it.unit || '')}</td>`}</tr>`; }).join('')}</table>`;
  const partyHead = (pid, extra) => { const p = F.party(pid) || {}; return `<div style="display:flex;justify-content:space-between"><div><b>${F.esc(p.name || '')}</b><br>${F.esc(p.address || '')}<br>${F.esc(p.phone || '')}</div><div style="text-align:right">${extra}</div></div>`; };
  const custCombo = (id, v) => F.combo(id, F.partyItems('customer'), v, { ph: 'Choose customer', on: 'custPick' });
  F.on.custPick = () => { };

  /* ======================= QUOTATIONS ======================= */
  F.route('quotes', {
    title: 'Quotations', render() {
      const D = F.docBar('quotes', F.rows('sal_quotes').filter(F.cxF), { party: 'party', amt: x => x.total }), list = D.rows;
      return F.head('Quotations', `<button class="btn p" data-act="qtNew">+ New quotation</button>`, 'Price an enquiry with live cost and profit %. Convert an accepted quote to a production job or an invoice.')
        + D.html + F.table([['No', q => `<b>${q.no}</b>`], ['Date', q => F.fd(q.date)], ['Customer', q => F.esc(F.pname(q.party))], ['Valid until', q => F.fd(q.valid)], ['Total', q => F.m(q.total), 'r'], ['Status', q => F.stBadge(q.status)],
        ['', q => `<button class="btn sm" data-act="docFile" data-id="sal_quotes|${q.id}">View</button> <button class="btn sm" data-act="qtPrint" data-id="${q.id}">Print</button> ${q.status !== 'converted' && q.status !== 'cancelled' ? `<button class="btn sm edit" data-act="qtEdit" data-id="${q.id}">Edit</button> <select class="sm edit" data-on="qtStatus" data-id="${q.id}" style="width:auto"><option value="">Status…</option><option value="sent">Sent</option><option value="accepted">Accepted</option><option value="rejected">Rejected</option></select> <button class="btn sm edit" data-act="qtToJob" data-id="${q.id}">→ Job</button> <button class="btn sm edit" data-act="qtToDn" data-id="${q.id}">→ Delivery</button> <button class="btn sm edit" data-act="qtToInv" data-id="${q.id}">→ Invoice</button>` : ''}`]], list, { empty: 'No quotations yet.' });
    }
  });
  F.act.qtNew = () => F.act.qtEdit();
  F.act.qtEdit = id => {
    const q = id ? F.get('sal_quotes', id) : { date: today(), valid: F.addDays(today(), 14), lines: [] };
    const rows = (q.lines || []).map(l => ({ sku: l.item + '|' + (l.variant || ''), qty: l.qty, price: l.price, disc: l.disc, mk: l.mk }));
    F.modal(id ? 'Quotation ' + q.no : 'New quotation', `<div class="row4">${F.fld('Customer', custCombo('qt_p', q.party))}${F.fld('Date', F.inp('qt_d', q.date, { type: 'date' }))}${F.fld('Valid until', F.inp('qt_v', q.valid, { type: 'date' }))}${F.fld('Terms', F.inp('qt_t', q.terms || ''))}</div>`
      + matToggle() + F.grid('qt', priceCols(), rows, { change: priceChange(() => F.val('qt_p')), foot: rs => totBox(totals(rs, false), true) }),
      `<button class="btn" data-act="close">Cancel</button><button class="btn p" data-act="qtSave" data-id="${id || ''}">Save</button>`, 'xl');
  };
  F.act.qtSave = id => F.run('qt', t => {
    const party = F.val('qt_p'); if (!party) throw new Error('Choose the customer');
    const lines = readLines('qt'), tt = totals(F.G.qt.rows, false);
    const q = id ? F.clone(F.get('sal_quotes', id)) : { no: t.no('QT'), status: 'draft' };
    Object.assign(q, { party, date: F.val('qt_d'), valid: F.val('qt_v'), terms: F.val('qt_t'), lines, total: tt.total });
    t.put('sal_quotes', q); t.audit(id ? 'update' : 'create', 'sal_quotes', q.no);
  }).then(ok => { if (ok) { F.close(); F.render(); } });
  F.on.qtStatus = el => { if (!el.value) return; F.run('qts', t => { t.put('sal_quotes', Object.assign(F.clone(F.get('sal_quotes', el.dataset.id)), { status: el.value })); }).then(() => F.render()); };
  F.act.qtPrint = id => { const q = F.get('sal_quotes', id); F.print('QUOTATION', partyHead(q.party, `No: <b>${q.no}</b><br>Date: ${F.fd(q.date)}<br>Valid until: ${F.fd(q.valid)}`) + docLinesHtml(q.lines, true) + `<table><tr class="tot"><td>Total</td><td class="r">${F.m(q.total)}</td></tr></table>${q.terms ? '<p>Terms: ' + F.esc(q.terms) + '</p>' : ''}`); };
  F.act.qtToInv = id => { const q = F.get('sal_quotes', id), left = F.quoteLeft(q).filter(l => l.qty > 0 || !l.item); if (!left.some(l => l.item)) return F.toast(q.no + ' is fully delivered — invoice its delivery notes', 'err'); F.act.invNew(null, null, null, { party: q.party, lines: left, quote: q.id }); };
  /* what of a quotation is still to deliver (quoted − delivered by its delivery notes / direct invoices) */
  F.quoteLeft = (q, extra) => { const got = {}, add = l => { const k = F.key(l.item, l.variant || ''); got[k] = (got[k] || 0) + l.qty; };
    F.live('sal_deliveries').filter(d => d.quote === q.id).forEach(d => d.lines.forEach(add)); F.live('sal_invoices').filter(i => i.quote === q.id && !(i.dns || []).length).forEach(i => i.lines.forEach(add)); (extra || []).forEach(add);
    return q.lines.filter(l => l.item).map(l => Object.assign({}, l, { qty: Math.max(0, F.q3(l.qty - (got[F.key(l.item, l.variant || '')] || 0))) })); };
  F.act.qtToDn = id => { const q = F.get('sal_quotes', id), left = F.quoteLeft(q).filter(l => l.qty > 0); if (!left.length) return F.toast(q.no + ' is fully delivered', 'err'); F.act.dnNew(null, null, null, { party: q.party, quote: id, lines: left }); };
  F.act.qtToJob = id => { const q = F.get('sal_quotes', id); F.act.jobNew(null, null, null, { title: 'Quote ' + q.no + ' — ' + F.pname(q.party), lines: q.lines.filter(l => (F.item(l.item) || {}).cat === F.FG).map(l => ({ sku: l.item + '|' + (l.variant || ''), packs: l.qty })), quote: q.id }); };

  /* ======================= DELIVERY NOTES ======================= */
  F.route('deliveries', {
    title: 'Delivery Notes', render() {
      const D = F.docBar('deliveries', F.rows('sal_deliveries').filter(F.cxF), { party: 'party', amt: x => x.total || x.value }), list = D.rows;
      return F.head('Delivery notes', `<button class="btn p" data-act="dnNew">+ New delivery</button>`, 'Goods leave stock at average cost (Dr 5400 Cost of sales / Cr 1320). Invoice later from Sales Invoices → "From delivery notes".')
        + D.html + F.table([['No', d => `<b>${d.no}</b>`], ['Date', d => F.fd(d.date)], ['Customer', d => F.esc(F.pname(d.party))], ['Packs', d => F.qf(F.sum(d.lines, l => l.qty)), 'r'], ['Vehicle / ref', d => F.esc(d.ref || '')], ['Status', d => F.stBadge(d.status)],
        ['', d => `<button class="btn sm" data-act="docFile" data-id="sal_deliveries|${d.id}">View</button> <button class="btn sm" data-act="dnPrint" data-id="${d.id}">Print</button>${d.status === 'open' ? ` <button class="btn sm edit" data-act="invFromDn" data-id="${d.id}">Invoice</button> <button class="btn sm d edit" data-act="dnCancel" data-id="${d.id}">Cancel</button>` : ''}`]], list, { empty: 'No delivery notes yet.' });
    }
  });
  F.act.dnNew = (id, el, ev, pre) => { pre = pre || {}; F.S._dnQuote = pre.quote || ''; F.S._dnJob = pre.job || ''; F.modal(pre.job ? 'Deliver job ' + ((F.job(pre.job) || {}).no || '') + ' — change packs for shorts / excess' : pre.quote ? 'Deliver quotation ' + (F.get('sal_quotes', pre.quote) || {}).no : 'New delivery note', `<div class="row4">${F.fld('Customer', custCombo('dn_p', pre.party || ''))}${F.fld('Date', F.inp('dn_d', today(), { type: 'date' }))}${F.fld('Vehicle / reference', F.inp('dn_ref', ''))}${F.fld('Deliver to', F.inp('dn_to', ''))}</div>`
    + '<div id="dn_link"></div>' + matToggle() + F.grid('dn', [{ k: 'sku', h: 'Article / item', t: 'sku', items: fgItems, w: '50%' }, { k: 'qty', h: 'Qty (packs)', t: 'num' }, { k: 'oh', h: 'In stock', t: 'calc', f: r => r.sku ? `<span class="${r.qty > F.stock(...skuOf(r)).qty + 1e-9 ? 'bad' : ''}">${F.qf(F.stock(...skuOf(r)).qty)}</span>` : '' }], (pre.lines || []).map(l => ({ sku: l.item + '|' + (l.variant || ''), qty: l.qty })), {}),
    `<button class="btn" data-act="close">Cancel</button><button class="btn p" data-act="dnSave">Save & deliver</button>`, 'lg'); if (pre.party) F.on.custPick(F.$('dn_p')); };
  F.act.dnSave = () => { const mine = {}; return F.run('dn', t => {
    const party = F.val('dn_p'), date = F.val('dn_d'); if (!party) throw new Error('Choose the customer');
    const ls = F.G.dn.rows.filter(r => r.sku && r.qty > 0); if (!ls.length) throw new Error('Add at least one line');
    const id = F.uid(), no = t.no('DN'), src = { t: 'delivery', id, no }, jl = [], lines = [];
    ls.forEach(r => { const [item, variant] = skuOf(r), v = t.out({ date, item, variant, qty: r.qty, type: 'delivery', src }); lines.push({ item, variant, qty: F.q3(r.qty), cost: v }); jl.push({ a: '5400', dr: v, it: item }, { a: F.stockAcc(item), cr: v, it: item }); });
    const je = t.post({ date, narr: 'Delivery ' + no + ' to ' + F.pname(party), src, lines: jl });
    const quote = F.S._dnQuote || ''; t.put('sal_deliveries', { id, no, date, party, ref: F.val('dn_ref'), to: F.val('dn_to'), lines, quote, job: F.S._dnJob || '', status: 'open', je: je.id });
    if (quote) { const q = F.get('sal_quotes', quote); if (q && q.status !== 'converted') t.put('sal_quotes', Object.assign(F.clone(q), { status: 'accepted', dn: id })); }
    t.audit('post', 'sal_deliveries', no);
    mine.id = id;
  }, 'Delivered').then(ok => { if (ok) { F.close(); F.render(); if (mine.id && F.get('sal_deliveries', mine.id) && F.ask('Print the delivery note?')) F.act.dnPrint(mine.id); } }); };
  F.act.dnPrint = id => { const d = F.get('sal_deliveries', id); F.print('DELIVERY NOTE', partyHead(d.party, `No: <b>${d.no}</b><br>Date: ${F.fd(d.date)}${d.ref ? '<br>Ref: ' + F.esc(d.ref) : ''}`) + (d.to ? '<p>Deliver to: ' + F.esc(d.to) + '</p>' : '') + docLinesHtml(d.lines, false) + `<p><b>Total packs: ${F.qf(F.sum(d.lines, l => l.qty))}</b></p><div class="sig"><div>Prepared by</div><div>Driver</div><div>Received by (sign & date)</div></div>`); };
  F.act.dnCancel = id => { if (!F.ask('Cancel this delivery? The goods come back into stock.')) return; F.run('dnc', t => { const d = F.get('sal_deliveries', id); if (d.status !== 'open') throw new Error('Only an un-invoiced delivery can be cancelled'); t.voidMoves(id); t.voidJe(d.je); t.put('sal_deliveries', Object.assign(F.clone(d), { status: 'cancelled' })); t.audit('cancel', 'sal_deliveries', d.no); }, 'Cancelled').then(() => F.render()); };

  /* ======================= INVOICES ======================= */
  F.route('invoices', {
    title: 'Sales Invoices', render() {
      const s = F.st('invoices', { f: '' });
      const D = F.docBar('invoices', F.rows('sal_invoices').filter(i => s.f ? st(i) === s.f : F.cxF(i)), { party: 'party', amt: x => x.total, bal: x => x.status === 'cancelled' ? 0 : x.total - F.docPaid('inv', x.id) }), list = D.rows;
      const live = F.live('sal_invoices'), out = F.sum(live, i => Math.max(0, i.total - F.docPaid('inv', i.id)));
      const od = live.filter(i => i.due < today() && st(i) !== 'paid');
      return F.head('Sales invoices', `<button class="btn" data-act="invFromDnPick">From delivery notes</button><button class="btn p" data-act="invNew">+ New invoice</button>`)
        + `<div class="kpis">${F.kpi('Outstanding', F.rs(out), live.filter(i => st(i) !== 'paid').length + ' invoices')}${F.kpi('Overdue', F.rs(F.sum(od, i => i.total - F.docPaid('inv', i.id))), od.length + ' invoices', od.length ? 'warn' : '')}${F.kpi('Sales this month', F.rs(F.sum(live.filter(i => i.date >= F.monthStart()), i => i.net)))}</div>`
        + `<div class="pbar">${['', 'unpaid', 'partial', 'paid', 'cancelled'].map(x => `<button class="btn sm ${s.f === x ? 'p' : ''}" data-act="invF" data-id="${x}">${x || 'All'}</button>`).join('')}</div>`
        + D.html + F.table([['No', i => `<b>${i.no}</b>`], ['Date', i => F.fd(i.date)], ['Customer', i => F.esc(F.pname(i.party))], ['Due', i => `<span class="${i.due < today() && st(i) !== 'paid' && st(i) !== 'cancelled' ? 'bad' : ''}">${F.fd(i.due)}</span>`], ['Total', i => F.m(i.total), 'r'], ['Balance', i => i.status === 'cancelled' ? '' : F.m(i.total - F.docPaid('inv', i.id)), 'r'], ['Status', i => F.stBadge(st(i))],
        ['', i => `<button class="btn sm" data-act="docFile" data-id="sal_invoices|${i.id}">View</button> <button class="btn sm" data-act="invPrint" data-id="${i.id}">Print</button>${st(i) !== 'cancelled' && st(i) !== 'paid' ? ` <button class="btn sm edit" data-act="rcNew" data-id="${i.party}">Receive</button>` : ''}${st(i) === 'unpaid' ? ` <button class="btn sm d edit" data-act="invCancel" data-id="${i.id}">Cancel</button>` : ''}`]], list, { empty: 'No invoices yet.' });
    }
  });
  F.act.invF = f => { F.st('invoices').f = f; F.render(); };
  F.act.invNew = (id, el, ev, pre) => {
    pre = pre || {};
    const rows = (pre.lines || []).map(l => ({ sku: l.item + '|' + (l.variant || ''), qty: l.qty, price: l.price, disc: l.disc, mk: l.mk }));
    F.S._inv = { dns: pre.dns || [], quote: pre.quote || '', job: pre.job || ((pre.dns || []).map(d => (F.get('sal_deliveries', d) || {}).job).find(Boolean) || '') };
    F.modal(pre.dns ? 'Invoice delivery notes' : pre.job ? 'Invoice job ' + ((F.job(pre.job) || {}).no || '') + ' — change packs for shorts / excess' : 'New sales invoice', `<div class="row4">${F.fld('Customer', pre.dns ? `<input readonly value="${F.esc(F.pname(pre.party))}"><input type="hidden" id="iv_p" value="${pre.party}">` : custCombo('iv_p', pre.party || ''))}${F.fld('Date', F.inp('iv_d', today(), { type: 'date' }))}${F.fld('Credit days', F.inp('iv_days', (F.party(pre.party) || {}).creditDays || 30, { type: 'number' }))}${F.fld('Customer PO / ref', F.inp('iv_ref', ''))}</div>`
      + (pre.dns || pre.quote ? '' : '<div id="iv_link"></div>') + (pre.dns ? `<p class="note">Goods already left stock with delivery notes ${pre.dns.map(d => F.get('sal_deliveries', d).no).join(', ')}. Quantities are fixed; set prices.</p>` : '<p class="note">A direct invoice also takes the goods out of stock (no separate delivery note needed).</p>')
      + matToggle() + F.grid('iv', priceCols(!!pre.dns), rows, { change: priceChange(() => F.val('iv_p')), foot: rs => totBox(totals(rs, F.chk('iv_vat')), true) })
      + `<div class="row2">${F.fld('Notes on invoice', F.inp('iv_note', ''))}<div>${F.setting('vatOn') ? `<label class="sm"><input type="checkbox" id="iv_vat" checked data-on="ivVat"> Charge VAT ${F.setting('vatRate')}%</label>` : ''}</div></div>`,
      `<button class="btn" data-act="close">Cancel</button><button class="btn p" data-act="invSave">Post invoice</button>`, 'xl');
  };
  F.on.ivVat = () => F.gridRedraw('iv');
  F.act.invSave = () => { const mine = {}; return F.run('inv', t => {
    const party = F.val('iv_p'), date = F.val('iv_d'); if (!party) throw new Error('Choose the customer');
    const lines = readLines('iv'), vat = F.chk('iv_vat'), tt = totals(F.G.iv.rows, vat), { dns, quote } = F.S._inv;
    const p = F.party(party); if (p.creditLimit && F.custBal(party) + tt.total > p.creditLimit && !F.ask(p.name + ' will be over the credit limit (' + F.m(p.creditLimit) + '). Post anyway?')) throw new Error('Cancelled');
    const id = F.uid(), no = t.no('INV'), src = { t: 'invoice', id, no }, jl = [{ a: '1200', dr: tt.total, p: party }, { a: '4000', cr: tt.gross }];
    if (tt.disc) jl.push({ a: '4010', dr: tt.disc }); if (tt.tax) jl.push({ a: '2500', cr: tt.tax });
    if (!dns.length) lines.forEach(l => { l.cost = t.out({ date, item: l.item, variant: l.variant, qty: l.qty, type: 'sale', src }); jl.push({ a: '5400', dr: l.cost, it: l.item }, { a: F.stockAcc(l.item), cr: l.cost, it: l.item }); });
    else { const dl = dns.map(d => F.get('sal_deliveries', d)); dl.forEach(d => { if (d.status !== 'open') throw new Error('Delivery ' + d.no + ' is already invoiced'); t.put('sal_deliveries', Object.assign(F.clone(d), { status: 'invoiced', inv: id })); }); lines.forEach(l => { l.cost = F.sum(dl, d => F.sum(d.lines.filter(x => x.item === l.item && x.variant === l.variant), x => x.cost)); }); }
    const je = t.post({ date, narr: 'Invoice ' + no + ' — ' + F.pname(party), src, lines: jl });
    t.put('sal_invoices', { id, no, date, due: F.addDays(date, parseInt(F.val('iv_days')) || 0), party, ref: F.val('iv_ref'), note: F.val('iv_note'), lines, gross: tt.gross, disc: tt.disc, net: tt.net, vat: tt.tax, total: tt.total, cost: F.sum(lines, l => l.cost || 0), dns, quote, job: (F.S._inv && F.S._inv.job) || '', je: je.id, status: 'posted' });
    if (quote) { const q0 = F.get('sal_quotes', quote), left = F.quoteLeft(q0, dns.length ? [] : lines), dnOpen = F.live('sal_deliveries').some(d => d.quote === quote && d.status === 'open' && !dns.includes(d.id)); t.put('sal_quotes', Object.assign(F.clone(q0), { status: left.some(l => l.qty > 0) || dnOpen ? 'accepted' : 'converted', inv: id })); }
    t.audit('post', 'sal_invoices', no, F.m(tt.total)); mine.id = id;
  }, 'Invoice posted').then(ok => { if (ok) { F.close(); F.render(); if (mine.id && F.get('sal_invoices', mine.id) && F.ask('Print the invoice?')) F.act.invPrint(mine.id); } }); };
  F.act.invFromDn = id => { const d = F.get('sal_deliveries', id); F.act.invNew(null, null, null, { party: d.party, dns: [id], quote: d.quote || '', lines: d.lines.map(l => ({ item: l.item, variant: l.variant, qty: l.qty, price: (F.item(l.item) || {}).price || Math.round(l.cost / l.qty * (1 + markupOf(d.party) / 100)) })) }); };
  F.act.invFromDnPick = () => {
    const open = F.rows('sal_deliveries').filter(d => d.status === 'open');
    if (!open.length) return F.toast('No delivery notes waiting for an invoice');
    F.modal('Invoice delivery notes', '<p class="muted">Tick delivery notes of ONE customer.</p>' + open.map(d => `<label style="display:block;padding:4px 0"><input type="checkbox" class="dnp" value="${d.id}" data-p="${d.party}"> <b>${d.no}</b> ${F.fd(d.date)} — ${F.esc(F.pname(d.party))} · ${F.qf(F.sum(d.lines, l => l.qty))} packs</label>`).join(''), `<button class="btn" data-act="close">Cancel</button><button class="btn p" data-act="invFromDnGo">Continue</button>`);
  };
  F.act.invFromDnGo = () => {
    const ids = F.$$('.dnp:checked').map(x => x.value); if (!ids.length) return F.toast('Tick at least one', 'err');
    const ps = new Set(F.$$('.dnp:checked').map(x => x.dataset.p)); if (ps.size > 1) return F.toast('All delivery notes must be for the same customer', 'err');
    const party = [...ps][0], m = {};
    ids.forEach(id => F.get('sal_deliveries', id).lines.forEach(l => { const k = F.key(l.item, l.variant), x = m[k] || (m[k] = { item: l.item, variant: l.variant, qty: 0, cost: 0 }); x.qty += l.qty; x.cost += l.cost; }));
    F.act.invNew(null, null, null, { party, dns: ids, quote: (ids.map(i => F.get('sal_deliveries', i).quote).find(Boolean) || ''), lines: Object.values(m).map(x => ({ item: x.item, variant: x.variant, qty: x.qty, price: (F.item(x.item) || {}).price || Math.round(x.cost / x.qty * (1 + markupOf(party) / 100)) })) });
  };
  F.act.invPrint = id => { const i = F.get('sal_invoices', id); F.print(i.vat ? 'TAX INVOICE' : 'INVOICE', partyHead(i.party, `Invoice: <b>${i.no}</b><br>Date: ${F.fd(i.date)}<br>Due: ${F.fd(i.due)}${i.ref ? '<br>Your ref: ' + F.esc(i.ref) : ''}`) + docLinesHtml(i.lines, true) + `<table style="width:45%;margin-left:auto"><tr><td>Gross</td><td class="r">${F.m(i.gross)}</td></tr>${i.disc ? `<tr><td>Discount</td><td class="r">-${F.m(i.disc)}</td></tr>` : ''}${i.vat ? `<tr><td>VAT</td><td class="r">${F.m(i.vat)}</td></tr>` : ''}<tr class="tot"><td>Total</td><td class="r">Rs ${F.m(i.total)}</td></tr></table>${F.printExtras(i.total, true)}${i.note ? '<p>' + F.esc(i.note) + '</p>' : ''}<div class="sig"><div>Prepared by</div><div>Authorised</div><div>Customer</div></div>`); };
  F.act.invCancel = id => { if (!F.ask('Cancel this invoice? Revenue is reversed; delivered goods return to stock if it was a direct invoice.')) return; F.run('invc', t => { const i = F.get('sal_invoices', id); if (i.charge) throw new Error(i.no + ' is a returned-cheque charge. It is removed only by reversing that cheque return (journal), not by cancelling here.'); if (F.docPaid('inv', id)) throw new Error('This invoice has receipts or returns against it. Cancel those first.'); if (!(i.dns || []).length) t.voidMoves(id); else i.dns.forEach(d => t.put('sal_deliveries', Object.assign(F.clone(F.get('sal_deliveries', d)), { status: 'open', inv: '' }))); t.voidJe(i.je); t.put('sal_invoices', Object.assign(F.clone(i), { status: 'cancelled' })); t.audit('cancel', 'sal_invoices', i.no); }, 'Invoice cancelled').then(() => F.render()); };

  /* ======================= RECEIPTS ======================= */
  F.route('receipts', {
    title: 'Customer Receipts', render() {
      const D = F.docBar('receipts', F.rows('sal_receipts').filter(F.cxF), { party: 'party', amt: x => x.amount }), list = D.rows;
      return F.head('Customer receipts', `<button class="btn p" data-act="rcNew">+ New receipt</button>`, 'Cash / bank transfer posts to the account chosen. A cheque goes to 1110 Cheques in hand until it is deposited and cleared on the Cheques screen.')
        + D.html + F.table([['No', r => `<b>${r.no}</b>`], ['Date', r => F.fd(r.date)], ['Customer', r => F.esc(F.pname(r.party))], ['Method', r => F.tenderText(r, true)], ['Amount', r => F.m(r.amount), 'r'], ['Against', r => (r.alloc || []).map(a => a.no).join(', ') + (r.advance ? ' · advance ' + F.m(r.advance) : '')], ['Status', r => F.stBadge(r.status)],
        ['', r => `<button class="btn sm" data-act="docFile" data-id="sal_receipts|${r.id}">View</button> <button class="btn sm" data-act="rcPrint" data-id="${r.id}">Print</button>${r.status === 'posted' ? ` <button class="btn sm d edit" data-act="rcCancel" data-id="${r.id}">Cancel</button>` : ''}`]], list, { empty: 'No receipts yet.' });
    }
  });
  F.act.rcNew = (pid, el, ev, pre) => {
    F.modal('Receive from customer', `<div class="row3">${F.fld('Customer', F.combo('rc_p', F.partyItems('customer'), pid || '', { on: 'rcParty' }))}${F.fld('Date', F.inp('rc_d', today(), { type: 'date' }))}${F.fld('Total received (Rs)', F.inp('rc_amt', '', { type: 'number', step: '0.01', attr: 'readonly tabindex="-1"' }))}</div>
      ${F.tenderBox('rc', pre && pre.tenders)}<div id="rc_open"></div>`, `<button class="btn" data-act="close">Cancel</button><button class="btn p" data-act="rcSave">Post receipt</button>`, 'lg');
    F.tenderDraw('rc'); if (pid) F.on.rcParty(F.$('rc_p'));
  };
  F.on.rcM = () => { };
  F.on.rcParty = () => {
    const pid = F.val('rc_p'), inv = pid ? F.openInvoices(pid) : [], adv = pid ? -F.drBal({ p: pid, a: '2400' }) : 0;
    F.$('rc_open').innerHTML = pid ? `<h3>Open invoices (oldest first)</h3>${inv.length ? `<table class="grid"><tr><th>Invoice</th><th>Date</th><th class="r">Due</th><th class="r">Allocate</th></tr>${inv.map(i => `<tr><td>${i.no}</td><td>${F.fd(i.date)}</td><td class="r">${F.m(i.due)}</td><td><input class="rca r" type="number" step="0.01" data-id="${i.id}" data-no="${i.no}" data-max="${i.due}"></td></tr>`).join('')}</table>` : '<p class="muted">No open invoices.</p>'}<p class="muted sm">Typing the amount fills invoices oldest-first. Anything not allocated is kept as a customer advance (2400). Advance available: <b>${F.m(adv)}</b>.</p>` : '';
    F.on.rcAmt();
  };
  F.on.rcAmt = () => { let a = F.c(F.val('rc_amt')); F.$$('.rca').forEach(x => { const v = Math.min(a, +x.dataset.max); x.value = v > 0 ? F.dc(v) : ''; a -= Math.max(0, v); }); };
  F.act.rcSave = () => F.run('rc', t => {
    const party = F.val('rc_p'), date = F.val('rc_d'); if (!party) throw new Error('Choose the customer');
    const tenders = F.tenderRead('rc', party, date), adj = F.sum(tenders.filter(x => x.adj), x => x.amt), settled = F.sum(tenders, x => x.amt), amount = settled - adj; if (!(settled > 0)) throw new Error('Enter the amount');
    const alloc = F.$$('.rca').map(x => ({ doc: x.dataset.id, no: x.dataset.no, amt: F.c(x.value), max: +x.dataset.max })).filter(a => a.amt > 0);
    alloc.forEach(a => { if (a.amt > a.max) throw new Error('Allocation to ' + a.no + ' is more than its balance'); delete a.max; });
    const allocated = F.sum(alloc, a => a.amt); if (allocated > settled) throw new Error('Allocated more than received');
    if (adj > allocated) throw new Error('A discount or bank charge can only clear invoices — set at least ' + F.m(adj) + ' against invoices');
    const advance = settled - allocated, id = F.uid(), no = t.no('RC'), src = { t: 'receipt', id, no };
    if (tenders.some(x => x.m === 'advance') && advance > F.sum(tenders.filter(x => x.m !== 'advance'), x => x.amt)) throw new Error('Money taken from the advance must be set against invoices');
    const jl = tenders.map(x => x.m === 'cheque' ? { a: '1110', dr: x.amt, p: party, memo: 'Cheque ' + x.no } : x.m === 'advance' ? { a: '2400', dr: x.amt, p: party, memo: 'from advance' } : x.m === 'disc' ? { a: '4010', dr: x.amt, p: party, memo: 'Settlement discount' } : x.m === 'bankchg' ? { a: '6200', dr: x.amt, memo: 'Bank charges deducted by the bank — ' + F.pname(party) } : { a: x.acc, dr: x.amt });
    if (allocated) jl.push({ a: '1200', cr: allocated, p: party }); if (advance) jl.push({ a: '2400', cr: advance, p: party });
    tenders.filter(x => x.m === 'cheque').forEach(x => { const d = F.live('bnk_cheques').find(c => c.kind === 'received' && c.party === party && c.no === x.no && String(c.bank || '').toLowerCase() === String(x.bank || '').toLowerCase()); if (d && !F.ask('Cheque ' + x.no + (x.bank ? ' (' + x.bank + ')' : '') + ' from ' + F.pname(party) + ' is already recorded (' + (d.ref || '') + ', ' + F.m(d.amount) + ', ' + d.status + '). Record it again?')) throw new Error('Not posted — cheque ' + x.no + ' is already recorded'); });
    const chqs = tenders.filter(x => x.m === 'cheque'), one = tenders.length === 1 ? tenders[0] : null;
    const je = t.post({ date, narr: 'Receipt ' + no + ' from ' + F.pname(party) + (chqs.length ? ' — cheque' + (chqs.length > 1 ? 's ' : ' ') + chqs.map(c => c.no).join(', ') : ''), src, lines: jl });
    const chq = chqs[0] ? { no: chqs[0].no, bank: chqs[0].bank, date: chqs[0].date } : null;
    t.put('sal_receipts', { id, no, date, party, method: one ? one.m : 'mixed', acc: one && one.m === 'cash' ? one.acc : one && one.m === 'cheque' ? '1110' : one ? '2400' : '', chq, tenders, amount, adj, settled, alloc, advance, je: je.id, status: 'posted' });
    chqs.forEach(c => t.put('bnk_cheques', { kind: 'received', party, no: c.no, bank: c.bank, chqDate: c.date, date, amount: c.amt, status: 'pending', receipt: id, ref: no, jes: [je.id] }));
    t.audit('post', 'sal_receipts', no, F.m(amount) + (adj ? ' + adjustments ' + F.m(adj) : ''));
  }, 'Receipt posted').then(ok => { if (ok) { F.close(); F.render(); } });
  F.act.rcPrint = id => { const r = F.get('sal_receipts', id); F.print('RECEIPT', partyHead(r.party, `Receipt: <b>${r.no}</b><br>Date: ${F.fd(r.date)}`) + `<p>Received with thanks the sum of <b>Rs ${F.m(r.amount)}</b> by ${F.tenderText(r)}.</p>${(r.alloc || []).length ? '<table><tr><th>Invoice</th><th class="r">Amount</th></tr>' + r.alloc.map(a => `<tr><td>${a.no}</td><td class="r">${F.m(a.amt)}</td></tr>`).join('') + '</table>' : ''}${F.printExtras(r.amount)}<div class="sig"><div>Cashier</div><div></div><div>Authorised</div></div>`); };
  F.act.rcCancel = id => { if (!F.ask('Cancel this receipt?')) return; F.run('rcc', t => { const r = F.get('sal_receipts', id); const cs = F.rows('bnk_cheques').filter(x => x.receipt === id && x.status !== 'cancelled'), c = null; cs.forEach(x => { if (x.status !== 'pending') throw new Error('Cheque ' + x.no + ' is already ' + x.status + '. Handle it on the Cheque desk.'); }); if (r.advance && -F.drBal({ p: r.party, a: '2400' }) < r.advance) throw new Error('The advance from this receipt was already used'); t.voidJe(r.je); cs.forEach(x => t.put('bnk_cheques', Object.assign(F.clone(x), { status: 'cancelled' }))); t.put('sal_receipts', Object.assign(F.clone(r), { status: 'cancelled' })); t.audit('cancel', 'sal_receipts', r.no); }, 'Receipt cancelled').then(() => F.render()); };

  /* ======================= SALES RETURNS ======================= */
  F.route('sreturns', {
    title: 'Sales Returns', render() {
      const D = F.docBar('sreturns', F.rows('sal_returns').filter(F.cxF), { party: 'party', amt: x => x.total }), list = D.rows;
      return F.head('Sales returns (credit notes)', `<button class="btn p" data-act="srNew">+ New return</button>`, 'Dr 4020 Sales returns (+ VAT) / Cr customer. Good goods go back to stock at cost (Dr 1320 / Cr 5400); damaged goods are not returned to stock (their cost stays in cost of sales).')
        + D.html + F.table([['No', r => `<b>${r.no}</b>`], ['Date', r => F.fd(r.date)], ['Customer', r => F.esc(F.pname(r.party))], ['Invoice', r => F.esc((r.alloc[0] || {}).no || '')], ['Amount', r => F.m(r.total), 'r'], ['Stock', r => r.restock ? 'back to stock' : 'written off'], ['Status', r => F.stBadge(r.status)], ['', r => `<button class="btn sm" data-act="docFile" data-id="sal_returns|${r.id}">View</button> <button class="btn sm" data-act="srPrint" data-id="${r.id}">Credit note</button>` + (r.status === 'posted' ? ` <button class="btn sm d edit" data-act="srCancel" data-id="${r.id}">Cancel</button>` : '')]], list, { empty: 'No returns.' });
    }
  });
  F.act.srNew = () => F.modal('Sales return', `<div class="row4">${F.fld('Customer', F.combo('sr_p', F.partyItems('customer'), '', { on: 'srParty' }))}${F.fld('Date', F.inp('sr_d', today(), { type: 'date' }))}${F.fld('Against invoice', '<select id="sr_inv" data-on="srInv"><option value="">— none (credit to account) —</option></select>')}${F.fld('Goods', F.sel('sr_rs', [['1', 'Good — back to stock'], ['0', 'Damaged — write off']], '1'))}</div>`
    + '<div id="sr_link"></div>' + matToggle() + F.grid('sr', [{ k: 'sku', h: 'Article', t: 'sku', items: fgItems, w: '40%' }, { k: 'qty', h: 'Qty', t: 'num' }, { k: 'price', h: 'Price (net)', t: 'money' }, { k: 'amt', h: 'Amount', t: 'calc', f: r => F.m(Math.round((r.qty || 0) * (r.price || 0))) }], [], { foot: rs => `<div class="totbox"><div class="t"><span>Credit</span><b>${F.m(F.sum(rs, r => Math.round((r.qty || 0) * (r.price || 0))))}</b></div></div>` })
    + F.fld('Reason', F.inp('sr_why', '')), `<button class="btn" data-act="close">Cancel</button><button class="btn p" data-act="srSave">Post return</button>`, 'lg');
  F.on.srParty = () => { const pid = F.val('sr_p'); F.$('sr_inv').innerHTML = '<option value="">— none (credit to account) —</option>' + F.live('sal_invoices').filter(i => i.party === pid).sort((a, b) => String(b.no || '').localeCompare(String(a.no || ''))).map(i => `<option value="${i.id}">${i.no} · ${F.fd(i.date)} · ${F.m(i.total)}</option>`).join(''); };
  F.on.srInv = t => { const i = F.get('sal_invoices', t.value), box = F.$('sr_link'); if (!i) { if (box) box.innerHTML = ''; return; } const rt = F.returnable('inv', i); F.G.sr.rows = rt.filter(x => x.left > 0).map(x => ({ sku: x.item + '|' + x.variant, qty: 0, price: x.price })); F.gridRedraw('sr'); if (box) box.innerHTML = F.returnBox(i.no, rt); };
  F.act.srSave = () => F.run('sr', t => {
    const party = F.val('sr_p'), date = F.val('sr_d'), invId = F.val('sr_inv'), restock = F.val('sr_rs') === '1'; if (!party) throw new Error('Choose the customer');
    const ls = F.G.sr.rows.filter(r => r.sku && r.qty > 0); if (!ls.length) throw new Error('Enter returned quantities');
    const inv = invId ? F.get('sal_invoices', invId) : null;
    if (inv) { const rt = F.returnable('inv', inv); ls.forEach(r => { const k = r.sku.split('|'), x = rt.find(y => y.item === k[0] && (y.variant || '') === (k[1] || '')); if (!x) throw new Error(F.skuLabel(k[0], k[1]) + ' is not on ' + inv.no); if (r.qty > x.left + 1e-9) throw new Error(F.skuLabel(k[0], k[1]) + ': only ' + F.qf(x.left) + ' can still be returned on ' + inv.no + ' (sold ' + F.qf(x.sold) + ', returned before ' + F.qf(x.ret) + ')'); }); }
    const net = F.sum(ls, r => Math.round(r.qty * r.price)), vat = inv && inv.vat ? Math.round(net * F.setting('vatRate') / 100) : 0, total = net + vat;
    const id = F.uid(), no = t.no('SR'), src = { t: 'sreturn', id, no }, jl = [{ a: '4020', dr: net }, { a: '1200', cr: total, p: party }]; if (vat) jl.push({ a: '2500', dr: vat });
    const lines = ls.map(r => { const [item, variant] = skuOf(r); let cost = F.avgCost(item, variant); if (inv) { const il = inv.lines.find(l => l.item === item && l.variant === variant); if (il && il.cost) cost = Math.round(il.cost / il.qty); } const v = Math.round(cost * r.qty); if (restock) { t.in({ date, item, variant, qty: r.qty, value: v, type: 'sales return', src }); jl.push({ a: F.stockAcc(item), dr: v, it: item }, { a: '5400', cr: v }); } return { item, variant, qty: r.qty, price: r.price, amount: Math.round(r.qty * r.price), cost: v }; });
    let alloc = []; if (inv) { const due = inv.total - F.docPaid('inv', inv.id); alloc = [{ doc: inv.id, no: inv.no, amt: Math.min(due, total) }].filter(a => a.amt > 0); }
    const je = t.post({ date, narr: 'Sales return ' + no + ' — ' + F.pname(party) + ' ' + F.val('sr_why'), src, lines: jl });
    t.put('sal_returns', { id, no, date, party, inv: invId, lines, net, vat, total, restock, reason: F.val('sr_why'), alloc, je: je.id, status: 'posted' });
    t.audit('post', 'sal_returns', no);
  }, 'Return posted').then(ok => { if (ok) { F.close(); F.render(); } });
  F.act.srPrint = id => { const r = F.get('sal_returns', id); F.print('CREDIT NOTE', partyHead(r.party, `Credit note: <b>${r.no}</b><br>Date: ${F.fd(r.date)}${r.inv ? '<br>Invoice: ' + F.esc((F.get('sal_invoices', r.inv) || {}).no || '') : ''}`) + docLinesHtml(r.lines.map(l => Object.assign({}, l, { disc: 0 })), true) + `<table style="width:45%;margin-left:auto">${r.vat ? `<tr><td>VAT</td><td class="r">${F.m(r.vat)}</td></tr>` : ''}<tr class="tot"><td>Credit</td><td class="r">Rs ${F.m(r.total)}</td></tr></table>${F.printExtras(r.total)}${r.reason ? '<p>Reason: ' + F.esc(r.reason) + '</p>' : ''}<div class="sig"><div>Prepared</div><div></div><div>Customer</div></div>`); };
  F.act.srCancel = id => { if (!F.ask('Cancel this return?')) return; F.run('src', t => { const r = F.get('sal_returns', id); if (r.restock) t.voidMoves(id); t.voidJe(r.je); t.put('sal_returns', Object.assign(F.clone(r), { status: 'cancelled' })); t.audit('cancel', 'sal_returns', r.no); }, 'Cancelled').then(() => F.render()); };
})(window.F);
