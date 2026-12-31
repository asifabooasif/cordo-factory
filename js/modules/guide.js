/* ============================================================================
   USER GUIDE inside the system (System → User Guide). Same text as docs/USER-GUIDE.md.
   ============================================================================ */
(F => {
  F.GUIDE = `# CORDO — User Guide

> **Golden rule:** enter every transaction on the screen made for it, once. The system then keeps stock, jobs, wages, expenses and the ledger in agreement — and **Home → Books Check** proves it.

## 1. The big picture
- **Factory** — each factory has completely separate books. Switch with the box at the top.
- **Money** is kept in cents, so totals never drift by rounding.
- **Nothing is edited after posting.** "Cancel" posts the exact opposite entry on the same date. Inside a locked month nothing can be cancelled; post a correction in an open month.
- **Every save is one unit.** A sale saves the invoice, the stock movement, the journal entry, the document number and the audit line together — or nothing at all.
- **Ctrl+K** searches everything. **Alt+A** opens the Factory assistant (the glowing ✦ button). The 🔔 bell shows activity and alerts.

## 2. Getting started (Setup Wizard)
System → Setup Wizard lists every step with a tick that appears by itself:
1. Factory details (Settings) — printed on documents. Add logo, colour, bank details and terms under *Print & documents*.
2. Bring data from the old system (Data, Backup & Migration) — items with BOM and photos, colour packs, barcodes, customers, suppliers, employees, piece rates.
3. Bank and cash accounts (Chart of Accounts → New account, choose *Cash / bank*).
4. Materials, accessories, packing and **Miscellaneous** items (thread, glue, labels, cartons) with purchase prices and re-order levels.
5. Articles: size run of one pack (e.g. 6,7,7,8,8,9 = 6 pairs), colours (one colour pack + barcode each), selling price per pack.
6. BOM for each article — **per pair**, with wastage %. Miscellaneous items belong in the BOM so they leave stock when a job is issued.
7. Operations & piece rates, and Finished-goods rules (which operations make a pair "finished").
8. Customers, suppliers, employees; Working Days (weekly pattern + holidays).
9. **Opening Balances** (see 3). 10. Books Check — everything green.

## 3. Opening balances
Accounting → Opening Balances is one guided page.
- **Books start on**: pick the date — it saves by itself (fixed once something is posted; *Clear all openings* takes everything back as drafts).
- **Steps** on the left, each showing *not started*, *draft* or *posted* with its total: Cash & bank (every cash box and bank account is listed — just type the balances), Customers owe us, We owe suppliers, Stock on hand, Staff advances & loans, Cheques not yet cleared, Fixed assets, Bank loans, Other balances (deposits, VAT, accrued expenses, EPF payable…).
- Type a customer or supplier that does not exist yet and choose **Add "…" as a new customer** — it is created on the spot.
- What you type is kept when you move between steps; **Save draft** keeps it for later; **Post this step** posts it. Posting a step again corrects it: customers and suppliers are corrected line by line, so receipts and payments already matched to unchanged lines stay.
- The **opening balance sheet** on the left shows what the factory owns, what it owes and the owner's capital. When every step is in, press **Finish: move … to Owner capital**.

## 4. Buying
Purchase Order (optional, no posting) → **GRN** (stock in at PO rate: Dr 1300 / Cr 2050) → **Supplier bill** "From GRN" (clears 2050; price difference goes to stock or 5310) → **Supplier payment**.
A **direct bill** can mix stock lines and expense lines (transport, repairs, outsourced work) and tag the factory lines to jobs.
Payment methods: cash / bank, our cheque (2150 until presented), **endorse customer cheques in hand**, or apply an advance. Anything not allocated to bills becomes an advance to the supplier (1260).
Purchase return: stock out at average cost, supplier debited at the bill rate, difference to 5310.

## 5. Making slippers (jobs)
1. **New job** — articles × colour packs. You see every material, quantity, stock and value before anything is posted; untick or change quantities for this job only. Materials move to the job's WIP (Dr 1310 / Cr 1300).
2. **Daily Production** — worker × job × article × operation × pairs. Wages accrue at once (Dr 5110 / Cr 2210 to the worker) and are charged to the job.
3. **Job Cost Allocation** — every factory cost (electricity, rent, daily wages, salaries of production staff, repairs, transport-in, depreciation of machines) posts to its own account; here you tag it to jobs: one job, split by %, by amount, or all open jobs by pairs. Allocations must total 100%. You can also tag on the voucher, bill or payroll run itself. Administration, selling and finance costs can never be job cost.
4. **Release finished goods** — the "Daily progress" tab shows finished pairs per article (all operations done) and how many are ready to release. Released packs enter stock at the job's provisional cost per pair (Dr 1320 / Cr 1310); you can print the 24-per-A4 labels right away.
5. **Complete job** — the remaining WIP is spread over the pairs released: packs still in stock take their share; the share of packs already sold goes to 5390. The cost per pair is now final. Re-open undoes the completion.
Cost sheet tabs: Cost sheet · Daily progress · Materials vs BOM (usage variance) · Labour & overhead · Releases · WIP ledger. Print the cost sheet any time.

## 5b. Production processes, piece rates and automatic finished goods
- **Operation list** — every work done in the factory (Cutting, Upper stitching, Sole pasting, Strap fixing, Packing…) with a suggested rate.
- **Category processes** — for each category (Flat, PU, Sandal…) link the operations it needs, in working order, each with its rate per pair. The card shows the labour per pair.
- **Article processes** — an article follows its category process and can be customised: a **different rate** for an operation (shown +/− against the category), **extra works** only this article needs (e.g. Buckle fixing), or **not needed** for an operation it skips.
- **Changes apply from** a date: work dated before keeps the old process and rates (Change history).
- **Daily production** — choose job, article / colour, worker; the operation list shows only the operations of that article's process with their rates. Work outside the process is refused.
- **Finished goods** — a pair is finished when every operation of its article process is done. On **Review & post** you see the process progress (e.g. Cutting 60/60 → Pasting 40/60 → Strap fixing 30/60), the wages by category, and exactly how many packs and pairs go into finished-goods stock at what value. Only whole packs go in; the rest waits.
- **Labour cost per pair** — labour + BOM material = prime cost and the margin per article.

## 5c. Check before posting
Every posting first shows **Check before posting**: the documents, every journal line, balances before → after (accounts, customers, suppliers, staff, jobs), stock before → after with the **moving-average cost before → after**, and warnings (selling below cost, purchase price far from the last price, back-dated stock, cash going negative, credit limit, re-order level). **Back to edit** keeps everything you typed; **Confirm & post** saves. Ctrl+Enter confirms.

## 6. Selling
Quotation (profit % on cost shown on screen only) → convert to **Job** or **Invoice**.
**Delivery note** takes goods out at average cost (Dr 5400 / Cr 1320). **Invoice** "From delivery notes" posts revenue. A **direct invoice** does both.
On every line you see the cost, set the **profit % on cost** (or type the price — the % follows), discount %, VAT. Customers can have their own price list (Customers → Edit). Credit-limit warning before posting.
**Receipts** allocate oldest-first; anything extra is a customer advance (2400). By cheque → 1110 Cheques in hand until cleared on the Cheques screen.

**Paying or receiving in several parts** — one receipt or payment can hold any mix of lines: cash / bank, several cheques (each with its own number, bank and date), customer cheques passed to a supplier (endorse), and money from an advance. Press the + buttons under the lines; the total fills itself and is set against the oldest invoices or bills. If one cheque of a receipt bounces, only that cheque comes back on the customer — the rest of the receipt stands.
**Discount allowed / bank charges** (receipts) and **Discount received** (payments) clear the invoice or bill without money: discount allowed → 4010 Sales Discounts, bank charges the bank took → 6200 Bank Charges, discount received → 4130 Discounts Received.
**Safety checks** — the same supplier invoice number from the same supplier, or the same customer cheque number entered again, asks before it is posted.
**💬 WhatsApp** — on invoices and receipts (lists and View) and **💬 Remind** on customers: opens WhatsApp with the invoice, thank-you note or a payment reminder (balance and overdue invoices with days late) ready to send to the customer's phone.

**👤 Who entered what, and when** — every record keeps who entered it and when, and who changed it last. Lists show an **Entered** column (hover for the full history; hide or show it from Company & System → Launch checklist), the document viewer shows it under the header, and every print carries "printed by … at …". The Audit Trail has the full detail.
**🛡 Protection (cloud)** — browser shortcuts for developer tools, page source, saving or printing the page, and the right-click menu are blocked with a security warning; opening the developer tools hides the system until they are closed. Every attempt is written to the Audit Trail (user, computer, time). The owner can allow developer tools on one computer for 60 minutes from the Launch checklist. The desktop app has no developer tools. The data itself is protected by sign-in, roles and the server's security rules.
**🚀 Launch checklist** (Company & System): cloud, company details, logo, openings, books check, unique codes, backup in the last 7 days, protection, error log, browser and internet — each with a Fix button. Unexpected errors are caught and listed there.

## 🧠 Accounting Brain (Home → Accounting Brain)
The Brain checks the whole books — every Books Check rule plus its own: document numbers (used twice, gaps, order, counters), ledger entries left by deleted or cancelled documents, possible double entries, cash that went below zero on a past day, dates before the opening date or in the future, customers / suppliers entered twice, unused advances, old drafts, opening balances, backups. Each finding says **what** is wrong, **why it matters** and **which documents**. When a fix is safe there is a 🔧 button: it shows exactly what will change and waits for **Allow & fix** (owner or accountant). A restore point is saved first, the change goes to the Audit Trail, and the Brain checks again to prove it is solved. It also scans by itself a few seconds after every save and tells you when something new goes wrong; the Dashboard shows its verdict.

## 🕵 Catching up several days · checking every day
Enter the days in date order, each day completely: purchases & supplier bills → issues to jobs & daily production → deliveries & invoices → money received → payments & expenses → staff (attendance, advances). Then open **Home → Daily report** for that day: the **🧠 Check of this day** panel lists anything suspicious — the same supplier invoice number twice, the same amount to the same customer / supplier on nearby days (typed twice under two dates), a cheque number used twice, a payment left as an advance, an expense with no description, a working day with no attendance, cash below zero, entries saved after a warning, entries on a day off. Compare the closing cash with the cash box, then press **✔ Mark this day as checked**. If anything is added to a checked day later, the Brain tells you. The Brain's "Suspicious entries" area covers the last 14 days.

## 🔢 Document numbers
Every kind of document has its own series (INV, RC, BILL, PV, JV…), one after another. Online, the numbers of a save are reserved on the server at that moment — if another computer has just used INV-00012, your invoice is saved as INV-00013 (its ledger and stock lines too) and you are told. Offline saves are checked by the Brain later; a number used twice is fixed with your permission (the older document keeps it, the newer gets the next free number, everything linked follows). The Brain's "Document numbers" table shows each series: last, next, used twice, missing (and why) and out of date order.

## 📅 Daily report (Home → Daily report)
Everything entered on a day, grouped with totals: sales invoices, money received (and how — cash, bank, cheque), sales returns, purchases, payments to suppliers, expenses & vouchers, staff advances & loans, salaries & wages, piece work earned, cheques, stock & production, cash counts. At the bottom: every cash and bank account from opening to closing (opening + in − out = closing). ◀ ▶ to move day by day; 🖨 Print, ⬇ CSV and 💬 WhatsApp. For a week or month: Report Center → "Daily transactions".

## 🗑 Cancelled documents
Lists hide cancelled documents — "show" brings them back. The owner can delete them for good in Company & System → **Clean up cancelled** (also linked from each list). A document goes only with the cancelled ledger and stock lines it left behind, and only after the system checks they cancel out exactly on each date — so no balance, report or stock figure changes. Anything not safe to delete is kept and the reason shown. A restore point is made first; numbers are never reused; the Audit Trail keeps a record.

## ☁ Firebase reads
Cloud Usage now counts what Firebase really bills: the whole answer of every query when a device opens (at least 1 read each), the security-rule check on every query and save, and every device reports — view-only too. Reload every device once so all of them count the same way.

## 🛡 Security Center (Company & System)
Every save is checked in the data layer, so no screen can skip these:
- **Dates** — nothing before the opening date; not more than 3 days ahead; older than 7 days needs a reason (kept on the entry and in the Audit Trail). Change the days in Security Center → Settings.
- **Unusual amounts** — price 0, a price far from the article price, selling below cost, a supplier rate far from the average cost, a payment much bigger than usual → "please check". Saving anyway is logged.
- **Double entries** — the same customer / supplier, amount and day entered again within 24 hours asks first.
- **Cash in hand below zero** — a strong warning shows the day and the shortfall; you can still save with a reason (kept in the audit log and shown in the Brain; staff saves also alert the owner).
- **Cancelling needs a reason** — staff can cancel only what was entered today; older entries go to the owner for approval.
- **Daily cash count** (Money → Cash count) — count notes and coins; the difference goes to 6920 Cash over / short with a reason.
- **Owner approvals** — set limits (money paid out, discount %, stock adjustments, sales returns, journals, pay-rate changes). Staff press Save → "Send to the owner"; the owner opens Security Center → **Approvals** → Approve / Reject; staff press Save again. Each approval works once.
- **Roles** (Users & Access): Accountant (everything), **Sales staff** (sales & customers, no costs or profit), **Storekeeper** (purchases in, stock, issues), **Production supervisor** (jobs, daily production, attendance), **Payroll clerk** (employees, attendance, pay), View only. Only payroll, accountant and owner see pay records. The server rules enforce the same limits.
- **Auto-lock** after 10 idle minutes — set your PIN in Security Center → **My PIN** (4–8 digits; 5 wrong tries sign you out).
- **Sign-ins & devices** — every sign-in is recorded; a new device is reported to the owner.
- **Owner alerts** — 🔔 bell, and a 💬 WhatsApp button for each alert (add the owner's number in Settings).
- **Audit trail & sign-ins cannot be edited or deleted** on the server; "entered by" is checked against the signed-in person.
- **Sign out** — in the cloud the Google account is signed out. On "This computer" the start screen opens; the books stay on the computer, and a PIN (Security Center → My PIN) is asked when they are opened again.
- **Store locations** (Inventory) — main store, factory floor, an outside worker. Transfer goods between them; the accounts do not change. Each stock screen then asks which store.
- **Parts made here** (Production) — a BOM inside a BOM: uppers, insoles, straps. Either made first and kept in the store, or opened into its materials in the job.
- **Cost centres** (Accounting) — profit of each line. Sales and cost of sales follow the article category; choose the centre on vouchers, bills and journals. The rest is Common, and the total always equals the Profit & Loss.
- **Budget limit** — Control Centre → Money & customers. Warns or stops a voucher, bill or journal that goes over the month's budget.
- **Interest on late payments** — set the % a year in Control Centre, then Report Center → Interest on late payments. Nothing is charged until you press the button.
- **Bank statement import** — Money → Bank Reconciliation → Import bank statement (CSV). Matching lines are ticked for you; a line missing from your books opens a filled-in voucher.
- **Foreign currency** (Accounting) — type prices in USD on a bill or invoice and turn them into rupees. The difference on payment goes to 4140 Exchange Gain / (Loss).
- **Restore points** — a full copy on this computer once a day and before restore / erase / year-end / clearing openings / import; the owner can put the books back exactly. **☁ Back up to Google Drive** keeps a private copy.
- **App Check** — set-up steps in its tab.

**📄 Document viewer** — click View (or any document number) on a purchase order, GRN, bill, payment, quotation, delivery note, invoice, receipt, return, voucher or cheque: header with status, dates, due / overdue and links (job, quotation, PO, bill); the customer / supplier with balance (→ Account Centre); key figures (paid, balance, gross profit, received %…); tabs **Document** (lines with packs → pairs, prices, discounts, cost and margin per line, expense lines, how it was paid with cheque status, totals, notes), **Flow** (the whole chain), **Payments** (what paid it, running balance), **Accounting** (every journal incl. reversals, Dr = Cr), **Stock** (every movement) and **History** (who did what, when). ‹ › steps to the previous / next document of the same type.
**📊 Report Center** — search as you type, key figures at the top (click to open), groups, ★ favourites, recently opened; inside a report ★, previous / next and related reports. New: Monthly P&L, Sales trend by month, Customer profitability, Collections & debtor days, Supplier spend & payments, Cash & bank position, Cheque maturity calendar, Stock ageing & slow-moving, Payroll cost by month, Worker productivity, Expense trend. Reports that can be proved against the ledger say "✓ agrees".
**✦ Factory agent** — also answers: "finished pairs waiting", "analyse job 8" / "analyse this job", "where is EVA", "materials in jobs", "delivered not invoiced", "customer advances", "set-off possible", "over credit limit", "who is paid weekly", "open report …", a document number (INV-00012) or a customer / supplier name. Insights now also warn about finished pairs waiting, delivery notes not invoiced, customers over the credit limit, advances that could clear invoices and possible set-offs.

**➕ Add articles to a running job** (Job file → Add articles): add new articles / colours or more packs. Choose what happens to the costs already in the job — *Start fresh* (they stay with the existing articles), *Share* (shared costs are divided again including the new pairs; materials by BOM use) or *Custom* (move an amount of each cost type). The preview shows every article's cost, released value, WIP and cost per pair before you confirm. One net-zero journal inside the job fixes the split, so it never moves again.
**Finished in the job vs released**: daily production can *Ask* (default), release automatically, or keep finished pairs in the job. "Ask" shows the pairs that finished every operation — release now (choose packs) or keep them; jobs show *finished in job* until released. Jobs list → "finished pairs waiting" releases them any time.
**🚚 / 🧾 from a job** (Job file): delivery note or invoice with the job's articles, packs and prices filled in — change packs for shorts or excess; the documents are linked to the job.
**Tracking & sales** tab (Job file): pairs planned → in process → finished → finished in job → released → delivered → invoiced, and every material: BOM need, issued, returned, used in finished pairs (BOM × pairs finished), still in the job, still to issue.
**Reports → Job & article analysis**: Job analysis (everything about one job, proved to ledger 1310), Article analysis (every job that made an article, cost per pair by type, stock, sales, margin, customers), Material tracker (store / in jobs / used / to issue), WIP & finished pairs in jobs.
**Weekly-salaried staff** (pay category on the employee): paid in the weekly / fortnightly wage runs **by attendance** — weekly salary × days worked ÷ working days of that week from the factory calendar (Mon–Fri 1, Sat ½, holidays off). A full week present = the full salary; a half day counts ½; a day absent **or not marked** is not paid (the run warns ⚠ about unmarked days — mark them first). The days can be corrected in the draft run. A week is never paid twice.

**Pay accuracy (v3.17)** — every day is paid at the rate of that day: a raise from the 17th pays the old rate up to the 16th and the new rate after, in wage runs, daily salaries and monthly salaries. A weekly worker's day is always worth weekly salary ÷ working days of that week, so a day marked late is paid on its own at the right value. **Monthly salary** of a month in which someone joined, left (employee → *Last working day*) or got a raise is worked out day by day (the run shows how: "joined 15 Dec · 17 days at 45,000 (÷ 31)"). The joining date can be left blank; if a day is marked present before it, that day counts as the start, so a wrong joining date never cuts pay. **Nobody is paid twice**: a day already in a posted run, or a person already in that month's salary run, is refused. **Payroll → Staff account** shows one person's whole story — earned, paid, owed, advance and loan with a running balance — to print or send on WhatsApp. The **🧠 Accounting Brain** also watches payroll: overpaid staff, advance/loan below zero, salary owed not matching the runs, attendance or piece work changed after it was paid, worked days or piece work never paid, a month with no salary run, runs not paid, drafts left, EPF not remitted, staff with no rate.

**Catching up from a start date (v3.18)** — enter the days in date order, and on each day the purchases first: a material issue or delivery dated before the purchase / GRN that brought the stock in is warned when you save it, and the 🧠 Brain lists it ("goes below zero on a date"). Create the job with its real start date and tick *issue materials* — the BOM issue gets the job's date. Daily fixed costs (Fixed & Recurring Costs → charge to jobs) are charged for every working day from the earliest open job's date. Entries older than the back-date limit (Security Center, normally 7 days) ask for a reason — raise the limit while you catch up, then set it back.

**One-go operations (v3.19)** — an operation can do in one go what others do in parts (Operations & Processes → Operation list → Edit → *Does in one go*). Example F0133: *Flat top making* 10.00 + *Flat bottom making* 12.00, or *Flat complete making* 22.00 by one worker. Link all three to the category (or the article). A pair is finished when every part is done — by the part operations, by the one-go operation, or a mix: finished = the smaller of (top + complete) and (bottom + complete). Labour per pair counts the split way once. Operations are numbered 1, 2, 3 … with ▲ ▼ and *Number in this order*. Daily production warns when an operation would pass the job's planned pairs.

**🏭 The factory picture (v3.38.0)** — the Dashboard starts with a live picture of the factory: materials used, tops made, finished pairs, pairs in the store and pairs sold. Choose today, this week, this month or last month. Press a figure to open its screen.\n\n**🧵 Who made the top (v3.37.0)** — Control Centre → Costing → *The rate of the complete operation is for: Finishing only*. The finisher gets the full rate (PU 120). The top is made by the daily workers (no piece pay), by a piece worker (paid extra, CORDO remembers his last rate) or by the finisher himself (he gets both). In Daily production leave *TOP made by* empty for the daily workers, or choose the name. Tops alone: worker + operation *› TOP*; they wait until the pairs are finished. The daily wages of the week are shared over all articles whose tops the daily workers made that week; tops by piece workers carry no daily wage. Nothing is kept out as a loss. See it in Production by day → *Who made the tops*, enter tops there, and press *This is right*. The System Brain asks about days that are not clear and about piece workers who were present but have no work entered. *Top by…* on an old entry adds the top maker; the finisher keeps his pay.\n\n**🧵 Tops by daily workers (v3.36.2)** — tops only: choose the daily worker, the article and the operation *› TOP*, type the pairs. He gets no piece pay (his daily wage covers it) and the pairs wait for BOTTOM. When a piece worker finishes them, choose BOTTOM, or the complete operation: CORDO asks and uses the waiting tops. All on one line: choose the complete operation for the finisher and name the other worker in *TOP made by*. Waiting tops show in the job (Articles & cost per pair), in the article list, on the Dashboard and in Daily production. A saved entry can be corrected: Daily production → Entries → *Top by…* (until it is paid).\n\n**🧩 Operation parts (v3.19.1)** — edit a main operation (e.g. PU FINAL MAKING) → *+ Add part* → TOP and BOTTOM (or any names) with their rates. Wherever the main operation is linked, its parts come with it. In daily production choose the main operation when one worker makes the whole pair, or *PU FINAL MAKING › TOP* / *› BOTTOM* when it is split. Finished = pairs made whole + pairs with every part done; pairs with only some parts done are listed as **half made** with the part still to do (Production by day).

**📆 Production by day** (Production) — for any date: every worker's entries, pairs FINISHED that day per job and article, finished to date against the plan, released, and whole packs ready. *Release* sends the ready packs to finished-goods stock dated that day; *Confirm* marks the day checked (it warns if the day changes later).

**After a restore** — categories found on articles are added to the category list at once; the 🧠 Brain lists what else needs organising: articles without a category, categories with no operations, operation numbers, duplicate operation or worker names, restored production with no wage entry (🔧 posts it), production pointing to a missing worker / article / job / operation.

**Ledgers** — an entry and its exact cancellation (re-posted opening balances, cancelled documents) are hidden as a pair in ledgers and statements; balances are the same. *show them* brings them back. **💎 Net worth** (Reports → Financial statements) — assets minus liabilities, month by month, and what changed it.

**💵 Cash purchase** (Purchases → Supplier Bills) — small buys paid on the spot: items go into **stock** at the price paid (they become cost when issued to a job), expense lines (transport, loading) go to expenses, and the payment is posted in the same save. No PO or GRN needed; leave the supplier empty for a shop with no account (kept under "Cash purchases (sundry)"). Cancelling it cancels the payment too. Any bill can also be *Paid now from* a cash or bank account.

**🧾 Day expense sheet** (Vouchers & Expenses) — all the expenses of a day on one screen: each row its own payee, head, amount and job; one save makes a numbered voucher per row. **👥 Daily salaries — all at once** (Payroll) — every daily-salaried person with their unpaid attendance for the dates; change any figure, tick, pay.

**Lists** — every document list (quotations, deliveries, invoices, receipts, returns, POs, GRNs, bills, payments, adjustments) has From / To dates with Today · This week · This month · Last month · All, a search box (number, party, reference, amount — press Enter) and sorting (newest number first by default, date, amount, still open, party A→Z), with the count and total of what is shown.

**Monthly / daily-salaried staff who also do piece work**: the wage run pays **only their piece work** — their salary, OT, advance and loan instalments stay in their Monthly / Daily salary run, so nothing is paid or recovered twice.

**🗂 Account Centre** (Sales → Account Centre, or click any customer / supplier name): balance, overdue, cheques, advance, credit-limit use, average days to pay, this year's sales; an ageing strip; tabs for open invoices / bills (receive or pay straight from there, or use the advance), statement for any dates (print, CSV), every document, cheques and a 12-month chart. A business that is both customer and supplier (type "Customer & supplier") shows both sides and the net.
**⇄ Set-off** — clears what a customer owes us against what we owe the same business as a supplier (Dr 2000 / Cr 1200), matched to the oldest invoices and bills; cancel it from All documents.
**Credit control** (Customers → Credit control): warn or block invoices / delivery notes for customers over their credit limit or with invoices overdue more than N days.
**Ageing** (Reports → Receivables / Payables ageing): by default by **invoice / bill date — how old** (an opening bill of 15 Oct is 56 days old on 10 Dec → 31–60 days, whatever the credit days); one click for **due date — how late** (date + the supplier's / customer's credit days). Summary or every document (both "days old" and "late" shown), as at the To date or today, whichever is earlier. Opening balances are aged from the date typed on each opening line.
**Openings**: a customer who overpaid, or a supplier you paid in advance, goes in the last column of the Customers / Suppliers step. The due date of opening invoices and bills adds the party's credit days. Lines dated after the opening date are refused (enter them as normal invoices / bills).
**Returned cheques**: an endorsed cheque that comes back re-opens the supplier bills it paid and the customer invoices; a charge put on the customer becomes a CHG document that later receipts clear; a re-presented cheque is matched to the oldest open invoices.
**Sales return / credit note**: good goods back to stock at their cost; damaged goods stay in cost of sales.
Printed documents never show cost or profit.

## 7. Cheques
Cash & Bank → Cheques. Received: **Deposit & clear** (Dr bank / Cr 1110), **Bounced** (customer owes again, invoices re-open, bank charges can be recovered), or endorsed to a supplier. Issued: **Presented** (Dr 2150 / Cr bank) or **Returned / stop** (supplier is owed again).

## 8. Payroll
- **Attendance** daily: Present, Half day, Absent, Leave (paid), No-pay leave + OT hours. Holidays from Working Days are shown.
- **Pay categories** (on the employee): **Wage worker** — day rate from attendance + any piece work, paid in the wage run (weekly / fortnightly / daily). **Piece-rate worker** — only piece work, in the wage run. **Daily-salaried** — paid by a Daily salary record for a from–to range; tick "also does piece work" and the piece work is paid weekly in the wage run, separately. **Monthly-salaried** — paid in the monthly run (salary + allowance − no-pay days); tick "also does piece work" and the piece work goes into the wage run. Each employee also has **Pay charged to**: direct production, factory overhead, administration or sales — that decides the expense account. Rate changes keep a history with an effective date, so old periods use the old rate.
- **Wage run**: choose the week, press *Show employees* (with activity is ticked), Build. Days already paid in an earlier run and piece work already paid are never picked up again. Each line can be charged to a job or split over jobs (%).
- **Daily salary**: choose the employee and the dates; days and OT come from attendance; advance and loan instalments are filled in. Review & pay posts and pays at once. The same dates can't be paid twice.
- **Monthly salaries**: build for the month; no-pay deduction = salary ÷ (days in month, working days or 30 — Settings) × no-pay days; OT hourly = salary ÷ days ÷ hours per day × OT multiplier; advance instalment (employee's monthly instalment) and staff-loan instalment, never above the balance.
- **Pay & issue**: everyone owed from posted runs; tick and pay by cash, bank transfer or cheque (oldest runs first). Print the **pay sheet** with signatures, the **cash denomination sheet** (5000/2000/1000/500/100/50/20 notes and coins — how much cash to draw) and the **bank transfer list**. A run can also be paid on its own from the run screen.
- **Salary & advance register**: per month per employee — wages, piece, daily salary, monthly salary, OT, gross, EPF, advance given, recovered, net, paid, balance.
- EPF 8% / 12% and ETF 3% on basic + piece (OT and bonus only if switched on in Settings).
- **Advances & Staff Loans** — interest free; balances read straight from 1250 / 1255. Cash repayment and write-off available.
- Pay slips, payroll sheet, **EPF / ETF remittance**.

## 9. Cash, bank and expenses
**Vouchers**: Payment / expense (any expense or asset, several lines, tag factory lines to jobs), Receipt (other income, capital, loans), Transfer (deposits, withdrawals, petty-cash top-up). **Cash & Bank Books** with running balance. **Bank Reconciliation**: tick what is on the statement until the difference is 0.00. **Fixed & Recurring Costs**: every fixed cost of the month (rent, security, lease, insurance, electricity budget) with the amount for each month, booked as accrued / paid now / budget only; the monthly-salaried staff with salary + allowance + employer EPF/ETF; the **daily fixed rate** = (fixed factory costs + production monthly salaries) ÷ working days. *Daily charging to jobs* shares that rate over the jobs open each working day by pairs (Dr WIP / Cr Costs absorbed), with undo; *Actual vs charged* shows the under / over-absorbed amount. Heads charged this way are hidden from manual job allocation so nothing is counted twice.

## 10. Accounting
**Ledgers** — every account, customer, supplier, employee and job, with running balance, print and CSV. **Journal** — manual journals (stock accounts are blocked; control accounts need their party). **Chart of Accounts**, **Fixed Assets** (monthly depreciation, disposal), **Bank Loans** (reducing / flat schedules, instalments), **Budgets**, **Period Close & Lock** (checklist, lock, year-end transfer to retained earnings).

## 11. Reports
Reports → Report Center: P&L, Balance Sheet, Trial Balance, Inventory & production account, Cash flow, Day book · Classic books (daily transaction, cash book, bank book, receipts & payments, sales / purchase / expense books) · Period summary, P&L comparison, ratios, expense analysis, purchase analysis, VAT, cash forecast, budget vs actual · Receivables / payables ageing, registers, sales & profit by article / customer, cheque register · Stock movement, jobs & WIP, cost per pair, allocations, daily production, material usage & cover, BOM variance, quality · Payroll summary, employee statement, attendance. Every report prints and exports to CSV.

## 12. Month-end routine
1. Attendance, production, expenses complete. 2. Allocate remaining factory costs (Job Cost Allocation). 3. Post fixed costs, charge the daily fixed rate to jobs, post depreciation. 4. Payroll posted and paid; EPF remitted. 5. Cheques cleared or bounced. 6. Bank reconciliation 0.00. 7. Books Check all green. 8. Lock the month.

## 13. Data
Download a backup weekly (System → Data). Reset can erase transactions only or everything. Cloud mode keeps working offline and syncs when the connection returns. Users & Access: Owner (everything), Accountant (can post), View only.

## 13a. How production costs move in the accounts (read this once)
- **Materials** are not an expense when bought — they are stock (1300). Issuing them to a job moves them into the job's work in progress (1310).
- **Wages, salaries and factory overheads** are booked once in their own accounts (5110 piece wages, 5120 day wages, 5135 monthly staff, 5210 electricity, 5220 rent, 5260 depreciation…).
- **Charging to jobs** takes the same amount back out (line *charged to jobs*, 5291) and adds it to the job — it is moved, not added again. Piece work goes to its job automatically; day wages go to the jobs each worker worked on (payroll); fixed costs go by the **daily fixed rate**; any other cost can be allocated (whole job, one article or by pairs).
- **Finished pairs** leave the job for finished-goods stock (1320) at the job's cost per pair, and become **cost of goods sold** only when they are sold. Pairs still unsold keep their cost on the balance sheet.
- So the P&L shows: *cost of goods sold* (pairs sold at full cost) + *production cost not charged to any job* (idle time, uncharged costs). Report *Where the production cost went* shows every rupee: into jobs → finished goods → sold, or still in stock.
- **Daily fixed rate** = (factory fixed costs + monthly production salaries + factory depreciation) ÷ working days. It is charged automatically before any release, so released pairs always carry it. The same entry books the day's share of rent, salaries and depreciation (2310 accrued), so a weekly P&L is right; at month end, when the real costs are posted, the accruals are cleared automatically.
- **Complete** each job when its pairs are released: the last costs (e.g. Saturday's wages) are put on the pairs — into stock for pairs not sold, into cost of goods sold (5390) for pairs already sold.
- The assistant warns when an article **sells below its real cost per pair**.

## 13a-2. Monthly fixed costs: Plan → Book → Pay
Cash & Bank → Fixed & Recurring Costs shows a **month checklist**: one row per cost with *Plan*, *Booked*, status and the button for the next step.
- **Plan** (once): add each cost with its usual monthly amount and how it is handled. The plan amounts make the daily fixed rate that charges the jobs every working day; the same daily entry books the day's share as "accrued" so weekly reports are right.
- **Booked at month end, paid later** (rent, lease): when the cost is **in the daily rate**, it is already in the books every working day — there is no Book, only **Pay…** (clears what the days charged; after the month ends the month's cost is set to exactly what you paid). When it is **not** in the daily rate: press **Book** at month end (cost → owed in 2300), then **Pay…** when you pay.
- **Paid when due** (security, cleaning): **Pay & book…** — one step.
- **Comes as a bill** (electricity, water, phone): when the bill arrives press **Bill paid now…** (voucher) or **Bill on credit…** (supplier bill, then pay the supplier in Supplier payments). Type the real amount; the difference from the estimate shows on the row.
- **Monthly salaries**: Payroll → Monthly salaries → Post, then Pay & issue. **Depreciation**: Fixed assets → Post depreciation (no money is paid).
- When the real cost is booked, that month's daily accrual for it is cleared in the same save — nothing is booked twice. A voucher for rent that is already booked is refused with a message.
- Books Check warns when a past month still has fixed costs not booked.

## 13b. Miscellaneous (nylon bags, pins, tags…)
Everything about misc is in **one place: Inventory → Miscellaneous**.
- **Buy** misc items as usual (category *Miscellaneous*). Together they are the **misc stock**. (A misc item that a BOM measures by quantity — e.g. thread — is an ordinary material instead.)
- **Amounts**: misc is never chosen item by item in a BOM. Each article has one amount, **Rs per pair** — set a usual amount for each category (Flat, PU…) and, when needed, an article's own amount (tab *Amounts per article*, or the misc box in the article's BOM).
- **Jobs**: the new-job screen shows a separate *Miscellaneous* section (pairs × Rs per pair, misc stock available, OK / SHORT). Creating the job charges it: the job (each article) gets the amount and the value leaves the misc stock in proportion to each item's value, at average cost — stock, job and ledger always agree. A job created without it gets a *Charge miscellaneous* button in its job file.
- **Counting**: *Count misc items* opens a count sheet of all misc items. Count differences go to 5285 Misc consumables variance (factory overhead).
- **The overview** shows opening, bought, charged to jobs, count differences, closing, really used, recovery %, how many days the misc stock lasts, month-by-month bars, and a verdict: *right*, *too LOW*, *too HIGH* or *count needed*. When too low / high it suggests new amounts per category and per article — tick and *Apply*.
- Tabs *Misc stock*, *Charged to jobs* (with cancel) and *Counts* show every detail.

## 13b-2. Costs for particular articles of a job
In every *Job costing* box (vouchers, supplier bills, Job Cost Allocation) choose **Articles of one job**, pick the job, tick the articles / colours the cost belongs to and, if needed, change their shares (pairs to start with). Example: printing a logo only on the Black colour — tick Black only.
Each article of a job has its own cost: tagged costs and piece work go to their article, each material issue goes to the articles whose BOM uses it, and whole-job costs are shared by pairs. **Releases** put every colour into stock at its own cost per pair, and **completing** the job settles the remaining cost article by article. The job file's *Articles & cost per pair* and *Allocations* tabs show exactly what went where.

## 13c. New job — materials check
After choosing the articles and packs, *Continue* shows every article's BOM and all materials added up: needed for this job, in stock, still needed by other open jobs, stock after this job, value and status (**OK**, *needed by other jobs too*, **SHORT**). The top shows materials, labour (process rates) and prime cost per pair. Then: **Create job & issue materials** (everything in stock), **Create & issue what is in stock** (when something is short — the rest is issued later from the job file), or **Create without issuing**. Tick *open a purchase order for the shortages* to get a PO filled with them. Before posting you see every stock movement and journal line.

## 13d. Fixed assets
Accounting → Fixed Assets. Categories: land (not depreciated), buildings, machinery, moulds & dies, vehicles, computers, furniture — each with its own account, method and life (changeable). Buy for cash / bank, on credit, or take over an existing asset (opening). An asset bought through a supplier bill, voucher or journal is listed as *not in the register* — one click adds it without posting again. **Post depreciation** posts every missing month up to the chosen month (one entry per month). Factory assets go to production cost (5260), office and vehicles to administration (6080). The asset card shows details, pictures, every depreciation and the future years. **Sell / scrap** posts the gain or loss (6910) after depreciation is up to date. Reports: *Fixed asset schedule* and *Fixed asset register*. Books Check compares the register with the ledger.

## 13e. Factory assistant
The glowing ✦ button opens the assistant as a side panel — the screen stays usable beside it. **Drag the button anywhere**; it remembers the place (double-click puts it back). Alt+A opens / closes it. A red number on it means urgent things.
- **Ask**: money, stock, jobs, staff, cheques… Try "what should I do today", "cash forecast", "compare with last month", "top customers", "best articles", "cost per pair of F001", "misc", "depreciation", "late jobs", "bills due", "how do I …", or a sum like 12*450+300. Answers come with buttons that open the right screen. 🎤 lets you speak where the browser supports it.
- **Insights**: what needs attention, most urgent first, with the reason and a button — cash runway, overdue customers, cheques and bills due this week, materials short for open jobs, late jobs, costs not on jobs, depreciation not posted, misc amounts, staff owed, margin drop, books check errors.
- **Guide me**: what the current screen is for, and a search over the whole user guide.

## 14. Companies
- **System → Companies** lists every company with its logo, code, financial year and when books start. The company button at the top right (or **Ctrl+Shift+O**) switches company.
- **New company** wizard: 1 company details (trade and legal name, registration and VAT numbers, address, logo) → 2 financial year start month, books start date, VAT → 3 start empty or copy masters from the open company (items & BOM with colours, operations & processes, customers & suppliers, employees, own accounts, settings & fixed-cost list — never transactions, balances or stock) → 4 review & create.
- The status bar at the bottom shows company, financial year, lock date, user, mode and date.

## 15. Finding things
Every search box shows details while you type: articles and items with picture, category › sub-category, colour, size run, stock, average cost and selling price (LOW / NEGATIVE flags); customers and suppliers with balance, town, phone and overdue invoices; employees with pay category, rate, advance / loan; jobs with articles, days and pairs; accounts with balance. The panel on the right shows the highlighted one in full: stock of every colour, last purchase (rate, supplier, date), last sale, open jobs, BOM cost per pair, open invoices, cheques in hand. Ctrl+K searches everything the same way.

## 16. Job file
Production → Jobs shows every job as a card (or table) with progress, days and cost per pair. Opening a job shows its **Job file**: customer, start / due / completed dates, **days running and working days**, late or on time, progress of pairs, operations and time, the cost bar (material / labour / overheads), standard cost and selling value. Tabs: **Overview** (cost build-up per pair: piece work, wages tagged, daily fixed costs, other overheads), **Articles & cost per pair** (each article and colour: material by its BOM share, its own piece work, other labour and overheads by pairs → cost per pair and per pack, standard, variance, selling price and margin per pair), **Every transaction** (each ledger line of the job with its document), **Allocations** (by cost head, every daily fixed-cost day, every allocation with its source), **Materials** (BOM vs issued, value, per pair), **Labour** (by worker, by operation, every piece entry), **Day by day** (cost added and pairs done each day), **Releases**, **Pictures**. *Print job file* prints all of it. Reports: *Jobs: days, cost and cost per pair* and *Cost per pair by article & colour (all jobs)*.

## 17. Pictures & Google Drive
Add pictures on articles / items, customers, suppliers, employees, jobs and on any journal entry (photo of the bill or receipt): press +, drop files, or paste. The first picture is the main one shown in search and lists. With **Google Drive connected** (System → Pictures & Google Drive: paste your OAuth Client ID once, press Connect) the full pictures go to your Drive in *Lanka Factory ERP / company / kind* and only a small thumbnail is kept in the system. Without Drive, pictures are reduced and kept in the system; *Move to Drive* moves them later.

## 18. Desktop app (Windows)
The Windows app has the whole system built in and works without internet in "This computer" mode. Menus: File (new / switch company, back up now, restore, print, save as PDF, start with Windows), Entries (F4 invoice, F5 receipt, F6 voucher, F7 journal, F8 bill, F9 supplier payment, F3 daily production, Ctrl+J job, Ctrl+W wage run), Go (Ctrl+1…0), View (zoom, full screen), Help (F1 guide). It remembers its size, runs in the tray for alerts, and every day saves a backup of the open company to Documents\\LankaFactoryERP\\backups (last 60 kept). To make the .exe: install Node.js LTS once, then double-click **windows/BUILD-WINDOWS-APP.bat** — the installer and a portable .exe appear in windows/dist.

## 19. Daily production analytics
Production → Daily Production has six tabs; the period and the filters (worker, category, article, operation, job) apply to all of them. **Overview**: pair-operations, finished pairs that went into stock (packs and value), pairs completed by workers, piece wages, output per worker-day and labour cost per finished pair, each compared with the previous period (▲▼), plus a day-by-day chart, top workers, top articles and operations. **Workers**: ranking with days, pairs, share, completed pairs (the last operation of the article), average per day, best day, trend and unpaid wages — click a worker for the day-by-day breakdown and a printable production slip. **Articles**: article × operation pairs, finished pairs/packs, wages and labour per pair against the process rate (red = more than 5% above). **Operations**: shows the bottleneck. **Worker × day**: heat grid — gaps show absence or missing entries. **Entries**: the posted lines. When entering production, *Copy lines from the last production day* loads yesterday's workers, jobs and operations — just type the pairs; lines left without pairs are skipped.

## 20. Article labels
Inventory → Article Labels. Pick the sheet (A4 3×8, 3×10, 4×10, 5×13 mini, 2×7 big) or a label-printer roll (50×25, 40×30, 60×40, 38×25 mm) or *Custom*. Set the article-number size (big), barcode height and width (small), and tick what to print: colour, size run, pairs per pack, name, category, price, company, barcode digits, cut lines. *Start at label no.* uses the rest of a half-used sheet. Quantities: type them, *Fill = packs in stock*, or *From a goods release*. The preview shows the real size. Settings are remembered on this computer. Packs without an EAN-13 get a Code 128 barcode of the article code.

## 21. Petty cash
Money → Petty Cash. Set the float (the normal amount in the box). *Top up* moves money from cash or bank (it suggests the amount needed to reach the float). *Petty expense* is a normal payment voucher paid from Petty Cash (it can be charged to a job). *Count cash* compares the box with the books; a difference goes to 6920 Cash Over / Short.

## 22. Sidebar
Star ★ any screen to pin it under Favourites; Recent shows the last screens you opened. Red badges = overdue invoices, bills due within 3 days, cheques due; orange = items below minimum or petty cash low. Type in *Find a screen…*, use ⊞ / ⊟ to open or close all groups, « to shrink the sidebar to icons.

## 23. Live check on every entry screen
When you open an entry window (sales invoice, quotation, delivery note, sales return, customer receipt, purchase order, GRN, supplier bill, supplier payment, purchase return, payment / receipt / transfer voucher, journal, stock adjustment, advance, daily production, goods release, material issue, petty-cash count, fixed-cost booking or payment) a **Live check** panel opens on the right and updates as you type:
- **Ready / Not ready yet** — tells you exactly what is still missing (customer, amount, stock not enough…).
- **Customer / supplier card** — balance now and after this entry, credit days and limit (warns when the limit is crossed), overdue documents with the oldest due date, last receipt / payment and last document.
- **Document summary** — number, dates, lines, packs and pairs, discount, tax, total; for sales the cost of goods, gross profit and margin with low-margin lines; for purchases the price changes against the last purchase; for receipts and payments how much is set against documents and how much stays on account.
- **Journal entries, balances before → after, stock before → after with the average cost, and warnings.**
The panel runs the screen's own Save without writing anything, so it always shows exactly what Save will post. ✕ hides it (the ◂ Live check tab brings it back).

## 24. Cloud usage & Firebase free limits
Firebase (cloud mode) is free up to **50,000 reads and 20,000 writes a day** (the day resets at 13:30 Sri Lanka time). A *read* is one record sent from Firebase to a computer. Since v3.5 every computer keeps its own copy of the books and, when it opens, asks Firebase only for records changed since its last visit — opening costs about 45 reads plus the changes, instead of the whole database. The first open on a new computer downloads everything once. Deleted records are sent as small markers.
**System → Cloud Usage & Limits** shows today's reads and writes of all computers against the free limits, the last 14 days, each computer, which data is read most, the database size, what one action costs, and a planner (computers × opens × entries per day). *Sync now* fetches changes; *Full re-download* fetches everything (only if a computer looks wrong). A warning appears when today's reads pass 70%.
Since v3.6 the system uses its own Firebase project **cordo-factory** (fresh database); the old system stays in factory-manager-1b5fa, so its reads do not count against the new quota. Browsing data in the Firebase console also counts reads. The console chart uses US-Pacific time.

## 25. Firebase project (cordo-factory) — setting up once
The cloud now uses the Firebase project **cordo-factory** with a clean, organised database: users/{email} (who may sign in) and factories/{company}/{collection}/{record} for the books, with the collections grouped by prefix — sys_ system, mst_ masters, acc_ accounting, inv_ inventory, sal_ sales, pur_ purchases, prd_ production, pay_ payroll, bnk_ cash & bank. Set-up once in the Firebase console: Authentication → Google → Enable; Authentication → Settings → Authorised domains → add asifabooasif.github.io; Firestore Database → Create database (production, asia-south1); Firestore → Rules → paste firebase/firestore.rules → Publish. Then open the system → Cloud → sign in as the owner → create the company. To bring the old data: Data → Bring data from the old system → choose the old backup file, or *From old cloud factory* (signs in to the old project factory-manager-1b5fa, reads only, then signs out). The full list of collections is in firebase/FIRESTORE-STRUCTURE.md.

## 26. Connected documents (PO → GRN → Bill, Quote → Delivery → Invoice)
**Purchases.** New GRN: choose the supplier — its purchase orders still waiting for goods are listed with what is still to come; *Receive this PO* fills the lines (change them to what really arrived; receiving more than ordered asks first). Supplier bill: choose the supplier — every GRN not billed yet and every open PO are listed with their items and values; tick what this bill is for (several GRNs together is fine). GRN lines keep the received quantity (only the rate can change — a price difference goes to stock or 5310). A ticked PO without GRN means the goods came with the bill: the bill receives them into stock and the PO is marked received. Transport, loading or repairs on the same bill go in the expense lines. A billed GRN cannot be cancelled until its bill is cancelled.
**Sales.** Delivery note: choose the customer — open quotations are listed; *Deliver this quote* fills what is still to deliver. Invoice: choose the customer — delivery notes not invoiced yet (tick and *Invoice the ticked delivery notes*) and open quotations (*Use this quote*). A quotation stays open until everything on it is delivered / invoiced.
**Returns** show, per item, what was on the invoice / bill, what was returned before and what can still be returned — more cannot be posted.
**View** on any PO, GRN, bill, payment, return, quotation, delivery note, invoice or receipt opens the document file: the whole chain as cards (click to jump) and a table of each item — ordered / received / billed / still to come / waiting for a bill, or quoted / delivered / invoiced / returned / waiting for an invoice — with the amount still to pay or receive.

## 28. Control Centre (owner)
System → Control Centre holds every rule in one place: numbers and bills, stock, production, costing, payroll, money, dates and month lock, approvals, screens by role and Brain hints. Each rule can be Off, Warn (asks for a reason), Owner only, or Block. Nothing changes until you press Save; every change is kept in the Changes tab with the old and the new value. An empty supplier invoice number gets the next number of that supplier (001, 002 …), and the same number can't be entered twice for one supplier.

## 29. Factory Floor
Production → Factory Floor. **Spoiled material**: waste above normal leaves the job, becomes an expense, and the job can be issued a replacement. **Second quality**: open finished packs and separate second-quality, reject and good loose pairs; seconds get their own article (code -B) counted in pairs, loose pairs code -L, and loose pairs can be packed again. **Outside work**: send pairs to an outside worker; when they come back his bill is made for the good pairs and the cost goes to the job. **Size sheet**: pairs of every size for a job.
On a supplier bill, tick *Add these expense lines to the cost of the materials* to put transport into the material cost. When a purchase is typed late, the Brain shows which issues had the wrong cost and corrects them in one entry.

## 30. Daily cost — the margin is right before you sell
With *Charge daily wages to the jobs every day* on (Control Centre → Costing), the wages of day-paid production staff go to the jobs on the day they work, from attendance, together with that day's fixed cost (Dr wages / Cr 2205, Dr 1310 / Cr 5291). The pay run then only clears 2205, so paying later never changes a job or the profit. Fixed costs and daily wages follow the pairs really made, not the planned pairs. Before releasing or selling, CORDO shows what is still missing: attendance, production, materials, small materials. So enter **attendance and production every day**. Costs that still come after a sale are shown on their own lines in the Profit & Loss; 5395 *Cost Counted Late* can keep them apart in the ledger.

## 27. Codes are never given twice
Employee, customer/supplier and document numbers continue after the highest number already in the books — also after bringing data from the old system or a backup (e.g. imported EMP-00001 → the next new employee is EMP-00002). If two records still share a code (from an earlier version), Books check warns and the Employees / Customers / Suppliers screens show **Give new codes**: the first (oldest) keeps its code, the others get the next free code (the old code is noted and the change is in the Audit trail). Codes are only labels — payroll, ledgers and documents are linked by the record itself, so nothing else changes. This repair also runs by itself when a company is opened or after an import. Items with the same code must be renamed by hand (Items → Edit), because the code is printed on labels.
A monthly employee is in the daily fixed rate when *Pay charged to* is **Direct production labour** or **Factory overhead** (supervisors, store keepers); Administration and Sales salaries are office expenses and are not charged to jobs.
`;
  const md = s => s.split('\n').map(l => l.startsWith('# ') ? `<h2>${l.slice(2)}</h2>` : l.startsWith('## ') ? `<h3 style="margin-top:18px">${l.slice(3)}</h3>` : l.startsWith('> ') ? `<p class="note">${l.slice(2)}</p>` : l.startsWith('- ') ? `<li>${l.slice(2)}</li>` : /^\d+\. /.test(l) ? `<li>${l.replace(/^\d+\. /, '')}</li>` : l.trim() ? `<p>${l}</p>` : '').join('').replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/\*(.+?)\*/g, '<i>$1</i>');
  F.route('guide', { title: 'User Guide', render: () => F.head('User guide', '<button class="btn" data-act="guidePrint">Print</button>') + `<div class="card guide">${md(F.GUIDE)}</div>` });
  F.act.guidePrint = () => F.print('USER GUIDE', md(F.GUIDE));
  F.MENU.find(g => g.g === 'System').items.push(['guide', 'User Guide']);
})(window.F);
