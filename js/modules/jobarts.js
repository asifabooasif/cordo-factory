/* ============================================================================
   ARTICLE-LEVEL JOB COSTING
   A job can hold several articles / colours. Every cost in the job's WIP
   (ledger 1310) is given to the articles like this:
     · a cost tagged to articles ("Articles of one job" allocation)  → only those
     · piece work                                                      → the article / colour it was done on
     · a material issue / return                                       → articles whose BOM uses that material
                                                                         (by their BOM quantity × pairs; allowances by Rs)
     · everything else (whole-job overheads, daily fixed rate, wages)  → by pairs
   Each article then has its own work in progress and cost per pair:
     · Release to finished goods = that article's WIP × pairs released ÷ its pairs not yet released
       (Cr 1310 per article, Dr 1320) — a colour with costly extras goes to stock at its own cost.
     · Completion true-up = each article's remaining WIP to its stock still on hand / cost of sales;
       WIP of articles never released is shared over the released ones by pairs.
   Totals always equal ledger 1310 of the job.
   ============================================================================ */
(F => {
  const CATS = ['Material', 'Labour', 'Overhead', 'Adjustment'];
  const splitS = (total, w) => { const sw = F.sum(w, x => Math.max(0, x)); if (!sw) return null; return total >= 0 ? F.split(total, w) : F.split(-total, w).map(x => -x); };

  /* pend: { jes: [journal records not saved yet], rels: [release records not saved yet], logs: [piece logs not saved yet] } */
  F.jobArtWip = (jid, pend) => {
    pend = pend || {}; const j = F.job(jid); if (!j) return { arts: [], total: 0 };
    const A = {}; j.lines.forEach(l => { const it = F.item(l.item) || {}, k = F.key(l.item, l.variant), x = A[k] || (A[k] = { key: k, item: l.item, variant: l.variant || '', it, packs: 0, pairs: 0, Material: 0, Labour: 0, Overhead: 0, Adjustment: 0, rel: 0, relPairs: 0 }); x.packs += l.packs; x.pairs += l.packs * (it.pack || 1); });
    const arts = Object.values(A), keys = arts.map(a => a.key);
    const logByJe = {}; F.live('prd_logs').concat(pend.logs || []).forEach(l => { if (l.job === jid) logByJe[l.je] = F.key(l.item, l.variant); });
    const lines = F.ledger({ a: '1310', j: jid }).concat((pend.jes || []).flatMap(je => (je.lines || []).filter(l => l.a === '1310' && l.j === jid).map(l => Object.assign({ je }, l))));
    const shared = {};   // weight-key → {cat → amount}
    const add = (wk, cat, amt) => { const s = shared[wk] || (shared[wk] = {}); s[cat] = (s[cat] || 0) + amt; };
    const relAdj = []; // completion true-ups (and their reversals when a job is re-opened)
    const root = je => { let x = je, n = 0; while (x && x.src && x.src.t === 'void' && n++ < 5) x = F.get('acc_journal', x.src.id) || null; return (x && x.src && x.src.t) || ''; };
    lines.forEach(l => {
      if (l.memo === 'Released') { if (root(l.je) !== 'release') relAdj.push(l); return; }
      const amt = (l.dr || 0) - (l.cr || 0), cat = CATS.includes(l.memo) ? l.memo : 'Adjustment', src = (l.je && l.je.src) || {};
      const k = l.ja || (src.t === 'alloc' && logByJe[src.id]) || '';
      if (k && A[k]) A[k][cat] += amt;
      else if (cat === 'Material' && l.it) add('m:' + l.it, cat, amt);
      else add('pairs', cat, amt);
    });
    Object.entries(shared).forEach(([wk, cats]) => Object.entries(cats).forEach(([cat, amt]) => { F.jobArtSplit(amt, wk, arts).forEach((p, i) => { arts[i][cat] += p; }); }));
    F.live('prd_releases').concat(pend.rels || []).filter(r => r.job === jid && r.status !== 'cancelled').forEach(r => r.lines.forEach(l => { const k = F.key(l.item, l.variant); if (A[k]) { A[k].rel += l.value || 0; A[k].relPairs += l.pairs || 0; } }));
    let untag = 0; relAdj.forEach(l => { const v = (l.cr || 0) - (l.dr || 0); if (l.ja && A[l.ja]) A[l.ja].rel += v; else untag += v; });
    if (untag) { const parts = splitS(untag, arts.map(a => a.relPairs)) || splitS(untag, arts.map(a => a.pairs)); parts.forEach((p, i) => { arts[i].rel += p; }); }
    arts.forEach(a => { a.charged = a.Material + a.Labour + a.Overhead + a.Adjustment; a.wip = a.charged - a.rel; a.perPair = Math.round(a.charged / Math.max(1, a.pairs)); });
    return { arts, total: F.sum(arts, a => a.wip), charged: F.sum(arts, a => a.charged), pools: shared };
  };
  /* how a shared pool is divided over articles: whole-job costs by pairs, a material by each article's BOM use of it */
  const weightsOf = (wk, arts) => { if (wk === 'pairs') return arts.map(a => a.pairs); const mat = wk.slice(2); return arts.map(a => F.sum(((a.it || F.item(a.item) || {}).bom || []).filter(b => b.item === mat), b => b.mode === 'amt' ? (b.amt || 0) : b.qty * (1 + (b.waste || 0) / 100) * 1e5) * a.pairs); };
  F.jobArtSplit = (amt, wk, arts) => splitS(amt, weightsOf(wk, arts)) || splitS(amt, arts.map(a => a.pairs)) || arts.map((a, i) => i === 0 ? amt : 0);
  const pending = t => ({ jes: t.ops.filter(o => o.col === 'acc_journal' && !o.del && !F.get('acc_journal', o.rec.id)).map(o => o.rec), rels: t.ops.filter(o => o.col === 'prd_releases' && !o.del && !F.get('prd_releases', o.rec.id)).map(o => o.rec), logs: t.ops.filter(o => o.col === 'prd_logs' && !o.del && !F.get('prd_logs', o.rec.id)).map(o => o.rec) });

  /* ---------- release: each article at its own cost ---------- */
  F.txRelease = (t, j, date, lines, auto) => {
    if (F.txAbsorbUpTo) F.txAbsorbUpTo(t, date);   /* the day's fixed costs go in before pairs leave for stock */
    const W = F.jobArtWip(j.id, pending(t)), A = {}; W.arts.forEach(a => { A[a.key] = a; });
    const pairs = F.sum(lines, l => l.pairs), rid = F.uid(), no = t.no('FGR'), src = { t: 'release', id: rid, no }, jl = [], wipBefore = W.total;
    /* group lines per article (a release can hold the same article twice) */
    const byK = F.by(lines, l => F.key(l.item, l.variant));
    Object.entries(byK).forEach(([k, ls]) => {
      const a = A[k]; if (!a) throw new Error(F.skuLabel(...k.split('|')) + ' is not an article of ' + j.no);
      const p = F.sum(ls, l => l.pairs), remain = Math.max(a.pairs - a.relPairs, p), value = Math.round(a.wip * p / remain);
      if (value <= 0) throw new Error(F.skuLabel(...k.split('|')) + ' has no cost in work in progress yet. Issue its materials or allocate costs first.');
      F.split(value, ls.map(l => l.pairs)).forEach((v, i) => { ls[i].value = v; });
      ls.forEach(l => { t.in({ date, item: l.item, variant: l.variant, qty: l.packs, value: l.value, type: auto ? 'FG release (auto)' : 'FG release', src, job: j.id }); jl.push({ a: '1320', dr: l.value, it: l.item }); });
      jl.push({ a: '1310', cr: value, j: j.id, ja: k, memo: 'Released' });
      a.relPairs += p; a.rel += value; a.wip -= value;
    });
    const value = F.sum(lines, l => l.value);
    const je = t.post({ date, narr: 'FG release ' + no + ' — ' + j.no + ' · ' + pairs + ' pairs' + (auto ? ' (from daily production)' : ''), src, lines: jl });
    t.put('prd_releases', { id: rid, no, date, job: j.id, lines, pairs, value, je: je.id, status: 'posted', auto: !!auto });
    t.audit('post', 'prd_releases', no, pairs + ' pairs ' + F.m(value));
    return { no, value, pairs, perPair: Math.round(value / pairs), wipBefore, remain: F.sum(Object.keys(byK), k => Math.max(A[k].pairs - A[k].relPairs + F.sum(byK[k], l => l.pairs), F.sum(byK[k], l => l.pairs))), byArt: Object.keys(byK).map(k => ({ k, pairs: F.sum(byK[k], l => l.pairs), value: F.sum(byK[k], l => l.value) })) };
  };

  /* ---------- completion: true-up per article ---------- */
  F.act.jobComplete = id => {
    const j = F.job(id), rel = F.jobReleased(id), wip = F.wipBal(id);
    if (!rel) return F.toast('Release finished goods before completing. A job with nothing produced should be cancelled.', 'err');
    const un = F.unallocated().filter(x => x.je.date >= j.date);
    if (!F.ask(`Complete ${j.no}?\n\nRemaining work in progress ${F.m(wip)} is added to each article's released pairs at its own cost: the share of packs still in stock goes to finished-goods value, the share already sold goes to 5390 Job cost adjustments.${un.length ? '\n\nNote: ' + un.length + ' production cost entries since the job started are not allocated to any job yet.' : ''}`)) return;
    F.run('jobc', t => {
      const date = j.lastDate && j.lastDate > F.today() ? j.lastDate : F.today(), cid = F.uid(), src = { t: 'complete', id: cid, no: j.no }, jl = []; if (F.txAbsorbUpTo) F.txAbsorbUpTo(t, date); const W = F.jobArtWip(id, pending(t)), done = W.arts.filter(a => a.relPairs > 0), idle = W.arts.filter(a => !a.relPairs);
      /* WIP of articles never released is shared over released ones by pairs released */
      const extra = F.sum(idle, a => a.wip), ex = splitS(extra, done.map(a => a.relPairs)) || done.map(() => 0);
      done.forEach((a, i) => { const amt = a.wip + ex[i]; if (!amt) return; const relPacks = F.sum(F.live('prd_releases').filter(r => r.job === id), r => F.sum(r.lines.filter(l => F.key(l.item, l.variant) === a.key), l => l.packs)), oh = Math.max(0, F.stock(a.item, a.variant).qty), f = Math.min(1, oh / Math.max(1, relPacks)), toStock = Math.round(amt * f), toCos = amt - toStock;
        if (toStock) { t.revalue({ date, item: a.item, variant: a.variant, value: toStock, type: 'job true-up', src, job: id }); jl.push({ a: '1320', dr: toStock, it: a.item }); } if (toCos) jl.push({ a: '5390', dr: toCos, it: a.item });
        jl.push({ a: '1310', cr: a.wip, j: id, ja: a.key, memo: 'Released' }); });
      idle.forEach(a => { if (a.wip) jl.push({ a: '1310', cr: a.wip, j: id, ja: a.key, memo: 'Released' }); });
      const je = jl.length ? t.post({ date, narr: 'Job ' + j.no + ' completed — final cost true-up per article', src, lines: jl }) : null;
      t.put('prd_jobs', Object.assign(F.clone(j), { status: 'completed', completed: date, completeJe: je ? je.id : '', completeId: cid }));
      t.note(`<h3>Completing ${j.no}</h3><table><tr><th>Article</th><th class="r">Pairs released</th><th class="r">Remaining WIP</th><th class="r">Final cost / pair</th></tr>${done.map((a, i) => `<tr><td>${F.esc(F.skuLabel(a.item, a.variant))}</td><td class="r">${a.relPairs}</td><td class="r">${F.m(a.wip + ex[i])}</td><td class="r">${F.m(Math.round((a.rel + a.wip + ex[i]) / a.relPairs))}</td></tr>`).join('')}</table>`);
      t.audit('complete', 'prd_jobs', j.no, 'true-up ' + F.m(wip));
    }, 'Job completed').then(ok => { if (ok) { F.close(); F.act.jobView(id); } });
  };

  /* ---------- job file: articles & cost per pair from the same engine ---------- */
  F.jobArticleCost = id => {
    const j = F.job(id), W = F.jobArtWip(id), logs = F.live('prd_logs').filter(l => l.job === id), rels = F.live('prd_releases').filter(r => r.job === id);
    return W.arts.map(a => { const it = a.it, l = j.lines.find(x => F.key(x.item, x.variant) === a.key);
      return { l: Object.assign({}, l, { packs: a.packs }), it, va: F.variant(a.variant) || {}, pairs: a.pairs, mat: a.Material, labour: a.Labour, oh: a.Overhead + a.Adjustment, piece: F.sum(logs.filter(x => F.key(x.item, x.variant) === a.key), x => x.amount), total: a.charged, perPair: a.perPair,
        relPacks: F.sum(rels, r => F.sum(r.lines.filter(y => F.key(y.item, y.variant) === a.key), y => y.packs)), relVal: a.rel, wip: a.wip,
        bomP: (it.bom || []).length ? F.bomCostPair(it) : 0, lab: F.labourPerPair ? F.labourPerPair(a.item, j.date) : 0, stdPair: ((it.bom || []).length ? F.bomCostPair(it) : 0) + (F.labourPerPair ? F.labourPerPair(a.item, j.date) : 0), sellPair: it.price && it.pack ? Math.round(it.price / it.pack) : 0 }; });
  };
  const ck = F.checks; F.checks = (from, to) => { const out = ck(from, to), bad = F.rows('prd_jobs').filter(j => j.status === 'open' && F.jobArtWip(j.id).total !== F.wipBal(j.id)); out.push({ t: 'Article costs of each job = its WIP', ok: !bad.length, d: bad.length ? bad.map(j => j.no).join(', ') : 'OK', go: 'jobs' }); const fin = F.rows('prd_jobs').filter(j => j.status === 'open' && F.jobReleased(j.id) >= j.pairs); out.push({ t: 'Fully released jobs are completed', ok: !fin.length, warn: true, d: fin.length ? fin.map(j => j.no + ' (WIP ' + F.m(F.wipBal(j.id)) + ')').join(', ') + ' — complete them so the last costs reach the pairs' : 'OK', go: 'jobs' }); return out; };
})(window.F);
