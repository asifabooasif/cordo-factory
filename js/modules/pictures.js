/* ============================================================================
   PICTURES & GOOGLE DRIVE
   Pictures for articles / items, colours, customers, suppliers, employees,
   jobs and documents (vouchers, bills, invoices: photos of receipts).
     · Google Drive connected → the full picture goes to your Drive, in the
       folder "Lanka Factory ERP / <company>", one sub-folder per kind;
       only the small thumbnail (~8 KB) is kept on the record, so lists and
       search stay fast and work offline.
     · Not connected → the picture is reduced (max 1000 px) and kept in the
       system itself (collection sys_pictures).
   Connecting uses Google's own sign-in window (scope drive.file: the app can
   only see the files it created). Settings → Pictures & Google Drive needs
   an OAuth Client ID (Google Cloud console → APIs & Services → Credentials →
   OAuth client ID → Web application; add your site / http://localhost:51735
   as an authorised JavaScript origin; enable the Google Drive API).
   ============================================================================ */
(F => {
  const esc = F.esc, KIND = { mst_items: 'Articles & items', mst_variants: 'Articles & items', mst_parties: 'Customers & suppliers', mst_employees: 'Employees', prd_jobs: 'Jobs', acc_journal: 'Documents', bnk_vouchers: 'Documents', pur_bills: 'Documents', sal_invoices: 'Documents', acc_assets: 'Fixed assets' };
  const G = F.gdrive = { token: '', exp: 0, folders: {}, email: '' };
  const cfg = () => { const s = F.settings(); return { id: s.gdClientId || '', root: s.gdRoot || 'Lanka Factory ERP', share: s.gdShare !== false }; };
  G.ready = () => !!cfg().id;
  G.live = () => G.token && Date.now() < G.exp - 60000;
  const loadGis = () => window.google && google.accounts && google.accounts.oauth2 ? Promise.resolve() : new Promise((res, rej) => { const s = document.createElement('script'); s.src = 'https://accounts.google.com/gsi/client'; s.onload = res; s.onerror = () => rej(new Error('Could not reach Google. Check the internet connection.')); document.head.appendChild(s); });
  G.connect = (silent) => loadGis().then(() => new Promise((res, rej) => {
    if (!cfg().id) return rej(new Error('Enter the Google OAuth Client ID in Settings → Pictures & Google Drive first'));
    const tc = google.accounts.oauth2.initTokenClient({ client_id: cfg().id, scope: 'https://www.googleapis.com/auth/drive.file', prompt: silent ? '' : (localStorage.getItem('ferp_gd') ? '' : 'consent'),
      callback: r => { if (r.error) return rej(new Error('Google: ' + (r.error_description || r.error))); G.token = r.access_token; G.exp = Date.now() + (r.expires_in || 3600) * 1000; localStorage.setItem('ferp_gd', '1'); res(G.token); F.syncPics && F.syncPics(); },
      error_callback: e => rej(new Error(e && e.type === 'popup_closed' ? 'Google sign-in window was closed' : 'Google sign-in failed: ' + (e && (e.message || e.type)))) });
    tc.requestAccessToken();
  }));
  G.disconnect = () => { if (G.token && window.google) try { google.accounts.oauth2.revoke(G.token); } catch (e) { } G.token = ''; G.exp = 0; G.folders = {}; localStorage.removeItem('ferp_gd'); };
  const tok = async () => G.live() ? G.token : G.connect(true);
  const api = async (url, o) => { const t = await tok(); const r = await fetch(url, Object.assign({}, o, { headers: Object.assign({ Authorization: 'Bearer ' + t }, (o || {}).headers || {}) })); if (!r.ok) { const x = await r.text(); throw new Error('Google Drive: ' + r.status + ' ' + x.slice(0, 160)); } return r.status === 204 ? null : r.json(); };
  const folder = async (name, parent) => { const k = (parent || 'root') + '/' + name; if (G.folders[k]) return G.folders[k]; const q = encodeURIComponent(`name='${name.replace(/'/g, "\\'")}' and mimeType='application/vnd.google-apps.folder' and trashed=false` + (parent ? ` and '${parent}' in parents` : '')); const f = await api('https://www.googleapis.com/drive/v3/files?fields=files(id)&q=' + q); if (f.files && f.files[0]) return (G.folders[k] = f.files[0].id); const c = await api('https://www.googleapis.com/drive/v3/files?fields=id', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name, mimeType: 'application/vnd.google-apps.folder', parents: parent ? [parent] : undefined }) }); return (G.folders[k] = c.id); };
  G.upload = async (blob, name, kind, desc, opt) => {
    const root = await folder(cfg().root), co = await folder((F.factory && F.factory.name) || 'Company', root), sub = await folder(kind || 'Other', co);
    const meta = { name, parents: [sub], description: desc || '' }, b = '-------ferp' + Date.now();
    const body = new Blob([`--${b}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n--${b}\r\nContent-Type: ${blob.type || 'image/jpeg'}\r\n\r\n`, blob, `\r\n--${b}--`]);
    const f = await api('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,webViewLink', { method: 'POST', headers: { 'Content-Type': 'multipart/related; boundary=' + b }, body });
    if (cfg().share && !(opt && opt.private)) await api(`https://www.googleapis.com/drive/v3/files/${f.id}/permissions`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ role: 'reader', type: 'anyone' }) }).catch(() => { });
    return f;
  };
  G.remove = id => api('https://www.googleapis.com/drive/v3/files/' + id, { method: 'DELETE' }).catch(() => { });
  G.blobUrl = async id => { const t = await tok(), r = await fetch(`https://www.googleapis.com/drive/v3/files/${id}?alt=media`, { headers: { Authorization: 'Bearer ' + t } }); if (!r.ok) throw new Error('Could not open the picture from Drive'); return URL.createObjectURL(await r.blob()); };

  /* image reduce: returns {blob, dataUrl} */
  const shrink = (file, max, q) => new Promise((res, rej) => { const img = new Image(), u = URL.createObjectURL(file); img.onload = () => { const k = Math.min(1, max / Math.max(img.width, img.height)), c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k); const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(u); const d = c.toDataURL('image/jpeg', q); c.toBlob(b => res({ blob: b, dataUrl: d, w: c.width, h: c.height }), 'image/jpeg', q); }; img.onerror = () => rej(new Error('That file is not a picture')); img.src = u; });
  const thumbOf = file => shrink(file, 160, .72).then(x => x.dataUrl);

  /* add pictures to a record */
  F.addPictures = async (col, id, files, note) => {
    const rec = F.get(col, id); if (!rec) throw new Error('Save the record first');
    const pics = [], useDrive = G.ready() && (G.live() || localStorage.getItem('ferp_gd'));
    for (const f of files) {
      if (!/^image\//.test(f.type || '')) throw new Error(f.name + ' is not a picture');
      const thumb = await thumbOf(f), p = { id: F.uid(), name: f.name || 'photo.jpg', at: new Date().toISOString(), by: F.user || '', thumb, note: note || '' };
      if (useDrive) { const big = await shrink(f, 2200, .88), up = await G.upload(big.blob, (rec.code || rec.no || rec.name || col) + ' — ' + (f.name || 'photo') , KIND[col], (rec.name || rec.no || '') + ' · ' + (F.factory && F.factory.name)); Object.assign(p, { src: 'drive', drive: up.id, link: up.webViewLink || '' }); }
      else { const mid = await shrink(f, 1000, .8); p.src = 'local'; p.local = p.id; p._data = mid.dataUrl; }
      pics.push(p);
    }
    await F.run('pics', t => { pics.filter(p => p._data).forEach(p => { t.put('sys_pictures', { id: p.id, col, rid: id, name: p.name, data: p._data }); delete p._data; }); t.put(col, Object.assign(F.clone(rec), { pics: (rec.pics || []).concat(pics) })); t.audit('picture', col, rec.code || rec.no || rec.name || id, pics.length + ' added'); }, pics.length + (pics.length === 1 ? ' picture' : ' pictures') + (useDrive ? ' saved to Google Drive' : ' saved'));
    return pics;
  };
  F.picFull = async p => p.src === 'drive' ? (cfg().share ? `https://drive.google.com/thumbnail?id=${p.drive}&sz=w1600` : await G.blobUrl(p.drive)) : ((F.get('sys_pictures', p.local) || {}).data || p.thumb);

  /* gallery box usable on any record */
  F.picBox = (col, id, hint) => { const r = F.get(col, id) || {}, ps = r.pics || []; return `<div class="picbox" data-col="${col}" data-rid="${id}"><div class="picg">${ps.map((p, i) => `<div class="pic ${i === 0 ? 'pmain' : ''}"><img src="${esc(p.thumb)}" data-act="picView" data-id="${col}|${id}|${p.id}" title="${esc(p.name)}"><div class="pica">${i ? `<button class="edit" data-act="picMain" data-id="${col}|${id}|${p.id}" title="Make main picture">★</button>` : '<span title="Main picture">★</span>'}<button class="edit" data-act="picDel" data-id="${col}|${id}|${p.id}" title="Remove">✕</button></div><small>${p.src === 'drive' ? '☁ Drive' : p.src === 'inline' ? 'photo' : '💾 here'}</small></div>`).join('')}<label class="pic add edit"><input type="file" accept="image/*" multiple capture="environment" data-on="picAdd" hidden><span>＋<br><small>Add pictures</small></span></label></div><p class="muted sm">${esc(hint || '')} Drop pictures here or paste (Ctrl+V). ${G.ready() ? (G.live() ? '☁ Saving to Google Drive.' : '☁ Google Drive set up — you may be asked to sign in.') : 'Saved in the system. Connect Google Drive in Settings to keep the full pictures in your Drive.'}</p></div>`; };
  const boxOf = el => el.closest('.picbox');
  const doAdd = async (box, files) => { if (!files || !files.length) return; box.classList.add('busy'); try { await F.addPictures(box.dataset.col, box.dataset.rid, Array.from(files)); refresh(box); } catch (e) { F.toast(e.message, 'err'); } box.classList.remove('busy'); };
  const refresh = box => { if (!box) return F.render(); const n = document.createElement('div'); n.innerHTML = F.picBox(box.dataset.col, box.dataset.rid); box.replaceWith(n.firstElementChild); if (!box.closest('#mw')) F.render(); };
  F.on.picAdd = t => doAdd(boxOf(t), t.files);
  document.addEventListener('dragover', e => { if (e.target.closest && e.target.closest('.picbox')) { e.preventDefault(); e.target.closest('.picbox').classList.add('drop'); } });
  document.addEventListener('dragleave', e => { const b = e.target.closest && e.target.closest('.picbox'); if (b) b.classList.remove('drop'); });
  document.addEventListener('drop', e => { const b = e.target.closest && e.target.closest('.picbox'); if (!b) return; e.preventDefault(); b.classList.remove('drop'); doAdd(b, e.dataTransfer.files); });
  document.addEventListener('paste', e => { const b = document.querySelector('#mw .picbox') || document.querySelector('#view .picbox'); if (!b || (e.target.matches && e.target.matches('input:not([type=file]),textarea'))) return; const fs = Array.from(e.clipboardData.items || []).filter(i => i.type.startsWith('image/')).map(i => i.getAsFile()); if (fs.length) { e.preventDefault(); doAdd(b, fs); } });
  const parse = v => { const [col, id, pid] = v.split('|'); const r = F.get(col, id); return { col, id, pid, r, p: (r.pics || []).find(x => x.id === pid) }; };
  F.act.picMain = (v, el) => { const x = parse(v); F.run('picm', t => { t.put(x.col, Object.assign(F.clone(x.r), { pics: [x.p].concat(x.r.pics.filter(p => p.id !== x.pid)) })); }, false).then(() => refresh(el && boxOf(el))); };
  F.act.picDel = (v, el) => { const x = parse(v); if (!F.ask('Remove this picture?' + (x.p.src === 'drive' ? ' It is also deleted from Google Drive.' : ''))) return; F.run('picd', t => { if (x.p.local) t.del('sys_pictures', x.p.local); t.put(x.col, Object.assign(F.clone(x.r), { pics: x.r.pics.filter(p => p.id !== x.pid) })); t.audit('picture', x.col, x.r.code || x.r.no || x.r.name, 'removed'); }, 'Removed').then(ok => { if (ok && x.p.drive) G.remove(x.p.drive); refresh(el && boxOf(el)); }); };
  F.act.picView = async v => { const x = parse(v), ps = x.r.pics || []; let i = ps.findIndex(p => p.id === x.pid); const lb = document.createElement('div'); lb.className = 'lbx'; document.body.appendChild(lb);
    const show = async () => { const p = ps[i]; lb.innerHTML = `<div class="lbi"><img src="${esc(p.thumb)}"><div class="lbc"><b>${esc(x.r.code || x.r.no || '')} ${esc(x.r.name || x.r.title || '')}</b> · ${esc(p.name)} · ${new Date(p.at).toLocaleString()} ${p.src === 'drive' && p.link ? `· <a href="${esc(p.link)}" target="_blank" rel="noopener">open in Google Drive</a>` : ''}<span>${i + 1} / ${ps.length} · ← → · Esc</span></div></div>`; try { const u = await F.picFull(p); if (ps[i] === p) lb.querySelector('img').src = u; } catch (e) { F.toast(e.message, 'err'); } };
    const key = e => { if (e.key === 'Escape') close(); if (e.key === 'ArrowRight') { i = (i + 1) % ps.length; show(); } if (e.key === 'ArrowLeft') { i = (i - 1 + ps.length) % ps.length; show(); } };
    const close = () => { lb.remove(); document.removeEventListener('keydown', key, true); };
    lb.addEventListener('click', e => { if (e.target === lb || e.target.tagName === 'IMG') close(); }); document.addEventListener('keydown', key, true); show(); };

  /* add the gallery to edit pop-ups of saved records */
  /* an old single photo (old system / earlier version) becomes the first picture */
  const adopt = async (col, id) => { const r = F.get(col, id); if (!r || !r.photo || (r.pics || []).length) return; await F.run('pica', t => { const x = F.clone(r); x.pics = [{ id: F.uid(), name: 'photo', at: r.updatedAt || new Date().toISOString(), thumb: r.photo, src: 'inline' }]; delete x.photo; t.put(col, x); }, false); };
  const wrap = (act, col, title, hint) => { const o = F.act[act]; if (!o) return; F.act[act] = function (id) { const r = o.apply(this, arguments); if (id && typeof id === 'string' && F.get(col, id)) { const mb = document.querySelector('#mw .mb'); const old = mb && mb.querySelector('#it_ph'); if (old) old.closest('.row2').remove(); if (mb && !mb.querySelector('.picbox')) { mb.insertAdjacentHTML('beforeend', `<div class="card" style="margin-top:12px"><h3>${title}</h3><div class="pbslot"></div></div>`); const slot = mb.querySelector('.pbslot'); adopt(col, id).then(() => { slot.outerHTML = F.picBox(col, id, hint); }).catch(() => { slot.outerHTML = F.picBox(col, id, hint); }); } } return r; }; };
  wrap('itemEdit', 'mst_items', 'Pictures', 'Article photos — the first one is shown in search, lists and labels.');
  wrap('empEdit', 'mst_employees', 'Photo', '');
  wrap('partyEdit', 'mst_parties', 'Pictures', 'Shop front, business card, documents.');
  wrap('jeView', 'acc_journal', '📎 Attachments', 'Photos of the receipt, bill, cheque or signed document behind this entry.');


  /* settings section */
  F.route('pictures', { title: 'Pictures & Google Drive', render() {
    const c = cfg(), n = F.COLLIST.filter(x => x !== 'sys_pictures').reduce((a, col) => a + F.sum(F.rows(col), r => (r.pics || []).length), 0), loc = F.rows('sys_pictures'), drive = F.COLLIST.reduce((a, col) => a + F.sum(F.rows(col), r => (r.pics || []).filter(p => p.src === 'drive').length), 0), kb = Math.round(F.sum(loc, p => (p.data || '').length) * .75 / 1024);
    return F.head('Pictures & Google Drive', '', 'Keep full pictures in your own Google Drive; the system keeps only small thumbnails for fast search and lists.')
      + `<div class="kpis">${F.kpi('Pictures', n)}${F.kpi('In Google Drive', drive)}${F.kpi('Kept in the system', loc.length, kb + ' KB', kb > 20000 ? 'warn' : '')}${F.kpi('Google Drive', G.live() ? 'Connected' : G.ready() ? 'Set up' : 'Not set up', G.live() ? 'this session' : '', G.live() ? 'ok' : '')}</div>
      <div class="cols"><div class="card"><h3>Connect Google Drive</h3>${F.fld('OAuth Client ID (Web application)', F.inp('gd_id', c.id, { ph: '1234567890-abc.apps.googleusercontent.com' }))}${F.fld('Main folder in Drive', F.inp('gd_root', c.root))}<label class="sm"><input type="checkbox" id="gd_sh" ${c.share ? 'checked' : ''}> Anyone with the link can view (needed so other users of this company see full pictures without signing in to your Drive)</label>
        <div class="pa" style="margin-top:10px"><button class="btn edit" data-act="gdSave">Save</button>${G.live() ? '<button class="btn d" data-act="gdOff">Disconnect</button>' : `<button class="btn p" data-act="gdOn" ${c.id ? '' : 'disabled'}>Connect Google Drive</button>`}${loc.length && c.id ? `<button class="btn edit" data-act="gdMove">Move ${loc.length} pictures to Drive</button>` : ''}</div>
        <p class="muted sm">Folders: <b>${esc(c.root)} / ${esc((F.factory && F.factory.name) || '')} / Articles & items · Customers & suppliers · Employees · Jobs · Documents</b>. The app can only see files it created (Google "drive.file" permission).</p></div>
        <div class="card"><h3>How to get the Client ID (once)</h3><ol class="sm"><li>Open <b>console.cloud.google.com</b> with the Google account that should own the pictures; create a project.</li><li>APIs & Services → Library → enable <b>Google Drive API</b>.</li><li>OAuth consent screen → External → app name, your email → add yourself as test user (or publish).</li><li>Credentials → Create credentials → <b>OAuth client ID</b> → Web application.</li><li>Authorised JavaScript origins: your website address (e.g. https://yourname.github.io) and, for the desktop app, <b>http://localhost:51735</b>.</li><li>Copy the Client ID here and press Connect.</li></ol></div></div>`;
  } });
  F.act.gdSave = () => F.run('gd', t => { t.put('sys_settings', Object.assign(F.clone(F.get('sys_settings', 'main') || { id: 'main' }), { gdClientId: F.val('gd_id').trim(), gdRoot: F.val('gd_root').trim() || 'Lanka Factory ERP', gdShare: F.chk('gd_sh') })); }, 'Saved').then(() => F.render());
  F.act.gdOn = () => G.connect().then(() => { F.toast('Google Drive connected'); F.render(); }).catch(e => F.toast(e.message, 'err'));
  F.act.gdOff = () => { G.disconnect(); F.toast('Disconnected'); F.render(); };
  F.act.gdMove = async () => { const loc = F.rows('sys_pictures'); if (!F.ask('Upload ' + loc.length + ' pictures to Google Drive and remove them from the system?')) return; try { await tok(); let n = 0; for (const lp of loc) { const r = F.get(lp.col, lp.rid); if (!r) continue; const blob = await (await fetch(lp.data)).blob(), up = await G.upload(blob, lp.name, KIND[lp.col]); await F.run('gdm', t => { t.del('sys_pictures', lp.id); t.put(lp.col, Object.assign(F.clone(r), { pics: (r.pics || []).map(p => p.local === lp.id ? Object.assign({}, p, { src: 'drive', drive: up.id, link: up.webViewLink || '', local: '' }) : p) })); }, false); n++; } F.toast(n + ' pictures moved to Google Drive'); F.render(); } catch (e) { F.toast(e.message, 'err'); } };
  F.MENU.forEach(g => { if (g.g === 'System' && !g.items.some(x => x[0] === 'pictures')) g.items.splice(1, 0, ['pictures', 'Pictures & Google Drive']); });
})(window.F);
