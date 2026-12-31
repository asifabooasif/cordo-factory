/* CORDO — wages to jobs DAY BY DAY (v3.29.15). Loaded after payroll.js; replaces F.wageShares and adds F.runAllocRecs. */
(F => {
  /* where direct pay with no job chosen goes (v3.29.15): to the jobs the person did piece work on (per article); otherwise DAY BY DAY —
     each day worked goes to the jobs open on that day, by pairs. Before, a run for 14–19 Dec went to the jobs open on the 19th,
     so a job that started on the 17th got the pay of the 14th–16th too. */
  F.wageShares = (eid, from, to, dates) => {
    /* the days of the run: the line's own days, else the days the person was present (attendance), else every day of the period */
    if (!(Array.isArray(dates) && dates.length)) { const att = []; for (let d = from; d <= to; d = F.addDays(d, 1)) { const a = F.get('pay_attendance', d), x = a && a.rows && a.rows[eid]; if (x && x.s && x.s !== 'A') att.push(d); } if (att.length) dates = att; }
    const logs = F.live('prd_logs').filter(l => l.emp === eid && l.date >= from && l.date <= to && l.amount > 0 && (F.job(l.job) || {}).status === 'open'), m = {};
    logs.forEach(l => { const k = l.job + '#' + F.key(l.item, l.variant); m[k] = (m[k] || 0) + l.amount; });
    let sh = Object.entries(m).map(([k, v]) => { const [job, art] = k.split('#'); return { job, art, p: v }; });
    if (!sh.length) { let ds = Array.isArray(dates) && dates.length ? dates.filter(d => d >= from && d <= to) : (() => { const x = []; for (let d = from; d <= to; d = F.addDays(d, 1)) x.push(d); return x; })();
      const open = F.rows('prd_jobs').filter(j => j.status === 'open'); const on = (j, d) => j.date <= d && !(j.endDate && d > j.endDate); const work = ds.filter(d => open.some(j => on(j, d))); if (work.length) ds = work;
      const acc = {}; ds.forEach(d => { const js = open.filter(j => on(j, d)); const P = F.sum(js, j => Math.max(1, j.pairs || 0)); js.forEach(j => { acc[j.id] = (acc[j.id] || 0) + Math.max(1, j.pairs || 0) / P / ds.length; }); });
      sh = Object.entries(acc).map(([job, w]) => ({ job, p: Math.round(w * 1e6) })).filter(x => x.p > 0);
      if (!sh.length) sh = open.filter(j => j.date <= to && !(j.endDate && from > j.endDate)).map(j => ({ job: j.id, p: Math.max(1, j.pairs || 0) })); }
    return sh.length ? sh : null;
  };
  /* the job charges of a run — the same rule when the run is posted and when the Brain checks it later */
  F.runAllocRecs = r => { const recs = [];
    (r.lines || []).forEach(l => { const e = F.emp(l.emp); if (!e) return; const bA = F.payAcc(e, 'basic', l.charge), oA = F.payAcc(e, 'ot', l.charge), eA = F.payAcc(e, 'epf', l.charge);
      let shares = l.charge === 'split' ? r.split : (F.job(l.charge) ? [{ job: l.charge, p: 100 }] : null);
      if (!shares && (l.charge || 'direct') === 'direct' && F.setting('autoWageAlloc') !== false && !(e.payType === 'monthly' && F.absorbedHeads().includes(bA))) shares = F.wageShares(e.id, r.from, r.to, l.dates);
      if (shares) [[bA, l.basic], [oA, l.ot + (l.bonus || 0)], [eA, (l.epfCo || 0) + (l.etf || 0)]].forEach(([head, amt]) => { if (!amt) return; F.split(amt, shares.map(x => x.p)).forEach((a, k) => { if (a && shares[k].job) recs.push({ job: shares[k].job, art: shares[k].art || '', head, amount: a }); }); }); });
    const m = {}; recs.forEach(x => { const k = x.job + '#' + x.head + '#' + (x.art || ''); m[k] = (m[k] || 0) + x.amount; });
    return Object.keys(m).map(k => { const [job, head, art] = k.split('#'); return { job, head, art, amount: m[k] }; }); };
})(window.F);
