/* ============================================================================
   PRODUCTIVITY: work like a pro accounting package.
   - Tabs bar: every screen you open becomes a tab; ★ pin favourites as
     permanent tabs for daily use (Alt+1…9, Alt+W close, Alt+← →).
   - "+ New" menu and keyboard shortcuts (N then a letter = new document,
     G then a letter = go to screen, ? = help, Ctrl+Enter = save, / = filter).
   - All Ledgers directory: every account, customer, supplier, employee and
     job with live balances, search, group chips, zero-balance filter,
     ★ favourite ledgers, previous / next ledger, search inside a ledger.
   - Copy (duplicate) invoices and vouchers; recent screens in Ctrl+K.
   - Date boxes: T = today, + / − = next / previous day. Number boxes select on focus.
   ============================================================================ */
(F => {
  const K = 'ferp_tabs_' + (F.user || 'u');
  const load = () => { try { return Object.assign({ open: [], fav: ['dashboard', 'today', 'invoices', 'vouchers', 'cheques'], recent: [] }, JSON.parse(localStorage.getItem(K) || '{}')); } catch (e) { return { open: [], fav: [], recent: [] }; } };
  const save = s => localStorage.setItem(K, JSON.stringify(s));
  const title = id => (F.routes[id] || {}).title || id;
  const favLed = () => { try { return JSON.parse(localStorage.getItem('ferp_favled') || '[]'); } catch (e) { return []; } };

  /* ======================= TABS ======================= */
  const tabs = () => { const s = load(); return s.fav.filter(x => F.routes[x]).map(id => ({ id, fav: true })).concat(s.open.filter(x => F.routes[x] && !s.fav.includes(x)).map(id => ({ id, fav: false }))); };
  const drawTabs = () => {
    let bar = F.$('tabbar'); if (!bar) { bar = document.createElement('div'); bar.id = 'tabbar'; bar.className = 'tabbar'; F.$('view').before(bar); }
    const cur = F.cur(), list = tabs();
    bar.innerHTML = list.map((t, i) => `<a class="tb ${t.id === cur ? 'on' : ''} ${t.fav ? 'fav' : ''}" href="#/${t.id}" title="${i < 9 ? 'Alt+' + (i + 1) : ''}">${t.fav ? '★ ' : ''}${F.esc(title(t.id))}${t.fav ? '' : `<i data-act="tabClose" data-id="${t.id}">✕</i>`}</a>`).join('') + `<button class="tb add" data-act="newMenu" title="Alt+N">＋ New</button>`;
  };
  const track = () => { const id = F.cur(); if (!F.routes[id]) return; const s = load(); if (!s.fav.includes(id) && !s.open.includes(id)) { s.open.push(id); if (s.open.length > 8) s.open = s.open.filter(x => x !== id).slice(-7).concat(id); } s.recent = [id].concat(s.recent.filter(x => x !== id)).slice(0, 12); save(s); };
  const starBtn = () => { const pa = F.$('view').querySelector('.ph .pa'), id = F.cur(); if (!pa || pa.querySelector('.star')) return; const on = load().fav.includes(id); pa.insertAdjacentHTML('afterbegin', `<button class="btn star ${on ? 'on' : ''}" data-act="favToggle" title="${on ? 'Remove from favourite tabs' : 'Pin as a favourite tab'}">${on ? '★' : '☆'}</button>`); };
  const r0 = F.render; F.render = () => { if (F.fid) track(); r0(); if (F.fid) { drawTabs(); starBtn(); } };
  F.act.favToggle = () => { const s = load(), id = F.cur(); if (s.fav.includes(id)) s.fav = s.fav.filter(x => x !== id); else s.fav.push(id); save(s); F.render(); };
  F.act.tabClose = (id, el, e) => { e.preventDefault(); e.stopPropagation(); const s = load(), list = tabs(), i = list.findIndex(t => t.id === id); s.open = s.open.filter(x => x !== id); save(s); if (F.cur() === id) { const n = tabs(); F.go((n[Math.min(i, n.length - 1)] || { id: 'dashboard' }).id); } else drawTabs(); };

  /* ======================= NEW MENU ======================= */
  const NEW = [['i', 'Sales invoice', 'invoices', 'invNew'], ['r', 'Customer receipt', 'receipts', 'rcNew'], ['d', 'Delivery note', 'deliveries', 'dnNew'], ['q', 'Quotation', 'quotes', 'qtNew'], ['b', 'Supplier bill', 'bills', 'billNew'], ['p', 'Supplier payment', 'payments', 'payNew'], ['g', 'Goods received (GRN)', 'grns', 'grnNew'], ['o', 'Purchase order', 'porders', 'poNew'], ['e', 'Expense / payment voucher', 'vouchers', 'vNew', 'payment'], ['c', 'Receipt voucher (other income)', 'vouchers', 'vNew', 'receipt'], ['t', 'Transfer / deposit', 'vouchers', 'vNew', 'contra'], ['j', 'Job', 'jobs', 'jobNew'], ['l', 'Daily production', 'prodlog', 'logNew'], ['a', 'Salary advance', 'advances', 'advNew', 'advance'], ['m', 'Manual journal', 'journal', 'mjNew'], ['k', 'Stock adjustment', 'adjust', 'adjNew', 'adjust'], ['n', 'Customer', 'customers', 'partyNew', 'customer'], ['s', 'Supplier', 'suppliers', 'partyNew', 'supplier'], ['w', 'Item', 'items', 'itemNew'], ['y', 'Employee', 'employees', 'empNew']];
  const doNew = k => { const x = NEW.find(n => n[0] === k); if (!x || !F.canEdit()) return; F.close(); if (F.cur() !== x[2]) location.hash = '#/' + x[2]; setTimeout(() => F.act[x[3]](x[4]), 120); };
  F.act.newMenu = () => F.modal('Create new…', `<div class="newgrid">${NEW.map(n => `<button class="btn" data-act="newGo" data-id="${n[0]}"><kbd>N ${n[0].toUpperCase()}</kbd> ${n[1]}</button>`).join('')}</div>`, '', 'md');
  F.act.newGo = k => doNew(k);
  const top = document.querySelector('.top'); if (top) top.insertAdjacentHTML('beforeend', '');

  /* ======================= SHORTCUTS ======================= */
  const GO = { d: 'dashboard', t: 'today', s: 'invoices', r: 'receipts', p: 'payments', b: 'bills', i: 'items', k: 'stock', j: 'jobs', a: 'alloc', y: 'payroll', e: 'employees', v: 'vouchers', c: 'cheques', l: 'ledgers', n: 'journal', o: 'reports', h: 'health', u: 'customers', x: 'suppliers', w: 'calendar', m: 'cashbank' };
  F.act.keys = () => F.modal('Keyboard shortcuts', `<div class="cols"><div><h3>Anywhere</h3><table>${[['Ctrl + K', 'Search everything'], ['Alt + N', 'New… menu'], ['Alt + A', 'Factory assistant'], ['Alt + 1 … 9', 'Open tab 1…9'], ['Alt + ← / →', 'Previous / next tab'], ['Alt + W', 'Close this tab'], ['?', 'This help'], ['/', 'Jump to the filter box'], ['Esc', 'Close a window'], ['Ctrl + Enter', 'Save the open window']].map(r => `<tr><td><kbd>${r[0]}</kbd></td><td>${r[1]}</td></tr>`).join('')}</table><h3 style="margin-top:12px">In date boxes</h3><table><tr><td><kbd>T</kbd></td><td>Today</td></tr><tr><td><kbd>+ / −</kbd></td><td>Next / previous day</td></tr></table></div>
    <div><h3>G then… (go to)</h3><table>${Object.entries(GO).map(([k, v]) => `<tr><td><kbd>G ${k.toUpperCase()}</kbd></td><td>${title(v)}</td></tr>`).join('')}</table><h3 style="margin-top:12px">N then… (new)</h3><table>${NEW.map(n => `<tr><td><kbd>N ${n[0].toUpperCase()}</kbd></td><td>${n[1]}</td></tr>`).join('')}</table></div></div>`, '', 'lg');
  let lead = '', leadT = null;
  document.addEventListener('keydown', e => {
    if (!F.fid) return;
    const typing = !!(e.target.matches && (e.target.matches('input,select,textarea') || e.target.isContentEditable)), modal = F.$('mw').classList.contains('o');
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && modal) { const b = F.$$('#mw .mf .btn.p'); if (b.length) { e.preventDefault(); b[b.length - 1].click(); } return; }
    if (e.altKey && !e.ctrlKey) {
      const list = tabs(), i = list.findIndex(t => t.id === F.cur());
      if (/^[1-9]$/.test(e.key) && list[+e.key - 1]) { e.preventDefault(); F.go(list[+e.key - 1].id); return; }
      if (e.key === 'ArrowRight' && list.length) { e.preventDefault(); F.go(list[(i + 1) % list.length].id); return; }
      if (e.key === 'ArrowLeft' && list.length) { e.preventDefault(); F.go(list[(i - 1 + list.length) % list.length].id); return; }
      if (e.key.toLowerCase() === 'w') { e.preventDefault(); const t = list[i]; if (t && !t.fav) F.act.tabClose(t.id, null, { preventDefault() { }, stopPropagation() { } }); return; }
      if (e.key.toLowerCase() === 'n') { e.preventDefault(); F.act.newMenu(); return; }
    }
    if (typing || modal || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === '?') { e.preventDefault(); return F.act.keys(); }
    if (e.key === '/') { const f = F.$('view').querySelector('.tf, #chq_q, #led_q, #ld_v'); if (f) { e.preventDefault(); f.focus(); } return; }
    const k = e.key.toLowerCase();
    if (lead) { const l = lead; lead = ''; clearTimeout(leadT); if (l === 'g' && GO[k]) { e.preventDefault(); F.go(GO[k]); } if (l === 'n') { e.preventDefault(); doNew(k); } return; }
    if (k === 'g' || k === 'n') { lead = k; leadT = setTimeout(() => lead = '', 1200); }
  });
  /* date & number boxes */
  document.addEventListener('keydown', e => { const t = e.target; if (!t.matches || !t.matches('input[type=date]')) return; if (e.key.toLowerCase() === 't') { e.preventDefault(); t.value = F.today(); t.dispatchEvent(new Event('change', { bubbles: true })); } else if ((e.key === '+' || e.key === '-') && t.value) { e.preventDefault(); t.value = F.addDays(t.value, e.key === '+' ? 1 : -1); t.dispatchEvent(new Event('change', { bubbles: true })); } });
  document.addEventListener('focusin', e => { if (e.target.matches && e.target.matches('input[type=number]') && !e.target.readOnly) setTimeout(() => { try { e.target.select(); } catch (x) { } }); });

  /* ======================= ALL LEDGERS DIRECTORY ======================= */
  const dirRows = () => {
    const out = [];
    F.accts().forEach(a => out.push({ v: 'a:' + a.code, name: a.name, code: a.code, g: 'Accounts', sub: a.grp, bal: F.bal(a.code), ctl: !!a.ctl }));
    F.rows('mst_parties').forEach(p => { if (p.type !== 'supplier') out.push({ v: 'p:' + p.id, name: p.name, code: p.code || '', g: 'Customers', sub: p.phone || '', bal: F.custBal(p.id) }); if (p.type !== 'customer') out.push({ v: 'p:' + p.id, name: p.name, code: p.code || '', g: 'Suppliers', sub: p.phone || '', bal: -F.suppBal(p.id) }); });
    F.rows('mst_employees').forEach(e => out.push({ v: 'e:' + e.id, name: e.name, code: e.code || '', g: 'Employees', sub: e.dept || '', bal: F.drBal({ e: e.id, accs: ['1250', '1255', '2200', '2210'] }) }));
    F.rows('prd_jobs').forEach(j => out.push({ v: 'j:' + j.id, name: j.no + ' ' + (j.title || ''), code: j.no, g: 'Jobs', sub: j.status, bal: F.wipBal(j.id) }));
    return out;
  };
  const drcr = (b, r) => { if (!b) return '<span class="muted">0.00</span>'; const dr = r.g === 'Accounts' ? (F.debitNature(F.acct(r.code)) ? b > 0 : b < 0) : b > 0; return `${F.m(Math.abs(b))} <small class="muted">${dr ? 'Dr' : 'Cr'}</small>`; };
  const ledR = F.routes.ledgers.render;
  F.routes.ledgers.render = () => {
    const s = F.st('ledgers', { dg: '', dq: '', nz: false });
    ['p', 'e', 'a', 'j'].forEach(k => { if (F.qs(k)) { s.v = k + ':' + F.qs(k); history.replaceState(null, '', '#/ledgers'); } });
    if (!s.v) {
      const fl = favLed(), all = dirRows(), q = (s.dq || '').toLowerCase();
      const rows = all.filter(r => (!s.dg || (s.dg === 'fav' ? fl.includes(r.v) : r.g === s.dg)) && (!s.nz || r.bal) && (!q || (r.name + ' ' + r.code + ' ' + r.sub + ' ' + r.g).toLowerCase().includes(q)));
      F.S._ledList = rows.map(r => r.v);
      const cnt = g => all.filter(r => r.g === g).length;
      return F.head('All ledgers', `<button class="btn" data-act="csvList">CSV</button>`, 'Every ledger in the books with its live balance. Click a row to open it; ★ to keep it at the top.')
        + `<div class="pbar"><input id="led_q" value="${F.esc(s.dq)}" placeholder="🔎 Search name, code, phone, group…" data-on="ledQ" data-live="1" style="max-width:320px">${[['', 'All ' + all.length], ['fav', '★ Favourites ' + fl.length], ['Accounts', 'Accounts ' + cnt('Accounts')], ['Customers', 'Customers ' + cnt('Customers')], ['Suppliers', 'Suppliers ' + cnt('Suppliers')], ['Employees', 'Employees ' + cnt('Employees')], ['Jobs', 'Jobs ' + cnt('Jobs')]].map(([k, l]) => `<button class="btn sm ${s.dg === k ? 'p' : ''}" data-act="ledG" data-id="${k}">${l}</button>`).join('')}<label class="sm"><input type="checkbox" ${s.nz ? 'checked' : ''} data-on="ledNz"> Only with a balance</label></div>`
        + `<div class="tw"><table><thead><tr><th></th><th>Ledger</th><th>Code</th><th>Group</th><th>Details</th><th class="r">Balance</th></tr></thead><tbody>${rows.slice(0, 600).map(r => `<tr class="click" data-act="ledOpen" data-id="${r.v}"><td><span class="fstar ${fl.includes(r.v) ? 'on' : ''}" data-act="ledFav" data-id="${r.v}">${fl.includes(r.v) ? '★' : '☆'}</span></td><td><b>${F.esc(r.name)}</b>${r.ctl ? ' ' + F.badge('control', 'b') : ''}</td><td>${F.esc(r.code)}</td><td>${r.g}</td><td class="muted">${F.esc(r.sub)}</td><td class="r">${drcr(r.bal, r)}</td></tr>`).join('')}</tbody></table></div>${rows.length > 600 ? '<p class="muted sm">Showing 600 — refine the search.</p>' : ''}${rows.length ? '' : F.empty('No ledger matches.')}`;
    }
    const list = F.S._ledList || dirRows().map(r => r.v), i = list.indexOf(s.v), fl = favLed();
    const nav = `<div class="pbar"><button class="btn sm" data-act="ledBack">← All ledgers</button><button class="btn sm" data-act="ledStep" data-id="-1" ${i <= 0 ? 'disabled' : ''}>◀ Previous</button><button class="btn sm" data-act="ledStep" data-id="1" ${i < 0 || i >= list.length - 1 ? 'disabled' : ''}>Next ▶</button><button class="btn sm" data-act="ledFav" data-id="${s.v}">${fl.includes(s.v) ? '★ Favourite' : '☆ Add to favourites'}</button><input class="tf" id="led_in" placeholder="🔎 Search inside this ledger…" data-on="ledIn" data-live="1" style="max-width:280px;margin:0"></div>`;
    return ledR().replace('<div class="kpis">', nav + '<div class="kpis">');
  };
  F.on.ledQ = t => { F.st('ledgers').dq = t.value; clearTimeout(F._lq); F._lq = setTimeout(() => { F.render(); const i = F.$('led_q'); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } }, 250); };
  F.on.ledIn = t => { const q = t.value.toLowerCase(); F.$('view').querySelectorAll('.tw tbody tr').forEach(tr => { if (tr.classList.contains('sub')) return; tr.style.display = !q || tr.textContent.toLowerCase().includes(q) ? '' : 'none'; }); };
  F.on.ledNz = t => { F.st('ledgers').nz = t.checked; F.render(); };
  F.act.ledG = g => { F.st('ledgers').dg = g; F.render(); };
  F.act.ledOpen = (v, el, e) => { if (e.target.closest('.fstar')) return; F.st('ledgers').v = v; F.render(); };
  F.act.ledBack = () => { F.st('ledgers').v = ''; F.render(); };
  F.act.ledStep = d => { const s = F.st('ledgers'), l = F.S._ledList || [], i = l.indexOf(s.v); if (l[i + +d]) { s.v = l[i + +d]; F.render(); } };
  F.act.ledFav = (v, el, e) => { if (e) e.stopPropagation(); let f = favLed(); f = f.includes(v) ? f.filter(x => x !== v) : f.concat(v); localStorage.setItem('ferp_favled', JSON.stringify(f)); F.render(); };

  /* ======================= COPY DOCUMENTS ======================= */
  const wrap = (route, re, fn) => { const o = F.routes[route]; const r = o.render; o.render = () => r().replace(re, fn); };
  wrap('invoices', /data-act="invPrint" data-id="([\w]+)">Print<\/button>/g, (m, id) => m + ` <button class="btn sm edit" data-act="invCopy" data-id="${id}">Copy</button>`);
  F.act.invCopy = id => { const i = F.get('sal_invoices', id); F.act.invNew(null, null, null, { party: i.party, lines: i.lines }); };
  wrap('vouchers', /data-act="vPrint" data-id="([\w]+)">Print<\/button>/g, (m, id) => { const v = F.get('bnk_vouchers', id); return v && v.kind !== 'contra' && !v.refund ? m + ` <button class="btn sm edit" data-act="vCopy" data-id="${id}">Copy</button>` : m; });
  F.act.vCopy = id => { const v = F.get('bnk_vouchers', id); F.act.vNew(v.kind); setTimeout(() => { F.$('vc_acc').value = v.acc; F.$('vc_payee').value = v.payee || ''; F.$('vc_n').value = v.narr || ''; F.G.vc.rows = v.lines.map(l => ({ a: l.a, memo: l.memo, amt: l.amount })); F.gridRedraw('vc'); }, 30); };

  /* ======================= PALETTE: favourites & recent when empty ======================= */
  const pal = F.on.pal;
  F.on.pal = t => { if (t.value.trim()) return pal(t); const s = load(), fl = favLed(), row = (k, l, h) => `<a href="${h}" data-act="palGo" data-id="${h}"><small>${k}</small>${F.esc(l)}</a>`; F.$('pal_r').innerHTML = s.fav.filter(x => F.routes[x]).map(x => row('★ Tab', title(x), '#/' + x)).join('') + fl.map(v => { const [k, id] = v.split(':'); return row('★ Ledger', k === 'a' ? id + ' ' + ((F.acct(id) || {}).name || '') : k === 'p' ? F.pname(id) : k === 'e' ? F.ename(id) : F.jno(id), '#/ledgers?' + k + '=' + id); }).join('') + s.recent.filter(x => F.routes[x]).map(x => row('Recent', title(x), '#/' + x)).join('') + NEW.slice(0, 8).map(n => `<a href="#" data-act="newGo" data-id="${n[0]}"><small>New</small>${n[1]}</a>`).join(''); };
  /* top bar: keyboard help button */
  const kb = document.createElement('button'); kb.className = 'kbtn'; kb.dataset.act = 'keys'; kb.title = 'Keyboard shortcuts (?)'; kb.textContent = '⌨'; const fs = F.$('fsel'); if (fs) fs.before(kb);
})(window.F);
