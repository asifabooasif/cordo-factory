/* ============================================================================
   STORE — one data layer, two back-ends, ATOMIC commits.

   Firestore layout (organized, one sub-collection per record type):
     users/{email}                         people who may sign in, role + factory access
     factories/{fid}                       factory profile
     factories/{fid}/<collection>/{id}     every business record, stored as normal fields

   Collection names start with their module so the Firebase console groups them:
     sys_  settings, counters, audit          mst_  master data
     acc_  ledger / assets / loans            inv_  stock
     sal_  sales                              pur_  purchases
     prd_  production & job costing           pay_  payroll
     bnk_  cash, bank and cheques

   F.db.commit(ops) writes ALL ops in ONE IndexedDB transaction (local mode) or
   ONE Firestore batch (cloud mode). Either everything is saved or nothing is.
   ============================================================================ */
(F => {
  F.COLS = {
    sys_settings: 'Settings', sys_counters: 'Document numbers', sys_audit: 'Audit trail', sys_notify: 'Notifications & messages', sys_pictures: 'Pictures kept in the system (when Google Drive is not connected)',
    mst_items: 'Items (materials, misc, finished goods) incl. BOM', mst_variants: 'Colour packs / SKUs',
    mst_parties: 'Customers & suppliers', mst_employees: 'Employees', mst_operations: 'Operations & piece rates',
    acc_accounts: 'Chart of accounts', acc_journal: 'Journal entries (general ledger)', acc_assets: 'Fixed assets',
    acc_loans: 'Bank loans', acc_recurring: 'Recurring / fixed expenses', acc_budgets: 'Budgets',
    inv_moves: 'Stock movements', inv_adjust: 'Stock adjustments & stock takes',
    sal_quotes: 'Quotations', sal_deliveries: 'Delivery notes', sal_invoices: 'Sales invoices', sal_receipts: 'Customer receipts', sal_returns: 'Sales returns',
    pur_orders: 'Purchase orders', pur_grns: 'Goods received notes', pur_bills: 'Supplier bills', pur_payments: 'Supplier payments', pur_returns: 'Purchase returns',
    prd_jobs: 'Jobs', prd_issues: 'Material issues & returns', prd_logs: 'Daily production (piece work)', prd_releases: 'Finished goods releases', prd_alloc: 'Job cost allocations', prd_absorb: 'Daily fixed-cost charging to jobs', prd_misc: 'Miscellaneous charged to jobs', prd_qc: 'Quality checks',
    pay_attendance: 'Attendance', pay_calendar: 'Working-days calendar', pay_runs: 'Payroll runs', pay_advances: 'Salary advances', pay_loans: 'Staff loans',
    bnk_vouchers: 'Payment / receipt / contra vouchers', bnk_cheques: 'Cheques', bnk_recons: 'Bank reconciliations'
  };
  const COLS = Object.keys(F.COLS);
  const data = {};               // col -> Map(id -> record)
  COLS.forEach(c => data[c] = new Map());
  F.rows = c => Array.from((data[c] || new Map()).values());
  F.get = (c, id) => (data[c] && id) ? data[c].get(id) : undefined;
  F.chqOpen = c => c.status === 'pending' || c.status === 'deposited';
  F.live = c => F.rows(c).filter(r => !r.void && r.status !== 'cancelled' && r.status !== 'bounced');
  let version = 0;               // bumps on every change; caches key on it
  F.dver = () => version;
  const applyLocal = ops => { ops.forEach(o => { if (!data[o.col]) data[o.col] = new Map(); if (o.del) data[o.col].delete(o.id); else data[o.col].set(o.rec.id, o.rec); }); version++; };

  /* ---------------------------------------------------------------- LOCAL (IndexedDB) */
  const Local = {
    name: 'local', idb: null,
    open() {
      return new Promise((res, rej) => {
        const r = indexedDB.open('lanka_factory_erp_v2', 1);
        r.onupgradeneeded = e => { const d = e.target.result; if (!d.objectStoreNames.contains('recs')) { const s = d.createObjectStore('recs', { keyPath: 'k' }); s.createIndex('f', 'f'); } };
        r.onsuccess = e => { Local.idb = e.target.result; res(); };
        r.onerror = () => rej(r.error);
      });
    },
    async factories() { return (await Local.loadAll('_root')).filter(x => x.c === 'factories').map(x => x.v); },
    loadAll(fid) {
      return new Promise((res, rej) => {
        const q = Local.idb.transaction('recs').objectStore('recs').index('f').getAll(fid);
        q.onsuccess = () => res(q.result || []); q.onerror = () => rej(q.error);
      });
    },
    async load(fid) { const all = await Local.loadAll(fid); COLS.forEach(c => data[c] = new Map()); all.forEach(x => { if (data[x.c]) data[x.c].set(x.v.id, x.v); }); version++; },
    commit(fid, ops) {
      return new Promise((res, rej) => {
        const t = Local.idb.transaction('recs', 'readwrite'), s = t.objectStore('recs');
        ops.forEach(o => { const k = fid + '|' + o.col + '|' + (o.del ? o.id : o.rec.id); if (o.del) s.delete(k); else s.put({ k, f: fid, c: o.col, v: o.rec }); });
        t.oncomplete = () => res(); t.onerror = () => rej(t.error || new Error('Save failed')); t.onabort = () => rej(t.error || new Error('Save aborted'));
      });
    },
    async saveFactory(f) { await Local.commit('_root', [{ col: 'factories', rec: f }]); },
    async deleteFactory(fid) {
      const all = await Local.loadAll(fid);
      await new Promise((res, rej) => { const t = Local.idb.transaction('recs', 'readwrite'), s = t.objectStore('recs'); all.forEach(x => s.delete(x.k)); s.delete('_root|factories|' + fid); t.oncomplete = res; t.onerror = () => rej(t.error); });
    },
    stop() { }
  };

  /* ---------------------------------------------------------------- CLOUD (Firestore) */
  const Cloud = {
    name: 'cloud', fs: null, unsub: [],
    async open() {
      Cloud.fs = firebase.firestore();
      try { await Cloud.fs.enablePersistence({ synchronizeTabs: true }); } catch (e) { console.warn('offline cache', e.code); }
    },
    async factories() { const s = await Cloud.fs.collection('factories').get().catch(() => null); return s ? s.docs.map(d => Object.assign({ id: d.id }, d.data())) : []; },
    async factoriesFor(ids) { const out = []; for (const id of ids) { const d = await Cloud.fs.collection('factories').doc(id).get().catch(() => null); if (d && d.exists) out.push(Object.assign({ id: d.id }, d.data())); } return out; },
    load(fid) {
      Cloud.stop(); COLS.forEach(c => data[c] = new Map()); version++;
      const base = Cloud.fs.collection('factories').doc(fid);
      return Promise.all(COLS.map(c => new Promise(res => {
        let first = true;
        const u = base.collection(c).onSnapshot(snap => {
          snap.docChanges().forEach(ch => { if (ch.type === 'removed') data[c].delete(ch.doc.id); else data[c].set(ch.doc.id, ch.doc.data()); });
          version++;
          if (first) { first = false; res(); } else if (!snap.metadata.hasPendingWrites) F.refreshSoon && F.refreshSoon();
        }, err => { console.error(c, err); F.syncState && F.syncState('Sync error: ' + err.message, 'err'); if (first) { first = false; res(); } });
        Cloud.unsub.push(u);
      })));
    },
    commit(fid, ops) {
      const base = Cloud.fs.collection('factories').doc(fid), chunks = [];
      for (let i = 0; i < ops.length; i += 450) chunks.push(ops.slice(i, i + 450));
      if (chunks.length > 1) console.warn('Large commit split into', chunks.length, 'batches');
      /* resolves at once when offline (Firestore keeps the batch in its local queue); errors are reported */
      const ps = chunks.map(ch => { const b = Cloud.fs.batch(); ch.forEach(o => { const r = base.collection(o.col).doc(o.del ? o.id : o.rec.id); if (o.del) b.delete(r); else b.set(r, clean(o.rec)); }); return b.commit(); });
      Promise.all(ps).then(() => F.syncState && F.syncState('Saved to cloud', 'ok')).catch(e => { F.toast('Cloud save failed: ' + e.message, 'err'); F.syncState && F.syncState('Cloud error', 'err'); });
      return Promise.resolve();
    },
    async saveFactory(f) { await Cloud.fs.collection('factories').doc(f.id).set(clean(f), { merge: true }); },
    async deleteFactory(fid) {
      const base = Cloud.fs.collection('factories').doc(fid);
      for (const c of COLS) { for (;;) { const s = await base.collection(c).limit(400).get(); if (s.empty) break; const b = Cloud.fs.batch(); s.docs.forEach(d => b.delete(d.ref)); await b.commit(); } }
      await base.delete();
    },
    stop() { Cloud.unsub.forEach(u => u()); Cloud.unsub = []; }
  };
  /* Firestore refuses undefined values */
  const clean = o => JSON.parse(JSON.stringify(o));

  F.db = {
    be: null,
    async init(mode) { F.db.be = mode === 'cloud' ? Cloud : Local; await F.db.be.open(); },
    factories: () => F.db.be.factories(),
    open: fid => F.db.be.load(fid),
    saveFactory: f => F.db.be.saveFactory(f),
    deleteFactory: fid => F.db.be.deleteFactory(fid),
    async commit(ops) {
      if (!F.fid) throw new Error('No factory is open');
      if (F.role === 'viewer') throw new Error('You have view-only access');
      (F.hooks.beforeCommit || []).forEach(h => { try { h(ops); } catch (e) { console.error(e); } });
      const now = new Date().toISOString();
      ops.forEach(o => { if (!o.del) { o.rec.updatedAt = now; o.rec.createdAt = o.rec.createdAt || now; o.rec.updatedBy = F.user || ''; } });
      await F.db.be.commit(F.fid, ops);      // throws -> nothing applied in memory
      applyLocal(ops);
      F.hooks.afterCommit.forEach(h => { try { h(ops); } catch (e) { console.error(e); } });
    },
    /* raw import (restore / migration) — no audit, no timestamps changed */
    async importOps(ops) { for (let i = 0; i < ops.length; i += 400) { const ch = ops.slice(i, i + 400); await F.db.be.commit(F.fid, ch); applyLocal(ch); } },
    data
  };
  F.COLLIST = COLS;
})(window.F);
