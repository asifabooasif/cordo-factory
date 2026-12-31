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
     · Release to finished goods = the cost of the released pairs as FINISHED pairs: materials and overheads by pairs,
       labour by the work done (v3.29.5) — the pairs still in the job keep only what was spent on them
       (Cr 1310 per article, Dr 1320) — a colour with costly extras goes to stock at its own cost.
     · Completion true-up = each article's remaining WIP to its stock still on hand / cost of sales;
       WIP of articles never released is shared over the released ones by pairs.
   Totals always equal ledger 1310 of the job.
   ============================================================================ */
(F => {
  const CATS = ['Material', 'Labour', 'Overhead', 'Adjustment'];
  const splitS = (total, w) => { const sw = F.sum(w, x => Math.max(0, x)); if (!sw) return null; return total >= 0 ? F.split(total, w) : F.split(-total, w).map(x => -x); };

  /* cost by article number (all colours share one cost per pair) — default; 'colour' keeps each colour apart */
  /* during the job each colour keeps its own actual cost (a colour not made yet has no labour yet);
     at Complete job every pair of an article ends at the same final cost. 'article' pools all colours from the start. */
  F.costByArticle = () => F.setting('jobCostBy') === 'article';
  const DET0 = () => ({ Material: {}, Labour: {}, Overhead: {}, Adjustment: {} });
  const addDet = (d, cat, lab, amt) => { if (amt) d[cat][lab] = (d[cat][lab] || 0) + amt; };
  /* a readable name for each cost line: which material, which operation, which expense */
  const labelOf = (l, cat, logs) => { const je = l.je || {}, src = je.src || {};
    if (cat === 'Material') { const it = l.it && F.item(l.it); return it ? (it.code ? it.code + ' ' : '') + (it.name || '') : 'Materials'; }
    if (String(src.id || '').startsWith('ABS-')) return cat === 'Labour' ? 'Daily wages (from attendance)' : 'Daily fixed costs (rent, power, salaries…)';
    const lg = logs[src.id] || logs[je.id]; if (lg) { const o = F.get('mst_operations', lg.op) || {}; return 'Piece work · ' + (o.name || 'operation'); }
    const org = src.t === 'alloc' ? F.get('acc_journal', src.id) : je, n = String((org && org.narr) || je.narr || cat).split(' — ')[0].replace(/^Job cost allocation of /, '');
    return n.length > 48 ? n.slice(0, 46) + '…' : n; };

  /* pend: { jes: [journal records not saved yet], rels: [release records not saved yet], logs: [piece logs not saved yet] } */
  F.convByWork = j => { const c = F.get('sys_settings', 'control') || {}; return !!(c.convWork && j && j.date >= (c.convFrom || '9999')); };
  F.jobArtWip = (jid, pend) => {
    pend = pend || {}; const j = F.job(jid); if (!j) return { arts: [], total: 0 };
    const A = {}; j.lines.forEach(l => { const it = F.item(l.item) || {}, k = F.key(l.item, l.variant), x = A[k] || (A[k] = { key: k, item: l.item, variant: l.variant || '', it, packs: 0, pairs: 0, Material: 0, Labour: 0, Overhead: 0, Adjustment: 0, rel: 0, relPairs: 0, det: DET0() }); x.packs += l.packs; x.pairs += l.packs * (it.pack || 1); });
    const arts = Object.values(A);
    const logByJe = {}, logRec = {}; F.live('prd_logs').concat(pend.logs || []).forEach(l => { if (l.job === jid) { logByJe[l.je] = F.key(l.item, l.variant); logRec[l.je] = l; } });
    /* fixed costs and daily wages follow the WORK DONE so far, not the planned pairs (v3.32.0): an article not started yet carries none */
    if (F.convByWork(j)) { F.live('prd_logs').concat(pend.logs || []).forEach(l => { if (l.job !== jid || (F.topSkip && F.topSkip(l))) return; const x = A[F.key(l.item, l.variant || (F.soleVariant ? F.soleVariant(jid, l.item) : '') || '')]; if (x) x.work = (x.work || 0) + (l.std != null ? l.std : (l.amount || 0)); }); arts.forEach(a => { a.work = a.work || 0; }); }
    /* labour not on an article follows the tops of the daily workers (toprule.js) */
    const tw = F.convByWork(j) && F.jobDailyTops ? F.jobDailyTops(jid, pend.logs) : null; if (tw) arts.forEach(a => { a.tw = tw[a.key] || 0; });
    const lines = F.ledger({ a: '1310', j: jid }).concat((pend.jes || []).flatMap(je => (je.lines || []).filter(l => l.a === '1310' && l.j === jid).map(l => Object.assign({ je }, l))));
    const shared = {};   // weight-key → cat → label → amount
    const add = (wk, cat, lab, amt) => { const s = shared[wk] || (shared[wk] = {}), c = s[cat] || (s[cat] = {}); c[lab] = (c[lab] || 0) + amt; };
    const relAdj = []; // completion true-ups (and their reversals when a job is re-opened)
    const root = je => { let x = je, n = 0; while (x && x.src && x.src.t === 'void' && n++ < 5) x = F.get('acc_journal', x.src.id) || null; return (x && x.src && x.src.t) || ''; };
    lines.forEach(l => {
      if (l.memo === 'Released') { if (root(l.je) !== 'release') relAdj.push(l); return; }
      const amt = (l.dr || 0) - (l.cr || 0), cat = CATS.includes(l.memo) ? l.memo : 'Adjustment', src = (l.je && l.je.src) || {}, lab = labelOf(l, cat, logRec);
      const k = l.ja || (src.t === 'alloc' && logByJe[src.id]) || '';
      if (k && A[k]) { A[k][cat] += amt; addDet(A[k].det, cat, lab, amt); }
      else if (cat === 'Material' && l.it) add('m:' + l.it, cat, lab, amt);
      else if (cat === 'Labour' && tw) add('tops', cat, lab, amt);
      else add('pairs', cat, lab, amt);
    });
    /* a shared pool is split ONCE on its total, so its entries that cancel each other (a cost and the move that took it away) leave exactly 0 on every colour —
       splitting entry by entry rounded each one and could leave a few cents behind (B5512 BLACK -0.05, v3.29.10). The entry-by-entry split stays for the breakdown only. */
    Object.entries(shared).forEach(([wk, cats]) => Object.entries(cats).forEach(([cat, labs]) => { const tot = F.sum(Object.values(labs), v => v), parts = F.jobArtSplit(tot, wk, arts), got = arts.map(() => 0);
      Object.entries(labs).forEach(([lab, amt]) => { F.jobArtSplit(amt, wk, arts).forEach((p, i) => { addDet(arts[i].det, cat, lab, p); got[i] += p; }); });
      parts.forEach((p, i) => { arts[i][cat] += p; if (p !== got[i]) addDet(arts[i].det, cat, 'Rounding', p - got[i]); }); }));
    F.live('prd_releases').concat(pend.rels || []).filter(r => r.job === jid && r.status !== 'cancelled').forEach(r => r.lines.forEach(l => { const k = F.key(l.item, l.variant); if (A[k]) { A[k].rel += l.value || 0; A[k].relPairs += l.pairs || 0; } }));
    let untag = 0; relAdj.forEach(l => { const v = (l.cr || 0) - (l.dr || 0); if (l.ja && A[l.ja]) A[l.ja].rel += v; else untag += v; });
    if (untag) { const parts = splitS(untag, arts.map(a => a.relPairs)) || splitS(untag, arts.map(a => a.pairs)); parts.forEach((p, i) => { arts[i].rel += p; }); }
    arts.forEach(a => { a.charged = a.Material + a.Labour + a.Overhead + a.Adjustment; a.wip = a.charged - a.rel; a.unrel = Math.max(0, a.pairs - a.relPairs); });
    /* ---- one pool per article number: every colour gets the same cost per pair ---- */
    const pools = {}; if (F.costByArticle()) {
      Object.entries(F.by(arts, a => a.item)).forEach(([item, g]) => {
        const P = { item, it: g[0].it, keys: g.map(a => a.key), pairs: F.sum(g, a => a.pairs), relPairs: F.sum(g, a => a.relPairs), unrel: F.sum(g, a => a.unrel), rel: F.sum(g, a => a.rel), det: DET0() };
        CATS.forEach(c => { P[c] = F.sum(g, a => a[c]); }); g.forEach(a => CATS.forEach(c => Object.entries(a.det[c]).forEach(([lab, v]) => addDet(P.det, c, lab, v))));
        P.charged = F.sum(CATS, c => P[c]); P.wip = P.charged - P.rel; pools[item] = P;
        if (g.length > 1) {
          CATS.forEach(c => { (splitS(P[c], g.map(a => a.pairs)) || g.map(() => 0)).forEach((v, i) => { g[i][c] = v; }); });
          const wp = splitS(P.wip, g.map(a => a.unrel)) || splitS(P.wip, g.map(a => a.relPairs)) || splitS(P.wip, g.map(a => a.pairs)) || g.map(() => 0);
          g.forEach((a, i) => { a.charged = F.sum(CATS, c => a[c]); a.wip = wp[i]; });
        }
        g.forEach(a => { a.pool = P; });
      });
    }
    arts.forEach(a => { const P = a.pool; a.perPair = P ? Math.round(P.charged / Math.max(1, P.pairs)) : Math.round(a.charged / Math.max(1, a.pairs)); a.wipPair = P ? (P.unrel ? Math.round(P.wip / P.unrel) : 0) : (a.unrel ? Math.round(a.wip / a.unrel) : 0); });
    return { arts, total: F.sum(arts, a => a.wip), charged: F.sum(arts, a => a.charged), pools: Object.fromEntries(Object.entries(shared).map(([wk, cats]) => [wk, Object.fromEntries(Object.entries(cats).map(([c, labs]) => [c, F.sum(Object.values(labs), v => v)]))])), byArticle: pools };
  };
  /* how a shared pool is divided over articles: whole-job costs by pairs, a material by each article's BOM use of it */
  const weightsOf = (wk, arts) => { if (wk === 'tops') return arts.map(a => a.tw || 0); if (wk === 'pairs') return arts.some(a => a.work > 0) ? arts.map(a => a.work || 0) : arts.map(a => a.pairs); const mat = wk.slice(2); return arts.map(a => F.sum(((a.it || F.item(a.item) || {}).bom || []).filter(b => b.item === mat), b => b.mode === 'amt' ? (b.amt || 0) : b.qty * (1 + (b.waste || 0) / 100) * 1e5) * a.pairs); };
  F.jobArtSplit = (amt, wk, arts) => splitS(amt, weightsOf(wk, arts)) || splitS(amt, arts.map(a => a.pairs)) || arts.map((a, i) => i === 0 ? amt : 0);
  const pending = t => ({ jes: t.ops.filter(o => o.col === 'acc_journal' && !o.del && !F.get('acc_journal', o.rec.id)).map(o => o.rec), rels: t.ops.filter(o => o.col === 'prd_releases' && !o.del && !F.get('prd_releases', o.rec.id)).map(o => o.rec), logs: t.ops.filter(o => o.col === 'prd_logs' && !o.del && !F.get('prd_logs', o.rec.id)).map(o => o.rec) });

  /* ---------- the cost of p FINISHED pairs of one colour (v3.29.5) ----------
     materials, overheads, adjustments and daily-salary labour: their share by pairs
     piece-work labour: by the work done — a finished pair carries a full pair of labour, a half-made pair
     only the part done; so finished pairs leave at the cost of a finished pair and the pairs
     still in the job keep only what was really spent on them. Never more than the colour's WIP;
     the last pairs of a colour take all that is left. */
  F.jobRelValue = (jid, a, p, pendLogs) => { const left = Math.max(0, a.pairs - a.relPairs); if (p >= left) return a.wip;
    const lab = F.labourPerPair ? F.labourPerPair(a.item, (F.job(jid) || {}).date) : 0, LG = F.live('prd_logs').concat(pendLogs || []).filter(l => l.job === jid && F.key(l.item, l.variant || (F.soleVariant ? F.soleVariant(jid, l.item) : '') || '') === a.key);
    const done = F.sum(LG.filter(l => !(F.topSkip && F.topSkip(l))), l => l.std != null ? l.std : (l.amount || 0)), piece0 = Math.min(a.Labour, F.sum(LG, l => l.amount || 0)), other0 = a.Labour - piece0, TW = F.topWaitLabour ? F.topWaitLabour(jid, a.key, other0, pendLogs) : { piece: 0, day: 0 }, piece = Math.max(0, piece0 - TW.piece), other = other0 - TW.day; /* tops still waiting keep their own labour */
    /* piece work follows the work done; other labour (daily salaries shared to the job) is shared by pairs, like materials */
    const byWork = a.work != null && lab > 0 && done > 0, wk = byWork ? Math.min(1, (p * lab) / Math.max(done, p * lab)) : 0;
    const nonLab = (a.Material + a.Adjustment + (byWork ? 0 : a.Overhead + other)) * p / Math.max(1, a.pairs) + (byWork ? (a.Overhead + other) * wk : 0);
    const labShare = lab > 0 && done > 0 ? piece * Math.min(1, (p * lab) / Math.max(done, p * lab)) : piece * p / Math.max(1, a.pairs);
    const v = Math.round(nonLab + labShare);
    return Math.max(0, Math.min(a.wip, v)); };
  F.jobRelPair = (jid, key) => { const W = F.jobArtWip(jid), a = W.arts.find(x => x.key === key); if (!a) return 0; if (a.pool) return a.wipPair || 0; const left = Math.max(0, a.pairs - a.relPairs); return left ? Math.round(F.jobRelValue(jid, a, 1) ) : 0; };
  /* ---------- release: each article at its own cost ---------- */
  F.txRelease = (t, j, date, lines, auto) => {
    if (F.txAbsorbUpTo) F.txAbsorbUpTo(t, date);   /* the day's fixed costs go in before pairs leave for stock */
    const W = F.jobArtWip(j.id, pending(t)), A = {}; W.arts.forEach(a => { A[a.key] = a; });
    const pairs = F.sum(lines, l => l.pairs), rid = F.uid(), no = t.no('FGR'), src = { t: 'release', id: rid, no }, jl = [], wipBefore = W.total;
    /* group lines per article (a release can hold the same article twice) */
    const byK = F.by(lines, l => F.key(l.item, l.variant));
    Object.entries(byK).forEach(([k, ls]) => {
      const a = A[k]; if (!a) throw new Error(F.skuLabel(...k.split('|')) + ' is not an article of ' + j.no);
      const p = F.sum(ls, l => l.pairs), P = a.pool, remain = P ? Math.max(P.unrel, p) : Math.max(a.pairs - a.relPairs, p), value = P ? Math.round(P.wip * p / remain) : F.jobRelValue(j.id, a, p, pending(t).logs);
      if (value <= 0) throw new Error(F.skuLabel(...k.split('|')) + ' has no cost in work in progress yet. Issue its materials or allocate costs first.');
      F.split(value, ls.map(l => l.pairs)).forEach((v, i) => { ls[i].value = v; });
      ls.forEach(l => { t.in({ date, item: l.item, variant: l.variant, qty: l.packs, value: l.value, type: auto ? 'FG release (auto)' : 'FG release', src, job: j.id }); jl.push({ a: '1320', dr: l.value, it: l.item }); });
      jl.push({ a: '1310', cr: value, j: j.id, ja: k, memo: 'Released' });
      a.relPairs += p; a.rel += value; a.wip -= value; if (P) { P.wip -= value; P.unrel = Math.max(0, P.unrel - p); P.rel += value; }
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
      const date = j.endDate && j.endDate <= F.today() ? j.endDate : j.lastDate && j.lastDate > F.today() ? j.lastDate : F.today(), cid = F.uid(), src = { t: 'complete', id: cid, no: j.no }, jl = []; if (F.txAbsorbUpTo) F.txAbsorbUpTo(t, date); const W = F.jobArtWip(id, pending(t)), done = W.arts.filter(a => a.relPairs > 0), idle = W.arts.filter(a => !a.relPairs);
      /* WIP of articles never released is shared over released ones by pairs released */
      /* by article number: every released pair of an article ends at the same final cost (all its costs ÷ its released pairs) */
      const ex = done.map(() => 0), base = done.map(a => a.wip); let extra = 0;
      const eqArt = F.setting('jobFinalByArticle') !== false;
      if (eqArt) Object.values(F.by(done.map((a, i) => i), i => done[i].item)).forEach(ix => { const item = done[ix[0]].item, Pc = F.sum(W.arts.filter(a => a.item === item), a => a.pool ? 0 : a.charged) + (done[ix[0]].pool ? done[ix[0]].pool.charged : 0); F.split(Pc, ix.map(i => done[i].relPairs)).forEach((v, n) => { base[ix[n]] = v - done[ix[n]].rel; }); });
      idle.forEach(a => { const sib = done.map((d, i) => d.item === a.item ? d.relPairs : 0); if (eqArt && sib.some(Boolean)) return; const p = a.wip && splitS(a.wip, sib); if (p) p.forEach((v, i) => { ex[i] += v; }); else extra += a.wip; });
      (splitS(extra, done.map(a => a.relPairs)) || done.map(() => 0)).forEach((v, i) => { ex[i] += v; });
      const dr = (o, v) => v >= 0 ? Object.assign(o, { dr: v }) : Object.assign(o, { cr: -v }), cr1310 = a => { if (a.wip) jl.push(dr({ a: '1310', j: id, ja: a.key, memo: 'Released' }, -a.wip)); };
      done.forEach((a, i) => { const amt = base[i] + ex[i]; if (!amt) return cr1310(a); const relPacks = F.sum(F.live('prd_releases').filter(r => r.job === id), r => F.sum(r.lines.filter(l => F.key(l.item, l.variant) === a.key), l => l.packs)), oh = Math.max(0, F.stock(a.item, a.variant).qty), f = Math.min(1, oh / Math.max(1, relPacks)), toStock = Math.round(amt * f), toCos = amt - toStock;
        if (toStock) { t.revalue({ date, item: a.item, variant: a.variant, value: toStock, type: 'job true-up', src, job: id }); jl.push(dr({ a: '1320', it: a.item }, toStock)); } if (toCos) jl.push(dr({ a: '5390', it: a.item }, toCos));
        cr1310(a); });
      idle.forEach(cr1310);
      const je = jl.length ? t.post({ date, narr: 'Job ' + j.no + ' completed — final cost true-up per article', src, lines: jl }) : null;
      t.put('prd_jobs', Object.assign(F.clone(j), { status: 'completed', completed: date, completeJe: je ? je.id : '', completeId: cid }));
      t.note(`<h3>Completing ${j.no}</h3><table><tr><th>Article</th><th class="r">Pairs released</th><th class="r">Final adjustment</th><th class="r">Final cost / pair</th></tr>${done.map((a, i) => `<tr><td>${F.esc(F.skuLabel(a.item, a.variant))}</td><td class="r">${a.relPairs}</td><td class="r">${F.m(base[i] + ex[i])}</td><td class="r">${F.m(Math.round((a.rel + base[i] + ex[i]) / a.relPairs))}</td></tr>`).join('')}</table>`);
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

  /* ---------- per article number (or per colour when set so): cost so far, expected final, breakdown ---------- */
  /* materials of each article: needed by its BOM, issued for it (up to a date), still to issue — v3.29.12/16 */
  F.jobMatState = (id, to) => { const j = F.job(id), W = F.jobArtWip(id);
    return (() => { const arts = W.arts, idx = {}; arts.forEach((a, i) => { idx[a.key] = i; });
      const need = arts.map(() => ({})), mis = {}; let misT = 0;
      (j.lines || []).forEach(l => { const k = F.key(l.item, l.variant || ''), i = idx[k]; if (i == null) return; (F.bomNeed([{ item: l.item, variant: l.variant || '', packs: l.packs || 0 }]) || []).forEach(n => { const x = need[i][n.item] || (need[i][n.item] = { qty: 0, amt: 0, allow: !!n.allow, vars: {} }); if (n.allow) x.amt += n.amt || 0; else { x.qty += n.qty || 0; x.vars[n.variant || ''] = (x.vars[n.variant || ''] || 0) + (n.qty || 0); } });
        const it = F.item(l.item) || {}, mr = F.miscRateOf ? F.miscRateOf(it) * (l.packs || 0) * (it.pack || 1) : 0; if (mr) { mis[k] = (mis[k] || 0) + mr; misT += mr; } });
      /* the job's issue price of each material (value ÷ quantity issued) */
      const ids = new Set(F.rows('prd_issues').filter(x => x.job === id && !['cancelled', 'void'].includes(x.status) && (!to || x.date <= to)).map(x => x.id)), iq = {}, iv = {};
      F.rows('inv_moves').filter(x => ids.has((x.src || {}).id) && (!to || x.date <= to)).forEach(x => { iq[x.item] = (iq[x.item] || 0) - (x.qty || 0); iv[x.item] = (iv[x.item] || 0) - (x.value || 0); });
      const unit = itm => iq[itm] > 1e-9 && iv[itm] > 0 ? iv[itm] / iq[itm] : 0;
      /* quantity per rupee of each issue line — so issued QUANTITIES are followed exactly, whatever the price (v3.29.18) */
      const rq = {}; F.rows('inv_moves').filter(x => ids.has((x.src || {}).id) && (!to || x.date <= to)).forEach(x => { const k = x.src.id + '|' + x.item, r = rq[k] || (rq[k] = { q: 0, v: 0 }); r.q += Math.abs(x.qty || 0); r.v += Math.abs(x.value || 0); });
      const ratio = (sid, it) => { const r = rq[sid + '|' + it]; return r && r.v > 0 ? r.q / r.v : 0; };
      const rootSrc = je => { let x = je, n = 0; while (x && x.src && x.src.t === 'void' && n++ < 5) x = F.get('acc_journal', x.src.id) || null; return (x && x.src) || {}; };
      const whole = itm => { const it = F.item(itm) || {}; return /^(pr|prs|pair|pairs|pc|pcs|piece|pieces|nos|no|each|set|sets|unit|units)$/i.test(String(it.unit || '').trim()); };
      const qv = arts.map(() => ({})), qvV = arts.map(() => ({}));
      const addQ = (i, it, amt, sid) => { const r = ratio(sid, it); if (!r) return; qv[i][it] = (qv[i][it] || 0) + amt * r; qvV[i][it] = (qvV[i][it] || 0) + amt; };
      const rawOf = (i, itm) => { const v = val[i][itm] || 0, vq = qvV[i][itm] || 0, u = unit(itm); let g = (qv[i][itm] || 0) + (u > 0 ? (v - vq) / u : 0); if (whole(itm) && Math.abs(g - Math.round(g)) < 0.02) g = Math.round(g); return Math.max(0, g); };
      const leftOf = (x, g, itm) => { let l = Math.max(0, x.qty - g); if (whole(itm)) l = Math.round(l); else if (l <= Math.max(0.001, x.qty * 0.005)) l = 0; return l; };   /* dust from rounding is not a shortage */
      /* material value that belongs to each article, per material */
      const val = arts.map(() => ({})), untr = arts.map(() => 0), mv = arts.map(() => 0); let mvShared = 0;
      const rootT = je => { let x = je, n = 0; while (x && x.src && x.src.t === 'void' && n++ < 5) x = F.get('acc_journal', x.src.id) || null; return (x && x.src && x.src.t) || ''; };
      /* older add-article entries moved materials to articles without naming the material: rebuild which material from the same entry —
         its pool lines name each material and amount, and they were shared by each article's BOM use (v3.29.19) */
      const LED = F.ledger({ a: '1310', j: id, to }), legacy = {};
      { const byJe = {}; LED.forEach(l => { if (l.memo !== 'Material' || !l.je || rootSrc(l.je).t !== 'jobadd') return; (byJe[l.je.id] = byJe[l.je.id] || []).push(l); });
        Object.entries(byJe).forEach(([jeId, ls]) => { const rec = ls.filter(l => l.ja && !l.it && idx[l.ja] != null), pool = ls.filter(l => l.it && !l.ja); if (!rec.length || !pool.length) return;
          const sgn = rec.reduce((s2, l) => s2 + (l.dr || 0) - (l.cr || 0), 0) >= 0 ? 1 : -1, R = {}; rec.forEach(l => { R[idx[l.ja]] = (R[idx[l.ja]] || 0) + (l.dr || 0) - (l.cr || 0); });
          const P = {}; pool.forEach(l => { P[l.it] = (P[l.it] || 0) + (l.cr || 0) - (l.dr || 0); });
          if (Object.values(R).some(v => v < 0) || Object.values(P).some(v => v < 0)) return;   /* only simple moves of materials to articles are rebuilt */
          const ks = Object.keys(R).map(Number), x = {}; ks.forEach(k => { x[k] = {}; });
          Object.entries(P).forEach(([m, amt]) => { const w = ks.map(k => ((need[k][m] || {}).qty || 0) * (unit(m) || F.avgCost(m, '') || 1)), sw = F.sum(w, v => v); if (sw > 0) ks.forEach((k, q) => { x[k][m] = amt * w[q] / sw; }); });
          for (let it2 = 0; it2 < 30; it2++) { ks.forEach(k => { const t2 = F.sum(Object.values(x[k]), v => v); if (t2 && R[k]) Object.keys(x[k]).forEach(m => { x[k][m] *= R[k] / t2; }); });
            Object.keys(P).forEach(m => { const t2 = F.sum(ks, k => x[k][m] || 0); if (t2) ks.forEach(k => { if (x[k][m]) x[k][m] *= P[m] / t2; }); }); }
          rec.forEach(l => { legacy[l.id || (jeId + '|' + l.ja + '|' + ((l.dr || 0) - (l.cr || 0)))] = true; });
          legacy['§' + jeId] = { x, sgn }; }); }
      Object.keys(legacy).filter(k => k[0] === '§').forEach(k => { const { x } = legacy[k]; Object.entries(x).forEach(([i, ms]) => Object.entries(ms).forEach(([m, v]) => { val[i][m] = (val[i][m] || 0) + v; })); });
      const isLegacy = l => l.je && legacy['§' + l.je.id] && l.ja && !l.it && idx[l.ja] != null;
      LED.forEach(l => { if (l.memo !== 'Material') return; if (isLegacy(l)) return; if (rootSrc(l.je).t === 'recost') return;   /* price correction only — no quantity */ const src = (l.je && l.je.src) || {}; const amt = (l.dr || 0) - (l.cr || 0); if (!amt) return; const i = l.ja != null ? idx[l.ja] : null;
        if (src.t === 'misc' || rootT(l.je) === 'misc') { if (i != null) mv[i] += amt; else mvShared += amt; return; }   /* small materials (glue, thread…) charged at the misc rate — per article too */
        if (l.it) { const rs = rootSrc(l.je), sid = ['issue', 'mreturn'].includes(rs.t) ? rs.id : null;
          if (i != null) { val[i][l.it] = (val[i][l.it] || 0) + amt; if (sid) addQ(i, l.it, amt, sid); } else F.jobArtSplit(amt, 'm:' + l.it, arts).forEach((p, q) => { if (p) { val[q][l.it] = (val[q][l.it] || 0) + p; if (sid) addQ(q, l.it, p, sid); } }); }
        else if (i != null) untr[i] += amt; });
      /* moved to an article without the material named (older add-article entries): spread over that article's own BOM by value */
      arts.forEach((a, i) => { if (!untr[i]) return; const nk = need[i], w = Object.keys(nk).map(itm => nk[itm].allow ? nk[itm].amt : nk[itm].qty * (unit(itm) || F.avgCost(itm, '') || 0)), sw = F.sum(w, x => x);
        if (sw > 0) Object.keys(nk).forEach((itm, q) => { val[i][itm] = (val[i][itm] || 0) + untr[i] * w[q] / sw; }); });
      /* misc charged without an article: spread by each article's misc rate */
      if (mvShared) arts.forEach((a, i) => { if (misT && mis[a.key]) mv[i] += mvShared * mis[a.key] / misT; });
      /* pairs and pieces are counted in whole numbers: what the job got is shared over the articles as whole units that add up to it exactly — never 40.599 pairs (v3.33.0) */
      const WQ = {}, wholeQ = itm => { if (WQ[itm]) return WQ[itm]; const raw = arts.map((a, i) => rawOf(i, itm)), sum = F.sum(raw, x => x), net = iq[itm] || 0, T = Math.abs(net - Math.round(net)) < 1e-6 && Math.abs(sum - net) <= 1 + arts.length * 0.02 ? Math.round(net) : Math.round(sum), g = raw.map(x => Math.floor(x + 0.02)), nd = i => (need[i][itm] || {}).qty || 0; let r = T - F.sum(g, x => x), n = 0;
        while (r > 0 && n++ < 5000) { const c = arts.map((a, i) => i).filter(i => raw[i] > 1e-6 || nd(i) > 0), room = c.filter(i => g[i] + 1 <= nd(i) + 1e-6), L = room.length ? room : c; if (!L.length) break; L.sort((x, y) => (raw[y] - g[y]) - (raw[x] - g[x]) || x - y); g[L[0]]++; r--; }
        while (r < 0 && n++ < 5000) { const L = arts.map((a, i) => i).filter(i => g[i] > 0).sort((x, y) => (raw[x] - g[x]) - (raw[y] - g[y]) || x - y); if (!L.length) break; g[L[0]]--; r++; }
        return WQ[itm] = g; };
      const gotOf = (i, itm) => whole(itm) ? wholeQ(itm)[i] : rawOf(i, itm);
      const fn = key => { const i = idx[key]; if (i == null) return 0; const nk = need[i]; let r = 0;
        Object.keys(nk).forEach(itm => { const x = nk[itm], v = Math.max(0, val[i][itm] || 0);
          if (x.allow) { r += Math.max(0, x.amt - v); return; }
          const got = gotOf(i, itm), left = leftOf(x, got, itm); if (left <= 1e-9) return;
          Object.entries(x.vars).forEach(([vr, q]) => { r += left * q / x.qty * F.avgCost(itm, vr); }); });
        if (mis[key]) r += Math.max(0, mis[key] - mv[i]); return Math.round(r); };
      /* per material of the article's BOM: needed, issued for it, still to issue (v3.29.14) */
      fn.detail = key => { const i = idx[key]; if (i == null) return []; const nk = need[i], out = [];
        Object.keys(nk).forEach(itm => { const x = nk[itm], v = Math.max(0, val[i][itm] || 0), u = unit(itm);
          if (x.allow) { out.push({ item: itm, allow: true, needAmt: x.amt, issV: v, leftV: Math.max(0, x.amt - v) }); return; }
          const got = gotOf(i, itm), left = leftOf(x, got, itm); let leftV = 0; Object.entries(x.vars).forEach(([vr, q]) => { leftV += left * q / x.qty * F.avgCost(itm, vr); });
          out.push({ item: itm, need: x.qty, iss: got, left, issV: v, leftV, whole: whole(itm), vars: x.vars }); });
        if (mis[key]) out.push({ misc: true, needAmt: mis[key], issV: Math.max(0, mv[i]), leftV: Math.max(0, mis[key] - mv[i]) });
        return out; };
      /* rupees of each whole-unit material by whole units: how far each article's share is from its own whole quantity */
      fn.wholeDiff = () => { const out = []; Object.keys(iq).filter(m => whole(m) && iq[m] > 0).forEach(m => { const g = wholeQ(m), cur = arts.map((a, i) => Math.round(val[i][m] || 0)), tot = F.sum(cur, x => x); if (!(tot > 0) || !F.sum(g, x => x)) return; const tg = F.split(tot, g), d = arts.map((a, i) => ({ key: a.key, d: tg[i] - cur[i] })).filter(x => x.d); if (d.some(x => Math.abs(x.d) > 2)) out.push({ item: m, rows: d }); }); return out; };
      fn.misLeft = key => { const i = idx[key]; return i == null || !mis[key] ? 0 : Math.round(Math.max(0, mis[key] - mv[i])); };   /* small materials (misc rate) still to charge */
      return fn; })();
  };
  F.jobArticleGroups = id => {
    const j = F.job(id), W = F.jobArtWip(id), logs = F.live('prd_logs').filter(l => l.job === id), S = F.jobColourStatus ? F.jobColourStatus(id) : {};
    /* labour still to do = process rate × pairs − piece work already entered (daily salaries are not piece work) */
    const pieceOf = key => F.sum(logs.filter(l => !(F.topSkip && F.topSkip(l)) && F.key(l.item, l.variant || (F.soleVariant ? F.soleVariant(id, l.item) : '') || '') === key), l => l.std != null ? l.std : (l.amount || 0));   /* the standard value of the work done (pay may have been changed) */
    /* materials still to issue, PER ARTICLE (v3.29.12): what this article's BOM needs, less what was really issued FOR THIS ARTICLE.
       Issues split over the articles that share them (by BOM use), issues tagged to an article, and materials moved to an article
       when articles were added — all followed into each article. An article added with "own materials" that got none issued
       needs its whole BOM (before, the job-wide totals hid that: B5512 showed 79/pair instead of 439). */
    const RM = F.jobMatState(id);
    const one = (a, it, bomP, lab) => { const charged = a.Material + a.Labour + a.Overhead + a.Adjustment, remLab = Math.max(0, lab * a.pairs - pieceOf(a.key)), remMat = RM(a.key), remMis = RM.misLeft(a.key);
      return { key: a.key, remMis, va: F.variant(a.variant) || {}, pairs: a.pairs, packs: a.packs, relPairs: a.relPairs, rel: a.rel, wip: a.wip, mat: a.Material, labour: a.Labour, oh: a.Overhead + a.Adjustment, charged, perPair: Math.round(charged / Math.max(1, a.pairs)), remLab, remMat, est: Math.round((charged + remLab + remMat) / Math.max(1, a.pairs)), wipPair: a.wipPair, st: S[a.key] }; };
    return Object.values(F.by(W.arts, a => a.item)).map(g => { const a0 = g[0], it = a0.it || {}, bomP = (it.bom || []).length ? F.bomCostPair(it) : 0, lab = F.labourPerPair ? F.labourPerPair(a0.item, j.date) : 0;
      const colours = g.map(a => one(a, it, bomP, lab)), s = f => F.sum(colours, f), pairs = s(c => c.pairs), mat = s(c => c.mat), labour = s(c => c.labour), oh = s(c => c.oh), charged = mat + labour + oh;
      const remLab = s(c => c.remLab), remMat = s(c => c.remMat), keys = new Set(g.map(a => a.key)), det = { Material: {}, Labour: {}, Overhead: {}, Adjustment: {} };
      const mr = {}; g.forEach(a => RM.detail(a.key).forEach(d => { const k = d.misc ? '§misc' : d.item, x = mr[k] || (mr[k] = { item: d.item, misc: !!d.misc, allow: !!d.allow, need: 0, iss: 0, left: 0, needAmt: 0, issV: 0, leftV: 0 }); ['need', 'iss', 'left', 'needAmt', 'issV', 'leftV'].forEach(f => { x[f] += d[f] || 0; }); }));
      const matRows = Object.values(mr);
      g.forEach(a => Object.keys(det).forEach(c => Object.entries((a.det || {})[c] || {}).forEach(([lab, v]) => { det[c][lab] = (det[c][lab] || 0) + v; })));
      return { id: id + '|' + a0.item, item: a0.item, it, g, colours, pairs, packs: s(c => c.packs), relPairs: s(c => c.relPairs), rel: s(c => c.rel), wip: s(c => c.wip), mat, labour, oh, charged, perPair: Math.round(charged / Math.max(1, pairs)),
        bomP, lab, stdPair: bomP + lab, remLab, remMat, remMis: s(c => c.remMis), matRows, est: Math.round((charged + remLab + remMat) / Math.max(1, pairs)), sellPair: it.price && it.pack ? Math.round(it.price / it.pack) : 0, logs: logs.filter(l => keys.has(F.key(l.item, l.variant || (F.soleVariant ? F.soleVariant(id, l.item) : '') || ''))), det };
    });
  };
  /* each colour with its production status: ● green complete · ● amber part made · ● grey not started · ● blue released */
  const colourChips = r => { const S = F.jobColourStatus ? F.jobColourStatus(r.id.split('|')[0]) : {};
    return r.colours.map(c => { const st = S[c.key]; return `<span class="sm" style="white-space:nowrap" title="${st ? F.esc(st.tip) : ''}">${st ? `<i class="sdot ${st.cls}"></i>` : ''}${c.va.color ? F.esc(c.va.color) : 'no colour'} ${st && st.cls === 's-part' ? `<b>${st.fin}</b>/` : ''}${c.pairs}</span>`; }).join(' · ')
      + (F.jobArtStatusLine ? F.jobArtStatusLine(r, S) : ''); };
  const dot = st => st ? `<i class="sdot ${st.cls}" title="${F.esc(st.tip)}"></i>` : '';
  F.jobArtTable = (id, open) => { const R = F.jobArticleGroups(id), m = F.m, tot = f => F.sum(R, f);
    const head = '<tr><th>Article / colour</th><th class="r">Pairs</th><th class="r">Finished</th><th class="r">Released</th><th class="r">Material</th><th class="r">Labour</th><th class="r">Overheads</th><th class="r">Cost so far</th><th class="r">Per pair so far</th><th class="r">Expected final / pair</th><th class="r">Standard</th><th class="r">Sell / pair</th><th class="r">Margin / pair</th><th></th></tr>';
    const fin = c => c.st ? c.st.fin : 0;
    const body = R.map(r => `<tr class="artrow"><td><b>${F.esc(r.it.code || '')}</b> ${F.esc(r.it.name || '')}<br><small class="muted">${F.esc(r.it.sub || '')}</small>${F.jobArtStatusLine ? F.jobArtStatusLine(r, Object.fromEntries(r.colours.map(c => [c.key, c.st]))) : ''}</td><td class="r"><b>${r.pairs}</b></td><td class="r">${F.sum(r.colours, fin)}</td><td class="r">${r.relPairs}${r.rel ? `<br><small class="muted">${m(r.rel)}</small>` : ''}</td><td class="r">${m(r.mat)}</td><td class="r">${m(r.labour)}</td><td class="r">${m(r.oh)}</td><td class="r"><b>${m(r.charged)}</b></td><td class="r"><b>${m(r.perPair)}</b></td><td class="r"><b>${m(r.est)}</b>${r.remLab + r.remMat ? `<br><small class="muted">+${m(Math.round((r.remLab + r.remMat) / Math.max(1, r.pairs)))} to come</small>` : ''}</td><td class="r">${r.stdPair ? m(r.stdPair) : '—'}</td><td class="r">${r.sellPair ? m(r.sellPair) : '—'}</td><td class="r">${r.sellPair ? `<span class="${r.sellPair < r.est ? 'bad' : 'good'}">${m(r.sellPair - r.est)}</span>` : ''}</td><td><button class="btn sm" data-act="jaBreak" data-id="${r.id}">Breakdown</button></td></tr>`
      + r.colours.map(c => `<tr class="colrow"><td style="padding-left:22px">${dot(c.st)}${F.esc(c.va.color || 'no colour')} <small class="muted">${c.st ? c.st.label : ''}</small>${F.topChips ? F.topChips(id, c.key, c.pairs) : ''}</td><td class="r">${c.pairs}</td><td class="r">${fin(c)}</td><td class="r">${c.relPairs || ''}</td><td class="r">${m(c.mat)}</td><td class="r">${m(c.labour)}</td><td class="r">${m(c.oh)}</td><td class="r">${m(c.charged)}</td><td class="r">${m(c.perPair)}</td><td class="r">${m(c.est)}</td><td></td><td></td><td></td><td></td></tr>`).join('')).join('');
    const foot = `<tr class="tot"><td>Job total</td><td class="r">${tot(r => r.pairs)}</td><td class="r">${tot(r => F.sum(r.colours, fin))}</td><td class="r">${tot(r => r.relPairs)}</td><td class="r">${m(tot(r => r.mat))}</td><td class="r">${m(tot(r => r.labour))}</td><td class="r">${m(tot(r => r.oh))}</td><td class="r">${m(tot(r => r.charged))}</td><td></td><td></td><td></td><td></td><td></td><td></td></tr>`;
    return `<div class="tw"><table class="tbl jart">${head}${body}${foot}</table></div>${F.jobStatusLegend ? F.jobStatusLegend() : ''}
      <p class="muted sm"><b>Article row</b> = all its colours together. <b>Colour rows</b> = each colour's own actual cost so far — a colour not made yet has no piece work yet, so it shows less. <b>Expected final</b> adds the labour of operations not done yet (process rates) and BOM materials not issued yet${open ? ', plus the daily fixed costs of the coming days' : ''}; it is the same per pair for every colour of an article. A release takes the colour's own cost so far; at <b>Complete job</b> every pair of an article is set to the same final cost (all its costs ÷ its pairs).</p>`; };
  F.act.jaCostBy = () => { if (!F.ask(F.costByArticle() ? 'Cost each colour apart?\n\nColours that had more work so far will show a higher cost per pair.' : 'Cost by article number?\n\nAll colours of an article share one cost per pair (recommended).')) return; F.run('jacb', t => { t.put('sys_settings', Object.assign(F.clone(F.get('sys_settings', 'main') || { id: 'main' }), { jobCostBy: F.costByArticle() ? 'colour' : 'article' })); t.audit('settings', 'sys_settings', 'jobCostBy', ''); }, 'Saved').then(() => F.render()); };
  F.act.jaBreak = rid => { const [jid] = rid.split('|'), j = F.job(jid), r = F.jobArticleGroups(jid).find(x => x.id === rid); if (!r) return;
    const pp = v => F.m(Math.round(v / Math.max(1, r.pairs))), sec = (title, cat, col) => { const e = Object.entries(r.det[cat] || {}).filter(x => x[1]).sort((a, b) => b[1] - a[1]), tot = F.sum(e, x => x[1]); if (!e.length && cat !== 'Material' && cat !== 'Labour') return '';
      return `<tr class="grp"><td colspan="3" style="color:${col}"><b>${title}</b></td></tr>` + (e.length ? e.map(([lab, v]) => `<tr><td>${F.esc(lab)}${cat === 'Labour' && /^Piece work · /.test(lab) ? ` <small class="muted">${F.qf(F.sum(r.logs.filter(l => ((F.get('mst_operations', l.op) || {}).name) === lab.slice(13)), l => l.pairs))} pair-ops</small>` : ''}</td><td class="r">${F.m(v)}</td><td class="r">${pp(v)}</td></tr>`).join('') : '<tr><td class="muted">nothing yet</td><td></td><td></td></tr>') + `<tr class="sub"><td>${title} total</td><td class="r">${F.m(tot)}</td><td class="r"><b>${pp(tot)}</b></td></tr>`; };
    const body = `<p><b>${F.esc(r.it.code || '')}</b> ${F.esc(r.it.name || '')} · ${F.esc(j.no)} · <b>${r.pairs}</b> planned pairs · released ${r.relPairs}</p>
      <table class="tbl" style="margin-bottom:10px"><tr><th>Colour</th><th class="r">Pairs</th><th class="r">Finished</th><th class="r">Cost so far</th><th class="r">Per pair so far</th><th class="r">Expected final / pair</th></tr>${r.colours.map(c => `<tr><td>${dot(c.st)}${F.esc(c.va.color || 'no colour')} <small class="muted">${c.st ? c.st.label : ''}</small></td><td class="r">${c.pairs}</td><td class="r">${c.st ? c.st.fin : ''}</td><td class="r">${F.m(c.charged)}</td><td class="r">${F.m(c.perPair)}</td><td class="r">${F.m(c.est)}</td></tr>`).join('')}</table>
      ${(() => { const R = r.matRows || []; if (!R.length) return ''; const q = v => F.qf(Math.round(v * 1000) / 1000);
        const chip = x => { const n = x.misc || x.allow ? x.needAmt : x.need, d = x.misc || x.allow ? x.issV : x.iss; if (d <= 0) return '<span class="bd r">not issued</span>'; if ((x.misc || x.allow ? x.leftV : x.left) <= Math.max(0.0005 * n, x.misc || x.allow ? 50 : 0.0005)) return '<span class="bd g">✓ issued</span>'; return '<span class="bd y">part issued</span>'; };
        const rows = R.sort((a, b) => (a.misc ? 1 : 0) - (b.misc ? 1 : 0) || (b.issV + b.leftV) - (a.issV + a.leftV)).map(x => { const it = x.misc ? null : F.item(x.item) || {};
          return x.misc || x.allow ? `<tr><td>${x.misc ? 'Small materials (misc rate: glue, thread…)' : F.esc(it.name || it.code || '')} <small class="muted">Rs amount</small></td><td class="r">${F.m(x.needAmt)}</td><td class="r">—</td><td class="r">—</td><td class="r">${F.m(x.issV)}</td><td class="r">${F.m(x.leftV)}</td><td>${chip(x)}</td></tr>`
            : `<tr><td>${F.esc(it.name || it.code || '')} <small class="muted">${F.esc(it.unit || '')}</small></td><td class="r">${q(x.need)}</td><td class="r">${q(x.iss)}</td><td class="r">${x.left > 0.0005 ? '<b>' + q(x.left) + '</b>' : '0'}</td><td class="r">${F.m(x.issV)}</td><td class="r">${F.m(x.leftV)}</td><td>${chip(x)}</td></tr>`; }).join('');
        return `<table class="tbl" style="margin-bottom:10px"><tr><th>Materials by BOM — for ${r.pairs} pairs</th><th class="r">Needed</th><th class="r">Issued</th><th class="r">Still to issue</th><th class="r">Issued Rs</th><th class="r">Still to issue Rs</th><th>Status</th></tr>${rows}
          <tr class="sub"><td><b>Total</b></td><td></td><td></td><td></td><td class="r"><b>${F.m(F.sum(R, x => x.issV))}</b></td><td class="r"><b>${F.m(F.sum(R, x => x.leftV))}</b></td><td></td></tr></table>`; })()}
      <table class="tbl"><tr><th>Article cost so far (${F.fd(F.today())})</th><th class="r">Amount</th><th class="r">Per pair</th></tr>${sec('Materials', 'Material', '#5b8def')}${sec('Labour', 'Labour', '#f59f00')}${sec('Overheads', 'Overhead', '#7048e8')}${sec('Adjustments', 'Adjustment', '#868e96')}
      <tr class="grp"><td><b>Total so far</b></td><td class="r"><b>${F.m(r.charged)}</b></td><td class="r"><b>${F.m(r.perPair)}</b></td></tr>
      <tr><td>+ Labour still to do (operations not done yet, at process rates)</td><td class="r">${F.m(r.remLab)}</td><td class="r">${pp(r.remLab)}</td></tr>
      <tr><td>+ Materials still to issue (BOM)</td><td class="r">${F.m(r.remMat)}</td><td class="r">${pp(r.remMat)}</td></tr>
      <tr class="grp"><td><b>Expected final cost</b>${j.status === 'open' ? ' <small class="muted">+ daily fixed costs of the coming days</small>' : ''}</td><td class="r"><b>${F.m(r.charged + r.remLab + r.remMat)}</b></td><td class="r"><b>${F.m(r.est)}</b></td></tr>
      ${r.stdPair ? `<tr><td>Standard (BOM ${F.m(r.bomP)} + labour ${F.m(r.lab)})</td><td></td><td class="r">${F.m(r.stdPair)}</td></tr>` : ''}${r.sellPair ? `<tr><td>Selling price</td><td></td><td class="r">${F.m(r.sellPair)}</td></tr><tr><td><b>Margin on expected cost</b></td><td></td><td class="r"><b class="${r.sellPair < r.est ? 'bad' : 'good'}">${F.m(r.sellPair - r.est)}</b> <small>${F.pct(r.sellPair - r.est, r.sellPair)}</small></td></tr>` : ''}
      <tr class="grp"><td>Released to stock</td><td class="r">${F.m(r.rel)}</td><td class="r">${r.relPairs} prs</td></tr><tr><td>Still in the job</td><td class="r">${F.m(r.wip)}</td><td class="r">${r.wipPair ? F.m(r.wipPair) + ' / pair not released' : ''}</td></tr></table>
      <p class="muted sm">Article per pair = amount ÷ ${r.pairs} planned pairs of all colours. At Complete job every pair of this article gets the same final cost.</p>`;
    F.modal('Cost breakdown — ' + (r.it.code || r.it.name || ''), body, `<button class="btn" data-act="jaBreakPrint" data-id="${rid}">Print</button><button class="btn p" data-act="close">Close</button>`, 'lg'); };
  F.act.jaBreakPrint = rid => { const m = F.$('mw'), b = m && m.querySelector('.mb, .modal-body') || m; F.print('COST BREAKDOWN', b ? b.innerHTML : ''); };
})(window.F);
