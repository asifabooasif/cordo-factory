/* ============================================================================
   PRODUCTION PROCESSES — operations linked to categories, refined per article
   ---------------------------------------------------------------------------
   Operation list   : the master list of works (Cutting, Upper stitching, Sole
                      pasting, Strap fixing, Packing …) with a suggested rate.
   Category process : each finished-good category (Flat, PU, Sandal …) links the
                      operations it needs, in order, each with its rate per pair.
   Article process  : an article INHERITS its category process and can
                      · add extra works (e.g. "Buckle fixing" only on P205)
                      · pay a different rate for an operation (e.g. +2.00 on P210)
                      · skip an operation the category has but it doesn't need.
   Daily production : for each line only the operations of that article's
                      process can be chosen, at that article's rate on that date.
   Finished goods   : a pair is finished when EVERY operation of its own article
                      process is done → then it goes into finished-goods stock.
   Every change is dated ("applies from"); work before that date keeps its rate.
   ============================================================================ */
(F => {
  const today = F.today, OPS = () => F.rows('mst_operations').filter(o => o.active !== false).sort((a, b) => (a.seq || 0) - (b.seq || 0) || String(a.name).localeCompare(String(b.name)));
  const op = id => F.get('mst_operations', id) || {};
  const cats = () => [...new Set((F.setting('fgCats') || []).concat(F.rows('mst_items').filter(i => i.cat === F.FG).map(i => String(i.sub || 'Other').trim())))];
  const arts = c => F.rows('mst_items').filter(i => i.cat === F.FG && i.active !== false && (!c || (i.sub || 'Other') === c)).sort((a, b) => String(a.code).localeCompare(String(b.code)));

  /* ---------------- the process document (one, versioned) ---------------- */
  const blank = () => ({ cats: {}, arts: {} });
  const build = () => { /* first use: build from the earlier rate matrix / rules so nothing is lost */
    const p = blank(), rules = F.setting('fgRouting') || {};
    cats().forEach(c => { const ids = (rules[c] || []).length ? rules[c] : OPS().map(o => o.id); p.cats[c] = ids.map(id => ({ op: id, rate: (op(id).catRates || {})[c] || op(id).rate || 0 })); });
    F.rows('mst_items').filter(i => i.cat === F.FG).forEach(i => { const rates = {}; OPS().forEach(o => { if ((o.rates || {})[i.id]) rates[o.id] = o.rates[i.id]; }); const c = i.sub || 'Other', base = (p.cats[c] || []).map(x => x.op), rt = i.routing || []; const a = { rates, extra: rt.filter(x => !base.includes(x)).map(x => ({ op: x, rate: rates[x] || op(x).rate || 0 })), skip: rt.length ? base.filter(x => !rt.includes(x)) : [] }; if (Object.keys(rates).length || a.extra.length || a.skip.length) p.arts[i.id] = a; });
    return p;
  };
  const doc = () => F.get('sys_settings', 'process');
  const cur = () => { const d = doc(); return d ? d.cur : build(); };
  /* an older version is used for a date ONLY if production was really entered in that version's period
     (so past wages stay as they were); otherwise the current links apply to every date — whichever computer saved */
  let usedMemo = { k: '', set: null };
  const usedVersion = (d, v) => { const L = F.live('prd_logs'), k = L.length + '|' + (d.versions || []).length + '|' + (d.from || ''); if (usedMemo.k !== k) usedMemo = { k, set: new Map() }; const key = (v.from || '') + '>' + v.until; if (!usedMemo.set.has(key)) usedMemo.set.set(key, L.some(l => l.date >= (v.from || '') && l.date <= v.until)); return usedMemo.set.get(key); };
  const at = date => { const d = doc(); if (!d) return build(); if (!date || date >= (d.from || '')) return d.cur; const v = (d.versions || []).filter(x => (x.from || '') <= date && date <= x.until).pop(); return v && usedVersion(d, v) ? v.p : d.cur; };

  /* effective process of an article on a date: [{op, rate, src}] in order */
  /* v3.36.1: an older version is only for articles that really had production in that period. A new category / article,
     or one whose operations were linked later, always shows its CURRENT operations, on any date (an operation that was
     already linked then keeps the rate of that date) */
  const dayOf = x => x ? new Date(x).toLocaleDateString('en-CA') : '';
  const madeThen = (itemId, d, date) => { const v = (d.versions || []).filter(x => (x.from || '') <= date && date <= x.until).pop(); if (!v) return false;
    const L = F.live('prd_logs').filter(l => l.item === itemId && l.date >= (v.from || '') && l.date <= v.until); if (!L.length) return false; const old = effOf(v.p, itemId).map(x => x.op), known = o => old.includes(o) || old.includes(op(o).parent);
    return L.every(l => known(l.op)) && L.some(l => !l.createdAt || dayOf(l.createdAt) <= v.until); };   /* typed late, after the process changed = not "made then" */
  F.processOf = (itemId, date) => { const d = doc(), p = at(date); if (!d || p === d.cur || madeThen(itemId, d, date)) return effOf(p, itemId);
    const old = effOf(p, itemId); return effOf(d.cur, itemId).map(x => { const o = old.find(y => y.op === x.op); return o ? Object.assign({}, x, { rate: o.rate, src: o.src, catRate: o.catRate }) : x; }); };
  const effOf = (p, itemId) => {
    const it = F.item(itemId) || {}, c = it.sub || 'Other', a = p.arts[itemId] || {}, skip = a.skip || [];
    const base = (p.cats[c] || []).filter(x => !skip.includes(x.op)).map(x => ({ op: x.op, rate: (a.rates || {})[x.op] != null ? a.rates[x.op] : x.rate, src: (a.rates || {})[x.op] != null ? 'article' : c, catRate: x.rate }));
    const extra = (a.extra || []).map(x => ({ op: x.op, rate: x.rate, src: 'extra work', catRate: null }));
    const real = x => { const o = F.get('mst_operations', x.op); return o && o.active !== false && o.name; };
    return base.concat(extra).filter(real).filter((x, i, L) => L.findIndex(y => y.op === x.op) === i).sort((x, y) => (op(x.op).seq || 0) - (op(y.op).seq || 0));
  };
  F.routingOf = (itemId, date) => F.processOf(itemId, date).map(x => x.op);
  F.opRateInfo = (opId, itemId, date) => { const x = F.processOf(itemId, date || today()).find(y => y.op === opId); return x ? { rate: x.rate, src: x.src } : { rate: 0, src: 'not in process' }; };
  F.opRate = (opId, itemId, date) => F.opRateInfo(opId, itemId, date).rate;
  F.labourPerPair = (itemId, date) => F.sum(F.processOf(itemId, date), x => x.rate);
  F.procOpItems = sku => { if (!sku) return []; const i = sku.split('|')[0]; return F.processOf(i, F.val('pl_d') || today()).map(x => ({ v: x.op, l: op(x.op).name, s: F.m(x.rate) + (x.src === 'extra work' ? ' · extra' : x.src === 'article' ? ' · article rate' : '') })); };

  /* save with versioning */
  const save = (mut, msg) => F.run('proc', t => {
    const from = F.st('operations').eff || today(), d = F.clone(doc() || { id: 'process', cur: build(), from: '', versions: [] }), next = F.clone(d.cur);
    mut(next);
    if (JSON.stringify(next) === JSON.stringify(d.cur)) throw new Error('Nothing changed');
    /* keep the old process for earlier dates ONLY when production was already entered on those dates;
       with no production before 'from', the change simply applies to every date (no hidden old version) */
    const usedBefore = F.live('prd_logs').some(l => l.date < from && l.date >= (d.from || ''));
    if (from > (d.from || '') && usedBefore) { d.versions.push({ from: d.from || '', until: F.addDays(from, -1), p: d.cur }); d.from = from; }
    else if (!F.live('prd_logs').some(l => l.date < from)) { d.versions = []; d.from = ''; }
    d.cur = next; t.put('sys_settings', d); t.audit('process', 'mst_operations', 'from ' + from, msg || '');
  }, msg || 'Saved');

  /* ---------------- screen ---------------- */
  F.route('operations', {
    title: 'Operations & Processes', render() {
      const s = F.st('operations', { tab: 'cats', eff: today(), c: '' }), p = cur(), cs = cats(); if (!s.c || !cs.includes(s.c)) s.c = cs[0] || '';
      let h = F.head('Operations & production processes', `<button class="btn p edit" data-act="opEdit">+ Operation</button>`, 'Link operations to each category with their piece rates. Articles inherit the category process and can add extra works or pay a different rate. A pair is finished when its whole process is done.')
        + F.tabs('operations', [['cats', 'Category processes'], ['arts', 'Article processes'], ['ops', 'Operation list'], ['labour', 'Labour cost per pair'], ['history', 'Change history']], s.tab)
        + (['cats', 'arts'].includes(s.tab) ? `<div class="pbar"><label>Changes apply from <input type="date" value="${s.eff}" data-on="prEff"></label><span class="muted sm">Work already entered before this keeps its old process and rates. New articles and newly linked operations work on any date. ${doc() && doc().from ? 'Current process since ' + F.fd(doc().from) + '.' : ''}</span></div>` : '');
      if (!OPS().length) return h + F.empty('First add your operations (Cutting, Stitching, Pasting, Packing…).', '<button class="btn p" data-act="opEdit">+ Operation</button>');
      if (s.tab === 'cats') {
        h += `<div class="pcards">${cs.map(c => { const list = p.cats[c] || [], n = arts(c).length; return `<div class="card pcard"><div class="ph" style="margin:0 0 6px"><h3 style="margin:0">${F.esc(c)}</h3><small class="muted">${n} articles</small></div>
          ${list.length ? `<ol class="steps">${list.map((x, i) => `<li><span class="sn">${i + 1}</span><b>${F.esc(op(x.op).name || '?')}</b>${F.opCovers && F.opCovers(x.op).some(c => list.some(y => y.op === c)) ? `<br><small class="muted" title="one worker does these in one go">⇄ or ${F.opCovers(x.op).filter(c => list.some(y => y.op === c)).map(c => F.esc(op(c).name)).join(' + ')} in one go</small>` : ''}${F.opParts && F.opParts(x.op).length ? `<input class="r" type="number" value="${F.dc(F.partsSum(x.op))}" disabled title="Sum of its parts — change the part rates in the operation (Edit)"><small class="muted" style="display:block">= ${F.opParts(x.op).map(p => F.esc(p.partName || p.name) + " " + F.m(p.rate)).join(" + ")}</small>` : `<input class="r prr" data-c="${F.esc(c)}" data-op="${x.op}" type="number" step="0.01" value="${F.dc(x.rate)}">`}<span class="ctl"><button class="x" data-act="prMv" data-id="${F.esc(c)}|${i}|-1" title="Up">▲</button><button class="x" data-act="prMv" data-id="${F.esc(c)}|${i}|1" title="Down">▼</button><button class="x" data-act="prRm" data-id="${F.esc(c)}|${x.op}" title="Unlink">✕</button></span></li>`).join('')}</ol>` : '<p class="muted">No operations linked yet.</p>'}
          <div class="row2" style="grid-template-columns:1fr auto;margin-top:6px"><select id="pra_${F.esc(c).replace(/\W/g, '_')}"><option value="">+ link an operation…</option>${OPS().filter(o => !o.parent && !list.some(x => x.op === o.id)).map(o => `<option value="${o.id}">${F.esc(o.name)} (${F.m(o.rate || 0)})</option>`).join('')}</select><button class="btn sm edit" data-act="prAdd" data-id="${F.esc(c)}">Link</button></div>
          <div class="ptot"><span>Labour per pair</span><b>${F.m(F.labourOfList ? F.labourOfList(list.map(x => F.opParts && F.opParts(x.op).length ? Object.assign({}, x, { rate: F.partsSum(x.op) }) : x)) : F.sum(list, x => x.rate))}</b></div></div>`; }).join('')}</div>
          <div class="pa"><button class="btn p edit" data-act="prSaveRates">Save rate changes</button></div><p class="muted sm">Change a rate in the box and press Save. Linking, unlinking and moving are saved at once. The order is the order the work is done.</p>`;
      } else if (s.tab === 'arts') {
        const base = p.cats[s.c] || [];
        h += `<div class="chips">${cs.map(c => `<button class="chip ${s.c === c ? 'on' : ''}" data-act="prCat" data-id="${F.esc(c)}">${F.esc(c)} <small>${arts(c).length}</small></button>`).join('')}</div>`
          + `<p class="muted sm"><b>${F.esc(s.c)} process:</b> ${base.map(x => F.esc(op(x.op).name) + ' ' + F.m(x.rate)).join(' → ') || 'none linked yet'} · labour ${F.m(F.sum(base, x => x.rate))}/pair</p>`
          + F.table([['Article', a => `<b>${F.esc(a.code)}</b> ${F.esc(a.name)}`], ['Process', a => F.processOf(a.id).map(x => `<span class="pchip ${x.src === 'extra work' ? 'ex' : x.src === 'article' ? 'ar' : ''}" title="${x.src}">${F.esc(op(x.op).name)} ${F.m(x.rate)}${x.src === 'article' && x.catRate != null ? ` <small>(${x.rate > x.catRate ? '+' : ''}${F.m(x.rate - x.catRate)})</small>` : ''}</span>`).join(' ') + ((p.arts[a.id] || {}).skip || []).map(o => `<span class="pchip sk" title="skipped">${F.esc(op(o).name)}</span>`).join(' ')], ['Labour / pair', a => { const l = F.labourPerPair(a.id), b = F.sum(base, x => x.rate); return `<b>${F.m(l)}</b>${l !== b ? `<br><small class="${l > b ? 'bad' : 'good'}">${l > b ? '+' : ''}${F.m(l - b)} vs category</small>` : ''}`; }, 'r'], ['', a => `<button class="btn sm edit" data-act="prArt" data-id="${a.id}">Customise</button>`]], arts(s.c), { empty: 'No articles in this category.' })
          + '<p class="muted sm"><span class="pchip">normal</span> category rate · <span class="pchip ar">different rate</span> article rate · <span class="pchip ex">extra work</span> only this article · <span class="pchip sk">skipped</span> not needed for this article.</p>';
      } else if (s.tab === 'ops') {
        h += `<div class="pa"><button class="btn edit" data-act="opRenum">Number 1, 2, 3 … in this order</button><span class="muted sm">Use ▲ ▼ to put the operations in the order the work is done.</span></div>` + F.table([['No.', o => `<b>${o.seq || ''}</b>`], ['', o => `<button class="x" data-act="opMove" data-id="${o.id}|-1" title="Up">▲</button><button class="x" data-act="opMove" data-id="${o.id}|1" title="Down">▼</button>`], ['Operation', o => `<b>${F.esc(o.name)}</b>`], ['Parts when split / does in one go', o => { const ps = F.opParts ? F.opParts(o.id) : []; return ps.length ? ps.map(p => `<span class="pchip">${F.esc(p.partName || p.name)} ${F.m(p.rate || 0)}</span>`).join(' + ') : (F.opCovers ? F.opCovers(o.id) : []).map(c => F.esc(op(c).name)).join(' + '); }], ['Suggested rate', o => F.m(o.rate || 0), 'r'], ['Used in categories', o => cs.filter(c => (p.cats[c] || []).some(x => x.op === o.id)).map(F.esc).join(', ')], ['Extra work on', o => Object.keys(p.arts).filter(i => (p.arts[i].extra || []).some(x => x.op === o.id)).map(i => F.esc((F.item(i) || {}).code || '')).join(', ')], ['', o => `<button class="btn sm edit" data-act="opEdit" data-id="${o.id}">Edit</button>`]], OPS().filter(o => !o.parent), { filter: false });
      } else if (s.tab === 'labour') {
        h += F.table([['Category', a => F.esc(a.sub || 'Other')], ['Article', a => `<b>${F.esc(a.code)}</b> ${F.esc(a.name)}`], ['Operations', a => F.processOf(a.id).length, 'r'], ['Labour / pair', a => F.m(F.labourPerPair(a.id)), 'r'], ['Material / pair (BOM)', a => F.m(F.bomCostPair(a)), 'r'], ['Prime cost / pair', a => F.m(F.labourPerPair(a.id) + F.bomCostPair(a)), 'r'], ['Selling / pair', a => a.price && a.pack ? F.m(Math.round(a.price / a.pack)) : '', 'r'], ['Margin before overheads', a => a.price && a.pack ? F.pct(Math.round(a.price / a.pack) - F.labourPerPair(a.id) - F.bomCostPair(a), Math.round(a.price / a.pack)) : '', 'r']], arts(), { empty: 'No articles.' });
      } else {
        const d = doc(); const vs = d ? [{ from: d.from, until: '', p: d.cur }].concat((d.versions || []).slice().reverse()) : [];
        h += vs.length ? vs.map(v => `<div class="card"><h3>${v.from ? F.fd(v.from) : 'Start'} → ${v.until ? F.fd(v.until) : 'now'}</h3>${Object.keys(v.p.cats).map(c => `<p><b>${F.esc(c)}:</b> ${(v.p.cats[c] || []).map(x => F.esc(op(x.op).name) + ' ' + F.m(x.rate)).join(' → ')}</p>`).join('')}${Object.keys(v.p.arts).length ? '<p class="muted sm">Article changes: ' + Object.keys(v.p.arts).map(i => F.esc((F.item(i) || {}).code || '?')).join(', ') + '</p>' : ''}</div>`).join('') : F.empty('No changes saved yet.');
      }
      return h;
    }
  });
  F.on.prEff = t => { F.st('operations').eff = t.value; };
  F.act.prCat = c => { F.st('operations').c = c; F.render(); };
  F.act.prAdd = c => { const v = F.val('pra_' + c.replace(/\W/g, '_')); if (!v) return F.toast('Choose an operation', 'err'); save(p => { (p.cats[c] = p.cats[c] || []).push({ op: v, rate: op(v).rate || 0 }); p.cats[c].sort((a, b) => (op(a.op).seq || 0) - (op(b.op).seq || 0)); }, op(v).name + ' linked to ' + c).then(() => F.render()); };
  F.act.prRm = v => { const [c, o] = v.split('|'); if (!F.ask('Unlink ' + op(o).name + ' from ' + c + '?')) return; save(p => { p.cats[c] = (p.cats[c] || []).filter(x => x.op !== o); }, 'Unlinked').then(() => F.render()); };
  F.act.prMv = v => { const [c, i, d] = v.split('|'), k = +i, j = k + +d; save(p => { const l = p.cats[c]; if (!l[j]) throw new Error('Cannot move'); [l[k], l[j]] = [l[j], l[k]]; }, 'Order changed').then(() => F.render()); };
  F.act.prSaveRates = () => save(p => { F.$$('.prr').forEach(x => { const l = p.cats[x.dataset.c] || [], e = l.find(y => y.op === x.dataset.op); if (e) e.rate = F.c(x.value); }); }, 'Category rates saved').then(() => F.render());
  F.act.prArt = id => {
    const a = F.item(id), c = a.sub || 'Other', p = cur(), base = p.cats[c] || [], cfg = p.arts[id] || { rates: {}, extra: [], skip: [] };
    F.S._prExtra = F.clone(cfg.extra || []);
    F.modal('Process for ' + a.code + ' ' + a.name, `<p class="muted">Category <b>${F.esc(c)}</b>. Leave a rate blank to use the category rate. Tick "not needed" if this article skips that work.</p>
      <table><tr><th>Category operation</th><th class="r">Category rate</th><th class="r">This article's rate</th><th>Not needed</th></tr>${base.map(x => `<tr><td>${F.esc(op(x.op).name)}</td><td class="r">${F.m(x.rate)}</td><td><input class="par r" data-op="${x.op}" type="number" step="0.01" value="${(cfg.rates || {})[x.op] != null ? F.dc(cfg.rates[x.op]) : ''}" placeholder="${F.dc(x.rate)}" style="width:110px"></td><td><input type="checkbox" class="pas" value="${x.op}" ${(cfg.skip || []).includes(x.op) ? 'checked' : ''}></td></tr>`).join('')}</table>
      <h3 style="margin-top:12px">Extra works only for this article</h3><div id="pa_ex"></div>
      <div class="row2" style="grid-template-columns:1fr 140px auto"><select id="pa_op"><option value="">— operation —</option>${OPS().filter(o => !o.parent && !base.some(x => x.op === o.id)).map(o => `<option value="${o.id}">${F.esc(o.name)}</option>`).join('')}</select><input id="pa_rt" type="number" step="0.01" placeholder="Rate / pair"><button class="btn sm" data-act="paAdd">+ Add</button></div>
      <div class="ptot" id="pa_tot"></div>`, `<button class="btn" data-act="paReset" data-id="${id}">Use category process exactly</button><button class="btn" data-act="close">Cancel</button><button class="btn p" data-act="paSave" data-id="${id}">Save</button>`, 'md');
    drawEx(id);
  };
  const drawEx = id => { F.$('pa_ex').innerHTML = F.S._prExtra.length ? `<table>${F.S._prExtra.map((x, i) => `<tr><td>${F.esc(op(x.op).name)}</td><td class="r">${F.m(x.rate)}</td><td><button class="x" data-act="paRm" data-id="${i}">✕</button></td></tr>`).join('')}</table>` : '<p class="muted sm">None.</p>'; };
  F.act.paAdd = () => { const o = F.val('pa_op'), r = F.c(F.val('pa_rt') || F.dc(op(o).rate || 0)); if (!o) return F.toast('Choose the operation', 'err'); if (F.S._prExtra.some(x => x.op === o)) return F.toast('Already added', 'err'); F.S._prExtra.push({ op: o, rate: r }); drawEx(); };
  F.act.paRm = i => { F.S._prExtra.splice(+i, 1); drawEx(); };
  F.act.paReset = id => save(p => { delete p.arts[id]; }, 'Article now follows the category process').then(ok => { if (ok) { F.close(); F.render(); } });
  F.act.paSave = id => { const rates = {}; F.$$('.par').forEach(x => { if (x.value !== '') rates[x.dataset.op] = F.c(x.value); }); const skip = F.$$('.pas:checked').map(x => x.value), extra = F.S._prExtra; save(p => { if (!Object.keys(rates).length && !skip.length && !extra.length) delete p.arts[id]; else p.arts[id] = { rates, skip, extra }; }, 'Article process saved').then(ok => { if (ok) { F.close(); F.render(); } }); };

  /* old "finished-goods rules" now live inside the process; keep the job progress tab working */
  F.routingHtml = () => '<p class="note">Finished-goods rules are now the category and article processes: a pair is finished when its whole process is done.</p>';
  /* menu label */
  F.MENU.forEach(g => g.items.forEach(x => { if (x[0] === 'operations') x[1] = 'Operations & Processes'; }));
})(window.F);
