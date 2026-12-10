/* ============================================================================
   FINDER — every search box shows the thing with its details
   Items / articles: picture, category › sub, colour, size run, stock, average
   cost, selling price, low-stock flag; side panel with stock of every colour,
   last purchase (rate, supplier, date), last sale, open jobs, BOM cost.
   Customers / suppliers: balance, overdue, cheques in hand, phone, town.
   Employees: pay category, rate, advance / loan, owed.  Jobs: articles,
   pairs released, days running, WIP.  Accounts: balance.
   The same rows appear in every picker and grid of the system, and in Ctrl+K.
   ============================================================================ */
(F => {
  const today = F.today, esc = F.esc;
  const thumb = r => r && ((r.pics && r.pics[0] && r.pics[0].thumb) || r.photo || '');
  const dot = c => c ? `<i class="cdot" style="background:${F.colorCss(c)}"></i>` : '';
  F.colorCss = c => { const m = { black: '#111', white: '#f5f5f5', brown: '#7b4a26', tan: '#c08a52', red: '#d22', blue: '#2a5bd7', navy: '#1b2a5a', green: '#2f9e44', yellow: '#f2c200', pink: '#f78fb3', grey: '#888', gray: '#888', beige: '#e3d3b0', maroon: '#7a1530', orange: '#f08c00', purple: '#7048e8', gold: '#c9a227', silver: '#bfc5cc', cream: '#f4ecd8', khaki: '#b5a36a' }; const k = String(c || '').toLowerCase().split(/[\s/-]/)[0]; return m[k] || '#bbb'; };
  let memo = {}; const cache = (k, f) => k in memo ? memo[k] : (memo[k] = f()); F.hooks.afterCommit.push(() => { memo = {}; });
  /* last purchase / sale per sku (from live documents) */
  const lastBuy = () => cache('lb', () => { const m = {}; F.live('pur_bills').concat(F.live('pur_grns')).forEach(b => (b.lines || []).forEach(l => { const k = F.key(l.item, l.variant); if (!m[k] || b.date > m[k].date) m[k] = { date: b.date, rate: l.rate || (l.value && l.qty ? Math.round(l.value / l.qty) : 0), party: b.party, no: b.no, qty: l.qty }; })); return m; });
  const lastSale = () => cache('ls', () => { const m = {}; F.live('sal_invoices').forEach(b => (b.lines || []).forEach(l => { const k = F.key(l.item, l.variant); if (!m[k] || b.date > m[k].date) m[k] = { date: b.date, rate: l.rate || (l.amount && l.qty ? Math.round(l.amount / l.qty) : 0), party: b.party, no: b.no, qty: l.qty }; })); return m; });
  const inJobs = () => cache('ij', () => { const m = {}; F.rows('prd_jobs').filter(j => j.status === 'open').forEach(j => j.lines.forEach(l => { const k = F.key(l.item, l.variant); (m[k] = m[k] || []).push({ no: j.no, packs: l.packs }); })); return m; });

  /* ---------- items / articles ---------- */
  F.skuItems = f => {
    const sm = F.stockMap();
    return F.skus(f).map(s => {
      const it = F.item(s.item) || {}, st = sm[F.key(s.item, s.variant)] || { qty: 0, value: 0 }, fg = it.cat === F.FG;
      const avg = st.qty > 0 && st.value > 0 ? Math.round(st.value / st.qty) : F.avgCost(s.item, s.variant), low = !fg && it.min && st.qty < it.min;
      const cat = fg ? 'FG · ' + (it.sub || 'Other') : it.cat === 'Miscellaneous' ? 'Misc · ' + (it.sub || 'General') : it.cat;
      return { v: s.item + '|' + s.variant, l: s.label, g: s.grp, k: s.barcode + ' ' + s.code + ' ' + (it.spec || ''), kind: 'sku', img: thumb(F.variant(s.variant)) || thumb(it), ic: fg ? '👟' : it.cat === 'Packing' ? '📦' : it.cat === 'Accessory' ? '🔩' : '🧱',
        tags: [[cat, 'c'], s.color ? [s.color, 'col'] : null, fg && it.sizeRun ? ['sizes ' + it.sizeRun, ''] : null, fg && it.pack ? [it.pack + ' prs/pack', ''] : null, low ? ['LOW', 'bad'] : null, st.qty < 0 ? ['NEGATIVE', 'bad'] : null],
        r: F.qf(st.qty) + ' ' + s.unit, r2: (fg && it.price ? 'sell ' + F.m(it.price) + ' · ' : '') + 'avg ' + F.m(avg), s: F.qf(st.qty) + ' ' + s.unit };
    });
  };
  F.cbDetail.sku = v => {
    const [i, va] = v.split('|'), it = F.item(i) || {}, vr = F.variant(va) || {}, st = F.stock(i, va), fg = it.cat === F.FG, k = F.key(i, va);
    const pic = thumb(vr) || thumb(it), lb = lastBuy()[k], ls = lastSale()[k], jobs = inJobs()[k] || [];
    const sibs = F.rows('mst_variants').filter(x => x.item === i && x.active !== false);
    const row = (a, b) => b == null || b === '' ? '' : `<tr><td>${a}</td><td class="r">${b}</td></tr>`;
    return `${pic ? `<img class="cbdimg" src="${esc(pic)}">` : `<div class="cbdimg ph">${fg ? '👟' : '🧱'}</div>`}<b>${esc(it.code || '')} ${esc(it.name || '')}</b><div class="muted sm">${esc(fg ? 'Finished good › ' + (it.sub || '') : it.cat + (it.sub ? ' › ' + it.sub : ''))}${vr.color ? ' · ' + dot(vr.color) + esc(vr.color) : ''}</div>
      <table class="cbdt">${row('In stock', `<b>${F.qf(st.qty)} ${esc(fg ? 'packs' : it.unit || '')}</b>` + (fg && it.pack ? ` <small>(${F.qf(st.qty * it.pack)} prs)</small>` : ''))}${row('Stock value', F.m(st.value))}${row('Average cost', F.m(F.avgCost(i, va)) + (fg ? ' /pack' : ''))}${fg && it.price ? row('Selling price', F.m(it.price) + ' /pack') : ''}${fg && it.price && F.avgCost(i, va) ? row('Margin', F.pct(it.price - F.avgCost(i, va), it.price)) : ''}${fg && (it.bom || []).length ? row('BOM material / pair', F.m(F.bomCostPair(it))) : ''}${!fg && it.min ? row('Re-order level', F.qf(it.min) + (st.qty < it.min ? ' <b class="bad">LOW</b>' : '')) : ''}
      ${lb ? row('Last purchase', `${F.m(lb.rate)} <small>${F.fd(lb.date)}</small><br><small>${esc(F.pname(lb.party))} · ${esc(lb.no || '')}</small>`) : ''}${ls ? row('Last sale', `${F.m(ls.rate)} <small>${F.fd(ls.date)}</small><br><small>${esc(F.pname(ls.party))}</small>`) : ''}${jobs.length ? row('In open jobs', jobs.map(j => esc(j.no) + ' ×' + j.packs).join(', ')) : ''}</table>
      ${sibs.length > 1 ? `<div class="cbds"><small class="muted">All colours</small>${sibs.map(x => { const q = F.stock(i, x.id).qty; return `<span class="${x.id === va ? 'on' : ''}">${dot(x.color)}${esc(x.color || x.sku)} <b>${F.qf(q)}</b></span>`; }).join('')}</div>` : ''}`;
  };

  /* ---------- customers / suppliers ---------- */
  F.partyItems = type => F.rows('mst_parties').filter(p => p.active !== false && (!type || p.type === type || p.type === 'both')).sort((a, b) => a.name.localeCompare(b.name)).map(p => {
    const cb = p.type !== 'supplier' ? F.custBal(p.id) : 0, sb = p.type !== 'customer' ? F.suppBal(p.id) : 0, town = String(p.address || '').split(',').pop().trim();
    const over = p.type !== 'supplier' && p.creditDays != null ? F.openInvoices(p.id).filter(x => x.dueDate < today()).length : 0;
    return { v: p.id, l: p.name, g: p.type === 'customer' ? 'Customers' : p.type === 'supplier' ? 'Suppliers' : 'Customer & supplier', k: (p.code || '') + ' ' + (p.phone || '') + ' ' + (p.address || '') + ' ' + (p.vatNo || ''), kind: 'party', img: thumb(p), ic: p.type === 'supplier' ? '🏭' : '🏪',
      tags: [[p.code || '', ''], town ? [town, ''] : null, p.phone ? [p.phone, ''] : null, over ? [over + ' overdue', 'bad'] : null, p.creditLimit && cb > p.creditLimit ? ['over limit', 'bad'] : null],
      r: cb ? F.m(Math.abs(cb)) + (cb > 0 ? ' Dr' : ' advance') : sb ? F.m(Math.abs(sb)) + (sb > 0 ? ' payable' : ' advance paid') : '0.00', r2: p.type === 'both' && cb && sb ? 'payable ' + F.m(sb) : (p.creditDays ? p.creditDays + ' days credit' : '') };
  });
  F.cbDetail.party = id => {
    const p = F.party(id) || {}, cust = p.type !== 'supplier', supp = p.type !== 'customer', inv = cust ? F.openInvoices(id) : [], bills = supp ? F.openBills(id) : [];
    const chq = F.rows('bnk_cheques').filter(c => c.party === id && F.chqOpen(c)), pic = thumb(p);
    const lastDoc = F.live(cust ? 'sal_invoices' : 'pur_bills').filter(d => d.party === id).sort((a, b) => b.date.localeCompare(a.date))[0];
    const row = (a, b) => b == null || b === '' ? '' : `<tr><td>${a}</td><td class="r">${b}</td></tr>`;
    return `${pic ? `<img class="cbdimg" src="${esc(pic)}">` : ''}<b>${esc(p.name)}</b><div class="muted sm">${esc(p.code || '')} · ${esc({ customer: 'Customer', supplier: 'Supplier', both: 'Customer & supplier' }[p.type] || '')}</div>
      <table class="cbdt">${row('Phone', esc(p.phone || ''))}${row('Address', esc(p.address || ''))}${cust ? row('Receivable', `<b>${F.m(F.custBal(id))}</b>`) : ''}${cust && inv.length ? row('Open invoices', inv.length + ' · oldest ' + F.fd(inv[0].date)) : ''}${cust && p.creditLimit ? row('Credit limit', F.m(p.creditLimit)) : ''}${p.creditDays ? row('Credit days', p.creditDays) : ''}${supp ? row('Payable', `<b>${F.m(F.suppBal(id))}</b>`) : ''}${supp && bills.length ? row('Open bills', bills.length + ' · oldest ' + F.fd(bills[0].date)) : ''}${chq.length ? row(chq[0].kind === 'issued' ? 'Our cheques pending' : 'Cheques in hand', chq.length + ' · ' + F.m(F.sum(chq, c => c.amount))) : ''}${lastDoc ? row('Last ' + (cust ? 'invoice' : 'bill'), esc(lastDoc.no) + ' · ' + F.fd(lastDoc.date) + ' · ' + F.m(lastDoc.total)) : ''}</table>`;
  };

  /* ---------- employees ---------- */
  F.empItems = () => F.rows('mst_employees').filter(p => p.active !== false).sort((a, b) => a.name.localeCompare(b.name)).map(e => {
    const adv = F.advBal(e.id) + F.loanBal(e.id), owed = -F.drBal({ e: e.id, a: '2200' });
    return { v: e.id, l: e.name, g: e.dept || '', k: (e.code || '') + ' ' + (e.nic || '') + ' ' + (e.phone || ''), kind: 'emp', img: thumb(e), ic: '👤',
      tags: [[(F.PAYSHORT || {})[e.payType] || e.payType, 'c'], e.piece && e.payType !== 'piece' && e.payType !== 'daily' ? ['+ piece', ''] : null, [e.code || '', ''], adv ? ['adv/loan ' + F.m(adv), 'w'] : null],
      r: e.payType === 'piece' ? 'piece' : F.m(e.rate || 0) + (e.payType === 'monthly' ? '/mo' : '/day'), r2: owed > 0 ? 'owed ' + F.m(owed) : '' };
  });
  F.cbDetail.emp = id => {
    const e = F.emp(id) || {}, pic = thumb(e), row = (a, b) => b == null || b === '' ? '' : `<tr><td>${a}</td><td class="r">${b}</td></tr>`;
    return `${pic ? `<img class="cbdimg" src="${esc(pic)}">` : ''}<b>${esc(e.name)}</b><div class="muted sm">${esc(e.code || '')} · ${esc(e.dept || '')} · ${esc((F.PAYT || {})[e.payType] || '')}</div>
      <table class="cbdt">${row('Rate', e.payType === 'piece' ? 'piece only' : F.m(e.rate || 0))}${e.allowance ? row('Allowance', F.m(e.allowance)) : ''}${row('Advance', F.m(F.advBal(id)))}${row('Staff loan', F.m(F.loanBal(id)))}${row('Owed (net pay)', F.m(-F.drBal({ e: id, a: '2200' })))}${row('Unpaid piece work', F.m(-F.drBal({ e: id, a: '2210' })))}${row('NIC', esc(e.nic || ''))}${row('Phone', esc(e.phone || ''))}${row('Bank', esc(e.bank || ''))}</table>`;
  };

  /* ---------- jobs ---------- */
  F.jobDays = j => { const end = j.completed || today(); return Math.max(1, Math.round((new Date(end + 'T00:00:00') - new Date(j.date + 'T00:00:00')) / 864e5) + 1); };
  F.jobItems = all => F.rows('prd_jobs').filter(j => all || j.status === 'open').sort((a, b) => String(b.no || '').localeCompare(String(a.no || ''))).map(j => {
    const rel = F.jobReleased(j.id), late = j.status === 'open' && j.due && j.due < today();
    return { v: j.id, l: j.no + (j.title ? ' — ' + j.title : ''), g: j.status === 'open' ? 'Open jobs' : j.status === 'completed' ? 'Completed jobs' : 'Cancelled jobs', k: j.lines.map(l => ((F.item(l.item) || {}).code || '') + ' ' + ((F.variant(l.variant) || {}).color || '')).join(' ') + ' ' + F.pname(j.party), kind: 'job', ic: '🧰',
      tags: [[j.lines.map(l => (F.item(l.item) || {}).code).filter((x, i, a) => a.indexOf(x) === i).join(', '), 'c'], j.party ? [F.pname(j.party), ''] : null, [F.jobDays(j) + ' days', ''], late ? ['LATE', 'bad'] : null],
      r: rel + ' / ' + (j.pairs || 0) + ' prs', r2: 'WIP ' + F.m(F.wipBal(j.id)), s: (j.pairs || 0) + ' pairs' };
  });
  F.cbDetail.job = id => {
    const j = F.job(id), c = F.jobCost(id), rel = F.jobReleased(id), row = (a, b) => `<tr><td>${a}</td><td class="r">${b}</td></tr>`;
    return `<b>${esc(j.no)} ${esc(j.title || '')}</b><div class="muted sm">${F.fd(j.date)} → ${j.completed ? F.fd(j.completed) : 'open'} · ${F.jobDays(j)} days${j.due ? ' · due ' + F.fd(j.due) : ''}</div>
      <table class="cbdt">${j.lines.map(l => row(esc((F.item(l.item) || {}).code || '') + ' ' + dot((F.variant(l.variant) || {}).color) + esc((F.variant(l.variant) || {}).color || ''), l.packs + ' packs')).join('')}${row('Pairs released', rel + ' / ' + j.pairs)}${row('Material', F.m(c.Material))}${row('Labour', F.m(c.Labour))}${row('Overhead', F.m(c.Overhead))}${row('Work in progress', '<b>' + F.m(c.wip) + '</b>')}${rel ? row('Cost / pair so far', F.m(Math.round(c.charged / Math.max(rel, j.pairs)))) : ''}</table>`;
  };

  /* ---------- accounts ---------- */
  F.accItems = f => F.accts(f).map(a => { const b = F.drBal({ a: a.code }); return { v: a.code, l: a.code + ' · ' + a.name, g: a.grp, kind: 'acc', tags: [[a.grp || '', 'c'], a.kind === 'bank' ? ['bank', ''] : a.kind === 'cash' ? ['cash', ''] : null], r: b ? F.m(Math.abs(b)) + (b > 0 ? ' Dr' : ' Cr') : '', k: a.nature || '' }; });
  F.cbDetail.acc = code => { const a = F.acct(code) || {}, b = F.drBal({ a: code }), m = F.today().slice(0, 7) + '-01', mv = F.ledger({ a: code, from: m }); return `<b>${esc(code)} ${esc(a.name)}</b><div class="muted sm">${esc(a.type || '')} · ${esc(a.grp || '')}</div><table class="cbdt"><tr><td>Balance</td><td class="r"><b>${F.m(Math.abs(b))} ${b >= 0 ? 'Dr' : 'Cr'}</b></td></tr><tr><td>This month Dr</td><td class="r">${F.m(F.sum(mv, l => l.dr))}</td></tr><tr><td>This month Cr</td><td class="r">${F.m(F.sum(mv, l => l.cr))}</td></tr><tr><td>Entries this month</td><td class="r">${mv.length}</td></tr></table>`; };

  /* ---------- Ctrl+K: rich results ---------- */
  const pal0 = F.act.palette;
  F.palRich = q => {
    const w = q.toLowerCase().split(/\s+/).filter(Boolean); if (!w.length) return '';
    const hit = x => w.every(t => (x.l + ' ' + (x.k || '') + ' ' + (x.tags || []).map(t => t && t[0]).join(' ')).toLowerCase().includes(t));
    const sec = (title, items, go) => { const h = items.filter(hit).slice(0, 6); return h.length ? `<div class="cbg">${title}</div>` + h.map(x => `<a href="#" data-act="palRich" data-id="${go}|${esc(x.v)}" class="pr">${cbRowHtml(x)}</a>`).join('') : ''; };
    return sec('Articles & items', F.skuItems(), 'sku') + sec('Customers & suppliers', F.partyItems(), 'party') + sec('Employees', F.empItems(), 'emp') + sec('Jobs', F.jobItems(true), 'job');
  };
  const cbRowHtml = x => `${x.img ? `<span class="cbi"><img src="${esc(x.img)}"></span>` : `<span class="cbi">${x.ic || ''}</span>`}<span class="cbt"><span class="cbn1">${esc(x.l)}</span><span class="cbtags">${(x.tags || []).filter(t => t && t[0]).map(t => `<em class="${t[1] || ''}">${esc(t[0])}</em>`).join('')}</span></span><span class="cbr"><b>${esc(x.r || '')}</b><small>${esc(x.r2 || '')}</small></span>`;
  F.act.palRich = v => { const [k, ...rest] = v.split('|'), id = rest.join('|'); F.close();
    if (k === 'sku') { location.hash = '#/stock'; setTimeout(() => F.act.stockCard(id), 80); }
    else if (k === 'party') location.hash = '#/ledgers?p=' + id;
    else if (k === 'emp') location.hash = '#/ledgers?e=' + id;
    else if (k === 'job') F.act.jobView(id); };
  document.addEventListener('input', e => { if (e.target.id !== 'pal_q' && e.target.id !== 'pal') return; setTimeout(() => { const box = F.$('pal_r'); if (!box || !e.target.value.trim()) return; const old = box.querySelector('.palrich'); if (old) old.remove(); const h = F.palRich(e.target.value); if (h) box.insertAdjacentHTML('afterbegin', `<div class="palrich">${h}</div>`); }, 30); });
})(window.F);
