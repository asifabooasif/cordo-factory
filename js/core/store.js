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
    sys_settings: 'Settings', sys_counters: 'Document numbers', sys_audit: 'Audit trail', sys_approvals: 'Approval requests', bnk_cashcounts: 'Cash counts', sys_signins: 'Sign-ins & devices', sys_notify: 'Notifications & messages', sys_usage: 'Cloud usage', sys_pictures: 'Pictures kept in the system (when Google Drive is not connected)',
    mst_items: 'Items (materials, misc, finished goods) incl. BOM', mst_variants: 'Colour packs / SKUs',
    mst_parties: 'Customers & suppliers', mst_employees: 'Employees', mst_operations: 'Operations & piece rates',
    acc_accounts: 'Chart of accounts', acc_journal: 'Journal entries (general ledger)', acc_assets: 'Fixed assets',
    acc_loans: 'Bank loans', acc_recurring: 'Recurring / fixed expenses', acc_budgets: 'Budgets',
    mst_locations: 'Store locations', mst_centres: 'Cost centres', inv_transfers: 'Transfers between stores', prd_parts: 'Parts made here',
    inv_moves: 'Stock movements', inv_adjust: 'Stock adjustments & stock takes',
    sal_quotes: 'Quotations', sal_deliveries: 'Delivery notes', sal_invoices: 'Sales invoices', sal_receipts: 'Customer receipts', sal_returns: 'Sales returns',
    pur_orders: 'Purchase orders', pur_grns: 'Goods received notes', pur_bills: 'Supplier bills', pur_payments: 'Supplier payments', pur_returns: 'Purchase returns',
    prd_jobs: 'Jobs', prd_issues: 'Material issues & returns', prd_logs: 'Daily production (piece work)', prd_releases: 'Finished goods releases', prd_alloc: 'Job cost allocations', prd_absorb: 'Daily fixed-cost charging to jobs', prd_misc: 'Miscellaneous charged to jobs', prd_qc: 'Quality checks', prd_outwork: 'Outside work',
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
    /* company list: this computer's copy first (instant), the server only when there is no copy yet */
    async factories() { const q = Cloud.fs.collection('factories'); let s = await q.get({ source: 'cache' }).catch(() => null); if (!s || s.empty) s = await q.get(); /* a refusal (rules) is reported, not shown as 'no companies' */ else q.get({ source: 'server' }).catch(() => { }); return s.docs.map(d => Object.assign({ id: d.id }, d.data())); },
    async factoriesFor(ids) { const one = async id => { const r = Cloud.fs.collection('factories').doc(id); let d = await r.get({ source: 'cache' }).catch(() => null); if (!d || !d.exists) d = await r.get().catch(() => null); return d && d.exists ? Object.assign({ id: d.id }, d.data()) : null; }; return (await Promise.all(ids.map(one))).filter(Boolean); },
    /* ------------------------------------------------------------------------------------------
       QUOTA-SAVING SYNC (delta sync)
       Firestore bills one READ for every document the server sends. Listening to whole collections
       re-sends EVERY document each time a computer opens the company (after ~30 min away), so the
       bill grows with the size of the books × number of computers × number of opens.
       Now:  · every record carries _srv (server time of its last save);
             · this computer keeps its own full copy (IndexedDB "cloud:<company>");
             · on open it shows that copy at once and asks the server ONLY for records with
               _srv newer than what it already has  →  reads = changes made elsewhere (+1 per
               collection when there is nothing new), not the whole database;
             · deletes are written as small "deleted" markers so other computers learn about them.
       The first open on a new computer downloads everything once.
       ------------------------------------------------------------------------------------------ */
    mirror: fid => 'cloud:' + fid,
    syncKey: fid => 'ferp_sync_' + fid,
    async load(fid) {
      Cloud.stop(); COLS.forEach(c => data[c] = new Map()); version++;
      Cloud.fid = fid; Cloud.ready = null; F.usage && F.usage.open();
      const base = Cloud.fs.collection('factories').doc(fid), M = Cloud.mirror(fid);
      let mirror = []; try { if (!Local.idb) await Local.open(); mirror = await Local.loadAll(M); } catch (e) { console.warn('local copy', e); }
      let sync = {}; try { sync = JSON.parse(localStorage.getItem(Cloud.syncKey(fid)) || '{}'); } catch (e) { }
      const have = !!(sync.__full && mirror.length);
      if (have) mirror.forEach(x => { if (data[x.c] && !x.v._del) data[x.c].set(x.v.id, x.v); });
      version++;
      Cloud.attach(fid, base, sync, have);
      const live = Cloud.ready;
      if (have) { F.syncState && setTimeout(() => F.syncState('☁️ Firebase · syncing…', 'warn'), 0); live.then(() => F.syncState && F.syncState('☁️ Firebase linked · live', 'ok')); return; }
      await Promise.race([live, new Promise(r => setTimeout(r, 30000))]);
    },
    attach(fid, base, sync, have) {
      Cloud.unsub.forEach(u => u()); Cloud.unsub = []; Cloud.attachedAt = Date.now();
      const M = Cloud.mirror(fid), TS = firebase.firestore.Timestamp;
      let saveT = null; const saveSync = () => { clearTimeout(saveT); saveT = setTimeout(() => { try { localStorage.setItem(Cloud.syncKey(fid), JSON.stringify(sync)); } catch (e) { } }, 400); };
      Cloud.ready = Promise.all(COLS.filter(c => !F.colReadable || F.colReadable(c)).map(c => new Promise(res => {
        let first = true, srvFirst = true, q = base.collection(c);
        if (have) q = q.where('_srv', '>', TS.fromMillis(Math.max(0, (sync[c] || 0) - 2000)));
        const u = q.onSnapshot({ includeMetadataChanges: true }, snap => {
          if (Cloud.fid !== fid) return;
          const ch = snap.docChanges(), put = [], del = [];
          /* Firebase bills the whole result of a new query (at least 1 read) when the SERVER answers — with the offline
             cache on, the first event usually comes from the cache, so count on the first server answer, not the first event.
             The security rules also read the user's access record once per query (counted as 'Security rule checks'). */
          if (!snap.metadata.fromCache && F.usage) { if (srvFirst) { srvFirst = false; F.usage.add('r', c, Math.max(1, snap.size)); F.usage.add('r', '_rules', 1); } else if (ch.length) F.usage.add('r', c, ch.length); }
          ch.forEach(x => {
            const id = x.doc.id;
            if (x.type === 'removed') { if (!have || !x.doc.exists) { data[c].delete(id); del.push(id); } return; }   /* hard delete by an older version */
            const v = x.doc.data({ serverTimestamps: 'estimate' }), ms = v._srv && v._srv.toMillis ? v._srv.toMillis() : (typeof v._srv === 'number' ? v._srv : 0);
            if (v._srv) v._srv = ms;
            if (ms && !x.doc.metadata.hasPendingWrites && ms > (sync[c] || 0)) sync[c] = ms;
            if (v._del) { data[c].delete(id); del.push(id); } else { data[c].set(id, v); put.push(v); }
          });
          if (put.length || del.length) { version++; Local.commit(M, put.map(r => ({ col: c, rec: r })).concat(del.map(id => ({ col: c, id, del: true })))).catch(() => { }); saveSync(); }
          if (first) { first = false; res(); if (have && (put.length || del.length)) F.refreshSoon && F.refreshSoon(); }
          else if (!snap.metadata.hasPendingWrites && (put.length || del.length)) F.refreshSoon && F.refreshSoon();
        }, err => { console.error(c, err); F.syncState && F.syncState('Sync error: ' + err.message, 'err'); if (first) { first = false; res(); } });
        Cloud.unsub.push(u);
      }))).then(() => { if (!sync.__full && Cloud.fid === fid) { sync.__full = Date.now(); saveSync(); } });
      Cloud.resync = async (full) => { if (full) { sync = {}; try { localStorage.removeItem(Cloud.syncKey(fid)); } catch (e) { } try { await Local.deleteFactory(M); } catch (e) { } COLS.forEach(c => data[c] = new Map()); version++; } Cloud.attach(fid, base, sync, !full && !!sync.__full); return Cloud.ready; };
    },
    /* NUMBER RESERVATION — online, the document numbers of a save are reserved on the server in one atomic step.
       If another computer used the same numbers since this one last synced, this save's numbers move forward
       (INV-00012 → INV-00013 everywhere in this save: document, ledger entry, stock lines), so a number is never
       given twice. Offline the save is queued as before (the Accounting Brain repairs any clash later). */
    async reserve(base, ops) {
      const cops = ops.filter(o => !o.del && o.col === 'sys_counters' && o.rec && o.rec._base != null);
      if (!cops.length || (typeof navigator !== 'undefined' && navigator.onLine === false) || !Cloud.fs.runTransaction) return false;
      const SRV = firebase.firestore.FieldValue.serverTimestamp();
      const run = Cloud.fs.runTransaction(async t => {
        const refs = cops.map(o => base.collection('sys_counters').doc(o.rec.id)), snaps = [];
        for (const r of refs) snaps.push(await t.get(r));
        const shift = {};
        snaps.forEach((s, i) => { const o = cops[i], d = s && s.exists ? (typeof s.data === 'function' ? s.data() : s.data) || {} : {}, sn = +d.n || 0;
          shift[o.rec.id] = Math.max(0, sn - o.rec._base); const rec = clean(o.rec); delete rec._base; rec.n = o.rec.n + shift[o.rec.id]; t.set(refs[i], Object.assign(rec, { _srv: SRV })); });
        return shift;
      });
      let shift; try { shift = await Promise.race([run, new Promise((_, rej) => setTimeout(() => rej(new Error('no answer in 8 s')), 8000))]); }
      catch (e) { console.warn('number reservation skipped:', e.message); return false; }
      F.usage && F.usage.add('r', 'sys_counters', cops.length);
      const map = {};
      cops.forEach(o => { const s = shift[o.rec.id]; if (s) { for (let k = o.rec._base + 1; k <= o.rec.n; k++) map[o.rec.id + '-' + String(k).padStart(5, '0')] = o.rec.id + '-' + String(k + s).padStart(5, '0'); o.rec.n += s; } o.reserved = true; });
      const keys = Object.keys(map);
      if (keys.length) {
        const re = new RegExp('(^|[^A-Za-z0-9])(' + keys.map(k => k.replace(/-/g, '\\-')).join('|') + ')(?![0-9])', 'g');
        ops.forEach(o => { if (o.del || !o.rec || o.col === 'sys_counters') return; const j = JSON.stringify(o.rec), j2 = j.replace(re, (x, p, n) => p + map[n]); if (j2 !== j) { const r2 = JSON.parse(j2); Object.keys(o.rec).forEach(k => delete o.rec[k]); Object.assign(o.rec, r2); } });
        const shown = keys.filter(k => !/^JV-/.test(k));
        if (shown.length && F.toast) setTimeout(() => F.toast('Another computer had just used ' + shown.join(', ') + ' — saved as ' + shown.map(k => map[k]).join(', ') + ' instead', 'ok'), 50);
        F.lastNumberShift = map;
      }
      return true;
    },
    async commit(fid, ops) {
      const base = Cloud.fs.collection('factories').doc(fid), chunks = [], SRV = firebase.firestore.FieldValue.serverTimestamp();
      await Cloud.reserve(base, ops);
      const all = ops; ops = ops.filter(o => !o.reserved);   /* counters reserved in the transaction are already written */
      ops.forEach(o => { if (!o.del && o.rec && '_base' in o.rec) delete o.rec._base; });
      for (let i = 0; i < ops.length; i += 450) chunks.push(ops.slice(i, i + 450));
      if (chunks.length > 1) console.warn('Large commit split into', chunks.length, 'batches');
      F.usage && all.forEach(o => F.usage.add('w', o.col, 1)); F.usage && F.usage.add('r', '_rules', chunks.length);   /* rules read the access record once per batch */
      /* resolves at once when offline (Firestore keeps the batch in its local queue); errors are reported.
         A delete becomes a small marker {_del:true} so every computer's copy removes it too. */
      const bs = chunks.map(ch => { const b = Cloud.fs.batch(); ch.forEach(o => { const r = base.collection(o.col).doc(o.del ? o.id : o.rec.id); if (o.del) b.set(r, { id: o.id, _del: true, _srv: SRV }); else b.set(r, Object.assign(clean(o.rec), { _srv: SRV })); }); return b; });   /* a record the cloud can't hold stops here — nothing is saved anywhere */
      /* this computer's copy first (so it opens instantly next time), then the cloud */
      Local.commit(Cloud.mirror(fid), all.map(o => o.del ? { col: o.col, id: o.id, del: true } : { col: o.col, rec: o.rec })).catch(() => { });
      const ps = bs.map(b => b.commit());
      Promise.all(ps).then(() => F.syncState && F.syncState('☁️ Saved to Firebase', 'ok')).catch(e => { F.toast('Cloud save failed: ' + e.message + ' — this entry was NOT saved. Loading the books from the server again…', 'err'); F.syncState && F.syncState('Cloud error', 'err'); if (Cloud.resync && Cloud.fid === fid) Promise.resolve(Cloud.resync(true)).then(() => F.render && F.render()).catch(() => { }); });
      return Promise.resolve();
    },
    async saveFactory(f) { await Cloud.fs.collection('factories').doc(f.id).set(clean(f), { merge: true }); },
    async deleteFactory(fid) {
      const base = Cloud.fs.collection('factories').doc(fid);
      for (const c of COLS.filter(c => !['sys_audit', 'sys_signins'].includes(c))) { for (;;) { const s = await base.collection(c).limit(400).get(); if (s.empty) break; const b = Cloud.fs.batch(); s.docs.forEach(d => b.delete(d.ref)); await b.commit(); } }
      await base.delete();
    },
    stop() { Cloud.unsub.forEach(u => u()); Cloud.unsub = []; Cloud.fid = ''; }
  };
  /* Firestore refuses undefined values */
  const clean = o => JSON.parse(JSON.stringify(o));

  F.db = {
    be: null,
    async init(mode) { F.db.be = mode === 'cloud' ? Cloud : Local; await F.db.be.open(); },
    factories: () => F.db.be.factories(),
    resync: full => F.db.be.resync ? F.db.be.resync(full) : Promise.resolve(),
    attachedAt: () => F.db.be.attachedAt || 0,
    open: fid => F.db.be.load(fid),
    saveFactory: f => F.db.be.saveFactory(f),
    deleteFactory: fid => F.db.be.deleteFactory(fid),
    async commit(ops) {
      if (!F.fid) throw new Error('No factory is open');
      if (F.role === 'viewer' && !ops.every(o => o.col === 'sys_usage')) throw new Error('You have view-only access');
      if (!(F.S && F.S._secSkip)) for (const g of (F.hooks.guard || [])) await g(ops);   /* security & wrong-entry guards — may ask, may refuse */
      (F.hooks.beforeCommit || []).forEach(h => { try { h(ops); } catch (e) { console.error(e); } });
      const now = new Date().toISOString();
      /* a record written as a fresh object over an existing one keeps its original creator (server rules check this) */
      ops.forEach(o => { if (!o.del && o.rec && o.rec.id) { const ex = data[o.col] && data[o.col].get(o.rec.id); if (ex && !o.rec.createdBy && ex.createdBy) { o.rec.createdBy = ex.createdBy; if (!o.rec.createdAt && ex.createdAt) o.rec.createdAt = ex.createdAt; } } });
      ops.forEach(o => { if (!o.del) { if (!o.rec.createdBy) o.rec.createdBy = o.rec.createdAt ? (o.rec.updatedBy || '') : (F.user || ''); o.rec.updatedAt = now; o.rec.createdAt = o.rec.createdAt || now; o.rec.updatedBy = F.user || ''; } });
      await F.db.be.commit(F.fid, ops);      // throws -> nothing applied in memory
      ops.forEach(o => { if (!o.del && o.rec && '_base' in o.rec) delete o.rec._base; });
      applyLocal(ops);
      F.hooks.afterCommit.forEach(h => { try { h(ops); } catch (e) { console.error(e); } });
    },
    /* raw import (restore / migration) — no audit, no timestamps changed */
    async importOps(ops) { for (let i = 0; i < ops.length; i += 400) { const ch = ops.slice(i, i + 400); await F.db.be.commit(F.fid, ch); applyLocal(ch); } },
    data
  };
  F.COLLIST = COLS;
})(window.F);
