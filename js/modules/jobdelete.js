/* ============================================================================
   DELETE A JOB COMPLETELY (owner only, v3.27)
   For a job created by mistake: the job and everything it left behind are
   removed for good, so the books are exactly as before the job was made.
   · material issues & returns  → their stock lines and ledger entries go
                                  (the materials are back in the store at the same value)
   · daily production lines     → their piece-wage entries go (only if not paid in a wage run)
   · releases to stock          → their FG lines and entries go (only if the pairs were not sold)
   · misc charges, cost moves, QC checks of the job → go
   · daily fixed-cost days      → that day's charge is removed and charged again
                                  to the other open jobs (as if this job never existed)
   Anything else that still uses the job (a pay run, an invoice, a delivery…) stops it,
   and the list says what to cancel first. A restore point is made before deleting.
   ============================================================================ */
(F => {
  const COLS = ['prd_issues', 'prd_logs', 'prd_releases', 'prd_alloc', 'prd_misc', 'prd_qc'];
  const dead = r => r && (r.void || ['cancelled', 'void'].includes(r.status));
  const label = c => (F.COLS && F.COLS[c]) || c;

  F.jobPurgePlan = jid => {
    const job = F.get('prd_jobs', jid), P = { job, block: [], ops: [], docs: [], jes: new Map(), moves: new Map(), redo: [], absorb: [], mat: {}, wages: 0, allocAmt: 0, rels: 0 };
    if (!job) { P.block.push('Job not found'); return P; }
    if (job.status === 'completed') P.block.push('The job is completed. Re-open it first (its finished goods and final costs are already in stock).');
    const bySrc = {}, mBy = {};
    F.rows('acc_journal').forEach(j => { const k = (j.src || {}).id; if (k) (bySrc[k] = bySrc[k] || []).push(j); });
    F.rows('inv_moves').forEach(x => { const k = (x.src || {}).id; if (k) (mBy[k] = mBy[k] || []).push(x); });
    const addJe = j => { if (!j || P.jes.has(j.id)) return; P.jes.set(j.id, j); (bySrc[j.id] || []).forEach(addJe); };
    const addDoc = (c, d) => { P.docs.push({ c, d }); [d.je].concat(d.jes || []).forEach(id => id && addJe(F.get('acc_journal', id))); (bySrc[d.id] || []).forEach(addJe); (mBy[d.id] || []).forEach(x => P.moves.set(x.id, x)); };
    /* 1 · the job's own documents */
    COLS.forEach(c => F.rows(c).filter(d => d.job === jid).forEach(d => {
      if (c === 'prd_logs' && !dead(d) && d.run) { const run = F.get('pay_runs', d.run); if (run && !dead(run)) P.block.push(`Production line ${d.no || ''} (${F.fd(d.date)}) is already paid in wage run ${run.no || ''}. Cancel that wage run first.`); }
      if (c === 'prd_logs' && !dead(d)) P.wages += d.amount || 0;
      if (c === 'prd_alloc' && !dead(d)) P.allocAmt += d.amount || 0;
      if (c === 'prd_releases' && !dead(d)) P.rels += d.pairs || 0;
      addDoc(c, d); }));
    (bySrc[jid] || []).forEach(addJe);
    F.rows('inv_moves').filter(x => x.job === jid).forEach(x => P.moves.set(x.id, x));
    /* 2 · daily fixed-cost days that charged this job → removed, then charged again to the other jobs */
    F.rows('prd_absorb').filter(a => (a.shares || []).some(s => s.job === jid)).forEach(a => { P.absorb.push(a); if (a.je) addJe(F.get('acc_journal', a.je)); if ((a.shares || []).some(s => s.job !== jid && s.amount > 0)) P.redo.push(a.date); });
    /* 2b · an entry shared with other jobs (one cost split over several jobs) is not deleted: only this job's lines come out,
          and the "absorbed into WIP" line is cut by the same amount — that share goes back to the expense (not charged to any job) */
    const absJe = new Set(P.absorb.map(a => a.je).filter(Boolean)); P.rewrite = []; P.shared = 0;
    [...P.jes.values()].forEach(j => { if (absJe.has(j.id) || !(j.lines || []).some(l => l.j && l.j !== jid)) return;
      P.jes.delete(j.id); const mine = (j.lines || []).filter(l => l.j === jid), amt = F.sum(mine, l => (l.dr || 0) - (l.cr || 0)); let left = amt;
      const lines = (j.lines || []).filter(l => l.j !== jid).map(l => Object.assign({}, l));
      if (amt) { const c = lines.find(l => l.a === '5291' && ((amt > 0 && (l.cr || 0) >= amt) || (amt < 0 && (l.dr || 0) >= -amt))); if (c) { if (amt > 0) c.cr -= amt; else c.dr += amt; left = 0; } }
      if (left) P.block.push(`Entry ${j.no} is shared with other jobs and can't be split safely. Cancel it first.`); else { P.rewrite.push(Object.assign(F.clone(j), { lines: lines.filter(l => (l.dr || 0) || (l.cr || 0)) })); if (!j.void && (j.src || {}).t !== 'void') P.shared += amt; } });
    /* 3 · checks: locked periods, other entries still charged to the job, anything else that uses it */
    P.jes.forEach(j => { if (F.locked && F.locked(j.date)) P.block.push(`Entry ${j.no} is in a locked (closed) period (${F.fd(j.date)}). Open the period first.`); }); P.rewrite.forEach(j => { if (F.locked && F.locked(j.date)) P.block.push(`Entry ${j.no} is in a locked (closed) period (${F.fd(j.date)}). Open the period first.`); });
    const rw = new Set(P.rewrite.map(x => x.id)), other = F.rows('acc_journal').filter(j => !P.jes.has(j.id) && !rw.has(j.id) && (j.lines || []).some(l => l.j === jid));
    const net = {}; other.forEach(j => (j.lines || []).forEach(l => { if (l.j === jid) net[l.a] = (net[l.a] || 0) + (l.dr || 0) - (l.cr || 0); }));
    if (Object.values(net).some(v => v)) other.filter(j => !j.void && (j.src || {}).t !== 'void').slice(0, 6).forEach(j => P.block.push(`Ledger entry ${j.no} (${F.fd(j.date)}, ${j.narr || ''}) is still charged to this job. Cancel it or charge it elsewhere first.`));
    const gone = new Set([jid, ...P.docs.map(x => x.d.id), ...P.absorb.map(a => a.id)]), hit = new Set();
    const has = v => { if (v == null) return false; if (typeof v === 'string') return v === jid; if (typeof v === 'object') return Object.values(v).some(has); return false; };
    (F.COLLIST || []).filter(c => !/^sys_/.test(c) && !['acc_journal', 'inv_moves', 'prd_absorb', 'prd_jobs'].includes(c)).forEach(c => F.rows(c).forEach(r => { if (gone.has(r.id) || dead(r) || hit.size > 8) return; if (Object.entries(r).some(([k, v]) => k !== 'id' && has(v))) { hit.add(c); P.block.push(`${label(c)} ${r.no || r.id} still uses this job. Cancel it first.`); } }));
    /* 4 · stock: taking the moves away must not leave any item below zero on any day */
    const chg = {}; P.moves.forEach(x => { const k = F.key(x.item, x.variant); chg[k] = 1; if (!dead(x) && x.type !== 'cancel') { const r = P.mat[k] || (P.mat[k] = { item: x.item, variant: x.variant, qty: 0, value: 0 }); r.qty -= x.qty || 0; r.value -= x.value || 0; } });
    /* blocks only when taking the job's lines away makes a day's stock LOWER than it is now and below zero
       (an item that was already short on a day — e.g. issued before it was bought — is not this job's doing) */
    Object.keys(chg).forEach(k => { const now = {}, aft = {}; F.rows('inv_moves').forEach(x => { if (F.key(x.item, x.variant) !== k) return; now[x.date] = (now[x.date] || 0) + (x.qty || 0); if (!P.moves.has(x.id)) aft[x.date] = (aft[x.date] || 0) + (x.qty || 0); });
      let b0 = 0, b1 = 0, bad = ''; [...new Set([...Object.keys(now), ...Object.keys(aft)])].sort().forEach(d => { b0 += now[d] || 0; b1 += aft[d] || 0; if (!bad && b1 < -1e-6 && b1 < b0 - 1e-6) bad = d; }); if (bad) { const it = F.item(k.split('|')[0]) || {}; P.block.push(`${it.code || ''} ${it.name || ''} would be below zero on ${F.fd(bad)} — some of the pairs/material from this job were already sold or used. Cancel those first.`); } });
    /* the documents' net must be zero in the ledger once removed together (they include their own reversals) */
    P.mat = Object.values(P.mat).filter(r => Math.abs(r.qty) > 1e-9 || r.value);
    P.ops = [{ col: 'prd_jobs', id: jid, del: true }].concat(P.docs.map(x => ({ col: x.c, id: x.d.id, del: true })), P.absorb.map(a => ({ col: 'prd_absorb', id: a.id, del: true })), [...P.jes.keys()].map(id => ({ col: 'acc_journal', id, del: true })), [...P.moves.keys()].map(id => ({ col: 'inv_moves', id, del: true })), P.rewrite.map(rec => ({ col: 'acc_journal', rec })));
    return P;
  };

  F.act.jobPurge = jid => {
    if (!(F.isOwner && F.isOwner())) return F.toast('Only the owner can delete a job completely', 'err');
    const P = F.jobPurgePlan(jid), j = P.job, esc = F.esc, m = F.m; if (!j) return F.toast('Job not found', 'err');
    const n = c => P.docs.filter(x => x.c === c && !dead(x.d)).length, nc = c => P.docs.filter(x => x.c === c && dead(x.d)).length;
    const row = (t, v) => `<tr><td>${t}</td><td class="r"><b>${v}</b></td></tr>`;
    const wip = F.wipBal ? F.wipBal(jid) : 0;
    let h = `<div class="note ${P.block.length ? 'e' : 'w'}"><b>🗑 Delete ${esc(j.no)} completely</b> — the job and everything it left behind are removed for good. The books go back to exactly how they were before the job was made. Document numbers are not reused.</div>`;
    h += `<table class="tbl sm"><tbody>${row('Job', esc(j.no + ' · ' + (j.title || '') + ' · ' + F.fd(j.date) + ' · ' + (j.pairs || 0) + ' pairs · ' + j.status))}${row('Cost in WIP now', m(wip))}
      ${row('Material issues / returns', n('prd_issues') + (nc('prd_issues') ? ` (+${nc('prd_issues')} cancelled)` : ''))}${row('Daily production lines', n('prd_logs') + (P.wages ? ' · wages ' + m(P.wages) + ' taken off "accrued piece wages"' : ''))}
      ${row('Releases to stock', n('prd_releases') + (P.rels ? ' · ' + P.rels + ' pairs leave FG stock' : ''))}${row('Cost moved to the job', n('prd_alloc') + (P.allocAmt ? ' · ' + m(P.allocAmt) + ' goes back to its expense' : ''))}
      ${row('Misc charges · QC checks', n('prd_misc') + ' · ' + n('prd_qc'))}${row('Daily fixed-cost days', P.absorb.length + (P.redo.length ? ' · ' + P.redo.length + ' charged again to the other jobs' : ''))}
      ${row('Ledger entries removed', P.jes.size)}${P.rewrite.length ? row('Shared entries (cost split over jobs)', P.rewrite.length + ' · only this job\'s lines removed' + (P.shared ? ' · ' + m(P.shared) + ' goes back to the expense, not charged to any job' : '')) : ''}${row('Stock lines removed', P.moves.size)}</tbody></table>`;
    const cols = sg => [['Item', r => esc(((F.item(r.item) || {}).code || '') + ' ' + ((F.item(r.item) || {}).name || '')) + (r.variant && F.variant(r.variant) ? ' / ' + esc(F.variant(r.variant).color || '') : '')], ['Qty', r => (Math.round(sg * r.qty * 1000) / 1000) + ' ' + esc((F.item(r.item) || {}).unit || ''), 'r'], ['Value', r => m(sg * r.value), 'r']];
    const back = P.mat.filter(r => r.qty > 0 || (!r.qty && r.value > 0)), out = P.mat.filter(r => !back.includes(r));
    if (back.length) h += `<h3>Back to the store</h3>${F.table(cols(1), back, { filter: false })}<p class="sm muted">Total ${m(F.sum(back, r => r.value))} — at the same value it went out.</p>`;
    if (out.length) h += `<h3>Leaves finished-goods stock</h3>${F.table(cols(-1), out, { filter: false })}`;
    if (P.block.length) h += `<h3>⛔ Can't delete yet</h3><ul class="sm">${P.block.map(x => `<li>${esc(x)}</li>`).join('')}</ul>`;
    else h += `<p class="sm">A restore point is made first. The Audit Trail keeps a record. To confirm, type the job number <b>${esc(j.no)}</b>:</p>${F.inp('jp_no', '', { ph: j.no })}`;
    F.modal('Delete job completely', h, `<button class="btn" data-act="close">Go back</button>${P.block.length ? '' : `<button class="btn d" data-act="jobPurgeGo" data-id="${jid}">🗑 Delete for good</button>`}`, 'lg');
  };

  F.act.jobPurgeGo = async jid => {
    if (!(F.isOwner && F.isOwner())) return F.toast('Only the owner can delete a job completely', 'err');
    const P = F.jobPurgePlan(jid), j = P.job; if (!j) return; if (P.block.length) return F.toast(P.block[0], 'err');
    if ((F.val('jp_no') || '').trim().toUpperCase() !== String(j.no).toUpperCase()) return F.toast('Type the job number ' + j.no + ' to confirm', 'err');
    try { if (F.rpCreate) await F.rpCreate('Before deleting job ' + j.no); await F.jobPurgeRun(jid); F.close(); location.hash = '#/jobs'; F.render(); } catch (e) { F.toast(e.message, 'err'); } };
  /* the delete itself (no questions) — used for one job and for several */
  F.jobPurgeRun = async jid => { const P = F.jobPurgePlan(jid), j = P.job; if (!j) throw new Error('Job not found'); if (P.block.length) throw new Error(j.no + ': ' + P.block[0]);
    const before = { wip: F.bal('1310'), fg: F.bal('1320'), acc: F.bal('2210') };
    {
      const nos = [j.no].concat(P.docs.map(x => x.d.no).filter(Boolean), [...P.jes.values()].map(x => x.no).filter(Boolean));
      const ops = P.ops.concat([{ col: 'sys_audit', rec: { id: F.uid(), at: new Date().toISOString(), user: F.user || '', action: 'purge', col: 'prd_jobs', ref: j.no, summary: ('Job deleted completely: ' + nos.join(', ')).slice(0, 400) } }]);
      F.S._secSkip = true; try { await F.db.commit(ops); } finally { F.S._secSkip = false; }
      /* charge the removed fixed-cost days again to the other open jobs */
      if (P.redo.length && F.txAbsorbDay) { const ok = await F.run('jpabs', t => { P.redo.forEach(d => { if (!F.get('prd_absorb', d)) F.txAbsorbDay(t, d); }); t.audit('post', 'prd_absorb', 'after deleting ' + j.no, P.redo.length + ' days'); }); if (!ok) F.toast('The job was deleted. Press "Charge now" in Fixed costs to charge ' + P.redo.length + ' day(s) to the other jobs.', 'warn'); }
      F.toast(`${j.no} deleted completely — ${P.jes.size} ledger entries and ${P.moves.size} stock lines removed`, 'ok');
      F.S._jpLast = { before, after: { wip: F.bal('1310'), fg: F.bal('1320'), acc: F.bal('2210') } };
    }
    return true; };

  /* several jobs made by mistake: tick them, see which can go, confirm once (owner) */
  F.act.jobPurgeMany = () => { if (!(F.isOwner && F.isOwner())) return F.toast('Only the owner can delete jobs', 'err');
    const js = F.rows('prd_jobs').filter(j => j.status !== 'completed').sort((a, b) => String(b.no).localeCompare(String(a.no)));
    const rows = js.map(j => { const P = F.jobPurgePlan(j.id); return { j, P }; });
    const h = `<div class="note w"><b>🗑 Delete jobs made by mistake</b> — each ticked job and everything it left behind is removed for good (materials back to the store, wages and costs reversed). One restore point is made first.</div>`
      + F.table([['', x => x.P.block.length ? '⛔' : `<input type="checkbox" class="jpm" value="${x.j.id}">`], ['Job', x => `<b>${F.esc(x.j.no)}</b><br><small class="muted">${F.esc(x.j.title || '')} · ${F.fd(x.j.date)}</small>`], ['Pairs', x => x.j.pairs || 0, 'r'], ['Cost in job', x => F.m(F.wipBal(x.j.id)), 'r'],
        ['Production · releases', x => x.P.docs.filter(d => d.c === 'prd_logs').length + ' · ' + x.P.docs.filter(d => d.c === 'prd_releases').length, 'r'], ['Can delete?', x => x.P.block.length ? `<small class="bad">${F.esc(x.P.block[0])}</small>` : '<span class="ok">yes</span>']], rows, { filter: false })
      + `<p class="sm">To confirm, type <b>DELETE</b>:</p>${F.inp('jpm_ok', '', { ph: 'DELETE' })}`;
    F.modal('Delete jobs made by mistake', h, `<button class="btn" data-act="close">Go back</button><button class="btn d" data-act="jobPurgeManyGo">🗑 Delete the ticked jobs</button>`, 'lg'); };
  F.act.jobPurgeManyGo = async () => { const ids = F.$$('.jpm').filter(x => x.checked).map(x => x.value); if (!ids.length) return F.toast('Tick the jobs to delete', 'err');
    if ((F.val('jpm_ok') || '').trim().toUpperCase() !== 'DELETE') return F.toast('Type DELETE to confirm', 'err');
    try { if (F.rpCreate) await F.rpCreate('Before deleting ' + ids.length + ' jobs'); const done = [];
      for (const id of ids) { const no = (F.job(id) || {}).no; await F.jobPurgeRun(id); done.push(no); }
      F.close(); F.toast(done.length + ' job(s) deleted: ' + done.join(', '), 'ok'); location.hash = '#/jobs'; F.render(); } catch (e) { F.toast(e.message + ' — the jobs before it were deleted; nothing after it', 'err'); F.render(); } };
  const JL = F.routes && F.routes.jobs; if (JL) { const r0 = JL.render; JL.render = function () { let h = r0.apply(this, arguments); try { if (typeof h === 'string' && F.isOwner && F.isOwner() && !h.includes('jobPurgeMany')) h = `<div class="pa" style="justify-content:flex-end;margin:0 0 6px"><button class="btn sm d" data-act="jobPurgeMany">🗑 Delete jobs made by mistake</button></div>` + h; } catch (e) { } return h; }; }

  /* the button in the job file page and the classic view (owner only, not for completed jobs) */
  const btn = id => `<button class="btn d" data-act="jobPurge" data-id="${id}" title="Owner: remove a job made by mistake and everything it left behind">🗑 Delete completely</button>`;
  const can = j => j && j.status !== 'completed' && F.isOwner && F.isOwner();
  const JR = F.routes && F.routes.job; if (JR) { const r0 = JR.render; JR.render = function () { let h = r0.apply(this, arguments); try { const id = F.st('job').id, j = F.job(id); if (can(j) && typeof h === 'string' && !h.includes('data-act="jobPurge"')) h = h.replace(`<button class="btn" data-act="jfPrint" data-id="${id}">`, btn(id) + `<button class="btn" data-act="jfPrint" data-id="${id}">`); } catch (e) { } return h; }; }
  const jq = F.act.jobQuick; if (jq) F.act.jobQuick = function (id) { const r = jq.apply(this, arguments); try { const ft = document.querySelector('#mw .mf'); if (can(F.job(id)) && ft && !ft.querySelector('[data-act="jobPurge"]')) ft.insertAdjacentHTML('afterbegin', btn(id)); } catch (e) { } return r; };
})(window.F);
