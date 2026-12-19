/* ============================================================================
   STOCK engine + TRANSACTION builder.

   const t = F.tx();                       // collect everything ...
   const no = t.no('INV');                 // document number
   t.post({date, narr, src, lines});       // balanced journal entry (validated)
   const v = t.out({...});                 // stock out at moving-average cost
   t.put('sal_invoices', rec);             // the document
   await t.commit();                       // ... and save it as ONE unit

   Nothing reaches the database until commit(); if any check fails, nothing is
   saved. This replaces the old "post first, save later, repair afterwards".
   ============================================================================ */
(F => {
  /* ---------------- stock ---------------- */
  F.FG = 'Finished Good';
  F.CATS = ['Raw Material', 'Accessory', 'Packing', 'Miscellaneous', 'Finished Good'];
  F.stockAcc = itemId => ((F.item(itemId) || {}).cat === F.FG ? '1320' : '1300');
  F.key = (i, v) => i + '|' + (v || '');
  let SM = null, SMv = -1;
  F.stockMap = to => {
    if (!to && SMv === F.dver() && SM) return SM;
    const m = {};
    F.rows('inv_moves').forEach(x => { if (to && x.date > to) return; const k = F.key(x.item, x.variant), a = m[k] || (m[k] = { qty: 0, value: 0 }); a.qty += x.qty; a.value += x.value; });
    for (const k in m) m[k].qty = F.q3(m[k].qty);
    if (!to) { SM = m; SMv = F.dver(); }
    return m;
  };
  F.stock = (i, v, to) => F.stockMap(to)[F.key(i, v)] || { qty: 0, value: 0 };
  /* average cost; with no stock left → the last average while it was in stock (a cancelled purchase never counts), then the item's price (v3.28.1) */
  let LA = null, LAn = -1; const lastAvg = k => { const M = F.rows('inv_moves'); if (!LA || LAn !== M.length) { LA = {}; LAn = M.length; const run = {};
      /* a cancelled document and its cancel lines are left out completely — they never set a cost */
      const cx = new Set(M.filter(x => (x.src || {}).t === 'cancel').map(x => x.src.id));
      M.filter(x => (x.src || {}).t !== 'cancel' && !cx.has((x.src || {}).id)).sort((a, b) => String(a.date).localeCompare(String(b.date)) || String(a.createdAt || '').localeCompare(String(b.createdAt || ''))).forEach(x => { const kk = x.item + '|' + (x.variant || ''), r = run[kk] || (run[kk] = { q: 0, v: 0 }); r.q += x.qty || 0; r.v += x.value || 0; if (r.q > 1e-9 && r.v > 0) LA[kk] = r.v / r.q; }); }
    return LA[k] || 0; };
  F.lastAvgCost = (i, v) => Math.round(lastAvg(i + '|' + (v || '')));
  F.avgCost = (i, v) => { const s = F.stock(i, v); if (s.qty > 0 && s.value > 0) return Math.round(s.value / s.qty); const it = F.item(i) || {}; if (it.cat === F.FG) return Math.round((it.cost || 0) * (it.pack || 1)); const la = lastAvg(i + '|' + (v || '')); return la ? Math.round(la) : (it.buyPrice || 0); };
  F.itemStockValue = acc => F.sum(F.rows('inv_moves').filter(m => F.stockAcc(m.item) === acc), m => m.value);

  /* selectable stock keeping units (item or item+colour pack) */
  F.skus = filter => {
    const out = [];
    F.rows('mst_items').filter(i => i.active !== false && (!filter || filter(i))).sort((a, b) => String(a.code).localeCompare(String(b.code))).forEach(i => {
      const fg = i.cat === F.FG, grp = fg ? 'FG · ' + (i.sub || 'Other') : i.cat === 'Miscellaneous' ? 'Misc · ' + (i.sub || 'General') : i.cat;
      const vs = F.rows('mst_variants').filter(v => v.item === i.id && v.active !== false).sort((a, b) => String(a.sku).localeCompare(String(b.sku)));
      const base = { item: i.id, name: i.name, cat: i.cat, grp, unit: fg ? 'Pack' : i.unit, pack: i.pack || 0 };
      if (!vs.length) out.push(Object.assign({}, base, { variant: '', code: i.code, barcode: i.barcode || '', color: '', label: i.code + ' — ' + i.name }));
      else vs.forEach(v => { const sk = v.sku || (i.code + (v.color ? '-' + v.color : '')); out.push(Object.assign({}, base, { variant: v.id, code: sk, barcode: v.barcode || '', color: v.color || '', label: sk + ' — ' + i.name + (v.color ? ' (' + v.color + ')' : '') })); });
    });
    return out;
  };
  F.skuLabel = (i, v) => { const s = F.skus(x => x.id === i).find(x => x.variant === (v || '')); return s ? s.label : ((F.item(i) || {}).name || '?'); };

  /* ---------------- transaction ---------------- */
  const PARTY = ['1200', '1110', '1260', '2000', '2150', '2400'], EMP = ['1250', '1255', '2200', '2210'];
  const SYS_ONLY = ['1300', '1310', '1320', '5291'];

  F.tx = () => {
    const ops = [], ctr = {}, ctb = {}, sd = {}, jes = [], voided = new Set();
    const T = {
      ops, notes: [], warns: [],
      note(h) { T.notes.push(h); }, warn(h) { T.warns.push(h); },
      put(col, rec) { if (!rec.id) rec.id = F.uid(); const i = ops.findIndex(o => o.col === col && !o.del && o.rec.id === rec.id); if (i >= 0) ops[i].rec = rec; else ops.push({ col, rec }); return rec; },
      del(col, id) { ops.push({ col, id, del: true }); },
      /* next number for a prefix — never below the highest number already used (records brought from the old
         system or a backup keep their codes, e.g. EMP-00001, while the counter may still be at 0) */
      no(p) { const c = F.get('sys_counters', p); if (ctr[p] == null) { ctr[p] = Math.max((c && c.n) || 0, F.maxUsedNo ? F.maxUsedNo(p) : 0); ctb[p] = ctr[p]; } ctr[p]++; return p + '-' + String(ctr[p]).padStart(5, '0'); },
      audit(action, col, ref, summary) { T.put('sys_audit', { at: new Date().toISOString(), user: F.user || '', action, col, ref: ref || '', summary: summary || '' }); },

      /* ---- journal ---- */
      post({ date, narr, src, lines, manual }) {
        if (!date) throw new Error('Date is required');
        if (F.locked(date)) throw new Error('The books are locked up to ' + F.fd(F.setting('lockDate')) + '. Choose a later date.');
        lines = (lines || []).map(l => ({ a: String(l.a), dr: Math.round(l.dr || 0), cr: Math.round(l.cr || 0), p: l.p || '', e: l.e || '', j: l.j || '', it: l.it || '', memo: l.memo || '', ja: l.ja || '' }))
          .map(l => { if (!l.ja) delete l.ja; if (l.dr < 0) { l.cr += -l.dr; l.dr = 0; } if (l.cr < 0) { l.dr += -l.cr; l.cr = 0; } const n = Math.min(l.dr, l.cr); l.dr -= n; l.cr -= n; return l; })
          .filter(l => l.dr || l.cr);
        if (lines.length < 2) throw new Error('A journal entry needs at least two non-zero lines');
        for (const l of lines) {
          const a = F.acct(l.a) || (ops.find(o => o.col === 'acc_accounts' && !o.del && o.rec.code === l.a) || {}).rec;
          if (!a) throw new Error('Unknown account ' + l.a);
          if (PARTY.includes(l.a) && !l.p) throw new Error('Account ' + l.a + ' ' + a.name + ' needs a customer / supplier on the line');
          if (EMP.includes(l.a) && !l.e) throw new Error('Account ' + l.a + ' ' + a.name + ' needs an employee on the line');
          if (l.a === '1310' && !l.j) throw new Error('Work in Progress lines must name the job');
          if (manual && SYS_ONLY.includes(l.a)) throw new Error('Account ' + l.a + ' ' + a.name + ' is kept by the stock and job records. Use a purchase, issue, adjustment, job or opening-stock screen instead of a manual journal.');
        }
        const d = F.sum(lines, l => l.dr), c = F.sum(lines, l => l.cr);
        if (d !== c) throw new Error('Not balanced: debits ' + F.m(d) + ' vs credits ' + F.m(c));
        const je = T.put('acc_journal', { no: T.no('JV'), date, narr: narr || '', src: src || { t: 'journal' }, lines, total: d, void: false });
        jes.push(je); return je;
      },
      /* cancel an entry by posting its exact opposite on the same date; job allocations hanging on it are cancelled too */
      voidJe(id, why) {
        if (!id || voided.has(id)) return null;
        const o = jes.find(x => x.id === id) || F.get('acc_journal', id);
        if (!o) return null;
        if (o.void) return null;
        if (F.locked(o.date)) throw new Error('Entry ' + o.no + ' is in a locked period (' + F.fd(o.date) + '). Post a correcting entry instead.');
        voided.add(id);
        F.live('prd_alloc').filter(a => a.srcJe === id).forEach(a => T.voidAlloc(a));
        const r = T.post({ date: o.date, narr: 'Cancelled: ' + o.no + (why ? ' — ' + why : ''), src: { t: 'void', id: o.id, no: o.no }, lines: o.lines.map(l => Object.assign({}, l, { dr: l.cr, cr: l.dr })) });
        T.put('acc_journal', Object.assign(F.clone(o), { void: true, voidBy: r.no }));
        return r;
      },
      voidAlloc(a) {
        const j = F.job(a.job);
        if (j && j.status === 'completed') throw new Error('Cost is allocated to completed job ' + j.no + '. Re-open the job first.');
        if (a.je && !voided.has(a.je)) { voided.add(a.je); const o = F.get('acc_journal', a.je); if (o && !o.void) { const r = T.post({ date: o.date, narr: 'Allocation cancelled: ' + o.no, src: { t: 'void', id: o.id, no: o.no }, lines: o.lines.map(l => Object.assign({}, l, { dr: l.cr, cr: l.dr })) }); T.put('acc_journal', Object.assign(F.clone(o), { void: true, voidBy: r.no })); } }
        T.put('prd_alloc', Object.assign(F.clone(a), { void: true }));
      },

      /* ---- stock ---- */
      stock(i, v) { const b = F.stock(i, v), x = sd[F.key(i, v)] || { qty: 0, value: 0 }; return { qty: F.q3(b.qty + x.qty), value: b.value + x.value }; },
      _mv(m) { const k = F.key(m.item, m.variant), x = sd[k] || (sd[k] = { qty: 0, value: 0 }); x.qty += m.qty; x.value += m.value; return T.put('inv_moves', m); },
      in({ date, item, variant, qty, value, type, src, job }) {
        if (!(qty > 0)) throw new Error('Quantity must be more than zero');
        return T._mv({ date, item, variant: variant || '', qty: F.q3(qty), value: Math.round(value), type, src: src || {}, job: job || '' });
      },
      /* value-only change (cost true-up, price variance) */
      revalue({ date, item, variant, value, type, src, job }) { return T._mv({ date, item, variant: variant || '', qty: 0, value: Math.round(value), type, src: src || {}, job: job || '' }); },
      out({ date, item, variant, qty, type, src, job, value }) {
        qty = F.q3(qty);
        if (!(qty > 0)) throw new Error('Quantity must be more than zero');
        const s = T.stock(item, variant);
        if (qty > s.qty + 1e-9) throw new Error('Not enough stock of ' + F.skuLabel(item, variant) + ': ' + F.qf(s.qty) + ' available, ' + F.qf(qty) + ' needed');
        let v = value != null ? Math.round(value) : (qty >= s.qty - 1e-9 ? s.value : Math.round(s.value * qty / s.qty));
        T._mv({ date, item, variant: variant || '', qty: -qty, value: -v, type, src: src || {}, job: job || '' });
        return v;
      },
      /* undo every stock movement of a document */
      voidMoves(srcId, date) {
        F.rows('inv_moves').filter(m => m.src && m.src.id === srcId && !m.void && m.type !== 'cancel').forEach(m => {
          const s = T.stock(m.item, m.variant);
          if (m.qty > 0 && s.qty + 1e-9 < m.qty) throw new Error('Stock of ' + F.skuLabel(m.item, m.variant) + ' from this document was already used. Make a return instead of cancelling.');
          T._mv({ date: date || m.date, item: m.item, variant: m.variant, qty: -m.qty, value: -m.value, type: 'cancel', src: { t: 'cancel', id: srcId }, job: m.job });
          T.put('inv_moves', Object.assign(F.clone(m), { void: true }));
        });
      },

      async commit() {
        /* the counter keeps its first 'created by' stamp (the server rules check it); _base = where this save started counting,
           so the cloud can move these numbers forward if another computer took them meanwhile */
        Object.keys(ctr).forEach(p => T.put('sys_counters', Object.assign(F.clone(F.get('sys_counters', p) || {}), { id: p, n: ctr[p], _base: ctb[p] })));
        await F.db.commit(ops);
        return T;
      }
    };
    return T;
  };

  /* run a builder function as one unit with UI feedback */
  F.run = async (label, fn, okMsg) => {
    return F.once(label, async () => {
      try { const t = F.tx(); const out = await fn(t); await t.commit(); if (okMsg !== false) F.toast(okMsg || 'Saved', 'ok'); return out || true; }
      catch (e) { console.error(e); F.toast(e.message || String(e), 'err'); return false; }
    });
  };
})(window.F);
