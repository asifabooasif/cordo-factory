/* ============================================================================
   LIVE CHECK — "what will happen" while you type, on every entry screen
   ---------------------------------------------------------------------------
   A panel docks to the right of every entry window (sales invoice, quotation,
   delivery note, sales return, receipt, purchase order, GRN, supplier bill,
   supplier payment, purchase return, payment / receipt / transfer voucher,
   journal, stock adjustment, advances, daily production, goods release,
   material issue, petty-cash count…). While you type it shows:
     · Ready / not ready — and exactly what is still missing
     · Summary of the document: lines, packs & pairs, totals, cost, profit
       and margin for sales, price changes for purchases
     · The customer / supplier: balance now → after, credit limit & days,
       overdue documents, last documents and last payment
     · Every journal line, balances before → after, stock before → after
       with the moving-average cost, and all warnings
   How: the screen's own Save is run in a "dry run" — it builds exactly the
   entries Save would post, nothing is written (database commit is blocked).
   So the panel can never disagree with what Save really does.
   ============================================================================ */
(F => {
  const esc = F.esc, LS = 'ferp_lip';
  const SAVE = { invSave: 'Sales invoice', qtSave: 'Quotation', dnSave: 'Delivery note', srSave: 'Sales return', rcSave: 'Customer receipt', poSave: 'Purchase order', grnSave: 'Goods received', billSave: 'Supplier bill', paySave: 'Supplier payment', prSave: 'Purchase return', vSave: 'Voucher', mjSave: 'Journal entry', adjSave: 'Stock adjustment', advSave: 'Advance / loan', logSave: 'Daily production', relSave: 'Goods release', issSave: 'Material issue', cbkSave: 'Cheque book', pcCountSave: 'Petty cash count', fxPayGo: 'Fixed cost payment', fxBookGo: 'Fixed cost booking' };
  const on = () => localStorage.getItem(LS) !== '0';

  /* ---------------- dry run of the real save ---------------- */
  /* a real click that lands while a dry run is in progress waits for it to finish, then runs normally */
  let dryP = Promise.resolve(), stopL = [];
  document.addEventListener('click', ev => { if (!F.S._dryRun) return; const el = ev.target.closest('[data-act],[data-on],[data-pv]'); if (!el) return; ev.stopImmediatePropagation(); ev.preventDefault(); dryP.then(() => setTimeout(() => el.click(), 0)); }, true);
  F.dryRun = (act, id, el) => (dryP = dryRun(act, id, el));
  const dryRun = async (act, id, el) => {
    const keep = {}, stub = (k, v) => { keep[k] = F[k]; F[k] = v; };
    let cap = null, err = null; const dbc = F.db.commit;
    stub('run', async (label, fn) => { const t = F.tx(); try { await fn(t); (F.hooks.txEnd || []).forEach(h => h(t)); cap = t; } catch (e) { err = e; } return false; });
    stub('toast', (m, ty) => { if (ty === 'err' && !err) err = new Error(m); });
    ['modal', 'close', 'render', 'renderNav', 'print', 'printLabels'].forEach(k => stub(k, () => { }));
    stub('ask', () => true);
    const wo = window.open; window.open = () => null;
    F.db.commit = () => { throw new Error('dry run'); };
    F.S._dryRun = true;
    try { await F.act[act](id, el, { preventDefault() { }, stopPropagation() { } }); } catch (e) { err = err || e; }
    finally { Object.keys(keep).forEach(k => F[k] = keep[k]); F.db.commit = dbc; window.open = wo; F.S._dryRun = false; }
    return { t: cap, err };
  };

  /* ---------------- party snapshot ---------------- */
  const partyCard = (pid, after) => {
    const p = F.party(pid); if (!p) return '';
    const sup = p.type === 'supplier', bal = sup ? F.suppBal(pid) : F.custBal(pid), td = F.today();
    const col = sup ? 'pur_bills' : 'sal_invoices', kind = sup ? 'bill' : 'inv';
    const docs = F.live(col).filter(d => d.party === pid).sort((a, b) => b.date.localeCompare(a.date));
    const open = docs.map(d => ({ d, due: d.total - F.docPaid(kind, d.id) })).filter(x => x.due > 0);
    const od = open.filter(x => F.docDueDate(x.d) < td), odAmt = F.sum(od, x => x.due), oldest = od.length ? od.map(x => F.docDueDate(x.d)).sort()[0] : '';
    const pays = F.live(sup ? 'pur_payments' : 'sal_receipts').filter(r => r.party === pid).sort((a, b) => b.date.localeCompare(a.date))[0];
    const lim = p.creditLimit || 0, aft = after == null ? bal : after, over = !sup && lim && aft > lim;
    const daysOld = oldest ? Math.round((new Date(td) - new Date(oldest)) / 864e5) : 0;
    return `<div class="lic"><div class="lih">👤 <b>${esc(p.name)}</b> <small class="muted">${sup ? 'supplier' : 'customer'}${p.phone ? ' · ' + esc(p.phone) : ''}</small></div>
      <div class="lig"><div><small>${bal < 0 ? (sup ? 'Paid to them in advance' : 'Advance with us') : (sup ? 'We owe now' : 'Owes us now')}</small><b>${F.m(Math.abs(bal))}</b></div>${after != null && after !== bal ? `<div><small>${after < 0 ? (sup ? 'Advance after this' : 'Advance after this') : 'Owes after this'.replace('Owes', sup ? 'We owe' : 'Owes')}</small><b class="${over ? 'bad' : ''}">${F.m(Math.abs(after))}</b></div>` : ''}<div><small>Credit</small><b>${p.creditDays ? p.creditDays + ' days' : '—'}${lim ? ' · ' + F.m(lim) : ''}</b></div></div>
      ${over ? `<div class="note w sm">⚠ Goes over the credit limit by ${F.m(aft - lim)}.</div>` : ''}
      ${od.length ? `<div class="note w sm">⏰ ${od.length} overdue ${sup ? 'bill' : 'invoice'}${od.length > 1 ? 's' : ''}: ${F.m(odAmt)} — oldest due ${F.fd(oldest)} (${daysOld} days).</div>` : open.length ? `<div class="sm good">✓ Nothing overdue (${open.length} open, ${F.m(F.sum(open, x => x.due))}).</div>` : '<div class="sm muted">No open documents.</div>'}
      <div class="sm muted" style="margin-top:4px">${pays ? `Last ${sup ? 'payment' : 'receipt'}: ${F.fd(pays.date)} · ${F.m(pays.amount || pays.total || 0)}` : `No ${sup ? 'payments' : 'receipts'} yet`}${docs[0] ? ` · Last ${sup ? 'bill' : 'invoice'}: ${F.fd(docs[0].date)} · ${F.m(docs[0].total)}` : ''}</div></div>`;
  };

  /* ---------------- document summary ---------------- */
  const SKIP = c => /^(acc_journal|inv_moves|sys_|prd_alloc|prd_absorb|mst_)/.test(c);
  const qtyLine = lines => { let packs = 0, pairs = 0; (lines || []).forEach(l => { const it = F.item(l.item) || {}; const q = +l.qty || 0; if (it.cat === F.FG) { packs += q; pairs += q * (it.pack || 1); } }); const other = (lines || []).filter(l => (F.item(l.item) || {}).cat !== F.FG && l.item), oq = F.sum(other, l => +l.qty || 0); return [packs ? `${F.qf(packs)} packs · ${F.qf(pairs)} pairs` : '', other.length ? `${F.qf(oq)} units of ${new Set(other.map(l => l.item)).size} item(s)` : ''].filter(Boolean).join(' + '); };
  const summary = (t, title) => {
    const op = t.ops.find(o => !o.del && !SKIP(o.col) && !F.get(o.col, o.rec.id)) || t.ops.find(o => !o.del && !SKIP(o.col)); if (!op) return '';
    const d = op.rec, c = op.col, lines = d.lines || [], k = [];
    const row = (l, v, cls) => k.push(`<div><small>${l}</small><b class="${cls || ''}">${v}</b></div>`);
    if (d.no) row('Number', esc(d.no)); if (d.date) row('Date', F.fd(d.date)); if (d.due && d.due !== d.date) row('Due', F.fd(d.due));
    if (lines.length) row('Lines', lines.length); const ql = qtyLine(lines); if (ql) row('Quantity', ql);
    if (d.gross != null && d.disc) row('Discount', F.m(d.disc)); if (d.vat) row('Tax', F.m(d.vat));
    const tot = d.total != null ? d.total : d.amount != null ? d.amount : null; if (tot != null) row('Total', F.rs(tot));
    let extra = '';
    if (c === 'sal_invoices' || c === 'sal_quotes') {
      const cost = d.cost || F.sum(lines, l => l.cost != null ? l.cost : (F.avgCost ? F.avgCost(l.item, l.variant) * (+l.qty || 0) : 0)), net = d.net != null ? d.net : (tot || 0) - (d.vat || 0), gp = net - cost, mg = net ? gp / net * 100 : 0;
      if (cost) { row('Cost of goods', F.m(cost)); row('Gross profit', F.m(gp), gp < 0 ? 'bad' : 'good'); row('Margin', mg.toFixed(1) + '%', mg < 10 ? 'bad' : mg < 20 ? 'warnc' : 'good'); }
      const low = lines.map(l => { const lc = l.cost != null ? l.cost / (l.qty || 1) : F.avgCost(l.item, l.variant), lp = (l.amount || 0) / (l.qty || 1); return { l, lc, lp, m: lp ? (lp - lc) / lp * 100 : 0 }; }).filter(x => x.lc && x.m < 10);
      if (low.length) extra += `<div class="note w sm">Low margin: ${low.slice(0, 5).map(x => `${esc(F.skuLabel(x.l.item, x.l.variant))} ${x.m.toFixed(0)}%`).join(', ')}</div>`;
    }
    if (c === 'pur_bills' || c === 'pur_grns' || c === 'pur_orders') {
      const ch = lines.map(l => { const it = F.item(l.item) || {}, r = l.qty ? Math.round((l.amount || 0) / l.qty) : (l.rate || 0); return { it, r }; }).filter(x => x.it.buyPrice && x.r && Math.abs(x.r - x.it.buyPrice) / x.it.buyPrice > .05);
      if (ch.length) extra += `<div class="note w sm">Price changes vs last purchase: ${ch.slice(0, 6).map(x => `${esc(x.it.code)} ${F.m(x.r)} (was ${F.m(x.it.buyPrice)}, ${x.r > x.it.buyPrice ? '▲' : '▼'}${Math.abs((x.r - x.it.buyPrice) / x.it.buyPrice * 100).toFixed(0)}%)`).join(', ')}</div>`;
    }
    if (d.alloc && d.alloc.length) { const al = F.sum(d.alloc, a => a.amt); row('Set against documents', F.m(al)); if (tot && tot - al > 0) row('On account (advance)', F.m(tot - al), 'warnc'); }
    return `<div class="lic"><div class="lih">📄 <b>${esc(title)}</b> <small class="muted">${esc(F.COLS[c] || c)}</small></div><div class="lig">${k.join('')}</div>${extra}</div>`;
  };
  const partyAfter = (t, pid) => { let d = 0; const p = F.party(pid) || {}, sup = p.type === 'supplier'; t.ops.filter(o => o.col === 'acc_journal' && !o.del && !F.get('acc_journal', o.rec.id)).forEach(o => o.rec.lines.forEach(l => { if (l.p === pid && ['1200', '2400', '2000', '1260'].includes(l.a)) d += (l.dr - l.cr) * (sup ? -1 : 1); })); return (sup ? F.suppBal(pid) : F.custBal(pid)) + d; };
  const findParty = (t) => { if (t) { const op = t.ops.find(o => !o.del && !SKIP(o.col) && o.rec.party); if (op) return op.rec.party; } const v = F.$$('#mw input').map(i => i.dataset.value || i.value).find(x => x && F.party(x)); return v || ''; };
  const sections = html => { const parts = html.split(/(?=<h3>)/); return parts.map(p => { const m = p.match(/^<h3>([^<]*)<\/h3>/); return m ? `<details ${/Journal|Stock|Balances/.test(m[1]) ? 'open' : ''}><summary>${m[1]}</summary>${p.slice(m[0].length)}</details>` : p; }).join(''); };

  /* ---------------- panel ---------------- */
  const panel = () => { let e = F.$('lip'); if (!e) { e = document.createElement('div'); e.id = 'lip'; document.body.appendChild(e); e.addEventListener('click', ev => { const b = ev.target.closest('[data-lip]'); if (!b) return; localStorage.setItem(LS, b.dataset.lip); sig = ''; tick(); }); } return e; };
  let sig = '', busy = false, cur = null;
  const saveBtn = () => { const mw = F.$('mw'); if (!mw || !mw.classList.contains('o')) return null; return [...mw.querySelectorAll('.mf [data-act]')].reverse().find(b => SAVE[b.dataset.act]) || null; };
  const signature = () => { const mw = F.$('mw'); const v = [...mw.querySelectorAll('input,select,textarea')].map(i => i.type === 'checkbox' || i.type === 'radio' ? i.checked : i.value + '~' + (i.dataset.value || '')).join('\u0001'); const g = Object.keys(F.G || {}).filter(k => mw.querySelector('#g_' + k)).map(k => JSON.stringify(F.G[k].rows)).join('|'); return v + '#' + g; };
  const render = async (b) => {
    const e = panel(), act = b.dataset.act, title = SAVE[act] + (act === 'vSave' && b.dataset.id ? ' — ' + b.dataset.id : '');
    if (!on()) { e.innerHTML = `<button class="lipt" data-lip="1" title="Show live check">◂ Live check</button>`; e.className = 'min'; document.body.classList.remove('lipon'); return; }
    document.body.classList.add('lipon'); e.className = 'o';
    const { t, err } = await F.dryRun(act, b.dataset.id, b);
    const pid = findParty(t);
    let h = `<div class="liph"><b>🔎 Live check</b><small class="muted">${esc(title)}</small><button class="x" data-lip="0" title="Hide">✕</button></div><div class="lipb">`;
    if (err && !t) h += `<div class="note sm" style="background:var(--s2)">✏️ <b>Not ready yet:</b> ${esc(err.message || String(err))}</div>`;
    else if (t && F.controlCheck && (() => { try { stopL = F.controlCheck(t.ops).filter(x => x[0] === 'block' || (x[0] === 'owner' && !(F.isOwner && F.isOwner()))); } catch (e) { stopL = []; } return stopL.length; })()) h += `<div class="note e sm">⛔ <b>This can't be saved:</b><br>${stopL.map(x => esc(x[1])).join('<br>')}</div>`;
    else if (t) { const posts = t.ops.some(o => !o.del && (o.col === 'acc_journal' || o.col === 'inv_moves')); h += `<div class="note g sm">✓ <b>Ready to save.</b> ${posts ? 'This is exactly what will be posted.' : 'No accounting entries — the document is only recorded.'}</div>`; }
    if (pid) h += partyCard(pid, t ? partyAfter(t, pid) : null);
    if (t) { h += summary(t, SAVE[act]); try { h += `<div class="lipv">${sections(F.buildPreview(t))}</div>`; } catch (x) { } }
    else if (!pid) h += '<p class="muted sm">Fill in the entry — the totals, the effect on the accounts, balances and stock appear here as you type.</p>';
    e.innerHTML = h + '</div>';
  };
  const tick = async () => {
    if (busy || F.S._dryRun) return;
    const b = saveBtn();
    if (!b) { if (cur) { cur = null; sig = ''; const e = F.$('lip'); if (e) { e.className = ''; e.innerHTML = ''; } document.body.classList.remove('lipon'); } return; }
    const s = b.dataset.act + '|' + (b.dataset.id || '') + '|' + on() + '|' + signature() + '|' + (F.dver ? F.dver() : '');
    if (s === sig) return; sig = s; cur = b.dataset.act; busy = true;
    try { await render(b); } catch (e) { console.warn('live check', e); } finally { busy = false; }
  };
  setInterval(tick, 700);
  F.liveCheckNow = () => { sig = ''; return tick(); };

  document.head.insertAdjacentHTML('beforeend', `<style id="lipx">
    #lip{display:none}#lip.o{display:flex;flex-direction:column;position:fixed;top:0;right:0;bottom:0;width:420px;max-width:92vw;background:var(--s);border-left:1px solid var(--bd);box-shadow:-8px 0 30px rgba(0,0,0,.18);z-index:52}
    #lip.min{display:block;position:fixed;right:0;top:40%;z-index:52}.lipt{writing-mode:vertical-rl;transform:rotate(180deg);background:var(--ac);color:#fff;border:0;border-radius:0 8px 8px 0;padding:12px 6px;cursor:pointer;font:inherit;font-size:12px}
    body.lipon .mw{padding-right:432px}@media(max-width:1100px){body.lipon .mw{padding-right:12px}#lip.o{width:360px}}
    .liph{display:flex;align-items:center;gap:8px;padding:12px 14px;border-bottom:1px solid var(--bd)}.liph small{flex:1}.lipb{overflow:auto;padding:10px 12px;flex:1;font-size:12.5px}
    .lic{border:1px solid var(--bd);border-radius:10px;padding:9px 10px;margin:8px 0;background:var(--s)}.lih{margin-bottom:6px}.lig{display:grid;grid-template-columns:1fr 1fr;gap:6px 10px}.lig div{display:flex;flex-direction:column}.lig small{color:var(--mu);font-size:10.5px;text-transform:uppercase;letter-spacing:.3px}.lig b{font-size:13px}.warnc{color:var(--wa)}
    .lipv details{border:1px solid var(--bd);border-radius:10px;margin:8px 0;padding:4px 8px}.lipv summary{cursor:pointer;font-weight:600;padding:4px 0}.lipv table{font-size:11px;width:100%}.lipv td,.lipv th{padding:3px 4px!important}.lipv .pvje{overflow-x:auto}.lipv details>table,.lipv details>div{overflow-x:auto;display:block}.lipv .note{font-size:11.5px}.lipv ul{padding-left:16px;margin:4px 0}
  </style>`);
})(window.F);
