/* ============================================================================
   PIECE RATES BY CATEGORY + DAILY PRODUCTION WITH AUTOMATIC FINISHED GOODS
   ---------------------------------------------------------------------------
   Rate matrix: operation × finished-good category (Flat, PU …) with a
   default rate, article overrides, and EFFECTIVE DATES (a rate change from
   1 Jan never changes work done before 1 Jan). Rate used for a line =
     article override → category rate → default rate, as on the work date.
   Daily production: worker × job × article/colour × operation × pairs.
   On saving, pairs that have completed every operation of their routing are
   moved into finished-goods stock automatically (whole packs, at the job's
   cost per pair). A full summary by category / article / colour is shown
   before anything is posted.
   ============================================================================ */
(F => {
  const today = F.today, ops = () => F.rows('mst_operations').sort((a, b) => (a.seq || 0) - (b.seq || 0));
  const cats = () => [...new Set((F.setting('fgCats') || []).concat(F.rows('mst_items').filter(i => i.cat === F.FG).map(i => i.sub || 'Other')))];
  const arts = c => F.rows('mst_items').filter(i => i.cat === F.FG && i.active !== false && (!c || (i.sub || 'Other') === c)).sort((a, b) => String(a.code).localeCompare(String(b.code)));

  /* ---------------- daily production ---------------- */
  const fgSku = () => F.skuItems(i => i.cat === F.FG);
  const rateCell = (r, date) => { if (!r.op || !r.sku) return ''; if (r.tb && F.topIsMain(r.op)) return F.topRateCell(r, date); if (F.wageWorker(r.emp) && (r.pay === '' || r.pay == null)) return '<b class="good">daily wage</b><br><small class="muted">no piece pay</small>'; const tr = F.topPayRate(r.emp, r.op); if (tr) return `${F.m(tr)}<br><small class="muted">his last TOP rate</small>`; const x = F.opRateInfo(r.op, r.sku.split('|')[0], date); return `${F.m(x.rate)}<br><small class="muted">${x.src === 'article' ? 'article rate' : x.src === 'default' ? 'default' : F.esc(x.src) + ' rate'}</small>`; };
  /* standard pay of a line = rate × pairs; the pay actually given can be changed per line */
  const stdOf = r => r && r.tb && F.topIsMain(r.op) ? F.topOwnStd(r, F.val('pl_d')) : r && r.op && r.sku && r.pairs ? Math.round((F.topPayRate(r.emp, r.op) || F.opRate(r.op, r.sku.split('|')[0], F.val('pl_d'))) * r.pairs) : 0;
  const payOf = r => (r.pay === '' || r.pay == null) ? (F.wageWorker(r.emp) ? 0 : stdOf(r)) : Math.max(0, r.pay);
  F.act.logNew = () => {
    if (!ops().length) return F.toast('Add operations and piece rates first (Production → Operations & Piece Rates)', 'err');
    F.modal('Daily production', `<div class="row3">${F.fld('Date', F.inp('pl_d', today(), { type: 'date', on: 'plD' }))}${F.fld('Fill from a job (optional)', F.combo('pl_job', F.jobItems(), '', { on: 'plJob', ph: 'Choose job to load its articles' }))}<label class="sm" style="align-self:center"><input type="checkbox" id="pl_auto" ${F.setting('autoRelease') !== false ? 'checked' : ''}> Move finished pairs to finished-goods stock automatically</label></div>`
      + F.grid('pl', [{ k: 'emp', h: 'Worker', t: 'emp', items: F.empItems, w: '18%' }, { k: 'job', h: 'Job', t: 'job', items: () => F.jobItems(), w: '15%' }, { k: 'sku', h: 'Article / colour', t: 'sku', items: r => { const all = fgSku(), j = r && r.job && F.job(r.job); if (!j) return all; return F.topTagSkus(j.id, all.filter(s => F.inJob(j.id, s.v))); }, w: '18%' }, { k: 'op', h: 'Operation (article process)', t: 'combo', items: r => F.topTagOps(r), w: '15%', ph: 'Choose article first' }, { k: 'tb', h: F.topExtra() ? 'TOP made by <small>(empty = daily workers)</small>' : 'TOP made by <small>(only if another worker)</small>', t: 'emp', items: r => F.topWorkers(r), w: '13%', ph: F.topExtra() ? 'daily workers' : 'same worker' }, { k: 'pairs', h: 'Pairs', t: 'num' }, { k: 'rate', h: 'Rate', t: 'calc', f: r => rateCell(r, F.val('pl_d')) }, { k: 'pay', h: 'Pay (change if needed)', t: 'money', blank: true, php: r => F.wageWorker(r.emp) ? '0' : stdOf(r) ? F.dc(stdOf(r)) : '' }], [], {
        change: (r, k) => { if (k === 'job' && r.job && r.sku && !F.inJob(r.job, r.sku)) { r.sku = ''; r.op = ''; return true; } if (k === 'job' && r.job && !r.sku) { const j = F.job(r.job); if (j && j.lines.length) { r.sku = j.lines[0].item + '|' + (j.lines[0].variant || ''); return true; } } if (k === 'sku') { if (r.op && !F.routingOf(r.sku.split('|')[0], F.val('pl_d')).includes(r.op)) r.op = ''; if (r.sku && !r.op) r.op = F.topNextOp(r, F.val('pl_d')); return true; } if (k === 'emp') { if (r.sku && !r.op) r.op = F.topNextOp(r, F.val('pl_d')); return true; } if (k === 'op') { if (!F.topIsMain(r.op)) r.tb = ''; return true; } if (k === 'tb') return true; },
        foot: rs => { const ok = rs.filter(r => r.op && r.sku && r.pairs); return `<div class="totbox"><div><span>Lines</span><b>${ok.length}</b></div><div><span>Pair-operations</span><b>${F.sum(ok, r => r.pairs)}</b></div><div class="t"><span>Piece wages</span><b>${F.m(F.sum(ok, r => payOf(r) + (r.tb && F.topIsMain(r.op) ? F.topMakerPay(r, F.val('pl_d')) : 0)))}</b></div>${ok.some(r => r.pay !== '' && r.pay != null && r.pay !== stdOf(r)) ? `<div><span>Changed pay</span><b>${ok.filter(r => r.pay !== '' && r.pay != null && r.pay !== stdOf(r)).length} line(s)</b></div>` : ''}</div>`; }
      }) + `<div class="pa" style="margin:6px 0"><button class="btn sm" data-act="plCopy">↻ Copy lines from the last production day</button></div>` + '<p class="muted sm"><b>Pay</b> is filled from the piece rate (grey). Type another amount to change it for that line — more for a special worker, The work always counts for finished pairs. <b>Daily and monthly workers</b> get no piece pay by itself (their wage covers it). ' + (F.topExtra() ? '<b>TOP made by:</b> leave it empty when the daily workers made the tops. Choose the name when a piece worker made them, or the finisher himself if he made both: the finisher keeps his full rate and the top is paid extra.' : '<b>TOP made by:</b> choose "complete" for the worker who finished the pair and name here who made the top — he is then paid only for the rest.') + ' To enter tops alone, choose the worker and the operation <b>TOP</b>. Tip: choose a job above to load one line per article / colour. Repeat a line for each worker and operation. You will see a full summary before anything is saved.</p>',
      `<button class="btn" data-act="close">Cancel</button><button class="btn p" data-act="logSave">Review & post</button>`, 'xl');
  };
  F.on.plD = () => F.gridRedraw('pl');
  /* same workers usually do the same work every day: load the last day's lines (pairs left blank) */
  F.act.plCopy = () => { const d = F.val('pl_d'), ls = F.live('prd_logs').filter(l => l.date < d); if (!ls.length) return F.toast('No earlier production to copy', 'err'); const last = ls.map(l => l.date).sort().pop(), src = ls.filter(l => l.date === last && F.job(l.job) && F.job(l.job).status === 'open'); if (!src.length) return F.toast('The jobs of ' + F.fd(last) + ' are closed', 'err'); const keep = F.G.pl.rows.filter(r => r.emp || r.sku); F.G.pl.rows = keep.concat(src.map(l => ({ emp: l.emp, job: l.job, sku: l.item + '|' + (l.variant || ''), op: l.op }))); F.gridRedraw('pl'); F.toast(src.length + ' lines from ' + F.fd(last) + ' — type today\'s pairs'); };
  F.on.plJob = t => { const j = F.job(t.dataset.value); if (!j) return; const keep = F.G.pl.rows.filter(r => r.emp || r.sku); F.G.pl.rows = keep.concat(j.lines.map(l => ({ job: j.id, sku: l.item + '|' + (l.variant || '') }))); F.gridRedraw('pl'); };
  F.act.logSave = () => F.run('log', t => {
    const date = F.val('pl_d'), auto = F.chk('pl_auto'), rows = F.plRows().filter(r => r.pairs); /* lines left without pairs (e.g. copied from yesterday) are skipped */
    if (!rows.length) throw new Error('Enter at least one line');
    const logs = [];
    rows.forEach(r => {
      if (!r.emp || !r.job || !r.sku || !r.op || !(r.pairs > 0)) throw new Error('Every line needs worker, job, article / colour, operation and pairs');
      const [item, variant] = r.sku.split('|'), j = F.job(r.job);
      if (!j.lines.some(l => l.item === item)) throw new Error(F.skuLabel(item, variant) + ' is not in job ' + j.no);
      if (!F.routingOf(item, date).includes(r.op)) throw new Error((F.get('mst_operations', r.op) || {}).name + ' is not part of the process of ' + (F.item(item) || {}).code + '. Link it to the category or add it as extra work (Operations & Processes).');
      const tr = F.topPayRate(r.emp, r.op), info = tr ? { rate: tr, src: 'his TOP rate' } : F.opRateInfo(r.op, item, date), std = Math.round(info.rate * r.pairs), changed = !(r.pay === '' || r.pay == null), byWage = !changed && F.wageWorker(r.emp), amount = changed ? Math.max(0, Math.round(r.pay)) : byWage ? 0 : std;
      if (!changed && !byWage && !std) throw new Error('No piece rate for ' + (F.get('mst_operations', r.op) || {}).name + ' on ' + (F.item(item) || {}).code + ' — set the rate, or type the pay for this line (0 for a salaried worker)');
      const id = r.lid || F.uid(), no = t.no('PL'), src = { t: 'piece', id, no };
      /* pay 0 = the work is counted (finished pairs) but no piece wage is booked */
      const je = amount ? t.post({ date, narr: 'Piece work ' + no + ' — ' + F.ename(r.emp) + ' · ' + (F.get('mst_operations', r.op) || {}).name + ' ' + r.pairs + ' prs ' + (F.item(item) || {}).code + ' · ' + j.no + (amount !== std ? ' · pay changed ' + F.m(std) + ' → ' + F.m(amount) : ''), src, lines: [{ a: '5110', dr: amount, e: r.emp }, { a: '2210', cr: amount, e: r.emp }] }) : null;
      if (je) F.txAllocate(t, je, [{ job: r.job, art: F.key(item, variant), w: 1 }]);
      const lg = { id, no, date, emp: r.emp, job: r.job, item, variant, op: r.op, pairs: r.pairs, rate: info.rate, rateSrc: info.src, amount, std, payChanged: !byWage && amount !== std, je: je ? je.id : '', run: '', status: 'posted' }; if (byWage) lg.byWage = true; if (r.forLog) lg.forLog = r.forLog; if (r.forDone) lg.forDone = true; if (r.forNew) lg.forNew = true;
      t.put('prd_logs', lg); logs.push(lg);
    });
    /* ---- summary by category / article / colour ---- */
    const byCat = F.by(logs, l => (F.item(l.item) || {}).sub || 'Other'), opsAll = ops();
    let sum = `<h3>Daily production summary — ${F.fd(date)}</h3><table><tr><th>Category</th><th>Article / colour</th>${opsAll.map(o => `<th class="r">${F.esc(o.name)}</th>`).join('')}<th class="r">Wages</th></tr>`;
    Object.keys(byCat).sort().forEach(c => { const bs = F.by(byCat[c], l => F.key(l.item, l.variant)); Object.keys(bs).forEach((k, i) => { sum += `<tr><td>${i ? '' : '<b>' + F.esc(c) + '</b>'}</td><td>${F.esc(F.skuLabel(...k.split('|')))}</td>${opsAll.map(o => `<td class="r">${F.sum(bs[k].filter(l => l.op === o.id), l => l.pairs) || ''}</td>`).join('')}<td class="r">${F.m(F.sum(bs[k], l => l.amount))}</td></tr>`; }); sum += `<tr class="sub"><td colspan="${2 + opsAll.length}">${F.esc(c)} total</td><td class="r">${F.m(F.sum(byCat[c], l => l.amount))}</td></tr>`; });
    sum += `<tr class="grp"><td colspan="${2 + opsAll.length}">All categories — ${F.sum(logs, l => l.pairs)} pair-operations by ${new Set(logs.map(l => l.emp)).size} workers</td><td class="r">${F.m(F.sum(logs, l => l.amount))}</td></tr></table>`;
    const ch = logs.filter(l => l.payChanged); if (ch.length) sum += `<h3>Pay changed on ${ch.length} line(s)</h3><table><tr><th>Worker</th><th>Article / colour</th><th>Operation</th><th class="r">Pairs</th><th class="r">Normal pay</th><th class="r">Pay given</th><th class="r">Difference</th></tr>${ch.map(l => `<tr><td>${F.esc(F.ename(l.emp))}</td><td>${F.esc(F.skuLabel(l.item, l.variant))}</td><td>${F.esc((F.get('mst_operations', l.op) || {}).name || '')}</td><td class="r">${l.pairs}</td><td class="r">${F.m(l.std)}</td><td class="r"><b>${F.m(l.amount)}</b>${l.amount ? '' : ' <small>(counted only)</small>'}</td><td class="r">${F.m(l.amount - l.std)}</td></tr>`).join('')}</table>`;
    t.note(sum);
    /* ---- automatic finished goods ---- */
    const fin = [];
    const keys = [...new Set(logs.map(l => l.job + '|' + l.item + '|' + l.variant))];
    keys.forEach(k => {
      const [jid, item, variant] = k.split('|'), j = F.job(jid), it = F.item(item) || {}, pack = it.pack || 1;
      const finished = F.jobFinishedPairs(j, item, variant, logs), released = F.sum(F.live('prd_releases').filter(r => r.job === jid), r => F.sum(r.lines.filter(x => x.item === item && (x.variant || '') === (variant || '')), x => x.pairs));
      const ready = Math.max(0, finished - released), packs = Math.floor(ready / pack);
      fin.push({ j, item, variant, it, finished, released, ready, packs, pairs: packs * pack, left: ready - packs * pack });
    });
    if (auto) {
      const relLines = F.by(fin.filter(f => f.packs > 0), f => f.j.id);
      Object.keys(relLines).forEach(jid => { const j = F.job(jid); try { const ls = relLines[jid].map(f => ({ item: f.item, variant: f.variant, packs: f.packs, pairs: f.pairs })), r = F.txRelease(t, j, date, ls, true); relLines[jid].forEach((f, i) => { f.value = ls[i].value; f.rel = r.no; }); } catch (e) { relLines[jid].forEach(f => { f.err = e.message; }); t.warn('⚠ ' + j.no + ': finished pairs were NOT moved to stock — ' + e.message); } });
    }
    const fc = F.by(fin, f => f.it.sub || 'Other');
    const prog = `<h3>Process progress after today</h3><table><tr><th>Article / colour</th><th>Job</th><th>Process (pairs done / planned)</th><th class="r">Finished</th></tr>${fin.map(f => { const planned = F.sum(f.j.lines.filter(l => l.item === f.item && (l.variant || '') === (f.variant || '')), l => l.packs) * (f.it.pack || 1), m = F.jobOpPairs(f.j.id, f.item, f.variant, logs); return `<tr><td>${F.esc(F.skuLabel(f.item, f.variant))}</td><td>${F.esc(f.j.no)}</td><td>${(() => { const P = F.procParts ? F.procParts(f.item, date) : null; return F.processOf(f.item, date).map(x => { const own = m[x.op] || 0, cov = P ? P.combo.filter(c => c !== x.op && P.cov(c).includes(x.op)) : [], viaW = F.sum(cov, c => m[c] || 0), d = own + viaW; return `<span class="pchip ${d >= planned ? 'ar' : ''}">${F.esc((F.get('mst_operations', x.op) || {}).name)} ${d}/${planned}${viaW ? ` <small>(${viaW} whole)</small>` : ''}</span>`; }).join(' → '); })()}</td><td class="r"><b>${f.finished}</b></td></tr>`; }).join('')}</table>`;
    t.note(prog);
    let fh = `<h3>${auto ? 'Finished goods going into inventory' : 'Finished pairs (automatic stock entry is OFF)'}</h3><table><tr><th>Category</th><th>Article / colour</th><th>Job</th><th class="r">Finished (all ops)</th><th class="r">Already in stock</th><th class="r">Packs now</th><th class="r">Pairs now</th><th class="r">Left (not a full pack)</th><th class="r">Value</th></tr>`;
    Object.keys(fc).sort().forEach(c => { fc[c].forEach((f, i) => { fh += `<tr><td>${i ? '' : '<b>' + F.esc(c) + '</b>'}</td><td>${F.esc(F.skuLabel(f.item, f.variant))}</td><td>${F.esc(f.j.no)}</td><td class="r">${f.finished}</td><td class="r">${f.released}</td><td class="r"><b>${auto && !f.err ? f.packs : 0}</b></td><td class="r"><b>${auto && !f.err ? f.pairs : 0}</b></td><td class="r">${auto && !f.err ? f.left : f.ready}</td><td class="r">${f.value ? F.m(f.value) : ''}</td></tr>`; }); const ok = fc[c].filter(f => auto && !f.err); fh += `<tr class="sub"><td colspan="5">${F.esc(c)} total</td><td class="r">${F.sum(ok, f => f.packs)}</td><td class="r">${F.sum(ok, f => f.pairs)}</td><td></td><td class="r">${F.m(F.sum(ok, f => f.value || 0))}</td></tr>`; });
    const tot = fin.filter(f => auto && !f.err);
    fh += `<tr class="grp"><td colspan="5">Total into finished-goods stock</td><td class="r">${F.sum(tot, f => f.packs)} packs</td><td class="r">${F.sum(tot, f => f.pairs)} pairs</td><td></td><td class="r">${F.m(F.sum(tot, f => f.value || 0))}</td></tr></table><p class="muted sm">A pair is finished when every operation of its article process is done (Operations & Processes). Only whole packs enter stock; the remaining pairs wait for the next entry. Value = the job's work in progress ÷ pairs not yet released (provisional until the job is completed).</p>`;
    t.note(fh);
    t.audit('post', 'prd_logs', date, logs.length + ' lines');
    F.S._lastFin = tot;
  }, 'Daily production posted').then(ok => { if (ok) { F.close(); F.render(); if (F.S._lastFin && F.S._lastFin.some(f => f.packs) && F.ask('Finished goods went into stock. Print article labels for them?')) F.printLabels(F.S._lastFin.filter(f => f.packs).map(f => [F.key(f.item, f.variant), f.packs])); } });

  /* daily production list: show colour and auto releases */
  const pr = F.routes.prodlog.render;
  F.routes.prodlog.render = () => pr().replace("Worker × job × article × operation × pairs. The wage is accrued at once (Dr 5110 / Cr 2210 to the worker) and charged to the job. It is paid in the next payroll run.", "Worker × job × article/colour × operation × pairs, paid at the category / article rate of that date. Wages accrue at once (Dr 5110 / Cr 2210) and are charged to the job; pairs that finish all operations go into finished-goods stock automatically.");
})(window.F);
