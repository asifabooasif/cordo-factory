/* ============================================================================
   SYSTEM: Settings, Users & Access, Data (backup, restore, reset, migration
   from the old system), Audit Trail.
   (Merged: Settings, Print & Documents, Working Days, FG Rules, Users &
    Access, User Profiles, My Profile, Cloud & Backup, Local Database, Data
    Reset & Restore, Cancelled & Delete, Purge, Import/Export, Sync & Devices.)
   ============================================================================ */
(F => {
  /* ======================= SETTINGS ======================= */
  F.route('settings', {
    title: 'Settings', render() {
      const s = F.settings();
      return F.head('Settings', '<button class="btn p edit" data-act="setSave">Save settings</button>')
        + `<div class="cols"><div class="card"><h3>Company (printed on documents)</h3><div class="row2">${F.fld('Company / trade name', F.inp('s_co', s.company))}${F.fld('Legal name', F.inp('s_ln', s.legalName || ''))}</div>${F.fld('Address', F.inp('s_ad', s.address))}<div class="row2">${F.fld('Phone', F.inp('s_ph', s.phone))}${F.fld('Email', F.inp('s_em', s.email))}</div><div class="row2">${F.fld('Business reg. no', F.inp('s_rg', s.regNo))}${F.fld('VAT no', F.inp('s_vn', s.vatNo))}</div>${F.fld('Website', F.inp('s_web', s.website || ''))}${F.fld('Footer on documents', F.inp('s_ft', s.printFooter))}</div>
        <div class="card"><h3>Print & documents</h3><div class="row2"><div>${F.fld('Logo', '<input type="file" accept="image/*" data-on="logoPick">')}<div id="s_logo">${s.logo ? `<img src="${s.logo}" style="max-height:60px"> <button class="btn sm" data-act="logoRm">Remove</button>` : '<span class="muted sm">No logo</span>'}</div></div>${F.fld('Heading colour', `<input type="color" id="s_pc" value="${F.esc(s.printColor || '#1f1147')}">`)}</div>
          ${F.fld('Bank details on invoices', `<textarea id="s_bk" rows="3" placeholder="Bank of Ceylon, Kandy — A/C 0001234567 — Lanka Slipper Works">${F.esc(s.bankDetails || '')}</textarea>`)}${F.fld('Terms on invoices', `<textarea id="s_tm" rows="2">${F.esc(s.terms || '')}</textarea>`)}<label class="sm"><input type="checkbox" id="s_wd" ${s.showWords !== false ? 'checked' : ''}> Show amount in words</label><p class="muted sm">Cost and profit are never printed on quotations, delivery notes, invoices or credit notes.</p></div>
        <div class="card"><h3>Accounting</h3><div class="row2">${F.fld('Financial year starts in month', F.sel('s_fy', [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map(m => [m, new Date(2000, m - 1, 1).toLocaleString('en', { month: 'long' })]), s.fyMonth))}${F.fld('Books locked up to', `<input readonly value="${s.lockDate ? F.fd(s.lockDate) : 'not locked'}">`)}</div>
          <div class="row2"><label class="sm"><input type="checkbox" id="s_vat" ${s.vatOn ? 'checked' : ''}> VAT registered</label>${F.fld('VAT rate %', F.inp('s_vr', s.vatRate, { type: 'number' }))}</div>${F.fld('Default profit % on cost (new invoice lines)', F.inp('s_mk', s.defaultMarkup, { type: 'number' }))}</div>
        <div class="card"><h3>Payroll</h3><div class="row3">${F.fld('EPF employee %', F.inp('s_e8', s.epfEmp, { type: 'number' }))}${F.fld('EPF employer %', F.inp('s_e12', s.epfCo, { type: 'number' }))}${F.fld('ETF %', F.inp('s_e3', s.etf, { type: 'number' }))}</div><div class="row3">${F.fld('Working days / month', F.inp('s_wd', s.workDays, { type: 'number' }))}${F.fld('Hours / day', F.inp('s_hd', s.hoursDay, { type: 'number' }))}${F.fld('OT multiplier', F.inp('s_ot', s.otMult, { type: 'number', step: '0.1' }))}</div></div>
        <div class="card"><h3>Products & stock</h3>${F.fld('Finished-good categories (comma separated)', F.inp('s_fg', (s.fgCats || []).join(', ')))}${F.fld('Miscellaneous sub-categories', F.inp('s_ms', (s.miscSubs || []).join(', ')))}${F.fld('Units', F.inp('s_un', (s.units || []).join(', ')))}</div></div>
        <div class="card"><h3>Data location</h3><p class="muted">This device uses: <b>${F.mode === 'cloud' ? 'Cloud (Firebase) — ' + F.esc(F.user) : 'This computer only'}</b>. ${F.isOwner() ? '<button class="btn sm" data-act="addFactory">+ Another factory</button>' : ''} <button class="btn sm" data-act="switchMode">Change data location</button></p></div>`;
    }
  });
  F.act.setSave = () => F.run('set', t => { const L = id => F.val(id).split(',').map(x => x.trim()).filter(Boolean); t.put('sys_settings', Object.assign(F.clone(F.get('sys_settings', 'main') || { id: 'main' }), { company: F.val('s_co'), legalName: F.val('s_ln'), website: F.val('s_web'), address: F.val('s_ad'), phone: F.val('s_ph'), email: F.val('s_em'), regNo: F.val('s_rg'), vatNo: F.val('s_vn'), printFooter: F.val('s_ft'), fyMonth: +F.val('s_fy'), vatOn: F.chk('s_vat'), vatRate: +F.val('s_vr') || 0, defaultMarkup: +F.val('s_mk') || 0, epfEmp: +F.val('s_e8'), epfCo: +F.val('s_e12'), etf: +F.val('s_e3'), workDays: +F.val('s_wd') || 26, hoursDay: +F.val('s_hd') || 8, otMult: +F.val('s_ot') || 1.5, fgCats: L('s_fg'), miscSubs: L('s_ms'), units: L('s_un'), printColor: F.val('s_pc'), bankDetails: F.$('s_bk').value, terms: F.$('s_tm').value, showWords: F.chk('s_wd'), logo: F.S._logo !== undefined ? F.S._logo : (F.settings().logo || '') })); F.S._logo = undefined; t.audit('update', 'sys_settings', 'main'); }, 'Settings saved').then(() => F.render());

  F.on.logoPick = t => { const f = t.files[0]; if (!f) return; const r = new FileReader(); r.onload = () => { const im = new Image(); im.onload = () => { const sc = Math.min(1, 300 / im.width, 120 / im.height), c = document.createElement('canvas'); c.width = Math.round(im.width * sc); c.height = Math.round(im.height * sc); c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); F.S._logo = c.toDataURL('image/png'); F.$('s_logo').innerHTML = `<img src="${F.S._logo}" style="max-height:60px"> <span class="muted sm">press Save settings</span>`; }; im.src = r.result; }; r.readAsDataURL(f); };
  F.act.logoRm = () => { F.S._logo = ''; F.$('s_logo').innerHTML = '<span class="muted sm">Logo will be removed — press Save settings</span>'; };
  /* ======================= USERS ======================= */
  F.route('users', {
    title: 'Users & Access', owner: true, render() {
      if (F.mode !== 'cloud') return F.head('Users & access') + '<p class="note">Users and sign-in are available in Cloud mode. This computer runs without sign-in.</p>';
      setTimeout(loadUsers);
      return F.head('Users & access', '<button class="btn p" data-act="userEdit">+ Add person</button>', 'Owner = every factory, everything. Accountant = can post. View only = can look, cannot change. The Firestore rules enforce this on the server too.') + '<div id="ulist" class="card">Loading…</div>';
    }
  });
  let USERS = [];
  const loadUsers = async () => { try { const s = await firebase.firestore().collection('users').get(); USERS = s.docs.map(d => Object.assign({ id: d.id }, d.data())); F.$('ulist').innerHTML = F.table([['Email', u => F.esc(u.id)], ['Name', u => F.esc(u.name || '')], ['Role', u => u.role === 'owner' ? F.badge('Owner', 'b') : 'Staff'], ['Factories', u => u.role === 'owner' ? 'All' : Object.entries(u.access || {}).map(([f, r]) => F.esc((F.facs.find(x => x.id === f) || {}).name || f) + ' (' + r + ')').join(', ')], ['Active', u => u.active ? '✓' : '✗'], ['Last sign-in', u => u.lastLogin ? new Date(u.lastLogin).toLocaleString() : ''], ['', u => u.id === F.OWNER ? '' : `<button class="btn sm" data-act="userEdit" data-id="${F.esc(u.id)}">Edit</button>`]], USERS, { filter: false }); } catch (e) { F.$('ulist').textContent = 'Cannot read users: ' + e.message; } };
  F.act.userEdit = id => { const u = USERS.find(x => x.id === id) || { role: 'staff', active: true, access: {} }; F.modal(id ? 'Edit ' + id : 'Add person', `${F.fld('Google email', F.inp('u_em', id || '', { ro: !!id }))}${F.fld('Name', F.inp('u_nm', u.name || ''))}${F.fld('Role', F.sel('u_rl', [['staff', 'Staff (per factory)'], ['owner', 'Owner (everything)']], u.role))}<h3>Factory access (staff)</h3>${F.facs.map(f => F.fld(F.esc(f.name), F.sel('u_f_' + f.id, [['', 'No access'], ['accountant', 'Accountant (everything)'], ['sales', 'Sales staff (sales & customers, no costs)'], ['store', 'Storekeeper (purchases in, stock, issues)'], ['production', 'Production supervisor (jobs, daily production)'], ['payroll', 'Payroll clerk (employees, attendance, pay)'], ['viewer', 'View only']], (u.access || {})[f.id] || ''))).join('')}<label class="sm"><input type="checkbox" id="u_ac" ${u.active ? 'checked' : ''}> Active</label>`, `<button class="btn" data-act="close">Cancel</button><button class="btn p" data-act="userSave">Save</button>`, 'md'); };
  F.act.userSave = async () => { const em = F.val('u_em').toLowerCase(); if (!/^[^@\s]+@[^@\s]+$/.test(em)) return F.toast('Enter a valid email', 'err'); const access = {}; F.facs.forEach(f => { const v = F.val('u_f_' + f.id); if (v) access[f.id] = v; }); try { await firebase.firestore().collection('users').doc(em).set({ email: em, name: F.val('u_nm'), role: F.val('u_rl'), access, active: F.chk('u_ac') }, { merge: true }); F.close(); F.render(); F.toast('Saved', 'ok'); } catch (e) { F.toast(e.message, 'err'); } };

  /* ======================= DATA ======================= */
  F.route('data', {
    title: 'Data, Backup & Migration', render() {
      const counts = F.COLLIST.map(c => [c, F.rows(c).length]).filter(x => x[1]);
      return F.head('Data, backup & migration')
        + `<div class="cols"><div class="card"><h3>Backup</h3><p class="muted sm">Downloads every record of this factory as one JSON file. Keep a copy weekly.</p><button class="btn p" data-act="backup">⬇ Download backup</button>
          <h3 style="margin-top:16px">Restore</h3><p class="muted sm">Loads a backup made by THIS version into the current factory (records with the same id are replaced).</p><input type="file" id="rs_f" accept=".json"><button class="btn edit" data-act="restore" style="margin-top:8px">Restore</button></div>
        <div class="card"><h3>Bring data from the old system</h3><p class="muted sm">Copies <b>items (with BOM, photos, colour packs and barcodes), customers & suppliers, employees, operations & piece rates</b> from the old Lanka Slipper ERP. Old ids are kept, so every BOM link stays correct. Old stock quantities and values are kept as a reference you can pull into Opening Balances → Stock. Old transactions are NOT copied: the books restart cleanly from your opening date.</p>
          ${F.mode === 'cloud' ? `<button class="btn p edit" data-act="migCloud">From old cloud factory…</button>` : ''} <label class="btn edit">From old backup file… <input type="file" id="mg_f" accept=".json" hidden data-on="migFile"></label><div id="mg_out"></div></div></div>
        <div class="card"><h3>Records in this factory</h3><div class="row4">${counts.map(([c, n]) => `<div class="sm"><b>${n}</b> ${F.esc(F.COLS[c])}<br><small class="muted">${c}</small></div>`).join('')}</div></div>
        <div class="card bad"><h3>Reset</h3><p class="muted sm">Owner only. Download a backup first.</p><div class="pa"><button class="btn d" data-act="reset" data-id="tx">Erase all transactions (keep items, parties, employees, accounts, settings)</button><button class="btn d" data-act="reset" data-id="all">Erase EVERYTHING in this factory</button></div></div>`;
    }
  });
  F.act.backup = () => { const d = { _app: 'lanka-factory-erp', _ver: F.ver, _factory: F.factory, _at: new Date().toISOString() }; F.COLLIST.forEach(c => d[c] = F.rows(c)); F.download((F.factory.code || 'factory') + '-backup-' + F.today() + '.json', JSON.stringify(d), 'json'); };
  F.act.restore = () => { const f = F.$('rs_f').files[0]; if (!f) return F.toast('Choose the file', 'err'); const r = new FileReader(); r.onload = async () => { try { const d = JSON.parse(r.result); if (d._app !== 'lanka-factory-erp') { if (d.items || d.parties) { F.toast('Old system backup recognised — bringing in items, colour packs, parties, employees and operations'); d._from = 'file ' + f.name; return F.importOld(d, 'backup file ' + f.name); } throw new Error('This file is not a backup of this system or the old system.'); } if (!F.ask('Restore ' + F.fd(d._at.slice(0, 10)) + ' backup of ' + (d._factory || {}).name + ' into ' + F.factory.name + '?')) return; const ops = []; F.COLLIST.forEach(c => (d[c] || []).forEach(rec => ops.push({ col: c, rec }))); await F.db.importOps(ops); F.toast(ops.length + ' records restored', 'ok'); if (F.afterRestore) await F.afterRestore(); F.render(); } catch (e) { F.toast(e.message, 'err'); } }; r.readAsText(f); };
  F.act.reset = async kind => {
    if (!F.isOwner()) return F.toast('Only the owner can reset', 'err');
    const word = kind === 'all' ? 'ERASE ALL' : 'ERASE';
    if (prompt('This cannot be undone. Type ' + word + ' to continue') !== word) return;
    const keep = kind === 'all' ? ['sys_audit', 'sys_signins', 'sys_approvals'] : ['sys_audit', 'sys_signins', 'sys_approvals', 'mst_items', 'mst_variants', 'mst_parties', 'mst_employees', 'mst_operations', 'acc_accounts', 'sys_settings', 'acc_recurring'];
    const ops = []; F.COLLIST.filter(c => !keep.includes(c)).forEach(c => F.rows(c).forEach(r => ops.push({ col: c, id: r.id, del: true })));
    if (kind !== 'all') { const s = F.get('sys_settings', 'opening'); if (s) ops.push({ col: 'sys_settings', id: 'opening', del: true }); const m = F.get('sys_settings', 'main'); if (m) ops.push({ col: 'sys_settings', rec: Object.assign(F.clone(m), { lockDate: '' }) }); }
    await F.db.importOps(ops); if (kind === 'all') await F.openFactory(F.fid); F.toast('Erased ' + ops.length + ' records', 'ok'); F.render();
  };

  /* ---------- migration from the old system ---------- */
  /* old system categories: keep what can be recognised, never turn an article into raw material */
  const oldCat = i => { const c = String(i.cat || '').trim(), l = c.toLowerCase(); if (F.CATS.includes(c)) return c; if (/finish|^fg$|article|product|slipper|shoe|sandal|flat/.test(l) || (i.bom || []).length || i.pack || i.sizeRun || i.art) return F.FG; if (/raw|material/.test(l)) return 'Raw Material'; if (/access/.test(l)) return 'Accessory'; if (/pack/.test(l)) return 'Packing'; return 'Miscellaneous'; };
  const oldSub = i => { const c = String(i.cat || '').trim(); if (i.sub) return String(i.sub).trim(); return oldCat(i) === F.FG && c && !F.CATS.includes(c) && !/^(finished goods?|fg)$/i.test(c) ? c : ''; };
  const mapOld = d => {
    const ops = [], g = c => d[c] || [], legacy = { stock: {}, from: d._from || 'file', at: new Date().toISOString() };
    const pType = t => ({ customer: 'customer', supplier: 'supplier', both: 'both' })[String(t || '').toLowerCase()] || 'customer';
    const pay = t => ({ Wage: 'piece', DailySalaried: 'dailysal', MonthlySalaried: 'monthly' })[t] || 'daily';
    g('items').forEach(i => ops.push({ col: 'mst_items', rec: { id: i.id, code: i.art || i.code || i.id, name: i.name || i.art, cat: oldCat(i), sub: oldSub(i), unit: i.cat === F.FG ? 'Pack' : (i.unit || 'Pcs'), pack: i.pack || 0, sizeRun: i.sizeRun || '', price: i.price || 0, cost: i.cost || 0, buyPrice: i.buyPrice || 0, supplier: i.supId || '', spec: i.spec || '', min: i.min || 0, barcode: '', photo: i.photo || undefined, bom: (i.bom || []).map(b => ({ item: b.itemId, variant: b.variantId || '', qty: b.qty, waste: 0 })), active: i.active !== false, legacy: true } }));
    g('variants').forEach(v => ops.push({ col: 'mst_variants', rec: { id: v.id, item: v.itemId, sku: v.sku || '', barcode: v.barcode || '', color: v.color || v.colour || '', size: v.size || '', active: v.active !== false } }));
    g('parties').forEach(p => ops.push({ col: 'mst_parties', rec: { id: p.id, code: p.code || '', name: p.name, type: pType(p.type), phone: p.phone || '', email: p.email || '', address: p.addr || p.address || '', creditLimit: p.limit || 0, creditDays: p.days || 0, vatNo: p.vat || '', active: p.active !== false } }));
    g('employees').forEach(e => ops.push({ col: 'mst_employees', rec: { id: e.id, code: e.code || '', name: e.name, nic: e.nic || '', phone: e.phone || '', join: e.join || '', dept: e.target === 'ADM' ? 'Administration' : 'Production', payType: pay(e.payType) === 'piece' ? ((e.amount || 0) ? 'daily' : 'piece') : pay(e.payType), rate: e.amount || 0, allowance: e.allow || 0, piece: !!e.piece || pay(e.payType) === 'piece', target: e.target === 'ADM' ? 'adm' : e.target === 'OH' ? 'oh' : 'direct', advInstall: e.advInstall || 0, epf: !!e.epf, active: e.active !== false, createdAt: e.createdAt || '' } }));
    g('salaryHistory').forEach(h => { const o = ops.find(x => x.col === 'mst_employees' && x.rec.id === h.empId); if (o && h.effectiveDate) { /* keep the old rates as history */ (o.rec.rateHistory = o.rec.rateHistory || []).push({ from: h.effectiveDate, payType: o.rec.payType, rate: h.prevAmount != null ? h.prevAmount : h.amount, allowance: h.prevAllow != null ? h.prevAllow : (h.allow || 0) }); } });
    const rc = g('rateCards');
    g('operations').forEach(o => { const rates = {}; rc.filter(c => c.opId === o.id && c.itemId).sort((a, b) => (a.from || '').localeCompare(b.from || '')).forEach(c => rates[c.itemId] = c.rate); ops.push({ col: 'mst_operations', rec: { id: o.id, name: o.name, seq: o.order || 0, rate: o.rate || 0, rates } }); });
    g('stockMoves').forEach(m => { const k = F.key(m.itemId, m.variantId), x = legacy.stock[k] || (legacy.stock[k] = { qty: 0, value: 0 }); x.qty = F.q3(x.qty + (m.qty || 0)); x.value += m.value || 0; });
    ops.forEach(o => { Object.keys(o.rec).forEach(k => o.rec[k] === undefined && delete o.rec[k]); });
    ops.push({ col: 'sys_settings', rec: Object.assign({ id: 'legacy' }, legacy) });
    return ops;
  };
  const runMig = async (d, label) => {
    const ops = mapOld(d), n = c => ops.filter(o => o.col === c).length;
    if (!F.ask(`Import from ${label}?\n\nItems ${n('mst_items')} · colour packs ${n('mst_variants')} · customers/suppliers ${n('mst_parties')} · employees ${n('mst_employees')} · operations ${n('mst_operations')}\n\nRecords with the same id are replaced.`)) return;
    await F.db.importOps(ops); F.$('mg_out').innerHTML = `<p class="note g">Imported ${ops.length - 1} records. Next: Opening Balances → Stock → "Fill from old system", check every line, post.</p>`; F.autoFixCodes && F.autoFixCodes(); F.toast('Imported', 'ok'); if (F.afterRestore) await F.afterRestore();
  };
  F.importOld = (d, label) => runMig(d, label);
  F.on.migFile = t => { const f = t.files[0]; if (!f) return; const r = new FileReader(); r.onload = () => { try { const d = JSON.parse(r.result); if (!d.items && !d.parties) throw new Error('No items or parties found in this file'); d._from = 'file ' + f.name; runMig(d, 'backup file ' + f.name); } catch (e) { F.toast(e.message, 'err'); } }; r.readAsText(f); };
  /* the old system lives in ANOTHER Firebase project (factory-manager-1b5fa): open it as a second app,
     sign in there once (same Google account), read only what is needed, then close it again. */
  let oldApp = null;
  const oldDb = async () => {
    if (!window.firebase) throw new Error('Cloud mode only — or use "Choose the old backup file"');
    if (!oldApp) oldApp = firebase.apps.find(a => a.name === 'old') || firebase.initializeApp(F.OLD_FIREBASE, 'old');
    const au = oldApp.auth();
    if (!au.currentUser) { F.toast('Sign in to the OLD Firebase project (same Google account)'); await au.signInWithPopup(new firebase.auth.GoogleAuthProvider()); }
    return oldApp.firestore();
  };
  const closeOld = () => { if (oldApp) { const a = oldApp; oldApp = null; a.auth().signOut().catch(() => { }).finally(() => a.delete().catch(() => { })); } };
  F.act.migCloud = async () => {
    try { const s = await (await oldDb()).collection('erp_factories').get(); const fs = s.docs.map(d => Object.assign({ id: d.id }, d.data())); if (!fs.length) { closeOld(); return F.toast('No old factories found', 'err'); } F.modal('Old factory to copy from', `<p class="muted sm">From the old Firebase project <b>${F.OLD_FIREBASE.projectId}</b> (read only).</p>` + fs.map(f => `<p><button class="btn sm p" data-act="migCloudGo" data-id="${f.id}">Copy</button> <b>${F.esc(f.name || f.id)}</b> <span class="muted">${F.esc(f.code || '')}</span></p>`).join(''), '<button class="btn" data-act="close">Close</button>'); }
    catch (e) { closeOld(); F.toast('Cannot read the old project: ' + (/permission/i.test(e.message) ? 'permission denied — in the OLD project the rules must allow the owner to read erp_factories' : e.message), 'err'); }
  };
  F.act.migCloudGo = async oldId => {
    F.close(); F.$('mg_out').innerHTML = '<div class="spin"></div>';
    try {
      const d = { _from: 'cloud ' + oldId }, want = ['items', 'variants', 'parties', 'employees', 'salaryHistory', 'operations', 'rateCards', 'stockMoves', 'fixedExpenses', 'workingDays'];
      const s = await (await oldDb()).collection('erp_factories').doc(oldId).collection('data').get();
      s.docs.forEach(doc => { const x = doc.data(); if (!want.includes(x.col) || x.deleted || !x.json) return; try { (d[x.col] = d[x.col] || []).push(JSON.parse(x.json)); } catch (e) { } });
      closeOld();
      await runMig(d, 'old cloud factory');
    } catch (e) { closeOld(); F.$('mg_out').innerHTML = ''; F.toast(e.message, 'err'); }
  };

  /* ======================= AUDIT ======================= */
  F.route('audit', {
    title: 'Audit Trail', render() {
      const per = F.period('audit'), s = F.st('audit');
      const list = F.rows('sys_audit').filter(a => a.at.slice(0, 10) >= s.from && a.at.slice(0, 10) <= s.to).sort((a, b) => b.at.localeCompare(a.at));
      return F.head('Audit trail', '', 'Who did what and when. Ledger entries themselves are never edited or deleted.') + per + F.table([['When', a => new Date(a.at).toLocaleString()], ['User', a => F.esc(a.user)], ['Action', a => F.esc(a.action)], ['Area', a => F.esc(F.COLS[a.col] || a.col)], ['Ref', a => F.esc(a.ref)], ['Details', a => F.esc(a.summary)]], list, { empty: 'Nothing in this period.' });
    }
  });
})(window.F);
