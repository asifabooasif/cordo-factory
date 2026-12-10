/* ============================================================================
   CLOUD USAGE & LIMITS — keeps Firebase inside the free (Spark) quota
   ---------------------------------------------------------------------------
   Free daily quota of Cloud Firestore: 50,000 reads · 20,000 writes ·
   20,000 deletes · 1 GiB stored. The day resets at midnight US-Pacific time
   (13:30 Sri Lanka time; 12:30 during US summer time).
   · Every computer counts the reads / writes THIS system makes (per
     collection) and saves a small daily line in sys_usage, so the screen shows
     all computers together.
   · Warning when today's reads pass 70 % of the free quota.
   · Planner: how many computers / opens / entries a day fit in the quota.
   · Sync now (only changes) and Full re-download (counts every record once).
   · After the window was hidden a long time the live sync re-starts from
     "what this computer already has" (so a long-open window stays cheap).
   ============================================================================ */
(F => {
  const esc = F.esc, KEY = 'ferp_usage', LIM = { r: 50000, w: 20000 };
  const ptDay = (d = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
  const dev = () => { let d = localStorage.getItem('ferp_dev'); if (!d) { d = 'd' + Math.random().toString(36).slice(2, 9); localStorage.setItem('ferp_dev', d); } return d; };
  const guess = () => { const u = navigator.userAgent; return (window.erpDesk ? 'Desktop app · ' : '') + (/Android/.test(u) ? 'Android phone' : /iPhone|iPad/.test(u) ? 'iPhone / iPad' : /Windows/.test(u) ? 'Windows PC' : /Mac/.test(u) ? 'Mac' : 'Computer'); };
  const devName = () => localStorage.getItem('ferp_devname') || guess();
  let S = null, dirty = false, warned = '';
  const st = () => { if (!S) { try { S = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (e) { S = {}; } S.days = S.days || {}; } return S; };
  const today = () => { const s = st(), k = ptDay(); if (!s.days[k]) { s.days[k] = { r: 0, w: 0, o: 0, cols: {} }; Object.keys(s.days).sort().slice(0, -35).forEach(x => delete s.days[x]); } return s.days[k]; };
  let tSave = null; const save = () => { clearTimeout(tSave); tSave = setTimeout(() => { try { localStorage.setItem(KEY, JSON.stringify(st())); } catch (e) { } }, 800); };
  F.usage = {
    add(k, c, n) { if (!n || F.mode !== 'cloud') return; const d = today(); d[k] = (d[k] || 0) + n; const x = d.cols[c] || (d.cols[c] = [0, 0]); x[k === 'r' ? 0 : 1] += n; dirty = true; save(); alarm(); },
    open() { if (F.mode !== 'cloud') return; today().o++; dirty = true; save(); },
    day: ptDay, local: () => st().days
  };

  /* all computers: the sys_usage lines, with this computer's own line taken live */
  const allDays = () => {
    const out = {}, me = dev();
    F.rows('sys_usage').filter(u => u.dev !== me).forEach(u => { const d = out[u.day] || (out[u.day] = { r: 0, w: 0, devs: [] }); d.r += u.r || 0; d.w += u.w || 0; d.devs.push(u); });
    Object.entries(st().days).forEach(([k, v]) => { const d = out[k] || (out[k] = { r: 0, w: 0, devs: [] }); d.r += v.r; d.w += v.w; d.devs.push({ dev: me, name: devName() + ' (this one)', r: v.r, w: v.w, o: v.o, at: new Date().toISOString(), me: true }); });
    return out;
  };
  const alarm = () => { const k = ptDay(); if (warned === k) return; const d = allDays()[k]; if (d && d.r > LIM.r * .7) { warned = k; F.toast(`Firebase reads today: ${d.r.toLocaleString()} of the free ${LIM.r.toLocaleString()} — see System → Cloud usage`, 'warn'); } };

  /* upload this computer's line every 20 minutes (one small write) */
  const upload = async () => {
    if (!dirty || F.mode !== 'cloud' || !F.fid || !F.role || F.role === 'none') return;   /* every role reports, view-only included */ dirty = false;
    const k = ptDay(), d = today();
    try { await F.db.commit([{ col: 'sys_usage', rec: { id: dev() + '_' + k, dev: dev(), name: devName(), day: k, r: d.r, w: d.w + 1, o: d.o, top: Object.entries(d.cols).sort((a, b) => (b[1][0] + b[1][1]) - (a[1][0] + a[1][1])).slice(0, 6) } }]); } catch (e) { dirty = true; }
  };
  setInterval(upload, 10 * 60000); addEventListener('beforeunload', () => { save(); });

  /* long-hidden window: restart the live sync from what this computer already has */
  let hiddenAt = 0;
  document.addEventListener('visibilitychange', () => { if (document.hidden) { hiddenAt = Date.now(); upload(); return; } if (F.mode === 'cloud' && F.fid && hiddenAt && Date.now() - hiddenAt > 30 * 60000) F.db.resync(false);   /* within 30 min Firebase resumes the live sync cheaply by itself */ hiddenAt = 0; });

  /* ---------------- screen ---------------- */
  const gauge = (v, lim, l) => { const p = Math.min(100, v / lim * 100), col = p > 90 ? 'var(--er)' : p > 70 ? 'var(--wa)' : 'var(--ok)'; return `<div class="card" style="flex:1;min-width:230px"><div class="muted sm">${l}</div><div style="font-size:24px;font-weight:700">${v.toLocaleString()} <small class="muted" style="font-size:13px">of ${lim.toLocaleString()} free</small></div><div style="height:10px;background:var(--s2);border-radius:6px;overflow:hidden;margin:8px 0"><div style="width:${p}%;height:10px;background:${col}"></div></div><div class="sm ${p > 70 ? 'bad' : 'good'}">${p.toFixed(1)}% used today</div></div>`; };
  const resetText = () => { const now = new Date(), pt = new Date(now.toLocaleString('en-US', { timeZone: 'America/Los_Angeles' })), next = new Date(pt); next.setHours(24, 0, 0, 0); const ms = next - pt, h = Math.floor(ms / 36e5), m = Math.floor(ms % 36e5 / 6e4); return `${h} h ${m} min (midnight US-Pacific time)`; };
  const dbSize = () => { let n = 0, b = 0; Object.keys(F.COLS).forEach(c => { const r = F.rows(c); n += r.length; const smp = r.slice(0, 40); if (smp.length) b += Math.round(smp.reduce((s, x) => s + JSON.stringify(x).length + 60, 0) / smp.length * r.length); }); return { n, b }; };
  F.route('cloudusage', {
    title: 'Cloud usage & limits', owner: false, render() {
      const s = F.st('cloudusage', { pcs: 3, opens: 3, entries: 80 }), cloud = F.mode === 'cloud';
      const days = allDays(), k = ptDay(), d = days[k] || { r: 0, w: 0, devs: [] }, me = today(), sz = dbSize(), cols = Object.keys(F.COLS).length;
      const last14 = []; for (let i = 13; i >= 0; i--) { const x = ptDay(new Date(Date.now() - i * 864e5)); last14.push([x, days[x] || { r: 0, w: 0 }]); }
      const mx = Math.max(1000, ...last14.map(([, v]) => Math.max(v.r, v.w)));
      const chart = `<svg viewBox="0 0 700 170" style="width:100%;height:170px">${[0, .5, 1].map(f => `<line x1="40" x2="700" y1="${10 + 130 * (1 - f)}" y2="${10 + 130 * (1 - f)}" stroke="var(--bd)"/><text x="36" y="${14 + 130 * (1 - f)}" text-anchor="end" font-size="10" fill="var(--mu)">${Math.round(mx * f / 1000)}k</text>`).join('')}${mx >= LIM.r ? `<line x1="40" x2="700" y1="${10 + 130 * (1 - LIM.r / mx)}" y2="${10 + 130 * (1 - LIM.r / mx)}" stroke="var(--er)" stroke-dasharray="4 3"/>` : ''}${last14.map(([x, v], i) => { const X = 46 + i * 46.5, h1 = 130 * v.r / mx, h2 = 130 * v.w / mx; return `<g><title>${x}: ${v.r.toLocaleString()} reads, ${v.w.toLocaleString()} writes</title><rect x="${X}" y="${140 - h1}" width="18" height="${h1}" fill="var(--ac)" rx="2"/><rect x="${X + 19}" y="${140 - h2}" width="12" height="${h2}" fill="var(--wa)" rx="2"/><text x="${X + 15}" y="158" text-anchor="middle" font-size="10" fill="var(--mu)">${x.slice(8)}/${x.slice(5, 7)}</text></g>`; }).join('')}</svg><div class="sm muted"><span style="color:var(--ac)">■</span> reads <span style="color:var(--wa)">■</span> writes (all computers, this system only)${mx >= LIM.r ? ' · red line = free limit' : ''}</div>`;
      const reads = s.pcs * s.opens * (cols + 5) + s.entries * 7 * Math.max(0, s.pcs - 1), writes = s.entries * 7 + s.pcs * 72;
      const topCols = Object.entries(me.cols).sort((a, b) => (b[1][0] + b[1][1]) - (a[1][0] + a[1][1])).slice(0, 12);
      return F.head('Cloud usage & limits', cloud ? `<button class="btn" data-act="cuSync">↻ Sync now</button><button class="btn" data-act="cuFull">⤓ Full re-download</button><button class="btn" data-act="cuName">Name this computer</button>` : '', 'Firebase gives 50,000 reads and 20,000 writes a day free. This screen shows what this system uses, on every computer, and how to stay inside the limit.')
        + (cloud ? '' : `<div class="note g">💻 You are in <b>This computer only</b> mode — no Firebase quota is used at all.</div>`)
        + `<div style="display:flex;gap:12px;flex-wrap:wrap">${gauge(d.r, LIM.r, 'Reads today — all computers')}${gauge(d.w, LIM.w, 'Writes today — all computers')}<div class="card" style="flex:1;min-width:230px"><div class="muted sm">Quota day resets in</div><div style="font-size:20px;font-weight:700;margin:4px 0">${resetText()}</div><div class="sm muted">13:30 Sri Lanka time (12:30 in US summer)</div><div class="sm" style="margin-top:8px">Stored: <b>${sz.n.toLocaleString()}</b> records ≈ <b>${(sz.b / 1048576).toFixed(2)} MB</b> of 1,024 MB free</div></div></div>`
        + `<div style="display:grid;grid-template-columns:1.4fr 1fr;gap:12px;margin-top:12px"><div class="card"><h3>Last 14 days</h3>${chart}</div>
          <div class="card"><h3>What one action costs now</h3><table class="sm"><tr><td>Open the company on <b>this</b> computer</td><td class="r"><b>≈ ${cols}</b> reads + records changed elsewhere</td></tr><tr><td>Open on a <b>new</b> computer (first time)</td><td class="r"><b>${sz.n.toLocaleString()}</b> reads (whole database, once)</td></tr><tr><td>Save an invoice / voucher</td><td class="r">≈ 4–10 writes; each other open computer reads them</td></tr><tr><td>Window left open all day</td><td class="r">only changes made elsewhere</td></tr></table><p class="sm muted">Before this version every open downloaded the whole database again; now only what changed since this computer's last visit.</p></div></div>`
        + `<div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-top:12px"><div class="card"><h3>Computers today</h3>${F.table([['Computer', u => esc(u.name || u.dev) + (u.me ? '' : '')], ['Opens', u => u.o || 0, 'r'], ['Reads', u => (u.r || 0).toLocaleString(), 'r', r => F.sum(r, u => u.r || 0).toLocaleString()], ['Writes', u => (u.w || 0).toLocaleString(), 'r', r => F.sum(r, u => u.w || 0).toLocaleString()], ['Last report', u => u.me ? 'now' : (u.updatedAt || '').slice(11, 16)]], d.devs, { empty: 'Nothing used today yet.' })}<p class="muted sm">Other computers report every 20 minutes and when their window is hidden.</p></div>
          <div class="card"><h3>This computer today — by data</h3>${topCols.length ? F.table([['Data', ([c]) => esc(c === '_rules' ? 'Security rule checks (access record)' : (F.COLS[c] || c))], ['Reads', ([, v]) => v[0].toLocaleString(), 'r'], ['Writes', ([, v]) => v[1].toLocaleString(), 'r']], topCols) : F.empty('Nothing yet today.')}</div></div>`
        + `<div class="card" style="margin-top:12px"><h3>Planner — will it fit in the free quota?</h3><div class="row3">${F.fld('Computers / phones using cloud', `<input type="number" min="1" value="${s.pcs}" data-on="cuPlan" data-k="pcs">`)}${F.fld('Opens per computer per day', `<input type="number" min="1" value="${s.opens}" data-on="cuPlan" data-k="opens">`)}${F.fld('Entries per day (invoices, vouchers, production…)', `<input type="number" min="0" value="${s.entries}" data-on="cuPlan" data-k="entries">`)}</div>
          <p>≈ <b>${reads.toLocaleString()}</b> reads/day (${(reads / LIM.r * 100).toFixed(1)}% of free) · ≈ <b>${writes.toLocaleString()}</b> writes/day (${(writes / LIM.w * 100).toFixed(1)}%) — ${reads < LIM.r * .7 && writes < LIM.w * .7 ? '<span class="good">✓ comfortably free</span>' : '<span class="bad">close to the limit — fewer computers on cloud, or the Blaze plan (pay only above the free amounts)</span>'}</p></div>`
        + `<div class="card" style="margin-top:12px"><h3>Firebase console shows more than this screen? Look here</h3><ul class="sm">
            <li><b>The old system (cordo-plus) uses the OLD project factory-manager-1b5fa</b> — its reads no longer count here. This system uses <b>${F.esc((window.firebase && firebase.apps && firebase.apps[0] && firebase.apps[0].options.projectId) || 'cordo-factory')}</b>. Make sure you are looking at the right project in the Firebase console.</li>
            <li><b>Browsing data in the Firebase console</b> (Firestore → Data) counts reads too.</li>
            <li><b>Every computer and phone must be on the latest version</b> — older versions did not count the first server answer after opening, nor the security-rule checks, so they showed far fewer reads than Firebase. Reload each device once.</li>
            <li>This screen is an <b>estimate</b> built from what every device reports (every 10 minutes). The Firebase console is the exact figure; the two should now be close.</li>
            <li><b>The Firebase console chart is in US-Pacific time</b>: "8 AM" there is 21:30 Sri Lanka time the day before.</li>
            <li>Other apps using the same Firebase project.</li>
            <li>Old copies of this system (before v3.5) on other computers download everything on each open — update every computer (reload once).</li></ul></div>`;
    }
  });
  F.on.cuPlan = el => { F.st('cloudusage')[el.dataset.k] = Math.max(0, +el.value || 0); F.render(); const i = F.$('view').querySelector(`[data-k="${el.dataset.k}"]`); if (i) { i.focus(); } };
  F.act.cuSync = async () => { F.toast('Checking for changes…'); await F.db.resync(false); F.toast('Up to date', 'ok'); F.render(); };
  F.act.cuFull = async () => { const n = dbSize().n; if (!F.ask(`Download every record again from Firebase? This uses about ${n.toLocaleString()} reads (of 50,000 free today). Only needed if this computer looks different from the others.`)) return; F.toast('Downloading…'); await F.db.resync(true); F.toast('Full download done', 'ok'); F.render(); };
  F.act.cuName = () => F.modal('Name this computer', F.fld('Name (shown in Cloud usage)', F.inp('cu_n', devName())), '<button class="btn" data-act="close">Cancel</button><button class="btn p" data-act="cuNameSave">Save</button>');
  F.act.cuNameSave = () => { const n = F.val('cu_n').trim(); if (n) { localStorage.setItem('ferp_devname', n.slice(0, 40)); dirty = true; } F.close(); F.render(); };
})(window.F);
