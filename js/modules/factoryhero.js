/* The factory picture on the Dashboard (v3.38.0): materials → tops → finishing → slippers → store → shop,
   with the real figures of the period. Every figure opens its screen. The look comes from CORDO Rubber. */
(F => {
  const esc = F.esc, today = F.today, n0 = v => Math.round(v || 0).toLocaleString('en-US'), KEY = 'ferp_hero';
  const PER = [['day', 'Today'], ['week', 'This week'], ['month', 'This month'], ['last', 'Last month']];
  const per = () => { let p = ''; try { p = localStorage.getItem(KEY); } catch (e) { } return PER.some(x => x[0] === p) ? p : 'month'; };
  const range = p => { const t = today(), m = t.slice(0, 7) + '-01'; if (p === 'day') return [t, t]; if (p === 'week') return [F.addDays(t, -((new Date(t + 'T00:00:00').getDay() + 6) % 7)), t]; if (p === 'last') { const e = F.addDays(m, -1); return [e.slice(0, 7) + '-01', e]; } return [m, t]; };
  const packOf = id => (F.item(id) || {}).pack || 1;
  F.heroData = (a, b) => { const o = { mat: 0, tops: 0, fin: 0, today: 0, wait: 0, left: 0, store: 0, sold: 0, ready: 0 }, inR = d => d >= a && d <= b, t = today();
    const logged = new Set(F.live('prd_logs').map(l => l.job));
    F.rows('prd_jobs').filter(j => j.status !== 'cancelled').forEach(j => { const keys = [...new Set((j.lines || []).map(l => F.key(l.item, l.variant)))], open = j.status === 'open', P = logged.has(j.id) ? F.topPlans(j.id) : {};
      Object.values(P).forEach(p => { p.tops.forEach(x => { if (inR(x.l.date)) o.tops += x.l.pairs; }); p.fins.forEach(x => { if (inR(x.l.date)) o.tops += x.need + x.self; }); if (open) o.wait += p.wait; });
      keys.forEach(k => { const [i, v] = k.split('|'), f = d => logged.has(j.id) ? F.jobFinishedPairs(j, i, v, null, d) : 0, to = f(b); o.fin += to - f(F.addDays(a, -1)); const now = b === t ? to : f(t); o.today += now - f(F.addDays(t, -1)); if (open) { o.left += Math.max(0, F.jobPlanned(j, i, v) - now); o.finNow = (o.finNow || 0) + now; } });
      if (open) o.ready += -F.jobReleased(j.id); });
    o.ready = Math.max(0, o.ready + (o.finNow || 0));
    F.ledger({ a: '1310', from: a, to: b }).forEach(l => { if (l.memo === 'Material') o.mat += l.dr - l.cr; });
    Object.entries(F.stockMap()).forEach(([k, s]) => { const i = F.item(k.split('|')[0]); if (i && i.cat === F.FG) o.store += s.qty * (i.pack || 1); });
    F.live('sal_invoices').filter(i => !i.opening && !i.charge && inR(i.date)).forEach(i => (i.lines || []).forEach(l => { const it = F.item(l.item); if (it && it.cat === F.FG) o.sold += (l.qty || 0) * packOf(l.item); }));
    F.live('sal_returns').filter(r => inR(r.date)).forEach(r => (r.lines || []).forEach(l => { const it = F.item(l.item); if (it && it.cat === F.FG) o.sold -= (l.qty || 0) * packOf(l.item); }));
    o.sold = Math.max(0, o.sold);
    return o; };
  /* the drawing */
  const lab = (x, y, t, v, big, go) => `<a href="#/${go}" class="fh-l"><text x="${x}" y="${y}" class="fh-t">${t}</text><text x="${x}" y="${y + (big ? 36 : 28)}" class="${big ? 'fh-b' : 'fh-n'}">${v}</text></a>`;
  const slipper = (x, r) => `<g transform="translate(${x} 0) rotate(${r} 34 60)"><path d="M34 0C54 0 68 16 68 38c0 18-7 28-7 46 0 22-10 38-27 38S7 106 7 84C7 66 0 56 0 38 0 16 14 0 34 0z" fill="#ffd166"/><path d="M4 54C10 30 22 18 34 17c12 1 24 13 30 37" fill="none" stroke="#fff" stroke-width="10" stroke-linecap="round"/></g>`;
  const scene = d => `<svg class="fh-svg" viewBox="0 14 1300 350" role="img" aria-label="Materials ${F.m(d.mat)}, tops ${n0(d.tops)}, finished pairs ${n0(d.fin)}, in the store ${n0(d.store)}, sold ${n0(d.sold)}"><defs><linearGradient id="fhg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".34"/><stop offset="1" stop-color="#fff" stop-opacity=".1"/></linearGradient></defs>
    <g class="fh-w"><path d="M296 150H410M628 150H742M914 150H1016"/></g>
    <g class="fh-y"><path d="M1106 262V326H872M724 326H566"/></g>
    <g class="fh-o">
      <!-- cloth roll and soles -->
      <rect x="150" y="96" width="86" height="104" rx="10"/><ellipse cx="193" cy="96" rx="43" ry="15"/><ellipse cx="193" cy="96" rx="15" ry="5"/><path d="M236 124c22 4 34 20 34 40v36h-34"/>
      <path d="M150 218h120M158 206h104" />
      <!-- sewing machine: tops -->
      <path d="M438 118c0-14 10-24 24-24h112c18 0 30 12 30 30v66h-44v-40H486v18h-48z"/><rect x="426" y="190" width="192" height="26" rx="7"/><g class="fh-spin" style="transform-origin:604px 122px"><circle cx="604" cy="122" r="19"/><path d="M604 105v34M587 122h34"/></g><path class="fh-needle" d="M462 168v18"/><path d="M500 94V78h22v16"/>
      <!-- press: finishing -->
      <rect x="756" y="74" width="148" height="22" rx="6"/><path d="M770 96v98M890 96v98"/><rect x="756" y="194" width="148" height="22" rx="6"/><path d="M830 74V54"/><g class="fh-press"><path d="M830 96v14"/><rect x="792" y="110" width="76" height="18" rx="5"/></g><path d="M796 186c4-20 18-22 34-14s34 2 38 14z"/>
      <!-- store: boxes -->
      <rect x="742" y="312" width="58" height="42" rx="5"/><rect x="804" y="312" width="58" height="42" rx="5"/><rect x="773" y="266" width="58" height="42" rx="5"/><path d="M771 312v14M833 312v14M802 266v14"/>
      <!-- van to the shop -->
      <g class="fh-van"><path d="M452 296h94v48h-94z"/><path d="M452 308h-24l-16 20v16h40z"/><circle cx="440" cy="346" r="11" class="fh-solid"/><circle cx="520" cy="346" r="11" class="fh-solid"/></g>
    </g>
    <g class="fh-sl" transform="translate(1032 90)">${slipper(0, -4)}${slipper(80, 4)}</g>
    ${lab(150, 256, 'Materials used', F.rs(Math.round(d.mat / 100) * 100).replace(/\.00$/, ''), 0, 'jobs')}
    ${lab(438, 36, 'Tops made', n0(d.tops), 0, 'proddays')}${d.wait ? `<a href="#/jobs" class="fh-l"><text x="438" y="246" class="fh-t fh-am">${n0(d.wait)} tops wait for finishing</text></a>` : ''}
    ${lab(918, 58, 'Still to make', n0(d.left), 0, 'jobs')}
    ${lab(1130, 256, 'Finished pairs', n0(d.fin), 1, 'proddays')}
    <a href="#/stock" class="fh-l"><text x="742" y="248" class="fh-t">In the store</text><text x="846" y="296" class="fh-n">${n0(d.store)}</text></a>
    <g class="fh-e">${lab(394, 312, 'Sold', n0(d.sold), 0, 'invoices')}</g></svg>`;
  const BTN = [['logNew', 'Daily production'], ['jobNew', 'New job'], ['invNew', 'Sales invoice'], ['billNew', 'Supplier bill'], ['vNew', 'Expense', 'payment'], ['rcNew', 'Money received']];
  F.factoryHero = () => { const p = per(), [a, b] = range(p), d = F.heroData(a, b), mon = new Date(a + 'T00:00:00').toLocaleDateString('en-GB', { month: 'long' }), when = { day: 'today', week: 'this week', month: 'in ' + mon, last: 'in ' + mon }[p], none = !F.rows('prd_jobs').length;
    const st = [['Materials used', F.rs(Math.round(d.mat / 100) * 100).replace(/\.00$/, ''), 'jobs'], ['Tops made', n0(d.tops), 'proddays'], ['Finished pairs', n0(d.fin), 'proddays'], ['Still to make', n0(d.left), 'jobs'], ['In the store', n0(d.store), 'stock'], ['Sold', n0(d.sold), 'invoices']];
    return `<section class="fhero"><div class="fh-h"><div><h2>${none ? 'Welcome. Let’s start the factory' : `${n0(d.fin)} pairs finished ${esc(when)}`}</h2><p>${none ? 'Enter the work of the factory and this picture comes alive.' : `${p === 'day' || p === 'last' ? '' : n0(d.today) + ' today. '}${d.ready ? n0(d.ready) + ' finished pairs are ready to go to the store.' : 'All finished pairs are in the store.'}`}</p></div><select data-on="fhPer" aria-label="Period">${PER.map(x => `<option value="${x[0]}" ${x[0] === p ? 'selected' : ''}>${x[1]}</option>`).join('')}</select></div>${scene(d)}<div class="fh-s">${st.map(x => `<a href="#/${x[2]}"><small>${x[0]}</small><b>${x[1]}</b></a>`).join('')}</div><div class="fh-btn">${BTN.map(x => `<button class="edit" data-act="${x[0]}"${x[2] ? ` data-id="${x[2]}"` : ''}>${x[1]}</button>`).join('')}</div></section>`; };
  F.on.fhPer = el => { try { localStorage.setItem(KEY, el.value); } catch (e) { } F.render(); };
  const R = F.routes.dashboard, r0 = R.render; R.render = function () { const h = r0.apply(this, arguments); try { return F.factoryHero() + h; } catch (e) { console.warn('factory picture', e); return h; } };
})(window.F);
