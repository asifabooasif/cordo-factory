/* ============================================================================
   PRODUCTION & JOB COSTING
   (Merged: Jobs, Production Tracker, Daily Production, Daily Hub, BOM confirm,
    Job Cost Allocation, Daily Allocation, Job Cost Reconciliation, Fixed
    expense absorption, Quality Control.)

   Job life-cycle and postings:
     Issue materials   Dr 1310 WIP (job) / Cr 1300 stock         (average cost)
     Return materials  Dr 1300 / Cr 1310                          (job's own issue cost)
     Piece-work log    Dr 5110 Piece wages / Cr 2210 accrued (employee) + allocated to the job
     Cost allocation   Dr 1310 WIP (job) / Cr 5291 absorbed       (see core/costing.js)
     Release FG        Dr 1320 FG / Cr 1310 WIP                   (provisional cost / pair)
     Complete          remaining WIP → FG still on hand, sold share → 5390 (exact final cost)
   ============================================================================ */
(F => {
  const today = F.today, skuOf = s => s ? s.split('|') : ['', ''];
  const fgSku = () => F.skuItems(i => i.cat === F.FG);
  const jobPairs = lines => F.sum(lines, l => (l.packs || 0) * ((F.item(l.item) || {}).pack || 1));
  /* material requirement for packs of articles: [{item, variant, qty}] */
  /* BOM lines are either a quantity per pair, or an allowance in Rs per pair (mode 'amt') for misc items whose use can't be measured
     (nylon bags, pins…). Allowance lines carry amt (cents) and an estimated qty = amount ÷ average cost. */
  F.bomNeed = lines => { const m = {}; lines.forEach(l => { const it = F.item(l.item); if (!it) return; const pairs = l.packs * (it.pack || 1); (it.bom || []).forEach(b => { const al = b.mode === 'amt', k = F.key(b.item, b.variant) + (al ? '|amt' : ''), x = m[k] || (m[k] = { item: b.item, variant: b.variant || '', qty: 0, amt: 0, allow: al }); if (al) x.amt += (b.amt || 0) * pairs; else x.qty += b.qty * pairs * (1 + (b.waste || 0) / 100); }); }); return Object.values(m).map(x => { if (x.allow) { x.amt = Math.round(x.amt); const avg = F.avgCost(x.item, x.variant); x.qty = avg > 0 ? F.q3(Math.max(0.001, x.amt / avg)) : 0; } else x.qty = F.q3(x.qty); return x; }); };
  const issued = jid => { const m = {}; F.live('prd_issues').filter(i => i.job === jid).forEach(i => i.lines.forEach(l => { const k = F.key(l.item, l.variant), x = m[k] || (m[k] = { item: l.item, variant: l.variant, qty: 0, value: 0 }); const s = i.kind === 'return' ? -1 : 1; x.qty += s * l.qty; x.value += s * l.value; })); return m; };
  F.jobIssued = issued;

  /* ======================= JOBS ======================= */
  F.route('jobs', {
    title: 'Jobs & Job Costing', render() {
      const s = F.st('jobs', { f: 'open' }); if (F.qs('j')) { const id = F.qs('j'); history.replaceState(null, '', '#/jobs'); setTimeout(() => F.act.jobView(id)); }
      const all = F.rows('prd_jobs').sort((a, b) => String(b.no || '').localeCompare(String(a.no || ''))), list = all.filter(j => !s.f || j.status === s.f);
      const open = all.filter(j => j.status === 'open');
      return F.head('Jobs & job costing', `<button class="btn p" data-act="jobNew">+ New job</button>`, 'A job = articles × colour packs to make. Materials, wages and overheads charged to the job build its Work in Progress; released packs enter finished-goods stock at job cost.')
        + `<div class="kpis">${F.kpi('Open jobs', open.length)}${F.kpi('Work in progress', F.rs(F.bal('1310')), 'ledger 1310')}${F.kpi('Pairs planned (open)', F.sum(open, j => j.pairs))}${F.kpi('Pairs released (open)', F.sum(open, j => F.jobReleased(j.id)))}</div>`
        + `<div class="pbar">${[['open', 'Open'], ['completed', 'Completed'], ['cancelled', 'Cancelled'], ['', 'All']].map(([v, l]) => `<button class="btn sm ${s.f === v ? 'p' : ''}" data-act="jobsF" data-id="${v}">${l}</button>`).join('')}</div>`
        + F.table([['Job', j => `<a href="#" data-act="jobView" data-id="${j.id}"><b>${j.no}</b></a>`], ['Date', j => F.fd(j.date)], ['Title', j => F.esc(j.title || '')], ['Articles', j => j.lines.map(l => F.esc((F.item(l.item) || {}).code || '') + ((F.variant(l.variant) || {}).color ? '/' + F.esc(F.variant(l.variant).color) : '') + ' ×' + l.packs).join(', ')],
        ['Pairs', j => `${F.jobReleased(j.id)} / ${j.pairs}`, 'r'], ['Charged', j => F.m(F.jobCost(j.id).charged), 'r'], ['WIP', j => F.m(F.wipBal(j.id)), 'r'], ['Status', j => F.stBadge(j.status)],
        ['', j => `<button class="btn sm" data-act="jobView" data-id="${j.id}">Open</button>`]], list, { empty: 'No jobs.' });
    }
  });
  F.act.jobsF = f => { F.st('jobs').f = f; F.render(); };
  F.act.jobNew = (id, el, ev, pre) => {
    pre = pre || {}; F.S._jobQuote = pre.quote || '';
    F.modal('New job', `<div class="row4">${F.fld('Date', F.inp('jb_d', today(), { type: 'date' }))}${F.fld('Title / reference', F.inp('jb_t', pre.title || '', { ph: 'Order for …' }))}${F.fld('Customer (optional)', F.combo('jb_c', F.partyItems('customer'), pre.party || ''))}${F.fld('Due date', F.inp('jb_due', F.addDays(today(), 7), { type: 'date' }))}</div>`
      + F.grid('jb', [{ k: 'sku', h: 'Article / colour', t: 'sku', items: fgSku, w: '45%' }, { k: 'packs', h: 'Packs', t: 'num' }, { k: 'pairs', h: 'Pairs', t: 'calc', f: r => r.sku && r.packs ? r.packs * ((F.item(skuOf(r.sku)[0]) || {}).pack || 1) : '' }, { k: 'bom', h: 'BOM', t: 'calc', f: r => r.sku ? ((F.item(skuOf(r.sku)[0]) || {}).bom || []).length ? '✓' : '<span class="bad">no BOM</span>' : '' }], pre.lines || [], { foot: rs => `<b>${F.sum(rs.filter(r => r.sku), r => (r.packs || 0) * ((F.item(skuOf(r.sku)[0]) || {}).pack || 1))} pairs</b>` })
      + `<div class="alloc"><label><input type="checkbox" id="jb_iss" checked> Issue all BOM materials to this job now</label><p class="muted sm">You will see every material, quantity, stock and value before anything is posted.</p></div>`,
      `<button class="btn" data-act="close">Cancel</button><button class="btn p" data-act="jobReview">Continue</button>`, 'lg');
  };
  const jobLinesFromGrid = () => { const ls = F.G.jb.rows.filter(r => r.sku || r.packs); if (!ls.length) throw new Error('Add at least one article'); return ls.map(r => { if (!r.sku || !(r.packs > 0)) throw new Error('Each line needs an article and packs'); const [item, variant] = skuOf(r.sku); return { item, variant, packs: r.packs }; }); };
  F.act.jobReview = () => {
    let lines; try { lines = jobLinesFromGrid(); } catch (e) { return F.toast(e.message, 'err'); }
    F.S._job = { date: F.val('jb_d'), title: F.val('jb_t'), party: F.val('jb_c'), due: F.val('jb_due'), lines, issue: F.chk('jb_iss') };
    if (!F.S._job.issue) return F.act.jobCreate();
    const need = F.bomNeed(lines);
    F.modal('Confirm materials for the new job', bomReview(need, 'jr') + '<p class="muted sm">You can change any quantity for this job (the BOM itself is not changed). Untick a line to skip it.</p>', `<button class="btn" data-act="close">Cancel</button><button class="btn" data-act="jobCreateNoIssue">Create without issuing</button><button class="btn p" data-act="jobCreate">Create job & issue</button>`, 'lg');
  };
  const bomReview = (need, p) => { if (!need.length) return '<p class="note w">These articles have no BOM. Add a BOM under Items & BOM, or issue materials manually after creating the job.</p>'; let tot = 0; const rows = need.map((n, i) => { const s = F.stock(n.item, n.variant), avg = F.avgCost(n.item, n.variant), v = Math.round(avg * n.qty); tot += v; return `<tr><td><input type="checkbox" class="${p}_on" data-i="${i}" checked></td><td>${F.esc(F.skuLabel(n.item, n.variant))}</td><td class="r"><input class="${p}_q r" data-i="${i}" type="number" step="any" value="${n.qty}" style="width:100px"></td><td class="r ${s.qty < n.qty ? 'bad' : ''}">${F.qf(s.qty)}</td><td class="r">${F.m(avg)}</td><td class="r">${F.m(v)}</td></tr>`; }).join(''); F.S['_need_' + p] = need; return `<div class="tw"><table><tr><th></th><th>Material</th><th class="r">Qty to issue</th><th class="r">In stock</th><th class="r">Avg cost</th><th class="r">Value</th></tr>${rows}<tr class="sub"><td colspan="5">Estimated material cost</td><td class="r">${F.m(tot)}</td></tr></table></div>`; };
  const readReview = p => (F.S['_need_' + p] || []).map((n, i) => ({ item: n.item, variant: n.variant, qty: F.q3(parseFloat(F.$$('.' + p + '_q').find(x => +x.dataset.i === i).value) || 0), on: F.$$('.' + p + '_on').find(x => +x.dataset.i === i).checked })).filter(x => x.on && x.qty > 0);
  F.act.jobCreateNoIssue = () => { F.S._job.issue = false; F.act.jobCreate(); };
  /* back-dated issue: is there enough stock ON THAT DAY (not only today)? asks once, before saving */
  F.backIssueOk = (date, lines) => { if (!date || date > F.today() || F.S._dryRun) return true; const by = {}; (lines || []).filter(l => !l.allow && l.qty > 0).forEach(l => { const k = F.key(l.item, l.variant || ''); by[k] = (by[k] || 0) + l.qty; });
    const short = Object.entries(by).map(([k, qty]) => { const [it, v] = k.split('|'), S = F.freeStock(it, v || ''); return { it, v: v || '', qty, S, free: S.free(date), on: S.on(date) }; }).filter(x => x.free < x.qty - 1e-6); if (!short.length) return true;
    const msg = 'Not enough free stock on ' + F.fd(date) + ':\n' + short.map(x => { const st = x.S.steps(date), hit = st.find(y => y.free >= x.qty - 1e-6), last = st[st.length - 1]; return '• ' + F.skuLabel(x.it, x.v) + ': ' + F.qf(F.q3(x.qty)) + ' to issue, ' + F.qf(x.free) + ' free' + (x.on > x.free ? ' (' + F.qf(x.on) + ' in the store, the rest is already used by later entries)' : '') + (hit ? ' — enough from ' + F.fd(hit.d) : last ? ' — ' + F.qf(last.free) + ' from ' + F.fd(last.d) : ' — not bought yet'); }).join('\n');
    if (!F.ctl || F.ctl('negStock') === 'block') { F.toast(msg + '\n\nUse a later date, or "Issue each material on the day it is free".', 'err'); return false; }
    return F.ask(msg + '\n\nIssue anyway dated ' + F.fd(date) + '?'); };
  F.act.jobCreate = () => { if (F.S._job && F.S._job.issue && !F.backIssueOk(F.S._job.date, readReview('jr'))) return; return jobCreate0(); };
  const jobCreate0 = () => F.run('job', t => {
    const j = F.S._job, id = F.uid(), no = t.no('JOB');
    const job = t.put('prd_jobs', { id, no, date: j.date, title: j.title, party: j.party, due: j.due, lines: j.lines, pairs: jobPairs(j.lines), status: 'open', quote: F.S._jobQuote || '' });
    if (j.issue) { const ls = readReview('jr'); if (ls.length) txIssue(t, job, j.date, ls, 'issue', 'BOM issue on job creation'); }
    if (F.S._jobQuote) t.put('sal_quotes', Object.assign(F.clone(F.get('sal_quotes', F.S._jobQuote)), { status: 'converted', job: id }));
    t.audit('create', 'prd_jobs', no, job.pairs + ' pairs');
  }, 'Job created').then(ok => { if (ok) { F.close(); F.render(); } });

  /* material issue / return as one entry */
  const txIssue = (t, job, date, lines, kind, note) => {
    if (job.status !== 'open') throw new Error('Job ' + job.no + ' is ' + job.status);
    const id = F.uid(), no = t.no(kind === 'return' ? 'MRN' : 'MIN'), src = { t: kind === 'return' ? 'mreturn' : 'issue', id, no }, jl = [], out = [];
    const iss = kind === 'return' ? issued(job.id) : null;
    lines.forEach(l => {
      let v;
      if (kind === 'return') { const x = iss[F.key(l.item, l.variant)]; if (!x || x.qty < l.qty - 1e-9) throw new Error('Cannot return more ' + F.skuLabel(l.item, l.variant) + ' than was issued to the job (' + F.qf(x ? x.qty : 0) + ')'); v = Math.round(x.value * l.qty / x.qty); t.in({ date, item: l.item, variant: l.variant, qty: l.qty, value: v, type: 'return from job', src, job: job.id }); jl.push({ a: F.stockAcc(l.item), dr: v, it: l.item });
        /* returned from the articles it is returned for (v3.29.19) */
        const rg = F.S._issTag && F.S._issTag.ret && F.S._issTag.job === job.id && F.S._issTag.tags[l.item], rw = rg && F.split(v, rg.map(x => x.w));
        if (rw && F.sum(rg, x => x.w) > 0) rg.forEach((x, i) => { if (rw[i]) jl.push({ a: '1310', cr: rw[i], j: job.id, ja: x.key || undefined, it: l.item, memo: 'Material' }); }); else jl.push({ a: '1310', cr: v, j: job.id, it: l.item, memo: 'Material' }); }
      else if (l.allow) {
        /* allowance: charge exactly the Rs amount, take the matching quantity out at average cost */
        const st = t.stock(l.item, l.variant); if (!(l.amt > 0)) throw new Error('Allowance amount missing for ' + F.skuLabel(l.item, l.variant));
        if (!(st.qty > 0) || l.amt > st.value || l.qty >= st.qty) throw new Error('Not enough ' + F.skuLabel(l.item, l.variant) + ' for the allowance: Rs ' + F.m(l.amt) + ' needed, stock worth Rs ' + F.m(Math.max(0, st.value)) + ' (' + F.qf(st.qty) + '). Buy more first or issue less.');
        v = t.out({ date, item: l.item, variant: l.variant, qty: l.qty, value: l.amt, type: 'allowance to job', src, job: job.id }); jl.push({ a: '1310', dr: v, j: job.id, it: l.item, memo: 'Material' }, { a: F.stockAcc(l.item), cr: v, it: l.item });
      }
      else { v = t.out({ date, item: l.item, variant: l.variant, qty: l.qty, type: 'issue to job', src, job: job.id });
        /* issued for articles just added to the job: the material belongs to those articles only */
        const tg = kind === 'issue' && F.S._issTag && F.S._issTag.job === job.id && F.S._issTag.tags[l.item], tw = tg && F.split(v, tg.map(x => x.w));
        if (tw && F.sum(tg, x => x.w) > 0) tg.forEach((x, i) => { if (tw[i]) jl.push({ a: '1310', dr: tw[i], j: job.id, ja: x.key, it: l.item, memo: 'Material' }); }); else jl.push({ a: '1310', dr: v, j: job.id, it: l.item, memo: 'Material' });
        jl.push({ a: F.stockAcc(l.item), cr: v, it: l.item }); }
      out.push({ item: l.item, variant: l.variant, qty: l.qty, value: v, allow: !!l.allow });
    });
    const je = t.post({ date, narr: (kind === 'return' ? 'Material return ' : 'Material issue ') + no + ' — ' + job.no + (note ? ' · ' + note : ''), src, lines: jl });
    t.put('prd_issues', { id, no, date, job: job.id, kind, lines: out, value: F.sum(out, l => l.value), note: note || '', je: je.id, status: 'posted' });
    return no;
  };
  F.txIssue = txIssue; F.jobPairsOf = jobPairs;

  /* ---------- job view / cost sheet ---------- */
  F.act.jobView = id => {
    const j = F.job(id), c = F.jobCost(id), rel = F.jobReleased(id), wip = F.wipBal(id), st = F.st('jobv', { tab: 'cost' });
    const iss = Object.values(issued(id)), std = F.bomNeed(j.lines);
    const al = F.live('prd_alloc').filter(a => a.job === id), logs = F.live('prd_logs').filter(l => l.job === id), rels = F.live('prd_releases').filter(r => r.job === id);
    const perPair = rel ? Math.round((c.Released + (j.status === 'completed' ? 0 : wip)) / Math.max(rel, 1)) : (j.pairs ? Math.round(c.charged / j.pairs) : 0);
    const tab = st.tab;
    let body = `<div class="kpis">${F.kpi('Pairs released', rel + ' / ' + j.pairs, F.pct(rel, j.pairs))}${F.kpi('Materials', F.rs(c.Material))}${F.kpi('Labour', F.rs(c.Labour))}${F.kpi('Overheads', F.rs(c.Overhead))}${F.kpi('Total charged', F.rs(c.charged))}${F.kpi('Released to FG', F.rs(c.Released))}${F.kpi('Still in WIP', F.rs(wip), '', wip < 0 ? 'err' : '')}${F.kpi(j.status === 'completed' ? 'Final cost / pair' : 'Cost / pair so far', F.rs(j.status === 'completed' && rel ? Math.round(c.Released / rel) : (rel ? Math.round(c.charged / Math.max(rel, 1)) : (j.pairs ? Math.round(c.charged / j.pairs) : 0))))}</div>`;
    body += `<div class="tabs">${[['cost', 'Cost sheet'], ['prog', 'Daily progress'], ['mat', 'Materials vs BOM'], ['lab', 'Labour & overhead'], ['rel', 'Releases'], ['led', 'WIP ledger']].map(([k, l]) => `<button class="${tab === k ? 'on' : ''}" data-act="jobTab" data-id="${id}|${k}">${l}</button>`).join('')}</div>`;
    if (tab === 'cost') {
      const arts = j.lines.map(l => { const it = F.item(l.item) || {}, pairs = l.packs * (it.pack || 1), r = F.sum(rels, x => F.sum(x.lines.filter(y => y.item === l.item && y.variant === l.variant), y => y.packs)); return `<tr><td>${F.esc(it.code)} ${F.esc((F.variant(l.variant) || {}).color || '')}</td><td class="r">${l.packs}</td><td class="r">${pairs}</td><td class="r">${r}</td><td class="r">${F.qf(F.stock(l.item, l.variant).qty)}</td></tr>`; }).join('');
      body += `<div class="cols"><div><h3>Cost build-up</h3><table><tr><td>Direct materials (net of returns)</td><td class="r">${F.m(c.Material)}</td></tr><tr><td>Direct labour (piece work, wages tagged)</td><td class="r">${F.m(c.Labour)}</td></tr><tr><td>Factory overheads allocated</td><td class="r">${F.m(c.Overhead)}</td></tr>${c.Adjustment ? `<tr><td>Adjustments</td><td class="r">${F.m(c.Adjustment)}</td></tr>` : ''}<tr class="sub"><td>Total production cost</td><td class="r">${F.m(c.charged)}</td></tr><tr><td>Released to finished goods</td><td class="r">−${F.m(c.Released)}</td></tr><tr class="sub"><td>Work in progress now</td><td class="r">${F.m(wip)}</td></tr></table></div>
        <div><h3>Articles</h3><table><tr><th>Article</th><th class="r">Packs</th><th class="r">Pairs</th><th class="r">Packs released</th><th class="r">FG in stock</th></tr>${arts}</table></div></div>`;
    } else if (tab === 'prog') {
      body += F.jobProgressHtml ? F.jobProgressHtml(j) : '';
    } else if (tab === 'mat') {
      const stdRel = F.bomNeed(j.lines.map(l => Object.assign({}, l, { packs: l.packs * (rel / Math.max(j.pairs, 1)) })));
      const keys = [...new Set(std.map(x => F.key(x.item, x.variant)).concat(iss.map(x => F.key(x.item, x.variant))))];
      body += F.table([['Material', k => F.esc(F.skuLabel(...k.split('|')))], ['BOM for job', k => F.qf((std.find(x => F.key(x.item, x.variant) === k) || {}).qty || 0), 'r'], ['Issued (net)', k => F.qf((iss.find(x => F.key(x.item, x.variant) === k) || {}).qty || 0), 'r'], ['Issue value', k => F.m((iss.find(x => F.key(x.item, x.variant) === k) || {}).value || 0), 'r'], ['BOM for pairs released', k => F.qf((stdRel.find(x => F.key(x.item, x.variant) === k) || {}).qty || 0), 'r'], ['Usage variance', k => { const a = (iss.find(x => F.key(x.item, x.variant) === k) || {}).qty || 0, b = (stdRel.find(x => F.key(x.item, x.variant) === k) || {}).qty || 0; const d = F.q3(a - b); return rel ? `<span class="${d > 0 ? 'bad' : 'good'}">${F.qf(d)}</span>` : ''; }, 'r']], keys, { filter: false, empty: 'No materials issued and no BOM.' })
        + `<h3 style="margin-top:12px">Issue notes</h3>` + F.table([['No', i => i.no], ['Date', i => F.fd(i.date)], ['Type', i => i.kind], ['Value', i => F.m(i.value), 'r'], ['Note', i => F.esc(i.note || '')], ['', i => i.status === 'posted' && j.status === 'open' ? `<button class="btn sm d edit" data-act="issCancel" data-id="${i.id}">Cancel</button>` : F.stBadge(i.status)]], F.rows('prd_issues').filter(i => i.job === id), { filter: false, empty: 'None.' });
    } else if (tab === 'lab') {
      body += F.table([['Date', a => F.fd(a.date)], ['Source', a => F.esc(a.srcNo) + ' · ' + F.esc((a.srcNarr || '').slice(0, 60))], ['Head', a => F.esc(a.head + ' ' + ((F.acct(a.head) || {}).name || ''))], ['Type', a => a.cat], ['Amount', a => F.m(a.amount), 'r', rs => F.m(F.sum(rs, a => a.amount))]], al, { empty: 'No labour or overhead allocated yet. Piece work from Daily Production and anything tagged on vouchers, bills and payroll appears here.' });
      body += `<p class="muted sm">${logs.length} piece-work logs · ${F.sum(logs, l => l.pairs)} pair-operations.</p>`;
    } else if (tab === 'rel') {
      body += F.table([['No', r => r.no], ['Date', r => F.fd(r.date)], ['Packs', r => r.lines.map(l => F.esc((F.item(l.item) || {}).code) + ((F.variant(l.variant) || {}).color ? '/' + F.esc(F.variant(l.variant).color) : '') + ' ×' + l.packs).join(', ')], ['Pairs', r => r.pairs, 'r'], ['Value', r => F.m(r.value), 'r'], ['Cost / pair', r => F.m(Math.round(r.value / r.pairs)), 'r'], ['', r => j.status === 'open' ? `<button class="btn sm d edit" data-act="relCancel" data-id="${r.id}">Cancel</button>` : '']], F.live('prd_releases').filter(r => r.job === id), { filter: false, empty: 'Nothing released yet.' });
    } else {
      let run = 0; body += F.table([['Date', l => F.fd(l.date)], ['Entry', l => l.je.no], ['Details', l => F.esc(l.je.narr)], ['Type', l => F.esc(l.memo)], ['Dr', l => l.dr ? F.m(l.dr) : '', 'r'], ['Cr', l => l.cr ? F.m(l.cr) : '', 'r'], ['Balance', l => { run += l.dr - l.cr; return F.m(run); }, 'r']], F.ledger({ a: '1310', j: id }), { filter: false });
    }
    const open = j.status === 'open';
    F.modal(j.no + ' — ' + (j.title || 'Job') + ' · ' + j.status, body,
      (open ? `<button class="btn d edit" data-act="jobCancel" data-id="${id}">Cancel job</button><button class="btn edit" data-act="issNew" data-id="${id}">Issue / return materials</button><button class="btn edit" data-act="relNew" data-id="${id}">Release finished goods</button><button class="btn p edit" data-act="jobCompleteAsk" data-id="${id}">Complete job</button>` : j.status === 'completed' ? `<button class="btn edit" data-act="jobReopen" data-id="${id}">Re-open</button>` : '') + `<button class="btn" data-act="jobPrint" data-id="${id}">Print cost sheet</button><button class="btn" data-act="close">Close</button>`, 'xl');
  };
  F.act.jobTab = v => { const [id, t] = v.split('|'); F.st('jobv').tab = t; F.act.jobView(id); };
  F.act.jobPrint = id => { const j = F.job(id), c = F.jobCost(id), rel = F.jobReleased(id); F.print('JOB COST SHEET', `<p><b>${j.no}</b> ${F.esc(j.title || '')} · ${F.fd(j.date)} · ${j.status}</p><table><tr><th>Article</th><th class="r">Packs</th><th class="r">Pairs</th></tr>${j.lines.map(l => `<tr><td>${F.esc(F.skuLabel(l.item, l.variant))}</td><td class="r">${l.packs}</td><td class="r">${l.packs * ((F.item(l.item) || {}).pack || 1)}</td></tr>`).join('')}</table><table><tr><td>Direct materials</td><td class="r">${F.m(c.Material)}</td></tr><tr><td>Direct labour</td><td class="r">${F.m(c.Labour)}</td></tr><tr><td>Factory overheads</td><td class="r">${F.m(c.Overhead)}</td></tr>${c.Adjustment ? `<tr><td>Adjustments</td><td class="r">${F.m(c.Adjustment)}</td></tr>` : ''}<tr class="tot"><td>Total cost</td><td class="r">${F.m(c.charged)}</td></tr><tr><td>Pairs released</td><td class="r">${rel}</td></tr><tr class="tot"><td>Cost per pair</td><td class="r">${rel ? F.m(Math.round(c.charged / rel)) : '—'}</td></tr></table>`); };

  /* ---------- issue / return ---------- */
  F.act.issNew = id => {
    const j = F.job(id), iss = issued(id), need = F.bomNeed(j.lines).map(n => Object.assign(n, { qty: Math.max(0, F.q3(n.qty - ((iss[F.key(n.item, n.variant)] || {}).qty || 0))) })).filter(n => n.qty > 0);
    F.modal('Materials for ' + j.no, `<div class="row3">${F.fld('Date', F.inp('is_d', today(), { type: 'date' }))}${F.fld('Type', F.sel('is_k', [['issue', 'Issue to job'], ['return', 'Return unused to stock']], 'issue'))}${F.fld('Note', F.inp('is_n', ''))}</div>
      <div class="pbar"><button class="btn sm" data-act="issBom" data-id="${id}">Fill remaining BOM quantities (${need.length})</button></div>`
      + F.grid('is', [{ k: 'sku', h: 'Material', t: 'sku', items: () => F.skuItems(i => i.cat !== F.FG), w: '50%' }, { k: 'qty', h: 'Qty', t: 'num' }, { k: 'oh', h: 'Free on this date', t: 'calc', f: r => r.sku ? F.qf(F.freeOn && F.val('is_k') !== 'return' ? F.freeOn(...skuOf(r.sku), F.val('is_d') || today()) : F.stock(...skuOf(r.sku)).qty) : '' }, { k: 'iss', h: 'Issued to job', t: 'calc', f: r => r.sku ? F.qf((iss[r.sku] || {}).qty || 0) : '' }], [], {}),
      `<button class="btn" data-act="close">Cancel</button><button class="btn p" data-act="issSave" data-id="${id}">Post</button>`, 'lg');
    F.S._issNeed = need;
  };
  F.act.issBom = () => { F.G.is.rows = F.S._issNeed.map(n => ({ sku: F.key(n.item, n.variant), qty: n.qty })); F.gridRedraw('is'); };
  F.act.issSave = id => { if (F.val('is_k') !== 'return' && !F.backIssueOk(F.val('is_d'), F.G.is.rows.filter(r => r.sku && r.qty > 0).map(r => { const [item, variant] = skuOf(r.sku); return { item, variant, qty: F.q3(r.qty) }; }))) return; return issSave0(id); };
  const issSave0 = id => F.run('iss', t => { const ls = F.G.is.rows.filter(r => r.sku && r.qty > 0).map(r => { const [item, variant] = skuOf(r.sku); return { item, variant, qty: F.q3(r.qty) }; }); if (!ls.length) throw new Error('Enter quantities'); txIssue(t, F.job(id), F.val('is_d'), ls, F.val('is_k'), F.val('is_n')); }, 'Posted').then(ok => { if (ok) F.act.jobView(id); });
  F.act.issCancel = iid => { if (!F.ask('Cancel this material note?')) return; F.run('issc', t => { const i = F.get('prd_issues', iid); t.voidMoves(iid); t.voidJe(i.je); t.put('prd_issues', Object.assign(F.clone(i), { status: 'cancelled' })); }, 'Cancelled').then(ok => { if (ok) F.act.jobView(F.get('prd_issues', iid).job); }); };

  /* ---------- release finished goods ---------- */
  F.act.relNew = id => {
    const j = F.job(id), rels = F.live('prd_releases').filter(r => r.job === id);
    const rows = j.lines.map(l => { const done = F.sum(rels, r => F.sum(r.lines.filter(x => x.item === l.item && x.variant === l.variant), x => x.packs)); return { sku: F.key(l.item, l.variant), plan: l.packs, done, packs: Math.max(0, l.packs - done) }; });
    F.S._rel = rows;
    F.modal('Release finished goods — ' + j.no, `<div class="row2">${F.fld('Date', F.inp('rl_d', today(), { type: 'date' }))}<div class="note">WIP now <b>${F.rs(F.wipBal(id))}</b> for ${j.pairs - F.jobReleased(id)} pairs not yet released. Packs released now take their share at provisional cost; completing the job fixes the exact cost.</div></div>
      <table class="grid"><tr><th>Article / colour</th><th class="r">Planned</th><th class="r">Released</th><th class="r">Finished (all ops)</th><th class="r">Release now (packs)</th></tr>${rows.map((r, i) => `<tr><td>${F.esc(F.skuLabel(...skuOf(r.sku)))}</td><td class="r">${r.plan}</td><td class="r">${r.done}</td><td class="r">${F.jobFinishedPairs ? F.jobFinishedPairs(j, skuOf(r.sku)[0]) + ' prs' : ''}</td><td><input class="rlq r" data-i="${i}" type="number" step="1" min="0" value="${r.packs}"></td></tr>`).join('')}</table>
      <label class="sm"><input type="checkbox" id="rl_lbl"> Print article labels after release</label>`,
      `<button class="btn" data-act="close">Cancel</button><button class="btn p" data-act="relSave" data-id="${id}">Release to stock</button>`, 'lg');
  };
  /* one release posting, used by the release screen and by daily production (auto release) */
  F.txRelease = (t, j, date, lines, auto) => {
    const pairs = F.sum(lines, l => l.pairs), extraWip = F.sum(t.ops.filter(o => o.col === 'acc_journal' && !o.del && !F.get('acc_journal', o.rec.id)), o => F.sum(o.rec.lines.filter(l => l.a === '1310' && l.j === j.id), l => l.dr - l.cr));
    const wip = F.wipBal(j.id) + extraWip, already = F.jobReleased(j.id) + F.sum(t.ops.filter(o => o.col === 'prd_releases' && o.rec.job === j.id && !F.get('prd_releases', o.rec.id)), o => o.rec.pairs), remain = Math.max(j.pairs - already, pairs);
    const value = Math.round(wip * pairs / remain); if (value <= 0) throw new Error(j.no + ' has no cost in work in progress yet. Issue materials or allocate costs first.');
    const parts = F.split(value, lines.map(l => l.pairs)), rid = F.uid(), no = t.no('FGR'), src = { t: 'release', id: rid, no }, jl = [];
    lines.forEach((l, i) => { l.value = parts[i]; t.in({ date, item: l.item, variant: l.variant, qty: l.packs, value: l.value, type: auto ? 'FG release (auto)' : 'FG release', src, job: j.id }); jl.push({ a: '1320', dr: l.value, it: l.item }); });
    jl.push({ a: '1310', cr: value, j: j.id, memo: 'Released' });
    const je = t.post({ date, narr: 'FG release ' + no + ' — ' + j.no + ' · ' + pairs + ' pairs' + (auto ? ' (from daily production)' : ''), src, lines: jl });
    t.put('prd_releases', { id: rid, no, date, job: j.id, lines, pairs, value, je: je.id, status: 'posted', auto: !!auto });
    t.audit('post', 'prd_releases', no, pairs + ' pairs ' + F.m(value));
    return { no, value, pairs, perPair: Math.round(value / pairs), wipBefore: wip, remain };
  };
  F.act.relSave = id => F.run('rel', t => {
    const j = F.job(id), date = F.val('rl_d'), ls = F.$$('.rlq').map(x => Object.assign({}, F.S._rel[+x.dataset.i], { now: parseInt(x.value) || 0 })).filter(x => x.now > 0);
    if (!ls.length) throw new Error('Enter packs to release');
    ls.forEach(l => { if (l.done + l.now > l.plan && !F.ask(F.skuLabel(...skuOf(l.sku)) + ': releasing more than planned. Continue?')) throw new Error('Cancelled'); });
    const lines = ls.map(l => { const [item, variant] = skuOf(l.sku); return { item, variant, packs: l.now, pairs: l.now * ((F.item(item) || {}).pack || 1) }; });
    const r = F.txRelease(t, j, date, lines);
    t.note(`<h3>Finished goods release</h3><p>${r.pairs} pairs of ${j.no} go to stock at <b>${F.rs(r.perPair)}</b> per pair — the cost of a finished pair: its share of materials and overheads plus the labour of the work done (pairs still in the job keep only what was spent on them) = <b>${F.rs(r.value)}</b>. Provisional until the job is completed.</p>`);
    F.S._relLbl = F.chk('rl_lbl') ? lines.map(l => [F.key(l.item, l.variant), l.packs]) : null;
  }, 'Released to finished goods').then(ok => { if (ok) { if (F.S._relLbl) F.printLabels(F.S._relLbl); F.act.jobView(id); } });
  F.act.relCancel = rid => { if (!F.ask('Cancel this release? The packs leave FG stock and the cost returns to WIP.')) return; F.run('relc', t => { const r = F.get('prd_releases', rid); t.voidMoves(rid); t.voidJe(r.je); t.put('prd_releases', Object.assign(F.clone(r), { status: 'cancelled' })); }, 'Cancelled').then(ok => { if (ok) F.act.jobView(F.get('prd_releases', rid).job); }); };

  /* ---------- complete / reopen / cancel ---------- */
  F.act.jobComplete = id => {
    const j = F.job(id), rel = F.jobReleased(id), wip = F.wipBal(id);
    if (!rel) return F.toast('Release finished goods before completing. A job with nothing produced should be cancelled.', 'err');
    const un = F.unallocated().filter(x => x.je.date >= j.date);
    if (!F.ask(`Complete ${j.no}?\n\nRemaining WIP ${F.m(wip)} is added to the ${rel} pairs released: the share of packs still in stock goes to finished-goods value, the share already sold goes to 5390 Job cost adjustments.${un.length ? '\n\nNote: ' + un.length + ' production cost entries since the job started are not allocated to any job yet.' : ''}`)) return;
    F.run('jobc', t => {
      const date = today(), cid = F.uid(), src = { t: 'complete', id: cid, no: j.no }, jl = [];
      if (wip) {
        const rels = F.live('prd_releases').filter(r => r.job === id), m = {};
        rels.forEach(r => r.lines.forEach(l => { const k = F.key(l.item, l.variant), x = m[k] || (m[k] = { item: l.item, variant: l.variant, packs: 0, pairs: 0 }); x.packs += l.packs; x.pairs += l.pairs; }));
        const arr = Object.values(m), parts = F.split(wip, arr.map(x => x.pairs));
        arr.forEach((x, i) => { const oh = F.stock(x.item, x.variant).qty, f = Math.min(1, oh / x.packs), toStock = Math.round(parts[i] * f), toCos = parts[i] - toStock; if (toStock) { t.revalue({ date, item: x.item, variant: x.variant, value: toStock, type: 'job true-up', src, job: id }); jl.push({ a: '1320', dr: toStock, it: x.item }); } if (toCos) jl.push({ a: '5390', dr: toCos, it: x.item }); });
        jl.push({ a: '1310', cr: wip, j: id, memo: 'Released' });
      }
      const je = jl.length ? t.post({ date, narr: 'Job ' + j.no + ' completed — final cost true-up', src, lines: jl }) : null;
      t.put('prd_jobs', Object.assign(F.clone(j), { status: 'completed', completed: date, completeJe: je ? je.id : '', completeId: cid }));
      t.audit('complete', 'prd_jobs', j.no, 'true-up ' + F.m(wip));
    }, 'Job completed').then(ok => { if (ok) { F.close(); F.render(); } });
  };
  F.act.jobReopen = id => { if (!F.ask('Re-open this job? The completion true-up is reversed.')) return; F.run('jobr', t => { const j = F.job(id); if (j.completeId) t.voidMoves(j.completeId); if (j.completeJe) t.voidJe(j.completeJe); t.put('prd_jobs', Object.assign(F.clone(j), { status: 'open', completed: '', completeJe: '', closed: (j.closed || []).map(x => Array.isArray(x) ? { c: x[0], r: x[1] } : x).concat(j.completed ? [{ c: j.completed, r: F.today() }] : []) })); t.audit('reopen', 'prd_jobs', j.no); }, 'Job re-opened').then(ok => { if (ok) F.act.jobView(id); }); };
  F.act.jobCancel = id => { const j = F.job(id); if (F.wipBal(id) !== 0 || F.live('prd_releases').some(r => r.job === id)) return F.toast('Return materials, cancel releases and move allocated costs off this job first (WIP must be zero).', 'err'); if (!F.ask('Cancel job ' + j.no + '?')) return; F.run('jobx', t => { F.live('prd_alloc').filter(a => a.job === id).forEach(a => t.voidAlloc(a)); t.put('prd_jobs', Object.assign(F.clone(j), { status: 'cancelled' })); t.audit('cancel', 'prd_jobs', j.no); }, 'Job cancelled').then(ok => { if (ok) { F.close(); F.render(); } }); };

  /* ======================= DAILY PRODUCTION (piece work) ======================= */
  F.route('prodlog', {
    title: 'Daily Production', render() {
      const s = F.st('prodlog'); const per = F.period('prodlog');
      const list = F.rows('prd_logs').filter(l => l.date >= s.from && l.date <= s.to).sort((a, b) => b.date.localeCompare(a.date) || String(b.no || '').localeCompare(String(a.no || '')));
      const live = list.filter(l => l.status !== 'cancelled');
      return F.head('Daily production (piece work)', `<button class="btn p" data-act="logNew">+ Enter production</button>`, 'Worker × job × article × operation × pairs. The wage is accrued at once (Dr 5110 / Cr 2210 to the worker) and charged to the job. It is paid in the next payroll run.')
        + per + `<div class="kpis">${F.kpi('Pair-operations', F.sum(live, l => l.pairs))}${F.kpi('Piece wages', F.rs(F.sum(live, l => l.amount)))}${F.kpi('Unpaid piece wages (all)', F.rs(-F.drBal({ a: '2210' })))}</div>`
        + F.table([['Date', l => F.fd(l.date)], ['No', l => l.no], ['Worker', l => F.esc(F.ename(l.emp))], ['Job', l => F.esc(F.jno(l.job))], ['Article / colour', l => F.esc(F.skuLabel(l.item, l.variant || '')) + (l.rateSrc ? ` <small class="muted">${F.esc(l.rateSrc === 'default' ? '' : l.rateSrc + ' rate')}</small>` : '')], ['Operation', l => F.esc((F.get('mst_operations', l.op) || {}).name || '')], ['Pairs', l => l.pairs, 'r'], ['Rate', l => F.m(l.rate), 'r'], ['Amount', l => F.m(l.amount), 'r', rs => F.m(F.sum(rs.filter(x => x.status !== 'cancelled'), x => x.amount))], ['', l => l.status === 'cancelled' ? F.stBadge('cancelled') : l.run ? F.badge('paid', 'g') : `<button class="btn sm d edit" data-act="logCancel" data-id="${l.id}">Cancel</button>`]], list, { empty: 'No production entered in this period.' });
    }
  });
  F.act.logNew = () => {
    if (!F.rows('mst_operations').length) return F.toast('Add operations and piece rates first (Production → Operations & Piece Rates)', 'err');
    const opItems = F.rows('mst_operations').sort((a, b) => (a.seq || 0) - (b.seq || 0)).map(o => ({ v: o.id, l: o.name, s: F.m(o.rate) }));
    const artItems = F.rows('mst_items').filter(i => i.cat === F.FG && i.active !== false).map(i => ({ v: i.id, l: i.code + ' — ' + i.name, g: i.sub }));
    F.modal('Enter daily production', `<div class="row3">${F.fld('Date', F.inp('pl_d', today(), { type: 'date' }))}</div>`
      + F.grid('pl', [{ k: 'emp', h: 'Worker', t: 'emp', items: F.empItems, w: '20%' }, { k: 'job', h: 'Job', t: 'job', items: () => F.jobItems(), w: '18%' }, { k: 'item', h: 'Article', t: 'combo', items: artItems, w: '18%' }, { k: 'op', h: 'Operation', t: 'combo', items: opItems, w: '16%' }, { k: 'pairs', h: 'Pairs', t: 'num' }, { k: 'rate', h: 'Rate', t: 'calc', f: r => r.op ? F.m(F.opRate(r.op, r.item)) : '' }, { k: 'amt', h: 'Amount', t: 'calc', f: r => r.op && r.pairs ? F.m(Math.round(F.opRate(r.op, r.item) * r.pairs)) : '' }], [], { change: (r, k) => { if (k === 'job' && r.job && !r.item) { const j = F.job(r.job); if (j && j.lines.length) { r.item = j.lines[0].item; return true; } } }, foot: rs => `<b>Total ${F.m(F.sum(rs.filter(r => r.op && r.pairs), r => Math.round(F.opRate(r.op, r.item) * r.pairs)))}</b>` }),
      `<button class="btn" data-act="close">Cancel</button><button class="btn p" data-act="logSave">Post</button>`, 'xl');
  };
  F.act.logSave = () => F.run('log', t => {
    const date = F.val('pl_d'), rows = F.G.pl.rows.filter(r => r.emp || r.pairs);
    if (!rows.length) throw new Error('Enter at least one line');
    rows.forEach(r => {
      if (!r.emp || !r.job || !r.item || !r.op || !(r.pairs > 0)) throw new Error('Every line needs worker, job, article, operation and pairs');
      const rate = F.opRate(r.op, r.item), amount = Math.round(rate * r.pairs); if (!amount) throw new Error('Operation has no rate');
      const id = F.uid(), no = t.no('PL'), src = { t: 'piece', id, no };
      const je = t.post({ date, narr: 'Piece work ' + no + ' — ' + F.ename(r.emp) + ' · ' + (F.get('mst_operations', r.op) || {}).name + ' ' + r.pairs + ' prs · ' + F.jno(r.job), src, lines: [{ a: '5110', dr: amount, e: r.emp }, { a: '2210', cr: amount, e: r.emp }] });
      F.txAllocate(t, je, [{ job: r.job, w: 1 }]);
      t.put('prd_logs', { id, no, date, emp: r.emp, job: r.job, item: r.item, op: r.op, pairs: r.pairs, rate, amount, je: je.id, run: '', status: 'posted' });
    });
    t.audit('post', 'prd_logs', date, rows.length + ' lines');
  }, 'Production posted').then(ok => { if (ok) { F.close(); F.render(); } });
  F.act.logCancel = id => { if (!F.ask('Cancel this production line?')) return; F.run('logc', t => { const l = F.get('prd_logs', id); if (l.run) throw new Error('Already paid in a payroll run'); if (l.je) t.voidJe(l.je); t.put('prd_logs', Object.assign(F.clone(l), { status: 'cancelled' })); }, 'Cancelled').then(() => F.render()); };

  /* ======================= JOB COST ALLOCATION ======================= */
  F.route('alloc', {
    title: 'Job Cost Allocation', render() {
      const s = F.st('alloc', { tab: 'pool' }); const per = F.period('alloc');
      let h = F.head('Job cost allocation', '', 'Factory costs post to their own accounts like any accounting system. Here you tag them to jobs (100% of each cost, no double counting). Tagging charges the job\'s WIP: Dr 1310 / Cr 5291.')
        + F.tabs('alloc', [['pool', 'Waiting for allocation'], ['done', 'Allocations'], ['jobs', 'By job']], s.tab) + per;
      if (s.tab === 'pool') {
        const un = F.unallocated(s.from, s.to);
        h += `<div class="kpis">${F.kpi('Production costs not on any job', F.rs(F.sum(un, x => x.total - x.done)), un.length + ' entries', un.length ? 'warn' : 'ok')}${F.kpi('Open jobs', F.openJobs().length)}</div>`
          + (un.length ? `<div class="pbar"><button class="btn p edit" data-act="allocBulk">Allocate ticked entries…</button></div>` : '')
          + F.table([['', x => `<input type="checkbox" class="alc" value="${x.je.id}">`], ['Date', x => F.fd(x.je.date)], ['Entry', x => x.je.no + ' · ' + F.esc((x.je.src && x.je.src.no) || '')], ['Details', x => F.esc(x.je.narr)], ['Heads', x => Object.keys(x.base).map(a => a + ' ' + F.esc((F.acct(a) || {}).name || '')).join(', ')], ['Amount', x => F.m(x.total), 'r', rs => F.m(F.sum(rs, x => x.total))], ['', x => `<button class="btn sm edit" data-act="allocOne" data-id="${x.je.id}">Allocate</button>`]], un, { empty: 'Every production cost in this period is allocated to jobs. ✓' });
      } else if (s.tab === 'done') {
        const al = F.live('prd_alloc').filter(a => a.date >= s.from && a.date <= s.to).sort((a, b) => b.date.localeCompare(a.date));
        h += F.table([['Date', a => F.fd(a.date)], ['Source', a => F.esc(a.srcNo)], ['Details', a => F.esc((a.srcNarr || '').slice(0, 70))], ['Job', a => F.esc(F.jno(a.job))], ['Head', a => a.head], ['Type', a => a.cat], ['Amount', a => F.m(a.amount), 'r', rs => F.m(F.sum(rs, a => a.amount))], ['', a => (F.job(a.job) || {}).status === 'open' && !String(a.srcNo).startsWith('PL') ? `<button class="btn sm edit" data-act="allocOne" data-id="${a.srcJe}">Change</button>` : '']], al, { empty: 'No allocations in this period.' });
      } else {
        const js = F.rows('prd_jobs').filter(j => j.status !== 'cancelled').sort((a, b) => String(b.no || '').localeCompare(String(a.no || '')));
        h += F.table([['Job', j => `<a href="#" data-act="jobView" data-id="${j.id}">${j.no}</a> ${F.esc(j.title || '')}`], ['Status', j => F.stBadge(j.status)], ['Materials', j => F.m(F.jobCost(j.id).Material), 'r'], ['Labour', j => F.m(F.jobCost(j.id).Labour), 'r'], ['Overheads', j => F.m(F.jobCost(j.id).Overhead), 'r'], ['Total', j => F.m(F.jobCost(j.id).charged), 'r'], ['Pairs', j => j.pairs, 'r'], ['Per pair (plan)', j => j.pairs ? F.m(Math.round(F.jobCost(j.id).charged / j.pairs)) : '', 'r']], js, { empty: 'No jobs.' });
      }
      return h;
    }
  });
  F.act.allocOne = jeId => {
    const je = F.get('acc_journal', jeId), b = F.allocBase(je), tot = F.sum(Object.values(b)), cur = F.allocsOf(jeId);
    F.S._allocJes = [jeId];
    F.modal('Allocate ' + je.no, `<p><b>${F.esc(je.narr)}</b> · ${F.fd(je.date)}</p><table><tr><th>Expense head</th><th class="r">Amount</th></tr>${Object.keys(b).map(a => `<tr><td>${a} ${F.esc((F.acct(a) || {}).name)}</td><td class="r">${F.m(b[a])}</td></tr>`).join('')}<tr class="sub"><td>To allocate (100%)</td><td class="r">${F.m(tot)}</td></tr></table>${cur.length ? `<p class="note w">Currently allocated: ${cur.map(a => F.jno(a.job) + ' ' + F.m(a.amount)).join(', ')}. Saving replaces it.</p>` : ''}` + F.allocUI('al', { mode: 'one' }),
      (cur.length ? `<button class="btn d" data-act="allocClear" data-id="${jeId}">Remove allocation</button>` : '') + `<button class="btn" data-act="close">Cancel</button><button class="btn p" data-act="allocGo">Allocate</button>`, 'md');
  };
  F.act.allocBulk = () => { const ids = F.$$('.alc:checked').map(x => x.value); if (!ids.length) return F.toast('Tick entries first', 'err'); F.S._allocJes = ids; F.modal('Allocate ' + ids.length + ' entries', `<p class="muted">Each entry is split over the jobs the same way.</p>` + F.allocUI('al', { mode: 'pairs' }), `<button class="btn" data-act="close">Cancel</button><button class="btn p" data-act="allocGo">Allocate</button>`, 'md'); F.on.allocMode(F.$('al_mode')); };
  F.act.allocGo = () => F.run('alloc', t => { const sh = F.readAlloc('al', null); if (!sh) throw new Error('Choose how to allocate'); if (F.val('al_mode') === 'amt' && F.S._allocJes.length > 1) throw new Error('Split by amount works for one entry at a time'); F.S._allocJes.forEach(id => { const je = F.get('acc_journal', id); if (F.val('al_mode') === 'amt') { const tot = F.sum(Object.values(F.allocBase(je))); if (F.sum(sh, s => s.w) !== tot) throw new Error('Amounts must total ' + F.m(tot)); } F.txAllocate(t, je, sh); }); t.audit('allocate', 'prd_alloc', F.S._allocJes.length + ' entries'); }, 'Allocated').then(ok => { if (ok) { F.close(); F.render(); } });
  F.act.allocClear = jeId => F.run('allocx', t => { F.allocsOf(jeId).forEach(a => t.voidAlloc(a)); }, 'Allocation removed').then(ok => { if (ok) { F.close(); F.render(); } });

  /* ======================= QUALITY CONTROL ======================= */
  F.route('qc', {
    title: 'Quality Control', render() {
      const list = F.rows('prd_qc').sort((a, b) => b.date.localeCompare(a.date)), chk = F.sum(list, q => q.checked), rej = F.sum(list, q => q.rejected);
      const def = F.by(list.filter(q => q.defect), q => q.defect);
      return F.head('Quality control', `<button class="btn p" data-act="qcNew">+ Inspection</button>`, 'Information only — no postings. Rejected pairs that are scrapped should be written off with a stock adjustment.')
        + `<div class="kpis">${F.kpi('Pairs checked', chk)}${F.kpi('Rejected', rej, F.pct(rej, chk), rej / Math.max(chk, 1) > .05 ? 'warn' : '')}${F.kpi('Top defect', Object.keys(def).sort((a, b) => F.sum(def[b], q => q.rejected) - F.sum(def[a], q => q.rejected))[0] || '—')}</div>`
        + F.table([['Date', q => F.fd(q.date)], ['Job', q => F.esc(F.jno(q.job))], ['Stage', q => F.esc(q.stage)], ['Checked', q => q.checked, 'r'], ['Rejected', q => q.rejected, 'r'], ['Rate', q => F.pct(q.rejected, q.checked), 'r'], ['Defect', q => F.esc(q.defect || '')], ['Note', q => F.esc(q.note || '')]], list, { empty: 'No inspections.' });
    }
  });
  F.act.qcNew = () => F.modal('Inspection', `<div class="row3">${F.fld('Date', F.inp('qc_d', today(), { type: 'date' }))}${F.fld('Job', F.combo('qc_j', F.jobItems(true), ''))}${F.fld('Stage', F.sel('qc_s', ['Cutting', 'Stitching', 'Pasting', 'Finishing', 'Packing', 'Final'], 'Final'))}</div><div class="row3">${F.fld('Pairs checked', F.inp('qc_c', '', { type: 'number' }))}${F.fld('Pairs rejected', F.inp('qc_r', '', { type: 'number' }))}${F.fld('Main defect', F.inp('qc_df', ''))}</div>${F.fld('Note', F.inp('qc_n', ''))}`, `<button class="btn" data-act="close">Cancel</button><button class="btn p" data-act="qcSave">Save</button>`, 'md');
  F.act.qcSave = () => F.run('qc', t => { const c = parseInt(F.val('qc_c')) || 0, r = parseInt(F.val('qc_r')) || 0; if (!c || r > c) throw new Error('Check the numbers'); t.put('prd_qc', { date: F.val('qc_d'), job: F.val('qc_j'), stage: F.val('qc_s'), checked: c, rejected: r, defect: F.val('qc_df'), note: F.val('qc_n') }); }).then(ok => { if (ok) { F.close(); F.render(); } });
})(window.F);
