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

  const base = id => F.act.jobComplete(id);   /* the plain completion (dated today) */
  F.act.jobCompleteAsk = id => {
    const j = F.job(id); if (!j || j.status !== 'open') return base(id);
    if (!F.jobReleased(id)) return base(id);
    const last = F.jobLastWork(id) || j.date, T = F.today(), def = last;
    if (last >= T) return base(id);   /* work entered up to today (or later) — nothing to move, complete as before */
    F.modal('Complete ' + j.no, `<p>On which day did the work on <b>${esc(j.no)}</b> end?</p>
      <label>Finish day <input type="date" id="je_d" value="${def}" min="${last}" max="${T}"></label>
      <p class="sm muted">The last work entered for this job is on <b>${F.fd(last)}</b>, so the finish day can't be before that.
      If the entries were typed late, choose the real last day — fixed costs and wages charged to this job after that day go to the jobs still open, and the final cost is dated on that day.</p>`,
      `<button class="btn" data-act="close">Go back</button><button class="btn p" data-act="jobCompleteGo" data-id="${id}">✓ Complete</button>`);
  };

  F.act.jobCompleteGo = async id => {
    const j = F.job(id), d = F.val('je_d'), T = F.today(), last = F.jobLastWork(id) || j.date;
    if (!d) return F.toast('Choose the finish day', 'err');
    if (d < last) return F.toast('Work for ' + j.no + ' is entered on ' + F.fd(last) + ' — the finish day must be that day or later', 'err');
    if (d > T) return F.toast('The finish day can\'t be in the future', 'err');
    const after = d < T ? F.jobChargedAfter(id, d) : [];
    if (!F.ask(`Complete ${j.no} on ${F.fd(d)}?\n\n` + (after.length ? `${F.m(F.sum(after, l => l.dr - l.cr))} of fixed costs / wages charged to it after ${F.fd(d)} moves to the jobs still open.\n\n` : '') + `Remaining work in progress is added to each article's released pairs (the share already sold goes to 5390 Job cost adjustments).`)) return;
    F.close();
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
