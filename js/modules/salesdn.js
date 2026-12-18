/* ============================================================================
   DELIVERY NOTE AFTER THE INVOICE (v3.29.4)
   Two correct ways to sell:
     A · Delivery note first → later "From delivery notes" invoice
         (stock leaves on the DN, the invoice only books the sale)
     B · Direct invoice (stock leaves on the invoice) → then, if the goods need a
         delivery paper, "🚚 Delivery note" on the invoice: a DN with its own
         number, linked to the invoice, marked INVOICED — it never moves stock or
         the ledger again. Part deliveries allowed, up to the invoiced quantity.
   Cancelling the invoice cancels its delivery notes; cancelling one of these DNs
   changes nothing in the books. The Brain flags a normal DN that repeats a direct
   invoice (same customer, items and quantities) — the same pairs going out twice.
   ============================================================================ */
(F => {
  const esc = s => F.esc(s), dead = r => !r || r.void || ['cancelled', 'void'].includes(r.status);
  const direct = i => i && !dead(i) && !(i.dns || []).length;
  const notes = id => F.live('sal_deliveries').filter(d => d.inv === id && d.noStock);
  const sentOf = (id, item, variant) => F.sum(notes(id), d => F.sum((d.lines || []).filter(l => l.item === item && (l.variant || '') === (variant || '')), l => l.qty || 0));

  F.act.invDn = id => { const i = F.get('sal_invoices', id); if (!direct(i)) return F.toast('Only a direct invoice (not made from delivery notes) gets a delivery note here', 'err');
    const L = (i.lines || []).filter(l => l.item).map(l => ({ l, left: Math.max(0, (l.qty || 0) - sentOf(id, l.item, l.variant)) })); if (!L.some(x => x.left > 0)) return F.toast('Every item of ' + i.no + ' is already on a delivery note', 'warn');
    F.modal('🚚 Delivery note for ' + i.no, `<div class="note">The goods of <b>${esc(i.no)}</b> already left stock with the invoice. This delivery note is only the delivery paper — it does <b>not</b> take stock out again and posts nothing in the ledger.${notes(id).length ? ' Already: ' + notes(id).map(d => d.no).join(', ') + '.' : ''}</div>
      <div class="row3">${F.fld('Date', `<input type="date" id="idn_d" value="${F.today()}">`)}${F.fld('Deliver to', F.inp('idn_to', (F.party(i.party) || {}).address || ''))}${F.fld('Vehicle / ref', F.inp('idn_ref', ''))}</div>`
      + F.table([['Item', x => esc(F.skuLabel(x.l.item, x.l.variant))], ['Invoiced', x => x.l.qty, 'r'], ['Already delivered', x => (x.l.qty || 0) - x.left, 'r'], ['Deliver now', x => `<input type="number" class="idn_q r" data-k="${esc(x.l.item + '|' + (x.l.variant || ''))}" min="0" max="${x.left}" step="1" value="${x.left}" style="width:80px" ${x.left ? '' : 'disabled'}>`, 'r']], L, { filter: false }),
      `<button class="btn" data-act="close">Cancel</button><button class="btn p" data-act="invDnSave" data-id="${id}">Save &amp; print</button>`, 'lg'); };
  F.act.invDnSave = async id => { const i = F.get('sal_invoices', id); if (!direct(i)) return F.toast('Invoice not available', 'err');
    const want = {}; F.$$('.idn_q').forEach(x => { const v = parseFloat(x.value) || 0; if (v > 0) want[x.dataset.k] = v; });
    const lines = (i.lines || []).filter(l => l.item && want[l.item + '|' + (l.variant || '')]).map(l => { const k = l.item + '|' + (l.variant || ''), left = (l.qty || 0) - sentOf(id, l.item, l.variant), q = Math.min(want[k], left); delete want[k]; return { item: l.item, variant: l.variant || '', qty: q, unit: l.unit, desc: l.desc }; }).filter(l => l.qty > 0);
    if (!lines.length) return F.toast('Enter the quantities to deliver', 'err');
    let nid = ''; const ok = await F.run('idn', t => { nid = F.uid(); const no = t.no('DN'); t.put('sal_deliveries', { id: nid, no, date: F.val('idn_d') || F.today(), party: i.party, to: F.val('idn_to'), ref: F.val('idn_ref') || i.no, lines, inv: id, noStock: true, status: 'invoiced', total: 0, value: 0, note: 'Delivery paper for invoice ' + i.no + ' — stock already left with the invoice' }); t.audit('create', 'sal_deliveries', no, 'delivery note for invoice ' + i.no + ' (no stock movement)'); }, 'Delivery note saved');
    if (ok) { F.close(); if (F.act.dnPrint) F.act.dnPrint(nid); F.render(); } };
  /* cancelling: one of these DNs → nothing to reverse; the invoice → its DNs too */
  const dc0 = F.act.dnCancel; F.act.dnCancel = id => { const d = F.get('sal_deliveries', id); if (!d || !d.noStock) return dc0(id); if (!F.ask('Cancel delivery note ' + d.no + '? Nothing changes in stock or the books (the invoice already did that).')) return;
    return F.run('idnc', t => { t.put('sal_deliveries', Object.assign(F.clone(d), { status: 'cancelled' })); t.audit('cancel', 'sal_deliveries', d.no, 'delivery paper of ' + ((F.get('sal_invoices', d.inv) || {}).no || '')); }, 'Delivery note cancelled').then(() => F.render()); };
  F.hooks = F.hooks || {}; F.hooks.beforeCommit = F.hooks.beforeCommit || [];
  F.hooks.beforeCommit.push(ops => { (ops || []).slice().forEach(o => { if (o.col !== 'sal_invoices' || !o.rec || o.rec.status !== 'cancelled') return; const was = F.get('sal_invoices', o.rec.id); if (!was || was.status === 'cancelled') return;
    notes(o.rec.id).forEach(d => { if (!ops.some(x => x.col === 'sal_deliveries' && x.rec && x.rec.id === d.id)) ops.push({ col: 'sal_deliveries', rec: Object.assign(F.clone(d), { status: 'cancelled', cxWhy: 'invoice ' + was.no + ' cancelled' }) }); }); }); });
  /* button on the invoice list */
  const IR = F.routes && F.routes.invoices; if (IR) { const r0 = IR.render; IR.render = function () { let h = r0.apply(this, arguments); try { if (typeof h === 'string') h = h.replace(/<button class="btn sm" data-act="invPrint" data-id="([^"]+)">Print<\/button>/g, (m0, id) => direct(F.get('sal_invoices', id)) ? m0 + ` <button class="btn sm" data-act="invDn" data-id="${id}" title="Delivery paper for goods already invoiced — no stock movement">🚚 DN</button>` : m0); } catch (e) { } return h; }; }
  /* a normal DN form: remind when the customer has a direct invoice */
  const dn0 = F.act.dnNew; F.act.dnNew = function (id, el, ev, pre) { const r = dn0.apply(this, arguments); try { const mb = F.$('mw') && F.$('mw').querySelector('.mb'); if (mb && !(pre && (pre.job || pre.quote))) mb.insertAdjacentHTML('afterbegin', `<div class="note w sm">Goods already invoiced with a <b>direct invoice</b>? Don't make the delivery note here — it would take the stock out a second time. Open the invoice and press <b>🚚 DN</b>.</div>`); } catch (e) { } return r; };
  /* Brain: a normal DN that repeats a direct invoice */
  const sig = d => (d.lines || []).filter(l => l.item).map(l => l.item + '|' + (l.variant || '') + '|' + l.qty).sort().join(',');
  const scan0 = F.brainScan; if (scan0) F.brainScan = function () { const r = scan0.apply(this, arguments); try { const inv = F.live('sal_invoices').filter(direct), out = [];
    F.live('sal_deliveries').filter(d => !d.noStock && !dead(d)).forEach(d => { const s = sig(d), hit = s && inv.find(i => i.party === d.party && sig(i) === s && Math.abs((new Date(i.date) - new Date(d.date)) / 864e5) <= 10); if (hit) out.push({ d, i: hit }); });
    if (out.length) r.issues.unshift({ key: 'dn-twice', sev: 'err', area: 'stock', t: out.length + ' delivery note' + (out.length > 1 ? 's' : '') + ' may take the same goods out twice', what: 'A normal delivery note has the same customer, items and quantities as a direct invoice — the invoice already took the stock out. If it is the same delivery, cancel the delivery note (stock comes back) and make the delivery paper with 🚚 DN on the invoice.',
      list: out.map(x => `${x.d.no} (${F.fd(x.d.date)}) = ${x.i.no} (${F.fd(x.i.date)}) · ${F.pname(x.d.party)} · ${(x.d.lines || []).filter(l => l.item).length} lines`), go: 'deliveries' });
    else r.passed.push('No delivery note repeats a direct invoice'); } catch (e) { console.warn('salesdn', e); } return r; };
})(window.F);
