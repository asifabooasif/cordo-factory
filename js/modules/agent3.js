/* ============================================================================
   FACTORY AGENT — knows the new parts of the system
   New answers (Ask tab):
     · "finished pairs waiting"            → per job / article, release button
     · "analyse job 8" / "analyse this job" → pairs flow, cost, WIP, cost per pair,
                                              materials still in the job
     · "where is EVA" / "materials in jobs" → store vs inside jobs vs used
     · "delivered not invoiced"            → open delivery notes, oldest first
     · "customer advances"                 → who has paid in advance / we prepaid
     · "set-off possible"                  → businesses that are both sides
     · "over credit limit"                 → customers past their limit / overdue
     · "who is paid weekly"                → staff by pay category
     · "open report …" / "which report …"  → finds the report and opens it
     · a document number (INV-00012, RC-3…) → opens the document
     · a customer / supplier name          → their account at a glance
   New insights: finished pairs waiting, delivered not invoiced, customers over
   the credit limit, advances that could clear open invoices, set-off possible.
   ============================================================================ */
(F => {
  const esc = F.esc, m = F.rs, today = () => F.today(), prev = F.assistant, prevIns = F.insights, prevDo = F.act.asDo;
  const btn = (label, v) => `<button class="btn sm" data-act="asDo" data-id="${esc(v)}">${esc(label)}</button>`;
  F.act.asDo = v => { const i = v.indexOf(':'), k = v.slice(0, i), a = v.slice(i + 1);
    if (k === 'fga') return F.act.fgAsk(a ? a.split(',') : null);
    if (k === 'party') { location.hash = '#/party?id=' + a; return; }
    if (k === 'doc') return F.act.docFile(a);
    if (k === 'jobf') { location.hash = '#/job?j=' + a; return; }
    if (k === 'rep') { const R = F.REPORTS[a.split('|')[0]]; if (!R) return; const x = a.split('|')[1]; if (x) { const s = F.S._ja2 || (F.S._ja2 = {}); s[a.split('|')[2] || 'job'] = x; } location.hash = '#/reports'; setTimeout(() => F.act.repOpen(a.split('|')[0]), 120); return; }
    return prevDo(v); };

  const tbl = rows => '<table>' + rows.map(r => '<tr>' + r.map((c, i) => `<td class="${i ? 'r' : ''}">${c}</td>`).join('') + '</tr>').join('') + '</table>';
  const waiting = () => { const out = []; F.rows('prd_jobs').filter(j => j.status === 'open').forEach(j => F.jobFlow(j.id).forEach(x => { if (x.inJob > 0) out.push({ j, x }); })); return out; };
  const openDns = () => F.live('sal_deliveries').filter(d => d.status === 'open' && !F.live('sal_invoices').some(i => (i.dns || []).includes(d.id))).sort((a, b) => a.date.localeCompare(b.date));
  const overLimit = () => F.rows('mst_parties').filter(p => p.type !== 'supplier').map(p => ({ p, why: F.creditStop ? F.creditStop(p.id) : '' })).filter(x => x.why);
  const advances = () => F.rows('mst_parties').map(p => ({ p, c: p.type !== 'supplier' ? -F.drBal({ p: p.id, a: '2400' }) : 0, s: p.type !== 'customer' ? F.drBal({ p: p.id, a: '1260' }) : 0 })).filter(x => x.c > 0 || x.s > 0);
  const setoffs = () => F.rows('mst_parties').filter(p => p.type === 'both').map(p => ({ p, c: F.custBal(p.id), s: F.suppBal(p.id) })).filter(x => x.c > 0 && x.s > 0);
  const findJob = q => { const n = (q.match(/job[- ]?0*(\d+)/) || [])[1]; if (n) return F.rows('prd_jobs').find(j => +String(j.no).replace(/\D/g, '') === +n); if (/this job/.test(q) && F.cur() === 'job') return F.job(F.st('job').id); return null; };
  const findMat = q => F.rows('mst_items').filter(i => i.cat !== F.FG).find(i => (i.code && q.includes(String(i.code).toLowerCase())) || (i.name && i.name.length > 3 && q.includes(i.name.toLowerCase())) || (i.name && q.split(/\s+/).some(w => w.length > 2 && i.name.toLowerCase().split(/\s+/).includes(w))));
  const DOCS = [['sal_invoices', 'Invoice'], ['sal_receipts', 'Receipt'], ['sal_deliveries', 'Delivery note'], ['sal_quotes', 'Quotation'], ['sal_returns', 'Sales return'], ['pur_orders', 'Purchase order'], ['pur_grns', 'GRN'], ['pur_bills', 'Bill'], ['pur_payments', 'Payment'], ['pur_returns', 'Purchase return'], ['bnk_vouchers', 'Voucher']];

  const answer = raw => { const q = raw.toLowerCase().trim();
    /* a document number */
    const dn = raw.match(/\b([A-Z]{2,5}(?:-[A-Z]{2,5})?)-?0*(\d{1,6})\b/i); if (dn && /\d/.test(q) && !/job/.test(q)) { const pre = dn[1].toUpperCase(), n = +dn[2]; for (const [c, l] of DOCS) { const d = F.rows(c).find(x => { const mm = String(x.no || '').match(/^([A-Z-]+?)-?0*(\d+)/i); return mm && mm[1].toUpperCase() === pre && +mm[2] === n; }); if (d) { F.act.docFile(c + '|' + d.id); return `${l} <b>${esc(d.no)}</b> — ${F.fd(d.date)} · ${esc(F.pname(d.party) || d.payee || '')} · ${F.m(d.total != null ? d.total : d.amount || 0)}<div>${btn('Open ' + d.no, 'doc:' + c + '|' + d.id)}</div>`; } } }
    if (/finished pairs|waiting.*(release|job)|release.*waiting|not released/.test(q)) { const w = waiting(); if (!w.length) return 'No finished pairs are waiting in any job — everything finished has been released. ✅';
      return `<b>${F.sum(w, x => x.x.inJob)} finished pairs are waiting in jobs</b>` + tbl(w.map(x => [`${btn(x.j.no, 'jobf:' + x.j.id)} ${esc(F.skuLabel(x.x.item, x.x.variant))}`, x.x.inJob + ' prs', x.x.inJobPacks + ' packs'])) + `<div>${btn('Release them now', 'fga:')}</div><small>They finished every operation but are not in finished-goods stock yet, so they cannot be sold. Release them at their job cost.</small>`; }
    if (/analy[sz]e|job[- ]?\d|this job/.test(q) && /job/.test(q)) { const j = findJob(q); if (j) { const W = F.jobArtWip(j.id), fl = F.jobFlow(j.id), mf = F.jobMatFlow(j.id), pairs = F.sum(W.arts, a => a.pairs), ch = F.sum(W.arts, a => a.charged);
      return `<b>${esc(j.no)}</b> ${esc(j.title || '')} — ${j.status}${j.party ? ' · ' + esc(F.pname(j.party)) : ''}` + tbl([['Pairs planned / finished / released', `${pairs} / ${F.sum(fl, x => x.finished || 0)} / ${F.sum(W.arts, a => a.relPairs)}`], ['Finished, waiting in the job', F.sum(fl, x => x.inJob) + ' pairs'], ['Cost charged', m(ch) + ' (' + F.m(Math.round(ch / Math.max(1, pairs))) + ' / planned pair)'], ['Materials / labour / overheads', [W.arts, 'Material', 'Labour', 'Overhead'].slice(1).map(c => F.m(F.sum(W.arts, a => a[c]))).join(' / ')], ['Released to stock', m(F.sum(W.arts, a => a.rel))], ['Work in progress', m(F.wipBal(j.id))], ['Materials still in the job', m(F.sum(mf, x => x.inWipVal))]])
        + W.arts.map(a => `<small>${esc(F.skuLabel(a.item, a.variant))}: ${a.pairs} prs · ${F.m(a.perPair)} / pair so far${a.relPairs ? ' · released at ' + F.m(Math.round(a.rel / a.relPairs)) : ''}</small>`).join('<br>') + `<div>${btn('Job file', 'jobf:' + j.id)} ${btn('Full job analysis', 'rep:jobana|' + j.id + '|job')}</div>`; } }
    if (/where is|materials? in (the )?jobs?|material (flow|track)/.test(q) || (/^(where|how much)/.test(q) && findMat(q))) { const it = findMat(q);
      if (it) { const f = F.matFlow(it.id); return `<b>${esc(it.code + ' — ' + it.name)}</b>` + tbl([['In store', F.qf(f.store.qty) + ' ' + esc(it.unit || '') + ' · ' + m(f.store.value)], ['Inside open jobs (not used yet)', F.qf(F.sum(f.open, x => x.inWip)) + ' · ' + m(F.sum(f.open, x => x.inWipVal))], ['Used in finished pairs (open jobs)', F.qf(F.sum(f.open, x => x.used))], ['Still to issue to open jobs', F.qf(F.sum(f.open, x => x.toIssue))]]) + f.open.filter(x => x.net).map(x => `<small>${esc(x.j.no)}: issued ${F.qf(x.net)}, used ${F.qf(x.used)}, in job ${F.qf(x.inWip)}</small>`).join('<br>') + `<div>${btn('Material tracker', 'rep:mattrack|' + it.id + '|mat')}</div>`; }
      const all = {}; F.rows('prd_jobs').filter(j => j.status === 'open').forEach(j => F.jobMatFlow(j.id).forEach(x => { const k = x.item; all[k] = (all[k] || 0) + x.inWipVal; })); const top = Object.entries(all).filter(([, v]) => v).sort((a, b) => b[1] - a[1]).slice(0, 8);
      return top.length ? '<b>Materials inside open jobs (issued, not yet in finished pairs)</b>' + tbl(top.map(([k, v]) => [esc(F.skuLabel(k, '')), m(v)])) + `<div>${btn('Material tracker', 'rep:mattrack')}</div>` : 'No materials are waiting inside open jobs.'; }
    if (/delivered.*not invoiced|not invoiced|to invoice/.test(q)) { const d = openDns(); return d.length ? `<b>${d.length} delivery notes are not invoiced yet</b>` + tbl(d.map(x => [btn(x.no, 'doc:sal_deliveries|' + x.id) + ' ' + esc(F.pname(x.party)), F.fd(x.date) + ' · ' + F.days(x.date, today()) + ' days', F.sum(x.lines, l => l.qty) + ' packs'])) + '<small>The goods left stock but the customer does not owe anything until they are invoiced.</small>' : 'Every delivery note is invoiced. ✅'; }
    if (/advance|overpaid|prepaid|paid in advance/.test(q) && !/staff|salary|employee/.test(q)) { const a = advances(); return a.length ? '<b>Advances</b>' + tbl(a.map(x => [btn(x.p.name, 'party:' + x.p.id), x.c ? 'customer paid us ' + m(x.c) : '', x.s ? 'we paid them ' + m(x.s) : ''])) + '<small>Use them in the next receipt / payment ("From advance"), or from the Account Centre.</small>' : 'No customer or supplier advances are open.'; }
    if (/set.?off|contra|both customer and supplier/.test(q)) { const s = setoffs(); return s.length ? '<b>Balances that can be set off</b>' + tbl(s.map(x => [btn(x.p.name, 'party:' + x.p.id), 'owes us ' + m(x.c), 'we owe ' + m(x.s), 'set off up to ' + m(Math.min(x.c, x.s))])) : 'No business has balances on both sides now.'; }
    if (/credit limit|over.*limit|block/.test(q)) { const o = overLimit(); return o.length ? '<b>Customers to watch</b>' + tbl(o.map(x => [btn(x.p.name, 'party:' + x.p.id), esc(x.why)])) : 'No customer is over the credit limit or overdue beyond the credit-control setting. ✅'; }
    if (/weekly|paid weekly|pay type|salary type/.test(q)) { const E = F.rows('mst_employees').filter(e => e.active !== false), by = F.by(E, e => e.payType || 'daily'); return '<b>Staff by pay category</b>' + tbl(Object.entries(by).map(([k, es]) => [esc((F.PAYT || {})[k] || k), es.length + ' · ' + es.slice(0, 5).map(e => esc(e.name)).join(', ')])) + (by.weekly ? '<small>Weekly-salaried staff are paid in the weekly / fortnightly wage runs: salary × weeks − no-pay days.</small>' : '') + `<div>${btn('Payroll', 'go:payroll')}</div>`; }
    if (/report/.test(q) && /open|show|which|where|find|give/.test(q)) { const stop = new Set(['open', 'show', 'shows', 'which', 'where', 'find', 'give', 'me', 'the', 'report', 'reports', 'a', 'an', 'of', 'for', 'by', 'is', 'my', 'all', 'and', 'what', 'how', 'see']), words = q.split(/[^a-z0-9&]+/).filter(w => w.length > 2 && !stop.has(w)).map(w => w.replace(/s$/, ''));
      const hits = Object.entries(F.REPORTS).map(([k, r]) => ({ k, r, s: words.filter(w => (r.t + ' ' + (r.d || '') + ' ' + r.cat).toLowerCase().includes(w)).length })).filter(x => x.s).sort((a, b) => b.s - a.s).slice(0, 5);
      return hits.length ? 'Reports that fit:<br>' + hits.map(x => `${btn(x.r.t, 'rep:' + x.k)} <small class="muted">${esc(x.r.cat)}${x.r.d ? ' — ' + esc(x.r.d) : ''}</small>`).join('<br>') : 'I could not find a report for that. ' + btn('Open the Report Center', 'go:reports'); }
    /* a customer / supplier name */
    const pty = F.rows('mst_parties').filter(p => p.name && p.name.length > 3 && q.includes(p.name.toLowerCase())).sort((a, b) => b.name.length - a.name.length)[0];
    if (pty && !/invoice|bill|job/.test(q)) { const c = pty.type !== 'supplier', s = pty.type !== 'customer', x = c && F.partySide ? F.partySide(pty.id, true) : null, y = s && F.partySide ? F.partySide(pty.id, false) : null;
      return `<b>${esc(pty.name)}</b> <small>${esc(pty.type)}${pty.phone ? ' · ' + esc(pty.phone) : ''}</small>` + tbl([].concat(x ? [['Owes us', m(x.bal)], ['Overdue', m(x.overAmt) + (x.over.length ? ' · ' + x.over.length + ' invoices' : '')], ['Cheques in hand', m(x.chqAmt)], ['Pays in (average)', x.avgDays == null ? '–' : x.avgDays + ' days']] : []).concat(y ? [['We owe', m(y.bal)], ['Our cheques not cleared', m(y.chqAmt)]] : [])) + `<div>${btn('Account Centre', 'party:' + pty.id)}</div>`; }
    return prev ? prev(raw) : 'I did not understand that.'; };
  F.assistant = answer;

  F.insights = () => { const out = prevIns ? prevIns() : [], add = (lvl, ic, title, why, action) => out.push({ lvl, ic, title, why, action });
    try {
      const w = waiting(); if (w.length) add(2, '📦', F.sum(w, x => x.x.inJob) + ' finished pairs are waiting in jobs', 'They went through every operation but are not in finished-goods stock, so they cannot be delivered or sold. ' + w.slice(0, 3).map(x => x.j.no + ' ' + F.skuLabel(x.x.item, x.x.variant) + ' ' + x.x.inJob + ' prs').join(' · '), btn('Release now', 'fga:'));
      const d = openDns().filter(x => F.days(x.date, today()) >= 2); if (d.length) add(2, '🚚', d.length + ' delivery notes not invoiced', 'Goods have left; the customers owe nothing until invoiced. Oldest ' + d[0].no + ' (' + F.fd(d[0].date) + ').', btn('Invoices', 'go:invoices'));
      const o = overLimit(); if (o.length) add(2, '🛑', o.length + ' customers over the credit limit or long overdue', o.slice(0, 3).map(x => x.p.name + ': ' + x.why).join(' · '), btn(o[0].p.name, 'party:' + o[0].p.id));
      const a = advances().filter(x => x.c > 0 && F.openInvoices(x.p.id).length); if (a.length) add(1, '💰', a.length + ' customers have an advance and open invoices', a.slice(0, 3).map(x => x.p.name + ' advance ' + m(x.c)).join(' · ') + '. Use the advance against the invoices.', btn(a[0].p.name, 'party:' + a[0].p.id));
      const s = setoffs(); if (s.length) add(1, '⇄', s.length + ' balances could be set off', s.slice(0, 3).map(x => x.p.name + ' up to ' + m(Math.min(x.c, x.s))).join(' · '), btn(s[0].p.name, 'party:' + s[0].p.id));
    } catch (e) { }
    return out.sort((a, b) => b.lvl - a.lvl); };
})(window.F);
