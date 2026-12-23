/* ============================================================================
   POSTING PREVIEW — "what will happen" before anything is saved.
   Every action that posts to the ledger or moves stock is built first, shown
   here, and saved only when you press Confirm. Shows:
     · documents created / changed        · special summaries (production, release)
     · every journal line (Dr / Cr)        · balances before → after (accounts, parties, staff, jobs)
     · stock before → movement → after with the moving-average cost before → after
     · warnings: below cost, price jumps, back-dated stock, negative cash, re-order level
   Turn it off per device in My account (not recommended).
   ============================================================================ */
(F => {
  F.previewOn = () => localStorage.getItem('ferp_preview') !== '0';
  const DOCS = c => !/^(acc_journal|inv_moves|sys_|prd_alloc)/.test(c);
  const nat = (a, d) => { const ac = F.acct(a); return !ac || F.debitNature(ac) ? d : -d; };
  const pv = () => { let e = F.$('pv'); if (!e) { e = document.createElement('div'); e.id = 'pv'; e.className = 'mw pvw'; document.body.appendChild(e); } return e; };

  F.buildPreview = t => {
    const ops = t.ops.filter(o => !o.del), jes = ops.filter(o => o.col === 'acc_journal' && !F.get('acc_journal', o.rec.id)).map(o => o.rec), mv = ops.filter(o => o.col === 'inv_moves' && !F.get('inv_moves', o.rec.id)).map(o => o.rec);
    const warns = t.warns.slice(), parts = [];
    /* documents */
    const docs = ops.filter(o => DOCS(o.col) && !['mst_items'].includes(o.col) || (o.col === 'mst_items' && !F.get('mst_items', o.rec.id))).map(o => { const old = F.get(o.col, o.rec.id); return `<li>${old ? (o.rec.status === 'cancelled' && old.status !== 'cancelled' ? '✖ Cancel' : '✎ Update') : '✚ New'} <b>${F.esc(F.COLS[o.col] || o.col)}</b> ${F.esc(o.rec.no || o.rec.name || '')}${o.rec.total ? ' · ' + F.rs(o.rec.total) : o.rec.value ? ' · ' + F.rs(o.rec.value) : o.rec.amount ? ' · ' + F.rs(o.rec.amount) : ''}</li>`; });
    if (docs.length) parts.push(`<h3>Documents</h3><ul class="pvl">${docs.join('')}</ul>`);
    if (t.notes.length) parts.push(t.notes.join(''));
    /* journal */
    if (jes.length) parts.push('<h3>Journal entries</h3>' + jes.map(j => { const tag = l => [l.p && F.pname(l.p), l.e && F.ename(l.e), l.j && F.jno(l.j), l.it && ((F.item(l.it) || {}).code), l.memo].filter(Boolean).join(' · '); return `<div class="pvje"><div><b>${j.no}</b> · ${F.fd(j.date)} · ${F.esc(F.SRC ? (F.SRC[j.src.t] || j.src.t) : j.src.t)} — ${F.esc(j.narr)}</div><table><tr><th>Account</th><th>Details</th><th class="r">Debit</th><th class="r">Credit</th></tr>${j.lines.map(l => `<tr><td>${l.a} ${F.esc((F.acct(l.a) || {}).name || '')}</td><td class="sm">${F.esc(tag(l))}</td><td class="r">${l.dr ? F.m(l.dr) : ''}</td><td class="r">${l.cr ? F.m(l.cr) : ''}</td></tr>`).join('')}<tr class="sub"><td colspan="2">${F.sum(j.lines, l => l.dr) === F.sum(j.lines, l => l.cr) ? '✓ Balanced' : '✗ Not balanced'}</td><td class="r">${F.m(F.sum(j.lines, l => l.dr))}</td><td class="r">${F.m(F.sum(j.lines, l => l.cr))}</td></tr></table></div>`; }).join(''));
    /* balances before -> after */
    if (jes.length) {
      const da = {}, dp = {}, de = {}, dj = {};
      jes.forEach(j => j.lines.forEach(l => { const d = l.dr - l.cr; da[l.a] = (da[l.a] || 0) + d; if (l.p && ['1200', '2400', '2000', '1260'].includes(l.a)) dp[l.p] = (dp[l.p] || 0) + d * (['2000', '1260'].includes(l.a) ? -1 : 1); if (l.e && ['1250', '1255', '2200', '2210'].includes(l.a)) { const x = de[l.e] || (de[l.e] = {}); x[l.a] = (x[l.a] || 0) + d; } if (l.j && l.a === '1310') dj[l.j] = (dj[l.j] || 0) + d; }));
      const rows = Object.keys(da).filter(a => da[a]).sort().map(a => { const b = F.bal(a), af = b + nat(a, da[a]); if ((F.acct(a) || {}).kind && af < 0) warns.push('⚠ ' + F.acct(a).name + ' will go below zero (' + F.m(af) + ')'); return `<tr><td>${a} ${F.esc((F.acct(a) || {}).name || '')}</td><td class="r">${F.m(b)}</td><td class="r ${nat(a, da[a]) < 0 ? 'bad' : 'good'}">${nat(a, da[a]) > 0 ? '+' : ''}${F.m(nat(a, da[a]))}</td><td class="r"><b>${F.m(af)}</b></td></tr>`; });
      Object.keys(dp).forEach(p => { const pr = F.party(p) || {}, sup = pr.type === 'supplier', b = sup ? F.suppBal(p) : F.custBal(p), af = b + dp[p]; rows.push(`<tr><td>👤 ${F.esc(pr.name)} <small class="muted">${sup ? 'we owe' : 'owes us'}</small></td><td class="r">${F.m(b)}</td><td class="r">${(af - b) > 0 ? '+' : ''}${F.m(af - b)}</td><td class="r"><b>${F.m(af)}</b></td></tr>`); if (!sup && pr.creditLimit && af > pr.creditLimit) warns.push('⚠ ' + pr.name + ' will be over the credit limit ' + F.m(pr.creditLimit)); });
      Object.keys(de).forEach(e => Object.keys(de[e]).forEach(a => { const b = F.drBal({ e, a }), af = b + de[e][a], lb = { '1250': 'advance', '1255': 'staff loan', '2200': 'pay owed', '2210': 'piece work owed' }[a], sg = a.startsWith('2') ? -1 : 1; rows.push(`<tr><td>👷 ${F.esc(F.ename(e))} <small class="muted">${lb}</small></td><td class="r">${F.m(sg * b)}</td><td class="r">${sg * (af - b) > 0 ? '+' : ''}${F.m(sg * (af - b))}</td><td class="r"><b>${F.m(sg * af)}</b></td></tr>`); }));
      Object.keys(dj).forEach(j => { const b = F.wipBal(j); rows.push(`<tr><td>🏭 ${F.esc(F.jno(j))} <small class="muted">work in progress</small></td><td class="r">${F.m(b)}</td><td class="r">${dj[j] > 0 ? '+' : ''}${F.m(dj[j])}</td><td class="r"><b>${F.m(b + dj[j])}</b></td></tr>`); });
      parts.push(`<h3>Balances before → after</h3><table><tr><th>Ledger</th><th class="r">Now</th><th class="r">Change</th><th class="r">After</th></tr>${rows.join('')}</table>`);
    }
    /* stock + moving average */
    if (mv.length) {
      const by = F.by(mv, m => F.key(m.item, m.variant));
      const rows = Object.keys(by).map(k => {
        const [i, v] = k.split('|'), b = F.stock(i, v), q = F.q3(F.sum(by[k], m => m.qty)), val = F.sum(by[k], m => m.value), aq = F.q3(b.qty + q), av = b.value + val, it = F.item(i) || {};
        const avgB = b.qty > 0 ? Math.round(b.value / b.qty) : 0, avgA = aq > 0 ? Math.round(av / aq) : 0;
        if (aq < -1e-9) warns.push('⚠ ' + F.skuLabel(i, v) + ' stock would go negative');
        const last = F.rows('inv_moves').filter(m => m.item === i && (m.variant || '') === (v || '')).reduce((x, m) => m.date > x ? m.date : x, '');
        if (last && by[k].some(m => m.date < last)) warns.push('ℹ ' + F.skuLabel(i, v) + ': this movement is dated before the latest existing movement (' + F.fd(last) + '). Later issues keep the average they were valued at.');
        const ins = by[k].filter(m => m.qty > 0 && ['GRN', 'purchase'].includes(m.type)); if (ins.length && it.buyPrice) { const r = Math.round(F.sum(ins, m => m.value) / F.sum(ins, m => m.qty)); if (Math.abs(r - it.buyPrice) / it.buyPrice > .15) warns.push(`ℹ ${it.code}: purchase rate ${F.m(r)} is ${r > it.buyPrice ? 'higher' : 'lower'} than the last price ${F.m(it.buyPrice)} (${F.pct(r - it.buyPrice, it.buyPrice)})`); }
        if (it.min && aq <= it.min && b.qty > it.min) warns.push('ℹ ' + it.code + ' will be at or below its re-order level (' + it.min + ')');
        return `<tr><td>${F.esc(F.skuLabel(i, v))}</td><td class="r">${F.qf(b.qty)}</td><td class="r">${F.m(avgB)}</td><td class="r ${q < 0 ? 'bad' : 'good'}">${q > 0 ? '+' : ''}${F.qf(q)}${q === 0 ? ' <small>(value only)</small>' : ''}</td><td class="r">${val > 0 ? '+' : ''}${F.m(val)}</td><td class="r"><b>${F.qf(aq)}</b></td><td class="r"><b>${F.m(av)}</b></td><td class="r ${avgB && avgA !== avgB ? 'chg' : ''}">${F.m(avgA)}${avgB && avgA !== avgB ? ` <small>(${avgA > avgB ? '+' : ''}${F.m(avgA - avgB)})</small>` : ''}</td></tr>`;
      });
      parts.push(`<h3>Stock & moving-average cost</h3><table><tr><th>Item</th><th class="r">Qty now</th><th class="r">Avg now</th><th class="r">Qty change</th><th class="r">Value change</th><th class="r">Qty after</th><th class="r">Value after</th><th class="r">Avg after</th></tr>${rows.join('')}</table><p class="muted sm">Moving weighted average: every purchase re-averages the cost; every issue or sale takes value at the average of that moment.</p>`);
    }
    /* selling below cost */
    ops.filter(o => o.col === 'sal_invoices' && !F.get('sal_invoices', o.rec.id)).forEach(o => (o.rec.lines || []).forEach(l => { const c = l.cost != null ? Math.round(l.cost / (l.qty || 1)) : F.avgCost(l.item, l.variant); if (c && l.amount / l.qty < c) warns.push('⚠ ' + F.skuLabel(l.item, l.variant) + ' is sold below cost (' + F.m(Math.round(l.amount / l.qty)) + ' vs cost ' + F.m(c) + ')'); }));
    return (warns.length ? `<div class="note w">${[...new Set(warns)].join('<br>')}</div>` : '<div class="note g">✓ No warnings.</div>') + parts.join('');
  };

  const show = t => new Promise(res => {
    const e = pv();
    e.innerHTML = `<div class="m xl"><div class="mh"><b>Check before posting</b><button class="x" data-pv="0">✕</button></div><div class="mb">${F.buildPreview(t)}</div><div class="mf"><label class="sm muted" style="margin-right:auto"><input type="checkbox" id="pv_off"> Don't show this again on this device</label><button class="btn" data-pv="0">← Back to edit</button><button class="btn p" data-pv="1" id="pv_ok">Confirm & post</button></div></div>`;
    e.classList.add('o'); setTimeout(() => F.$('pv_ok') && F.$('pv_ok').focus(), 30);
    const done = ok => { if (F.chk('pv_off')) localStorage.setItem('ferp_preview', '0'); e.classList.remove('o'); e.innerHTML = ''; document.removeEventListener('keydown', key, true); res(ok); };
    const key = ev => { if (ev.key === 'Escape') { ev.stopPropagation(); ev.preventDefault(); done(false); } if (ev.key === 'Enter' && (ev.ctrlKey || ev.metaKey)) { ev.stopPropagation(); ev.preventDefault(); done(true); } };
    document.addEventListener('keydown', key, true);
    e.onclick = ev => { const b = ev.target.closest('[data-pv]'); if (b) done(b.dataset.pv === '1'); };
  });

  F.run = async (label, fn, okMsg) => F.once(label, async () => {
    try {
      const t = F.tx(); const out = await fn(t); (F.hooks.txEnd || []).forEach(h => h(t));
      const posts = t.ops.some(o => (o.col === 'acc_journal' || o.col === 'inv_moves') && !o.del);
      if (posts && F.previewOn() && !F.S._noPreview) { if (!(await show(t))) { F.toast('Nothing was saved — you can keep editing'); return false; } }
      await t.commit(); if (okMsg !== false) F.toast(okMsg || 'Saved', 'ok'); return out || true;
    } catch (e) { console.error(e); F.toast(e.message || String(e), 'err'); return false; }
  });
})(window.F);
