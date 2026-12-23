/* ============================================================================
   SIDEBAR — organised like a desktop accounting package
   · Work-flow order: Home → Sales → Purchases → Production → Inventory →
     People & Payroll → Money → Accounting → Reports → Company & System.
   · ★ Favourites (star any screen) and Recent screens at the top.
   · Live badges: open jobs, unpaid invoices, bills due, cheques due, items
     below minimum, petty cash to top up.
   · Filter box to find a screen, collapse / expand all, compact mode.
   Loaded last, so it collects every screen other modules added; a screen
   not named below stays in its original group (nothing is ever lost).
   ============================================================================ */
(F => {
  const esc = F.esc, LS = k => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } }, SS = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { } };
  const ORDER = [
    ['Home', '🏠', [['dashboard', 'Dashboard'], ['brain', 'Accounting Brain'], ['today', 'Today'], ['daily', 'Daily report'], ['health', 'Books Check']]],
    ['Sales', '🛒', [['quotes', 'Quotations'], ['deliveries', 'Delivery Notes'], ['invoices', 'Sales Invoices'], ['receipts', 'Customer Receipts'], ['tocollect', 'To Collect'], ['sreturns', 'Sales Returns'], ['customers', 'Customers']]],
    ['Purchases', '🧾', [['porders', 'Purchase Orders'], ['grns', 'Goods Received (GRN)'], ['bills', 'Supplier Bills'], ['payments', 'Supplier Payments'], ['preturns', 'Purchase Returns'], ['suppliers', 'Suppliers']]],
    ['Production', '🏭', [['jobs', 'Jobs & Job Costing'], ['job', 'Job File'], ['prodlog', 'Daily Production'], ['proddays', 'Production by day'], ['operations', 'Operations & Processes'], ['alloc', 'Job Cost Allocation'], ['floor', 'Factory Floor'], ['parts', 'Parts Made Here'], ['qc', 'Quality Control']]],
    ['Inventory', '📦', [['items', 'Items & BOM'], ['misc', 'Miscellaneous'], ['stock', 'Stock & Stock Card'], ['adjust', 'Adjustments & Stock Take'], ['mrp', 'Material Planning'], ['locations', 'Store Locations'], ['labels', 'Article Labels']]],
    ['People & Payroll', '👷', [['employees', 'Employees'], ['attendance', 'Attendance'], ['calendar', 'Working Days'], ['payroll', 'Payroll Centre'], ['advances', 'Advances & Staff Loans']]],
    ['Money', '🏦', [['vouchers', 'Vouchers & Expenses'], ['petty', 'Petty Cash'], ['cashbank', 'Cash & Bank Books'], ['cashcount', 'Cash count'], ['cheques', 'Cheque Desk'], ['bankrec', 'Bank Reconciliation'], ['recurring', 'Fixed & Recurring Costs']]],
    ['Accounting', '📒', [['ledgers', 'Ledgers'], ['journal', 'Journal Entries'], ['coa', 'Chart of Accounts'], ['opening', 'Opening Balances'], ['assets', 'Fixed Assets'], ['loans', 'Bank Loans'], ['budgets', 'Budgets'], ['centres', 'Cost Centres'], ['fx', 'Foreign Currency'], ['close', 'Period Close & Lock']]],
    ['Reports', '📊', [['reports', 'Report Center']]],
    ['Company & System', '⚙️', [['launch', 'Launch checklist'], ['security', 'Security Center'], ['cleanup', 'Clean up cancelled'], ['companies', 'Companies'], ['setup', 'Setup Wizard'], ['control', 'Control Centre'], ['settings', 'Settings'], ['users', 'Users & Access'], ['data', 'Data, Backup & Migration'], ['cloudusage', 'Cloud Usage & Limits'], ['pictures', 'Pictures & Google Drive'], ['audit', 'Audit Trail'], ['guide', 'User Guide']]]
  ];
  const ICON = { locations: '🏬', parts: '🧩', centres: '🎯', fx: '💱', floor: '🧵', control: '🎛', proddays: '📆', brain: '🧠', daily: '📅', cleanup: '🗑', tocollect: '⏰', security: '🛡', cashcount: '🧮', launch: '🚀', party: '🗂', dashboard: '📈', today: '☀️', health: '✅', quotes: '📝', deliveries: '🚚', invoices: '🧾', receipts: '💵', sreturns: '↩️', customers: '🧑‍💼', porders: '📋', grns: '📥', bills: '📄', payments: '💸', preturns: '↪️', suppliers: '🏪', jobs: '🛠', job: '📁', prodlog: '📊', operations: '⚙️', alloc: '🔗', qc: '🔍', items: '👟', misc: '📎', stock: '📦', adjust: '⚖️', mrp: '🧮', labels: '🏷', employees: '👥', attendance: '🕘', calendar: '📅', payroll: '💰', advances: '🤝', vouchers: '🧾', petty: '👛', cashbank: '🏦', cheques: '✍️', bankrec: '🔄', recurring: '🔁', ledgers: '📒', journal: '📓', coa: '🗂', opening: '🚩', assets: '🏗', loans: '🏛', budgets: '🎯', close: '🔒', reports: '📊', companies: '🏢', setup: '🧭', settings: '⚙️', users: '🔑', data: '💾', cloudusage: '📶', pictures: '🖼', audit: '🕵️', guide: '📘' };

  const rebuild = () => {
    const old = F.MENU, seen = new Set(), all = {}; old.forEach(g => g.items.forEach(([id, l]) => { all[id] = all[id] || l; }));
    const menu = ORDER.map(([g, ic, items]) => ({ g, ic, items: items.filter(([id]) => F.routes[id]).map(([id, l]) => { seen.add(id); return [id, l]; }) }));
    old.forEach(g => g.items.forEach(([id, l]) => { if (seen.has(id) || !F.routes[id]) return; seen.add(id); const tg = menu.find(m => m.g === g.g) || menu.find(m => m.g === 'Company & System'); tg.items.push([id, l]); }));
    F.MENU.length = 0; menu.filter(g => g.items.length).forEach(g => F.MENU.push(g));
  };

  /* ---------------- badges (cheap counts, cached per data version) ---------------- */
  let BC = null, BV = null;
  const badges = () => {
    const v = F.dver ? F.dver() : 0; if (BC && BV === v) return BC; const b = {}, td = F.today();
    try { b.jobs = [F.rows('prd_jobs').filter(j => j.status === 'open').length, '']; } catch (e) { }
    try { const inv = F.rows('sal_invoices').filter(r => r.status !== 'cancelled' && F.invStatus && F.invStatus(r) !== 'paid'); const od = inv.filter(r => r.due && r.due < td).length; b.invoices = [inv.length, od ? 'r' : '']; } catch (e) { }
    try { const bl = F.rows('pur_bills').filter(r => r.status !== 'cancelled' && r.total - (F.docPaid ? F.docPaid('bill', r.id) : 0) > 0); const od = bl.filter(r => r.due && r.due <= F.addDays(td, 3)).length; b.bills = [bl.length, od ? 'r' : '']; } catch (e) { }
    try { const ch = F.rows('bnk_cheques').filter(c => ['pending', 'deposited', 'issued'].includes(c.status) && (c.chqDate || c.date) <= F.addDays(td, 2)).length; if (ch) b.cheques = [ch, 'r']; } catch (e) { }
    try { const low = F.rows('mst_items').filter(i => i.cat !== F.FG && i.active !== false && i.min && F.skus(x => x.id === i.id).reduce((s, x) => s + F.stock(x.item, x.variant).qty, 0) < i.min).length; if (low) b.stock = [low, 'w']; } catch (e) { }
    try { const fl = F.setting('pettyFloat'); if (fl && F.bal('1010') < fl * .25) b.petty = ['!', 'w']; } catch (e) { }
    BC = b; BV = v; return b;
  };

  /* ---------------- render ---------------- */
  const fav = () => LS('ferp_fav') || [], rec = () => LS('ferp_recent') || [], open = () => LS('ferp_nav') || {};
  const label = id => { for (const g of F.MENU) for (const [i, l] of g.items) if (i === id) return l; return (F.routes[id] || {}).title || id; };
  const allowed = id => F.routes[id] && (!F.routes[id].owner || (F.isOwner && F.isOwner())) && (!F.routeAllowed || F.routeAllowed(id));
  const item = (id, l, cur, bd, star) => { const x = bd[id]; return `<a class="ni ${id === cur ? 'on' : ''}" href="#/${id}" title="${esc(l)}"><span class="nic">${ICON[id] || '•'}</span><span class="nl">${esc(l)}</span>${x && x[0] ? `<em class="nbd ${x[1]}">${x[0]}</em>` : ''}<s class="nstar ${star ? 'on' : ''}" data-act="navFav" data-id="${id}" title="${star ? 'Remove from' : 'Add to'} favourites">★</s></a>`; };
  F.renderNav = () => {
    const nav = F.$('nav'); if (!nav) return;
    const cur = F.cur(), bd = F.fid ? badges() : {}, fv = fav().filter(allowed), q = (F.S._navQ || '').toLowerCase(), op = open();
    const compact = LS('ferp_navc');
    document.body.classList.toggle('navc', !!compact);
    let h = `<div class="ntools"><input id="nav_q" placeholder="Find a screen…" value="${esc(F.S._navQ || '')}" data-on="navQ" data-live="1"><button data-act="navAll" data-id="1" title="Expand all">⊞</button><button data-act="navAll" data-id="0" title="Collapse all">⊟</button><button data-act="navCompact" title="Compact / full sidebar">${compact ? '»' : '«'}</button></div>`;
    if (q) {
      const hits = []; F.MENU.forEach(g => g.items.forEach(([id, l]) => { if (allowed(id) && (l + ' ' + g.g).toLowerCase().includes(q)) hits.push([id, l, g.g]); }));
      return void (nav.innerHTML = h + `<div class="nb">${hits.map(([id, l, g]) => item(id, l, cur, bd, fv.includes(id)).replace('</span>', `</span>`).replace(`<span class="nl">${esc(l)}</span>`, `<span class="nl">${esc(l)} <small>${esc(g)}</small></span>`)).join('') || '<p class="nmt">No screen matches.</p>'}</div>`);
    }
    if (fv.length) h += `<div class="ng open nfx"><span>★</span><b>Favourites</b></div><div class="nb">${fv.map(id => item(id, label(id), cur, bd, true)).join('')}</div>`;
    const inMenu = new Set(F.MENU.flatMap(g => g.items.map(x => x[0]))), rc = rec().filter(id => inMenu.has(id) && allowed(id) && !fv.includes(id) && id !== cur).slice(0, 4);
    if (rc.length) h += `<div class="ng ${op.__recent === false ? '' : 'open'}" data-grp="__recent"><span>🕘</span><b>Recent</b><i>▾</i></div><div class="nb" ${op.__recent === false ? 'hidden' : ''}>${rc.map(id => item(id, label(id), cur, bd, false)).join('')}</div>`;
    h += F.MENU.map(g => {
      const its = g.items.filter(([id]) => allowed(id)); if (!its.length) return '';
      const has = its.some(([id]) => id === cur), o = has || op[g.g], cnt = its.reduce((s, [id]) => s + (bd[id] && bd[id][1] === 'r' ? 1 : 0), 0);
      return `<div class="ng ${o ? 'open' : ''}" data-grp="${esc(g.g)}" title="${esc(g.g)}"><span>${g.ic}</span><b>${esc(g.g)}</b>${cnt && !o ? '<em class="nbd r">•</em>' : ''}<i>▾</i></div><div class="nb" ${o ? '' : 'hidden'}>${its.map(([id, l]) => item(id, l, cur, bd, fv.includes(id))).join('')}</div>`;
    }).join('');
    nav.innerHTML = h;
  };
  F.act.navFav = (id, el, ev) => { if (ev) { ev.preventDefault(); ev.stopPropagation(); } const f = fav(), i = f.indexOf(id); if (i >= 0) f.splice(i, 1); else f.push(id); SS('ferp_fav', f); F.renderNav(); };
  F.act.navAll = v => { const o = open(); F.MENU.forEach(g => o[g.g] = v === '1'); SS('ferp_nav', o); F.renderNav(); };
  F.act.navCompact = () => { SS('ferp_navc', !LS('ferp_navc')); F.renderNav(); };
  F.on.navQ = el => { F.S._navQ = el.value; F.renderNav(); const i = F.$('nav_q'); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } };
  addEventListener('hashchange', () => { const id = F.cur(), r = rec().filter(x => x !== id); r.unshift(id); SS('ferp_recent', r.slice(0, 8)); if (F.S._navQ) { F.S._navQ = ''; } });

  document.head.insertAdjacentHTML('beforeend', `<style id="navx">
    .ntools{display:flex;gap:4px;padding:2px 2px 8px}.ntools input{flex:1;min-width:0;padding:6px 8px;border-radius:8px;border:1px solid #ffffff22;background:#ffffff10;color:var(--sbt);font:inherit;font-size:12px}.ntools input::placeholder{color:#ffffff70}
    .ntools button{background:#ffffff10;border:1px solid #ffffff22;color:var(--sbt);border-radius:8px;cursor:pointer;width:28px;font-size:13px}.ntools button:hover{background:#ffffff22}
    .nb{padding:2px 0 6px 14px}.ni{display:flex!important;align-items:center;gap:8px;position:relative}.nic{width:18px;text-align:center;font-size:13px;flex-shrink:0}.nl{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.nl small{opacity:.55;font-size:10.5px}
    .nbd{font-style:normal;font-size:10.5px;font-weight:700;padding:0 6px;border-radius:9px;background:#ffffff22;color:#fff;line-height:17px}.nbd.r{background:var(--er)}.nbd.w{background:var(--wa)}
    .nstar{text-decoration:none;opacity:0;font-size:12px;color:#ffd54a;cursor:pointer;padding:0 2px}.ni:hover .nstar,.nstar.on{opacity:1}.nstar:not(.on){color:#ffffff80}
    .nfx{cursor:default}.nmt{opacity:.6;font-size:12px;padding:8px}
    body.navc .sb{width:64px}body.navc .brand b,body.navc .brand small,body.navc .search,body.navc .ng b,body.navc .ng i,body.navc .nl,body.navc .nstar,body.navc .ntools input,body.navc .ntools button:not([data-act=navCompact]){display:none}
    body.navc .stbar{left:64px}body.navc .nb{padding-left:0}body.navc .ni{justify-content:center;padding:7px 4px}body.navc .nic{font-size:16px}body.navc .nbd{position:absolute;top:0;right:2px;padding:0 4px;font-size:9px}body.navc .ng{justify-content:center}body.navc .ntools{justify-content:center}
  </style>`);
  rebuild();
  F.navRebuild = rebuild; F.navIcon = ICON; F.navBadges = () => (F.fid ? badges() : {}); F.navAllowed = id => allowed(id); F.navFavs = () => fav(); F.navLabel = id => label(id);
})(window.F);
