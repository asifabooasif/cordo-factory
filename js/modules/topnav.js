/* ============================================================================
   TOP MENU BAR (v3.23) — the menu runs across the top instead of down the left.
   · One row: CORDO · Home · Sales · Purchases · Production · Inventory · People &
     Payroll · Money · Accounting · Reports · Company & System · ★ · 🔎
   · Click a group → a panel with all its screens (icons, live badges, ☆ to
     favourite). The group of the screen you are on is underlined.
   · ★ = favourites + recent screens. 🔎 = search everything (Ctrl+K).
   · Small screens: ☰ opens every group in one panel.
   · "Side menu" in the ★ panel brings the old left menu back (per computer).
   ============================================================================ */
(F => {
  const esc = F.esc, LS = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k) || 'null'); return v == null ? d : v; } catch (e) { return d; } }, SS = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { } };
  const isTop = () => LS('ferp_navmode', 'top') !== 'side';
  let openG = null;
  const SHORT = { 'People & Payroll': 'People', 'Company & System': 'System' };   /* short names in the bar only */   // open group name, '__fav', '__all'
  const icon = id => (F.navIcon || {})[id] || '•';
  const allowed = id => F.navAllowed ? F.navAllowed(id) : !!F.routes[id];
  const groups = () => (F.MENU || []).map(g => ({ g: g.g, ic: g.ic, items: g.items.filter(([id]) => allowed(id)) })).filter(g => g.items.length);
  const groupOf = id => { const g = groups().find(x => x.items.some(([i]) => i === id)); return g ? g.g : ''; };

  const bar = () => { let b = F.$('topnav'); if (!b) { const main = document.querySelector('main.main'), top = main && main.querySelector('.top'); if (!top) return null;
      b = document.createElement('nav'); b.id = 'topnav'; b.className = 'topnav'; main.insertBefore(b, top); } return b; };

  const draw = () => {
    document.body.classList.toggle('navtop', isTop());
    const b = bar(); if (!b) return; if (!isTop()) { b.innerHTML = ''; b.hidden = true; panel(); return; } b.hidden = false;
    const cur = F.cur(), cg = groupOf(cur), bd = F.navBadges ? F.navBadges() : {};
    const gs = groups().map(g => { const red = g.items.some(([id]) => bd[id] && bd[id][1] === 'r');
      return `<button class="tng ${g.g === cg ? 'on' : ''} ${openG === g.g ? 'op' : ''}" data-act="tnOpen" data-id="${esc(g.g)}"><span class="tni">${g.ic}</span><span class="tnl">${esc(SHORT[g.g] || g.g)}</span>${red ? '<em class="tndot"></em>' : ''}<i>▾</i></button>`; }).join('');
    b.innerHTML = `<a class="tnbrand" href="#/dashboard" title="Dashboard"><span class="cordo-mark"></span><b>CORDO</b></a>
      <button class="tng tnham" data-act="tnOpen" data-id="__all" title="Menu">☰ Menu</button>
      <div class="tngs">${gs}</div>
      <div class="tnr"><button class="tng ${openG === '__fav' ? 'op' : ''}" data-act="tnOpen" data-id="__fav" title="Favourites & recent">★</button><button class="tnsearch" data-act="palette" title="Search everything (Ctrl+K)">🔎 <span>Search</span> <kbd>Ctrl K</kbd></button></div>`;
    panel();
  };

  const item = (id, l, bd, fv) => { const x = bd[id]; return `<a class="tpn ${id === F.cur() ? 'on' : ''}" href="#/${id}" data-act="tnGo" data-id="${id}"><span class="tpic">${icon(id)}</span><span class="tpl">${esc(l)}</span>${x && x[0] ? `<em class="nbd ${x[1]}">${x[0]}</em>` : ''}<s class="tpst ${fv.includes(id) ? 'on' : ''}" data-act="tnFav" data-id="${id}" title="${fv.includes(id) ? 'Remove from' : 'Add to'} favourites">★</s></a>`; };
  const panel = () => {
    let p = F.$('tnpanel'); const b = F.$('topnav');
    if (!openG || !b || b.hidden) { if (p) p.remove(); return; }
    if (!p) { p = document.createElement('div'); p.id = 'tnpanel'; p.className = 'tnpanel'; document.body.appendChild(p); }
    const bd = F.navBadges ? F.navBadges() : {}, fv = (F.navFavs ? F.navFavs() : []).filter(allowed), G = groups();
    let h = '';
    if (openG === '__fav') { const rc = LS('ferp_recent', []).filter(id => allowed(id) && !fv.includes(id)).slice(0, 8);
      h = `<div class="tpcol"><h4>★ Favourites</h4>${fv.length ? fv.map(id => item(id, F.navLabel ? F.navLabel(id) : id, bd, fv)).join('') : '<p class="muted sm">Click ☆ next to any screen to add it here.</p>'}</div><div class="tpcol"><h4>🕘 Recent</h4>${rc.map(id => item(id, F.navLabel ? F.navLabel(id) : id, bd, fv)).join('') || '<p class="muted sm">—</p>'}</div>
        <div class="tpfoot2"><span class="muted sm">Signed in: <b>${esc((F.$('uname') || {}).textContent || '')}</b> · ${esc((F.$('urole') || {}).textContent || '')}</span><span><button class="btn sm" data-act="theme">Theme</button> <button class="btn sm" data-act="tnSide">Side menu</button> <button class="btn sm" data-act="signOut">Sign out</button></span></div>`;
    } else if (openG === '__all') h = G.map(g => `<div class="tpcol"><h4>${g.ic} ${esc(g.g)}</h4>${g.items.map(([id, l]) => item(id, l, bd, fv)).join('')}</div>`).join('') + `<div class="tpfoot2"><span></span><span><button class="btn sm" data-act="theme">Theme</button> <button class="btn sm" data-act="signOut">Sign out</button></span></div>`;
    else { const g = G.find(x => x.g === openG); if (!g) { openG = null; return panel(); }
      const n = g.items.length, cols = n > 14 ? 3 : n > 6 ? 2 : 1, per = Math.ceil(n / cols);
      h = Array.from({ length: cols }, (_, c) => `<div class="tpcol">${c === 0 ? `<h4>${g.ic} ${esc(g.g)}</h4>` : '<h4>&nbsp;</h4>'}${g.items.slice(c * per, c * per + per).map(([id, l]) => item(id, l, bd, fv)).join('')}</div>`).join(''); }
    p.className = 'tnpanel ' + (openG === '__all' ? 'wide' : openG === '__fav' ? 'fav' : '');
    p.innerHTML = h;
    /* place under its button */
    const btn = [...b.querySelectorAll('.tng')].find(x => x.dataset.id === openG), r = (btn || b).getBoundingClientRect(), W = p.offsetWidth;
    p.style.top = (b.getBoundingClientRect().bottom + 2) + 'px';
    p.style.left = Math.max(8, Math.min(window.innerWidth - W - 8, openG === '__all' ? 8 : r.left)) + 'px';
  };

  F.act.tnOpen = id => { openG = openG === id ? null : id; draw(); };
  F.act.tnGo = id => { openG = null; panel(); if (F.cur() === id) draw(); else location.hash = '#/' + id; };
  F.act.tnFav = (id, el, e) => { if (e) { e.preventDefault(); e.stopPropagation(); } F.act.navFav(id, el, e); draw(); };
  F.act.tnSide = () => { SS('ferp_navmode', 'side'); openG = null; draw(); F.toast && F.toast('Side menu back — to use the top menu again: Settings button ⇧ at the top of the side menu'); F.renderNav && F.renderNav(); };
  F.act.tnTop = () => { SS('ferp_navmode', 'top'); openG = null; draw(); };

  /* redraw with the sidebar (badges, active screen) */
  const rn = F.renderNav; F.renderNav = function () { const r = rn.apply(this, arguments); try { draw(); const nav = F.$('nav'); if (nav && !isTop() && !nav.querySelector('.tnback')) nav.insertAdjacentHTML('afterbegin', '<button class="tnback" data-act="tnTop">⇧ Use the top menu</button>'); } catch (e) { console.warn(e); } return r; };
  document.addEventListener('mousedown', e => { if (!openG) return; const p = F.$('tnpanel'), b = F.$('topnav'); if ((p && p.contains(e.target)) || (b && b.contains(e.target))) return; openG = null; draw(); }, true);
  document.addEventListener('keydown', e => { if (openG && e.key === 'Escape') { openG = null; draw(); } });
  window.addEventListener('hashchange', () => { openG = null; setTimeout(draw, 0); });
  window.addEventListener('resize', () => { if (openG) panel(); });
  document.body.classList.toggle('navtop', isTop());
})(window.F);
