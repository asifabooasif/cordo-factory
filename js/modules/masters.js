/* ============================================================================
   MASTER DATA: Items & BOM, colour packs, Customers, Suppliers, Employees,
   Operations & piece rates.
   (Old screens merged here: Items, Misc. per Pair, BOM confirm/copy, Parties,
    Employees, Finished Goods Rules, Profiles.)
   Opening stock is NOT entered here any more: it belongs to Opening Balances,
   so there is exactly one place that posts opening figures.
   ============================================================================ */
(F => {
  const can = () => F.canEdit();
  const fgCats = cur => { const L = F.fgCatsAll ? F.fgCatsAll() : (F.setting('fgCats') || []); return cur && !L.includes(cur) ? L.concat([cur]) : L; };
  const miscSubs = () => [...new Set((F.setting('miscSubs') || []).concat(F.rows('mst_items').filter(i => i.cat === 'Miscellaneous').map(i => i.sub || 'General')))].sort();
  const grpOf = i => i.cat === F.FG ? 'FG · ' + (i.sub || 'Other') : i.cat === 'Miscellaneous' ? 'Misc · ' + (i.sub || 'General') : i.cat;
  const used = id => F.rows('inv_moves').some(m => m.item === id) || F.rows('mst_items').some(i => (i.bom || []).some(b => b.item === id));
  const ean = (t, n) => { const b = '890' + String(n).padStart(9, '0'); let s = 0; for (let i = 0; i < 12; i++) s += +b[i] * (i % 2 ? 3 : 1); return b + ((10 - s % 10) % 10); };
  /* category chips exactly like the old system: All · Finished goods ↳ Flat ↳ PU … · Raw Material · Accessory · Packing · Miscellaneous ↳ subs */
  F.catMatch = (k, i) => !k || (k === 'FG:*' ? i.cat === F.FG : k === 'MISC:*' ? i.cat === 'Miscellaneous' : k.startsWith('FG:') ? i.cat === F.FG && (i.sub || 'Other') === k.slice(3) : k.startsWith('MISC:') ? i.cat === 'Miscellaneous' && (i.sub || 'General') === k.slice(5) : i.cat === k);
  F.catChips = (act, cur, list) => { const cnt = k => list.filter(i => F.catMatch(k, i)).length, fgs = [...new Set((F.setting('fgCats') || []).concat(list.filter(i => i.cat === F.FG).map(i => i.sub || 'Other')))], ms = [...new Set(list.filter(i => i.cat === 'Miscellaneous').map(i => i.sub || 'General'))].sort(), b = (k, l) => `<button class="chip ${cur === k ? 'on' : ''}" data-act="${act}" data-id="${F.esc(k)}">${l} <small>${cnt(k)}</small></button>`; return `<div class="chips">${b('', 'All')}${b('FG:*', 'Finished goods')}${fgs.map(x => b('FG:' + x, '↳ ' + F.esc(x))).join('')}${['Raw Material', 'Accessory', 'Packing'].map(c => b(c, c)).join('')}${b('MISC:*', 'Miscellaneous')}${ms.map(x => b('MISC:' + x, '↳ ' + F.esc(x))).join('')}</div>`; };
  F.bomLineCost = b => b.mode === 'amt' ? (b.amt || 0) : Math.round(F.avgCost(b.item, b.variant) * b.qty * (1 + (b.waste || 0) / 100));
  F.miscRateOf = it => { if (!it || it.cat !== F.FG) return 0; if (it.miscRate != null) return it.miscRate; const c = (F.setting('miscCat') || {})[it.sub || 'Other']; return c || 0; };
  F.bomCostPair = it => F.sum(it.bom || [], b => F.bomLineCost(b)) + F.miscRateOf(it);

  /* ======================= ITEMS ======================= */
  F.route('items', {
    title: 'Items & BOM', render() {
      const s = F.st('items', { g: '', q: '' }), all = F.rows('mst_items').sort((a, b) => String(a.code).localeCompare(String(b.code)));
      const groups = [...new Set(all.map(grpOf))].sort();
      const rows = all.filter(i => F.catMatch(s.g, i) && (s.act === 'all' || i.active !== false));
      const m = F.stockMap();
      const stk = i => { const vs = F.rows('mst_variants').filter(v => v.item === i.id); return vs.length ? F.sum(vs, v => (m[F.key(i.id, v.id)] || { qty: 0 }).qty) + F.q3((m[F.key(i.id, '')] || { qty: 0 }).qty) : (m[F.key(i.id, '')] || { qty: 0 }).qty; };
      return F.head('Items & Bill of Materials', `<button class="btn p" data-act="itemNew">+ New item</button><button class="btn" data-act="itemCsv">Import CSV</button>`, 'Materials, accessories, packing, miscellaneous stock items and finished-good articles with colour packs and per-pair BOM.')
        + F.catChips('itemsChip', s.g, all.filter(i => s.act === 'all' || i.active !== false)) + `<div class="pbar">
           <select data-on="itemsA" style="width:auto"><option value="">Active only</option><option value="all" ${s.act === 'all' ? 'selected' : ''}>Include inactive</option></select></div>`
        + F.table([
          ['Code', i => `${(i.pics && i.pics[0]) || i.photo ? `<img class="lthumb" src="${F.esc((i.pics && i.pics[0] && i.pics[0].thumb) || i.photo)}">` : ''}<b>${F.esc(i.code)}</b>${i.active === false ? ' ' + F.badge('inactive', 'r') : ''}`],
          ['Name', i => F.esc(i.name)],
          ['Group', i => F.esc(grpOf(i))],
          ['Unit', i => i.cat === F.FG ? 'Pack of ' + (i.pack || 0) : F.esc(i.unit)],
          ['On hand', i => F.qf(stk(i)), 'r'],
          ['Avg cost', i => i.cat === F.FG ? (F.stock(i.id, '').qty || F.rows('mst_variants').some(v => v.item === i.id) ? F.m(Math.round(F.sum(F.rows('mst_variants').filter(v => v.item === i.id), v => F.stock(i.id, v.id).value) / Math.max(1, F.sum(F.rows('mst_variants').filter(v => v.item === i.id), v => F.stock(i.id, v.id).qty)))) + '<small class="muted">/pack</small>' : '') : F.m(F.avgCost(i.id, '')), 'r'],
          ['Last purchase', i => i.cat === F.FG ? '' : (i.buyPrice ? F.m(i.buyPrice) + (i.lastBuy ? `<br><small class="muted">${F.fd(i.lastBuy)}</small>` : '') : ''), 'r'],
          ['BOM / pair', i => i.cat === F.FG ? ((i.bom || []).length ? `${(i.bom || []).length} lines · ${F.m(F.bomCostPair(i))}` : '<span class="bad">no BOM</span>') : '', 'r'],
          ['', i => `<button class="btn sm edit" data-act="itemEdit" data-id="${i.id}">Edit</button>${i.cat === F.FG ? ` <button class="btn sm edit" data-act="bomEdit" data-id="${i.id}">BOM</button>` : ''}`]
        ], rows, { empty: 'No items yet.', emptyBtn: '<button class="btn p" data-act="itemNew">+ New item</button>' });
    }
  });
  F.act.itemsChip = k => { F.st('items').g = k; F.render(); };
  F.on.itemsG = t => { F.st('items').g = t.value; F.render(); };
  F.on.itemsA = t => { F.st('items').act = t.value; F.render(); };
  F.act.itemNew = () => F.act.itemEdit();
  F.act.itemEdit = id => {
    const it = id ? F.item(id) : { cat: 'Raw Material', unit: 'Pcs', active: true }, fg = it.cat === F.FG;
    const vs = id ? F.rows('mst_variants').filter(v => v.item === id) : [];
    const sups = F.partyItems('supplier');
    F.modal(id ? 'Edit ' + it.code : 'New item', `
      <div class="row3">${F.fld('Category', F.sel('it_cat', F.CATS, it.cat, { on: 'itCat' }))}${F.fld('Item code *', F.inp('it_code', it.code, { ph: fg ? 'Article no e.g. F001' : 'e.g. RM-EVA-01', ro: !!id && used(id) }))}${F.fld('Name *', F.inp('it_name', it.name))}</div>
      <div id="it_fg" ${fg ? '' : 'hidden'}>
        <div class="row3">${F.fld('Finished-good category', F.sel('it_sub', fgCats(it.sub), it.sub))}${F.fld('Size run (one pack)', F.inp('it_run', it.sizeRun, { ph: '36-41 or 6,7,7,8,8,9' }))}${F.fld('Selling price per pack (Rs)', F.inp('it_price', it.price ? F.dc(it.price) : '', { type: 'number', step: '0.01' }))}</div>
        <div class="row2">${F.fld('Colours (comma separated) — one colour pack + barcode each', F.inp('it_cols', vs.map(v => v.color).join(', '), { ph: 'Black, Brown, Blue' }))}${F.fld('Standard cost per pair (Rs, for quotes only)', F.inp('it_cost', it.cost ? F.dc(it.cost) : '', { type: 'number', step: '0.01' }))}</div>
        <p class="muted sm">Stock, jobs, deliveries and invoices use <b>packs</b> per article + colour. Pairs per pack = number of sizes in the run. The BOM is per <b>pair</b>.</p>
      </div>
      <div id="it_mat" ${fg ? 'hidden' : ''}>
        <div class="row4">${F.fld('Unit', F.sel('it_unit', F.setting('units'), it.unit))}${F.fld('Last purchase price / unit (Rs)', F.inp('it_buy', it.buyPrice ? F.dc(it.buyPrice) : '', { type: 'number', step: '0.01' }) + `<small class="muted">${it.lastBuy ? 'from the last GRN / bill, ' + F.fd(it.lastBuy) + ' · ' : ''}each new purchase updates it; a cancelled one puts the earlier price back${it.id && F.stock && (F.stock(it.id, '').qty > 0) ? ' · stock average now ' + F.m(F.avgCost(it.id, '')) : ''}</small>`)}${F.fld('Re-order level', F.inp('it_min', it.min || '', { type: 'number' }))}${F.fld('Barcode', F.inp('it_bc', it.barcode || ''))}</div>
        <div class="row2"><div id="it_misc" ${it.cat === 'Miscellaneous' ? '' : 'hidden'}>${F.fld('Miscellaneous sub-category', `<input id="it_msub" list="it_msubs" value="${F.esc(it.sub || '')}" placeholder="Thread, Glue, Labels…"><datalist id="it_msubs">${miscSubs().map(s => `<option value="${F.esc(s)}">`).join('')}</datalist>`)}</div>
        ${F.fld('Usual supplier', F.combo('it_sup', sups, it.supplier || '', { ph: 'optional' }))}</div>
        ${F.fld('Specification / notes', F.inp('it_spec', it.spec || ''))}
      </div>
      <label class="sm"><input type="checkbox" id="it_act" ${it.active !== false ? 'checked' : ''}> Active</label>`,
      `${id && !used(id) ? '<button class="btn d" data-act="itemDel" data-id="' + id + '">Delete</button>' : ''}<button class="btn" data-act="close">Cancel</button><button class="btn p" data-act="itemSave" data-id="${id || ''}">Save</button>`, 'md');
  };
  F.on.itCat = t => { const fg = t.value === F.FG; F.$('it_fg').hidden = !fg; F.$('it_mat').hidden = fg; F.$('it_misc').hidden = t.value !== 'Miscellaneous'; };
  F.act.itemSave = id => F.once('itemSave', async () => {
    const cat = F.val('it_cat'), fg = cat === F.FG, code = F.val('it_code'), name = F.val('it_name');
    if (!code || !name) return F.toast('Code and name are required', 'err');
    if (F.rows('mst_items').some(i => i.id !== id && String(i.code).toLowerCase() === code.toLowerCase())) return F.toast('Code ' + code + ' already exists', 'err');
    const it = id ? F.clone(F.item(id)) : { id: F.uid(), bom: [] };
    if (id && it.cat !== cat && used(id) && (it.cat === F.FG) !== fg) return F.toast('This item has stock history; it cannot change between finished good and material', 'err');
    const run = fg ? F.expandSizes(F.val('it_run')) : [];
    if (fg && !run.length) return F.toast('Enter the size run of one pack, e.g. 36-41', 'err');
    Object.assign(it, { code, name, cat, active: F.chk('it_act') });
    if (fg) Object.assign(it, { sub: F.val('it_sub'), sizeRun: run.join(','), pack: run.length, unit: 'Pack', price: F.c(F.val('it_price')), cost: F.c(F.val('it_cost')) });
    else Object.assign(it, { sub: cat === 'Miscellaneous' ? (F.val('it_msub') || 'General') : '', unit: F.val('it_unit'), buyPrice: F.c(F.val('it_buy')), min: parseFloat(F.val('it_min')) || 0, barcode: F.val('it_bc'), supplier: F.val('it_sup'), spec: F.val('it_spec'), pack: 0, sizeRun: '' });
    F.hooks.beforeItemSave && F.hooks.beforeItemSave(it);
    const t = F.tx(); t.put('mst_items', it); t.audit(id ? 'update' : 'create', 'mst_items', code, name);
    if (fg) {
      const want = F.val('it_cols').split(',').map(x => x.trim()).filter(Boolean), have = F.rows('mst_variants').filter(v => v.item === it.id);
      for (const c of want) if (!have.some(v => v.color.toLowerCase() === c.toLowerCase())) {
        const n = (F.get('sys_counters', 'BC') || { n: 0 }).n; t.no('BC');
        t.put('mst_variants', { item: it.id, color: c, sku: code + '-' + c.replace(/\s+/g, '').slice(0, 4).toUpperCase(), barcode: ean(t, n + 1 + t.ops.filter(o => o.col === 'mst_variants').length), active: true });
      }
      have.forEach(v => { const on = want.some(c => c.toLowerCase() === v.color.toLowerCase()); if ((v.active !== false) !== on) t.put('mst_variants', Object.assign(F.clone(v), { active: on })); });
    }
    try { await t.commit(); F.close(); F.render(); F.toast('Item saved', 'ok'); } catch (e) { F.toast(e.message, 'err'); }
  });
  F.act.itemDel = id => F.run('itemDel', t => { const it = F.item(id); if (used(id)) throw new Error('Item has history; mark it inactive instead'); t.del('mst_items', id); F.rows('mst_variants').filter(v => v.item === id).forEach(v => t.del('mst_variants', v.id)); t.audit('delete', 'mst_items', it.code); }, 'Deleted').then(ok => { if (ok) { F.close(); F.render(); } });

  /* ---------- BOM (per pair) ---------- */
  const matItems = () => F.skuItems(i => i.cat !== F.FG);
  F.act.bomEdit = id => {
    const it = F.item(id), inBom = new Set((it.bom || []).map(b => b.item));
    const items = () => F.skuItems(i => i.cat !== F.FG && (i.cat !== 'Miscellaneous' || inBom.has(i.id)));
    const rows = (it.bom || []).filter(b => b.mode !== 'amt').map(b => ({ sku: b.item + '|' + (b.variant || ''), qty: b.qty, waste: b.waste || 0 }));
    const lc = r => !r.sku || !r.qty ? 0 : Math.round(F.avgCost(...r.sku.split('|')) * r.qty * (1 + (r.waste || 0) / 100));
    const catRate = (F.setting('miscCat') || {})[it.sub || 'Other'], own = it.miscRate != null;
    F.S._bomMisc = own ? it.miscRate : null;
    const misc = () => { const v = F.$('bm_misc'); return v && v.value !== '' ? Math.round(parseFloat(v.value) * 100) : (catRate || 0); };
    const foot = rs => { const mat = F.sum(rs, lc), mi = misc(); return `<div class="totbox"><div><span>Materials / pair</span><b>${F.m(mat)}</b></div><div><span>Miscellaneous / pair</span><b>${F.m(mi)}</b></div><div><span>Material cost per pair</span><b>${F.m(mat + mi)}</b></div><div><span>Per pack (${it.pack} pairs)</span><b>${F.m(it.pack * (mat + mi))}</b></div></div>`; };
    F.modal('Bill of materials — ' + it.code + ' ' + it.name, `<p class="note"><b>Materials per pair.</b> One pack = ${it.pack || 0} pairs (${F.esc(it.sizeRun || '')}). Add what you can measure: sheets, straps, thread, glue, cartons (1/6 per pair)…</p>`
      + F.grid('bom', [
        { k: 'sku', h: 'Material / accessory / packing', t: 'sku', items, w: '50%' },
        { k: 'qty', h: 'Qty per pair', t: 'num' },
        { k: 'waste', h: 'Wastage %', t: 'num' },
        { k: 'c', h: 'Cost / pair', t: 'calc', f: r => r.sku && r.qty ? F.m(lc(r)) : '' }
      ], rows, { foot })
      + `<div class="miscbox"><div><b>🧷 Miscellaneous — Rs per pair</b><p class="muted sm">Nylon bags, pins, tags and other small things you can't measure per pair. Just give an amount; it is charged to every job of this article from the misc stock. The <b>Miscellaneous</b> screen tells you later if the amount is right.</p></div>
        <div class="mrow"><label>Rs per pair <input id="bm_misc" type="number" step="0.01" min="0" value="${own ? F.dc(it.miscRate) : ''}" placeholder="${catRate != null ? F.dc(catRate) + ' (category)' : '0.00'}" data-on="bomMisc" data-live="1"></label><small class="muted">${catRate != null ? 'Blank = use the ' + F.esc(it.sub || '') + ' category amount Rs ' + F.m(catRate) : 'Blank = no miscellaneous charge'}</small></div></div>
      <p class="muted sm">Materials use today's weighted-average cost (or the purchase price when there is no stock).</p>`,
      `<button class="btn" data-act="bomCopy" data-id="${id}">Copy to other articles…</button><button class="btn" data-act="close">Cancel</button><button class="btn p" data-act="bomSave" data-id="${id}">Save BOM</button>`, 'lg');
  };
  F.on.bomMisc = () => { const f = F.$('gf_bom'); if (f) f.innerHTML = F.G.bom.foot(F.G.bom.rows); };
  const readBom = () => { const out = []; for (const r of F.G.bom.rows) { if (!r.sku && !r.qty) continue; if (!r.sku || !(r.qty > 0)) throw new Error('Every BOM line needs a material and a quantity'); const [item, variant] = r.sku.split('|'); if (out.some(b => b.item === item && b.variant === variant)) throw new Error(F.skuLabel(item, variant) + ' appears twice'); out.push({ item, variant, qty: Math.round(r.qty * 100000) / 100000, waste: r.waste || 0 }); } return out; };
  F.act.bomSave = id => { let bom; try { bom = readBom(); } catch (e) { return F.toast(e.message, 'err'); } const mv = F.$('bm_misc') ? F.$('bm_misc').value : ''; if (mv !== '' && !(parseFloat(mv) >= 0)) return F.toast('Miscellaneous amount must be 0 or more', 'err'); F.run('bom', t => { const it = Object.assign(F.clone(F.item(id)), { bom }); if (mv === '') delete it.miscRate; else it.miscRate = Math.round(parseFloat(mv) * 100); t.put('mst_items', it); t.audit('update', 'BOM', it.code, bom.length + ' lines' + (it.miscRate != null ? ' · misc ' + F.m(it.miscRate) + '/pair' : '')); }, 'BOM saved').then(ok => { if (ok) { F.close(); F.render(); } }); };
  F.act.bomCopy = id => {
    let bom; try { bom = readBom(); } catch (e) { return F.toast(e.message, 'err'); }
    if (!bom.length) return F.toast('Add lines first', 'err');
    F.S._bomCopy = { id, bom };
    const others = F.rows('mst_items').filter(i => i.cat === F.FG && i.id !== id && i.active !== false).sort((a, b) => a.code.localeCompare(b.code));
    F.modal('Copy BOM', `<p class="muted">Overwrite the BOM of the selected articles with this BOM (${bom.length} lines).</p>` + others.map(o => `<label class="sm" style="display:block;padding:4px 0"><input type="checkbox" class="bcp" value="${o.id}"> <b>${F.esc(o.code)}</b> ${F.esc(o.name)} ${(o.bom || []).length ? '<span class="muted">(has BOM)</span>' : ''}</label>`).join(''), `<button class="btn" data-act="close">Cancel</button><button class="btn p" data-act="bomCopyGo">Copy</button>`);
  };
  F.act.bomCopyGo = () => { const ids = F.$$('.bcp:checked').map(x => x.value), { id, bom } = F.S._bomCopy; if (!ids.length) return F.toast('Select articles', 'err'); F.run('bomCopy', t => { t.put('mst_items', Object.assign(F.clone(F.item(id)), { bom })); ids.forEach(i => t.put('mst_items', Object.assign(F.clone(F.item(i)), { bom: F.clone(bom) }))); t.audit('update', 'BOM', 'copy', ids.length + ' articles'); }, 'BOM copied to ' + ids.length + ' articles').then(ok => { if (ok) { F.close(); F.render(); } }); };

  F.act.itemCsv = () => F.modal('Import items from CSV', `<p class="muted sm">Columns: code, name, category (Raw Material / Accessory / Packing / Miscellaneous / Finished Good), sub, unit, buy_price, sell_price, size_run, colours (separated by ;), min. Existing codes are skipped.</p><input type="file" id="it_csv" accept=".csv"><button class="btn sm" data-act="itemCsvT">Download template</button>`, '<button class="btn" data-act="close">Cancel</button><button class="btn p" data-act="itemCsvGo">Import</button>');
  F.act.itemCsvT = () => F.download('items-template.csv', F.csv([['code', 'name', 'category', 'sub', 'unit', 'buy_price', 'sell_price', 'size_run', 'colours', 'min'], ['RM-EVA', 'EVA sheet 10mm', 'Raw Material', '', 'Sheet', '850', '', '', '', '20'], ['F001', 'Flat slipper', 'Finished Good', 'Flat', 'Pack', '', '2400', '6,7,7,8,8,9', 'Black;Brown', '']]));
  F.act.itemCsvGo = () => { const f = F.$('it_csv').files[0]; if (!f) return F.toast('Choose a file', 'err'); const r = new FileReader(); r.onload = () => { const rows = F.parseCsv(r.result), h = rows.shift().map(x => x.trim().toLowerCase()), g = (row, k) => (row[h.indexOf(k)] || '').trim(); F.run('itemCsv', t => { let n = 0; rows.forEach(row => { const code = g(row, 'code'); if (!code || F.rows('mst_items').some(i => i.code === code)) return; const cat = F.CATS.includes(g(row, 'category')) ? g(row, 'category') : 'Raw Material', fg = cat === F.FG, run = fg ? F.expandSizes(g(row, 'size_run')) : []; const it = t.put('mst_items', { code, name: g(row, 'name') || code, cat, sub: g(row, 'sub'), unit: fg ? 'Pack' : (g(row, 'unit') || 'Pcs'), buyPrice: F.c(g(row, 'buy_price')), price: F.c(g(row, 'sell_price')), sizeRun: run.join(','), pack: run.length, min: parseFloat(g(row, 'min')) || 0, bom: [], active: true }); if (fg) g(row, 'colours').split(';').map(x => x.trim()).filter(Boolean).forEach(c => t.put('mst_variants', { item: it.id, color: c, sku: code + '-' + c.slice(0, 4).toUpperCase(), barcode: '', active: true })); n++; }); t.audit('import', 'mst_items', 'CSV', n + ' items'); }, 'Items imported').then(ok => { if (ok) { F.close(); F.render(); } }); }; r.readAsText(f); };

  /* ======================= CUSTOMERS & SUPPLIERS ======================= */
  const partyScreen = type => () => {
    const list = F.rows('mst_parties').filter(p => p.type === type || p.type === 'both').sort((a, b) => a.name.localeCompare(b.name));
    const bal = p => type === 'customer' ? F.custBal(p.id) : F.suppBal(p.id);
    const chq = p => F.live('bnk_cheques').filter(c => c.party === p.id && F.chqOpen(c) && c.kind === (type === 'customer' ? 'received' : 'issued'));
    const tot = F.sum(list, bal);
    return F.head(type === 'customer' ? 'Customers' : 'Suppliers', `<button class="btn p" data-act="partyNew" data-id="${type}">+ New ${type}</button>`, type === 'customer' ? 'Balances = invoices − receipts − returns (cheques in hand shown separately).' : 'Balances = bills − payments − returns (cheques issued but not yet presented are already paid in the books).')
      + `<div class="kpis">${F.kpi(type === 'customer' ? 'Total receivable' : 'Total payable', F.rs(tot))}${F.kpi('Accounts', list.length)}${F.kpi(type === 'customer' ? 'Cheques in hand' : 'Cheques issued (PDC)', F.rs(F.sum(list, p => F.sum(chq(p), c => c.amount))))}</div>`
      + F.table([
        ['Code', p => F.esc(p.code || '')], ['Name', p => `<a href="#/ledgers?p=${p.id}">${F.esc(p.name)}</a>${p.active === false ? ' ' + F.badge('inactive', 'r') : ''}`], ['Phone', p => F.esc(p.phone || '')],
        ['Credit', p => (p.creditDays ? p.creditDays + ' days' : '') + (p.creditLimit ? ' · limit ' + F.m(p.creditLimit) : '')],
        ['PDC', p => { const c = F.sum(chq(p), c => c.amount); return c ? F.m(c) : ''; }, 'r'],
        ['Balance', p => { const b = bal(p); return `<b class="${b < 0 ? 'good' : ''}">${F.m(b)}</b>`; }, 'r', rs => F.m(F.sum(rs, bal))],
        ['', p => `<button class="btn sm edit" data-act="partyEdit" data-id="${p.id}">Edit</button> <button class="btn sm" data-act="stmt" data-id="${p.id}">Statement</button>`]
      ], list, { empty: 'No ' + type + 's yet.' });
  };
  F.route('customers', { title: 'Customers', render: partyScreen('customer') });
  F.route('suppliers', { title: 'Suppliers', render: partyScreen('supplier') });
  F.act.partyNew = type => F.act.partyEdit(null, null, null, type);
  F.act.partyEdit = (id, el, ev, type) => {
    const p = id ? F.party(id) : { type: type || 'customer', active: true };
    F.modal(id ? 'Edit ' + p.name : 'New ' + p.type, `<div class="row2">${F.fld('Name *', F.inp('pt_name', p.name))}${F.fld('Type', F.sel('pt_type', [['customer', 'Customer'], ['supplier', 'Supplier'], ['both', 'Customer & supplier']], p.type))}</div>
      <div class="row3">${F.fld('Phone', F.inp('pt_ph', p.phone || ''))}${F.fld('Email', F.inp('pt_em', p.email || ''))}${F.fld('VAT / BR no', F.inp('pt_vat', p.vatNo || ''))}</div>
      ${F.fld('Address', F.inp('pt_addr', p.address || ''))}<div class="row3">${F.fld('Credit days', F.inp('pt_days', p.creditDays || '', { type: 'number' }))}${F.fld('Credit limit (Rs)', F.inp('pt_lim', p.creditLimit ? F.dc(p.creditLimit) : '', { type: 'number' }))}${F.fld('Default markup % (customers)', F.inp('pt_mk', p.markup ?? '', { type: 'number' }))}</div>
      <label class="sm"><input type="checkbox" id="pt_act" ${p.active !== false ? 'checked' : ''}> Active</label>`, `<button class="btn" data-act="close">Cancel</button><button class="btn p" data-act="partySave" data-id="${id || ''}">Save</button>`, 'md');
  };
  F.act.partySave = id => {
    const name = F.val('pt_name'); if (!name) return F.toast('Name required', 'err');
    if (F.rows('mst_parties').some(p => p.id !== id && p.name.toLowerCase() === name.toLowerCase())) return F.toast('A party with this name exists', 'err');
    F.run('party', t => { const p = id ? F.clone(F.party(id)) : { code: t.no('P') }; Object.assign(p, { name, type: F.val('pt_type'), phone: F.val('pt_ph'), email: F.val('pt_em'), vatNo: F.val('pt_vat'), address: F.val('pt_addr'), creditDays: parseInt(F.val('pt_days')) || 0, creditLimit: F.c(F.val('pt_lim')), markup: F.val('pt_mk') === '' ? null : parseFloat(F.val('pt_mk')), active: F.chk('pt_act') }); F.hooks.beforePartySave && F.hooks.beforePartySave(p); t.put('mst_parties', p); t.audit(id ? 'update' : 'create', 'mst_parties', p.code, name); }).then(ok => { if (ok) { F.close(); F.render(); } });
  };
  /* printable statement */
  F.act.stmt = id => {
    const p = F.party(id), cust = p.type !== 'supplier', from = F.fyStart(), accs = cust ? ['1200', '2400'] : ['2000', '1260'];
    const sign = cust ? 1 : -1, open = sign * F.drBal({ p: id, accs, to: F.addDays(from, -1) });
    let run = open; const rows = F.ledger({ p: id, accs, from }).map(l => { run += sign * (l.dr - l.cr); return `<tr><td>${F.fd(l.date)}</td><td>${F.esc((l.je.src && l.je.src.no) || l.je.no)}</td><td>${F.esc(l.je.narr)}</td><td class="r">${l.dr ? F.m(l.dr) : ''}</td><td class="r">${l.cr ? F.m(l.cr) : ''}</td><td class="r">${F.m(run)}</td></tr>`; }).join('');
    F.print('Statement of Account', `<p><b>${F.esc(p.name)}</b><br>${F.esc(p.address || '')}</p><p class="muted">From ${F.fd(from)} to ${F.fd(F.today())}</p><table><tr><th>Date</th><th>Ref</th><th>Details</th><th class="r">Debit</th><th class="r">Credit</th><th class="r">Balance</th></tr><tr><td colspan="5">Opening balance</td><td class="r">${F.m(open)}</td></tr>${rows}<tr class="tot"><td colspan="5">Balance ${cust ? 'due from you' : 'due to you'}</td><td class="r">${F.m(run)}</td></tr></table>`);
  };

  /* ======================= EMPLOYEES =======================
     Pay categories exactly as the old system:
       daily    = Wage worker: day rate × attendance (+ piece work), paid in weekly / fortnightly / daily wage runs
       piece    = Wage worker with no day rate (piece work only), paid in wage runs
       dailysal = Daily-salaried: paid with daily salary records (from–to days)
       monthly  = Monthly-salaried: salary + allowance in the monthly run, fixed advance instalment
     "Also does piece work" lets salaried staff earn piece work, paid in the wage runs.
     "Charged to" decides where the pay goes: direct production, factory overhead, admin or sales. */
  F.PAYT = { daily: 'Wage worker (day rate + piece)', piece: 'Piece-rate worker (no day rate)', dailysal: 'Daily-salaried', weekly: 'Weekly-salaried (fixed salary per week)', monthly: 'Monthly-salaried' };
  F.PAYSHORT = { daily: 'Wage', piece: 'Piece', dailysal: 'Daily sal.', weekly: 'Weekly sal.', monthly: 'Monthly' };
  F.CHARGE = { direct: 'Direct production labour', oh: 'Factory overhead (supervisors, indirect)', adm: 'Administration', sales: 'Sales & distribution' };
  F.DEPTS = ['Production', 'Administration', 'Sales'];
  F.isWageWorker = e => e.payType === 'daily' || e.payType === 'piece';
  F.doesPiece = e => F.isWageWorker(e) || !!e.piece;
  /* rate / allowance in force on a date (salary history) */
  /* pay versions: [{from, payType, rate, allowance}] — the first one has from '' (since joining); each later one applies from its date.
     Built from the old "rateHistory" (old values valid before a date) when an employee has no versions yet. */
  F.payVersions = e => { if (!e) return []; if (Array.isArray(e.rates) && e.rates.length) return e.rates.slice().sort((a, b) => (a.from || '').localeCompare(b.from || ''));
    const h = (e.rateHistory || []).filter(x => x.from).sort((a, b) => a.from.localeCompare(b.from)), cur = { payType: e.payType, rate: e.rate || 0, allowance: e.allowance || 0 };
    if (!h.length) return [Object.assign({ from: '' }, cur)];
    return h.map((x, i) => ({ from: i ? h[i - 1].from : '', payType: x.payType || e.payType, rate: x.rate || 0, allowance: x.allowance || 0 })).concat([Object.assign({ from: h[h.length - 1].from }, cur)]); };
  const hOn = (e, d, k) => { const V = F.payVersions(e); let v = V[0]; V.forEach(x => { if (!x.from || x.from <= d) v = x; }); return v && v[k] != null ? v[k] : e[k]; };
  /* old-style history kept in step for anything that still reads it */
  const histOf = V => V.slice(1).map((v, i) => ({ from: v.from, payType: V[i].payType, rate: V[i].rate, allowance: V[i].allowance || 0 }));
  F.payTypeOn = (e, d) => hOn(e, d || F.today(), 'payType') || e.payType;
  F.rateOn = (e, d) => hOn(e, d || F.today(), 'rate') || 0;
  F.allowOn = (e, d) => hOn(e, d || F.today(), 'allowance') || 0;
  const pb = e => `<span class="bd ${{ daily: '', piece: 'y', dailysal: 'b', weekly: 'b', monthly: 'g' }[e.payType] || ''}">${F.PAYSHORT[e.payType] || e.payType}</span>${e.piece && !F.isWageWorker(e) ? ' <span title="also does piece work">🧵</span>' : ''}`;
  F.payBadge = pb;
  F.route('employees', {
    title: 'Employees', render() {
      const s = F.st('employees', { f: '' }), all = F.rows('mst_employees').sort((a, b) => (a.code || '').localeCompare(b.code || '')), list = all.filter(e => !s.f || e.payType === s.f || (s.f === 'pieceflag' && F.doesPiece(e)));
      const cnt = f => all.filter(e => e.active !== false && (f === 'pieceflag' ? F.doesPiece(e) : e.payType === f)).length;
      return F.head('Employees', `<button class="btn p" data-act="empNew">+ New employee</button>`, 'Pay category decides HOW the person is paid; "charged to" decides WHERE the cost goes.')
        + `<div class="kpis">${F.kpi('Wage workers', cnt('daily') + cnt('piece'), 'weekly wage runs')}${F.kpi('Daily-salaried', cnt('dailysal'), 'daily salary records')}${F.kpi('Weekly-salaried', cnt('weekly'), 'in the weekly wage runs')}${F.kpi('Monthly-salaried', cnt('monthly'), 'monthly run')}${F.kpi('Do piece work', cnt('pieceflag'), 'paid in wage runs')}</div>`
        + `<div class="chips">${[['', 'All'], ['daily', 'Wage workers'], ['piece', 'Piece only'], ['dailysal', 'Daily-salaried'], ['weekly', 'Weekly-salaried'], ['monthly', 'Monthly'], ['pieceflag', '🧵 Piece work']].map(([k, l]) => `<button class="chip ${s.f === k ? 'on' : ''}" data-act="empF" data-id="${k}">${l}</button>`).join('')}</div>`
        + F.table([
          ['Code', p => F.esc(p.code)], ['Name', p => `<a href="#/ledgers?e=${p.id}">${F.esc(p.name)}</a>${p.active === false ? ' ' + F.badge('left', 'r') : ''}`], ['Pay', pb], ['Rate', p => p.payType === 'piece' ? 'piece only' : F.m(p.rate) + (p.payType === 'monthly' ? '/month' : '/day') + (p.allowance ? ' + ' + F.m(p.allowance) : ''), 'r'],
          ['Charged to', p => F.esc((F.CHARGE[p.target || 'direct'] || '').split(' (')[0])], ['EPF', p => p.epf ? '✓' : ''],
          ['Advance', p => { const b = F.advBal(p.id); return b ? F.m(b) + (p.advInstall ? `<br><small class="muted">${F.m(p.advInstall)}/month</small>` : '') : ''; }, 'r'], ['Loan', p => { const b = F.loanBal(p.id); return b ? F.m(b) : ''; }, 'r'], ['Owed to them', p => { const b = -F.drBal({ e: p.id, accs: ['2200', '2210'] }); return b ? F.m(b) : ''; }, 'r'],
          ['', p => `<button class="btn sm edit" data-act="empEdit" data-id="${p.id}">Edit</button>`]
        ], list, { empty: 'No employees.' });
    }
  });
  F.act.empF = f => { F.st('employees').f = f; F.render(); };
  F.act.empNew = () => F.act.empEdit();
  F.act.empEdit = id => {
    const p = id ? F.emp(id) : { payType: 'daily', dept: 'Production', target: 'direct', epf: true, active: true, join: '' };
    F.modal(id ? 'Edit ' + p.name : 'New employee', `<div class="row3">${F.fld('Name *', F.inp('em_name', p.name))}${F.fld('NIC', F.inp('em_nic', p.nic || ''))}${F.fld('Phone', F.inp('em_ph', p.phone || ''))}</div>
      <div class="row3">${F.fld('Pay category', F.sel('em_pt', Object.entries(F.PAYT), p.payType, { on: 'emPt' }))}${F.fld('<span id="em_rl">Rate</span> (Rs)', F.inp('em_rate', p.rate ? F.dc(p.rate) : '', { type: 'number' }))}${F.fld('Fixed monthly allowance (Rs)', F.inp('em_allow', p.allowance ? F.dc(p.allowance) : '', { type: 'number' }))}</div>
      <div class="row3">${F.fld('Department', F.sel('em_dept', F.DEPTS, p.dept))}${F.fld('Pay charged to', F.sel('em_tg', Object.entries(F.CHARGE), p.target || 'direct'))}${F.fld('Advance instalment / month (Rs)', F.inp('em_inst', p.advInstall ? F.dc(p.advInstall) : '', { type: 'number' }))}</div>
      ${id ? `<div class="row3">${F.fld('Rate change applies from', F.inp('em_eff', F.today(), { type: 'date' }))}<div class="muted sm" style="grid-column:span 2;align-self:center">If you change the rate or allowance, pay for work before this date keeps the old rate (salary history).</div></div>` : ''}
      <div class="row3">${F.fld('Joined (first day — can be blank)', F.inp('em_join', p.join || '', { type: 'date' }))}${F.fld('Last working day (leaving)', F.inp('em_left', p.left || '', { type: 'date' }))}${F.fld('EPF number', F.inp('em_epfno', p.epfNo || ''))}${F.fld('Bank & account (salary transfer)', F.inp('em_bank', p.bank || ''))}</div>
      <label class="sm" id="em_pcw"><input type="checkbox" id="em_pc" ${p.piece ? 'checked' : ''}> 🧵 Also does piece-rate production work (paid in the weekly wage runs, separate from the salary)</label><br>
      <label class="sm"><input type="checkbox" id="em_epf" ${p.epf ? 'checked' : ''}> EPF / ETF member</label> &nbsp; <label class="sm"><input type="checkbox" id="em_act" ${p.active !== false ? 'checked' : ''}> Active</label>
      ${id && F.payVersions(p).length > 1 ? (PV => `<h3 style="margin-top:12px">Pay history</h3>${F.table([['Applies from', (v, i) => v.from ? F.fd(v.from) : 'start'], ['Until', v => { const nx = PV[PV.indexOf(v) + 1]; return nx ? F.fd(F.addDays(nx.from, -1)) : '<b>now</b>'; }], ['Category', v => F.PAYSHORT[v.payType] || v.payType], ['Rate', v => F.m(v.rate), 'r'], ['Allowance', v => F.m(v.allowance || 0), 'r'], ['', v => v.from ? `<button class="btn sm danger" data-act="emVerDel" data-id="${id}|${v.from}" title="Remove this change">✕</button>` : '']], PV, { filter: false })}<p class="muted sm">To fix a wrong date: enter the same rate with the right date in "Rate change applies from" and save — the latest change moves to that date. ✕ removes a change (the rate before it applies again).</p>`)(F.payVersions(p)) : ''}
      <div class="note" id="em_help"></div>`,
      `<button class="btn" data-act="close">Cancel</button><button class="btn p" data-act="empSave" data-id="${id || ''}">Save</button>`, 'md');
    F.on.emPt(F.$('em_pt'));
  };
  F.on.emPt = t => { const v = t.value; F.$('em_rl').textContent = v === 'monthly' ? 'Monthly salary' : v === 'weekly' ? 'Weekly salary' : v === 'piece' ? 'Day rate (none)' : 'Daily rate'; F.$('em_rate').disabled = v === 'piece'; F.$('em_pcw').hidden = v === 'daily' || v === 'piece'; F.$('em_help').innerHTML = { daily: 'Paid in <b>Wage runs</b> (weekly / fortnightly / daily): attendance days × daily rate + OT + all unpaid piece work.', piece: 'Paid in <b>Wage runs</b> for piece work only. No attendance pay.', weekly: 'Paid in <b>Wage runs</b> (weekly / fortnightly): the weekly salary for each week of the run, minus no-pay days from attendance (salary ÷ 6 per day), plus OT. A week is never paid twice. Piece work (if ticked) is added in the same run.', dailysal: 'Paid with <b>Daily salary records</b> for a range of days, at once from cash or bank. Piece work (if ticked) is paid in the wage runs.', monthly: 'Paid in the <b>Monthly salary run</b>: salary + allowance − no-pay days, OT, bonus, advance instalment, loan. Piece work (if ticked) is paid in the wage runs.' }[v]; };
  F.act.empSave = id => {
    const name = F.val('em_name'), pt = F.val('em_pt'), rate = pt === 'piece' ? 0 : F.c(F.val('em_rate'));
    if (!name) return F.toast('Name required', 'err');
    if (pt !== 'piece' && pt !== 'daily' && !rate) return F.toast('Enter the ' + (pt === 'monthly' ? 'monthly salary' : pt === 'weekly' ? 'weekly salary' : 'daily rate'), 'err');
    const nic = F.val('em_nic'); if (nic && F.rows('mst_employees').some(e => e.id !== id && e.nic === nic)) return F.toast('NIC already registered', 'err');
    F.run('emp', t => {
      const p = id ? F.clone(F.emp(id)) : { code: t.no('EMP') }, allow = F.c(F.val('em_allow')), eff = F.val('em_eff') || F.today();
      let V = id ? F.payVersions(p) : [], note = '';
      const cur = { payType: pt, rate, allowance: allow }, last = V[V.length - 1], same = last && last.payType === pt && (last.rate || 0) === rate && (last.allowance || 0) === allow;
      if (!id) V = [Object.assign({ from: '' }, cur)];
      else if (!same) { const keep = V.filter(v => !v.from || v.from < eff); if (keep.length < V.length) note = ' (later changes from ' + V.filter(v => v.from >= eff).map(v => F.fd(v.from)).join(', ') + ' replaced)'; V = keep.concat([Object.assign({ from: eff }, cur)]); if (V.length === 1) V[0].from = ''; note = 'pay from ' + F.fd(eff) + ': ' + F.m(rate) + note; }
      else if (last.from && last.from !== eff) { const prev = V[V.length - 2]; if (prev && prev.from && eff <= prev.from) throw new Error('That date is before the change of ' + F.fd(prev.from) + ' — remove that change first (✕ in Pay history)'); note = 'change date moved ' + F.fd(last.from) + ' → ' + F.fd(eff); V = V.slice(0, -1).concat([Object.assign({}, last, { from: eff })]); }
      const hist = histOf(V);
      Object.assign(p, { name, nic, phone: F.val('em_ph'), dept: F.val('em_dept'), payType: pt, rate, allowance: allow, target: F.val('em_tg'), advInstall: F.c(F.val('em_inst')), piece: pt === 'daily' || pt === 'piece' ? true : F.chk('em_pc'), join: F.val('em_join'), left: F.val('em_left') || '', epfNo: F.val('em_epfno'), bank: F.val('em_bank'), epf: F.chk('em_epf'), active: F.chk('em_act'), rateHistory: hist, rates: V });
      t.put('mst_employees', p); t.audit(id ? 'update' : 'create', 'mst_employees', p.code, name + (note ? ' — ' + note : ''));
    }).then(ok => { if (ok) { F.close(); F.render(); } });
  };
  F.act.emVerDel = key => { const [id, from] = key.split('|'), e = F.emp(id); if (!e) return; const V = F.payVersions(e), k = V.findIndex(v => v.from === from); if (k < 1) return;
    if (!F.ask('Remove the pay change of ' + F.fd(from) + ' (' + F.m(V[k].rate) + ')?\n\n' + (V[k - 1] ? 'From then on ' + F.m(V[k - 1].rate) + (k + 1 < V.length ? ' until ' + F.fd(F.addDays(V[k + 1].from, -1)) : '') + ' applies again.' : '') + '\nPay runs already posted do not change.')) return;
    F.run('emvd', t => { const N = V.filter((v, i) => i !== k), L = N[N.length - 1], p = Object.assign(F.clone(e), { rates: N, rateHistory: histOf(N), payType: L.payType, rate: L.rate, allowance: L.allowance || 0 }); t.put('mst_employees', p); t.audit('update', 'mst_employees', e.code, e.name + ' — pay change of ' + F.fd(from) + ' removed'); }, 'Pay change removed').then(ok => { if (ok) { F.close(); F.act.empEdit && F.act.empEdit(id); } });
  };
  /* expense account for a part of pay. kind: basic | ot | epf ; charge: direct | oh | adm | sales | <job> | split */
  F.payAcc = (e, kind, charge) => {
    const c = ['oh', 'adm', 'sales'].includes(charge) ? charge : (charge ? 'direct' : (e.target || (e.dept === 'Administration' ? 'adm' : e.dept === 'Sales' ? 'sales' : 'direct')));
    if (c === 'oh') return '5270';
    if (c === 'adm') return kind === 'epf' ? '6005' : '6000';
    if (c === 'sales') return '6105';
    if (e.payType === 'monthly' && kind !== 'ot') return '5135';   /* monthly production staff: salary and employer EPF/ETF together (part of the daily fixed rate) */
    if (kind === 'epf') return '5140';
    if (kind === 'ot') return '5150';
    return e.payType === 'monthly' ? '5135' : e.payType === 'dailysal' || e.payType === 'weekly' ? '5130' : '5120';
  };

  /* ======================= OPERATIONS & PIECE RATES ======================= */
  F.route('operations', {
    title: 'Operations & Piece Rates', render() {
      const ops = F.rows('mst_operations').sort((a, b) => (a.seq || 0) - (b.seq || 0));
      return F.head('Operations & piece rates', `<button class="btn p" data-act="opEdit">+ New operation</button>`, 'Rate per pair for each operation (cutting, stitching, pasting, packing…). An article can have its own rate.')
        + F.table([['#', o => o.seq || ''], ['Operation', o => F.esc(o.name)], ['Rate / pair', o => F.m(o.rate), 'r'], ['Article rates', o => Object.keys(o.rates || {}).map(k => F.esc((F.item(k) || {}).code || '?') + ' ' + F.m(o.rates[k])).join(', ')], ['', o => `<button class="btn sm edit" data-act="opEdit" data-id="${o.id}">Edit</button>`]], ops, { empty: 'No operations yet.' });
    }
  });
  F.act.opEdit = id => {
    const o = id ? F.get('mst_operations', id) : { seq: F.rows('mst_operations').length + 1, rates: {} };
    const arts = F.rows('mst_items').filter(i => i.cat === F.FG && i.active !== false);
    F.modal(id ? 'Edit operation' : 'New operation', `<div class="row3">${F.fld('Order', F.inp('op_seq', o.seq, { type: 'number' }))}${F.fld('Operation *', F.inp('op_name', o.name))}${F.fld('Default rate per pair (Rs)', F.inp('op_rate', o.rate ? F.dc(o.rate) : '', { type: 'number', step: '0.01' }))}</div>
      <p class="muted sm">Category and article rates, and dated rate changes, are set in the rate matrix.</p>`,
      `<button class="btn" data-act="close">Cancel</button><button class="btn p" data-act="opSave" data-id="${id || ''}">Save</button>`, 'md');
  };
  F.act.opSave = id => { const name = F.val('op_name'); if (!name) return F.toast('Name required', 'err'); F.run('op', t => { t.put('mst_operations', Object.assign(id ? F.clone(F.get('mst_operations', id)) : { rates: {}, catRates: {}, from: '' }, { name, seq: parseInt(F.val('op_seq')) || 0, rate: F.c(F.val('op_rate')) })); }).then(ok => { if (ok) { F.close(); F.render(); } }); };
  F.opRate = (opId, itemId) => { const o = F.get('mst_operations', opId); return o ? ((o.rates || {})[itemId] || o.rate || 0) : 0; };
})(window.F);
