/* ============================================================================
   REMOVE ARTICLES FROM A RUNNING JOB (v3.36.0)
   For articles / colours of which nothing was made. In one save:
   1 · older "articles added" entries that did not name the material get the
       material names (same article, same rupees) so quantities can be followed;
   2 · materials go back to the main store (one MRN): exactly what the job has
       MORE than the articles that stay need. A material that was issued short
       stays in the job for the articles that still need it — its cost goes to
       them by what each one is short;
   3 · the small materials charged to the removed articles go back (MSR);
   4 · wages and factory cost they carried go to the work really done in the job;
   5 · the articles leave the job. Nothing is left on them in the ledger.
   ============================================================================ */
(F => {
  const esc = F.esc, q3 = v => Math.round(v * 1000) / 1000, dead = r => !r || r.void || ['cancelled', 'void'].includes(r.status);
  const col = k => { const [i, v] = k.split('|'); return ((F.item(i) || {}).code || '') + ' ' + ((F.variant(v) || {}).color || ''); };
  const madeOf = (j, k) => { const [item, v] = k.split('|'); const one = !v || (j.lines || []).filter(l => l.item === item).length === 1; return F.rows('prd_logs').filter(l => l.job === j.id && !dead(l) && l.item === item && ((l.variant || '') === (v || '') || (one && !l.variant))).length + F.live('prd_releases').filter(r => r.job === j.id && !dead(r) && r.lines.some(l => F.key(l.item, l.variant) === k)).length; };
  F.jobRemovable = jid => { const j = F.job(jid); if (!j || j.status !== 'open') return []; return F.jobArtWip(jid).arts.filter(a => !madeOf(j, a.key) && !(a.relPairs > 0)); };

  /* what goes back, material by material (job level) */
  F.jobRemovePlan = (jid, keys) => { const j = F.job(jid), rk = new Set(keys), S = F.jobMatState(jid), arts = F.jobArtWip(jid).arts, net = {}, M = {}; let misc = 0;
    F.live('prd_issues').filter(i => i.job === jid && !dead(i)).forEach(i => i.lines.forEach(l => { const k = F.key(l.item, l.variant); net[k] = (net[k] || 0) + (i.kind === 'return' ? -1 : 1) * (l.qty || 0); }));
    arts.forEach(a => S.detail(a.key).forEach(d => { if (d.misc) { if (rk.has(a.key)) misc += Math.round(d.issV || 0); return; } const x = M[d.item] || (M[d.item] = { item: d.item, allow: !!d.allow, keep: 0, need: 0, rmV: 0, short: {} }); if (d.allow) return; x.need += d.need; if (rk.has(a.key)) { x.rmV += d.issV || 0; } else { x.keep += d.need; const s = d.need - d.iss; if (s > 0.0005) x.short[a.key] = s; } }));
    const mats = Object.values(M).map(x => { const ks = Object.keys(net).filter(k => k.split('|')[0] === x.item); x.iss = F.sum(ks, k => net[k]); let back = Math.max(0, Math.min(x.iss, x.iss - x.keep)); const w = F.isWholeUnit(x.item); back = w ? Math.floor(back + 1e-6) : q3(back); if (back <= (w ? 0.5 : 0.0015)) back = 0; x.back = back; x.after = q3(x.iss - back); x.toBuy = q3(Math.max(0, x.keep - x.after)); x.lines = []; let r = back; ks.sort((a, b) => net[b] - net[a]).forEach(k => { const q = q3(Math.min(r, net[k])); if (q > 0) { x.lines.push({ item: x.item, variant: k.split('|')[1] || '', qty: q }); r = q3(r - q); } }); return x; });
    return { j, keys: [...rk], arts: arts.filter(a => rk.has(a.key)), mats, misc }; };

  /* step 1 — name the material in older "articles added" entries (same rebuild as the materials table uses) */
  const nameOld = (t, jid) => { const j = F.job(jid), arts = F.jobArtWip(jid).arts, idx = {}, need = arts.map(() => ({})), iq = {}, iv = {}; arts.forEach((a, i) => { idx[a.key] = i; });
    j.lines.forEach(l => { const i = idx[F.key(l.item, l.variant || '')]; F.bomNeed([{ item: l.item, variant: l.variant || '', packs: l.packs || 0 }]).forEach(n => { if (!n.allow) need[i][n.item] = (need[i][n.item] || 0) + (n.qty || 0); }); });
    const ids = new Set(F.rows('prd_issues').filter(x => x.job === jid && !dead(x)).map(x => x.id)); F.rows('inv_moves').filter(x => ids.has((x.src || {}).id)).forEach(x => { iq[x.item] = (iq[x.item] || 0) - (x.qty || 0); iv[x.item] = (iv[x.item] || 0) - (x.value || 0); });
    const unit = m => iq[m] > 1e-9 && iv[m] > 0 ? iv[m] / iq[m] : F.avgCost(m, '') || 1; let n = 0;
    F.rows('acc_journal').filter(e => !e.void && (e.src || {}).t === 'jobadd' && e.lines.some(l => l.a === '1310' && l.j === jid && l.memo === 'Material')).forEach(e => {
      const mine = l => l.a === '1310' && l.j === jid && l.memo === 'Material', rec = e.lines.filter(l => mine(l) && l.ja && !l.it), pool = e.lines.filter(l => mine(l) && l.it && !l.ja); if (!rec.length || !pool.length || rec.some(l => idx[l.ja] == null)) return;
      const R = {}, P = {}; rec.forEach(l => { const i = idx[l.ja]; R[i] = (R[i] || 0) + (l.dr || 0) - (l.cr || 0); }); pool.forEach(l => { P[l.it] = (P[l.it] || 0) + (l.cr || 0) - (l.dr || 0); }); if (Object.values(R).some(v => v < 0) || Object.values(P).some(v => v < 0)) return;
      const ks = Object.keys(R).map(Number), x = {}; ks.forEach(k => { x[k] = {}; }); Object.entries(P).forEach(([m, amt]) => { const w = ks.map(k => (need[k][m] || 0) * unit(m)), sw = F.sum(w, v => v); if (sw > 0) ks.forEach((k, q) => { x[k][m] = amt * w[q] / sw; }); });
      for (let r = 0; r < 30; r++) { ks.forEach(k => { const s = F.sum(Object.values(x[k]), v => v); if (s && R[k]) Object.keys(x[k]).forEach(m => { x[k][m] *= R[k] / s; }); }); Object.keys(P).forEach(m => { const s = F.sum(ks, k => x[k][m] || 0); if (s) ks.forEach(k => { if (x[k][m]) x[k][m] *= P[m] / s; }); }); }
      const lines = e.lines.filter(l => !rec.includes(l)); for (const k of ks) { const ms = Object.keys(x[k]).filter(m => x[k][m] > 0); if (!R[k]) continue; if (!ms.length) return; F.split(R[k], ms.map(m => Math.max(1, Math.round(x[k][m] * 1000)))).forEach((v, i) => { if (v) lines.push({ a: '1310', dr: v, j: jid, ja: arts[k].key, it: ms[i], memo: 'Material' }); }); }
      t.put('acc_journal', Object.assign(F.clone(e), { lines: F.clone(lines) })); n++; });
    return n; };

  /* what is still on the removed articles in the ledger, with this save included */
  const leftOn = (t, jid, rk) => { const mod = new Map(t.ops.filter(o => o.col === 'acc_journal' && o.rec && !o.del).map(o => [o.rec.id, o.rec])), B = {}; const add = l => { if (l.a !== '1310' || l.j !== jid || !rk.has(l.ja)) return; const k = [l.ja, l.memo || '', l.it || ''].join('§'); B[k] = (B[k] || 0) + (l.dr || 0) - (l.cr || 0); };
    F.ledger({ a: '1310', j: jid }).forEach(l => { if (!mod.has((l.je || {}).id)) add(l); }); mod.forEach(e => e.lines.forEach(add)); return Object.entries(B).filter(([, v]) => v).map(([k, v]) => { const [ja, memo, it] = k.split('§'); return { ja, memo, it, v }; }); };

  F.txRemoveArts = (t, jid, keys, date, note) => { const j = F.clone(F.job(jid)); if (!j || j.status !== 'open') throw new Error('The job is not open'); keys = [...new Set(keys)]; if (!keys.length) throw new Error('Choose at least one article');
    if (date < j.date) throw new Error(j.no + ' starts on ' + F.fd(j.date)); if (date > F.today()) throw new Error('The date cannot be in the future');
    const have = new Set(j.lines.map(l => F.key(l.item, l.variant))); keys.forEach(k => { if (!have.has(k)) throw new Error(col(k) + ' is not in ' + j.no); if (madeOf(j, k)) throw new Error(col(k) + ' has production or releases in ' + j.no + '. Only articles with nothing made can be removed.'); });
    if (keys.length >= have.size) throw new Error('These are all the articles of the job. Cancel or delete the job instead.');
    const P = F.jobRemovePlan(jid, keys), rk = new Set(keys), named = nameOld(t, jid), S = F.jobMatState(jid);
    /* return: tagged to the removed articles by what each carries of that material */
    const lines = P.mats.flatMap(x => x.lines), tags = {}; P.mats.filter(x => x.back).forEach(x => { tags[x.item] = keys.map(k => ({ key: k, w: Math.round(((S.detail(k).find(d => d.item === x.item) || {}).issV) || 0) })).filter(y => y.w > 0); });
    let mrn = '', msr = null; if (lines.length) { const keep = F.S._issTag; F.S._issTag = { job: jid, tags, ret: true }; try { mrn = F.txIssue(t, F.job(jid), date, lines, 'return', keys.length + ' articles removed from the job' + (note ? ' · ' + note : '')); } finally { F.S._issTag = keep; } }
    const ms = keys.map(k => ({ art: k, amt: Math.round((S.detail(k).find(d => d.misc) || {}).issV || 0) })).filter(x => x.amt > 0); if (ms.length && F.txMisc) msr = F.txMisc(t, F.job(jid), date, ms, 'return', 'articles removed from the job');
    /* what is left on them goes to the articles that stay */
    const jl = [], L = leftOn(t, jid, rk), by = {}; let noName = 0; L.forEach(x => { jl.push(Object.assign({ a: '1310', j: jid, ja: x.ja, memo: x.memo }, x.it ? { it: x.it } : {}, x.v > 0 ? { cr: x.v } : { dr: -x.v })); const k = x.memo + '§' + x.it; by[k] = (by[k] || 0) + x.v; if (x.memo === 'Material' && !x.it) noName += x.v; });
    if (Math.abs(noName) > 100) throw new Error('Rs ' + F.m(noName) + ' of materials on these articles has no material name — they cannot be removed safely.');
    const moved = {}; Object.entries(by).forEach(([k, v]) => { if (!v) return; const [memo, it] = k.split('§'), base = Object.assign({ a: '1310', j: jid, memo }, it ? { it } : {}), x = it && P.mats.find(y => y.item === it), sh = x ? Object.entries(x.short) : []; moved[memo] = (moved[memo] || 0) + v;
      if (v > 0 && x && x.toBuy + F.sum(sh, y => y[1]) > 0.001 && sh.length) F.split(v, sh.map(y => Math.round(y[1] * 1000))).forEach((p, i) => { if (p) jl.push(Object.assign({}, base, { ja: sh[i][0], dr: p })); }); else jl.push(Object.assign({}, base, v > 0 ? { dr: v } : { cr: -v })); });
    let je = null; if (jl.length) je = t.post({ date, narr: j.no + ' — cost left on ' + keys.length + ' removed articles goes to the articles that stay', src: { t: 'jobmove', id: F.uid(), no: j.no }, lines: jl });
    const cuts = keys.map(k => { const l = j.lines.filter(x => F.key(x.item, x.variant) === k), packs = F.sum(l, x => x.packs); return { key: k, packs, pairs: packs * ((F.item(k.split('|')[0]) || {}).pack || 1) }; });
    j.lines = j.lines.filter(l => !rk.has(F.key(l.item, l.variant))); j.pairs = F.sum(j.lines, l => l.packs * ((F.item(l.item) || {}).pack || 1));
    j.changes = (j.changes || []).concat([{ id: F.uid(), date, kind: 'remove', note: note || '', cuts, adds: [], moved, mrn, msr: msr ? msr.no : '', je: je ? je.id : '', by: F.user || '' }]);
    t.put('prd_jobs', j); t.audit('edit', 'prd_jobs', j.no, keys.length + ' articles removed (' + F.sum(cuts, c => c.pairs) + ' pairs): ' + cuts.map(c => col(c.key) + ' ' + c.pairs).join(', ') + (mrn ? ' · ' + mrn : '') + (msr ? ' · ' + msr.no : ''));
    return { mrn, msr: msr && msr.no, misc: P.misc, pairs: F.sum(cuts, c => c.pairs), named, moved, plan: P }; };

  F.jobChangeText = c => ['remove', 'cut'].includes(c.kind) ? `${F.fd(c.date)} — ${c.kind === 'remove' ? 'removed' : 'not made, taken out'}: ${(c.cuts || []).map(x => esc(col(x.key)) + ' ' + x.pairs + ' pairs').join(', ')}${c.mrn ? ' · materials back ' + esc(c.mrn) : ''}${c.msr ? ' · small materials ' + esc(c.msr) : ''}${c.note ? ' · ' + esc(c.note) : ''}` : '';

  /* ---------- screen ---------- */
  F.act.jrOpen = jid => { const L = F.jobRemovable(jid), j = F.job(jid); if (!L.length) return F.toast('Every article of this job has production entered, so none can be removed here.', 'err');
    F.modal('Remove articles from ' + j.no, `<p class="sm">Only articles with <b>nothing made</b> are listed. Tick the ones to take out. Their materials go back to the store; what the other articles still need stays in the job.</p><div class="row3">${F.fld('Date', F.inp('jr_d', F.today(), { type: 'date' }))}${F.fld('Reason', F.inp('jr_n', ''))}</div><div style="max-height:260px;overflow:auto"><table class="tbl sm"><tr><th></th><th>Article</th><th class="r">Pairs</th><th class="r">Cost on it</th></tr>${L.map(a => `<tr><td><input type="checkbox" class="jr_k" value="${esc(a.key)}" data-on="jrCalc" data-id="${jid}"></td><td>${esc(col(a.key))}</td><td class="r">${a.pairs}</td><td class="r">${F.m(a.charged)}</td></tr>`).join('')}</table></div><div id="jr_prev"></div>`, `<button class="btn" data-act="close">Cancel</button><button class="btn p" data-act="jrGo" data-id="${jid}">Remove & return materials</button>`, 'xl'); F.S._jr = jid; };
  const ticked = () => F.$$('.jr_k').filter(x => x.checked).map(x => x.value);
  F.on.jrCalc = () => { const k = ticked(), box = F.$('jr_prev'); if (!box) return; if (!k.length) { box.innerHTML = ''; return; } const P = F.jobRemovePlan(F.S._jr, k); box.innerHTML = `<h3>${k.length} articles · ${F.sum(P.arts, a => a.pairs)} pairs</h3><table class="tbl sm"><tr><th>Material</th><th class="r">In the job</th><th class="r">Others need</th><th class="r">Back to store</th><th class="r">Still to issue</th></tr>${P.mats.map(x => `<tr><td>${esc((F.item(x.item) || {}).name || '')}</td><td class="r">${F.qf(q3(x.iss))}</td><td class="r">${F.qf(q3(x.keep))}</td><td class="r"><b>${x.back ? F.qf(x.back) : '—'}</b></td><td class="r">${x.toBuy ? F.qf(x.toBuy) : ''}</td></tr>`).join('')}</table>${P.misc ? `<p class="sm">Small materials back: <b>Rs ${F.m(P.misc)}</b></p>` : ''}`; };
  F.act.jrGo = jid => { const k = ticked(); if (!k.length) return F.toast('Tick at least one article', 'err'); const d = F.val('jr_d'), n = F.val('jr_n'); if (!F.ask('Remove ' + k.length + ' articles from ' + F.jno(jid) + ' and return their materials to the store?')) return; return F.run('jobrem', t => F.txRemoveArts(t, jid, k, d, n), 'Articles removed, materials returned').then(ok => { if (ok) { F.close(); F.render(); } }); };
})(window.F);
