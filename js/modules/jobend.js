/* CORDO — complete a job ON THE DAY THE WORK ENDED (v3.29.21).
   Entries are often typed days later. The job can be completed with its real last day:
   1 · the job gets an end day (endDate) — from the next day it gets no fixed costs and no wages, and no new work or issues;
   2 · daily fixed costs and wages already charged to it after that day are moved to the jobs still open (Brain fixes);
   3 · the job is completed with the final true-up dated on that day.
   Loaded after jobarts.js / issuefor.js. */
(F => {
  const esc = F.esc;
  /* the last day anything was done on the job: production, issues / returns, finished goods released */
  F.jobLastWork = id => { let d = ''; [['prd_logs', 'job'], ['prd_issues', 'job'], ['prd_releases', 'job']].forEach(([c, k]) => F.live(c).filter(r => r[k] === id && r.status !== 'cancelled').forEach(r => { if (r.date > d) d = r.date; })); return d; };
  /* what was charged to the job after a day (fixed costs, wages, anything on 1310 for this job) */
  F.jobChargedAfter = (id, day) => F.lines().filter(l => l.a === '1310' && l.j === id && l.date > day && !/Released/.test(l.memo || ''));

  /* ── pairs planned but never made (v3.29.22) ────────────────────────────────────
     made = pairs at the article's last operation (or released, if more). Pairs not made come out of the plan,
     and what was issued for them goes back: BOM materials to the main stock (MRN, at the job's issue cost) and the
     misc (small materials) to the misc stock (MSR) — both taken from that article only. */
  const whole = u => /^(pair|prs|pcs|piece|pieces|nos|no|set|unit)s?$/i.test(String(u || '').trim());
  const q3 = v => Math.round(v * 1000) / 1000;
  F.jobNotMade = id => { const j = F.job(id); if (!j) return [];
    const W = F.jobArtWip(id), S = F.jobMatState ? F.jobMatState(id) : null, logs = F.live('prd_logs').filter(l => l.job === id && l.status !== 'cancelled');
    return (W.arts || []).map(a => { const it = F.item(a.item) || {}, pk = it.pack || 1, rt = F.routingOf ? F.routingOf(a.item) : [], lastOp = rt[rt.length - 1];
      const byOp = {}; logs.filter(l => l.item === a.item && (l.variant || '') === (a.variant || '')).forEach(l => { byOp[l.op] = (byOp[l.op] || 0) + (l.pairs || 0); });
      const fin = lastOp ? byOp[lastOp] || 0 : 0, made = Math.max(fin, a.relPairs || 0), most = Math.max(0, ...Object.values(byOp)), cutPacks = Math.floor(Math.max(0, a.pairs - made) / pk);
      if (cutPacks <= 0 || cutPacks * pk >= a.pairs) return null;   /* nothing to take out — or nothing made at all (delete the article instead) */
      const cutPairs = cutPacks * pk, keep = a.pairs - cutPairs, f = a.pairs ? keep / a.pairs : 0, mats = []; let misc = 0;
      (S ? S.detail(a.key) : []).forEach(d => {
        if (d.misc) { misc += Math.max(0, Math.round((d.issV || 0) - (d.needAmt || 0) * f)); return; }
        const u = (F.item(d.item) || {}).unit; let q = (d.iss || 0) - (d.need || 0) * f; q = whole(u) ? Math.floor(q + 1e-6) : q3(q); if (q > 0.0005) mats.push({ item: d.item, variant: d.variant || '', qty: q, unit: u }); });
      return { key: a.key, item: a.item, variant: a.variant, label: F.skuLabel(a.item, a.variant), pk, pairs: a.pairs, made, cutPacks, cutPairs, keep, partly: most > made ? most - made : 0, mats, misc };
    }).filter(Boolean);
  };
  /* take the pairs out and return what was issued for them — inside one transaction */
  F.txJobCut = (t, id, date, rows, note) => {
    const j = F.clone(F.job(id)); if (!j || j.status !== 'open') throw new Error('Job is not open');
    const issued = {}; F.live('prd_issues').filter(i => i.job === id && i.status !== 'cancelled').forEach(i => i.lines.forEach(l => { const k = F.key(l.item, l.variant); issued[k] = (issued[k] || 0) + (i.kind === 'return' ? -1 : 1) * l.qty; }));
    const out = [];
    rows.forEach(r => {
      const lines = r.mats.map(m => Object.assign({}, m, { qty: Math.min(m.qty, q3(issued[F.key(m.item, m.variant)] || 0)) })).filter(m => m.qty > 0.0005);
      lines.forEach(m => { issued[F.key(m.item, m.variant)] -= m.qty; });
      let no = '', ms = null;
      if (lines.length) { const tags = {}; lines.forEach(m => { tags[m.item] = [{ key: r.key, w: 1 }]; }); const keep = F.S._issTag; F.S._issTag = { job: id, tags, ret: true };
        try { no = F.txIssue(t, F.job(id), date, lines.map(m => ({ item: m.item, variant: m.variant, qty: m.qty })), 'return', r.cutPairs + ' pairs of ' + r.label + ' not made' + (note ? ' · ' + note : '')); } finally { F.S._issTag = keep; } }
      if (r.misc > 0 && F.txMisc) { const got = F.miscCharged(id); const amt = Math.min(r.misc, got); if (amt > 0) ms = F.txMisc(t, F.job(id), date, [{ art: r.key, amt }], 'return', r.cutPairs + ' pairs of ' + r.label + ' not made'); }
      const l = j.lines.find(x => F.key(x.item, x.variant) === r.key); if (l) { l.packs -= r.cutPacks; if (l.packs <= 0) j.lines = j.lines.filter(x => x !== l); }
      out.push({ key: r.key, packs: r.cutPacks, pairs: r.cutPairs, mrn: no, msr: ms ? ms.no : '', misc: ms ? ms.amt : 0 });
    });
    j.pairs = F.sum(j.lines, l => l.packs * ((F.item(l.item) || {}).pack || 1));
    j.changes = (j.changes || []).concat([{ id: F.uid(), date, kind: 'cut', note: note || '', cuts: out, by: F.user || '' }]);
    t.put('prd_jobs', j); t.audit('edit', 'prd_jobs', j.no, 'pairs not made taken out: ' + out.map(o => o.pairs + ' × ' + F.skuLabel(...o.key.split('|')) + (o.mrn ? ' (' + o.mrn + (o.msr ? ', ' + o.msr : '') + ')' : '')).join(', '));
    return out;
  };
  const cutTable = (rows, d) => !rows.length ? '' : `<div class="card"><h3>Pairs planned but not made</h3><p class="sm">Tick to take them out of the job and return what was issued for them: BOM materials to the main stock and the small materials (misc) to the misc stock — at the cost they went into the job.</p>
    <table class="tbl"><tr><th></th><th>Article</th><th class="r">Planned</th><th class="r">Made</th><th class="r">Take out</th><th>Goes back to stock</th></tr>${rows.map((r, i) => `<tr><td><input type="checkbox" class="je_cut" data-i="${i}" ${r.partly ? '' : 'checked'}></td><td>${esc(r.label)}${r.partly ? `<br><small class="bad">⚠ ${r.partly} of these pairs were partly worked — their materials may already be cut/used. Tick only if the materials are still whole.</small>` : ''}</td><td class="r">${r.pairs}</td><td class="r">${r.made}</td><td class="r"><b>${r.cutPairs}</b> (${r.cutPacks} packs)</td><td class="sm">${r.mats.map(m => `${esc((F.item(m.item) || {}).name || F.skuLabel(m.item, m.variant))} ${F.qf(m.qty)} ${esc(m.unit || '')}`).join(' · ') || '—'}${r.misc ? ` · <b>misc Rs ${F.m(r.misc)}</b>` : ''}</td></tr>`).join('')}</table></div>`;

  const base = id => F.act.jobComplete(id);   /* the plain completion (dated today) */
  F.act.jobCompleteAsk = id => {
    const j = F.job(id); if (!j || j.status !== 'open') return base(id);
    if (!F.jobReleased(id)) return base(id);
    const last = F.jobLastWork(id) || j.date, T = F.today(), def = last;
    const cuts = F.jobNotMade(id); F.S._jeCut = { id, rows: cuts };
    if (last >= T && !cuts.length) return base(id);   /* work entered up to today (or later), every planned pair made — complete as before */
    F.modal('Complete ' + j.no, `<p>On which day did the work on <b>${esc(j.no)}</b> end?</p>
      <label>Finish day <input type="date" id="je_d" value="${def > T ? T : def}" min="${last > T ? T : last}" max="${T}"></label>
      <p class="sm muted">The last work entered for this job is on <b>${F.fd(last)}</b>, so the finish day can't be before that.
      If the entries were typed late, choose the real last day — fixed costs and wages charged to this job after that day go to the jobs still open, and the final cost is dated on that day.</p>${cutTable(cuts)}`,
      `<button class="btn" data-act="close">Go back</button><button class="btn p" data-act="jobCompleteGo" data-id="${id}">✓ Complete</button>`);
  };

  F.act.jobCompleteGo = async id => {
    let j = F.job(id); const d = F.val('je_d'), T = F.today(), last0 = F.jobLastWork(id) || j.date, last = last0 > T ? T : last0;
    const C = F.S._jeCut && F.S._jeCut.id === id ? F.S._jeCut.rows : [], cut = C.filter((r, i) => { const c = document.querySelector('.je_cut[data-i="' + i + '"]'); return c && c.checked; });
    if (!d) return F.toast('Choose the finish day', 'err');
    if (d < last) return F.toast('Work for ' + j.no + ' is entered on ' + F.fd(last) + ' — the finish day must be that day or later', 'err');
    if (d > T) return F.toast('The finish day can\'t be in the future', 'err');
    const after = d < T ? F.jobChargedAfter(id, d) : [];
    if (!F.ask(`Complete ${j.no} on ${F.fd(d)}?\n\n` + (cut.length ? 'Take out ' + F.sum(cut, r => r.cutPairs) + ' pairs not made (' + cut.map(r => r.label).join(', ') + ') and return their materials and misc to stock.\n\n' : '') + (after.length ? `${F.m(F.sum(after, l => l.dr - l.cr))} of fixed costs / wages charged to it after ${F.fd(d)} moves to the jobs still open.\n\n` : '') + `Remaining work in progress is added to each article's released pairs (the share already sold goes to 5390 Job cost adjustments).`)) return;
    F.close();
    /* 0 · pairs not made: out of the plan, their materials back to stock (dated the finish day) */
    if (cut.length) { const ok0 = await F.run('jobcut', t => { const o = F.txJobCut(t, id, d, cut, 'returned when the job was completed'); t.note('<h3>Pairs not made — returned</h3><p>' + o.map(x => x.pairs + ' pairs of ' + esc(F.skuLabel(...x.key.split('|'))) + ': ' + [x.mrn, x.msr].filter(Boolean).join(', ')).join('<br>') + '</p>'); }, false); if (!ok0) return; j = F.job(id); }
    /* 1 · the end day */
    const ok = await F.run('jobend', t => { t.put('prd_jobs', Object.assign(F.clone(j), { endDate: d })); t.audit('edit', 'prd_jobs', j.no, 'work ended ' + d); }, false);
    if (!ok) return;
    /* 2 · move what was charged after that day */
    if (after.length) {
      /* a · daily fixed costs of the days after: undo those days, then share them again (the job is no longer active on them) */
      const days = F.rows('prd_absorb').filter(x => x.date > d && (x.shares || []).some(y => y.job === id)).map(x => x.date);
      if (days.length) { if (!(await F.run('jobend-a', t => { days.forEach(day => { const x = F.get('prd_absorb', day); if (x.je) t.voidJe(x.je); t.del('prd_absorb', day); }); }, false))) return;
        if (!(await F.run('jobend-b', t => { days.forEach(day => F.txAbsorbDay(t, day)); t.audit('fix', 'prd_absorb', days.join(','), 'fixed costs shared again — ' + j.no + ' ended ' + d); }, false))) return; }
      /* b · wages: pay runs charged to the job for days after the end — charge them again by the day-by-day rule */
      const runs = F.rows('pay_runs').filter(r => r.status !== 'cancelled' && r.status !== 'draft' && r.je && r.to > d && F.live('prd_alloc').some(a => a.srcJe === r.je && !a.void && a.job === id));
      if (runs.length && F.runAllocRecs && F.txAllocateLines) { if (!(await F.run('jobend-w', t => { runs.forEach(r => { const je = F.get('acc_journal', r.je); if (!je || je.void) return; const want = F.runAllocRecs(r); F.live('prd_alloc').filter(a => a.srcJe === je.id && !a.void).forEach(a => t.voidAlloc(a)); if (want.length) F.txAllocateLines(t, je, want.map(y => Object.assign({}, y)), 'labour of ' + r.no + (r.from < r.to ? ' (day by day)' : '')); }); t.audit('fix', 'pay_runs', runs.map(r => r.no).join(','), 'wages charged again — ' + j.no + ' ended ' + d); }, false))) return; }
    }
    const left = d < T ? F.jobChargedAfter(id, d) : [];
    if (left.length && F.sum(left, l => l.dr - l.cr)) return F.toast(F.m(F.sum(left, l => l.dr - l.cr)) + ' is still charged to ' + j.no + ' after ' + F.fd(d) + ' — open the Brain, fix it, then complete again. The job is still open.', 'err');
    /* 3 · complete, dated on the finish day */
    const a0 = F.ask; F.ask = () => true; try { base(id); } finally { F.ask = a0; }
  };
})(window.F);
