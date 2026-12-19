/* ============================================================================
   HARD BLOCKS AT SAVE (v3.29.7) — wrong entries can't get in, from any screen,
   the phone, an import, or any user (the Brain only finds what is already in)
   1. Job dates: production lines, material issues / returns, misc charges and
      releases can't be dated before the job's start date, and nothing new can be
      entered on a completed or cancelled job.
   2. Stock by date: an entry that takes stock out (issue, sale, delivery, return to
      supplier, adjustment, cancelling a purchase whose goods were used) is refused
      if the item would be below zero on that date or any later day — the item must
      be bought (GRN / opening stock) on or before the day it is used.
      An entry that does not make a day worse is never refused (old shortages
      don't block new, correct work).
   ============================================================================ */
(F => {
  const JOBDOCS = { prd_logs: 'Production line', prd_issues: 'Material issue', prd_misc: 'Misc charge', prd_releases: 'Release to stock' };
  const dead = r => !r || r.void || ['cancelled', 'void'].includes(r.status);
  const fd = d => (F.fd ? F.fd(d) : d);

  F.jobDateCheck = ops => { const bad = [];
    (ops || []).forEach(o => { if (!o.rec || o.del || !JOBDOCS[o.col]) return; const r = o.rec, old = F.get(o.col, r.id); if (dead(r)) return;
      const isNew = !old || old.date !== r.date || old.job !== r.job; if (!isNew || !r.job) return;
      const pend = (ops.find(x => x.col === 'prd_jobs' && x.rec && x.rec.id === r.job) || {}).rec, j = pend || F.get('prd_jobs', r.job); if (!j) return;
      if (r.date && j.date && r.date < j.date) bad.push(`${JOBDOCS[o.col]}${r.no ? ' ' + r.no : ''} is dated ${fd(r.date)}, but ${j.no} starts on ${fd(j.date)}. Change the date to ${fd(j.date)} or later, or choose the right job.`);
      if (!pend && j.status !== 'open' && o.col !== 'prd_releases') bad.push(`${j.no} is ${j.status} — new ${JOBDOCS[o.col].toLowerCase()}s can't be added. Re-open the job first, or choose the right job.`); });
    return bad; };

  F.stockDateCheck = ops => { const add = (ops || []).filter(o => o.col === 'inv_moves' && o.rec && !o.del).map(o => o.rec), del = new Set((ops || []).filter(o => o.col === 'inv_moves' && o.del).map(o => o.id));
    const chg = {}; add.forEach(m => { const ex = F.get('inv_moves', m.id), dq = (m.qty || 0) - ((ex && ex.qty) || 0); if (dq < -1e-9) { const k = m.item + '|' + (m.variant || ''); chg[k] = chg[k] && chg[k] < m.date ? chg[k] : m.date; } });
    if (!Object.keys(chg).length) return [];
    const bad = []; Object.entries(chg).forEach(([k, from]) => { const [it, va] = k.split('|'), now = {}, aft = {};
      F.rows('inv_moves').forEach(x => { if (x.item !== it || (x.variant || '') !== va) return; now[x.date] = (now[x.date] || 0) + (x.qty || 0); if (!del.has(x.id) && !add.some(a => a.id === x.id)) aft[x.date] = (aft[x.date] || 0) + (x.qty || 0); });
      add.filter(m => m.item === it && (m.variant || '') === va).forEach(m => { aft[m.date] = (aft[m.date] || 0) + (m.qty || 0); });
      let b0 = 0, b1 = 0, hit = null; [...new Set([...Object.keys(now), ...Object.keys(aft)])].sort().forEach(d => { b0 += now[d] || 0; b1 += aft[d] || 0; if (!hit && d >= from && b1 < -1e-6 && b1 < b0 - 1e-6) hit = { d, b1 }; });
      if (hit) { const item = F.item(it) || {}, v = va && F.variant(va); const q = Math.round(-hit.b1 * 1000) / 1000;
        bad.push(`${item.code || ''} ${item.name || ''}${v && v.color ? ' / ' + v.color : ''}: not enough in stock on ${fd(hit.d)} — short by ${q} ${item.unit || ''}. Enter its purchase (GRN) or opening stock on or before ${fd(from)} first, or use a later date.`); } });
    return bad; };

  F.hooks = F.hooks || {}; F.hooks.guard = F.hooks.guard || [];
  F.hooks.guard.push(async ops => { if (F.S._secSkip) return; const b = F.jobDateCheck(ops).concat(F.stockDateCheck(ops)); if (b.length) throw new Error(b[0] + (b.length > 1 ? ` (and ${b.length - 1} more)` : '')); });
})(window.F);
