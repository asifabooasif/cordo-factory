/* ============================================================================
   UNIQUE CODES & NUMBERS
   · F.maxUsedNo(prefix): highest number already used with that prefix in any
     record (code or document number) — the numbering never hands out a
     number that exists (fixes EMP-00001 given twice after importing the old
     system's employees).
   · F.dupCodes(): employees, customers/suppliers and items that share a code;
     documents of one kind that share a number.
   · Repair: employees and customers/suppliers with a repeated code get the
     next free code (the first one — the oldest — keeps it). Codes are only
     labels: every link (payroll, ledgers, invoices) uses the record id, so
     nothing else changes. Items with the same code are shown to rename by hand
     (the code is printed on labels and documents).
   · Shown in Books check, as a banner on Employees / Customers / Suppliers /
     Items, and repaired automatically after an import or restore.
   ============================================================================ */
(F => {
  const esc = F.esc;
  let cache = null, cv = null;
  const scan = () => { const v = F.dver ? F.dver() : Math.random(); if (cache && cv === v) return cache; const m = {}; Object.keys(F.COLS).forEach(c => F.rows(c).forEach(r => [r.code, r.no].forEach(x => { const k = /^([A-Z]+)-(\d+)$/.exec(String(x || '')); if (k) m[k[1]] = Math.max(m[k[1]] || 0, +k[2]); }))); cache = m; cv = v; return m; };
  F.maxUsedNo = p => scan()[p] || 0;

  const MASTERS = [['mst_employees', 'Employees', 'EMP', e => e.name], ['mst_parties', 'Customers & suppliers', 'P', p => p.name], ['mst_items', 'Items', null, i => i.name]];
  const DOCS = ['sal_quotes', 'sal_deliveries', 'sal_invoices', 'sal_receipts', 'sal_returns', 'pur_orders', 'pur_grns', 'pur_bills', 'pur_payments', 'pur_returns', 'bnk_vouchers', 'acc_journal', 'prd_jobs', 'prd_logs', 'prd_releases', 'pay_runs', 'inv_adjust'];
  const byOld = (a, b) => String(a.createdAt || '').localeCompare(String(b.createdAt || '')) || String(a.id).localeCompare(String(b.id));
  F.dupCodes = () => {
    const out = [];
    MASTERS.forEach(([col, label, pfx, nm]) => { if (!F.COLS[col]) return; const g = {}; F.rows(col).forEach(r => { const k = String(r.code || '').trim().toUpperCase(); if (k) (g[k] = g[k] || []).push(r); }); Object.entries(g).filter(([, rs]) => rs.length > 1).forEach(([k, rs]) => out.push({ col, label, pfx, code: rs[0].code, recs: rs.sort(byOld), names: rs.map(nm), fixable: !!pfx })); });
    DOCS.filter(c => F.COLS[c]).forEach(col => { const g = {}; F.rows(col).forEach(r => { if (r.no && !/^(OB|OPEN)/.test(r.no)) (g[r.no] = g[r.no] || []).push(r); }); Object.entries(g).filter(([, rs]) => rs.length > 1).forEach(([k, rs]) => out.push({ col, label: F.COLS[col], code: k, recs: rs, names: rs.map(r => F.fd(r.date || '')), fixable: false, doc: true })); });
    return out;
  };
  F.fixDupCodes = async (silent) => {
    const d = F.dupCodes().filter(x => x.fixable); if (!d.length) { if (!silent) F.toast('All codes are unique', 'ok'); return 0; }
    if (!(F.canEdit && F.canEdit())) { if (!silent) F.toast('Only an owner or accountant can fix codes', 'err'); return 0; }
    let n = 0;
    const ok = await F.run('codes', t => { d.forEach(x => x.recs.slice(1).forEach(r => { const nc = t.no(x.pfx); t.put(x.col, Object.assign(F.clone(r), { code: nc, oldCode: r.code })); t.audit('update', x.col, nc, 'code ' + r.code + ' was used twice → ' + nc + ' (' + (r.name || '') + ')'); n++; })); }, 'Codes fixed');
    if (ok) { if (!silent) F.toast(n + ' record' + (n === 1 ? '' : 's') + ' got a new code', 'ok'); F.render(); }
    return ok ? n : 0;
  };
  F.act.fixDupCodes = () => F.fixDupCodes(false);
  const banner = cols => { const d = F.dupCodes().filter(x => cols.includes(x.col)); if (!d.length) return ''; return `<div class="note w">⚠ <b>The same code is used more than once:</b> ${d.map(x => `<b>${esc(x.code)}</b> — ${x.names.map(esc).join(', ')}`).join(' · ')}${d.some(x => x.fixable) ? ` <button class="btn sm p edit" data-act="fixDupCodes">Give new codes</button> <small class="muted">The first one keeps its code; the others get the next free code. Nothing else changes.</small>` : ' <small>Rename the item code by hand (Items → Edit) — it is printed on labels.</small>'}</div>`; };
  [['employees', ['mst_employees']], ['customers', ['mst_parties']], ['suppliers', ['mst_parties']], ['items', ['mst_items']]].forEach(([r, cols]) => { const R = F.routes[r]; if (!R) return; const base = R.render; R.render = function () { const h = base.apply(this, arguments), b = banner(cols); if (!b) return h; const i = h.indexOf('</div></div>'); return i > 0 ? h.slice(0, i + 12) + b + h.slice(i + 12) : b + h; }; });
  (F.extraChecks = F.extraChecks || []).push(out => { const d = F.dupCodes(); out.push({ t: 'Codes and document numbers are unique', ok: !d.length, warn: true, d: d.length ? d.map(x => x.label + ' ' + x.code + ' × ' + x.recs.length + (x.fixable ? '' : ' (rename by hand)')).join(' · ') + (d.some(x => x.fixable) ? ' — Employees or Customers screen → Give new codes' : '') : 'No code or number is used twice' }); });

  /* after the books open, an import or a restore: repair repeated employee / party codes automatically */
  const auto = () => setTimeout(() => { if (F.fid && F.canEdit && F.canEdit() && F.dupCodes().some(x => x.fixable)) F.fixDupCodes(true).then(n => { if (n) F.toast(n + ' repeated code' + (n === 1 ? '' : 's') + ' (employee / customer / supplier) renumbered — see Audit trail', 'ok'); }); }, 2500);
  const wrap = k => { const f = F[k]; if (typeof f !== 'function') return; F[k] = async function () { const r = await f.apply(this, arguments); auto(); return r; }; };
  wrap('openFactory'); wrap('importOld');
  F.autoFixCodes = auto;
})(window.F);
