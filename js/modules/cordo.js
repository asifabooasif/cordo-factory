/* ============================================================================
   CORDO — brand, accountability, protection, launch readiness
   1. WHO & WHEN on every entry: each record keeps createdBy / createdAt /
      updatedBy / updatedAt (stamped in the data layer). Every list of records
      gets an "Entered" column (name + date & time; hover = full history), the
      document viewer shows it in the header, prints carry "printed by … at …".
   2. PROTECTION (cloud version): browser shortcuts for developer tools, page
      source, saving / printing the page and the right-click menu are blocked
      with a strong warning; opening the developer tools hides the system until
      they are closed. Every attempt is written to the Audit Trail with the
      user, computer and time. The owner can allow developer tools on one
      computer for 60 minutes (also logged). The desktop app has no developer
      tools at all.
      NOTE: this stops casual misuse; the real protection of the data is the
      sign-in, the roles and the Firestore security rules on the server.
   3. ERROR LOG: any unexpected error is caught, the user sees a calm message,
      and it is kept (last 50, this computer) for the owner to see.
   4. LAUNCH CHECKLIST (Company & System): everything a factory should have
      in place before going live, each with a button to fix it.
   ============================================================================ */
(F => {
  const esc = F.esc;
  F.APP = 'CORDO';
  /* ---------- 1. who & when ---------- */
  F.who = u => { if (!u) return ''; const s = String(u); if (s === 'Local user') return 'This computer'; return s.includes('@') ? s.split('@')[0] : s; };
  const dt = iso => { if (!iso) return ''; const d = new Date(iso); return isNaN(d) ? '' : d.toLocaleString('en-GB', { day: '2-digit', month: 'short', year: '2-digit', hour: '2-digit', minute: '2-digit' }); };
  F.stampText = r => `Entered by ${F.who(r.createdBy || r.updatedBy) || '—'} (${r.createdBy || r.updatedBy || ''}) on ${dt(r.createdAt)}${r.updatedAt && r.updatedAt !== r.createdAt ? ` · last changed by ${F.who(r.updatedBy) || '—'} on ${dt(r.updatedAt)}` : ''}`;
  const showStamp = () => localStorage.getItem('cordo_stamp') !== 'off';
  Object.defineProperty(F, 'stampCol', { get: () => showStamp() ? ['Entered', r => `<span class="stamp" title="${esc(F.stampText(r))}"><b>${esc(F.who(r.createdBy || r.updatedBy))}</b><br>${esc(dt(r.createdAt))}${r.updatedAt && r.updatedAt !== r.createdAt ? ' <i title="changed later">✎</i>' : ''}</span>`, 'stampc'] : null, configurable: true });
  F.act.stampToggle = () => { localStorage.setItem('cordo_stamp', showStamp() ? 'off' : 'on'); F.render(); };
  /* document viewer: stamp under the chips */
  const dv = F.act.docFile; if (dv) F.act.docFile = key => { dv(key); const [c, id] = String(key).split('|'), d = F.get(c, id), ch = document.querySelector('.dvchips'); if (d && ch && d.createdAt) ch.insertAdjacentHTML('afterend', `<div class="dvstamp">👤 ${esc(F.stampText(d))}</div>`); };

  /* ---------- 2. protection ---------- */
  const devUntil = () => +localStorage.getItem('cordo_dev_until') || 0;
  const guarded = () => (F.mode === 'cloud' || !!window.__DEMO__) && devUntil() < Date.now();
  const last = {};
  const record = what => { if (last[what] && Date.now() - last[what] < 60000) return; last[what] = Date.now();
    try { if (F.fid && F.db && F.role !== 'viewer') F.db.commit([{ col: 'sys_audit', rec: { id: F.uid(), at: new Date().toISOString(), user: F.user || '', action: 'SECURITY', col: '', ref: '', summary: what + ' — blocked · ' + navigator.platform + ' · ' + (navigator.userAgent.match(/(Edg|Chrome|Firefox|Safari)\/[\d.]+/) || [''])[0] } }]).catch(() => { }); } catch (e) { } };
  let ov = null;
  const warn = (what, sticky) => { record(what); if (ov) { ov.querySelector('.cw-what').textContent = what; return; }
    ov = document.createElement('div'); ov.className = 'cordo-warn' + (sticky ? ' sticky' : '');
    ov.innerHTML = `<div class="cw-box"><div class="cw-ic">⛔</div><h2>SECURITY WARNING</h2><p class="cw-what">${esc(what)}</p>
      <p><b>This is not allowed in CORDO.</b> Developer tools, viewing or saving the program, and changing data outside the screens are blocked for everyone.</p>
      <p class="cw-log">This attempt has been <b>recorded</b> — user <b>${esc(F.user || 'unknown')}</b>, this computer, ${new Date().toLocaleString('en-GB')} — and is visible to the owner in the Audit Trail.</p>
      <p class="cw-small">Misusing the company's system or copying its data can lead to disciplinary and legal action.</p>
      ${sticky ? '<p class="cw-sticky"><b>Close the developer tools to continue working.</b><br><small>If you did not open them: close any browser side panel and reset the zoom (Ctrl+0 / ⌘0).</small></p>' : '<button class="cw-ok" disabled>I understand (3)</button>'}</div>`;
    document.body.appendChild(ov); document.documentElement.classList.add('cordo-locked');
    if (!sticky) { const b = ov.querySelector('.cw-ok'); let n = 3; const t = setInterval(() => { n--; if (n > 0) b.textContent = 'I understand (' + n + ')'; else { clearInterval(t); b.disabled = false; b.textContent = 'I understand'; } }, 1000); b.onclick = () => { ov.remove(); ov = null; document.documentElement.classList.remove('cordo-locked'); }; } };
  const unlock = () => { if (ov && ov.classList.contains('sticky')) { ov.remove(); ov = null; document.documentElement.classList.remove('cordo-locked'); } };
  const K = e => (e.code || '').replace(/^Key/, '').toUpperCase(), MOD = e => e.ctrlKey || e.metaKey;
  const KEYS = [
    [e => e.key === 'F12' || e.code === 'F12', 'Opening the developer tools'],
    [e => MOD(e) && e.shiftKey && ['I', 'J', 'C', 'K', 'E', 'M'].includes(K(e)), 'Opening the developer tools'],
    [e => MOD(e) && e.altKey && ['I', 'J', 'C', 'U', 'K'].includes(K(e)), 'Opening the developer tools'],
    [e => MOD(e) && !e.shiftKey && !e.altKey && K(e) === 'U', 'Viewing the page source'],
    [e => MOD(e) && !e.shiftKey && K(e) === 'S', 'Saving the program page'],
    [e => MOD(e) && !e.shiftKey && !e.altKey && K(e) === 'P', 'Printing the whole screen — use the Print buttons of each document or report'],
    [e => MOD(e) && !e.shiftKey && !e.altKey && ['O', 'J', 'H', 'D'].includes(K(e)), 'Browser shortcut']
  ];
  window.addEventListener('keydown', e => { if (!guarded()) return; const hit = KEYS.find(([f]) => f(e)); if (!hit) return;
    e.preventDefault(); e.stopImmediatePropagation(); if (hit[1] === 'Browser shortcut') { F.toast && F.toast('Browser shortcuts are switched off in CORDO', 'warn'); return; } warn(hit[1] + ' (' + [e.metaKey ? '⌘' : e.ctrlKey ? 'Ctrl' : '', e.altKey ? (navigator.platform.startsWith('Mac') ? '⌥' : 'Alt') : '', e.shiftKey ? 'Shift' : '', e.code === 'F12' ? 'F12' : K(e)].filter(Boolean).join('+') + ')'); }, true);
  window.addEventListener('contextmenu', e => { if (!guarded()) return; if (e.target.closest && e.target.closest('input, textarea, [contenteditable]')) return; e.preventDefault(); F.toast && F.toast('Right-click is switched off in CORDO', 'warn'); }, true);
  window.addEventListener('dragstart', e => { if (guarded() && e.target && e.target.tagName === 'IMG') e.preventDefault(); }, true);
  /* developer tools already open (from a shortcut, the browser menu, or a separate window):
     1 · window size — docked tools make the page suddenly narrower / shorter than this computer's normal
         (the normal gap is learnt while the page looks normal; browser zoom resets it);
     2 · a debugger trap — it only stops when the tools are open, and keeps stopping them every second.
     Either one locks the system. In the cloud version the user is signed out after 10 seconds. */
  const probe = function () { debugger; };   /* no eval — allowed by the content security policy */
  let base = null, since = 0, outTimer = null;
  const gaps = () => ({ w: window.outerWidth - window.innerWidth, h: window.outerHeight - window.innerHeight, dpr: window.devicePixelRatio, ow: window.outerWidth, oh: window.outerHeight });
  const learn = g => { if (!base || base.dpr !== g.dpr || base.ow !== g.ow || base.oh !== g.oh) { if (!base || (g.w < 160 && g.h < 220)) base = g; } };
  const sizeOpen = g => base && base.dpr === g.dpr && ((g.w - base.w > 180) || (g.h - base.h > 180));
  const caught = how => { warn('The developer tools were opened' + (how ? ' — ' + how : ''), true); if (!since) since = Date.now();
    if (F.mode === 'cloud' && !outTimer) outTimer = setTimeout(() => { outTimer = null; if (!ov) return; record('Signed out: developer tools stayed open'); try { (F.act.signOut || (() => location.reload()))(); } catch (e) { location.reload(); } }, 10000);
    const c = ov && ov.querySelector('.cw-sticky'); if (c && F.mode === 'cloud') c.innerHTML = '<b>Close the developer tools now.</b> If they stay open, you will be signed out in 10 seconds.'; };
  const clear = () => { since = 0; if (outTimer) { clearTimeout(outTimer); outTimer = null; } unlock(); };
  window.addEventListener('resize', () => { const g = gaps(); if (!sizeOpen(g)) learn(g); });
  setInterval(() => { if (!guarded()) return clear(); const g = gaps(); learn(g);
    if (sizeOpen(g)) { caught('window'); setTimeout(() => { const t = performance.now(); probe(); }, 400); return; }
    const t = performance.now(); probe(); if (performance.now() - t > 100) caught('debugger'); else clear(); }, 1000);
  F.act.devAllow = () => { if (!F.isOwner || !F.isOwner()) return F.toast('Only the owner can do this', 'err'); if (!F.ask('Allow developer tools on THIS computer for 60 minutes?\n\nOnly for fixing a problem with a technician you trust. It is recorded in the Audit Trail.')) return; localStorage.setItem('cordo_dev_until', String(Date.now() + 3600e3)); record('Owner allowed developer tools for 60 minutes'); F.toast('Developer tools allowed on this computer for 60 minutes', 'ok'); F.render(); };
  F.act.devBlock = () => { localStorage.removeItem('cordo_dev_until'); F.toast('Protection is back on', 'ok'); F.render(); };

  /* ---------- 3. error log ---------- */
  const ELK = 'cordo_errlog', elog = () => { try { return JSON.parse(localStorage.getItem(ELK) || '[]'); } catch (e) { return []; } };
  let lastToast = 0;
  const catchErr = (msg, src) => { msg = String(msg || ''); if (!msg || /ResizeObserver|Script error\.?$|extension|chrome-extension/i.test(msg + (src || ''))) return;
    const L = elog(); L.unshift({ at: new Date().toISOString(), msg: msg.slice(0, 300), src: String(src || '').slice(-120), route: (F.cur && F.cur()) || '', user: F.user || '', ver: F.ver || '' }); try { localStorage.setItem(ELK, JSON.stringify(L.slice(0, 50))); } catch (e) { }
    if (Date.now() - lastToast > 8000 && F.toast) { lastToast = Date.now(); F.toast('Something went wrong on this screen. Nothing was saved half-way; it is in the error log (Launch checklist).', 'err'); } };
  window.addEventListener('error', e => catchErr(e.message, (e.filename || '') + ':' + (e.lineno || '')));
  window.addEventListener('unhandledrejection', e => { const r = e.reason || {}; if (r && /permission|quota|offline|network/i.test(r.message || '')) return; catchErr(r.message || r, (r.stack || '').split('\n')[1]); });
  F.act.errClear = () => { localStorage.removeItem(ELK); F.render(); };

  /* backups: remember when the last one was taken; CORDO in the file name */
  const bk = F.act.backup; if (bk) F.act.backup = function () { const dl = F.download; F.download = (name, data, type) => dl('CORDO-' + name, data, type); try { bk.apply(this, arguments); } finally { F.download = dl; } localStorage.setItem('cordo_lastbk_' + F.fid, new Date().toISOString()); };

  /* ---------- 4. launch checklist ---------- */
  F.route('launch', { title: 'Launch checklist', render() {
    const s = F.settings(), lb = localStorage.getItem('cordo_lastbk_' + F.fid), bkDays = lb ? Math.floor((Date.now() - new Date(lb)) / 864e5) : null, checks = F.checks ? F.checks() : [], errs = checks.filter(c => !c.ok && !c.warn), warns = checks.filter(c => !c.ok && c.warn), dup = F.dupCodes ? F.dupCodes() : [], E = elog(), od = F.setting('openingDate'), ua = navigator.userAgent, okBrowser = /Edg\/|Chrome\//.test(ua) && !/OPR\//.test(ua);
    const C = [
      [F.mode === 'cloud', 'Books kept in the cloud', F.mode === 'cloud' ? 'Same data on every PC and phone, signed in with Google.' : 'This computer only — use Cloud for a real factory so data is safe and shared.', ''],
      [!!(s.company && s.address && s.phone), 'Company details for invoices and reports', [s.company, s.address, s.phone].filter(Boolean).join(' · ') || 'Name, address and phone are printed on every document.', 'go:settings'],
      [!!s.logo, 'Logo on printed documents', s.logo ? 'Set.' : 'Optional — add your logo in Settings.', 'go:settings', 'warn'],
      [!!od, 'Opening balances', od ? 'Books start ' + F.fd(od) + (od > F.today() ? ' — in the future, check this date!' : '') : 'Pick the opening date and enter what the factory owned and owed.', 'go:opening'],
      [!errs.length, 'Books check — no errors', errs.length ? errs.length + ' error(s): ' + errs.slice(0, 3).map(c => c.t).join(' · ') : 'Trial balance, stock, jobs, customers and suppliers all agree.' + (warns.length ? ' ' + warns.length + ' reminder(s) to look at.' : ''), 'go:health'],
      [!dup.length, 'Codes and document numbers unique', dup.length ? dup.length + ' repeated' : 'No repeated codes.', 'go:health'],
      [bkDays != null && bkDays <= 7, 'Backup in the last 7 days', bkDays == null ? 'No backup taken on this computer yet.' : 'Last backup ' + (bkDays ? bkDays + ' days ago' : 'today') + '.', 'go:data'],
      [F.mode !== 'cloud' || guarded() || devUntil() > Date.now(), 'Protection', F.mode !== 'cloud' ? 'Applies to the cloud version.' : devUntil() > Date.now() ? 'Developer tools ALLOWED on this computer until ' + new Date(devUntil()).toLocaleTimeString() : 'Shortcuts, right-click and developer tools are blocked; attempts are recorded.', '', devUntil() > Date.now() ? 'warn' : ''],
      [!E.length, 'No unexpected errors on this computer', E.length ? E.length + ' recorded — see below' : 'Clean.', ''],
      [okBrowser, 'Browser', okBrowser ? 'Chrome / Edge — fully supported.' : 'Use Google Chrome or Microsoft Edge for the best result.', '', 'warn'],
      [navigator.onLine, 'Internet', navigator.onLine ? 'Online.' : 'Offline — work continues and syncs when back online.', '', 'warn']
    ];
    const done = C.filter(c => c[0]).length;
    return F.head('Launch checklist', `<button class="btn" data-act="stampToggle">${showStamp() ? 'Hide' : 'Show'} "Entered" column</button>${F.mode === 'cloud' && F.isOwner && F.isOwner() ? (devUntil() > Date.now() ? '<button class="btn" data-act="devBlock">Turn protection back on</button>' : '<button class="btn" data-act="devAllow">Allow developer tools (60 min)</button>') : ''}`, `CORDO ${esc(F.ver || '')} — everything a factory needs in place before going live.`)
      + `<div class="card launch"><div class="lprog"><b>${done} / ${C.length}</b> ready<div class="rbar"><i style="width:${Math.round(done * 100 / C.length)}%"></i></div></div>${C.map(([ok, t, d, act, lvl]) => `<div class="lrow ${ok ? 'ok' : lvl || 'bad'}"><span class="lic">${ok ? '✅' : lvl === 'warn' ? '⚠️' : '❌'}</span><div><b>${esc(t)}</b><small>${esc(d)}</small></div>${!ok && act ? `<button class="btn sm" data-act="asDo" data-id="${act}">Fix</button>` : ''}</div>`).join('')}</div>
      <div class="card"><h3>Error log — this computer</h3>${E.length ? `<table class="tbl"><tr><th>When</th><th>Screen</th><th>User</th><th>Message</th><th>Version</th></tr>${E.map(x => `<tr><td>${esc(dt(x.at))}</td><td>${esc(x.route)}</td><td>${esc(F.who(x.user))}</td><td class="sm">${esc(x.msg)}<br><small class="muted">${esc(x.src || '')}</small></td><td>${esc(x.ver)}</td></tr>`).join('')}</table><button class="btn sm" data-act="errClear">Clear the log</button>` : '<p class="muted">No errors recorded. ✅</p>'}</div>`; } });
  { const g = (F.MENU || []).find(x => x.g === 'System'); if (g && !g.items.some(i => i[0] === 'launch')) g.items.unshift(['launch', 'Launch checklist']); }
})(window.F);
