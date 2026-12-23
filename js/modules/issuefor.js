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
  /* what is really FREE on a date (v3.33.0): the lowest stock from that day on — stock that a later entry already used is not free,
     even if it was in the store that day. steps = the days on which more becomes free. */
  F.freeStock = (it, v) => { const by = {}; F.rows('inv_moves').forEach(x => { if (x.item === it && (x.variant || '') === (v || '') && x.qty) by[x.date] = (by[x.date] || 0) + x.qty; }); const ds = Object.keys(by).sort(); let b = 0; const bal = ds.map(d => { b += by[d]; return q3(b); }), min = bal.slice(); for (let i = min.length - 2; i >= 0; i--) min[i] = Math.min(min[i], min[i + 1]);
    const at = (A, d) => { let r = 0; ds.forEach((x, i) => { if (x <= d) r = A[i]; }); return r; }, before = d => { const i = ds.findIndex(x => x > d); return i < 0 ? 1e15 : min[i]; };
    const free = d => Math.max(0, q3(Math.min(at(bal, d), before(d)))), steps = from => { const out = []; let last = free(from); ds.filter(d => d > from).forEach(d => { const f = free(d); if (f > last + 1e-6) { out.push({ d, free: f }); last = f; } }); return out; };
    return { on: d => q3(at(bal, d)), free, steps }; };
  F.freeOn = (it, v, d) => F.freeStock(it, v).free(d);
  /* the job as a whole, per material item: BOM need and issued net (issues − returns) */
  const jobNet = jid => { const j = F.job(jid), need = {}, iss = {}, bySku = {}; (F.bomNeed(j.lines || []) || []).forEach(n => { if (!n.allow) need[n.item] = (need[n.item] || 0) + (n.qty || 0); });
    F.live('prd_issues').filter(i => i.job === jid).forEach(i => (i.lines || []).forEach(l => { const s = i.kind === 'return' ? -1 : 1, k = F.key(l.item, l.variant || ''); iss[l.item] = (iss[l.item] || 0) + s * l.qty; bySku[k] = (bySku[k] || 0) + s * l.qty; }));
    return { need, iss, bySku }; };
  F.jobNetMat = jobNet;
  const forKeys = (jid, L) => { const f = F.val('is_for') || ''; return f ? [f] : Object.keys(L); };
  const wantOf = jid => { const L = F.issLeftByArt(jid), keys = forKeys(jid, L), want = {};
    keys.forEach(k => Object.entries(L[k] || {}).forEach(([mi, x]) => { const mv = Object.keys(x.vars || {}).length ? x.vars : matVars(jid, k, mi), vs = Object.keys(mv);
      /* whole units (soles, pairs, pieces): split the balance in whole numbers — never 23.333 soles (v3.29.18) */
      const parts = x.whole ? F.split(Math.round(x.left), vs.map(v => Math.round(mv[v] * 1000))) : vs.map(v => x.left * mv[v] / (F.sum(Object.values(mv), q => q) || 1));
      vs.forEach((v, n) => { const sk = F.key(mi, v); want[sk] = (want[sk] || 0) + parts[n]; }); }));
    /* never more than the job as a whole is still short of (BOM for the job − issued to it, net) — no over-issue (v3.29.19) */
    const J = jobNet(jid); Object.keys(want).forEach(sk => { const [mi] = sk.split('|'), cap = Math.max(0, (J.need[mi] || 0) - (J.iss[mi] || 0)), tot = F.sum(Object.keys(want).filter(k => k.split('|')[0] === mi), k => want[k]); if (tot > cap + 1e-9 || (!F.val('is_for') && tot > 0 && cap - tot < Math.max(1, tot * 0.02))) want[sk] = cap > 0 ? want[sk] * cap / tot : 0; });   /* for all articles: exactly what the job is short of (colours rounded one by one lost a few pairs) */
    return want; };
  const wholeOf = mi => /^(pr|prs|pair|pairs|pc|pcs|piece|pieces|nos|no|each|set|sets|unit|units)$/i.test(String((F.item(mi) || {}).unit || '').trim());
  const fillRows = (jid, inStockOnly) => { const want = wantOf(jid), date = F.val('is_d') || F.today();
    const rows = [], short = [];
    Object.entries(want).forEach(([sk, q]) => { const [mi, v] = sk.split('|'), have = F.freeOn(mi, v, date), w = wholeOf(mi), qq = w ? Math.round(q) : q3(q), take = inStockOnly ? (w ? Math.min(qq, Math.floor(have + 1e-9)) : q3(Math.min(qq, have))) : qq;
      if (take > 0) rows.push({ sku: sk, qty: take }); if (qq - (inStockOnly ? take : Math.min(qq, have)) > 0.0005) short.push(`${esc(F.skuLabel(mi, v))}: needs ${F.qf(qq)}, ${inStockOnly ? 'issuing ' + F.qf(take) : 'in stock ' + F.qf(q3(have))} → <b>${F.qf(q3(qq - (inStockOnly ? take : Math.min(qq, have))))} stays to issue</b>`); });
    F.G.is.rows = rows; F.gridRedraw('is');
    const box = F.$('is_short'); if (box) box.innerHTML = (short.length ? `<div class="note warn"><b>${rows.length ? 'Not everything is free on ' + F.fd(date) : 'Nothing is free on ' + F.fd(date)}</b> — the list below shows when more is free. <button class="btn sm p" data-act="issByDate" data-id="${jid}">Issue each material on the day it is free</button></div>` : (rows.length ? '<div class="note ok">Everything still needed is free on ' + F.fd(date) + '.</div>' : '<div class="note">Nothing still to issue for this choice.</div>') + (F.reshareList(jid).length ? '<div class="note warn">Some articles got more of a material than their BOM while others are short — press <b>Move extra between articles</b> first, so nothing is issued twice.</div>' : '')) + matTable(jid); };

  /* every material of the job: BOM, issued, still needed, and what is free on the chosen date */
  const matTable = jid => { const J = jobNet(jid), date = F.val('is_d') || F.today(), need = [], ok = []; const skuOfItem = {}; (F.bomNeed(F.job(jid).lines || []) || []).forEach(n => { if (!n.allow) (skuOfItem[n.item] = skuOfItem[n.item] || new Set()).add(n.variant || ''); }); Object.keys(J.bySku).forEach(k => { const [mi, v] = k.split('|'); (skuOfItem[mi] = skuOfItem[mi] || new Set()).add(v); });
    Object.keys(Object.assign({}, J.need, J.iss)).forEach(mi => { const it = F.item(mi) || {}, n = q3(J.need[mi] || 0), i = q3(J.iss[mi] || 0), left = q3(n - i), S = [...(skuOfItem[mi] || [''])].map(v => F.freeStock(mi, v)), on = q3(F.sum(S, x => x.on(date))), fr = q3(F.sum(S, x => x.free(date))), tol = Math.max(0.002, n * 0.0005), st = S.length === 1 ? S[0].steps(date) : [], fin = st.length ? st[st.length - 1].free : fr, buy = Math.max(0, q3(left - Math.max(fin, fr)));
      const r = `<td>${esc(it.name || it.code)} <small class="muted">${esc(it.unit || '')}</small></td><td class="r">${F.qf(n)}</td><td class="r">${F.qf(i)}</td>`; if (left <= tol) ok.push(`<tr>${r}<td class="r">${left < -tol ? `<b class="bad">${F.qf(-left)} over</b>` : '✓'}</td></tr>`);
      else need.push(`<tr>${r}<td class="r"><b>${F.qf(left)}</b></td><td class="r">${F.qf(on)}</td><td class="r">${on > fr ? F.qf(q3(on - fr)) : ''}</td><td class="r"><b class="${fr >= left ? 'good' : fr > 0 ? '' : 'bad'}">${F.qf(fr)}</b></td><td>${st.filter((x, n2) => n2 === 0 || st[n2 - 1].free < left).slice(0, 3).map(x => `${F.qf(x.free)} from ${F.fd(x.d)}`).join('<br>')}${buy > tol ? `${st.length ? '<br>' : ''}<b class="bad">buy ${F.qf(buy)}</b>` : ''}</td></tr>`); });
    return (need.length ? `<div style="overflow-x:auto"><table class="tbl sm"><tr><th>Still to issue</th><th class="r">BOM</th><th class="r">Issued</th><th class="r">Needs</th><th class="r">In store ${F.fd(date).slice(0, 6)}</th><th class="r">Used later</th><th class="r">Free</th><th>More</th></tr>${need.join('')}</table></div>` : '') + (ok.length ? `<details style="margin-top:6px"><summary>${ok.length} materials fully issued ✓</summary><table class="tbl sm"><tr><th>Material</th><th class="r">BOM</th><th class="r">Issued</th><th></th></tr>${ok.join('')}</table></details>` : ''); };

  /* issue everything still needed, each part dated on the first day it is really free */
  F.issPlan = (jid, from, want) => { const j = F.job(jid), T = F.today(), start = from < j.date ? j.date : from, end = j.endDate && j.endDate < T ? j.endDate : T, G = {}, short = []; Object.entries(want).forEach(([sk, q]) => { const [mi, v] = sk.split('|'), w = wholeOf(mi), S = F.freeStock(mi, v); let need = w ? Math.round(q) : q3(q), took = 0; if (!(need > 0)) return;
      [start].concat(S.steps(start).map(x => x.d)).filter(d => d <= end && !F.locked(d)).forEach(d => { let x = Math.min(need - took, S.free(d) - took); x = w ? Math.floor(x + 1e-9) : q3(x); if (x > (w ? 0 : 0.0005)) { (G[d] = G[d] || []).push({ item: mi, variant: v, qty: x }); took = q3(took + x); } }); if (need - took > 0.0005) short.push({ item: mi, variant: v, qty: q3(need - took) }); });
    return { days: Object.keys(G).sort().map(d => ({ d, lines: G[d] })), short }; };
  F.txIssueDays = (t, jid, P, note, onlyKey) => { const L = F.issLeftByArt(jid), keys = onlyKey ? [onlyKey] : Object.keys(L), left = {}; keys.forEach(k => Object.entries(L[k] || {}).forEach(([mi, x]) => { (left[mi] = left[mi] || {})[k] = Math.round(x.left * 1000); })); const nos = [], keep = F.S._issTag;
    try { P.days.forEach(g => { const tags = {}, by = {}; g.lines.forEach(l => { by[l.item] = (by[l.item] || 0) + l.qty; }); Object.entries(by).forEach(([mi, q]) => { const Q = Math.round(q * 1000), ks = Object.keys(left[mi] || {}).filter(k => left[mi][k] > 0), sum = F.sum(ks, k => left[mi][k]), use = Math.min(Q, sum), tg = []; if (use > 0) (wholeOf(mi) ? F.split(Math.round(use / 1000), ks.map(k => left[mi][k])).map(x => x * 1000) : F.split(use, ks.map(k => left[mi][k]))).forEach((w, i) => { if (w > 0) { tg.push({ key: ks[i], w }); left[mi][ks[i]] -= w; } }); if (Q - use > 0.5) tg.push({ key: null, w: Q - use }); if (tg.length) tags[mi] = tg; });
        F.S._issTag = Object.keys(tags).length ? { job: jid, tags } : null; nos.push(F.txIssue(t, F.job(jid), g.d, g.lines, 'issue', note || '')); }); } finally { F.S._issTag = keep; } return nos; };
  F.act.issByDate = id => { const from = F.val('is_d') || F.job(id).date, f = F.val('is_for') || '', P = F.issPlan(id, from, wantOf(id)); if (!P.days.length) return F.toast('Nothing is free to issue from ' + F.fd(from) + ' — buy the materials first', 'err'); F.S._issPlan = { id, P, f }; const nm = l => esc((F.item(l.item) || {}).name || F.skuLabel(l.item, l.variant)) + ' <b>' + F.qf(l.qty) + '</b> ' + esc((F.item(l.item) || {}).unit || '');
    F.modal('Issue on the days it is free — ' + F.job(id).no, `<p class="muted sm">Each line is dated on the first day, from ${F.fd(from < F.job(id).date ? F.job(id).date : from)}, when the material was in the store and no later entry needed it. One issue note is made for each day.</p><table class="tbl"><tr><th>Date</th><th>Materials</th></tr>${P.days.map(g => `<tr><td>${F.fd(g.d)}</td><td>${g.lines.map(nm).join('<br>')}</td></tr>`).join('')}</table>${P.short.length ? `<div class="note w"><b>Still to buy:</b><br>${P.short.map(nm).join('<br>')}</div>` : '<div class="note ok">After this, everything on the BOM is issued.</div>'}`, `<button class="btn" data-act="issNew" data-id="${id}">Back</button><button class="btn p" data-act="issByDateGo" data-id="${id}">Post ${P.days.length} issue note${P.days.length > 1 ? 's' : ''}</button>`, 'lg'); };
  F.act.issByDateGo = id => { const X = F.S._issPlan; if (!X || X.id !== id) return; F.run('issd', t => F.txIssueDays(t, id, X.P, 'issued on the day it was free', X.f), 'Posted').then(ok => { if (ok) { F.S._issPlan = null; F.act.jobView(id); } }); };

  const isn0 = F.act.issNew;
  F.act.issNew = function (id) { const r = isn0.apply(this, arguments); setTimeout(() => { const bar = F.$('mw') && F.$('mw').querySelector('.pbar'); if (!bar || !F.job(id) || F.$('is_for')) return;
      const L = F.issLeftByArt(id), opts = Object.keys(L).map(k => { const [it, v] = k.split('|'); return [k, F.skuLabel(it, v) + ' — ' + Object.keys(L[k]).length + ' materials still to issue']; });
      bar.innerHTML = `${F.fld('Issue for', `<select id="is_for"><option value="">All articles still short (${opts.length})</option>${opts.map(o => `<option value="${esc(o[0])}">${esc(o[1])}</option>`).join('')}</select>`)}
        <button class="btn sm" data-act="issFillAll" data-id="${id}">Fill what they still need</button><button class="btn sm p" data-act="issFillStock" data-id="${id}">Fill — only what is free on this date</button><button class="btn sm" data-act="issReshare" data-id="${id}">Move extra between articles</button><button class="btn sm" data-act="issReturnExtra" data-id="${id}">Return what is over the BOM</button><div id="is_short" style="flex-basis:100%"></div>`; const show = () => { const b = F.$('is_short'); if (b && F.val('is_k') !== 'return') b.innerHTML = matTable(id); if (F.$('g_is') || F.G.is) F.gridRedraw('is'); }; show(); ['is_d', 'is_k'].forEach(x => { const e = F.$(x); if (e) e.addEventListener('change', () => { if (F.val('is_k') === 'return') { F.$('is_short').innerHTML = ''; return; } show(); }); }); }, 30); return r; };
  F.act.issFillAll = id => fillRows(id, false);
  /* materials one article got over its BOM while another is short: move them inside the job — no stock moves, job total unchanged (v3.29.19) */
  F.reshareList = id => { const j = F.job(id), S = F.jobMatState(id), keys = [...new Set((j.lines || []).map(l => F.key(l.item, l.variant || '')))], by = {};
    keys.forEach(k => S.detail(k).forEach(d => { if (d.misc || d.allow) return; const x = by[d.item] || (by[d.item] = { over: [], short: [], whole: !!d.whole }); const df = d.iss - d.need; if (df > 1e-6) x.over.push({ key: k, q: df }); else if (d.left > 1e-6) x.short.push({ key: k, q: d.left }); }));
    const ids = new Set(F.live('prd_issues').filter(i => i.job === id).map(i => i.id)), uq = {}, uv = {}; F.rows('inv_moves').filter(x => ids.has((x.src || {}).id)).forEach(x => { uq[x.item] = (uq[x.item] || 0) - (x.qty || 0); uv[x.item] = (uv[x.item] || 0) - (x.value || 0); });
    return Object.entries(by).map(([mi, x]) => { let mv = Math.min(F.sum(x.over, o => o.q), F.sum(x.short, o => o.q)); if (x.whole) mv = Math.floor(mv + 1e-9); const unit = uq[mi] > 0 ? uv[mi] / uq[mi] : F.avgCost(mi, ''); return { mi, qty: mv, value: Math.round(mv * unit), over: x.over, short: x.short, whole: x.whole }; }).filter(r => r.qty > (r.whole ? 0 : 0.0005) && r.value > 0); };
  F.act.issReshare = id => { const L = F.reshareList(id); if (!L.length) return F.toast('No article has extra materials that another article is short of');
    if (!F.ask('Move materials inside ' + F.job(id).no + ' from the articles that got more than their BOM to the articles that are short?\n\n' + L.map(r => (F.item(r.mi) || {}).name + ': ' + F.qf(r.qty) + ' (Rs ' + F.m(r.value) + ')').join('\n') + '\n\nNo stock moves; the job total does not change.')) return;
    F.run('reshare', t => { const no = t.no('JV'), jl = [];
      L.forEach(r => { const so = F.sum(r.over, o => o.q), ss = F.sum(r.short, o => o.q), vo = F.split(r.value, r.over.map(o => Math.round(o.q * 1000))), vs = F.split(r.value, r.short.map(o => Math.round(o.q * 1000)));
        r.over.forEach((o, i) => { if (vo[i]) jl.push({ a: '1310', cr: vo[i], j: id, ja: o.key, it: r.mi, memo: 'Material' }); }); r.short.forEach((o, i) => { if (vs[i]) jl.push({ a: '1310', dr: vs[i], j: id, ja: o.key, it: r.mi, memo: 'Material' }); }); });
      t.post({ date: F.today(), narr: F.job(id).no + ' — materials moved between articles (extra → short)', src: { t: 'jobmove', id: F.uid(), no }, lines: jl }); t.audit('reshare', 'prd_jobs', id, L.length + ' materials moved between articles'); }, 'Moved').then(ok => { if (ok) { F.close(); F.act.issNew(id); } }); };
  /* old issues were shared by rupees (40.599 pairs): move the few rupees so each article is charged for whole pairs / pieces — no stock moves, job total unchanged */
  F.txWholeShares = (t, id) => { const L = F.jobMatState(id).wholeDiff(), jl = []; L.forEach(m => m.rows.forEach(r => jl.push(r.d > 0 ? { a: '1310', dr: r.d, j: id, ja: r.key, it: m.item, memo: 'Material' } : { a: '1310', cr: -r.d, j: id, ja: r.key, it: m.item, memo: 'Material' }))); if (!jl.length) return null; const no = t.no('JV');
    t.post({ date: F.today(), narr: F.job(id).no + ' — pairs / pieces shared in whole numbers between articles', src: { t: 'jobmove', id: F.uid(), no }, lines: jl }); t.audit('reshare', 'prd_jobs', id, 'whole pairs / pieces per article'); return no; };
  /* return what was issued over the BOM of the whole job — taken back from the articles that got more than their BOM */
  F.act.issReturnExtra = id => { const J = jobNet(id), rows = [], lines = [];
    Object.keys(J.iss).forEach(mi => { let over = (J.iss[mi] || 0) - (J.need[mi] || 0); const it = F.item(mi) || {}, w = /^(pr|prs|pair|pairs|pc|pcs|piece|pieces|nos|no|each|set|sets|unit|units)$/i.test(String(it.unit || '').trim()); if (w) over = Math.floor(over + 1e-9); else over = q3(over); if (!(over > (w ? 0 : Math.max(0.001, (J.need[mi] || 0) * 0.005)))) return;
      const skus = Object.keys(J.bySku).filter(k => k.split('|')[0] === mi && J.bySku[k] > 0), tot = F.sum(skus, k => J.bySku[k]); let left = over;
      skus.forEach((k, n) => { let q = n === skus.length - 1 ? left : (w ? Math.round(over * J.bySku[k] / tot) : q3(over * J.bySku[k] / tot)); q = Math.min(q, J.bySku[k]); if (q > 0) { rows.push({ sku: k, qty: q }); left -= q; } });
      lines.push(`${esc(it.name || it.code)}: BOM ${F.qf(q3(J.need[mi] || 0))}, issued ${F.qf(q3(J.iss[mi]))} → return <b>${F.qf(over)}</b>`); });
    if (!rows.length) return F.toast('Nothing was issued over the BOM of this job');
    if (F.$('is_k')) F.$('is_k').value = 'return'; F.G.is.rows = rows; F.gridRedraw('is');
    const box = F.$('is_short'); if (box) box.innerHTML = `<div class="note warn"><b>Issued more than the BOM of the whole job — returning the extra to stock:</b><br>${lines.join('<br>')}<br><small>Check the extra is really back in the store before posting. It is taken back from the articles that got more than their BOM.</small></div>`; };
  F.act.issFillStock = id => fillRows(id, true);
  F.act.issBom = function () { const id = (F.$('mw') && F.$('mw').querySelector('[data-act="issSave"]') || {}).dataset; if (id && id.id) return fillRows(id.id, false); };

  /* posting: charge each material to the articles it is issued for */
  const iss0 = F.act.issSave;
  F.act.issSave = function (id) { const kind = F.val('is_k'), manual = F.S._issTag && !F.S._issTag.auto && F.S._issTag.job === id;
    if (kind === 'return' && !manual && F.G.is && F.jobMatState) { const S = F.jobMatState(id), j = F.job(id), keys = [...new Set((j.lines || []).map(l => F.key(l.item, l.variant || '')))], tags = {};
      F.G.is.rows.filter(r => r.sku && r.qty > 0).forEach(r => { const [mi] = r.sku.split('|'); if (tags[mi]) return; const qty = F.sum(F.G.is.rows.filter(x => x.sku && x.sku.split('|')[0] === mi), x => +x.qty || 0);
        const t = keys.map(k => { const d = S.detail(k).find(x => x.item === mi && !x.misc && !x.allow); return { key: k, w: d ? Math.round(Math.max(0, d.iss - d.need) * 1000) : 0 }; }).filter(x => x.w > 0), sw = F.sum(t, x => x.w);
        if (t.length && qty * 1000 - sw > 0.5) t.push({ key: null, w: Math.round(qty * 1000 - sw) });   /* more than the articles' extra: back from the shared part */
        if (t.length) tags[mi] = t; });
      F.S._issTag = Object.keys(tags).length ? { job: id, tags, auto: true, ret: true } : null; }
    if (kind === 'issue' && !manual && F.G.is) { const L = F.issLeftByArt(id), f = F.val('is_for') || '', keys = f ? [f] : Object.keys(L), tags = {};
      F.G.is.rows.filter(r => r.sku && r.qty > 0).forEach(r => { const [mi] = r.sku.split('|'); if (tags[mi]) return; const qty = F.sum(F.G.is.rows.filter(x => x.sku && x.sku.split('|')[0] === mi), x => +x.qty || 0);
        let t = keys.map(k => ({ key: k, w: Math.round(((L[k] || {})[mi] || {}).left * 1000 || 0) })).filter(x => x.w > 0);
        if (f && !t.length) t = [{ key: f, w: Math.round(qty * 1000) }];
        const sw = F.sum(t, x => x.w); if (t.length && wholeOf(mi) && Number.isInteger(qty) && qty * 1000 < sw) { const p = F.split(qty, t.map(x => x.w)); t = t.map((x, i) => ({ key: x.key, w: p[i] * 1000 })).filter(x => x.w > 0); }   /* a part issue of pairs / pieces: whole units to each article */
        if (t.length && qty * 1000 - sw > 0.5) t.push({ key: null, w: Math.round(qty * 1000 - sw) });   /* over their need: stays shared */
        if (t.length) tags[mi] = t; });
      F.S._issTag = Object.keys(tags).length ? { job: id, tags, auto: true } : null; }
    const r = iss0.apply(this, arguments); Promise.resolve(r).then(() => { if (F.S._issTag && F.S._issTag.auto) F.S._issTag = null; }); return r; };
})(window.F);
