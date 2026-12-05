/* ============================================================================
   FACTORY ASSISTANT — the glowing orb (restores the AI Assistant / Guardian /
   Sentinel idea, rebuilt as a fast, explainable assistant on live books data).
   Ask in plain words: "who owes us", "cash", "profit this month", "stock of F001",
   "job JOB-00003", "unallocated costs", "cheques due", "advance of Sunil",
   "explain WIP", "new invoice", "open payroll", "briefing", "check books".
   Answers come from the ledger, so they always match the reports.
   ============================================================================ */
(F => {
  const H = [];
  const m = F.rs, t = () => F.today();
  const top = (arr, n) => arr.sort((a, b) => b[1] - a[1]).slice(0, n || 8);
  const list = rows => '<table>' + rows.map(r => `<tr><td>${r[0]}</td><td class="r">${typeof r[1] === 'number' ? m(r[1]) : r[1]}</td></tr>`).join('') + '</table>';
  const findEmp = q => F.rows('mst_employees').find(e => q.includes(e.name.toLowerCase()) || q.includes(e.name.toLowerCase().split(' ')[0]));
  const findParty = q => F.rows('mst_parties').find(p => q.includes(p.name.toLowerCase()) || q.includes(p.name.toLowerCase().split(' ')[0]));
  const findItem = q => F.rows('mst_items').find(i => q.includes(String(i.code).toLowerCase())) || F.rows('mst_items').find(i => q.includes(i.name.toLowerCase()));
  const period = q => { const d = t(); if (/last month/.test(q)) { const x = F.addDays(F.monthStart(d), -1); return [F.monthStart(x), F.monthEnd(x), 'last month']; } if (/today/.test(q)) return [d, d, 'today']; if (/year|fy/.test(q)) return [F.fyStart(d), d, 'this financial year']; return [F.monthStart(d), d, 'this month']; };
  const EXPLAIN = {
    'wip|work in progress|1310': 'Work in progress (1310) is the cost sitting in unfinished jobs. Material issues, piece work and every factory cost you allocate to a job are added; finished-goods releases take value out. When a job is completed the last bit is trued up, so a completed job always has zero WIP.',
    '5291|absorb|allocation|allocate': 'Factory costs post to their own expense account first (e.g. 5210 Electricity). Allocating them to a job adds Dr 1310 WIP / Cr 5291 "absorbed". So the P&L shows the full expense and the 5291 credit beside it — only the part NOT allocated stays as a period cost. Allocations must total 100% and are cancelled automatically when the cost is cancelled.',
    'true.?up|5390|complete': 'Releases use a provisional cost per pair. On completion the remaining WIP is spread over the pairs released: the share of packs still in stock increases finished-goods value; the share already sold goes to 5390 Job cost adjustments (cost of sales).',
    'average|avg cost|weighted': 'Stock uses moving weighted-average cost. Each purchase re-averages; each issue or sale takes value at the current average. Enter back-dated purchases and issues in date order for exact averages.',
    'cheque|pdc|bounce': 'A customer cheque goes to 1110 Cheques in hand and the invoice counts as paid. Deposit & clear moves it to the bank. If it bounces, the customer owes the amount again and the invoices re-open; bank charges can be recovered from the customer. Your own cheques sit in 2150 until the bank pays them.',
    'opening|3200': 'Opening balances are entered on one screen in six sections, each balanced against 3200 Opening balance equity. When all openings are in, move 3200 to Owner capital.',
    'lock|close': 'Period Close & Lock shows a month-end checklist. Locking stops anyone posting on or before the lock date; corrections then go into an open period.',
    'epf|etf': 'EPF: 8% deducted from the employee, 12% paid by the employer; ETF 3% employer. All three go to 2100 EPF/ETF payable until remitted.',
    'manual journal|1300': 'Stock accounts (1300, 1310, 1320) can only be changed by stock and job screens so that stock records always equal the ledger. Control accounts in a journal must name the customer, supplier or employee.'
  };
  const SCREENS = Object.assign({}, ...F.MENU.flatMap(g => g.items).map(([id, l]) => ({ [l.toLowerCase()]: id })));
  const ACTIONS = [[/new invoice|make invoice|invoice for/, 'invNew', 'invoices'], [/receive|receipt/, 'rcNew', 'receipts'], [/pay supplier|supplier payment/, 'payNew', 'payments'], [/new bill|supplier bill/, 'billNew', 'bills'], [/expense|petty|voucher/, 'vNew', 'vouchers', 'payment'], [/new job/, 'jobNew', 'jobs'], [/production|piece/, 'logNew', 'prodlog'], [/delivery/, 'dnNew', 'deliveries'], [/advance to|give advance/, 'advNew', 'advances', 'advance']];

  const answer = raw => {
    const q = raw.toLowerCase().trim();
    if (!q || /^(help|\?|what can you do)/.test(q)) return 'Ask me about <b>money</b> (cash, who owes us, what we owe, profit this month / last month / this year, sales today), <b>stock</b> ("stock of F001", "low stock"), <b>jobs</b> ("job JOB-00002", "open jobs", "unallocated costs"), <b>people</b> ("advance of Sunil", "unpaid salaries"), <b>cheques</b> ("cheques due"), or say <b>briefing</b>, <b>check books</b>, <b>explain WIP</b> / allocation / true-up / cheques / EPF, or <b>new invoice</b>, <b>open payroll</b>.';
    for (const k in EXPLAIN) if (new RegExp('explain|what is|why|how does').test(q) && new RegExp(k).test(q)) return EXPLAIN[k];
    if (/^(open|go to|show) /.test(q)) { const s = q.replace(/^(open|go to|show) /, ''); const hit = Object.keys(SCREENS).find(k => k.includes(s) || s.includes(k)); if (hit) { F.go(SCREENS[hit]); return 'Opened <b>' + hit + '</b>.'; } }
    for (const [re, act, route, arg] of ACTIONS) if (/^(new|make|create|add|enter|give|record|pay|receive)/.test(q) && re.test(q)) { F.go(route); setTimeout(() => F.act[act](arg), 300); return 'Opening the form…'; }
    if (/brief|morning|summary|today/.test(q) && !/sales|profit/.test(q)) { const a = F.alerts(), p = F.pnl(F.monthStart(), t()); return `<b>${F.fd(t())}</b><br>Cash & bank ${m(F.sum(F.cashBank(), x => F.bal(x.code)))} · customers owe ${m(F.drBal({ accs: ['1200', '2400'] }))} · we owe ${m(-F.drBal({ accs: ['2000', '1260'] }))}<br>Profit this month so far: <b>${m(p.net)}</b> on sales ${m(p.rev)}<br>Open jobs ${F.openJobs().length} · WIP ${m(F.bal('1310'))}` + (a.length ? '<br><br><b>Needs attention</b><br>' + a.map(x => x[0] + ' ' + F.esc(x[1])).join('<br>') : '<br>✅ Nothing urgent.'); }
    if (/check|health|errors|wrong|balanced/.test(q)) { const c = F.checks(), bad = c.filter(x => !x.ok); return bad.length ? bad.map(x => (x.warn ? '⚠️ ' : '❌ ') + '<b>' + x.t + '</b> — ' + F.esc(x.d)).join('<br>') : '✅ All ' + c.length + ' checks pass: trial balance, stock = ledger, sub-ledgers, cheques, jobs.'; }
    if (/cash|bank balance|how much money/.test(q)) return list(F.cashBank().map(a => [F.esc(a.name), F.bal(a.code)]).concat([['<b>Total</b>', F.sum(F.cashBank(), a => F.bal(a.code))], ['Cheques in hand (not banked)', F.bal('1110')], ['Our cheques not yet presented', F.bal('2150')]]));
    if (/who owes|receivable|debtor|customers owe|outstanding/.test(q)) { const r = top(F.rows('mst_parties').map(p => [F.esc(p.name), F.custBal(p.id)]).filter(x => x[1] > 0)); return r.length ? 'Customers who owe us:' + list(r) + 'Total ' + m(F.sum(r, x => x[1])) : 'No customer owes anything. ✅'; }
    if (/we owe|payable|creditor|suppliers/.test(q)) { const r = top(F.rows('mst_parties').map(p => [F.esc(p.name), F.suppBal(p.id)]).filter(x => x[1] > 0)); return r.length ? 'We owe:' + list(r) : 'Nothing owed to suppliers. ✅'; }
    if (/profit|loss|margin/.test(q)) { const [a, b, l] = period(q), p = F.pnl(a, b); return `Profit ${l}: <b>${m(p.net)}</b>` + list([['Net sales', p.rev], ['Cost of goods sold', p.cos], ['Production costs not on jobs', p.prod], ['Gross profit', p.gross], ['Other income', p.oth], ['Expenses', p.opex]]) + `Gross margin ${F.pct(p.gross, p.rev)}.`; }
    if (/sales|sold|revenue/.test(q)) { const [a, b, l] = period(q), inv = F.live('sal_invoices').filter(i => !i.opening && !i.charge && i.date >= a && i.date <= b); return `Sales ${l}: <b>${m(F.sum(inv, i => i.net))}</b> in ${inv.length} invoices (${F.qf(F.sum(inv, i => F.sum(i.lines, x => x.qty)))} packs).`; }
    if (/low stock|reorder|re-order|short/.test(q)) { const low = F.rows('mst_items').filter(i => i.cat !== F.FG && i.min > 0 && F.stock(i.id, '').qty <= i.min); return low.length ? list(low.map(i => [F.esc(i.code + ' ' + i.name), F.qf(F.stock(i.id, '').qty) + ' / min ' + i.min])) : 'Nothing below its re-order level. ✅'; }
    if (/stock|how many|in hand/.test(q)) { const it = findItem(q); if (it) { const sk = F.skus(i => i.id === it.id); return `<b>${F.esc(it.code)} ${F.esc(it.name)}</b>` + list(sk.map(s => { const x = F.stock(s.item, s.variant); return [F.esc(s.color || s.unit), F.qf(x.qty) + ' ' + s.unit + ' · ' + m(x.value)]; })); } return 'Stock value: materials ' + m(F.bal('1300')) + ', finished goods ' + m(F.bal('1320')) + ', work in progress ' + m(F.bal('1310')) + '. Name an item code for details.'; }
    if (/job-?\d+|job /.test(q) && !/open jobs/.test(q)) { const n = (q.match(/job-?0*(\d+)/) || [])[1], j = n ? F.rows('prd_jobs').find(x => +x.no.replace(/\D/g, '') === +n) : null; if (j) { const c = F.jobCost(j.id); setTimeout(() => F.act.jobView(j.id), 200); return `<b>${j.no}</b> ${F.esc(j.title || '')} (${j.status}) — ${F.jobReleased(j.id)}/${j.pairs} pairs` + list([['Materials', c.Material], ['Labour', c.Labour], ['Overheads', c.Overhead], ['Released', c.Released], ['WIP now', F.wipBal(j.id)]]); } }
    if (/open jobs|jobs/.test(q)) { const js = F.openJobs(); return js.length ? list(js.map(j => [j.no + ' ' + F.esc(j.title || ''), F.jobReleased(j.id) + '/' + j.pairs + ' prs · WIP ' + F.m(F.wipBal(j.id))])) : 'No open jobs.'; }
    if (/unallocat|not allocated|period cost/.test(q)) { const u = F.unallocated(F.monthStart(), t()); return u.length ? `${m(F.sum(u, x => x.total - x.done))} of factory cost this month is not on any job:` + list(u.slice(0, 10).map(x => [x.je.no + ' ' + F.esc(x.je.narr.slice(0, 40)), x.total - x.done])) + '<a href="#/alloc">Allocate now →</a>' : 'Every factory cost this month is allocated. ✅'; }
    if (/cheque/.test(q)) { const c = F.live('bnk_cheques').filter(x => F.chqOpen(x)).sort((a, b) => a.chqDate.localeCompare(b.chqDate)); return c.length ? list(c.slice(0, 12).map(x => [F.fd(x.chqDate) + ' · ' + (x.kind === 'received' ? 'from ' : 'to ') + F.esc(F.pname(x.party)) + ' #' + F.esc(x.no), x.amount])) : 'No pending cheques.'; }
    if (/unpaid salar|salary due|net pay/.test(q)) { const r = F.rows('mst_employees').map(e => [F.esc(e.name), -F.drBal({ e: e.id, a: '2200' })]).filter(x => x[1] > 0); return r.length ? list(r) : 'All posted pay is paid. ✅'; }
    if (/advance|loan|owes/.test(q)) { const e = findEmp(q); if (e) return `<b>${F.esc(e.name)}</b>` + list([['Salary advance', F.advBal(e.id)], ['Staff loan', F.loanBal(e.id)], ['Unpaid pay', -F.drBal({ e: e.id, a: '2200' })], ['Unpaid piece work', -F.drBal({ e: e.id, a: '2210' })]]); const r = F.rows('mst_employees').map(x => [F.esc(x.name), F.advBal(x.id) + F.loanBal(x.id)]).filter(x => x[1]); return r.length ? 'Advances + loans:' + list(r) : 'No staff advances or loans.'; }
    const p = findParty(q); if (p) { F.go('ledgers'); F.st('ledgers').v = 'p:' + p.id; F.render(); return `<b>${F.esc(p.name)}</b>: balance ${m(p.type === 'supplier' ? F.suppBal(p.id) : F.custBal(p.id))}. Ledger opened.`; }
    const it = findItem(q); if (it) return answer('stock of ' + it.code);
    const hit = Object.keys(SCREENS).find(k => q.includes(k)); if (hit) { F.go(SCREENS[hit]); return 'Opened <b>' + hit + '</b>.'; }
    return 'I did not understand that. Type <b>help</b> to see what I can answer.';
  };

  const orb = () => { if (F.$('orb')) return; const b = document.createElement('button'); b.id = 'orb'; b.className = 'orb'; b.title = 'Factory assistant (Alt+A)'; b.dataset.act = 'asOpen'; b.innerHTML = '✦'; document.body.appendChild(b); };
  F.act.asOpen = () => {
    if (!H.length) H.push(['a', answer('briefing')]);
    F.modal('Factory assistant', `<div id="as_log" class="aslog">${H.map(([w, x]) => `<div class="as ${w}">${x}</div>`).join('')}</div><div class="aschips">${['briefing', 'who owes us', 'profit this month', 'cash', 'unallocated costs', 'cheques due', 'check books', 'explain allocation'].map(c => `<button class="btn sm" data-act="asAsk" data-id="${c}">${c}</button>`).join('')}</div><div class="row2" style="grid-template-columns:1fr auto;margin-top:8px"><input id="as_q" placeholder="Ask anything about the factory…" onkeydown="if(event.key==='Enter')F.act.asAsk()"><button class="btn p" data-act="asAsk">Ask</button></div>`, '', 'md');
    setTimeout(() => { const l = F.$('as_log'); l.scrollTop = l.scrollHeight; F.$('as_q').focus(); }, 60);
  };
  F.act.asAsk = chip => { const q = chip || F.val('as_q'); if (!q) return; H.push(['u', F.esc(q)]); let a; try { a = answer(q); } catch (e) { a = 'Sorry — ' + F.esc(e.message); } H.push(['a', a]); if (H.length > 40) H.splice(0, H.length - 40); if (F.$('as_log')) F.act.asOpen(); };
  document.addEventListener('keydown', e => { if (e.altKey && e.key.toLowerCase() === 'a' && F.fid) { e.preventDefault(); F.act.asOpen(); } });
  const of = F.openFactory; F.openFactory = async fid => { await of(fid); orb(); };
  F.assistant = answer;
})(window.F);
