/* ============================================================================
   OPERATIONS PLUS (v3.19)
   ---------------------------------------------------------------------------
   1. ONE-GO OPERATIONS — an operation can do in one go what other operations
      do in parts.  Example F0133 flat:
          Top making      10.00 / pair   ┐ the split way (two workers)
          Bottom making   12.00 / pair   ┘
          Flat complete   22.00 / pair   → "does in one go: Top + Bottom" (one worker)
      A pair is finished when every REQUIRED operation is done, where a one-go
      operation counts for each operation it covers:
          finished = min( top + complete , bottom + complete )
      Any mix of the two ways on the same job is counted correctly.
   2. Daily production is checked against the job's planned pairs.
   3. 📅 Production by day — what was made on a day, pairs finished that day,
      confirm the day, release ready packs to finished-goods stock.
   4. Data organiser — categories, operation order, restored production
      without its wage entry, articles without a process … found and fixed.
   ============================================================================ */
(F => {
  const today = F.today, op = id => F.get('mst_operations', id) || {}, OPS = () => F.rows('mst_operations').filter(o => !o.parent && o.active !== false).sort((a, b) => (a.seq || 0) - (b.seq || 0) || String(a.name).localeCompare(String(b.name)));
  const LIVE = l => !['cancelled', 'void'].includes(l.status);

  /* ---------------- 1. one-go operations ---------------- */
  F.opCovers = id => (op(id).covers || []).filter(c => c !== id && F.get('mst_operations', c));
  /* split an article's process into what must be done and the one-go alternatives */
  F.procParts = (itemId, date) => { const proc = F.processOf(itemId, date), ids = proc.map(x => x.op), cov = id => F.opCovers(id).filter(c => ids.includes(c)), combo = ids.filter(id => cov(id).length);
    let req = ids.filter(id => !combo.includes(id)); if (!req.length) req = combo.slice();
    return { proc, ids, req, combo, cov }; };
  F.doneOf = (P, m, opId) => (m[opId] || 0) + F.sum(P.combo.filter(c => c !== opId && P.cov(c).includes(opId)), c => m[c] || 0);
  F.finishFromMap = (itemId, m, date) => { const P = F.procParts(itemId, date); return P.req.length ? Math.min(...P.req.map(o => F.doneOf(P, m, o))) : 0; };
  /* labour per pair = the split way (the one-go rate is an alternative, not an extra) */
  const lpp0 = F.labourPerPair; F.labourPerPair = (itemId, date) => { try { const P = F.procParts(itemId, date); return F.sum(P.proc.filter(x => P.req.includes(x.op)), x => x.rate); } catch (e) { return lpp0(itemId, date); } };
  F.labourOfList = list => { const ids = list.map(x => x.op), combo = ids.filter(id => F.opCovers(id).some(c => ids.includes(c))); let req = list.filter(x => !combo.includes(x.op)); if (!req.length) req = list; return F.sum(req, x => x.rate); };

  /* operation pairs of one job / article / colour, optionally up to a date */
  F.opPairsTo = (jobId, itemId, variant, to, extra) => { const m = {}; F.live('prd_logs').concat(extra || []).filter(l => l.job === jobId && l.item === itemId && (!to || l.date <= to) && (variant == null || (l.variant || F.soleVariant(jobId, itemId)) === variant)).forEach(l => { m[l.op] = (m[l.op] || 0) + (l.pairs || 0); }); return m; };
  F.jobFinishedPairs = (j, itemId, variant, extra, to) => F.finishFromMap(itemId, F.opPairsTo(j.id, itemId, variant, to, extra), to);
  F.jobPlanned = (j, itemId, variant) => { const it = F.item(itemId) || {}; return F.sum((j.lines || []).filter(l => l.item === itemId && (variant == null || (l.variant || '') === (variant || '') || (!variant && (j.lines || []).filter(x => x.item === itemId).length === 1))), l => (l.pairs != null && !l.packs ? l.pairs : (l.packs || 0) * (it.pack || 1))); };
  F.isFinishOp = l => { try { const P = F.procParts(l.item, l.date), last = P.req[P.req.length - 1]; return l.op === last || P.cov(l.op).includes(last); } catch (e) { return false; } };

  /* operation editor: order, name, rate, and "does in one go" */
  F.act.opEdit = id => {
    const o = id ? F.get('mst_operations', id) : { seq: (Math.max(0, ...F.rows('mst_operations').map(x => x.seq || 0)) + 1), rates: {} }, others = OPS().filter(x => x.id !== id && !F.opCovers(x.id).length);
    F.modal(id ? 'Edit operation' : 'New operation', `<div class="row3">${F.fld('No. (order)', F.inp('op_seq', o.seq, { type: 'number' }))}${F.fld('Operation *', F.inp('op_name', o.name, { ph: 'e.g. Flat top making' }))}${F.fld('Default rate per pair (Rs)', F.inp('op_rate', o.rate ? F.dc(o.rate) : '', { type: 'number', step: '0.01' }))}</div>
      <h3 style="margin-top:10px">Does in one go (optional)</h3><p class="muted sm">Tick the operations this one replaces when ONE worker does the whole job. Example: "Flat complete making" does <i>Top making</i> + <i>Bottom making</i> in one go. Link all of them to the category or article: pairs are finished either way — or with a mix of both — and are never counted twice.</p>
      <div class="chips" style="flex-wrap:wrap">${others.length ? others.map(x => `<label class="chip"><input type="checkbox" class="opcov" value="${x.id}" ${(o.covers || []).includes(x.id) ? 'checked' : ''}> ${x.seq ? x.seq + '. ' : ''}${F.esc(x.name)}</label>`).join('') : '<span class="muted sm">Add the part operations first.</span>'}</div>`,
      `<button class="btn" data-act="close">Cancel</button><button class="btn p" data-act="opSave" data-id="${id || ''}">Save</button>`, 'md');
  };
  F.act.opSave = id => { const name = F.val('op_name').trim(); if (!name) return F.toast('Name required', 'err');
    if (F.rows('mst_operations').some(x => x.id !== id && String(x.name).trim().toLowerCase() === name.toLowerCase())) return F.toast('An operation called "' + name + '" already exists', 'err');
    const covers = F.$$('.opcov:checked').map(x => x.value); if (id && covers.length && F.rows('mst_operations').some(x => (x.covers || []).includes(id))) return F.toast(name + ' is itself done in one go by another operation — an operation cannot both replace and be replaced', 'err');
    F.run('op', t => { t.put('mst_operations', Object.assign(id ? F.clone(F.get('mst_operations', id)) : { rates: {}, catRates: {}, from: '' }, { name, seq: parseInt(F.val('op_seq')) || 0, rate: F.c(F.val('op_rate')), covers })); }).then(ok => { if (ok) { F.close(); F.render(); } }); };
  /* order: move up / down and renumber 1, 2, 3 … */
  F.act.opMove = v => { const [id, d] = v.split('|'), L = OPS(), i = L.findIndex(x => x.id === id), j = i + +d; if (j < 0 || j >= L.length) return; [L[i], L[j]] = [L[j], L[i]]; F.run('opord', t => L.forEach((x, k) => { if ((x.seq || 0) !== k + 1) t.put('mst_operations', Object.assign(F.clone(x), { seq: k + 1 })); }), 'Order changed').then(() => F.render()); };
  F.act.opRenum = () => F.run('opren', t => { let n = 0; OPS().forEach((x, k) => { if ((x.seq || 0) !== k + 1) { n++; t.put('mst_operations', Object.assign(F.clone(x), { seq: k + 1 })); } }); if (!n) throw new Error('Already numbered 1 – ' + OPS().length); t.audit('renumber', 'mst_operations', n + ' operations', ''); }, 'Operations numbered 1, 2, 3 …').then(() => F.render());

  /* ---------------- 2. daily production checked against the job ---------------- */
  const logSave0 = F.act.logSave;
  F.act.logSave = () => { if (F.S._noPlanChk) return logSave0(); const esc = F.esc; try { const rows = (F.G.pl && F.G.pl.rows || []).filter(r => r.pairs > 0 && r.job && r.sku && r.op), date = F.val('pl_d'), extra = rows.map(r => { const [item, variant] = r.sku.split('|'); return { job: r.job, item, variant: variant || '', op: r.op, pairs: r.pairs, date }; }), keys = [...new Set(extra.map(x => x.job + '|' + x.item + '|' + x.variant))], over = [];
      /* never more of a part than the job's pairs: a pair whose TOP is made can only get its BOTTOM (or STICHING), not a whole pair again */
      keys.forEach(k => { const [jid, item, variant] = k.split('|'), j = F.job(jid); if (!j) return; const plan = F.jobPlanned(j, item, variant); if (!plan) return; const m0 = F.opPairsTo(jid, item, variant), m1 = F.opPairsTo(jid, item, variant, null, extra), P = F.procParts(item, date);
        const bad = P.req.filter(o => F.doneOf(P, m1, o) > plan); if (!bad.length) return;
        const left = o => Math.max(0, plan - F.doneOf(P, m0, o)), mains = [...new Set(P.req.map(o => op(o).parent).filter(Boolean))];
        const have = P.req.map(o => `${esc(op(o).partName || op(o).name)} ${F.doneOf(P, m0, o)}/${plan}`).join(' · '), only = P.req.filter(o => op(o).parent && m0[o]).map(o => `${esc(op(o).partName)} only ${m0[o]}`).join(', '), whole = mains.map(x => m0[x] || 0).reduce((a, b) => a + b, 0);
        const canWhole = mains.length ? Math.min(...P.req.filter(o => mains.includes(op(o).parent)).map(left)) : null;
        over.push(`<b>${esc(F.skuLabel(item, variant))}</b> · ${esc(j.no)} — planned <b>${plan}</b> pairs<br>Already entered: ${have}${whole || only ? ` <small class="muted">(whole pair ${whole}${only ? ', ' + only : ''})</small>` : ''}<br>Your lines would make: <span class="bad">${bad.map(o => esc(op(o).partName || op(o).name) + ' ' + F.doneOf(P, m1, o)).join(', ')}</span> — more than ${plan}<br><span class="good">You can still enter: ${canWhole != null ? 'whole pair ' + canWhole + ' · ' : ''}${P.req.map(o => esc(op(o).partName || op(o).name) + ' ' + left(o)).join(' · ')}</span>`); });
      const box = F.$('pl_over'); if (box) box.remove();
      if (over.length) { const mb = F.$('mw') && F.$('mw').querySelector('.mb'); if (mb) { mb.insertAdjacentHTML('afterbegin', `<div id="pl_over" class="note err" style="margin-bottom:10px"><b>⛔ Not saved — more than the job's pairs</b><br>${over.join('<hr style="border:0;border-top:1px dashed #e8b4b4;margin:6px 0">')}<br><small>If the TOP was already entered, enter only the BOTTOM for those pairs (not the whole pair). Fix the lines, then post again.</small></div>`); mb.scrollTop = 0; } return F.toast('More than the job\'s pairs — see the red box at the top', 'err'); } } catch (e) { console.warn('plan check', e); }
    return logSave0(); };

  /* ---------------- 3. production by day: confirm & release ---------------- */
  const chk = () => (F.get('sys_settings', 'prodcheck') || { id: 'prodcheck', days: {} });
  F.prodDay = d => { const logs = F.live('prd_logs').filter(l => l.date === d), keys = [...new Set(logs.map(l => l.job + '|' + l.item + '|' + (l.variant || '')))];
    return keys.map(k => { const [jid, item, variant] = k.split('|'), j = F.job(jid) || { id: jid, no: '?', lines: [] }, it = F.item(item) || {}, ls = logs.filter(l => l.job === jid && l.item === item && (l.variant || '') === variant);
      const v = variant || F.soleVariant(jid, item), finTo = F.jobFinishedPairs(j, item, v, null, d), finPrev = F.jobFinishedPairs(j, item, v, null, F.addDays(d, -1)), plan = F.jobPlanned(j, item, v);
      const rel = F.sum(F.live('prd_releases').filter(r => r.job === jid), r => F.sum((r.lines || []).filter(x => x.item === item && (x.variant || '') === (v || '')), x => x.pairs || 0)), pack = it.pack || 1, ready = Math.max(0, finTo - rel);
      return { j, item, variant: v, it, ls, ops: F.by(ls, l => l.op), finToday: finTo - finPrev, finTo, plan, rel, ready, packs: Math.floor(ready / pack), pack, open: j.status === 'open' }; })
      .sort((a, b) => String(a.j.no).localeCompare(String(b.j.no)) || String(a.it.code).localeCompare(String(b.it.code))); };
  F.route('proddays', {
    title: 'Production by day', render() {
      const s = F.st('proddays'); if (!s.d) s.d = today(); const d = s.d, R = F.prodDay(d), c = chk().days[d], logs = F.live('prd_logs').filter(l => l.date === d), ops = OPS().filter(o => logs.some(l => l.op === o.id));
      let h = F.head('Production by day — confirm & release', `<button class="btn p edit" data-act="logNew">+ Daily production</button>`, 'What every worker did on the day, how many pairs got FINISHED that day (their whole process done — one-go work counted), and what is ready to go to finished-goods stock.') + `<div class="pbar"><button class="btn sm" data-act="pdGo" data-id="-1">◀ Previous day</button><input type="date" value="${d}" data-on="pdD" style="width:auto"><button class="btn sm" data-act="pdGo" data-id="1">Next day ▶</button><button class="btn sm" data-act="pdGo" data-id="0">Today</button><b>${F.fd(d)}</b></div>`;
      h += `<div class="kpis">${F.kpi('Entries', logs.length)}${F.kpi('Pair-operations', F.sum(logs, l => l.pairs))}${F.kpi('Pairs finished this day', F.sum(R, r => r.finToday), '', '')}${F.kpi('Piece wages', F.rs(F.sum(logs, l => l.amount)))}${F.kpi('Ready to release', F.sum(R.filter(r => r.open), r => r.packs) + ' packs', F.sum(R.filter(r => r.open), r => r.packs * r.pack) + ' pairs', F.sum(R.filter(r => r.open), r => r.packs) ? 'warn' : '')}</div>`;
      if (!logs.length) return h + F.empty('No production entered for ' + F.fd(d) + '.', '<button class="btn p" data-act="logNew">+ Daily production</button>');
      h += `<div class="tw"><table><tr><th>Job</th><th>Article / colour</th>${ops.map(o => `<th class="r">${F.esc(o.name)}${F.opCovers(o.id).length ? ' <small title="does in one go">⇄</small>' : ''}</th>`).join('')}<th class="r">Finished this day</th><th class="r">Finished to date / planned</th><th class="r">Released</th><th class="r">Ready</th></tr>`
        + R.map(r => `<tr><td><a href="#" data-act="jobView" data-id="${r.j.id}">${F.esc(r.j.no)}</a></td><td>${F.esc(F.skuLabel(r.item, r.variant))}</td>${ops.map(o => `<td class="r">${F.sum(r.ops[o.id] || [], l => l.pairs) || ''}</td>`).join('')}<td class="r"><b>${r.finToday}</b></td><td class="r">${r.finTo} / ${r.plan || '?'}${r.plan && r.finTo > r.plan ? ' <span class="bad">over</span>' : ''}</td><td class="r">${r.rel}</td><td class="r ${r.packs ? 'good' : ''}">${r.ready ? r.ready + ' prs' : ''}${r.packs ? '<br><b>' + r.packs + ' packs</b>' : ''}</td></tr>`).join('') + '</table></div>';
      h += `<h3 style="margin-top:12px">Who did what</h3>` + F.table([['Worker', l => F.esc(F.ename(l.emp))], ['Job', l => F.esc((F.job(l.job) || {}).no || '')], ['Article', l => F.esc(F.skuLabel(l.item, l.variant))], ['Operation', l => F.esc(op(l.op).name || '?')], ['Pairs', l => l.pairs, 'r'], ['Rate', l => F.m(l.rate), 'r'], ['Wage', l => F.m(l.amount), 'r', ls => F.m(F.sum(ls, l => l.amount))]], logs.slice().sort((a, b) => F.ename(a.emp).localeCompare(F.ename(b.emp))), { filter: false });
      const rel = R.filter(r => r.open && r.packs);
      h += `<div class="pa" style="margin-top:12px">${rel.length ? `<button class="btn p edit" data-act="pdRelease">📦 Release ${F.sum(rel, r => r.packs)} packs (${F.sum(rel, r => r.packs * r.pack)} pairs) to finished-goods stock, dated ${F.fd(d)}</button>` : ''}${c ? `<span class="note g">✔ Day confirmed by ${F.esc(c.by || '')} ${c.at ? F.fdt ? F.fdt(c.at) : c.at.slice(0, 16).replace('T', ' ') : ''} — ${c.pairs} pair-operations, ${c.fin} pairs finished</span> <button class="btn sm" data-act="pdConfirm">Confirm again</button>` : `<button class="btn edit" data-act="pdConfirm">✔ Confirm this day's production</button>`}</div>`
        + (c && (c.pairs !== F.sum(logs, l => l.pairs) || c.n !== logs.length) ? '<p class="bad sm">Production of this day changed after it was confirmed — check and confirm again.</p>' : '')
        + '<p class="muted sm">"Finished" counts a pair once its whole article process is done — either by the part operations or by a one-go operation (⇄), or a mix. Only whole packs are released; the rest waits for the next day.</p>';
      return h;
    }
  });
  F.on.pdD = t => { F.st('proddays').d = t.value || today(); F.render(); };
  F.act.pdGo = n => { const s = F.st('proddays'); s.d = +n ? F.addDays(s.d || today(), +n) : today(); F.render(); };
  F.act.pdConfirm = () => { const d = F.st('proddays').d || today(), logs = F.live('prd_logs').filter(l => l.date === d), R = F.prodDay(d);
    F.run('pdc', t => { const c = F.clone(chk()); c.days = c.days || {}; c.days[d] = { by: (F.user && (F.user.email || F.user.name)) || '', at: new Date().toISOString(), n: logs.length, pairs: F.sum(logs, l => l.pairs), fin: F.sum(R, r => r.finToday) }; t.put('sys_settings', c); t.audit('confirm', 'prd_logs', F.fd(d), c.days[d].pairs + ' pair-ops'); }, 'Production of ' + F.fd(d) + ' confirmed').then(() => F.render()); };
  F.act.pdRelease = () => { const d = F.st('proddays').d || today(), R = F.prodDay(d).filter(r => r.open && r.packs), byJob = F.by(R, r => r.j.id);
    if (!F.ask('Release to finished-goods stock, dated ' + F.fd(d) + ':\n\n' + R.map(r => `${r.j.no} · ${F.skuLabel(r.item, r.variant)}: ${r.packs} packs (${r.packs * r.pack} pairs)`).join('\n'))) return;
    F.run('pdrel', t => { Object.keys(byJob).forEach(jid => { const j = F.job(jid); F.txRelease(t, j, d, byJob[jid].map(r => ({ item: r.item, variant: r.variant, packs: r.packs, pairs: r.packs * r.pack })), true); }); }, 'Released to finished goods').then(() => F.render()); };

  /* ---------------- 4. data organiser ---------------- */
  F.fgCatsAll = () => [...new Set((F.setting('fgCats') || []).concat(F.rows('mst_items').filter(i => i.cat === F.FG && i.sub).map(i => String(i.sub).trim())).filter(Boolean))].sort((a, b) => a.localeCompare(b));
  F.dataIssues = () => { const I = [], add = x => I.push(Object.assign({ area: 'data' }, x)), set = F.setting('fgCats') || [], FG = F.rows('mst_items').filter(i => i.cat === F.FG);
    const missCat = [...new Set(FG.map(i => String(i.sub || '').trim()).filter(c => c && !set.includes(c)))];
    if (missCat.length) add({ key: 'dt-cats', sev: 'warn', t: missCat.length + ' article categor' + (missCat.length > 1 ? 'ies are' : 'y is') + ' used on articles but not in the category list', what: 'They do not appear when you make a new article. Fix adds them to Settings → Finished-good categories.', list: missCat, fix: 'dataFixCats', go: 'settings' });
    const noCat = FG.filter(i => !i.sub && i.active !== false); if (noCat.length) add({ key: 'dt-nocat', sev: 'warn', t: noCat.length + ' article' + (noCat.length > 1 ? 's have' : ' has') + ' no category', what: 'Without a category the article has no process, so daily production cannot be entered for it. Open the article and choose its category.', list: noCat.map(i => i.code + ' ' + (i.name || '')), go: 'items' });
    const p = (F.get('sys_settings', 'process') || {}).cur; if (p) { const noProc = F.fgCatsAll().filter(c => !(p.cats[c] || []).length && FG.some(i => i.sub === c && i.active !== false)); if (noProc.length) add({ key: 'dt-noproc', sev: 'warn', t: noProc.length + ' categor' + (noProc.length > 1 ? 'ies have' : 'y has') + ' no operations linked', what: 'Articles of these categories cannot get daily production. Link their operations in Operations & Processes.', list: noProc.map(c => c + ' (' + FG.filter(i => i.sub === c).length + ' articles)'), go: 'operations' }); }
    const O = OPS(), seqs = O.map(o => o.seq || 0), badSeq = O.some((o, k) => (o.seq || 0) !== k + 1); if (O.length && badSeq) add({ key: 'dt-opseq', sev: 'info', t: 'Operation numbers are not 1, 2, 3 …', what: 'Some operations share a number or have none (' + seqs.join(', ') + '). Fix numbers them 1 – ' + O.length + ' in their current order.', fix: 'dataFixOps', go: 'operations' });
    const dupOp = Object.values(F.by(O, o => String(o.name).trim().toLowerCase())).filter(x => x.length > 1); if (dupOp.length) add({ key: 'dt-opdup', sev: 'warn', t: dupOp.length + ' operation name' + (dupOp.length > 1 ? 's are' : ' is') + ' entered twice', what: 'Rename or stop using one of each pair (Operations & Processes → Operation list).', list: dupOp.map(x => x[0].name + ' × ' + x.length), go: 'operations' });
    const J = new Set(F.rows('acc_journal').map(j => j.id)), noJe = F.live('prd_logs').filter(l => l.amount > 0 && (!l.je || !J.has(l.je)));
    if (noJe.length) add({ key: 'dt-logje', sev: 'err', t: noJe.length + ' daily production entr' + (noJe.length > 1 ? 'ies have' : 'y has') + ' no wage entry in the books (' + F.m(F.sum(noJe, l => l.amount)) + ')', what: 'Usually production restored from a backup without its journal: the piece wage is not owed to the worker in the books and the job is not charged. Fix posts the wage (Dr piece wages / Cr piece wages payable to the worker) and charges the job, on the production date.', list: noJe.slice(0, 25).map(l => `${l.no || ''} ${F.fd(l.date)} · ${F.ename(l.emp)} · ${F.skuLabel(l.item, l.variant)} · ${l.pairs} prs · ${F.m(l.amount)}`), fix: 'dataFixLogs', go: 'prodlog' });
    const badRef = F.live('prd_logs').filter(l => !F.emp(l.emp) || !F.item(l.item) || !F.job(l.job) || !F.get('mst_operations', l.op)); if (badRef.length) add({ key: 'dt-logref', sev: 'err', t: badRef.length + ' daily production entr' + (badRef.length > 1 ? 'ies point' : 'y points') + ' to a missing worker, article, job or operation', what: 'Restore the missing record from the same backup, or cancel these entries.', list: badRef.slice(0, 25).map(l => `${l.no || ''} ${F.fd(l.date)} — ${!F.emp(l.emp) ? 'worker ' : ''}${!F.item(l.item) ? 'article ' : ''}${!F.job(l.job) ? 'job ' : ''}${!F.get('mst_operations', l.op) ? 'operation ' : ''}missing`), go: 'prodlog' });
    const notIn = F.live('prd_logs').filter(l => F.item(l.item) && F.get('mst_operations', l.op) && !F.routingOf(l.item, l.date).includes(l.op)); if (notIn.length) add({ key: 'dt-logproc', sev: 'warn', t: notIn.length + ' production entr' + (notIn.length > 1 ? 'ies are for operations' : 'y is for an operation') + ' not in the article\'s process', what: 'They are paid but never count towards finished pairs. Link the operation to the category / article (Operations & Processes).', list: [...new Set(notIn.map(l => (F.item(l.item) || {}).code + ' — ' + op(l.op).name))].slice(0, 25), go: 'operations' });
    const dupE = Object.values(F.by(F.rows('mst_employees').filter(e => e.active !== false), e => String(e.name || '').trim().toLowerCase())).filter(x => x.length > 1); if (dupE.length) add({ key: 'dt-empdup', sev: 'warn', t: dupE.length + ' worker name' + (dupE.length > 1 ? 's are' : ' is') + ' in the list twice', what: 'Often after a restore. Keep one, set the other inactive (Employees), so attendance and pay go to one record.', list: dupE.map(x => x[0].name + ' × ' + x.length), go: 'employees' });
    const unc = Object.keys(F.by(F.live('prd_logs').filter(l => l.date < today() && l.date >= F.addDays(today(), -30)), l => l.date)).filter(d => !chk().days[d]).sort(); if (unc.length) add({ key: 'dt-pdconf', sev: 'info', t: unc.length + ' production day' + (unc.length > 1 ? 's are' : ' is') + ' not confirmed', what: 'Open Production by day, check the pairs and confirm.', list: unc.map(F.fd), go: 'proddays' });
    return I; };
  F.act.dataFixCats = () => F.run('fixcats', t => { const s = F.clone(F.get('sys_settings', 'main') || { id: 'main' }); s.fgCats = F.fgCatsAll(); t.put('sys_settings', s); t.audit('fix', 'sys_settings', 'fgCats', s.fgCats.join(', ')); }, 'Categories organised').then(() => F.render());
  F.act.dataFixOps = () => F.act.opRenum();
  F.act.dataFixLogs = () => { const J = new Set(F.rows('acc_journal').map(j => j.id)), L = F.live('prd_logs').filter(l => l.amount > 0 && (!l.je || !J.has(l.je)) && F.emp(l.emp) && F.job(l.job));
    if (!L.length) return F.toast('Nothing to fix (entries with a missing worker or job must be fixed first)', 'err');
    if (!F.ask('Post the missing wage entries for ' + L.length + ' production entries (' + F.m(F.sum(L, l => l.amount)) + ')?\n\nEach on its own date: Dr 5110 piece wages / Cr 2210 payable to the worker, charged to its job.')) return;
    F.run('fixlogs', t => { L.forEach(l => { const src = { t: 'piece', id: l.id, no: l.no || 'PL' }; const je = t.post({ date: l.date, narr: 'Piece work ' + (l.no || '') + ' — ' + F.ename(l.emp) + ' · ' + op(l.op).name + ' ' + l.pairs + ' prs ' + ((F.item(l.item) || {}).code || '') + ' · ' + F.job(l.job).no + ' (restored)', src, lines: [{ a: '5110', dr: l.amount, e: l.emp }, { a: '2210', cr: l.amount, e: l.emp }] });
      try { F.txAllocate(t, je, [{ job: l.job, art: F.key(l.item, l.variant), w: 1 }]); } catch (e) { } t.put('prd_logs', Object.assign(F.clone(l), { je: je.id })); }); t.audit('fix', 'prd_logs', L.length + ' entries', 'wage entries posted'); }, 'Wage entries posted').then(() => F.render()); };
  const scan3 = F.brainScan; F.brainScan = function () { const R = scan3.apply(this, arguments); try { const D = F.dataIssues(); D.forEach(x => R.issues.push(x)); [['dt-cats', 'Every article category is in the category list'], ['dt-logje', 'Every production entry has its wage in the books'], ['dt-opseq', 'Operations are numbered 1, 2, 3 …']].filter(([k]) => !D.some(x => x.key === k)).forEach(([, t]) => R.passed.push(t)); const o = { err: 0, warn: 1, info: 2 }; R.issues.sort((a, b) => o[a.sev] - o[b.sev]); F.S._brain = R.issues; F.S._brainN = R.issues.filter(x => x.sev !== 'info').length; } catch (e) { console.warn('data organiser', e); } return R; };
  /* after any restore / import: organise at once, then show what is left */
  F.afterRestore = async () => { try { const miss = F.fgCatsAll().filter(c => !(F.setting('fgCats') || []).includes(c)); if (miss.length) { const s = F.clone(F.get('sys_settings', 'main') || { id: 'main' }); s.fgCats = F.fgCatsAll(); await F.db.importOps([{ col: 'sys_settings', rec: s }]); F.toast(miss.length + ' article categories added to the list: ' + miss.join(', '), 'ok'); } const D = F.dataIssues().filter(x => x.sev !== 'info'); if (D.length) F.toast(D.length + ' thing' + (D.length > 1 ? 's' : '') + ' to organise after the restore — see the Accounting Brain', 'warn'); } catch (e) { console.warn(e); } };
})(window.F);

/* ============================================================================
   💎 NET WORTH (v3.19) — what the business owns minus what it owes, as at a date,
   how it moved month by month, and why it moved (profit vs capital / drawings).
   Read straight from the ledger, so it always equals the Balance Sheet.
   ============================================================================ */
(F => {
  const balsTo = to => { const m = {}; F.lines().forEach(l => { if (l.date <= to) m[l.a] = (m[l.a] || 0) + (l.dr || 0) - (l.cr || 0); }); return m; };
  F.netWorthAt = to => { const m = balsTo(to), A = [], L = []; F.rows('acc_accounts').forEach(a => { const d = m[a.code] || 0; if (!d) return; if (a.type === 'asset') A.push([a, d]); if (a.type === 'liability') L.push([a, -d]); }); const ta = F.sum(A, x => x[1]), tl = F.sum(L, x => x[1]); return { A, L, ta, tl, nw: ta - tl }; };
  const profit = (from, to) => -F.sum(F.lines().filter(l => l.date >= from && l.date <= to && (F.acct(l.a) || {}).type && ['income', 'expense'].includes(F.acct(l.a).type)), l => (l.dr || 0) - (l.cr || 0));
  F.addReport('networth', 'Financial statements', 'Net worth — what the business owns minus what it owes', (from, to) => {
    const N = F.netWorthAt(to), N0 = F.netWorthAt(F.addDays(from, -1)), pr = profit(from, to), other = N.nw - N0.nw - pr, m = F.m;
    const grp = (xs, sign) => { const g = F.by(xs, x => x[0].grp || 'Other'); return Object.keys(g).map(k => `<tr class="sub"><td colspan="2"><b>${F.esc(k)}</b></td><td class="r">${m(F.sum(g[k], x => x[1]))}</td></tr>` + g[k].sort((a, b) => a[0].code.localeCompare(b[0].code)).map(([a, v]) => `<tr><td style="padding-left:18px">${a.code}</td><td>${F.esc(a.name)}</td><td class="r">${m(v)}</td></tr>`).join('')).join(''); };
    const months = []; for (let d = F.monthEnd(F.addDays(F.monthStart(to), -335)); d <= F.monthEnd(to); d = F.monthEnd(F.addDays(d, 1))) { months.push(d > to ? to : d); if (d >= to) break; }
    const trend = months.map(d => { const x = F.netWorthAt(d); return { d, ta: x.ta, tl: x.tl, nw: x.nw }; }).filter(x => x.ta || x.tl), mx = Math.max(1, ...trend.map(x => Math.abs(x.nw)));
    return `<div class="kpis">${F.kpi('Owns (assets)', F.rs(N.ta))}${F.kpi('Owes (liabilities)', F.rs(N.tl))}${F.kpi('Net worth ' + F.fd(to), F.rs(N.nw), '', N.nw < 0 ? 'bad' : 'good')}${F.kpi('Change since ' + F.fd(F.addDays(from, -1)), (N.nw - N0.nw >= 0 ? '+' : '') + F.rs(N.nw - N0.nw), '', N.nw - N0.nw < 0 ? 'bad' : '')}</div>
      <div class="cols"><div><h3>What the business owns</h3><table>${grp(N.A)}<tr class="grp"><td colspan="2">Total assets</td><td class="r">${m(N.ta)}</td></tr></table>
        <h3 style="margin-top:12px">What the business owes</h3><table>${grp(N.L)}<tr class="grp"><td colspan="2">Total liabilities</td><td class="r">${m(N.tl)}</td></tr></table>
        <table style="margin-top:8px"><tr class="grp"><td>NET WORTH = assets − liabilities</td><td class="r">${m(N.nw)}</td></tr></table></div>
      <div><h3>Why it moved (${F.fd(from)} – ${F.fd(to)})</h3><table><tr><td>Net worth on ${F.fd(F.addDays(from, -1))}</td><td class="r">${m(N0.nw)}</td></tr><tr><td>+ Profit / − loss of the period</td><td class="r">${m(pr)}</td></tr><tr><td>+ Capital put in / − drawings & opening entries</td><td class="r">${m(other)}</td></tr><tr class="grp"><td>Net worth on ${F.fd(to)}</td><td class="r">${m(N.nw)}</td></tr></table>
        <h3 style="margin-top:12px">Month by month</h3><table><tr><th>Month end</th><th class="r">Owns</th><th class="r">Owes</th><th class="r">Net worth</th><th></th></tr>${trend.map(x => `<tr><td>${F.fd(x.d)}</td><td class="r">${m(x.ta)}</td><td class="r">${m(x.tl)}</td><td class="r"><b>${m(x.nw)}</b></td><td style="width:120px"><div class="bar"><i style="width:${Math.abs(x.nw) / mx * 100}%;${x.nw < 0 ? 'background:#c33' : ''}"></i></div></td></tr>`).join('')}</table>
        <p class="muted sm">Net worth equals the equity on the Balance Sheet (capital + retained profit + this year's profit − drawings). Stock is at cost, fixed assets after depreciation, cheques in hand at face value.</p></div></div>`;
  }, 'Assets − liabilities as at the date, month-by-month trend, and what changed it');
})(window.F);

/* ============================================================================
   🧩 OPERATION PARTS (v3.19.1)
   A main operation (PU FINAL MAKING) can be split into parts (TOP, BOTTOM, or any
   name) with their own rates. Wherever the main operation is linked, its parts
   come with it automatically. In daily production:
       PU FINAL MAKING          → pairs fully made by one worker
       PU FINAL MAKING › TOP    → half made — waits for BOTTOM
   finished = min over parts of (part + main). Half-made pairs are shown until
   the missing part is entered.
   ============================================================================ */
(F => {
  const op = id => F.get('mst_operations', id) || {}, today = F.today;
  F.opParts = id => F.rows('mst_operations').filter(p => p.parent === id && p.active !== false).sort((a, b) => (a.pseq || 0) - (b.pseq || 0));
  /* the process of an article includes the parts of every linked main operation, right after it */
  const po0 = F.processOf;
  F.processOf = (itemId, date) => { const L = po0(itemId, date), ids = L.map(x => x.op), out = [];
    L.forEach(x => { if (op(x.op).parent) return; out.push(x); F.opParts(x.op).forEach(p => { if (!ids.includes(p.id)) out.push({ op: p.id, rate: p.rate || 0, src: 'part', catRate: null, parent: x.op }); }); });
    L.filter(x => op(x.op).parent && !out.some(y => y.op === x.op)).forEach(x => out.push(x)); return out; };
  /* a main operation with parts covers its parts */
  const cov0 = F.opCovers; F.opCovers = id => { const ps = F.opParts(id).map(p => p.id); return ps.length ? ps.concat(cov0(id).filter(c => !ps.includes(c))) : cov0(id); };

  /* editor: main operation + its parts */
  const edit0 = F.act.opEdit;
  F.act.opEdit = id => { const o = id ? op(id) : null; if (o && o.parent) return F.act.opEdit(o.parent); edit0(id);
    F.S._parts = id ? F.opParts(id).map(p => ({ id: p.id, n: p.partName || p.name, r: p.rate ? F.dc(p.rate) : '' })) : [];
    const box = document.createElement('div'); box.innerHTML = `<h3 style="margin-top:12px">🧩 Parts — when the work is split between workers</h3><p class="muted sm">Example: PU FINAL MAKING split into <b>TOP</b> and <b>BOTTOM</b>. In daily production choose the main operation when one worker makes the whole pair, or a part when it is split. A pair is finished when every part is done (or the main operation). Pairs with only some parts done show as <b>half made</b>.</p><div id="op_parts"></div><button class="btn sm" data-act="opPartAdd">+ Add part</button>`;
    const body = F.$('op_name').closest('.mb'), anchor = body.querySelector('h3'); body.insertBefore(box, anchor || null); if (anchor) anchor.textContent = 'Or: does other operations in one go (optional)'; drawParts(); };
  const drawParts = () => { const el = F.$('op_parts'); if (!el) return; el.innerHTML = F.S._parts.length ? `<table><tr><th>Part name</th><th class="r">Rate / pair (Rs)</th><th></th></tr>${F.S._parts.map((p, i) => `<tr><td><input class="opp_n" data-i="${i}" value="${F.esc(p.n)}" placeholder="e.g. TOP"></td><td><input class="opp_r r" data-i="${i}" type="number" step="0.01" value="${p.r}" style="width:110px"></td><td><button class="x" data-act="opPartRm" data-id="${i}">✕</button></td></tr>`).join('')}<tr><td class="muted sm">Parts total</td><td class="r"><b id="opp_tot"></b></td><td></td></tr></table>` : '<p class="muted sm">No parts — this operation is always done whole.</p>';
    F.$$('.opp_n,.opp_r').forEach(x => x.addEventListener('input', () => { const p = F.S._parts[+x.dataset.i]; if (x.classList.contains('opp_n')) p.n = x.value; else p.r = x.value; tot(); })); tot(); };
  const tot = () => { const t = F.$('opp_tot'); if (t) t.textContent = F.m(F.sum(F.S._parts, p => F.c(p.r || 0))); };
  F.act.opPartAdd = () => { F.S._parts.push({ n: F.S._parts.length ? '' : 'TOP', r: '' }); if (F.S._parts.length === 1) F.S._parts.push({ n: 'BOTTOM', r: '' }); drawParts(); };
  F.act.opPartRm = i => { F.S._parts.splice(+i, 1); drawParts(); };
  F.act.opSave = id => {
    const name = F.val('op_name').trim(); if (!name) return F.toast('Name required', 'err');
    if (F.rows('mst_operations').some(x => x.id !== id && !x.parent && String(x.name).trim().toLowerCase() === name.toLowerCase())) return F.toast('An operation called "' + name + '" already exists', 'err');
    const parts = (F.S._parts || []).map(p => ({ id: p.id, n: String(p.n || '').trim(), r: F.c(p.r || 0) })).filter(p => p.n || p.id);
    if (parts.some(p => !p.n)) return F.toast('Every part needs a name', 'err'); if (parts.length === 1) return F.toast('A split needs at least two parts (e.g. TOP and BOTTOM) — or remove the part', 'err');
    if (new Set(parts.map(p => p.n.toLowerCase())).size < parts.length) return F.toast('Two parts have the same name', 'err'); if (parts.some(p => !p.r)) return F.toast('Enter the rate of every part', 'err');
    const covers = F.$$('.opcov:checked').map(x => x.value);
    F.run('op', t => { const mid = id || F.uid(), old = id ? F.clone(op(id)) : { rates: {}, catRates: {}, from: '' };
      t.put('mst_operations', Object.assign(old, { id: mid, name, seq: parseInt(F.val('op_seq')) || 0, rate: F.c(F.val('op_rate')), covers }));
      const keep = []; parts.forEach((p, k) => { const pid = p.id || F.uid(); keep.push(pid); t.put('mst_operations', Object.assign(p.id ? F.clone(op(p.id)) : { rates: {}, catRates: {}, from: '' }, { id: pid, parent: mid, partName: p.n, name: name + ' › ' + p.n, rate: p.r, pseq: k + 1, seq: parseInt(F.val('op_seq')) || 0, active: true })); });
      F.rows('mst_operations').filter(p => p.parent === mid && !keep.includes(p.id) && p.active !== false).forEach(p => { if (F.rows('prd_logs').some(l => l.op === p.id)) t.put('mst_operations', Object.assign(F.clone(p), { active: false })); else t.del('mst_operations', p.id); });
      t.audit('op', 'mst_operations', name, parts.length ? 'parts: ' + parts.map(p => p.n + ' ' + F.m(p.r)).join(' + ') : '');
    }).then(ok => { if (ok) { F.close(); F.render(); } }); };

  /* half made: parts done but the pair not finished yet */
  F.halfMade = (jobId, itemId, variant, to) => { const m = F.opPairsTo(jobId, itemId, variant, to), out = [];
    F.processOf(itemId, to).filter(x => !op(x.op).parent && F.opParts(x.op).length).forEach(x => { const ps = F.opParts(x.op), d = ps.map(p => (m[p.id] || 0) + (m[x.op] || 0)), fin = Math.min(...d), mx = Math.max(...d);
      if (mx > fin) out.push({ main: x.op, pairs: mx - fin, done: ps.filter((p, k) => d[k] === mx).map(p => p.partName || p.name), missing: ps.filter((p, k) => d[k] < mx).map((p, k) => ({ n: p.partName || p.name, short: mx - d[ps.indexOf(p)] })) }); });
    return out; };
  const pd0 = F.prodDay; F.prodDay = d => pd0(d).map(r => Object.assign(r, { half: F.halfMade(r.j.id, r.item, r.variant, d) }));
  const r0 = F.routes.proddays.render; F.routes.proddays.render = () => { let h = r0(); const d = F.st('proddays').d || today(), R = F.prodDay(d), H = R.filter(r => r.half.length);
    if (!H.length) return h;
    const tbl = `<div class="card warn" style="margin:10px 0"><h3>🧩 Half made — waiting for the other part (as at end of ${F.fd(d)})</h3><table><tr><th>Job</th><th>Article / colour</th><th>Operation</th><th class="r">Pairs</th><th>Done</th><th>Still to do</th></tr>${H.map(r => r.half.map(x => `<tr><td>${F.esc(r.j.no)}</td><td>${F.esc(F.skuLabel(r.item, r.variant))}</td><td>${F.esc(op(x.main).name)}</td><td class="r"><b>${x.pairs}</b></td><td class="good">${x.done.map(F.esc).join(' + ')}</td><td class="bad">${x.missing.map(m => F.esc(m.n) + ' ' + m.short + ' prs').join(', ')}</td></tr>`).join('')).join('')}</table></div>`;
    return h.replace('<h3 style="margin-top:12px">Who did what</h3>', tbl + '<h3 style="margin-top:12px">Who did what</h3>'); };
})(window.F);

/* ============================================================================
   🗑 DELETE AN OPERATION (v3.19.2)
   Never used in daily production → deleted with its parts.
   Used → hidden (kept for the old wages and reports) and unlinked everywhere.
   Either way it is removed from every category / article process and from
   any "does in one go" list.
   ============================================================================ */
(F => {
  const op = id => F.get('mst_operations', id) || {};
  const edit1 = F.act.opEdit;
  F.act.opEdit = id => { edit1(id); const o = id ? op(id) : null; if (!o || !o.id || o.parent) return; const f = F.$('mw') && F.$('mw').querySelector('.mf'); if (f) f.insertAdjacentHTML('afterbegin', `<button class="btn d edit" data-act="opDel" data-id="${o.id}" style="margin-right:auto">🗑 Delete operation</button>`); };
  F.act.opDel = id => { const o = op(id); if (!o.id) return; const ids = [id].concat(F.rows('mst_operations').filter(p => p.parent === id).map(p => p.id)), used = F.rows('prd_logs').filter(l => ids.includes(l.op)), P = F.get('sys_settings', 'process');
    const inCats = P ? Object.keys(P.cur.cats).filter(c => (P.cur.cats[c] || []).some(x => ids.includes(x.op))) : [], inArts = P ? Object.keys(P.cur.arts).filter(a => ((P.cur.arts[a].extra || []).some(x => ids.includes(x.op)))) : [];
    if (!F.ask(`Delete "${o.name}"?\n\n` + (inCats.length ? 'It is unlinked from: ' + inCats.join(', ') + '\n' : '') + (inArts.length ? 'Removed as extra work from ' + inArts.length + ' article(s)\n' : '') + (used.length ? `\nIt was used in ${used.length} daily production entr${used.length > 1 ? 'ies' : 'y'}, so it is HIDDEN, not erased — those wages and reports stay as they are.` : '\nIt was never used, so it is deleted completely.'))) return;
    F.run('opdel', t => {
      if (P) { const d = F.clone(P); Object.keys(d.cur.cats).forEach(c => { d.cur.cats[c] = (d.cur.cats[c] || []).filter(x => !ids.includes(x.op)); }); Object.values(d.cur.arts).forEach(a => { a.extra = (a.extra || []).filter(x => !ids.includes(x.op)); a.skip = (a.skip || []).filter(x => !ids.includes(x)); ids.forEach(i => { if (a.rates) delete a.rates[i]; }); }); t.put('sys_settings', d); }
      F.rows('mst_operations').filter(x => !ids.includes(x.id) && (x.covers || []).some(c => ids.includes(c))).forEach(x => t.put('mst_operations', Object.assign(F.clone(x), { covers: x.covers.filter(c => !ids.includes(c)) })));
      ids.forEach(i => { if (F.rows('prd_logs').some(l => l.op === i)) t.put('mst_operations', Object.assign(F.clone(op(i)), { active: false })); else t.del('mst_operations', i); });
      t.audit(used.length ? 'hide' : 'delete', 'mst_operations', o.name, inCats.length ? 'unlinked from ' + inCats.join(', ') : '');
    }, used.length ? o.name + ' hidden and unlinked' : o.name + ' deleted').then(ok => { if (ok) { F.close(); F.render(); } }); };
})(window.F);

/* ============================================================================
   🛡 VERSION GUARD (v3.19.4) — every computer records the newest CORDO version
   used on this company's data. A computer running an OLDER version shows a red
   bar with "Update now", so no device silently works with old code on new data.
   ============================================================================ */
(F => {
  const cmp = (a, b) => { const x = String(a || '0').split('.').map(Number), y = String(b || '0').split('.').map(Number); for (let i = 0; i < 3; i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) - (y[i] || 0); } return 0; };
  F.verCmp = cmp; let busy = false;
  const bar = (max) => { let el = document.getElementById('verbar'); if (!max) { if (el) el.remove(); return; } if (!el) { el = document.createElement('div'); el.id = 'verbar'; el.style.cssText = 'position:fixed;top:0;left:0;right:0;z-index:9999;background:#b3261e;color:#fff;padding:8px 14px;font:600 13px system-ui;display:flex;gap:12px;align-items:center;justify-content:center;box-shadow:0 2px 8px rgba(0,0,0,.3)'; document.body.appendChild(el); }
    el.innerHTML = `⚠ This computer runs CORDO ${F.esc(F.ver)} — CORDO ${F.esc(max)} is already used on this company's data. Update before entering more, so both computers work the same way. <button id="verbtn" style="background:#fff;color:#b3261e;border:0;border-radius:6px;padding:5px 12px;font-weight:700;cursor:pointer">Update now</button>`;
    document.getElementById('verbtn').onclick = async () => { if (window.erpDesk && window.erpDesk.update) { window.erpDesk.update(); return; } try { const r = await navigator.serviceWorker.getRegistration(); if (r) await r.update(); } catch (e) { } setTimeout(() => location.reload(), 1500); }; };
  const check = async () => { if (busy || !F.ver || !F.get) return; const d = F.get('sys_settings', 'appver'); if (!F.rows('sys_settings').length) return; busy = true;
    try { const max = (d && d.max) || '0';
      if (cmp(F.ver, max) > 0 && (!F.colWritable || F.colWritable('sys_settings'))) { F.S._secSkip = true; try { await F.db.commit([{ col: 'sys_settings', rec: Object.assign(d ? F.clone(d) : { id: 'appver' }, { id: 'appver', max: F.ver, at: new Date().toISOString(), by: (F.user && (F.user.email || F.user.name)) || '', desktop: !!window.erpDesk }) }]); } finally { F.S._secSkip = false; } bar(null); }
      else bar(cmp(F.ver, max) < 0 ? max : null);
    } catch (e) { console.warn('version guard', e); } busy = false; };
  setTimeout(check, 6000); setInterval(check, 120000);
})(window.F);

/* ============================================================================
   🔒 PRODUCTION GUARDS (v3.19.7)
   · an article / colour must be in the job it is entered against — refused, not warned
   · articles carrying "extra work" copied from an old routing list, and categories
     with every operation linked, are found and cleared (with permission)
   ============================================================================ */
(F => {
  const op = id => F.get('mst_operations', id) || {};
  F.inJob = (jobId, sku) => { const j = F.job(jobId); if (!j || !sku) return false; const [item, variant] = String(sku).split('|'); return (j.lines || []).some(l => l.item === item && (!l.variant || !variant || l.variant === variant)); };
  const save1 = F.act.logSave;
  F.act.logSave = () => { const rows = (F.G.pl && F.G.pl.rows || []).filter(r => r.emp || r.pairs || r.sku || r.op), bad = [];
    rows.forEach((r, i) => { if (r.job && r.sku && !F.inJob(r.job, r.sku)) bad.push(`Line ${i + 1}: ${F.skuLabel(...r.sku.split('|'))} is not in ${(F.job(r.job) || {}).no || 'the job'}`); if (r.sku && r.op && !F.routingOf(r.sku.split('|')[0], F.val('pl_d')).includes(r.op)) bad.push(`Line ${i + 1}: ${op(r.op).name || 'that operation'} is not in the process of ${F.skuLabel(...r.sku.split('|'))}`); });
    if (bad.length) { F.toast(bad.slice(0, 4).join(' · ') + (bad.length > 4 ? ' …' : '') + ' — fix these lines (choose an article of the job, or the right job).', 'err'); return; }
    return save1(); };

  const main = () => F.rows('mst_operations').filter(o => !o.parent && o.active !== false);
  const extraIssues = () => { const P = F.get('sys_settings', 'process'); if (!P) return { arts: [], cats: [] }; const M = main().map(o => o.id);
    const arts = Object.entries(P.cur.arts || {}).filter(([id, a]) => F.item(id) && (a.extra || []).length >= 2).map(([id, a]) => ({ id, code: F.item(id).code, n: a.extra.length, names: a.extra.map(x => op(x.op).name || '(deleted)') }));
    const cats = M.length >= 4 ? Object.entries(P.cur.cats || {}).filter(([c, L]) => M.every(id => (L || []).some(x => x.op === id))).map(([c]) => c) : [];
    return { arts, cats }; };
  F.act.dataFixExtra = () => { const X = extraIssues(); if (!X.arts.length && !X.cats.length) return F.toast('Nothing to clear', 'ok');
    if (!F.ask('Clear these operation links?\n\n' + (X.arts.length ? 'Extra work on ' + X.arts.length + ' article(s): ' + X.arts.slice(0, 12).map(a => a.code).join(', ') + (X.arts.length > 12 ? ' …' : '') + '\n' : '') + (X.cats.length ? 'ALL operations linked to: ' + X.cats.join(', ') + '\n' : '') + '\nAfterwards each article shows only the operations of its category. Link the right operations again where needed (Operations & Processes). Past production is not changed.')) return;
    F.run('fixextra', t => { const d = F.clone(F.get('sys_settings', 'process')); X.arts.forEach(a => { d.cur.arts[a.id].extra = []; }); X.cats.forEach(c => { d.cur.cats[c] = []; }); t.put('sys_settings', d); t.audit('fix', 'sys_settings', 'process', 'cleared extra work on ' + X.arts.length + ' articles' + (X.cats.length ? ', all-operations links on ' + X.cats.join(', ') : '')); }, 'Operation links cleaned').then(() => F.render()); };
  const di0 = F.dataIssues; F.dataIssues = () => { const I = di0(), X = extraIssues();
    if (X.arts.length) I.push({ area: 'data', key: 'dt-extra', sev: 'warn', t: X.arts.length + ' article' + (X.arts.length > 1 ? 's carry' : ' carries') + ' extra operations on top of their category', what: 'Usually copied from an old routing list when processes were first set up — that is why daily production shows operations you did not link. Fix clears this extra work so each article shows only its category\'s operations.', list: X.arts.slice(0, 25).map(a => a.code + ': ' + a.names.join(', ')), fix: 'dataFixExtra', go: 'operations' });
    if (X.cats.length) I.push({ area: 'data', key: 'dt-catall', sev: 'warn', t: 'Every operation is linked to ' + X.cats.length + ' categor' + (X.cats.length > 1 ? 'ies' : 'y'), what: 'A category rarely needs every operation — this is the old automatic setup. Fix clears them; then link the right operations.', list: X.cats, fix: 'dataFixExtra', go: 'operations' });
    return I; };
})(window.F);

/* ============================================================================
   🔄 INCOMPLETE COPY ON THIS COMPUTER (v3.19.8) — the process points to
   operations this computer does not have: its local copy is out of date.
   Fix = full re-download from the cloud (Cloud Usage → Full re-download).
   ============================================================================ */
(F => {
  const di1 = F.dataIssues; F.dataIssues = () => { const I = di1(), P = F.get('sys_settings', 'process'); if (!P) return I;
    const ids = new Set(); Object.values(P.cur.cats || {}).forEach(L => (L || []).forEach(x => ids.add(x.op))); Object.values(P.cur.arts || {}).forEach(a => (a.extra || []).forEach(x => ids.add(x.op)));
    const miss = [...ids].filter(id => !F.get('mst_operations', id)), lm = F.live('prd_logs').filter(l => l.op && !F.get('mst_operations', l.op)).length;
    if (miss.length || lm) I.unshift({ area: 'data', key: 'dt-stale', sev: 'err', t: 'This computer\'s copy of the data looks incomplete', what: (miss.length ? miss.length + ' operation' + (miss.length > 1 ? 's are' : ' is') + ' linked in the processes but missing on this computer' : '') + (lm ? (miss.length ? '; ' : '') + lm + ' production entr' + (lm > 1 ? 'ies point' : 'y points') + ' to missing operations' : '') + '. Lists then show wrong or blank operations. Fix downloads everything again from the cloud (one time, about one read per record).', fix: F.mode === 'local' ? '' : 'cuFull', go: 'usage' });
    return I; };
})(window.F);

/* ============================================================================
   🕒 OLD PROCESS VERSIONS WITH NO PRODUCTION (v3.19.9) — an older dated version
   of the processes is used for earlier dates. If no production was entered in
   those dates it only hides your current links (e.g. back-dated entry shows
   every operation). Fix: the current process applies to every date.
   ============================================================================ */
(F => {
  F.act.dataFixVers = () => { const d0 = F.get('sys_settings', 'process'); if (!d0) return; const L = F.live('prd_logs'), keep = (d0.versions || []).filter(v => L.some(l => l.date >= (v.from || '') && l.date <= v.until));
    if (!F.ask('Make the current processes apply to every date?\n\n' + ((d0.versions || []).length - keep.length) + ' older version(s) with no production entered will be removed' + (keep.length ? ' (' + keep.length + ' with production kept)' : '') + '. Past production is not changed.')) return;
    F.run('fixvers', t => { const d = F.clone(d0); d.versions = keep.map(v => F.clone(v)); if (!keep.length && !L.some(l => l.date < (d.from || ''))) d.from = ''; else if (keep.length) d.from = F.addDays(keep[keep.length - 1].until, 1); t.put('sys_settings', d); t.audit('process', 'sys_settings', 'process', 'removed unused older versions'); }, 'Processes apply to every date').then(() => F.render()); };
  const di2 = F.dataIssues; F.dataIssues = () => { const I = di2(), d = F.get('sys_settings', 'process'); if (!d || !(d.versions || []).length) return I; const L = F.live('prd_logs'), unused = d.versions.filter(v => !L.some(l => l.date >= (v.from || '') && l.date <= v.until));
    if (unused.length) I.push({ area: 'data', key: 'dt-vers', sev: 'warn', t: 'Older process versions hide your current operation links for earlier dates', what: 'Dates before ' + F.fd(d.from) + ' use an older version of the processes, and no production was entered in those dates yet. Back-dated daily production then shows the old operations. Fix makes the current processes apply to every date.', list: unused.map(v => (v.from ? F.fd(v.from) : 'start') + ' – ' + F.fd(v.until)), fix: 'dataFixVers', go: 'operations' });
    return I; };
})(window.F);

/* ============================================================================
   💰 RATES THAT NEVER GO STALE (v3.20.0)
   1 · a main operation with parts is priced as the SUM of its parts everywhere
       (whole pair by one worker = TOP + BOTTOM + … , never an old copied rate)
   2 · editing an operation's rate offers to update every category that uses it
   3 · the Brain lists categories whose rate differs from the operation's rate
   ============================================================================ */
(F => {
  const op = id => F.get('mst_operations', id) || {};
  F.partsSum = id => F.sum(F.opParts(id), p => p.rate || 0);
  const po1 = F.processOf;
  F.processOf = (itemId, date) => po1(itemId, date).map(x => { const ps = op(x.op).parent ? [] : F.opParts(x.op); return ps.length ? Object.assign({}, x, { rate: F.partsSum(x.op), src: 'sum of parts' }) : (op(x.op).parent ? Object.assign({}, x, { src: 'part' }) : x); });
  /* the rate source shown in daily production */
  const items0 = F.procOpItems; F.procOpItems = sku => { if (!sku) return []; const i = sku.split('|')[0]; return F.processOf(i, F.val('pl_d') || F.today()).map(x => ({ v: x.op, l: op(x.op).name, s: F.m(x.rate) + (x.src === 'sum of parts' ? ' · whole pair' : x.src === 'part' ? ' · part' : x.src === 'extra work' ? ' · extra' : x.src === 'article' ? ' · article rate' : '') })); };
  /* categories / articles whose stored rate differs from the operation's own rate (operations without parts) */
  F.rateDiffs = () => { const P = F.get('sys_settings', 'process'), out = []; if (!P) return out;
    Object.entries(P.cur.cats || {}).forEach(([c, L]) => (L || []).forEach(x => { const o = op(x.op); if (!o.id || o.parent || F.opParts(o.id).length || !o.rate) return; if ((x.rate || 0) !== o.rate) out.push({ c, op: o.id, was: x.rate || 0, now: o.rate }); }));
    return out; };
  F.act.dataFixRates = only => { const D = F.rateDiffs().filter(d => !only || d.op === only); if (!D.length) return F.toast('All category rates match their operations', 'ok');
    if (!F.ask('Use the operation rate in these categories?\n\n' + D.map(d => `${d.c} · ${op(d.op).name}: ${F.m(d.was)} → ${F.m(d.now)}`).join('\n') + '\n\nNew daily production uses the new rate. Production already posted keeps its wages.')) return;
    return F.run('fixrates', t => { const d = F.clone(F.get('sys_settings', 'process')); D.forEach(x => (d.cur.cats[x.c] || []).forEach(e => { if (e.op === x.op) e.rate = x.now; })); t.put('sys_settings', d); t.audit('rate', 'sys_settings', 'process', D.map(x => x.c + ' ' + op(x.op).name + ' ' + F.m(x.was) + '→' + F.m(x.now)).join(', ')); }, 'Category rates updated').then(() => F.render()); };
  /* after saving an operation: if its rate changed and categories use another rate, offer to update them */
  const save2 = F.act.opSave;
  F.act.opSave = id => { const before = id ? (op(id).rate || 0) : null; const r = save2(id);
    Promise.resolve(r).then(() => setTimeout(() => { const o = id ? op(id) : F.rows('mst_operations').filter(x => !x.parent).sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')))[0]; if (!o || !o.id || F.opParts(o.id).length) return; if (before !== null && before === o.rate) return; if (F.rateDiffs().some(d => d.op === o.id)) F.act.dataFixRates(o.id); }, 400)); return r; };
  const di3 = F.dataIssues; F.dataIssues = () => { const I = di3(), D = F.rateDiffs();
    if (D.length) I.push({ area: 'data', key: 'dt-rates', sev: 'warn', t: D.length + ' categor' + (D.length > 1 ? 'y rates differ' : 'y rate differs') + ' from the operation\'s own rate', what: 'Each category keeps the rate copied when the operation was linked, so editing the operation did not reach it. Daily production uses the category rate. Fix uses the operation rate (or change it per category in Operations & Processes if the difference is on purpose).', list: D.map(d => `${d.c} · ${op(d.op).name}: category ${F.m(d.was)}, operation ${F.m(d.now)}`), fix: 'dataFixRates', go: 'operations' });
    return I; };
})(window.F);

/* ============================================================================
   ⋯ ROW ACTION MENUS (v3.21) — in every list, a cell with two or more action
   buttons is folded into one small "⋯" button that opens a menu
   (open, print, edit, cancel …). Entry tables and single buttons are untouched.
   ============================================================================ */
(F => {
  const isAct = el => (el.tagName === 'BUTTON' || el.tagName === 'A') && (el.dataset.act || el.getAttribute('href'));
  const fold = root => { if (!root) return; root.querySelectorAll('td').forEach(td => { if (td.dataset.kb || td.closest('.grid,[data-grid],form,.nokb')) return; const kids = [...td.children]; if (kids.length < 2 || !kids.every(isAct) || td.textContent.trim().length > 120) return;
      td.dataset.kb = '1'; const wrap = document.createElement('div'); wrap.className = 'kb'; const b = document.createElement('button'); b.type = 'button'; b.className = 'kbt'; b.title = 'Actions'; b.textContent = '⋯'; const m = document.createElement('div'); m.className = 'km';
      kids.forEach(k => { k.classList.remove('sm'); if (/cancel|delete|remove|void|purge/i.test((k.dataset.act || '') + ' ' + k.textContent)) k.classList.add('kd'); m.appendChild(k); }); wrap.appendChild(b); wrap.appendChild(m); td.appendChild(wrap); td.classList.add('kbc'); }); };
  let pend = 0; const run = () => { pend = 0; fold(document.getElementById('view')); };
  const start = () => { const v = document.getElementById('view'); if (!v) return setTimeout(start, 500); new MutationObserver(() => { if (!pend) pend = requestAnimationFrame(run); }).observe(v, { childList: true, subtree: true }); run(); };
  start();
  const close = () => document.querySelectorAll('.kb.o').forEach(k => k.classList.remove('o'));
  document.addEventListener('click', e => { const t = e.target.closest('.kbt'); if (t) { e.preventDefault(); e.stopPropagation(); const k = t.parentElement, open = k.classList.contains('o'); close(); if (!open) { k.classList.add('o'); const r = t.getBoundingClientRect(), m = k.querySelector('.km'); m.style.top = Math.min(r.bottom + 4, window.innerHeight - m.offsetHeight - 8) + 'px'; m.style.left = Math.max(8, r.right - m.offsetWidth) + 'px'; } return; } if (e.target.closest('.km')) { setTimeout(close, 0); return; } close(); }, true);
  window.addEventListener('scroll', close, true); document.addEventListener('keydown', e => { if (e.key === 'Escape') close(); });
})(window.F);
