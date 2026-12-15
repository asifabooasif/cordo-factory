/* ============================================================================
   TABS BAR v2 (v3.23)
   No sideways scrolling any more. The tabs that fit stay in one row; the rest go
   into "▾ N more". "☰ All tabs" opens one panel with every open screen,
   the ★ favourites, recent screens and a search — click to open, ✕ to close,
   ☆/★ to pin. The screen you are on is always visible in the row.
   ============================================================================ */
(F => {
  const K0 = 'ferp_tabs_' + (F.user || 'u'), K = () => K0;   /* same key as the tabs bar (productivity.js) */
  const load = () => { try { return Object.assign({ open: [], fav: [], recent: [] }, JSON.parse(localStorage.getItem(K()) || '{}')); } catch (e) { return { open: [], fav: [], recent: [] }; } };
  const save = s => { try { localStorage.setItem(K(), JSON.stringify(s)); } catch (e) { } };
  const title = id => (F.routes[id] || {}).title || id;
  const esc = F.esc;
  let open = false, q = '';

  /* lay the row out: hide what does not fit, keep the active tab visible */
  const layout = () => { const bar = F.$('tabbar'); if (!bar) return;
    let row = bar.querySelector('.tbrow'), tools = bar.querySelector('.tbtools');
    if (!row) { row = document.createElement('div'); row.className = 'tbrow'; tools = document.createElement('div'); tools.className = 'tbtools';
      [...bar.querySelectorAll('a.tb')].forEach(a => row.appendChild(a)); const add = bar.querySelector('.tb.add');
      tools.innerHTML = `<button class="tb more" data-act="tabsAll" title="Tabs that do not fit"></button><button class="tb all" data-act="tabsAll" title="All tabs · favourites · recent (Alt+T)">☰ All tabs</button>`; if (add) tools.appendChild(add);
      bar.appendChild(row); bar.appendChild(tools); }
    const tabs = [...row.querySelectorAll('a.tb')]; tabs.forEach(a => { a.style.display = ''; });
    const W = row.clientWidth, on = tabs.find(a => a.classList.contains('on'));
    let used = 0, hidden = [];
    const w = tabs.map(a => a.offsetWidth + 4), onW = on ? w[tabs.indexOf(on)] : 0;
    tabs.forEach((a, i) => { if (a === on) return; if (used + w[i] + onW > W) { a.style.display = 'none'; hidden.push(a); } else used += w[i]; });
    const more = tools.querySelector('.more'); more.style.display = hidden.length ? '' : 'none'; more.textContent = '▾ ' + hidden.length + ' more';
    more.classList.toggle('hot', hidden.length > 0);
  };

  /* one panel with everything */
  const panel = () => { const s = load(), cur = F.cur(), Q = q.toLowerCase(), m = id => !Q || title(id).toLowerCase().includes(Q) || id.includes(Q);
    const fav = s.fav.filter(x => F.routes[x] && m(x)), opn = s.open.filter(x => F.routes[x] && !s.fav.includes(x) && m(x)), rec = (s.recent || []).filter(x => F.routes[x] && !s.fav.includes(x) && !s.open.includes(x) && m(x)).slice(0, 8);
    const item = (id, kind) => `<div class="tpi ${id === cur ? 'on' : ''}"><a href="#/${id}" data-act="tabsGo" data-id="${id}">${kind === 'fav' ? '<b class="st">★</b>' : kind === 'rec' ? '<span class="mu">↺</span>' : '<span class="dotx"></span>'}${esc(title(id))}</a>
      <span class="tpa">${kind !== 'fav' ? `<button title="Pin as favourite" data-act="tabsPin" data-id="${id}">☆</button>` : `<button title="Unpin" data-act="tabsPin" data-id="${id}">★</button>`}${kind === 'open' ? `<button title="Close" data-act="tabsClose" data-id="${id}">✕</button>` : ''}</span></div>`;
    const sec = (h, ids, kind, extra) => ids.length ? `<div class="tps"><div class="tph">${h} <small>${ids.length}</small>${extra || ''}</div>${ids.map(id => item(id, kind)).join('')}</div>` : '';
    return `<div class="tpsearch"><input id="tp_q" placeholder="Find a tab or screen…" value="${esc(q)}" data-on="tabsQ" autocomplete="off"></div>
      <div class="tpcols">${sec('★ Favourites', fav, 'fav')}${sec('Open screens', opn, 'open', opn.length ? '<button class="lnk" data-act="tabsCloseAll">Close all</button>' : '')}${sec('Recent', rec, 'rec')}
      ${!fav.length && !opn.length && !rec.length ? '<p class="muted sm" style="padding:10px">Nothing found — press Ctrl+K to search everything.</p>' : ''}</div>
      <div class="tpfoot muted sm">Alt+1…9 open tab · Alt+← → previous / next · Alt+W close · Alt+T this list</div>`; };
  const drawPanel = () => { let p = F.$('tabpanel'); const bar = F.$('tabbar'); if (!open || !bar) { if (p) p.remove(); return; }
    if (!p) { p = document.createElement('div'); p.id = 'tabpanel'; p.className = 'tabpanel'; document.body.appendChild(p); }
    const r = bar.getBoundingClientRect(); p.style.top = (r.bottom + 4) + 'px'; p.style.right = Math.max(8, window.innerWidth - r.right + 14) + 'px';
    p.innerHTML = panel(); const i = F.$('tp_q'); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } };
  F.act.tabsAll = () => { open = !open; q = ''; drawPanel(); };
  F.on.tabsQ = el => { q = el.value; const keep = el.selectionStart; drawPanel(); const i = F.$('tp_q'); if (i) i.setSelectionRange(keep, keep); };
  F.act.tabsGo = (id, el, e) => { if (e) e.preventDefault(); open = false; drawPanel(); F.go ? F.go(id) : (location.hash = '#/' + id); };
  F.act.tabsPin = (id, el, e) => { if (e) { e.preventDefault(); e.stopPropagation(); } const s = load(); if (s.fav.includes(id)) s.fav = s.fav.filter(x => x !== id); else { s.fav.push(id); s.open = s.open.filter(x => x !== id); } save(s); F.render(); open = true; drawPanel(); };
  F.act.tabsClose = (id, el, e) => { if (e) { e.preventDefault(); e.stopPropagation(); } const s = load(); s.open = s.open.filter(x => x !== id); save(s); if (F.cur() === id) { open = false; drawPanel(); F.go((s.fav[0] || 'dashboard')); } else { F.render(); open = true; drawPanel(); } };
  F.act.tabsCloseAll = (id, el, e) => { if (e) { e.preventDefault(); e.stopPropagation(); } const s = load(), cur = F.cur(); s.open = s.open.filter(x => x === cur && !s.fav.includes(x)); save(s); F.render(); open = true; drawPanel(); };

  /* after every screen draw, lay the bar out again */
  const r0 = F.render; F.render = function () { const r = r0.apply(this, arguments); try { if (F.fid) { layout(); if (open) drawPanel(); } } catch (e) { console.warn(e); } return r; };
  let rt; window.addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => { try { layout(); if (open) drawPanel(); } catch (e) { } }, 120); });
  document.addEventListener('mousedown', e => { if (!open) return; const p = F.$('tabpanel'); if (p && p.contains(e.target)) return; if (e.target.closest && e.target.closest('.tbtools')) return; open = false; drawPanel(); }, true);
  document.addEventListener('keydown', e => { if (e.altKey && (e.key === 't' || e.key === 'T')) { e.preventDefault(); F.act.tabsAll(); } else if (open && e.key === 'Escape') { open = false; drawPanel(); }
    else if (open && e.key === 'Enter' && e.target && e.target.id === 'tp_q') { const a = F.$('tabpanel').querySelector('.tpi a'); if (a) F.act.tabsGo(a.dataset.id); } });
  window.addEventListener('hashchange', () => { if (open) { open = false; drawPanel(); } });
})(window.F);
