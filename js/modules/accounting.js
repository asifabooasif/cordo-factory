/* ============================================================================
   ACCOUNTING (merged: Ledger Search, Ledger, All Ledgers, Ledger Hub,
   Transaction Explorer, Accounting Books, Journal, Chart of Accounts, Account
   Clean-up, Fixed Assets, Loan Register, Month-end Close, Year-End Close).
   ============================================================================ */
(F => {
  const today = F.today;
  const SRC = { journal: 'Manual journal', opening: 'Opening balance', invoice: 'Sales invoice', delivery: 'Delivery', receipt: 'Receipt', sreturn: 'Sales return', grn: 'GRN', bill: 'Supplier bill', payment: 'Supplier payment', preturn: 'Purchase return', issue: 'Material issue', mreturn: 'Material return', release: 'FG release', complete: 'Job completion', alloc: 'Job allocation', piece: 'Piece work', payroll: 'Payroll', paypay: 'Salary payment', advance: 'Advance / loan', voucher: 'Voucher', cheque: 'Cheque', bounce: 'Cheque returned', recurring: 'Recurring', adjust: 'Stock adjustment', asset: 'Fixed asset', depr: 'Depreciation', loan: 'Bank loan', epf: 'EPF/ETF', close: 'Year-end close', void: 'Cancellation' };
  F.SRC = SRC;

  /* ======================= LEDGERS (every ledger in one place) ======================= */
  const ledgerItems = () => F.accItems().map(x => Object.assign(x, { v: 'a:' + x.v, g: 'Accounts · ' + x.g }))
    .concat(F.rows('mst_parties').map(p => ({ v: 'p:' + p.id, l: p.name, g: p.type === 'supplier' ? 'Suppliers' : 'Customers', k: p.phone || '' })))
    .concat(F.rows('mst_employees').map(e => ({ v: 'e:' + e.id, l: e.name, g: 'Employees', k: e.code })))
    .concat(F.rows('prd_jobs').map(j => ({ v: 'j:' + j.id, l: j.no + ' ' + (j.title || ''), g: 'Jobs (WIP)' })));
  const ledgerFilter = v => { const [k, id] = v.split(':'); if (k === 'a') return { a: id }; if (k === 'j') return { a: '1310', j: id }; if (k === 'e') return { e: id, accs: ['1250', '1255', '2200', '2210'] }; const p = F.party(id) || {}; return { p: id, accs: p.type === 'supplier' ? ['2000', '1260'] : p.type === 'customer' ? ['1200', '2400'] : ['1200', '2400', '2000', '1260'] }; };
  const ledgerName = v => { const [k, id] = v.split(':'); return k === 'a' ? id + ' · ' + ((F.acct(id) || {}).name || '') : k === 'p' ? F.pname(id) : k === 'e' ? F.ename(id) : 'Job ' + F.jno(id); };
  F.route('ledgers', {
    title: 'Ledgers', render() {
      const s = F.st('ledgers'); if (F.qs('p')) s.v = 'p:' + F.qs('p'); if (F.qs('e')) s.v = 'e:' + F.qs('e'); if (F.qs('a')) s.v = 'a:' + F.qs('a'); if (location.hash.includes('?')) history.replaceState(null, '', '#/ledgers');
      const per = F.period('ledgers', 'fy');
      let h = F.head('Ledgers', s.v ? `<button class="btn" data-act="ledPrint">Print</button><button class="btn" data-act="ledCsv">CSV</button>` : '', 'Every account, customer, supplier, employee and job. Customer / supplier / employee ledgers are the tagged lines of their control accounts, so they always agree with the books.')
        + `<div class="card"><div class="row2">${F.fld('Ledger', F.combo('ld_v', ledgerItems(), s.v || '', { on: 'ledV', ph: 'Type an account, customer, supplier, employee or job…' }))}<div>${per}</div></div></div>`;
      if (!s.v) return h + F.empty('Choose a ledger above.');
      const f = ledgerFilter(s.v), [k, id] = s.v.split(':'), ac = k === 'a' ? F.acct(id) : null, sign = ac ? (F.debitNature(ac) ? 1 : -1) : 1;
      const open = sign * F.drBal(Object.assign({}, f, { to: F.addDays(s.from, -1) })); let run = open;
      const C = F.cleanLines(F.ledger(Object.assign({}, f, { from: s.from, to: s.to }))), ls = F.showVoid() ? F.ledger(Object.assign({}, f, { from: s.from, to: s.to })) : C.lines;
      F.S._led = { name: ledgerName(s.v), open, ls, sign };
      return h + `<div class="kpis">${F.kpi('Opening', F.rs(open))}${F.kpi('Debits', F.rs(F.sum(ls, l => l.dr)))}${F.kpi('Credits', F.rs(F.sum(ls, l => l.cr)))}${F.kpi('Closing', F.rs(open + sign * F.sum(ls, l => l.dr - l.cr)), ac ? (F.debitNature(ac) ? 'debit balance +' : 'credit balance +') : k === 'p' ? '+ they owe us / − we owe them' : k === 'e' ? '+ owes us / − we owe' : '')}</div>`
        + F.voidBar(C) + `<div class="tw"><table><thead><tr><th>Date</th><th>Entry</th><th>Type</th><th>Ref</th><th>Details</th>${k !== 'a' ? '<th>Account</th>' : ''}<th class="r">Debit</th><th class="r">Credit</th><th class="r">Balance</th></tr></thead><tbody><tr class="sub"><td colspan="${k !== 'a' ? 8 : 7}">Opening balance</td><td class="r">${F.m(open)}</td></tr>`
        + ls.map(l => { run += sign * (l.dr - l.cr); return `<tr><td>${F.fd(l.date)}</td><td><a href="#" data-act="jeView" data-id="${l.je.id}">${l.je.no}</a></td><td>${SRC[l.je.src && l.je.src.t] || ''}</td><td>${F.esc((l.je.src && l.je.src.no) || '')}</td><td>${F.esc(l.je.narr)}${l.memo && l.memo !== l.je.narr ? ' <small class="muted">' + F.esc(l.memo) + '</small>' : ''}</td>${k !== 'a' ? `<td>${l.a}</td>` : ''}<td class="r">${l.dr ? F.m(l.dr) : ''}</td><td class="r">${l.cr ? F.m(l.cr) : ''}</td><td class="r">${F.m(run)}</td></tr>`; }).join('')
        + `</tbody></table></div>`;
    }
  });
  F.on.ledV = t => { F.st('ledgers').v = t.dataset.value; F.render(); };
  F.act.ledCsv = () => { const L = F.S._led; let run = L.open; F.download('ledger.csv', F.csv([['Date', 'Entry', 'Ref', 'Details', 'Account', 'Debit', 'Credit', 'Balance'], ['', '', '', 'Opening', '', '', '', F.dc(L.open)]].concat(L.ls.map(l => { run += L.sign * (l.dr - l.cr); return [l.date, l.je.no, (l.je.src && l.je.src.no) || '', l.je.narr, l.a, F.dc(l.dr), F.dc(l.cr), F.dc(run)]; })))); };
  F.act.ledPrint = () => { const L = F.S._led, s = F.st('ledgers'); let run = L.open; F.print('LEDGER — ' + L.name, `<p>${F.fd(s.from)} to ${F.fd(s.to)}</p><table><tr><th>Date</th><th>Ref</th><th>Details</th><th class="r">Debit</th><th class="r">Credit</th><th class="r">Balance</th></tr><tr><td colspan="5">Opening</td><td class="r">${F.m(L.open)}</td></tr>${L.ls.map(l => { run += L.sign * (l.dr - l.cr); return `<tr><td>${F.fd(l.date)}</td><td>${F.esc((l.je.src && l.je.src.no) || l.je.no)}</td><td>${F.esc(l.je.narr)}</td><td class="r">${l.dr ? F.m(l.dr) : ''}</td><td class="r">${l.cr ? F.m(l.cr) : ''}</td><td class="r">${F.m(run)}</td></tr>`; }).join('')}<tr class="tot"><td colspan="5">Closing</td><td class="r">${F.m(run)}</td></tr></table>`); };

  /* ======================= JOURNAL ======================= */
  F.route('journal', {
    title: 'Journal Entries', render() {
      const s = F.st('journal', { t: '' }); if (F.qs('je')) { const id = F.qs('je'); history.replaceState(null, '', '#/journal'); setTimeout(() => F.act.jeView(id)); }
      const per = F.period('journal'); const types = [...new Set(F.rows('acc_journal').map(j => j.src && j.src.t))].filter(Boolean).sort();
      const L0 = F.rows('acc_journal').filter(j => j.date >= s.from && j.date <= s.to && (!s.t || (j.src && j.src.t) === s.t)), hidJ = L0.filter(j => j.void || (j.src || {}).t === 'void'), list = (F.showVoid() ? L0 : L0.filter(j => !(j.void || (j.src || {}).t === 'void'))).sort((a, b) => b.date.localeCompare(a.date) || String(b.no || '').localeCompare(String(a.no || '')));
      return F.head('Journal entries', `<button class="btn p" data-act="mjNew">+ Manual journal</button>`, 'Every posting in the system. Entries are never edited or deleted: a cancellation posts the exact opposite entry.')
        + per + `<div class="pbar"><select data-on="jT" style="width:auto"><option value="">All types</option>${types.map(t => `<option value="${t}" ${t === s.t ? 'selected' : ''}>${SRC[t] || t}</option>`).join('')}</select></div>`
        + F.table([['Entry', j => `<a href="#" data-act="jeView" data-id="${j.id}"><b>${j.no}</b></a>`], ['Date', j => F.fd(j.date)], ['Type', j => SRC[j.src && j.src.t] || ''], ['Ref', j => F.esc((j.src && j.src.no) || '')], ['Narration', j => F.esc(j.narr) + (j.void ? ' ' + F.badge('cancelled by ' + j.voidBy, 'r') : '')], ['Amount', j => F.m(j.total), 'r']], list, { empty: 'No entries in this period.' }) + (hidJ.length ? `<p class="muted sm">${F.showVoid() ? 'Showing' : 'Hiding'} ${hidJ.length} cancelled entries and their reversals · <a href="#" data-act="voidToggle">${F.showVoid() ? 'hide them' : 'show them'}</a></p>` : '');
    }
  });
  F.on.jT = t => { F.st('journal').t = t.value; F.render(); };
  F.act.jeView = id => { const j = F.get('acc_journal', id); if (!j) return; const tag = l => [l.p && 'Party: ' + F.pname(l.p), l.e && 'Employee: ' + F.ename(l.e), l.j && 'Job: ' + F.jno(l.j), l.it && 'Item: ' + ((F.item(l.it) || {}).code || ''), l.memo].filter(Boolean).join(' · ');
    F.modal(j.no + ' · ' + F.fd(j.date), `<p><b>${F.esc(j.narr)}</b><br><span class="muted">${SRC[j.src && j.src.t] || ''} ${F.esc((j.src && j.src.no) || '')} · by ${F.esc(j.updatedBy || '')}</span>${j.void ? '<br>' + F.badge('Cancelled by ' + j.voidBy, 'r') : ''}</p><table><tr><th>Account</th><th>Details</th><th class="r">Debit</th><th class="r">Credit</th></tr>${j.lines.map(l => `<tr><td>${l.a} ${F.esc((F.acct(l.a) || {}).name || '')}</td><td class="sm">${F.esc(tag(l))}</td><td class="r">${l.dr ? F.m(l.dr) : ''}</td><td class="r">${l.cr ? F.m(l.cr) : ''}</td></tr>`).join('')}<tr class="sub"><td colspan="2">Total</td><td class="r">${F.m(j.total)}</td><td class="r">${F.m(j.total)}</td></tr></table>`,
      (j.src && j.src.t === 'journal' && !j.void ? `<button class="btn d edit" data-act="mjVoid" data-id="${id}">Reverse</button>` : '') + '<button class="btn" data-act="close">Close</button>', 'md'); };
  F.act.mjVoid = id => { if (F.ask('Reverse this journal?')) F.run('mjv', t => { t.voidJe(id); }, 'Reversed').then(ok => { if (ok) { F.close(); F.render(); } }); };
  F.act.mjNew = () => {
    const tags = () => [{ v: '', l: '—' }].concat(F.partyItems().map(x => Object.assign({}, x, { v: 'p:' + x.v }))).concat(F.empItems().map(x => Object.assign({}, x, { v: 'e:' + x.v, g: 'Employees' })));
    F.modal('Manual journal', `<div class="row2">${F.fld('Date', F.inp('mj_d', today(), { type: 'date' }))}${F.fld('Narration *', F.inp('mj_n', ''))}</div>`
      + F.grid('mj', [{ k: 'a', h: 'Account', t: 'acc', items: () => F.accItems(a => !['1300', '1310', '1320', '5291'].includes(a.code)), w: '34%' }, { k: 'tag', h: 'Customer / supplier / employee', t: 'combo', items: tags, w: '22%' }, { k: 'memo', h: 'Line note', t: 'text' }, { k: 'dr', h: 'Debit', t: 'money' }, { k: 'cr', h: 'Credit', t: 'money' }], [{}, {}], { foot: rs => { const d = F.sum(rs, r => r.dr || 0), c = F.sum(rs, r => r.cr || 0); return `<div class="totbox"><div><span>Debits</span><b>${F.m(d)}</b></div><div><span>Credits</span><b>${F.m(c)}</b></div><div class="t"><span>Difference</span><b class="${d === c ? 'good' : 'bad'}">${F.m(d - c)}</b></div></div>`; } })
      + '<p class="muted sm">Stock (1300/1310/1320) cannot be journalled — use the stock and job screens. Control accounts need their customer / supplier / employee.</p>',
      `<button class="btn" data-act="close">Cancel</button><button class="btn p" data-act="mjSave">Post journal</button>`, 'xl');
  };
  F.act.mjSave = () => F.run('mj', t => { const n = F.val('mj_n'); if (!n) throw new Error('Enter a narration'); const lines = F.G.mj.rows.filter(r => r.a && (r.dr || r.cr)).map(r => { const [k, id] = (r.tag || ':').split(':'); return { a: r.a, dr: r.dr || 0, cr: r.cr || 0, p: k === 'p' ? id : '', e: k === 'e' ? id : '', memo: r.memo || '' }; }); const je = t.post({ date: F.val('mj_d'), narr: n, src: { t: 'journal' }, lines, manual: true }); je.src.no = je.no; t.audit('post', 'acc_journal', je.no, n); }, 'Journal posted').then(ok => { if (ok) { F.close(); F.render(); } });

  /* ======================= CHART OF ACCOUNTS ======================= */
  const GROUPS = { asset: ['Cash & bank', 'Receivables', 'Inventories', 'Fixed assets'], liability: ['Current liabilities', 'Long-term liabilities'], equity: ['Equity'], income: ['Revenue', 'Other income'], expense: ['Cost of production', 'Factory overheads', 'Cost of sales', 'Administrative expenses', 'Selling & distribution', 'Finance costs', 'Other expenses'] };
  F.ACC_GROUPS = GROUPS;
  F.route('coa', {
    title: 'Chart of Accounts', render() {
      const tb = F.tb(), bal = a => { const x = tb[a.code] || { odr: 0, ocr: 0, dr: 0, cr: 0 }, d = x.odr + x.dr - x.ocr - x.cr; return F.debitNature(a) ? d : -d; };
      let h = F.head('Chart of accounts', `<button class="btn p" data-act="accEdit">+ New account</button>`, 'Add bank accounts, cash boxes, income and expense heads. The "nature" of an expense decides whether it can be job cost (direct material, direct labour, factory overhead).');
      Object.keys(GROUPS).forEach(type => {
        const accs = F.rows('acc_accounts').filter(a => a.type === type).sort((a, b) => a.code.localeCompare(b.code));
        h += `<h3 style="margin-top:12px;text-transform:capitalize">${type === 'income' ? 'Income' : type + 's'}</h3>` + F.table([['Code', a => `<b>${a.code}</b>`], ['Name', a => F.esc(a.name) + (a.active === false ? ' ' + F.badge('inactive', 'r') : '') + (a.ctl ? ' ' + F.badge('control', 'b') : '') + (a.kind ? ' ' + F.badge(a.kind, 'g') : '')], ['Group', a => F.esc(a.grp)], ['Nature', a => F.NATURE[a.nature] || ''], ['Balance', a => F.m(bal(a)), 'r'], ['', a => `<button class="btn sm edit" data-act="accEdit" data-id="${a.code}">Edit</button>`]], accs, { filter: false });
      });
      return h;
    }
  });
  F.act.accEdit = code => {
    const a = code ? F.acct(code) : { type: 'expense', grp: 'Administrative expenses', active: true };
    F.modal(code ? 'Account ' + code : 'New account', `<div class="row3">${F.fld('Code *', F.inp('ac_c', a.code, { ro: !!code, ph: 'e.g. 1120' }))}${F.fld('Name *', F.inp('ac_n', a.name))}${F.fld('Type', F.sel('ac_t', [['asset', 'Asset'], ['liability', 'Liability'], ['equity', 'Equity'], ['income', 'Income'], ['expense', 'Expense']], a.type, { on: 'acT' }))}</div>
      <div class="row3">${F.fld('Report group', `<select id="ac_g">${(GROUPS[a.type] || []).map(g => `<option ${g === a.grp ? 'selected' : ''}>${g}</option>`).join('')}</select>`)}${F.fld('Expense nature', F.sel('ac_na', [['', '—'], ['dm', 'Direct material'], ['dl', 'Direct labour'], ['oh', 'Factory overhead'], ['adm', 'Administration'], ['sel', 'Selling'], ['fin', 'Finance'], ['oth', 'Other']], a.nature))}${F.fld('Cash / bank', F.sel('ac_k', [['', 'No'], ['cash', 'Cash account'], ['bank', 'Bank account']], a.kind))}</div>
      <div class="row2">${F.fld('Bank name / account no', F.inp('ac_b', a.bankNo || ''))}<label class="sm"><input type="checkbox" id="ac_act" ${a.active !== false ? 'checked' : ''}> Active</label></div>${a.sys ? '<p class="muted sm">System account: code, type and control settings are fixed.</p>' : ''}`,
      (code && !a.sys && !F.lines().some(l => l.a === code) ? `<button class="btn d" data-act="accDel" data-id="${code}">Delete</button>` : '') + `<button class="btn" data-act="close">Cancel</button><button class="btn p" data-act="accSave" data-id="${code || ''}">Save</button>`, 'md');
  };
  F.on.acT = t => { F.$('ac_g').innerHTML = (GROUPS[t.value] || []).map(g => `<option>${g}</option>`).join(''); };
  F.act.accSave = code => F.run('acc', t => {
    const c = code || F.val('ac_c'), n = F.val('ac_n'); if (!/^\d{4}$/.test(c)) throw new Error('Use a 4-digit code'); if (!n) throw new Error('Name required'); if (!code && F.acct(c)) throw new Error('Code exists');
    const a = code ? F.clone(F.acct(code)) : { id: c, code: c, sys: false, ctl: '' };
    Object.assign(a, { name: n, active: F.chk('ac_act'), bankNo: F.val('ac_b') }); if (!a.sys) Object.assign(a, { type: F.val('ac_t'), grp: F.val('ac_g'), nature: F.val('ac_t') === 'expense' ? F.val('ac_na') : '', kind: F.val('ac_t') === 'asset' ? F.val('ac_k') : '' });
    t.put('acc_accounts', a); t.audit(code ? 'update' : 'create', 'acc_accounts', c, n);
  }).then(ok => { if (ok) { F.close(); F.render(); } });
  F.act.accDel = code => F.run('accd', t => { t.del('acc_accounts', code); }, 'Deleted').then(ok => { if (ok) { F.close(); F.render(); } });

  /* ======================= FIXED ASSETS ======================= */
  const nbv = a => a.cost - F.sum((a.depr || []).filter(d => !d.void), d => d.amount) - (a.openDep || 0);
  const monthly = a => a.method === 'wdv' ? Math.round(nbv(a) * (a.rate || 0) / 100 / 12) : Math.round((a.cost - (a.salvage || 0)) / Math.max(1, (a.life || 1) * 12));
  F.route('assets', {
    title: 'Fixed Assets', render() {
      const s = F.st('assets', { m: F.addDays(F.monthStart(), -1).slice(0, 7) }), list = F.rows('acc_assets').sort((a, b) => a.no.localeCompare(b.no));
      return F.head('Fixed assets', `<button class="btn p" data-act="faNew">+ Asset</button>`, 'Register, monthly depreciation (straight line or reducing balance) and disposal.')
        + `<div class="kpis">${F.kpi('Cost', F.rs(F.bal('1400') + F.bal('1405')))}${F.kpi('Accumulated depreciation', F.rs(-F.bal('1410')))}${F.kpi('Net book value', F.rs(F.bal('1400') + F.bal('1405') + F.bal('1410')))}</div>`
        + `<div class="pbar"><label>Depreciation month <input type="month" value="${s.m}" data-on="faM"></label><button class="btn p edit" data-act="faDep">Post depreciation for ${s.m}</button></div>`
        + F.table([['No', a => a.no], ['Asset', a => F.esc(a.name)], ['Bought', a => F.fd(a.date)], ['Cost', a => F.m(a.cost), 'r'], ['Method', a => a.method === 'wdv' ? a.rate + '% reducing' : a.life + ' yrs straight'], ['Per month', a => a.status === 'active' ? F.m(monthly(a)) : '', 'r'], ['NBV', a => F.m(nbv(a)), 'r'], ['Last dep.', a => ((a.depr || []).filter(d => !d.void).slice(-1)[0] || {}).m || ''], ['Status', a => F.stBadge(a.status)], ['', a => a.status === 'active' ? `<button class="btn sm d edit" data-act="faDisp" data-id="${a.id}">Dispose</button>` : '']], list, { empty: 'No fixed assets.' });
    }
  });
  F.on.faM = t => { F.st('assets').m = t.value; F.render(); };
  F.act.faNew = () => F.modal('New fixed asset', `<div class="row3">${F.fld('Name', F.inp('fa_n', ''))}${F.fld('Asset account', `<select id="fa_acc">${F.accOpts(a => a.grp === 'Fixed assets' && a.code !== '1410')}</select>`)}${F.fld('Date bought', F.inp('fa_d', today(), { type: 'date' }))}</div>
    <div class="row4">${F.fld('Cost (Rs)', F.inp('fa_c', '', { type: 'number' }))}${F.fld('Method', F.sel('fa_m', [['sl', 'Straight line'], ['wdv', 'Reducing balance']], 'sl'))}${F.fld('Life (years) / rate %', F.inp('fa_l', '5', { type: 'number' }))}${F.fld('Salvage (Rs)', F.inp('fa_s', '', { type: 'number' }))}</div>
    <div class="row3">${F.fld('Depreciation expense', `<select id="fa_dep">${F.accOpts(a => ['5260', '6080'].includes(a.code))}</select>`)}${F.fld('Paid by', F.sel('fa_pay', [['bank', 'Cash / bank'], ['credit', 'On credit (supplier)'], ['opening', 'Existing asset (opening balance)']], 'bank', { on: 'faPay' }))}<div id="fa_pw">${F.fld('Account', `<select id="fa_pa">${F.accOpts(a => a.kind === 'cash' || a.kind === 'bank')}</select>`)}</div></div>
    <div id="fa_sw" hidden>${F.fld('Supplier', F.combo('fa_sup', F.partyItems('supplier'), ''))}</div><div id="fa_ow" hidden>${F.fld('Depreciation already charged before the opening date (Rs)', F.inp('fa_od', '', { type: 'number' }))}</div>`, `<button class="btn" data-act="close">Cancel</button><button class="btn p" data-act="faSave">Save</button>`, 'md');
  F.on.faPay = t => { F.$('fa_pw').hidden = t.value !== 'bank'; F.$('fa_sw').hidden = t.value !== 'credit'; F.$('fa_ow').hidden = t.value !== 'opening'; };
  F.act.faSave = () => F.run('fa', t => {
    const cost = F.c(F.val('fa_c')), pay = F.val('fa_pay'), m = F.val('fa_m'), lv = parseFloat(F.val('fa_l')) || 0, od = pay === 'opening' ? F.c(F.val('fa_od')) : 0, date = pay === 'opening' ? (F.setting('openingDate') || F.val('fa_d')) : F.val('fa_d');
    if (!F.val('fa_n') || !(cost > 0)) throw new Error('Name and cost required');
    const id = F.uid(), no = t.no('FA'), acc = F.val('fa_acc'), src = { t: 'asset', id, no };
    const L = [{ a: acc, dr: cost }];
    if (pay === 'bank') L.push({ a: F.val('fa_pa'), cr: cost }); else if (pay === 'credit') { if (!F.val('fa_sup')) throw new Error('Choose the supplier'); L.push({ a: '2000', cr: cost, p: F.val('fa_sup') }); } else { L.push({ a: '1410', cr: od }, { a: '3200', cr: cost - od }); }
    const je = t.post({ date, narr: 'Fixed asset ' + no + ' — ' + F.val('fa_n'), src: pay === 'opening' ? { t: 'opening', id, no } : src, lines: L });
    t.put('acc_assets', { id, no, name: F.val('fa_n'), acc, date: F.val('fa_d'), cost, method: m, life: m === 'sl' ? lv : 0, rate: m === 'wdv' ? lv : 0, salvage: F.c(F.val('fa_s')), depAcc: F.val('fa_dep'), openDep: od, depr: [], je: je.id, status: 'active' });
  }, 'Asset saved').then(ok => { if (ok) { F.close(); F.render(); } });
  F.act.faDep = () => {
    const m = F.st('assets').m, date = F.monthEnd(m + '-01'), due = F.rows('acc_assets').filter(a => a.status === 'active' && a.date <= date && !(a.depr || []).some(d => d.m === m && !d.void));
    if (!due.length) return F.toast('Depreciation for ' + m + ' is already posted (or no assets)');
    F.run('dep', t => { const L = [], upd = []; due.forEach(a => { const amt = Math.min(monthly(a), Math.max(0, nbv(a) - (a.salvage || 0))); if (amt > 0) { L.push({ a: a.depAcc, dr: amt, memo: a.name }, { a: '1410', cr: amt }); upd.push([a, amt]); } }); if (!L.length) throw new Error('Nothing to depreciate'); const je = t.post({ date, narr: 'Depreciation ' + m, src: { t: 'depr', no: m }, lines: L }); upd.forEach(([a, amt]) => t.put('acc_assets', Object.assign(F.clone(a), { depr: (a.depr || []).concat([{ m, amount: amt, je: je.id }]) }))); }, 'Depreciation posted').then(() => F.render());
  };
  F.act.faDisp = id => { const a = F.get('acc_assets', id); F.modal('Dispose ' + a.name, `<p>Net book value ${F.rs(nbv(a))}</p><div class="row3">${F.fld('Date', F.inp('fd_d', today(), { type: 'date' }))}${F.fld('Sale proceeds (Rs)', F.inp('fd_p', '', { type: 'number' }))}${F.fld('Received into', `<select id="fd_acc">${F.accOpts(x => x.kind === 'cash' || x.kind === 'bank')}</select>`)}</div>`, `<button class="btn" data-act="close">Cancel</button><button class="btn p" data-act="faDispGo" data-id="${id}">Post</button>`); };
  F.act.faDispGo = id => F.run('fad', t => { const a = F.get('acc_assets', id), p = F.c(F.val('fd_p')), acc = a.cost - nbv(a), loss = nbv(a) - p; const je = t.post({ date: F.val('fd_d'), narr: 'Disposal of ' + a.name, src: { t: 'asset', id, no: a.no }, lines: [{ a: '1410', dr: acc }, { a: F.val('fd_acc'), dr: p }, { a: '6910', dr: loss }, { a: a.acc, cr: a.cost }] }); t.put('acc_assets', Object.assign(F.clone(a), { status: 'disposed', disposal: { date: F.val('fd_d'), proceeds: p, je: je.id } })); }, 'Disposed').then(ok => { if (ok) { F.close(); F.render(); } });

  /* ======================= BANK LOANS ======================= */
  const schedule = (amt, rate, n, method, start) => { const r = rate / 1200, out = []; let bal = amt; const emi = method === 'flat' ? 0 : (r ? Math.round(amt * r / (1 - Math.pow(1 + r, -n))) : Math.round(amt / n)); for (let i = 1; i <= n; i++) { const d = new Date(start + 'T00:00:00'); d.setMonth(d.getMonth() + i); const date = new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); let int, pr; if (method === 'flat') { int = Math.round(amt * r); pr = i === n ? bal : Math.round(amt / n); } else { int = Math.round(bal * r); pr = i === n ? bal : emi - int; } bal -= pr; out.push({ n: i, date, principal: pr, interest: int, paid: false }); } return out; };
  F.route('loans', {
    title: 'Bank Loans', render() {
      const list = F.rows('acc_loans').sort((a, b) => a.no.localeCompare(b.no));
      return F.head('Bank loans', `<button class="btn p" data-act="lnNew">+ Loan</button>`, 'Each loan gets its own liability account. Instalments split into principal (reduces the loan) and interest (6210 Loan interest).')
        + F.table([['No', l => l.no], ['Loan', l => F.esc(l.name)], ['Account', l => l.acc], ['Amount', l => F.m(l.amount), 'r'], ['Rate', l => l.rate + '% ' + (l.method === 'flat' ? 'flat' : 'reducing')], ['Paid', l => l.schedule.filter(x => x.paid).length + ' / ' + l.schedule.length], ['Balance', l => F.m(F.bal(l.acc)), 'r'], ['Next due', l => { const x = l.schedule.find(x => !x.paid); return x ? F.fd(x.date) + ' · ' + F.m(x.principal + x.interest) : '—'; }], ['', l => l.status === 'active' ? `<button class="btn sm edit" data-act="lnPay" data-id="${l.id}">Pay instalment</button> <button class="btn sm" data-act="lnSched" data-id="${l.id}">Schedule</button>` : F.stBadge(l.status)]], list, { empty: 'No loans.' });
    }
  });
  F.act.lnNew = () => F.modal('New bank loan', `<div class="row3">${F.fld('Name / lender', F.inp('ln_n', '', { ph: 'BOC machinery loan' }))}${F.fld('Amount (Rs)', F.inp('ln_a', '', { type: 'number' }))}${F.fld('Annual interest %', F.inp('ln_r', '', { type: 'number', step: '0.01' }))}</div><div class="row4">${F.fld('Months', F.inp('ln_m', '24', { type: 'number' }))}${F.fld('Method', F.sel('ln_t', [['reducing', 'Reducing balance (EMI)'], ['flat', 'Flat']], 'reducing'))}${F.fld('Start date', F.inp('ln_d', today(), { type: 'date' }))}${F.fld('Money received', F.sel('ln_how', [['bank', 'Into bank now'], ['opening', 'Existing loan (opening)']], 'bank'))}</div><div class="row2">${F.fld('Bank account', `<select id="ln_acc">${F.accOpts(a => a.kind === 'bank')}</select>`)}${F.fld('Instalments already paid (existing loans)', F.inp('ln_pd', '0', { type: 'number' }))}</div>`, `<button class="btn" data-act="close">Cancel</button><button class="btn p" data-act="lnSave">Save</button>`, 'md');
  F.act.lnSave = () => F.run('ln', t => {
    const amt = F.c(F.val('ln_a')), n = parseInt(F.val('ln_m')) || 0, how = F.val('ln_how'), pd = parseInt(F.val('ln_pd')) || 0; if (!F.val('ln_n') || !(amt > 0) || !n) throw new Error('Fill name, amount and months');
    let code = 2601; while (F.acct(String(code))) code++; code = String(code);
    t.put('acc_accounts', { id: code, code, name: 'Loan — ' + F.val('ln_n'), type: 'liability', grp: 'Long-term liabilities', nature: '', kind: '', ctl: '', sys: false, active: true });
    const sch = schedule(amt, parseFloat(F.val('ln_r')) || 0, n, F.val('ln_t'), F.val('ln_d')); sch.slice(0, pd).forEach(x => x.paid = 'before');
    const owing = amt - F.sum(sch.slice(0, pd), x => x.principal), id = F.uid(), no = t.no('LN');
    const je = t.post({ date: how === 'opening' ? (F.setting('openingDate') || F.val('ln_d')) : F.val('ln_d'), narr: 'Bank loan ' + F.val('ln_n'), src: { t: how === 'opening' ? 'opening' : 'loan', id, no }, lines: how === 'opening' ? [{ a: '3200', dr: owing }, { a: code, cr: owing }] : [{ a: F.val('ln_acc'), dr: amt }, { a: code, cr: amt }] });
    t.put('acc_loans', { id, no, name: F.val('ln_n'), acc: code, bank: F.val('ln_acc'), amount: amt, rate: parseFloat(F.val('ln_r')) || 0, months: n, method: F.val('ln_t'), start: F.val('ln_d'), schedule: sch, je: je.id, status: 'active' });
  }, 'Loan saved').then(ok => { if (ok) { F.close(); F.render(); } });
  F.act.lnSched = id => { const l = F.get('acc_loans', id); F.modal('Schedule — ' + l.name, F.table([['#', x => x.n], ['Due', x => F.fd(x.date)], ['Principal', x => F.m(x.principal), 'r', rs => F.m(F.sum(rs, x => x.principal))], ['Interest', x => F.m(x.interest), 'r', rs => F.m(F.sum(rs, x => x.interest))], ['Instalment', x => F.m(x.principal + x.interest), 'r'], ['', x => x.paid ? F.badge(x.paid === 'before' ? 'before system' : 'paid ' + F.fd(x.paid), 'g') : '']], l.schedule, { filter: false }), '', 'md'); };
  F.act.lnPay = id => { const l = F.get('acc_loans', id), x = l.schedule.find(s => !s.paid); F.modal('Instalment ' + x.n + ' — ' + l.name, `<div class="row4">${F.fld('Date', F.inp('lp_d', x.date > today() ? today() : x.date, { type: 'date' }))}${F.fld('Principal', F.inp('lp_p', F.dc(x.principal), { type: 'number' }))}${F.fld('Interest', F.inp('lp_i', F.dc(x.interest), { type: 'number' }))}${F.fld('From', `<select id="lp_acc">${F.accOpts(a => a.kind === 'bank' || a.kind === 'cash', l.bank)}</select>`)}</div>`, `<button class="btn" data-act="close">Cancel</button><button class="btn p" data-act="lnPayGo" data-id="${id}">Post</button>`); };
  F.act.lnPayGo = id => F.run('lnp', t => { const l = F.clone(F.get('acc_loans', id)), x = l.schedule.find(s => !s.paid), p = F.c(F.val('lp_p')), i = F.c(F.val('lp_i')); if (p > F.bal(l.acc)) throw new Error('Principal is more than the loan balance'); const je = t.post({ date: F.val('lp_d'), narr: l.name + ' instalment ' + x.n, src: { t: 'loan', id, no: l.no }, lines: [{ a: l.acc, dr: p }, { a: '6210', dr: i }, { a: F.val('lp_acc'), cr: p + i }] }); Object.assign(x, { paid: F.val('lp_d'), je: je.id, principal: p, interest: i }); if (F.bal(l.acc) - p <= 0) l.status = 'closed'; t.put('acc_loans', l); }, 'Instalment posted').then(ok => { if (ok) { F.close(); F.render(); } });

  /* ======================= PERIOD CLOSE & LOCK ======================= */
  F.route('close', {
    title: 'Period Close & Lock', render() {
      const s = F.st('close', { m: F.addDays(F.monthStart(), -1).slice(0, 7) }), m = s.m, from = m + '-01', to = F.monthEnd(from), chk = F.checks(from, to);
      return F.head('Period close & lock', '', 'Work through the checklist, then lock the month so nobody can post into it by mistake.')
        + `<div class="pbar"><label>Month <input type="month" value="${m}" data-on="clM"></label><span class="muted">Books locked up to: <b>${F.setting('lockDate') ? F.fd(F.setting('lockDate')) : 'not locked'}</b></span></div>`
        + `<div class="card"><ul class="chk">${chk.map(c => `<li>${c.ok ? '✅' : c.warn ? '⚠️' : '❌'} <div style="flex:1"><b>${F.esc(c.t)}</b><br><small class="muted">${F.esc(c.d)}</small></div>${c.go ? `<a class="btn sm" href="#/${c.go}">Open</a>` : ''}</li>`).join('')}</ul></div>`
        + `<div class="pbar"><button class="btn p edit" data-act="lockTo" data-id="${to}">Lock books up to ${F.fd(to)}</button><button class="btn edit" data-act="lockTo" data-id="">Unlock all</button></div>`
        + `<div class="card"><h3>Year-end</h3><p class="muted sm">Moves the financial year's profit or loss into 3100 Retained earnings (income and expense accounts start the new year at zero), then locks the year. The P&L report of the year is not affected.</p><div class="pbar"><label>Financial year ending <input type="date" id="ye_d" value="${F.addDays(F.fyStart(), -1)}"></label><button class="btn edit" data-act="yearEnd">Close the year</button></div></div>`;
    }
  });
  F.on.clM = t => { F.st('close').m = t.value; F.render(); };
  F.act.lockTo = d => { if (!F.isOwner()) return F.toast('Only the owner can lock or unlock', 'err'); if (!F.ask(d ? 'Lock all entries up to ' + F.fd(d) + '?' : 'Remove the lock?')) return; F.run('lock', t => { t.put('sys_settings', Object.assign(F.clone(F.get('sys_settings', 'main') || { id: 'main' }), { lockDate: d })); t.audit('lock', 'sys_settings', d || 'unlock'); }, d ? 'Books locked' : 'Unlocked').then(() => F.render()); };
  F.act.yearEnd = () => {
    const end = F.val('ye_d'), fyStart = F.fyStart(end);
    if (F.rows('acc_journal').some(j => j.src && j.src.t === 'close' && j.src.no === end && !j.void)) return F.toast('That year is already closed', 'err');
    const tb = F.tb(fyStart, end), L = []; let net = 0;
    Object.values(tb).forEach(x => { const a = F.acct(x.a); if (!a || !['income', 'expense'].includes(a.type)) return; const d = x.dr - x.cr; if (!d) return; L.push(d > 0 ? { a: x.a, cr: d } : { a: x.a, dr: -d }); net += d; });
    if (!L.length) return F.toast('No income or expenses in that year');
    L.push(net > 0 ? { a: '3100', dr: net } : { a: '3100', cr: -net });
    if (!F.ask('Close ' + F.fd(fyStart) + ' – ' + F.fd(end) + '? ' + (net < 0 ? 'Profit ' : 'Loss ') + F.m(Math.abs(net)) + ' moves to Retained earnings and the year is locked.')) return;
    F.run('ye', t => { t.post({ date: end, narr: 'Year-end closing ' + F.fd(fyStart) + ' – ' + F.fd(end), src: { t: 'close', no: end }, lines: L }); t.put('sys_settings', Object.assign(F.clone(F.get('sys_settings', 'main') || { id: 'main' }), { lockDate: end })); t.audit('year-end', 'acc_journal', end); }, 'Year closed and locked').then(() => F.render());
  };
})(window.F);
