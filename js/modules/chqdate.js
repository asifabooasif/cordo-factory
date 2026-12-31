/* A wrong year on a received cheque (v3.37.2).
   A cheque dated 6 months or more before it was received can't be banked — nearly always the year was typed or
   scanned wrong. New ones are stopped at save; old ones, and amounts a few rupees off a round figure, are shown by
   the System Brain. */
(F => {
  F.chqOldDate = c => c.kind === 'received' && !!c.chqDate && !!c.date && c.chqDate <= F.addDays(c.date, -180);
  F.chqDateIssues = () => { const L = F.rows('bnk_cheques').filter(c => F.chqOpen(c) && c.kind === 'received'), num = s => /^\d+$/.test(s || ''), out = [];
    L.forEach(c => { const n = k => num(c.no) && L.find(x => x !== c && x.bank === c.bank && x.party === c.party && num(x.no) && +x.no === +c.no + k), a = n(-1), b = n(1);
      if (F.chqOldDate(c)) return out.push({ c, sev: 'err', t: `dated ${F.fd(c.chqDate)}, long before it was received on ${F.fd(c.date)}${a && b ? `. The cheques before and after it (${a.no}, ${b.no}) are dated ${F.fd(a.chqDate)} and ${F.fd(b.chqDate)}` : ''}` });
      if (c.amount % 100000) { const r = Math.round(c.amount / 100000) * 100000; if (r && Math.abs(c.amount - r) <= 500) out.push({ c, sev: 'warn', t: `amount ${F.m(c.amount)}. Is it ${F.m(r)}?` }); } });
    return out; };
  const cc0 = F.controlCheck; F.controlCheck = ops => { const hit = cc0(ops); (ops || []).forEach(o => { const c = o.col === 'bnk_cheques' && !o.del && o.rec; if (c && c.status !== 'cancelled' && !F.get('bnk_cheques', c.id) && F.chqOldDate(c)) hit.push(['block', `Cheque ${c.no} is dated ${F.fd(c.chqDate)}, more than 6 months before it was received. The bank will not take it. Check the year on the cheque.`, 'chqYear']); }); return hit; };
  const scan0 = F.brainScan; if (scan0) F.brainScan = function () { const R = scan0.apply(this, arguments);
    try { const L = F.chqDateIssues(); if (!L.length) R.passed.push('Received cheques: dates and amounts look right'); else R.issues.push({ key: 'chq-date', sev: L.some(x => x.sev === 'err') ? 'err' : 'warn', area: 'money', t: `Check ${L.length} received cheque${L.length > 1 ? 's' : ''}: date or amount looks wrong`, what: 'Look at the paper cheque. A wrong year hides the cheque from the due-date list, so it can be forgotten.', list: L.map(x => `${x.c.no} ${x.c.bank || ''} · ${F.pname(x.c.party)} ${F.m(x.c.amount)}: ${x.t}`), go: 'cheques' }); } catch (e) { console.warn(e); } return R; };
})(window.F);
