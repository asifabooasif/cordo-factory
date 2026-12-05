/* ============================================================================
   NEW JOB — MATERIALS CHECK (before the job is created)
   After choosing the articles: every article's BOM, then every material
   added up with stock, what other open jobs still need, free stock, after
   issue and status (OK / needed by other jobs / SHORT), allowances in Rs,
   estimated job cost (materials + labour of the process) and cost per pair.
   Then: create & issue all · create & issue what is in stock · create
   without issuing · (optional) open a purchase order for the shortages.
   The job and its issue note post together; stock leaves at moving average.

   MISC. ALLOWANCE CHECK (Inventory)
   For every misc item used as "Rs per pair": stock movements in the period
   (opening, bought, charged to jobs, other issues, count differences,
   closing), last count date, allowance charged vs real use (allowance +
   count shortage − count excess), verdict (OK / too low / too high / count
   needed), and for each article its current Rs per pair, pairs, amount and a
   suggested Rs per pair. "Apply" changes the BOMs (with audit).
   ============================================================================ */
(F => {
  const esc = F.esc, today = F.today;

  /* what open jobs still need (BOM − issued), per material key */
  F.reservedByJobs = exceptJob => { const m = {}; F.rows('prd_jobs').filter(j => j.status === 'open' && j.id !== exceptJob).forEach(j => { const iss = F.jobIssued(j.id); F.bomNeed(j.lines).forEach(n => { const k = F.key(n.item, n.variant), got = n.allow ? 0 : ((iss[k] || {}).qty || 0), left = n.allow ? 0 : Math.max(0, n.qty - got); if (left > 0) m[k] = (m[k] || 0) + left; }); }); return m; };

  /* ---------- new job: review ---------- */
  F.act.jobReview = () => {
    const rows = F.G.jb.rows.filter(r => r.sku || r.packs); if (!rows.length) return F.toast('Add at least one article', 'err');
    let lines; try { lines = rows.map(r => { if (!r.sku || !(r.packs > 0)) throw new Error('Each line needs an article and packs'); const [item, variant] = r.sku.split('|'); return { item, variant, packs: r.packs }; }); } catch (e) { return F.toast(e.message, 'err'); }
    F.S._job = { date: F.val('jb_d'), title: F.val('jb_t'), party: F.val('jb_c'), due: F.val('jb_due'), lines, issue: F.chk('jb_iss') };
    if (!F.S._job.issue) return F.act.jobCreate2('none');
    const need = F.bomNeed(lines), res = F.reservedByJobs(), sm = F.stockMap();
    need.forEach(n => { const k = F.key(n.item, n.variant), s = sm[k] || { qty: 0, value: 0 }; n.stock = s.qty; n.sval = s.value; n.res = res[k] || 0; n.free = Math.max(0, s.qty - n.res); n.avg = F.avgCost(n.item, n.variant);
      n.short = n.allow ? (n.amt > s.value || n.qty >= s.qty ? Math.max(0, n.qty - s.qty) || 0.001 : 0) : Math.max(0, F.q3(n.qty - s.qty)); n.tight = !n.short && !n.allow && n.qty > n.free; n.value = n.allow ? n.amt : Math.round(n.avg * n.qty); });
    need.sort((a, b) => (b.short > 0) - (a.short > 0) || (F.item(a.item).cat || '').localeCompare(F.item(b.item).cat || ''));
    F.S._need = need;
    const mn = F.miscNeed(lines), pool = F.miscPool().value, mshort = mn.amt > pool; F.S._misc = { mn, pool };
    const arts = lines.map(l => { const it = F.item(l.item) || {}, pairs = l.packs * (it.pack || 1); return { l, it, pairs, mat: F.bomCostPair(it) * pairs, lab: (F.labourPerPair ? F.labourPerPair(l.item, F.S._job.date) : 0) * pairs, nobom: !(it.bom || []).length }; });
    const pairs = F.sum(arts, a => a.pairs), mat = F.sum(need, n => n.value) + mn.amt, lab = F.sum(arts, a => a.lab), shorts = need.filter(n => n.short > 0).concat(mshort ? [{ misc: true }] : []), tights = need.filter(n => n.tight), nobom = arts.filter(a => a.nobom && !F.miscRateOf(a.it));
    const banner = shorts.length ? `<div class="jpb bad"><b>⚠ ${shorts.length} material${shorts.length > 1 ? 's are' : ' is'} short</b> — ${shorts.map(n => n.misc ? 'miscellaneous (need Rs ' + F.m(mn.amt) + ', misc stock Rs ' + F.m(pool) + ')' : esc((F.item(n.item) || {}).name || '') + ' ' + (n.allow ? '(allowance)' : 'short ' + F.qf(n.short))).join(', ')}. You can still create the job and issue what is in stock, then issue the rest when it arrives.</div>` : `<div class="jpb ok"><b>✓ All materials and accessories are in stock for this job.</b>${tights.length ? ` Note: ${tights.length} item(s) are also still needed by other open jobs — ${tights.map(n => esc((F.item(n.item) || {}).name)).join(', ')}.` : ''}</div>`;
    const artCards = arts.map(a => `<div class="jpa"><div><b>${esc(a.it.code)}</b> ${esc(a.it.name)} ${(F.variant(a.l.variant) || {}).color ? '<i class="cdot" style="background:' + F.colorCss(F.variant(a.l.variant).color) + '"></i>' + esc(F.variant(a.l.variant).color) : ''}<div class="muted sm">${esc(a.it.sub || '')} · ${a.l.packs} packs × ${a.it.pack} = <b>${a.pairs} pairs</b></div></div>${a.nobom ? '<span class="bd r">no BOM</span>' : `<table class="sm">${(a.it.bom || []).map(b => `<tr><td>${esc(F.skuLabel(b.item, b.variant))}</td><td class="r">${b.mode === 'amt' ? 'Rs ' + F.m(b.amt) + ' /pair' : F.qf(b.qty) + ' ' + esc((F.item(b.item) || {}).unit || '') + ' /pair' + (b.waste ? ' +' + b.waste + '%' : '')}</td><td class="r">${F.m(F.bomLineCost(b) * a.pairs)}</td></tr>`).join('')}${F.miscRateOf(a.it) ? `<tr class="mi"><td>🧷 Miscellaneous</td><td class="r">Rs ${F.m(F.miscRateOf(a.it))} /pair</td><td class="r">${F.m(F.miscRateOf(a.it) * a.pairs)}</td></tr>` : ''}</table>`}</div>`).join('');
    const tbl = `<div class="tw"><table class="jpt"><tr><th></th><th>Material</th><th class="r">For this job</th><th class="r">In stock</th><th class="r">Other open jobs need</th><th class="r">After this job</th><th class="r">Value</th><th>Status</th></tr>${need.map((n, i) => { const it = F.item(n.item) || {}, u = esc(it.unit || ''); return `<tr class="${n.short ? 'sh' : ''}"><td><input type="checkbox" class="jp_on" data-i="${i}" checked></td><td><b>${esc(F.skuLabel(n.item, n.variant))}</b><br><small class="muted">${esc(it.cat === 'Miscellaneous' ? 'Misc · ' + (it.sub || '') : it.cat)}${n.allow ? ' · allowance' : ''}</small></td>
      <td class="r">${n.allow ? `Rs <input class="jp_q r" data-i="${i}" type="number" step="0.01" value="${F.dc(n.amt)}" style="width:110px"><br><small class="muted">≈ ${F.qf(n.qty)} ${u}</small>` : `<input class="jp_q r" data-i="${i}" type="number" step="any" value="${n.qty}" style="width:90px"> <small>${u}</small>`}</td>
      <td class="r">${F.qf(n.stock)} ${u}${n.allow ? `<br><small class="muted">worth ${F.m(n.sval)}</small>` : ''}</td><td class="r">${n.res ? F.qf(n.res) : '—'}</td><td class="r ${n.stock - n.qty < 0 ? 'bad' : ''}">${F.qf(n.stock - n.qty)}</td><td class="r">${F.m(n.value)}</td>
      <td>${n.short ? `<span class="bd r">SHORT ${n.allow ? '' : F.qf(n.short) + ' ' + u}</span>` : n.tight ? '<span class="bd y">OK · needed by other jobs too</span>' : '<span class="bd g">OK</span>'}</td></tr>`; }).join('')}
      <tr class="sub"><td></td><td colspan="5">Materials & accessories for this job</td><td class="r">${F.m(mat - mn.amt)}</td><td></td></tr></table></div>`
      + (mn.amt || pool ? `<h3 style="margin-top:12px">🧷 Miscellaneous</h3><div class="miscbox"><table class="sm" style="flex:1">${mn.arts.map(a => `<tr><td>${esc(F.skuLabel(...a.art.split('|')))}</td><td class="r">${a.pairs} pairs × Rs ${F.m(a.rate)}</td><td class="r">${F.m(a.amt)}</td></tr>`).join('') || '<tr><td class="muted">No misc amount set for these articles (Inventory → Miscellaneous → Amounts per article).</td></tr>'}</table>
        <div class="mrow" style="flex-direction:column;align-items:flex-end;gap:4px"><label><input type="checkbox" id="jp_mon" ${mn.amt ? 'checked' : 'disabled'}> Charge miscellaneous Rs <input id="jp_mamt" type="number" step="0.01" value="${F.dc(mn.amt)}" style="width:110px"></label><small class="muted">Misc stock available Rs ${F.m(pool)}</small>${mn.amt ? (mshort ? '<span class="bd r">SHORT — buy misc items</span>' : '<span class="bd g">OK</span>') : ''}</div></div>` : '');
    F.modal('New job — check materials', `<div class="kpis">${F.kpi('Articles', arts.length, pairs + ' pairs')}${F.kpi('Materials + misc', F.rs(mat), F.m(Math.round(mat / Math.max(1, pairs))) + ' / pair' + (mn.amt ? ' · misc ' + F.m(mn.amt) : ''))}${F.kpi('Labour (process rates)', F.rs(lab), F.m(Math.round(lab / Math.max(1, pairs))) + ' / pair')}${F.kpi('Prime cost estimate', F.rs(mat + lab), F.m(Math.round((mat + lab) / Math.max(1, pairs))) + ' / pair')}${F.kpi('Materials status', shorts.length ? shorts.length + ' short' : 'All in stock', '', shorts.length ? 'err' : 'ok')}</div>${banner}${nobom.length ? `<div class="jpb bad">${nobom.map(a => esc(a.it.code)).join(', ')} ha${nobom.length > 1 ? 've' : 's'} no BOM — add it under Inventory → Items & BOM, or issue materials by hand later.</div>` : ''}
      <h3>BOM of each article</h3><div class="jpas">${artCards}</div><h3 style="margin-top:12px">Materials to issue</h3>${tbl}
      <p class="muted sm">Change any quantity (or allowance Rs) for this job only — the BOM is not changed. Untick a line to skip it. Overheads are added later by the daily fixed rate and allocations.</p>${shorts.length ? '<label class="sm"><input type="checkbox" id="jp_po" checked> After creating, open a purchase order for the shortages</label>' : ''}`,
      `<button class="btn" data-act="close">Cancel</button><button class="btn" data-act="jobCreate2" data-id="none">Create without issuing</button>${shorts.length ? '<button class="btn p" data-act="jobCreate2" data-id="avail">Create & issue what is in stock</button>' : '<button class="btn p" data-act="jobCreate2" data-id="all">Create job & issue materials</button>'}`, 'xl');
  };
  const readNeed = mode => (F.S._need || []).map((n, i) => { const on = (F.$$('.jp_on').find(x => +x.dataset.i === i) || {}).checked, v = parseFloat((F.$$('.jp_q').find(x => +x.dataset.i === i) || {}).value) || 0; if (!on || !(v > 0)) return null;
    if (n.allow) { const amt = Math.round(v * 100), qty = n.avg > 0 ? F.q3(Math.max(0.001, amt / n.avg)) : 0; if (mode === 'avail' && (amt > n.sval || qty >= n.stock)) return null; return { item: n.item, variant: n.variant, allow: true, amt, qty }; }
    let qty = F.q3(v); if (mode === 'avail') qty = F.q3(Math.min(qty, Math.max(0, n.stock))); return qty > 0 ? { item: n.item, variant: n.variant, qty } : null; }).filter(Boolean);
  F.act.jobCreate2 = mode => {
    const j = F.S._job, ls = mode === 'none' ? [] : readNeed(mode), po = mode !== 'none' && F.$('jp_po') && F.$('jp_po').checked ? (F.S._need || []).filter(n => n.short > 0) : [];
    /* allowance lines remember which articles they belong to (for the allowance check) */
    ls.filter(l => l.allow).forEach(l => { const parts = j.lines.map(x => { const it = F.item(x.item) || {}, b = (it.bom || []).find(b => b.mode === 'amt' && b.item === l.item && (b.variant || '') === (l.variant || '')); return b ? { art: x.item, pairs: x.packs * (it.pack || 1), rate: b.amt } : null; }).filter(Boolean); const tot = F.sum(parts, p => p.pairs * p.rate) || 1; l.arts = parts.map(p => Object.assign(p, { amt: Math.round(l.amt * p.pairs * p.rate / tot) })); });
    let misc = null; if (mode !== 'none' && F.S._misc && F.$('jp_mon') && F.$('jp_mon').checked) { const mn = F.S._misc.mn; let amt = Math.round((parseFloat(F.val('jp_mamt')) || 0) * 100); if (amt < 0) return F.toast('Misc amount cannot be negative', 'err'); if (mode === 'avail') amt = Math.min(amt, F.miscPool().value); if (mn.arts.length && amt) misc = { mn, amt }; }
    F.run('job', t => {
      const id = F.uid(), no = t.no('JOB'), job = t.put('prd_jobs', { id, no, date: j.date, title: j.title, party: j.party, due: j.due, lines: j.lines, pairs: F.jobPairsOf(j.lines), status: 'open', quote: F.S._jobQuote || '' });
      let iss = ''; if (ls.length) iss = F.txIssue(t, job, j.date, ls, 'issue', mode === 'avail' ? 'BOM issue (what was in stock)' : 'BOM issue on job creation');
      if (misc && misc.amt > 0) { const parts = F.split(misc.amt, misc.mn.arts.map(a => a.amt)); const r = F.txMisc(t, job, j.date, misc.mn.arts.map((a, i) => Object.assign({}, a, { amt: parts[i] })), 'charge', misc.amt < misc.mn.amt ? 'part — rest later' : ''); if (r) iss += (iss ? ' · ' : '') + r.no; }
      if (F.S._jobQuote) t.put('sal_quotes', Object.assign(F.clone(F.get('sal_quotes', F.S._jobQuote)), { status: 'converted', job: id }));
      t.audit('create', 'prd_jobs', no, job.pairs + ' pairs' + (iss ? ' · issued ' + iss : ''));
      F.S._newJob = id;
    }, 'Job created').then(ok => { if (!ok) return; F.close(); if (po.length && F.act.poNew) { F.act.poNew(); setTimeout(() => { F.G.po.rows = po.map(n => ({ sku: F.key(n.item, n.variant), qty: n.allow ? Math.ceil(n.qty) : Math.ceil(n.short), rate: (F.item(n.item) || {}).buyPrice || n.avg })); F.gridRedraw('po'); F.toast('Purchase order filled with the shortages — choose the supplier'); }, 50); } else F.act.jobView(F.S._newJob); });
  };
  F.act.jobCreate = () => F.act.jobCreate2(F.S._job && F.S._job.issue ? 'all' : 'none');
  F.act.jobCreateNoIssue = () => F.act.jobCreate2('none');
  /* allowance lines keep their article split on the issue note */
  const ti = F.txIssue; F.txIssue = (t, job, date, lines, kind, note) => { const no = ti(t, job, date, lines, kind, note); const op = t.ops.filter(o => o.col === 'prd_issues').slice(-1)[0]; if (op) op.rec.lines.forEach(l => { const src = lines.find(x => x.item === l.item && (x.variant || '') === (l.variant || '') && !!x.allow === !!l.allow); if (src && src.arts) l.arts = src.arts; }); return no; };

})(window.F);
