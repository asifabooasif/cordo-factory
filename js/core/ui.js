/* ============================================================================
   UI shell: grouped drop-down sidebar, router, modal, toast, searchable
   combo boxes, editable line grids, tables, tabs, period bar, printing and
   the Ctrl+K search palette.
   ============================================================================ */
(F => {
  /* ---------------- menu: one place, grouped, no duplicates ---------------- */
  F.MENU = [
    { g: 'Home', ic: '🏠', items: [['dashboard', 'Dashboard'], ['health', 'Books Check']] },
    { g: 'Sales', ic: '🛒', items: [['quotes', 'Quotations'], ['deliveries', 'Delivery Notes'], ['invoices', 'Sales Invoices'], ['receipts', 'Customer Receipts'], ['sreturns', 'Sales Returns'], ['customers', 'Customers']] },
    { g: 'Purchases', ic: '🧾', items: [['porders', 'Purchase Orders'], ['grns', 'Goods Received (GRN)'], ['bills', 'Supplier Bills'], ['payments', 'Supplier Payments'], ['preturns', 'Purchase Returns'], ['suppliers', 'Suppliers']] },
    { g: 'Inventory', ic: '📦', items: [['items', 'Items & BOM'], ['stock', 'Stock & Stock Card'], ['adjust', 'Adjustments & Stock Take'], ['mrp', 'Material Planning'], ['labels', 'Article Labels']] },
    { g: 'Production', ic: '🏭', items: [['jobs', 'Jobs & Job Costing'], ['prodlog', 'Daily Production'], ['alloc', 'Job Cost Allocation'], ['operations', 'Operations & Piece Rates'], ['qc', 'Quality Control']] },
    { g: 'Payroll', ic: '👷', items: [['employees', 'Employees'], ['attendance', 'Attendance'], ['calendar', 'Working Days'], ['payroll', 'Payroll Runs'], ['advances', 'Advances & Staff Loans']] },
    { g: 'Cash & Bank', ic: '🏦', items: [['vouchers', 'Vouchers & Expenses'], ['cashbank', 'Cash & Bank Books'], ['cheques', 'Cheque Desk'], ['bankrec', 'Bank Reconciliation'], ['recurring', 'Recurring Expenses']] },
    { g: 'Accounting', ic: '📒', items: [['ledgers', 'Ledgers'], ['journal', 'Journal Entries'], ['coa', 'Chart of Accounts'], ['opening', 'Opening Balances'], ['assets', 'Fixed Assets'], ['loans', 'Bank Loans'], ['close', 'Period Close & Lock']] },
    { g: 'Reports', ic: '📊', items: [['reports', 'Report Center']] },
    { g: 'System', ic: '⚙️', items: [['settings', 'Settings'], ['users', 'Users & Access'], ['data', 'Data, Backup & Migration'], ['audit', 'Audit Trail']] }
  ];
  F.S = {};                                   // per-screen state (filters, tabs)
  F.st = (r, def) => F.S[r] || (F.S[r] = Object.assign({}, def || {}));
  F.route = (id, o) => { F.routes[id] = o; };
  F.cur = () => location.hash.replace(/^#\/?/, '').split('?')[0] || 'dashboard';
  F.go = id => { if (id) { if (F.cur() === id) F.render(); else location.hash = '#/' + id; } else F.render(); };
  let navOpen = {}; try { navOpen = JSON.parse(localStorage.getItem('ferp_nav') || '{}'); } catch (e) { }

  F.renderNav = () => {
    const cur = F.cur();
    F.$('nav').innerHTML = F.MENU.map(g => {
      const its = g.items.filter(([id]) => F.routes[id] && (!F.routes[id].owner || F.isOwner()));
      if (!its.length) return '';
      const has = its.some(([id]) => id === cur), open = has || navOpen[g.g];
      return `<div class="ng ${open ? 'open' : ''}" data-grp="${g.g}"><span>${g.ic}</span><b>${g.g}</b><i>▾</i></div><div class="nb" ${open ? '' : 'hidden'}>${its.map(([id, l]) => `<a class="ni ${id === cur ? 'on' : ''}" href="#/${id}">${l}</a>`).join('')}</div>`;
    }).join('');
  };
  F.render = () => {
    const id0 = F.cur(), deny = F.fid && F.routeAllowed && F.routes[id0] && !F.routeAllowed(id0), id = id0, r = deny ? { title: 'No access', render: () => `<div class="card"><h2>🔒 No access</h2><p>Your role (<b>${F.esc(F.roleLabel ? F.roleLabel(F.role) : F.role)}</b>) does not include this screen. Ask the owner if you need it.</p></div>` } : (F.routes[id0] || F.routes.dashboard);
    F.renderNav();
    if (!F.fid) return;
    F.$('pt').textContent = r.title;
    document.title = r.title + ' · ' + ((F.factory && F.factory.name) ? F.factory.name + ' · ' : '') + 'CORDO';
    try { F.$('view').innerHTML = r.render(); r.after && r.after(); }
    catch (e) { console.error(e); F.$('view').innerHTML = `<div class="card bad">Could not show this screen: ${F.esc(e.message)}</div>`; }
    document.body.classList.remove('menu');
  };
  let rt = null; F.refreshSoon = () => { clearTimeout(rt); rt = setTimeout(() => { if (!F.$('mw').classList.contains('o') && !document.activeElement.matches('input,select,textarea')) F.render(); }, 600); };
  addEventListener('hashchange', () => F.render());

  /* ---------------- global event delegation ---------------- */
  document.addEventListener('click', e => {
    const g = e.target.closest('[data-grp]');
    if (g) { const b = g.nextElementSibling, o = b.hidden; b.hidden = !o; g.classList.toggle('open', o); navOpen[g.dataset.grp] = o; localStorage.setItem('ferp_nav', JSON.stringify(navOpen)); return; }
    const a = e.target.closest('[data-act]');
    if (a && !a.disabled) { const f = F.act[a.dataset.act]; if (f) { e.preventDefault(); f(a.dataset.id, a, e); } else console.warn('no action', a.dataset.act); return; }
    if (!e.target.closest('.cb')) F.$$('.cbl').forEach(x => x.hidden = true);
  });
  const onCh = e => { const t = e.target.closest('[data-on]'); if (t && F.on[t.dataset.on]) F.on[t.dataset.on](t, e); };
  document.addEventListener('change', e => { if (e.target.closest('[data-grid]')) return gridInput(e); onCh(e); });
  document.addEventListener('input', e => { if (e.target.closest('.cb')) return cbInput(e); if (e.target.closest('[data-grid]')) return gridInput(e); if (e.target.matches('[data-filter]')) return tableFilter(e.target); if (e.target.dataset.live) onCh(e); });

  /* ---------------- toast / modal ---------------- */
  F.toast = (m, t) => { const e = document.createElement('div'); e.className = 'toast ' + (t || ''); e.textContent = m; F.$('toasts').appendChild(e); setTimeout(() => e.remove(), t === 'err' ? 7000 : 3500); };
  F.modal = (title, body, foot, size) => {
    F.$('mw').innerHTML = `<div class="m ${size || ''}"><div class="mh"><b>${F.esc(title)}</b><button class="x" data-act="close">✕</button></div><div class="mb">${body}</div>${foot !== '' ? `<div class="mf">${foot || '<button class="btn" data-act="close">Close</button>'}</div>` : ''}</div>`;
    F.$('mw').classList.add('o'); setTimeout(() => { const f = F.$$('#mw input:not([type=hidden]):not([readonly]),#mw select').find(x => !x.closest('.cb')); if (f && !('ontouchstart' in window)) f.focus(); }, 50);
  };
  F.close = () => { F.$('mw').classList.remove('o'); F.$('mw').innerHTML = ''; };
  F.act.close = () => F.close();
  F.ask = m => window.confirm(m);
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && F.$('mw').classList.contains('o') && !(e.target.closest && e.target.closest('.cb'))) F.close(); });

  /* ---------------- small builders ---------------- */
  F.kpi = (l, v, s, cls) => `<div class="kpi ${cls || ''}"><small>${l}</small><b>${v}</b><i>${s || ''}</i></div>`;
  F.fld = (label, inner, cls) => `<label class="f ${cls || ''}"><span>${label}</span>${inner}</label>`;
  F.inp = (id, v, o) => { o = o || {}; return `<input id="${id}" type="${o.type || 'text'}" value="${F.esc(v ?? '')}" ${o.step ? `step="${o.step}"` : ''} ${o.ph ? `placeholder="${F.esc(o.ph)}"` : ''} ${o.ro ? 'readonly' : ''} ${o.on ? `data-on="${o.on}" data-live="1"` : ''} ${o.attr || ''}>`; };
  F.sel = (id, opts, v, o) => { o = o || {}; return `<select id="${id}" ${o.on ? `data-on="${o.on}"` : ''}>${opts.map(x => Array.isArray(x) ? `<option value="${F.esc(x[0])}" ${String(x[0]) === String(v) ? 'selected' : ''}>${F.esc(x[1])}</option>` : `<option ${x === v ? 'selected' : ''}>${F.esc(x)}</option>`).join('')}</select>`; };
  F.badge = (t, c) => `<span class="bd ${c || ''}">${F.esc(t)}</span>`;
  F.stBadge = s => F.badge(s, { open: 'b', draft: '', posted: 'g', paid: 'g', cleared: 'g', completed: 'g', partial: 'y', pending: 'y', deposited: 'b', cancelled: 'r', bounced: 'r', unpaid: 'y', approved: 'b', sent: 'b', accepted: 'g', rejected: 'r', converted: 'g', received: 'g', billed: 'g' }[s] || '');
  F.empty = (t, btn) => `<div class="empty"><div>📭</div><p>${t}</p>${btn || ''}</div>`;
  F.tabs = (r, list, cur) => `<div class="tabs">${list.map(([id, l]) => `<button class="${id === cur ? 'on' : ''}" data-act="tab" data-id="${r}|${id}">${l}</button>`).join('')}</div>`;
  F.act.tab = v => { const [r, t] = v.split('|'); F.st(r).tab = t; F.render(); };
  /* cancelled documents are hidden from the lists unless the user chooses to show them */
  F.showCx = () => { try { return localStorage.getItem('cordo_showcx') === '1'; } catch (e) { return false; } };
  F.cxF = d => F.showCx() || !['cancelled', 'void'].includes(d && d.status);
  F.head = (title, actions, sub) => `<div class="ph"><div><h2>${title}</h2>${sub ? `<p class="muted">${sub}</p>` : ''}</div><div class="pa">${actions || ''}</div></div>`;

  /* table with optional quick-filter box. cols: [[header, fn(row), 'r'|'' , total-fn?]] */
  F.table = (cols, rows, o) => {
    o = o || {};
    if (!rows.length) return F.empty(o.empty || 'Nothing to show yet.', o.emptyBtn);
    const id = 't' + F.uid();
    if (F.stampCol && !o.noStamp && !cols.some(c => c[0] === 'Entered') && rows.filter(r => r && typeof r === 'object' && r.id && r.createdAt).length >= rows.length * 0.6) cols = cols.concat([F.stampCol]);
    const tot = cols.some(c => c[3]) ? `<tfoot><tr>${cols.map((c, i) => `<td class="${c[2] || ''}">${c[3] ? (typeof c[3] === 'function' ? c[3](rows) : c[3]) : (i === 0 ? '<b>Total</b>' : '')}</td>`).join('')}</tr></tfoot>` : '';
    return `${o.filter !== false && rows.length > 8 ? `<input class="tf" data-filter="${id}" placeholder="🔎 Filter ${rows.length} rows…">` : ''}<div class="tw"><table id="${id}" class="${o.cls || ''}"><thead><tr>${cols.map(c => `<th class="${c[2] || ''}">${c[0]}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr ${o.rowAttr ? o.rowAttr(r) : ''}>${cols.map(c => `<td class="${c[2] || ''}">${c[1](r)}</td>`).join('')}</tr>`).join('')}</tbody>${tot}</table></div>`;
  };
  const tableFilter = inp => { const q = inp.value.toLowerCase().trim(), t = F.$(inp.dataset.filter); if (!t) return; t.querySelectorAll('tbody tr').forEach(tr => { tr.style.display = !q || tr.textContent.toLowerCase().includes(q) ? '' : 'none'; }); };

  /* period bar */
  F.period = (r, def) => {
    const s = F.st(r); if (!s.from) { s.from = def === 'fy' ? F.fyStart() : F.monthStart(); s.to = F.today(); }
    return `<div class="pbar"><label>From <input type="date" id="${r}_from" value="${s.from}" data-on="period" data-r="${r}"></label><label>To <input type="date" id="${r}_to" value="${s.to}" data-on="period" data-r="${r}"></label>
      <button class="btn sm" data-act="preset" data-id="${r}|m">This month</button><button class="btn sm" data-act="preset" data-id="${r}|lm">Last month</button><button class="btn sm" data-act="preset" data-id="${r}|fy">This FY</button><button class="btn sm" data-act="preset" data-id="${r}|all">All</button></div>`;
  };
  /* 📑 DOCUMENT LIST TOOLBAR (v3.18): dates (with quick presets), search and sort — the same on every document list.
     o: { amt: r => amount, bal: r => balance still open, party: field holding the party id, txt: r => extra searchable text } */
  const SORTS = [['no-d', 'Newest number first'], ['no-a', 'Oldest number first'], ['date-d', 'Date: newest first'], ['date-a', 'Date: oldest first'], ['amt-d', 'Amount: highest first'], ['amt-a', 'Amount: lowest first'], ['bal-d', 'Still open: highest first'], ['party', 'Party A → Z']];
  const natNo = (a, b) => String(a.no || '').localeCompare(String(b.no || ''), undefined, { numeric: true });
  F.docBar = (r, rows, o) => { o = o || {}; const s = F.st(r); if (!s.dfrom) s.dfrom = '2000-01-01'; if (!s.dto) s.dto = '2099-12-31'; if (!s.dsort) s.dsort = 'no-d'; if (s.dq == null) s.dq = ''; if (!s.dob) { try { s.dob = localStorage.getItem('cordo_dob_' + r) || 'all'; } catch (e) { s.dob = 'all'; } }
    const pname = x => o.party ? (F.pname ? F.pname(x[o.party]) : '') : '', q = String(s.dq || '').trim().toLowerCase();
    const nOb = rows.filter(x => x.opening).length, obMode = s.dob || 'all';
    let L = rows.filter(x => !x.date || (x.date >= s.dfrom && x.date <= s.dto)).filter(x => obMode === 'all' || (obMode === 'hide' ? !x.opening : x.opening));
    if (q) L = L.filter(x => [x.no, x.ref, x.payee, x.narr, x.poNo, pname(x), o.txt ? o.txt(x) : '', o.amt ? F.dc(o.amt(x)) : ''].join(' ').toLowerCase().includes(q));
    const amt = x => o.amt ? o.amt(x) || 0 : x.total || x.amount || x.value || 0, bal = x => o.bal ? o.bal(x) || 0 : 0;
    const k = s.dsort || 'no-d', C = { 'no-d': (a, b) => natNo(b, a), 'no-a': natNo, 'date-d': (a, b) => String(b.date || '').localeCompare(String(a.date || '')) || natNo(b, a), 'date-a': (a, b) => String(a.date || '').localeCompare(String(b.date || '')) || natNo(a, b), 'amt-d': (a, b) => amt(b) - amt(a), 'amt-a': (a, b) => amt(a) - amt(b), 'bal-d': (a, b) => bal(b) - bal(a) || natNo(b, a), party: (a, b) => pname(a).localeCompare(pname(b)) || natNo(b, a) };
    L = L.slice().sort(C[k] || C['no-d']);
    const all = s.dfrom === '2000-01-01' && s.dto === '2099-12-31', P = (id, l) => `<button class="btn sm ${s.dpre === id ? 'p' : ''}" data-act="dpre" data-id="${r}|${id}">${l}</button>`;
    const html = `<div class="pbar docbar"><label>From <input type="date" value="${all ? '' : s.dfrom}" data-on="dDate" data-r="${r}" data-k="dfrom"></label><label>To <input type="date" value="${all ? '' : s.dto}" data-on="dDate" data-r="${r}" data-k="dto"></label>${P('t', 'Today')}${P('w', 'This week')}${P('m', 'This month')}${P('lm', 'Last month')}${P('all', 'All')}
      <input type="search" placeholder="🔍 Number, party, ref, amount…" value="${F.esc(s.dq || '')}" data-on="dQ" data-r="${r}" style="min-width:200px">
      <select data-on="dSort" data-r="${r}">${SORTS.filter(x => x[0] !== 'bal-d' || o.bal).filter(x => x[0] !== 'party' || o.party).map(x => `<option value="${x[0]}" ${k === x[0] ? 'selected' : ''}>${x[1]}</option>`).join('')}</select>
      ${nOb ? `<select data-on="dOb" data-r="${r}" style="width:auto"><option value="all" ${obMode === 'all' ? 'selected' : ''}>With opening balances (${nOb})</option><option value="hide" ${obMode === 'hide' ? 'selected' : ''}>Hide opening balances</option><option value="only" ${obMode === 'only' ? 'selected' : ''}>Only opening balances</option></select>` : ''}<span class="muted sm">${L.length} of ${rows.length}${o.amt || rows.some(x => x.total != null) ? ' · total ' + F.m(F.sum(L.filter(x => !['cancelled', 'void'].includes(x.status)), amt)) : ''}</span></div>`;
    return { html, rows: L }; };
  F.on.dDate = t => { const s = F.st(t.dataset.r); s[t.dataset.k] = t.value || (t.dataset.k === 'dfrom' ? '2000-01-01' : '2099-12-31'); s.dpre = ''; F.render(); };
  F.on.dQ = t => { F.st(t.dataset.r).dq = t.value; F.render(); setTimeout(() => { const el = document.querySelector(`[data-on="dQ"][data-r="${t.dataset.r}"]`); if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); } }); };
  F.on.dSort = t => { F.st(t.dataset.r).dsort = t.value; F.render(); };
  F.on.dOb = t => { F.st(t.dataset.r).dob = t.value; try { localStorage.setItem('cordo_dob_' + t.dataset.r, t.value); } catch (e) { } F.render(); };
  F.act.dpre = v => { const [r, p] = v.split('|'), s = F.st(r), t = F.today(); s.dpre = p;
    if (p === 't') { s.dfrom = t; s.dto = t; } if (p === 'w') { const g = (new Date(t + 'T00:00:00').getDay() + 6) % 7; s.dfrom = F.addDays(t, -g); s.dto = F.addDays(s.dfrom, 6); }
    if (p === 'm') { s.dfrom = F.monthStart(t); s.dto = F.monthEnd(t); } if (p === 'lm') { const d = F.addDays(F.monthStart(t), -1); s.dfrom = F.monthStart(d); s.dto = F.monthEnd(d); } if (p === 'all') { s.dfrom = '2000-01-01'; s.dto = '2099-12-31'; } F.render(); };
  F.on.period = t => { const r = t.dataset.r, s = F.st(r); s.from = F.val(r + '_from'); s.to = F.val(r + '_to'); F.render(); };
  F.act.preset = v => {
    const [r, p] = v.split('|'), s = F.st(r), t = F.today();
    if (p === 'm') { s.from = F.monthStart(t); s.to = F.monthEnd(t); }
    if (p === 'lm') { const d = F.addDays(F.monthStart(t), -1); s.from = F.monthStart(d); s.to = F.monthEnd(d); }
    if (p === 'fy') { s.from = F.fyStart(t); s.to = t; }
    if (p === 'all') { s.from = '2000-01-01'; s.to = '2099-12-31'; }
    F.render();
  };

  /* ---------------- searchable combo box ----------------
     items: [{v, l, g(group), s(sub text / badge)}]  — picks store value in input.dataset.value */
  F._cb = {};
  F.combo = (id, items, value, o) => {
    o = o || {}; F._cb[id] = { items, on: o.on, grid: o.grid, add: o.add };
    const cur = items.find(x => String(x.v) === String(value ?? ''));
    return `<div class="cb ${o.cls || ''}"><input id="${id}" autocomplete="off" data-value="${F.esc(cur ? cur.v : '')}" value="${F.esc(cur ? cur.l : '')}" placeholder="${F.esc(o.ph || 'Search…')}" ${o.attr || ''}><div class="cbl" hidden></div></div>`;
  };
  /* rich rows: {v, l, g, k, s, img, ic, tags:[[text, cls]], r, r2, kind}; F.cbDetail[kind](v) fills the side panel */
  F.cbDetail = F.cbDetail || {};
  const cbRow = (x, i) => `<div class="cbo ${i === 0 ? 'hl' : ''}" data-v="${F.esc(x.v)}" ${x.kind ? `data-kind="${x.kind}"` : ''}>${x.img || x.ic ? `<span class="cbi">${x.img ? `<img src="${F.esc(x.img)}" alt="">` : x.ic}</span>` : ''}<span class="cbt"><span class="cbn1">${F.esc(x.l)}</span>${x.tags && x.tags.length ? `<span class="cbtags">${x.tags.filter(t => t && t[0]).map(t => `<em class="${t[1] || ''}">${F.esc(t[0])}</em>`).join('')}</span>` : ''}</span>${x.r || x.r2 || x.s ? `<span class="cbr">${x.r ? `<b>${F.esc(x.r)}</b>` : ''}${x.r2 ? `<small>${F.esc(x.r2)}</small>` : (!x.r && x.s ? `<small>${F.esc(x.s)}</small>` : '')}</span>` : ''}</div>`;
  const cbShowDetail = (box, o) => { const d = box.querySelector('.cbd'); if (!d || !o) return; const k = o.dataset.kind, f = k && F.cbDetail[k]; if (!f) { d.innerHTML = ''; return; } try { d.innerHTML = f(o.dataset.v) || ''; } catch (e) { d.innerHTML = ''; } };
  const cbRender = (inp, q) => {
    const cfg = F._cb[inp.id]; if (!cfg) return;
    const box = inp.nextElementSibling, ql = (q || '').toLowerCase().trim(), words = ql.split(/\s+/).filter(Boolean);
    const hay = x => x._h || (x._h = (x.l + ' ' + (x.g || '') + ' ' + (x.k || '') + ' ' + (x.s || '') + ' ' + (x.tags || []).map(t => t && t[0]).join(' ')).toLowerCase());
    const all = cfg.items.filter(x => !words.length || words.every(w => hay(x).includes(w))), list = all.slice(0, 80);
    const detail = list.some(x => x.kind && F.cbDetail[x.kind]) && innerWidth > 760;
    let g = null;
    const rows = list.length ? list.map((x, i) => { const gh = x.g && x.g !== g ? `<div class="cbg">${F.esc(x.g)}</div>` : ''; g = x.g; return gh + cbRow(x, i); }).join('') : '<div class="cbn">No match</div>';
    const addRow = cfg.add && ql && !cfg.items.some(x => String(x.l).toLowerCase() === ql) ? `<div class="cbo cbadd ${list.length ? '' : 'hl'}" data-v="__add__"><span class="cbi">＋</span><span class="cbt"><span class="cbn1">Add “${F.esc(q.trim())}” as a new ${F.esc(cfg.add)}</span><span class="cbtags"><em>saved now, details can be filled later</em></span></span></div>` : '';
    box.innerHTML = `<div class="cbw ${detail ? 'wd' : ''}"><div class="cbls">${list.length ? rows : ''}${addRow}${!list.length && !addRow ? rows : ''}</div>${detail ? '<div class="cbd"></div>' : ''}</div><div class="cbf">${all.length} ${all.length === 1 ? 'match' : 'matches'}${all.length > 80 ? ' (first 80 shown — type more)' : ''} · ↑↓ choose · Enter pick · Esc close</div>`;
    box.classList.toggle('wide', detail); box.hidden = false;
    /* float above everything (grids and modals clip otherwise) */
    const ir = inp.getBoundingClientRect(), bw = Math.min(innerWidth - 16, Math.max(ir.width, detail ? 720 : 420));
    Object.assign(box.style, { position: 'fixed', width: bw + 'px', left: Math.max(8, Math.min(ir.left, innerWidth - bw - 8)) + 'px', right: 'auto', top: '', bottom: '' });
    const below = innerHeight - ir.bottom - 10, above = ir.top - 10, h = box.offsetHeight;
    if (h > below && above > below) box.style.top = Math.max(8, ir.top - 2 - Math.min(h, above)) + 'px'; else box.style.top = (ir.bottom + 2) + 'px';
    const ls = box.querySelector('.cbw'); if (ls) ls.style.maxHeight = Math.max(160, Math.min(380, (h > below && above > below ? above : below) - 40)) + 'px';
    if (detail) cbShowDetail(box, box.querySelector('.cbo.hl'));
  };
  document.addEventListener('scroll', e => { if (e.target.closest && e.target.closest('.cbl')) return; document.querySelectorAll('.cbl:not([hidden])').forEach(b => { b.hidden = true; }); }, true);
  addEventListener('resize', () => document.querySelectorAll('.cbl:not([hidden])').forEach(b => { b.hidden = true; }));
  document.addEventListener('mouseover', e => { const o = e.target.closest && e.target.closest('.cbo'); if (!o) return; const box = o.closest('.cbl'); if (!box || !box.querySelector('.cbd')) return; box.querySelectorAll('.cbo.hl').forEach(x => x.classList.remove('hl')); o.classList.add('hl'); cbShowDetail(box, o); });
  const cbPick = (inp, v) => {
    const cfg = F._cb[inp.id];
    if (v === '__add__') { const name = inp.value.trim(); inp.nextElementSibling.hidden = true; return F.quickAdd(cfg.add, name).then(it => { if (!it) return; cfg.items.push(it); cbPick(inp, it.v); }).catch(e => F.toast(e.message, 'err')); }
    const x = cfg.items.find(i => String(i.v) === String(v));
    inp.dataset.value = x ? x.v : ''; inp.value = x ? x.l : ''; inp.nextElementSibling.hidden = true;
    if (inp.closest('[data-grid]')) gridInput({ target: inp });
    if (cfg.on && F.on[cfg.on]) F.on[cfg.on](inp);
  };
  const cbInput = e => { const inp = e.target; inp.dataset.value = ''; cbRender(inp, inp.value); };
  document.addEventListener('focusin', e => { if (e.target.matches('.cb input')) { e.target.select && e.target.select(); cbRender(e.target, ''); } });
  document.addEventListener('mousedown', e => { const o = e.target.closest('.cbo'); if (o) { e.preventDefault(); cbPick(o.closest('.cb').querySelector('input'), o.dataset.v); } });
  document.addEventListener('keydown', e => {
    if (!e.target.matches || !e.target.matches('.cb input')) return;
    const box = e.target.nextElementSibling, os = Array.from(box.querySelectorAll('.cbo')); let i = os.findIndex(o => o.classList.contains('hl'));
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (box.hidden) return cbRender(e.target, e.target.value); os.forEach(o => o.classList.remove('hl')); i = e.key === 'ArrowDown' ? Math.min(os.length - 1, i + 1) : Math.max(0, i - 1); if (os[i]) { os[i].classList.add('hl'); os[i].scrollIntoView({ block: 'nearest' }); cbShowDetail(box, os[i]); } }
    else if (e.key === 'Enter') { if (!box.hidden && os[i]) { e.preventDefault(); cbPick(e.target, os[i].dataset.v); } }
    else if (e.key === 'Escape' || e.key === 'Tab') { if (e.key === 'Tab' && !box.hidden && os[i] && !e.target.dataset.value && e.target.value) cbPick(e.target, os[i].dataset.v); box.hidden = true; }
  });
  document.addEventListener('focusout', e => { if (e.target.matches('.cb input')) setTimeout(() => { const b = e.target.nextElementSibling; if (b) b.hidden = true; if (!e.target.dataset.value) e.target.value = ''; }, 150); });

  /* item lists for combos */
  F.skuItems = f => { const m = F.stockMap(); return F.skus(f).map(s => ({ v: s.item + '|' + s.variant, l: s.label, g: s.grp, k: s.barcode + ' ' + s.code, s: F.qf((m[F.key(s.item, s.variant)] || { qty: 0 }).qty) + ' ' + s.unit })); };
  F.partyItems = type => F.rows('mst_parties').filter(p => p.active !== false && (!type || p.type === type || p.type === 'both')).sort((a, b) => a.name.localeCompare(b.name)).map(p => ({ v: p.id, l: p.name, g: p.type === 'customer' ? 'Customers' : p.type === 'supplier' ? 'Suppliers' : 'Customer & supplier', k: (p.code || '') + ' ' + (p.phone || '') }));
  F.empItems = () => F.rows('mst_employees').filter(p => p.active !== false).sort((a, b) => a.name.localeCompare(b.name)).map(p => ({ v: p.id, l: p.name, g: p.dept || '', k: (p.code || '') + ' ' + (p.nic || '') }));
  F.jobItems = all => F.rows('prd_jobs').filter(j => all || j.status === 'open').sort((a, b) => String(b.no || '').localeCompare(String(a.no || ''))).map(j => ({ v: j.id, l: j.no + (j.title ? ' — ' + j.title : ''), g: j.status === 'open' ? 'Open jobs' : 'Closed jobs', s: (j.pairs || 0) + ' pairs' }));
  F.accItems = f => F.accts(f).map(a => ({ v: a.code, l: a.code + ' · ' + a.name, g: a.grp }));

  /* ---------------- editable line grid ----------------
     F.grid(key, cols, rows, {change, foot})
     col: {k, h, t:'sku'|'acc'|'job'|'emp'|'num'|'money'|'text'|'calc'|'sel', w, items, f(row), opts}  */
  F.G = {};
  F.grid = (key, cols, rows, o) => {
    F.G[key] = Object.assign({ cols, rows, change: () => { }, foot: () => '' }, o || {}); F.G[key]._ic = null;
    if (!rows.length) rows.push({});
    return `<div class="tw"><table class="grid" data-gk="${key}"><thead><tr>${cols.map(c => `<th class="${['num', 'money', 'calc'].includes(c.t) ? 'r' : ''}" style="${c.w ? 'width:' + c.w : ''}">${c.h}</th>`).join('')}<th style="width:34px"></th></tr></thead><tbody id="g_${key}">${rows.map((r, i) => gridRow(key, r, i)).join('')}</tbody></table></div>
      <div class="gfoot"><button class="btn sm" data-act="gridAdd" data-id="${key}">+ Add line</button><div id="gf_${key}">${F.G[key].foot(rows)}</div></div>`;
  };
  /* item list of a combo column: a list that does not depend on the row (items: () => …) is built ONCE per
     redraw and shared by every row — building it per row froze the page on long grids (600 colour packs = 360,000 entries) */
  const colItems = (g, c, r) => { if (typeof c.items !== 'function') return c.items; if (c.items.length) return c.items(r); const ic = g._ic || (g._ic = {}); return ic[c.k] || (ic[c.k] = c.items()); };
  const gridRow = (key, r, i) => {
    const g = F.G[key];
    return `<tr data-grid="${key}" data-r="${i}">${g.cols.map(c => {
      const id = `g_${key}_${i}_${c.k}`, v = r[c.k];
      if (c.t === 'calc') return `<td class="r" data-calc="${c.k}">${c.f(r)}</td>`;
      if (['sku', 'acc', 'job', 'emp', 'party', 'combo'].includes(c.t)) return `<td>${F.combo(id, colItems(g, c, r), v, { ph: c.ph || 'Search…', attr: `data-k="${c.k}"`, add: c.add })}</td>`;
      if (c.t === 'sel') return `<td><select data-k="${c.k}">${c.opts.map(x => `<option value="${F.esc(x[0])}" ${String(x[0]) === String(v ?? '') ? 'selected' : ''}>${F.esc(x[1])}</option>`).join('')}</select></td>`;
      const num = c.t === 'num' || c.t === 'money';
      if (c.t === 'date') return `<td><input data-k="${c.k}" type="date" value="${F.esc(v || '')}"></td>`;
      const shown = c.t === 'money' ? (c.blank ? (v === '' || v == null ? '' : F.dc(v)) : (v ? F.dc(v) : '')) : (v ?? ''), ph = c.php ? c.php(r) : '';
      return `<td><input data-k="${c.k}" ${num ? 'type="number" step="any" class="r"' : ''} value="${F.esc(shown)}" ${ph ? `placeholder="${F.esc(ph)}"` : ''} ${c.ro ? 'readonly' : ''}></td>`;
    }).join('')}<td><button class="x" data-act="gridRm" data-id="${key}|${i}" tabindex="-1">✕</button></td></tr>`;
  };
  function gridInput(e) {
    const tr = e.target.closest('[data-grid]'); if (!tr || !tr.isConnected) return; /* row already redrawn by another event (change + blur) */
    const key = tr.dataset.grid, i = +tr.dataset.r, g = F.G[key]; if (!g) return;
    const el = e.target, k = el.dataset.k, c = g.cols.find(x => x.k === k); if (!c) return;
    const r = g.rows[i];
    if (['sku', 'acc', 'job', 'emp', 'party', 'combo'].includes(c.t)) r[k] = el.dataset.value || '';
    else if (c.t === 'money') r[k] = c.blank && String(el.value).trim() === '' ? '' : F.c(el.value);
    else if (c.t === 'num') r[k] = parseFloat(el.value) || 0;
    else r[k] = el.value;
    const redraw = g.change(r, k, i);
    if (redraw && typeof redraw === 'object') { Object.entries(redraw).forEach(([k2, v2]) => { const x = tr.querySelector('[data-k="' + k2 + '"]'); if (x && x !== el) x.value = v2; }); tr.querySelectorAll('[data-calc]').forEach(td => { const cc = g.cols.find(x => x.k === td.dataset.calc); td.innerHTML = cc.f(r); }); }
    else if (redraw) { /* replace the row safely: change and blur can both arrive for the same pick */
      const body = F.$('g_' + key); let old = body && body.children[i];
      if (old && document.activeElement && old.contains(document.activeElement) && document.activeElement !== el) { document.activeElement.blur(); old = body.children[i]; }
      if (old && old.contains(el) && document.activeElement === el) { el.dataset.redrawing = '1'; el.blur(); old = body.children[i]; }
      if (old && old.parentNode === body) { const tmp = document.createElement('tbody'); tmp.innerHTML = gridRow(key, r, i); const nu = tmp.firstElementChild || tmp.firstChild; if (nu) { try { body.replaceChild(nu, old); } catch (er) { F.gridRedraw(key); } } }
      if (el.dataset.redrawing || document.activeElement === document.body) { const ci = g.cols.findIndex(x => x.k === k), nk = (g.cols.slice(ci + 1).find(x => x.t !== 'calc') || {}).k, row = body && body.children[i], nx = nk && row && row.querySelector('[data-k="' + nk + '"]'); if (nx) setTimeout(() => { try { nx.focus(); } catch (er) { } }, 0); }
      else if (body) F.gridRedraw(key); }
    else tr.querySelectorAll('[data-calc]').forEach(td => { const cc = g.cols.find(x => x.k === td.dataset.calc); td.innerHTML = cc.f(r); });
    const f = F.$('gf_' + key); if (f) f.innerHTML = g.foot(g.rows);
  }
  F.gridRedraw = key => { const g = F.G[key], b = F.$('g_' + key); if (!g || !b) return; g._ic = null; b.innerHTML = g.rows.map((r, i) => gridRow(key, r, i)).join(''); const f = F.$('gf_' + key); if (f) f.innerHTML = g.foot(g.rows); };
  F.act.gridAdd = key => { const g = F.G[key], tb = F.$('g_' + key); if (!g || !tb) return; g.rows.push({}); F.gridRedraw(key); const last = tb.lastElementChild, inp = last && last.querySelector('input'); inp && inp.focus(); };
  F.act.gridRm = v => { const [key, i] = v.split('|'), g = F.G[key]; g.rows.splice(+i, 1); if (!g.rows.length) g.rows.push({}); F.gridRedraw(key); };

  /* add a customer / supplier / employee by name from any search box that allows it */
  F.quickAdd = async (kind, name) => { if (!name) throw new Error('Type the name first'); const type = kind === 'supplier' ? 'supplier' : 'customer';
    if (kind === 'employee') { let id; await F.run('qa', t => { id = t.put('mst_employees', { code: t.no('EMP'), name, payType: 'daily', rate: 0, active: true }).id; }, name + ' added — set the pay details in Employees'); return (F.empItems().find(x => x.v === id)); }
    const dup = F.rows('mst_parties').find(p => p.name.toLowerCase() === name.toLowerCase()); if (dup) return F.partyItems().find(x => x.v === dup.id);
    let id; const ok = await F.run('qa', t => { id = t.put('mst_parties', { code: t.no('P'), name, type, creditDays: 30, creditLimit: 0, active: true }).id; t.audit('create', 'mst_parties', name, 'quick add'); }, name + ' added as a new ' + type); return ok ? F.partyItems().find(x => x.v === id) : null; };
  /* ---------------- job allocation widget (used by vouchers, payroll, bills, daily wages) ---------------- */
  F.allocUI = (pfx, o) => {
    o = o || {};
    return `<div class="alloc" id="${pfx}_box"><div class="row2">${F.fld('Job costing', F.sel(pfx + '_mode', [['none', 'Not job cost'], ['one', 'One job (100%)'], ['arts', 'Articles of one job'], ['pct', 'Split by %'], ['amt', 'Split by amount'], ['pairs', 'All open jobs by pairs']], o.mode || 'none', { on: 'allocMode' }))}
      <div id="${pfx}_one" ${o.mode === 'one' ? '' : 'hidden'}>${F.fld('Job', F.combo(pfx + '_job', F.jobItems(), o.job || '', { ph: 'Choose open job' }))}</div></div>
      <div id="${pfx}_artsbox" hidden><div class="row2">${F.fld('Job', F.combo(pfx + '_ajob', F.jobItems(), '', { ph: 'Choose open job', on: 'allocArtJob' }))}<div></div></div><div id="${pfx}_arts"></div></div>
      <div id="${pfx}_split" hidden><div id="${pfx}_rows"></div><button class="btn sm" data-act="allocRow" data-id="${pfx}">+ Job</button> <small class="muted" id="${pfx}_tot"></small></div>
      <p class="muted sm">Only direct material, direct labour and factory overhead lines are allocated. The expense stays in its own account; the job's WIP is charged at the same time.</p></div>`;
  };
  F.on.allocMode = t => {
    const pfx = t.id.replace(/_mode$/, ''), m = t.value;
    F.$(pfx + '_one').hidden = m !== 'one'; F.$(pfx + '_split').hidden = !(m === 'pct' || m === 'amt'); if (F.$(pfx + '_artsbox')) F.$(pfx + '_artsbox').hidden = m !== 'arts';
    if ((m === 'pct' || m === 'amt') && !F.$(pfx + '_rows').children.length) { F.act.allocRow(pfx); F.act.allocRow(pfx); }
  };
  /* articles of the chosen job: tick and give each a share (pairs by default) */
  F.on.allocArtJob = inp => { const pfx = inp.id.replace(/_ajob$/, ''), j = F.job(inp.dataset.value), box = F.$(pfx + '_arts'); if (!j) { box.innerHTML = ''; return; }
    const m = {}; j.lines.forEach(l => { const k = F.key(l.item, l.variant), it = F.item(l.item) || {}; m[k] = (m[k] || 0) + l.packs * (it.pack || 1); });
    box.innerHTML = `<table class="sm altab"><tr><th></th><th>Article / colour</th><th class="r">Pairs</th><th class="r">Share</th><th class="r">%</th></tr>${Object.entries(m).map(([k, p]) => `<tr><td><input type="checkbox" class="${pfx}_art" value="${k}" data-on="allocArtPct" data-p="${pfx}"></td><td>${F.esc(F.skuLabel(...k.split('|')))}</td><td class="r">${p}</td><td class="r"><input class="${pfx}_aw r" data-a="${k}" data-p="${pfx}" data-on="allocArtPct" data-live="1" type="number" step="any" value="${p}" style="width:90px"></td><td class="r ${pfx}_ap" data-a="${k}"></td></tr>`).join('')}</table><p class="muted sm">Tick the articles this cost belongs to. It is shared by the numbers in <b>Share</b> (pairs to start with — type percentages or any other numbers). Only these articles carry it into their cost per pair.</p>`; F.on.allocArtPct({ dataset: { p: pfx } }); };
  F.on.allocArtPct = t => { const pfx = t.dataset.p, on = F.$$('.' + pfx + '_art').filter(x => x.checked).map(x => x.value), w = k => on.includes(k) ? parseFloat((F.$$('.' + pfx + '_aw').find(y => y.dataset.a === k) || {}).value) || 0 : 0, tot = F.sum(F.$$('.' + pfx + '_art').map(x => w(x.value))); F.$$('.' + pfx + '_ap').forEach(td => { td.textContent = tot && on.includes(td.dataset.a) ? F.pct(w(td.dataset.a), tot) : ''; }); };
  F.act.allocRow = pfx => {
    const n = F.$(pfx + '_rows').children.length, id = pfx + '_r' + F.uid();
    F.$(pfx + '_rows').insertAdjacentHTML('beforeend', `<div class="row2 alrow" data-alrow="${pfx}">${F.combo(id, F.jobItems(), '', { ph: 'Job', attr: 'data-k="job"' })}<input type="number" step="any" data-k="v" placeholder="${F.val(pfx + '_mode') === 'amt' ? 'Amount' : '%'}"><button class="x" data-act="allocRm">✕</button></div>`);
  };
  F.act.allocRm = (id, el) => el.closest('.alrow').remove();

  /* ---------------- printing (documents never show cost or profit) ---------------- */
  F.print = (title, body) => {
    const s = F.settings(), w = window.open('', '_blank');
    if (!w) return F.toast('Allow pop-ups to print', 'err');
    w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${F.esc(title)}</title><style>
      body{font:12.5px/1.45 system-ui,Segoe UI,Arial;color:#111;margin:28px}h1{font-size:20px;margin:0}h2{font-size:16px;margin:16px 0 6px;letter-spacing:.5px}
      .hd{display:flex;justify-content:space-between;border-bottom:2px solid #222;padding-bottom:10px;margin-bottom:14px}.muted{color:#555}
      table{width:100%;border-collapse:collapse;margin:8px 0}th,td{border-bottom:1px solid #ccc;padding:6px 6px;text-align:left;vertical-align:top}th{background:#f3f3f3}.words{font-style:italic;margin:6px 0}.bank{border:1px solid #ccc;border-radius:6px;padding:8px;margin-top:10px;font-size:11.5px}
      .r{text-align:right}.tot td{font-weight:700;border-top:2px solid #222}.sig{display:flex;justify-content:space-between;margin-top:60px}.sig div{border-top:1px solid #333;width:30%;text-align:center;padding-top:4px}
      .ft{margin-top:30px;text-align:center;color:#555;font-size:11px}@media print{body{margin:10mm}}</style></head><body>
      <div class="hd" style="border-color:${F.esc(s.printColor || '#222')}"><div style="display:flex;gap:12px;align-items:center">${s.logo ? `<img src="${F.esc(s.logo)}" style="max-height:64px;max-width:140px">` : ''}<div><h1 style="color:${F.esc(s.printColor || '#111')}">${F.esc(s.company || (F.factory && F.factory.name) || '')}</h1><div class="muted">${F.esc(s.address || '')}<br>${F.esc([s.phone, s.email].filter(Boolean).join(' · '))}${s.vatNo ? '<br>VAT No: ' + F.esc(s.vatNo) : ''}</div></div></div><div style="text-align:right"><h2 style="margin:0">${F.esc(title)}</h2></div></div>
      ${body}<div class="ft">${F.esc(s.printFooter || '')}<div style="margin-top:6px;font-size:9.5px;color:#999">Prepared with CORDO · printed by ${F.esc(F.who ? F.who(F.user) : F.user || '')} · ${new Date().toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}</div></div></body></html>`);
    w.document.close(); setTimeout(() => { try { w.focus(); w.print(); } catch (e) { } }, 300);
  };

  const ONES = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'], TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
  const w3 = n => (n >= 100 ? ONES[Math.floor(n / 100)] + ' hundred' + (n % 100 ? ' and ' : '') : '') + (n % 100 < 20 ? ONES[n % 100] : TENS[Math.floor(n % 100 / 10)] + (n % 10 ? '-' + ONES[n % 10] : ''));
  F.words = cents => { let r = Math.floor(Math.abs(cents) / 100); const c = Math.abs(cents) % 100; if (!r && !c) return 'Zero rupees only'; const parts = []; [[1e9, 'billion'], [1e6, 'million'], [1e3, 'thousand']].forEach(([v, n]) => { if (r >= v) { parts.push(w3(Math.floor(r / v)) + ' ' + n); r %= v; } }); if (r) parts.push(w3(r)); const t = (parts.join(' ') || 'zero') + ' rupees' + (c ? ' and ' + w3(c) + ' cents' : '') + ' only'; return t[0].toUpperCase() + t.slice(1); };
  F.printExtras = (amount, withBank) => { const s = F.settings(); return (s.showWords !== false && amount != null ? `<p class="words">${F.words(amount)}</p>` : '') + (withBank && s.bankDetails ? `<div class="bank"><b>Payment details</b><br>${F.esc(s.bankDetails).replace(/\n/g, '<br>')}</div>` : '') + (withBank && s.terms ? `<p class="muted" style="font-size:11px">${F.esc(s.terms).replace(/\n/g, '<br>')}</p>` : ''); };
  /* ---------------- Ctrl+K palette ---------------- */
  F.act.palette = () => {
    F.modal('Search everything', `<input id="pal_q" placeholder="Screen, customer, supplier, item, employee, job or document no…" data-on="pal" data-live="1"><div id="pal_r" class="pal"></div>`, '', 'md');
    F.on.pal(F.$('pal_q'));
  };
  F.on.pal = t => {
    const q = t.value.toLowerCase().trim(), res = [];
    F.MENU.forEach(g => g.items.forEach(([id, l]) => { if (F.routes[id] && (!q || l.toLowerCase().includes(q))) res.push(['Screen', l, '#/' + id]); }));
    if (q) {
      F.rows('mst_parties').forEach(p => { if ((p.name + ' ' + (p.phone || '')).toLowerCase().includes(q)) res.push([p.type === 'supplier' ? 'Supplier' : 'Customer', p.name, '#/ledgers?p=' + p.id]); });
      F.rows('mst_employees').forEach(p => { if (p.name.toLowerCase().includes(q)) res.push(['Employee', p.name, '#/ledgers?e=' + p.id]); });
      F.rows('mst_items').forEach(p => { if ((p.code + ' ' + p.name).toLowerCase().includes(q)) res.push(['Item', p.code + ' — ' + p.name, '#/stock?i=' + p.id]); });
      F.rows('prd_jobs').forEach(p => { if ((p.no + ' ' + (p.title || '')).toLowerCase().includes(q)) res.push(['Job', p.no + ' ' + (p.title || ''), '#/jobs?j=' + p.id]); });
      F.rows('acc_journal').forEach(j => { if ((j.no + ' ' + (j.src && j.src.no || '')).toLowerCase().includes(q)) res.push(['Entry', j.no + ' · ' + (j.src && j.src.no || '') + ' · ' + j.narr, '#/journal?je=' + j.id]); });
    }
    F.$('pal_r').innerHTML = res.slice(0, 40).map(r => `<a href="${r[2]}" data-act="palGo" data-id="${r[2]}"><small>${r[0]}</small>${F.esc(r[1])}</a>`).join('') || '<p class="muted">No match</p>';
  };
  document.addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); F.act.palette(); } });
  F.act.palGo = h => { F.close(); location.hash = h; };
  F.act.menu = () => document.body.classList.toggle('menu');
  F.act.theme = () => { const h = document.documentElement, t = h.dataset.theme === 'dark' ? 'light' : 'dark'; h.dataset.theme = t; localStorage.setItem('ferp_theme', t); };
  F.qs = k => new URLSearchParams(location.hash.split('?')[1] || '').get(k);
})(window.F);
