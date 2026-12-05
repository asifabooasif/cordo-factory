/* ============================================================================
   SEND ON WHATSAPP — invoices, receipts, payment reminders
   · Opens WhatsApp (app or web) with the message ready to send to the
     customer's phone number (Sri Lankan numbers 07x… are turned into 947x…).
   · Invoice: number, date, articles, total, due date, balance.
   · Receipt: thank-you with the amount and how it was paid, invoices cleared.
   · Reminder (customer statement): balance, overdue invoices with days late.
   Buttons: Sales invoices / Customer receipts lists, the document View, and
   the customer list ("Remind").
   ============================================================================ */
(F => {
  const co = () => { const s = F.settings ? F.settings() : {}; return s.company || (F.factory || {}).name || ''; };
  F.waNumber = ph => { let d = String(ph || '').replace(/\D/g, ''); if (!d) return ''; if (d.startsWith('00')) d = d.slice(2); if (d.length === 10 && d.startsWith('0')) d = '94' + d.slice(1); if (d.length === 9 && d.startsWith('7')) d = '94' + d; return d; };
  F.wa = (phone, text) => { const n = F.waNumber(phone); const url = 'https://wa.me/' + (n || '') + '?text=' + encodeURIComponent(text); const w = window.open(url, '_blank'); if (!w) location.href = url; if (!n) F.toast('No phone number saved for this customer — choose the chat in WhatsApp', 'warn'); };
  const rs = v => 'Rs ' + F.m(v);
  const invText = i => { const p = F.party(i.party) || {}, due = i.total - F.docPaid('inv', i.id); return `Dear ${p.name || ''},\n\nInvoice *${i.no}* dated ${F.fd(i.date)}\n` + (i.lines || []).filter(l => l.item).slice(0, 12).map(l => `• ${F.skuLabel(l.item, l.variant)} × ${F.qf(l.qty)} = ${F.m(l.amount)}`).join('\n') + `\n\nTotal: *${rs(i.total)}*` + (i.due ? `\nDue date: ${F.fd(i.due)}` : '') + (due > 0 && due < i.total ? `\nBalance to pay: *${rs(due)}*` : due <= 0 ? '\nPaid in full — thank you.' : '') + `\n\n${co()}`; };
  const rcText = r => { const p = F.party(r.party) || {}; return `Dear ${p.name || ''},\n\nThank you! We received *${rs(r.amount)}* on ${F.fd(r.date)} (receipt ${r.no}) by ${F.tenderText(r).replace(/<[^>]+>/g, '')}.` + ((r.alloc || []).length ? '\n\nSet against:\n' + r.alloc.map(a => `• ${a.no} — ${F.m(a.amt)}`).join('\n') : '') + `\n\nBalance now: ${rs(Math.max(0, F.custBal(r.party)))}\n\n${co()}`; };
  const remText = pid => { const p = F.party(pid) || {}, td = F.today(), open = F.live('sal_invoices').filter(i => i.party === pid).map(i => ({ i, due: i.total - F.docPaid('inv', i.id) })).filter(x => x.due > 0).sort((a, b) => a.i.date.localeCompare(b.i.date)); const od = open.filter(x => x.i.due && x.i.due < td);
    return `Dear ${p.name || ''},\n\nA friendly reminder of your account with us.\nBalance: *${rs(F.custBal(pid))}*` + (od.length ? '\n\nOverdue:\n' + od.map(x => `• ${x.i.no} of ${F.fd(x.i.date)} — ${F.m(x.due)} (${Math.round((new Date(td) - new Date(x.i.due)) / 864e5)} days late)`).join('\n') : '') + (open.length > od.length ? '\n\nNot yet due:\n' + open.filter(x => !od.includes(x)).map(x => `• ${x.i.no} — ${F.m(x.due)}${x.i.due ? ' (due ' + F.fd(x.i.due) + ')' : ''}`).join('\n') : '') + `\n\nKindly arrange the payment. Thank you.\n${co()}`; };
  F.act.waInv = id => { const i = F.get('sal_invoices', id); F.wa((F.party(i.party) || {}).phone, invText(i)); };
  F.act.waRc = id => { const r = F.get('sal_receipts', id); F.wa((F.party(r.party) || {}).phone, rcText(r)); };
  F.act.waRem = pid => F.wa((F.party(pid) || {}).phone, remText(pid));

  /* buttons on the lists */
  const wrap = (route, re, add) => { const R = F.routes[route]; if (!R) return; const base = R.render; R.render = function () { return base.apply(this, arguments).replace(re, add); }; };
  const B = (act, id, t) => ` <button class="btn sm" data-act="${act}" data-id="${id}" title="${t}">💬</button>`;
  wrap('invoices', /(data-act="invPrint" data-id="([\w-]+)">Print<\/button>)/g, (m, a, id) => a + B('waInv', id, 'Send on WhatsApp'));
  wrap('receipts', /(data-act="rcPrint" data-id="([\w-]+)">[^<]*<\/button>)/g, (m, a, id) => a + B('waRc', id, 'Send receipt on WhatsApp'));
  wrap('customers', /(data-act="stmt" data-id="([\w-]+)">[^<]*<\/button>)/g, (m, a, id) => a + ` <button class="btn sm" data-act="waRem" data-id="${id}" title="Payment reminder on WhatsApp">💬 Remind</button>`);
  /* and in the document View */
  const df = F.act.docFile; if (df) F.act.docFile = key => { df(key); const [col, id] = String(key).split('|'), f = F.$('mw') && F.$('mw').querySelector('.mf'); if (!f) return; if (col === 'sal_invoices') f.insertAdjacentHTML('beforeend', `<button class="btn" data-act="waInv" data-id="${id}">💬 WhatsApp</button>`); if (col === 'sal_receipts') f.insertAdjacentHTML('beforeend', `<button class="btn" data-act="waRc" data-id="${id}">💬 WhatsApp</button>`); };
  F.waTexts = { invText, rcText, remText };
})(window.F);
