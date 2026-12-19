/* ============================================================================
   🧾 JOB INVOICE STUDIO (v3.29) — invoice a job's finished pairs with margins
   For every article / colour of the job:
     ready to invoice = packs already in finished-goods stock from this job
                        + whole packs finished in the job (released for you on Create)
     cost now         = the colour's cost in the job today
     expected final   = the article's expected final cost per pair (labour and BOM
                        materials still to come) + the daily fixed costs of the days
                        still needed (you can change the days)
     margin           = price − expected final, per pack and %, against a target per article
   Totals: sales, expected cost, margin and the AVERAGE MARGIN of the invoice, per article.
   "Create invoice" releases the finished packs that are not in stock yet (at job cost,
   dated the invoice date) and opens the normal invoice, filled — the books are posted by
   the normal invoice, nothing else. Cost and margin are screen-only, never printed.
   ============================================================================ */
(F => {
  const esc = s => F.esc(s), m = v => F.m(Math.round(v || 0)), today = F.today;
  const lbl = (item, variant) => { const v = F.variant(variant); return v && v.color ? v.color : 'no colour'; };
  const priceOf = (j, item, variant) => { const q = j.quote && F.get('sal_quotes', j.quote), ql = q && (q.lines || []).find(l => l.item === item && (l.variant || '') === (variant || '')); return ql ? ql.price : (F.priceFor ? F.priceFor(j.party, item) : (F.item(item) || {}).price || 0); };
  const defTarget = it => it.targetMargin != null ? it.targetMargin : (F.setting('targetMargin') != null ? F.setting('targetMargin') : 25);
  const flag = (pct, tgt) => pct == null ? ['', '—'] : pct < 0 ? ['bad', '🔴'] : pct < tgt ? ['warn', '🟡'] : ['good', '🟢'];

  /* days still needed: from the job's pace so far (pairs finished per production day) */
  const paceDays = (jid, fl) => { const logs = F.live('prd_logs').filter(l => l.job === jid), days = new Set(logs.map(l => l.date)).size, fin = F.sum(fl, x => x.finished || 0), left = F.sum(fl, x => x.toMake || 0);
    if (!left) return 0; if (!days || !fin) return 5; return Math.max(1, Math.ceil(left / (fin / days))); };
  /* the job's share of a day's fixed costs now (same rule as the daily charge) */
  const fixedPerPair = (j, days) => { if (!days || !F.dailyFixedRate) return 0; const d = today(), js = F.rows('prd_jobs').filter(x => x.status === 'open' && x.date <= d); if (!js.length) return 0;
    const A = F.absorbWeights ? F.absorbWeights(d, js) : { w: js.map(x => x.pairs || 1) }, i = js.findIndex(x => x.id === j.id), sw = F.sum(A.w) || 1; if (i < 0) return 0;
    return F.dailyFixedRate(d.slice(0, 7)) * days * (A.w[i] / sw) / Math.max(1, j.pairs || 1); };

  const build = (jid, keep) => { const j = F.job(jid), fl = F.jobFlow(jid), G = F.jobArticleGroups(jid), S = F.jobStock(jid), K = keep || {};
    const days = K.days != null ? K.days : paceDays(jid, fl), fpp = fixedPerPair(j, days);
    const rows = S.rows.map(x => { const g = G.find(r => r.item === x.item) || {}, c = (g.colours || []).find(y => y.key === x.key) || {}, pk = x.pk || 1, stockPk = Math.floor(x.inStock / pk), jobPk = x.inJobPacks || 0, old = (K.rows || []).find(r => r.key === x.key);
      return { key: x.key, item: x.item, variant: x.variant, it: x.it, pk, stockPk, jobPk, avail: stockPk + jobPk, now: (F.jobRelPair ? F.jobRelPair(jid, x.key) : 0) || c.wipPair || c.perPair || g.perPair || 0, est: (g.est || 0) + fpp, st: c.st,
        qty: old ? Math.min(old.qty, stockPk + jobPk) : stockPk + jobPk, price: old ? old.price : priceOf(j, x.item, x.variant) }; });
    const targets = Object.assign({}, ...[...new Set(rows.map(r => r.item))].map(i => ({ [i]: (K.targets || {})[i] != null ? K.targets[i] : defTarget(F.item(i) || {}) })));
    return { jid, j, rows, targets, days, fpp, date: K.date || (j.date > today() ? j.date : today()) }; };
  const calc = S => { const L = S.rows.map(r => { const cost = r.est * r.pk, mg = r.price ? r.price - cost : null; return { r, cost, mg, pct: r.price ? (mg / r.price) * 100 : null, sale: r.qty * (r.price || 0), costT: r.qty * cost }; });
    /* margins are worked out ONLY on lines that have a price — a line without a price is listed apart, never counted as a loss */
    const on = L.filter(x => x.r.qty > 0), pr = on.filter(x => x.r.price > 0), sale = F.sum(pr, x => x.sale), costT = F.sum(pr, x => x.costT), byA = {};
    on.forEach(x => { const a = byA[x.r.item] || (byA[x.r.item] = { item: x.r.item, sale: 0, cost: 0, packs: 0, pairs: 0, noPrice: 0 }); a.packs += x.r.qty; a.pairs += x.r.qty * x.r.pk; if (x.r.price > 0) { a.sale += x.sale; a.cost += x.costT; } else a.noPrice++; });
    return { L, on, pr, sale, costT, costAll: F.sum(on, x => x.costT), mg: sale - costT, pct: sale ? (sale - costT) / sale * 100 : 0, packs: F.sum(on, x => x.r.qty), pairs: F.sum(on, x => x.r.qty * x.r.pk), pricedPairs: F.sum(pr, x => x.r.qty * x.r.pk),
      noPrice: on.filter(x => !x.r.price).length, loss: pr.filter(x => x.mg < 0).length, byA: Object.values(byA), fromJob: F.sum(on, x => Math.max(0, x.r.qty - x.r.stockPk)) }; };

  F.route('jobinvoice', {
    title: 'Invoice job pairs', render() {
      const st = F.st('jobinvoice'), jid = st.id || (F.S._jis && F.S._jis.jid); const j = jid && F.job(jid);
      if (!j) return F.head('🧾 Invoice job pairs', '', 'Choose a job.') + F.table([['Job', x => `<a href="#" data-act="jisOpen" data-id="${x.id}"><b>${esc(x.no)}</b></a>`], ['Customer', x => esc(F.pname(x.party) || '—')], ['Finished in job', x => F.sum(F.jobFlow(x.id), r => r.inJob) + ' prs', 'r'], ['', x => `<button class="btn sm p" data-act="jisOpen" data-id="${x.id}">Open</button>`]], F.rows('prd_jobs').filter(x => x.status !== 'cancelled').sort((a, b) => String(b.no).localeCompare(String(a.no))), { filter: false });
      const S = F.S._jis && F.S._jis.jid === jid ? F.S._jis : (F.S._jis = build(jid)), C = calc(S);
      const tgtAvg = C.sale ? F.sum(C.pr, x => x.sale * S.targets[x.r.item]) / C.sale : (Object.values(S.targets)[0] || 25), [cls] = C.sale ? flag(C.pct, tgtAvg) : [''];
      let h = `<div class="jis-head"><div><small class="muted">🧾 INVOICE FINISHED PAIRS</small><h2>${esc(j.no)} · ${esc(F.pname(j.party) || 'no customer')}</h2><span class="muted">${esc(j.title || '')} · started ${F.fd(j.date)} · ${j.status}</span></div>
        <div class="jis-ctl">${F.fld('Invoice date', `<input type="date" id="jis_d" value="${S.date}" data-on="jisD">`)}${j.status === 'open' ? F.fld('Days still needed', `<input type="number" id="jis_days" min="0" step="1" value="${S.days}" data-on="jisDays" style="width:90px">`) : ''}${F.fld('Target for all', `<input type="number" id="jis_tall" step="1" placeholder="%" style="width:80px" data-on="jisTall">`)}</div></div>`;
      if (!j.party) h += `<div class="note err">Set the customer of ${esc(j.no)} first (Job file → Edit).</div>`;
      const part = C.noPrice ? ' · on ' + C.pricedPairs + ' priced prs' : '';
      h += `<div class="kpis">${F.kpi('Pairs on this invoice', C.pairs + ' prs', C.packs + ' packs' + (C.fromJob ? ' · ' + C.fromJob + ' released on create' : ''))}${F.kpi('Invoice value', 'Rs ' + m(C.sale), C.noPrice ? '⚠ ' + C.noPrice + ' line(s) still without a price' : 'before discount / VAT', C.noPrice ? 'warn' : '')}${F.kpi('Expected cost', 'Rs ' + m(C.costT), C.noPrice ? 'of the priced lines (all lines ' + m(C.costAll) + ')' : 'at expected final cost')}${F.kpi('Margin', C.sale ? 'Rs ' + m(C.mg) : '—', C.sale ? (C.loss ? C.loss + ' line(s) below cost' : 'sales − expected cost') + part : 'enter prices to see it', C.sale ? (C.loss ? 'err' : cls === 'good' ? 'ok' : 'warn') : '')}${F.kpi('Average margin', C.sale ? C.pct.toFixed(1) + ' %' : '—', 'target ' + tgtAvg.toFixed(1) + ' %' + part, C.sale ? (cls === 'good' ? 'ok' : cls === 'bad' ? 'err' : 'warn') : '')}</div>`;
      h += `<div class="pbar"><button class="btn sm" data-act="jisAll">✔ All ready packs</button><button class="btn sm" data-act="jisNone">Clear quantities</button><button class="btn sm" data-act="jisSuggest">✨ Suggest prices from targets</button><button class="btn sm" data-act="jisPrices">↺ Price list prices</button><button class="btn sm edit" data-act="jisSaveT">💾 Save targets on the articles</button><span class="muted sm">Expected final includes ${S.days} day(s) of fixed costs ≈ ${m(S.fpp)} / pair</span></div>`;
      const groups = F.by(C.L, x => x.r.item);
      h += `<div class="card" style="padding:0;overflow:auto"><table class="tbl jis"><thead><tr><th>Article / colour</th><th class="r">Ready</th><th class="r" style="width:90px">Invoice packs</th><th class="r">Cost now / pair</th><th class="r">Expected final / pair</th><th class="r" style="width:120px">Price / pair</th><th class="r">Margin / pair</th><th class="r">Margin %</th><th class="r">Line total</th></tr></thead><tbody>`
        + Object.entries(groups).map(([item, L]) => { const it = F.item(item) || {}, tg = S.targets[item], a = C.byA.find(x => x.item === item), ap = a && a.sale ? (a.sale - a.cost) / a.sale * 100 : null, [ac, ad] = flag(ap, tg);
          return `<tr class="jis-art"><td colspan="3"><b>${esc(it.code || '')}</b> ${esc(it.name || '')} <small class="muted">${it.pack || 1} prs / pack</small></td><td colspan="2" class="r muted sm">target margin <input class="jis-t r" data-on="jisT" data-id="${item}" type="number" step="1" value="${tg}" style="width:60px"> %</td><td colspan="2" class="r ${ac}">${ap == null ? (a && a.noPrice ? '<span class="muted">enter prices</span>' : '') : ad + ' ' + ap.toFixed(1) + ' % on this invoice' + (a.noPrice ? ` <small class="muted">(${a.noPrice} colour(s) without price)</small>` : '')}</td><td></td><td class="r"><b>${a ? m(a.sale) : ''}</b></td></tr>`
            + L.map(x => { const r = x.r, i = S.rows.indexOf(r), [fc, fd] = flag(x.pct, tg);
              return `<tr class="${r.qty ? '' : 'jis-off'}"><td style="padding-left:22px">${fd} ${esc(lbl(r.item, r.variant))}${r.st ? ` <small class="muted">${esc(r.st.label || '')}</small>` : ''}</td>
                <td class="r">${r.avail} pk · ${r.avail * r.pk} prs<br><small class="muted">${r.stockPk ? r.stockPk + ' in stock' : ''}${r.stockPk && r.jobPk ? ' · ' : ''}${r.jobPk ? r.jobPk + ' in job' : ''}${!r.avail ? 'nothing ready' : ''}</small></td>
                <td class="r"><input class="jis-q r" type="number" min="0" max="${r.avail}" step="1" value="${r.qty}" data-on="jisQ" data-id="${i}" ${r.avail ? '' : 'disabled'} style="width:70px"><br><small class="muted">${r.qty * r.pk} prs</small></td>
                <td class="r">${F.m(Math.round(r.now))}</td><td class="r"><b>${F.m(Math.round(r.est))}</b><br><small class="muted">${m(x.cost)} / pack</small></td>
                <td class="r"><input class="jis-p r" type="number" min="0" step="0.01" value="${r.price ? F.dc(Math.round(r.price / r.pk)) : ''}" placeholder="per pair" data-on="jisP" data-id="${i}" style="width:105px">${r.price ? `<br><small class="muted">${m(r.price)} / pack of ${r.pk}</small>` : `<br><small class="muted">${r.pk} prs / pack</small>`}</td>
                <td class="r ${fc}">${x.mg == null ? '—' : F.m(Math.round(x.mg / r.pk))}</td><td class="r ${fc}"><b>${x.pct == null ? '—' : x.pct.toFixed(1) + ' %'}</b></td><td class="r">${r.qty && r.price ? m(x.sale) : (r.qty ? '<small class="warn">no price</small>' : '')}</td></tr>`; }).join(''); }).join('')
        + `</tbody><tfoot><tr><th>Total${C.noPrice ? ' <small class="muted">(priced lines)</small>' : ''}</th><th></th><th class="r">${C.packs} pk · ${C.pairs} prs</th><th></th><th class="r">${m(C.costT)}</th><th></th><th class="r">${C.sale ? m(C.mg) : '—'}</th><th class="r">${C.sale ? C.pct.toFixed(1) + ' %' : '—'}</th><th class="r">${m(C.sale)}</th></tr></tfoot></table></div>`;
      /* margin by article */
      const BA = C.byA.filter(a => a.sale > 0); if (BA.length) { const mx = Math.max(...BA.map(a => Math.abs(a.sale - a.cost)), 1);
        h += `<div class="card"><h3>📊 Margin by article on this invoice</h3>${BA.sort((a, b) => (b.sale - b.cost) / (b.sale || 1) - (a.sale - a.cost) / (a.sale || 1)).map(a => { const it = F.item(a.item) || {}, p = a.sale ? (a.sale - a.cost) / a.sale * 100 : 0, [c] = flag(p, S.targets[a.item]);
          return `<div class="jis-bar"><span><b>${esc(it.code || '')}</b> <small class="muted">${a.pairs} prs</small></span><div class="bar"><i class="${c}" style="width:${Math.max(2, Math.abs(a.sale - a.cost) / mx * 100)}%"></i></div><span class="r ${c}"><b>${p.toFixed(1)} %</b> · ${m(a.sale - a.cost)}</span></div>`; }).join('')}<p class="muted sm">Expected final = cost in the job so far + labour and BOM materials still to come + fixed costs of the days still needed. The invoice itself books the cost of the pairs at their release cost; at Complete job the difference goes to 5390, so the books end exact.</p></div>`; }
      h += `<div class="pa" style="position:sticky;bottom:0;background:var(--bg);padding:10px 0"><button class="btn" data-act="jisBack">← Job file</button>${C.noPrice ? `<span class="warn sm" style="align-self:center">⚠ ${C.noPrice} line(s) have packs but no price — enter a pair price, or set their packs to 0</span>` : ''}<button class="btn p edit" data-act="jisGo" ${!C.packs || !j.party || C.noPrice ? 'disabled' : ''}>🧾 Create invoice — ${C.pairs} prs (${C.packs} packs) · Rs ${m(C.sale)}${C.fromJob ? ' · releases ' + C.fromJob + ' packs first' : ''}</button></div>`;
      return h;
    }
  });
  const re = () => F.render();
  F.act.jisOpen = jid => { F.S._jis = build(jid); F.st('jobinvoice').id = jid; if (F.cur && F.cur() === 'jobinvoice') F.render(); else location.hash = '#/jobinvoice'; };
  F.act.jisBack = () => { const jid = F.S._jis && F.S._jis.jid; if (jid && F.act.jobView) F.act.jobView(jid); };
  F.on.jisQ = el => { const S = F.S._jis, r = S.rows[+el.dataset.id]; r.qty = Math.max(0, Math.min(r.avail, parseInt(el.value) || 0)); re(); };
  F.on.jisP = el => { const S = F.S._jis, r = S.rows[+el.dataset.id], v = parseFloat(el.value); r.price = el.value === '' || !(v >= 0) ? 0 : Math.round(v * 100) * r.pk; re(); };   /* typed per PAIR, kept per pack for the invoice */
  F.on.jisT = el => { F.S._jis.targets[el.dataset.id] = parseFloat(el.value) || 0; re(); };
  F.on.jisTall = el => { const v = parseFloat(el.value); if (isNaN(v)) return; Object.keys(F.S._jis.targets).forEach(k => F.S._jis.targets[k] = v); re(); };
  F.on.jisD = el => { F.S._jis.date = el.value || today(); };
  F.on.jisDays = el => { const S = F.S._jis; F.S._jis = build(S.jid, Object.assign({}, S, { days: Math.max(0, parseInt(el.value) || 0) })); re(); };
  F.act.jisAll = () => { F.S._jis.rows.forEach(r => r.qty = r.avail); re(); };
  F.act.jisNone = () => { F.S._jis.rows.forEach(r => r.qty = 0); re(); };
  F.act.jisPrices = () => { const S = F.S._jis; S.rows.forEach(r => r.price = priceOf(S.j, r.item, r.variant)); re(); };
  F.act.jisSuggest = () => { const S = F.S._jis; S.rows.forEach(r => { const t = S.targets[r.item] || 0; if (t < 100 && r.est > 0) r.price = Math.ceil(r.est / (1 - t / 100) / 100) * 100 * r.pk; }); F.toast('Pair prices set so each line makes its target margin (rounded up to the rupee per pair)', 'ok'); re(); };
  F.act.jisSaveT = () => { const S = F.S._jis; F.run('jist', t => { Object.entries(S.targets).forEach(([i, v]) => { const it = F.item(i); if (it && it.targetMargin !== v) t.put('mst_items', Object.assign(F.clone(it), { targetMargin: v })); }); t.audit('update', 'mst_items', Object.keys(S.targets).length + ' articles', 'target margins'); }, 'Target margins saved').then(() => re()); };
  F.act.jisGo = async () => { const S = F.S._jis, j = F.job(S.jid), C = calc(S); if (!j.party) return F.toast('Set the customer of the job first', 'err'); if (!C.packs) return F.toast('Enter the packs to invoice', 'err');
    if (C.noPrice) return F.toast(C.noPrice + ' line(s) have no price', 'err');
    if (C.loss && !F.ask(C.loss + ' line(s) are below the expected final cost. Create the invoice anyway?')) return;
    const date = (F.$('jis_d') && F.$('jis_d').value) || S.date, rel = C.on.map(x => ({ item: x.r.item, variant: x.r.variant, packs: Math.max(0, x.r.qty - x.r.stockPk), pairs: Math.max(0, x.r.qty - x.r.stockPk) * x.r.pk })).filter(l => l.packs > 0);
    if (rel.length) { const ok = await F.run('jisrel', t => { const r = F.txRelease(t, j, date, rel); t.note(`<p>Released ${r.pairs} pairs (${r.no}) to finished-goods stock at the job's cost.</p>`); }, 'Released to stock'); if (!ok) return; }
    F.S._jisLast = { jid: S.jid, at: Date.now() };
    F.act.invNew(null, null, null, { party: j.party, lines: C.on.map(x => ({ item: x.r.item, variant: x.r.variant, qty: x.r.qty, price: x.r.price })), job: S.jid, quote: j.quote || '', date }); setTimeout(() => { const d = F.$('iv_d'); if (d) d.value = date; }, 60); };
  F.MENU.forEach(g => { if (g.g === 'Sales' && !g.items.some(x => x[0] === 'jobinvoice')) g.items.splice(1, 0, ['jobinvoice', 'Invoice job pairs']); });
  /* the job file's 🧾 Invoice opens the studio */
  const inv0 = F.act.jobInv; F.act.jobInvClassic = inv0; F.act.jobInv = jid => F.act.jisOpen(jid);
})(window.F);
