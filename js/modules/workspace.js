/* ============================================================================
   WORKSPACE: Notification Center, Today (daily workflow), Setup Wizard,
   personal settings & account menu.
   (Restores: notify.js, daily-hub.js, setup.js, profiles.js, accountmenu.js,
    syncstatus.js — rebuilt on the v2 data.)
   ============================================================================ */
(F => {
  const LS = (k, d) => { try { return JSON.parse(localStorage.getItem(k + '_' + F.fid) || '') ?? d; } catch (e) { return d; } };
  const SS = (k, v) => localStorage.setItem(k + '_' + F.fid, JSON.stringify(v));

  /* ======================= NOTIFICATIONS ======================= */
  const KINDS = { security: 'Security & approvals', sale: 'Sales & receipts', purchase: 'Purchases & supplier payments', pay: 'Salaries, wages & advances paid', prod: 'Production & releases', cheque: 'Cheques', cancel: 'Cancellations', msg: 'Messages from the owner' };
  const nset = () => Object.assign({ popup: false, kinds: Object.keys(KINDS) }, LS('ferp_nset', {}));
  /* create notification records inside the same save as the transaction */
  F.hooks.beforeCommit.push(ops => {
    if (ops.some(o => o.col === 'sys_notify')) return;
    const add = (kind, title, body, route, level) => ops.push({ col: 'sys_notify', rec: { id: F.uid(), at: new Date().toISOString(), kind, title, body: body || '', route: route || '', level: level || 'info', by: F.user || '' } });
    ops.filter(o => o.col === 'sys_audit' && !o.del).forEach(o => {
      const a = o.rec, s = a.summary ? ' · Rs ' + a.summary : '';
      if (a.action === 'post' && a.col === 'sal_invoices') add('sale', 'Invoice ' + a.ref + ' posted', s, 'invoices');
      if (a.action === 'post' && a.col === 'sal_receipts') add('sale', 'Money received ' + a.ref, s, 'receipts');
      if (a.action === 'post' && a.col === 'pur_bills') add('purchase', 'Supplier bill ' + a.ref, s, 'bills');
      if (a.action === 'post' && a.col === 'pur_payments') add('purchase', 'Supplier paid ' + a.ref, s, 'payments');
      if (a.action === 'post' && a.col === 'prd_releases') add('prod', 'Goods released ' + a.ref, a.summary, 'jobs');
      if (a.action === 'complete') add('prod', 'Job ' + a.ref + ' completed', a.summary, 'jobs');
      if (a.action === 'bounce') add('cheque', 'Cheque ' + a.ref + ' returned unpaid', '', 'cheques', 'warn');
      if (a.action === 'clear') add('cheque', 'Cheque ' + a.ref + ' cleared', '', 'cheques');
      if (a.action === 'cancel') add('cancel', 'Cancelled: ' + a.ref, F.COLS[a.col] || a.col, '', 'warn');
    });
    ops.filter(o => o.col === 'acc_journal' && !o.del && o.rec.src && ['paypay', 'advance'].includes(o.rec.src.t) && !o.rec.void).forEach(o => o.rec.lines.filter(l => l.dr && l.e && ['2200', '1250', '1255'].includes(l.a)).forEach(l => add('pay', 'Paid Rs ' + F.m(l.dr) + ' to ' + F.ename(l.e), l.a === '2200' ? 'Salary / wages' : l.a === '1250' ? 'Salary advance' : 'Staff loan', 'payroll')));
  });
  const readSet = () => new Set(LS('ferp_nread', []));
  const notes = () => { const k = nset().kinds; return F.rows('sys_notify').filter(n => (k.includes(n.kind) || n.kind === 'security') && (n.kind !== 'security' || F.isOwner() || n.to === F.user)).sort((a, b) => b.at.localeCompare(a.at)); };
  let AL = null, ALv = -1;
  F.alerts = () => {
    if (ALv === F.dver() && AL) return AL;
    const t = F.today(), out = [];
    const due = F.live('bnk_cheques').filter(c => F.chqOpen(c) && c.chqDate <= F.addDays(t, 3)); if (due.length) out.push(['🏦', due.length + ' cheques due within 3 days (' + F.m(F.sum(due, c => c.amount)) + ')', 'cheques']);
    const od = F.live('sal_invoices').filter(i => F.docDueDate(i) < t && F.invStatus(i) !== 'paid'); if (od.length) out.push(['⏰', od.length + ' overdue invoices', 'invoices']);
    const bd = F.live('pur_bills').filter(b => b.due <= F.addDays(t, 3) && F.billStatus(b) !== 'paid'); if (bd.length) out.push(['🧾', bd.length + ' supplier bills due within 3 days', 'bills']);
    const low = F.rows('mst_items').filter(i => i.cat !== F.FG && i.min > 0 && i.active !== false && F.stock(i.id, '').qty <= i.min); if (low.length) out.push(['📦', low.length + ' materials at re-order level', 'stock']);
    const late = F.openJobs().filter(j => j.due && j.due < t); if (late.length) out.push(['🏭', late.length + ' jobs past their due date', 'jobs']);
    const unpaid = -F.drBal({ a: '2200' }); if (unpaid > 0) out.push(['👷', 'Net pay not yet paid: ' + F.m(unpaid), 'payroll']);
    const err = F.checks().filter(c => !c.ok && !c.warn); if (err.length) out.push(['❌', err.length + ' books check errors', 'health']);
    AL = out; ALv = F.dver(); return out;
  };
  const bell = () => { let b = F.$('bell'); if (!b) { b = document.createElement('button'); b.id = 'bell'; b.className = 'bell'; b.dataset.act = 'nOpen'; b.title = 'Notifications'; F.$('fsel').before(b); } const r = readSet(), n = notes().filter(x => !r.has(x.id)).length + F.alerts().length; b.innerHTML = '🔔' + (n ? `<i>${n > 99 ? '99+' : n}</i>` : ''); };
  const popups = () => {
    const s = nset(), last = LS('ferp_nlast', ''), fresh = notes().filter(n => n.at > last);
    if (fresh.length) SS('ferp_nlast', fresh[0].at);
    if (!last || !s.popup || !('Notification' in window) || Notification.permission !== 'granted') return;
    fresh.filter(n => n.by !== F.user || F.mode === 'local').slice(0, 3).forEach(n => { try { new Notification(n.title, { body: n.body, icon: 'icons/icon-192.png', tag: n.id }); } catch (e) { } });
  };
  const rr = F.render; F.render = () => { rr(); if (F.fid) { bell(); popups(); } };
  F.act.nOpen = () => {
    const s = F.st('notif', { tab: 'msg' }), r = readSet(), list = notes().slice(0, 150), al = F.alerts();
    let b = F.tabs('notif', [['msg', 'Activity (' + list.filter(x => !r.has(x.id)).length + ' new)'], ['alerts', 'Alerts (' + al.length + ')'], ['set', 'Settings']].concat(F.isOwner() ? [['send', 'Send message']] : []), s.tab).replace(/data-act="tab"/g, 'data-act="nTab"');
    if (s.tab === 'msg') b += list.length ? list.map(n => `<div class="nrow ${r.has(n.id) ? '' : 'new'} ${n.level}" ${n.route ? `data-act="nGo" data-id="${n.id}"` : ''}><b>${F.esc(n.title)}</b><small>${F.esc(n.body)}</small><span>${new Date(n.at).toLocaleString()} · ${F.esc(n.by)}</span></div>`).join('') : F.empty('No activity yet.');
    if (s.tab === 'alerts') b += al.length ? al.map(([i, t, g]) => `<div class="nrow" data-act="nRoute" data-id="${g}"><b>${i} ${F.esc(t)}</b></div>`).join('') : F.empty('No alerts. ✅');
    if (s.tab === 'set') { const st = nset(); b += `<h3>Show these in the activity list</h3>${Object.entries(KINDS).map(([k, l]) => `<label style="display:block;padding:3px 0"><input type="checkbox" class="nk" value="${k}" ${st.kinds.includes(k) ? 'checked' : ''}> ${l}</label>`).join('')}<h3 style="margin-top:10px">Pop-ups</h3><label><input type="checkbox" id="n_pop" ${st.popup ? 'checked' : ''}> Show a desktop / phone pop-up for new activity (also from other people)</label><p class="muted sm">Settings are kept on this device.</p><button class="btn p" data-act="nSetSave">Save</button>`; }
    if (s.tab === 'send') b += `${F.fld('Title', F.inp('nm_t', ''))}${F.fld('Message', '<textarea id="nm_b" rows="3"></textarea>')}<button class="btn p" data-act="nSend">Send to everyone in this factory</button>`;
    F.modal('Notification center', b, `<button class="btn" data-act="nReadAll">Mark all read</button><button class="btn" data-act="close">Close</button>`, 'md');
  };
  F.act.nTab = v => { F.st('notif').tab = v.split('|')[1]; F.act.nOpen(); };
  F.act.nGo = id => { const n = F.get('sys_notify', id), r = readSet(); r.add(id); SS('ferp_nread', [...r].slice(-1000)); F.close(); if (n.route) F.go(n.route); };
  F.act.nRoute = g => { F.close(); F.go(g); };
  F.act.nReadAll = () => { SS('ferp_nread', notes().slice(0, 1000).map(n => n.id)); F.close(); F.render(); };
  F.act.nSetSave = async () => { const p = F.chk('n_pop'); if (p && 'Notification' in window && Notification.permission !== 'granted') { const x = await Notification.requestPermission(); if (x !== 'granted') F.toast('The browser blocked notifications', 'err'); } SS('ferp_nset', { popup: p, kinds: F.$$('.nk:checked').map(x => x.value) }); F.toast('Saved', 'ok'); F.close(); F.render(); };
  F.act.nSend = () => { const t = F.val('nm_t'); if (!t) return F.toast('Enter a title', 'err'); F.db.commit([{ col: 'sys_notify', rec: { id: F.uid(), at: new Date().toISOString(), kind: 'msg', title: t, body: F.val('nm_b'), route: '', level: 'info', by: F.user || '' } }]).then(() => { F.toast('Sent', 'ok'); F.close(); F.render(); }); };

  /* ======================= TODAY (daily workflow) ======================= */
  F.route('today', {
    title: 'Today', render() {
      const d = F.st('today', { d: F.today() }).d, wd = F.dayWeight ? F.dayWeight(d) : 1;
      const att = F.get('pay_attendance', d), logs = F.live('prd_logs').filter(l => l.date === d), iss = F.live('prd_issues').filter(i => i.date === d), jes = F.rows('acc_journal').filter(j => j.date === d && !j.void && j.src.t !== 'void');
      const vouch = F.live('bnk_vouchers').filter(v => v.date === d), chq = F.live('bnk_cheques').filter(c => F.chqOpen(c) && c.chqDate === d), inv = F.live('sal_invoices').filter(i => i.date === d && !i.opening && !i.charge), dn = F.live('sal_deliveries').filter(x => x.date === d);
      const step = (ok, t, sub, act, id) => `<li>${ok ? '✅' : '⬜'} <div style="flex:1"><b>${t}</b><br><small class="muted">${sub}</small></div>${act ? `<button class="btn sm edit" data-act="${act}" ${id ? `data-id="${id}"` : ''}>Open</button>` : ''}</li>`;
      return F.head('Today', `<input type="date" value="${d}" data-on="todayD" style="width:auto">`, wd ? (wd === .5 ? 'Half working day.' : 'Working day.') + ' Work through the list from top to bottom.' : '<b>Day off</b> (' + F.esc((F.dayInfo(d) || {}).n || '') + ').')
        + `<div class="cols"><div class="card"><h3>Daily routine</h3><ul class="chk">
          ${step(att && Object.keys(att.rows || {}).length, '1. Attendance', att ? Object.keys(att.rows).length + ' employees marked' : 'Not entered', 'goAtt')}
          ${step(iss.length, '2. Materials issued to jobs', iss.length ? iss.length + ' notes · ' + F.m(F.sum(iss, i => i.value)) : 'None today (fine if no new packs started)', 'go', 'jobs')}
          ${step(logs.length, '3. Daily production (piece work)', logs.length ? F.sum(logs, l => l.pairs) + ' pair-operations · ' + F.m(F.sum(logs, l => l.amount)) : 'Not entered', 'logNew')}
          ${step(vouch.length, '4. Expenses & petty cash', vouch.length ? vouch.length + ' vouchers · ' + F.m(F.sum(vouch, v => v.total)) : 'None entered', 'vNew', 'payment')}
          ${step(dn.length || inv.length, '5. Deliveries & invoices', dn.length + ' deliveries · ' + inv.length + ' invoices', 'go', 'invoices')}
          ${step(!chq.length, '6. Cheques due today', chq.length ? chq.length + ' cheques waiting (' + F.m(F.sum(chq, c => c.amount)) + ')' : 'Nothing due', 'go', 'cheques')}
          ${step(!F.unallocated(d, d).length, '7. Factory costs on jobs', F.unallocated(d, d).length ? F.m(F.sum(F.unallocated(d, d), x => x.total - x.done)) + ' not allocated' : 'All allocated', 'go', 'alloc')}
        </ul></div><div class="card"><h3>Entries of the day (${jes.length})</h3>${F.table([['Entry', j => `<a href="#" data-act="jeView" data-id="${j.id}">${j.no}</a>`], ['Type', j => F.SRC[j.src.t] || ''], ['Details', j => F.esc(j.narr.slice(0, 60))], ['Amount', j => F.m(j.total), 'r']], jes, { filter: false, empty: 'Nothing posted yet.' })}</div></div>`;
    }
  });
  F.on.todayD = t => { F.st('today').d = t.value; F.render(); };
  F.act.goAtt = () => { F.st('attendance').d = F.st('today').d; F.st('attendance').tab = 'day'; F.go('attendance'); };

  /* ======================= SETUP WIZARD ======================= */
  F.route('setup', {
    title: 'Setup Wizard', render() {
      const n = c => F.rows(c).length, o = (F.get('sys_settings', 'opening') || { sections: {} }).sections, s = F.settings();
      const steps = [
        [!!(s.company && s.address), 'Factory details', 'Name, address, phone, VAT — printed on every document', 'settings'],
        [!!F.get('sys_settings', 'legacy'), 'Bring data from the old system (optional)', 'Items with BOM, parties, employees, piece rates', 'data'],
        [F.cashBank().length > 2 || F.accts(a => a.kind === 'bank').some(a => a.bankNo), 'Bank & cash accounts', 'Add every bank account and cash box to the chart of accounts', 'coa'],
        [n('mst_items') > 0 && F.rows('mst_items').some(i => i.cat !== F.FG), 'Materials, accessories, packing, miscellaneous', 'With purchase prices and re-order levels', 'items'],
        [F.rows('mst_items').some(i => i.cat === F.FG), 'Articles (finished goods)', 'Size run, colour packs, selling price per pack', 'items'],
        [F.rows('mst_items').filter(i => i.cat === F.FG).every(i => (i.bom || []).length) && F.rows('mst_items').some(i => i.cat === F.FG), 'Bill of materials for every article', 'Materials per pair with wastage %, plus the miscellaneous Rs per pair', 'items'],
        [n('mst_operations') > 0, 'Operations & piece rates', 'Cutting, stitching, pasting… rate per pair; finished-goods rules', 'operations'],
        [F.rows('mst_parties').some(p => p.type !== 'supplier'), 'Customers', 'With credit days and limits', 'customers'],
        [F.rows('mst_parties').some(p => p.type !== 'customer'), 'Suppliers', '', 'suppliers'],
        [n('mst_employees') > 0, 'Employees', 'Pay type, rate, EPF', 'employees'],
        [!!s.weekPattern || n('pay_calendar') > 0, 'Working days', 'Weekly pattern and holidays', 'calendar'],
        [!!s.openingDate && Object.keys(o).some(k => o[k].je), 'Opening balances', 'Cash & bank, customers, suppliers, stock, staff advances, cheques', 'opening'],
        [!F.bal('3200') && !!s.openingDate, 'Move opening balance equity to capital', 'Last step of the openings', 'opening'],
        [F.checks().every(c => c.ok || c.warn), 'Books check', 'Everything should be green', 'health']
      ], done = steps.filter(x => x[0]).length;
      return F.head('Setup wizard', '', 'Follow the steps in order. Each step opens the screen where it is done; the tick appears by itself when it is complete.')
        + `<div class="card"><div class="bar" style="height:12px"><i style="width:${done / steps.length * 100}%"></i></div><p class="muted sm">${done} of ${steps.length} done</p><ul class="chk">${steps.map((x, i) => `<li>${x[0] ? '✅' : '⬜'}<div style="flex:1"><b>${i + 1}. ${x[1]}</b><br><small class="muted">${x[2]}</small></div><a class="btn sm" href="#/${x[3]}">Open</a></li>`).join('')}</ul></div>`;
    }
  });

  /* ======================= PERSONAL SETTINGS & ACCOUNT MENU ======================= */
  const PK = 'ferp_prefs';
  const prefs = () => { try { return Object.assign({ zoom: 100, density: 'comfortable', start: 'dashboard' }, JSON.parse(localStorage.getItem(PK) || '{}')); } catch (e) { return { zoom: 100, density: 'comfortable', start: 'dashboard' }; } };
  const applyPrefs = () => { const p = prefs(); document.documentElement.style.fontSize = ''; document.body.style.zoom = p.zoom === 100 ? '' : p.zoom + '%'; document.body.classList.toggle('compact', p.density === 'compact'); };
  applyPrefs();
  const first = F.openFactory; F.openFactory = async fid => { await first(fid); const p = prefs(); if (!location.hash || location.hash === '#/' ) { if (p.start && F.routes[p.start]) location.hash = '#/' + p.start; } acct(); if (!F.rows('mst_items').length && F.canEdit() && !location.hash.includes('setup')) location.hash = '#/setup'; };
  const acct = () => { let b = F.$('acctb'); if (!b) { b = document.createElement('button'); b.id = 'acctb'; b.className = 'acctb'; b.dataset.act = 'acctMenu'; F.$('fsel').after(b); } const nm = (F.profile && F.profile.name) || F.user || 'Me'; b.textContent = nm.trim()[0].toUpperCase(); b.title = nm; };
  F.act.acctMenu = () => {
    const p = prefs();
    F.modal('My account', `<p><b>${F.esc((F.profile && F.profile.name) || F.user)}</b><br><span class="muted">${F.esc(F.user)} · ${{ owner: 'Owner', accountant: 'Accountant', viewer: 'View only' }[F.role]} · ${F.esc(F.factory.name)}</span><br><span class="muted sm">${F.mode === 'cloud' ? 'Cloud · ' + (navigator.onLine ? 'online' : 'offline — saving on this device') : 'This computer only'}</span></p>
      <h3>Appearance (this device)</h3><div class="row3">${F.fld('Text size', F.sel('pf_z', [[90, 'Small'], [100, 'Normal'], [110, 'Large'], [125, 'Extra large']], p.zoom))}${F.fld('Density', F.sel('pf_d', [['comfortable', 'Comfortable'], ['compact', 'Compact']], p.density))}${F.fld('Start screen', F.sel('pf_s', [['dashboard', 'Dashboard'], ['today', 'Today'], ['invoices', 'Sales invoices'], ['jobs', 'Jobs'], ['vouchers', 'Vouchers']], p.start))}</div>
      <div class="pa"><button class="btn" data-act="theme">Light / dark</button>${F.facs.length > 1 ? '<span class="muted sm">Switch factory with the box at the top.</span>' : ''}${F.isOwner() ? '<button class="btn" data-act="addFactory">+ New factory</button>' : ''}<button class="btn" data-act="go" data-id="setup">Setup wizard</button><button class="btn" data-act="go" data-id="guide">User guide</button></div>
      <h3 style="margin-top:12px">Keyboard</h3><p class="muted sm">Ctrl+K search everything · Alt+A assistant · Esc close a window · ↑↓ Enter in any search box</p>`,
      `<button class="btn d" data-act="signOut">Sign out</button><button class="btn" data-act="close">Close</button><button class="btn p" data-act="prefSave">Save</button>`, 'md');
  };
  F.act.prefSave = () => { localStorage.setItem(PK, JSON.stringify({ zoom: +F.val('pf_z'), density: F.val('pf_d'), start: F.val('pf_s') })); applyPrefs(); F.close(); F.toast('Saved', 'ok'); };

  /* menu entries */
  F.MENU[0].items.splice(1, 0, ['today', 'Today']);
  F.MENU.find(g => g.g === 'System').items.unshift(['setup', 'Setup Wizard']);
})(window.F);
