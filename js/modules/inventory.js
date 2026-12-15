/* ============================================================================
   INVENTORY: stock on hand + stock card (proved against the ledger),
   adjustments & stock take (one screen), material planning, article labels.
   (Merged: Inventory, Material Ledger, Stock Take x2, Stock count, MRP, Labels.)
   ============================================================================ */
(F => {
  /* ======================= STOCK ======================= */
  F.route('stock', {
    title: 'Stock & Stock Card', render() {
      const s = F.st('stock', { tab: 'sum', g: '' }); if (F.qs('i')) { s.tab = 'card'; s.sku = F.qs('i') + '|'; history.replaceState(null, '', '#/stock'); }
      const m = F.stockMap(), sk = F.skus(), groups = [...new Set(sk.map(x => x.grp))].sort();
      const rows = sk.filter(x => F.catMatch(s.g, Object.assign({}, F.item(x.item), { cat: x.cat }))).map(x => Object.assign({}, x, m[F.key(x.item, x.variant)] || { qty: 0, value: 0 }));
      const v1300 = F.itemStockValue('1300'), v1320 = F.itemStockValue('1320'), l1300 = F.bal('1300'), l1320 = F.bal('1320');
      let h = F.head('Stock', `<button class="btn" data-act="stockCsv">Export CSV</button>`) + F.tabs('stock', [['sum', 'Stock on hand'], ['card', 'Stock card'], ['low', 'Re-order list']], s.tab);
      if (s.tab === 'sum') {
        h += `<div class="kpis">${F.kpi('Materials & misc. stock', F.rs(v1300), v1300 === l1300 ? '✓ agrees with ledger 1300' : '✗ ledger 1300 shows ' + F.m(l1300), v1300 === l1300 ? 'ok' : 'err')}${F.kpi('Finished goods', F.rs(v1320), v1320 === l1320 ? '✓ agrees with ledger 1320' : '✗ ledger 1320 shows ' + F.m(l1320), v1320 === l1320 ? 'ok' : 'err')}${F.kpi('Work in progress', F.rs(F.bal('1310')), 'see Jobs')}</div>`
          + F.catChips('stockChip', s.g, F.rows('mst_items').filter(i => i.active !== false)) + `<div class="kpis">${[['FG:*', 'Finished goods'], ['Raw Material', 'Raw material'], ['Accessory', 'Accessories'], ['Packing', 'Packing'], ['MISC:*', 'Miscellaneous']].map(([k, l]) => F.kpi(l, F.rs(F.sum(sk.filter(x => F.catMatch(k, Object.assign({}, F.item(x.item), { cat: x.cat }))), x => (m[F.key(x.item, x.variant)] || { value: 0 }).value)))).join('')}</div>`
          + F.table([['Code', r => `<a href="#" data-act="stockCard" data-id="${r.item}|${r.variant}">${F.esc(r.code)}</a>`], ['Item', r => F.esc(r.name) + (r.color ? ' · ' + F.esc(r.color) : '')], ['Group', r => F.esc(r.grp)], ['On hand', r => F.qf(r.qty) + ' ' + F.esc(r.unit), 'r'], ['Avg cost', r => r.qty > 0 ? F.m(Math.round(r.value / r.qty)) : '', 'r'], ['Value', r => F.m(r.value), 'r', rs => F.m(F.sum(rs, r => r.value))]], rows);
      } else if (s.tab === 'card') {
        h += `<div class="card"><div class="row2">${F.fld('Item', F.combo('sc_sku', F.skuItems(), s.sku || '', { on: 'stockSku' }))}</div>`;
        if (s.sku) {
          const [i, v] = s.sku.split('|'); let q = 0, val = 0;
          const mvAll = F.rows('inv_moves').filter(x => x.item === i && (x.variant || '') === (v || '')), mvHid = mvAll.filter(x => x.void || x.type === 'cancel'), mv = (F.showVoid() ? mvAll : mvAll.filter(x => !(x.void || x.type === 'cancel'))).sort((a, b) => a.date.localeCompare(b.date) || (a.createdAt || '').localeCompare(b.createdAt || ''));
          h += F.table([['Date', x => F.fd(x.date)], ['Type', x => F.esc(x.type)], ['Ref', x => F.esc((x.src && x.src.no) || '') + (x.job ? ' · ' + F.esc(F.jno(x.job)) : '')], ['In', x => x.qty > 0 ? F.qf(x.qty) : '', 'r'], ['Out', x => x.qty < 0 ? F.qf(-x.qty) : '', 'r'], ['Value', x => F.m(x.value), 'r'], ['Balance qty', x => { q = F.q3(q + x.qty); return F.qf(q); }, 'r'], ['Balance value', x => { val += x.value; return F.m(val); }, 'r'], ['Avg', x => q > 0 ? F.m(Math.round(val / q)) : '', 'r']], mv, { filter: false, empty: 'No movements.' }) + (mvHid.length ? `<p class="muted sm">${F.showVoid() ? 'Showing' : 'Hiding'} ${mvHid.length} cancelled movement${mvHid.length > 1 ? 's' : ''} and ${mvHid.length > 1 ? 'their' : 'its'} reversal${mvHid.length > 1 ? 's' : ''} (re-posted opening stock, cancelled documents — they cancel each other; the balance is the same) · <a href="#" data-act="voidToggle">${F.showVoid() ? 'hide them' : 'show them'}</a></p>` : '');
        }
        h += '</div>';
      } else {
        const low = F.rows('mst_items').filter(i => i.cat !== F.FG && i.min > 0 && i.active !== false).map(i => ({ i, q: F.stock(i.id, '').qty })).filter(x => x.q <= x.i.min);
        h += F.table([['Code', x => F.esc(x.i.code)], ['Item', x => F.esc(x.i.name)], ['On hand', x => F.qf(x.q), 'r'], ['Re-order level', x => F.qf(x.i.min), 'r'], ['Supplier', x => F.esc(F.pname(x.i.supplier))]], low, { empty: 'Nothing below its re-order level.' });
      }
      return h;
    }
  });
  F.act.stockChip = k => { F.st('stock').g = k; F.render(); };
  F.on.stockG = t => { F.st('stock').g = t.value; F.render(); };
  F.on.stockSku = t => { F.st('stock').sku = t.dataset.value; F.render(); };
  F.act.stockCard = v => { const s = F.st('stock'); s.tab = 'card'; s.sku = v; F.render(); };
  F.act.stockCsv = () => { const m = F.stockMap(); F.download('stock-' + F.today() + '.csv', F.csv([['Code', 'Item', 'Colour', 'Group', 'Qty', 'Unit', 'Value']].concat(F.skus().map(x => { const s = m[F.key(x.item, x.variant)] || { qty: 0, value: 0 }; return [x.code, x.name, x.color, x.grp, s.qty, x.unit, F.dc(s.value)]; })))); };

  /* ======================= ADJUSTMENTS & STOCK TAKE ======================= */
  F.route('adjust', {
    title: 'Adjustments & Stock Take', render() {
      const D = F.docBar('adjust', F.rows('inv_adjust'), { amt: x => x.value }), list = D.rows;
      return F.head('Stock adjustments & stock take', `<button class="btn p" data-act="adjNew" data-id="adjust">+ Adjustment</button><button class="btn p" data-act="adjNew" data-id="count">+ Stock take</button>`, 'Gains and losses post at average cost: Dr/Cr stock ↔ 5300 Stock Loss / Wastage. A stock take posts only the differences between counted and book quantity.')
        + D.html + F.table([['No', a => `<b>${a.no}</b>`], ['Date', a => F.fd(a.date)], ['Type', a => a.kind === 'count' ? 'Stock take' : 'Adjustment'], ['Reason', a => F.esc(a.reason || '')], ['Lines', a => a.lines.length, 'r'], ['Value', a => F.m(a.value), 'r'], ['Status', a => F.stBadge(a.status)], ['', a => a.status === 'posted' ? `<button class="btn sm d edit" data-act="adjCancel" data-id="${a.id}">Cancel</button>` : '']], list, { empty: 'No adjustments yet.' });
    }
  });
  F.act.adjNew = kind => {
    const count = kind === 'count';
    F.modal(count ? 'Stock take (physical count)' : 'Stock adjustment', `<div class="row3">${F.fld('Date', F.inp('aj_date', F.today(), { type: 'date' }))}${F.fld('Reason', F.inp('aj_reason', count ? 'Physical stock count' : '', { ph: 'Damage, wastage, found…' }))}${count ? F.fld('Load items', `<select id="aj_load" data-on="adjLoad"><option value="">— choose —</option><option value="mat">All materials & misc</option><option value="fg">All finished goods</option></select>`) : ''}</div>`
      + F.grid('adj', count
        ? [{ k: 'sku', h: 'Item', t: 'sku', items: () => F.skuItems(), w: '45%' }, { k: 'book', h: 'Book qty', t: 'calc', f: r => r.sku ? F.qf(F.stock(...r.sku.split('|')).qty) : '' }, { k: 'counted', h: 'Counted', t: 'num' }, { k: 'd', h: 'Difference', t: 'calc', f: r => r.sku && r.counted != null && r.counted !== '' ? F.qf(r.counted - F.stock(...r.sku.split('|')).qty) : '' }]
        : [{ k: 'sku', h: 'Item', t: 'sku', items: () => F.skuItems(), w: '45%' }, { k: 'qty', h: 'Qty + gain / − loss', t: 'num' }, { k: 'rate', h: 'Rate for gains (Rs, blank = avg)', t: 'money' }, { k: 'oh', h: 'On hand', t: 'calc', f: r => r.sku ? F.qf(F.stock(...r.sku.split('|')).qty) : '' }], [], {}),
      `<button class="btn" data-act="close">Cancel</button><button class="btn p" data-act="adjSave" data-id="${kind}">Post</button>`, 'lg');
  };
  F.on.adjLoad = t => { const fg = t.value === 'fg'; F.G.adj.rows = F.skus(i => (i.cat === F.FG) === fg).map(s => ({ sku: s.item + '|' + s.variant })); F.gridRedraw('adj'); };
  F.act.adjSave = kind => F.run('adj', t => {
    const date = F.val('aj_date'), count = kind === 'count', lines = [], counted = [];
    F.G.adj.rows.filter(r => r.sku).forEach(r => {
      const [item, variant] = r.sku.split('|'), book = F.stock(item, variant).qty;
      if (count && r.counted !== undefined && r.counted !== '') counted.push({ item, variant, qty: F.q3(r.counted) });
      const q = count ? (r.counted === undefined || r.counted === '' ? null : F.q3(r.counted - book)) : F.q3(r.qty || 0);
      if (q) lines.push({ item, variant, qty: q, rate: r.rate || 0 });
    });
    if (!lines.length && !(count && counted.length)) throw new Error(count ? 'Enter the counted quantities' : 'Enter at least one quantity');
    const no = t.no(count ? 'STK' : 'ADJ'), id = F.uid(), src = { t: 'adjust', id, no }, jl = [];
    /* a count that agrees with the books is still recorded (no journal) — the misc allowance check needs the count date */
    if (!lines.length) { t.put('inv_adjust', { id, no, date, kind, reason: F.val('aj_reason'), lines: [], counted, value: 0, je: '', status: 'posted' }); t.audit('post', 'inv_adjust', no, 'count agrees with books'); t.note('<h3>Stock take ' + no + '</h3><p>' + counted.length + ' items counted — all agree with the books. Nothing is posted.</p>'); return; }
    lines.forEach(l => {
      const acc = F.stockAcc(l.item); let v;
      const loss = (F.item(l.item) || {}).cat === 'Miscellaneous' && !(F.miscMeasured && F.miscMeasured().has(l.item)) ? '5285' : '5300';   /* misc count differences: misc consumables variance */
      if (l.qty > 0) { v = l.rate ? Math.round(l.rate * l.qty) : Math.round(F.avgCost(l.item, l.variant) * l.qty); if (!v) throw new Error('No cost known for ' + F.skuLabel(l.item, l.variant) + ': enter a rate'); t.in({ date, item: l.item, variant: l.variant, qty: l.qty, value: v, type: 'gain', src }); jl.push({ a: acc, dr: v, it: l.item }, { a: loss, cr: v }); }
      else { v = t.out({ date, item: l.item, variant: l.variant, qty: -l.qty, type: 'loss', src }); jl.push({ a: loss, dr: v, it: l.item }, { a: acc, cr: v }); }
      l.value = l.qty > 0 ? v : -v;
    });
    const je = t.post({ date, narr: (count ? 'Stock take ' : 'Stock adjustment ') + no + ' — ' + F.val('aj_reason'), src, lines: jl });
    t.put('inv_adjust', { id, no, date, kind, reason: F.val('aj_reason'), lines, counted, value: F.sum(lines, l => l.value), je: je.id, status: 'posted' });
    t.audit('post', 'inv_adjust', no);
  }, 'Posted').then(ok => { if (ok) { F.close(); F.render(); } });
  F.act.adjCancel = id => { if (!F.ask('Cancel this adjustment? Stock and ledger are reversed.')) return; F.run('adjC', t => { const a = F.get('inv_adjust', id); t.voidMoves(id); if (a.je) t.voidJe(a.je); t.put('inv_adjust', Object.assign(F.clone(a), { status: 'cancelled' })); t.audit('cancel', 'inv_adjust', a.no); }, 'Cancelled').then(() => F.render()); };

  /* ======================= MATERIAL PLANNING ======================= */
  F.route('mrp', {
    title: 'Material Planning', render() {
      const jobs = F.openJobs(), need = {};
      jobs.forEach(j => (j.lines || []).forEach(l => { const it = F.item(l.item); if (!it) return; const pairs = l.packs * (it.pack || 1); (it.bom || []).forEach(b => { const k = F.key(b.item, b.variant), x = need[k] || (need[k] = { item: b.item, variant: b.variant, req: 0, issued: 0 }); x.req += b.qty * pairs * (1 + (b.waste || 0) / 100); }); }));
      jobs.forEach(j => F.live('prd_issues').filter(i => i.job === j.id).forEach(i => i.lines.forEach(l => { const x = need[F.key(l.item, l.variant)]; if (x) x.issued += i.kind === 'return' ? -l.qty : l.qty; })));
      const rows = Object.values(need).map(x => { const st = F.stock(x.item, x.variant).qty, rem = Math.max(0, F.q3(x.req - x.issued)); return Object.assign(x, { st, rem, short: Math.max(0, F.q3(rem - st)) }); }).sort((a, b) => b.short - a.short);
      return F.head('Material planning', '', 'For all open jobs: BOM requirement (with wastage) − already issued, against stock on hand.')
        + `<div class="kpis">${F.kpi('Open jobs', jobs.length)}${F.kpi('Materials short', rows.filter(r => r.short > 0).length, '', rows.some(r => r.short > 0) ? 'warn' : 'ok')}${F.kpi('Estimated purchase', F.rs(F.sum(rows, r => Math.round(r.short * F.avgCost(r.item, r.variant)))))}</div>`
        + F.table([['Material', r => F.esc(F.skuLabel(r.item, r.variant))], ['Required', r => F.qf(r.req), 'r'], ['Issued', r => F.qf(r.issued), 'r'], ['Still needed', r => F.qf(r.rem), 'r'], ['In stock', r => F.qf(r.st), 'r'], ['Shortage', r => r.short ? `<b class="bad">${F.qf(r.short)}</b>` : '✓', 'r'], ['Est. cost', r => r.short ? F.m(Math.round(r.short * F.avgCost(r.item, r.variant))) : '', 'r'], ['Supplier', r => F.esc(F.pname((F.item(r.item) || {}).supplier))]], rows, { empty: 'No open jobs with BOMs.' });
    }
  });

  /* ======================= ARTICLE LABELS (24 per A4, EAN-13) ======================= */
  const L = ['0001101', '0011001', '0010011', '0111101', '0100011', '0110001', '0101111', '0111011', '0110111', '0001011'];
  const G = ['0100111', '0110011', '0011011', '0100001', '0011101', '0111001', '0000101', '0010001', '0001001', '0010111'];
  const R = ['1110010', '1100110', '1101100', '1000010', '1011100', '1001110', '1010000', '1000100', '1001000', '1110100'];
  const PAR = ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG', 'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL'];
  F.ean13svg = code => {
    if (!/^\d{13}$/.test(code || '')) return '';
    const d = code.split('').map(Number); let bits = '101';
    for (let i = 1; i <= 6; i++) bits += (PAR[d[0]][i - 1] === 'L' ? L : G)[d[i]];
    bits += '01010'; for (let i = 7; i <= 12; i++) bits += R[d[i]]; bits += '101';
    return `<svg viewBox="0 0 ${bits.length} 30" preserveAspectRatio="none" style="width:100%;height:22px">${bits.split('').map((b, i) => b === '1' ? `<rect x="${i}" width="1" height="30"/>` : '').join('')}</svg><div style="font-size:8px;letter-spacing:1px">${code}</div>`;
  };
  F.route('labels', {
    title: 'Article Labels', render() {
      const fg = F.skus(i => i.cat === F.FG);
      return F.head('Article labels', `<button class="btn p" data-act="lblPrint">Print labels</button>`, '24 labels per A4 sheet (3 × 8). Big article number, colour, size run and barcode. Enter how many labels for each pack.')
        + F.table([['Article', s => `<b>${F.esc(s.code)}</b>`], ['Name', s => F.esc(s.name)], ['Colour', s => F.esc(s.color)], ['Barcode', s => F.esc(s.barcode)], ['In stock', s => F.qf(F.stock(s.item, s.variant).qty) + ' packs', 'r'], ['Labels', s => `<input type="number" min="0" class="lblq r" data-k="${s.item}|${s.variant}" style="width:80px">`, 'r']], fg, { empty: 'No finished goods.' });
    }
  });
  F.printLabels = list => {
    const out = [];
    list.forEach(([k, n]) => { const [i, v] = k.split('|'), it = F.item(i), va = F.variant(v) || {}; for (let x = 0; x < n; x++) out.push(`<div class="lb"><b>${F.esc(it.code)}</b><div>${F.esc(va.color || '')} · ${F.esc(it.sizeRun || '')}</div>${F.ean13svg(va.barcode)}</div>`); });
    if (!out.length) return F.toast('Enter label quantities', 'err');
    const w = window.open('', '_blank'); if (!w) return F.toast('Allow pop-ups', 'err');
    w.document.write(`<html><head><style>@page{size:A4;margin:8mm}body{margin:0;font-family:Arial}.sh{display:grid;grid-template-columns:repeat(3,1fr);grid-auto-rows:35mm;gap:0;page-break-after:always}.lb{border:1px dashed #bbb;padding:3mm;text-align:center;overflow:hidden}.lb b{font-size:22px;display:block}.lb div{font-size:10px}</style></head><body>`);
    for (let i = 0; i < out.length; i += 24) w.document.write('<div class="sh">' + out.slice(i, i + 24).join('') + '</div>');
    w.document.write('</body></html>'); w.document.close(); setTimeout(() => { try { w.focus(); w.print(); } catch (e) { } }, 300);
  };
  F.act.lblPrint = () => F.printLabels(F.$$('.lblq').filter(x => +x.value > 0).map(x => [x.dataset.k, +x.value]));
})(window.F);
