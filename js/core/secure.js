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
})(window.F);
