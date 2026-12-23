/* ============================================================================
   SETTINGS, CHART OF ACCOUNTS and LEDGER queries.
   Every control account demands its sub-ledger tag on every line, so a
   customer / supplier / employee / job ledger can NEVER drift from the control
   account:  1200, 1110, 1260, 2000, 2150, 2400 -> party   1250, 1255, 2200, 2210 -> employee
             1310 -> job
   ============================================================================ */
(F => {
  /* ---------------- settings ---------------- */
  const DEF = {
    company: '', address: '', phone: '', email: '', regNo: '', vatNo: '',
    fyMonth: 4, lockDate: '', openingDate: '',
    vatOn: false, vatRate: 18,
    epfEmp: 8, epfCo: 12, etf: 3, otMult: 1.5, workDays: 26, hoursDay: 8, epfOtBonus: false, noPayBasis: 'calendar', absorbDaily: true, absorbSalaries: true,
    packSize: 6, fgCats: ['Flat', 'PU', 'Sandal'], miscSubs: ['Thread', 'Glue & chemicals', 'Labels', 'Cartons & packing'],
    fullCost: true, defaultMarkup: 25, printFooter: 'Thank you for your business.',
    units: ['Pcs', 'Pair', 'Kg', 'g', 'Meter', 'Yard', 'Sheet', 'Roll', 'Litre', 'ml', 'Box', 'Pack', 'Set']
  };
  F.settings = () => Object.assign({}, DEF, F.get('sys_settings', 'main') || {});
  F.setting = k => F.settings()[k];
  F.locked = d => { const l = F.setting('lockDate'); return !!l && d <= l; };

  /* ---------------- chart of accounts ---------------- */
  /* [code, name, type, group, nature, kind, control] */
  const SEED = [
    ['1000', 'Cash in Hand', 'asset', 'Cash & bank', '', 'cash'],
    ['1010', 'Petty Cash', 'asset', 'Cash & bank', '', 'cash'],
    ['1100', 'Bank - Main Account', 'asset', 'Cash & bank', '', 'bank'],
    ['1110', 'Cheques in Hand (PDC received)', 'asset', 'Receivables', '', '', 'p'],
    ['1200', 'Trade Receivables (Customers)', 'asset', 'Receivables', '', '', 'p'],
    ['1250', 'Salary Advances to Staff', 'asset', 'Receivables', '', '', 'e'],
    ['1255', 'Staff Loans (interest free)', 'asset', 'Receivables', '', '', 'e'],
    ['1260', 'Advances to Suppliers', 'asset', 'Receivables', '', '', 'p'],
    ['1270', 'VAT Input (recoverable)', 'asset', 'Receivables'],
    ['1280', 'Prepayments & Deposits', 'asset', 'Receivables'],
    ['1300', 'Raw Material & Misc. Stock', 'asset', 'Inventories', '', '', 'stock'],
    ['1310', 'Work in Progress', 'asset', 'Inventories', '', '', 'j'],
    ['1320', 'Finished Goods Stock', 'asset', 'Inventories', '', '', 'stock'],
    ['1400', 'Machinery & Equipment', 'asset', 'Fixed assets'],
    ['1401', 'Land', 'asset', 'Fixed assets'],
    ['1402', 'Buildings', 'asset', 'Fixed assets'],
    ['1403', 'Moulds & Dies', 'asset', 'Fixed assets'],
    ['1404', 'Vehicles', 'asset', 'Fixed assets'],
    ['1405', 'Furniture & Fittings', 'asset', 'Fixed assets'],
    ['1406', 'Computers & Office Equipment', 'asset', 'Fixed assets'],
    ['1410', 'Accumulated Depreciation', 'asset', 'Fixed assets'],
    ['2000', 'Trade Payables (Suppliers)', 'liability', 'Current liabilities', '', '', 'p'],
    ['2050', 'Goods Received Not Billed', 'liability', 'Current liabilities'],
    ['2100', 'EPF / ETF Payable', 'liability', 'Current liabilities'],
    ['2150', 'Cheques Issued Not Presented (PDC)', 'liability', 'Current liabilities', '', '', 'p'],
    ['2200', 'Salaries & Wages Payable', 'liability', 'Current liabilities', '', '', 'e'],
    ['2205', 'Daily Wages Accrued (not in a pay run yet)', 'liability', 'Current liabilities'],
    ['2210', 'Accrued Piece-Rate Wages', 'liability', 'Current liabilities', '', '', 'e'],
    ['2300', 'Accrued Expenses', 'liability', 'Current liabilities'],
    ['2310', 'Fixed Costs Accrued Daily (cleared at month end)', 'liability', 'Current liabilities'],
    ['2400', 'Customer Advances', 'liability', 'Current liabilities', '', '', 'p'],
    ['2500', 'VAT Output Payable', 'liability', 'Current liabilities'],
    ['2600', 'Bank Loans', 'liability', 'Long-term liabilities'],
    ['3000', 'Owner Capital', 'equity', 'Equity'],
    ['3100', 'Retained Earnings', 'equity', 'Equity'],
    ['3200', 'Opening Balance Equity', 'equity', 'Equity'],
    ['3300', 'Owner Drawings', 'equity', 'Equity'],
    ['4000', 'Sales', 'income', 'Revenue'],
    ['4010', 'Sales Discounts', 'income', 'Revenue'],
    ['4020', 'Sales Returns', 'income', 'Revenue'],
    ['4100', 'Other Income', 'income', 'Other income'],
    ['4110', 'Interest Income', 'income', 'Other income'],
    ['4120', 'Scrap Sales', 'income', 'Other income'],
    ['4130', 'Discounts Received', 'income', 'Other income'],
    ['4140', 'Exchange Gain / (Loss)', 'income', 'Other income'],
    ['5000', 'Direct Materials (non-stock)', 'expense', 'Cost of production', 'dm'],
    ['5110', 'Piece-Rate Wages', 'expense', 'Cost of production', 'dl'],
    ['5120', 'Daily Wages - Production', 'expense', 'Cost of production', 'dl'],
    ['5130', 'Salaries - Production Staff', 'expense', 'Cost of production', 'dl'],
    ['5135', 'Salaries - Production (monthly staff)', 'expense', 'Cost of production', 'dl'],
    ['5140', 'EPF / ETF - Production', 'expense', 'Cost of production', 'dl'],
    ['5150', 'Overtime & Bonus - Production', 'expense', 'Cost of production', 'dl'],
    ['5160', 'Outside Work (stitching, printing…)', 'expense', 'Cost of production', 'dl'],
    ['5200', 'Factory Overheads - General', 'expense', 'Factory overheads', 'oh'],
    ['5210', 'Factory Electricity', 'expense', 'Factory overheads', 'oh'],
    ['5220', 'Factory Rent', 'expense', 'Factory overheads', 'oh'],
    ['5230', 'Machine Repairs & Maintenance', 'expense', 'Factory overheads', 'oh'],
    ['5240', 'Consumables (non-stock)', 'expense', 'Factory overheads', 'oh'],
    ['5250', 'Transport Inwards & Handling', 'expense', 'Factory overheads', 'oh'],
    ['5260', 'Depreciation - Factory', 'expense', 'Factory overheads', 'oh'],
    ['5270', 'Supervisors & Indirect Labour', 'expense', 'Factory overheads', 'oh'],
    ['5280', 'Water & Fuel', 'expense', 'Factory overheads', 'oh'],
    ['5285', 'Misc Consumables Variance (count differences)', 'expense', 'Factory overheads', 'oh'],
    ['5291', 'Production Costs Absorbed into WIP', 'expense', 'Cost of production', 'contra'],
    ['5300', 'Stock Loss / Wastage', 'expense', 'Cost of sales', 'loss'],
    ['5310', 'Purchase Price Variance', 'expense', 'Cost of sales', 'loss'],
    ['5390', 'Job Cost Adjustments (sold stock)', 'expense', 'Cost of sales', 'cogs'],
    ['5395', 'Cost Counted Late (kept separate)', 'expense', 'Cost of sales', 'cogs'],
    ['5400', 'Cost of Goods Sold', 'expense', 'Cost of sales', 'cogs'],
    ['6000', 'Salaries - Administration', 'expense', 'Administrative expenses', 'adm'],
    ['6005', 'EPF / ETF - Administration', 'expense', 'Administrative expenses', 'adm'],
    ['6010', 'Office Rent', 'expense', 'Administrative expenses', 'adm'],
    ['6020', 'Office Electricity & Water', 'expense', 'Administrative expenses', 'adm'],
    ['6030', 'Telephone & Internet', 'expense', 'Administrative expenses', 'adm'],
    ['6040', 'Stationery & Printing', 'expense', 'Administrative expenses', 'adm'],
    ['6050', 'Tea & Refreshments', 'expense', 'Administrative expenses', 'adm'],
    ['6060', 'Insurance', 'expense', 'Administrative expenses', 'adm'],
    ['6070', 'Professional Fees', 'expense', 'Administrative expenses', 'adm'],
    ['6080', 'Depreciation - Office & Vehicles', 'expense', 'Administrative expenses', 'adm'],
    ['6090', 'Security', 'expense', 'Administrative expenses', 'adm'],
    ['6100', 'Transport Outwards & Delivery', 'expense', 'Selling & distribution', 'sel'],
    ['6105', 'Salaries - Sales Staff', 'expense', 'Selling & distribution', 'sel'],
    ['6110', 'Marketing & Advertising', 'expense', 'Selling & distribution', 'sel'],
    ['6120', 'Sales Commission', 'expense', 'Selling & distribution', 'sel'],
    ['6130', 'Bad Debts', 'expense', 'Selling & distribution', 'sel'],
    ['6200', 'Bank Charges', 'expense', 'Finance costs', 'fin'],
    ['6210', 'Loan Interest', 'expense', 'Finance costs', 'fin'],
    ['6900', 'Miscellaneous Expenses', 'expense', 'Other expenses', 'oth'],
    ['6910', 'Loss / (Gain) on Asset Disposal', 'expense', 'Other expenses', 'oth'],
    ['6920', 'Cash Over / Short', 'expense', 'Other expenses', 'oth']
  ];
  F.NATURE = { dm: 'Direct material', dl: 'Direct labour', oh: 'Factory overhead', adm: 'Administration', sel: 'Selling', fin: 'Finance', oth: 'Other', contra: 'Absorbed (contra)', loss: 'Loss / variance', cogs: 'Cost of sales' };
  F.isProdNature = n => n === 'dm' || n === 'dl' || n === 'oh';
  F.seedAccounts = () => SEED.map(([code, name, type, grp, nature, kind, ctl]) => ({ id: code, code, name, type, grp, nature: nature || '', kind: kind || '', ctl: ctl || '', sys: true, active: true }));
  F.acct = code => F.get('acc_accounts', code);
  F.accts = f => F.rows('acc_accounts').filter(a => a.active !== false && (!f || f(a))).sort((a, b) => a.code.localeCompare(b.code));
  F.cashBank = () => F.accts(a => a.kind === 'cash' || a.kind === 'bank');
  F.accOpts = (f, sel, blank) => (blank ? `<option value="">${blank}</option>` : '') + F.accts(f).map(a => `<option value="${a.code}" ${a.code === sel ? 'selected' : ''}>${a.code} · ${F.esc(a.name)}</option>`).join('');
  F.debitNature = a => a && (a.type === 'asset' || a.type === 'expense');

  /* ---------------- ledger index (rebuilt when data changes) ---------------- */
  let LX = null, LXv = -1;
  F.lines = () => {
    if (LXv === F.dver() && LX) return LX;
    const out = [];
    F.rows('acc_journal').forEach(j => (j.lines || []).forEach((l, i) => out.push({ je: j, i, date: j.date, a: l.a, dr: l.dr || 0, cr: l.cr || 0, p: l.p || '', e: l.e || '', j: l.j || '', it: l.it || '', memo: l.memo || '', ja: l.ja || '' })));
    out.sort((x, y) => x.date.localeCompare(y.date) || (x.je.no || '').localeCompare(y.je.no || '') || x.i - y.i);
    LX = out; LXv = F.dver(); return out;
  };
  /* filter: {a, p, e, j, from, to, accs:[...]} */
  /* clean view: an entry and its exact cancellation (void reversal) inside the same list net to zero — hide both.
     Balances are unchanged; the pairs stay in the books and in the journal. */
  F.cleanLines = ls => { const ids = new Set(ls.map(l => l.je.id)), pair = new Set(); ls.forEach(l => { const s = l.je.src || {}; if (s.t === 'void' && s.id && ids.has(s.id)) { pair.add(l.je.id); pair.add(s.id); } }); return { lines: ls.filter(l => !pair.has(l.je.id)), hidden: ls.filter(l => pair.has(l.je.id)).length, pairs: pair.size / 2 }; };
  F.showVoid = () => { try { return localStorage.getItem('cordo_showvoid') === '1'; } catch (e) { return false; } };
  F.act.voidToggle = () => { try { localStorage.setItem('cordo_showvoid', F.showVoid() ? '0' : '1'); } catch (e) { } F.render(); };
  F.voidBar = c => c.hidden ? `<p class="muted sm" style="margin:4px 0">${F.showVoid() ? 'Showing' : 'Hiding'} ${c.pairs} cancelled entr${c.pairs === 1 ? 'y' : 'ies'} and ${c.pairs === 1 ? 'its' : 'their'} reversal${c.pairs === 1 ? '' : 's'} (re-posted opening balances, cancelled documents — they cancel each other, balances are the same) · <a href="#" data-act="voidToggle">${F.showVoid() ? 'hide them' : 'show them'}</a></p>` : '';
  F.ledger = f => F.lines().filter(l => (!f.a || l.a === f.a) && (!f.accs || f.accs.includes(l.a)) && (!f.p || l.p === f.p) && (!f.e || l.e === f.e) && (!f.j || l.j === f.j) && (!f.from || l.date >= f.from) && (!f.to || l.date <= f.to));
  /* balance in the account's natural direction (assets/expenses: Dr - Cr) */
  F.bal = (a, f) => { const ac = F.acct(a), r = F.ledger(Object.assign({}, f || {}, { a })); const d = F.sum(r, l => l.dr - l.cr); return !ac || F.debitNature(ac) ? d : -d; };
  F.drBal = f => F.sum(F.ledger(f), l => l.dr - l.cr);   // always Dr - Cr
  F.tb = (from, to) => {
    const m = {};
    F.lines().forEach(l => { if (to && l.date > to) return; const x = m[l.a] || (m[l.a] = { a: l.a, odr: 0, ocr: 0, dr: 0, cr: 0 }); if (from && l.date < from) { x.odr += l.dr; x.ocr += l.cr; } else { x.dr += l.dr; x.cr += l.cr; } });
    return m;
  };
  /* sub-ledger balances (Dr - Cr) */
  F.partyBal = (pid, to) => F.drBal({ p: pid, to, accs: ['1200', '1110', '1260', '2000', '2150', '2400'] });
  F.custBal = (pid, to) => F.drBal({ p: pid, to, accs: ['1200', '2400'] });             // + = customer owes us
  F.suppBal = (pid, to) => -F.drBal({ p: pid, to, accs: ['2000', '1260'] });            // + = we owe supplier
  F.advBal = eid => F.drBal({ e: eid, a: '1250' });
  F.loanBal = eid => F.drBal({ e: eid, a: '1255' });
  F.wipBal = (jid, to) => F.drBal({ j: jid, a: '1310', to });

  /* ---------------- document numbers ---------------- */
  F.peekNo = p => { const c = F.get('sys_counters', p); return p + '-' + String(((c && c.n) || 0) + 1).padStart(5, '0'); };

  /* ---------------- open items (invoice / bill allocation) ---------------- */
  /* paid amount of a document = sum of the allocations of live receipts / payments / returns / cheques */
  /* paid / settled per document — one pass over every allocation, rebuilt when data changes */
  let PX = null, PXv = -1;
  const paidIdx = () => { if (PX && PXv === F.dver()) return PX; const m = { inv: {}, bill: {} };
    ['sal_receipts', 'sal_returns'].forEach(c => F.live(c).forEach(r => (r.alloc || []).forEach(a => { m.inv[a.doc] = (m.inv[a.doc] || 0) + a.amt; })));
    ['pur_payments', 'pur_returns'].forEach(c => F.live(c).forEach(r => (r.alloc || []).forEach(a => { m.bill[a.doc] = (m.bill[a.doc] || 0) + a.amt; })));
    ['bnk_cheques', 'bnk_vouchers'].forEach(c => F.live(c).forEach(r => (r.alloc || []).forEach(a => { m.inv[a.doc] = (m.inv[a.doc] || 0) + a.amt; m.bill[a.doc] = (m.bill[a.doc] || 0) + a.amt; })));
    PX = m; PXv = F.dver(); return m; };
  F.docPaid = (kind, id) => (paidIdx()[kind === 'inv' ? 'inv' : 'bill'][id] || 0);
  /* due date of a document: its own due date, else date + the party's credit days */
  F.docDueDate = d => { if (d.dueDate) return d.dueDate; if (typeof d.due === 'string' && /^\d{4}-\d\d-\d\d$/.test(d.due) && !(d.opening && d.due === d.date)) return d.due; const p = F.party(d.party) || {}; return p.creditDays ? F.addDays(d.date, p.creditDays) : d.date; };
  F.openInvoices = pid => F.live('sal_invoices').filter(i => i.party === pid).map(i => Object.assign({}, i, { dueDate: F.docDueDate(i), due: i.total - F.docPaid('inv', i.id) })).filter(i => i.due > 0).sort((a, b) => a.date.localeCompare(b.date));
  F.openBills = pid => F.live('pur_bills').filter(i => i.party === pid).map(i => Object.assign({}, i, { dueDate: F.docDueDate(i), due: i.total - F.docPaid('bill', i.id) })).filter(i => i.due > 0).sort((a, b) => a.date.localeCompare(b.date));
  /* first-in-first-out allocation of an amount over open documents */
  F.fifo = (docs, amt) => { const out = []; docs.forEach(d => { if (amt <= 0) return; const x = Math.min(d.due, amt); if (x > 0) { out.push({ doc: d.id, no: d.no, amt: x }); amt -= x; } }); return out; };

  /* ---------------- parties / employees / jobs helpers ---------------- */
  F.party = id => F.get('mst_parties', id);
  F.emp = id => F.get('mst_employees', id);
  F.job = id => F.get('prd_jobs', id);
  F.item = id => F.get('mst_items', id);
  F.variant = id => F.get('mst_variants', id);
  F.pname = id => (F.party(id) || {}).name || '';
  F.ename = id => (F.emp(id) || {}).name || '';
  F.jno = id => (F.job(id) || {}).no || '';
})(window.F);
