/* ============================================================================
   JOBS — PLUS
   1. ADD ARTICLES TO A RUNNING JOB (or more packs of one already in it)
      Whole-job costs (wages, daily fixed rate, overheads) and material pools are
      normally shared over the job's articles every time costs are worked out, so
      a new article would silently take part of last month's cost. Here you
      decide, on one screen, what happens to the costs ALREADY in the job:
        · Start fresh — past costs stay with the existing articles (default)
        · Share — past shared costs are re-divided including the new articles
          (by pairs; a material by each article's BOM use of it)
        · Custom — move an amount per cost type to the new articles
      The decision is posted as one journal inside 1310 (net zero for the job):
      the shared pools are emptied into each article's own tagged cost, so later
      changes can never move past costs again. Preview before confirming:
      cost so far, released, WIP and cost per pair for every article.
   2. FINISHED IN THE JOB vs RELEASED
      After daily production (setting "Finished pairs: Ask"), a screen lists the
      pairs that finished every operation — release now (choose packs) or keep
      them in the job. Jobs show planned → finished in job → released →
      delivered → invoiced, per article.
   3. DELIVERY NOTE / INVOICE FROM A JOB — articles, packs and prices filled in,
      editable for shorts / excess; the documents carry the job.
   4. MATERIAL FLOW — per job and per material: BOM need, issued, returned,
      used in finished pairs (BOM × pairs finished), still in the job's WIP,
      still to issue; values at the job's own issue cost.
   ============================================================================ */
(F => {
  const esc = F.esc, m = F.m, today = () => F.today(), CATS = ['Material', 'Labour', 'Overhead', 'Adjustment'];
  const skuOf = s => s ? s.split('|') : ['', ''], packOf = item => (F.item(item) || {}).pack || 1;
  const fgSku = () => F.skuItems(i => i.cat === F.FG);
  const artLabel = k => F.skuLabel(...skuOf(k));

  /* ======================= 1. ADD ARTICLES ======================= */
  F.act.jaNew = jid => { const j = F.job(jid); if (!j || j.status !== 'open') return F.toast('Only an open job can take more articles', 'err');
    F.modal('Add articles to ' + j.no + (j.title ? ' — ' + esc(j.title) : ''), `<p class="sm muted">Add new articles / colours, or more packs of one already in the job. Then decide what happens to the costs already in the job and check the preview before confirming.</p>
      ${F.grid('ja', [{ k: 'sku', h: 'Article / colour', t: 'sku', items: fgSku, w: '55%' }, { k: 'packs', h: 'Packs to add', t: 'num' }, { k: 'info', h: '', t: 'calc', f: r => { if (!r.sku) return ''; const [it] = skuOf(r.sku), ex = j.lines.find(l => F.key(l.item, l.variant) === r.sku); return `<small class="muted">${(r.packs || 0) * packOf(it)} pairs${ex ? ' · already ' + ex.packs + ' packs in the job' : ' · new to this job'}</small>`; } }], [{}], { change: () => F.act.jaCalc(jid) })}
      <div class="row3" style="margin-top:10px">${F.fld('Date', F.inp('ja_d', today(), { type: 'date' }))}${F.fld('Reason / note', F.inp('ja_n', '', { ph: 'e.g. customer added 20 packs of P205 Black' }))}<div><label class="sm"><input type="checkbox" id="ja_iss" checked> Issue the BOM materials of what was added, right after</label></div></div>
      <h3 style="margin-top:12px">Costs already in this job — what should happen to them?</h3>
      <div class="jaopts">
        <label class="jaopt"><input type="radio" name="ja_m" value="fresh" checked data-on="jaMode"><b>Start fresh</b><small>Everything spent so far stays with the articles already in the job. The new articles carry only costs from today on (their materials, their piece work, the daily fixed rate from now). Best when the new articles start now.</small></label>
        <label class="jaopt"><input type="radio" name="ja_m" value="share" data-on="jaMode"><b>Share past costs</b><small>Costs shared over the job so far (wages, daily fixed rate, overheads, shared materials) are divided again including the new pairs — by pairs, a material by each article's BOM use. Best when the new pairs were really made alongside from the start.</small></label>
        <label class="jaopt"><input type="radio" name="ja_m" value="custom" data-on="jaMode"><b>Custom amounts</b><small>Move an amount of each cost type from the existing articles to the new ones (taken from each in proportion to what it carries).</small></label>
      </div>
      <div id="ja_cust" style="display:none" class="row4">${CATS.map(c => F.fld(c + ' to move', F.inp('ja_c_' + c, '', { cls: 'r', on: 'jaCalcIn', ph: '0.00' }))).join('')}</div>
      <div id="ja_prev"></div>`,
      `<button class="btn" data-act="close">Cancel</button><button class="btn" data-act="jaCalc" data-id="${jid}">Show what happens</button><button class="btn p" data-act="jaSave" data-id="${jid}">Confirm & add</button>`, 'xl');
    F.S._ja = jid; setTimeout(() => F.act.jaCalc(jid), 30); };
  F.on.jaMode = () => { const v = (document.querySelector('input[name=ja_m]:checked') || {}).value; F.$('ja_cust').style.display = v === 'custom' ? '' : 'none'; F.act.jaCalc(F.S._ja); };
  F.on.jaCalcIn = () => F.act.jaCalc(F.S._ja);
  const readAdds = () => { const out = []; (F.G.ja ? F.G.ja.rows : []).filter(r => r.sku && r.packs > 0).forEach(r => { if (Math.round(r.packs) !== +r.packs) throw new Error('Packs must be whole numbers'); const [item, variant] = skuOf(r.sku), it = F.item(item); if (!it || it.cat !== F.FG) throw new Error('Choose a finished-goods article'); const x = out.find(o => o.key === r.sku); if (x) { x.packs += +r.packs; x.pairs = x.packs * packOf(item); } else out.push({ key: r.sku, item, variant: variant || '', packs: +r.packs, pairs: +r.packs * packOf(item) }); }); return out; };

  /* the plan: journal lines (inside 1310 of the job) + every article before / after */
  F.jobAddPlan = (jid, adds, mode, custom) => {
    const j = F.job(jid), W = F.jobArtWip(jid), before = W.arts.map(a => ({ key: a.key, item: a.item, variant: a.variant, it: a.it, pairs: a.pairs, relPairs: a.relPairs, rel: a.rel, c: Object.fromEntries(CATS.map(c => [c, a[c]])) }));
    const after = before.map(a => Object.assign({}, a, { c: Object.assign({}, a.c), addPairs: 0, isNew: false }));
    adds.forEach(ad => { let x = after.find(a => a.key === ad.key); if (!x) { x = { key: ad.key, item: ad.item, variant: ad.variant, it: F.item(ad.item), pairs: 0, relPairs: 0, rel: 0, c: Object.fromEntries(CATS.map(c => [c, 0])), addPairs: 0, isNew: true }; after.push(x); } x.addPairs += ad.pairs; });
    const target = after.map(a => Object.assign({}, a, { pairs: a.pairs + (mode === 'share' ? a.addPairs : 0) }));
    const L = [], pools = [];
    /* empty every shared pool into the articles' own (tagged) cost */
    Object.entries(W.pools || {}).forEach(([wk, cats]) => Object.entries(cats).forEach(([cat, amt]) => { if (!amt) return; pools.push({ wk, cat, amt });
      const was = F.jobArtSplit(amt, wk, before), now = F.jobArtSplit(amt, wk, target.filter(a => a.pairs > 0).length ? target : before);
      const tgt = target.filter(a => a.pairs > 0).length ? target : before;
      before.forEach((a, i) => { after[i].c[cat] -= was[i]; });
      tgt.forEach((a, i) => { const x = after.find(y => y.key === a.key); x.c[cat] += now[i]; if (now[i]) L.push(now[i] > 0 ? { a: '1310', dr: now[i], j: jid, ja: a.key, memo: cat } : { a: '1310', cr: -now[i], j: jid, ja: a.key, memo: cat }); });
      const pl = { a: '1310', j: jid, memo: cat }; if (wk !== 'pairs') pl.it = wk.slice(2); if (amt > 0) pl.cr = amt; else pl.dr = -amt; L.push(pl); }));
    /* custom: move amounts from existing articles to the new ones */
    const moved = {};
    if (mode === 'custom') { const news = after.filter(a => a.addPairs > 0); CATS.forEach(cat => { const x = custom[cat] || 0; if (!x) return; if (x < 0) throw new Error('Amounts to move must be positive');
      const from = after.filter(a => !a.isNew && a.c[cat] > 0), have = F.sum(from, a => a.c[cat]); if (x > have) throw new Error(cat + ': the existing articles carry only ' + m(have));
      const take = F.split(x, from.map(a => a.c[cat])), give = F.split(x, news.map(a => a.addPairs));
      from.forEach((a, i) => { if (!take[i]) return; a.c[cat] -= take[i]; L.push({ a: '1310', cr: take[i], j: jid, ja: a.key, memo: cat }); });
      news.forEach((a, i) => { if (!give[i]) return; a.c[cat] += give[i]; L.push({ a: '1310', dr: give[i], j: jid, ja: a.key, memo: cat }); }); moved[cat] = x; }); }
    after.forEach(a => { a.cost = F.sum(CATS, c => a.c[c]); a.wip = a.cost - a.rel; a.pairsAfter = a.pairs + a.addPairs; a.perPair = Math.round(a.cost / Math.max(1, a.pairsAfter)); a.perPairBefore = a.isNew ? 0 : Math.round(F.sum(CATS, c => (before.find(b => b.key === a.key) || { c: {} }).c[c] || 0) / Math.max(1, a.pairs)); });
    before.forEach(a => { a.cost = F.sum(CATS, c => a.c[c]); a.wip = a.cost - a.rel; });
    /* merge lines per article × category, drop zeros */
    const mg = {}; L.forEach(l => { const k = [l.ja || '', l.memo, l.it || ''].join('§'), x = mg[k] || (mg[k] = Object.assign({}, l, { dr: 0, cr: 0 })); x.dr += l.dr || 0; x.cr += l.cr || 0; });
    const lines = Object.values(mg).map(l => { const n = l.dr - l.cr; const o = Object.assign({}, l); delete o.dr; delete o.cr; return n > 0 ? Object.assign(o, { dr: n }) : n < 0 ? Object.assign(o, { cr: -n }) : null; }).filter(Boolean);
    const bad = after.filter(a => a.wip < 0);
    return { j, before, after, lines, pools, moved, bad, total: F.sum(after, a => a.cost) };
  };
  const curMode = () => (document.querySelector('input[name=ja_m]:checked') || {}).value || 'fresh';
  const readCustom = () => Object.fromEntries(CATS.map(c => [c, F.c(F.val('ja_c_' + c) || '0') || 0]));
  F.act.jaCalc = jid => { const el = F.$('ja_prev'); if (!el) return; let adds, P;
    try { adds = readAdds(); if (!adds.length) { el.innerHTML = '<p class="muted">Add an article and packs above to see what happens.</p>'; return; } P = F.jobAddPlan(jid, adds, curMode(), readCustom()); } catch (e) { el.innerHTML = `<p class="bad">${esc(e.message)}</p>`; return; }
    const sharedTot = F.sum(P.pools, p => p.amt), cat = c => F.sum(P.before, a => a.c[c]);
    el.innerHTML = `<div class="cols"><div class="card"><h3>In the job now</h3><table><tr><th>Cost</th><th class="r">Charged so far</th></tr>${CATS.map(c => `<tr><td>${c}</td><td class="r">${m(cat(c))}</td></tr>`).join('')}<tr class="tot"><td>Total</td><td class="r">${m(F.sum(P.before, a => a.cost))}</td></tr><tr><td>Already released to stock</td><td class="r">${m(F.sum(P.before, a => a.rel))}</td></tr><tr><td>Shared over articles (not tagged to one)</td><td class="r">${m(sharedTot)}</td></tr></table></div>
      <div class="card"><h3>What will be posted</h3>${P.lines.length ? `<p class="sm">One journal inside the job's work in progress (1310), <b>net zero</b> — nothing leaves or enters the job, the total stays ${m(P.total)}. It fixes how today's costs belong to each article, so adding articles later can never move them again.</p><table><tr><th>Article</th><th>Cost</th><th class="r">Dr</th><th class="r">Cr</th></tr>${P.lines.map(l => `<tr><td>${l.ja ? esc(artLabel(l.ja)) : '<i>shared pool' + (l.it ? ' — ' + esc((F.item(l.it) || {}).name || '') : '') + '</i>'}</td><td>${l.memo}</td><td class="r">${l.dr ? m(l.dr) : ''}</td><td class="r">${l.cr ? m(l.cr) : ''}</td></tr>`).join('')}</table>` : '<p class="sm">Nothing to post — no shared costs to fix. Only the job\'s articles change.</p>'}</div></div>
      <h3>Every article — before and after</h3><table class="tbl"><tr><th>Article / colour</th><th class="r">Pairs now</th><th class="r">Adding</th><th class="r">Pairs after</th>${CATS.map(c => `<th class="r">${c}</th>`).join('')}<th class="r">Cost so far</th><th class="r">Released</th><th class="r">WIP after</th><th class="r">Cost / pair so far</th></tr>
      ${P.after.map(a => `<tr class="${a.isNew ? 'jnew' : ''}"><td>${esc(artLabel(a.key))} ${a.isNew ? F.badge('new', 'b') : a.addPairs ? F.badge('more', 'y') : ''}</td><td class="r">${a.pairs}</td><td class="r">${a.addPairs ? '+' + a.addPairs : ''}</td><td class="r"><b>${a.pairsAfter}</b></td>${CATS.map(c => { const b = (P.before.find(x => x.key === a.key) || { c: {} }).c[c] || 0, d = a.c[c] - b; return `<td class="r">${m(a.c[c])}${d ? `<br><small class="${d > 0 ? 'bad' : 'good'}">${d > 0 ? '+' : ''}${m(d)}</small>` : ''}</td>`; }).join('')}<td class="r"><b>${m(a.cost)}</b></td><td class="r">${m(a.rel)}</td><td class="r ${a.wip < 0 ? 'bad' : ''}">${m(a.wip)}</td><td class="r">${a.perPairBefore && a.perPairBefore !== a.perPair ? `<s class="muted">${m(a.perPairBefore)}</s> ` : ''}<b>${m(a.perPair)}</b></td></tr>`).join('')}
      <tr class="tot"><td>Job total</td><td class="r">${F.sum(P.after, a => a.pairs)}</td><td class="r">+${F.sum(P.after, a => a.addPairs)}</td><td class="r">${F.sum(P.after, a => a.pairsAfter)}</td>${CATS.map(c => `<td class="r">${m(F.sum(P.after, a => a.c[c]))}</td>`).join('')}<td class="r">${m(P.total)}</td><td class="r">${m(F.sum(P.after, a => a.rel))}</td><td class="r">${m(F.sum(P.after, a => a.wip))}</td><td></td></tr></table>
      ${curMode() === 'share' && !P.pools.length ? `<div class="note w">Nothing in this job is shared any more — its costs were already fixed per article (when articles were added before, or every cost is tagged to an article). "Share" changes nothing; use <b>Custom amounts</b> to move a part to the new articles.</div>` : ''}
      ${P.bad.length ? `<div class="note e">⚠ ${P.bad.map(a => esc(artLabel(a.key))).join(', ')} would have <b>negative</b> work in progress — those pairs were already released at the old cost. Choose "Start fresh" or move less.</div>` : ''}
      <p class="sm muted">Cost per pair "so far" = cost charged up to now ÷ all pairs of the article (including the ones not made yet). New articles also need their own materials and work from now on${curMode() === 'fresh' ? '' : ' — their cost so far above is the share of the past'}.</p>`; };
  F.act.jaSave = jid => { let adds, P; const mode = curMode(); try { adds = readAdds(); if (!adds.length) throw new Error('Add at least one article and packs'); P = F.jobAddPlan(jid, adds, mode, readCustom()); if (P.bad.length) throw new Error('Not possible: ' + P.bad.map(a => artLabel(a.key)).join(', ') + ' would have negative work in progress. Choose "Start fresh" or move less.'); } catch (e) { return F.toast(e.message, 'err'); }
    if (!F.ask(`Add ${F.sum(adds, a => a.packs)} packs (${F.sum(adds, a => a.pairs)} pairs) to ${P.j.no}?\n\nPast costs: ${mode === 'fresh' ? 'stay with the existing articles' : mode === 'share' ? 'shared again including the new pairs' : 'custom amounts moved to the new articles'}.\n${P.lines.length ? 'One net-zero journal inside the job fixes the costs per article.' : ''}`)) return;
    const iss = F.chk('ja_iss'), date = F.val('ja_d') || today(), note = F.val('ja_n');
    F.run('ja', t => { const j = F.clone(F.job(jid)), cid = F.uid();
      let je = null; if (P.lines.length) je = t.post({ date, narr: j.no + ' — articles added; past costs ' + (mode === 'fresh' ? 'kept on the existing articles' : mode === 'share' ? 'shared again with the new pairs' : 'partly moved to the new articles') + (note ? ' (' + note + ')' : ''), src: { t: 'jobadd', id: cid, no: j.no }, lines: P.lines });
      adds.forEach(ad => { const l = j.lines.find(x => F.key(x.item, x.variant) === ad.key); if (l) l.packs += ad.packs; else j.lines.push({ item: ad.item, variant: ad.variant, packs: ad.packs }); });
      j.pairs = F.sum(j.lines, l => l.packs * packOf(l.item));
      j.changes = (j.changes || []).concat([{ id: cid, date, kind: 'add', mode, note, adds: adds.map(a => ({ item: a.item, variant: a.variant, packs: a.packs, pairs: a.pairs })), moved: P.moved, je: je ? je.id : '', by: F.user || '' }]);
      t.put('prd_jobs', j); t.audit('edit', 'prd_jobs', j.no, 'added ' + adds.map(a => a.packs + ' × ' + artLabel(a.key)).join(', ') + ' — ' + mode);
      t.note(`<h3>${esc(j.no)} now has ${j.pairs} pairs</h3><p>Added: ${adds.map(a => `${a.packs} packs ${esc(artLabel(a.key))}`).join(', ')}. Past costs ${mode === 'fresh' ? 'stay with the existing articles' : mode === 'share' ? 'are shared again including the new pairs' : 'were moved as entered'}. Job total unchanged: ${m(P.total)}.</p>`);
    }, 'Articles added to the job').then(ok => { if (!ok) return; F.close(); if (iss && F.act.issNew) { F.act.issNew(jid); setTimeout(() => { if (F.G.is && F.bomNeed) { const need = F.bomNeed(adds.map(a => ({ item: a.item, variant: a.variant, packs: a.packs }))).filter(n => !n.allow && n.qty > 0); if (need.length) { F.G.is.rows = need.map(n => ({ sku: F.key(n.item, n.variant), qty: F.q3 ? F.q3(n.qty) : n.qty })); F.gridRedraw('is'); } } }, 60); } else F.render(); });
  };

  /* ======================= 2. PAIRS FLOW: finished in job vs released ======================= */
  const relPairs = (jid, key) => F.sum(F.live('prd_releases').filter(r => r.job === jid), r => F.sum(r.lines.filter(l => F.key(l.item, l.variant) === key), l => l.pairs || l.packs * packOf(l.item)));
  const relPacksOf = (jid, key) => F.sum(F.live('prd_releases').filter(r => r.job === jid), r => F.sum(r.lines.filter(l => F.key(l.item, l.variant) === key), l => l.packs));
  const hasRoute = item => (F.routingOf ? F.routingOf(item) : []).length > 0;
  /* sales linked to the job: delivery notes with the job, direct invoices with the job (not from delivery notes) */
  const jobSales = jid => { const dns = F.live('sal_deliveries').filter(d => d.job === jid), dnIds = new Set(dns.map(d => d.id));
    const invs = F.live('sal_invoices').filter(i => i.job === jid || (i.dns || []).some(d => dnIds.has(d))); return { dns, invs }; };
  F.jobFlow = jid => { const j = F.job(jid); if (!j) return []; const S = jobSales(jid), by = {};
    j.lines.forEach(l => { const k = F.key(l.item, l.variant), x = by[k] || (by[k] = { key: k, item: l.item, variant: l.variant || '', it: F.item(l.item) || {}, packs: 0 }); x.packs += l.packs; });
    return Object.values(by).map(x => { const pk = x.it.pack || 1, planned = x.packs * pk, route = hasRoute(x.item), ops = F.jobOpPairs ? F.jobOpPairs(jid, x.item, x.variant) : {}, started = Math.max(0, ...Object.values(ops), 0);
      const finished = route ? F.jobFinishedPairs(j, x.item, x.variant) : null, released = relPairs(jid, x.key), rPacks = relPacksOf(jid, x.key);
      const inJob = route ? Math.max(0, finished - released) : 0, delivered = F.sum(S.dns, d => F.sum(d.lines.filter(l => F.key(l.item, l.variant) === x.key), l => l.qty)) * pk + F.sum(S.invs.filter(i => !(i.dns || []).length), i => F.sum(i.lines.filter(l => F.key(l.item, l.variant) === x.key), l => l.qty)) * pk;
      const invoiced = F.sum(S.invs, i => F.sum(i.lines.filter(l => F.key(l.item, l.variant) === x.key), l => l.qty)) * pk;
      return Object.assign(x, { pk, planned, route, started, inProcess: route ? Math.max(0, started - finished) : null, finished, released, relPacks: rPacks, inJob, inJobPacks: Math.floor(inJob / pk), notStarted: Math.max(0, planned - Math.max(started, released)), toMake: Math.max(0, planned - Math.max(finished || 0, released)), delivered, invoiced, toDeliver: released - delivered, short: planned - delivered }); }); };
  F.jobFinishedInJob = jid => F.sum(F.jobFlow(jid), x => x.inJob);

  /* release screen for finished pairs (after daily production, or any time) */
  F.act.fgAsk = jids => { if (typeof jids === 'string') jids = jids.split(',').filter(Boolean); if (jids && !Array.isArray(jids)) jids = null; const js = (jids && jids.length ? jids.map(F.job) : F.rows('prd_jobs').filter(j => j.status === 'open')).filter(Boolean);
    const rows = []; js.forEach(j => F.jobFlow(j.id).forEach(x => { if (x.inJob > 0) rows.push({ j, x }); }));
    if (!rows.length) return F.toast('No finished pairs waiting in any job', 'ok');
    F.S._fga = rows;
    F.modal('Finished pairs waiting in jobs', `<p class="sm">These pairs have finished <b>every operation</b> of their process but are not in finished-goods stock yet. Release them now (whole packs, at each article's own job cost), or leave them in the job — they stay listed as <b>finished in job</b> and can be released any time (Jobs, or this screen from Production).</p>
      <div class="row3">${F.fld('Release date', F.inp('fga_d', today(), { type: 'date' }))}<div><label class="sm"><input type="checkbox" id="fga_lbl"> Print article labels for what is released</label></div><div class="pbar"><button class="btn sm" data-act="fgaFill" data-id="all">All whole packs</button><button class="btn sm" data-act="fgaFill" data-id="none">Nothing</button></div></div>
      <table class="tbl"><tr><th>Job</th><th>Article / colour</th><th class="r">Planned</th><th class="r">Finished (all ops)</th><th class="r">Released</th><th class="r">Waiting in job</th><th class="r">Release now (packs)</th><th class="r">Pairs</th><th class="r">Stays in job</th></tr>
      ${rows.map((r, i) => `<tr><td>${esc(r.j.no)}</td><td>${esc(artLabel(r.x.key))}</td><td class="r">${r.x.planned}</td><td class="r">${r.x.finished}</td><td class="r">${r.x.released}</td><td class="r"><b>${r.x.inJob}</b> <small class="muted">(${r.x.inJobPacks} packs${r.x.inJob % r.x.pk ? ' + ' + (r.x.inJob % r.x.pk) + ' prs' : ''})</small></td><td><input class="fgaq r" type="number" min="0" max="${r.x.inJobPacks}" step="1" data-i="${i}" value="${r.x.inJobPacks}" data-on="fgaQ"></td><td class="r" id="fga_p${i}">${r.x.inJobPacks * r.x.pk}</td><td class="r" id="fga_s${i}">${r.x.inJob - r.x.inJobPacks * r.x.pk}</td></tr>`).join('')}</table>`,
      `<button class="btn" data-act="fgaKeep">Keep all in the jobs</button><button class="btn p" data-act="fgaGo">Release to finished-goods stock</button>`, 'xl'); };
  F.on.fgaQ = el => { const i = +el.dataset.i, r = F.S._fga[i], v = Math.max(0, Math.min(r.x.inJobPacks, parseInt(el.value) || 0)); F.$('fga_p' + i).textContent = v * r.x.pk; F.$('fga_s' + i).textContent = r.x.inJob - v * r.x.pk; };
  F.act.fgaFill = k => F.$$('.fgaq').forEach(x => { x.value = k === 'all' ? x.max : 0; F.on.fgaQ(x); });
  F.act.fgaKeep = () => { F.close(); F.toast('Kept in the jobs as "finished in job" — release them any time', 'ok'); F.render(); };
  F.act.fgaGo = () => { const date = F.val('fga_d') || today(), lbl = F.chk('fga_lbl'), sel = F.$$('.fgaq').map(x => ({ r: F.S._fga[+x.dataset.i], packs: parseInt(x.value) || 0 })).filter(s => s.packs > 0);
    if (!sel.length) return F.toast('Nothing to release — enter packs, or press "Keep all in the jobs"', 'warn');
    for (const s of sel) if (s.packs > s.r.x.inJobPacks) return F.toast(artLabel(s.r.x.key) + ': only ' + s.r.x.inJobPacks + ' whole packs are finished', 'err');
    const res = [];
    F.run('fga', t => { Object.entries(F.by(sel, s => s.r.j.id)).forEach(([jid, ss]) => { const j = F.job(jid), lines = ss.map(s => ({ item: s.r.x.item, variant: s.r.x.variant, packs: s.packs, pairs: s.packs * s.r.x.pk })); const r = F.txRelease(t, j, date, lines); res.push({ j, r, lines }); });
      t.note(`<h3>Released to finished-goods stock</h3><table><tr><th>Job</th><th>Release</th><th class="r">Pairs</th><th class="r">Value</th><th class="r">Per pair</th></tr>${res.map(x => `<tr><td>${esc(x.j.no)}</td><td>${x.r.no}</td><td class="r">${x.r.pairs}</td><td class="r">${m(x.r.value)}</td><td class="r">${m(x.r.perPair)}</td></tr>`).join('')}</table><p class="sm muted">Each article at its own job cost (provisional until the job is completed).</p>`); }, 'Released').then(ok => { if (!ok) return; F.close(); F.render(); if (lbl && F.printLabels) F.printLabels(res.flatMap(x => x.lines.map(l => [F.key(l.item, l.variant), l.packs]))); }); };

  /* daily production: Ask / Automatic / Keep in job */
  const fgMode = () => F.setting('fgMode') || (F.setting('autoRelease') === false ? 'keep' : 'ask');
  const lnew = F.act.logNew; if (lnew) F.act.logNew = function () { const r = lnew.apply(this, arguments); (() => { const cb = F.$('pl_auto'); if (!cb) return; const lab = cb.closest('label') || cb.parentNode, md = fgMode();
    lab.insertAdjacentHTML('afterend', `<div class="fld" style="max-width:420px"><label>Pairs that finish every operation</label><select id="pl_fg" data-on="plFg"><option value="ask" ${md === 'ask' ? 'selected' : ''}>Ask me after saving — release or keep in the job</option><option value="auto" ${md === 'auto' ? 'selected' : ''}>Move to finished-goods stock automatically</option><option value="keep" ${md === 'keep' ? 'selected' : ''}>Keep in the job (release later)</option></select></div>`); lab.style.display = 'none'; cb.checked = md === 'auto'; cb.dataset.init = String(cb.checked); })(); return r; };
  F.on.plFg = el => { const cb = F.$('pl_auto'); if (cb) { cb.checked = el.value === 'auto'; cb.dataset.init = String(cb.checked); } };
  const lsave = F.act.logSave; if (lsave) F.act.logSave = function () { const cb = F.$('pl_auto'); let md = F.$('pl_fg') ? F.val('pl_fg') : fgMode();
    if (cb && cb.dataset.init != null && String(cb.checked) !== cb.dataset.init) md = cb.checked ? 'auto' : (md === 'auto' ? 'keep' : md); /* the older "move automatically" tick box was changed */
    const jobs = [...new Set((F.G.pl ? F.G.pl.rows : []).filter(r => r.pairs && r.job).map(r => r.job))];
    if (cb) cb.checked = md === 'auto';
    const v0 = F.dver(), p = lsave.apply(this, arguments);
    if (p && p.then) p.then(() => { if (F.dver() === v0) return; /* nothing was posted (error, or only a live-check dry run) */
      if (md !== fgMode()) F.db.commit([{ col: 'sys_settings', rec: Object.assign(F.clone(F.get('sys_settings', 'main') || { id: 'main' }), { fgMode: md }) }]).catch(() => {});
      if (md === 'ask') setTimeout(() => { const js = jobs.length ? jobs : null; if ((js || F.rows('prd_jobs').filter(j => j.status === 'open').map(j => j.id)).some(id => F.jobFinishedInJob(id) > 0)) F.act.fgAsk(js); }, 350); });
    return p; };

  /* release screen: start from what is finished and not yet released */
  const rn = F.act.relNew; F.act.relNew = id => { rn(id); const j = F.job(id), fl = F.jobFlow(id); setTimeout(() => { const rows = F.S._rel || []; F.$$('.rlq').forEach(inp => { const r = rows[+inp.dataset.i]; if (!r) return; const x = fl.find(f => f.key === r.sku); if (!x) return; const td = inp.closest('tr').children[3]; if (td) td.innerHTML = x.route ? `${x.finished} prs${x.inJob ? ` <small class="good">(${x.inJob} waiting)</small>` : ''}` : '<small class="muted">no process</small>'; if (x.route) inp.value = Math.min(Math.max(0, r.plan - r.done), x.inJobPacks); }); }, 20); };

  /* ======================= 3. DELIVERY NOTE / INVOICE FROM A JOB ======================= */
  const priceOf = (j, item, variant) => { const q = j.quote && F.get('sal_quotes', j.quote); const ql = q && (q.lines || []).find(l => l.item === item && (l.variant || '') === (variant || '')); return ql ? ql.price : F.priceFor(j.party, item); };
  /* packs to send: what was released from this job and not delivered yet; if nothing is released yet, what is still to deliver of the plan */
  const toSend = (j, fl) => { const rel = fl.map(x => ({ x, qty: Math.max(0, x.relPacks - Math.round(x.delivered / x.pk)) })); const any = rel.some(r => r.qty > 0);
    return (any ? rel : fl.map(x => ({ x, qty: Math.max(0, x.packs - Math.round(x.delivered / x.pk)) }))).filter(r => r.qty > 0); };
  F.act.jobDn = jid => { const j = F.job(jid), fl = F.jobFlow(jid); if (!j.party) return F.toast('Set the customer of the job first', 'err');
    F.act.dnNew(null, null, null, { party: j.party, lines: toSend(j, fl).map(r => ({ item: r.x.item, variant: r.x.variant, qty: r.qty })), job: jid, quote: j.quote || '' }); };
  F.act.jobInv = jid => { const j = F.job(jid), fl = F.jobFlow(jid); if (!j.party) return F.toast('Set the customer of the job first', 'err');
    F.act.invNew(null, null, null, { party: j.party, lines: toSend(j, fl).map(r => ({ item: r.x.item, variant: r.x.variant, qty: r.qty, price: priceOf(j, r.x.item, r.x.variant) })), job: jid, quote: j.quote || '' }); };

  /* ======================= 4. MATERIAL FLOW ======================= */
  F.jobMatFlow = jid => { const j = F.job(jid); if (!j) return []; const fl = F.jobFlow(jid), done = j.status === 'completed', M = {};
    const get = (item, variant) => { const k = F.key(item, variant || ''); return M[k] || (M[k] = { key: k, item, variant: variant || '', it: F.item(item) || {}, need: 0, issued: 0, returned: 0, valIssued: 0, valReturned: 0, used: 0, allow: false, needAmt: 0 }); };
    F.bomNeed(j.lines).forEach(n => { const x = get(n.item, n.variant); if (n.allow) { x.allow = true; x.needAmt += n.amt; } else x.need += n.qty; });
    F.live('prd_issues').filter(i => i.job === jid).forEach(i => (i.lines || []).forEach(l => { const x = get(l.item, l.variant); if (i.kind === 'return') { x.returned += l.qty; x.valReturned += l.value; } else { x.issued += l.qty; x.valIssued += l.value; } }));
    /* used = BOM quantity per pair × pairs finished (released if the article has no process) */
    fl.forEach(a => { const pairs = a.route ? Math.max(a.finished, a.released) : a.released; if (!pairs) return; F.bomNeed([{ item: a.item, variant: a.variant, packs: pairs / a.pk }]).forEach(n => { if (n.allow) return; get(n.item, n.variant).used += n.qty; }); });
    return Object.values(M).map(x => { const net = x.issued - x.returned, val = x.valIssued - x.valReturned, unit = net > 0 ? val / net : (x.issued ? x.valIssued / x.issued : 0);
      const used = done ? net : Math.min(x.used, Math.max(net, x.used)), inWip = done ? 0 : net - x.used;
      return Object.assign(x, { net, value: val, unit, usedStd: x.used, usedVal: Math.round(x.used * unit), inWip, inWipVal: Math.round(inWip * unit), toIssue: Math.max(0, x.need - net), variance: done ? net - x.used : null, pct: x.need ? Math.round(net * 100 / x.need) : null }); }).sort((a, b) => String(a.it.code || a.it.name).localeCompare(String(b.it.code || b.it.name))); };
  /* one material across the factory */
  F.matFlow = (item, variant) => { const k = variant != null ? F.key(item, variant) : null, it = F.item(item) || {}, st = variant != null ? F.stock(item, variant) : { qty: F.sum(F.skus(i => i.id === item), s => F.stock(s.item, s.variant).qty), value: F.sum(F.skus(i => i.id === item), s => F.stock(s.item, s.variant).value) };
    const jobs = F.rows('prd_jobs').map(j => { const r = F.jobMatFlow(j.id).filter(x => x.item === item && (k == null || x.key === k)); if (!r.length) return null; const s = f => F.sum(r, f); return { j, need: s(x => x.need), issued: s(x => x.issued), returned: s(x => x.returned), net: s(x => x.net), used: s(x => x.usedStd), inWip: s(x => x.inWip), inWipVal: s(x => x.inWipVal), value: s(x => x.value), toIssue: s(x => x.toIssue), variance: j.status === 'completed' ? s(x => x.variance || 0) : null }; }).filter(Boolean);
    return { it, store: st, jobs, open: jobs.filter(x => x.j.status === 'open') }; };

  /* ======================= JOB FILE: Tracking tab + buttons ======================= */
  const JR = F.routes.job; if (JR) { const base = JR.render; JR.render = function () { let h = base.apply(this, arguments); const s = F.st('job'), j = s.id && F.job(s.id); if (!j) return h;
    const fl = F.jobFlow(j.id), inJob = F.sum(fl, x => x.inJob), open = j.status === 'open';
    const btns = (open ? `<button class="btn edit" data-act="jaNew" data-id="${j.id}">➕ Add articles</button>${inJob ? `<button class="btn edit" data-act="fgAsk" data-id="${j.id}">📦 ${inJob} finished pairs waiting — release</button>` : ''}` : '') + (j.party ? `<button class="btn" data-act="jobDn" data-id="${j.id}">🚚 Delivery note</button><button class="btn" data-act="jobInv" data-id="${j.id}">🧾 Invoice</button>` : '');
    h = h.replace(/(<div class="pa">)/, '$1' + btns);
    return h; }; }
  const trackTab = F.jobTrackTab = (j, fl) => { fl = fl || F.jobFlow(j.id); const mf = F.jobMatFlow(j.id), S = jobSales(j.id), q = v => v == null ? '<span class="muted">–</span>' : F.qf(v);
    return `<div class="card"><h3>Pairs — from plan to customer</h3><table class="tbl"><tr><th>Article / colour</th><th class="r">Planned</th><th class="r">Not started</th><th class="r">In process</th><th class="r">Finished (all ops)</th><th class="r">Finished in job<br><small>not released</small></th><th class="r">Released to stock</th><th class="r">Delivered</th><th class="r">Invoiced</th><th class="r">${j.status === 'completed' ? 'Short (−) / excess (+)' : 'Still to deliver'}</th></tr>
      ${fl.map(x => `<tr><td>${esc(artLabel(x.key))}</td><td class="r">${x.planned}</td><td class="r">${x.route ? x.notStarted : '–'}</td><td class="r">${q(x.inProcess)}</td><td class="r">${q(x.finished)}</td><td class="r">${x.inJob ? `<b class="warn">${x.inJob}</b>` : x.route ? 0 : '–'}</td><td class="r">${x.released}</td><td class="r">${x.delivered}</td><td class="r">${x.invoiced}</td>${j.status === 'completed' ? `<td class="r ${x.delivered - x.planned < 0 ? 'bad' : x.delivered - x.planned > 0 ? 'warn' : 'good'}">${(x.delivered - x.planned > 0 ? '+' : '') + (x.delivered - x.planned)}</td>` : `<td class="r">${x.planned - x.delivered > 0 ? x.planned - x.delivered : x.delivered > x.planned ? '<span class="warn">+' + (x.delivered - x.planned) + ' extra</span>' : '✓'}</td>`}</tr>`).join('')}
      <tr class="tot"><td>Total</td>${['planned', 'notStarted', 'inProcess', 'finished', 'inJob', 'released', 'delivered', 'invoiced'].map(k => `<td class="r">${F.sum(fl, x => x[k] || 0)}</td>`).join('')}<td></td></tr></table>
      <p class="sm muted">Finished = pairs that went through every operation of the article's process in daily production. "Finished in job" are made but not yet in finished-goods stock. Delivered / invoiced = delivery notes and invoices made from this job (or for its delivery notes).</p></div>
      <div class="card"><h3>Materials — issued, used, still in the job</h3><table class="tbl"><tr><th>Material</th><th class="r">BOM need (plan)</th><th class="r">Issued</th><th class="r">Returned</th><th class="r">Net issued</th><th class="r">Used in finished pairs</th><th class="r">Still in job WIP</th><th class="r">Value in WIP</th><th class="r">Still to issue</th>${j.status === 'completed' ? '<th class="r">Over (+) / under (−) BOM</th>' : ''}</tr>
      ${mf.map(x => `<tr><td>${esc(F.skuLabel(x.item, x.variant))} <small class="muted">${esc(x.it.unit || '')}</small>${x.allow ? ' <small class="muted">(Rs allowance ' + m(x.needAmt) + ')</small>' : ''}</td><td class="r">${F.qf(x.need)}</td><td class="r">${F.qf(x.issued)}</td><td class="r">${x.returned ? F.qf(x.returned) : ''}</td><td class="r"><b>${F.qf(x.net)}</b></td><td class="r">${F.qf(x.usedStd)}</td><td class="r ${x.inWip < 0 ? 'bad' : ''}">${F.qf(x.inWip)}</td><td class="r">${m(x.inWipVal)}</td><td class="r">${x.toIssue ? F.qf(x.toIssue) : ''}</td>${j.status === 'completed' ? `<td class="r ${x.variance > 0 ? 'bad' : ''}">${F.qf(x.variance)}</td>` : ''}</tr>`).join('') || '<tr><td colspan="9" class="muted">No materials.</td></tr>'}</table>
      <p class="sm muted">Used = the BOM quantity × pairs finished (or released, for articles without a process) — the materials that are now inside finished pairs. Still in WIP = net issued − used: on the factory floor in this job. A minus means more was used than issued (issue more, or the BOM is too high). Value at this job's own issue cost.</p></div>
      <div class="card"><h3>Delivery notes & invoices of this job</h3>${S.dns.length || S.invs.length ? F.table([['Document', d => `<a href="#" data-act="docFile" data-id="${d._c}|${d.id}">${esc(d.no)}</a>`], ['Date', d => F.fd(d.date)], ['Pairs', d => F.sum(d.lines, l => l.qty * packOf(l.item)), 'r'], ['Amount', d => d.total ? m(d.total) : '', 'r'], ['Status', d => F.stBadge(d.status)]], S.dns.map(d => Object.assign({ _c: 'sal_deliveries' }, d)).concat(S.invs.map(i => Object.assign({ _c: 'sal_invoices' }, i))).sort((a, b) => a.date.localeCompare(b.date)), { filter: false }) : '<p class="muted">None yet. Use 🚚 Delivery note or 🧾 Invoice above — the job\'s articles are filled in and you can change packs for shorts or excess.</p>'}
      ${(j.changes || []).length ? `<h3>Changes to this job</h3><ul class="sm">${j.changes.map(c => `<li>${F.fd(c.date)} — added ${c.adds.map(a => a.packs + ' packs ' + esc(F.skuLabel(a.item, a.variant))).join(', ')} · past costs: ${c.mode === 'fresh' ? 'kept on existing articles' : c.mode === 'share' ? 'shared again' : 'custom ' + Object.entries(c.moved || {}).map(([k, v]) => k + ' ' + m(v)).join(', ')}${c.note ? ' · ' + esc(c.note) : ''}</li>`).join('')}</ul>` : ''}</div>`; };

  /* Jobs list: finished-in-job column + waiting button */
  const JL = F.routes.jobs; if (JL) { const base = JL.render; JL.render = function () { let h = base.apply(this, arguments); const w = F.sum(F.rows('prd_jobs').filter(j => j.status === 'open'), j => F.jobFinishedInJob(j.id));
    if (w) h = h.replace(/(<button class="btn p" data-act="jobNew">\+ New job<\/button>)/, `<button class="btn" data-act="fgAsk">📦 ${w} finished pairs waiting in jobs</button>$1`);
    return h; }; }
})(window.F);
