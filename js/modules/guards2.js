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
      if (r.date && j.endDate && r.date > j.endDate && o.col !== 'prd_releases' && j.status === 'open') bad.push(`${j.no}: the work ended on ${fd(j.endDate)} — ${JOBDOCS[o.col].toLowerCase()}${r.no ? ' ' + r.no : ''} dated ${fd(r.date)} can't go to it. Choose the right job.`);
      if (!pend && j.status !== 'open' && o.col !== 'prd_releases') bad.push(`${j.no} is ${j.status} — new ${JOBDOCS[o.col].toLowerCase()}s can't be added. Re-open the job first, or choose the right job.`); });
    return bad; };

  F.stockDateCheck = ops => { const add = (ops || []).filter(o => o.col === 'inv_moves' && o.rec && !o.del).map(o => o.rec), del = new Set((ops || []).filter(o => o.col === 'inv_moves' && o.del).map(o => o.id));
    const chg = {}; add.forEach(m => { const ex = F.get('inv_moves', m.id), dq = (m.qty || 0) - ((ex && ex.qty) || 0); if (dq < -1e-9 || (ex && ex.date !== m.date && m.qty)) { const k = m.item + '|' + (m.variant || ''), d0 = ex && ex.date < m.date ? ex.date : m.date; chg[k] = chg[k] && chg[k] < d0 ? chg[k] : d0; }   /* less stock, or an entry moved to another date */ });
    if (!Object.keys(chg).length) return [];
    const bad = []; Object.entries(chg).forEach(([k, from]) => { const [it, va] = k.split('|'), now = {}, aft = {};
      F.rows('inv_moves').forEach(x => { if (x.item !== it || (x.variant || '') !== va) return; now[x.date] = (now[x.date] || 0) + (x.qty || 0); if (!del.has(x.id) && !add.some(a => a.id === x.id)) aft[x.date] = (aft[x.date] || 0) + (x.qty || 0); });
      add.filter(m => m.item === it && (m.variant || '') === va).forEach(m => { aft[m.date] = (aft[m.date] || 0) + (m.qty || 0); });
      let b0 = 0, b1 = 0, hit = null; [...new Set([...Object.keys(now), ...Object.keys(aft)])].sort().forEach(d => { b0 += now[d] || 0; b1 += aft[d] || 0; if (!hit && d >= from && b1 < -1e-6 && b1 < b0 - 1e-6) hit = { d, b1 }; });
      if (hit) { const item = F.item(it) || {}, v = va && F.variant(va); const q = Math.round(-hit.b1 * 1000) / 1000;
        bad.push(`${item.code || ''} ${item.name || ''}${v && v.color ? ' / ' + v.color : ''}: not enough in stock on ${fd(hit.d)} — short by ${q} ${item.unit || ''}. Enter its purchase (GRN) or opening stock on or before ${fd(from)} first, or use a later date.`); } });
    return bad; };

  F.hooks = F.hooks || {}; F.hooks.guard = F.hooks.guard || [];
  /* 3. Finished pairs need issued materials (v3.33.1) — counted for the JOB AS A WHOLE: any article may use what was issued to the job.
        Entry goes on until the job's issued quantity of a material is used up by finished pairs (on that day and every later day);
        only then it is blocked. Half-made parts are not blocked. */
  const artsOf = j => [...new Set((j.lines || []).map(l => l.item))].map(item => { const it = F.item(item) || {}, L = (j.lines || []).filter(l => l.item === item), cols = [...new Set(L.map(l => l.variant || ''))], plan = F.sum(L, l => (l.packs || 0) * (it.pack || 1)), per = {}; if (!plan) return null;
    (F.bomNeed(L.map(l => ({ item, variant: l.variant || '', packs: l.packs || 0 }))) || []).forEach(n => { const x = per[n.item] || (per[n.item] = { q: 0, amt: 0 }); if (n.allow) x.amt += (n.amt || 0) / plan; else x.q += (n.qty || 0) / plan; }); return { item, it, cols, plan, per }; }).filter(Boolean);
  F.jobMatArts = artsOf;
  /* new work in this save: new lines, and the extra pairs of a line that is changed to more */
  const freshOf = ops => (ops || []).filter(o => o.col === 'prd_logs' && o.rec && !o.del && !dead(o.rec) && o.rec.job && o.rec.item && !(o.rec.swapOf && !F.get('prd_logs', o.rec.id)) /* one line replaced by its parts: the same pairs */).map(o => { const r = o.rec, was = F.get('prd_logs', r.id); if (!was || dead(was)) return r; const same = was.job === r.job && was.item === r.item && (was.variant || '') === (r.variant || '') && was.op === r.op && was.date <= r.date; if (!same) return was.job === r.job && was.item === r.item && (was.variant || '') === (r.variant || '') && was.op === r.op ? null : r; const more = (r.pairs || 0) - (was.pairs || 0); return more > 0 ? Object.assign({}, r, { pairs: more }) : null; }).filter(Boolean);
  F.matCoverCheck = (ops, a2, hits) => { const bad = []; if (F.setting && F.setting('matBeforeProd') === false) return bad;
    const fresh = freshOf(ops); if (!fresh.length) return bad; const q3 = v => Math.round(v * 1000) / 1000;
    [...new Set(fresh.map(l => l.job))].forEach(jid => { const j = F.job(jid); if (!j) return; const nw = fresh.filter(l => l.job === jid), arts = artsOf(j), from = nw.map(l => l.date).sort()[0];
      const pi = (ops || []).filter(o => o.col === 'prd_issues' && o.rec && !o.del && o.rec.job === jid).map(o => o.rec), pid = new Set(pi.map(i => i.id)), iss = F.rows('prd_issues').filter(i => i.job === jid && !pid.has(i.id)).concat(pi).filter(i => !dead(i));
      const days = [...new Set(nw.map(l => l.date).concat(F.live('prd_logs').filter(l => l.job === jid).map(l => l.date), iss.map(i => i.date)))].filter(d => d >= from).sort(), hit = {};
      days.forEach(d => { const ex = nw.filter(l => l.date <= d); if (!ex.length) return; const use0 = {}, use1 = {}, sup = {}, add = (o, m, k, v) => { (o[m] = o[m] || { q: 0, amt: 0 })[k] += v; };
        arts.forEach(a => { const touched = ex.some(l => l.item === a.item), f0 = F.sum(a.cols, v => F.jobFinishedPairs(j, a.item, v, null, d) || 0), f1 = touched ? F.sum(a.cols, v => F.jobFinishedPairs(j, a.item, v, ex, d) || 0) : f0; Object.entries(a.per).forEach(([m, x]) => { ['q', 'amt'].forEach(k => { if (x[k]) { add(use0, m, k, x[k] * f0); add(use1, m, k, x[k] * f1); } }); }); a['n' + d] = f1 - f0; });
        iss.filter(i => i.date <= d).forEach(i => (i.lines || []).forEach(l => { const s = i.kind === 'return' ? -1 : 1; if (l.allow) add(sup, l.item, 'amt', s * (l.value || 0)); else add(sup, l.item, 'q', s * (l.qty || 0)); }));
        Object.entries(use1).forEach(([m, u]) => { const b = use0[m] || { q: 0, amt: 0 }, g = sup[m] || { q: 0, amt: 0 }; ['q', 'amt'].forEach(k => { if (hit[m] || !(u[k] > b[k] + 1e-9)) return; const tol = k === 'q' ? Math.max(0.001, u[k] * 0.005) : Math.max(100, u[k] * 0.005), whole = k === 'q' && F.isWholeUnit(m);
            if (u[k] > g[k] + (whole ? 1e-6 : tol)) hit[m] = { m, k, d, got: g[k], used: b[k], add: u[k] - b[k] }; }); }); });
      const H = Object.values(hit); if (!H.length) return; if (hits) hits.push({ jid, H });
      /* issued, but the note is dated after these pairs were made */
      const later = h => { const L = iss.filter(i => i.kind !== 'return' && i.date > h.d && (i.lines || []).some(l => l.item === h.m)); return L.length ? ` (${L.map(i => `${f(h, F.sum(i.lines.filter(l => l.item === h.m), l => h.k === 'amt' ? l.value || 0 : l.qty || 0))} more is issued in ${i.no}, but dated ${fd(i.date)}`).join('; ')})` : ''; }; const made = arts.filter(a => nw.some(l => l.item === a.item));
      /* how many pairs of one article can still be entered */
      let can = ''; if (made.length === 1) { const a = made[0], n = Math.min(...H.map(h => Math.floor(Math.max(0, h.got - h.used) / (a.per[h.m] || {})[h.k] + 1e-6))); if (isFinite(n)) can = n > 0 ? ` You can enter ${n} finished pairs of ${a.it.code || a.it.name} now.` : ''; }
      const f = (h, v) => h.k === 'amt' ? 'Rs ' + F.m(Math.round(v)) : F.qf(q3(v)), nm = m => (F.item(m) || {}).name || (F.item(m) || {}).code;
      bad.push(`${j.no}: ${H.every(h => later(h)) ? 'the materials are issued with a later date than these pairs' : 'the issued materials are finished'} — ${H.slice(0, 4).map(h => `${nm(h.m)}: ${f(h, h.got)} issued up to ${fd(h.d)}, ${f(h, h.used)} already used, ${f(h, Math.max(0, h.got - h.used))} left, ${f(h, h.add)} needed${later(h)}`).join('; ')}${H.length > 4 ? '; and ' + (H.length - 4) + ' more' : ''}.${can} Issue more to ${j.no} (dated on or before ${fd(H[0].d)}), then enter the rest.${H.some(h => later(h)) ? ' If the later note was really given to the job on that day, correct its date: Job → Materials → Issue notes → Change date.' : ''}`); });
    return bad; };
  F.isWholeUnit = m => /^(pr|prs|pair|pairs|pc|pcs|piece|pieces|nos|no|each|set|sets|unit|units)$/i.test(String((F.item(m) || {}).unit || '').trim());

  /* the materials follow the work: an article (colour) that made more pairs than the materials charged to it takes them from the
     articles of the same job that have not used theirs — cost only, inside the job; no stock moves, job total unchanged */
  F.followUse = (jid, extra) => { const j = F.job(jid); if (!j || !F.jobMatState || j.status !== 'open') return []; const ex = extra || [], T = ex.length ? ex.map(l => l.date).sort().pop() : F.today(), S1 = F.jobMatState(jid), S0 = T < F.today() ? F.jobMatState(jid, T) : S1, pool = {};
    artsOf(j).forEach(a => a.cols.forEach(v => { const key = F.key(a.item, v), pairs = F.sum((j.lines || []).filter(l => l.item === a.item && (l.variant || '') === v), l => (l.packs || 0) * (a.it.pack || 1)); if (!pairs) return; const fin = Math.min(pairs, F.jobFinishedPairs(j, a.item, v, ex) || 0), at = {}; S0.detail(key).forEach(d => { at[d.item] = d; });
      S1.detail(key).forEach(d => { if (d.misc || d.allow) return; let used = d.need / pairs * fin; if (d.whole) used = Math.ceil(used - 1e-6); const df = d.iss - used, p = pool[d.item] || (pool[d.item] = { need: [], have: [] }); if (df < -(d.whole ? 0.5 : Math.max(0.001, used * 0.005))) p.need.push({ key, q: -df }); else if (df > 1e-6) { const s = Math.min(df, d.iss > 0 ? Math.max(0, (at[d.item] || d).iss - used) : 0); if (s > 1e-6) p.have.push({ key, q: d.whole ? Math.floor(s + 1e-6) : s, c: d.issV / d.iss }); } }); }));
    const out = []; Object.entries(pool).forEach(([m, p]) => { const w = F.isWholeUnit(m), k = w ? 1 : 1000, sn = F.sum(p.need, x => Math.round(x.q * k)), sh = F.sum(p.have, x => Math.floor(x.q * k + 1e-6)), mv = Math.min(sn, sh); if (!(mv > 0)) return;
      const give = F.split(mv, p.have.map(x => Math.floor(x.q * k + 1e-6))), take = F.split(mv, p.need.map(x => Math.round(x.q * k))), gv = give.map((q, i) => Math.round(q / k * p.have[i].c)), tot = F.sum(gv, x => x); if (!(tot > 0)) return; const tv = F.split(tot, take);
      out.push({ item: m, qty: mv / k, value: tot, from: p.have.map((x, i) => ({ key: x.key, q: give[i] / k, v: gv[i] })).filter(x => x.v > 0), to: p.need.map((x, i) => ({ key: x.key, q: take[i] / k, v: tv[i] })).filter(x => x.v > 0) }); });
    return out; };
  F.txFollowUse = (t, jid, extra) => { const L = F.followUse(jid, extra); if (!L.length) return null; const jl = [], no = t.no('JV'), ex = extra || []; L.forEach(r => { r.from.forEach(x => jl.push({ a: '1310', cr: x.v, j: jid, ja: x.key, it: r.item, memo: 'Material' })); r.to.forEach(x => jl.push({ a: '1310', dr: x.v, j: jid, ja: x.key, it: r.item, memo: 'Material' })); });
    t.post({ date: ex.length ? ex.map(l => l.date).sort().pop() : F.today(), narr: F.job(jid).no + ' — materials charged to the articles that used them', src: { t: 'jobmove', id: F.uid(), no }, lines: jl }); return no; };
  /* ---- change the date of an issue / return note (v3.33.2): the note, its stock movements and its entry move together; quantities and rupees stay.
     items: only these materials of the note — they become a note of their own on the new date ---- */
  F.txIssRedate = (t, iid, date, items) => { const i = F.get('prd_issues', iid); if (!i || dead(i)) throw new Error('This note is cancelled'); if (!date) throw new Error('Choose a date'); if (date === i.date) throw new Error(i.no + ' already has this date'); if (date > F.today()) throw new Error('The date cannot be in the future'); if (F.locked(date) || F.locked(i.date)) throw new Error('The books are locked for one of these dates'); const jb = F.job(i.job); if (!jb || jb.status !== 'open') throw new Error('The job is not open'); if (date < jb.date) throw new Error(jb.no + ' starts on ' + fd(jb.date));
    const je = F.get('acc_journal', i.je), mv = F.rows('inv_moves').filter(m => (m.src || {}).id === iid && !m.void); if (!je || je.void) throw new Error('The entry of ' + i.no + ' was not found');
    const all = !items || i.lines.every(l => items.includes(l.item)); if (all) { mv.forEach(m => t.put('inv_moves', Object.assign(F.clone(m), { date }))); t.put('acc_journal', Object.assign(F.clone(je), { date })); t.put('prd_issues', Object.assign(F.clone(i), { date, wasDate: i.wasDate || i.date })); t.audit('edit', 'prd_issues', i.no, 'date ' + fd(i.date) + ' → ' + fd(date)); return i.no; }
    const on = l => items.includes(l.item), jx = je.lines.filter(l => items.includes(l.it)), jk = je.lines.filter(l => !items.includes(l.it)), sm = (L, k) => F.sum(L, l => l[k] || 0); if (je.lines.some(l => !l.it) || !jx.length || sm(jx, 'dr') !== sm(jx, 'cr') || sm(jk, 'dr') !== sm(jk, 'cr')) throw new Error(i.no + ' cannot be split — change the date of the whole note');
    const id = F.uid(), no = t.no(i.kind === 'return' ? 'MRN' : 'MIN'), src = Object.assign({}, je.src, { id, no }), A = i.lines.filter(on), B = i.lines.filter(l => !on(l)), note = 'from ' + i.no + ', date corrected';
    t.put('acc_journal', Object.assign(F.clone(je), { lines: jk, total: sm(jk, 'dr') })); const nj = t.post({ date, narr: (i.kind === 'return' ? 'Material return ' : 'Material issue ') + no + ' — ' + jb.no + ' · ' + note, src, lines: F.clone(jx) });
    mv.filter(on).forEach(m => t.put('inv_moves', Object.assign(F.clone(m), { date, src }))); t.put('prd_issues', Object.assign(F.clone(i), { lines: B, value: sm(B, 'value') })); t.put('prd_issues', { id, no, date, job: i.job, kind: i.kind, lines: A, value: sm(A, 'value'), note, je: nj.id, status: 'posted' }); t.audit('edit', 'prd_issues', i.no, A.length + ' materials moved to ' + no + ' dated ' + fd(date)); return no; };
  /* finished pairs whose materials are issued in a later-dated note: which notes would have to carry the production date */
  F.redatePlan = ops => { const hits = []; F.matCoverCheck(ops, null, hits); if (!hits.length) return null; const by = {}; let short = false;
    hits.forEach(({ jid, H }) => H.forEach(h => { let miss = h.used + h.add - h.got; F.live('prd_issues').filter(i => i.job === jid && i.kind !== 'return' && i.date > h.d && i.lines.some(l => l.item === h.m)).sort((a, b) => a.date < b.date ? -1 : 1).forEach(i => { if (miss <= 1e-6) return; miss -= F.sum(i.lines.filter(l => l.item === h.m), l => h.k === 'amt' ? l.value || 0 : l.qty || 0); const x = by[i.id] || (by[i.id] = { i, d: h.d, items: new Set(), need: new Set() }); if (h.d < x.d) x.d = h.d; x.need.add(h.m); }); if (miss > 0.01) short = true; })); if (short || !Object.keys(by).length) return null;
    const P = Object.values(by), test = whole => { const t = F.tx(); P.forEach(x => F.txIssRedate(t, x.i.id, x.d, whole ? null : [...x.need])); const o = (ops || []).concat(t.ops); return !F.stockDateCheck(o).length && !F.jobDateCheck(o).length && !F.matCoverCheck(o).length; };
    try { if (test(true)) return P.map(x => ({ i: x.i, d: x.d, items: null, need: [...x.need] })); } catch (e) { } try { if (test(false)) return P.map(x => ({ i: x.i, d: x.d, items: [...x.need], need: [...x.need] })); } catch (e) { } return null; };
  /* "warn" mode (v3.36.2): the pairs are saved with a reason, so the materials that ARE in the job still follow the work */
  const soft = () => !!F.ctl && F.ctl('matFirst') !== 'block', softFollow = (t, fr) => { if (soft()) [...new Set(fr.map(l => l.job))].forEach(jid => F.txFollowUse(t, jid, fr.filter(l => l.job === jid))); };
  F.hooks.txEnd = F.hooks.txEnd || []; F.hooks.txEnd.push(t => { const fr = freshOf(t.ops); if (!fr.length) return;
    if (F.matCoverCheck(t.ops).length) { const P = F.redatePlan(t.ops); if (!P) return softFollow(t, fr); const nm = m => (F.item(m) || {}).name || '';
      if (!F.ask('Material date\n\n' + P.map(x => `${x.i.no} is dated ${fd(x.i.date)}, but its ${x.need.slice(0, 5).map(nm).join(', ')}${x.need.length > 5 ? ' and ' + (x.need.length - 5) + ' more' : ''} went into pairs made on or before ${fd(x.d)}.`).join('\n') + `\n\nWas it given to the job by then?\n\nOK = correct the date to ${[...new Set(P.map(x => fd(x.d)))].join(', ')} (${P.some(x => x.items) ? 'only these materials' : 'the whole note'}; quantities and rupees do not change) and save the production.\nCancel = change nothing.`)) return;
      P.forEach(x => F.txIssRedate(t, x.i.id, x.d, x.items)); }
    [...new Set(fr.map(l => l.job))].forEach(jid => { if (F.matCoverCheck(t.ops).length && !soft()) return; F.txFollowUse(t, jid, fr.filter(l => l.job === jid)); }); });

  F.hooks.guard.push(async ops => { if (F.S._secSkip) return; if (F.controlGate) return F.controlGate(ops);   /* Control Centre decides: off / warn / owner / block */ const b = F.jobDateCheck(ops).concat(F.stockDateCheck(ops)).concat(F.matCoverCheck(ops)); if (b.length) throw new Error(b[0] + (b.length > 1 ? ` (and ${b.length - 1} more)` : '')); });
})(window.F);
