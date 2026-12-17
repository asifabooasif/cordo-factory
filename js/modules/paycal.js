/* ============================================================================
   PAY & CALENDAR FIXES (v3.26) — kept apart from payroll.js
   · "Mark all present" follows Working Days: on a holiday nobody is marked,
     on a half day everybody gets "Half day".
   · Days typed by hand in a daily salary / wage line are paid at the rate of the
     attended days (a rate change inside the dates is not lost).
   · The attendance sheet says which day it is (holiday / half day / working) and
     warns when someone is marked present on a holiday.
   ============================================================================ */
(F => {
  F.act.attAll = () => { const d = F.st('attendance').d, w = F.dayWeight ? F.dayWeight(d) : 1;
    if (!w) return F.toast((F.dayInfo(d).n || 'Holiday') + ' — a day off in Working Days, so nobody was marked. Mark only the people who really came (paid as work on a day off).', 'warn');
    F.$$('.att_s').forEach(x => { if (!x.value) x.value = w === .5 ? 'H' : 'P'; }); if (w === .5) F.toast('Half day in Working Days — marked as Half day', 'ok'); };
  const pc = F.payCalc; F.payCalc = (l, e, r) => { const out = pc(l, e, r);
    if (r && r.kind !== 'monthly' && !(e.payType === 'weekly' && r.kind === 'wage') && !l.pieceOnly && l.amtB != null && l.daysB > 0 && l.days !== l.daysB) { const b = Math.round(l.amtB / l.daysB * (l.days || 0)); if (b !== l.basic) return fix(l, e, r, b); }
    return out; };
  /* recompute totals after the basic was set (payCalc sets basic again, so put it back and redo the sums) */
  const fix = (l, e, r, b) => { const s = F.settings(); l.basic = b; l.gross = l.basic + l.ot + (l.bonus || 0) + (l.piece || 0); const base = e.epf ? (s.epfOtBonus ? l.gross : l.gross - l.ot - (l.bonus || 0)) : 0;
    l.epfEmp = Math.round(base * s.epfEmp / 100); l.epfCo = Math.round(base * s.epfCo / 100); l.etf = Math.round(base * s.etf / 100); l.net = l.gross - l.epfEmp - (l.adv || 0) - (l.loan || 0) - (l.other || 0); return l; };
  /* attendance sheet: holiday warning when someone is marked present */
  const AR = F.routes.attendance; if (AR) { const r0 = AR.render; AR.render = function () { let h = r0.apply(this, arguments); try { const s = F.st('attendance'); if (s.tab !== 'day' || !F.dayWeight) return h; const w = F.dayWeight(s.d), i = F.dayInfo(s.d);
      const tag = !w ? `<div class="note w sm">🏖 <b>${F.esc(i.n || 'Holiday')}</b> — a day off in Working Days. Weekly and monthly salaries are not cut for it; daily workers are paid only if you mark them present (work on a day off).</div>` : w === .5 ? '<div class="note sm">½ <b>Half day</b> in Working Days — "Mark all present" marks Half day.</div>' : '';
      if (tag) h = h.replace('<div class="pbar"><label>Date', tag + '<div class="pbar"><label>Date'); } catch (e) { } return h; }; }
  /* ---- HOLIDAY BLOCK (v3.26) — one guard for every screen, the mobile app and imports through the books:
     · attendance can't be marked on a day off in Working Days (clearing it is allowed)
     · production can't be entered dated on a day off (cancelling an old line is allowed)
     · a day can't be made a holiday while it already has attendance or production
     If the factory really worked that day, change the day to "Working" in Working Days first. */
  const isOff = d => !!(d && F.dayWeight && F.dayWeight(d) === 0), offName = d => (F.dayInfo(d).n || 'a holiday') + ' (' + (F.fd ? F.fd(d) : d) + ')';
  const marked = rows => Object.values(rows || {}).some(r => r && !['A', 'N'].includes(r.s || 'P')), any = rows => Object.keys(rows || {}).length > 0;
  F.holidayCheck = ops => { const bad = [];
    (ops || []).forEach(o => { if (!o.rec || o.del) return; const r = o.rec, old = F.get(o.col, r.id);
      if (o.col === 'pay_attendance' && isOff(r.date || r.id) && any(r.rows) && JSON.stringify((old || {}).rows || {}) !== JSON.stringify(r.rows)) bad.push(`${offName(r.date || r.id)} is a day off — attendance can't be marked (not even absent — it would cut pay for a holiday). If the factory worked that day, change it to "Working" in Working Days first.`);
      if (o.col === 'prd_logs' && r.status !== 'cancelled' && isOff(r.date) && (!old || old.date !== r.date)) bad.push(`${offName(r.date)} is a day off — production can't be entered on it. Check the date, or change the day to "Working" in Working Days first.`);
      if (o.col === 'pay_calendar' && r.days) Object.entries(r.days).forEach(([dd, v]) => { if (!v || v.w !== 0) return; const d = r.id + '-' + String(dd).padStart(2, '0'), was = ((old || {}).days || {})[dd]; if (was && was.w === 0) return;
        const a = F.get('pay_attendance', d), p = F.live('prd_logs').filter(l => l.date === d && l.status !== 'cancelled').length;
        if ((a && marked(a.rows)) || p) bad.push(`${F.fd ? F.fd(d) : d} already has ${a && marked(a.rows) ? 'attendance' : ''}${a && marked(a.rows) && p ? ' and ' : ''}${p ? p + ' production line(s)' : ''} — it can't be made a holiday. Clear those first, or leave it as a working day.`); }); });
    return bad; };
  F.hooks.guard = F.hooks.guard || []; F.hooks.guard.push(async ops => { const b = F.holidayCheck(ops); if (b.length) throw new Error(b[0]); });
})(window.F);
