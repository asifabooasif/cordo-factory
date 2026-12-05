/* ============================================================================
   JOB COST ALLOCATION (the job-tagging feature), done the professional way.

   1. Every expense / wage / salary / overhead posts to its own expense account
      exactly like any accounting package (Dr expense, Cr cash/bank/payable).
   2. Tagging a PRODUCTION cost (direct material, direct labour, factory
      overhead) to jobs creates an allocation record AND, in the same commit,
      one absorption entry:  Dr 1310 WIP (job)  /  Cr 5291 Costs absorbed.
      So WIP, the balance sheet, the P&L and each job's cost sheet always agree.
   3. Allocations of one cost must total exactly 100% of it. A cost can be
      allocated once; re-allocating cancels the old allocation first.
   4. Cancelling the source document cancels its allocations automatically.
   5. Administration, selling and finance costs can never be job cost (IAS 2).
   ============================================================================ */
(F => {
  const prodAcc = code => { const a = F.acct(code); return a && a.type === 'expense' && F.isProdNature(a.nature) ? a : null; };
  F.catOfAcc = code => { const a = F.acct(code) || {}; return a.nature === 'dm' ? 'Material' : a.nature === 'dl' ? 'Labour' : 'Overhead'; };

  /* production-cost debits of an entry, by expense account */
  F.absorbedHeads = () => [];   /* set by the fixed-cost module: heads charged to jobs by the daily fixed rate */
  F.allocBase = je => { const m = {}, ab = F.absorbedHeads(); (je.lines || []).forEach(l => { if (ab.includes(l.a)) return; if (l.dr && prodAcc(l.a)) m[l.a] = (m[l.a] || 0) + l.dr; if (l.cr && prodAcc(l.a)) m[l.a] = (m[l.a] || 0) - l.cr; }); Object.keys(m).forEach(k => { if (m[k] <= 0) delete m[k]; }); return m; };
  F.allocsOf = jeId => F.live('prd_alloc').filter(a => a.srcJe === jeId);
  F.allocated = jeId => F.sum(F.allocsOf(jeId), a => a.amount);
  F.openJobs = () => F.rows('prd_jobs').filter(j => j.status === 'open').sort((a, b) => a.no.localeCompare(b.no));

  /* entries carrying production cost that is not (fully) allocated yet = the overhead pool */
  F.unallocated = (from, to) => F.rows('acc_journal').filter(j => !j.void && j.src && j.src.t !== 'void' && j.src.t !== 'alloc' && (!from || j.date >= from) && (!to || j.date <= to))
    .map(j => { const b = F.allocBase(j), tot = F.sum(Object.values(b)); return { je: j, base: b, total: tot, done: F.allocated(j.id) }; })
    .filter(x => x.total > 0 && x.done < x.total);

  /* shares: [{job, w}] — weights (percent, amount or pairs). Splits each expense head over the jobs. */
  F.txAllocate = (t, je, shares, note) => {
    const base = F.allocBase(je), heads = Object.keys(base), total = F.sum(Object.values(base));
    if (!total) throw new Error('This entry has no direct material, direct labour or factory overhead to allocate');
    shares = (shares || []).filter(s => s.job && s.w > 0);
    if (!shares.length) throw new Error('Choose at least one job');
    const jobs = shares.map(s => F.job(s.job));
    jobs.forEach(j => { if (!j) throw new Error('Job not found'); if (j.status !== 'open') throw new Error('Job ' + j.no + ' is ' + j.status + '. Costs can only be allocated to open jobs.'); });
    /* cancel any earlier allocation of this entry */
    F.allocsOf(je.id).forEach(a => t.voidAlloc(a));
    const lines = [], recs = [];
    shares.forEach(s => { if (s.art) { const j = F.job(s.job); if (!j.lines.some(l => F.key(l.item, l.variant) === s.art)) throw new Error(F.skuLabel(...s.art.split('|')) + ' is not an article of ' + j.no); } });
    heads.forEach(h => {
      const parts = F.split(base[h], shares.map(s => s.w));
      parts.forEach((amt, i) => { if (!amt) return; recs.push({ job: shares[i].job, art: shares[i].art || '', head: h, cat: F.catOfAcc(h), amount: amt }); });
    });
    /* one WIP line per job × cost type × article (article '' = whole job) */
    const byJob = F.by(recs, r => r.job + '#' + r.cat + '#' + r.art);
    Object.keys(byJob).forEach(k => { const [job, cat, art] = k.split('#'); const ln = { a: '1310', dr: F.sum(byJob[k], r => r.amount), j: job, memo: cat }; if (art) ln.ja = art; lines.push(ln); });
    lines.push({ a: '5291', cr: total, memo: 'Absorbed into WIP' });
    const aje = t.post({ date: je.date, narr: 'Job cost allocation of ' + je.no + (note ? ' — ' + note : ''), src: { t: 'alloc', id: je.id, no: je.no }, lines });
    recs.forEach(r => t.put('prd_alloc', Object.assign(r, { date: je.date, srcJe: je.id, srcNo: je.no, srcNarr: je.narr, je: aje.id, void: false })));
    return recs;
  };

  /* per-line allocation: recs [{job, head, amount}] → one absorption entry + one record each */
  F.txAllocateLines = (t, je, recs, note) => {
    recs = recs.filter(r => r.job && r.amount > 0); if (!recs.length) return [];
    recs.forEach(r => { const j = F.job(r.job); if (!j || j.status !== 'open') throw new Error('Job ' + (j ? j.no : '?') + ' is not open'); r.cat = F.catOfAcc(r.head); });
    const by = F.by(recs, r => r.job + '#' + r.cat + '#' + (r.art || '')), lines = Object.keys(by).map(k => { const [job, cat, art] = k.split('#'); const ln = { a: '1310', dr: F.sum(by[k], r => r.amount), j: job, memo: cat }; if (art) ln.ja = art; return ln; });
    lines.push({ a: '5291', cr: F.sum(recs, r => r.amount), memo: 'Absorbed into WIP' });
    const aje = t.post({ date: je.date, narr: 'Job cost allocation of ' + je.no + (note ? ' — ' + note : ''), src: { t: 'alloc', id: je.id, no: je.no }, lines });
    recs.forEach(r => t.put('prd_alloc', { job: r.job, art: r.art || '', head: r.head, cat: r.cat, amount: r.amount, date: je.date, srcJe: je.id, srcNo: je.no, srcNarr: je.narr, je: aje.id, void: false }));
    return recs;
  };
  /* read an allocation widget (see F.allocUI) into shares */
  F.readAlloc = (pfx, amount) => {
    const mode = F.val(pfx + '_mode');
    if (!mode || mode === 'none') return null;
    if (mode === 'one') { const j = F.val(pfx + '_job'); if (!j) throw new Error('Choose the job for this cost'); return [{ job: j, w: 1 }]; }
    if (mode === 'arts') { const j = F.val(pfx + '_ajob'); if (!j) throw new Error('Choose the job'); const rows = F.$$('.' + pfx + '_art').filter(x => x.checked).map(x => ({ job: j, art: x.value, w: Math.round((parseFloat((F.$$('.' + pfx + '_aw').find(y => y.dataset.a === x.value) || {}).value) || 0) * 1000) })).filter(r => r.w > 0); if (!rows.length) throw new Error('Tick at least one article and give it a share'); return rows; }
    if (mode === 'pairs') { const js = F.openJobs(); if (!js.length) throw new Error('There are no open jobs'); return js.map(j => ({ job: j.id, w: Math.max(1, (j.pairs || 0) - F.jobReleased(j.id)) })); }
    const rows = F.$$('[data-alrow="' + pfx + '"]').map(r => ({ job: r.querySelector('[data-k=job]').dataset.value || r.querySelector('[data-k=job]').value, v: parseFloat(r.querySelector('[data-k=v]').value) || 0 })).filter(r => r.job && r.v > 0);
    if (!rows.length) throw new Error('Add at least one job to the split');
    if (new Set(rows.map(r => r.job)).size !== rows.length) throw new Error('A job appears twice in the split');
    if (mode === 'pct') { const s = Math.round(F.sum(rows, r => r.v) * 100); if (s !== 10000) throw new Error('Split percentages must total 100% (now ' + (s / 100) + '%)'); return rows.map(r => ({ job: r.job, w: Math.round(r.v * 100) })); }
    if (mode === 'amt') { const s = F.sum(rows, r => F.c(r.v)); if (amount != null && s !== amount) throw new Error('Split amounts must total ' + F.m(amount) + ' (now ' + F.m(s) + ')'); return rows.map(r => ({ job: r.job, w: F.c(r.v) })); }
    return null;
  };

  /* ---------------- job figures ---------------- */
  F.jobCost = jid => {
    const ls = F.ledger({ a: '1310', j: jid }), out = { Material: 0, Labour: 0, Overhead: 0, Adjustment: 0, Released: 0 };
    ls.forEach(l => { if (l.memo === 'Released') out.Released += l.cr - l.dr; else if (out[l.memo] != null) out[l.memo] += l.dr - l.cr; else out.Adjustment += l.dr - l.cr; });
    out.charged = out.Material + out.Labour + out.Overhead + out.Adjustment;
    out.wip = out.charged - out.Released;
    return out;
  };
  /* pairs released per job (from releases) */
  F.jobReleased = jid => F.sum(F.live('prd_releases').filter(r => r.job === jid), r => r.pairs);
})(window.F);
