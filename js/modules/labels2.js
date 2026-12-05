/* ============================================================================
   ARTICLE LABELS — customisable
   ---------------------------------------------------------------------------
   · Big article number, small barcode (EAN-13 of the colour pack; Code 128 of
     the article code when a pack has no EAN-13).
   · Sheet presets (A4 3×8, 3×10, 4×10, 5×13, 2×7) and label-printer rolls
     (50×25, 40×30, 60×40, 38×25 mm) or fully custom sizes.
   · Choose what is printed (name, colour, sizes, pairs per pack, category,
     price, company), font size of the article number, barcode height/width,
     alignment, borders, and the first free position on a used sheet.
   · Live preview; printing goes through a hidden frame, so it works the same
     in the browser and in the Windows desktop app (no pop-up windows).
   · Quantities: type them, or fill = packs in stock / from a goods release.
   Options are remembered on this computer.
   ============================================================================ */
(F => {
  const esc = F.esc, KEY = 'ferp_lbl2';
  const PRESETS = {
    a4_3x8: { l: 'A4 · 3 × 8 = 24 labels (70 × 37 mm)', page: 'A4', cols: 3, rows: 8, w: 70, h: 37.1, mt: 0, ml: 0, gap: 0 },
    a4_3x10: { l: 'A4 · 3 × 10 = 30 labels (70 × 29.7 mm)', page: 'A4', cols: 3, rows: 10, w: 70, h: 29.7, mt: 0, ml: 0, gap: 0 },
    a4_4x10: { l: 'A4 · 4 × 10 = 40 labels (52.5 × 29.7 mm)', page: 'A4', cols: 4, rows: 10, w: 52.5, h: 29.7, mt: 0, ml: 0, gap: 0 },
    a4_5x13: { l: 'A4 · 5 × 13 = 65 mini labels (38 × 21 mm)', page: 'A4', cols: 5, rows: 13, w: 38.1, h: 21.2, mt: 10.7, ml: 9.75, gap: 0 },
    a4_2x7: { l: 'A4 · 2 × 7 = 14 big labels (99 × 38 mm)', page: 'A4', cols: 2, rows: 7, w: 99.1, h: 38.1, mt: 15, ml: 4.7, gap: 2.5 },
    roll_50x25: { l: 'Label printer roll · 50 × 25 mm', page: 'roll', cols: 1, rows: 1, w: 50, h: 25, mt: 0, ml: 0, gap: 0 },
    roll_40x30: { l: 'Label printer roll · 40 × 30 mm', page: 'roll', cols: 1, rows: 1, w: 40, h: 30, mt: 0, ml: 0, gap: 0 },
    roll_60x40: { l: 'Label printer roll · 60 × 40 mm', page: 'roll', cols: 1, rows: 1, w: 60, h: 40, mt: 0, ml: 0, gap: 0 },
    roll_38x25: { l: 'Label printer roll · 38 × 25 mm', page: 'roll', cols: 1, rows: 1, w: 38, h: 25, mt: 0, ml: 0, gap: 0 },
    custom: { l: 'Custom size…', page: 'A4', cols: 3, rows: 8, w: 70, h: 37, mt: 0, ml: 0, gap: 0 }
  };
  const DEF = { preset: 'a4_3x8', artPt: 30, bcH: 6, bcW: 62, bcDigits: true, name: false, color: true, sizes: true, pack: true, cat: false, price: false, company: false, border: true, align: 'center', start: 1, c128: true, cw: 70, ch: 37, ccols: 3, crows: 8, cmt: 0, cml: 0, cgap: 0 };
  const opt = () => { try { return Object.assign({}, DEF, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (e) { return Object.assign({}, DEF); } };
  const saveOpt = o => { try { localStorage.setItem(KEY, JSON.stringify(o)); } catch (e) { } };
  const geo = o => { const p = PRESETS[o.preset] || PRESETS.a4_3x8; return o.preset === 'custom' ? { page: 'A4', cols: +o.ccols || 1, rows: +o.crows || 1, w: +o.cw || 50, h: +o.ch || 25, mt: +o.cmt || 0, ml: +o.cml || 0, gap: +o.cgap || 0 } : p; };

  /* ---------------- barcodes (bars only; digits drawn small under them) ---------------- */
  const L = ['0001101', '0011001', '0010011', '0111101', '0100011', '0110001', '0101111', '0111011', '0110111', '0001011'], G = ['0100111', '0110011', '0011011', '0100001', '0011101', '0111001', '0000101', '0010001', '0001001', '0010111'], R = ['1110010', '1100110', '1101100', '1000010', '1011100', '1001110', '1010000', '1000100', '1001000', '1110100'], PAR = ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG', 'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL'];
  const ean = c => { let b = '101'; const p = PAR[+c[0]]; for (let i = 1; i < 7; i++) b += (p[i - 1] === 'L' ? L : G)[+c[i]]; b += '01010'; for (let i = 7; i < 13; i++) b += R[+c[i]]; return b + '101'; };
  const C128 = ['212222', '222122', '222221', '121223', '121322', '131222', '122213', '122312', '132212', '221213', '221312', '231212', '112232', '122132', '122231', '113222', '123122', '123221', '223211', '221132', '221231', '213212', '223112', '312131', '311222', '321122', '321221', '312212', '322112', '322211', '212123', '212321', '232121', '111323', '131123', '131321', '112313', '132113', '132311', '211313', '231113', '231311', '112133', '112331', '132131', '113123', '113321', '133121', '313121', '211331', '231131', '213113', '213311', '213131', '311123', '311321', '331121', '312113', '312311', '332111', '314111', '221411', '431111', '111224', '111422', '121124', '121421', '141122', '141221', '112214', '112412', '122114', '122411', '142112', '142211', '241211', '221114', '413111', '241112', '134111', '111242', '121142', '121241', '114212', '124112', '124211', '411212', '421112', '421211', '212141', '214121', '412121', '111143', '111341', '131141', '114113', '114311', '411113', '411311', '113141', '114131', '311141', '411131', '211412', '211214', '211232', '2331112'];
  const c128 = txt => { const v = [104].concat(txt.split('').map(ch => Math.min(94, Math.max(0, ch.charCodeAt(0) - 32)))); let sum = 104; v.slice(1).forEach((x, i) => sum += x * (i + 1)); v.push(sum % 103, 106); let b = ''; v.forEach(x => C128[x].split('').forEach((w, i) => b += (i % 2 ? '0' : '1').repeat(+w))); return b; };
  F.bars = (bits, hmm, wpct, digits, txt) => { let d = '', i = 0; while (i < bits.length) { if (bits[i] === '1') { let j = i; while (j < bits.length && bits[j] === '1') j++; d += `M${i},0h${j - i}v10h-${j - i}z`; i = j; } else i++; } return `<div class="bcw" style="width:${wpct}%"><svg viewBox="0 0 ${bits.length} 10" preserveAspectRatio="none" shape-rendering="crispEdges" style="width:100%;height:${hmm}mm;display:block"><path d="${d}"/></svg>${digits ? `<div class="bcd">${esc(txt)}</div>` : ''}</div>`; };
  const barcodeOf = (code, artCode, o) => { if (/^\d{13}$/.test(code || '')) return F.bars(ean(code), o.bcH, o.bcW, o.bcDigits, code); if (o.c128 && (code || artCode)) { const t = String(code || artCode).replace(/[^\x20-\x7e]/g, '').slice(0, 24); return F.bars(c128(t), o.bcH, o.bcW, o.bcDigits, t); } return ''; };

  /* ---------------- one label + the print document ---------------- */
  const labelHtml = (k, o) => {
    const it = F.item(k.split('|')[0]) || {}, va = F.variant(k.split('|')[1]) || {}, s = F.settings();
    const line2 = [o.color && va.color ? `<b>${esc(va.color)}</b>` : '', o.sizes && it.sizeRun ? esc(String(it.sizeRun).split(',').map(x => x.trim()).filter(Boolean).join(' · ')) : ''].filter(Boolean).join(' &nbsp; ');
    const line3 = [o.pack && it.pack ? it.pack + ' pairs' : '', o.cat && it.sub ? esc(it.sub) : '', o.price && it.price ? 'Rs ' + F.m(it.price) : ''].filter(Boolean).join(' · ');
    return `<div class="lb">${o.company ? `<div class="co">${esc(s.company || (F.factory || {}).name || '')}</div>` : ''}<div class="ar">${esc(it.code || '')}</div>${o.name && it.name && it.name !== it.code ? `<div class="nm">${esc(it.name)}</div>` : ''}${line2 ? `<div class="l2">${line2}</div>` : ''}${line3 ? `<div class="l3">${line3}</div>` : ''}${barcodeOf(va.barcode, it.code, o)}</div>`;
  };
  const docCss = (o, g) => `@page{size:${g.page === 'roll' ? g.w + 'mm ' + g.h + 'mm' : 'A4'};margin:0}*{box-sizing:border-box}html,body{margin:0;padding:0;background:#fff;color:#000;font-family:Arial,Helvetica,sans-serif;-webkit-print-color-adjust:exact;print-color-adjust:exact}
    .sh{display:grid;grid-template-columns:repeat(${g.cols},${g.w}mm);grid-auto-rows:${g.h}mm;column-gap:${g.gap}mm;padding:${g.mt}mm 0 0 ${g.ml}mm;${g.page === 'roll' ? '' : 'width:210mm;height:297mm;'}page-break-after:always;break-after:page;overflow:hidden}.sh:last-child{page-break-after:auto;break-after:auto}
    .lb{width:${g.w}mm;height:${g.h}mm;padding:1.2mm 1.8mm;overflow:hidden;display:flex;flex-direction:column;justify-content:center;align-items:${o.align === 'left' ? 'flex-start' : 'center'};text-align:${o.align};${o.border ? 'outline:0.2mm dashed #aaa;outline-offset:-0.3mm;' : ''}line-height:1.05}
    .ar{font-size:${o.artPt}pt;font-weight:900;letter-spacing:.5px;line-height:.95}.co{font-size:6.5pt;letter-spacing:.6px;text-transform:uppercase;color:#333}.nm{font-size:7pt;margin-top:.4mm}.l2{font-size:8pt;margin-top:.6mm}.l3{font-size:6.5pt;color:#222;margin-top:.3mm}
    .bcw{margin-top:.8mm}.bcw path{fill:#000}.bcd{font-size:5.5pt;letter-spacing:1px;text-align:center;margin-top:.2mm}.e{outline:none!important}`;
  const sheets = (list, o) => { const g = geo(o), per = g.cols * g.rows, cells = []; if (g.page !== 'roll') for (let i = 1; i < Math.min(+o.start || 1, per); i++) cells.push('<div class="lb e"></div>'); list.forEach(([k, n]) => { for (let x = 0; x < n; x++) cells.push(labelHtml(k, o)); }); let h = ''; for (let i = 0; i < cells.length; i += per) h += `<div class="sh">${cells.slice(i, i + per).join('')}</div>`; return { h, n: cells.length - ((g.page !== 'roll' ? Math.min(+o.start || 1, per) : 1) - 1), pages: Math.ceil(cells.length / per), g }; };
  const printFrame = html => { const fr = document.createElement('iframe'); fr.className = 'lblframe'; fr.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0'; document.body.appendChild(fr); const w = fr.contentWindow; if (!w) return F.toast('Could not open the print page', 'err'); const d = w.document; d.open(); d.write(html); d.close(); setTimeout(() => { try { if (fr.isConnected && fr.contentWindow) { fr.contentWindow.focus(); fr.contentWindow.print(); } } catch (e) { F.toast('Could not print: ' + e.message, 'err'); } setTimeout(() => fr.remove(), 60000); }, 350); };
  F.labelDoc = (list, o) => { o = o || opt(); const s = sheets(list, o); s.html = `<!doctype html><html><head><meta charset="utf-8"><title>Article labels</title><style>${docCss(o, s.g)}</style></head><body>${s.h}</body></html>`; return s; };
  F.printLabels = (list, o) => { o = o || opt(); list = (list || []).filter(([, n]) => n > 0); if (!list.length) return F.toast('Enter label quantities', 'err'); const s = F.labelDoc(list, o); printFrame(s.html); F.toast(s.n + ' labels · ' + s.pages + (s.g.page === 'roll' ? ' labels on the roll' : ' sheet(s)')); };

  /* ---------------- screen ---------------- */
  const Q = () => F.S._lblQ || (F.S._lblQ = {});
  F.route('labels', {
    title: 'Article Labels', render() {
      const o = opt(), s = F.st('labels', { q: '', cat: '' }), q = Q(), g = geo(o);
      const all = F.skus(i => i.cat === F.FG), cats = [...new Set(all.map(x => (F.item(x.item) || {}).sub || 'Other'))].sort();
      const list = all.filter(x => (!s.cat || ((F.item(x.item) || {}).sub || 'Other') === s.cat) && (!s.q || (x.code + ' ' + x.name + ' ' + x.color + ' ' + x.barcode).toLowerCase().includes(s.q.toLowerCase())));
      const chosen = Object.entries(q).filter(([, n]) => n > 0), total = F.sum(chosen, ([, n]) => n), per = g.cols * g.rows;
      const ck = (k, l) => `<label class="sm" style="display:inline-flex;gap:4px;align-items:center;margin:2px 10px 2px 0"><input type="checkbox" data-on="lbO" data-k="${k}" ${o[k] ? 'checked' : ''}> ${l}</label>`;
      const num = (k, l, min, max, st) => `<label class="sm" style="display:inline-flex;flex-direction:column;gap:2px;margin-right:10px">${l}<input type="number" data-on="lbO" data-k="${k}" value="${o[k]}" min="${min}" max="${max}" step="${st || 1}" style="width:72px"></label>`;
      const sample = chosen[0] ? chosen[0][0] : list[0] ? list[0].item + '|' + list[0].variant : '';
      const scale = Math.min(1, 300 / (g.w * 3.78));
      const prev = sample ? `<div style="display:flex;justify-content:center;padding:10px;background:repeating-conic-gradient(var(--s2) 0 25%,var(--s) 0 50%) 0 0/16px 16px;border-radius:10px"><div style="transform:scale(${scale.toFixed(3)});transform-origin:top center;height:${(g.h * 3.78 * scale + 4).toFixed(0)}px"><div style="background:#fff;color:#000;box-shadow:0 2px 10px #0003"><style>${docCss(Object.assign({}, o, { border: false }), g).replace(/@page[^}]*}/, '').replace(/html,body\{[^}]*}/, '').replace(/\.sh\{[^}]*}/, '')}</style>${labelHtml(sample, o)}</div></div></div><p class="muted sm" style="text-align:center">Actual size ${g.w} × ${g.h} mm${scale < 1 ? ' (shown smaller)' : ''}</p>` : F.empty('Add finished goods first.');
      return F.head('Article labels', `<button class="btn" data-act="lbFillStock">Fill = packs in stock</button><button class="btn" data-act="lbFillRel">From a goods release…</button><button class="btn" data-act="lbClear">Clear</button><button class="btn p" data-act="lbPrint">🖨 Print ${total ? total + ' labels' : ''}</button>`, 'Big article number, small barcode. Choose the sheet or label-printer roll, what to print, and how many labels for each colour pack.')
        + `<div class="pgrid2" style="display:grid;grid-template-columns:minmax(330px,1fr) 2fr;gap:12px;align-items:start"><div>
          <div class="card"><h3>Label layout</h3>${F.fld('Sheet / roll', `<select data-on="lbO" data-k="preset">${Object.entries(PRESETS).map(([k, p]) => `<option value="${k}" ${o.preset === k ? 'selected' : ''}>${p.l}</option>`).join('')}</select>`)}
            ${o.preset === 'custom' ? `<div style="margin:4px 0">${num('cw', 'Width mm', 15, 210, .1)}${num('ch', 'Height mm', 10, 297, .1)}${num('ccols', 'Across', 1, 10)}${num('crows', 'Down', 1, 30)}${num('cmt', 'Top margin', 0, 40, .1)}${num('cml', 'Left margin', 0, 40, .1)}${num('cgap', 'Gap', 0, 20, .1)}</div>` : ''}
            <div style="margin:6px 0">${num('artPt', 'Article no. size (pt)', 8, 60)}${num('bcH', 'Barcode height (mm)', 2, 20, .5)}${num('bcW', 'Barcode width (%)', 20, 100, 5)}${g.page !== 'roll' ? num('start', 'Start at label no.', 1, per) : ''}</div>
            <div><b class="sm">Print on the label</b><br>${ck('color', 'Colour')}${ck('sizes', 'Size run')}${ck('pack', 'Pairs per pack')}${ck('name', 'Article name')}${ck('cat', 'Category')}${ck('price', 'Selling price')}${ck('company', 'Company name')}${ck('bcDigits', 'Barcode digits')}${ck('c128', 'Code 128 when no EAN-13')}${ck('border', 'Cut lines')}</div>
            <div style="margin-top:6px">${F.fld('Alignment', `<select data-on="lbO" data-k="align"><option value="center" ${o.align === 'center' ? 'selected' : ''}>Centre</option><option value="left" ${o.align === 'left' ? 'selected' : ''}>Left</option></select>`)}</div>
            <div class="pa" style="margin-top:8px"><button class="btn sm" data-act="lbReset">Reset to default</button></div></div>
          <div class="card"><h3>Preview</h3>${prev}<p class="sm" style="margin-top:8px">${total ? `<b>${total}</b> labels → ${g.page === 'roll' ? total + ' on the roll' : Math.ceil((total + (+o.start || 1) - 1) / per) + ' sheet(s) of ' + per}` : '<span class="muted">Enter quantities on the right.</span>'}</p></div></div>
          <div class="card"><div class="psf" style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:8px"><input placeholder="🔎 Article, colour, barcode…" value="${esc(s.q)}" data-on="lbQ" data-live="1" style="flex:1;min-width:180px"><select data-on="lbCat"><option value="">All categories</option>${cats.map(c => `<option ${s.cat === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select><label class="sm">Set all shown to <input type="number" id="lb_all" min="0" style="width:64px"></label><button class="btn sm" data-act="lbSetAll">Apply</button></div>
          ${F.table([['Article', x => `<b>${esc(x.code)}</b> <small class="muted">${esc(x.name)}</small>`], ['Category', x => esc((F.item(x.item) || {}).sub || '')], ['Colour', x => esc(x.color || '')], ['Barcode', x => x.barcode ? `<small>${esc(x.barcode)}</small>` : '<small class="muted">none</small>'], ['In stock', x => F.qf(F.stock(x.item, x.variant).qty) + ' packs', 'r'], ['Labels', x => `<input type="number" min="0" class="lblq r" data-on="lbN" data-live="1" data-k="${x.item}|${x.variant}" value="${q[x.item + '|' + x.variant] || ''}" style="width:80px">`, 'r']], list, { empty: 'No finished goods match.', filter: false })}</div></div>`;
    }
  });
  const rerender = () => { const a = document.activeElement, id = a && a.dataset && (a.dataset.k || a.dataset.on), pos = a && a.selectionStart; F.render(); if (id) { const b = F.$('view').querySelector(`[data-on="${a.dataset.on}"]${a.dataset.k ? `[data-k="${a.dataset.k}"]` : ''}`); if (b) { b.focus(); try { if (pos != null) b.setSelectionRange(pos, pos); } catch (e) { } } } };
  F.on.lbO = el => { const o = opt(), k = el.dataset.k; o[k] = el.type === 'checkbox' ? el.checked : el.type === 'number' ? +el.value : el.value; saveOpt(o); rerender(); };
  F.on.lbN = el => { Q()[el.dataset.k] = Math.max(0, parseInt(el.value) || 0); clearTimeout(F._lbt); F._lbt = setTimeout(rerender, 500); };
  F.on.lbQ = el => { F.st('labels').q = el.value; clearTimeout(F._lbq); F._lbq = setTimeout(rerender, 250); };
  F.on.lbCat = el => { F.st('labels').cat = el.value; F.render(); };
  F.act.lbSetAll = () => { const n = Math.max(0, parseInt(F.val('lb_all')) || 0); F.$$('.lblq').forEach(x => { Q()[x.dataset.k] = n; }); F.render(); };
  F.act.lbClear = () => { F.S._lblQ = {}; F.render(); };
  F.act.lbReset = () => { saveOpt({}); F.render(); };
  F.act.lbFillStock = () => { F.skus(i => i.cat === F.FG).forEach(x => { const n = Math.floor(F.stock(x.item, x.variant).qty); if (n > 0) Q()[x.item + '|' + x.variant] = n; }); F.render(); };
  F.act.lbFillRel = () => { const rs = F.live('prd_releases').sort((a, b) => b.date.localeCompare(a.date)).slice(0, 40); if (!rs.length) return F.toast('No goods releases yet', 'err'); F.modal('Labels for a goods release', F.table([['Date', r => F.fd(r.date)], ['No', r => esc(r.no || '')], ['Job', r => esc(F.jno(r.job))], ['Packs', r => F.sum(r.lines || [], l => l.packs || 0), 'r'], ['', r => `<button class="btn sm p" data-act="lbRelGo" data-id="${r.id}">Use</button>`]], rs), '<button class="btn" data-act="close">Close</button>'); };
  F.act.lbRelGo = id => { const r = F.get('prd_releases', id); F.S._lblQ = {}; (r.lines || []).forEach(l => { if (l.packs) Q()[l.item + '|' + (l.variant || '')] = (Q()[l.item + '|' + (l.variant || '')] || 0) + l.packs; }); F.close(); F.render(); };
  F.act.lbPrint = () => F.printLabels(Object.entries(Q()).filter(([, n]) => n > 0));
  F.act.lblPrint = F.act.lbPrint;
})(window.F);
