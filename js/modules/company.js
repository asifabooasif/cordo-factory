/* ============================================================================
   COMPANIES (like desktop accounting packages)
   · Company manager: every company with logo, code, financial year, start of
     books; open, edit, back up, delete.
   · New company wizard: 1 company details → 2 financial year & tax →
     3 start empty or copy masters from the open company (items & BOM with
     colours, operations & processes, customers & suppliers, employees, chart
     of accounts, settings) → 4 review & create.
   · Company switcher in the top bar (Ctrl+Shift+O), status bar at the bottom
     (company · financial year · books locked to · user · mode · date).
   · Desktop app bridge (window.erpDesk): menu commands, daily automatic backup
     to the PC, restore from a file.
   ============================================================================ */
(F => {
  const esc = F.esc, today = F.today, MON = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const fyLabel = () => { const m = F.setting('fyMonth') || 4, d = new Date(), y = d.getMonth() + 1 >= m ? d.getFullYear() : d.getFullYear() - 1; return m === 1 ? 'FY ' + y : 'FY ' + y + '/' + String(y + 1).slice(2); };
  F.backupData = () => { const d = { _app: 'lanka-factory-erp', _ver: F.ver, _factory: F.factory, _at: new Date().toISOString() }; F.COLLIST.forEach(c => d[c] = F.rows(c)); return d; };
  F.restoreText = async text => { const d = JSON.parse(text); if (d._app !== 'lanka-factory-erp') { if ((d.items || d.parties) && F.importOld) { if (!F.ask('This is a backup of the OLD system. Bring its items, colour packs, parties, employees and operations into ' + F.factory.name + '?')) return 0; await F.importOld(d, 'old backup file'); return 0; } throw new Error('This file is not a backup of this system or the old system'); } if (!F.ask('Restore the ' + F.fd(d._at.slice(0, 10)) + ' backup of ' + ((d._factory || {}).name || '?') + ' into ' + F.factory.name + '? Records with the same id are replaced.')) return 0; const ops = []; F.COLLIST.forEach(c => (d[c] || []).forEach(rec => ops.push({ col: c, rec }))); await F.db.importOps(ops); F.render(); return ops.length; };

  /* ---------- company manager ---------- */
  F.route('companies', {
    title: 'Companies', render() {
      const fs = (F.facs || []).slice().sort((a, b) => a.name.localeCompare(b.name)), own = F.mode === 'local' || (F.profile && F.profile.role === 'owner');
      return F.head('Companies', own ? '<button class="btn p" data-act="coNew">+ New company</button>' : '', 'Each company has completely separate books, stock, payroll and settings. Switch any time with Ctrl+Shift+O.')
        + `<div class="cocards">${fs.map(f => { const cur = f.id === F.fid; return `<div class="cocard ${cur ? 'on' : ''}"><div class="cologo">${f.logo ? `<img src="${esc(f.logo)}">` : esc((f.code || f.name || '?').slice(0, 3))}</div><div class="coinfo"><b>${esc(f.name)}</b> ${cur ? '<span class="bd g">open</span>' : ''}<div class="muted sm">${esc(f.legalName || '')}${f.legalName ? ' · ' : ''}code ${esc(f.code || '')}</div><div class="sm">${f.fyMonth ? 'Financial year from ' + MON[(f.fyMonth || 4) - 1] : ''}${f.booksFrom ? ' · books from ' + F.fd(f.booksFrom) : ''}</div><div class="muted sm">Created ${f.createdAt ? F.fd(f.createdAt.slice(0, 10)) : ''}${f.lastOpened ? ' · last opened ' + F.fd(f.lastOpened.slice(0, 10)) : ''}</div></div>
          <div class="coact">${cur ? `<button class="btn sm" data-act="go" data-id="settings">Company details</button><button class="btn sm" data-act="coBackup">Backup</button>` : `<button class="btn sm p" data-act="coOpen" data-id="${f.id}">Open</button>`}${own && !cur ? `<button class="btn sm d" data-act="coDel" data-id="${f.id}">Delete</button>` : ''}</div></div>`; }).join('')}
          ${own ? `<a href="#" class="cocard add" data-act="coNew"><span>＋</span><b>Create a new company</b><small class="muted">Start empty or copy items, operations, customers and staff from ${esc(F.factory ? F.factory.name : 'the open company')}</small></a>` : ''}</div>`;
    }
  });
  F.act.coOpen = async id => { F.close(); await F.openFactory(id); location.hash = '#/dashboard'; F.toast('Opened ' + F.factory.name); };
  F.act.coBackup = () => F.act.backup();
  F.act.coDel = async id => { const f = F.facs.find(x => x.id === id); const t = prompt('This deletes "' + f.name + '" and ALL its records for ever. Type the company code (' + f.code + ') to confirm:'); if (t == null) return; if (t.trim().toUpperCase() !== String(f.code).toUpperCase()) return F.toast('Code does not match — nothing deleted', 'err'); try { await F.db.deleteFactory(id); F.facs = F.facs.filter(x => x.id !== id); F.toast(f.name + ' deleted'); F.render(); } catch (e) { F.toast(e.message, 'err'); } };

  /* ---------- quick switcher ---------- */
  F.act.coSwitch = () => { F.modal('Switch company', `<input id="co_q" placeholder="Type to find a company…" data-on="coQ" data-live="1"><div id="co_l" class="pal"></div>`, `<button class="btn" data-act="coMgr">Company manager</button><button class="btn p" data-act="coNew">+ New company</button>`, 'md'); F.on.coQ(F.$('co_q')); };
  F.act.coMgr = () => { F.close(); F.go('companies'); };
  F.on.coQ = t => { const q = (t.value || '').toLowerCase(); F.$('co_l').innerHTML = (F.facs || []).filter(f => (f.name + ' ' + f.code).toLowerCase().includes(q)).map(f => `<a href="#" data-act="coOpen" data-id="${f.id}" class="pr"><span class="cbi">${f.logo ? `<img src="${esc(f.logo)}">` : '🏭'}</span><span class="cbt"><span class="cbn1">${esc(f.name)}</span><span class="cbtags"><em>${esc(f.code || '')}</em>${f.id === F.fid ? '<em class="c">open now</em>' : ''}</span></span></a>`).join('') || '<p class="muted">No company</p>'; };

  /* ---------- new company wizard ---------- */
  const W = { step: 1, d: {} };
  F.act.coNew = () => { W.step = 1; W.d = { fyMonth: 4, booksFrom: today().slice(0, 8) + '01', vatRate: 18, copy: {} }; wiz(); };
  const keep = () => { const g = id => F.$(id) ? (F.$(id).type === 'checkbox' ? F.$(id).checked : F.$(id).value) : undefined; const d = W.d;
    [['name', 'cw_n'], ['code', 'cw_c'], ['legalName', 'cw_ln'], ['regNo', 'cw_rg'], ['vatNo', 'cw_vn'], ['address', 'cw_ad'], ['phone', 'cw_ph'], ['email', 'cw_em'], ['website', 'cw_web'], ['booksFrom', 'cw_bf'], ['vatRate', 'cw_vr']].forEach(([k, id]) => { const v = g(id); if (v !== undefined) d[k] = v; });
    if (F.$('cw_fy')) d.fyMonth = +F.val('cw_fy'); if (F.$('cw_vat')) d.vatOn = F.chk('cw_vat'); F.$$('.cwcp').forEach(x => d.copy[x.value] = x.checked); };
  const STEPS = ['Company', 'Financial year & tax', 'Start from', 'Review'];
  const wiz = () => { const d = W.d, s = W.step, has = F.fid && F.rows('mst_items').length;
    const head = `<div class="wsteps">${STEPS.map((t, i) => `<span class="${i + 1 === s ? 'on' : i + 1 < s ? 'done' : ''}"><b>${i + 1 < s ? '✓' : i + 1}</b>${t}</span>`).join('')}</div>`;
    let b = '';
    if (s === 1) b = `<div class="row2">${F.fld('Company / trade name *', F.inp('cw_n', d.name || '', { ph: 'Lanka Slipper Works' }))}${F.fld('Short code *', F.inp('cw_c', d.code || '', { ph: 'LSW' }))}</div><div class="row2">${F.fld('Legal name (as registered)', F.inp('cw_ln', d.legalName || '', { ph: 'Lanka Slipper Works (Pvt) Ltd' }))}${F.fld('Business registration no', F.inp('cw_rg', d.regNo || ''))}</div>${F.fld('Address', F.inp('cw_ad', d.address || ''))}<div class="row3">${F.fld('Phone', F.inp('cw_ph', d.phone || ''))}${F.fld('Email', F.inp('cw_em', d.email || ''))}${F.fld('Website', F.inp('cw_web', d.website || ''))}</div>${F.fld('Logo', '<input type="file" accept="image/*" data-on="cwLogo">' + (d.logo ? `<img src="${d.logo}" style="height:46px;margin-left:10px;vertical-align:middle">` : ''))}`;
    if (s === 2) b = `<div class="row2">${F.fld('Financial year starts in', F.sel('cw_fy', MON.map((m, i) => [i + 1, m]), d.fyMonth))}${F.fld('Books start on (opening balances date)', F.inp('cw_bf', d.booksFrom, { type: 'date' }))}</div><p class="muted sm">Sri Lankan companies usually use April – March. Opening balances (cash, bank, customers, suppliers, stock) are entered as at the books start date in Accounting → Opening Balances.</p><div class="row3"><label class="sm" style="align-self:center"><input type="checkbox" id="cw_vat" ${d.vatOn ? 'checked' : ''}> VAT registered</label>${F.fld('VAT no', F.inp('cw_vn', d.vatNo || ''))}${F.fld('VAT rate %', F.inp('cw_vr', d.vatRate, { type: 'number' }))}</div><p class="muted sm">Currency: Sri Lankan Rupees (LKR). EPF 8% / 12%, ETF 3% and working days can be changed later in Settings.</p>`;
    if (s === 3) { const opt = [['items', 'Items, articles, colours & BOMs', F.rows('mst_items').length + ' items'], ['ops', 'Operations, piece rates & processes', F.rows('mst_operations').length + ' operations'], ['parties', 'Customers & suppliers (no balances)', F.rows('mst_parties').length], ['emps', 'Employees (no balances)', F.rows('mst_employees').length], ['coa', 'Own accounts in the chart of accounts', F.rows('acc_accounts').filter(a => !a.sys).length], ['settings', 'Settings (print, payroll, categories, fixed costs list)', '']];
      b = has ? `<p>Start with the standard slipper-factory chart of accounts, and optionally copy master data from <b>${esc(F.factory.name)}</b>. Only masters are copied — no transactions, balances or stock.</p><div class="cwopt">${opt.map(([k, l, n]) => `<label><input type="checkbox" class="cwcp" value="${k}" ${d.copy[k] ? 'checked' : ''}> ${l} <small class="muted">${n}</small></label>`).join('')}</div>` : '<p>The company starts with the standard slipper-factory chart of accounts and settings. You can bring data from the old system after creating it (System → Data, Backup & Migration).</p>'; }
    if (s === 4) { const cp = Object.keys(d.copy).filter(k => d.copy[k]); b = `<table class="cbdt"><tr><td>Name</td><td><b>${esc(d.name)}</b> (${esc(String(d.code).toUpperCase())})</td></tr><tr><td>Legal name</td><td>${esc(d.legalName || '—')}</td></tr><tr><td>Reg. no / VAT no</td><td>${esc(d.regNo || '—')} / ${esc(d.vatNo || '—')}</td></tr><tr><td>Address</td><td>${esc(d.address || '—')}</td></tr><tr><td>Phone / email</td><td>${esc(d.phone || '—')} / ${esc(d.email || '—')}</td></tr><tr><td>Financial year</td><td>from ${MON[d.fyMonth - 1]}</td></tr><tr><td>Books start</td><td>${F.fd(d.booksFrom)}</td></tr><tr><td>VAT</td><td>${d.vatOn ? 'registered, ' + d.vatRate + '%' : 'not registered'}</td></tr><tr><td>Copy from ${esc(F.factory ? F.factory.name : '')}</td><td>${cp.length ? cp.join(', ') : 'nothing — empty company'}</td></tr></table>`; }
    F.modal('New company', head + `<div class="wbody">${b}</div>`, `${s > 1 ? '<button class="btn" data-act="cwBack">◀ Back</button>' : '<button class="btn" data-act="close">Cancel</button>'}${s < 4 ? '<button class="btn p" data-act="cwNext">Next ▶</button>' : '<button class="btn p" data-act="cwCreate">Create company</button>'}`, 'lg'); };
  F.on.cwLogo = t => { const f = t.files[0]; if (!f) return; const img = new Image(), u = URL.createObjectURL(f); img.onload = () => { const k = Math.min(1, 240 / Math.max(img.width, img.height)), c = document.createElement('canvas'); c.width = img.width * k; c.height = img.height * k; c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); keep(); W.d.logo = c.toDataURL('image/png'); wiz(); }; img.src = u; };
  F.act.cwBack = () => { keep(); W.step--; wiz(); };
  F.act.cwNext = () => { keep(); const d = W.d; if (W.step === 1) { if (!d.name || !d.code) return F.toast('Name and short code are required', 'err'); if ((F.facs || []).some(f => String(f.code).toUpperCase() === String(d.code).toUpperCase())) return F.toast('Code ' + d.code + ' is already used by another company', 'err'); } if (W.step === 2 && !d.booksFrom) return F.toast('Choose the books start date', 'err'); W.step++; wiz(); };
  F.act.cwCreate = async () => {
    const d = W.d, code = String(d.code).toUpperCase(), cp = d.copy, ops = [], strip = r => { const x = F.clone(r); delete x.createdAt; delete x.updatedAt; if (x.pics) x.pics = x.pics.filter(p => p.src === 'drive'); return x; };
    if (F.fid) {
      if (cp.items) ['mst_items', 'mst_variants'].forEach(c => F.rows(c).forEach(r => ops.push({ col: c, rec: strip(r) })));
      if (cp.ops) { F.rows('mst_operations').forEach(r => ops.push({ col: 'mst_operations', rec: strip(r) })); const p = F.get('sys_settings', 'process'); if (p) ops.push({ col: 'sys_settings', rec: strip(p) }); }
      if (cp.parties) F.rows('mst_parties').forEach(r => ops.push({ col: 'mst_parties', rec: strip(r) }));
      if (cp.emps) F.rows('mst_employees').forEach(r => ops.push({ col: 'mst_employees', rec: strip(r) }));
      if (cp.coa) F.rows('acc_accounts').filter(a => !a.sys).forEach(r => ops.push({ col: 'acc_accounts', rec: strip(r) }));
      if (cp.settings) F.rows('acc_recurring').forEach(r => ops.push({ col: 'acc_recurring', rec: Object.assign(strip(r), { months: [], amounts: {} }) }));
    }
    const base = cp.settings && F.fid ? strip(F.get('sys_settings', 'main') || {}) : {};
    ['lockDate', 'gdClientId'].forEach(k => delete base[k]);
    const main = Object.assign(base, { id: 'main', company: d.name, legalName: d.legalName || '', regNo: d.regNo || '', vatNo: d.vatNo || '', address: d.address || '', phone: d.phone || '', email: d.email || '', website: d.website || '', fyMonth: d.fyMonth, openingDate: d.booksFrom, vatOn: !!d.vatOn, vatRate: +d.vatRate || 18, logo: d.logo || '', lockDate: '' });
    const f = { id: code.toLowerCase().replace(/[^a-z0-9]/g, '') + '-' + F.uid().slice(-5), name: d.name, code, legalName: d.legalName || '', fyMonth: d.fyMonth, booksFrom: d.booksFrom, logo: d.logo || '', createdAt: new Date().toISOString(), createdBy: F.user };
    try { F.close(); await F.db.saveFactory(f); F.facs = (F.facs || []).concat(f); await F.openFactory(f.id); await F.db.importOps(ops.concat([{ col: 'sys_settings', rec: main }])); F.render(); location.hash = '#/dashboard'; F.toast(d.name + ' created' + (ops.length ? ' — ' + ops.length + ' master records copied' : '')); }
    catch (e) { F.toast(e.message, 'err'); }
  };
  /* keep the company card (logo, name) in step with Settings */
  F.hooks.afterCommit.push(ops => { const m = ops.find(o => o.col === 'sys_settings' && o.rec && o.rec.id === 'main'); if (!m || !F.factory) return; const r = m.rec, f = F.factory, ch = {}; if (r.company && r.company !== f.name) ch.name = r.company; if ((r.logo || '') !== (f.logo || '')) ch.logo = r.logo || ''; if (r.fyMonth && r.fyMonth !== f.fyMonth) ch.fyMonth = r.fyMonth; if (r.legalName != null && r.legalName !== (f.legalName || '')) ch.legalName = r.legalName; if (Object.keys(ch).length) { Object.assign(f, ch); F.db.saveFactory(f).catch(() => { }); bar(); } });

  /* ---------- top bar company button + status bar ---------- */
  const bar = () => {
    let b = F.$('cobtn'); if (!b) { const top = document.querySelector('header.top'); if (!top) return; top.insertAdjacentHTML('beforeend', '<button id="cobtn" class="cobtn" data-act="coSwitch" title="Switch company (Ctrl+Shift+O)"></button>'); b = F.$('cobtn'); }
    const f = F.factory || {}; b.innerHTML = `${f.logo ? `<img src="${esc(f.logo)}">` : '<span>🏭</span>'}<b>${esc(f.name || 'Company')}</b><small>${fyLabel()}</small><i>▾</i>`;
    let sb = F.$('stbar'); if (!sb) { document.querySelector('main.main').insertAdjacentHTML('beforeend', '<footer id="stbar" class="stbar"></footer>'); sb = F.$('stbar'); }
    const lk = F.setting('lockDate');
    sb.innerHTML = `<span>🏭 ${esc(f.name || '')}</span><span>${fyLabel()}</span><span>${lk ? '🔒 locked to ' + F.fd(lk) : '🔓 not locked'}</span><span>👤 ${esc(F.mode === 'local' ? 'This computer' : F.user || '')} · ${esc({ owner: 'Owner', accountant: 'Accountant', viewer: 'View only' }[F.role] || '')}</span><a href="#" data-act="signOut" title="Sign out and open the start screen">⏻ Sign out</a><span>${F.mode === 'cloud' ? (navigator.onLine ? '☁ Cloud · online' : '⚠ Offline') : '💾 This computer'}</span>${window.erpDesk ? '<span>🖥 Desktop app</span>' : ''}<span class="sp"></span><span>${new Date().toLocaleDateString(undefined, { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' })}</span><span class="muted">Ctrl+K search · Ctrl+Shift+O company · F1 help</span>`;
  };
  const of0 = F.openFactory; F.openFactory = async fid => { await of0(fid); try { F.factory.lastOpened = new Date().toISOString(); F.db.saveFactory(F.factory).catch(() => { }); } catch (e) { } bar(); deskAuto(); };
  F.hooks.afterCommit.push(() => { if (F.$('stbar')) bar(); });
  addEventListener('online', bar); addEventListener('offline', bar);
  document.addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'o') { e.preventDefault(); F.act.coSwitch(); } if (e.key === 'F1' && !e.ctrlKey) { e.preventDefault(); F.go('guide'); } });
  F.MENU.forEach(g => { if (g.g === 'System' && !g.items.some(x => x[0] === 'companies')) g.items.unshift(['companies', 'Companies']); });

  /* ---------- sign out (v3.34.3) ----------
     cloud: the Google account is signed out. "This computer": the start screen opens again — before, it only reloaded into the same books.
     The books stay on this computer; "This computer only" opens them again. */
  F.act.signOut = async () => { try { sessionStorage.removeItem('cordo_unlocked'); } catch (e) { }
    if (F.mode === 'cloud') { try { await firebase.auth().signOut(); } catch (e) { console.warn(e); } } else localStorage.removeItem('ferp_mode');
    location.reload(); };
  /* v3.35.1: "Create your factory" had no way out — a computer without a company was stuck there */
  { const g = F.$('gate'), exit = () => { if (g.hidden || !F.$('nf_name') || !g.contains(F.$('nf_name')) || F.$('gateout')) return; const box = g.querySelector('.gc') || g;
      box.insertAdjacentHTML('beforeend', `<div id="gateout" style="margin-top:14px"><p class="muted sm">${F.mode === 'local' ? 'You are in "This computer only". Your cloud books are safe — go back to open them.' : 'Signed in as ' + esc(F.user || '')}</p><button class="btn" data-act="signOut">← ${F.mode === 'local' ? 'Back to the start screen' : 'Sign out'}</button></div>`); };
    if (g) { new MutationObserver(exit).observe(g, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden'] }); exit(); } }
  /* the last company of each data location, so changing location never opens the wrong one */
  try { const k = localStorage.getItem('ferp_fid_' + F.mode); if (F.mode && k) localStorage.setItem('ferp_fid', k); } catch (e) { }
  { const of1 = F.openFactory; F.openFactory = async fid => { const r = await of1(fid); try { localStorage.setItem('ferp_fid_' + F.mode, fid); } catch (e) { } return r; }; }

  /* ---------- desktop app bridge ---------- */
  F.CMD = {
    newCompany: () => F.act.coNew(), signOut: () => F.act.signOut(), switchCompany: () => F.act.coSwitch(), companies: () => F.go('companies'),
    invoice: () => { F.go('invoices'); setTimeout(() => F.act.invNew(), 60); }, receipt: () => { F.go('receipts'); setTimeout(() => F.act.rcNew(), 60); },
    bill: () => { F.go('bills'); setTimeout(() => F.act.billNew(), 60); }, payment: () => { F.go('payments'); setTimeout(() => F.act.payNew(), 60); },
    voucher: () => { F.go('vouchers'); setTimeout(() => F.act.vNew('payment'), 60); }, journal: () => { F.go('journal'); setTimeout(() => F.act.mjNew(), 60); },
    job: () => { F.go('jobs'); setTimeout(() => F.act.jobNew(), 60); }, production: () => { F.go('prodlog'); setTimeout(() => F.act.logNew(), 60); },
    wagerun: () => { F.go('payroll'); setTimeout(() => F.act.wrNew(), 60); }, keys: () => F.act.keys(), search: () => F.act.palette(), backup: () => deskBackup(true),
    restore: async text => { try { const n = await F.restoreText(text); if (n) F.toast(n + ' records restored'); } catch (e) { F.toast(e.message, 'err'); } }
  };
  const deskBackup = async manual => { if (!window.erpDesk || !F.fid) { if (manual) F.act.backup(); return; } try { const r = await erpDesk.saveBackup({ company: F.factory.code || F.factory.name, name: (F.factory.code || 'company') + '-' + today() + '.json', json: JSON.stringify(F.backupData()) }); localStorage.setItem('ferp_autobk_' + F.fid, today()); if (manual) F.toast('Backup saved: ' + r.path); } catch (e) { F.toast('Backup failed: ' + e.message, 'err'); } };
  const deskAuto = () => { if (window.erpDesk && localStorage.getItem('ferp_autobk_' + F.fid) !== today()) setTimeout(() => deskBackup(false), 4000); };
  if (window.erpDesk) { document.documentElement.classList.add('desktop'); erpDesk.onCmd((c, arg) => { if (c.startsWith('go:')) return F.go(c.slice(3)); const f = F.CMD[c]; if (f) f(arg); }); setInterval(deskAuto, 3600e3); }
})(window.F);
