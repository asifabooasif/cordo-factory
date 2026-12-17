/* ============================================================================
   SECURITY GUARDS (v3.24)
   · Clickjacking: CORDO never runs inside another site's frame.
   · Enter-to-send for boxes marked data-enter (no inline handlers anywhere, so the
     content security policy can forbid every inline script).
   · Links that open a new window cannot reach back into CORDO (noopener).
   · Only safe link types (https, mailto, tel, WhatsApp) can be opened from data.
   ============================================================================ */
(F => {
  /* 1 · never inside a frame of another site */
  try { if (window.top !== window.self) { document.documentElement.style.display = 'none'; window.top.location = window.self.location.href; } } catch (e) { document.documentElement.style.display = 'none'; }
  /* 2 · Enter key on data-enter boxes */
  document.addEventListener('keydown', e => { const t = e.target; if (e.key === 'Enter' && t && t.dataset && t.dataset.enter && F.act[t.dataset.enter]) { e.preventDefault(); F.act[t.dataset.enter](t.dataset.id, t, e); } });
  /* 3 · every target=_blank link gets rel=noopener noreferrer */
  document.addEventListener('click', e => { const a = e.target && e.target.closest && e.target.closest('a[target=_blank]'); if (a) a.rel = 'noopener noreferrer'; }, true);
  /* 4 · a URL taken from data may only be one of these kinds */
  F.safeUrl = u => { try { const x = new URL(String(u || ''), location.href); return ['https:', 'http:', 'mailto:', 'tel:', 'whatsapp:'].includes(x.protocol) ? x.href : ''; } catch (e) { return ''; } };
  /* 5 · cash in hand check — finds the lowest balance on the entry's day or any day after it */
  F.cashCheck = ops => { const J = (ops || []).filter(o => o.col === 'acc_journal' && o.rec && !o.del); if (!J.length || !F.acct || !F.lines) return [];
    const ids = new Set(J.map(o => o.rec.id)), accs = new Set(), out = [];
    J.forEach(o => { const old = F.get('acc_journal', o.rec.id); (o.rec.lines || []).concat(old ? old.lines || [] : []).forEach(l => { const ac = F.acct(l.a); if (ac && ac.kind === 'cash') accs.add(l.a); }); });
    accs.forEach(a => { const day = {}, dayB = {}; let first = '9999';
      F.lines().forEach(l => { if (l.a !== a) return; dayB[l.date] = (dayB[l.date] || 0) + l.dr - l.cr; if (!ids.has(l.je.id)) day[l.date] = (day[l.date] || 0) + l.dr - l.cr; });
      J.forEach(o => { if (o.rec.status === 'void') return; (o.rec.lines || []).forEach(l => { if (l.a !== a) return; const d = o.rec.date; day[d] = (day[d] || 0) + (l.dr || 0) - (l.cr || 0); if (d < first) first = d; }); const old = F.get('acc_journal', o.rec.id); if (old && old.date < first && (old.lines || []).some(l => l.a === a)) first = old.date; });
      const run = m => { let b = 0, min = Infinity, at = '', neg = ''; Object.keys(m).sort().forEach(d => { b += m[d]; if (d >= first && b < min) { min = b; at = d; } if (d >= first && !neg && b < -0.5) neg = d; }); return { min, at, neg }; };
      const after = run(day), before = run(dayB);
      if (after.min < -0.5 && after.min < before.min - 0.5) out.push({ a, name: (F.acct(a) || {}).name || a, at: after.at, bal: after.min, from: after.neg || after.at }); });
    return out; };
  /* the warning itself is in security.js (wrong-entry guards): a strong warning + reason, then it saves and is logged */
})(window.F);
