/* ============================================================================
   PRODUCTION BRAIN (v3.28) — finished pairs, parts and wrong entries
   Articles are made either in one go ("Final making" = the whole pair) or in
   parts (Top, Bottom … made by different workers). A pair is finished when
   every part is done.
   1. AT SAVE — "Final making" entered while parts of that colour are already
      waiting: the line is split (default) into the missing parts for the
      waiting pairs + whole pairs for the rest. The worker is paid only the
      missing part's rate for the waiting pairs. Or keep it as new whole pairs.
   2. THE BRAIN — finds and suggests a fix (you confirm, restore point first):
      · whole pairs entered after parts were waiting (double counting) → split
      · the same line entered twice → cancel the copy
      · more released than finished · finished pairs not released
      · parts waiting for days · work on a day off / absent day
      · piece pay to a salaried worker · work on a completed / closed job
   ============================================================================ */
(F => {
  const op = id => F.get('mst_operations', id) || {}, esc = s => F.esc(s), today = F.today;
  const parts = id => (F.opParts ? F.opParts(id) : []), isMain = id => !op(id).parent && parts(id).length > 0;
  const vOf = l => l.variant || (F.soleVariant ? F.soleVariant(l.job, l.item) : '') || '';
  const rateOf = (opId, item, d) => { try { return (F.opRateInfo(opId, item, d) || {}).rate || 0; } catch (e) { return 0; } };
  const pname = id => op(id).partName || op(id).name || '?';

  /* the parts count of one main operation for a job / colour (whole pairs count for every part) */
  F.partState = (jid, item, variant, mainId, extra, to) => { const m = F.opPairsTo(jid, item, variant, to, extra), ps = parts(mainId), d = ps.map(p => (m[p.id] || 0) + (m[mainId] || 0));
    const fin = d.length ? Math.min(...d) : (m[mainId] || 0), mx = d.length ? Math.max(...d) : fin; return { ps, d, fin, mx, wait: mx - fin, whole: m[mainId] || 0 }; };
  /* split "whole pairs" of a line into the missing parts of the waiting pairs + whole pairs for the rest */
  F.splitWhole = (st, pairs) => { const k = Math.min(pairs, st.wait), out = []; if (k <= 0) return null;
    st.ps.forEach((p, i) => { const need = Math.max(0, st.fin + k - st.d[i]); if (need) out.push({ op: p.id, pairs: need }); });
    return { k, partLines: out, rest: pairs - k }; };

  /* ---------------- 1. at save ---------------- */
  const save0 = F.act.logSave;
  F.act.logSave = function () {
    if (F.S._pbBypass || F.S._dryRun || !F.G.pl) return save0.apply(this, arguments);
    try { const date = F.val('pl_d'), rows = F.G.pl.rows, sugg = [], extra = [];
      rows.forEach((r, i) => { if (!(r.pairs > 0 && r.job && r.sku && r.op)) return; const [item, variant] = r.sku.split('|');
        if (r.tb && isMain(r.op)) { F.plExpand(r, date).forEach(x => extra.push({ job: x.job, item, variant: variant || '', op: x.op, pairs: x.pairs, date })); return; }
        if (isMain(r.op)) { const st = F.partState(r.job, item, variant || '', r.op, extra.slice(), null), sp = F.splitWhole(st, r.pairs);
          if (sp && sp.partLines.length) sugg.push({ i, r, item, variant: variant || '', st, sp }); }
        extra.push({ job: r.job, item, variant: variant || '', op: r.op, pairs: r.pairs, date }); });
      const sig = JSON.stringify(rows.map(r => [r.emp, r.job, r.sku, r.op, r.pairs, r.pay, r.tb || '']));
      if (sugg.length && !(F.S._plw && F.S._plw.sig === sig)) {
        const box = F.$('pl_wait'); if (box) box.remove();
        const h = sugg.map((s, n) => { const j = F.job(s.r.job) || {}, std = rateOf(s.r.op, s.item, date) * s.r.pairs, newPay = F.sum(s.sp.partLines, x => rateOf(x.op, s.item, date) * x.pairs) + rateOf(s.r.op, s.item, date) * s.sp.rest;
          const have = s.st.ps.map((p, k) => `${esc(pname(p.id))} ${s.st.d[k]}`).join(' · ');
          return `<div style="margin:6px 0"><b>${esc(F.ename(s.r.emp))}</b> · ${esc(j.no)} · <b>${esc(F.skuLabel(s.item, s.variant))}</b> — line "${esc(op(s.r.op).name)} ${s.r.pairs}"<br><small class="muted">Made so far: ${have} → <b>${s.st.wait}</b> pairs are waiting for ${s.sp.partLines.map(x => esc(pname(x.op))).join(' + ')}</small>
            <label style="display:block;margin-top:4px"><input type="radio" name="plw_${n}" value="use" checked> <b>Use the ${s.sp.k} waiting pairs</b> (recommended): ${s.sp.partLines.map(x => esc(pname(x.op)) + ' only ' + x.pairs).join(' + ')}${s.sp.rest ? ' + ' + esc(op(s.r.op).name) + ' ' + s.sp.rest : ''} — pay ${F.m(Math.round(newPay))}</label>
            <label style="display:block"><input type="radio" name="plw_${n}" value="new"> ${s.r.pairs} new whole pairs — pay ${F.m(Math.round(std))} (the ${s.st.wait} waiting pairs stay waiting)</label></div>`; }).join('<hr style="border:0;border-top:1px dashed #e0c27a;margin:6px 0">');
        const mb = F.$('mw') && F.$('mw').querySelector('.mb'); if (mb) { mb.insertAdjacentHTML('afterbegin', `<div id="pl_wait" class="note w" style="margin-bottom:10px"><b>🧩 Parts already waiting — check these lines</b>${h}<small>Choose, then press Post again. "Use the waiting pairs" pays only the missing part (no pair is counted twice).</small></div>`); mb.scrollTop = 0; }
        F.S._plw = { sig, sugg: sugg.map(s => ({ i: s.i, sp: s.sp })) }; return F.toast('Parts already waiting — choose at the top, then Post again', 'warn');
      }
      if (sugg.length && F.S._plw && F.S._plw.sig === sig) { const out = []; rows.forEach((r, i) => { const n = F.S._plw.sugg.findIndex(s => s.i === i);
          if (n < 0) return out.push(r); const pick = (document.querySelector(`input[name=plw_${n}]:checked`) || {}).value || 'use'; if (pick !== 'use') return out.push(r);
          const sp = F.S._plw.sugg[n].sp, [item] = r.sku.split('|'), lines = sp.partLines.concat(sp.rest ? [{ op: r.op, pairs: sp.rest }] : []);
          const stdT = F.sum(lines, x => rateOf(x.op, item, date) * x.pairs), hasPay = !(r.pay === '' || r.pay == null);
          lines.forEach(x => out.push(Object.assign({}, r, { op: x.op, pairs: x.pairs, pay: hasPay ? Math.round(r.pay * (stdT ? rateOf(x.op, item, date) * x.pairs / stdT : x.pairs / r.pairs)) : '' }))); });
        F.G.pl.rows = out; F.S._plw = null; const w = F.$('pl_wait'); if (w) w.remove(); }
    } catch (e) { console.warn('parts check', e); }
    return save0.apply(this, arguments);
  };
  const lnew = F.act.logNew; if (lnew) F.act.logNew = function () { F.S._plw = null; return lnew.apply(this, arguments); };

  /* post corrected lines in place of one wrong line: the new lines first, then the old one is cancelled */
  const repost = async (l, lines, why) => {
    if (l.run) throw new Error(l.no + ' is already paid in a wage run — fix it in the next run');
    F.act.logNew(); await new Promise(r => setTimeout(r, 60)); const d = F.$('pl_d'); if (d) d.value = l.date; if (F.$('pl_fg')) F.$('pl_fg').value = 'none'; if (F.$('pl_auto')) F.$('pl_auto').checked = false;
    F.G.pl.rows = lines.map(x => ({ emp: l.emp, job: l.job, sku: F.key(l.item, vOf(l)), op: x.op, pairs: x.pairs, pay: x.pay == null ? '' : x.pay }));
    const n0 = F.live('prd_logs').length; F.S._pbBypass = true; F.S._noPlanChk = true; try { await F.act.logSave(); } finally { F.S._pbBypass = false; F.S._noPlanChk = false; }
    await new Promise(r => setTimeout(r, 120)); if (F.live('prd_logs').length < n0 + lines.length) throw new Error('The corrected lines were not saved — nothing was cancelled');
    F.close(); const ok = await F.run('pbfix', t => { const x = F.get('prd_logs', l.id); if (x.je) t.voidJe(x.je); t.put('prd_logs', Object.assign(F.clone(x), { status: 'cancelled', cxWhy: why })); t.audit('fix', 'prd_logs', x.no, why); });
    if (!ok) throw new Error('New lines saved, but ' + l.no + ' could not be cancelled — cancel it in Daily Production');
  };
  const cancelLogs = (ls, why) => F.run('pbcx', t => ls.forEach(l => { if (l.run) throw new Error(l.no + ' is already paid in a wage run'); const x = F.get('prd_logs', l.id); if (x.je) t.voidJe(x.je); t.put('prd_logs', Object.assign(F.clone(x), { status: 'cancelled', cxWhy: why })); t.audit('fix', 'prd_logs', x.no, why); }));

  /* pay runs whose wages are not on the jobs and articles they belong to */
  F.wageAllocDiffs = () => { const wa = []; F.rows('pay_runs').filter(r => r.status !== 'cancelled' && r.status !== 'draft' && r.kind !== 'monthly' && r.je && (r.from < r.to || (F.topRuleOn && F.topRuleOn(r.to))) && F.runAllocRecs).forEach(r => { const je = F.get('acc_journal', r.je); if (!je || je.void) return;
      let want = []; try { want = F.runAllocRecs(r); } catch (e) { return; } const have = F.live('prd_alloc').filter(a => a.srcJe === r.je && !a.void);
      const key = x => x.job + '#' + x.head + '#' + (x.art || ''), H = {}, W = {}; have.forEach(a => { H[key(a)] = (H[key(a)] || 0) + a.amount; }); want.forEach(a => { W[key(a)] = (W[key(a)] || 0) + a.amount; });
      const diff = [...new Set(Object.keys(H).concat(Object.keys(W)))].filter(k => Math.abs((H[k] || 0) - (W[k] || 0)) >= 100); if (!diff.length) return;
      const jobsOk = want.concat(have).every(x => (F.job(x.job) || {}).status === 'open'); if (!jobsOk) return;
      const byJob = o2 => { const m = {}; Object.entries(o2).forEach(([k, v]) => { const j = k.split('#')[0]; m[j] = (m[j] || 0) + v; }); return m; }, hj = byJob(H), wj = byJob(W);
      wa.push({ r, want, txt: [...new Set(Object.keys(hj).concat(Object.keys(wj)))].map(j => `${F.jno(j)} ${F.m(hj[j] || 0)} → ${F.m(wj[j] || 0)}`).join(', ') }); });
    return wa; };
  F.txWageAllocFix = (t, L) => L.forEach(x => { const je = F.get('acc_journal', x.r.je); F.live('prd_alloc').filter(a => a.srcJe === je.id && !a.void).forEach(a => t.voidAlloc(a)); F.txAllocateLines(t, je, x.want.map(y => Object.assign({}, y)), 'labour of ' + x.r.no + ' (day by day)'); });
  /* ---------------- 2. the brain ---------------- */
  F.prodBrain = () => { const out = [], logs = F.live('prd_logs'), jobs = F.rows('prd_jobs'), T0 = today(), area = 'stock';
    const LIVEJ = jobs.filter(j => j.status === 'open'), key = l => l.job + '|' + l.item + '|' + vOf(l);
    /* a · whole pairs entered while parts were waiting (likely counted twice) */
    const dbl = [];
    LIVEJ.forEach(j => { const ks = [...new Set(logs.filter(l => l.job === j.id).map(key))]; ks.forEach(k => { const [, item, v] = k.split('|');
      F.processOf(item).filter(x => isMain(x.op)).forEach(x => { const st = F.partState(j.id, item, v, x.op); if (!st.wait) return;
        /* the latest whole-pair line after the first waiting part line could have used them */
        const pl = logs.filter(l => key(l) === k && parts(x.op).some(p => p.id === l.op)).sort((a, b) => a.date.localeCompare(b.date))[0]; if (!pl) return;
        const wl = logs.filter(l => key(l) === k && l.op === x.op && l.date >= pl.date && !l.run).sort((a, b) => b.date.localeCompare(a.date) || String(b.no).localeCompare(String(a.no)))[0]; if (!wl) return;
        const m = F.opPairsTo(j.id, item, v); const mm = Object.assign({}, m); mm[x.op] = (mm[x.op] || 0) - wl.pairs;
        const ps = parts(x.op), d0 = ps.map(p => (mm[p.id] || 0) + (mm[x.op] || 0)), st0 = { ps, d: d0, fin: Math.min(...d0), mx: Math.max(...d0) }; st0.wait = st0.mx - st0.fin;
        const sp = F.splitWhole(st0, wl.pairs); if (!sp || !sp.partLines.length) return;
        dbl.push({ j, item, v, x, st, wl, sp }); }); }); });
    if (dbl.length) out.push({ key: 'pb-dbl', sev: 'warn', area, t: 'Whole pairs entered while parts were already waiting (' + dbl.length + ')', what: 'Tops (or bottoms) were entered first, then the same colour was entered as whole pairs (Final making). If the worker only finished the waiting pairs, the part was counted twice and he was paid the full rate.',
      list: dbl.map(z => `${z.j.no} · ${F.skuLabel(z.item, z.v)}: ${z.st.wait} pairs waiting for ${z.sp.partLines.map(p => pname(p.op)).join(' + ')} · ${z.wl.no} ${F.fd(z.wl.date)} ${F.ename(z.wl.emp)} "${op(z.x.op).name} ${z.wl.pairs}" → could be ${z.sp.partLines.map(p => pname(p.op) + ' only ' + p.pairs).join(' + ')}${z.sp.rest ? ' + ' + op(z.x.op).name + ' ' + z.sp.rest : ''}`),
      fix: { label: 'Split those lines (pay only the missing part)', changes: () => dbl.map(z => `${z.wl.no}: cancel "${op(z.x.op).name} ${z.wl.pairs}" (${F.m(z.wl.amount || 0)}) and post ${z.sp.partLines.map(p => pname(p.op) + ' ' + p.pairs).join(' + ')}${z.sp.rest ? ' + ' + op(z.x.op).name + ' ' + z.sp.rest : ''} for ${F.ename(z.wl.emp)} on ${F.fd(z.wl.date)} (${F.m(Math.round(F.sum(z.sp.partLines, p => rateOf(p.op, z.item, z.wl.date) * p.pairs) + rateOf(z.x.op, z.item, z.wl.date) * z.sp.rest))})`),
        run: async () => { for (const z of dbl) await repost(z.wl, z.sp.partLines.concat(z.sp.rest ? [{ op: z.x.op, pairs: z.sp.rest }] : []), 'split: used ' + z.sp.k + ' waiting pairs'); } }, go: 'proddays' });
    /* b · the same line twice */
    const seen = {}, dup = []; logs.slice().sort((a, b) => String(a.createdAt || a.no).localeCompare(String(b.createdAt || b.no))).forEach(l => { const k = [l.date, l.emp, key(l), l.op, l.pairs, l.forLog || ''].join('#'); /* tops for two different finishers are two real lines */ if (seen[k]) dup.push({ keep: seen[k], copy: l }); else seen[k] = l; });
    if (dup.length) out.push({ key: 'pb-dup', sev: 'warn', area, t: 'The same production line entered twice (' + dup.length + ')', what: 'Same day, worker, job, colour, operation and pairs. Usually saved twice by mistake — the pairs and the wage are counted twice. If both are real, leave them.',
      list: dup.map(d => `${d.copy.no} = ${d.keep.no}: ${F.fd(d.copy.date)} ${F.ename(d.copy.emp)} · ${F.jno(d.copy.job)} · ${F.skuLabel(d.copy.item, vOf(d.copy))} · ${op(d.copy.op).name} ${d.copy.pairs} (${F.m(d.copy.amount || 0)})${d.copy.run ? ' — already paid' : ''}`),
      fix: dup.some(d => !d.copy.run) ? { label: 'Cancel the copies', changes: () => dup.filter(d => !d.copy.run).map(d => `Cancel ${d.copy.no} (keep ${d.keep.no}) — wage ${F.m(d.copy.amount || 0)} reversed`), run: () => cancelLogs(dup.filter(d => !d.copy.run).map(d => d.copy), 'duplicate of ' + 'earlier line') } : null, go: 'prodlog' });
    /* c · released more than finished · d · finished but not released */
    const over = [], ready = [];
    LIVEJ.forEach(j => (j.lines || []).forEach(ln => { const v = ln.variant || '', it = F.item(ln.item) || {}, fin = F.jobFinishedPairs(j, ln.item, v || (F.soleVariant ? F.soleVariant(j.id, ln.item) : '')), rel = F.sum(F.live('prd_releases').filter(r => r.job === j.id), r => F.sum((r.lines || []).filter(x => x.item === ln.item && (x.variant || '') === v), x => x.pairs || 0));
      if (!F.routingOf(ln.item).length) return; if (rel > fin) over.push(`${j.no} · ${F.skuLabel(ln.item, v)}: released ${rel} pairs, finished only ${fin}`);
      const last = logs.filter(l => l.job === j.id && l.item === ln.item).map(l => l.date).sort().pop(), pk = it.pack || 1, packs = Math.floor((fin - rel) / pk); if (packs > 0 && last && last <= F.addDays(T0, -2)) ready.push(`${j.no} · ${F.skuLabel(ln.item, v)}: ${packs} packs (${packs * pk} pairs) finished, not in stock — last work ${F.fd(last)}`); }));
    if (over.length) out.push({ key: 'pb-relover', sev: 'err', area, t: 'More pairs released to stock than finished (' + over.length + ')', what: 'Stock shows pairs the production entries do not. Either some production is not entered yet, or a release is too big — enter the missing production or cancel and redo the release.', list: over, go: 'jobs' });
    if (ready.length) out.push({ key: 'pb-ready', sev: 'info', area, t: 'Finished pairs waiting to go to stock (' + ready.length + ')', what: 'These pairs are finished but still in the job — they can\'t be sold until released.', list: ready, go: 'proddays' });
    /* e · parts waiting for days */
    const wait = []; LIVEJ.forEach(j => [...new Set(logs.filter(l => l.job === j.id).map(key))].forEach(k => { const [, item, v] = k.split('|'); (F.halfMade ? F.halfMade(j.id, item, v) : []).forEach(h => { const since = logs.filter(l => key(l) === k && parts(h.main).some(p => p.id === l.op)).map(l => l.date).sort().pop(); if (since && since <= F.addDays(T0, -3)) wait.push(`${j.no} · ${F.skuLabel(item, v)}: ${h.pairs} pairs have only ${h.done.join(' + ')} since ${F.fd(since)} — still to do ${h.missing.map(m => m.n + ' ' + m.short).join(', ')}`); }); }));
    if (wait.length) out.push({ key: 'pb-wait', sev: 'info', area, t: 'Half-made pairs waiting 3+ days (' + wait.length + ')', what: 'The other part is not made yet. Give it to a worker — or, if it was made as whole pairs, use the split fix above.', list: wait, go: 'proddays' });
    /* f · work on a day off or by an absent worker · g · piece pay to a salaried worker · h · work on a closed job */
    const off = [], abs = [], sal = [], cl = [], from = F.addDays(T0, -60);
    logs.filter(l => l.date >= from).forEach(l => { const e = F.emp(l.emp) || {}, j = F.job(l.job);
      if (F.dayWeight && F.dayWeight(l.date) === 0) off.push(`${l.no} ${F.fd(l.date)} (${(F.dayInfo(l.date).n || 'day off')}) · ${F.ename(l.emp)} · ${op(l.op).name} ${l.pairs}`);
      const a = F.get('pay_attendance', l.date), s = a && a.rows && a.rows[l.emp] && a.rows[l.emp].s; if (s === 'A' || s === 'L') abs.push(`${l.no} ${F.fd(l.date)} · ${F.ename(l.emp)} marked ${s === 'A' ? 'absent' : 'on leave'} but has ${op(l.op).name} ${l.pairs} pairs`);
      if ((l.amount || 0) > 0 && ['monthly', 'weekly', 'dailysal'].includes(e.payType) && !e.piece) sal.push(`${l.no} ${F.fd(l.date)} · ${e.name} (${e.payType}) piece pay ${F.m(l.amount)} — paid twice with the salary?`);
      const shut = j && j.status !== 'open' && !(j.status === 'completed' && j.completed && l.date <= j.completed);   /* work up to the completion day belongs to a completed job */
      if (j && (shut || l.date < j.date)) cl.push(`${l.no} ${F.fd(l.date)} · ${j.no} is ${l.date < j.date ? 'dated after this line (' + F.fd(j.date) + ')' : j.status + (j.completed ? ' on ' + F.fd(j.completed) : '')}`); });
    if (off.length) out.push({ key: 'pb-off', sev: 'warn', area, t: 'Production entered on a day off (' + off.length + ')', what: 'Check the date. If the factory really worked that day, set the day to "Working" in Working Days.', list: off, go: 'calendar' });
    if (abs.length) out.push({ key: 'pb-abs', sev: 'warn', area, t: 'Production by a worker marked absent (' + abs.length + ')', what: 'Either the attendance or the production line is wrong.', list: abs, go: 'attendance' });
    if (sal.length) out.push({ key: 'pb-sal', sev: 'warn', area, t: 'Piece pay booked for a salaried worker (' + sal.length + ')', what: 'A salaried worker gets the salary; piece pay on top pays him twice. Set the line\'s pay to 0 (work counted, no wage), or tick "also piece work" on the employee if both are right.', list: sal, go: 'prodlog' });
    if (cl.length) out.push({ key: 'pb-closed', sev: 'err', area, t: 'Production on a closed job or before the job started (' + cl.length + ')', what: 'Cost went to a job that should not get it. Re-open the job or move the line to the right job/date.', list: cl, go: 'jobs' });
    /* j · an item's "last purchase price" left by a cancelled GRN / bill (it would show as its cost when the stock is 0) */
    /* only a price that came from a CANCELLED GRN / bill (same rate, same date) — a price typed by hand or from opening stock is never touched */
    const cxRate = {}; ['pur_grns', 'pur_bills'].forEach(c => F.rows(c).filter(d => ['cancelled', 'void'].includes(d.status)).forEach(d => (d.lines || []).forEach(l => { (cxRate[l.item] = cxRate[l.item] || []).push({ rate: l.rate, date: d.date }); })));
    const bp = F.lastLiveBuy ? F.rows('mst_items').filter(i => i.cat !== F.FG && (i.buyPrice || 0) > 0 && (cxRate[i.id] || []).some(c => c.rate === i.buyPrice && (!i.lastBuy || i.lastBuy === c.date))).map(i => { const lb = F.lastLiveBuy(i.id), la = F.lastAvgCost ? F.lastAvgCost(i.id, '') : 0, r = lb ? lb.rate : la;
      return r && r !== i.buyPrice ? { i, r, lb, src: lb ? 'last real purchase ' + F.fd(lb.date) : 'last real average cost' } : null; }).filter(Boolean) : [];
    if (bp.length) out.push({ key: 'pb-buy', sev: 'warn', area, t: 'Last purchase price is wrong for ' + bp.length + ' item' + (bp.length > 1 ? 's' : ''), what: 'The price came from a GRN or bill that was cancelled later. When the stock of the item is 0, costs and estimates use this price — so a wrong one makes "expected final" costs too high or too low.',
      list: bp.map(x => `${x.i.code || ''} ${x.i.name || ''}: shows ${F.m(x.i.buyPrice)} (from a cancelled GRN / bill) — ${x.src}: ${F.m(x.r)}`),
      fix: { label: 'Set them back to the real price', changes: () => bp.map(x => `${x.i.code} last purchase price ${F.m(x.i.buyPrice)} → ${F.m(x.r)}`), run: () => F.run('buyfix', t => { bp.forEach(x => t.put('mst_items', Object.assign(F.clone(x.i), { buyPrice: x.r, lastBuy: x.lb ? x.lb.date : x.i.lastBuy || '' }))); t.audit('fix', 'mst_items', bp.length + ' items', 'last purchase price from live purchases'); }) }, go: 'items' });
    /* m · articles in an open job whose materials were never issued (added with "own materials", issue screen closed) — v3.29.12 */
    const mm = []; F.rows('prd_jobs').filter(j => j.status === 'open').forEach(j => { let G = []; try { G = F.jobArticleGroups(j.id) || []; } catch (e) { G = []; }
      G.forEach(g => { if (g.pairs > 0 && !g.mat && g.remMat > 0 && g.relPairs < g.pairs) mm.push({ j, g }); }); });
    if (mm.length) out.push({ key: 'pb-matmiss', sev: 'warn', area: 'stock', t: 'Articles with no materials issued (' + mm.length + ')', what: 'These articles are in an open job but none of their BOM materials were issued to it — usually added with "own materials" and the issue screen was closed. Their cost so far has no material, so the cost per pair looks too low. Open the job → Issue materials.',
      list: mm.map(x => `${x.j.no} · ${(x.g.it || {}).code || ''} ${x.g.pairs} prs — materials still to issue ${F.m(x.g.remMat)} (${F.m(Math.round(x.g.remMat / Math.max(1, x.g.pairs)))} a pair)`), go: 'jobs' });
    /* n · small materials (misc rate: glue, thread…) never charged for some articles — usually articles added later; their cost per pair is too low by the misc rate (v3.29.12) */
    const mz = []; F.rows('prd_jobs').filter(j => j.status === 'open').forEach(j => { let G = []; try { G = F.jobArticleGroups(j.id) || []; } catch (e) { G = []; }
      G.forEach(g => { if (g.mat > 0 && g.remMis > 0 && g.remMis >= Math.round((F.miscRateOf ? F.miscRateOf(g.it) : 0) * g.pairs * 0.99)) mz.push({ j, g }); }); });
    if (mz.length) out.push({ key: 'pb-misc', sev: 'warn', area: 'stock', t: 'Small materials not charged for ' + mz.length + ' article' + (mz.length > 1 ? 's' : ''), what: 'These articles have their BOM materials, but the small materials at the misc rate (glue, thread…) were never charged to them — usually because they were added to the job after the misc charge. Their cost per pair is too low by the misc rate. Open the job → Misc → charge to these articles.',
      list: mz.map(x => `${x.j.no} · ${(x.g.it || {}).code || ''} ${x.g.pairs} prs — ${F.m(x.g.remMis)} (${F.m(Math.round(x.g.remMis / Math.max(1, x.g.pairs)))} a pair)${x.g.relPairs ? ' · ' + x.g.relPairs + ' prs already released' : ''}`), go: 'jobs' });
    /* o · wages of a run spread over the wrong jobs — a run for several days charged to the jobs open on its LAST day (before v3.29.15) */
    const wkOpen = d => F.topRuleOn && F.topRuleOn(d) && F.topWeekOpen(d);   /* a running week still changes: it is shared at its end, or when pairs are released */
    const wa = F.wageAllocDiffs().filter(x => !wkOpen(x.r.to));
    if (wa.length) out.push({ key: 'pb-wagealloc', sev: 'err', area: 'stock', t: 'Wages charged to the wrong jobs (' + wa.length + ' run' + (wa.length > 1 ? 's' : '') + ')', what: 'A pay run for several days was charged to the jobs open on its last day, so a job that started later got the pay of days before it existed. Each day of the run should go to the jobs open on that day' + (F.topExtra && F.topExtra() ? ', and there only to the articles whose tops the daily workers made that week' : '') + '. Fixing moves the cost between the jobs only — wages, cash and profit do not change.',
      list: wa.map(x => `${x.r.no} ${F.fd(x.r.from)} – ${F.fd(x.r.to)}: ${x.txt}`), fix: { label: 'Charge each day to the right jobs', changes: () => wa.map(x => `${x.r.no}: allocation cancelled and posted again day by day`), run: () => F.run('wagefix', t => { F.txWageAllocFix(t, wa); t.audit('fix', 'pay_runs', wa.length + ' runs', 'wages re-charged day by day'); }) }, go: 'payroll' });
    /* k · a fixed cost counted twice: its real cost is booked for the month AND the daily charge accrued it too */
    const tw = F.fixedTwice ? F.fixedTwice() : [];
    if (tw.length) out.push({ key: 'fx-twice', sev: 'err', area: 'stock', t: 'Fixed costs counted twice (' + tw.length + ')', what: 'The real cost of the month is booked (for example rent with "Book"), and the daily fixed-cost charge also accrued the same cost — so the profit of the month shows it twice. Clearing the daily accrual leaves the real cost once. Job costs do not change.',
      list: tw.map(x => `${x.m} · ${x.a} ${(F.acct(x.a) || {}).name || ''}: ${F.m(x.amt)} accrued by the daily charge on top of the booked cost`), fix: { label: 'Clear the double accruals', changes: () => tw.map(x => { const r = F.rows('acc_recurring').find(y => y.active !== false && y.acc === x.a && (y.book || {})[x.m] && F.fxInRate && F.fxInRate(y, x.m)); return r && !((r.paid || {})[x.m] || []).length ? `${x.m}: the month booking of ${r.name} (${F.m(r.book[x.m].amt)}) is cancelled — it is already charged day by day; pay it with Pay… when the money goes out` : `${x.m}: Dr 2310 / Cr ${x.a} ${F.m(x.amt)} — the cost stays once`; }), run: () => F.run('fx2', t => { tw.forEach(x => { const r = F.rows('acc_recurring').find(y => y.active !== false && y.acc === x.a && (y.book || {})[x.m] && (y.mode || 'accrue') === 'accrue' && F.fxInRate && F.fxInRate(y, x.m)), bj = r && F.get('acc_journal', r.book[x.m].je);
        if (bj && !bj.void && !((r.paid || {})[x.m] || []).length) { /* rent in the daily rate: the daily charge stays, the extra month booking goes (v3.29.9) */ t.voidJe(bj.id, 'Booked twice — this cost is charged day by day (daily fixed rate)'); const y = F.clone(r); delete y.book[x.m]; y.months = (y.months || []).filter(q => q !== x.m); t.put('acc_recurring', y); } else F.txSettleHead(t, x.m, x.a); }); t.audit('fix', 'acc_journal', tw.length + ' heads', 'double fixed-cost accrual cleared'); }) }, go: 'recurring' });
    /* l · pay-only fixed costs whose month is over: make the month's cost = what was paid */
    const tu = F.fxTrueUpDue ? F.fxTrueUpDue() : [];
    if (tu.length) out.push({ key: 'fx-true', sev: 'warn', area: 'stock', t: 'Fixed costs: paid amount differs from the days charged (' + tu.length + ')', what: 'The month is over. The cost of the month should be what was really paid. The difference is put on the cost account (job costs do not change).',
      list: tu.map(x => `${x.m} · ${x.acc} ${(F.acct(x.acc) || {}).name || ''}: paid ${F.m(x.paid)}, charged by the days ${F.m(x.charged)} → ${x.diff > 0 ? '+' : ''}${F.m(x.diff)}`), fix: { label: 'Put the differences right', changes: () => tu.map(x => `${x.m}: ${x.diff > 0 ? 'Dr ' + x.acc + ' / Cr 2310' : 'Dr 2310 / Cr ' + x.acc} ${F.m(Math.abs(x.diff))}`), run: () => F.run('fxtu', t => { tu.forEach(x => F.txFxTrueUp(t, x.m, x.acc)); }) }, go: 'recurring' });
    /* i · fixed-cost days shared on old figures (charged before the day's production was entered, or production changed) */
    const st = F.absorbStale ? F.absorbStale().filter(x => !wkOpen(x.a.date)) : [];
    if (st.length) out.push({ key: 'pb-absorb', sev: 'warn', area, t: 'Daily fixed costs shared on old figures (' + st.length + ' day' + (st.length > 1 ? 's' : '') + ')', what: 'These days were charged to the jobs before that day\'s production was entered (or it changed later), so the share between jobs is not by the work done. Share them again — the day\'s total stays the same, only the split between jobs changes.',
      list: st.map(x => `${F.fd(x.a.date)} (${F.m(x.a.total)}): ` + [...new Set([...Object.keys(x.was), ...Object.keys(x.now)])].map(k => `${F.jno(k)} ${F.m(x.was[k] || 0)} → ${F.m(x.now[k] || 0)}`).join(' · ')),
      fix: { label: 'Share these days again', changes: () => st.map(x => `${F.fd(x.a.date)}: reverse the day's charge and charge it again by ${(F.ABSORB_BY || {})[x.p.basis] || x.p.basis}`), run: () => F.run('absredo', t => { st.forEach(x => F.txAbsorbRedo(t, x.a.date)); t.audit('fix', 'prd_absorb', st.length + ' days', 'shared again'); }) }, go: 'recurring' });
    return out; };
  const scan0 = F.brainScan; if (scan0) F.brainScan = function () { const r = scan0.apply(this, arguments); try { const P = F.prodBrain(); r.issues.push(...P); if (!P.length) r.passed.push('Production entries: no double counting, copies or wrong days'); } catch (e) { console.warn('prodBrain', e); } return r; };
})(window.F);
