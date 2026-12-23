/* ============================================================================
   DAILY COST (v3.32.0) — every cost reaches the job on the day of the work, before a price is set.
   · fixedcosts.js charges the day: fixed cost + daily wages from attendance (F.dayWages).
   · here: the pay run clears what the days already charged — Dr 2205 / Cr the wage account in the same entry — and only what is
     left (overtime, bonus, a changed rate) goes to the jobs. A closed job is never touched by a later pay run.
   · F.costMissing: what is still missing in a job's cost on a date (shown before pairs are released or sold).
   ============================================================================ */
(F => {
  const m = F.m, esc = F.esc;
  const datesOf = (r, l) => Array.isArray(l.dates) && l.dates.length ? l.dates : (() => { const x = []; if (!((l.days || 0) > 0)) return x; for (let d = r.from; d <= r.to; d = F.addDays(d, 1)) x.push(d); return x; })();
  /* the days of a run line that were charged daily and are not cleared by another run */
  F.runAccrued = (r, l) => { const out = {}; datesOf(r, l).forEach(d => { const w = ((F.get('prd_absorb', d) || {}).wages || {})[l.emp]; if (!w) return; if (F.rows('pay_runs').some(x => x.id !== r.id && !['cancelled', 'draft'].includes(x.status) && (x.lines || []).some(y => y.emp === l.emp && y.accr && y.accr[d]))) return; const c = { b: w.b, h: w.h }; if (w.x) { c.x = w.x; c.hx = w.hx; } out[d] = c; }); return out; };
  const tot = (l, k) => F.sum(Object.values(l.accr || {}), x => x[k] || 0);
  /* job charges of a run: only what the days did not charge already */
  const rar = F.runAllocRecs; F.runAllocRecs = r => { if (!(r.lines || []).some(l => l.accr)) return rar(r); const c = F.clone(r); c.lines = r.lines.map(l0 => { const l = F.clone(l0); if (!l.accr) return l; const left = datesOf(r, l).filter(d => !l.accr[d]); l.basic = Math.max(0, (l.basic || 0) - tot(l, 'b')); const x = tot(l, 'x'), ec = (l.epfCo || 0) + (l.etf || 0) - x; l.epfCo = Math.max(0, ec); l.etf = 0; if (left.length) l.dates = left; return l; }); return rar(c); };
  const post = F.txPostRun; F.txPostRun = (t, r) => { if (r.kind === 'monthly') return post(t, r); let any = false;
    r.lines.forEach(l => { delete l.accr; const a = F.runAccrued(r, l); if (Object.keys(a).length) { l.accr = a; any = true; } }); if (!any) return post(t, r);
    const p0 = t.post, al0 = F.txAllocateLines;
    t.post = a => { if (a.src && a.src.t === 'payroll' && a.src.id === r.id) { const by = {}; r.lines.forEach(l => Object.values(l.accr || {}).forEach(x => { by[l.emp + '|' + x.h] = (by[l.emp + '|' + x.h] || 0) + x.b; if (x.x) by[l.emp + '|' + x.hx] = (by[l.emp + '|' + x.hx] || 0) + x.x; })); const s = F.sum(Object.values(by)); a = Object.assign({}, a, { lines: a.lines.concat([{ a: '2205', dr: s, memo: 'Already charged day by day' }], Object.entries(by).map(([k, v]) => { const [e, h] = k.split('|'); return { a: h, cr: v, e, memo: 'Already charged day by day' }; })) }); } return p0.call(t, a); };
    F.txAllocateLines = (tt, je, recs, note) => al0(tt, je, (je.src || {}).id === r.id ? F.runAllocRecs(r) : recs, note);
    try { return post(t, r); } finally { t.post = p0; F.txAllocateLines = al0; } };

  /* what a job's cost still misses on a date */
  F.costMissing = (id, date) => { const j = F.job(id), out = []; if (!j || j.status !== 'open') return out; const od = F.setting('openingDate') || '', T = F.today(), to = date && date < T ? date : T, na = [], np = [], wk = F.rows('mst_employees').some(e => e.active !== false && ['dailysal', 'daily'].includes(e.payType));
    for (let d = [j.date, od, F.addDays(to, -30)].sort().pop(); d <= to; d = F.addDays(d, 1)) { if (F.dayWeight && !F.dayWeight(d)) continue; const a = F.get('pay_attendance', d); if (wk && !(a && Object.values(a.rows || {}).some(x => x.s))) na.push(d); if (!F.live('prd_logs').some(l => l.date === d)) np.push(d); }
    const ds = L => L.slice(0, 4).map(F.fd).join(', ') + (L.length > 4 ? ' and ' + (L.length - 4) + ' more' : '');
    if (na.length) out.push('attendance not entered: ' + ds(na)); if (np.length) out.push('no production entered: ' + ds(np));
    if (!(F.get('sys_settings', 'control') || {}).wageDaily && F.rows('mst_employees').some(e => e.active !== false && e.payType === 'dailysal')) out.push('daily wages reach the job only when they are paid (switch on daily wages in the Control Centre)');
    try { const made = new Set(F.live('prd_logs').filter(l => l.job === id).map(l => l.item)); let mat = 0, mis = 0; F.jobArticleGroups(id).filter(g => made.has((g.it || {}).id)).forEach(g => { mis += g.remMis || 0; mat += Math.max(0, (g.remMat || 0) - (g.remMis || 0)); }); if (mat >= 100) out.push('materials not issued, about Rs ' + m(mat)); if (mis >= 100) out.push('small materials not charged, Rs ' + m(mis)); } catch (e) { console.warn(e); }
    return out; };

  /* the invoice screen: is the cost of these pairs complete? */
  const panel = () => { const box = F.$('iv_ready') || (() => { const g = (document.querySelector('[data-gk="iv"]') || { closest: () => null }).closest('.tw'); if (!g) return null; const d = document.createElement('div'); d.id = 'iv_ready'; g.parentNode.insertBefore(d, g.nextSibling); return d; })(); if (!box || !F.G.iv) return; const jobs = new Set(), date = F.val('iv_d'); F.G.iv.rows.filter(r => r.sku).forEach(r => { const [i, v] = r.sku.split('|'); F.live('prd_releases').forEach(x => { const j = F.job(x.job); if (j && j.status === 'open' && x.lines.some(l => l.item === i && (l.variant || '') === (v || ''))) jobs.add(j.id); }); });
    const L = [...jobs].map(id => [F.jno(id), F.costMissing(id, date)]); const h = !L.length ? '' : L.every(x => !x[1].length) ? `<div class="note" style="margin-top:8px">✅ <b>${L.map(x => esc(x[0])).join(', ')}</b>: wages, fixed costs and materials are in the cost up to ${F.fd(date)}. The job is still open, so small changes can come until it is completed.</div>` : L.filter(x => x[1].length).map(x => `<div class="note w" style="margin-top:8px">⚠ <b>${esc(x[0])}: the cost is not complete, so the margin shown may be too high.</b><br>${x[1].map(esc).join('<br>')}</div>`).join(''); if (box.innerHTML !== h && box.dataset.h !== h) { box.dataset.h = h; box.innerHTML = h; } };
  setInterval(() => { try { if (F.$('iv_d') && document.querySelector('[data-gk="iv"]')) panel(); } catch (e) { } }, 1500); F.invCostPanel = panel;

  /* move the costs counted late into their own account (5395); the net profit does not change */
  F.txLateSeparate = (t, date, note) => { const v = F.drBal({ a: '5390' }); if (!v) throw new Error('Nothing to separate'); return t.post({ date, narr: note || 'Costs counted late moved to their own account', src: { t: 'latesep', id: F.uid() }, lines: [{ a: '5395', dr: v, memo: note || '' }, { a: '5390', cr: v, memo: note || '' }] }); };
})(window.F);
