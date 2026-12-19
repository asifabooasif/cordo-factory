/* ============================================================================
   DOCUMENT FLOW — every document knows what came before and after it
   ---------------------------------------------------------------------------
   Purchases:  Purchase order → Goods received (GRN) → Supplier bill → Payments / Returns
   Sales:      Quotation → Delivery note → Invoice → Receipts / Returns
   · "View" on any of them opens the document file: the whole chain as cards
     (click a card to jump), plus a line table: ordered / received / billed /
     still to come (purchases) or quoted / delivered / invoiced / returned (sales).
   · Entry screens show what is waiting: choose the customer on an invoice →
     delivery notes not invoiced yet and open quotations; on a delivery note →
     open quotations. (Supplier side: GRN shows open POs, bill shows GRNs and
     POs waiting for a bill — in purchases.js.)
   · Returns can only return what was sold / bought on that document, minus
     what was already returned (shown before you type).
   ============================================================================ */
(F => {
  const esc = F.esc;
  const COL = {
    pur_orders: ['Purchase order', '📋', p => p.total], pur_grns: ['Goods received', '📥', g => g.value], pur_bills: ['Supplier bill', '📄', b => b.total], pur_payments: ['Payment', '💸', r => r.amount], pur_returns: ['Return to supplier', '↪️', r => r.total],
    sal_quotes: ['Quotation', '📝', q => q.total], sal_deliveries: ['Delivery note', '🚚', d => F.sum(d.lines, l => l.cost || 0)], sal_invoices: ['Invoice', '🧾', i => i.total], sal_receipts: ['Receipt', '💵', r => r.amount], sal_returns: ['Sales return', '↩️', r => r.total]
  };
  const STAGES = { pur: [['pur_orders'], ['pur_grns'], ['pur_bills'], ['pur_payments', 'pur_returns']], sal: [['sal_quotes'], ['sal_deliveries'], ['sal_invoices'], ['sal_receipts', 'sal_returns']] };
  const SN = { pur: ['Purchase order', 'Goods received', 'Supplier bill', 'Payments & returns'], sal: ['Quotation', 'Delivery', 'Invoice', 'Receipts & returns'] };

  /* ---------------- neighbours of a document ---------------- */
  const allocTo = (col, id) => F.rows(col).filter(r => r.status !== 'cancelled' && (r.alloc || []).some(a => a.doc === id));
  const near = (col, d) => {
    const out = [], add = (c, x) => { if (x) out.push([c, x]); };
    if (col === 'pur_orders') { F.rows('pur_grns').filter(g => g.po === d.id).forEach(g => add('pur_grns', g)); F.rows('pur_bills').filter(b => (b.pos || []).includes(d.id)).forEach(b => add('pur_bills', b)); }
    if (col === 'pur_grns') { add('pur_orders', d.po && F.get('pur_orders', d.po)); F.rows('pur_bills').filter(b => (b.grns || []).includes(d.id)).forEach(b => add('pur_bills', b)); }
    if (col === 'pur_bills') { (d.grns || []).forEach(g => add('pur_grns', F.get('pur_grns', g))); (d.pos || []).forEach(p => add('pur_orders', F.get('pur_orders', p))); allocTo('pur_payments', d.id).forEach(r => add('pur_payments', r)); F.rows('pur_returns').filter(r => r.bill === d.id).forEach(r => add('pur_returns', r)); }
    if (col === 'pur_payments') (d.alloc || []).forEach(a => add('pur_bills', F.get('pur_bills', a.doc)));
    if (col === 'pur_returns') add('pur_bills', d.bill && F.get('pur_bills', d.bill));
    if (col === 'sal_quotes') { F.rows('sal_deliveries').filter(x => x.quote === d.id).forEach(x => add('sal_deliveries', x)); F.rows('sal_invoices').filter(i => i.quote === d.id).forEach(i => add('sal_invoices', i)); }
    if (col === 'sal_deliveries') { add('sal_quotes', d.quote && F.get('sal_quotes', d.quote)); F.rows('sal_invoices').filter(i => (i.dns || []).includes(d.id)).forEach(i => add('sal_invoices', i)); }
    if (col === 'sal_invoices') { add('sal_quotes', d.quote && F.get('sal_quotes', d.quote)); (d.dns || []).forEach(x => add('sal_deliveries', F.get('sal_deliveries', x))); allocTo('sal_receipts', d.id).forEach(r => add('sal_receipts', r)); F.rows('sal_returns').filter(r => r.inv === d.id).forEach(r => add('sal_returns', r)); }
    if (col === 'sal_receipts') (d.alloc || []).forEach(a => add('sal_invoices', F.get('sal_invoices', a.doc)));
    if (col === 'sal_returns') add('sal_invoices', d.inv && F.get('sal_invoices', d.inv));
    return out;
  };
  /* the whole chain (stops at 40 documents; a receipt for many invoices does not pull in their whole history) */
  const chain = (col, id) => {
    const seen = new Map(), q = [[col, F.get(col, id), 0]];
    while (q.length && seen.size < 40) { const [c, d, depth] = q.shift(); if (!d || seen.has(c + '|' + d.id)) continue; seen.set(c + '|' + d.id, [c, d]); if (depth > 0 && /payments|receipts/.test(c) && c !== col) continue; near(c, d).forEach(([c2, d2]) => q.push([c2, d2, depth + 1])); }
    return [...seen.values()];
  };
  F.docChain = chain;

  /* ---------------- line progress ---------------- */
  const keyOf = l => l.item + '|' + (l.variant || '');
  const purLines = docs => {
    const m = {}, row = l => m[keyOf(l)] || (m[keyOf(l)] = { item: l.item, variant: l.variant || '', ord: 0, rec: 0, bil: 0, ret: 0 });
    docs.forEach(([c, d]) => { if (d.status === 'cancelled') return; (d.lines || []).forEach(l => { const r = row(l); if (c === 'pur_orders') r.ord += l.qty; if (c === 'pur_grns') r.rec += l.qty; if (c === 'pur_bills') { r.bil += l.qty; if (!l.grn) r.rec += l.qty; } if (c === 'pur_returns') r.ret += l.qty; }); });
    return Object.values(m);
  };
  const salLines = docs => {
    const m = {}, row = l => m[keyOf(l)] || (m[keyOf(l)] = { item: l.item, variant: l.variant || '', quo: 0, del: 0, inv: 0, ret: 0 });
    const hasDn = docs.some(([c, d]) => c === 'sal_deliveries' && d.status !== 'cancelled');
    docs.forEach(([c, d]) => { if (d.status === 'cancelled') return; (d.lines || []).forEach(l => { if (!l.item) return; const r = row(l); if (c === 'sal_quotes') r.quo += l.qty; if (c === 'sal_deliveries') r.del += l.qty; if (c === 'sal_invoices') { r.inv += l.qty; if (!(d.dns || []).length) r.del += l.qty; } if (c === 'sal_returns') r.ret += l.qty; }); });
    return Object.values(m);
  };

  /* ---------------- document file ---------------- */
  const balOf = (c, d) => c === 'pur_bills' ? d.total - F.docPaid('bill', d.id) : c === 'sal_invoices' ? d.total - F.docPaid('inv', d.id) : null;
  const statusOf = (c, d) => c === 'pur_bills' && F.billStatus ? F.billStatus(d) : c === 'sal_invoices' && d.status !== 'cancelled' ? (balOf(c, d) <= 0 ? 'paid' : balOf(c, d) < d.total ? 'partial' : 'unpaid') : d.status;
  const card = (c, d, cur) => { const [l, ic, amt] = COL[c], b = balOf(c, d), a = amt(d) || 0;
    return `<div class="dfc ${cur ? 'cur' : ''} ${d.status === 'cancelled' ? 'x' : ''}" data-act="docFile" data-id="${c}|${d.id}"><div class="dft">${ic} ${esc(l)}</div><b>${esc(d.no || '')}</b> ${F.stBadge(statusOf(c, d))}<div class="sm muted">${F.fd(d.date)}${d.ref ? ' · ' + esc(d.ref) : ''}</div><div class="dfa">${F.m(a)}${b != null && d.status !== 'cancelled' && b > 0 ? `<small class="bad"> · due ${F.m(b)}</small>` : ''}</div></div>`; };
  F.act.docFile = key => {
    const [col, id] = String(key).split('|'), d = F.get(col, id); if (!d || !COL[col]) return F.toast('Document not found', 'err');
    const side = col.startsWith('pur') ? 'pur' : 'sal', docs = chain(col, id), party = F.party(d.party) || {};
    const stages = STAGES[side].map((cs, i) => { const ds = docs.filter(([c]) => cs.includes(c)).sort((a, b) => (a[1].date || '').localeCompare(b[1].date || '')); return `<div class="dfs"><div class="dfsh">${SN[side][i]}</div>${ds.length ? ds.map(([c, x]) => card(c, x, c === col && x.id === id)).join('') : `<div class="dfe">${i === 0 ? 'none — started here' : 'not yet'}</div>`}</div>`; }).join('<div class="dfar">›</div>');
    let lines = '';
    if (side === 'pur') { const L = purLines(docs), hasPo = L.some(x => x.ord);
      lines = F.table([['Item', x => esc(F.skuLabel(x.item, x.variant))]].concat(hasPo ? [['Ordered', x => F.qf(x.ord), 'r']] : []).concat([['Received', x => F.qf(x.rec), 'r'], ['Billed', x => `<span class="${x.bil < x.rec - 1e-9 ? 'warnc' : ''}">${F.qf(x.bil)}</span>`, 'r'], ['Returned', x => x.ret ? F.qf(x.ret) : '', 'r']]).concat(hasPo ? [['Still to come', x => { const p = Math.max(0, x.ord - x.rec); return p > 1e-9 ? `<b class="bad">${F.qf(p)}</b>` : '<span class="good">✓</span>'; }, 'r']] : []).concat([['Waiting for bill', x => { const w = x.rec - x.bil; return w > 1e-9 ? `<b class="warnc">${F.qf(w)}</b>` : '<span class="good">✓</span>'; }, 'r']]), L); }
    else { const L = salLines(docs), hasQ = L.some(x => x.quo);
      lines = F.table([['Article', x => esc(F.skuLabel(x.item, x.variant))]].concat(hasQ ? [['Quoted', x => F.qf(x.quo), 'r']] : []).concat([['Delivered', x => F.qf(x.del), 'r'], ['Invoiced', x => `<span class="${x.inv < x.del - 1e-9 ? 'warnc' : ''}">${F.qf(x.inv)}</span>`, 'r'], ['Returned', x => x.ret ? F.qf(x.ret) : '', 'r']]).concat(hasQ ? [['Still to deliver', x => { const p = Math.max(0, x.quo - x.del); return p > 1e-9 ? `<b class="warnc">${F.qf(p)}</b>` : '<span class="good">✓</span>'; }, 'r']] : []).concat([['Waiting for invoice', x => { const w = x.del - x.inv; return w > 1e-9 ? `<b class="warnc">${F.qf(w)}</b>` : '<span class="good">✓</span>'; }, 'r']]), L); }
    const money = docs.filter(([c]) => c === (side === 'pur' ? 'pur_bills' : 'sal_invoices')).filter(([, x]) => x.status !== 'cancelled');
    const tot = F.sum(money, ([, x]) => x.total), due = F.sum(money, ([c, x]) => Math.max(0, balOf(c, x)));
    const acts = { pur_orders: ['open', 'partial'].includes(d.status) ? `<button class="btn edit" data-act="grnNew" data-id="${d.id}">Receive (GRN)</button><button class="btn edit" data-act="billFromPo" data-id="${d.id}">Bill directly</button>` : '', pur_grns: d.status === 'open' ? `<button class="btn edit" data-act="billFromGrn" data-id="${d.id}">Make the bill</button>` : '', pur_bills: balOf(col, d) > 0 && d.status !== 'cancelled' ? `<button class="btn edit" data-act="payNew" data-id="${d.party}">Pay</button>` : '', sal_quotes: !['converted', 'cancelled', 'rejected'].includes(d.status) ? `<button class="btn edit" data-act="qtToDn" data-id="${d.id}">Deliver</button><button class="btn edit" data-act="qtToInv" data-id="${d.id}">Invoice</button>` : '', sal_deliveries: d.status === 'open' ? `<button class="btn edit" data-act="invFromDn" data-id="${d.id}">Make the invoice</button>` : '', sal_invoices: (d.status !== 'cancelled' && (!F.isOwner || F.isOwner() || ['admin', 'accountant'].includes(F.role)) ? `<button class="btn" data-act="invPrintInternal" data-id="${d.id}" title="Profit and margin per line — for the office, not for the customer">🔒 Internal print (margins)</button>` : '') + (balOf(col, d) > 0 && d.status !== 'cancelled' ? `<button class="btn edit" data-act="rcNew" data-id="${d.party}">Receive payment</button>` : '') }[col] || '';
    F.modal(COL[col][0] + ' ' + (d.no || ''), `<div class="dfhead"><div><b style="font-size:15px">${esc(party.name || '')}</b> <span class="muted sm">${party.type === 'supplier' ? 'supplier' : 'customer'}</span></div><div class="sm">${money.length ? `${side === 'pur' ? 'Billed' : 'Invoiced'} <b>${F.m(tot)}</b> · ${side === 'pur' ? 'still to pay' : 'still to receive'} <b class="${due ? 'bad' : 'good'}">${F.m(due)}</b>` : ''}</div></div>
      <div class="dflow">${stages}</div><h3 style="margin-top:14px">Lines through the chain</h3>${lines}<p class="muted sm">Click a card to open that document. Cancelled documents are shown crossed out and are not counted.</p>`, `<button class="btn" data-act="close">Close</button>${acts}`, 'xl');
  };

  /* ---------------- returns: what can still be returned ---------------- */
  F.returnable = (kind, doc) => {
    const rets = kind === 'inv' ? F.live('sal_returns').filter(r => r.inv === doc.id) : F.live('pur_returns').filter(r => r.bill === doc.id), m = {};
    (doc.lines || []).forEach(l => { const k = keyOf(l), x = m[k] || (m[k] = { item: l.item, variant: l.variant || '', sold: 0, ret: 0, amt: 0 }); x.sold += l.qty; x.amt += kind === 'inv' ? (l.amount || 0) : (l.amount || Math.round(l.qty * l.rate)); });
    rets.forEach(r => r.lines.forEach(l => { const x = m[keyOf(l)]; if (x) x.ret += l.qty; }));
    return Object.values(m).map(x => Object.assign(x, { left: Math.max(0, F.q3(x.sold - x.ret)), price: x.sold ? Math.round(x.amt / x.sold) : 0 }));
  };
  F.returnBox = (no, rt) => `<div class="flowbox"><div class="fbh">↩️ <b>${esc(no)}</b> — what can still be returned</div><table class="grid sm"><tr><th>Item</th><th class="r">On ${esc(no)}</th><th class="r">Returned before</th><th class="r">Can return</th><th class="r">Price</th></tr>${rt.map(x => `<tr><td>${esc(F.skuLabel(x.item, x.variant))}</td><td class="r">${F.qf(x.sold)}</td><td class="r">${x.ret ? F.qf(x.ret) : ''}</td><td class="r"><b class="${x.left ? '' : 'muted'}">${F.qf(x.left)}</b></td><td class="r">${F.m(x.price)}</td></tr>`).join('')}</table></div>`;

  /* ---------------- customer chosen on an invoice / delivery note ---------------- */
  const openQuotes = pid => F.rows('sal_quotes').filter(q => q.party === pid && !['converted', 'cancelled', 'rejected'].includes(q.status)).sort((a, b) => b.date.localeCompare(a.date));
  const lt = (ls, n) => ls.filter(l => l.item).slice(0, n || 3).map(l => `${esc((F.item(l.item) || {}).code || '?')}${l.variant ? ' ' + esc((F.variant(l.variant) || {}).color || '') : ''} × ${F.qf(l.qty)}`).join(', ') + (ls.length > (n || 3) ? ` +${ls.length - (n || 3)}` : '');
  const prev = F.on.custPick;
  F.on.custPick = el => {
    if (prev) try { prev(el); } catch (e) { }
    const id = el && el.id, pid = F.val(id);
    if (id === 'iv_p') { const box = F.$('iv_link'); if (!box) return; if (!pid) { box.innerHTML = ''; return; }
      const dns = F.rows('sal_deliveries').filter(d => d.party === pid && d.status === 'open').sort((a, b) => a.date.localeCompare(b.date)), qs = openQuotes(pid);
      box.innerHTML = (dns.length || qs.length) ? `<div class="flowbox"><div class="fbh">🔗 <b>Waiting for an invoice — ${esc(F.pname(pid))}</b></div>
        ${dns.length ? `<table class="grid sm"><tr><th style="width:26px"></th><th>Delivery note (goods already left stock)</th><th>Date</th><th>Vehicle / ref</th><th>Articles</th><th class="r">Packs</th></tr>${dns.map(d => `<tr><td><input type="checkbox" class="dnp" value="${d.id}" data-p="${d.party}"></td><td><b>${d.no}</b></td><td>${F.fd(d.date)}</td><td>${esc(d.ref || '')}</td><td>${lt(d.lines)}</td><td class="r">${F.qf(F.sum(d.lines, l => l.qty))}</td></tr>`).join('')}</table><div style="margin:6px 0"><button class="btn sm p" data-act="invFromDnGo">Invoice the ticked delivery notes</button></div>` : ''}
        ${qs.length ? `<table class="grid sm" style="margin-top:6px"><tr><th>Quotation</th><th>Date</th><th>Valid until</th><th>Articles</th><th class="r">Total</th><th></th></tr>${qs.map(q => `<tr><td><b>${q.no}</b> ${F.stBadge(q.status)}</td><td>${F.fd(q.date)}</td><td class="${q.valid < F.today() ? 'bad' : ''}">${F.fd(q.valid)}</td><td>${lt(q.lines)}</td><td class="r">${F.m(q.total)}</td><td><button class="btn sm" data-act="qtToInv" data-id="${q.id}">Use this quote</button></td></tr>`).join('')}</table>` : ''}
        <p class="muted sm">Or type the lines below for a direct invoice (goods leave stock with this invoice).</p></div>` : '';
    }
    if (id === 'dn_p') { const box = F.$('dn_link'); if (!box) return; const qs = pid ? openQuotes(pid).filter(q => q.id !== F.S._dnQuote) : [];
      box.innerHTML = qs.length ? `<div class="flowbox"><div class="fbh">📝 <b>Open quotations — ${esc(F.pname(pid))}</b></div><table class="grid sm"><tr><th>Quotation</th><th>Date</th><th>Articles</th><th class="r">Total</th><th></th></tr>${qs.map(q => `<tr><td><b>${q.no}</b> ${F.stBadge(q.status)}</td><td>${F.fd(q.date)}</td><td>${lt(q.lines)}</td><td class="r">${F.m(q.total)}</td><td><button class="btn sm" data-act="qtToDn" data-id="${q.id}">Deliver this quote</button></td></tr>`).join('')}</table></div>` : (F.S._dnQuote ? `<p class="note sm">Delivering quotation <b>${esc((F.get('sal_quotes', F.S._dnQuote) || {}).no || '')}</b>.</p>` : '');
    }
  };

  /* small list columns: receipts / payments "View" */
  document.head.insertAdjacentHTML('beforeend', `<style id="dfx">
    .flowbox{border:1px solid var(--bd);background:var(--s2);border-radius:10px;padding:8px 10px;margin:8px 0}.fbh{margin-bottom:6px;display:flex;gap:8px;align-items:center;flex-wrap:wrap}.flowbox table{background:var(--s)}
    .pill-s{display:inline-block;font-size:10.5px;font-weight:600;padding:1px 7px;border-radius:9px}.pill-s.g{background:#e3f6ea;color:#16794a}.pill-s.b{background:#e6eefe;color:#2453c4}
    .dfhead{display:flex;justify-content:space-between;align-items:center;gap:10px;margin-bottom:8px}
    .dflow{display:flex;align-items:stretch;gap:6px;overflow-x:auto}.dfs{flex:1;min-width:170px;background:var(--s2);border-radius:10px;padding:8px}.dfsh{font-size:11px;text-transform:uppercase;letter-spacing:.4px;color:var(--mu);margin-bottom:6px;font-weight:600}
    .dfar{display:grid;place-items:center;color:var(--ac);font-size:22px;font-weight:700}
    .dfc{background:var(--s);border:1px solid var(--bd);border-radius:9px;padding:7px 9px;margin-bottom:6px;cursor:pointer}.dfc:hover{border-color:var(--ac)}.dfc.cur{border:2px solid var(--ac);box-shadow:0 2px 10px #5b3df522}.dfc.x{opacity:.5;text-decoration:line-through}
    .dft{font-size:10.5px;color:var(--mu)}.dfa{font-weight:600;margin-top:2px}.dfe{font-size:12px;color:var(--mu);padding:8px;text-align:center;border:1px dashed var(--bd);border-radius:8px}.warnc{color:var(--wa)}
  </style>`);
})(window.F);
