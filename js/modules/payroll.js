/* ============================================================================
   PAYROLL (merged: Wages, Daily Salaries, Monthly Salaries, Salary & Advance
   Register, Employee Ledger, Staff Loans, Loan Integrity Check, Attendance,
   Working Days).

   Wage runs, daily salaries and monthly salaries all post the same way:
     Dr salary / wage / OT expense (by department)      Dr 2210 accrued piece wages
     Dr EPF 12% + ETF 3% (employer)
        Cr 2100 EPF/ETF payable (8% + 12% + 3%)
        Cr 1250 advance recovered  ·  Cr 1255 staff-loan instalment  ·  Cr 4100 other deductions
        Cr 2200 net pay payable (each employee)
   Paying the run: Dr 2200 (employee) / Cr cash or bank.
   Production labour of the run can be allocated to jobs in the same step.
   ============================================================================ */
(F => {
  const today = F.today;
  const ATT = { P: ['Present', 1], H: ['Half day', .5], A: ['Absent', 0], L: ['Leave (paid)', 1], N: ['No-pay leave', 0] };
  const attOf = (eid, from, to) => { let days = 0, ot = 0, nopay = 0, rec = 0; F.rows('pay_attendance').filter(a => a.date >= from && a.date <= to).forEach(a => { const r = (a.rows || {})[eid]; if (!r) return; rec++; days += (ATT[r.s] || [0, 0])[1]; ot += r.ot || 0; if (r.s === 'A' || r.s === 'N') nopay += 1; if (r.s === 'H') nopay += .5; }); return { days, ot, nopay, rec }; };

  /* ======================= ATTENDANCE ======================= */
  F.route('attendance', {
    title: 'Attendance', render() {
      const s = F.st('attendance', { tab: 'day', d: today() }); const emps = F.rows('mst_employees').filter(e => e.active !== false).sort((a, b) => a.name.localeCompare(b.name));
      let h = F.head('Attendance', '', 'Daily sheet feeds the payroll run (days worked, no-pay days and overtime hours).') + F.tabs('attendance', [['day', 'Daily sheet'], ['month', 'Monthly summary']], s.tab);
      if (s.tab === 'day') {
        const a = F.get('pay_attendance', s.d) || { rows: {} };
        h += `<div class="pbar"><label>Date <input type="date" value="${s.d}" data-on="attD"></label><button class="btn sm" data-act="attAll">Mark all present</button>${F.dayInfo && !F.dayWeight(s.d) ? `<span class="bd r">${F.esc(F.dayInfo(s.d).n || 'Day off')}</span>` : F.dayInfo && F.dayWeight(s.d) === .5 ? '<span class="bd y">Half day</span>' : ''}</div>`
          + F.table([['Employee', e => F.esc(e.name) + ' <span class="muted sm">' + F.esc(e.code) + '</span>'], ['Dept', e => F.esc(e.dept)], ['Status', e => `<select class="att_s" data-e="${e.id}">${Object.entries(ATT).map(([k, v]) => `<option value="${k}" ${((a.rows[e.id] || {}).s || '') === k ? 'selected' : ''}>${v[0]}</option>`).join('')}<option value="" ${!(a.rows[e.id] || {}).s ? 'selected' : ''}>—</option></select>`], ['OT hours', e => `<input class="att_o r" data-e="${e.id}" type="number" step="0.5" value="${(a.rows[e.id] || {}).ot || ''}" style="width:90px">`, 'r']], emps, { filter: false, empty: 'No employees.' })
          + `<div class="pbar" style="margin-top:10px"><button class="btn p edit" data-act="attSave">Save attendance</button></div>`;
      } else {
        const per = F.period('attm'), st = F.st('attm');
        h += per + F.table([['Employee', e => F.esc(e.name)], ['Days worked', e => attOf(e.id, st.from, st.to).days, 'r'], ['No-pay days', e => attOf(e.id, st.from, st.to).nopay, 'r'], ['OT hours', e => attOf(e.id, st.from, st.to).ot, 'r'], ['Days recorded', e => attOf(e.id, st.from, st.to).rec, 'r']], emps, {});
      }
      return h;
    }
  });
  F.on.attD = t => { F.st('attendance').d = t.value; F.render(); };
  F.act.attAll = () => F.$$('.att_s').forEach(x => { if (!x.value) x.value = 'P'; });
  F.act.attSave = () => { const d = F.st('attendance').d, rows = {}; F.$$('.att_s').forEach(x => { const o = F.$$('.att_o').find(y => y.dataset.e === x.dataset.e); if (x.value || (o && o.value)) rows[x.dataset.e] = { s: x.value || 'P', ot: parseFloat(o && o.value) || 0 }; }); F.run('att', t => { t.put('pay_attendance', { id: d, date: d, rows }); }, 'Attendance saved').then(() => F.render()); };

  /* ======================= PAYROLL CENTRE =======================
     Exactly the old system's criteria, in one organised screen:
       · WAGE RUNS (Weekly / Fortnightly / Daily) — wage workers: unpaid attendance days × day rate + OT,
         plus ALL unpaid piece work of anyone who does piece work (salaried staff included, paid separately from salary)
       · DAILY SALARIES — daily-salaried staff, one record per from–to range, paid at once; a range cannot be paid twice
       · MONTHLY SALARIES — salary + allowance − no-pay days, OT, bonus, advance instalment, staff loan
       · PAY & ISSUE — pay what is owed by cash / bank transfer / cheque, cash denomination sheet, bank transfer list, pay sheet
       · REGISTER — salary & advance register per month
     Each line has "Charge to": direct production / factory overhead / admin / sales / a job / split over jobs. */
  const ATTW = { P: 1, H: .5, L: 1, A: 0, N: 0 };
  const kindOf = e => F.isWageWorker(e) || e.payType === 'weekly' ? 'wage' : e.payType;
  const isWeekly = e => e.payType === 'weekly';
  /* monthly / daily-salaried staff who also do piece work: a wage run pays ONLY their piece work — their salary, OT,
     advance and loan instalments belong to their own salary run (so nothing is paid or recovered twice) */
  const pieceOnly = e => !F.isWageWorker(e) && !isWeekly(e);
  const dw = d => F.dayWeight ? F.dayWeight(d) : (new Date(d + 'T00:00:00').getDay() === 0 ? 0 : 1);
  const dim = d => +F.monthEnd(d).slice(8);
  const wkW = d => { const g = (new Date(d + 'T00:00:00').getDay() + 6) % 7, m = F.addDays(d, -g); let t = 0; for (let i = 0; i < 7; i++) t += dw(F.addDays(m, i)); return t || 5.5; };
  /* the days already paid to an employee: the exact attendance days each run paid (v3.17); older runs, or lines where the days
     were raised by hand, count their whole date range */
  const paidDates = (eid, exceptRun) => { const s = new Set(); F.rows('pay_runs').map(r => (r.kind ? r : Object.assign({}, r, { kind: String(r.type).toLowerCase() === 'monthly' ? 'monthly' : 'wage' }))).filter(r => r.id !== exceptRun && !['cancelled', 'draft'].includes(r.status) && r.kind !== 'monthly').forEach(r => (r.lines || []).forEach(l => { if (l.emp === eid && ((l.days || 0) > 0 || (l.weeks || 0) > 0)) { if (Array.isArray(l.dates) && !(l.daysB != null && l.days > l.daysB)) l.dates.forEach(d => s.add(d)); else for (let d = r.from; d <= r.to; d = F.addDays(d, 1)) s.add(d); } })); return s; };
  const attUnpaid = (eid, from, to, exceptRun) => { const paid = paidDates(eid, exceptRun), e = F.emp(eid) || {}; let days = 0, ot = 0, nopay = 0, rec = 0, skipped = 0, worked = 0, off = 0, amt = 0, wamt = 0; const cnt = { P: 0, H: 0, L: 0, A: 0, N: 0 }, seen = new Set(), dates = [];
    F.rows('pay_attendance').filter(a => a.date >= from && a.date <= to).sort((x, y) => x.date.localeCompare(y.date)).forEach(a => { const r = (a.rows || {})[eid]; if (!r || seen.has(a.date)) return; seen.add(a.date); if (paid.has(a.date)) { skipped++; return; } rec++; cnt[r.s] = (cnt[r.s] || 0) + 1; const w = ATTW[r.s] || 0, rt = F.rateOn(e, a.date); days += w; amt += w * rt; ot += r.ot || 0; if (r.s === 'A' || r.s === 'N') nopay += 1; if (r.s === 'H') nopay += .5;
      if (w > 0) dates.push(a.date); const dwt = dw(a.date); if (dwt > 0) { worked += Math.min(w, dwt); wamt += Math.min(w, dwt) * rt / wkW(a.date); } else if (w > 0) off++; });
    let unmarked = 0, wd = 0, open = 0, dv = 0; for (let d = from; d <= to; d = F.addDays(d, 1)) { if (paid.has(d)) continue; open++; wd += dw(d); if (dw(d) > 0) dv += dw(d) * F.rateOn(e, d) / wkW(d); if (!seen.has(d) && dw(d) > 0) unmarked++; }
    return { days, ot, nopay, rec, skipped, cnt, unmarked, worked: Math.round(worked * 100) / 100, wd: Math.round(wd * 100) / 100, wkf: Math.round(open / 7 * 100) / 100, off, amt: Math.round(amt), wamt: Math.round(wamt), dayv: wd > 0 ? dv / wd : F.rateOn(e, to) / 5.5, dates }; };
  /* monthly salary for a month in which the person joined, left or had a raise: each day at the salary of that day */
  /* the real first day: the joining date, or the first day marked present if that is earlier (a wrong joining date never cuts pay) */
  F.empJoin = e => { if (!e || !e.join) return ''; let j = e.join; F.rows('pay_attendance').forEach(a => { const r = (a.rows || {})[e.id]; if (r && (ATTW[r.s] || 0) > 0 && a.date < j) j = a.date; }); return j; };
  F.proMonth = (e, from, to) => { e = Object.assign({}, e, { join: F.empJoin(e) }); const s = F.settings(), basis = s.noPayBasis || 'calendar', j = e.join && e.join > from ? e.join : from, lv = e.left && e.left < to ? e.left : to, full = j === from && lv === to;
    const sig = new Set(); for (let d = from; d <= to; d = F.addDays(d, 1)) sig.add(F.rateOn(e, d) + '|' + F.allowOn(e, d));
    if (full && sig.size === 1) return null;
    if (j > lv) return { basic: 0, allow: 0, note: 'not employed in this month' };
    const n = dim(to), div = basis === 'working' ? F.workDaysMonth(to) : basis === '30' ? 30 : n; let b = 0, a = 0, wt = 0, segs = [], last = null;
    for (let d = j; d <= lv; d = F.addDays(d, 1)) { const w = basis === 'working' ? dw(d) : basis === '30' && full ? 30 / n : 1, rt = F.rateOn(e, d); b += rt * w / div; a += F.allowOn(e, d) * w / div; wt += w; if (!last || last.rt !== rt) segs.push(last = { from: d, rt, n: 0 }); last.n += w; }
    if (basis === '30' && wt > 30) { b = b * 30 / wt; a = a * 30 / wt; }
    const unit = basis === 'working' ? 'working days' : 'days';
    const note = (j > from ? 'joined ' + F.fd(j) + ' · ' : '') + (lv < to ? 'last day ' + F.fd(lv) + ' · ' : '') + segs.map(x => Math.round(x.n * 100) / 100 + ' ' + unit + ' at ' + F.m(x.rt)).join(' + ') + ' (÷ ' + Math.round(div * 100) / 100 + ')';
    return { basic: Math.round(b), allow: Math.round(a), note }; };
  /* one line of attendance under the name: P 4 · H 1 · A 1 · 1 day not marked */
  F.attText = l => { const c = l.att || {}; return ['P', 'H', 'L', 'A', 'N'].filter(k => c[k]).map(k => k + ' ' + c[k]).join(' · ') + (l.unmarked ? ` · <b class="bad">⚠ ${l.unmarked} working day${l.unmarked > 1 ? 's' : ''} not marked</b>` : '') + (l.off ? ` · worked ${l.off} day${l.off > 1 ? 's' : ''} off (pay as OT / bonus)` : ''); };
  /* weekly-salaried: weeks of the run not already paid (any date of the range paid in another run is left out) */
  const weekPart = (eid, from, to) => { const paid = paidDates(eid); let all = 0, open = 0; for (let d = from; d <= to; d = F.addDays(d, 1)) { all++; if (!paid.has(d)) open++; } return { weeks: Math.round(open / 7 * 100) / 100, all, already: all - open }; };
  const unpaidLogs = (eid, to) => F.live('prd_logs').filter(l => l.emp === eid && !l.run && l.date <= to);
  F.payCalc = (l, e, r) => {
    const s = F.settings(), pOnly = r.kind === 'wage' && pieceOnly(e), rate = pOnly ? 0 : F.rateOn(e, r.to), allow = pOnly ? 0 : F.allowOn(e, r.to);
    let hourly;
    if (pOnly) { l.basic = 0; l.allow = 0; l.otHrs = 0; l.pieceOnly = true; hourly = 0; }
    else if (r.kind === 'monthly') { const div = s.noPayBasis === 'working' ? F.workDaysMonth(r.to) : s.noPayBasis === '30' ? 30 : dim(r.to); const full = l.pro ? l.pro.basic + l.pro.allow : rate + allow; l.basic = Math.max(0, full - Math.round(rate / div * (l.nopay || 0))); l.allow = l.pro ? l.pro.allow : allow; hourly = rate / div / (s.hoursDay || 8); }
    else if (e.payType === 'weekly' && r.kind === 'wage') {
      /* weekly salary by attendance: salary × weeks in the run × (days worked ÷ working days of the run, from the factory calendar).
         A full week present = the full salary; each day absent or not marked = one day less; holidays do not reduce pay. */
      if (l.wd != null && l.dayv != null) { l.basic = l.amtB != null && l.days === l.daysB ? l.amtB : Math.round(l.dayv * Math.min(l.days || 0, l.wd)); hourly = l.dayv / (s.hoursDay || 8); }
      else if (l.wd != null) { l.basic = l.wd > 0 ? (l.amtB != null && l.days === l.daysB ? Math.round(l.amtB * (l.wkf || 1) / l.wd) : Math.round(rate * (l.wkf || 1) * Math.min(l.days || 0, l.wd) / l.wd)) : 0; hourly = l.wd > 0 ? rate * (l.wkf || 1) / l.wd / (s.hoursDay || 8) : 0; }
      else { const wd = s.weekDays || 6; l.basic = Math.max(0, Math.round(rate * (l.weeks || 0)) - Math.round(rate / wd * (l.nopay || 0))); hourly = rate / wd / (s.hoursDay || 8); }   /* runs made before v3.16 */
      l.allow = 0; }
    else { l.basic = l.amtB != null && l.days === l.daysB ? l.amtB : Math.round((l.days || 0) * rate); l.allow = 0; hourly = rate / (s.hoursDay || 8); }
    l.rate = rate; l.ot = Math.round((l.otHrs || 0) * hourly * (s.otMult || 1.5)); l.piece = l.piece || 0;
    l.gross = l.basic + l.ot + (l.bonus || 0) + l.piece;
    const base = e.epf ? (s.epfOtBonus ? l.gross : l.gross - l.ot - (l.bonus || 0)) : 0;
    l.epfEmp = Math.round(base * s.epfEmp / 100); l.epfCo = Math.round(base * s.epfCo / 100); l.etf = Math.round(base * s.etf / 100);
    l.net = l.gross - l.epfEmp - (l.adv || 0) - (l.loan || 0) - (l.other || 0);
    return l;
  };
  const advDefault = (e, net) => { const b = F.advBal(e.id); return Math.max(0, Math.min(b, e.advInstall || b, net)); };
  const loanDefault = (e, net) => Math.max(0, Math.min(F.loanBal(e.id), F.sum(F.rows('pay_loans').filter(x => x.emp === e.id && x.status === 'active'), x => x.inst || 0), net));
  const newLine = (e, r, extra) => { const l = Object.assign({ emp: e.id, cat: e.payType, charge: e.target || 'direct', bonus: 0, other: 0, adv: 0, loan: 0, paid: 0 }, extra); F.payCalc(l, e, r); if (r.kind === 'wage' && pieceOnly(e)) return l; l.adv = advDefault(e, l.net); F.payCalc(l, e, r); l.loan = loanDefault(e, l.net); return F.payCalc(l, e, r); };
  const KINDS = { wage: 'Wage run', daily: 'Daily salary', monthly: 'Monthly salary' };
  /* runs saved before v2.5 have no kind: monthly type → monthly, anything else → wage run */
  const norm = r => { if (r && !r.kind) r.kind = String(r.type).toLowerCase() === 'monthly' ? 'monthly' : 'wage'; return r; };

  F.route('payroll', {
    title: 'Payroll', render() {
      const s = F.st('payroll', { tab: 'wage' }), runs = F.rows('pay_runs').map(norm).sort((a, b) => String(b.no || '').localeCompare(String(a.no || '')));
      const owed = F.rows('mst_employees').map(e => ({ e, due: -F.drBal({ e: e.id, a: '2200' }) })).filter(x => x.due > 0);
      let h = F.head('Payroll', `<button class="btn p edit" data-act="wrNew">+ Wage run</button><button class="btn p edit" data-act="dsNew">+ Daily salary</button><button class="btn edit" data-act="dsBatch">👥 Daily salaries — all at once</button><button class="btn p edit" data-act="msNew">+ Monthly salaries</button>`, 'Wage workers in wage runs · daily-salaried staff by daily salary records · monthly staff in the monthly run · piece work of everyone in the wage runs.')
        + `<div class="kpis">${F.kpi('Owed to staff (net pay)', F.rs(F.sum(owed, x => x.due)), owed.length + ' people', owed.length ? 'warn' : '')}${F.kpi('Unpaid piece work', F.rs(-F.drBal({ a: '2210' })), 'goes into the next wage run')}${F.kpi('EPF / ETF payable', F.rs(F.bal('2100')))}${F.kpi('Advances + loans out', F.rs(F.drBal({ accs: ['1250', '1255'] })))}</div>`
        + F.tabs('payroll', [['wage', 'Wage runs'], ['daily', 'Daily salaries'], ['monthly', 'Monthly salaries'], ['pay', 'Pay & issue (' + owed.length + ')'], ['staff', 'Staff account'], ['register', 'Salary & advance register']], s.tab);
      if (['wage', 'daily', 'monthly'].includes(s.tab)) {
        const R = runs.filter(r => r.kind === s.tab);
        h += F.table([['No', r => `<a href="#" data-act="runOpen" data-id="${r.id}"><b>${r.no}</b></a>`], ['Type', r => r.type], ['Period', r => F.fd(r.from) + ' – ' + F.fd(r.to)], [s.tab === 'daily' ? 'Employee' : 'Staff', r => s.tab === 'daily' ? F.esc(F.ename(r.lines[0].emp)) : r.lines.length, s.tab === 'daily' ? '' : 'r'], ['Days', r => s.tab === 'monthly' ? '' : F.qf(F.sum(r.lines, l => l.days || 0)), 'r'], ['Piece', r => F.m(F.sum(r.lines, l => l.piece || 0)), 'r'], ['Gross', r => F.m(F.sum(r.lines, l => l.gross)), 'r', rs => F.m(F.sum(rs.filter(r => r.status !== 'cancelled'), r => F.sum(r.lines, l => l.gross)))], ['Net', r => F.m(F.sum(r.lines, l => l.net)), 'r'], ['Paid', r => F.m(F.sum(r.lines, l => l.paid || 0)), 'r'], ['Status', r => F.stBadge(r.status)], ['', r => `<button class="btn sm" data-act="runOpen" data-id="${r.id}">Open</button> <button class="btn sm" data-act="slips" data-id="${r.id}">Slips</button>`]], R, { empty: 'Nothing yet.' });
      } else if (s.tab === 'pay') {
        const runsOpen = runs.filter(r => ['posted', 'partial'].includes(r.status));
        h += `<p class="muted">Everyone who is owed pay from posted runs. Tick, choose how you pay, then print the pay sheet, the cash denomination sheet or the bank transfer list.</p>`
          + `<div class="card"><div class="row4">${F.fld('Pay date', F.inp('pi_d', today(), { type: 'date' }))}${F.fld('Method', F.sel('pi_m', [['cash', 'Cash'], ['bank', 'Bank transfer'], ['cheque', 'Cheque']], 'cash'))}${F.fld('From account', `<select id="pi_acc">${F.accOpts(a => a.kind === 'cash' || a.kind === 'bank')}</select>`)}${F.fld('Reference / cheque no', F.inp('pi_ref', ''))}</div>
            <div class="pa"><button class="btn p edit" data-act="piPay">Pay ticked</button><button class="btn" data-act="piSheet" data-id="sheet">Pay sheet</button><button class="btn" data-act="piSheet" data-id="coins">Cash denominations</button><button class="btn" data-act="piSheet" data-id="bank">Bank transfer list</button><b id="pi_sel" class="muted"></b></div></div>`
          + F.table([['<input type="checkbox" data-on="piAll">', x => `<input type="checkbox" class="pic" value="${x.e.id}" data-a="${x.due}" data-on="piSel">`], ['Employee', x => `<b>${F.esc(x.e.name)}</b> ${F.payBadge(x.e)}`], ['From runs', x => runsOpen.filter(r => r.lines.some(l => l.emp === x.e.id && l.net - (l.paid || 0) > 0)).map(r => r.no).join(', ')], ['Bank', x => F.esc(x.e.bank || '')], ['Owed', x => `<b>${F.m(x.due)}</b>`, 'r', rs => F.m(F.sum(rs, x => x.due))]], owed, { filter: false, empty: 'Nobody is owed pay. ✅' });
      } else if (s.tab === 'staff') { h += F.staffAcc(s);
      } else {
        const m = s.m || (s.m = today().slice(0, 7)), from = m + '-01', to = F.monthEnd(from), rs = runs.filter(r => r.status !== 'cancelled' && r.status !== 'draft' && r.to >= from && r.to <= to);
        const emps = F.rows('mst_employees').filter(e => e.active !== false || rs.some(r => r.lines.some(l => l.emp === e.id))).sort((a, b) => a.name.localeCompare(b.name));
        const sumK = (e, k, f) => F.sum(rs.filter(f || (() => 1)), r => F.sum(r.lines.filter(l => l.emp === e.id), l => l[k] || 0));
        const adv = e => F.sum(F.live('pay_advances').filter(a => a.emp === e.id && a.date >= from && a.date <= to && (a.kind === 'advance' || a.kind === 'loan')), a => a.amount);
        h += `<div class="pbar"><label>Month <input type="month" value="${m}" data-on="regM"></label></div>` + F.table([['Employee', e => `<b>${F.esc(e.name)}</b> ${F.payBadge(e)}`], ['Wages (days)', e => F.m(sumK(e, 'basic', r => r.kind === 'wage')), 'r', x => F.m(F.sum(x, e => sumK(e, 'basic', r => r.kind === 'wage')))], ['Piece work', e => F.m(sumK(e, 'piece')), 'r', x => F.m(F.sum(x, e => sumK(e, 'piece')))], ['Daily salary', e => F.m(sumK(e, 'basic', r => r.kind === 'daily')), 'r', x => F.m(F.sum(x, e => sumK(e, 'basic', r => r.kind === 'daily')))], ['Monthly salary', e => F.m(sumK(e, 'basic', r => r.kind === 'monthly')), 'r', x => F.m(F.sum(x, e => sumK(e, 'basic', r => r.kind === 'monthly')))], ['OT + bonus', e => F.m(sumK(e, 'ot') + sumK(e, 'bonus')), 'r'], ['Gross', e => F.m(sumK(e, 'gross')), 'r', x => F.m(F.sum(x, e => sumK(e, 'gross')))], ['EPF 8%', e => F.m(sumK(e, 'epfEmp')), 'r'], ['Advance / loan given', e => F.m(adv(e)), 'r'], ['Recovered', e => F.m(sumK(e, 'adv') + sumK(e, 'loan')), 'r'], ['Net', e => F.m(sumK(e, 'net')), 'r', x => F.m(F.sum(x, e => sumK(e, 'net')))], ['Paid', e => F.m(sumK(e, 'paid')), 'r'], ['Advance + loan balance', e => F.m(F.advBal(e.id) + F.loanBal(e.id)), 'r']], emps.filter(e => sumK(e, 'gross') || adv(e) || F.advBal(e.id) || F.loanBal(e.id)), { empty: 'Nothing in this month.' });
      }
      return h + `<div class="card" style="margin-top:14px"><b>EPF / ETF</b> <span class="muted">payable ${F.rs(F.bal('2100'))}</span> <button class="btn sm edit" data-act="epfPay">Remit EPF / ETF</button></div>`;
    }
  });
  F.on.regM = t => { F.st('payroll').m = t.value; F.render(); };
  F.attUnpaid = attUnpaid; F.paidDatesOf = paidDates;

  /* ---------- STAFF ACCOUNT: everything about one person's pay, in date order ---------- */
  const SRC = { payroll: 'Pay run', paypay: 'Paid', advance: 'Advance', loan: 'Staff loan', piece: 'Piece work', epf: 'EPF', opening: 'Opening balance', void: 'Cancelled' };
  F.staffRows = (eid, from, to) => { const byJe = {}; F.ledger({ e: eid, accs: ['2200', '2210', '1250', '1255'], from, to }).filter(l => l.je && !l.je.void && (l.je.src || {}).t !== 'void').forEach(l => { const k = l.je.id, x = byJe[k] || (byJe[k] = { je: l.je, date: l.je.date, owed: 0, adv: 0, loan: 0 }); if (l.a === '2200' || l.a === '2210') x.owed += (l.cr || 0) - (l.dr || 0); if (l.a === '1250') x.adv += (l.dr || 0) - (l.cr || 0); if (l.a === '1255') x.loan += (l.dr || 0) - (l.cr || 0); }); return Object.values(byJe).sort((a, b) => (a.date + (a.je.no || '')).localeCompare(b.date + (b.je.no || ''))); };
  F.staffAcc = s => {
    const emps = F.rows('mst_employees').sort((a, b) => a.name.localeCompare(b.name)), e = F.emp(s.emp) || null, to = s.st || today(), from = s.sf || F.addDays(to, -90);
    let h = `<div class="pbar">${F.combo('sa_e', emps.map(x => ({ v: x.id, l: x.name, s: F.PAYSHORT[x.payType] || '' })), s.emp || '', { on: 'saEmp', ph: 'Choose an employee…' })}<label>From <input type="date" value="${from}" data-on="saF"></label><label>To <input type="date" value="${to}" data-on="saT"></label>${e ? `<button class="btn" data-act="saPrint">🖨 Print</button>${e.phone ? '<button class="btn" data-act="saWa">💬 WhatsApp</button>' : ''}` : ''}</div>`;
    if (!e) return h + '<p class="muted">Choose an employee to see every pay run, payment, advance, loan and piece-work entry with running balances.</p>';
    const owed = -F.drBal({ e: e.id, accs: ['2200', '2210'], to }), adv = F.advBal(e.id), loan = F.loanBal(e.id), pcU = F.sum(F.live('prd_logs').filter(l => l.emp === e.id && !l.run), l => l.amount);
    const runs = F.rows('pay_runs').filter(r => !['cancelled', 'draft'].includes(r.status) && r.to >= from && r.from <= to && (r.lines || []).some(l => l.emp === e.id)).sort((a, b) => a.from.localeCompare(b.from)), L = r => r.lines.find(l => l.emp === e.id);
    const paidIn = F.sum(F.staffRows(e.id, from, to).filter(x => (x.je.src || {}).t === 'paypay'), x => -x.owed), gross = F.sum(runs, r => L(r).gross);
    h += `<div class="kpis">${F.kpi('Owed to ' + F.esc(e.name.split(' ')[0]) + ' now', F.rs(owed), pcU ? 'incl. unpaid piece ' + F.m(pcU) : '', owed > 0 ? 'w' : owed < 0 ? 'err' : 'ok')}${F.kpi('Advance balance', F.rs(adv), e.advInstall ? 'instalment ' + F.m(e.advInstall) : (adv ? 'no instalment set' : ''))}${F.kpi('Staff loan', F.rs(loan), '')}${F.kpi('Earned (gross) in period', F.rs(gross), runs.length + ' runs')}${F.kpi('Paid in period', F.rs(paidIn), '')}</div>`;
    let ob = -F.drBal({ e: e.id, accs: ['2200', '2210'], to: F.addDays(from, -1) }), ab = F.drBal({ e: e.id, a: '1250', to: F.addDays(from, -1) }), lb = F.drBal({ e: e.id, a: '1255', to: F.addDays(from, -1) });
    const rows = F.staffRows(e.id, from, to).map(x => { ob += x.owed; ab += x.adv; lb += x.loan; return Object.assign(x, { ob, ab, lb }); });
    const sg = v => v ? `<span class="${v > 0 ? 'good' : 'bad'}">${v > 0 ? '+' : '−'}${F.m(Math.abs(v))}</span>` : '';
    h += `<div class="card"><h3>Statement ${F.fd(from)} – ${F.fd(to)}</h3>` + F.table([['Date', x => F.fd(x.date)], ['Entry', x => (x.je.src || {}).t === 'payroll' && x.je.src.id ? `<a href="#" data-act="runOpen" data-id="${x.je.src.id}">${F.esc(x.je.src.no || x.je.no)}</a>` : F.esc((x.je.src || {}).no || x.je.no || '')], ['What', x => `<small class="muted">${F.esc(SRC[(x.je.src || {}).t] || '')}</small> ${F.esc(x.je.narr || '')}`], ['Owed to him', x => sg(x.owed), 'r'], ['Owed balance', x => `<b>${F.m(x.ob)}</b>`, 'r'], ['Advance', x => sg(-x.adv), 'r'], ['Advance balance', x => F.m(x.ab), 'r'], ['Loan balance', x => x.lb ? F.m(x.lb) : '', 'r']], rows, { empty: 'Nothing in this period.', noStamp: true }) + `<p class="muted sm">Owed to him: + pay earned (net of deductions) and piece work entered, − payments. Advance: − when given, + when recovered from pay.</p></div>`;
    h += `<div class="card"><h3>Pay runs in the period</h3>` + F.table([['Run', r => `<a href="#" data-act="runOpen" data-id="${r.id}">${F.esc(r.no)}</a> <small class="muted">${KINDS[r.kind] || ''}</small>`], ['Period', r => F.fd(r.from) + ' – ' + F.fd(r.to)], ['Days / no-pay', r => { const l = L(r); return r.kind === 'monthly' ? (l.nopay || 0) + ' no-pay' : (l.days || 0) + (l.wd != null ? ' of ' + l.wd : ''); }, 'r'], ['Basic', r => F.m(L(r).basic), 'r'], ['Piece', r => F.m(L(r).piece || 0), 'r'], ['OT + bonus', r => F.m(L(r).ot + (L(r).bonus || 0)), 'r'], ['Gross', r => `<b>${F.m(L(r).gross)}</b>`, 'r'], ['EPF', r => F.m(L(r).epfEmp), 'r'], ['Advance', r => F.m(L(r).adv || 0), 'r'], ['Loan', r => F.m(L(r).loan || 0), 'r'], ['Net', r => `<b>${F.m(L(r).net)}</b>`, 'r'], ['Paid', r => { const l = L(r); return (l.paid || 0) >= l.net ? '<span class="good">✓ paid</span>' : F.m(l.paid || 0) + ' <small class="bad">of ' + F.m(l.net) + '</small>'; }, 'r']], runs, { empty: 'No posted runs in this period.', noStamp: true }) + '</div>';
    return h; };
  F.on.saEmp = el => { F.st('payroll').emp = el.value; F.render(); };
  F.on.saF = el => { F.st('payroll').sf = el.value; F.render(); };
  F.on.saT = el => { F.st('payroll').st = el.value; F.render(); };
  F.act.saPrint = () => { const s = F.st('payroll'), e = F.emp(s.emp); if (!e) return; const h = F.staffAcc(s).replace(/<div class="pbar">[\s\S]*?<\/div>/, ''); F.print('STAFF ACCOUNT — ' + e.name + ' (' + (e.code || '') + ')', h); };
  F.act.saWa = () => { const s = F.st('payroll'), e = F.emp(s.emp); if (!e) return; const owed = -F.drBal({ e: e.id, accs: ['2200', '2210'] }), r = F.rows('pay_runs').filter(x => !['cancelled', 'draft'].includes(x.status) && (x.lines || []).some(l => l.emp === e.id)).sort((a, b) => b.to.localeCompare(a.to))[0], l = r && r.lines.find(x => x.emp === e.id);
    F.wa(e.phone, `${e.name} — pay statement${l ? `\nLast pay: ${r.no} (${F.fd(r.from)} – ${F.fd(r.to)}) gross ${F.m(l.gross)}, net ${F.m(l.net)}` : ''}\nStill owed to you: ${F.m(owed)}\nAdvance balance: ${F.m(F.advBal(e.id))}${F.loanBal(e.id) ? '\nStaff loan: ' + F.m(F.loanBal(e.id)) : ''}`); };

  /* ---------- WAGE RUN ---------- */
  F.act.wrNew = () => { const d = today(), wk = F.addDays(d, -6); F.modal('New wage run', `<div class="row4">${F.fld('Type', F.sel('wr_t', ['Weekly', 'Fortnightly', 'Daily'], 'Weekly', { on: 'wrT' }))}${F.fld('From', F.inp('wr_f', wk, { type: 'date' }))}${F.fld('To', F.inp('wr_to', d, { type: 'date' }))}${F.fld('Pay date', F.inp('wr_d', d, { type: 'date' }))}</div><div class="pbar"><button class="btn p" data-act="wrLoad">Show employees</button></div><div id="wr_list"></div>`, `<button class="btn" data-act="close">Cancel</button><button class="btn p" data-act="wrBuild">Build run</button>`, 'lg'); };
  F.on.wrT = t => { const to = F.val('wr_to'); F.$('wr_f').value = t.value === 'Daily' ? to : F.addDays(to, t.value === 'Weekly' ? -6 : -13); };
  F.act.wrLoad = () => {
    const f = F.val('wr_f'), to = F.val('wr_to'); if (!f || f > to) return F.toast('Check the dates', 'err');
    const rows = F.rows('mst_employees').filter(e => (e.active !== false || (e.left && e.left >= f)) && (F.isWageWorker(e) || isWeekly(e) || F.doesPiece(e) || unpaidLogs(e.id, to).length)).map(e => { const a = (F.isWageWorker(e) && e.payType !== 'piece') || isWeekly(e) ? attUnpaid(e.id, f, to) : { days: 0, ot: 0, skipped: 0 }, lg = unpaidLogs(e.id, to), pc = F.sum(lg, l => l.amount), rate = F.rateOn(e, to);
      const basic = isWeekly(e) ? Math.round(a.wamt || 0) : pieceOnly(e) ? 0 : (a.amt != null ? a.amt : Math.round(a.days * rate));
      return { e, a, pc, lg, basic, act: a.days > 0 || pc > 0 }; });
    const attCell = x => x.a.cnt ? F.attText({ att: x.a.cnt, unmarked: x.a.unmarked, off: x.a.off }) : '';
    F.$('wr_list').innerHTML = `<div class="pbar"><button class="btn sm" data-act="wrPick" data-id="all">All</button><button class="btn sm" data-act="wrPick" data-id="none">None</button><button class="btn sm" data-act="wrPick" data-id="act">With activity</button></div>` + (rows.some(x => x.a.unmarked) ? '<div class="note w sm">⚠ Some working days have no attendance marked — they are paid as <b>not present</b>. Mark them in People & Payroll → Attendance first, then press "Show employees" again.</div>' : '') + F.table([['', x => `<input type="checkbox" class="wrc" value="${x.e.id}" data-act-flag="${x.act ? 1 : 0}" ${x.act ? 'checked' : ''}>`], ['Employee', x => `<b>${F.esc(x.e.name)}</b> ${F.payBadge(x.e)}`], ['Attendance', x => isWeekly(x.e) ? `<b>${x.a.worked} of ${x.a.wd} working days</b><br><small class="muted">${attCell(x)}${x.a.skipped ? ' · ' + x.a.skipped + ' day(s) already paid' : ''}</small>` : F.isWageWorker(x.e) && x.e.payType !== 'piece' ? `<b>${x.a.days} days</b><br><small class="muted">${attCell(x)}${x.a.skipped ? ' · ' + x.a.skipped + ' already paid' : ''}</small>` : '<small class="muted">—</small>'], ['OT hrs', x => pieceOnly(x.e) ? '' : (x.a.ot || ''), 'r'], ['Salary / wages', x => isWeekly(x.e) ? `${F.m(x.basic)}<br><small class="muted">${F.m(F.rateOn(x.e, to))} a week × ${x.a.worked}/${x.a.wd}${x.a.wkf !== 1 ? ' × ' + x.a.wkf + ' wk' : ''}</small>` : pieceOnly(x.e) ? '<small class="muted">salary paid in its own run</small>' : x.basic ? F.m(x.basic) + `<br><small class="muted">${x.a.days} × ${F.m(F.rateOn(x.e, to))}</small>` : '—', 'r'], ['Piece work', x => x.pc ? F.m(x.pc) + `<br><small class="muted">${x.lg.length} entries${x.lg.some(l => l.date < f) ? ', some before ' + F.fd(f) : ''}</small>` : '—', 'r'], ['Will pay', x => pieceOnly(x.e) ? (x.pc ? '<b>piece work only</b> — salary, OT, advance & loan in Monthly / Daily salaries' : 'nothing') : (x.basic && x.pc ? (isWeekly(x.e) ? 'weekly salary' : 'days') + ' + piece' : x.basic ? (isWeekly(x.e) ? 'weekly salary' : 'days') : x.pc ? 'piece' : 'nothing')]], rows, { filter: false, empty: 'No wage workers or piece workers.' });
  };
  F.act.wrPick = v => F.$$('.wrc').forEach(x => x.checked = v === 'all' || (v === 'act' && x.dataset.actFlag === '1'));
  F.act.wrBuild = () => {
    const ids = F.$$('.wrc:checked').map(x => x.value); if (!ids.length) return F.toast('Show employees and tick at least one', 'err');
    const r = { kind: 'wage', type: F.val('wr_t'), from: F.val('wr_f'), to: F.val('wr_to'), date: F.val('wr_d') };
    r.lines = ids.map(id => { const e = F.emp(id), a = (F.isWageWorker(e) && e.payType !== 'piece') || isWeekly(e) ? attUnpaid(id, r.from, r.to) : { days: 0, ot: 0 }, wk = isWeekly(e), lg = unpaidLogs(id, r.to); return newLine(e, r, { days: wk ? a.worked : a.days, daysB: wk ? a.worked : a.days, amtB: a.cnt ? (wk ? a.wamt : a.amt) : undefined, dates: a.dates || [], wd: wk ? a.wd : undefined, wkf: wk ? a.wkf : undefined, dayv: wk ? a.dayv : undefined, att: a.cnt, unmarked: a.unmarked || 0, off: a.off || 0, otHrs: pieceOnly(e) ? 0 : a.ot, piece: F.sum(lg, l => l.amount), logs: lg.map(l => l.id), pieceOps: Object.entries(F.by(lg, l => (F.get('mst_operations', l.op) || {}).name || '?')).map(([n, ls]) => n + ' ' + F.sum(ls, l => l.pairs) + ' prs') }); });
    F.run('wrB', t => { r.no = t.no('WR'); r.status = 'draft'; F.S._open = t.put('pay_runs', r).id; }, 'Draft wage run built — check and post').then(ok => { if (ok) { F.close(); F.st('payroll').tab = 'wage'; F.render(); F.act.runOpen(F.S._open); } });
  };

  /* ---------- MONTHLY RUN ---------- */
  F.act.msNew = () => { const m = today().slice(0, 7); F.modal('Monthly salaries', `<div class="row3">${F.fld('Month', `<input type="month" id="ms_m" value="${m}">`)}${F.fld('Pay date', F.inp('ms_d', F.monthEnd(today()), { type: 'date' }))}</div><p class="muted sm">No-pay days come from attendance (absent / no-pay leave / half days). No-pay deduction = salary ÷ ${{ calendar: 'days in the month', working: 'working days of the month', 30: '30' }[F.setting('noPayBasis')]} × days (Settings). Advance instalment and staff-loan instalment are filled in and can be changed.</p>`, `<button class="btn" data-act="close">Cancel</button><button class="btn p" data-act="msBuild">Build</button>`); };
  F.act.msBuild = () => {
    const m = F.val('ms_m'), from = m + '-01', to = F.monthEnd(from), inRun = new Set(F.rows('pay_runs').filter(r => r.kind === 'monthly' && r.status !== 'cancelled' && r.from === from).flatMap(r => (r.lines || []).map(l => l.emp)));
    const elig = F.rows('mst_employees').filter(e => e.payType === 'monthly' && (e.active !== false || (e.left && e.left >= from)) && !(F.empJoin(e) && F.empJoin(e) > to) && !(e.left && e.left < from)), emps = elig.filter(e => !inRun.has(e.id));
    if (elig.length && !emps.length) return F.toast('Everyone is already in a monthly run for ' + m + ' — nobody can be paid twice. Cancel that run first if it is wrong.', 'err');
    if (!emps.length) return F.toast('No monthly-salaried employees', 'err');
    if (inRun.size && !F.ask(inRun.size + ' employee(s) are already in a monthly run for ' + m + ' and are left out. Make a run for the other ' + emps.length + ' (' + emps.map(e => e.name).join(', ') + ')?')) return;
    const r = { kind: 'monthly', type: 'Monthly', from, to, date: F.val('ms_d') };
    r.lines = emps.map(e => { const a = attUnpaid(e.id, from, to), pro = F.proMonth(e, from, to); return newLine(e, r, { nopay: a.nopay, otHrs: a.ot, pro: pro || undefined, att: a.cnt }); });
    F.run('msB', t => { r.no = t.no('MS'); r.status = 'draft'; F.S._open = t.put('pay_runs', r).id; }, 'Draft monthly run built — check and post').then(ok => { if (ok) { F.close(); F.st('payroll').tab = 'monthly'; F.render(); F.act.runOpen(F.S._open); } });
  };

  /* ---------- run editor (draft → post → pay) ---------- */
  const chargeSel = (l, i, edit) => { const jobs = F.openJobs(); if (!edit) return F.esc(F.CHARGE[l.charge] ? F.CHARGE[l.charge].split(' (')[0] : l.charge === 'split' ? 'Split over jobs' : F.jno(l.charge)); return `<select class="rn" data-i="${i}" data-k="charge" style="max-width:150px">${Object.entries(F.CHARGE).map(([k, v]) => `<option value="${k}" ${l.charge === k ? 'selected' : ''}>${v.split(' (')[0]}</option>`).join('')}${jobs.length ? `<option value="split" ${l.charge === 'split' ? 'selected' : ''}>Split over jobs (%)</option>` + jobs.map(j => `<option value="${j.id}" ${l.charge === j.id ? 'selected' : ''}>Job ${j.no}</option>`).join('') : ''}</select>`; };
  F.act.runOpen = id => {
    const r = norm(F.get('pay_runs', id)), draft = r.status === 'draft', mon = r.kind === 'monthly', wage = r.kind === 'wage';
    const ed = (k, l, i, money) => draft ? `<input class="rn r" data-i="${i}" data-k="${k}" type="number" step="any" value="${money ? (l[k] ? F.dc(l[k]) : '') : (l[k] || '')}" style="width:72px">` : (money ? F.m(l[k] || 0) : (l[k] || ''));
    const T = k => F.m(F.sum(r.lines, l => l[k] || 0)), jobs = F.openJobs();
    F.modal(KINDS[r.kind] + ' ' + r.no + ' · ' + r.type + ' · ' + F.fd(r.from) + ' – ' + F.fd(r.to) + ' · ' + r.status, `<div class="tw"><table class="grid"><thead><tr><th>Employee</th>${mon ? '<th class="r">Salary</th><th class="r">No-pay days</th>' : '<th class="r">Days</th><th class="r">Rate</th>'}<th class="r">Basic</th>${wage ? '<th class="r">Piece</th>' : ''}<th class="r">OT hrs</th><th class="r">OT</th><th class="r">Bonus</th><th class="r">Gross</th><th class="r">EPF 8%</th><th class="r">Advance</th><th class="r">Loan</th><th class="r">Other</th><th class="r">Net</th><th>Charge to</th><th class="r">Paid</th></tr></thead><tbody>
      ${r.lines.map((l, i) => { const e = F.emp(l.emp) || {}; return `<tr><td><b>${F.esc(e.name)}</b> ${F.payBadge(e)}<br><small class="muted">${l.pieceOnly ? '<b>piece work only</b> — salary, OT, advance &amp; loan in its own salary run · ' : ''}${l.att ? F.attText(l) + ' · ' : ''}${F.advBal(e.id) ? 'adv ' + F.m(F.advBal(e.id)) + ' ' : ''}${F.loanBal(e.id) ? 'loan ' + F.m(F.loanBal(e.id)) : ''}${l.pieceOps && l.pieceOps.length ? ' · ' + F.esc(l.pieceOps.join(', ')) : ''}</small></td>${mon ? `<td class="r">${F.m(l.rate)}${l.allow ? '<br><small>+' + F.m(l.allow) + '</small>' : ''}${l.pro ? '<br><small class="warn">' + F.esc(l.pro.note) + '</small>' : ''}</td><td class="r">${ed('nopay', l, i)}</td>` : `<td class="r">${e.payType === 'weekly' && wage ? (l.wd != null ? `${ed('days', l, i)}<br><small class="muted">of ${l.wd} days</small>` : `${l.weeks} wk`) : (F.isWageWorker(e) && e.payType !== 'piece') || r.kind === 'daily' ? ed('days', l, i) : '—'}</td><td class="r">${l.pieceOnly ? '<small class="muted">piece only</small>' : F.m(l.rate) + (e.payType === 'weekly' && wage ? '<br><small class="muted">a week</small>' : F.isWageWorker(e) || r.kind === 'daily' ? '<br><small class="muted">a day</small>' : '')}</td>`}<td class="r">${F.m(l.basic)}</td>${wage ? `<td class="r">${F.m(l.piece)}</td>` : ''}<td class="r">${l.pieceOnly ? '—' : ed('otHrs', l, i)}</td><td class="r">${F.m(l.ot)}</td><td class="r">${ed('bonus', l, i, 1)}</td><td class="r"><b>${F.m(l.gross)}</b></td><td class="r">${F.m(l.epfEmp)}</td><td class="r">${ed('adv', l, i, 1)}</td><td class="r">${ed('loan', l, i, 1)}</td><td class="r">${ed('other', l, i, 1)}</td><td class="r"><b class="${l.net < 0 ? 'bad' : ''}">${F.m(l.net)}</b></td><td>${chargeSel(l, i, draft)}</td><td class="r">${F.m(l.paid || 0)}</td></tr>`; }).join('')}</tbody>
      <tfoot><tr><td>Total</td>${mon ? '<td></td><td></td>' : `<td class="r">${F.qf(F.sum(r.lines, l => l.days || 0))}</td><td></td>`}<td class="r">${T('basic')}</td>${wage ? `<td class="r">${T('piece')}</td>` : ''}<td></td><td class="r">${T('ot')}</td><td class="r">${T('bonus')}</td><td class="r">${T('gross')}</td><td class="r">${T('epfEmp')}</td><td class="r">${T('adv')}</td><td class="r">${T('loan')}</td><td class="r">${T('other')}</td><td class="r">${T('net')}</td><td></td><td class="r">${T('paid')}</td></tr></tfoot></table></div>
      <p class="muted sm">Employer EPF 12% ${T('epfCo')} · ETF 3% ${T('etf')} are company costs. EPF base ${F.setting('epfOtBonus') ? 'includes' : 'excludes'} OT and bonus (Settings). Piece work was already charged to its jobs when it was entered.</p>
      ${draft && jobs.length ? `<div class="alloc" id="rn_split"><b>Split over jobs (for lines charged "Split")</b><div class="row4">${jobs.map(j => F.fld(j.no, `<input class="rsp r" data-j="${j.id}" type="number" step="0.01" value="${((r.split || []).find(x => x.job === j.id) || {}).p || ''}" placeholder="%">`)).join('')}</div><small class="muted">Must total 100%.</small></div>` : ''}`,
      (draft ? `<button class="btn d edit" data-act="runDel" data-id="${id}">Delete draft</button><button class="btn edit" data-act="runRecalc" data-id="${id}">Recalculate</button><button class="btn p edit" data-act="runPost" data-id="${id}">Review & post</button>` : '')
      + (['posted', 'partial'].includes(r.status) ? `<button class="btn d edit" data-act="runCancel" data-id="${id}">Cancel run</button><button class="btn p edit" data-act="runPayGo2" data-id="${id}">Pay this run</button>` : '')
      + (r.status !== 'draft' && r.status !== 'cancelled' && r.payments && r.payments.length ? '' : '') + `<button class="btn" data-act="slips" data-id="${id}">Pay slips</button><button class="btn" data-act="runPrint" data-id="${id}">Print sheet</button><button class="btn" data-act="close">Close</button>`, 'xl');
  };
  const readRun = id => { const r = F.clone(F.get('pay_runs', id)); F.$$('.rn').forEach(x => { const l = r.lines[+x.dataset.i], k = x.dataset.k; if (k === 'charge') l.charge = x.value; else l[k] = ['bonus', 'adv', 'loan', 'other'].includes(k) ? F.c(x.value) : (parseFloat(x.value) || 0); }); r.lines.forEach(l => F.payCalc(l, F.emp(l.emp), r)); const sp = F.$$('.rsp').map(x => ({ job: x.dataset.j, p: parseFloat(x.value) || 0 })).filter(x => x.p > 0); if (F.$$('.rsp').length) r.split = sp; return r; };
  F.act.runRecalc = id => { const r = readRun(id); F.run('runR', t => { t.put('pay_runs', r); }, false).then(ok => { if (ok) F.act.runOpen(id); }); };
  F.act.runDel = id => { if (F.ask('Delete this draft?')) F.run('runD', t => { t.del('pay_runs', id); }, 'Deleted').then(ok => { if (ok) { F.close(); F.render(); } }); };

  /* posting one run: one journal entry + job allocations of lines charged to jobs */
  F.wageShares = (eid, from, to) => {
    const logs = F.live('prd_logs').filter(l => l.emp === eid && l.date >= from && l.date <= to && (F.job(l.job) || {}).status === 'open'), m = {};
    logs.forEach(l => { const k = l.job + '#' + F.key(l.item, l.variant); m[k] = (m[k] || 0) + l.amount; });
    let sh = Object.entries(m).map(([k, v]) => { const [job, art] = k.split('#'); return { job, art, p: v }; });
    if (!sh.length) sh = F.rows('prd_jobs').filter(j => j.status === 'open' && j.date <= to).map(j => ({ job: j.id, p: Math.max(1, j.pairs || 0) }));
    return sh.length ? sh : null;
  };
  F.txPostRun = (t, r) => {
    const jl = [], recs = [];
    if (F.sum(r.lines, l => (l.gross || 0) + (l.other || 0)) <= 0) throw new Error('Nothing to pay in this run — every line is 0. ' + (r.kind === 'wage' ? 'Weekly and daily pay come from attendance: mark the days in People & Payroll → Attendance, then press Recalculate (or build the run again).' : 'Check the lines.'));
    if (r.lines.some(l => l.charge === 'split')) { const tot = Math.round(F.sum(r.split || [], x => x.p) * 100); if (tot !== 10000) throw new Error('Split over jobs must total 100% (now ' + tot / 100 + '%)'); }
    if (r.kind !== 'monthly') r.lines.forEach(l => { if (!((l.days || 0) > 0)) return; const e = F.emp(l.emp), paid = paidDates(l.emp, r.id), mine = Array.isArray(l.dates) && !(l.daysB != null && l.days > l.daysB) ? l.dates : (() => { const x = []; for (let d = r.from; d <= r.to; d = F.addDays(d, 1)) x.push(d); return x; })(), twice = mine.filter(d => paid.has(d));
      if (twice.length) throw new Error((e || {}).name + ' was already paid for ' + twice.slice(0, 5).map(F.fd).join(', ') + (twice.length > 5 ? ' …' : '') + ' in another run. Remove those days (or build the run again) — nobody is paid twice for a day.'); });
    if (r.kind === 'monthly') r.lines.forEach(l => { const other = F.rows('pay_runs').find(x => x.id !== r.id && x.kind === 'monthly' && !['cancelled', 'draft'].includes(x.status) && x.from === r.from && (x.lines || []).some(y => y.emp === l.emp)); if (other) throw new Error(F.ename(l.emp) + ' is already paid for ' + r.from.slice(0, 7) + ' in ' + other.no + '. Remove the line, or cancel ' + other.no + ' first.'); });
    r.lines.forEach(l => {
      const e = F.emp(l.emp), nm = e.name;
      if ((l.adv || 0) > F.advBal(e.id)) throw new Error(nm + ': advance recovery is more than the advance balance (' + F.m(F.advBal(e.id)) + ')');
      if ((l.loan || 0) > F.loanBal(e.id)) throw new Error(nm + ': loan deduction is more than the loan balance (' + F.m(F.loanBal(e.id)) + ')');
      if (l.net < 0) throw new Error(nm + ': deductions are more than gross pay');
      F.live('prd_logs').filter(x => (l.logs || []).includes(x.id)).forEach(x => { if (x.run) throw new Error('A piece-work entry of ' + nm + ' is already paid in another run'); });
      const bA = F.payAcc(e, 'basic', l.charge), oA = F.payAcc(e, 'ot', l.charge), eA = F.payAcc(e, 'epf', l.charge);
      jl.push({ a: bA, dr: l.basic, e: e.id }, { a: '2210', dr: l.piece || 0, e: e.id }, { a: oA, dr: l.ot + (l.bonus || 0), e: e.id }, { a: eA, dr: l.epfCo + l.etf, e: e.id }, { a: '2100', cr: l.epfEmp + l.epfCo + l.etf }, { a: '1250', cr: l.adv || 0, e: e.id }, { a: '1255', cr: l.loan || 0, e: e.id }, { a: '4100', cr: l.other || 0, memo: 'Deduction ' + nm }, { a: '2200', cr: l.net, e: e.id });
      let shares = l.charge === 'split' ? r.split : (F.job(l.charge) ? [{ job: l.charge, p: 100 }] : null);
      /* direct production pay with no job chosen goes to the jobs the person worked on (piece entries of the period, per article),
         otherwise to the jobs open in the period by pairs — so direct labour is never left outside job cost.
         Monthly staff are already in the daily fixed rate (when that is on), so they are left alone. */
      if (!shares && (l.charge || 'direct') === 'direct' && F.setting('autoWageAlloc') !== false && !(e.payType === 'monthly' && F.absorbedHeads().includes(bA))) shares = F.wageShares(e.id, r.from, r.to);
      if (shares) [[bA, l.basic], [oA, l.ot + (l.bonus || 0)], [eA, l.epfCo + l.etf]].forEach(([head, amt]) => { if (!amt) return; F.split(amt, shares.map(x => x.p)).forEach((a, k) => { if (a) recs.push({ job: shares[k].job, art: shares[k].art || '', head, amount: a }); }); });
    });
    if (r.kind === 'monthly') F.S._fxMonth = r.from.slice(0, 7);   /* the month these salaries belong to (clears that month's daily accrual) */
    let je; try { je = t.post({ date: r.date || r.to, narr: KINDS[r.kind] + ' ' + r.no + ' (' + r.type + ') ' + F.fd(r.from) + ' – ' + F.fd(r.to), src: { t: 'payroll', id: r.id, no: r.no }, lines: jl }); } finally { delete F.S._fxMonth; }
    if (recs.length) { const m = {}; recs.forEach(x => { const k = x.job + '#' + x.head + '#' + (x.art || ''); m[k] = (m[k] || 0) + x.amount; }); F.txAllocateLines(t, je, Object.keys(m).map(k => { const [job, head, art] = k.split('#'); return { job, head, art, amount: m[k] }; }), 'labour of ' + r.no); }
    r.lines.forEach(l => F.live('prd_logs').filter(x => (l.logs || []).includes(x.id)).forEach(x => t.put('prd_logs', Object.assign(F.clone(x), { run: r.id }))));
    Object.assign(r, { status: 'posted', je: je.id, payments: r.payments || [] });
    t.note(`<h3>${KINDS[r.kind]} ${r.no}</h3><p>${r.lines.length} employees · gross <b>${F.rs(F.sum(r.lines, l => l.gross))}</b> · net to pay <b>${F.rs(F.sum(r.lines, l => l.net))}</b> · advance recovered ${F.m(F.sum(r.lines, l => l.adv || 0))} · loan recovered ${F.m(F.sum(r.lines, l => l.loan || 0))} · EPF/ETF ${F.m(F.sum(r.lines, l => l.epfEmp + l.epfCo + l.etf))}${recs.length ? ' · ' + F.m(F.sum(recs, x => x.amount)) + ' charged to jobs' : ''}</p>`);
    t.put('pay_runs', r); t.audit('post', 'pay_runs', r.no, F.m(F.sum(r.lines, l => l.net)));
    return je;
  };
  F.act.runPost = id => F.run('runP', t => { F.txPostRun(t, readRun(id)); }, 'Posted — pay it from "Pay & issue"').then(ok => { if (ok) F.act.runOpen(id); });

  /* paying: per employee FIFO over their open run lines */
  const txPay = (t, empIds, date, acc, method, ref, onlyRun) => {
    const jl = []; let tot = 0; const changed = {};
    empIds.forEach(eid => {
      let left = onlyRun ? null : -F.drBal({ e: eid, a: '2200' });
      const pend = t.ops.filter(o => o.col === 'pay_runs' && !o.del).map(o => o.rec), all = F.rows('pay_runs').filter(r => !pend.some(p => p.id === r.id)).concat(pend);
      all.filter(r => ['posted', 'partial'].includes(r.status) && (!onlyRun || r.id === onlyRun)).sort((a, b) => a.to.localeCompare(b.to)).forEach(r0 => { const r = changed[r0.id] || (changed[r0.id] = F.clone(r0)); r.lines.forEach(l => { if (l.emp !== eid) return; const due = l.net - (l.paid || 0); if (due <= 0) return; const x = left == null ? due : Math.min(due, left); if (x <= 0) return; l.paid = (l.paid || 0) + x; r._t = 1; if (left != null) left -= x; jl.push({ a: '2200', dr: x, e: eid }); tot += x; }); });
    });
    if (!tot) throw new Error('Nothing to pay');
    jl.push({ a: acc, cr: tot });
    const no = t.no('SP'), je = t.post({ date, narr: 'Salary / wage payment ' + no + ' (' + method + (ref ? ' ' + ref : '') + ') — ' + empIds.length + ' staff', src: { t: 'paypay', id: no, no }, lines: jl });
    Object.values(changed).filter(r => r._t).forEach(r => { delete r._t; r.payments = (r.payments || []).concat([{ no, date, acc, method, ref, je: je.id }]); r.status = r.lines.every(l => (l.paid || 0) >= l.net) ? 'paid' : 'partial'; t.put('pay_runs', r); });
    t.audit('pay', 'pay_runs', no, F.m(tot)); return tot;
  };
  F.act.runPayGo2 = id => { F.modal('Pay ' + F.get('pay_runs', id).no, `<div class="row3">${F.fld('Date', F.inp('rp_d', today(), { type: 'date' }))}${F.fld('Method', F.sel('rp_m', [['cash', 'Cash'], ['bank', 'Bank transfer'], ['cheque', 'Cheque']], 'cash'))}${F.fld('From', `<select id="rp_acc">${F.accOpts(a => a.kind === 'cash' || a.kind === 'bank')}</select>`)}</div>${F.fld('Reference', F.inp('rp_ref', ''))}`, `<button class="btn" data-act="close">Cancel</button><button class="btn p" data-act="runPayGo3" data-id="${id}">Pay everyone in this run</button>`); };
  F.act.runPayGo3 = id => F.run('rpay', t => { const r = F.get('pay_runs', id); txPay(t, [...new Set(r.lines.filter(l => l.net - (l.paid || 0) > 0).map(l => l.emp))], F.val('rp_d'), F.val('rp_acc'), F.val('rp_m'), F.val('rp_ref'), id); }, 'Paid').then(ok => { if (ok) { F.close(); F.render(); } });
  F.on.piAll = t => { F.$$('.pic').forEach(x => x.checked = t.checked); F.on.piSel(); };
  F.on.piSel = () => { const x = F.$$('.pic:checked'); F.$('pi_sel').textContent = x.length ? x.length + ' ticked · ' + F.m(F.sum(x, y => +y.dataset.a)) : ''; };
  F.act.piPay = () => { const ids = F.$$('.pic:checked').map(x => x.value); if (!ids.length) return F.toast('Tick employees', 'err'); F.run('pipay', t => { txPay(t, ids, F.val('pi_d'), F.val('pi_acc'), F.val('pi_m'), F.val('pi_ref')); }, 'Paid').then(ok => { if (ok) F.render(); }); };
  const NOTES = [500000, 200000, 100000, 50000, 10000, 5000, 2000, 1000, 500, 200, 100];
  F.act.piSheet = kind => {
    const ids = F.$$('.pic:checked').map(x => x.value), list = (ids.length ? ids : F.$$('.pic').map(x => x.value)).map(id => ({ e: F.emp(id), due: -F.drBal({ e: id, a: '2200' }) })); if (!list.length) return F.toast('Nobody to list', 'err');
    if (kind === 'coins') { const tot = NOTES.map(() => 0); const rows = list.map(x => { let v = x.due; const c = NOTES.map((n, i) => { const k = Math.floor(v / n); v -= k * n; tot[i] += k; return k; }); return `<tr><td>${F.esc(x.e.name)}</td><td class="r">${F.m(x.due)}</td>${c.map(k => `<td class="r">${k || ''}</td>`).join('')}<td class="r">${v ? F.m(v) : ''}</td></tr>`; }).join(''); return F.print('CASH DENOMINATION SHEET', `<p>${F.fd(F.val('pi_d'))}</p><table><tr><th>Employee</th><th class="r">Amount</th>${NOTES.map(n => `<th class="r">${n / 100}</th>`).join('')}<th class="r">Cents</th></tr>${rows}<tr class="tot"><td>Total</td><td class="r">${F.m(F.sum(list, x => x.due))}</td>${tot.map(k => `<td class="r">${k}</td>`).join('')}<td></td></tr></table><p>Cash to draw from the bank: <b>Rs ${F.m(F.sum(list, x => x.due))}</b></p>`); }
    if (kind === 'bank') return F.print('BANK TRANSFER LIST', `<p>${F.fd(F.val('pi_d'))} · from ${F.esc((F.acct(F.val('pi_acc')) || {}).name || '')}</p><table><tr><th>#</th><th>Employee</th><th>NIC</th><th>Bank & account</th><th class="r">Amount</th></tr>${list.map((x, i) => `<tr><td>${i + 1}</td><td>${F.esc(x.e.name)}</td><td>${F.esc(x.e.nic || '')}</td><td>${F.esc(x.e.bank || '— missing —')}</td><td class="r">${F.m(x.due)}</td></tr>`).join('')}<tr class="tot"><td colspan="4">Total</td><td class="r">${F.m(F.sum(list, x => x.due))}</td></tr></table>${F.printExtras(F.sum(list, x => x.due))}<div class="sig"><div>Prepared</div><div>Checked</div><div>Authorised</div></div>`);
    F.print('PAY SHEET', `<p>${F.fd(F.val('pi_d'))}</p><table><tr><th>#</th><th>Employee</th><th>Category</th><th class="r">Amount</th><th style="width:30%">Signature</th></tr>${list.map((x, i) => `<tr><td>${i + 1}</td><td>${F.esc(x.e.name)}</td><td>${F.PAYSHORT[x.e.payType]}</td><td class="r">${F.m(x.due)}</td><td style="height:28px"></td></tr>`).join('')}<tr class="tot"><td colspan="3">Total</td><td class="r">${F.m(F.sum(list, x => x.due))}</td><td></td></tr></table>`);
  };
  F.act.runCancel = id => { const r = F.get('pay_runs', id); if (!F.ask('Cancel ' + r.no + '? Payments made for it are reversed too.')) return; F.run('runC', t => { (r.payments || []).forEach(p => { const je = F.get('acc_journal', p.je); if (je && !je.void) { const others = F.rows('pay_runs').filter(x => x.id !== id && (x.payments || []).some(y => y.je === p.je)); if (others.length) throw new Error('Payment ' + p.no + ' also paid ' + others.map(x => x.no).join(', ') + '. Cancel those runs first or pay back through a voucher.'); t.voidJe(p.je); } }); t.voidJe(r.je); F.live('prd_logs').filter(x => x.run === id).forEach(x => t.put('prd_logs', Object.assign(F.clone(x), { run: '' }))); t.put('pay_runs', Object.assign(F.clone(r), { status: 'cancelled' })); t.audit('cancel', 'pay_runs', r.no); }, 'Cancelled').then(ok => { if (ok) { F.close(); F.render(); } }); };

  /* ---------- DAILY SALARY (posted and paid at once) ---------- */
  F.act.dsNew = () => {
    const emps = F.rows('mst_employees').filter(e => e.active !== false && e.payType === 'dailysal'); if (!emps.length) return F.toast('No daily-salaried employees (set the pay category on the employee)', 'err');
    F.modal('Daily salary', `<div class="row3">${F.fld('Employee', F.combo('ds_e', emps.map(e => ({ v: e.id, l: e.name, s: F.m(e.rate) + '/day' })), '', { on: 'dsUpd' }))}${F.fld('From', F.inp('ds_f', today(), { type: 'date', on: 'dsUpd' }))}${F.fld('To', F.inp('ds_t', today(), { type: 'date', on: 'dsUpd' }))}</div>
      <div class="row4">${F.fld('Days', F.inp('ds_days', '1', { type: 'number', step: '0.5', on: 'dsCalc' }))}${F.fld('OT hours', F.inp('ds_ot', '', { type: 'number', on: 'dsCalc' }))}${F.fld('Bonus', F.inp('ds_b', '', { type: 'number', on: 'dsCalc' }))}${F.fld('Charge to', `<select id="ds_c">${Object.entries(F.CHARGE).map(([k, v]) => `<option value="${k}">${v.split(' (')[0]}</option>`).join('')}${F.openJobs().map(j => `<option value="${j.id}">Job ${j.no}</option>`).join('')}</select>`)}</div>
      <div class="row4">${F.fld('Advance recovery', F.inp('ds_adv', '', { type: 'number', on: 'dsCalc' }))}${F.fld('Loan recovery', F.inp('ds_loan', '', { type: 'number', on: 'dsCalc' }))}${F.fld('Other deduction', F.inp('ds_oth', '', { type: 'number', on: 'dsCalc' }))}${F.fld('Paid from', `<select id="ds_acc">${F.accOpts(a => a.kind === 'cash' || a.kind === 'bank')}</select>`)}</div>
      <div id="ds_box" class="note"></div>`, `<button class="btn" data-act="close">Cancel</button><button class="btn p" data-act="dsSave">Review & pay</button>`, 'lg');
  };
  const dsRun = () => { const e = F.emp(F.val('ds_e')); if (!e) return null; const r = { kind: 'daily', type: 'Daily salary', from: F.val('ds_f'), to: F.val('ds_t'), date: F.val('ds_t') }; const l = { emp: e.id, cat: e.payType, days: parseFloat(F.val('ds_days')) || 0, otHrs: parseFloat(F.val('ds_ot')) || 0, bonus: F.c(F.val('ds_b')), adv: F.c(F.val('ds_adv')), loan: F.c(F.val('ds_loan')), other: F.c(F.val('ds_oth')), charge: F.val('ds_c'), paid: 0 }; const at = attUnpaid(e.id, r.from, r.to); if (at.rec) Object.assign(l, { daysB: at.days, amtB: at.amt, dates: at.dates }); F.payCalc(l, e, r); r.lines = [l]; return { e, r, l }; };
  F.on.dsUpd = () => { const e = F.emp(F.val('ds_e')); if (!e) return; const a = attUnpaid(e.id, F.val('ds_f'), F.val('ds_t')); if (a.rec) F.$('ds_days').value = a.days; F.$('ds_ot').value = a.ot || ''; F.$('ds_c').value = e.target || 'direct'; const x = dsRun(); F.$('ds_adv').value = F.advBal(e.id) ? F.dc(advDefault(e, x.l.net)) : ''; F.$('ds_loan').value = F.loanBal(e.id) ? F.dc(loanDefault(e, x.l.net)) : ''; F.on.dsCalc(); };
  F.on.dsCalc = () => { const x = dsRun(); if (!x) return; const { e, l } = x, ab = F.advBal(e.id), lb = F.loanBal(e.id); F.$('ds_box').innerHTML = `${l.days} days × ${F.m(l.rate)} = <b>${F.m(l.basic)}</b>${l.ot ? ' + OT ' + F.m(l.ot) : ''}${l.bonus ? ' + bonus ' + F.m(l.bonus) : ''} = gross <b>${F.m(l.gross)}</b> − EPF ${F.m(l.epfEmp)} − advance ${F.m(l.adv)} − loan ${F.m(l.loan)}${l.other ? ' − other ' + F.m(l.other) : ''} = <b>net ${F.m(l.net)}</b>${ab ? ` · advance ${F.m(ab)} → ${F.m(ab - l.adv)}` : ''}${lb ? ` · loan ${F.m(lb)} → ${F.m(lb - l.loan)}` : ''}`; };
  /* 👥 DAILY SALARIES — ALL AT ONCE (v3.18): every daily-salaried person with their unpaid attendance in the dates, one save */
  F.act.dsBatch = () => {
    const emps = F.rows('mst_employees').filter(e => e.active !== false && e.payType === 'dailysal'); if (!emps.length) return F.toast('No daily-salaried employees (set the pay category on the employee)', 'err');
    F.modal('👥 Daily salaries — all at once', `<div class="row4">${F.fld('From', F.inp('db_f', today(), { type: 'date', on: 'dbLoad' }))}${F.fld('To', F.inp('db_t', today(), { type: 'date', on: 'dbLoad' }))}${F.fld('Paid from', `<select id="db_acc">${F.accOpts(a => a.kind === 'cash' || a.kind === 'bank')}</select>`)}${F.fld('', '<button class="btn" data-act="dbLoad">↻ Load attendance</button>')}</div><div id="db_box"></div>`,
      `<button class="btn" data-act="close">Cancel</button><button class="btn p" data-act="dbSave">Pay ticked</button>`, 'xl'); F.act.dbLoad(); };
  const dbLine = (e, f, to, o) => { o = o || {}; const r = { kind: 'daily', type: 'Daily salary', from: f, to, date: to }, at = attUnpaid(e.id, f, to), days = o.days != null ? o.days : at.days;
    const l = { emp: e.id, cat: e.payType, days, otHrs: o.ot != null ? o.ot : at.ot || 0, bonus: o.bonus || 0, adv: 0, loan: 0, other: o.other || 0, charge: o.charge || e.target || 'direct', paid: 0 };
    if (at.rec) Object.assign(l, { daysB: at.days, amtB: at.amt, dates: at.dates }); F.payCalc(l, e, r);
    l.adv = o.adv != null ? o.adv : F.advBal(e.id) ? advDefault(e, l.net) : 0; F.payCalc(l, e, r); l.loan = o.loan != null ? o.loan : F.loanBal(e.id) ? loanDefault(e, l.net) : 0; F.payCalc(l, e, r);
    r.lines = [l]; return { e, r, l, at }; };
  F.act.dbLoad = () => { const f = F.val('db_f'), to = F.val('db_t'), box = F.$('db_box'); if (!box) return; if (!f || f > to) { box.innerHTML = '<p class="bad">Check the dates</p>'; return; }
    const emps = F.rows('mst_employees').filter(e => e.active !== false && e.payType === 'dailysal'), X = emps.map(e => dbLine(e, f, to)); F.S._db = { f, to };
    const ch = l => `<select class="dbi" data-e="${l.emp}" data-k="charge">${Object.entries(F.CHARGE).map(([k, v]) => `<option value="${k}" ${l.charge === k ? 'selected' : ''}>${v.split(' (')[0]}</option>`).join('')}${F.openJobs().map(j => `<option value="${j.id}" ${l.charge === j.id ? 'selected' : ''}>Job ${j.no}</option>`).join('')}</select>`;
    const inp = (l, k, v, step) => `<input class="dbi r" style="width:80px" type="number" step="${step || '0.01'}" data-e="${l.emp}" data-k="${k}" value="${v || v === 0 && k === 'days' ? v : ''}">`;
    box.innerHTML = `<table class="grid"><tr><th><input type="checkbox" id="db_all" checked data-on="dbAll"></th><th>Employee</th><th>Attendance</th><th class="r">Days</th><th class="r">OT hrs</th><th class="r">Bonus</th><th class="r">Advance</th><th class="r">Loan</th><th>Charge to</th><th class="r">Net pay</th></tr>`
      + X.map(({ e, l, at }) => `<tr><td><input type="checkbox" class="dbc" value="${e.id}" ${l.days > 0 ? 'checked' : ''}></td><td><b>${F.esc(e.name)}</b><br><small class="muted">${F.m(F.rateOn(e, to))}/day${F.advBal(e.id) ? ' · advance ' + F.m(F.advBal(e.id)) : ''}${F.loanBal(e.id) ? ' · loan ' + F.m(F.loanBal(e.id)) : ''}</small></td><td><small>${at.rec ? F.attText(Object.assign({ att: at.cnt, unmarked: at.unmarked }, {})) : '<span class="bad">no attendance marked</span>'}${at.skipped ? ` · <span class="muted">${at.skipped} day${at.skipped > 1 ? 's' : ''} already paid</span>` : ''}</small></td><td>${inp(l, 'days', l.days, '0.5')}</td><td>${inp(l, 'ot', l.otHrs, '0.5')}</td><td>${inp(l, 'bonus', l.bonus && F.dc(l.bonus))}</td><td>${inp(l, 'adv', l.adv && F.dc(l.adv))}</td><td>${inp(l, 'loan', l.loan && F.dc(l.loan))}</td><td>${ch(l)}</td><td class="r"><b id="db_n_${e.id}">${F.m(l.net)}</b></td></tr>`).join('')
      + `<tr class="tot"><td></td><td colspan="8"><b>Total of ticked</b></td><td class="r"><b id="db_tot"></b></td></tr></table><p class="muted sm">Days come from attendance (days already paid are left out). Change any figure; each ticked person gets their own daily-salary record and payment.</p>`;
    F.$$('.dbi').forEach(x => x.addEventListener('input', dbRecalc)); F.$$('.dbc').forEach(x => x.addEventListener('change', dbRecalc)); dbRecalc(); };
  F.on.dbLoad = () => F.act.dbLoad();
  F.on.dbAll = el => { F.$$('.dbc').forEach(x => x.checked = el.checked); dbRecalc(); };
  const dbRead = eid => { const o = {}; F.$$('.dbi').filter(x => x.dataset.e === eid).forEach(x => { const k = x.dataset.k; o[k] = k === 'charge' ? x.value : k === 'days' || k === 'ot' ? (x.value === '' ? 0 : parseFloat(x.value) || 0) : F.c(x.value); }); return o; };
  const dbRecalc = () => { const { f, to } = F.S._db || {}; let tot = 0; F.$$('.dbc').forEach(c => { const e = F.emp(c.value), x = dbLine(e, f, to, dbRead(e.id)), n = F.$('db_n_' + e.id); if (n) n.textContent = F.m(x.l.net); if (c.checked) tot += x.l.net; }); const t = F.$('db_tot'); if (t) t.textContent = F.m(tot); };
  F.act.dbSave = () => F.run('dsb', t => { const { f, to } = F.S._db || {}; if (!f || f > to) throw new Error('Check the dates'); const acc = F.val('db_acc'), ids = F.$$('.dbc:checked').map(x => x.value); if (!ids.length) throw new Error('Tick at least one person'); const nos = [];
    ids.forEach(eid => { const e = F.emp(eid), x = dbLine(e, f, to, dbRead(eid)), r = x.r; if (!(x.l.days > 0)) throw new Error(e.name + ': enter the days (or untick)');
      const dup = F.rows('pay_runs').find(p => p.kind === 'daily' && !['cancelled', 'draft'].includes(p.status) && p.lines[0].emp === e.id && p.from <= r.to && p.to >= r.from); if (dup) throw new Error(e.name + ' was already paid ' + dup.no + ' for ' + F.fd(dup.from) + ' – ' + F.fd(dup.to) + '. Untick, or cancel that one first.');
      r.id = F.uid(); r.no = t.no('DS'); F.txPostRun(t, r); txPay(t, [e.id], r.to, acc, 'cash', '', r.id); nos.push(r.no); });
    t.note && t.note(`<h3>Daily salaries</h3><p>${nos.length} paid: ${nos.join(', ')}</p>`); }, 'Daily salaries paid').then(ok => { if (ok) { F.close(); F.st('payroll').tab = 'daily'; F.render(); } });
  F.act.dsSave = () => F.run('ds', t => {
    const x = dsRun(); if (!x) throw new Error('Choose the employee'); const { e, r } = x;
    if (!(x.l.days > 0)) throw new Error('Enter the days'); if (r.from > r.to) throw new Error('Check the dates');
    const dup = F.rows('pay_runs').find(p => p.kind === 'daily' && !['cancelled', 'draft'].includes(p.status) && p.lines[0].emp === e.id && p.from <= r.to && p.to >= r.from); if (dup) throw new Error(e.name + ' was already paid ' + dup.no + ' for ' + F.fd(dup.from) + ' – ' + F.fd(dup.to) + '. Cancel it first if it is wrong.');
    r.id = F.uid(); r.no = t.no('DS'); F.txPostRun(t, r); txPay(t, [e.id], r.to, F.val('ds_acc'), 'cash', '', r.id);
  }, 'Daily salary paid').then(ok => { if (ok) { F.close(); F.st('payroll').tab = 'daily'; F.render(); } });

  /* ---------- slips & sheets ---------- */
  F.act.slips = id => { const r = norm(F.get('pay_runs', id)), row = (a, b) => b ? `<tr><td>${a}</td><td class="r">${F.m(b)}</td></tr>` : ''; F.print('PAY SLIPS ' + r.no, `<style>.slip{border:1px dashed #888;padding:10px;margin:8px 0;page-break-inside:avoid}.slip table td{padding:2px 6px;border:0}</style>` + r.lines.map(l => { const e = F.emp(l.emp) || {}; return `<div class="slip"><b>${F.esc(e.name)}</b> (${F.esc(e.code || '')}) · ${F.PAYSHORT[e.payType]} · ${KINDS[r.kind]} ${r.no} · ${F.fd(r.from)} – ${F.fd(r.to)}<div style="display:flex;gap:30px"><table>${row(r.kind === 'monthly' ? 'Salary' + (l.allow ? ' + allowance' : '') + (l.nopay ? ' (less ' + l.nopay + ' no-pay days)' : '') : (l.days || 0) + ' days × ' + F.m(l.rate), l.basic)}${row('Piece work' + (l.pieceOps && l.pieceOps.length ? ' (' + l.pieceOps.join(', ') + ')' : ''), l.piece)}${row('Overtime ' + (l.otHrs || 0) + ' hrs', l.ot)}${row('Bonus', l.bonus)}<tr><td><b>Gross</b></td><td class="r"><b>${F.m(l.gross)}</b></td></tr></table><table>${row('EPF 8%', l.epfEmp)}${row('Advance recovered', l.adv)}${row('Staff loan', l.loan)}${row('Other', l.other)}<tr><td><b>NET PAY</b></td><td class="r"><b>Rs ${F.m(l.net)}</b></td></tr></table></div><small>Advance after: ${F.m(F.advBal(e.id))} · Loan after: ${F.m(F.loanBal(e.id))}</small></div>`; }).join('')); };
  F.act.runPrint = id => { const r = norm(F.get('pay_runs', id)); F.print(KINDS[r.kind].toUpperCase() + ' ' + r.no, `<p>${r.type} · ${F.fd(r.from)} – ${F.fd(r.to)}</p><table><tr><th>Employee</th><th class="r">Days / no-pay</th><th class="r">Basic</th><th class="r">Piece</th><th class="r">OT+Bonus</th><th class="r">Gross</th><th class="r">EPF</th><th class="r">Adv</th><th class="r">Loan</th><th class="r">Net</th><th>Signature</th></tr>${r.lines.map(l => `<tr><td>${F.esc(F.ename(l.emp))}</td><td class="r">${r.kind === 'monthly' ? (l.nopay || 0) : (l.days || 0)}</td><td class="r">${F.m(l.basic)}</td><td class="r">${F.m(l.piece || 0)}</td><td class="r">${F.m(l.ot + (l.bonus || 0))}</td><td class="r">${F.m(l.gross)}</td><td class="r">${F.m(l.epfEmp)}</td><td class="r">${F.m(l.adv || 0)}</td><td class="r">${F.m(l.loan || 0)}</td><td class="r"><b>${F.m(l.net)}</b></td><td></td></tr>`).join('')}<tr class="tot"><td>Total</td><td></td><td class="r">${F.m(F.sum(r.lines, l => l.basic))}</td><td class="r">${F.m(F.sum(r.lines, l => l.piece || 0))}</td><td></td><td class="r">${F.m(F.sum(r.lines, l => l.gross))}</td><td></td><td></td><td></td><td class="r">${F.m(F.sum(r.lines, l => l.net))}</td><td></td></tr></table>`); };
  F.act.epfPay = () => { const due = F.bal('2100'); if (due <= 0) return F.toast('Nothing payable'); F.modal('Remit EPF / ETF', `<div class="row3">${F.fld('Date', F.inp('ep_d', today(), { type: 'date' }))}${F.fld('Amount', F.inp('ep_a', F.dc(due), { type: 'number' }))}${F.fld('From', `<select id="ep_acc">${F.accOpts(a => a.kind === 'bank' || a.kind === 'cash')}</select>`)}</div>`, `<button class="btn" data-act="close">Cancel</button><button class="btn p" data-act="epfGo">Post</button>`); };
  F.act.epfGo = () => F.run('epf', t => { const a = F.c(F.val('ep_a')); if (!(a > 0) || a > F.bal('2100')) throw new Error('Amount must be between 0 and ' + F.m(F.bal('2100'))); const no = t.no('EPF'); t.post({ date: F.val('ep_d'), narr: 'EPF / ETF remittance ' + no, src: { t: 'epf', no }, lines: [{ a: '2100', dr: a }, { a: F.val('ep_acc'), cr: a }] }); }, 'Remitted').then(ok => { if (ok) { F.close(); F.render(); } });

  /* ======================= ADVANCES & STAFF LOANS ======================= */
  const KIND = { advance: 'Salary advance', loan: 'Staff loan', radv: 'Advance repaid (cash)', rloan: 'Loan repaid (cash)', wloan: 'Loan written off' };
  F.route('advances', {
    title: 'Advances & Staff Loans', render() {
      const emps = F.rows('mst_employees').filter(e => F.advBal(e.id) || F.loanBal(e.id) || e.active !== false).sort((a, b) => a.name.localeCompare(b.name));
      const list = F.rows('pay_advances').sort((a, b) => String(b.no || '').localeCompare(String(a.no || '')));
      return F.head('Advances & staff loans', `<button class="btn p" data-act="advNew" data-id="advance">+ Advance</button><button class="btn p" data-act="advNew" data-id="loan">+ Staff loan</button><button class="btn" data-act="advNew" data-id="radv">Cash repayment</button>`, 'Interest-free. Balances come straight from the ledger (1250 advances, 1255 loans), so they can never disagree. Recovery happens in the payroll run, never above the balance.')
        + `<div class="kpis">${F.kpi('Advances outstanding', F.rs(F.bal('1250')))}${F.kpi('Staff loans outstanding', F.rs(F.bal('1255')))}</div>`
        + F.table([['Employee', e => `<a href="#/ledgers?e=${e.id}">${F.esc(e.name)}</a>`], ['Advance', e => F.m(F.advBal(e.id)), 'r', rs => F.m(F.sum(rs, e => F.advBal(e.id)))], ['Loan', e => F.m(F.loanBal(e.id)), 'r', rs => F.m(F.sum(rs, e => F.loanBal(e.id)))], ['Instalment', e => F.m(F.sum(F.rows('pay_loans').filter(x => x.emp === e.id && x.status === 'active'), x => x.inst)), 'r']], emps.filter(e => F.advBal(e.id) || F.loanBal(e.id)), { empty: 'No advances or loans outstanding.' })
        + '<h3 style="margin-top:14px">Register</h3>' + F.table([['No', a => a.no], ['Date', a => F.fd(a.date)], ['Employee', a => F.esc(F.ename(a.emp))], ['Type', a => KIND[a.kind]], ['Amount', a => F.m(a.amount), 'r'], ['Note', a => F.esc(a.note || '')], ['', a => a.status === 'posted' ? `<button class="btn sm d edit" data-act="advCancel" data-id="${a.id}">Cancel</button>` : F.stBadge(a.status)]], list, { empty: 'Nothing yet.' });
    }
  });
  F.act.advNew = kind => F.modal(KIND[kind] || 'Repayment', `<div class="row3">${F.fld('Employee', F.combo('av_e', F.empItems(), ''))}${F.fld('Date', F.inp('av_d', today(), { type: 'date' }))}${F.fld('Type', F.sel('av_k', Object.entries(KIND), kind))}</div><div class="row3">${F.fld('Amount (Rs)', F.inp('av_a', '', { type: 'number' }))}${F.fld('Cash / bank account', `<select id="av_acc">${F.accOpts(a => a.kind === 'cash' || a.kind === 'bank')}</select>`)}${F.fld('Monthly instalment (loans)', F.inp('av_i', '', { type: 'number' }))}</div>${F.fld('Note', F.inp('av_n', ''))}`, `<button class="btn" data-act="close">Cancel</button><button class="btn p" data-act="advSave">Post</button>`, 'md');
  F.act.advSave = () => F.run('adv', t => {
    const emp = F.val('av_e'), kind = F.val('av_k'), amount = F.c(F.val('av_a')), acc = F.val('av_acc'), date = F.val('av_d'); if (!emp) throw new Error('Choose the employee'); if (!(amount > 0)) throw new Error('Enter the amount');
    const id = F.uid(), no = t.no('ADV'), src = { t: 'advance', id, no }, nm = F.ename(emp);
    const L = { advance: [{ a: '1250', dr: amount, e: emp }, { a: acc, cr: amount }], loan: [{ a: '1255', dr: amount, e: emp }, { a: acc, cr: amount }], radv: [{ a: acc, dr: amount }, { a: '1250', cr: amount, e: emp }], rloan: [{ a: acc, dr: amount }, { a: '1255', cr: amount, e: emp }], wloan: [{ a: '6900', dr: amount, memo: 'Loan written off ' + nm }, { a: '1255', cr: amount, e: emp }] }[kind];
    if ((kind === 'radv' && amount > F.advBal(emp)) || ((kind === 'rloan' || kind === 'wloan') && amount > F.loanBal(emp))) throw new Error('Amount is more than the balance');
    const je = t.post({ date, narr: KIND[kind] + ' ' + no + ' — ' + nm + (F.val('av_n') ? ' · ' + F.val('av_n') : ''), src, lines: L });
    t.put('pay_advances', { id, no, date, emp, kind, amount, acc, note: F.val('av_n'), je: je.id, status: 'posted' });
    if (kind === 'loan') t.put('pay_loans', { emp, adv: id, date, amount, inst: F.c(F.val('av_i')) || amount, status: 'active' });
    if ((kind === 'rloan' || kind === 'wloan') && F.loanBal(emp) - amount <= 0) F.rows('pay_loans').filter(x => x.emp === emp && x.status === 'active').forEach(x => t.put('pay_loans', Object.assign(F.clone(x), { status: 'closed' })));
    t.audit('post', 'pay_advances', no, F.m(amount));
  }, 'Posted').then(ok => { if (ok) { F.close(); F.render(); } });
  F.act.advCancel = id => { if (!F.ask('Cancel this entry?')) return; F.run('advC', t => { const a = F.get('pay_advances', id); if ((a.kind === 'advance' && F.advBal(a.emp) < a.amount) || (a.kind === 'loan' && F.loanBal(a.emp) < a.amount)) throw new Error('Part of it was already recovered in payroll. Cancel that payroll first or record a repayment.'); t.voidJe(a.je); t.put('pay_advances', Object.assign(F.clone(a), { status: 'cancelled' })); F.rows('pay_loans').filter(x => x.adv === id).forEach(x => t.put('pay_loans', Object.assign(F.clone(x), { status: 'cancelled' }))); }, 'Cancelled').then(() => F.render()); };
  /* close loans automatically when the balance reaches zero after payroll */
  F.hooks.afterCommit.push(ops => { if (!ops.some(o => o.col === 'pay_runs')) return; const close = F.rows('pay_loans').filter(x => x.status === 'active' && F.loanBal(x.emp) <= 0); if (close.length && F.canEdit()) F.db.commit(close.map(x => ({ col: 'pay_loans', rec: Object.assign(F.clone(x), { status: 'closed' }) }))).catch(() => { }); });
})(window.F);
