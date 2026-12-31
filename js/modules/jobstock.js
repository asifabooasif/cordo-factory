/* ============================================================================
   JOB STOCK (v3.22)
   · Job file strip: finished in the job (not released), released / delivered / in stock,
     materials still on the floor, daily fixed costs charged and still to charge.
   · Invoice / delivery note from a job: finished pairs not released yet are offered first —
     release them (at the job's cost) and the invoice is filled with them.
   · Articles tab: every release per article, and the value of pairs waiting in the job.
   ============================================================================ */
(F => {
  const esc = F.esc, m = F.m, today = () => F.today();
  const artLabel = k => F.skuLabel(...k.split('|'));

  /* daily fixed costs of one job: charged, and still to charge up to a date */
  F.jobFixedCosts = (jid, upto) => { const j = F.job(jid); if (!j) return null; upto = upto || today();
    const ch = F.rows('prd_absorb').filter(x => x.je && (x.shares || []).some(y => y.job === jid)), charged = F.sum(ch, x => F.sum(x.shares.filter(y => y.job === jid), y => y.amount));
    let pend = 0, pdays = 0; const od = F.setting('openingDate') || '';
    if (j.status === 'open' && F.setting('absorbDaily') && F.absorbDayPlan) for (let d = j.date < od ? od : j.date; d <= upto; d = F.addDays(d, 1)) { if (F.absorbDone(d) || F.locked(d) || (F.dayWaits && F.dayWaits(d)) || (F.dayWeight && !F.dayWeight(d))) continue; const p = F.absorbDayPlan(d), s = p.shares.find(y => y.job === jid); if (s && s.amount) { pend += s.amount; pdays += p.w || 1; } }
    return { charged, days: F.sum(ch, x => x.w || 1), pend, pdays, on: !!F.setting('absorbDaily') }; };
  F.act.jobAbsorbNow = () => F.run('jabs', t => { const n = F.txAbsorbUpTo ? F.txAbsorbUpTo(t, today()) : 0; if (!n) throw new Error('Nothing to charge — every working day is already charged'); t.note(`<p>${n} working day(s) of fixed costs charged to the open jobs (shared by ${F.esc((F.ABSORB_BY || {})[F.setting("absorbBy") || "work"] || "pairs")}).</p>`); }, 'Fixed costs charged').then(() => F.render());

  /* the job's stock picture */
  F.jobStock = jid => { const j = F.job(jid), fl = F.jobFlow(jid), G = F.jobArticleGroups ? F.jobArticleGroups(jid) : [], mf = F.jobMatFlow ? F.jobMatFlow(jid) : [];
    const perPair = (item, key) => { const g = G.find(r => r.item === item), c = g && g.colours.find(x => x.key === key); return c ? (c.wipPair || c.perPair) : g ? g.perPair : 0; };
    const rows = fl.map(x => Object.assign({}, x, { estPair: perPair(x.item, x.key), inStock: Math.max(0, x.released - x.delivered) }));
    return { j, rows, inJob: F.sum(rows, x => x.inJob), inJobVal: F.sum(rows, x => x.inJob * x.estPair), released: F.sum(rows, x => x.released), relVal: F.sum(F.live('prd_releases').filter(r => r.job === jid && r.status !== 'cancelled'), r => r.value), delivered: F.sum(rows, x => x.delivered), inStock: F.sum(rows, x => x.inStock),
      matWip: F.sum(mf, x => Math.max(0, x.inWipVal)), matUsed: F.sum(mf, x => x.usedVal || 0), fx: F.jobFixedCosts(jid) }; };

  const strip = jid => { const S = F.jobStock(jid), j = S.j, open = j.status === 'open', fx = S.fx, card = (t, v, sub, cls, btn) => `<div class="jsx ${cls || ''}"><small>${t}</small><b>${v}</b><span>${sub || ''}</span>${btn || ''}</div>`;
    return `<div class="jstock">`
      + card('Finished in job · not released', S.inJob + ' prs', S.inJob ? '≈ ' + m(S.inJobVal) + ' at job cost' : 'nothing waiting', S.inJob ? 'w' : '', S.inJob && open ? `<button class="btn sm edit" data-act="fgAsk" data-id="${jid}">Release</button>` : '')
      + card('Released to stock', S.released + ' prs', m(S.relVal) + ' · delivered ' + S.delivered)
      + card('From this job still in stock', S.inStock + ' prs', 'released − delivered', '', S.inStock && j.party ? `<button class="btn sm" data-act="jobInv" data-id="${jid}">Invoice</button>` : '')
      + card('Materials on the floor (WIP)', m(S.matWip), 'issued, not yet in finished pairs')
      + (fx && fx.on ? card('Daily fixed costs', m(fx.charged), fx.pend ? `<b class="warn">${m(fx.pend)}</b> not charged yet (${fx.pdays} day${fx.pdays === 1 ? '' : 's'})` : 'charged up to today ✓', fx.pend ? 'w' : '', fx.pend && open ? '<button class="btn sm edit" data-act="jobAbsorbNow">Charge now</button>' : '') : '')
      + `</div>`; };

  const JR = F.routes.job; if (JR) { const base = JR.render; JR.render = function () { let h = base.apply(this, arguments); const s = F.st('job'), j = s.id && F.job(s.id); if (!j) return h;
    try { const st = strip(j.id), i = h.indexOf('<div class="card"><div class="jbar">'); h = i >= 0 ? h.slice(0, i) + st + h.slice(i) : h; } catch (e) { console.warn(e); }
    return h; }; }

  /* ---------- invoice / delivery note from the job: release finished pairs first ---------- */
  const ORIG = {};
  ['jobInv', 'jobDn'].forEach(k => { const orig = ORIG[k] = F.act[k]; if (!orig) return; F.act[k] = jid => { const j = F.job(jid); if (!j) return; if (!j.party) return orig(jid);
    const S = F.jobStock(jid), wait = S.rows.filter(x => x.inJobPacks > 0); if (j.status !== 'open' || !wait.length) return orig(jid);
    F.S._jinv = { jid, k, wait };
    F.modal((k === 'jobInv' ? 'Invoice' : 'Delivery note') + ' — ' + j.no, `<p class="sm">These pairs are <b>finished in the job but not in finished-goods stock yet</b>. Release them now (at the job's cost) so they can go on the ${k === 'jobInv' ? 'invoice' : 'delivery note'}, or continue with only what is already in stock.</p>
      <div class="row3">${F.fld('Release date', F.inp('ji_d', today(), { type: 'date' }))}</div>
      <table class="tbl"><tr><th>Article / colour</th><th class="r">In stock from this job</th><th class="r">Finished in job</th><th class="r">Release now (packs)</th><th class="r">Cost / pair</th><th class="r">Value</th></tr>
      ${wait.map((x, i) => `<tr><td>${esc(artLabel(x.key))}</td><td class="r">${x.inStock} prs</td><td class="r"><b>${x.inJob}</b> prs <small class="muted">(${x.inJobPacks} packs${x.inJob % x.pk ? ' + ' + x.inJob % x.pk + ' prs' : ''})</small></td><td><input class="jiq r" type="number" min="0" step="1" max="${x.inJobPacks}" value="${x.inJobPacks}" data-i="${i}" data-on="jiQ"></td><td class="r">${m(x.estPair)}</td><td class="r" id="ji_v${i}">${m(x.inJobPacks * x.pk * x.estPair)}</td></tr>`).join('')}</table>
      <p class="sm muted">Cost / pair = the article's cost in the job today. After the job is completed, its last costs are added to the released pairs.</p>`,
      `<button class="btn" data-act="jiSkip">Only what is in stock</button><button class="btn p" data-act="jiGo">Release and continue</button>`, 'lg'); }; });
  F.on.jiQ = el => { const x = F.S._jinv.wait[+el.dataset.i], v = Math.max(0, Math.min(x.inJobPacks, parseInt(el.value) || 0)); F.$('ji_v' + el.dataset.i).textContent = m(v * x.pk * x.estPair); };
  const cont = () => { const { jid, k } = F.S._jinv; F.close(); ORIG[k](jid); };
  F.act.jiSkip = () => cont();
  F.act.jiGo = () => { const { jid, wait } = F.S._jinv, date = F.val('ji_d') || today(), j = F.job(jid);
    let lines; try { lines = F.$$('.jiq').map(x => { const w = wait[+x.dataset.i], p = parseInt(x.value) || 0; if (p > w.inJobPacks) throw new Error(artLabel(w.key) + ': only ' + w.inJobPacks + ' whole packs are finished'); return { item: w.item, variant: w.variant, packs: p, pairs: p * w.pk }; }).filter(l => l.packs > 0); } catch (e) { return F.toast(e.message, 'err'); }
    if (!lines.length) return cont();
    F.run('jirel', t => { const r = F.txRelease(t, j, date, lines); t.note(`<p>Released ${r.pairs} pairs (${r.no}) · ${m(r.value)} · ${m(r.perPair)} / pair.</p>`); }, 'Released').then(ok => { if (ok) cont(); }); };
  /* ---------- Articles tab: releases per article + pairs waiting ---------- */
  const at = F.jobArtTable; if (at) F.jobArtTable = (id, open) => { let h = at(id, open); try { h = h.replace('</table>', '</table>' + F.jobStatusLegend()); const S = F.jobStock(id), rels = F.live('prd_releases').filter(r => r.job === id && r.status !== 'cancelled').sort((a, b) => (a.date + a.no).localeCompare(b.date + b.no));
      const L = rels.flatMap(r => r.lines.map(l => ({ r, l })));
      h += `<div class="card"><h3>Releases to finished-goods stock</h3>` + F.table([['Release', x => esc(x.r.no) + (x.r.auto ? ' <small class="muted">auto</small>' : '')], ['Date', x => F.fd(x.r.date)], ['Article / colour', x => esc(F.skuLabel(x.l.item, x.l.variant))], ['Packs', x => x.l.packs, 'r', r => F.sum(r, x => x.l.packs)], ['Pairs', x => x.l.pairs, 'r', r => F.sum(r, x => x.l.pairs)], ['Value', x => m(x.l.value || 0), 'r', r => m(F.sum(r, x => x.l.value || 0))], ['Cost / pair', x => m(Math.round((x.l.value || 0) / Math.max(1, x.l.pairs))), 'r']], L, { filter: false, empty: 'Nothing released yet.' })
        + (S.inJob ? `<h3 style="margin-top:12px">Finished in the job, not released yet</h3>` + F.table([['Article / colour', x => esc(artLabel(x.key))], ['Pairs', x => x.inJob, 'r', r => F.sum(r, x => x.inJob)], ['Whole packs', x => x.inJobPacks, 'r'], ['Cost / pair today', x => m(x.estPair), 'r'], ['Value at job cost', x => m(x.inJob * x.estPair), 'r', r => m(F.sum(r, x => x.inJob * x.estPair))]], S.rows.filter(x => x.inJob > 0), { filter: false }) + (open ? `<div class="pa"><button class="btn edit" data-act="fgAsk" data-id="${id}">📦 Release to stock</button></div>` : '') : '')
        + `<p class="muted sm">A release moves pairs from the job (work in progress) to finished-goods stock at the article's cost on that day. Costs that come later stay in the job and go to the next release; <b>Complete job</b> adds whatever is left to the released pairs, so every pair of an article ends at the same final cost.</p></div>`; } catch (e) { console.warn(e); } return h; };

  /* ---------- planned pairs of a job always = its lines × today's pack size ---------- */
  F.jobPairsNow = j => F.jobPairsOf ? F.jobPairsOf(j.lines || []) : F.sum(j.lines || [], l => (l.packs || 0) * ((F.item(l.item) || {}).pack || 1));
  const stalePairs = () => F.rows('prd_jobs').filter(j => j.status !== 'cancelled' && (j.lines || []).length && F.jobPairsNow(j) !== j.pairs);
  F.act.dataFixJobPairs = () => { const L = stalePairs(); if (!L.length) return F.toast('All jobs are correct'); return F.run('jpf', t => { L.forEach(j => { const n = F.jobPairsNow(j); t.put('prd_jobs', Object.assign(F.clone(j), { pairs: n })); t.audit('fix', 'prd_jobs', j.no, 'planned pairs ' + j.pairs + ' → ' + n + ' (pack sizes)'); }); }, 'Planned pairs corrected').then(() => F.render()); };
  const di = F.dataIssues; if (di) F.dataIssues = () => { const I = di(); try { const L = stalePairs(); if (L.length) I.push({ area: 'data', key: 'dt-jobpairs', sev: 'warn', t: 'Planned pairs of ' + L.length + ' job' + (L.length > 1 ? 's do' : ' does') + ' not match their articles', what: 'A pack size (size run) was changed after the job was made, so the job total is old. Fix recounts each job from its articles × today\'s pack size.', list: L.map(j => j.no + ': ' + j.pairs + ' → ' + F.jobPairsNow(j)), fix: 'dataFixJobPairs', go: 'jobs' }); } catch (e) { } return I; };
  /* after an article's pack size changes, recount the jobs that use it */
  const isv = F.act.itemSave; if (isv) F.act.itemSave = function () { const r = isv.apply(this, arguments); Promise.resolve(r).then(() => setTimeout(() => { const L = stalePairs().filter(j => j.status === 'open'); if (L.length) F.db.commit(L.map(j => ({ col: 'prd_jobs', rec: Object.assign(F.clone(j), { pairs: F.jobPairsNow(j) }) }))).catch(() => { }); }, 300)); return r; };

  /* ---------- production status of each article / colour ---------- */
  F.jobColourStatus = jid => { const out = {}; let fl; try { fl = F.jobFlow(jid); } catch (e) { return out; }
    fl.forEach(x => { const plan = x.planned || 0, fin = Math.min(plan, x.finished || 0), rel = x.released || 0, inp = x.inProcess || 0;
      const st = rel >= plan && plan ? { cls: 's-rel', label: 'released' } : fin >= plan && plan ? { cls: 's-done', label: 'complete' } : fin > 0 || inp > 0 ? { cls: 's-part', label: 'part made' } : { cls: 's-none', label: 'not started' };
      out[x.key] = Object.assign(st, { fin, plan, rel, inp, tip: `${st.label} — finished ${fin} of ${plan} pairs${inp ? ', ' + inp + ' in process' : ''}${rel ? ', released ' + rel : ''}` }); });
    return out; };
  F.jobArtStatusLine = (r, S) => { const L = r.colours.map(c => S[c.key]).filter(Boolean); if (!L.length) return ''; const n = k => L.filter(x => x.cls === k).length, fin = F.sum(L, x => x.fin), plan = F.sum(L, x => x.plan);
    const all = n('s-done') + n('s-rel') === L.length;
    return `<br><small class="${all ? 'good' : 'muted'}">${all ? '✓ all ' + L.length + ' colour' + (L.length > 1 ? 's' : '') + ' complete' : [n('s-done') + n('s-rel') ? (n('s-done') + n('s-rel')) + ' complete' : '', n('s-part') ? n('s-part') + ' part made' : '', n('s-none') ? n('s-none') + ' not started' : ''].filter(Boolean).join(' · ')} — ${fin}/${plan} pairs finished</small>`; };
  F.jobStatusLegend = () => '<p class="sm muted"><i class="sdot s-done"></i>complete <i class="sdot s-part"></i>part made (finished / planned) <i class="sdot s-none"></i>not started <i class="sdot s-rel"></i>released to stock · 🧩 half made = one part done, the other part still to do</p>';

  /* ---------- selling pairs whose job is still running: ask for a reason ---------- */
  F.openJobStock = () => { const m = {}; F.rows('prd_jobs').filter(j => j.status === 'open').forEach(j => { let fl; try { fl = F.jobFlow(j.id); } catch (e) { return; } fl.forEach(x => { const q = Math.max(0, (x.released || 0) - (x.delivered || 0)); if (q) { const y = m[x.key] || (m[x.key] = { pairs: 0, jobs: [] }); y.pairs += q; y.jobs.push(j.no); } }); }); return m; };
  F.invProvisional = rows => { const O = F.openJobStock(), out = [];
    (rows || []).filter(r => r.sku && +r.qty > 0).forEach(r => { const o = O[r.sku]; if (!o) return; const [item, variant] = r.sku.split('|'), it = F.item(item) || {}; if (it.cat !== F.FG) return;
      const pk = it.pack || 1, want = +r.qty * pk, st = F.stock(item, variant || ''), stockPairs = (st.qty || 0) * pk, other = Math.max(0, stockPairs - o.pairs);
      if (want > other) out.push({ sku: r.sku, pairs: Math.min(want - other, o.pairs), jobs: [...new Set(o.jobs)] }); });
    return out; };
  const guardSale = (act, gk, noteId, skip) => { const orig = F.act[act]; if (!orig) return; const bx = gk + '_prov', rid = gk + '_prov_r';
    F.act[act] = function () { if (F.S._dryRun) return orig.apply(this, arguments); /* live check of the form: no question */ const P = skip() ? [] : F.invProvisional(F.G[gk] ? F.G[gk].rows : []);
      if (P.length) { const box = F.$(bx), why = box && (F.val(rid) || '').trim();
        if (!box) { const mb = F.$('mw') && F.$('mw').querySelector('.mb'); if (mb) mb.insertAdjacentHTML('beforeend', `<div id="${bx}" class="note w" style="margin-top:10px"><b>⚠ Job not completed yet — cost of these pairs is not final</b><br><span class="sm">${P.map(x => `${esc(artLabel(x.sku))}: ${x.pairs} prs from ${x.jobs.join(', ')}`).join('<br>')}</span><br><span class="sm">The pairs were released from a job that is still running, so their cost will still change at <b>Complete job</b>. Write why they go out now, then post again.</span>${F.fld('Reason', F.inp(rid, '', { ph: 'e.g. customer urgent order / advance delivery' }))}</div>`); F.$(rid) && F.$(rid).focus(); return F.toast('Pairs from a running job — enter a reason, then post again', 'warn'); }
        if (!why || why.length < 3) { F.$(rid) && F.$(rid).focus(); return F.toast('Enter a reason (at least 3 letters)', 'err'); }
        const n = noteId && F.$(noteId), tag = '[Job not completed — ' + why + ']'; if (n && !n.value.includes(tag)) n.value = (n.value ? n.value + ' ' : '') + tag;
        F.S._ivProv = { why, P, col: act === 'invSave' ? 'sal_invoices' : 'sal_deliveries' }; }
      const col0 = act === 'invSave' ? 'sal_invoices' : 'sal_deliveries', n0 = F.rows(col0).length, r = orig.apply(this, arguments);
      Promise.resolve(r).then(() => { const x = F.S._ivProv; F.S._ivProv = null; const ok = F.rows(col0).length > n0; if (ok && x) { try { const t = F.tx(); t.audit('sell-provisional', x.col, '', x.why + ' — ' + x.P.map(p => artLabel(p.sku) + ' ' + p.pairs + ' prs (' + p.jobs.join(', ') + ')').join('; ')); t.commit().catch(() => { }); } catch (e) { } } });
      return r; }; };
  /* a direct invoice moves the stock; an invoice for delivery notes does not (the delivery note did) */
  guardSale('invSave', 'iv', 'iv_note', () => !!(F.S._inv && (F.S._inv.dns || []).length));
  guardSale('dnSave', 'dn', '', () => false);

  /* ---------- half made: one part done (e.g. TOP), the other part (BOTTOM) still to do ---------- */
  F.jobHalf = (jid, to) => { const j = F.job(jid); if (!j || !F.halfMade) return []; to = to || today(); const out = [], seen = new Set();
    (j.lines || []).forEach(l => { const k = F.key(l.item, l.variant || ''); if (seen.has(k)) return; seen.add(k);
      let h = []; try { h = F.halfMade(jid, l.item, l.variant || '', to); } catch (e) { } h.forEach(x => out.push(Object.assign({ key: k, item: l.item, variant: l.variant || '', job: j }, x))); });
    return out; };
  const halfTxt = x => `${x.pairs} prs: ${x.done.map(esc).join(' + ')} done · ${x.missing.map(m => esc(m.n)).join(' + ')} waiting`;
  /* colour status gets the half made pairs */
  const cs0 = F.jobColourStatus; F.jobColourStatus = jid => { const S = cs0(jid); try { F.jobHalf(jid).forEach(x => { const st = S[x.key]; if (!st) return; st.half = (st.half || 0) + x.pairs; st.halfTxt = (st.halfTxt ? st.halfTxt + '; ' : '') + halfTxt(x); if (st.cls === 's-none') { st.cls = 's-part'; st.label = 'part made'; } st.tip += ' · half made ' + halfTxt(x).replace(/<[^>]+>/g, ''); }); } catch (e) { } return S; };
  /* the job's own "Half made" list */
  F.act.jobHalfShow = jid => { const H = F.jobHalf(jid), j = F.job(jid);
    F.modal('Half made — ' + j.no, H.length ? `<p class="sm">Pairs where one part is made and the other part is still to do. They are in work in progress; they become finished when the missing part is entered in Daily production.</p>
      <table class="tbl"><tr><th>Article / colour</th><th>Operation</th><th class="r">Half made pairs</th><th>Done</th><th>Still to do</th></tr>${H.map(x => `<tr><td>${esc(artLabel(x.key))}</td><td>${esc((F.get('mst_operations', x.main) || {}).name || '')}</td><td class="r"><b>${x.pairs}</b></td><td class="good">${x.done.map(esc).join(' + ')}</td><td class="bad">${x.missing.map(m => esc(m.n) + ' ' + m.short + ' prs').join(', ')}</td></tr>`).join('')}<tr class="tot"><td colspan="2">Total</td><td class="r">${F.sum(H, x => x.pairs)}</td><td colspan="2"></td></tr></table>` : '<p>No half made pairs — every part entered so far has its other part too.</p>', `<button class="btn p" data-act="close">Close</button>`, 'lg'); };
  /* strip card */
  const st0 = strip; /* the strip is drawn by the job route wrapper below */
  const JR2 = F.routes.job; if (JR2) { const b2 = JR2.render; JR2.render = function () { let h = b2.apply(this, arguments); const s = F.st('job'), j = s.id && F.job(s.id); if (!j) return h;
    try { const H = F.jobHalf(j.id), n = F.sum(H, x => x.pairs); const card = `<div class="jsx ${n ? 'w' : ''}"><small>Half made · other part waiting</small><b>${n} prs</b><span>${n ? H.slice(0, 3).map(x => esc(artLabel(x.key).split(' — ')[0]) + ' ' + x.pairs + ' (' + x.missing.map(m => esc(m.n)).join('+') + ')').join(', ') + (H.length > 3 ? ' …' : '') : 'every part has its pair'}</span>${n ? `<button class="btn sm" data-act="jobHalfShow" data-id="${j.id}">See all</button>` : ''}</div>`;
      h = h.replace('<div class="jstock">', '<div class="jstock">' + card); } catch (e) { console.warn(e); } return h; }; }
  /* Production by day: half made of every open job (not only the articles worked that day) */
  const PD = F.routes.proddays; if (PD) { const r1 = PD.render; PD.render = function () { let h = r1.apply(this, arguments); try { const d = F.st('proddays').d || today();
      const H = F.rows('prd_jobs').filter(j => j.status === 'open' && j.date <= d).flatMap(j => F.jobHalf(j.id, d)); if (!H.length) return h;
      h = h.replace(/<div class="card warn" style="margin:10px 0"><h3>🧩 Half made[\s\S]*?<\/table><\/div>/, '');
      const tbl = `<div class="card warn" style="margin:10px 0"><h3>🧩 Half made — other part still to do (all open jobs, as at end of ${F.fd(d)})</h3><table><tr><th>Job</th><th>Article / colour</th><th>Operation</th><th class="r">Pairs</th><th>Done</th><th>Still to do</th></tr>${H.map(x => `<tr><td>${esc(x.job.no)}</td><td>${esc(artLabel(x.key))}</td><td>${esc((F.get('mst_operations', x.main) || {}).name || '')}</td><td class="r"><b>${x.pairs}</b></td><td class="good">${x.done.map(esc).join(' + ')}</td><td class="bad">${x.missing.map(m => esc(m.n) + ' ' + m.short + ' prs').join(', ')}</td></tr>`).join('')}<tr class="tot"><td colspan="3">Total half made</td><td class="r">${F.sum(H, x => x.pairs)}</td><td colspan="2"></td></tr></table></div>`;
      h = h.includes('<h3 style="margin-top:12px">Who did what</h3>') ? h.replace('<h3 style="margin-top:12px">Who did what</h3>', tbl + '<h3 style="margin-top:12px">Who did what</h3>') : h + tbl; } catch (e) { console.warn(e); } return h; }; }
})(window.F);
