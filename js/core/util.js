/* ============================================================================
   Lanka Factory ERP v2 — core utilities
   Global namespace F. Money is ALWAYS whole cents (integers). Quantities 3 dp.
   ============================================================================ */
window.F = {
  ver: '3.29.22',
  act: {},          // click actions  (data-act="name")
  on: {},           // change/input handlers (data-on="name")
  routes: {},       // screen registry
  hooks: { afterCommit: [], beforeCommit: [] }
};

(F => {
  F.$ = id => document.getElementById(id);
  F.$$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));
  F.val = id => { const e = F.$(id); return e ? (e.dataset.value !== undefined ? e.dataset.value : e.value).trim() : ''; };
  F.num = id => parseFloat(F.val(id)) || 0;
  F.chk = id => !!(F.$(id) && F.$(id).checked);
  F.esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  F.uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  F.clone = o => JSON.parse(JSON.stringify(o));

  /* money: cents in, text out */
  F.c = v => Math.round((parseFloat(String(v ?? '').replace(/,/g, '')) || 0) * 100);
  F.m = c => { c = Math.round(c || 0); return (c < 0 ? '-' : '') + (Math.abs(c) / 100).toLocaleString('en-LK', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); };
  F.rs = c => 'Rs ' + F.m(c);
  F.dc = c => (Math.round(c || 0) / 100).toFixed(2);            // for <input value>
  F.q3 = n => Math.round((n || 0) * 1000) / 1000;
  F.qf = n => F.q3(n).toLocaleString('en-LK', { maximumFractionDigits: 3 });
  F.pct = (a, b) => b ? (a * 100 / b).toFixed(1) + '%' : '—';
  /* split an amount into parts by weights, the rounding cents go to the largest part so the total is exact */
  F.split = (total, weights) => {
    const w = weights.map(x => Math.max(0, x)), sw = w.reduce((s, x) => s + x, 0);
    if (!sw) return w.map(() => 0);
    const out = w.map(x => Math.floor(total * x / sw));
    let rest = total - out.reduce((s, x) => s + x, 0);
    const order = w.map((x, i) => i).sort((a, b) => w[b] - w[a]);
    for (let k = 0; rest !== 0; k = (k + 1) % order.length) { out[order[k]] += rest > 0 ? 1 : -1; rest += rest > 0 ? -1 : 1; }
    return out;
  };

  /* dates (local, yyyy-mm-dd) */
  F.today = () => { const d = new Date(); return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); };
  F.addDays = (s, n) => { const d = new Date(s + 'T00:00:00'); d.setDate(d.getDate() + n); return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); };
  F.monthStart = s => (s || F.today()).slice(0, 8) + '01';
  F.monthEnd = s => { const d = new Date((s || F.today()).slice(0, 7) + '-01T00:00:00'); d.setMonth(d.getMonth() + 1); d.setDate(0); return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); };
  F.days = (a, b) => Math.round((new Date(b + 'T00:00:00') - new Date(a + 'T00:00:00')) / 864e5);
  F.fd = s => s ? new Date(s + 'T00:00:00').toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '';
  F.fyStart = d => { const m = +(F.setting('fyMonth') || 4); d = d || F.today(); let y = +d.slice(0, 4); if (+d.slice(5, 7) < m) y--; return y + '-' + String(m).padStart(2, '0') + '-01'; };

  /* download + csv */
  F.download = (name, text, type) => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([type === 'json' ? text : '﻿' + text], { type: (type === 'json' ? 'application/json' : 'text/csv') + ';charset=utf-8' }));
    a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 400);
  };
  F.csv = rows => rows.map(r => r.map(v => { v = v == null ? '' : String(v); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }).join(',')).join('\n');
  F.parseCsv = t => {
    t = t.replace(/^﻿/, ''); const out = []; let row = [], cur = '', q = false;
    for (let i = 0; i < t.length; i++) {
      const c = t[i];
      if (q) { if (c === '"') { if (t[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; }
      else if (c === '"') q = true; else if (c === ',') { row.push(cur); cur = ''; }
      else if (c === '\n' || c === '\r') { if (c === '\r' && t[i + 1] === '\n') i++; row.push(cur); cur = ''; if (row.some(x => x.trim())) out.push(row); row = []; }
      else cur += c;
    }
    row.push(cur); if (row.some(x => x.trim())) out.push(row); return out;
  };

  /* sizes: "36-41" -> 36..41 ; "6,7,7,8,8,9" kept as typed */
  F.expandSizes = str => {
    const out = [];
    String(str || '').split(',').forEach(p => {
      p = p.trim(); if (!p) return;
      const m = p.match(/^(\d+)\s*[-–—]\s*(\d+)$/);
      if (m) { const s = +m[1], e = +m[2]; if (s <= e && e - s < 100) for (let i = s; i <= e; i++) out.push(String(i)); return; }
      out.push(p);
    });
    return out;
  };

  /* one action at a time per key (double-click guard) */
  const busy = new Set();
  F.once = async (key, fn) => { if (busy.has(key)) return; busy.add(key); try { return await fn(); } finally { busy.delete(key); } };
  F.sum = (a, f) => a.reduce((s, x) => s + (f ? f(x) : x), 0);
  F.by = (a, f) => a.reduce((m, x) => { const k = f(x); (m[k] = m[k] || []).push(x); return m; }, {});
})(window.F);
