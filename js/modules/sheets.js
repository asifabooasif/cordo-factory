/* ============================================================================
   GOOGLE SHEETS COPY (restores the old Sheets sync): every save is also sent
   to your Google Sheet through apps-script/sheets-sync.gs — one tab per
   collection, money in rupees. The Sheet is a read-only mirror; the books
   stay in this system. Settings are kept per factory.
   ============================================================================ */
(F => {
  const cfg = () => F.get('sys_settings', 'sheets') || {};
  const SKIP = ['sys_audit', 'sys_counters', 'sys_notify', 'sys_settings'];
  const send = (sheet, records) => { const c = cfg(); if (!c.url || !c.on) return Promise.resolve(); return fetch(c.url, { method: 'POST', mode: 'no-cors', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ key: c.key, sheet, records }) }).catch(e => console.warn('sheets', e)); };
  F.hooks.afterCommit.push(ops => { if (!cfg().on) return; const by = {}; ops.filter(o => !SKIP.includes(o.col)).forEach(o => (by[o.col] = by[o.col] || []).push(o.del ? { id: o.id, _deleted: true } : o.rec)); Object.keys(by).forEach(c => send(c, by[c])); });
  const dr = F.routes.data.render;
  F.routes.data.render = () => { const c = cfg(); return dr() + `<div class="card"><h3>Google Sheets copy</h3><p class="muted sm">A live, read-only copy of every record in a Google Sheet (one tab per collection). Paste <code>apps-script/sheets-sync.gs</code> into your Sheet's Apps Script, deploy it as a Web app (Anyone), then paste the /exec address here.</p><div class="row3">${F.fld('Web app URL', F.inp('gs_u', c.url || '', { ph: 'https://script.google.com/macros/s/…/exec' }))}${F.fld('Secret', F.inp('gs_k', c.key || ''))}<label class="sm" style="align-self:center"><input type="checkbox" id="gs_on" ${c.on ? 'checked' : ''}> Send every save</label></div><div class="pa"><button class="btn p edit" data-act="gsSave">Save</button><button class="btn edit" data-act="gsAll">Send everything now</button><button class="btn" data-act="gsTest">Test</button></div><p id="gs_out" class="muted sm"></p></div>`; };
  F.act.gsSave = () => { const u = F.val('gs_u'); if (u && !/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(u)) return F.toast('Use the /exec address of the deployment', 'err'); F.run('gs', t => { t.put('sys_settings', { id: 'sheets', url: u, key: F.val('gs_k'), on: F.chk('gs_on') }); }, 'Saved').then(() => F.render()); };
  F.act.gsAll = async () => { const c = cfg(); if (!c.url) return F.toast('Save the URL first', 'err'); let n = 0; for (const col of F.COLLIST.filter(x => !SKIP.includes(x))) { const rs = F.rows(col); for (let i = 0; i < rs.length; i += 100) { await fetch(c.url, { method: 'POST', mode: 'no-cors', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ key: c.key, sheet: col, records: rs.slice(i, i + 100) }) }).catch(() => { }); n += Math.min(100, rs.length - i); F.$('gs_out').textContent = n + ' records sent…'; } } F.$('gs_out').textContent = n + ' records sent. Open the Sheet to check.'; };
  F.act.gsTest = () => { const c = cfg(); if (!c.url) return F.toast('Save the URL first', 'err'); window.open(c.url + '?key=' + encodeURIComponent(c.key || ''), '_blank'); F.$('gs_out').textContent = 'A new tab opened: it must show {"status":"ok"}. "denied" = wrong secret.'; };
})(window.F);
