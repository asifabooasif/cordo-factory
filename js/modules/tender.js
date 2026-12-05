/* ============================================================================
   SPLIT PAYMENTS — one receipt or payment, several ways
   ---------------------------------------------------------------------------
   A customer often pays part cash and two or three cheques; a supplier is paid
   with a bank transfer plus our cheque plus a customer cheque endorsed to him.
   Each line of "How it was received / paid" is one of:
     Receipt:  Cash / bank transfer (into an account) · Cheque (no, bank, date)
               · From the customer's advance
     Payment:  Cash / bank transfer (from an account) · Our cheque (no, our bank
               account, date — next leaf of the cheque book suggested)
               · Endorse a customer cheque in hand · From the advance paid
   The total of the lines is the receipt / payment amount; it is set against
   invoices / bills oldest first as before (anything left = advance).
   Every cheque becomes its own record on the Cheque desk (deposit, clear,
   bounce one by one). If one cheque of a receipt bounces, only that amount
   comes back — the other lines stay paid.
   ============================================================================ */
(F => {
  const esc = F.esc;
  const M = {
    rc: [['cash', 'Cash / bank transfer'], ['cheque', 'Cheque'], ['advance', 'From customer advance'], ['disc', 'Discount allowed'], ['bankchg', 'Bank charges deducted']],
    py: [['cash', 'Cash / bank transfer'], ['cheque', 'Our cheque'], ['endorse', 'Endorse customer cheque'], ['advance', 'From advance paid'], ['discr', 'Discount received']]
  };
  const S = p => (F.S._td || (F.S._td = {}))[p] || (F.S._td[p] = { rows: [{ m: 'cash' }] });
  const cashAccs = () => F.cashBank ? F.cashBank() : F.rows('acc_accounts').filter(a => a.kind === 'cash' || a.kind === 'bank');
  const bankAccs = () => cashAccs().filter(a => a.kind === 'bank');
  const opt = (list, v) => list.map(a => `<option value="${esc(a.code)}" ${a.code === v ? 'selected' : ''}>${esc(a.code + ' ' + a.name)}</option>`).join('');
  const inHand = () => F.live('bnk_cheques').filter(c => c.kind === 'received' && c.status === 'pending');
  const bump = s => { const n = String(+s + 1); return n.padStart(String(s).length, '0'); };
  const leaf = (p, i) => { const r = S(p).rows[i]; if (!F.nextLeaf || !r.acc) return ''; let n = F.nextLeaf(r.acc); const used = new Set(S(p).rows.filter((x, j) => j !== i && x.m === 'cheque' && x.acc === r.acc).map(x => x.no)); let g = 0; while (n && used.has(n) && g++ < 500) n = bump(n); return n || ''; };
  F.tenderTotal = p => F.sum(S(p).rows, r => r.amt || 0);
  F.tenderRows = p => S(p).rows;

  const rowHtml = (p, r, i) => {
    const f = (k, inner, l) => `<label class="tdf"><small>${l}</small>${inner}</label>`, id = k => `${p}_${k}_${i}`;
    const inp = (k, v, attrs) => `<input id="${id(k)}" data-on="tdF" data-live="1" data-p="${p}" data-i="${i}" data-k="${k}" value="${esc(v == null ? '' : v)}" ${attrs || ''}>`;
    let mid = '';
    if (r.m === 'cash') mid = f('acc', `<select id="${id('acc')}" data-on="tdF" data-p="${p}" data-i="${i}" data-k="acc">${opt(cashAccs(), r.acc)}</select>`, p === 'rc' ? 'Into account' : 'From account');
    else if (r.m === 'cheque' && p === 'rc') mid = f('no', inp('no', r.no, 'placeholder="Cheque no"'), 'Cheque no') + f('bank', inp('bank', r.bank, 'placeholder="Bank" list="td_banks"'), 'Bank') + f('date', inp('date', r.date || F.val(p + '_d') || F.today(), 'type="date"'), 'Cheque date');
    else if (r.m === 'cheque') mid = f('acc', `<select id="${id('acc')}" data-on="tdF" data-p="${p}" data-i="${i}" data-k="acc">${opt(bankAccs(), r.acc)}</select>`, 'Our bank account') + f('no', inp('no', r.no, 'placeholder="Leaf no"'), 'Cheque no') + f('date', inp('date', r.date || F.val(p + '_d') || F.today(), 'type="date"'), 'Cheque date');
    else if (r.m === 'endorse') { const taken = new Set(S(p).rows.filter((x, j) => j !== i && x.m === 'endorse').map(x => x.chq)), cs = inHand().filter(c => !taken.has(c.id)); mid = f('chq', `<select id="${id('chq')}" data-on="tdF" data-p="${p}" data-i="${i}" data-k="chq"><option value="">— choose a cheque in hand —</option>${cs.map(c => `<option value="${c.id}" ${c.id === r.chq ? 'selected' : ''}>${esc(c.no)} · ${esc(F.pname(c.party))} · ${esc(c.bank || '')} · ${F.fd(c.chqDate)} · ${F.m(c.amount)}</option>`).join('')}</select>`, 'Customer cheque in hand'); }
    else if (r.m === 'disc' || r.m === 'bankchg' || r.m === 'discr') mid = `<div class="tdf muted sm" style="align-self:center">${r.m === 'disc' ? 'Settlement discount given — clears the invoice, booked to 4010 Sales Discounts' : r.m === 'bankchg' ? 'Charges the bank took from the transfer — clears the invoice, booked to 6200 Bank Charges' : 'Discount the supplier gave — clears the bill, booked to 4130 Discounts Received'}</div>`;
    else if (r.m === 'advance') { const pid = F.val(p + '_p'), av = !pid ? 0 : p === 'rc' ? -F.drBal({ p: pid, a: '2400' }) : F.drBal({ p: pid, a: '1260' }); mid = `<div class="tdf muted sm" style="align-self:center">Advance available: <b>${F.m(av)}</b></div>`; }
    return `<tr><td><select id="${id('m')}" data-on="tdF" data-p="${p}" data-i="${i}" data-k="m">${M[p].map(([v, l]) => `<option value="${v}" ${v === r.m ? 'selected' : ''}>${l}</option>`).join('')}</select></td><td><div class="tdmid">${mid}</div></td><td style="width:150px">${inp('amt', r.amt ? F.dc(r.amt) : '', `type="number" step="0.01" class="r" ${r.m === 'endorse' ? 'readonly' : ''} placeholder="Amount"`)}</td><td style="width:28px">${S(p).rows.length > 1 ? `<button class="btn sm" data-act="tdDel" data-id="${p}|${i}" title="Remove line">✕</button>` : ''}</td></tr>`;
  };
  F.tenderBox = (p, init) => {
    F.S._td = F.S._td || {}; F.S._td[p] = { rows: (init && init.length ? init : [{ m: 'cash' }]).map(r => Object.assign({}, r)) };
    S(p).rows.forEach(r => { if (r.m === 'cash' && !r.acc) r.acc = (cashAccs()[0] || {}).code; if (r.m === 'cheque' && p === 'py' && !r.acc) r.acc = (bankAccs()[0] || {}).code; });
    return `<div class="tdbox"><div class="tdh"><b>${p === 'rc' ? 'How it was received' : 'How it is paid'}</b><span class="muted sm">${p === 'rc' ? 'part cash and several cheques? add a line for each' : 'several cheques, a transfer and an endorsed cheque? add a line for each'}</span></div><table class="grid tdt"><tbody id="${p}_td"></tbody></table><div class="pa" style="margin-top:6px"><button class="btn sm" data-act="tdAdd" data-id="${p}|cheque">+ ${p === 'rc' ? 'Cheque' : 'Our cheque'}</button><button class="btn sm" data-act="tdAdd" data-id="${p}|cash">+ Cash / bank</button>${p === 'py' ? `<button class="btn sm" data-act="tdAdd" data-id="py|endorse">+ Endorse customer cheque</button>` : ''}<button class="btn sm" data-act="tdAdd" data-id="${p}|advance">+ From advance</button>${p === 'rc' ? '<button class="btn sm" data-act="tdAdd" data-id="rc|disc">+ Discount</button><button class="btn sm" data-act="tdAdd" data-id="rc|bankchg">+ Bank charges</button>' : '<button class="btn sm" data-act="tdAdd" data-id="py|discr">+ Discount received</button>'}<span style="flex:1"></span><span class="sm">Total <b id="${p}_tdtot">0.00</b></span></div><datalist id="td_banks">${['BOC', 'People\'s Bank', 'Commercial Bank', 'HNB', 'Sampath Bank', 'Seylan Bank', 'NSB', 'NDB', 'DFCC', 'Nations Trust Bank', 'Pan Asia Bank', 'Union Bank', 'Amana Bank', 'Cargills Bank', 'HSBC', 'Standard Chartered'].concat([...new Set(F.rows('bnk_cheques').map(c => c.bank).filter(Boolean))]).filter((v, i, a) => a.indexOf(v) === i).map(b => `<option value="${esc(b)}">`).join('')}</datalist></div>`;
  };
  F.tenderDraw = p => {
    const tb = F.$(p + '_td'); if (!tb) return;
    S(p).rows.forEach((r, i) => { if (r.m === 'cheque' && p === 'py' && !r.no) r.no = leaf(p, i); });
    tb.innerHTML = S(p).rows.map((r, i) => rowHtml(p, r, i)).join(''); sync(p);
  };
  /* the total becomes the receipt / payment amount and is set against invoices / bills */
  const sync = p => { const t = F.tenderTotal(p), adj = F.sum(S(p).rows.filter(r => ['disc', 'bankchg', 'discr'].includes(r.m)), r => r.amt || 0), a = F.$(p + '_amt'), tt = F.$(p + '_tdtot'); if (tt) tt.textContent = F.m(t) + (adj ? ' (money ' + F.m(t - adj) + ' + adjustments ' + F.m(adj) + ')' : ''); if (a) { a.value = t ? F.dc(t) : ''; (p === 'rc' ? F.on.rcAmt : F.on.pyAmt)(); } };
  F.on.tdF = el => { const p = el.dataset.p, i = +el.dataset.i, k = el.dataset.k, r = S(p).rows[i]; if (!r) return;
    if (k === 'amt') { r.amt = F.c(el.value); sync(p); return; }
    r[k] = el.value;
    if (k === 'm') { r.chq = ''; if (r.m === 'cash') r.acc = (cashAccs()[0] || {}).code; if (r.m === 'cheque') { r.acc = p === 'py' ? (bankAccs()[0] || {}).code : ''; r.no = ''; } if (r.m === 'advance' && !r.amt) { const pid = F.val(p + '_p'); r.amt = Math.max(0, !pid ? 0 : p === 'rc' ? -F.drBal({ p: pid, a: '2400' }) : F.drBal({ p: pid, a: '1260' })); } F.tenderDraw(p); return; }
    if (k === 'chq') { const c = F.get('bnk_cheques', el.value); r.amt = c ? c.amount : 0; F.tenderDraw(p); return; }
    if (k === 'acc' && r.m === 'cheque' && p === 'py') { r.no = ''; F.tenderDraw(p); return; }
  };
  F.act.tdAdd = v => { const [p, m] = v.split('|'), rows = S(p).rows, left = p === 'rc' ? 0 : 0; rows.push({ m, acc: m === 'cash' ? (cashAccs()[0] || {}).code : m === 'cheque' && p === 'py' ? (rows.filter(r => r.m === 'cheque').slice(-1)[0] || {}).acc || (bankAccs()[0] || {}).code : '', bank: m === 'cheque' && p === 'rc' ? (rows.filter(r => r.m === 'cheque').slice(-1)[0] || {}).bank || '' : '', amt: left }); if (m === 'advance') { const pid = F.val(p + '_p'); rows[rows.length - 1].amt = Math.max(0, !pid ? 0 : p === 'rc' ? -F.drBal({ p: pid, a: '2400' }) : F.drBal({ p: pid, a: '1260' })); } F.tenderDraw(p); const n = F.$(`${p}_${m === 'cheque' && p === 'rc' ? 'no' : 'amt'}_${rows.length - 1}`); if (n) n.focus(); };
  F.act.tdDel = v => { const [p, i] = v.split('|'); S(p).rows.splice(+i, 1); if (!S(p).rows.length) S(p).rows.push({ m: 'cash', acc: (cashAccs()[0] || {}).code }); F.tenderDraw(p); };
  /* test / keyboard helper: set the lines in one go */
  F.tenderSet = (p, rows) => { S(p).rows = rows.map(r => Object.assign({}, r, { amt: r.amt != null ? r.amt : 0 })); S(p).rows.forEach(r => { if (r.m === 'cash' && !r.acc) r.acc = (cashAccs()[0] || {}).code; if (r.m === 'cheque' && p === 'py' && !r.acc) r.acc = (bankAccs()[0] || {}).code; if (r.m === 'endorse' && r.chq && !r.amt) r.amt = (F.get('bnk_cheques', r.chq) || {}).amount || 0; }); F.tenderDraw(p); };

  /* validated lines for saving */
  F.tenderRead = (p, party, date) => {
    const rows = S(p).rows.filter(r => r.amt > 0 || r.m === 'endorse' && r.chq);
    if (!rows.length) throw new Error('Enter the amount' + (p === 'rc' ? ' received' : ' paid'));
    const seen = new Set();
    return rows.map((r, i) => {
      const n = rows.length > 1 ? ' (line ' + (i + 1) + ')' : '';
      if (!(r.amt > 0) && r.m !== 'endorse') throw new Error('Enter the amount' + n);
      if (r.m === 'cash') { if (!r.acc) throw new Error('Choose the cash or bank account' + n); return { m: 'cash', acc: r.acc, amt: r.amt }; }
      if (r.m === 'cheque') { if (!String(r.no || '').trim()) throw new Error('Enter the cheque number' + n); const k = (r.acc || r.bank || '') + '|' + r.no; if (seen.has(k)) throw new Error('Cheque ' + r.no + ' is entered twice'); seen.add(k); if (p === 'py' && !r.acc) throw new Error('Choose our bank account' + n); return { m: 'cheque', no: String(r.no).trim(), bank: r.bank || '', acc: r.acc || '', date: r.date || date, amt: r.amt }; }
      if (r.m === 'endorse') { const c = F.get('bnk_cheques', r.chq); if (!c || c.status !== 'pending' || c.kind !== 'received') throw new Error('Choose a customer cheque that is still in hand' + n); if (seen.has(c.id)) throw new Error('Cheque ' + c.no + ' is chosen twice'); seen.add(c.id); return { m: 'endorse', chq: c.id, no: c.no, amt: c.amount, cparty: c.party }; }
      if (r.m === 'disc' || r.m === 'bankchg' || r.m === 'discr') return { m: r.m, amt: r.amt, adj: true };
      if (r.m === 'advance') { const av = p === 'rc' ? -F.drBal({ p: party, a: '2400' }) : F.drBal({ p: party, a: '1260' }); const used = F.sum(rows.filter(x => x.m === 'advance'), x => x.amt); if (used > av) throw new Error('Only ' + F.m(av) + ' advance is available'); return { m: 'advance', amt: r.amt }; }
      throw new Error('Choose how it was ' + (p === 'rc' ? 'received' : 'paid'));
    });
  };
  F.tenderText = (doc, short) => { const ts = doc.tenders || (doc.method === 'cheque' && doc.chq ? [{ m: 'cheque', no: doc.chq.no, bank: doc.chq.bank, acc: doc.chq.acc, date: doc.chq.date, amt: doc.amount }] : doc.method === 'advance' ? [{ m: 'advance', amt: doc.amount }] : doc.method === 'endorse' ? (doc.endorsed || []).map(id => { const c = F.get('bnk_cheques', id) || {}; return { m: 'endorse', no: c.no, amt: c.amount }; }) : [{ m: 'cash', acc: doc.acc, amt: doc.amount }]);
    return ts.map(t => (t.m === 'cheque' ? 'Cheque ' + esc(t.no) + (short ? '' : ' (' + esc(t.bank || (F.acct(t.acc) || {}).name || '') + ', ' + F.fd(t.date) + ')') : t.m === 'endorse' ? 'Endorsed cheque ' + esc(t.no) : t.m === 'advance' ? 'From advance' : t.m === 'disc' ? 'Discount allowed' : t.m === 'bankchg' ? 'Bank charges' : t.m === 'discr' ? 'Discount received' : esc((F.acct(t.acc) || {}).name || t.acc || 'Cash')) + (ts.length > 1 ? ' ' + F.m(t.amt) : '')).join(short ? ' + ' : '; '); };

  document.head.insertAdjacentHTML('beforeend', `<style id="tdx">.tdbox{border:1px solid var(--bd);border-radius:10px;padding:8px 10px;margin:8px 0;background:var(--s2)}.tdh{display:flex;gap:10px;align-items:baseline;margin-bottom:6px}.tdt{background:var(--s)}.tdt td{vertical-align:top}.tdmid{display:flex;gap:6px;flex-wrap:wrap}.tdf{display:flex;flex-direction:column;gap:2px;min-width:120px;flex:1}.tdf small{font-size:10.5px;color:var(--mu)}.tdbox .pa{display:flex;gap:6px;align-items:center;flex-wrap:wrap}</style>`);
})(window.F);
