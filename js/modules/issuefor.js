/* ============================================================================
   ISSUE MATERIALS FOR THE ARTICLES THAT NEED THEM (v3.29.17)
   · "Issue for": all articles still short (default) or one article / colour.
   · Fill buttons use what each article still needs (its BOM less what was issued
     for it), and "only what is in stock" issues what is there — the rest stays
     "still to issue" on each article and is shown before posting.
   · On posting, each material is charged to the articles it is issued for, by
     what they still need; anything over their need stays shared by BOM.
     Before, an issue from the job was shared over ALL articles by BOM, so new
     articles got only a part and the rest went to articles that already had it.
   ============================================================================ */
(F => {
  const esc = F.esc, q3 = v => Math.round(v * 1000) / 1000;
  /* what each article (colour key) still needs of each material item — { artKey: { matItem: {left, vars:{v:q}, need} } } */
  F.issLeftByArt = jid => { const j = F.job(jid); if (!j || !F.jobMatState) return {}; const S = F.jobMatState(jid), out = {};
    [...new Set((j.lines || []).map(l => F.key(l.item, l.variant || '')))].forEach(k => { S.detail(k).forEach(d => { if (d.misc || d.allow || !(d.left > 1e-9)) return; (out[k] = out[k] || {})[d.item] = { left: d.left, need: d.need, whole: !!d.whole, vars: d.vars || {} }; }); });
    return out; };
  /* the material variants a BOM uses for an article — to fill the grid by material item + variant */
  const matVars = (jid, artKey, matItem) => { const [item, variant] = artKey.split('|'), j = F.job(jid), packs = F.sum((j.lines || []).filter(l => F.key(l.item, l.variant || '') === artKey), l => l.packs || 0), m = {};
    (F.bomNeed([{ item, variant: variant || '', packs }]) || []).filter(n => n.item === matItem && !n.allow).forEach(n => { m[n.variant || ''] = (m[n.variant || ''] || 0) + (n.qty || 0); }); return m; };
  const stockOn = (it, v, d) => F.sum(F.rows('inv_moves').filter(x => x.item === it && (x.variant || '') === (v || '') && x.date <= d), x => x.qty || 0);
  const forKeys = (jid, L) => { const f = F.val('is_for') || ''; return f ? [f] : Object.keys(L); };
  const fillRows = (jid, inStockOnly) => { const L = F.issLeftByArt(jid), keys = forKeys(jid, L), want = {}, date = F.val('is_d') || F.today();
    keys.forEach(k => Object.entries(L[k] || {}).forEach(([mi, x]) => { const mv = Object.keys(x.vars || {}).length ? x.vars : matVars(jid, k, mi), vs = Object.keys(mv);
      /* whole units (soles, pairs, pieces): split the balance in whole numbers — never 23.333 soles (v3.29.18) */
      const parts = x.whole ? F.split(Math.round(x.left), vs.map(v => Math.round(mv[v] * 1000))) : vs.map(v => x.left * mv[v] / (F.sum(Object.values(mv), q => q) || 1));
      vs.forEach((v, n) => { const sk = F.key(mi, v); want[sk] = (want[sk] || 0) + parts[n]; }); }));
    const wholeOf = mi => { const it = F.item(mi) || {}; return /^(pr|prs|pair|pairs|pc|pcs|piece|pieces|nos|no|each|set|sets|unit|units)$/i.test(String(it.unit || '').trim()); };
    const rows = [], short = [];
    Object.entries(want).forEach(([sk, q]) => { const [mi, v] = sk.split('|'), have = Math.max(0, Math.min(stockOn(mi, v, date), F.stock(mi, v).qty || 0)), w = wholeOf(mi), qq = w ? Math.round(q) : q3(q), take = inStockOnly ? (w ? Math.min(qq, Math.floor(have + 1e-9)) : q3(Math.min(qq, have))) : qq;
      if (take > 0) rows.push({ sku: sk, qty: take }); if (qq - (inStockOnly ? take : Math.min(qq, have)) > 0.0005) short.push(`${esc(F.skuLabel(mi, v))}: needs ${F.qf(qq)}, ${inStockOnly ? 'issuing ' + F.qf(take) : 'in stock ' + F.qf(q3(have))} → <b>${F.qf(q3(qq - (inStockOnly ? take : Math.min(qq, have))))} stays to issue</b>`); });
    F.G.is.rows = rows; F.gridRedraw('is');
    const box = F.$('is_short'); if (box) box.innerHTML = short.length ? `<div class="note warn"><b>Not enough in stock — the rest stays "still to issue" on each article:</b><br>${short.join('<br>')}<br><small>Buy them (GRN), then issue again — finished pairs of an article are allowed only up to what its materials cover.</small></div>` : (rows.length ? '<div class="note ok">Everything still needed is in stock.</div>' : '<div class="note">Nothing still to issue for this choice.</div>'); };

  const isn0 = F.act.issNew;
  F.act.issNew = function (id) { const r = isn0.apply(this, arguments); setTimeout(() => { const bar = F.$('mw') && F.$('mw').querySelector('.pbar'); if (!bar || !F.job(id) || F.$('is_for')) return;
      const L = F.issLeftByArt(id), opts = Object.keys(L).map(k => { const [it, v] = k.split('|'); return [k, F.skuLabel(it, v) + ' — ' + Object.keys(L[k]).length + ' materials still to issue']; });
      bar.innerHTML = `${F.fld('Issue for', `<select id="is_for"><option value="">All articles still short (${opts.length})</option>${opts.map(o => `<option value="${esc(o[0])}">${esc(o[1])}</option>`).join('')}</select>`)}
        <button class="btn sm" data-act="issFillAll" data-id="${id}">Fill what they still need</button><button class="btn sm p" data-act="issFillStock" data-id="${id}">Fill — only what is in stock</button><div id="is_short" style="flex-basis:100%"></div>`; }, 30); return r; };
  F.act.issFillAll = id => fillRows(id, false);
  F.act.issFillStock = id => fillRows(id, true);
  F.act.issBom = function () { const id = (F.$('mw') && F.$('mw').querySelector('[data-act="issSave"]') || {}).dataset; if (id && id.id) return fillRows(id.id, false); };

  /* posting: charge each material to the articles it is issued for */
  const iss0 = F.act.issSave;
  F.act.issSave = function (id) { const kind = F.val('is_k'), manual = F.S._issTag && !F.S._issTag.auto && F.S._issTag.job === id;
    if (kind === 'issue' && !manual && F.G.is) { const L = F.issLeftByArt(id), f = F.val('is_for') || '', keys = f ? [f] : Object.keys(L), tags = {};
      F.G.is.rows.filter(r => r.sku && r.qty > 0).forEach(r => { const [mi] = r.sku.split('|'); if (tags[mi]) return; const qty = F.sum(F.G.is.rows.filter(x => x.sku && x.sku.split('|')[0] === mi), x => +x.qty || 0);
        let t = keys.map(k => ({ key: k, w: Math.round(((L[k] || {})[mi] || {}).left * 1000 || 0) })).filter(x => x.w > 0);
        if (f && !t.length) t = [{ key: f, w: Math.round(qty * 1000) }];
        const sw = F.sum(t, x => x.w); if (t.length && qty * 1000 - sw > 0.5) t.push({ key: null, w: Math.round(qty * 1000 - sw) });   /* over their need: stays shared */
        if (t.length) tags[mi] = t; });
      F.S._issTag = Object.keys(tags).length ? { job: id, tags, auto: true } : null; }
    const r = iss0.apply(this, arguments); Promise.resolve(r).then(() => { if (F.S._issTag && F.S._issTag.auto) F.S._issTag = null; }); return r; };
})(window.F);
