/* ============================================================================
   FIXED ASSETS — register, depreciation, disposal, schedule
   Categories (each with its own asset account, method, life and expense):
     Land (no depreciation) · Buildings · Machinery & equipment · Moulds & dies
     · Vehicles · Computers & office equipment · Furniture & fittings
   · Buy for cash / bank, on credit, or take over an existing asset (opening).
   · Assets bought through a supplier bill / voucher / journal are found
     automatically ("not in the register") and added with one click — nothing
     is posted twice.
   · Depreciation: straight line or reducing balance, monthly; one press posts
     every month that is still missing up to the chosen month (one entry per
     month, dated month-end). Factory assets → 5260 (part of production cost),
     office / vehicles → 6080. Stops at salvage value.
   · Asset card: details, location, serial no, pictures, every depreciation,
     future schedule year by year.
   · Disposal / scrapping: depreciation must be up to date; gain or loss to 6910.
   · Report: Fixed asset schedule (cost and depreciation b/f, additions,
     disposals, charge, c/f, NBV) — ties to the ledger (Books Check).
   ============================================================================ */
(F => {
  const esc = F.esc, today = F.today;
  F.FA_CATS = {
    machinery: { n: 'Machinery & equipment', acc: '1400', m: 'sl', l: 10, dep: '5260' },
    moulds: { n: 'Moulds & dies', acc: '1403', m: 'sl', l: 3, dep: '5260' },
    building: { n: 'Buildings', acc: '1402', m: 'sl', l: 20, dep: '5260' },
    land: { n: 'Land', acc: '1401', m: 'none', l: 0, dep: '' },
    vehicle: { n: 'Vehicles', acc: '1404', m: 'wdv', l: 20, dep: '6080' },
    computer: { n: 'Computers & office equipment', acc: '1406', m: 'sl', l: 3, dep: '6080' },
    furniture: { n: 'Furniture & fittings', acc: '1405', m: 'sl', l: 5, dep: '6080' }
  };
  const catOf = a => a.cat || Object.keys(F.FA_CATS).find(k => F.FA_CATS[k].acc === a.acc) || 'machinery';
  const faAccs = () => F.accts(a => a.grp === 'Fixed assets' && a.code !== '1410').map(a => a.code);
  const live = a => (a.depr || []).filter(d => !d.void);
  F.faNbv = (a, upto) => a.cost - (a.openDep || 0) - F.sum(live(a).filter(d => !upto || d.m <= upto), d => d.amount);
  F.faMonthly = (a, nbv) => a.method === 'none' ? 0 : a.method === 'wdv' ? Math.round((nbv == null ? F.faNbv(a) : nbv) * (a.rate || 0) / 100 / 12) : Math.round((a.cost - (a.salvage || 0)) / Math.max(1, (a.life || 1) * 12));
  const isOpening = a => { const je = F.get('acc_journal', a.je); return a.opening || (je && je.src && je.src.t === 'opening'); };
  const startMonth = a => { let m = a.date.slice(0, 7); if (isOpening(a) && F.setting('openingDate')) { const o = F.setting('openingDate').slice(0, 7); if (o > m) m = o; } return m; };
  const nextM = m => { const [y, mo] = m.split('-').map(Number); return mo === 12 ? (y + 1) + '-01' : y + '-' + String(mo + 1).padStart(2, '0'); };
  /* months still to post for an asset up to month m */
  const missing = (a, m) => { if (a.status !== 'active' || a.method === 'none') return []; const out = [], done = new Set(live(a).map(d => d.m)); for (let x = startMonth(a); x <= m; x = nextM(x)) if (!done.has(x)) out.push(x); return out; };

  F.route('assets', {
    title: 'Fixed Assets', render() {
      const s = F.st('assets', { m: F.addDays(F.monthStart(), -1).slice(0, 7), f: 'active' }), all = F.rows('acc_assets').sort((a, b) => a.no.localeCompare(b.no)), list = all.filter(a => !s.f || a.status === s.f);
      const accs = faAccs(), cost = F.sum(accs, c => F.bal(c)), ad = -F.bal('1410'), due = all.filter(a => missing(a, s.m).length), un = unregistered();
      const byCat = F.by(all.filter(a => a.status === 'active'), catOf);
      return F.head('Fixed assets', `<button class="btn p edit" data-act="faNew">+ Asset</button>`, 'Everything the factory owns for more than a year: machines, moulds, building, vehicles, computers, furniture. Depreciation spreads their cost over their life.')
        + `<div class="kpis">${F.kpi('Cost', F.rs(cost), all.filter(a => a.status === 'active').length + ' assets')}${F.kpi('Accumulated depreciation', F.rs(ad))}${F.kpi('Net book value', F.rs(cost - ad))}${F.kpi('Depreciation per month', F.rs(F.sum(all.filter(a => a.status === 'active'), a => F.faNbv(a) > (a.salvage || 0) ? F.faMonthly(a) : 0)))}${F.kpi('Depreciation not posted', due.length ? due.length + ' assets' : 'up to date', due.length ? F.sum(due, a => missing(a, s.m).length) + ' asset-months to ' + s.m : s.m, due.length ? 'warn' : 'ok')}</div>`
        + (un.length ? `<div class="jpb bad"><b>${un.length} asset purchase${un.length > 1 ? 's' : ''} posted outside the register</b> (supplier bill, voucher or journal on a fixed-asset account). Add ${un.length > 1 ? 'them' : 'it'} so depreciation is charged: ${un.map(u => `<button class="btn sm edit" data-act="faFromJe" data-id="${u.je.id}|${u.i}">${esc(u.je.no)} · ${esc((F.acct(u.a) || {}).name || u.a)} · ${F.m(u.dr)}</button>`).join(' ')}</div>` : '')
        + `<div class="pbar"><label>Post depreciation up to <input type="month" value="${s.m}" data-on="faM"></label><button class="btn p edit" data-act="faDep">Post depreciation</button><span style="flex:1"></span>${[['active', 'In use'], ['disposed', 'Disposed'], ['', 'All']].map(([v, l]) => `<button class="btn sm ${s.f === v ? 'p' : ''}" data-act="faF" data-id="${v}">${l}</button>`).join('')}</div>`
        + `<div class="facats">${Object.entries(F.FA_CATS).filter(([k]) => byCat[k]).map(([k, c]) => `<div><b>${esc(c.n)}</b><span>${byCat[k].length} · NBV ${F.m(F.sum(byCat[k], a => F.faNbv(a)))}</span></div>`).join('')}</div>`
        + F.table([['No', a => `<a href="#" data-act="faView" data-id="${a.id}"><b>${a.no}</b></a>`], ['Asset', a => `${a.pics && a.pics[0] ? `<img class="lthumb" src="${esc(a.pics[0].thumb)}">` : ''}<b>${esc(a.name)}</b><br><small class="muted">${esc(F.FA_CATS[catOf(a)].n)}${a.loc ? ' · ' + esc(a.loc) : ''}</small>`], ['Bought', a => F.fd(a.date)], ['Cost', a => F.m(a.cost), 'r', r => F.m(F.sum(r, a => a.cost))], ['Method', a => a.method === 'none' ? 'not depreciated' : a.method === 'wdv' ? a.rate + '% reducing' : a.life + ' yrs straight'], ['Per month', a => a.status === 'active' && F.faNbv(a) > (a.salvage || 0) ? F.m(F.faMonthly(a)) : '', 'r'], ['Depreciated', a => F.m(a.cost - F.faNbv(a)), 'r', r => F.m(F.sum(r, a => a.cost - F.faNbv(a)))], ['Book value', a => `<b>${F.m(F.faNbv(a))}</b>`, 'r', r => F.m(F.sum(r, a => F.faNbv(a)))], ['Posted to', a => (live(a).slice(-1)[0] || {}).m || (a.method === 'none' ? '—' : 'not yet')], ['Status', a => F.stBadge(a.status)], ['', a => `<button class="btn sm" data-act="faView" data-id="${a.id}">Open</button>`]], list, { empty: 'No fixed assets yet. Press + Asset.' });
    }
  });
  F.on.faM = t => { F.st('assets').m = t.value; F.render(); };
  F.act.faF = v => { F.st('assets').f = v; F.render(); };

  /* ---------- new asset ---------- */
  const form = (pre, fromJe) => { const c = F.FA_CATS[pre.cat || 'machinery'];
    return `<div class="row3">${F.fld('Asset name *', F.inp('fa_n', pre.name || '', { ph: 'Cutting press 25T' }))}${F.fld('Category', F.sel('fa_cat', Object.entries(F.FA_CATS).map(([k, v]) => [k, v.n]), pre.cat || 'machinery', { on: 'faCat' }))}${F.fld('Date bought', F.inp('fa_d', pre.date || today(), { type: 'date' }))}</div>
    <div class="row3">${F.fld('Asset account', `<select id="fa_acc">${F.accOpts(a => a.grp === 'Fixed assets' && a.code !== '1410', pre.acc || c.acc)}</select>`)}${F.fld('Cost (Rs) *', F.inp('fa_c', pre.cost ? F.dc(pre.cost) : '', { type: 'number', ro: !!fromJe }))}${F.fld('Salvage value at the end (Rs)', F.inp('fa_s', '', { type: 'number' }))}</div>
    <div class="row3">${F.fld('Depreciation method', F.sel('fa_m', [['sl', 'Straight line (same every month)'], ['wdv', 'Reducing balance (% of book value)'], ['none', 'No depreciation (land)']], c.m, { on: 'faHint' }))}${F.fld('<span id="fa_ll">' + (c.m === 'wdv' ? 'Rate % per year' : 'Life (years)') + '</span>', F.inp('fa_l', String(c.l), { type: 'number', on: 'faHint' }))}${F.fld('Depreciation expense', `<select id="fa_dep">${F.accOpts(a => ['5260', '6080'].includes(a.code), c.dep || '5260')}</select>`)}</div>
    <div class="row3">${F.fld('Location', F.inp('fa_loc', '', { ph: 'Cutting section' }))}${F.fld('Serial / model no', F.inp('fa_ser', ''))}${F.fld('Warranty until', F.inp('fa_w', '', { type: 'date' }))}</div>
    ${fromJe ? '' : `<div class="row3">${F.fld('How was it paid?', F.sel('fa_pay', [['bank', 'Cash / bank now'], ['credit', 'On credit (supplier)'], ['opening', 'Existing asset (opening balance)']], 'bank', { on: 'faPay' }))}<div id="fa_pw">${F.fld('Paid from', `<select id="fa_pa">${F.accOpts(a => a.kind === 'cash' || a.kind === 'bank')}</select>`)}</div><div id="fa_sw" hidden>${F.fld('Supplier', F.combo('fa_sup', F.partyItems('supplier'), ''))}</div><div id="fa_ow" hidden>${F.fld('Depreciation already charged before the opening date (Rs)', F.inp('fa_od', '', { type: 'number' }))}</div></div>`}
    <div id="fa_hint" class="note sm"></div>`; };
  F.act.faNew = () => { F.modal('New fixed asset', form({}), `<button class="btn" data-act="close">Cancel</button><button class="btn p" data-act="faSave">Save</button>`, 'lg'); F.on.faHint(); };
  F.on.faCat = t => { const c = F.FA_CATS[t.value]; F.$('fa_acc').value = c.acc; F.$('fa_m').value = c.m; F.$('fa_l').value = c.l; if (c.dep) F.$('fa_dep').value = c.dep; F.on.faHint(); };
  F.on.faPay = t => { F.$('fa_pw').hidden = t.value !== 'bank'; F.$('fa_sw').hidden = t.value !== 'credit'; F.$('fa_ow').hidden = t.value !== 'opening'; };
  F.on.faHint = () => { const m = F.val('fa_m'), l = parseFloat(F.val('fa_l')) || 0, c = F.c(F.val('fa_c')), sv = F.c(F.val('fa_s')); if (F.$('fa_ll')) F.$('fa_ll').textContent = m === 'wdv' ? 'Rate % per year' : 'Life (years)'; const h = F.$('fa_hint'); if (!h) return;
    h.innerHTML = m === 'none' ? 'Land is not depreciated — it stays at cost.' : !c ? 'Enter the cost to see the monthly depreciation.' : m === 'sl' ? `Straight line: (${F.m(c)} − salvage ${F.m(sv)}) ÷ ${l} years ÷ 12 = <b>Rs ${F.m(Math.round((c - sv) / Math.max(1, l * 12)))} every month</b> for ${l * 12} months. Goes to ${(F.acct(F.val('fa_dep')) || {}).name || ''}.` : `Reducing balance ${l}% a year: first month <b>Rs ${F.m(Math.round(c * l / 100 / 12))}</b>, then a little less each month (always ${l}% a year of the book value left).`; };
  const readForm = () => { const name = F.val('fa_n'), cost = F.c(F.val('fa_c')), m = F.val('fa_m'), lv = parseFloat(F.val('fa_l')) || 0; if (!name || !(cost > 0)) throw new Error('Name and cost are required'); if (m === 'sl' && !(lv > 0)) throw new Error('Enter the life in years'); if (m === 'wdv' && !(lv > 0 && lv < 100)) throw new Error('Enter the rate % (1–99)'); const sv = F.c(F.val('fa_s')); if (sv >= cost) throw new Error('Salvage must be less than cost');
    return { name, cat: F.val('fa_cat'), acc: F.val('fa_acc'), date: F.val('fa_d'), cost, method: m, life: m === 'sl' ? lv : 0, rate: m === 'wdv' ? lv : 0, salvage: sv, depAcc: m === 'none' ? '' : F.val('fa_dep'), loc: F.val('fa_loc'), serial: F.val('fa_ser'), warranty: F.val('fa_w'), depr: [], status: 'active' }; };
  F.act.faSave = () => F.run('fa', t => {
    const a = readForm(), pay = F.val('fa_pay'), od = pay === 'opening' ? F.c(F.val('fa_od')) : 0, date = pay === 'opening' ? (F.setting('openingDate') || a.date) : a.date;
    if (od >= a.cost) throw new Error('Depreciation already charged must be less than cost');
    const id = F.uid(), no = t.no('FA'), L = [{ a: a.acc, dr: a.cost }];
    if (pay === 'bank') L.push({ a: F.val('fa_pa'), cr: a.cost }); else if (pay === 'credit') { if (!F.val('fa_sup')) throw new Error('Choose the supplier'); L.push({ a: '2000', cr: a.cost, p: F.val('fa_sup') }); } else { if (od) L.push({ a: '1410', cr: od }); L.push({ a: '3200', cr: a.cost - od }); }
    const je = t.post({ date, narr: 'Fixed asset ' + no + ' — ' + a.name, src: pay === 'opening' ? { t: 'opening', id, no } : { t: 'asset', id, no }, lines: L });
    t.put('acc_assets', Object.assign(a, { id, no, openDep: od, opening: pay === 'opening', je: je.id, party: pay === 'credit' ? F.val('fa_sup') : '' }));
    t.audit('create', 'acc_assets', no, a.name + ' ' + F.m(a.cost));
  }, 'Asset saved').then(ok => { if (ok) { F.close(); F.render(); } });

  /* purchases posted outside the register */
  const unregistered = () => { const used = new Set(); F.rows('acc_assets').forEach(a => { used.add(a.je); if (a.disposal) used.add(a.disposal.je); }); const accs = faAccs(), out = []; F.rows('acc_journal').filter(j => !j.void && !used.has(j.id) && !(F.get('sys_settings', 'faIgnore') || { ids: [] }).ids.includes(j.id)).forEach(j => (j.lines || []).forEach((l, i) => { if (accs.includes(l.a) && (l.dr || 0) > 0) out.push({ je: j, i, a: l.a, dr: l.dr }); })); return out; };
  F.faUnregistered = unregistered;
  F.act.faFromJe = v => { const [jid, i] = v.split('|'), je = F.get('acc_journal', jid), l = je.lines[+i], cat = Object.keys(F.FA_CATS).find(k => F.FA_CATS[k].acc === l.a) || 'machinery';
    F.modal('Add to the asset register', `<p class="note">From ${esc(je.no)} · ${F.fd(je.date)} · ${esc(je.narr)} — <b>Rs ${F.m(l.dr)}</b>. Nothing new is posted; the asset is only added to the register so it gets depreciated.</p>` + form({ name: (l.memo || je.narr || '').replace(/^.*?—\s*/, ''), cat, acc: l.a, date: je.date, cost: l.dr }, true), `<button class="btn d" data-act="faIgnore" data-id="${jid}">Not an asset purchase — ignore</button><button class="btn" data-act="close">Cancel</button><button class="btn p" data-act="faFromJeGo" data-id="${v}">Add to register</button>`, 'lg'); F.$('fa_acc').disabled = true; F.on.faHint(); };
  F.act.faFromJeGo = v => F.run('faj', t => { const [jid, i] = v.split('|'), je = F.get('acc_journal', jid), l = je.lines[+i], a = readForm(); a.acc = l.a; a.cost = l.dr; const id = F.uid(), no = t.no('FA'); t.put('acc_assets', Object.assign(a, { id, no, openDep: 0, je: jid, fromJe: true })); t.audit('create', 'acc_assets', no, 'from ' + je.no); }, 'Added to the register').then(ok => { if (ok) { F.close(); F.render(); } });
  F.act.faIgnore = jid => F.run('fai', t => { const s = F.clone(F.get('sys_settings', 'faIgnore') || { id: 'faIgnore', ids: [] }); s.ids = s.ids.concat(jid); t.put('sys_settings', s); }, 'Ignored').then(() => { F.close(); F.render(); });

  /* ---------- depreciation: every missing month up to the chosen month ---------- */
  F.act.faDep = () => {
    const m = F.st('assets').m, assets = F.rows('acc_assets').filter(a => missing(a, m).length);
    if (!assets.length) return F.toast('Depreciation is already posted up to ' + m);
    F.run('dep', t => {
      const work = assets.map(a => ({ a: F.clone(a), months: missing(a, m) })), months = [...new Set(work.flatMap(w => w.months))].sort(); let tot = 0, n = 0;
      months.forEach(mm => { const L = [], upd = []; work.forEach(w => { if (!w.months.includes(mm)) return; const nb = F.faNbv(w.a), share = isOpening(w.a) && F.firstMonthShare && mm === startMonth(w.a) ? F.firstMonthShare(mm) : 1, amt = Math.min(Math.round(F.faMonthly(w.a, nb) * share), Math.max(0, nb - (w.a.salvage || 0))); w.a.depr = (w.a.depr || []).concat([{ m: mm, amount: amt, je: '' }]); if (amt > 0) { L.push({ a: w.a.depAcc || '5260', dr: amt, memo: w.a.name }, { a: '1410', cr: amt, memo: w.a.no }); upd.push(w); } });
        if (!L.length) return; const je = t.post({ date: F.monthEnd(mm + '-01'), narr: 'Depreciation ' + mm + ' — ' + upd.length + ' assets', src: { t: 'depr', no: mm }, lines: L }); upd.forEach(w => { w.a.depr[w.a.depr.length - 1].je = je.id; }); tot += F.sum(L, l => l.dr || 0); n++; });
      work.forEach(w => { w.a.depr = w.a.depr.filter(d => d.amount > 0 || d.je); t.put('acc_assets', w.a); });
      if (!n) throw new Error('Nothing to depreciate (assets are at their salvage value)');
      t.note(`<h3>Depreciation</h3><p>${n} month${n > 1 ? 's' : ''} (${months[0]}${months.length > 1 ? ' – ' + months[months.length - 1] : ''}) · ${assets.length} assets · total <b>${F.rs(tot)}</b>. Factory assets go to production cost (5260), office and vehicles to administration (6080).</p>`);
    }, 'Depreciation posted').then(() => F.render());
  };

  /* ---------- asset card ---------- */
  F.act.faView = id => { const a = F.get('acc_assets', id), c = F.FA_CATS[catOf(a)], ds = live(a);
    const proj = []; if (a.status === 'active' && a.method !== 'none') { let nb = F.faNbv(a), m = ds.length ? nextM(ds[ds.length - 1].m) : startMonth(a), y = {}, guard = 0; while (nb > (a.salvage || 0) + 1 && guard++ < 600) { const amt = Math.min(F.faMonthly(a, nb), nb - (a.salvage || 0)); if (amt <= 0) break; nb -= amt; const yy = m.slice(0, 4); y[yy] = y[yy] || { dep: 0, nbv: 0 }; y[yy].dep += amt; y[yy].nbv = nb; m = nextM(m); } Object.entries(y).forEach(([k, v]) => proj.push([k, v.dep, v.nbv])); }
    F.modal(a.no + ' — ' + a.name, `<div class="kpis">${F.kpi('Cost', F.rs(a.cost))}${F.kpi('Depreciated', F.rs(a.cost - F.faNbv(a)))}${F.kpi('Book value', F.rs(F.faNbv(a)))}${F.kpi('Per month now', a.status === 'active' ? F.rs(F.faMonthly(a)) : '—')}</div>
      <div class="cols"><table class="cbdt"><tr><td>Category</td><td>${esc(c.n)}</td></tr><tr><td>Account</td><td>${esc(a.acc + ' ' + ((F.acct(a.acc) || {}).name || ''))}</td></tr><tr><td>Bought</td><td>${F.fd(a.date)}${a.party ? ' from ' + esc(F.pname(a.party)) : ''}${a.fromJe ? ' (from ' + esc((F.get('acc_journal', a.je) || {}).no || '') + ')' : ''}</td></tr><tr><td>Method</td><td>${a.method === 'none' ? 'Not depreciated' : a.method === 'wdv' ? a.rate + '% reducing balance' : a.life + ' years straight line'}${a.salvage ? ', salvage ' + F.m(a.salvage) : ''}</td></tr><tr><td>Expense</td><td>${esc(a.depAcc ? a.depAcc + ' ' + ((F.acct(a.depAcc) || {}).name || '') : '—')}</td></tr>${a.openDep ? `<tr><td>Depreciation before opening</td><td>${F.m(a.openDep)}</td></tr>` : ''}<tr><td>Location</td><td>${esc(a.loc || '—')}</td></tr><tr><td>Serial / model</td><td>${esc(a.serial || '—')}</td></tr><tr><td>Warranty until</td><td>${a.warranty ? F.fd(a.warranty) + (a.warranty < today() ? ' <span class="bd r">expired</span>' : '') : '—'}</td></tr>${a.disposal ? `<tr><td>Disposed</td><td>${F.fd(a.disposal.date)} for ${F.m(a.disposal.proceeds)} (${a.disposal.gain >= 0 ? 'gain' : 'loss'} ${F.m(Math.abs(a.disposal.gain || 0))})</td></tr>` : ''}</table>
      <div>${proj.length ? '<h3>Future depreciation</h3>' + F.table([['Year', r => r[0]], ['Depreciation', r => F.m(r[1]), 'r'], ['Book value at year end', r => F.m(r[2]), 'r']], proj, { filter: false }) : ''}</div></div>
      <h3>Depreciation posted</h3>${F.table([['Month', d => d.m], ['Amount', d => F.m(d.amount), 'r', r => F.m(F.sum(r, d => d.amount))], ['Entry', d => esc((F.get('acc_journal', d.je) || {}).no || '')]], ds, { filter: false, empty: 'None yet.' })}
      <div class="card" style="margin-top:12px"><h3>Pictures & documents</h3>${F.picBox ? F.picBox('acc_assets', id, 'Machine photos, invoice, warranty card.') : ''}</div>`,
      `${a.status === 'active' ? `<button class="btn d edit" data-act="faDisp" data-id="${id}">Sell / scrap</button><button class="btn edit" data-act="faEditD" data-id="${id}">Edit details</button>` : ''}<button class="btn" data-act="close">Close</button>`, 'xl'); };
  F.act.faEditD = id => { const a = F.get('acc_assets', id); F.modal('Edit ' + a.no, `${F.fld('Name', F.inp('fe_n', a.name))}<div class="row3">${F.fld('Location', F.inp('fe_l', a.loc || ''))}${F.fld('Serial / model', F.inp('fe_s', a.serial || ''))}${F.fld('Warranty until', F.inp('fe_w', a.warranty || '', { type: 'date' }))}</div><p class="muted sm">Cost and depreciation settings can't be changed after posting. If they are wrong, sell / scrap at book value and add it again.</p>`, `<button class="btn" data-act="close">Cancel</button><button class="btn p" data-act="faEditGo" data-id="${id}">Save</button>`); };
  F.act.faEditGo = id => F.run('fae', t => { const a = F.clone(F.get('acc_assets', id)); if (!F.val('fe_n')) throw new Error('Name required'); Object.assign(a, { name: F.val('fe_n'), loc: F.val('fe_l'), serial: F.val('fe_s'), warranty: F.val('fe_w') }); t.put('acc_assets', a); }, 'Saved').then(ok => { if (ok) F.act.faView(id); });

  /* ---------- disposal ---------- */
  F.act.faDisp = id => { const a = F.get('acc_assets', id), d = today(), prev = F.addDays(F.monthStart(d), -1).slice(0, 7), miss = missing(a, prev);
    F.modal('Sell or scrap ' + a.name, `${miss.length ? `<div class="jpb bad">Depreciation is not posted for ${miss.join(', ')}. Post it first (Fixed assets → Post depreciation up to ${prev}) so the gain or loss is right.</div>` : ''}<p>Cost ${F.rs(a.cost)} · depreciated ${F.rs(a.cost - F.faNbv(a))} · <b>book value ${F.rs(F.faNbv(a))}</b></p><div class="row3">${F.fld('Date', F.inp('fd_d', d, { type: 'date' }))}${F.fld('Sold for (Rs, 0 if scrapped)', F.inp('fd_p', '', { type: 'number', on: 'fdP' }))}${F.fld('Money received into', `<select id="fd_acc">${F.accOpts(x => x.kind === 'cash' || x.kind === 'bank')}</select>`)}</div><div id="fd_h" class="note sm"></div>`, `<button class="btn" data-act="close">Cancel</button><button class="btn p" data-act="faDispGo" data-id="${id}">Post</button>`); F.on.fdP(); };
  F.on.fdP = () => { const a = F.get('acc_assets', F.$('mw').querySelector('[data-act=faDispGo]').dataset.id), p = F.c(F.val('fd_p')), g = p - F.faNbv(a); F.$('fd_h').innerHTML = `Book value ${F.m(F.faNbv(a))} · proceeds ${F.m(p)} → <b>${g >= 0 ? 'gain' : 'loss'} Rs ${F.m(Math.abs(g))}</b> (account 6910). The asset leaves the register and its depreciation is cleared.`; };
  F.act.faDispGo = id => F.run('fad', t => { const a = F.get('acc_assets', id), date = F.val('fd_d'), p = F.c(F.val('fd_p')); if (p < 0) throw new Error('Proceeds cannot be negative'); if (date < a.date) throw new Error('Disposal date is before the purchase date');
    const late = live(a).filter(d => d.m > date.slice(0, 7)); if (late.length) throw new Error('Depreciation is already posted after ' + date + ' (' + late.map(d => d.m).join(', ') + '). Choose a later date.');
    const prev = F.addDays(F.monthStart(date), -1).slice(0, 7), miss = missing(a, prev); if (miss.length) throw new Error('Post depreciation up to ' + prev + ' first (missing ' + miss.join(', ') + ')');
    const nb = F.faNbv(a), accDep = a.cost - nb, gain = p - nb, L = [];
    if (accDep) L.push({ a: '1410', dr: accDep, memo: a.no }); if (p) L.push({ a: F.val('fd_acc'), dr: p }); if (gain < 0) L.push({ a: '6910', dr: -gain, memo: 'Loss on ' + a.name }); if (gain > 0) L.push({ a: '6910', cr: gain, memo: 'Gain on ' + a.name }); L.push({ a: a.acc, cr: a.cost, memo: a.no });
    const je = t.post({ date, narr: (p ? 'Sale' : 'Scrapping') + ' of ' + a.no + ' ' + a.name, src: { t: 'asset', id, no: a.no }, lines: L });
    t.put('acc_assets', Object.assign(F.clone(a), { status: 'disposed', disposal: { date, proceeds: p, gain, je: je.id } })); t.audit('dispose', 'acc_assets', a.no, F.m(p));
  }, 'Disposed').then(ok => { if (ok) { F.close(); F.render(); } });

  /* ---------- schedule ---------- */
  F.faSchedule = (from, to) => { const fm = from.slice(0, 7), tm = to.slice(0, 7), rows = {};
    F.rows('acc_assets').forEach(a => { const k = catOf(a), r = rows[k] || (rows[k] = { cat: k, cb: 0, add: 0, dis: 0, db: 0, ch: 0, dd: 0 }), dd = a.disposal && a.disposal.date, gone = dd && dd < from;
      if (gone) return; const before = a.date < from, depTo = m => (a.openDep || 0) + F.sum(live(a).filter(d => d.m < m), d => d.amount);
      if (before) { r.cb += a.cost; r.db += depTo(fm); } else if (a.date <= to) { r.add += a.cost; r.ch += a.openDep || 0; } else return;
      r.ch += F.sum(live(a).filter(d => d.m >= fm && d.m <= tm), d => d.amount);
      if (dd && dd <= to) { r.dis += a.cost; r.dd += (a.openDep || 0) + F.sum(live(a), d => d.amount); } });
    return Object.values(rows).map(r => Object.assign(r, { cc: r.cb + r.add - r.dis, dc: r.db + r.ch - r.dd })); };
  F.addReport('faschedule', 'Financial statements', 'Fixed asset schedule', (from, to) => { const R = F.faSchedule(from, to), T = k => F.m(F.sum(R, r => r[k]));
    return `<div class="tw"><table><tr><th rowspan="2">Category</th><th colspan="4" class="r">Cost</th><th colspan="4" class="r">Depreciation</th><th colspan="2" class="r">Net book value</th></tr><tr><th class="r">At ${F.fd(from)}</th><th class="r">Additions</th><th class="r">Disposals</th><th class="r">At ${F.fd(to)}</th><th class="r">At ${F.fd(from)}</th><th class="r">Charge</th><th class="r">On disposals</th><th class="r">At ${F.fd(to)}</th><th class="r">${F.fd(from)}</th><th class="r">${F.fd(to)}</th></tr>
      ${R.map(r => `<tr><td>${esc(F.FA_CATS[r.cat].n)}</td><td class="r">${F.m(r.cb)}</td><td class="r">${F.m(r.add)}</td><td class="r">${F.m(r.dis)}</td><td class="r"><b>${F.m(r.cc)}</b></td><td class="r">${F.m(r.db)}</td><td class="r">${F.m(r.ch)}</td><td class="r">${F.m(r.dd)}</td><td class="r"><b>${F.m(r.dc)}</b></td><td class="r">${F.m(r.cb - r.db)}</td><td class="r"><b>${F.m(r.cc - r.dc)}</b></td></tr>`).join('')}
      <tr class="tot"><td>Total</td><td class="r">${T('cb')}</td><td class="r">${T('add')}</td><td class="r">${T('dis')}</td><td class="r">${T('cc')}</td><td class="r">${T('db')}</td><td class="r">${T('ch')}</td><td class="r">${T('dd')}</td><td class="r">${T('dc')}</td><td class="r">${F.m(F.sum(R, r => r.cb - r.db))}</td><td class="r">${F.m(F.sum(R, r => r.cc - r.dc))}</td></tr></table></div>`; }, 'Cost, depreciation and book value by category — agrees with the ledger');
  F.addReport('faregister', 'Financial statements', 'Fixed asset register', (from, to) => F.table([['No', a => a.no], ['Asset', a => esc(a.name)], ['Category', a => esc(F.FA_CATS[catOf(a)].n)], ['Location', a => esc(a.loc || '')], ['Bought', a => F.fd(a.date)], ['Cost', a => F.m(a.cost), 'r', r => F.m(F.sum(r, a => a.cost))], ['Method', a => a.method === 'none' ? '—' : a.method === 'wdv' ? a.rate + '% RB' : a.life + ' y SL'], ['Depreciation to date', a => F.m(a.cost - F.faNbv(a, to.slice(0, 7))), 'r', r => F.m(F.sum(r, a => a.cost - F.faNbv(a, to.slice(0, 7))))], ['Book value', a => F.m(F.faNbv(a, to.slice(0, 7))), 'r', r => F.m(F.sum(r, a => F.faNbv(a, to.slice(0, 7))))], ['Status', a => a.status]], F.rows('acc_assets').filter(a => a.date <= to && !(a.disposal && a.disposal.date < from))), 'Every asset with cost, depreciation and book value');

  /* ---------- Books Check: register = ledger ---------- */
  const ck = F.checks; F.checks = (from, to) => { const out = ck(from, to), A = F.rows('acc_assets');
    if (A.length || unregistered().length) {
      const accs = faAccs(), bad = accs.filter(c => { const reg = F.sum(A.filter(a => a.acc === c && a.status === 'active'), a => a.cost); return reg !== F.bal(c); });
      const regDep = F.sum(A.filter(a => a.status === 'active'), a => a.cost - F.faNbv(a)), ledDep = -F.bal('1410');
      out.push({ t: 'Fixed asset register = ledger (cost)', ok: !bad.length, d: bad.length ? bad.map(c => c + ' register ' + F.m(F.sum(A.filter(a => a.acc === c && a.status === 'active'), a => a.cost)) + ' · ledger ' + F.m(F.bal(c))).join(', ') + (unregistered().length ? ' — ' + unregistered().length + ' purchases not in the register' : '') : 'Cost ' + F.m(F.sum(accs, c => F.bal(c))), go: 'assets' });
      out.push({ t: 'Accumulated depreciation = 1410', ok: regDep === ledDep, d: 'Register ' + F.m(regDep) + ' · ledger ' + F.m(ledDep), go: 'assets' });
      const m = F.addDays(F.monthStart(), -1).slice(0, 7), due = A.filter(a => missing(a, m).length);
      out.push({ t: 'Depreciation posted up to ' + m, ok: !due.length, warn: true, d: due.length ? due.length + ' assets missing months' : 'OK', go: 'assets' });
    } return out; };
})(window.F);
