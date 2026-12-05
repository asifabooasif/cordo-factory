/* ============================================================================
   WORKING-DAYS CALENDAR (restores old "Working Days", improved)
   - Weekly pattern per factory (e.g. Mon–Fri full, Sat half, Sun off)
   - Any date can be working (1), half day (0.5) or holiday (0) with a type and name
   - Fixed Sri Lanka holidays in one click; Poya / movable days by clicking a date
   - Used by payroll: monthly salary no-pay rate and hourly OT rate use the
     real number of working days in that month; attendance shows holidays.
   - Check: working days with no attendance or production entered.
   ============================================================================ */
(F => {
  const TYPES = { public: 'Public holiday', mercantile: 'Mercantile holiday', poya: 'Poya day', shutdown: 'Factory shutdown / leave', power: 'Power cut / breakdown', strike: 'Strike / disruption', maint: 'Maintenance', weather: 'Weather / flood', other: 'Other' };
  const DN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const FIXED = [['01-15', 'Tamil Thai Pongal Day', 'public'], ['02-04', 'Independence Day', 'public'], ['04-13', 'Sinhala & Tamil New Year Eve', 'mercantile'], ['04-14', 'Sinhala & Tamil New Year', 'mercantile'], ['05-01', 'May Day', 'mercantile'], ['12-25', 'Christmas Day', 'mercantile']];
  const pattern = () => { const p = F.setting('weekPattern'); return Array.isArray(p) && p.length === 7 ? p : [0, 1, 1, 1, 1, 1, 0.5]; };
  const monthRec = m => F.get('pay_calendar', m);
  const dow = d => new Date(d + 'T00:00:00').getDay();
  F.dayInfo = d => { const r = monthRec(d.slice(0, 7)), x = r && r.days && r.days[d.slice(8, 10)]; return x ? { w: x.w, t: x.t || '', n: x.n || '', custom: true } : { w: pattern()[dow(d)], t: pattern()[dow(d)] ? '' : 'weekly', n: pattern()[dow(d)] ? '' : 'Weekly off', custom: false }; };
  F.dayWeight = d => F.dayInfo(d).w;
  F.workDaysIn = (from, to) => { let n = 0; for (let d = from; d <= to; d = F.addDays(d, 1)) n += F.dayWeight(d); return n; };
  F.workDaysMonth = d => F.workDaysIn(F.monthStart(d), F.monthEnd(d)) || F.setting('workDays') || 26;

  F.route('calendar', {
    title: 'Working Days', render() {
      const s = F.st('calendar', { m: F.today().slice(0, 7) }), m = s.m, first = m + '-01', last = F.monthEnd(first), pat = pattern();
      const days = []; for (let d = first; d <= last; d = F.addDays(d, 1)) days.push(d);
      const wd = F.workDaysIn(first, last), off = days.filter(d => !F.dayWeight(d)).length, half = days.filter(d => F.dayWeight(d) === 0.5).length;
      const att = new Set(F.rows('pay_attendance').map(a => a.date)), prod = new Set(F.live('prd_logs').map(l => l.date));
      const empty = days.filter(d => F.dayWeight(d) > 0 && d <= F.today() && !att.has(d) && !prod.has(d));
      const pad = dow(first);
      const cell = d => { const i = F.dayInfo(d); return `<div class="cal ${i.w === 1 ? '' : i.w ? 'half' : 'off'} ${d === F.today() ? 'tod' : ''}" data-act="calDay" data-id="${d}"><b>${+d.slice(8)}</b><small>${i.w === 0.5 ? 'Half day' : ''}${F.esc(i.n || '')}</small>${att.has(d) ? '<i title="attendance">👥</i>' : ''}${prod.has(d) ? '<i title="production">🏭</i>' : ''}</div>`; };
      return F.head('Working days calendar', `<button class="btn edit" data-act="calFixed">+ Fixed Sri Lanka holidays ${m.slice(0, 4)}</button><button class="btn" data-act="calPrint">Print month</button>`, 'Payroll uses the working days of each month for the no-pay rate and the hourly overtime rate.')
        + `<div class="pbar"><button class="btn sm" data-act="calMv" data-id="-1">◀</button><input type="month" value="${m}" data-on="calM" style="width:auto"><button class="btn sm" data-act="calMv" data-id="1">▶</button></div>`
        + `<div class="kpis">${F.kpi('Working days', wd, half ? half + ' half days included' : 'full days')}${F.kpi('Days off', off)}${F.kpi('Days with nothing entered', empty.length, 'working days up to today', empty.length ? 'warn' : 'ok')}</div>`
        + `<div class="card"><div class="calg">${DN.map(x => `<div class="calh">${x}</div>`).join('')}${'<div></div>'.repeat(pad)}${days.map(cell).join('')}</div><p class="muted sm">Click a day to change it. 👥 attendance entered · 🏭 production entered.</p></div>`
        + `<div class="card"><h3>Weekly pattern</h3><div class="row4">${DN.map((x, i) => F.fld(x, F.sel('wp_' + i, [[1, 'Full day'], [0.5, 'Half day'], [0, 'Off']], pat[i]))).join('')}</div><button class="btn edit" data-act="calPat">Save weekly pattern</button></div>`
        + (empty.length ? `<div class="card"><h3>Working days with nothing entered</h3>${F.table([['Date', d => F.fd(d)], ['Day', d => DN[dow(d)]], ['', d => `<button class="btn sm edit" data-act="calQuick" data-id="${d}|power">Power cut</button> <button class="btn sm edit" data-act="calQuick" data-id="${d}|shutdown">Shutdown</button> <button class="btn sm edit" data-act="calQuick" data-id="${d}|other">Holiday</button>`]], empty, { filter: false })}</div>` : '');
    }
  });
  F.on.calM = t => { F.st('calendar').m = t.value; F.render(); };
  F.act.calMv = n => { const s = F.st('calendar'), d = new Date(s.m + '-01T00:00:00'); d.setMonth(d.getMonth() + +n); s.m = new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 7); F.render(); };
  F.act.calPat = () => F.run('calp', t => { t.put('sys_settings', Object.assign(F.clone(F.get('sys_settings', 'main') || { id: 'main' }), { weekPattern: [0, 1, 2, 3, 4, 5, 6].map(i => +F.val('wp_' + i)) })); }, 'Weekly pattern saved').then(() => F.render());
  F.act.calDay = d => { const i = F.dayInfo(d); F.modal(F.fd(d) + ' · ' + DN[dow(d)], `${F.fld('Status', F.sel('cd_w', [[1, 'Working day'], [0.5, 'Half day'], [0, 'Holiday / no work']], i.w))}${F.fld('Type', F.sel('cd_t', [['', '—']].concat(Object.entries(TYPES)), i.t))}${F.fld('Name / note', F.inp('cd_n', i.n, { ph: 'e.g. Vesak Full Moon Poya' }))}`, `${i.custom ? `<button class="btn" data-act="calReset" data-id="${d}">Back to weekly pattern</button>` : ''}<button class="btn" data-act="close">Cancel</button><button class="btn p" data-act="calSave" data-id="${d}">Save</button>`); };
  const setDay = (t, d, v) => { const m = d.slice(0, 7), r = F.clone(monthRec(m) || { id: m, days: {} }); if (v) r.days[d.slice(8, 10)] = v; else delete r.days[d.slice(8, 10)]; t.put('pay_calendar', r); };
  F.act.calSave = d => F.run('cal', t => { setDay(t, d, { w: +F.val('cd_w'), t: F.val('cd_t'), n: F.val('cd_n') }); }, 'Saved').then(ok => { if (ok) { F.close(); F.render(); } });
  F.act.calReset = d => F.run('calr', t => setDay(t, d, null), 'Saved').then(() => { F.close(); F.render(); });
  F.act.calQuick = v => { const [d, k] = v.split('|'); F.run('calq', t => setDay(t, d, { w: 0, t: k, n: TYPES[k] })).then(() => F.render()); };
  F.act.calFixed = () => { const y = F.st('calendar').m.slice(0, 4); F.run('calf', t => { const recs = {}; FIXED.forEach(([md, n, ty]) => { const d = y + '-' + md, m = d.slice(0, 7), r = recs[m] || (recs[m] = F.clone(monthRec(m) || { id: m, days: {} })); if (!r.days[md.slice(3)]) r.days[md.slice(3)] = { w: 0, t: ty, n }; }); Object.values(recs).forEach(r => t.put('pay_calendar', r)); }, 'Fixed holidays added for ' + y + '. Add Poya and other movable days by clicking them.').then(() => F.render()); };
  F.act.calPrint = () => { const m = F.st('calendar').m, first = m + '-01', last = F.monthEnd(first), rows = []; for (let d = first; d <= last; d = F.addDays(d, 1)) { const i = F.dayInfo(d); rows.push(`<tr><td>${F.fd(d)}</td><td>${DN[dow(d)]}</td><td>${i.w === 1 ? 'Working' : i.w ? 'Half day' : 'Off'}</td><td>${F.esc(i.n || '')}</td></tr>`); } F.print('WORKING DAYS ' + m, `<p>Working days: <b>${F.workDaysIn(first, last)}</b></p><table><tr><th>Date</th><th>Day</th><th>Status</th><th>Note</th></tr>${rows.join('')}</table>`); };
})(window.F);
